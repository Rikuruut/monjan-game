"""体のつくりの型(2026年12月1日。47種類の動物)のテスト。API は呼ばない。"""

import pytest

from app import recognizer
from app.animals import ANIMALS
from app.prompts import (
    ANIMAL_FUSION_PARTS,
    AQUATIC_ANIMALS,
    AQUATIC_POSES,
    BACKGROUND_PLACE_INFO,
    BACKGROUND_PLACES,
    BODY_TYPES,
    BUG_POSES,
    BUG_VIEWS,
    MOLLUSK_POSES,
    PLACES_WITHOUT_SCENE,
    body_line,
    body_type,
    fusion_part_candidates,
    weapon_part,
)
from tests.test_fusion_parts import no_fixed_settings, plan_and_prompt  # noqa: F401(fixture を使う)

WATER_PLACES = {"海の中", "深い海の中", "サンゴ礁の海の中", "荒れた海の波の中", "氷の浮かぶ海の中"}


def test_every_animal_has_settings():
    # スマホの一覧の動物は、どれも型・取り込む場所・すみかを持つ(既定の「四本足」に落ちない)
    for animal in ANIMALS:
        assert animal in BODY_TYPES, animal
        assert animal in ANIMAL_FUSION_PARTS, animal
        assert animal in BACKGROUND_PLACES, animal


def test_weapon_part_is_one_of_the_candidates():
    # 武器の場所が、その動物の取り込める場所の中にある(ないと場所の言葉が空になり、取り込みの行が消える)
    for animal in ANIMALS:
        assert weapon_part(animal) in fusion_part_candidates(animal), animal


def test_background_places_have_highlight():
    for animal in ANIMALS:
        for place in BACKGROUND_PLACES[animal]:
            assert place in BACKGROUND_PLACE_INFO, (animal, place)


def test_aquatic_animals_stay_in_water():
    assert set(AQUATIC_ANIMALS) == {a for a, t in BODY_TYPES.items() if t in ("swim", "shore", "mollusk")}
    for animal in AQUATIC_ANIMALS:
        assert set(BACKGROUND_PLACES[animal]) <= WATER_PLACES, animal
    # 水の中は時間帯を付けない(荒れた海の波の中 は 空が見えるので付ける)
    assert WATER_PLACES - {"荒れた海の波の中"} <= set(PLACES_WITHOUT_SCENE)


def test_unknown_animal_is_quadruped():
    assert body_type("ユニコーン") == "quadruped"
    assert body_line("ユニコーン") == ""
    assert weapon_part("ユニコーン") == "arm"


@pytest.mark.parametrize("animal", ANIMALS)
def test_prompt_builds_for_every_animal(animal, monkeypatch):
    # 全47種類で、取り込み方の両方とも プロンプトが組めて、型に合うポーズ・背景になる
    kind = body_type(animal)
    for style in ("weapon", "body"):
        for _ in range(15):
            plan, _, prompt = plan_and_prompt(animal, style, monkeypatch)
            assert "{" not in prompt and "}" not in prompt
            assert any("作り変" in line for line in prompt.splitlines()), prompt   # 取り込みの行が消えない
            pose = plan.staging["pose"]
            if kind == "mollusk":
                assert pose in MOLLUSK_POSES
            elif animal in AQUATIC_ANIMALS:
                assert pose in AQUATIC_POSES
                assert plan.background_place in WATER_PLACES
            else:
                assert pose not in AQUATIC_POSES and pose not in MOLLUSK_POSES
            if kind in ("bird", "insect", "arachnid"):
                assert pose != "後ろ足で立ち上がる"
            if kind in ("insect", "arachnid"):
                assert pose != "空中で体をひねる"


@pytest.mark.parametrize("animal, words", [
    ("タコ", "8本の足"), ("イカ", "10本の足"), ("クモ", "8本の脚"), ("サソリ", "はさみ"),
    ("カブトムシ", "6本の脚"), ("カイコ", "イモムシにしない"), ("イルカ", "足のない"),
    ("アザラシ", "ひれ足"), ("フクロウ", "2枚の翼"), ("プテラノドン", "大きな翼"), ("キリン", "長い首"),
    ("ティラノサウルス", "4本足で歩かせない"), ("ハリネズミ", "針"),
])
def test_body_line_in_rules(animal, words, monkeypatch):
    _, _, prompt = plan_and_prompt(animal, "body", monkeypatch)
    rules = prompt.split("守ること:")[1]
    assert f"- {animal}は、" in rules and words in rules


@pytest.mark.parametrize("animal", ["ライオン", "ゴリラ", "カンガルー"])
def test_no_body_line_for_four_legged_and_arms(animal, monkeypatch):
    # 四本足・腕の型は、いままでの絵でうまくいっているので 1行を足さない
    _, _, prompt = plan_and_prompt(animal, "body", monkeypatch)
    assert f"- {animal}は、" not in prompt


@pytest.mark.parametrize("animal", [a for a, t in BODY_TYPES.items() if t in ("insect", "arachnid")])
def test_bug_pose_view_and_head_note(animal, monkeypatch):
    # 虫・クモは 専用のポーズ・視点(真横からは 脚が重なって増えた)と、1行目の体のつくり(2026年12月9日)
    kind = body_type(animal)
    note = "(6本脚の昆虫)" if kind == "insect" else "(8本脚の生き物)"
    for style in ("weapon", "body"):
        for _ in range(10):
            plan, _, prompt = plan_and_prompt(animal, style, monkeypatch)
            assert plan.staging["pose"] in BUG_POSES[kind]
            assert plan.staging["view"] in BUG_VIEWS
            first = prompt.splitlines()[0]
            assert f"{animal}{note}" in first
            # 守ることの行は 動物名だけ(添え書きは 1行目だけ)
            assert f"- {animal}は、" in prompt.split("守ること:")[1]


def test_mammal_first_line_has_no_note(monkeypatch):
    _, _, prompt = plan_and_prompt("ライオン", "body", monkeypatch)
    assert "と ライオン(" not in prompt and "ライオン(" not in prompt.splitlines()[0]


def test_mantis_counts_scythes_and_legs_apart(monkeypatch):
    # 「鎌の前足2本をふくめて6本」では 鎌 + 6本 になった。鎌2本と 歩く脚4本を 分けて書く
    rules = body_line("カマキリ")
    assert "鎌" in rules and "4本" in rules and "合わせて6本" in rules


def test_detailed_prompt_still_builds_for_every_animal():
    for animal in ANIMALS:
        plan = recognizer.choose_plan(animal, simple=False)
        assert plan.fusion_part in fusion_part_candidates(animal)


def test_back_place_has_no_wings_for_wingless_animals():
    # 「背中・翼・ひれ」だとカンガルーに翼が生えた(2026年12月1日)。翼・ひれのない動物は「背中」
    from app.prompts import fusion_part_place
    for animal in ("ライオン", "ゴリラ", "カンガルー", "ユニコーン"):
        assert fusion_part_place(animal, "back") == "背中"
