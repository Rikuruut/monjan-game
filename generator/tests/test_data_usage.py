"""一時保存の整理と容量表示。テスト用の保存先とダミー生成だけを使う。"""

import json
import os
import threading
import time

import pytest
from fastapi.testclient import TestClient

from app import config, data_usage, generator, pipeline, session
from app.image_store import same_pixels
from app.storage import monster_path
from app.main import app
from tests.helpers import jpeg_bytes, make_output, upload


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("IMAGE_CANDIDATES", "2")
    with TestClient(app, client=("127.0.0.1", 1234)) as c:
        yield c


def generate(client):
    photo = upload(client)["photo_id"]
    result = client.post("/api/generate", data={"photo_id": photo}).json()
    assert result["ok"]
    return photo, config.OUTPUTS_DIR / result["output_dir"]


def wait_for_candidates(folder):
    for _ in range(250):
        if "candidates" in json.loads((folder / "result.json").read_text(encoding="utf-8")):
            return
        time.sleep(0.02)
    pytest.fail("候補の保存が完了しませんでした")


@pytest.mark.parametrize("index", [0, 2])
def test_revealed_keeps_selected_image_and_card(client, index):
    photo, folder = generate(client)
    wait_for_candidates(folder)
    (folder / "candidate_2.png").write_bytes(b"chosen")
    expected = (folder / f"candidate_{index}.png").read_bytes()
    if index:
        assert client.post("/api/choose-image", data={"photo_id": photo, "index": index}).is_success
    assert len(list(folder.glob("candidate_*.png"))) == 3
    (folder / "card.png").write_bytes(b"card")
    before = (folder / "result.json").read_bytes()
    for _ in range(2):
        assert client.post("/api/revealed", data={"photo_id": photo, "chosen_image": index}).is_success
    assert not list(folder.glob("candidate_*.png"))
    assert not list(config.UPLOADS_DIR.iterdir())
    assert (folder / "result.json").read_bytes() == before
    assert (folder / "card.png").read_bytes() == b"card"
    assert client.get(f"/api/monster-image/{photo}").content == monster_path(folder).read_bytes()
    assert monster_path(folder).read_bytes() == expected or same_pixels(expected, monster_path(folder))
    assert client.get(f"/api/battle-monster/{photo}").is_success
    assert client.get(f"/api/card-data/{folder.name}").is_success


def test_late_candidates_do_not_reappear(client, monkeypatch):
    release = threading.Event()
    original = generator.OpenAIImageGenerator.generate

    def delayed(self, *args, **kwargs):
        if args[6] is None:
            assert release.wait(10)
        return original(self, *args, **kwargs)

    monkeypatch.setattr(generator.OpenAIImageGenerator, "generate", delayed)
    try:
        photo, folder = generate(client)
        assert (folder / "candidate_0.png").exists()
        assert not (folder / "candidate_1.png").exists()
        assert client.post("/api/revealed", data={"photo_id": photo, "chosen_image": 0}).is_success
    finally:
        release.set()
    wait_for_candidates(folder)
    assert not list(folder.glob("candidate_*.png"))
    assert monster_path(folder).is_file()


def test_unconfirmed_or_damaged_image_keeps_candidates(client):
    photo, folder = generate(client)
    wait_for_candidates(folder)
    client.post("/api/revealed", data={"photo_id": photo, "chosen_image": 2})
    session.finish_candidates(folder.name)
    assert (folder / "candidate_2.png").exists()
    monster_path(folder).write_bytes(b"")
    session.finish_candidates(folder.name, 0)
    assert (folder / "candidate_0.png").exists()


def test_development_can_keep_originals(client, monkeypatch):
    monkeypatch.setenv("KEEP_SOURCE_PHOTOS", "true")
    monkeypatch.setenv("KEEP_CANDIDATES", "true")
    photo, folder = generate(client)
    wait_for_candidates(folder)
    client.post("/api/revealed", data={"photo_id": photo})
    assert (folder / "photo.jpg").read_bytes() == jpeg_bytes()
    assert len(list(folder.glob("candidate_*.png"))) == 3
    assert not list(config.UPLOADS_DIR.iterdir())


def test_expiry_only_for_new_interrupted_sessions(client, monkeypatch):
    _, folder = generate(client)
    wait_for_candidates(folder)
    make_output("20261102_100000")
    old = config.OUTPUTS_DIR / "20261102_100000"
    (old / "candidate_0.png").write_bytes((old / "monster.png").read_bytes())
    (old / "photo.jpg").write_bytes(b"past")
    old_id = "a" * 32
    (config.UPLOADS_DIR / f"{old_id}.json").write_text("{}")
    old_photo = config.UPLOADS_DIR / f"{old_id}.jpg"
    old_photo.write_bytes(b"old")
    failed = upload(client)["photo_id"]

    def fail(*args):
        raise OSError("判定失敗")

    monkeypatch.setattr(pipeline, "quick_check", fail)
    assert not client.post("/api/generate", data={"photo_id": failed}).json()["ok"]
    data_usage.clean_expired()
    assert (config.UPLOADS_DIR / f"{failed}.jpg").exists()
    assert (folder / "candidate_0.png").exists()
    for path in config.UPLOADS_DIR.iterdir():
        os.utime(path, (1, 1))
    fresh = upload(client)["photo_id"]
    data_usage.clean_expired()
    assert not (config.UPLOADS_DIR / f"{failed}.jpg").exists()
    assert not (config.UPLOADS_DIR / f"{failed}.json").exists()
    assert (config.UPLOADS_DIR / f"{fresh}.jpg").exists()
    assert not list(folder.glob("candidate_*.png"))
    assert old_photo.exists() and (old / "candidate_0.png").exists() and (old / "photo.jpg").exists()


def test_storage_summary(client):
    make_output("20261102_100000")
    folder = config.OUTPUTS_DIR / "20261102_100000"
    (folder / "candidate_2.png").write_bytes(b"123")
    (folder / "photo.jpg").write_bytes(b"1234")
    (config.UPLOADS_DIR / "sample.jpg").write_bytes(b"12")
    extra = config.OUTPUTS_DIR / "public-site" / "cards"
    extra.mkdir(parents=True)
    (extra / "monster.png").write_bytes(b"12345")
    response = client.get("/api/storage-usage")
    assert response.headers["cache-control"] == "no-store"
    assert "20261102" not in response.text
    data = response.json()
    assert data["monsters"] == 1 and data["free_bytes"] > 0
    assert data["outputs_bytes"] == sum(f.stat().st_size for f in folder.iterdir()) + 5
    assert data["uploads_bytes"] == 2 and data["photo_bytes"] == 6 and data["candidate_bytes"] == 3
    assert not data["partial"] and not data["keep_photos"] and not data["keep_candidates"]
