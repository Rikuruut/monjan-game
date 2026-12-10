"""公開版の みんなのカード(2026年12月10日。app/publish.py・app/routes/publish.py)。API・ブラウザ・Cloudflare は使わない。"""

import json
import os
import time

import pytest
from fastapi.testclient import TestClient
from PIL import Image

import app.main as main
from app import config, publish
from app.publish import MARK_NAME, Publisher, build_site, mark_for_publish, public_entries, site_dir
from tests.helpers import make_output


@pytest.fixture
def client():
    return TestClient(main.app)


def _fake_render(out_name):
    """Edge の代わりに カードの PNG を作る(result.json より新しく)。"""
    d = config.OUTPUTS_DIR / out_name
    Image.new("RGBA", (1496, 2086), (200, 50, 50, 255)).save(d / "card.png")
    later = time.time() + 1
    os.utime(d / "card.png", (later, later))


def _make(name, *, mark=True, monster_name="ゴリシザー"):
    make_output(name, monster_name=monster_name)
    if mark:
        mark_for_publish(name)


def test_only_marked_and_not_hidden(monkeypatch):
    _make("20261211_090000", monster_name="のせる1")
    _make("20261211_100000", mark=False, monster_name="たたかって いない")
    _make("20261211_110000", monster_name="かくす")
    _make("20261211_120000", monster_name="のせる2")
    (config.OUTPUTS_DIR / "public-hidden.txt").write_text("No.0003  # 名前が よくない\n", encoding="utf-8")
    names = [e["name"] for e in public_entries()]
    assert names == ["のせる2", "のせる1"]

    (config.OUTPUTS_DIR / "public-hidden.txt").write_text("20261211_090000\n", encoding="utf-8")
    assert [e["name"] for e in public_entries()] == ["のせる2", "かくす"]


def test_mark_once():
    make_output("20261211_090000")
    assert mark_for_publish("20261211_090000") is True
    assert mark_for_publish("20261211_090000") is False
    assert mark_for_publish("20261211_999999") is False   # ないフォルダ


def test_card_print_marks_even_when_print_off(client):
    make_output("20261211_090000")
    res = client.post("/api/card-print/20261211_090000")
    assert res.status_code == 200
    assert (config.OUTPUTS_DIR / "20261211_090000" / MARK_NAME).is_file()
    assert client.post("/api/card-print/demo").status_code == 400   # 見本は 印も付けない


def test_build_site_writes_cards_without_private_data(monkeypatch):
    monkeypatch.setenv("PUBLISH_MODE", "local")
    _make("20261211_090000", monster_name="のせる")
    (config.OUTPUTS_DIR / "20261211_090000" / "photo.jpg").write_bytes(b"secret")
    status = Publisher(render=_fake_render, deploy=lambda folder: pytest.fail("local では 上げない")).sync()
    assert status["count"] == 1 and status["pending"] == 0

    root = site_dir()
    data = json.loads((root / "cards.json").read_text(encoding="utf-8"))
    card = data["cards"][0]
    assert card["id"] == "20261211-0001" and card["no"] == 1 and card["name"] == "のせる" and card["element"] == "風"
    assert set(card) == {"id", "no", "day", "name", "element", "card", "thumb"}
    with Image.open(root / "cards" / "20261211-0001.webp") as im:
        assert im.width == publish.CARD_WIDTH
    with Image.open(root / "thumbs" / "20261211-0001.webp") as im:
        assert im.width == publish.THUMB_WIDTH
    for name in ("index.html", "app.js", "style.css", "robots.txt", "_headers", "logo.webp"):
        assert (root / name).is_file(), name
    # 写真・判定・プロンプトは 置かない
    files = [p.name for p in root.rglob("*")]
    assert not any(n.endswith((".jpg", ".png")) and n not in ("favicon-32.png", "apple-touch-icon.png") for n in files)
    assert "photo" not in (root / "cards.json").read_text(encoding="utf-8")
    assert 'name="robots" content="noindex' in (root / "index.html").read_text(encoding="utf-8")


def test_hidden_card_is_removed_from_site(monkeypatch):
    monkeypatch.setenv("PUBLISH_MODE", "local")
    _make("20261211_090000")
    _make("20261211_100000")
    p = Publisher(render=_fake_render)
    assert p.sync()["count"] == 2
    (config.OUTPUTS_DIR / "public-hidden.txt").write_text("2\n", encoding="utf-8")
    assert p.sync()["count"] == 1
    assert sorted(x.name for x in (site_dir() / "cards").iterdir()) == ["20261211-0001.webp"]


def test_deploys_only_when_changed(monkeypatch):
    monkeypatch.setenv("PUBLISH_MODE", "cloudflare")
    deployed = []
    p = Publisher(render=_fake_render, deploy=lambda folder: deployed.append(folder) or "ok")
    _make("20261211_090000")
    p.sync(force=True)
    p.sync(force=True)                      # 変わっていなければ 上げない
    assert len(deployed) == 1
    _make("20261211_100000")
    p.sync()                                # 前から 30秒 たっていないので 待つ
    assert len(deployed) == 1
    p.sync(force=True)
    assert len(deployed) == 2 and p.status()["last_error"] == ""


def test_deploy_failure_is_reported_and_retried(monkeypatch):
    monkeypatch.setenv("PUBLISH_MODE", "cloudflare")
    calls = []

    def deploy(folder):
        calls.append(folder)
        if len(calls) == 1:
            raise RuntimeError("つながらない")
        return "ok"

    p = Publisher(render=_fake_render, deploy=deploy)
    _make("20261211_090000")
    assert "つながらない" in p.sync(force=True)["last_error"]
    assert p.sync(force=True)["last_error"] == "" and len(calls) == 2


def test_render_failure_does_not_stop_others(monkeypatch):
    monkeypatch.setenv("PUBLISH_MODE", "local")
    _make("20261211_090000")
    _make("20261211_100000")

    def render(out_name):
        if out_name == "20261211_090000":
            raise RuntimeError("Edge が ない")
        _fake_render(out_name)

    status = Publisher(render=render).sync()
    assert status["count"] == 1 and status["pending"] == 1 and "Edge" in status["last_error"]


def test_off_does_nothing():
    _make("20261211_090000")
    Publisher(render=lambda n: pytest.fail("off では 作らない")).sync()
    assert not site_dir().exists()


def test_publish_url_and_commands(monkeypatch):
    monkeypatch.setenv("PUBLISH_PROJECT", "monjan-cards")
    monkeypatch.setenv("PUBLISH_URL", "")
    assert publish.publish_url() == "https://monjan-cards.pages.dev/"
    monkeypatch.setenv("PUBLISH_URL", "https://example.com/x")
    assert publish.publish_url() == "https://example.com/x/"
    cmd = publish.deploy_command(site_dir(), "monjan-cards")
    assert cmd[2:5] == [publish.WRANGLER, "pages", "deploy"] and "--project-name=monjan-cards" in cmd and "--branch=main" in cmd


def test_deploy_checks_settings(monkeypatch):
    monkeypatch.setenv("PUBLISH_PROJECT", "Bad Name")
    with pytest.raises(RuntimeError, match="PUBLISH_PROJECT"):
        publish.deploy_to_cloudflare(site_dir())
    monkeypatch.setenv("PUBLISH_PROJECT", "monjan-cards")
    monkeypatch.setenv("CLOUDFLARE_API_TOKEN", "")
    with pytest.raises(RuntimeError, match="CLOUDFLARE_API_TOKEN"):
        publish.deploy_to_cloudflare(site_dir())


def test_preview_and_status_routes(client, monkeypatch):
    monkeypatch.setenv("PUBLISH_MODE", "local")
    monkeypatch.setattr(publish.publisher, "_render", _fake_render)
    _make("20261211_090000")
    assert client.post("/api/publish-now").json()["count"] == 1
    assert client.get("/public-preview/").status_code == 200
    assert client.get("/public-preview/cards.json").json()["count"] == 1
    assert client.get("/public-preview/../20261211_090000/photo.jpg").status_code == 404
    assert client.get("/api/publish-status").json()["mode"] == "local"
    monkeypatch.setenv("PUBLISH_PROJECT", "monjan-cards")
    assert client.get("/api/publish-qr").headers["content-type"] == "image/png"


def test_publish_now_refuses_when_off(client):
    assert client.post("/api/publish-now").status_code == 400
