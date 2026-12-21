"""系統(かっこいい / かわいい / こわい。2026年12月12日)のテスト。からうちモードなので料金0円。"""

import json

import pytest
from fastapi.testclient import TestClient

import app.main as main
from app import config, moods, prompts, storage
from app.animals import ALL_ANIMALS
from app.prompts import (AQUATIC_BODY_TYPES, BUG_POSES, MOOD_STYLES, body_type, build_describe_prompt,
                         build_image_prompt, mood_describe_paragraph, pose_candidates)
from app.recognizer import choose_plan, variant_plan
from app.uploads import load_photo
from tests.helpers import upload


@pytest.fixture
def client():
    with TestClient(main.app) as c:
        yield c


def test_normalize_mood_falls_back_to_animal_default():
    assert moods.normalize_mood("cute", "ライオン") == "cute"
    assert moods.normalize_mood(" SCARY ", "ライオン") == "scary"
    assert moods.normalize_mood("", "ウサギ") == "cute"           # 空なら おすすめ
    assert moods.normalize_mood("funny", "クモ") == "scary"       # 知らない値(前の おもしろい も)は おすすめ
    assert moods.normalize_mood(None, "自由入力のどうぶつ") == "cool"
    assert moods.normalize_mood(None) == moods.DEFAULT_MOOD


def test_every_default_is_a_known_mood_and_animal():
    names = {a.name for a in ALL_ANIMALS}
    for animal, mood in moods.ANIMAL_DEFAULT_MOOD.items():
        assert animal in names, animal
        assert mood in moods.MOOD_KEYS


def test_animals_api_has_moods(client):
    data = client.get("/api/animals").json()
    assert [m["key"] for m in data["moods"]] == ["cool", "cute", "scary"]
    by_name = {a["name"]: a for c in data["categories"] for a in c["animals"]}
    assert by_name["ウサギ"]["mood"] == "cute"
    assert by_name["ライオン"]["mood"] == "cool"


def test_upload_keeps_mood(client):
    res = upload(client, "ライオン", "scary")
    assert res["mood"] == "scary"
    assert load_photo(res["photo_id"])[2] == "scary"
    # 送らなければ 動物の おすすめ
    res = upload(client, "ウサギ")
    assert res["mood"] == "cute"
    assert load_photo(res["photo_id"])[2] == "cute"


def test_old_upload_without_mood_uses_default(client):
    # 系統えらびを足す前の写真(meta に mood がない)
    res = upload(client, "ペンギン")
    meta = config.UPLOADS_DIR / f"{res['photo_id']}.json"
    meta.write_text(json.dumps({"animal": "ペンギン"}, ensure_ascii=False), encoding="utf-8")
    assert load_photo(res["photo_id"])[2] == "cute"


@pytest.mark.parametrize("mood", ["cute", "scary"])
def test_mood_poses_respect_body_types(mood):
    for a in ALL_ANIMALS:
        poses = pose_candidates(a.name, "arm", mood)
        assert poses, a.name
        kind = body_type(a.name)
        for pose in poses:
            # 体をひねる・後ろ足で立つ は どの系統でも使わない
            assert "ひねる" not in pose and "後ろ足" not in pose
            if kind in BUG_POSES:
                assert "脚" in pose or "羽" in pose, (a.name, pose)
            if kind == "arachnid":
                assert "羽" not in pose
        if kind in AQUATIC_BODY_TYPES:
            assert all("泳" in p or "浮" in p or "跳" in p for p in poses), a.name


def test_cool_keeps_current_poses():
    assert pose_candidates("ライオン", "head", "cool") == pose_candidates("ライオン", "head")


@pytest.mark.parametrize("mood", ["cool", "cute", "scary"])
def test_plan_and_variant_keep_mood(mood):
    plan = choose_plan("ライオン", simple=True, mood=mood)
    assert plan.mood == mood
    if mood != "cool":
        assert plan.staging["pose"] in prompts.MOOD_POSES[mood]["land"]
        assert plan.staging["expression"] in prompts.MOOD_EXPRESSIONS[mood]
    variant = variant_plan(plan, "ライオン", {plan.staging["pose"]})
    assert variant.mood == mood
    design_plan = {}
    plan.apply(design_plan, "ライオン")
    assert design_plan["mood"] == mood


@pytest.mark.parametrize("style", ["simple", "detailed"])
def test_image_prompt_uses_mood_style(style):
    for mood in moods.MOOD_KEYS:
        text = build_image_prompt("ウサギ", "はさみ", "火", {"mood": mood}, prompt_style=style)
        assert MOOD_STYLES[mood][style] in text
        # 守ることは どの系統でも残る
        assert "手足・しっぽの数" in text
        assert "キャラクター" in text


def test_image_prompt_cool_is_unchanged_text():
    # かっこいい は それまでの画風の行のまま(系統なしでも 同じ)
    assert "親しみやすいデザインにして。" in build_image_prompt("ライオン", "はさみ", "火", {}, prompt_style="simple")
    assert "かっこよさ70%、かわいさ30%" in build_image_prompt("ライオン", "はさみ", "火", {}, prompt_style="detailed")


def test_image_prompt_text_only_version_has_mood():
    text = build_image_prompt("ウサギ", "フィギュア", "光", {"mood": "cute"}, use_photo=False, generic_look="赤と青")
    assert MOOD_STYLES["cute"]["simple"] in text


def test_describe_prompt_mood_paragraph():
    assert "かっこいい! 使ってみたい!" in mood_describe_paragraph("cool")
    assert mood_describe_paragraph(None) == ""
    cute = build_describe_prompt("ウサギ", "はさみ", mood="cute")
    assert "【このモンスターの系統:かわいい】" in cute
    assert cute.endswith(mood_describe_paragraph("cute"))
    scary = build_describe_prompt("クモ", "はさみ", mood="scary")
    assert "【このモンスターの系統:こわい】" in scary
    assert "こわすぎる言葉は 使わない" in scary
    cool = build_describe_prompt("ライオン", "はさみ", mood="cool")
    assert "【このモンスターの系統:かっこいい】" in cool
    assert cool.endswith(mood_describe_paragraph("cool"))


def test_generate_saves_mood(client, monkeypatch):
    photo_id = upload(client, "ライオン", "cute")["photo_id"]
    data = client.post("/api/generate", data={"photo_id": photo_id}).json()
    assert data["ok"], data
    # 候補の保存(裏のスレッド)が result.json を差しかえる瞬間と重なっても読めるよう、アプリと同じ読み方にする
    result = storage.read_result(config.OUTPUTS_DIR / data["output_dir"])
    assert result["settings"]["mood"] == "cute"
    assert result["monster"]["design_plan"]["mood"] == "cute"
    assert MOOD_STYLES["cute"]["simple"] in result["image_prompt"]


def test_scary_style_keeps_it_kid_friendly():
    # こわい は 子供が 楽しめる くらい:血・けが・グロテスクを 描かない1文が かならず入る
    text = build_image_prompt("クモ", "はさみ", "闇", {"mood": "scary"}, prompt_style="simple")
    assert "血・けが・ほね・グロテスクな表現は 描かない" in text
    detailed = build_image_prompt("クモ", "はさみ", "闇", {"mood": "scary"}, prompt_style="detailed")
    assert "怖すぎる表現や、血の表現はしない" in detailed


def test_scary_background_is_dark():
    # こわい は 暗い時間帯・暗めの場所だけ(2026年12月12日。明るい空・サンゴ礁では こわさが弱かった)
    for a in ALL_ANIMALS:
        for _ in range(6):
            plan = choose_plan(a.name, simple=True, mood="scary")
            assert plan.background_place in prompts.MOOD_PLACES["scary"], (a.name, plan.background_place)
            assert plan.staging["scene"] in ("", *prompts.MOOD_SCENES["scary"]), (a.name, plan.staging["scene"])
            variant = variant_plan(plan, a.name)
            assert variant.background_place in prompts.MOOD_PLACES["scary"]


def test_other_moods_keep_bright_backgrounds_possible():
    scenes = {choose_plan("ライオン", simple=True, mood="cute").staging["scene"] for _ in range(40)}
    assert scenes & {"昼の青空", "朝焼け", "雨上がりの虹"}
    assert "雷雲の夜" not in scenes
