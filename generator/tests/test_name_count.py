"""名前の候補を いつも3つ 出す(2026年12月4日。依頼者:2つしか出なかった)のテスト。API は呼ばない(料金0円)。

依頼文で 5つ 頼み、validator が 合格した良い順の3つを使う。「リュウザウルス」の「ウザ」は 悪口とみなさない。
"""

from app import session
from app.prompts import NAME_COUNT_LINE, build_describe_prompt, build_name_test_prompt
from app.validator import NAME_SHOW_COUNT, check_monster_name, choose_monster_name, validate_monster

CHECK = {"needs_retake": False, "retake_reason": "", "has_person": False, "object_name": "はさみ",
         "object_part": "", "object_sub_part": "", "character": "none"}


def test_prompts_ask_five():
    assert "5つ" in NAME_COUNT_LINE
    assert NAME_COUNT_LINE in build_describe_prompt("ゴリラ", "はさみ")
    assert NAME_COUNT_LINE in build_name_test_prompt("ゴリラ", "はさみ")
    assert "に3つ" not in build_name_test_prompt("ゴリラ", "はさみ")


def test_zaurusu_is_not_uza():
    assert check_monster_name("リュウザウルス") == ""
    assert check_monster_name("ゾウザウルス") == ""
    assert check_monster_name("ウザゴリ") != ""   # ふつうの「ウザ」は これまでどおり はじく


def test_three_shown_even_if_some_fail():
    cands = ["リュウバカ", "リュウスケイル", "リュウバーン", "オーアフレア", "リュウガロス"]
    _, checked, _ = choose_monster_name(cands, cands[1], "リュウグウノツカイ", "フィギュア")
    assert [c["name"] for c in checked if c["ok"]] == ["リュウスケイル", "リュウバーン", "オーアフレア"]
    assert checked[4]["reason"] == "予備(4つ目より後ろ)"


def test_duplicate_name_counts_once():
    _, checked, _ = choose_monster_name(["ゴリザー", "ゴリザー", "コングシザー", "バルクチョキ"], "ゴリザー", "ゴリラ", "はさみ")
    assert [c["ok"] for c in checked] == [True, False, True, True]


def test_choices_for_pc_are_three():
    raw = {**CHECK, "name_candidates": ["ゴリザー", "バカゴリ", "コングシザー", "バルクチョキ", "ガロカット"],
           "monster_name": "ゴリザー"}
    monster, _ = validate_monster(raw, "ゴリラ", with_design_plan=False)
    choices = session.remember_name_choices("test-photo", monster)
    assert len(choices) == NAME_SHOW_COUNT == 3
    assert set(choices) == {"ゴリザー", "コングシザー", "バルクチョキ"}
