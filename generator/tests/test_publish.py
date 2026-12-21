"""公開版の みんなのカード(2026年12月10日。app/publish.py・app/routes/publish.py)。API・ブラウザ・Cloudflare は使わない。"""

import json
import os
import time

import pytest
from fastapi.testclient import TestClient
from PIL import Image

import app.main as main
from app import config, publish, sharing
from app.publish import MARK_NAME, Publisher, build_site, mark_for_publish, public_entries, site_dir
from tests.helpers import make_output


@pytest.fixture
def client():
    return TestClient(main.app, client=("127.0.0.1", 1234))


def _fake_render(out_name):
    """Edge の代わりに カードの PNG を作る(result.json より新しく)。"""
    d = config.OUTPUTS_DIR / out_name
    Image.new("RGBA", (1428, 1996), (200, 50, 50, 255)).save(d / "card.png")
    later = time.time() + 1
    os.utime(d / "card.png", (later, later))


def _approve(name):
    entry = next(e for e in publish.gallery_entries(config.OUTPUTS_DIR) if e["id"] == name)
    row = sharing.catalog_row(entry)
    sharing.decide(row, "public", sharing.version(row))


def _make(name, *, mark=True, monster_name="ゴリシザー"):
    make_output(name, monster_name=monster_name)
    if mark:
        mark_for_publish(name)
        _approve(name)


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
    assert not public_entries()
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
    assert set(card) == {"id", "no", "day", "name", "element", "card", "thumb", "save", "t"}
    assert card["t"] == "20261211_090000"     # 作った 時刻(ほかの PC の ずかんと まぜて 並べる)
    assert data["tag"] == "" and data["sources"] == [] and data["hide"] == []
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
    redirects = site_dir() / "_redirects"
    assert "/thumbs/20261211-0002.webp / 302" in redirects.read_text()
    (config.OUTPUTS_DIR / "public-hidden.txt").write_text("")
    assert p.sync()["count"] == 2
    assert "20261211-0002" not in redirects.read_text()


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


# ---- PC 2台の カードを 1つの サイトに(2026年12月16日。2台目 → 1台目の /api/publish-inbox。.env の PC_LINK) ----
LINK_KEY = "test-link-key-0123456789"


def _as_main(monkeypatch):
    monkeypatch.setenv("PC_LINK", "main")
    monkeypatch.setenv("MAIN_PC_URL", "")
    monkeypatch.setenv("PC_LINK_KEY", LINK_KEY)


def _as_sub(monkeypatch, url="http://192.168.0.10:8000/"):
    monkeypatch.setenv("PC_LINK", "sub")
    monkeypatch.setenv("MAIN_PC_URL", url)
    monkeypatch.setenv("PC_LINK_KEY", LINK_KEY)


def _key():
    return {publish.HUB_KEY_HEADER: LINK_KEY}


def _relay_from_second_pc(monkeypatch, names):
    """2台目の PC の 動き:自分の カードを 届ける(送ったものを 返す)。終わったら 2台目の outputs/ を 片づける。"""
    import shutil
    for name, no in names:
        _make(name, monster_name="ニダイメ")
        result = config.OUTPUTS_DIR / name / "result.json"
        data = json.loads(result.read_text(encoding="utf-8"))
        data["card"] = {"no": no, "linked": True}
        result.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    for name, _ in names:
        _approve(name)
    sent = []
    _as_sub(monkeypatch)
    monkeypatch.setattr(publish, "hub_list", lambda hub: {slug: meta["version"] for slug, meta, _ in sent})
    monkeypatch.setattr(publish, "hub_send", lambda hub, slug, meta, data: sent.append((slug, meta, data)))
    p = Publisher(render=_fake_render, deploy=lambda folder: pytest.fail("2台目は 上げない"))
    status = p.sync()
    assert status["hub"] == "http://192.168.0.10:8000" and status["relayed"] == len(names)
    count = len(sent)
    p.sync()
    assert len(sent) == count          # 届いているものは 送り直さない
    for name, _ in names:
        shutil.rmtree(config.OUTPUTS_DIR / name)
    shutil.rmtree(site_dir())
    return sent


def test_two_pcs_make_one_site(client, monkeypatch):
    monkeypatch.setenv("PUBLISH_MODE", "cloudflare")
    monkeypatch.setenv("PUBLISH_PROJECT", "monjan-cards")
    # 番号は 1台目が 2台分を 出すので、2台目の カードは 1台目と かぶらない 番号(2・3)
    sent = _relay_from_second_pc(monkeypatch, [("20270116_101500", 2), ("20270116_103000", 3)])
    assert [s[0] for s in sent] == ["20270116-0003", "20270116-0002"]

    # ここから 1台目
    _as_main(monkeypatch)
    _make("20270116_102000", monster_name="イチダイメ")    # 1台目の No.1
    for slug, meta, data in sent:
        res = client.post(f"/api/publish-inbox/{slug}", params=meta, content=data, headers=_key())
        assert res.status_code == 200, res.text
    assert client.get("/api/publish-inbox", headers=_key()).json()["cards"] == {s[0]: s[1]["version"] for s in sent}
    assert sorted(publish.inbox_numbers()) == [2, 3]

    deployed = []
    p = Publisher(render=_fake_render, deploy=lambda folder: deployed.append(folder) or "ok")
    status = p.sync(force=True)
    assert status["count"] == 3 and status["inbox"] == 2 and len(deployed) == 1
    cards = json.loads((site_dir() / "cards.json").read_text(encoding="utf-8"))["cards"]
    # 作った 時刻の 新しい順に まざる
    assert [c["id"] for c in cards] == ["20270116-0003", "20270116-0001", "20270116-0002"]
    assert cards[0]["name"] == "ニダイメ" and cards[0]["no"] == 3
    for c in cards:
        assert (site_dir() / c["card"].split("?")[0]).is_file()
        assert (site_dir() / c["save"].split("?")[0]).is_file()

    # 1台目の public-hidden.txt で 届いた カードも 隠せる
    (config.OUTPUTS_DIR / publish.HIDDEN_NAME).write_text("2\n", encoding="utf-8")
    assert p.sync(force=True)["count"] == 2
    assert not (site_dir() / "cards" / "20270116-0002.webp").exists()


def test_inbox_refuses_bad_requests(client, monkeypatch):
    png = _png_bytes()
    _as_main(monkeypatch)
    monkeypatch.setenv("PUBLISH_MODE", "off")
    assert client.post("/api/publish-inbox/20270116-0002", content=png, headers=_key()).status_code == 409
    monkeypatch.setenv("PUBLISH_MODE", "local")
    assert client.post("/api/publish-inbox/20270116-0002", content=png).status_code == 403
    assert client.get("/api/publish-inbox", headers={publish.HUB_KEY_HEADER: "x"}).status_code == 403
    assert client.post("/api/publish-inbox/..%5Cevil", content=png, headers=_key()).status_code in (400, 404)
    assert client.post("/api/publish-inbox/20270116-0002", content=b"not an image", headers=_key()).status_code == 400
    assert not list(publish.inbox_dir().glob("*")) if publish.inbox_dir().is_dir() else True
    # 届ける側(2台目)・つないでいない PC は 受け取らない
    _as_sub(monkeypatch)
    assert client.post("/api/publish-inbox/20270116-0002", content=png, headers=_key()).status_code == 409
    monkeypatch.setenv("PC_LINK", "off")
    assert client.post("/api/publish-inbox/20270116-0002", content=png, headers=_key()).status_code == 409
    # 合いことばが 短い(16文字 未満)ときは 合っていても 受けない
    _as_main(monkeypatch)
    monkeypatch.setenv("PC_LINK_KEY", "short")
    assert client.post("/api/publish-inbox/20270116-0002", content=png, headers={publish.HUB_KEY_HEADER: "short"}).status_code == 403


def test_same_number_keeps_local_card(client, monkeypatch):
    monkeypatch.setenv("PUBLISH_MODE", "local")
    _as_main(monkeypatch)
    _make("20270116_102000", monster_name="イチダイメ")        # この PC の No.1
    res = client.post("/api/publish-inbox/20270116-0001", params={"name": "カブリ", "version": 5}, content=_png_bytes(), headers=_key())
    assert res.status_code == 200
    Publisher(render=_fake_render).sync()
    cards = json.loads((site_dir() / "cards.json").read_text(encoding="utf-8"))["cards"]
    assert [c["name"] for c in cards] == ["イチダイメ"]


def test_relay_failure_is_reported_and_retried(monkeypatch):
    monkeypatch.setenv("PUBLISH_MODE", "cloudflare")
    _as_sub(monkeypatch)
    _make("20270116_101500")
    calls = []

    def listing(hub):
        calls.append(hub)
        if len(calls) == 1:
            raise OSError("つながらない")
        return {}

    sent = []
    monkeypatch.setattr(publish, "hub_list", listing)
    monkeypatch.setattr(publish, "hub_send", lambda hub, slug, meta, data: sent.append(slug))
    p = Publisher(render=_fake_render, deploy=lambda folder: pytest.fail("2台目は 上げない"))
    assert "届けられませんでした" in p.sync()["last_error"] and not sent
    status = p.sync()
    assert status["last_error"] == "" and sent == ["20270116-0001"]


def test_pending_card_waits_for_number(monkeypatch):
    # 番号まち(1台目から まだ No. が 来ていない)の カードは 載せず・届けず、番号が 付いたら 載る
    monkeypatch.setenv("PUBLISH_MODE", "cloudflare")
    _as_sub(monkeypatch)
    _make("20270116_101500")
    result = config.OUTPUTS_DIR / "20270116_101500" / "result.json"
    data = json.loads(result.read_text(encoding="utf-8"))
    data["card"] = {"no": None, "pending": True, "request_id": "a" * 32}
    result.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    assert publish.public_entries() == []
    assert publish.public_card_link("20270116_101500") is None
    sent = []
    monkeypatch.setattr(publish, "hub_list", lambda hub: {})
    monkeypatch.setattr(publish, "hub_send", lambda hub, slug, meta, data: sent.append(slug))
    p = Publisher(render=_fake_render, deploy=lambda folder: pytest.fail("2台目は 上げない"))
    p.sync()
    assert sent == []
    data["card"] = {"no": 7, "linked": True, "request_id": "a" * 32}
    result.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    _approve("20270116_101500")
    p.sync()
    assert sent == ["20270116-0007"]


def test_publish_hub_setting(monkeypatch):
    # 届け先は 2台目(PC_LINK=sub)の MAIN_PC_URL。1台目・つないでいない PC は 届けない
    _as_sub(monkeypatch, " http://192.168.0.10:8000/ ")
    assert publish.publish_hub() == "http://192.168.0.10:8000"
    monkeypatch.setenv("MAIN_PC_URL", "192.168.0.10:8000")     # http:// が ない
    assert publish.publish_hub() == ""
    _as_main(monkeypatch)
    monkeypatch.setenv("MAIN_PC_URL", "http://192.168.0.10:8000")
    assert publish.publish_hub() == ""
    monkeypatch.setenv("PC_LINK", "off")
    assert publish.publish_hub() == ""


def _png_bytes():
    import io as _io
    buf = _io.BytesIO()
    Image.new("RGBA", (200, 280), (10, 120, 60, 255)).save(buf, format="PNG")
    return buf.getvalue()


# ---- ほかの PC の ずかんも いっしょに 並べる(2026年12月19日。.env の PUBLISH_TAG・PUBLISH_ALSO。ページが まぜる) ----

def _site_data():
    return json.loads((site_dir() / "cards.json").read_text(encoding="utf-8"))


def test_sources_and_tag_in_cards_json(monkeypatch):
    monkeypatch.setenv("PUBLISH_MODE", "local")
    monkeypatch.setenv("PUBLISH_PROJECT", "friend-zukan")
    monkeypatch.setenv("PUBLISH_URL", "https://monjan-publish.pages.dev/")
    monkeypatch.setenv("PUBLISH_TAG", "B")      # 大文字でも 小文字に そろえる
    # https だけ・同じものは 1つ・自分の サイト(上げ先 と PUBLISH_URL)は 並べない
    monkeypatch.setenv("PUBLISH_ALSO", "https://monjan-cards.pages.dev, http://192.168.0.10:8000/ "
                                       "https://monjan-cards.pages.dev/,https://friend-zukan.pages.dev/ https://monjan-publish.pages.dev")
    assert publish.publish_sources() == ["https://monjan-cards.pages.dev/"]
    assert publish.publish_tag() == "b"
    assert any("http://192.168.0.10:8000/" in p for p in publish.link_problems())
    _make("20261211_090000", monster_name="のせる")
    _make("20261211_100000", monster_name="かくす")
    # 自分の カードは 印つきの 名前でも 隠せる・ほかの ずかんの カードは <日付-No.>-<印> で 隠す
    (config.OUTPUTS_DIR / publish.HIDDEN_NAME).write_text("20261211-0002-b\n20261211-0007-x  # ほかの ずかん\n", encoding="utf-8")
    status = Publisher(render=_fake_render).sync()
    assert status["count"] == 1 and status["tag"] == "b" and status["also"] == ["https://monjan-cards.pages.dev/"]
    data = _site_data()
    assert [c["name"] for c in data["cards"]] == ["のせる"]
    assert data["tag"] == "b" and data["sources"] == ["https://monjan-cards.pages.dev/"]
    assert data["hide"] == ["20261211-0007-x"]


def test_changing_sources_redeploys(monkeypatch):
    monkeypatch.setenv("PUBLISH_MODE", "cloudflare")
    deployed = []
    p = Publisher(render=_fake_render, deploy=lambda folder: deployed.append(folder) or "ok")
    _make("20261211_090000")
    p.sync(force=True)
    p.sync(force=True)
    assert len(deployed) == 1
    monkeypatch.setenv("PUBLISH_ALSO", "https://friend-zukan.pages.dev/")
    p.sync(force=True)                      # カードが 同じでも 並べる ずかんが 変われば 上げ直す
    assert len(deployed) == 2 and _site_data()["sources"] == ["https://friend-zukan.pages.dev/"]
    (config.OUTPUTS_DIR / publish.HIDDEN_NAME).write_text("20261211-0003-x\n", encoding="utf-8")
    p.sync(force=True)                      # ほかの ずかんの カードを 隠したときも
    assert len(deployed) == 3 and _site_data()["hide"] == ["20261211-0003-x"]


def test_public_link_with_tag_points_to_shared_zukan(client, monkeypatch):
    # 友人の PC:自分の サイト(friend-zukan)に 上げ、QR は まとめ先(monjan-publish)の <日付-No.>-<印> を 開く
    monkeypatch.setenv("PUBLISH_MODE", "cloudflare")
    monkeypatch.setenv("PUBLISH_PROJECT", "friend-zukan")
    monkeypatch.setenv("PUBLISH_URL", "https://monjan-publish.pages.dev/")
    monkeypatch.setenv("PUBLISH_TAG", "b")
    _make("20261211_090000")
    _make("20261211_100000")
    body = client.get("/api/public-link/20261211_100000").json()
    assert body["slug"] == "20261211-0002"
    assert body["url"] == "https://monjan-publish.pages.dev/#c=20261211-0002-b"
    assert publish.link_problems() == []
    # 会場で 2台目に つないでいる あいだは 1台目が 印なしで 上げるので、QR にも 印を 付けない
    _as_sub(monkeypatch)
    assert client.get("/api/public-link/20261211_100000").json()["url"] == "https://monjan-publish.pages.dev/#c=20261211-0002"
    monkeypatch.setenv("PC_LINK", "off")
    # 印が ないと まとめ先の 同じ 日付-No. の カードが 開いてしまうので 知らせる
    monkeypatch.setenv("PUBLISH_TAG", "")
    assert any("PUBLISH_TAG" in p for p in publish.link_problems())
    monkeypatch.setenv("PUBLISH_TAG", "too-long-tag")
    assert any("PUBLISH_TAG=too-long-tag" in p for p in publish.link_problems())
    assert publish.publish_tag() == ""


def test_headers_allow_other_zukan_to_read():
    # ほかの PC の ずかんの ページが cards.json と ほぞん用の絵を 読めるように(中身は 公開して よいものだけ)
    text = (publish.SITE_SOURCE / "_headers").read_text(encoding="utf-8")
    first_rule = text.split("\n/", 1)[0]
    assert first_rule.startswith("/*") and "Access-Control-Allow-Origin: *" in first_rule
