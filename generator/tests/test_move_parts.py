"""必殺技の名前(app/move_parts.py・prompts.special_move_paragraph・validator.choose_special_move)のテスト。
2026年12月8日。API は呼ばない(料金0円)。"""

import re

import pytest

from app.battle import demo_battle_monster, to_battle_monster
from app.move_parts import ACTION_WORDS, ELEMENT_MOVE_WORDS, MOVE_WORD_MAX, MOVE_WORD_MIN, element_move_words
from app.prompts import ELEMENTS, build_describe_prompt
from app.validator import (check_special_move, choose_special_move, normalize_special_move,
                           validate_monster)

_KATAKANA = re.compile(rf"^[ァ-ヴー]{{{MOVE_WORD_MIN},{MOVE_WORD_MAX}}}$")


def test_every_element_has_words():
    assert set(ELEMENT_MOVE_WORDS) == set(ELEMENTS)
    for element, words in ELEMENT_MOVE_WORDS.items():
        assert 5 <= len(words) and len(set(words)) == len(words), element


def test_words_are_katakana():
    for word in [w for words in ELEMENT_MOVE_WORDS.values() for w in words] + list(ACTION_WORDS):
        assert _KATAKANA.match(word), word
    assert len(set(ACTION_WORDS)) == len(ACTION_WORDS)


def test_unknown_element_uses_neutral_words():
    assert element_move_words("") == ELEMENT_MOVE_WORDS["無"]
    assert element_move_words("でんき") == ELEMENT_MOVE_WORDS["無"]


@pytest.mark.parametrize("raw, expected", [
    ("ピーコック・スマッシュ", "ピーコック・スマッシュ"),
    ("ピーコック･スマッシュ!", "ピーコック・スマッシュ"),
    (" ピーコック スマッシュ！ ", "ピーコック・スマッシュ"),
    ("ピーコック・・スマッシュ", "ピーコック・スマッシュ"),
])
def test_normalize(raw, expected):
    assert normalize_special_move(raw) == expected


@pytest.mark.parametrize("move, object_name, ok", [
    ("ピーコック・スマッシュ", "テニスボール", True),
    ("フェザーショット・ブルーム", "テニスボール", True),   # 小さい字の続き(ョッ)も 技名では よい
    ("テニスボール・リーフ", "テニスボール", False),       # 物の名前 そのまま(依頼者が直したかった形)
    ("ハサミカット・ゲイル", "はさみ", False),              # ひらがなの物の名前も カタカナで比べる
    ("スマッシュ", "", False),                              # 1語だけ
    ("ア・スマッシュ", "", False),                          # 短すぎる
    ("スーパーウルトラスマッシュ・ブルーム", "", False),    # 1語が長すぎる
    ("ライトニング・フレア", "", True),
    ("Smash・ブルーム", "", False),
    ("ブルーム・ブルーム", "", False),
    ("", "", False),
])
def test_check_special_move(move, object_name, ok):
    assert (check_special_move(move, object_name) == "") is ok


def test_total_length_limit():
    assert check_special_move("スパイラルスピン・ライトニング") == ""        # 8 + 6 = 14 まで よい
    assert check_special_move("スパイラルスピン・インフェルノス") == "14文字をこえている"   # 8 + 7 = 15


def test_choose_first_passing_and_hide_character_names():
    move, checked, notes = choose_special_move(
        ["テニスボール・リーフ", "ワドルスマッシュ・ブルーム", "ピーコック・スマッシュ", "フェザー・ブルーム"],
        "テニスボール", banned=["ワドル"])
    assert move == "ピーコック・スマッシュ"
    assert [c["ok"] for c in checked] == [False, False, True]   # 4つ目は 見ない(3つまで)
    assert checked[1]["name"] == "(キャラクターの名前)"
    assert "ワドル" not in "".join(notes)


def test_choose_none_passing_is_empty():
    move, _, notes = choose_special_move(["テニスボール・リーフ"], "テニスボール")
    assert move == "" and any("いつもの名前" in n for n in notes)
    assert choose_special_move(None)[0] == ""


def test_validate_monster_keeps_special_move():
    raw = {"object_name": "テニスボール", "element": "草", "name_candidates": ["ピーコガオ"],
           "description": "テニスボールを うちかえす。", "special_move_candidates": ["ピーコック・スマッシュ!"]}
    monster, _ = validate_monster(raw, "クジャク", with_design_plan=False)
    assert monster["special_move"] == "ピーコック・スマッシュ"
    assert validate_monster(None)[0]["special_move"] == ""
    # バトルに渡す
    assert to_battle_monster("x", {"monster": monster})["special_move"] == "ピーコック・スマッシュ"
    assert to_battle_monster("x", {"monster": {}})["special_move"] == ""
    assert demo_battle_monster()["special_move"]


def test_describe_prompt_has_special_move_paragraph():
    text = build_describe_prompt("クジャク", "テニスボール", "背中", "フェルトの毛", "weapon", element="草")
    assert "special_move_candidates" in text
    assert "ブルーム・フォレスト・ヴァイン" in text                 # タイプのことば
    assert "クジャ・ピーコ・パヴォ" in text                          # 動物の部品
    assert "取り込んだ「フェルトの毛」" in text
    assert "「テニスボール」の名前を そのまま使ったり" in text
    assert "必殺技の名前にも使いません" not in text
    character = build_describe_prompt("タカ", "フィギュア", character="clear", element="火")
    assert "必殺技の名前にも使いません" in character and "フレア・ブレイズ" in character
