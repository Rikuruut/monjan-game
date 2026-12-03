"""タイプの決め方 物 → 動物 → くじ(2026年12月3日。app/element_rule.py)のテスト。API は呼ばない。"""

from __future__ import annotations

import random
from collections import Counter

import pytest

from app.animals import ALL_ANIMALS
from app.element_rule import (ANIMAL_ELEMENTS, OBJECT_ELEMENTS, RANDOM_WEIGHTS, animal_element_choices, decide_element,
                              random_element)
from app.prompts import ELEMENTS, QUICK_CHECK_INSTRUCTIONS, QUICK_CHECK_PROMPT, RECOGNIZE_INSTRUCTIONS
from app.recognizer import StepResult, apply_element


def test_object_wins_over_animal():
    # 水の生き物 × 電池 → 物の 雷
    assert decide_element("サメ", "雷") == ("雷", "object")


@pytest.mark.parametrize("object_element", ["none", "", None, "無", "でんき"])
def test_animal_when_object_unknown(object_element):
    assert decide_element("サメ", object_element) == ("水", "animal")
    assert decide_element("フクロウ", object_element) == ("闇", "animal")


@pytest.mark.parametrize("animal, choices", [("ティラノサウルス", {"火", "土"}), ("クラゲ", {"水", "光"})])
def test_animal_with_two_choices_picks_both(animal, choices):
    # 候補が2つの動物は その中から くじ(2026年12月3日。依頼者と決めた)
    rng = random.Random(3)
    picked = Counter(decide_element(animal, "none", rng) for _ in range(400))
    assert {e for e, _ in picked} == choices and {s for _, s in picked} == {"animal"}
    assert all(n > 150 for n in picked.values())   # 半々くらい
    assert decide_element(animal, "雷") == ("雷", "object")   # 物が はっきりしていれば 物が優先


@pytest.mark.parametrize("animal", ["ネコ", "ハムスター", "カイコ", "ドラゴン(自由入力)"])
def test_random_when_both_unknown(animal):
    element, source = decide_element(animal, "none", random.Random(1))
    assert source == "random" and element in ELEMENTS


def test_random_mu_is_half():
    rng = random.Random(20261203)
    counts = Counter(random_element(rng) for _ in range(85_000))
    # 8タイプ 1・無 0.5 → 無は 約 0.5 / 8.5、ほかは 約 1 / 8.5
    assert set(counts) == set(ELEMENTS)
    assert counts["無"] / 85_000 == pytest.approx(0.5 / 8.5, abs=0.006)
    assert counts["火"] / 85_000 == pytest.approx(1 / 8.5, abs=0.008)
    assert RANDOM_WEIGHTS["無"] == 0.5


def test_animal_table_uses_known_animals_and_types():
    names = {a.name for a in ALL_ANIMALS}
    assert set(ANIMAL_ELEMENTS) <= names
    for animal, value in ANIMAL_ELEMENTS.items():
        choices = (value,) if isinstance(value, str) else value
        assert choices and set(choices) <= set(ELEMENTS), animal
        assert animal_element_choices(animal) == tuple(choices)
    # すみかが はっきりしない動物だけが 表にない
    assert names - set(ANIMAL_ELEMENTS) == {"ネコ", "ハムスター", "カイコ"}


def test_object_elements_exclude_mu():
    assert "無" not in OBJECT_ELEMENTS and len(OBJECT_ELEMENTS) == 8


def test_apply_element_sets_raw():
    check = StepResult({"object_element": "火"}, 0.0, "m")
    assert apply_element(check, "サメ") == "object" and check.raw["element"] == "火"
    check = StepResult({"object_element": "none"}, 0.0, "m")
    assert apply_element(check, "サメ") == "animal" and check.raw["element"] == "水"
    assert apply_element(StepResult(None, 0.0, "m"), "サメ") == ""


def test_quick_check_asks_object_element_only():
    assert "物のタイプ(object_element)" in QUICK_CHECK_INSTRUCTIONS and "object_element" in QUICK_CHECK_PROMPT
    assert "色・素材・形" in QUICK_CHECK_INSTRUCTIONS
    # 詳しいプロンプト(detailed)の判定は これまでどおり タイプ(element)を答える
    assert "タイプ(element)" in RECOGNIZE_INSTRUCTIONS
