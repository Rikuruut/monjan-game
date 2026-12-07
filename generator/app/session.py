"""いま遊んでいるモンスターの記録(photo_id ごと。サーバーを再起動すると消える)と、モンスターの探し方。

    name_choices :選べる名前の候補(判定が終わったときに決まる)
    chosen_names :子供がスマホで選んだ名前
    photo_outputs:保存先のフォルダ(名前を選んだときに result.json を書きかえるためと、絵を返すため)
    candidate_counts:絵の候補(「ほかの すがた」)を いくつ作っているか(1枚目は数えない)
"""

from __future__ import annotations

import logging
import threading
from typing import Any, Callable

from fastapi import HTTPException

from . import config
from .battle import output_image_url
from .storage import MONSTER_NAME, OUTPUT_NAME_PATTERN, candidate_name, read_result, write_result
from .uploads import check_photo_id

logger = logging.getLogger(__name__)

name_choices: dict[str, list[str]] = {}
chosen_names: dict[str, str] = {}
photo_outputs: dict[str, str] = {}
candidate_counts: dict[str, int] = {}

# result.json を 読んで書きかえる処理は 1つずつ(名前えらび・絵の候補の保存・すがたえらびが 別のスレッドで重なっても 消し合わないように)
_result_lock = threading.Lock()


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
    return choices


def apply_chosen_name(photo_id: str, monster: dict) -> None:
    """子供が選んだ名前があれば、モンスターの名前をそれにする。"""
    chosen = chosen_names.get(photo_id)
    if chosen:
        monster["monster_name"] = chosen
        monster["name_chosen_by_child"] = True


def save_chosen_name(out_name: str, name: str) -> None:
    """画像ができたあとに選んだ名前を、保存した result.json に書く(失敗しても処理は続ける)。"""
    def change(data: dict[str, Any]) -> None:
        data["monster"]["monster_name"] = name
        data["monster"]["name_chosen_by_child"] = True

    edit_result(out_name, change)


def choose_image(out_name: str, index: int) -> None:
    """「ほかの すがた」で選んだ絵の候補を monster.png に写し、result.json に `chosen_image` を残す(2026年12月7日)。

    0 は 1枚目(candidate_0.png の控え)。カード・バトル・ギャラリー・印刷は monster.png を読むので そのまま動く。
    write_bytes で書くので 更新時刻が新しくなり、ギャラリーの thumb.webp・カードの card.png は 作り直される。
    候補のファイルがなければ FileNotFoundError。
    """
    out_dir = config.OUTPUTS_DIR / out_name
    src = out_dir / candidate_name(index)
    if not src.is_file():
        raise FileNotFoundError(src.name)
    (out_dir / MONSTER_NAME).write_bytes(src.read_bytes())

    def change(data: dict[str, Any]) -> None:
        data["chosen_image"] = index

    edit_result(out_name, change)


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
