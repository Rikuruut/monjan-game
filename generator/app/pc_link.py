"""PC 2台で 展示するときの つなぎ(2026年12月16日。依頼者と決めた。仕様は ../design/card-number-hub.md)。API(OpenAI)は使わない。

カードの No. を 2台を 合わせて 1本の 通し番号にする。**番号を 出すのは 1台目(番号係)だけ**。
- 1台目(`PC_LINK=main`)は outputs/card-numbers.json の 帳面から 次の番号を 出す(自分の カードも 2台目の カードも 同じ 帳面)
- 2台目(`PC_LINK=sub`)は 絵が できたら 1台目に 番号を 頼む。2秒で 返事が なければ「番号まち」で 誕生を 進め、
  裏の 作業スレッド(PendingFiller)が 5秒ごとに 頼み直して、届いたら result.json に 書く
- `PC_LINK=off`(既定)は これまでと まったく 同じ(card.next_card_number。帳面も 作らない)

守ること(設計書の 2.):同じ No. を 2枚 出さない・誕生を 待たせない・番号を できるだけ 飛ばさない・1台目が 止まっても 2台目は 遊べる。
- 頼みには 頼みの ID(UUID。result.json の card.request_id)を 付け、1台目は ID ごとに 出した番号を 残す。
  返事が 消えて 頼み直しても 同じ番号を 返す(番号が 飛ばない・かぶらない)
- 帳面は 一時ファイルに 書いて fsync → os.replace(書きかけの 帳面は 残らない)
- 帳面が 消えた・壊れたときも、1台目の outputs/ の いちばん大きい No.・2台目から 届いた カード・2台目が 添える
  「1台目から もらった いちばん大きい No.」の いちばん大きい もの + 1 から 出す(かぶらない)
- 番号係の 受け口は PC_LINK=main の PC だけが 受ける(2台目の URL が 自分・もう1台の 2台目を 指していても 番号は 出ない)

.env:
    PC_LINK      … off(既定)/ main(1台目・番号係)/ sub(2台目)
    MAIN_PC_URL  … (sub だけ)1台目の URL(例 http://192.168.0.10:8000)。公開版の 届け先にも 使う(publish.py)
    PC_LINK_KEY  … 合いことば(英数字など 16文字以上。2台で 同じ)
"""

from __future__ import annotations

import hmac
import json
import logging
import os
import re
import socket
import threading
import time
import urllib.error
import urllib.request
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any, Callable

from . import config
from .card import _numbered_folders, next_card_number
from .env import env_str

logger = logging.getLogger(__name__)

ROLES = ("off", "main", "sub")
ROLE_LABELS = {"off": "使わない(1台だけ)", "main": "1台目(番号係)", "sub": "2台目"}
LEDGER_NAME = "card-numbers.json"   # 1台目の 番号の 帳面(outputs/ の下。2日目の 朝も 片づけない)
KEY_HEADER = "X-Monjan-Key"
PC_HEADER = "X-Monjan-PC"
MIN_KEY_LENGTH = 16
REQUEST_ID_PATTERN = re.compile(r"^[0-9a-f]{32}$")
URL_PATTERN = re.compile(r"^https?://[\w.\-:\[\]]+$")

ASK_TIMEOUT_SECONDS = 2.0     # 誕生の前に 1台目の 返事を 待つ いちばん長い時間
RETRY_SECONDS = 5.0           # 番号まちを 頼み直す 間かく
HELLO_SECONDS = 30.0          # 1台目と つながっているかを 確かめる 間かく(番号まちが ないとき)
PRINT_WAIT_SECONDS = 90.0     # 番号まちの カードを 刷る前に 待つ いちばん長い時間(D1。過ぎたら No.---- で 刷る)
MAX_NO = 9999


# ---- 設定 ----

def link_role() -> str:
    role = env_str("PC_LINK", lower=True) or "off"
    return role if role in ROLES else "off"


def main_pc_url() -> str:
    """(2台目)1台目の URL。書いていない・形が おかしければ 空。"""
    url = env_str("MAIN_PC_URL").rstrip("/")
    return url if URL_PATTERN.match(url) else ""


def link_key() -> str:
    """合いことば(短すぎれば 空 = 使えない)。"""
    key = env_str("PC_LINK_KEY")
    return key if len(key) >= MIN_KEY_LENGTH else ""


def pc_name() -> str:
    return socket.gethostname() or "pc"


def config_problems() -> list[str]:
    """設定の まちがい(起動の 表示・開発者メニューに 出す)。"""
    problems = []
    raw = env_str("PC_LINK", lower=True)
    if raw and raw not in ROLES:
        problems.append(f"PC_LINK={raw} は 使えません(off / main / sub)。いまは off として 動きます")
    role = link_role()
    if role == "off":
        return problems
    if not link_key():
        problems.append(f"PC_LINK_KEY(合いことば)が ないか 短すぎます({MIN_KEY_LENGTH}文字以上。2台で 同じ)")
    if role == "sub" and not main_pc_url():
        problems.append("MAIN_PC_URL(1台目の URL。例 http://192.168.0.10:8000)が ないか 形が ちがいます")
    return problems


def key_matches(given: str) -> bool:
    """合いことばが 合うか(こちらの 合いことばが ない・短いときは 合わない)。"""
    key = link_key()
    return bool(key) and hmac.compare_digest((given or "").encode("utf-8"), key.encode("utf-8"))


def new_request_id() -> str:
    return uuid.uuid4().hex


def _now() -> str:
    return datetime.now().isoformat(timespec="seconds")


# ---- result.json の カード欄 ----

def is_pending(result: dict[str, Any]) -> bool:
    """番号まち(2台目で 1台目から まだ 番号を もらっていない)か。"""
    card = result.get("card") or {}
    return bool(card.get("pending")) and not isinstance(card.get("no"), int)


def _linked_max(outputs_dir: Path) -> int:
    """(2台目)1台目から もらった No. の いちばん大きいもの(1台目の 帳面が 消えたときの 安全網に 添える)。"""
    best = 0
    for _, result in _numbered_folders(outputs_dir):
        card = result.get("card") or {}
        if card.get("linked") and isinstance(card.get("no"), int):
            best = max(best, card["no"])
    return best


def pending_folders(outputs_dir: Path) -> list[tuple[str, str]]:
    """番号まちの (フォルダ名, 頼みの ID)。作った 順(古い順)。"""
    found = []
    for name, result in _numbered_folders(outputs_dir):
        if is_pending(result):
            request_id = str((result.get("card") or {}).get("request_id") or "")
            if REQUEST_ID_PATTERN.match(request_id):
                found.append((name, request_id))
    return found


# ---- 1台目:番号の 帳面 ----

class NumberBook:
    """1台目の 番号の 帳面。issue は 1つずつ(ロック)・同じ 頼みの ID には 同じ番号。"""

    def __init__(self) -> None:
        self._lock = threading.Lock()

    @staticmethod
    def path() -> Path:
        return config.OUTPUTS_DIR / LEDGER_NAME

    def _load(self) -> dict[str, Any]:
        path = self.path()
        if not path.is_file():
            return {"last": 0, "issued": {}}
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            if not isinstance(data, dict) or not isinstance(data.get("issued"), dict) or not isinstance(data.get("last"), int):
                raise ValueError("形が ちがう")
            return data
        except (OSError, ValueError) as e:
            broken = path.with_name(f"card-numbers.broken-{datetime.now():%Y%m%d_%H%M%S}.json")
            try:
                os.replace(path, broken)
            except OSError:
                broken = path
            logger.warning("番号の 帳面が 読めませんでした(%s)。%s に 残し、残っている カードの いちばん大きい No. の つづきから 出します", e, broken.name)
            return {"last": 0, "issued": {}}

    def _save(self, data: dict[str, Any]) -> None:
        path = self.path()
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_name(f".{path.name}.{os.getpid()}.tmp")
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=1)
            f.flush()
            os.fsync(f.fileno())
        for attempt in range(20):   # Windows で 読んでいる人が いると 一瞬 断られる(storage.write_result と 同じ)
            try:
                os.replace(tmp, path)
                return
            except PermissionError:
                if attempt == 19:
                    raise
                time.sleep(0.05)

    @staticmethod
    def _floor(known_max: int) -> int:
        """帳面の ほかに 分かっている いちばん大きい No.(帳面が 消えても かぶらないように)。"""
        local = next_card_number(config.OUTPUTS_DIR) - 1
        inbox = 0
        try:
            from .publish import inbox_numbers
            inbox = max(inbox_numbers(), default=0)
        except Exception as e:   # 届いた カードが 読めなくても 番号は 出す
            logger.warning("届いた カードの No. を 読めませんでした: %s", e)
        return max(local, inbox, known_max if 0 <= known_max <= MAX_NO else 0)

    def issue(self, request_id: str, pc: str, known_max: int = 0) -> int:
        """次の番号を 出して 帳面に 残す(同じ 頼みの ID には 前と 同じ 番号)。"""
        if not REQUEST_ID_PATTERN.match(request_id or ""):
            raise ValueError("頼みの ID が おかしい")
        with self._lock:
            data = self._load()
            before = data["issued"].get(request_id)
            if isinstance(before, dict) and isinstance(before.get("no"), int):
                return before["no"]
            no = max(data["last"], self._floor(known_max)) + 1
            data["last"] = no
            data["issued"][request_id] = {"no": no, "pc": str(pc)[:64], "at": _now()}
            self._save(data)
        logger.info("No.%04d を 出しました(%s)", no, pc)
        return no

    def last(self) -> int:
        with self._lock:
            return int(self._load().get("last") or 0)


book = NumberBook()

# 1台目が 最後に 2台目から 聞いた 時刻(開発者メニューに 出す。#7 の 気づき)
_seen_lock = threading.Lock()
_seen: dict[str, str] = {}


def note_seen(pc: str) -> None:
    with _seen_lock:
        _seen[str(pc or "?")[:64]] = _now()


def seen() -> dict[str, str]:
    with _seen_lock:
        return dict(_seen)


# ---- 2台目:1台目へ 頼む ----

def _call(method: str, path: str, body: dict[str, Any] | None = None, timeout: float = ASK_TIMEOUT_SECONDS) -> dict[str, Any]:
    """1台目の API を 呼ぶ(テストでは 差しかえる)。つながらない・断られたら RuntimeError(理由)。"""
    base = main_pc_url()
    if not base:
        raise RuntimeError("MAIN_PC_URL が ありません")
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(base + path, data=data, method=method, headers={
        KEY_HEADER: link_key(), PC_HEADER: pc_name(), "Content-Type": "application/json",
    })
    try:
        with urllib.request.urlopen(req, timeout=timeout) as res:
            return json.loads(res.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        try:
            detail = json.loads(e.read().decode("utf-8")).get("detail") or ""
        except Exception:
            detail = ""
        raise RuntimeError(f"1台目に 断られました({e.code} {detail})".strip()) from e
    except (OSError, ValueError) as e:
        raise RuntimeError(f"1台目に つながりません({e})") from e


def ask_number(request_id: str, timeout: float = ASK_TIMEOUT_SECONDS) -> int:
    """1台目に 番号を 1つ 頼む。"""
    res = _call("POST", "/api/pc-link/number", {
        "request_id": request_id, "pc": pc_name(), "known_max": _linked_max(config.OUTPUTS_DIR),
    }, timeout=timeout)
    no = res.get("no")
    if not isinstance(no, int) or not 1 <= no <= MAX_NO:
        raise RuntimeError(f"1台目の 返事が おかしい({res})")
    return no


def hello() -> dict[str, Any]:
    """1台目と つながっているか・役は 正しいかを 確かめる。"""
    res = _call("GET", "/api/pc-link/hello")
    if res.get("role") != "main":
        raise RuntimeError(f"MAIN_PC_URL の PC({res.get('pc')})は 1台目(PC_LINK=main)に なっていません")
    if res.get("pc") == pc_name():
        raise RuntimeError("MAIN_PC_URL が この PC 自身を 指しています")
    return res


# ---- 生成から 呼ぶ ----

def assign_card_number(request_id: str) -> dict[str, Any]:
    """絵が できたときの result.json の card 欄(no と 印)を 決める。誕生を 待たせるのは 2台目で 最大 2秒。"""
    role = link_role()
    if role == "off":
        return {"no": next_card_number(config.OUTPUTS_DIR)}
    if role == "main":
        return {"no": book.issue(request_id, pc_name()), "linked": True, "request_id": request_id}
    if pending_folders(config.OUTPUTS_DIR):
        # 先に 番号まちの カードが あれば 追いこさない(番号は 作った 順に。保存の あとに filler が 埋める)
        return {"no": None, "pending": True, "request_id": request_id}
    try:
        no = ask_number(request_id)
        filler.note_ok()
        return {"no": no, "linked": True, "request_id": request_id}
    except Exception as e:
        filler.note_error(e)
        logger.warning("1台目から 番号を もらえないので 番号まちに します(つながったら 付きます): %s", e)
        filler.wake()
        return {"no": None, "pending": True, "request_id": request_id}


# ---- 2台目:番号まちを 埋める 作業スレッド ----

class PendingFiller:
    """(2台目)番号まちの カードに 古い順に 番号を もらって result.json に 書く。テストでは start せず fill() を 呼ぶ。"""

    def __init__(self) -> None:
        self._wake = threading.Event()
        self._lock = threading.Lock()
        self._changed = threading.Condition()
        self._thread: threading.Thread | None = None
        self._status: dict[str, Any] = {"connected": None, "last_ok": "", "last_error": "", "main": {}, "pending": 0}
        self._warned = False
        self._last_hello = 0.0

    def start(self) -> None:
        if link_role() != "sub":
            return
        with self._lock:
            if self._thread and self._thread.is_alive():
                return
            self._thread = threading.Thread(target=self._loop, name="card-number", daemon=True)
            self._thread.start()

    def wake(self) -> None:
        self._wake.set()

    def note_ok(self, main: dict[str, Any] | None = None) -> None:
        with self._lock:
            if self._warned:
                logger.info("1台目と つながりました(%s)", main_pc_url())
            self._warned = False
            self._status.update(connected=True, last_ok=_now(), last_error="")
            if main is not None:
                self._status["main"] = {"pc": main.get("pc"), "last_no": main.get("last_no")}

    def note_error(self, e: Exception) -> None:
        with self._lock:
            if not self._warned:
                logger.warning("1台目(%s)と つながりません(%d秒ごとに やり直します): %s", main_pc_url(), int(RETRY_SECONDS), e)
            self._warned = True
            self._status.update(connected=False, last_error=f"{_now()[11:]} {e}")

    def status(self) -> dict[str, Any]:
        with self._lock:
            return dict(self._status)

    def _loop(self) -> None:
        time.sleep(1)
        while True:
            try:
                self.fill()
            except Exception as e:   # 作業スレッドを 止めない
                self.note_error(e)
            self._wake.wait(RETRY_SECONDS)
            self._wake.clear()

    def fill(self) -> int:
        """番号まちを 古い順に 埋める。埋めた 枚数を 返す。つながらなければ そこで やめる(順番を 守る)。"""
        from .session import edit_result   # session は 重いので ここで 読む
        waiting = pending_folders(config.OUTPUTS_DIR)
        with self._lock:
            self._status["pending"] = len(waiting)
        if not waiting:
            if time.monotonic() - self._last_hello >= HELLO_SECONDS:
                self._last_hello = time.monotonic()
                try:
                    self.note_ok(hello())
                except Exception as e:
                    self.note_error(e)
            return 0
        filled = 0
        for out_name, request_id in waiting:
            try:
                no = ask_number(request_id)
            except Exception as e:
                self.note_error(e)
                break

            def change(data: dict[str, Any], no: int = no, request_id: str = request_id) -> None:
                card = data.setdefault("card", {})
                if card.get("request_id") == request_id and not isinstance(card.get("no"), int):
                    card.update(no=no, linked=True)
                    card.pop("pending", None)

            if not edit_result(out_name, change):
                self.note_error(RuntimeError(f"{out_name} の result.json に 書けませんでした"))
                break
            filled += 1
            logger.info("番号まちの カードに No.%04d が 付きました(%s)", no, out_name)
            self.note_ok()
            with self._changed:
                self._changed.notify_all()
        with self._lock:
            self._status["pending"] = len(waiting) - filled
        if filled:
            try:
                from .publish import publisher
                publisher.wake()
            except Exception:
                pass
        return filled

    def wait_for_number(self, out_name: str, timeout: float = PRINT_WAIT_SECONDS,
                        read: Callable[[str], dict[str, Any] | None] | None = None) -> int | None:
        """(刷る前)番号まちの カードに 番号が 付くまで 待つ(最大 timeout 秒)。付いた 番号か None。"""
        from .storage import read_result
        read = read or (lambda name: read_result(config.OUTPUTS_DIR / name))
        deadline = time.monotonic() + timeout
        self.wake()
        while True:
            result = read(out_name) or {}
            no = (result.get("card") or {}).get("no")
            if isinstance(no, int):
                return no
            if not is_pending(result):
                return None
            left = deadline - time.monotonic()
            if left <= 0:
                return None
            with self._changed:
                self._changed.wait(min(left, 1.0))


filler = PendingFiller()


def status() -> dict[str, Any]:
    """開発者メニューの「PC 2台の つなぎ」に 出す。"""
    role = link_role()
    info: dict[str, Any] = {
        "role": role, "role_label": ROLE_LABELS[role], "pc": pc_name(), "problems": config_problems(),
    }
    if role == "main":
        info.update(last_no=book.last(), seen=seen())
    elif role == "sub":
        info.update(main_url=main_pc_url(), pending=len(pending_folders(config.OUTPUTS_DIR)), **{
            k: v for k, v in filler.status().items() if k != "pending"
        })
    return info


def startup_lines() -> list[str]:
    """起動したときに ターミナルへ 出す 行(役を 大きく。設計書の #7)。"""
    role = link_role()
    lines = []
    if role == "main":
        lines.append(f"  PC 2台の つなぎ: この PC は 1台目(番号係)。2台目の MAIN_PC_URL は http://{config.get_lan_ip()}:{config.PORT}")
    elif role == "sub":
        lines.append(f"  PC 2台の つなぎ: この PC は 2台目。番号は 1台目({main_pc_url() or '未設定'})から もらいます")
    for problem in config_problems():
        lines.append(f"  !! {problem}")
    return lines
