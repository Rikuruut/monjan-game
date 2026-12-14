"""説明文の質(2026年12月8日):場所の言葉を短くする・技の案の欄・依頼文の決まり。API は呼ばない。"""

from app.prompts import build_describe_prompt, describe_place, fusion_part_place
from app.recognizer import MonsterDetails
from app.validator import MAX_DESCRIPTION_IDEA, validate_monster


def test_describe_place_drops_brackets_and_extra_words():
    assert describe_place("胸・おなか(よろいのように)") == "胸"
    assert describe_place("鼻・牙") == "鼻"
    assert describe_place("背中の殻(よろいのように)") == "背中の殻"
    assert describe_place("しっぽ") == "しっぽ"
    assert describe_place("") == ""
    assert describe_place(None) == ""


def test_prompt_uses_short_place_words():
    place = fusion_part_place("ハチ", "armor")
    assert "(よろいのように)" in place   # 画像向けの くわしい言葉
    text = build_describe_prompt("ハチ", "電池", place, "金属のでっぱり", "body", element="雷")
    assert "(よろいのように)" not in text
    assert "「胸」" in text and "胸・おなか" not in text


def test_prompt_has_new_rules():
    text = build_describe_prompt("ライオン", "はさみ", "前足", "刃", "weapon", element="火")
    assert "description_idea" in text
    assert "技は1つだけ" in text
    assert "〜を 〜にして" in text            # 作り方を書かない
    # 「動きを止める」など どれにも使える終わり方に たよらない、の行は 2026年12月14日に 友人が わざと外した
    assert "動きを止める" not in text
    assert "グロそうな言葉は書かない" in text
    assert "タイプ・力(火)" in text
    assert "たたかいかた" in text


def test_prompt_type_line_only_with_type():
    text = build_describe_prompt("ライオン", "はさみ", "前足", "刃", "weapon")
    assert "タイプ・力(" not in text
    text = build_describe_prompt("ライオン", "フィギュア", power="炎", character="clear", element="草")
    assert "タイプ・力(草、炎)" in text


def test_idea_comes_before_description_in_schema():
    fields = list(MonsterDetails.model_fields)
    assert fields.index("description_idea") < fields.index("description")


def _raw(**kw):
    raw = {"needs_retake": False, "has_person": False, "retake_reason": "", "object_name": "はさみ",
           "element": "火", "monster_name": "ドライオン", "name_candidates": ["ドライオン"],
           "description": "刃をシャキンと鳴らして相手のこうげきを切りはらう。前足が自まんだ!",
           "special_move_candidates": []}
    raw.update(kw)
    return raw


def test_idea_is_kept_and_cut():
    monster, _ = validate_monster(_raw(description_idea="切る → 刃で切りはらう → こうげきが とどかない"), "ライオン",
                                  with_design_plan=False)
    assert monster["description_idea"] == "切る → 刃で切りはらう → こうげきが とどかない"
    monster, _ = validate_monster(_raw(description_idea="あ" * 200), "ライオン", with_design_plan=False)
    assert len(monster["description_idea"]) == MAX_DESCRIPTION_IDEA
    monster, _ = validate_monster(_raw(), "ライオン", with_design_plan=False)
    assert monster["description_idea"] == ""


def test_idea_with_character_name_is_dropped():
    monster, _ = validate_monster(_raw(character="clear", character_names=["ワドルディ"],
                                       description_idea="ワドルディの動き → たたく"), "ライオン",
                                  with_design_plan=False)
    assert monster["description_idea"] == ""
