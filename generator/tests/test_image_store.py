"""可逆保存と、既存の PNG を含む配信経路のテスト。"""

import io
from pathlib import Path

from fastapi.testclient import TestClient
from PIL import Image

from app import config, image_store, publish
from app.main import app
from app.routes import monsters
from app.storage import monster_path
from tests.helpers import make_output


def original():
    buf = io.BytesIO()
    image = Image.new("RGBA", (320, 240), (180, 55, 20, 255))
    image.putpixel((0, 0), (125, 68, 45, 0))
    image.putpixel((1, 1), (90, 60, 30, 128))
    image.save(buf, format="PNG")
    return buf.getvalue()


def test_verified_webp_and_failed_verification_fallback(tmp_path, monkeypatch):
    png = tmp_path / "monster.png"
    data = original()
    png.write_bytes(data)
    webp = image_store.save_image(png, data)
    assert webp.suffix == ".webp" and not png.exists()
    assert webp.stat().st_size < len(data)
    assert image_store.same_pixels(data, webp)
    assert image_store.same_pixels(image_store.png_bytes(webp), webp)
    monkeypatch.setattr(image_store, "same_pixels", lambda *_: False)
    assert image_store.save_image(png, data) == png
    assert png.read_bytes() == data and not webp.exists()
    assert not list(tmp_path.glob("*.tmp"))


def test_webp_monster_phone_png_and_public_site(monkeypatch):
    name = "20261214_080000"
    make_output(name)
    make_output("20261213_080000")
    folder = config.OUTPUTS_DIR / name
    data = original()
    image_store.save_image(folder / "monster.png", data)
    monkeypatch.setattr(monsters, "find_browser", lambda: Path("mock"))
    calls = []

    def capture(browser, url, path):
        calls.append(url)
        path.write_bytes(data)

    monkeypatch.setattr(monsters, "make_card_png", capture)
    from app import sharing, gallery
    for entry in gallery.gallery_entries(config.OUTPUTS_DIR):
        row = sharing.catalog_row(entry)
        sharing.decide(row, "public" if entry["id"]==name else "exhibit", sharing.version(row))
    client = TestClient(app)
    assert client.get("/api/gallery").json()["total"] == 2
    assert client.get("/api/storage-usage").json()["monsters"] == 2
    assert client.get(f"/api/gallery-thumb/{name}").is_success
    assert client.get(f"/api/output-image/{name}").headers["content-type"] == "image/webp"
    assert client.get("/api/output-image/20261213_080000").headers["content-type"] == "image/png"
    assert client.get(f"/api/battle-monster/{name}").is_success
    for _ in range(2):
        res = client.get(f"/api/card-image/{name}")
        assert res.headers["content-type"] == "image/png"
        assert res.content.startswith(b"\x89PNG") and image_store.same_pixels(res.content, monster_path(folder))
    assert len(calls) == 1 and (folder / "card.webp").exists() and not (folder / "card.png").exists()
    monkeypatch.setenv("PUBLISH_MODE", "local")
    publish.mark_for_publish(name)
    status = publish.Publisher(render=lambda _: calls.append("redraw")).sync()
    assert status["count"] == 1 and status["pending"] == 0 and len(calls) == 1
    assert len(list((publish.site_dir() / "save").glob("*.jpg"))) == 1
