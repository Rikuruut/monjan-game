"""みんなのカード(/gallery。2026年12月3日。app/gallery.py・app/routes/gallery.py)。API は呼ばない。"""

import json

import pytest
from fastapi.testclient import TestClient
from PIL import Image

import app.main as main
from app import config, sharing, gallery
from app.gallery import THUMB_NAME, THUMB_WIDTH
from tests.helpers import make_output


@pytest.fixture
def client():
    return TestClient(main.app, client=("127.0.0.1",1234))


def approve_venue():
    for e in gallery.gallery_entries(config.OUTPUTS_DIR):
        row = sharing.catalog_row(e)
        sharing.decide(row, "exhibit", sharing.version(row))


def _edit_result(name, **changes):
    path = config.OUTPUTS_DIR / name / "result.json"
    result = json.loads(path.read_text(encoding="utf-8"))
    result.update(changes)
    path.write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")


def test_gallery_page(client):
    res = client.get("/gallery")
    assert res.status_code == 200 and "みんなの モンスター" in res.text
    assert '<script type="module" src="/static/gallery/gallery.js">' in res.text


@pytest.mark.parametrize("filename", ["gallery.js", "gallery-list.js", "gallery-viewer.js"])
def test_gallery_modules_served_as_javascript(client, filename):
    # モジュールは配信時の種類が違うとブラウザが読み込みを拒否する。
    res = client.get(f"/static/gallery/{filename}")
    assert res.status_code == 200
    assert res.headers["content-type"].split(";")[0] in {"text/javascript", "application/javascript"}


def test_gallery_keeps_title_bgm_only_for_title_entry():
    script = (config.STATIC_DIR / "gallery" / "gallery.js").read_text(encoding="utf-8")
    assert 'FROM !== "title"' in script
    assert 'TITLE_BGM_SRC = "/battle/audio/title-bgm.mp3"' in script
    assert 'saveTitleBgmHandoff();' in script


def test_gallery_lists_children_monsters_newest_first_with_numbers(client):
    make_output("20261202_090000", monster_name="きのう")
    make_output("20261203_090000", monster_name="けさ1")
    make_output("20261203_100000", retake=True)                 # 撮り直しは出さない
    make_output("20261203_110000", monster_name="ボス")
    _edit_result("20261203_110000", purpose="CPU用")              # CPU用も出さない
    make_output("20261203_120000", monster_name="けさ2")
    make_output("20261203_130000", monster_name="のこった番号")
    _edit_result("20261203_130000", card={"no": 7})               # 残っている No. を そのまま使う
    make_output("20261203_140000", image=False)                  # 絵のないものは出さない

    approve_venue()
    data = client.get("/api/gallery").json()
    assert data["total"] == 4
    got = [(m["name"], m["no"], m["day"]) for m in data["monsters"]]
    # No. は 通し番号(2026年12月10日から。日をまたいでも つづく)
    assert got == [("のこった番号", 7, "12/3"), ("けさ2", 3, "12/3"), ("けさ1", 2, "12/3"), ("きのう", 1, "12/2")]
    first = data["monsters"][-1]
    assert first["element"] == "風" and first["animal"] == "ゴリラ" and first["object"] == "はさみ"
    assert first["attack"] == 3 and first["hp"] == 5
    assert first["thumb"] == "/api/gallery-thumb/20261202_090000"
    # 写真やプロンプトは 一覧に出さない
    assert "photo" not in json.dumps(data) and "image_prompt" not in first


def test_gallery_pages(client):
    for i in range(70):
        make_output(f"20261203_{i//60:04d}{i%60:02d}", monster_name=f"モン{i}")
    approve_venue()
    first = client.get("/api/gallery").json()
    assert first["total"] == 70 and len(first["monsters"]) == 60
    rest = client.get("/api/gallery?offset=60&limit=60").json()["monsters"]
    assert [m["name"] for m in rest] == [f"モン{i}" for i in range(9, -1, -1)]
    assert len(client.get("/api/gallery?limit=999").json()["monsters"]) == 60   # 上限


def test_gallery_thumb_is_small_webp_and_cached(client):
    make_output("20261203_090000")
    Image.new("RGB", (1024, 768), (40, 160, 90)).save(config.OUTPUTS_DIR / "20261203_090000" / "monster.png")
    approve_venue()
    res = client.get("/api/gallery-thumb/20261203_090000")
    assert res.status_code == 200 and res.headers["content-type"] == "image/webp"
    thumb = config.OUTPUTS_DIR / "20261203_090000" / THUMB_NAME
    with Image.open(thumb) as im:
        assert im.size == (THUMB_WIDTH, 270)
    stamp = thumb.stat().st_mtime_ns
    assert client.get("/api/gallery-thumb/20261203_090000").status_code == 200
    assert thumb.stat().st_mtime_ns == stamp   # 2回目は 作り直さない


def test_gallery_rejects_odd_names(client):
    assert client.get("/api/gallery-thumb/..%2F..%2Fsecret").status_code in (400, 404)
    assert client.get("/api/gallery-thumb/notes").status_code == 400
    assert client.get("/api/gallery-thumb/20261203_090000").status_code == 404
    assert client.get("/api/gallery-detail/notes").status_code == 400


def test_gallery_detail_has_prompt(client):
    make_output("20261203_090000")
    _edit_result("20261203_090000", image_prompt="ゴリラ と はさみ の プロンプト", settings={"character_mode": "photo"})
    d = client.get("/api/gallery-detail/20261203_090000").json()
    assert d["image_prompt"] == "ゴリラ と はさみ の プロンプト"
    assert d["settings"] == {"character_mode": "photo"}
