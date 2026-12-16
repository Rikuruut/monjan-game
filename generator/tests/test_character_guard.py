"""実在のキャラクターの対策(著作権。2026年12月2日)のテスト。API は呼ばない(料金0円)。

判定の character:clear・unclear → 写真もパーツも画像モデルに渡さず、色と物の種類の言葉だけで描く / none → いままでどおり。
"""

from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

import app.main as main
from app import generator, pipeline, recognizer
from app.prompts import (DEFAULT_THEME_COLORS, NO_CHARACTER_LINE, NO_EXTRA_FACE_LINE, build_image_prompt,
                         build_quick_check_instructions, build_recognize_instructions)
from app.validator import MAX_GENERIC_LOOK, uses_photo, validate_monster
from app.ws_manager import ws_manager
from tests.helpers import upload
from tests.test_split_flow import png_b64


@pytest.fixture(autouse=True)
def text_mode(monkeypatch):
    # このファイルは 写真を渡さず言葉だけで描く道(CHARACTER_MODE=text)のテスト。
    # 既定の photo(写真から描き、顔だけ描かせない。2026年12月2日)は tests/test_photo_face_guard.py
    monkeypatch.setenv("CHARACTER_MODE", "text")


@pytest.fixture
def client():
    return TestClient(main.app)


@pytest.fixture
def stages(monkeypatch):
    sent = []

    async def record(stage, **extra):
        sent.append((stage, extra))

    monkeypatch.setattr(ws_manager, "notify_progress", record)
    return sent


CHECK = {"needs_retake": False, "retake_reason": "", "has_person": False, "object_name": "ぬいぐるみ",
         "object_part": "みみ", "object_sub_part": "しっぽ"}


# ----------------------------------------------------------------------
# チェック(validator)
# ----------------------------------------------------------------------
@pytest.mark.parametrize("character", ["clear", "unclear"])
def test_character_is_not_retake_and_drops_parts(character):
    # clear も撮り直しにしない(色だけで描く)。パーツ(耳・ほっぺ など)は特徴になりやすいので捨てる
    raw = {**CHECK, "character": character, "generic_look": "黄色と赤の ぬいぐるみ"}
    monster, _ = validate_monster(raw, with_design_plan=False)
    assert monster["needs_retake"] is False
    assert monster["object_part"] == "" and monster["object_sub_part"] == ""
    assert monster["generic_look"] == "黄色と赤の ぬいぐるみ"
    assert uses_photo(monster) is False


def test_none_keeps_photo_and_parts():
    monster, _ = validate_monster({**CHECK, "character": "none"}, with_design_plan=False)
    assert uses_photo(monster) is True and monster["object_part"] == "みみ"


def test_unknown_character_value_falls_to_unclear():
    monster, notes = validate_monster({**CHECK, "character": "maybe"}, with_design_plan=False)
    assert monster["character"] == "unclear" and monster["needs_retake"] is False
    assert any("unclear" in n for n in notes)


def test_missing_character_is_none():
    # 詳しいプロンプト・古い記録には character がない
    monster, _ = validate_monster(dict(CHECK), with_design_plan=False)
    assert monster["character"] == "none" and monster["generic_look"] == ""


def test_generic_look_only_for_characters_and_cut():
    long_look = "あ" * (MAX_GENERIC_LOOK + 10)
    unclear, notes = validate_monster({**CHECK, "character": "unclear", "generic_look": long_look},
                                      with_design_plan=False)
    assert len(unclear["generic_look"]) == MAX_GENERIC_LOOK
    none, _ = validate_monster({**CHECK, "character": "none", "generic_look": "ピンクの ぬの"},
                               with_design_plan=False)
    assert none["generic_look"] == ""


@pytest.mark.parametrize("part, sub, expected", [
    ("りんごのロゴ", "かど", ("", "")),            # 1つ目がロゴ → 2つ目も使わない(物の全体の書き方)
    ("ふた", "赤いラベル", ("ふた", "")),
    ("つまさき", "靴のマーク", ("つまさき", "")),
    ("もじゃもじゃの毛", "文字のシール", ("もじゃもじゃの毛", "")),   # 「もじゃもじゃ」は ロゴではない
    ("刃", "持ち手の輪", ("刃", "持ち手の輪")),
])
def test_logo_parts_are_dropped(part, sub, expected):
    monster, _ = validate_monster({**CHECK, "object_part": part, "object_sub_part": sub}, with_design_plan=False)
    assert (monster["object_part"], monster["object_sub_part"]) == expected


def test_quick_check_covers_artwork_but_only_as_main():
    # キャラでなくても 絵・写真が主役の物は unclear。ワンポイント・ありふれた模様・文字やロゴだけは none
    text = build_quick_check_instructions()
    assert "絵・イラスト・写真が主役の物" in text
    assert "ワンポイントの絵" in text and "ありふれた模様" in text


@pytest.mark.parametrize("build", [build_quick_check_instructions, build_recognize_instructions])
def test_screen_photo_uses_visible_subject(build):
    text = build()
    assert "被写体の具体名" in text and "画像検索で同じ種類の物が複数並ぶ" in text
    assert "画面内の文字だけで推測しない" in text and "機器自体が主役" in text


def test_screen_photo_exception_preserves_character_guard():
    text = build_quick_check_instructions()
    assert "画面内の実写は除く" in text
    assert "人物やキャラクターに関わらないときは none" in text
    assert "画面に映ったイラスト" in text


def test_quick_check_forbids_logo_parts():
    assert "ロゴ・マーク・文字・ラベル・シールは、どちらのパーツにもしない" in build_quick_check_instructions()


# ----------------------------------------------------------------------
# 指示文・画像プロンプト
# ----------------------------------------------------------------------
@pytest.mark.parametrize("allow_person", [False, True])
def test_quick_check_asks_character(allow_person):
    text = build_quick_check_instructions(allow_person)
    assert "character" in text and "generic_look" in text


@pytest.mark.parametrize("style", ["simple", "detailed"])
def test_no_character_line_in_every_prompt(style):
    prompt = build_image_prompt("ライオン", "はさみ", "", {}, prompt_style=style)
    assert NO_CHARACTER_LINE.strip() in prompt


@pytest.mark.parametrize("style", ["simple", "detailed"])
def test_text_only_prompt_has_no_photo(style):
    design_plan = {"fusion_part": "back", "fusion_style": "body", "object_part": "みみ", "object_sub_part": "ほっぺ"}
    prompt = build_image_prompt("ライオン", "イラスト", "", design_plan, prompt_style=style,
                                use_photo=False, generic_look="黄色と赤")
    head = prompt.split("守ること")[0]
    assert "添付" not in prompt and "写真の" not in head
    assert prompt.startswith("ライオンをもとに、黄色と赤をテーマカラーにした、新たなモンスターを生成して。")
    # 物の名前もパーツも 画像プロンプトに入れない(「イラスト」で 胸に笑顔の絵が描かれた)
    assert "イラスト" not in prompt and "みみ" not in prompt and "ほっぺ" not in prompt
    assert "黄色と赤の色の、強そうな形に作り変えて" in prompt
    assert NO_CHARACTER_LINE.strip() in prompt and NO_EXTRA_FACE_LINE.strip() in prompt


def test_text_only_prompt_with_feature():
    # ありふれた形の特徴を1つだけ 足せる(ゴジラのフィギュアの トゲトゲ感)
    design_plan = {"fusion_part": "back", "fusion_style": "body"}
    prompt = build_image_prompt("ゴリラ", "フィギュア", "", design_plan, use_photo=False,
                                generic_look="黒と灰色", generic_feature="ギザギザのトゲ")
    assert "黒と灰色の色の、「ギザギザのトゲ」のある、強そうな形に作り変えて" in prompt
    assert "フィギュア" not in prompt


@pytest.mark.parametrize("feature, expected", [
    ("ギザギザのトゲ", "ギザギザのトゲ"),
    ("ごつごつのウロコ", "ごつごつのウロコ"),
    ("いなずまのしっぽ", ""),        # しっぽの形は キャラらしさになりやすい
    ("赤いほっぺ", ""),
    ("首の鈴", ""),
    ("何列も並ぶ、ギザギザの大きなトゲ", "何列も並ぶ、ギザギザの大きなトゲ"),   # 並び方・大きさも書ける(25文字まで)
    ("とても長くて細かくて何列にも並んだギザギザの大きなトゲトゲ", ""),   # 長すぎる
])
def test_generic_feature_check(feature, expected):
    raw = {**CHECK, "character": "clear", "generic_look": "黒と灰色", "generic_feature": feature}
    monster, _ = validate_monster(raw, with_design_plan=False)
    assert monster["generic_feature"] == expected


@pytest.mark.parametrize("animal, place, expected_place", [
    ("ゴリラ", "back", "「背中」を"),            # 元の物の場所(背中)に、体の部位として
    ("ゴリラ", "tail", "「腕の先」を"),          # しっぽは選べない → ランダムに選んだ場所のまま
    ("サメ", "arm", "「腕の先」を"),             # サメに腕はない → ランダムに選んだ場所のまま
    ("ゴリラ", "none", "「腕の先」を"),
])
def test_feature_place(animal, place, expected_place):
    design_plan = {"fusion_part": "arm", "fusion_style": "weapon"}   # ランダムに選んだ場所(のつもり)
    prompt = build_image_prompt(animal, "フィギュア", "", design_plan, use_photo=False,
                                generic_look="黒と灰色", generic_feature="何列も並ぶ大きなトゲ", feature_place=place)
    line = [ln for ln in prompt.splitlines() if "何列も並ぶ大きなトゲ" in ln]
    if animal == "サメ":
        # サメの一覧に arm はないので、ランダムの場所(arm)も 言いかえがなく「前足・腕の先」になる
        assert line and "「前足・腕の先」を" in line[0]
        return
    assert line and line[0].startswith(expected_place)
    # 元の場所に付けるときは 体の部位として(武器にしない)
    assert ("武器" not in line[0]) == (place == "back")


def test_feature_place_check():
    raw = {**CHECK, "character": "clear", "generic_feature": "大きなトゲ", "feature_place": "back"}
    assert validate_monster(raw, with_design_plan=False)[0]["feature_place"] == "back"
    for place in ("tail", "jaw", "none", None):
        raw = {**CHECK, "character": "clear", "generic_feature": "大きなトゲ", "feature_place": place}
        assert validate_monster(raw, with_design_plan=False)[0]["feature_place"] == ""
    # 特徴がなければ 場所も なし
    raw = {**CHECK, "character": "clear", "generic_feature": "", "feature_place": "back"}
    assert validate_monster(raw, with_design_plan=False)[0]["feature_place"] == ""


@pytest.mark.parametrize("feature, expected", [
    # ゴジラの写真で 判定が書いた言葉(5回中3回 場所が入った)
    ("トゲが背中にたくさん並んでいる", "トゲがたくさん並んでいる"),
    ("とげが背中に大きく並んでいる", "とげが大きく並んでいる"),
    ("とげが背中に大きく並ぶ", "とげが大きく並ぶ"),
    ("背中の大きなトゲ", "大きなトゲ"),
    ("頭から生えた2本のつの", "生えた2本のつの"),
    ("体じゅうにウロコ", "ウロコ"),
    ("翼に並ぶ羽", "並ぶ羽"),
    # 取り除かない
    ("大きなとげが列になっている", "大きなとげが列になっている"),
    ("羽のようなトゲ", "羽のようなトゲ"),        # 羽の = 特徴そのもの
    ("かたいこうらのトゲ", "かたいこうらのトゲ"),   # 「かた」は 肩ではない
])
def test_feature_place_words_are_removed(feature, expected):
    raw = {**CHECK, "character": "clear", "generic_feature": feature, "feature_place": "back"}
    assert validate_monster(raw, with_design_plan=False)[0]["generic_feature"] == expected


def test_generic_feature_ignored_for_none():
    raw = {**CHECK, "character": "none", "generic_feature": "ギザギザのトゲ"}
    assert validate_monster(raw, with_design_plan=False)[0]["generic_feature"] == ""


def test_text_only_prompt_default_colors():
    prompt = build_image_prompt("ライオン", "絵", "", {}, use_photo=False)
    assert prompt.startswith(f"ライオンをもとに、{DEFAULT_THEME_COLORS}をテーマカラーにした")


def test_photo_prompt_unchanged_head():
    prompt = build_image_prompt("ライオン", "はさみ", "", {}, prompt_style="simple")
    assert prompt.startswith("添付写真のはさみとライオンを融合させて")
    assert NO_EXTRA_FACE_LINE.strip() not in prompt


# ----------------------------------------------------------------------
# 画像生成(偽物のクライアント)
# ----------------------------------------------------------------------
def fake_client(calls):
    usage = SimpleNamespace(input_tokens=10, output_tokens=20, total_tokens=30,
                            input_tokens_details=SimpleNamespace(text_tokens=10, image_tokens=0))

    def make(kind):
        def call(**params):
            calls.append((kind, params))
            prefix = "image_edit" if kind == "edit" else "image_generation"
            if params.get("stream"):
                return iter([
                    SimpleNamespace(type=f"{prefix}.partial_image", partial_image_index=0, b64_json=png_b64()),
                    SimpleNamespace(type=f"{prefix}.completed", b64_json=png_b64(), usage=usage),
                ])
            return SimpleNamespace(data=[SimpleNamespace(b64_json=png_b64())], usage=usage)
        return call

    return SimpleNamespace(images=SimpleNamespace(edit=make("edit"), generate=make("generate")))


@pytest.fixture
def real_generator(monkeypatch):
    monkeypatch.setattr(generator, "is_dry_run", lambda: False)
    monkeypatch.setenv("IMAGE_QUALITY", "")


def test_without_photo_uses_images_generate(monkeypatch, real_generator):
    calls, partials = [], []
    monkeypatch.setattr(generator, "get_client", lambda timeout=None: fake_client(calls))
    result = generator.OpenAIImageGenerator().generate(
        b"photo", "ライオン", "ぬいぐるみ", "", {}, False, lambda i, png: partials.append(i),
        use_photo=False, generic_look="ピンクと白")
    kind, params = calls[0]
    assert kind == "generate" and "image" not in params
    assert params["prompt"].startswith("ライオンをもとに、ピンクと白をテーマカラーに")
    # images.generate の途中の絵(image_generation.*)も読める
    assert partials == [0] and result.image_bytes


def test_with_photo_still_uses_images_edit(monkeypatch, real_generator):
    calls = []
    monkeypatch.setattr(generator, "get_client", lambda timeout=None: fake_client(calls))
    generator.OpenAIImageGenerator().generate(b"photo", "ライオン", "はさみ", "", {}, False)
    kind, params = calls[0]
    assert kind == "edit" and params["image"][1] == b"photo"


# ----------------------------------------------------------------------
# 流れ(pipeline。からうち)
# ----------------------------------------------------------------------
def fake_check(character, generic_look=""):
    def check(photo_bytes):
        return recognizer.StepResult({**CHECK, "character": character, "generic_look": generic_look},
                                     0.1, "test-text-model")
    return check


@pytest.mark.parametrize("character, used", [("clear", False), ("unclear", False), ("none", True)])
def test_characters_draw_without_photo_and_parts(client, stages, monkeypatch, character, used):
    seen = {}
    real = pipeline.get_generator()

    class Spy:
        partial_images = 0

        def generate(self, *args, use_photo=True, generic_look="", **kwargs):
            design_plan = args[4]
            seen.update(use_photo=use_photo, generic_look=generic_look,
                        part=(design_plan or {}).get("object_part", ""))
            return real.generate(*args, use_photo=use_photo, generic_look=generic_look, **kwargs)

    monkeypatch.setattr(pipeline, "quick_check", fake_check(character, "ピンクの ぬの"))
    monkeypatch.setattr(pipeline, "get_generator", lambda: Spy())
    data = client.post("/api/generate", data={"photo_id": upload(client)["photo_id"]}).json()
    assert data["ok"] is True and data["needs_retake"] is False
    assert seen["use_photo"] is used
    # 写真を使わないときは、パーツ(耳・ほっぺ など)も画像に渡さない
    assert seen["part"] == ("みみ" if used else "")
    assert data["settings"]["photo_used"] is used
    assert data["monster"]["character"] == character


# ----------------------------------------------------------------------
# 力・もとの生き物・台の物(2026年12月2日。色だけでは そのものらしさが薄いので)
# ----------------------------------------------------------------------
def test_quick_check_asks_power_creature_carrier():
    text = build_quick_check_instructions()
    for key in ("generic_power", "generic_creature", "carrier_object", "carrier_part", "carrier_sub_part"):
        assert key in text


@pytest.mark.parametrize("power, expected", [("電気", "電気"), ("炎", "炎"), ("none", ""), ("ビーム", ""), (None, "")])
def test_generic_power_check(power, expected):
    raw = {**CHECK, "character": "clear", "generic_power": power}
    assert validate_monster(raw, with_design_plan=False)[0]["generic_power"] == expected


def test_power_creature_carrier_ignored_for_none():
    raw = {**CHECK, "character": "none", "generic_power": "電気", "generic_creature": "ネコ",
           "carrier_object": "ふでばこ", "carrier_part": "チャック"}
    monster = validate_monster(raw, with_design_plan=False)[0]
    assert (monster["generic_power"], monster["generic_creature"], monster["carrier_object"],
            monster["carrier_part"]) == ("", "", "", "")


@pytest.mark.parametrize("creature, expected", [
    ("ネコ", "ネコ"), ("ウサギ", "ウサギ"), ("ドラゴン", "ドラゴン"),
    ("ねこの妖怪", ""), ("男の子", ""), ("とても長い名前の生き物です", ""),
])
def test_generic_creature_check(creature, expected):
    raw = {**CHECK, "character": "clear", "generic_creature": creature}
    assert validate_monster(raw, with_design_plan=False)[0]["generic_creature"] == expected


@pytest.mark.parametrize("carrier, expected", [
    ("ふでばこ", "ふでばこ"), ("マグカップ", "マグカップ"),
    ("絵", ""), ("まんがの本", ""), ("ぬいぐるみ", ""), ("ポスター", ""), ("キャラのコップ", ""),
])
def test_carrier_object_check(carrier, expected):
    raw = {**CHECK, "character": "unclear", "carrier_object": carrier, "carrier_part": "ふた"}
    assert validate_monster(raw, with_design_plan=False)[0]["carrier_object"] == expected


def test_carrier_only_for_unclear():
    # clear(キャラが主役)は 物そのものが キャラなので 台の物にしない
    raw = {**CHECK, "character": "clear", "carrier_object": "ふでばこ", "carrier_part": "チャック"}
    monster = validate_monster(raw, with_design_plan=False)[0]
    assert monster["carrier_object"] == "" and monster["carrier_part"] == ""


@pytest.mark.parametrize("part, sub, expected", [
    ("チャック", "ふた", ("チャック", "ふた")),
    ("飲み口", "取っ手", ("飲み口", "取っ手")),       # 「口」でも 物のパーツは使う
    ("キャラの絵", "ふた", ("", "")),                # 1つ目が 絵 → 2つ目も使わない
    ("ふた", "プリントの顔", ("ふた", "")),
    ("ふた", "ブランドのロゴ", ("ふた", "")),
])
def test_carrier_parts_check(part, sub, expected):
    raw = {**CHECK, "character": "unclear", "carrier_object": "ふでばこ", "carrier_part": part, "carrier_sub_part": sub}
    monster = validate_monster(raw, with_design_plan=False)[0]
    assert (monster["carrier_part"], monster["carrier_sub_part"]) == expected


def test_power_line_in_text_only_prompt():
    prompt = build_image_prompt("ウサギ", "絵", "", {"fusion_part": "back"}, use_photo=False,
                                generic_look="黄色と黒", generic_power="電気")
    assert "電気の力を持ち、体のまわりや 武器から 電気が ほとばしっている。" in prompt
    none = build_image_prompt("ウサギ", "絵", "", {"fusion_part": "back"}, use_photo=False,
                              generic_look="黄色と黒", generic_power="")
    assert "の力を持ち" not in none


@pytest.mark.parametrize("animal, creature, shown", [
    ("ライオン", "ネコ", True),
    ("ネコ", "ネコ", False),       # 子供の動物と同じ → 足さない
    ("ネコ", "ねこ", False),       # かな/カナの違いは 同じとみなす
    ("ライオン", "", False),
])
def test_creature_line(animal, creature, shown):
    prompt = build_image_prompt(animal, "ぬいぐるみ", "", {"fusion_part": "back"}, use_photo=False,
                                generic_look="赤と白", generic_creature=creature)
    assert (f"ありふれた{creature}の 特徴も 少しだけ 混ぜて" in prompt) is shown


def test_carrier_prompt_uses_object_and_parts():
    design_plan = {"fusion_part": "arm", "fusion_style": "weapon", "sub_fusion_part": "head",
                   "object_part": "チャック", "object_sub_part": "ふた"}
    prompt = build_image_prompt("ゴリラ", "ふでばこ", "", design_plan, use_photo=False, generic_look="青と白",
                                generic_feature="大きなトゲ", feature_place="back", carrier_object="ふでばこ",
                                generic_power="水")
    assert prompt.startswith("ふでばことゴリラを融合させて、青と白をテーマカラーにした")
    assert "添付" not in prompt
    assert "「チャック」" in prompt and "「ふた」" in prompt
    assert "大きなトゲ" not in prompt               # 台の物があるときは 特徴を使わない
    assert "水の力を持ち" in prompt
    assert NO_EXTRA_FACE_LINE.strip() in prompt


def test_photo_prompt_ignores_new_fields():
    # 写真ありの版は 力・生き物・台の物を使わない
    prompt = build_image_prompt("ライオン", "はさみ", "", {"fusion_part": "back"}, prompt_style="simple",
                                generic_power="電気", generic_creature="ネコ", carrier_object="ふでばこ")
    assert prompt.startswith("添付写真のはさみとライオンを融合させて")
    assert "電気" not in prompt and "ネコ" not in prompt and "ふでばこ" not in prompt


def test_describe_prompt_tells_power():
    from app.prompts import build_describe_prompt
    assert "電気の力も持っています" in build_describe_prompt("ウサギ", "ぬいぐるみ", power="電気")
    assert "の力も持っています" not in build_describe_prompt("ウサギ", "ぬいぐるみ", power="")


def test_carrier_flow_draws_carrier_without_photo(client, stages, monkeypatch):
    seen = {}
    real = pipeline.get_generator()

    class Spy:
        partial_images = 0

        def generate(self, *args, **kwargs):
            seen.update(object_name=args[2], part=(args[4] or {}).get("object_part", ""), **kwargs)
            return real.generate(*args, **kwargs)

    def check(photo_bytes):
        return recognizer.StepResult({**CHECK, "object_name": "ふでばこ", "character": "unclear",
                                      "generic_look": "青と白", "generic_power": "水", "generic_creature": "ネコ",
                                      "carrier_object": "ふでばこ", "carrier_part": "チャック",
                                      "carrier_sub_part": "ふた"}, 0.1, "test-text-model")

    monkeypatch.setattr(pipeline, "quick_check", check)
    monkeypatch.setattr(pipeline, "get_generator", lambda: Spy())
    data = client.post("/api/generate", data={"photo_id": upload(client)["photo_id"]}).json()
    assert data["ok"] is True
    assert seen["use_photo"] is False and seen["carrier_object"] == "ふでばこ"
    assert seen["object_name"] == "ふでばこ" and seen["part"] == "チャック"
    assert seen["generic_power"] == "水" and seen["generic_creature"] == "ネコ"
    assert data["settings"]["carrier_object"] == "ふでばこ" and data["settings"]["power"] == "水"


# ----------------------------------------------------------------------
# 目印(形と色に言いかえ、元とちがう場所へ。2026年12月2日)
# ----------------------------------------------------------------------
def test_quick_check_asks_signature():
    text = build_quick_check_instructions()
    assert "signature_mark" in text and "signature_from" in text


@pytest.mark.parametrize("mark, expected", [
    ("金色の丸い玉", "金色の丸い玉"),
    ("赤い丸の模様", "赤い丸の模様"),          # 模様は 形と色で言いかえていれば 使う
    ("背中の青白いギザギザ", "青白いギザギザ"),  # 場所の言葉は 取り除く
    ("赤いほっぺ", ""),
    ("首の鈴", ""),
    ("赤い帽子", ""),
    ("Mのマーク", ""),
    ("とても長くて細かい金色に光る丸い玉の飾り", ""),
])
def test_signature_mark_check(mark, expected):
    raw = {**CHECK, "character": "clear", "signature_mark": mark, "signature_from": "face"}
    assert validate_monster(raw, with_design_plan=False)[0]["signature_mark"] == expected


def test_signature_from_check_and_carrier():
    raw = {**CHECK, "character": "clear", "signature_mark": "金色の丸い玉", "signature_from": "neck"}
    assert validate_monster(raw, with_design_plan=False)[0]["signature_from"] == "none"
    # 台の物があるときは パーツで描くので 目印は使わない
    raw = {**CHECK, "character": "unclear", "carrier_object": "ふでばこ", "carrier_part": "ふた",
           "signature_mark": "金色の丸い玉", "signature_from": "armor"}
    assert validate_monster(raw, with_design_plan=False)[0]["signature_mark"] == ""
    # none は使わない
    raw = {**CHECK, "character": "none", "signature_mark": "金色の丸い玉"}
    assert validate_monster(raw, with_design_plan=False)[0]["signature_mark"] == ""


def _mark_line(prompt):
    return [ln for ln in prompt.splitlines() if "金色の丸い玉" in ln]


def test_signature_line_on_sub_place():
    design_plan = {"fusion_part": "arm", "fusion_style": "weapon", "sub_fusion_part": "armor"}
    prompt = build_image_prompt("ライオン", "人形", "", design_plan, use_photo=False, generic_look="赤と白",
                                signature_mark="金色の丸い玉", signature_from="face")
    line = _mark_line(prompt)
    assert line and line[0].startswith("「胸・肩・甲羅(よろいのように)」に、「金色の丸い玉」の 飾りを1つだけ付けて")


@pytest.mark.parametrize("origin, sub, blocked", [
    ("armor", "armor", "胸・肩"),     # 元の場所と同じ → ほかの候補へ
    ("face", "head", "頭・"),         # 顔 → 頭にも付けない
])
def test_signature_avoids_origin(origin, sub, blocked):
    design_plan = {"fusion_part": "arm", "fusion_style": "weapon", "sub_fusion_part": sub}
    prompt = build_image_prompt("ライオン", "人形", "", design_plan, use_photo=False, generic_look="赤と白",
                                signature_mark="金色の丸い玉", signature_from=origin)
    line = _mark_line(prompt)
    assert line and blocked not in line[0]


def test_signature_avoids_feature_place():
    # 特徴が背中に付くなら、目印は背中に付けない
    design_plan = {"fusion_part": "arm", "fusion_style": "weapon", "sub_fusion_part": "back"}
    prompt = build_image_prompt("ライオン", "フィギュア", "", design_plan, use_photo=False, generic_look="黒",
                                generic_feature="大きなトゲ", feature_place="back",
                                signature_mark="金色の丸い玉", signature_from="none")
    line = _mark_line(prompt)
    assert line and not line[0].startswith("「背中」")


def test_signature_skipped_without_place():
    # ゴリラの飾りの候補(back・head・armor)を すべてふさぐと 描かない:
    # 取り込み = armor・特徴 = back・元 = 顔(頭も ふさぐ)
    design_plan = {"fusion_part": "armor", "fusion_style": "body", "sub_fusion_part": "head"}
    args = dict(use_photo=False, generic_look="黒", generic_feature="大きなトゲ", feature_place="back",
                signature_mark="金色の丸い玉")
    assert not _mark_line(build_image_prompt("ゴリラ", "フィギュア", "", design_plan, signature_from="face", **args))
    # 元が分からなければ 頭に付く
    line = _mark_line(build_image_prompt("ゴリラ", "フィギュア", "", design_plan, signature_from="none", **args))
    assert line and line[0].startswith("「頭・角・とさか」に")


def test_signature_not_in_photo_or_carrier_prompt():
    design_plan = {"fusion_part": "arm", "fusion_style": "weapon", "sub_fusion_part": "armor",
                   "object_part": "ふた"}
    photo = build_image_prompt("ライオン", "はさみ", "", design_plan, prompt_style="simple",
                               signature_mark="金色の丸い玉", signature_from="face")
    carrier = build_image_prompt("ライオン", "ふでばこ", "", design_plan, use_photo=False, carrier_object="ふでばこ",
                                 signature_mark="金色の丸い玉", signature_from="face")
    assert not _mark_line(photo) and not _mark_line(carrier)
