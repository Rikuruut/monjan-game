"""じゃんけんバトルへの受け渡し(app/battle.py・/api/battle-monster)のテスト。からうちモードなので料金0円。"""

import json
import random

import pytest
from fastapi.testclient import TestClient

import app.main as main
from app.battle import ATTACK_CHOICES, HP_CHOICES, attack_style_of, make_battle_stats, to_battle_monster
from app.prompts import QUICK_CHECK_INSTRUCTIONS, QUICK_CHECK_PROMPT
from app.recognizer import QuickCheck
from app import config, session
from tests.helpers import make_output, upload


@pytest.fixture
def client():
    return TestClient(main.app, client=("127.0.0.1", 1234))


def test_battle_stats_are_in_range():
    rng = random.Random(0)
    for _ in range(50):
        stats = make_battle_stats(rng)
        assert stats["attack"] in ATTACK_CHOICES
        assert stats["hp"] in HP_CHOICES


def test_to_battle_monster_has_the_battle_format():
    result = {
        "animal": "ゴリラ",
        "monster": {"monster_name": "ゴリシザー", "object_name": "はさみ", "element": "風",
                    "description": "はさみの うでで なんでも きっちゃう"},
        "battle": {"attack": 2000, "hp": 4000},
    }
    m = to_battle_monster("a" * 32, result)
    assert m == {
        "id": "a" * 32,
        "name": "ゴリシザー",
        "source": {"animal": "ゴリラ", "object": "はさみ"},
        "attribute": "風",
        "attack": 2000,
        "hp": 4000,
        "description": "はさみの うでで なんでも きっちゃう",
        "special_move": "",   # 技名がない古い outputs/ は 空(バトルが いつもの名前にする)
        "attack_style": "",   # 融合パターンがない古い outputs/ は 空(バトルが これまでの突進にする)
        "image": "/api/monster-image/" + "a" * 32,
    }


@pytest.mark.parametrize("part, strike, style", [
    ("jaw", "", "bite"),
    ("tail", "", "sweep"),
    ("head", "", "headbutt"),
    ("back", "", "dive"),
    ("armor", "", "tackle"),
    ("arm", "cut", "slash"),
    ("arm", "hit", "punch"),
    ("arm", "thrust", "thrust"),
    ("arm", "", "punch"),          # 当たり方の記録がない古い outputs/ は なぐり
    ("silhouette", "cut", ""),     # シルエット型は 型なし
])
def test_attack_style_from_fusion_part(part, strike, style):
    # 物を合体させた場所で 攻撃の型を決める(design/attack-style.md)。腕だけは 物の当たり方で分ける
    result = {"monster": {"design_plan": {"fusion_part": part}}, "settings": {"object_strike": strike}}
    assert attack_style_of(result) == style
    assert to_battle_monster("c" * 32, result)["attack_style"] == style


@pytest.mark.parametrize("animal, part, strike, style", [
    ("ゾウ", "jaw", "", "sweep"),          # 鼻・牙で かみつき は 不自然
    ("タカ", "jaw", "", "thrust"),         # くちばしで つつく
    ("サメ", "back", "", "slash"),         # 背びれで切る
    ("ハチ", "tail", "", "thrust"),        # 針で刺す
    ("カマキリ", "arm", "hit", "slash"),   # 鎌は 物の当たり方より先
    ("サソリ", "arm", "thrust", "bite"),   # はさみで はさむ
    ("サメ", "jaw", "", "bite"),           # 表に書いていない場所は ふつうの決め方
    ("ライオン", "arm", "cut", "slash"),   # 表にない動物は 物の当たり方
])
def test_attack_style_animal_overrides(animal, part, strike, style):
    result = {"animal": animal, "monster": {"design_plan": {"fusion_part": part}},
              "settings": {"object_strike": strike}}
    assert attack_style_of(result) == style


def test_attack_style_override_table_is_valid():
    # 依頼者が直す表なので、動物の名前・場所・型の書きまちがいを ここで見つける
    from app.battle import ANIMAL_ATTACK_STYLES, ARM_ATTACK_STYLES, FUSION_ATTACK_STYLES
    from app.prompts import ANIMAL_FUSION_PARTS
    styles = set(FUSION_ATTACK_STYLES.values()) | set(ARM_ATTACK_STYLES.values())
    for animal, parts in ANIMAL_ATTACK_STYLES.items():
        assert animal in ANIMAL_FUSION_PARTS, animal
        for part, style in parts.items():
            assert part in ANIMAL_FUSION_PARTS[animal], (animal, part)   # その動物で 選ばれる場所だけ
            assert style in styles, (animal, style)


def test_quick_check_asks_object_strike():
    # 物の当たり方は すぐ要る判定で 写真から答えさせる(料金は ほぼ増えない)
    assert QuickCheck.model_fields["object_strike"]
    assert "物の当たり方(object_strike)" in QUICK_CHECK_INSTRUCTIONS
    assert "object_strike" in QUICK_CHECK_PROMPT


def test_to_battle_monster_fills_missing_values():
    # バトルは文字が空・数字が範囲外だとエラーで止まるので、記録が欠けていても必ず埋める
    m = to_battle_monster("b" * 32, {"monster": {}, "battle": {"attack": 9999}})
    assert m["name"] and m["attribute"]
    assert m["attack"] in ATTACK_CHOICES and m["hp"] in HP_CHOICES


def test_battle_monster_api_uses_saved_stats_and_chosen_name(client):
    photo_id = upload(client, animal="ゴリラ")["photo_id"]
    data = client.post("/api/generate", data={"photo_id": photo_id}).json()
    assert data["ok"] is True, data
    result_path = config.OUTPUTS_DIR / data["output_dir"] / "result.json"
    saved = json.loads(result_path.read_text(encoding="utf-8"))["battle"]

    # 絵ができたあとに子供が名前を選んでも、バトルにはその名前が渡る
    other = session.name_choices[photo_id][-1]
    assert client.post("/api/choose-name", data={"photo_id": photo_id, "name": other}).status_code == 200

    m = client.get(f"/api/battle-monster/{photo_id}").json()
    assert m["name"] == other
    assert m["source"]["animal"] == "ゴリラ"
    assert (m["attack"], m["hp"]) == (saved["attack"], saved["hp"])
    assert client.get(m["image"]).status_code == 200


def test_battle_monster_api_unknown_and_bad_id(client):
    assert client.get("/api/battle-monster/" + "0" * 32).status_code == 404
    assert client.get("/api/battle-monster/nai").status_code == 400


def test_battle_monster_api_demo(client):
    # 開発者メニューのテストプレイの「たたかう!」(/battle/?play=demo)。見本のゴリラ × はさみを、選んだ名前で返す
    m = client.get("/api/battle-monster/demo", params={"name": "ゴリシザー"}).json()
    assert m["name"] == "ゴリシザー"
    assert m["source"] == {"animal": "ゴリラ", "object": "はさみ"}
    assert m["attack"] in ATTACK_CHOICES and m["hp"] in HP_CHOICES
    assert m["attack_style"] == "slash"   # 見本の絵は 両腕が はさみの刃
    assert client.get(m["image"]).status_code == 200
    # 名前がなければ見本の名前。長すぎる名前は切る
    assert client.get("/api/battle-monster/demo").json()["name"] == "ゴリザミ"
    assert len(client.get("/api/battle-monster/demo", params={"name": "ア" * 100}).json()["name"]) == 20


def test_recent_monsters_lists_finished_ones_newest_first(client):
    make_output("20261101_090000", monster_name="ふるい")
    make_output("20261102_090000", monster_name="あたらしい")
    make_output("20261102_090000_2", retake=True)   # 撮り直しになったもの
    make_output("20261102_100000", image=False)      # 絵がないもの
    monsters = client.get("/api/recent-monsters").json()["monsters"]
    assert [m["name"] for m in monsters] == ["あたらしい", "ふるい"]
    assert monsters[0]["id"] == "20261102_090000"
    assert client.get(monsters[0]["image"]).status_code == 200


def test_battle_monster_api_by_output_folder(client):
    # サーバーを再起動したあと(_photo_outputs が空)でも、フォルダ名で前のモンスターと戦える
    make_output("20261102_090000")
    m = client.get("/api/battle-monster/20261102_090000").json()
    assert m["name"] == "ゴリシザー"
    assert (m["attack"], m["hp"]) == (3000, 5000)
    assert m["image"] == "/api/output-image/20261102_090000"
    assert client.get("/api/battle-monster/20261102_000000").status_code == 404


def test_output_image_rejects_bad_names(client):
    assert client.get("/api/output-image/nai").status_code == 400
    assert client.get("/api/output-image/..%2F..%2Fapp").status_code in (400, 404)
    assert client.get("/api/output-image/20261102_000000").status_code == 404


def test_battle_page_is_served(client):
    if not (config.BATTLE_DIR / "index.html").is_file():
        pytest.skip("static/battle/ がまだビルドされていない")
    res = client.get("/battle/")
    assert res.status_code == 200
    assert '<div id="root">' in res.text
