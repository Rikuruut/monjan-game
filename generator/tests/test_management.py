"""管理画面はテスト用フォルダーとDBだけを参照する。"""
import json
import sqlite3

import pytest
from fastapi.testclient import TestClient

from app import config, main, management, operations as ops, storage
from tests.helpers import make_output

KEY = "20261219_110000"
PATH = "/api/manage/records"


@pytest.fixture
def client(monkeypatch, tmp_path):
    monkeypatch.setattr(ops, "DB", tmp_path / "records.sqlite3")
    monkeypatch.setattr(ops, "fault", False)
    return TestClient(main.app, base_url="http://127.0.0.1:8000", client=("127.0.0.1", 8000))


def test_access(client):
    other = TestClient(main.app, base_url="http://localhost", client=("192.168.0.2", 50000))
    assert other.get("/manage/").status_code == 403
    assert other.post(PATH, json={}).status_code == 403
    assert client.post(PATH, json={}, headers={"Origin":"http://example.org"}).status_code == 403
    assert client.get("/manage/", headers={"Host":"example.org"}).status_code == 403
    assert client.get("/manage/").status_code == 200
    assert client.post(PATH, json={"start":"2026-12-21","end":"2026-12-20"}).status_code == 422
    assert not management.catalog_path().exists()


def test_refresh_prices_filters_and_private_fields(client):
    make_output(KEY)
    make_output("20261218_120000", retake=True)
    folder = config.OUTPUTS_DIR / KEY
    (folder / "photo.jpg").write_bytes(b"private")
    raw = storage.read_result(folder)
    raw["image_prompt"] = "private"
    storage.write_result(folder, raw)
    original = (folder / "result.json").read_bytes()
    log = config.OUTPUTS_DIR / storage.USAGE_LOG_NAME
    log.write_text('{"at":"2026-12-18T11:00:00","cost_usd":0.1}\n'
                   '{"at":"2026-12-19T11:00:00","cost_usd":0.2,"kind":"candidate","photo_id":"private"}\n'
                   'broken\n', encoding="utf-8")
    for _ in range(2):
        r = client.post(PATH, json={"refresh": True})
        assert r.status_code == 200 and "private" not in r.text
        data = r.json()
        assert len(data["monsters"]) == 1 and len(data["costs"]) == 2
        assert data["info"]["skipped"] == 1
        assert data["info"]["ops_missing"] == 1
        assert data["monsters"][0]["target"] == KEY
    assert (folder / "result.json").read_bytes() == original
    assert not ops.DB.exists()
    day = client.post(PATH, json={"start":"2026-12-19","end":"2026-12-19"}).json()
    assert len(day["costs"]) == 1 and day["costs"][0]["usd"] == 0.2
    assert len(day["monsters"]) == 1
    assert not client.post(PATH,json={"end":"2026-12-18"}).json()["monsters"]


def test_deduplicate_and_preserve_live_records(client, monkeypatch):
    monkeypatch.setenv("MONJAN_OPS", "1")
    ops.initialize()
    make_output(KEY)
    job = dict(output_dir=KEY, count=1, status="sent", queued_at="2026-12-19T11:21:33")
    (config.OUTPUTS_DIR / KEY / "print.json").write_text(json.dumps(job))
    assert len(client.post(PATH, json={"refresh":True}).json()["prints"]) == 1
    ops.print_event(job)
    with ops.database() as db:
        db.execute("UPDATE prints SET hand=2")
        db.execute("INSERT INTO plays VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
                   ("one","2026-12-19","full",10000,13000,1,"intro",10000,"active","{}",KEY,0,0))
    result = client.post(PATH, json={"refresh":True}).json()
    assert len(result["prints"]) == 1
    assert result["prints"][0]["hand"] == 2
    assert result["plays"][0]["result"] == "進行中"
    assert result["plays"][0]["seconds"] == 3
    assert ops.snapshot()["active"]["id"] == "one"


def test_refresh_during_windows_file_replace(client, monkeypatch):
    from pathlib import Path
    make_output(KEY)
    original = Path.read_text
    attempts = []

    def busy_once(path, *args, **kwargs):
        if path == config.OUTPUTS_DIR / KEY / "result.json":
            attempts.append(path)
            if len(attempts) == 1:
                raise PermissionError("差し替え中")
        return original(path, *args, **kwargs)

    monkeypatch.setattr(Path, "read_text", busy_once)
    result = client.post(PATH, json={"refresh":True}).json()
    assert len(attempts) == 2
    assert result["monsters"][0]["target"] == KEY


def test_sharing(client):
    make_output(KEY)
    url="/api/manage/sharing"
    row=client.post(PATH,json={"refresh":True}).json()["monsters"][0]
    assert row["sharing"]=="pending"
    body=dict(target=KEY,state="allow",revision=row["revision"])
    assert client.post(url,json=body,headers={"Origin":"https://example.org"}).status_code==403
    assert client.post(url,json=dict(body,revision="")).status_code==409
    assert client.post(url,json=body).status_code==200
    management.catalog_path().unlink()
    assert client.post(PATH,json={}).json()["monsters"][0]["sharing"]=="allow"
    assert client.post(url,json=dict(body,state="local")).status_code==200
    assert not management.records("0001","9999",for_sync=True)["monsters"]


def test_visibility_matrix(client):
    from PIL import Image
    from app import publish, sharing
    guest = TestClient(main.app, client=("192.168.0.20",1234))
    make_output(KEY)
    folder = config.OUTPUTS_DIR/KEY
    Image.new("RGB",(20,20),"red").save(folder/"monster.png")
    publish.mark_for_publish(KEY)
    row = client.post(PATH,json={"refresh":True}).json()["monsters"][0]
    url = "/api/manage/sharing"
    assert guest.get("/api/manage/thumb/"+KEY).status_code == 403
    assert guest.get("/api/gallery-detail/"+KEY).status_code == 403
    assert client.get("/api/manage/thumb/"+KEY).status_code == 200
    assert guest.post(url,json=dict(target=KEY,state="public",revision=row["revision"])).status_code == 403
    for state, friend, venue, web in [
        ("pending",False,False,False),("listed",False,False,True),("listed_friend",True,False,True),
        ("allow",True,False,False),
        ("exhibit",True,True,False),("public",True,True,True),("local",False,False,False)]:
        if state=="listed":
            assert client.post(url,json=dict(target=KEY,state=state,revision=row["revision"])).status_code==409
            sharing.decide(sharing.catalog_row(publish.gallery_entries(config.OUTPUTS_DIR)[0]), state, row["revision"])
        else:
            assert client.post(url,json=dict(target=KEY,state=state,revision=row["revision"])).status_code==200
        assert bool(management.records("0001","9999",for_sync=True)["monsters"])==friend
        assert bool(publish.public_entries())==web
        assert bool(guest.get("/api/gallery").json()["total"])==venue
        for route in ("output-image","gallery-thumb","battle-monster","card-data"):
            assert guest.get("/api/"+route+"/"+KEY).status_code==(200 if venue else 404)
        assert client.get("/api/output-image/"+KEY).status_code==200
    (config.OUTPUTS_DIR/"public-hidden.txt").write_text(KEY)
    assert client.post(url,json=dict(target=KEY,state="public",revision=row["revision"])).status_code==409


def test_failed_refresh_preserves_previous_catalog(client, monkeypatch):
    make_output(KEY)
    management.refresh()
    def broken(_):
        raise sqlite3.OperationalError()
    monkeypatch.setattr(management, "_load_costs", broken)
    assert client.post(PATH, json={"refresh": True}).status_code == 503
    assert len(client.post(PATH, json={}).json()["monsters"]) == 1
