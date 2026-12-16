"""モンスターカード(印刷用)のデータと、PDF の保存。

カードに載せる情報は、まだ決まっていない(2026年11月9日の試作)。
載せる項目を変えるときは、ここの to_card() だけを直す(カードのページ static/card/ はこの JSON を読むだけ)。
⚔♡は バトルと同じ数字(result.json の battle)を、個数(1000 = 1個)にして載せる。
No. は 通し番号。絵ができたときに決めて result.json の card.no に残す(刷り直しても変わらないように)。
PC 2台で 展示するときは 1台目が 2台分の 番号を 出す(app/pc_link.py)。2台目で 番号を まだ もらっていない
「番号まち」(card.pending)は No. なし(----)として 扱う。

PDF は Edge(なければ Chrome)を画面に出さずに起動し、カードのページを PDF にして
outputs/<フォルダ>/card.pdf に残す(あとで見直す・刷り直すため)。API は使わない。
スマホ用には表のはめこみ(embed=1)を撮り、可逆 WebP または PNG で保存して PNG で返す。
"""

from __future__ import annotations

import logging
import os
import subprocess
import time
from pathlib import Path
from typing import Any

from .storage import OUTPUT_NAME_PATTERN, iter_finished_outputs

logger = logging.getLogger(__name__)

CARD_PDF_NAME = "card.pdf"
CARD_PNG_NAME = "card.png"

# PDF を作るときのブラウザのプロフィール。
# ふだんの Edge やキオスクの窓とぶつかると、新しいブラウザが前の窓に引き継いですぐ終わり、PDF ができないので分ける
PDF_PROFILE_DIR = Path(os.environ.get("LOCALAPPDATA", Path.home())) / "monjan-card-pdf"
# PNG も 同じ理由で 別のプロフィール(PDF と同時に撮っても ぶつからないように)
PNG_PROFILE_DIR = Path(os.environ.get("LOCALAPPDATA", Path.home())) / "monjan-card-png"

# PNG の大きさ:窓は カード(63×88mm)の 3倍の CSS ピクセル(card.js の fitPreview が 窓いっぱいに広げる)、
# それを 2倍の細かさで撮る → 1428×1996px(2026年12月15日に 66×92mm の 1496×2086px から もどした)。
# 2026年12月2日に(63×88mm で)撮って 余白なし・角は透明・約3MB・約6秒を確かめた
PNG_WINDOW_SIZE = (714, 998)
PNG_SCALE = 2

# カードのページが絵とフォントを読み終えるまで待つ時間(ミリ秒。ブラウザの中の時間)
PDF_WAIT_MS = 10000
# ブラウザが終わらないときに、あきらめるまでの秒数
PDF_TIMEOUT_SECONDS = 60
# ブラウザが終わってから、PDF が書き出されるのを待つ秒数と、確かめる間隔
PDF_WRITE_WAIT_SECONDS = 40
PDF_POLL_SECONDS = 0.5


# CPU 用に作ったモンスター(tools/make_cpu_monsters.py)の印。番号は付けない
CPU_PURPOSE = "CPU用"


def is_numbered(result: dict[str, Any]) -> bool:
    """No. を付けるモンスターか(撮り直し・CPU 用には付けない)。"""
    return not result.get("needs_retake") and result.get("purpose") != CPU_PURPOSE


def _numbered_folders(outputs_dir: Path) -> list[tuple[str, dict[str, Any]]]:
    """番号を付けるモンスターのフォルダ(作った順。すべての日)。"""
    return [(name, result) for name, result in iter_finished_outputs(outputs_dir) if is_numbered(result)]


def next_card_number(outputs_dir: Path, day: str | None = None) -> int:
    """これから作るモンスターの No.(通し番号。2026年12月10日に「その日の何体目か」から変えた。依頼者と決めた)。

    残っている No. のいちばん大きいものと、数えた数の大きいほう + 1(古い記録には No. がないため)。
    day は 前の呼び方の名残で 使わない。
    """
    folders = _numbered_folders(outputs_dir)
    saved = [(r.get("card") or {}).get("no") for _, r in folders]
    saved_max = max((n for n in saved if isinstance(n, int)), default=0)
    return max(saved_max, len(folders)) + 1


def card_number(outputs_dir: Path, out_name: str, result: dict[str, Any]) -> int | None:
    """そのモンスターの No.。残っていればそれ、なければ 全体で 何番目かを数える。番号なしは None。"""
    if not is_numbered(result):
        return None
    card = result.get("card") or {}
    saved = card.get("no")
    if isinstance(saved, int):
        return saved
    if card.get("pending"):   # 番号まち(pc_link)。数え直しで 仮の番号を 出さない
        return None
    if not OUTPUT_NAME_PATTERN.match(out_name or ""):
        return None
    names = [name for name, _ in _numbered_folders(outputs_dir)]
    return names.index(out_name) + 1 if out_name in names else None


def to_card(battle_monster: dict[str, Any], created_at: str = "", no: int | None = None) -> dict[str, Any]:
    """バトルに渡す形(battle.to_battle_monster)から、カードに載せる情報を作る。no は No.(なければ None)。"""
    source = battle_monster.get("source") or {}
    return {
        "id": battle_monster.get("id") or "",
        "name": battle_monster.get("name") or "",
        "element": battle_monster.get("attribute") or "",
        "attack": int(battle_monster.get("attack") or 0) // 1000,
        "hp": int(battle_monster.get("hp") or 0) // 1000,
        "animal": source.get("animal") or "",
        "object": source.get("object") or "",
        "description": battle_monster.get("description") or "",
        "image": battle_monster.get("image") or "",
        "created_at": created_at or "",
        "no": no,
    }


def pdf_command(browser: Path, url: str, out_path: Path) -> list[str]:
    """カードのページを PDF にする、ブラウザの起動のしかた。"""
    return [
        str(browser),
        "--headless",
        "--disable-gpu",
        "--no-first-run",
        f"--user-data-dir={PDF_PROFILE_DIR}",
        "--no-pdf-header-footer",                 # 日付・URL の行を入れない
        f"--virtual-time-budget={PDF_WAIT_MS}",   # 絵とフォントを読み終えるまで待つ
        f"--print-to-pdf={out_path}",
        url,
    ]


def png_command(browser: Path, url: str, out_path: Path) -> list[str]:
    """カードのページ(表の はめこみ)を PNG に撮る、ブラウザの起動のしかた。"""
    width, height = PNG_WINDOW_SIZE
    return [
        str(browser),
        "--headless",
        "--disable-gpu",
        "--no-first-run",
        "--hide-scrollbars",
        f"--user-data-dir={PNG_PROFILE_DIR}",
        f"--window-size={width},{height}",
        f"--force-device-scale-factor={PNG_SCALE}",
        "--default-background-color=00000000",   # カードの角の外を 透明に
        f"--virtual-time-budget={PDF_WAIT_MS}",   # 絵とフォントを読み終えるまで待つ
        f"--screenshot={out_path}",
        url,
    ]


# PNG が書き出されるのを待つ秒数(ふだんは 約2秒。早く失敗に気づいて やり直す)
PNG_WRITE_WAIT_SECONDS = 15
# 前のブラウザ(同じプロフィール)が 終わるのを待つ秒数
PROFILE_FREE_WAIT_SECONDS = 15
# 書き出されなかったときに やり直す回数
BROWSER_RETRIES = 1


def make_card_pdf(browser: Path, url: str, out_path: Path) -> None:
    """カードの PDF を作る。できなかったら RuntimeError。"""
    _run_browser(pdf_command(browser, url, out_path), out_path, "PDF", PDF_PROFILE_DIR, PDF_WRITE_WAIT_SECONDS)


def make_card_png(browser: Path, url: str, out_path: Path) -> None:
    """カードの PNG を撮る。できなかったら RuntimeError。"""
    _run_browser(png_command(browser, url, out_path), out_path, "PNG", PNG_PROFILE_DIR, PNG_WRITE_WAIT_SECONDS)


def profile_in_use(profile_dir: Path) -> bool:
    """そのプロフィールの ブラウザが まだ動いているか(Edge・Chrome は 動いているあいだ lockfile を 開いたままにする)。"""
    lock = profile_dir / "lockfile"
    if not lock.exists():
        return False
    try:
        with open(lock, "a"):
            return False
    except PermissionError:
        return True
    except OSError:
        return False


def _wait_profile_free(profile_dir: Path, timeout: float = PROFILE_FREE_WAIT_SECONDS) -> None:
    deadline = time.monotonic() + timeout
    while profile_in_use(profile_dir) and time.monotonic() < deadline:
        time.sleep(0.1)


def _run_browser(command: list[str], out_path: Path, kind: str, profile_dir: Path | None = None,
                 write_wait: float = PDF_WRITE_WAIT_SECONDS) -> None:
    """ブラウザを画面に出さずに動かし、out_path が書き出されるまで待つ。

    ※ 2026年12月10日:続けて撮ると、前のブラウザ(同じプロフィール)が 終わりきる前に 次を起動したとき、
      次のブラウザが 前のブラウザに 仕事を渡して すぐ終わり、PNG が書き出されなかった(1枚おきに 40秒 待って 失敗した)。
      起動の前に 前のブラウザが 終わるのを待ち(lockfile)、それでも 書き出されなければ 1回 やり直す
    """
    for attempt in range(BROWSER_RETRIES + 1):
        if profile_dir is not None:
            _wait_profile_free(profile_dir)
        out_path.unlink(missing_ok=True)   # 前のものが残っていると、できたかどうか分からないので消しておく
        try:
            subprocess.run(
                command,
                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                timeout=PDF_TIMEOUT_SECONDS, check=False,
            )
        except (OSError, subprocess.TimeoutExpired) as e:
            raise RuntimeError(f"ブラウザで {kind} を作れませんでした({e})") from e
        if _wait_for_file(out_path, write_wait):
            return
        if attempt < BROWSER_RETRIES:
            logger.info("ブラウザが %s を書き出さなかったので やり直します: %s", kind, out_path)
    raise RuntimeError(f"{kind} ができませんでした(ブラウザが {kind} を書き出さなかった)")


# カードの 見た目の元(ロゴ・マーク・CSS・JS・HTML)。これより前に 撮った PNG は 撮り直す
CARD_STATIC_DIR = Path(__file__).resolve().parent.parent / "static" / "card"


def card_design_mtime(card_dir: Path = CARD_STATIC_DIR) -> float:
    """カードの 見た目の元の いちばん新しい 更新時刻(ないときは 0)。"""
    times = [f.stat().st_mtime for f in card_dir.iterdir() if f.is_file()] if card_dir.is_dir() else []
    return max(times, default=0.0)


def card_png_is_fresh(png_path: Path, result_path: Path, card_dir: Path = CARD_STATIC_DIR) -> bool:
    """残っている PNG が 使えるか。

    result.json(名前を選び直すと 新しくなる)と カードの 見た目の元(2026年12月10日に足した。
    ロゴを 清書したとき、前のロゴの PNG が そのまま 使われ続けた)の どちらよりも あとに 撮ったか。
    """
    if not png_path.is_file() or png_path.stat().st_size == 0:
        return False
    shot = png_path.stat().st_mtime
    if shot < card_design_mtime(card_dir):
        return False
    return not result_path.is_file() or shot >= result_path.stat().st_mtime


def card_png_filename(no: int | None) -> str:
    """ほぞんするときの ファイル名(No. 入り。番号なしは card)。"""
    return f"monjan-card-{no:04d}.png" if isinstance(no, int) else "monjan-card.png"


def _wait_for_file(path: Path, timeout: float) -> bool:
    """ファイルができて、大きさが変わらなくなるまで待つ。

    ※ 2026年11月9日:Edge は起動したコマンドがすぐに終わり、PDF は裏の Edge があとから書き出す(約8秒後)。
      終わってすぐに確かめると、まだ PDF がなかった
    """
    deadline = time.monotonic() + timeout
    last_size = -1
    while time.monotonic() < deadline:
        size = path.stat().st_size if path.is_file() else 0
        if size > 0 and size == last_size:
            return True
        last_size = size
        time.sleep(PDF_POLL_SECONDS)
    return False
