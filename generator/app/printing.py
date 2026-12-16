"""カードの印刷(2026年12月3日。依頼者と決めた)。API は使わない。

展示では、子供が「たたかう!」を押したときに 自動で刷りはじめ、バトルのあいだ(約2.5〜3分)に刷り上げて、
遊び終わったら スタッフが 切って 手渡しする。

- 用紙は 両面に刷れる インクジェット用の はがき(100×148mm。2026年12月7日に L判の写真用紙から変えた)。
  カード(63×88mm。2026年12月15日に 66×92mm から もどした)を 実寸で置き(左右は 真ん中・上は 宛名面の 切手の枠を よけて 38mm)、塗り足し 3mm・トンボ・No.・名前・大きさを付ける
  (カードのページ /card?id=<フォルダ>&sheet=hagaki。static/card/)。プリンターは Canon TS3730(会場に持ちこむルーターの Wi-Fi。USB は予備)
- カードの うらは 全員同じなので、前の日に まとめて刷っておく(/card?sheet=hagaki&side=back。submit_back で 枚数を指定)。
  TS3730 は 自動の両面印刷が できないので、当日は うらを刷った はがきに 表だけを刷る
- ブラウザの印刷ではなく、サーバーが刷る(「たたかう!」のすぐあとに ページが /battle/ へ移るので、ブラウザの印刷は 途中で切れうる)。
  1本の作業スレッドが 列を順にこなす:はがきの PDF を作る(card.make_card_pdf。約8秒)→ プリンターへ送る
- 送り先は .env の PRINT_MODE:
    off(既定)… 何もしない
    pdf    … PDF を作って 記録だけ(プリンターなしで 流れを確かめる)
    printer… ダイアログなしに 実寸で プリンターへ送る
  送り方は PRINT_ENGINE:
    gdi(既定。2026年12月9日)… winprint.py が PDF を絵にして、紙の左上の角を基準に 自分で置いて刷る。
        表用・うら用の 用紙の設定(DEVMODE)を 覚えておける(開発者メニューの「印刷」)。
        SumatraPDF では 表とうらの トンボが 左右に 約0.7mm 合わず、PDF の中で ずらしても 直らなかったため
    sumatra … SumatraPDF(ポータブル版。tools/SumatraPDF/ に置く。Git には入れない)。予備
  PRINTER_NAME(空なら 既定のプリンター)・SUMATRA_PATH(空なら tools/SumatraPDF/SumatraPDF.exe)・
  PRINT_SETTINGS(Sumatra の -print-settings。既定 noscale = 実寸)・PRINT_OFFSET_X_MM / _Y_MM(位置のずれを直す。
  gdi では 置くときに足し、sumatra では PDF の中を ずらす)
- 用紙の大きさ(はがき)・種類・品質は、gdi なら 表用・うら用に 覚えた設定、覚えていなければ(と sumatra は)
  Windows の プリンターの「印刷設定」の既定
- 同じモンスターは 1回だけ(outputs/<フォルダ>/print.json に残す)。刷り直しは 開発者メニューから(force)。
  result.json に書かないのは、書くと スマホの カードの PNG が「古い」とみなされて 撮り直しになるため
- 大きさと位置の補正(2026年12月15日。print_calibration.py):面ごとに「ものさし」を 補正なしで 刷り(submit_calibration)、
  紙の ふちから 線まで 測った値を 覚えると、gdi は その面の 倍率・ずれの 逆で 置く。sumatra は 補正しない
"""

from __future__ import annotations

import json
import logging
import queue
import stat
import subprocess
import threading
import time
from collections import deque
from collections.abc import Callable
from datetime import datetime
from pathlib import Path
from typing import Any

from PIL import Image

from . import config
from . import pc_link
from . import print_calibration
from .card import card_design_mtime, make_card_pdf
from .env import env_str
from . import winprint
from .kiosk import find_browser
from .storage import OUTPUT_NAME_PATTERN, RESULT_NAME, monster_path, read_result

logger = logging.getLogger(__name__)

SHEET_PDF_NAME = "card-hagaki.pdf"   # はがきに面付けした 表の PDF(刷るのは これ)
BACK_PDF_NAME = "card-back-hagaki.pdf"   # カードの うらの PDF(全員同じ。outputs/ の すぐ下に1つ)
CALIB_SHEET_NAME = "print-calibration-sheet-{side}.png"   # ものさし(outputs/ の すぐ下。面ごと)
PRINT_STATE_NAME = "print.json"
SHEET_RETENTION = 24 * 60 * 60

PRINT_MODES = ("off", "pdf", "printer")
PRINT_ENGINES = ("gdi", "sumatra")
DEFAULT_PRINT_SETTINGS = "noscale"   # 実寸(紙に合わせて 縮めない)
DEFAULT_SUMATRA = Path("tools") / "SumatraPDF" / "SumatraPDF.exe"   # generator/ から

# Sumatra がプリンターへ送り終えるのを待つ秒数(送るだけ。刷り上がりは待たない)
SEND_TIMEOUT_SECONDS = 120
# 開発者メニューに出す 直近の件数
RECENT_JOBS_LIMIT = 30
# うらを 1回に 刷る 枚数の上限(後ろのトレイに 入る はがきの 枚数ほど)
MAX_BACK_COPIES = 20

# 状態
QUEUED = "queued"       # 列で待っている
WAITING = "waiting_no"  # (PC 2台の 2台目)1台目から No. が 届くのを 待っている(app/pc_link.py。最大 90秒)
MAKING = "making"       # PDF を作っている
SENDING = "sending"     # プリンターへ送っている
SENT = "sent"           # プリンターへ送った(PRINT_MODE=printer)
SAVED = "saved"         # PDF だけ作った(PRINT_MODE=pdf)
FAILED = "failed"
ACTIVE = (QUEUED, WAITING, MAKING, SENDING)
# 1回だけにするとき、刷ったとみなす状態(print.json の。失敗は 次の「たたかう!」で もう一度)。
# 待っている・作っている・送っている は、このサーバーの列に いま あるときだけ(下の submit)。
# print.json に残っていても 列になければ、サーバーが止まって 刷れなかったもの(recover_interrupted)
DONE = (SENT, SAVED)
INTERRUPTED_ERROR = "サーバーが止まって 刷れませんでした(刷りなおしてください)"


def print_mode() -> str:
    """.env の PRINT_MODE(off / pdf / printer)。知らない値は off。"""
    mode = env_str("PRINT_MODE", lower=True)
    return mode if mode in PRINT_MODES else "off"


def print_engine() -> str:
    """.env の PRINT_ENGINE(gdi / sumatra)。知らない値は gdi。"""
    engine = env_str("PRINT_ENGINE", lower=True)
    return engine if engine in PRINT_ENGINES else "gdi"


def printer_name() -> str:
    """.env の PRINTER_NAME(空なら 既定のプリンター)。"""
    return env_str("PRINTER_NAME")


def print_settings() -> str:
    return env_str("PRINT_SETTINGS") or DEFAULT_PRINT_SETTINGS


def sumatra_path() -> Path:
    """SumatraPDF の場所(.env の SUMATRA_PATH。相対なら generator/ から)。"""
    path = Path(env_str("SUMATRA_PATH") or DEFAULT_SUMATRA)
    return path if path.is_absolute() else config.BASE_DIR / path


def _offset_mm(name: str) -> float:
    """位置のずれを直す量(mm。右・下が +)。読めなければ 0。"""
    try:
        return float(env_str(name) or 0)
    except ValueError:
        logger.warning(".env の %s が 数ではありません(0 にします)", name)
        return 0.0


def offset_mm() -> tuple[float, float]:
    return _offset_mm("PRINT_OFFSET_X_MM"), _offset_mm("PRINT_OFFSET_Y_MM")


def _with_offset(url: str) -> str:
    """sumatra のときだけ PDF の中を ずらす(gdi は 置くときに足すので ずらさない)。"""
    if print_engine() != "sumatra":
        return url
    dx, dy = _offset_mm("PRINT_OFFSET_X_MM"), _offset_mm("PRINT_OFFSET_Y_MM")
    if dx or dy:
        url += f"&dx={dx:g}&dy={dy:g}"
    return url


def sheet_url(out_name: str) -> str:
    """はがきに面付けした カードの表のページの URL(ブラウザが このサーバーから読む)。"""
    return _with_offset(f"http://localhost:{config.PORT}/card?id={out_name}&sheet=hagaki")


def back_sheet_url() -> str:
    """はがきに面付けした カードの うらのページの URL(全員同じ)。"""
    return _with_offset(f"http://localhost:{config.PORT}/card?sheet=hagaki&side=back")


def sumatra_command(sumatra: Path, pdf: Path, printer: str, settings: str, copies: int = 1) -> list[str]:
    """SumatraPDF で ダイアログなしに刷る 起動のしかた。copies が 2以上なら -print-settings に「N x」(部数)を足す。"""
    target = ["-print-to", printer] if printer else ["-print-to-default"]
    if copies > 1:
        settings = f"{settings},{copies}x"
    return [str(sumatra), *target, "-print-settings", settings, "-silent", str(pdf)]


def send_to_printer(pdf: Path, copies: int = 1, side: str = "front", raw: bool = False) -> dict[str, Any] | None:
    """PDF をプリンターへ送る(copies 枚。side は 表 front / うら back)。できなかったら RuntimeError。

    raw:補正なし(ものさし。PRINT_OFFSET_* も 足さない)。gdi は 置いた所・補正を 返す(sumatra は None)。
    """
    if print_engine() == "gdi":
        if raw:
            return winprint.print_pdf(pdf, side=side, copies=copies, offset_mm=(0.0, 0.0), printer=printer_name(), calibrate=False)
        return winprint.print_pdf(pdf, side=side, copies=copies, offset_mm=offset_mm(), printer=printer_name(), calibrate=True)
    if raw or pdf.suffix.lower() != ".pdf":
        raise RuntimeError("ものさしは PRINT_ENGINE=gdi のときだけ 刷れます")
    sumatra = sumatra_path()
    if not sumatra.is_file():
        raise RuntimeError(f"SumatraPDF が見つかりません({sumatra})")
    command = sumatra_command(sumatra, pdf, printer_name(), print_settings(), copies)
    try:
        done = subprocess.run(
            command, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            timeout=SEND_TIMEOUT_SECONDS, check=False,
        )
    except (OSError, subprocess.TimeoutExpired) as e:
        raise RuntimeError(f"プリンターへ送れませんでした({e})") from e
    if done.returncode != 0:
        raise RuntimeError(f"プリンターへ送れませんでした(SumatraPDF の終了コード {done.returncode})")
    return None


def resolved_printer() -> str:
    """刷る先の プリンター名(.env が 空なら 既定のプリンター。読めなければ .env の値のまま)。"""
    try:
        return winprint.resolve_printer(printer_name())
    except Exception:   # Windows でない・既定のプリンターが ない
        return printer_name()


def make_calibration_sheet(side: str) -> Path:
    """ものさしの PNG を outputs/print-calibration-sheet-<面>.png に作る(毎回 作り直す)。"""
    out_path = config.OUTPUTS_DIR / CALIB_SHEET_NAME.format(side=side)
    return print_calibration.make_sheet_png(side, out_path, resolved_printer())


def make_sheet_pdf(out_name: str) -> Path:
    """はがきの 表の PDF を outputs/<フォルダ>/card-hagaki.pdf に作る。できなかったら RuntimeError。"""
    browser = find_browser()
    if browser is None:
        raise RuntimeError("ブラウザ(Edge / Chrome)が見つかりません")
    out_path = config.OUTPUTS_DIR / out_name / SHEET_PDF_NAME
    make_card_pdf(browser, sheet_url(out_name), out_path)
    return out_path


def make_back_pdf() -> Path:
    """はがきの うらの PDF を outputs/card-back-hagaki.pdf に作る(毎回 作り直す)。できなかったら RuntimeError。"""
    browser = find_browser()
    if browser is None:
        raise RuntimeError("ブラウザ(Edge / Chrome)が見つかりません")
    config.OUTPUTS_DIR.mkdir(parents=True, exist_ok=True)
    out_path = config.OUTPUTS_DIR / BACK_PDF_NAME
    make_card_pdf(browser, back_sheet_url(), out_path)
    return out_path


def read_print_state(out_name: str) -> dict[str, Any] | None:
    path = config.OUTPUTS_DIR / out_name / PRINT_STATE_NAME
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def _write_print_state(out_name: str, state: dict[str, Any]) -> None:
    path = config.OUTPUTS_DIR / out_name / PRINT_STATE_NAME
    try:
        path.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")
    except OSError as e:
        logger.warning("印刷の記録を残せませんでした(%s): %s", out_name, e)


def _now() -> str:
    return datetime.now().isoformat(timespec="seconds")


class PrintQueue:
    """印刷の列。submit で積み、1本の作業スレッドが 順にこなす(同時に刷らない)。

    テストでは autostart=False にして、drain() で 積んだ分を その場でこなす。
    make_pdf・make_back_pdf・send は 差しかえられる(テストで ブラウザ・プリンターを使わないため)。
    うら(submit_back)も 同じ列に積む(プリンターへ 同時に 送らないため)。うらの仕事は kind が "back"・output_dir が 空。
    ものさし(submit_calibration)も 同じ(kind が "calib"・side に 面)。
    wait_number(フォルダ名, 秒)は 番号まちの カードに No. が 付くのを 待つ(PC 2台の 2台目。app/pc_link.py)。
    """

    def __init__(
        self,
        autostart: bool = True,
        make_pdf: Callable[[str], Path] = make_sheet_pdf,
        send: Callable[..., Any] = send_to_printer,
        make_back_pdf: Callable[[], Path] = make_back_pdf,
        make_calib: Callable[[str], Path] = make_calibration_sheet,
        wait_number: Callable[[str, float], int | None] | None = None,
    ) -> None:
        self._autostart = autostart
        self._wait_number = wait_number or (lambda name, timeout: pc_link.filler.wait_for_number(name, timeout))
        self._make_pdf = make_pdf
        self._make_back_pdf = make_back_pdf
        self._make_calib = make_calib
        self._send = send
        self._queue: queue.Queue[dict[str, Any]] = queue.Queue()
        self._jobs: deque[dict[str, Any]] = deque(maxlen=RECENT_JOBS_LIMIT)
        self._lock = threading.Lock()
        self._thread: threading.Thread | None = None

    def submit(self, out_name: str, no: int | None, name: str, force: bool = False) -> dict[str, Any]:
        """刷る列に積む。戻り値は 積んだ(または 積まなかった)ことの知らせ。"""
        mode = print_mode()
        if mode == "off":
            return {"ok": True, "queued": False, "mode": mode, "reason": "PRINT_MODE=off なので 刷りません"}
        with self._lock:
            if not force:
                if any(j["output_dir"] == out_name and j["status"] in ACTIVE for j in self._jobs):
                    return {"ok": True, "queued": False, "mode": mode, "reason": "いま 刷っています"}
                state = read_print_state(out_name)
                if state and state.get("status") in DONE:
                    return {"ok": True, "queued": False, "mode": mode, "reason": "もう 刷りました(刷り直しは 開発者メニューから)"}
            previous = read_print_state(out_name) or {}
            job = {
                "output_dir": out_name, "no": no, "name": name, "mode": mode,
                "status": QUEUED, "error": "", "queued_at": _now(), "finished_at": "",
                "count": int(previous.get("count") or 0) + 1,   # 何回目か(刷り直しで増える)
            }
            self._jobs.appendleft(job)
            _write_print_state(out_name, job)
        # 番号まちを 待つ 期限は 積んだ 時から 数える(前の子の カードで 待った分を 次の子で また 待たない)
        job_deadline[id(job)] = time.monotonic() + pc_link.PRINT_WAIT_SECONDS
        self._queue.put(job)
        logger.info("カードを 刷る列に積みました: %s(No.%s・%s)", out_name, no, mode)
        if self._autostart:
            self._ensure_thread()
        return {"ok": True, "queued": True, "mode": mode, "job": dict(job)}

    def submit_back(self, copies: int) -> dict[str, Any]:
        """カードの うらを copies 枚 刷る列に積む(前の日に まとめて刷る。開発者メニューの「印刷」)。"""
        mode = print_mode()
        if mode == "off":
            return {"ok": True, "queued": False, "mode": mode, "reason": "PRINT_MODE=off なので 刷りません"}
        if not 1 <= copies <= MAX_BACK_COPIES:
            return {"ok": False, "queued": False, "mode": mode, "error": f"枚数は 1〜{MAX_BACK_COPIES} にしてください"}
        job = {
            "kind": "back", "output_dir": "", "no": None, "name": f"カードの うら ×{copies}", "copies": copies, "mode": mode,
            "status": QUEUED, "error": "", "queued_at": _now(), "finished_at": "", "count": 1,
        }
        with self._lock:
            self._jobs.appendleft(job)
        self._queue.put(job)
        logger.info("カードの うらを %d 枚 刷る列に積みました(%s)", copies, mode)
        if self._autostart:
            self._ensure_thread()
        return {"ok": True, "queued": True, "mode": mode, "job": dict(job)}

    def submit_calibration(self, side: str) -> dict[str, Any]:
        """ものさし(大きさと位置の補正を 測る紙)を 補正なしで 1枚 刷る列に積む。"""
        mode = print_mode()
        if side not in print_calibration.SIDES:
            return {"ok": False, "queued": False, "mode": mode, "error": "面は front か back です"}
        if mode == "off":
            return {"ok": True, "queued": False, "mode": mode, "reason": "PRINT_MODE=off なので 刷りません"}
        job = {
            "kind": "calib", "side": side, "output_dir": "", "no": None, "copies": 1, "mode": mode,
            "name": "ものさし " + print_calibration.SIDE_LABELS[side],
            "status": QUEUED, "error": "", "queued_at": _now(), "finished_at": "", "count": 1,
        }
        with self._lock:
            self._jobs.appendleft(job)
        self._queue.put(job)
        logger.info("ものさし(%s)を 刷る列に積みました(%s)", side, mode)
        if self._autostart:
            self._ensure_thread()
        return {"ok": True, "queued": True, "mode": mode, "job": dict(job)}

    def recover_interrupted(self) -> list[str]:
        """サーバーを起動したときに呼ぶ。前のサーバーで 刷り終わらなかったもの(print.json が 待っている・作っている・送っている)を
        失敗に直し、開発者メニューの「印刷」に出す(スタッフが 刷りなおせるように)。直したフォルダ名を返す。

        ※ 2026年12月3日:列は メモリの中なので 再起動で消えるが、print.json の「待っている」が残り、
          もう刷ったとみなして 二度と自動で刷らなかった。勝手に刷り直さないのは、いつ止まったか分からず、
          子供が もう帰ったあとかもしれないため(刷るかは スタッフが決める)
        """
        found = []
        for path in sorted(config.OUTPUTS_DIR.glob(f"*/{PRINT_STATE_NAME}")):
            out_name = path.parent.name
            state = read_print_state(out_name)
            if not state or state.get("status") not in ACTIVE:
                continue
            state.update(status=FAILED, error=INTERRUPTED_ERROR, finished_at=_now())
            _write_print_state(out_name, state)
            with self._lock:
                self._jobs.appendleft(state)
            found.append(out_name)
        if found:
            logger.warning("前のサーバーで 刷り終わらなかった カードが %d 枚あります(開発者メニューの「印刷」から 刷りなおせます): %s",
                           len(found), ", ".join(found))
        return found

    def jobs(self) -> list[dict[str, Any]]:
        """直近の印刷(新しい順)。"""
        with self._lock:
            return [dict(j) for j in self._jobs]

    def clean_sent_pdfs(self, *, now: float | None = None) -> int:
        """送信成功から24時間後、同じ原画とデザインで刷り直せる自動印刷の表だけを整理する。"""
        cutoff = (time.time() if now is None else now) - SHEET_RETENTION
        design = card_design_mtime()
        removed = 0
        for folder in config.OUTPUTS_DIR.iterdir():
            if not OUTPUT_NAME_PATTERN.fullmatch(folder.name):
                continue
            try:
                info = folder.lstat()
                if not stat.S_ISDIR(info.st_mode) or getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT:
                    continue
                pdf = folder / SHEET_PDF_NAME
                if not pdf.is_file() or pdf.is_symlink() or pdf.stat().st_mtime > cutoff:
                    continue
                with self._lock:
                    # 再印刷の受付と排他。手動で作り直したものや旧版の印刷記録も残す。
                    state = read_print_state(folder.name)
                    if not isinstance(state, dict) or state.get("mode") != "printer" or state.get("status") != SENT:
                        continue
                    if any(j["output_dir"] == folder.name and j["status"] in ACTIVE for j in self._jobs):
                        continue
                    stamp = pdf.stat()
                    if state.get("sent_pdf_mtime_ns") != stamp.st_mtime_ns or state.get("output_dir") != folder.name:
                        continue
                    if datetime.fromisoformat(state["finished_at"]).timestamp() > cutoff:
                        continue
                    source = monster_path(folder)
                    result = read_result(folder)
                    if not source.is_file() or not isinstance(result, dict) or not result.get("monster"):
                        continue
                    if max(design, source.stat().st_mtime, (folder / RESULT_NAME).stat().st_mtime) > stamp.st_mtime:
                        continue
                    # 壊れた原画からは再印刷できないので、読めないときは PDF を残す。
                    with Image.open(source) as original:
                        original.load()
                    if pdf.stat().st_mtime_ns != stamp.st_mtime_ns:
                        continue
                    pdf.unlink()
                    removed += 1
            except (OSError, ValueError, TypeError, KeyError, OverflowError, Image.DecompressionBombError) as e:
                logger.warning("印刷用PDFの整理を見送りました (%s): %s", folder.name, e)
        return removed

    def drain(self) -> None:
        """積んである分を その場で こなす(テスト用)。"""
        while True:
            try:
                job = self._queue.get_nowait()
            except queue.Empty:
                return
            self._run(job)

    def _ensure_thread(self) -> None:
        with self._lock:
            if self._thread and self._thread.is_alive():
                return
            self._thread = threading.Thread(target=self._loop, name="card-print", daemon=True)
            self._thread.start()

    def _loop(self) -> None:
        while True:
            self._run(self._queue.get())

    def _set(self, job: dict[str, Any], **changes: Any) -> None:
        with self._lock:
            job.update(changes)
            if job.get("kind") not in ("back", "calib"):   # うら・ものさしは モンスターの フォルダが ないので 記録しない
                _write_print_state(job["output_dir"], job)

    def _run(self, job: dict[str, Any]) -> None:
        kind = job.get("kind")
        back, calib = kind == "back", kind == "calib"
        out_name = job["output_dir"] or job["name"]
        try:
            if not back and not calib:
                self._wait_for_number(job)
            self._set(job, status=MAKING)
            if calib:
                pdf = self._make_calib(job["side"])
            else:
                pdf = self._make_back_pdf() if back else self._make_pdf(out_name)
            if job["mode"] == "printer":
                self._set(job, status=SENDING)
                sent_pdf_mtime_ns = None
                if calib:
                    placed = self._send(pdf, side=job["side"], raw=True)
                elif back:
                    placed = self._send(pdf, copies=job["copies"], side="back")
                else:
                    sent_pdf_mtime_ns = pdf.stat().st_mtime_ns
                    placed = self._send(pdf, side="front")
                extra = {}
                if isinstance(placed, dict):   # gdi:どこに 置いたか・補正(あとで 確かめられるように)
                    extra["placed"] = {"box": list(placed.get("box") or []), "calibrated": bool(placed.get("calibrated")),
                                       "scale": placed.get("scale")}
                self._set(job, status=SENT, finished_at=_now(), sent_pdf_mtime_ns=sent_pdf_mtime_ns, **extra)
                logger.info("カードを プリンターへ送りました: %s", out_name)
            else:
                self._set(job, status=SAVED, finished_at=_now())
                logger.info("カードの はがきの PDF を作りました(PRINT_MODE=pdf): %s", pdf)
        except Exception as e:   # 作業スレッドを止めない(次の子のカードは 刷る)
            logger.warning("カードを 刷れませんでした(%s): %s", out_name, e)
            self._set(job, status=FAILED, error=str(e), finished_at=_now())


    def _wait_for_number(self, job: dict[str, Any]) -> None:
        """(PC 2台の 2台目)番号まちの カードは 1台目から No. が 届くまで 待ってから 刷る(D1。設計書 ../design/card-number-hub.md)。

        待つのは 積んでから 最大 90秒(PRINT_WAIT_SECONDS)。届かなければ No.---- の まま 刷る(子供を 待たせない)。
        """
        deadline = job_deadline.pop(id(job), time.monotonic() + pc_link.PRINT_WAIT_SECONDS)
        result = read_result(config.OUTPUTS_DIR / job["output_dir"]) or {}
        if not pc_link.is_pending(result):
            return
        self._set(job, status=WAITING)
        no = self._wait_number(job["output_dir"], max(0.0, deadline - time.monotonic()))
        if isinstance(no, int):
            self._set(job, no=no)
            logger.info("番号が 届いたので 刷ります: %s(No.%04d)", job["output_dir"], no)
        else:
            self._set(job, number_missing=True)
            logger.warning("1台目から 番号が 届かないので No.---- で 刷ります: %s", job["output_dir"])


# 積んだ仕事ごとの 番号まちの 期限(time.monotonic()。仕事の dict は print.json に 書くので そこへは 入れない)
job_deadline: dict[int, float] = {}

print_queue = PrintQueue()


def printer_info() -> dict[str, Any]:
    """いまの印刷の設定(開発者メニューに出す)。"""
    sumatra = sumatra_path()
    engine = print_engine()
    gdi = winprint.setup_info(printer_name()) if engine == "gdi" and print_mode() == "printer" else None
    target = gdi["printer"] if gdi and gdi.get("ok") else printer_name()
    return {
        "mode": print_mode(),
        "engine": engine,
        "gdi": gdi,
        "calibration": print_calibration.info(target),   # 大きさと位置の補正(面ごと)
        "printer": printer_name() or "(既定のプリンター)",
        "settings": print_settings(),
        "sumatra": str(sumatra),
        "sumatra_found": sumatra.is_file(),
        "offset_mm": [_offset_mm("PRINT_OFFSET_X_MM"), _offset_mm("PRINT_OFFSET_Y_MM")],
        "max_back_copies": MAX_BACK_COPIES,
    }
