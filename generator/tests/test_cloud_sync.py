"""同期先はメモリー内の代役、または明示したローカルのWranglerだけ。"""
import json
import os
import sqlite3
from unittest.mock import Mock

import pytest
from PIL import Image

from app import cloud_sync as sync, config, management, operations as ops, storage
from tests.helpers import make_output

KEY = "20261220_080000"


class FakeCloud:
    def __init__(self):
        self.entries = {}
        self.art = {}
        self.seq = 0
        self.fail = False
        self.cards = []

    def client(self, device):
        remote = sync.Remote({"url":"https://example.invalid","device":device,"token":"test"})

        def request(path, body=None):
            if path == "status":
                return {"ready":True, "device":device, "gallery":1}
            if path=="gallery":
                if body is not None:
                    assert device=="B"
                    self.cards=body
                    return {"ok":True}
                return {"cards":self.cards}
            if path.startswith(("art/","covers/")):
                if body:
                    self.art[device,path] = body
                    return {"ok":True}
                return self.art[remote.peer,path]
            if body:
                for row in body:
                    self.seq += 1
                    self.entries[device,row["kind"],row["item"]] = dict(row,seq=self.seq)
                if self.fail:
                    raise TimeoutError
                return {"ok":True}
            after = int(path.split("=")[1])
            rows = [r for (d,_,_),r in self.entries.items() if d==remote.peer and r["seq"]>after]
            return {"device":remote.peer,"rows":sorted(rows,key=lambda r:r["seq"])[:100]}

        remote.request = request
        return remote


def device(monkeypatch, tmp_path, name):
    root = tmp_path / name
    monkeypatch.setattr(config, "OUTPUTS_DIR", root / "outputs")
    monkeypatch.setattr(ops, "DB", root / "operations/records.sqlite3")
    if config.OUTPUTS_DIR.exists():
        return
    monkeypatch.setenv("MONJAN_OPS","1")
    monkeypatch.setattr(ops, "fault", False)
    ops.initialize()
    make_output(KEY, monster_name="見本"+name)
    folder = config.OUTPUTS_DIR / KEY
    Image.new("RGB",(16,16),"red" if name=="A" else "blue").save(folder/"monster.png")
    (folder/"photo.jpg").write_bytes(b"PRIVATE-SOURCE")
    raw=storage.read_result(folder)
    raw.update(image_prompt="PRIVATE-PROMPT", card={"no":1})
    storage.write_result(folder,raw)
    with ops.database() as db:
        db.execute("INSERT INTO plays VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
                   ("one","2026-12-19","full",10000,13000,1,"intro",10000,"done","{}",KEY,0,0))
    ops.print_event(dict(output_dir=KEY,count=1,status="sent",queued_at="2026-12-20T08:00:00"))
    storage.append_usage_log(config.OUTPUTS_DIR,{"at":"2026-12-20T08:00:00","cost_usd":0.05})


def test_disabled(monkeypatch):
    monkeypatch.setattr(sync, "sync_once", Mock())
    sync.run()
    sync.sync_once.assert_not_called()
    data={}
    sync.merge(data,"","")
    assert not data["sync"]["enabled"]


def approve():
    management.refresh()
    row = management.records("0001","9999")["monsters"][0]
    management.change_sharing(KEY, "allow", row["revision"])


def test_private_by_default_and_modified_art(monkeypatch, tmp_path):
    cloud = FakeCloud()
    a = cloud.client("A")
    device(monkeypatch,tmp_path,"A")
    sync.sync_once(a)
    assert not cloud.art and len(cloud.entries)==3
    for entry in cloud.entries.values():
        if entry["kind"] in ("plays","prints"):
            assert entry["body"]["name"] is None and entry["body"]["no"] is None
    approve()
    snapshot=management.records("0001","9999",for_sync=True)
    assert len(snapshot["monsters"])==1
    Image.new("RGB",(16,16),"green").save(config.OUTPUTS_DIR/KEY/"monster.png")
    with sqlite3.connect(a.database()) as db, pytest.raises(ValueError):
        sync._push(db,a,snapshot)
    sync.sync_once(a)
    assert not cloud.art
    assert management.records("0001","9999")["monsters"][0]["sharing"]=="pending"
    approve()
    management.change_sharing(KEY,"local","")
    sync.sync_once(a)
    assert not cloud.art and "見本" not in str(cloud.entries)


def test_two_devices(monkeypatch, tmp_path):
    cloud = FakeCloud()
    local = os.getenv("MONJAN_TEST_LOCAL_WORKER")=="1"

    def remote(name):
        if not local:
            return cloud.client(name)
        return sync.Remote({"url":"http://127.0.0.1:8793","device":name,
                            "token":"localtest-localtest-localtest-"+name.lower()*8})

    a,b = remote("A"), remote("B")
    device(monkeypatch,tmp_path,"A")
    approve()
    if not local:
        cloud.fail=True
        with pytest.raises(TimeoutError):
            sync.sync_once(a)
        cloud.fail=False
    sync.sync_once(a)
    sync.sync_once(a)
    if not local:
        assert len(cloud.entries)==4
        assert "PRIVATE" not in str(cloud.entries)
        assert all(b"PRIVATE" not in raw for raw in cloud.art.values())
    device(monkeypatch,tmp_path,"B")
    approve()
    sync.sync_once(b)
    monkeypatch.setenv("MONJAN_SYNC","true")
    monkeypatch.setattr(sync,"profile",lambda:{"url":b.url,"device":"B","token":b.token})
    data=management.records("0001","9999")
    sync.merge(data,"0001","9999")
    for kind in sync.KINDS:
        assert len(data[kind])==2
        assert {row["device"] for row in data[kind]}=={"A","B"}
    assert sum(r["usd"] for r in data["costs"])==pytest.approx(0.1)
    image=next(r["image"] for r in data["monsters"] if r["device"]=="A")
    with Image.open(b.art(image)) as im:
        assert im.getpixel((0,0))[0] > 200
    assert len(list(config.OUTPUTS_DIR.glob("*/result.json")))==1
    folder=config.OUTPUTS_DIR / KEY
    raw=storage.read_result(folder)
    raw["monster"]["monster_name"]="変更後"
    storage.write_result(folder,raw)
    management.refresh()
    assert not management.records("0001","9999",for_sync=True)["monsters"]
    approve()
    sync.sync_once(b)
    device(monkeypatch,tmp_path,"A")
    sync.sync_once(a)
    with sqlite3.connect(a.database()) as db:
        rows=db.execute("SELECT body FROM received WHERE kind='monsters'").fetchall()
        assert len(rows)==1 and json.loads(rows[0][0])["name"]=="変更後"
