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
    assert set(card) == {"id", "no", "day", "name", "element", "card", "thumb", "save"}
    with Image.open(root / "cards" / "20261211-0001.webp") as im:
        assert im.width == publish.CARD_WIDTH
    with Image.open(root / "thumbs" / "20261211-0001.webp") as im:
        assert im.width == publish.THUMB_WIDTH
    # ほぞん用は JPEG(Android の 写真アプリでも 開ける)。角の透明は 白
    assert card["save"].startswith("save/20261211-0001.jpg?v=")
    with Image.open(root / "save" / "20261211-0001.jpg") as im:
        assert im.format == "JPEG" and im.mode == "RGB" and im.width == publish.SAVE_WIDTH
    for name in ("index.html", "app.js", "style.css", "robots.txt", "_headers", "logo.webp",
                 "manifest.webmanifest", "icon-192.png", "icon-512.png"):
        assert (root / name).is_file(), name
    # 写真・判定・プロンプトは 置かない
    files = [p.relative_to(root).as_posix() for p in root.rglob("*")]
    allowed = ("favicon-32.png", "apple-touch-icon.png", "icon-192.png", "icon-512.png")
    assert not any(n.endswith((".jpg", ".png")) and n not in allowed and not n.startswith("save/") for n in files)
    assert [n for n in files if n.startswith("save/")] == ["save/20261211-0001.jpg"]
    assert "photo" not in (root / "cards.json").read_text(encoding="utf-8")
    assert 'name="robots" content="noindex' in (root / "index.html").read_text(encoding="utf-8")
    # アプリの 名前・アイコンは「モンじゃんずかん」(2026年12月11日。tools/make_zukan_icons.py)
    assert (root / "icon-512.png").read_bytes() == (config.STATIC_DIR / "phone" / "zukan-icon-512.png").read_bytes()
    manifest = json.loads((root / "manifest.webmanifest").read_text(encoding="utf-8"))
    assert manifest["short_name"] == "モンじゃんずかん"
    assert "<title>モンじゃんずかん</title>" in (root / "index.html").read_text(encoding="utf-8")


def test_signature_changes_when_only_logo_changes(monkeypatch, tmp_path):
    """ロゴだけ 差しかえても 目印が変わり、上げ直す(2026年12月10日。タイトルロゴの清書で 上がらなかった)。"""
    _make("20261211_090000")
    _fake_render("20261211_090000")
    logo = tmp_path / "logo.webp"
    Image.new("RGBA", (8, 4), (255, 0, 0, 255)).save(logo)
    monkeypatch.setitem(publish.SITE_ASSETS, "logo.webp", logo)
    entries = public_entries()
    before = build_site(entries)["signature"]
    assert build_site(entries)["signature"] == before   # 変わらなければ 同じ
    Image.new("RGBA", (8, 4), (0, 0, 255, 255)).save(logo)
    assert build_site(entries)["signature"] != before


def test_build_fonts_copies_only_title_font(tmp_path):
    """見出しの字体:Dela Gothic One の分だけを、公開フォルダの中の 相対の URL にして 写す。"""
    src = tmp_path / "vendor"
    (src / "files").mkdir(parents=True)
    (src / "files" / "dela.0.woff2").write_bytes(b"font0")
    (src / "files" / "round.0.woff2").write_bytes(b"other")
    (src / "phone.css").write_text(
        "@font-face {\n  font-family: 'Dela Gothic One';\n  src: url(/static/vendor/fonts/files/dela.0.woff2) format('woff2');\n  unicode-range: U+30a0-30ff;\n}\n"
        "@font-face {\n  font-family: 'M PLUS Rounded 1c';\n  src: url(/static/vendor/fonts/files/round.0.woff2) format('woff2');\n}\n"
        "@font-face {\n  font-family: 'Dela Gothic One';\n  src: url(/static/vendor/fonts/files/missing.woff2) format('woff2');\n}\n",
        encoding="utf-8",
    )
    dest = tmp_path / "site"
    css = publish.build_fonts(dest, src / "phone.css")
    assert "url(fonts/dela.0.woff2)" in css and "/static/" not in css
    assert "M PLUS" not in css and "missing" not in css   # ほかの字体・ないファイルは 入れない
    assert (dest / "fonts.css").read_text(encoding="utf-8") == css
    assert [p.name for p in (dest / "fonts").iterdir()] == ["dela.0.woff2"]
    # 本物の vendor の字体も 写せる(公開版の 見出し)
    real = publish.build_fonts(tmp_path / "real")
    assert real.count("@font-face") > 50 and "Dela Gothic One" in real
    # 読みこむまで 字を隠す(端末の字体から 切りかわって 見えないように)
    assert "font-display: block" in real and "font-display: swap" not in real


def test_hidden_card_is_removed_from_site(monkeypatch):
    monkeypatch.setenv("PUBLISH_MODE", "local")
    _make("20261211_090000")
    _make("20261211_100000")
    p = Publisher(render=_fake_render)
    assert p.sync()["count"] == 2
    (config.OUTPUTS_DIR / "public-hidden.txt").write_text("2\n", encoding="utf-8")
    assert p.sync()["count"] == 1
    assert sorted(x.name for x in (site_dir() / "cards").iterdir()) == ["20261211-0001.webp"]
    assert sorted(x.name for x in (site_dir() / "save").iterdir()) == ["20261211-0001.jpg"]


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


def test_render_failure_warns_once_per_card(monkeypatch, caplog):
    """作れない絵は 1分ごとに やり直すが、警告は カードごとに はじめの1回だけ(2026年12月11日)。"""
    monkeypatch.setenv("PUBLISH_MODE", "local")
    _make("20261211_090000")
    clock = [1000.0]
    monkeypatch.setattr(publish.time, "monotonic", lambda: clock[0])

    def render(out_name):
        raise RuntimeError("Edge が ない")

    p = Publisher(render=render)
    with caplog.at_level("WARNING", logger="app.publish"):
        for _ in range(3):
            p.sync()
            clock[0] += 61    # 1分 たって やり直す
    warnings = [r for r in caplog.records if "作れませんでした" in r.getMessage()]
    assert len(warnings) == 1
    assert "Edge" in p.status()["last_error"]


def test_clean_output_removes_terminal_codes():
    raw = ("\x1b[33m▲ [WARNING]\x1b[0m 古い版\r\n\x1b[2K\x1b[1G⛅️ wrangler 4.50.0\x1b[?25l"
           "\x1b]8;;https://example.com\x1b\\リンク\x1b]8;;\x1b\\\r進み 50%\x07\n")
    text = publish.clean_output(raw)
    assert "\x1b" not in text and "\x07" not in text and "\r" not in text
    assert "▲ [WARNING] 古い版" in text and "wrangler 4.50.0" in text and "リンク" in text and "進み 50%" in text
    assert "\x1b" not in publish._tail(raw)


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


# ---- 文化祭の フライヤー(/flyer)と 看板モンスターの カード(2026年12月10日) ----
def test_boss_card_data(client):
    res = client.get("/api/card-data/boss-lion_car")
    assert res.status_code == 200
    card = res.json()
    assert card["name"] and card["element"]
    assert card["image"] == "/battle/monsters/boss_lion_car.png"
    assert card["no"] is None   # No.----(CPU 用と同じ)
    assert 1 <= card["attack"] <= 3 and 1 <= card["hp"] <= 5


def test_boss_card_unknown_key(client):
    # 決まった3つの ほかは 受け付けない(パスの組み立てに使うため)
    assert client.get("/api/card-data/boss-xxx").status_code == 404
    assert client.get("/api/card-data/boss-..%2Fgame-config").status_code == 404


def test_flyer_page(client):
    res = client.get("/flyer")
    assert res.status_code == 200
    assert 'id="flyer-qr-img"' in res.text
    for key in ("lion_car", "dolphin_umbrella", "trex_scissors"):
        assert f"boss-{key}" in res.text


def test_styled_qr_svg():
    from app.qr_style import styled_qr_svg
    mark = config.STATIC_DIR / "card" / "mark.png"
    svg = styled_qr_svg("https://monjan-cards.pages.dev/", mark)
    assert svg.startswith("<svg") and svg.endswith("</svg>")
    assert "data:image/png;base64," in svg   # まんなかの マーク(外の ファイルを 読まずに 済むよう 埋める)
    assert "data:image" not in styled_qr_svg("https://monjan-cards.pages.dev/", None)


def test_publish_qr_svg(client, monkeypatch):
    monkeypatch.setenv("PUBLISH_PROJECT", "monjan-cards")
    monkeypatch.setenv("PUBLISH_URL", "")
    res = client.get("/api/publish-qr.svg")
    assert res.status_code == 200
    assert res.headers["content-type"].startswith("image/svg+xml")
    monkeypatch.setenv("PUBLISH_PROJECT", "")
    assert client.get("/api/publish-qr.svg").status_code == 404


@pytest.mark.parametrize("design, marker", [
    ("a", "flyer-cards"), ("b", "page--b"), ("c", "page--c"), ("d", "page--d"),
])
def test_flyer_designs(client, design, marker):
    # フライヤーの 4案(2026年12月11日):どれも QR の img と flyer.js を持つ
    res = client.get(f"/flyer?design={design}")
    assert res.status_code == 200
    assert marker in res.text
    assert 'id="flyer-qr-img"' in res.text and "/static/flyer/flyer.js" in res.text


def test_flyer_guide(client):
    # あそびかたの紙(2026年12月11日):QR は 載せず、流れの 5段と flyer.js を持つ
    res = client.get("/flyer?design=guide")
    assert res.status_code == 200
    assert "page--guide" in res.text and res.text.count('class="g-step"') == 5
    assert 'id="flyer-qr-img"' not in res.text and "/static/flyer/flyer.js" in res.text


def test_flyer_design_unknown_and_all(client):
    assert "flyer-cards" in client.get("/flyer?design=zzz").text   # 知らない 値は 案A
    res = client.get("/flyer?design=all")
    assert res.status_code == 200
    for d in "abcd":
        assert f"/flyer?design={d}" in res.text


# ---- その子の カードを 公開版で 開く(カードゲットの「おうちで みる」QR・スマホの カードの画面) ----

def test_public_link_cloudflare(client, monkeypatch):
    monkeypatch.setenv("PUBLISH_MODE", "cloudflare")
    monkeypatch.setenv("PUBLISH_PROJECT", "monjan-cards")
    monkeypatch.setenv("PUBLISH_URL", "")
    _make("20261211_090000")
    _make("20261211_100000")
    res = client.get("/api/public-link/20261211_100000")
    assert res.status_code == 200
    body = res.json()
    assert body["slug"] == "20261211-0002"
    assert body["url"] == "https://monjan-cards.pages.dev/#c=20261211-0002"
    assert body["qr"] == "/api/public-link-qr/20261211_100000"
    qr = client.get(body["qr"])
    assert qr.status_code == 200
    assert qr.headers["content-type"].startswith("image/svg+xml")


def test_public_link_local_points_to_preview(client, monkeypatch):
    monkeypatch.setenv("PUBLISH_MODE", "local")
    monkeypatch.setattr(config, "get_lan_ip", lambda: "192.168.0.5")
    _make("20261211_090000")
    url = client.get("/api/public-link/20261211_090000").json()["url"]
    assert url == f"http://192.168.0.5:{config.PORT}/public-preview/#c=20261211-0001"


def test_public_link_not_published(client, monkeypatch):
    monkeypatch.setenv("PUBLISH_MODE", "cloudflare")
    monkeypatch.setenv("PUBLISH_PROJECT", "monjan-cards")
    _make("20261211_090000", mark=False)             # 「たたかう!」を 押していない
    _make("20261211_100000")
    (config.OUTPUTS_DIR / "public-hidden.txt").write_text("No.0002\n", encoding="utf-8")   # 隠した
    assert client.get("/api/public-link/20261211_090000").status_code == 404
    assert client.get("/api/public-link/20261211_100000").status_code == 404
    assert client.get("/api/public-link/demo").status_code == 404
    assert client.get("/api/public-link-qr/20261211_100000").status_code == 404


def test_public_link_off(client, monkeypatch):
    monkeypatch.setenv("PUBLISH_MODE", "off")
    monkeypatch.setenv("PUBLISH_PROJECT", "monjan-cards")
    _make("20261211_090000")
    assert client.get("/api/public-link/20261211_090000").status_code == 404
