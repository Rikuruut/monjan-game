"""タイプごとのエフェクト(2026年12月3日。prompts.ELEMENT_EFFECTS)のテスト。API は呼ばない。"""

from __future__ import annotations

import pytest

from app.prompts import (AQUATIC_ANIMALS, ELEMENT_EFFECTS, ELEMENTS, QUICK_CHECK_INSTRUCTIONS, DESCRIBE_INSTRUCTIONS,
                         build_describe_prompt, build_image_prompt, element_effect_line, element_effect_text,
                         element_guard_line)
from app.recognizer import MonsterDetails, QuickCheck

PLAN = {"fusion_part": "arm", "fusion_style": "weapon", "object_part": "刃"}


def simple(animal: str, element: str, **kw) -> str:
    return build_image_prompt(animal, "はさみ", element, PLAN, prompt_style="simple", **kw)


def test_every_element_but_mu_has_effect():
    assert set(ELEMENT_EFFECTS) == set(ELEMENTS) - {"無"}


@pytest.mark.parametrize("element", [e for e in ELEMENTS if e != "無"])
def test_effect_line_and_guard_in_prompt(element):
    prompt = simple("ライオン", element)
    assert element_effect_line("ライオン", element).strip() in prompt
    assert element_guard_line(element).strip() in prompt
    # エフェクトは 取り込みの行のあと・画風の行より前
    assert prompt.index("「刃」") < prompt.index(f"{element}タイプなので") < prompt.index("画風は")


@pytest.mark.parametrize("element", ["無", "", "あつい"])
def test_no_effect(element):
    prompt = simple("ライオン", element)
    assert "タイプなので" not in prompt and "エフェクト" not in prompt
    assert prompt == simple("ライオン", "")   # 無は いままでと同じ絵


def test_aquatic_animals_use_water_text():
    assert "サメ" in AQUATIC_ANIMALS
    assert "泡" in element_effect_text("サメ", "火") and "炎" not in element_effect_text("サメ", "火")
    assert "炎" in element_effect_text("ライオン", "火")
    assert "足もと" not in element_effect_text("サメ", "土")
    # 水の中の水タイプは 背景の泡にまぎれないよう 泡を使わず、風の うず とも 形を分ける
    assert "泡" not in element_effect_text("サメ", "水") and "光る" in element_effect_text("サメ", "水")
    assert "うず" not in element_effect_text("サメ", "水")


@pytest.mark.parametrize("word", ["ほとばし", "全身", "包", "画面", "巨大", "大きな"])
def test_effect_text_avoids_strong_words(word):
    for land, water in ELEMENT_EFFECTS.values():
        assert word not in land and word not in water


@pytest.mark.parametrize("element", ["草", "闇", "光"])
def test_color_keeping_note(element):
    # 草で たてがみが緑・闇で 体が黒 になったので、文の中にも 体の色は そのまま と書く(2026年12月3日)
    for text in ELEMENT_EFFECTS[element]:
        assert "色は そのまま" in text


def test_guard_line_is_not_hikaeme_anymore():
    # 「中くらい」に上げた(2026年12月3日):ひかえめ の言葉は外し、顔と体・画面全体の縛りは残す
    line = element_guard_line("火")
    assert "ひかえめ" not in line and "顔と体を かくさず" in line and "画面全体を 覆わない" in line


def test_effect_replaces_power_line_without_photo():
    kw = dict(use_photo=False, generic_look="黄色と黒", generic_power="電気")
    with_effect = build_image_prompt("ウサギ", "絵", "雷", {"fusion_part": "back"}, **kw)
    assert "ほとばしっている" not in with_effect and "雷タイプなので" in with_effect
    no_effect = build_image_prompt("ウサギ", "絵", "無", {"fusion_part": "back"}, **kw)
    assert "電気が ほとばしっている" in no_effect


def test_detailed_prompt_unchanged_by_element():
    a = build_image_prompt("ライオン", "はさみ", "火", PLAN, prompt_style="detailed")
    assert a == build_image_prompt("ライオン", "はさみ", "", PLAN, prompt_style="detailed")


def test_element_moved_to_quick_check():
    # すぐ要る判定は 物のタイプだけを答える(タイプは element_rule が 物 → 動物 → くじ で決める)
    assert "object_element" in QuickCheck.model_fields and "element" not in MonsterDetails.model_fields
    assert "物のタイプ(object_element)" in QUICK_CHECK_INSTRUCTIONS
    assert "タイプ(element)" not in DESCRIBE_INSTRUCTIONS


def test_describe_prompt_tells_element():
    assert "タイプは「雷」" in build_describe_prompt("ハチ", "電池", element="雷")
    assert "タイプは" not in build_describe_prompt("ハチ", "電池", element="無")
