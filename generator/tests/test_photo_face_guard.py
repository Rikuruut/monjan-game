"""キャラクターの物も写真から描き、顔だけ描かせる(CHARACTER_MODE=photo。既定)・会社のロゴを描かせない のテスト。

2026年12月2日。依頼者が決めた。API は呼ばない(料金0円)。言葉だけで描く道は tests/test_character_guard.py。
"""

import pytest
from fastapi.testclient import TestClient

import app.main as main
from app import pipeline, recognizer
from app.openai_client import character_mode
from app.prompts import (NO_CHARACTER_LINE, NO_EXTRA_FACE_LINE, NO_LOGO_LINE, build_image_prompt,
                         build_quick_check_instructions, character_face_line)
from app.validator import uses_photo, validate_monster
from app.ws_manager import ws_manager
from tests.helpers import upload

CHECK = {"needs_retake": False, "retake_reason": "", "has_person": False, "object_name": "フィギュア",
         "object_part": "とがった耳", "object_sub_part": "首の鈴"}


@pytest.fixture(autouse=True)
def photo_mode(monkeypatch):
    monkeypatch.delenv("CHARACTER_MODE", raising=False)


@pytest.mark.parametrize("value, expected", [(None, "photo"), ("photo", "photo"), ("text", "text"),
                                             ("TEXT", "text"), ("???", "photo")])
def test_character_mode(monkeypatch, value, expected):
    if value is not None:
        monkeypatch.setenv("CHARACTER_MODE", value)
    assert character_mode() == expected


@pytest.mark.parametrize("character", ["clear", "unclear", "none"])
def test_photo_mode_uses_photo_and_parts(character):
    monster, _ = validate_monster({**CHECK, "character": character}, with_design_plan=False)
    assert uses_photo(monster) is True
    # 耳・鈴は 顔ではないので使う(依頼者の方針:顔だけ取り込まない)
    assert (monster["object_part"], monster["object_sub_part"]) == ("とがった耳", "首の鈴")


@pytest.mark.parametrize("part, sub, expected", [
    ("赤いほっぺ", "とがった耳", ("とがった耳", "")),   # 1つ目が顔 → 2つ目を繰り上げる
    ("とがった耳", "笑った顔", ("とがった耳", "")),
    ("大きな目", "しっぽ", ("しっぽ", "")),
    ("赤い鼻", "大きな目", ("", "")),                  # 両方 顔 → 空
])
def test_face_parts_are_dropped(part, sub, expected):
    raw = {**CHECK, "character": "clear", "object_part": part, "object_sub_part": sub}
    monster, _ = validate_monster(raw, with_design_plan=False)
    assert (monster["object_part"], monster["object_sub_part"]) == expected


def test_face_words_kept_for_ordinary_things():
    # キャラでない物は いままでどおり(ふつうの物に「顔」の付くパーツは まずないが、変えない)
    raw = {**CHECK, "character": "none", "object_part": "時計の顔", "object_sub_part": "針"}
    assert validate_monster(raw, with_design_plan=False)[0]["object_part"] == "時計の顔"


@pytest.mark.parametrize("style", ["simple", "detailed"])
def test_face_lines_only_for_characters(style):
    char = build_image_prompt("ゾウ", "フィギュア", "", {}, prompt_style=style, character="clear")
    assert character_face_line("ゾウ").strip() in char and NO_EXTRA_FACE_LINE.strip() in char
    assert char.startswith("添付写真のフィギュアとゾウ") if style == "simple" else "添付" in char
    plain = build_image_prompt("ゾウ", "はさみ", "", {}, prompt_style=style, character="none")
    assert character_face_line("ゾウ").strip() not in plain and NO_EXTRA_FACE_LINE.strip() not in plain
    assert NO_CHARACTER_LINE.strip() in char and NO_CHARACTER_LINE.strip() in plain


@pytest.mark.parametrize("use_photo, style", [(True, "simple"), (True, "detailed"), (False, "simple")])
def test_logo_line_in_every_prompt(use_photo, style):
    prompt = build_image_prompt("ライオン", "スマートフォン", "", {}, prompt_style=style, use_photo=use_photo)
    assert NO_LOGO_LINE.strip() in prompt


def test_logo_shape_is_named():
    prompt = build_image_prompt("カブトムシ", "スマートフォン", "", {}, prompt_style="simple",
                                logo_shape="かじられた果物の形")
    assert "とくに「かじられた果物の形」のマークは 描かない" in prompt


@pytest.mark.parametrize("shape, expected", [
    ("かじられた果物の形", "かじられた果物の形"),
    ("Apple のりんご", ""),            # 会社名(英字)は使わない
    ("ＮＩＫＥ", ""),
    ("とても長くて細かい曲線と丸と星が組み合わさった形", ""),
    ("", ""),
])
def test_logo_shape_check(shape, expected):
    raw = {**CHECK, "character": "none", "logo_shape": shape}
    assert validate_monster(raw, with_design_plan=False)[0]["logo_shape"] == expected


def test_quick_check_asks_logo_shape():
    assert "logo_shape" in build_quick_check_instructions()


def test_character_flow_draws_from_photo_without_face(monkeypatch):
    seen = {}
    real = pipeline.get_generator()

    class Spy:
        partial_images = 0

        def generate(self, *args, **kwargs):
            seen.update(part=(args[4] or {}).get("object_part", ""), **kwargs)
            return real.generate(*args, **kwargs)

    async def record(stage, **extra):
        pass

    def check(photo_bytes):
        return recognizer.StepResult({**CHECK, "character": "clear", "object_part": "赤いほっぺ",
                                      "logo_shape": "星の形"}, 0.1, "test-text-model")

    monkeypatch.setattr(ws_manager, "notify_progress", record)
    monkeypatch.setattr(pipeline, "quick_check", check)
    monkeypatch.setattr(pipeline, "get_generator", lambda: Spy())
    client = TestClient(main.app)
    data = client.post("/api/generate", data={"photo_id": upload(client)["photo_id"]}).json()
    assert data["ok"] is True
    assert seen["use_photo"] is True and seen["character"] == "clear" and seen["logo_shape"] == "星の形"
    assert seen["part"] == "首の鈴"    # 顔のパーツは渡さず、2つ目を繰り上げる
    assert data["settings"]["photo_used"] is True and data["settings"]["character_mode"] == "photo"


# ----------------------------------------------------------------------
# キャラクターの名前をカード・プロンプトに入れない(依拠性の対策。2026年12月2日)
# ----------------------------------------------------------------------
from app.prompts import build_describe_prompt  # noqa: E402
from app.validator import DEFAULT_DESCRIPTION, DEFAULT_MONSTER_NAME, banned_words  # noqa: E402

NAMES = ["ワドルディ", "わどるでぃ", "Waddle Dee"]


def test_banned_words_include_head():
    words = banned_words(NAMES)
    assert "ワドルディ" in words and "ワドル" in words      # ひらがなも カナにそろえる
    assert banned_words(["ゴジラ"]) == ["ゴジラ"]            # 3文字は そのまま


@pytest.mark.parametrize("field, value", [
    ("object_name", "ワドルディのぬいぐるみ"), ("object_name", "わどるでぃ人形"),
])
def test_character_name_out_of_object_name(field, value):
    raw = {**CHECK, "character": "clear", "character_names": NAMES, field: value}
    monster, notes = validate_monster(raw, with_design_plan=False)
    assert monster["object_name"] == "おもちゃ"
    assert "character_names" not in monster
    assert not any("ワドル" in n for n in notes)       # 名前そのものは 記録にも残さない


def test_character_name_out_of_parts_names_description():
    raw = {**CHECK, "character": "clear", "character_names": NAMES, "object_part": "ワドルディの手",
           "object_sub_part": "しっぽ",
           "name_candidates": ["ワドルオン", "ゴリディー", "ガオドン"], "monster_name": "ワドルオン",
           "description": "ワドルディの パワーで ドカンと なぐる!"}
    monster, notes = validate_monster(raw, "ゴリラ", with_design_plan=False)
    assert monster["object_part"] == "" and monster["object_sub_part"] == ""
    names = [c["name"] for c in monster["name_candidates"]]
    assert "ワドルオン" not in names and monster["monster_name"] != "ワドルオン"
    assert monster["description"] == DEFAULT_DESCRIPTION
    assert "ワドル" not in str(monster) and not any("ワドル" in n for n in notes)


def test_all_names_banned_falls_back():
    raw = {**CHECK, "character": "clear", "character_names": ["ゴジラ"],
           "name_candidates": ["ゴジライオン", "ゴジラガオ"], "monster_name": "ゴジラオン"}
    monster, _ = validate_monster(raw, "ライオン", with_design_plan=False)
    assert monster["monster_name"] == DEFAULT_MONSTER_NAME


def test_names_ignored_for_ordinary_things():
    raw = {**CHECK, "character": "none", "character_names": ["フィギュア"]}
    assert validate_monster(raw, with_design_plan=False)[0]["object_name"] == "フィギュア"


def test_describe_prompt_character_line():
    text = build_describe_prompt("ゴリラ", "フィギュア", character="clear")
    assert "物の種類(「フィギュア」)としてだけ" in text and "名前に似た音" in text
    assert "名前に似た音" not in build_describe_prompt("ゴリラ", "はさみ", character="none")


def test_face_line_covers_mask_and_tail():
    line = character_face_line("ゾウ")
    assert "マスク" in line and "しっぽの先" in line


# ----------------------------------------------------------------------
# キャラの物で パーツが空のとき 物の全体を写させない(2026年12月2日。アンパンマン × ライオンで 服が貼りついた)
# ----------------------------------------------------------------------
def test_character_without_parts_uses_color_line():
    design_plan = {"fusion_part": "back", "fusion_style": "body"}
    prompt = build_image_prompt("ライオン", "絵", "", design_plan, prompt_style="simple", character="clear",
                                generic_look="赤と黄色")
    assert "形と色は残し" not in prompt
    assert "「背中」を、赤と黄色の色の、強そうな形に作り変えて描いて" in prompt
    assert prompt.startswith("添付写真の絵とライオンを融合させて")   # 写真ありの版のまま


def test_ordinary_thing_without_parts_unchanged():
    design_plan = {"fusion_part": "back", "fusion_style": "body"}
    prompt = build_image_prompt("ライオン", "はさみ", "", design_plan, prompt_style="simple", character="none")
    assert "はさみだと分かる形と色は残し" in prompt


def test_character_with_parts_unchanged():
    design_plan = {"fusion_part": "back", "fusion_style": "body", "object_part": "車輪"}
    prompt = build_image_prompt("ゾウ", "絵", "", design_plan, prompt_style="simple", character="clear",
                                generic_look="青と黒")
    assert "「車輪」" in prompt and "青と黒の色の" not in prompt


def test_quick_check_forbids_face_parts():
    assert "顔の部分(目・鼻・口・ほっぺ)は どちらのパーツにもしない" in build_quick_check_instructions()
