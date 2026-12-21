"""いま遊んでいるモンスターの記録(photo_id ごと。サーバーを再起動すると消える)と、モンスターの探し方。

    name_choices :選べる名前の候補(判定が終わったときに決まる)
    chosen_names :子供がスマホで選んだ名前
    photo_outputs:保存先のフォルダ(名前を選んだときに result.json を書きかえるためと、絵を返すため)
"""

from __future__ import annotations

import logging
import stat
import threading
from typing import Any, Callable

from fastapi import HTTPException

from . import config
from .battle import output_image_url
from .env import env_flag
from .openai_client import MAX_IMAGE_CANDIDATES
from .image_store import same_pixels, save_image
from .storage import MONSTER_NAME, OUTPUT_NAME_PATTERN, candidate_name, monster_path, read_result, write_result
from .uploads import check_photo_id

logger = logging.getLogger(__name__)

name_choices: dict[str, list[str]] = {}
chosen_names: dict[str, str] = {}
photo_outputs: dict[str, str] = {}
# 古い作品の再戦・再印刷は保存先のフォルダ名を使う。写真IDの対応は直近だけ残す。
RECENT_PHOTOS = 128

# result.json を 読んで書きかえる処理は 1つずつ(名前えらび・絵の候補の保存・すがたえらびが 別のスレッドで重なっても 消し合わないように)
_result_lock = threading.Lock()
_image_lock = threading.Lock()


def edit_result(out_name: str, change: Callable[[dict[str, Any]], None]) -> bool:
    """outputs/<フォルダ>/result.json を読み、`change` で書きかえて保存する。読めなければ False(処理は止めない)。"""
    out_dir = config.OUTPUTS_DIR / out_name
    with _result_lock:
        try:
            data = read_result(out_dir)
            if data is None:
                return False
            change(data)
            write_result(out_dir, data)
            return True
        except Exception as e:
            logger.warning("result.json を書きかえられませんでした(処理は続けます): %s", e)
            return False


def remember_name_choices(photo_id: str, monster: dict) -> list[str]:
    """選べる名前の候補を覚えて返す。採用した名前を先頭にし、チェックに合格した候補を後ろに並べる。"""
    choices = [monster.get("monster_name", "")]
    for c in monster.get("name_candidates") or []:
        if c.get("ok") and c.get("name") and c["name"] not in choices:
            choices.append(c["name"])
    choices = [c for c in choices if c]
    name_choices[photo_id] = choices
    chosen_names.pop(photo_id, None)
    while len(name_choices) > RECENT_PHOTOS:
        oldest = next(iter(name_choices))
        del name_choices[oldest]
        chosen_names.pop(oldest, None)
        photo_outputs.pop(oldest, None)
    return choices


def apply_chosen_name(photo_id: str, monster: dict) -> None:
    """子供が選んだ名前があれば、モンスターの名前をそれにする。"""
    chosen = chosen_names.get(photo_id)
    if chosen:
        monster["monster_name"] = chosen
        monster["name_chosen_by_child"] = True


def save_chosen_name(out_name: str, name: str) -> bool:
    """選んだ名前を result.json に書き、保存できたか返す。"""
    def change(data: dict[str, Any]) -> None:
        data["monster"]["monster_name"] = name
        data["monster"]["name_chosen_by_child"] = True

    return edit_result(out_name, change)


def save_candidate(out_name: str, index: int, png: bytes) -> bool:
    """1枚目の控えで受付を開始。確定後に描き終わった絵は、料金と生成記録だけを残す。"""
    with _image_lock:
        if not env_flag("KEEP_CANDIDATES"):
            marker = config.UPLOADS_DIR / f"{out_name}.candidates"
            if index == 0:
                marker.touch()
            elif not marker.is_file():
                return False
        (config.OUTPUTS_DIR / out_name / candidate_name(index)).write_bytes(png)
        return True


def finish_candidates(out_name: str, expected: int | None = None) -> None:
    """今回の一時保存の印があり、選択した絵が原寸で保存済みのときだけ整理する。"""
    if not OUTPUT_NAME_PATTERN.fullmatch(out_name):
        return
    folder = config.OUTPUTS_DIR / out_name
    marker = config.UPLOADS_DIR / f"{out_name}.candidates"
    with _image_lock:
        try:
            if not marker.is_file() or marker.is_symlink():
                return
            info = folder.lstat()
            if not stat.S_ISDIR(info.st_mode) or getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT:
                return
            # 選択の送信が保存より先に届いたときも、次の巡回で別の絵を消さない。
            if expected is not None:
                marker.write_text(str(expected), encoding="ascii")
            selection = marker.read_text(encoding="ascii")
            result = read_result(folder)
            if not isinstance(result, dict) or not result:
                return
            index = result.get("chosen_image", 0)
            if index not in range(MAX_IMAGE_CANDIDATES + 1) or (selection and selection != str(index)):
                return
            chosen = folder / candidate_name(index)
            image = monster_path(folder)
            original = chosen.read_bytes()
            if not original or not (original == image.read_bytes() or same_pixels(original, image)):
                return
            # 確認に使った1枚を最後に消す。使用中のファイルがあったら次の巡回で再試行する。
            for i in range(MAX_IMAGE_CANDIDATES + 1):
                if i != index:
                    (folder / candidate_name(i)).unlink(missing_ok=True)
            chosen.unlink()
            marker.unlink()
        except (OSError, UnicodeError) as e:
            logger.warning("候補を整理できませんでした (%s): %s", out_name, e)


def choose_image(out_name: str, index: int) -> None:
    """「ほかの すがた」で選んだ絵を原画として保存し、result.json に `chosen_image` を残す。

    0 は 1枚目(candidate_0.png の控え)。更新後はサムネイルとカードが作り直される。
    候補のファイルがなければ FileNotFoundError。
    """
    out_dir = config.OUTPUTS_DIR / out_name
    src = out_dir / candidate_name(index)

    def change(data: dict[str, Any]) -> None:
        data["chosen_image"] = index

    with _image_lock:
        if not 0 <= index <= MAX_IMAGE_CANDIDATES or not src.is_file():
            raise FileNotFoundError(src.name)
        save_image(out_dir / MONSTER_NAME, src.read_bytes())
        if not edit_result(out_name, change):
            raise OSError("選んだ絵を記録できませんでした")


def find_monster(monster_id: str) -> tuple[str, dict[str, Any], str | None]:
    """photo_id か outputs/ のフォルダ名から、モンスターの記録を探す。

    戻り値は (outputs/ のフォルダ名, result.json の中身, 絵の URL)。
    絵の URL は、フォルダ名で探したときだけ /api/output-image/<フォルダ名>(photo_id のときは None = いま作った絵)。
    result.json を読むので、`run_in_threadpool` で呼ぶ。
    """
    if OUTPUT_NAME_PATTERN.match(monster_id or ""):
        result = read_result(config.OUTPUTS_DIR / monster_id)
        if result is None:
            raise HTTPException(status_code=404, detail="そのモンスターは見つかりませんでした")
        return monster_id, result, output_image_url(monster_id)

    out_name = photo_outputs.get(check_photo_id(monster_id))
    result = read_result(config.OUTPUTS_DIR / out_name) if out_name else None
    if result is None:
        raise HTTPException(status_code=404, detail="その写真のモンスターは見つかりませんでした")
    return out_name, result, None
