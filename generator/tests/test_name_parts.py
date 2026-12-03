"""モンスター名の部品の辞書(app/name_parts.py)のテスト。2026年12月4日。API は呼ばない(料金0円)。"""

import re

import pytest

from app.animals import ALL_ANIMALS
from app.name_parts import (ANIMAL_PARTS, CREATURE_PARTS, FEATURE_PARTS, POWER_PARTS, animal_parts,
                            creature_parts, feature_parts)
from app.prompts import CHARACTER_POWERS, build_describe_prompt, build_name_test_prompt
from app.validator import check_monster_name

_KATAKANA = re.compile(r"^[ァ-ヴー]{2,6}$")


def _all_parts():
    yield from ((k, p) for k, parts in ANIMAL_PARTS.items() for p in parts)
    yield from ((k, p) for k, parts in POWER_PARTS.items() for p in parts)
    yield from ((a[0], p) for a, parts in CREATURE_PARTS for p in parts)
    yield from ((a[0], p) for a, parts in FEATURE_PARTS for p in parts)


def test_every_animal_has_parts():
    assert {a.name for a in ALL_ANIMALS} == set(ANIMAL_PARTS)
    for name, parts in ANIMAL_PARTS.items():
        assert 3 <= len(parts) <= 5 and len(set(parts)) == len(parts), name


def test_every_power_has_parts():
    assert set(POWER_PARTS) == set(CHARACTER_POWERS)


def test_parts_are_short_katakana_and_pass_name_check():
    for key, part in _all_parts():
        assert _KATAKANA.match(part), (key, part)
        assert check_monster_name(part) == "", (key, part)   # 小さい字の続き・NG の言葉がない


def test_animal_parts_aliases():
    assert animal_parts("鷹") == ANIMAL_PARTS["タカ"]
    assert animal_parts("らいおん") == ANIMAL_PARTS["ライオン"]
    assert animal_parts("ユニコーン") == ()


@pytest.mark.parametrize("creature, animal, expected", [
    ("恐竜", "タカ", ("恐竜", ("ザウルス", "ダイノ", "レックス"))),
    ("ねこ", "ゴリラ", ("ねこ", ("ニャン", "フェリス"))),
    ("猫", "ネコ", None), ("ねこ", "ネコ", None), ("ウサギ", "ウサギ", None),
    ("ペンギン", "タカ", ("ペンギン", ())), ("", "タカ", None),
])
def test_creature_parts(creature, animal, expected):
    assert creature_parts(creature, animal) == expected


@pytest.mark.parametrize("feature, expected", [
    ("大きなトゲが何列も並ぶ", ("スパイク", "ニードル")), ("ごつごつした小さなうろこ", ("スケイル",)),
    ("丸い車輪が下に並ぶ", ("ホイール",)), ("かたい板が重なった形", ("プレート", "アーマ")),
    ("四角いブロックの形", ()), ("太い角が1本", ("ホーン",)), ("なめらかな丸い形", ()),
])
def test_feature_parts(feature, expected):
    assert feature_parts(feature) == expected


def test_describe_prompt_has_animal_parts():
    text = build_describe_prompt("ライオン", "はさみ")
    assert "「ライオン」の側の音は、次の部品から選んでください:レオ・ライ・ガオ・キング・レオン。" in text
    assert "物の名前を そのまま つないだだけの名前" in text


def test_describe_prompt_character_no_object_side_line():
    text = build_describe_prompt("タカ", "フィギュア", character="clear", power="炎")
    assert "ホーク・タカ・ファルコ" in text
    assert "物の名前を そのまま つないだだけ" not in text   # 物の側は 材料の段落で頼む
    carrier = build_describe_prompt("タカ", "ふでばこ", character="unclear", carrier=True)
    assert "物の名前を そのまま つないだだけ" in carrier


def test_free_animal_has_no_animal_paragraph():
    text = build_describe_prompt("ユニコーン", "はさみ")
    assert "の側の音は" not in text and "物の名前を そのまま つないだだけ" in text


def test_name_test_prompt_has_parts():
    assert "ホーク・タカ・ファルコ" in build_name_test_prompt("タカ", "はさみ")
