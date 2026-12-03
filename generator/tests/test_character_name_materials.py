"""キャラクターに関わる物の モンスター名の材料(力・もとの生き物・ありふれた特徴)のテスト。

2026年12月4日。依頼者と決めた:物の種類(フィギュア など)の音だけだと どのフィギュアでも同じ名前になるので、
物の側の材料を 力・生き物・特徴から取らせ、物の種類の音は使わない。API は呼ばない(料金0円)。
"""

import pytest

from app.prompts import build_describe_prompt
from app.validator import choose_monster_name, kind_sound_words, validate_monster

CHECK = {"needs_retake": False, "retake_reason": "", "has_person": False, "object_name": "フィギュア",
         "object_part": "", "object_sub_part": ""}


@pytest.fixture(autouse=True)
def photo_mode(monkeypatch):
    monkeypatch.delenv("CHARACTER_MODE", raising=False)


# ----------------------------------------------------------------------
# 名前・説明の依頼文
# ----------------------------------------------------------------------
def test_materials_in_prompt():
    text = build_describe_prompt("タカ", "フィギュア", power="炎", character="clear",
                                 creature="恐竜", feature="大きなトゲが何列も並ぶ")
    assert "物の種類の言葉(「フィギュア」)の音を使いません" in text
    assert "- 力(炎):フレア・ブレイズ・バーン" in text
    assert "- もとになった生き物(恐竜):ザウルス・ダイノ・レックス" in text
    assert "- 形の特徴(大きなトゲが何列も並ぶ):スパイク・ニードル" in text
    assert "「タカか、上の材料のどれかが分かる」" in text


def test_materials_unclear_too():
    text = build_describe_prompt("ゾウ", "人形", character="unclear", creature="ネコ")
    assert "- もとになった生き物(ネコ):ニャン・フェリス" in text and "- 力" not in text and "- 形の特徴" not in text


def test_creature_same_as_animal_is_skipped():
    text = build_describe_prompt("ネコ", "ぬいぐるみ", power="炎", character="clear", creature="猫")
    assert "もとになった生き物" not in text and "- 力(炎)" in text


def test_power_outside_list_is_skipped():
    text = build_describe_prompt("ネコ", "ぬいぐるみ", power="none", character="clear", feature="ふさふさの毛")
    assert "- 力" not in text and "- 形の特徴(ふさふさの毛):ファー・モフ" in text


def test_material_without_parts_is_passed_as_word():
    text = build_describe_prompt("タカ", "人形", character="clear", creature="ペンギン", feature="ギザギザの形")
    assert "- もとになった生き物:ペンギン(英語や" in text and "- 形の特徴:ギザギザの形(英語や" in text


def test_no_materials():
    text = build_describe_prompt("ゴリラ", "絵", character="clear")
    assert "音を使いません" in text and "形や雰囲気から" in text and "読みかえて" not in text


def test_ordinary_thing_unchanged():
    text = build_describe_prompt("ゴリラ", "はさみ", power="炎", character="none", creature="恐竜", feature="トゲ")
    assert "音を使いません" not in text and "もとになった生き物" not in text


def test_carrier_object_may_use_its_sound():
    text = build_describe_prompt("ゴリラ", "ふでばこ", character="unclear", creature="ネコ", carrier=True)
    assert "音を使いません" not in text and "もとになった生き物" not in text
    assert "物の種類(「ふでばこ」)としてだけ" in text   # キャラの名前を使わない行は そのまま


# ----------------------------------------------------------------------
# validator の後ろだて(物の種類の音の候補は 後ろへ回し、3つに足りないときだけ使う)
# ----------------------------------------------------------------------
@pytest.mark.parametrize("name, expected", [("フィギュア", ["フィギュア", "フィギ", "ギュア"]),
                                            ("ふぃぎゅあ", ["フィギュア", "フィギ", "ギュア"]),
                                            ("ドール", ["ドール"]), ("絵", []), ("人形", []), ("", [])])
def test_kind_sound_words(name, expected):
    assert kind_sound_words(name) == expected


def test_kind_sound_candidate_goes_behind():
    cands = ["タカギュア", "ダイノホーク", "フィギラホーク", "ブレイズホーク", "スパイクタカ"]
    name, checked, _ = choose_monster_name(cands, cands[0], "タカ", "フィギュア", [], kind_sound_words("フィギュア"))
    # タカギュア(おしり)・フィギラホーク(頭)は 後ろへ。ほかが3つあるので 出さない
    assert [c["ok"] for c in checked] == [False, True, False, True, True]
    assert checked[0]["reason"] == checked[2]["reason"] == "物の種類の音"
    assert name in ("ダイノホーク", "ブレイズホーク", "スパイクタカ")


def test_kind_sound_fills_up_to_three():
    for _ in range(20):
        name, checked, _ = choose_monster_name(["タカギュア", "ダイノホーク", "フィギラホーク"], "タカギュア",
                                               "タカ", "フィギュア", [], kind_sound_words("フィギュア"))
        assert all(c["ok"] for c in checked)   # 3つに足りないので 物の種類の音の候補も出す


def test_validate_monster_uses_kind_words_for_character_only():
    names = {"name_candidates": ["フィギラオン", "ダイノホーク", "バーンタカ", "ルクスホーク"], "monster_name": "フィギラオン"}
    raw = {**CHECK, **names, "character": "clear"}
    checked = validate_monster(raw, "タカ", with_design_plan=False)[0]["name_candidates"]
    assert [c["ok"] for c in checked] == [False, True, True, True]
    raw = {**CHECK, **names, "character": "none"}
    checked = validate_monster(raw, "タカ", with_design_plan=False)[0]["name_candidates"]
    assert [c["ok"] for c in checked] == [True, True, True, False]   # 4つ目は 予備
    assert checked[3]["reason"] == "予備(4つ目より後ろ)"


def test_validate_monster_carrier_keeps_kind_sound():
    raw = {**CHECK, "object_name": "コップ", "character": "unclear", "carrier_object": "コップ",
           "name_candidates": ["コップドン", "ゴリカップ"], "monster_name": "コップドン"}
    checked = validate_monster(raw, "ゴリラ", with_design_plan=False)[0]["name_candidates"]
    assert all(c["ok"] for c in checked)
