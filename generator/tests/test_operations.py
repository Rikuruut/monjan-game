"""当日運営の記録・認証。テストでは専用の一時DBと模擬印刷を使用。"""
from datetime import datetime

import pytest
from fastapi.testclient import TestClient

from app import config, main, operations as ops, printing
from app.routes import operations as api
from tests.helpers import make_output

pytestmark = pytest.mark.usefixtures("confirmed_printer")

BASE = "http://localhost:8000"
HEADERS = {"Origin": BASE}
NAME = "20261219_123456"


@pytest.fixture
def devices(monkeypatch, tmp_path):
    monkeypatch.setenv("MONJAN_OPS", "1")
    monkeypatch.setattr(ops, "DB", tmp_path / "db.sqlite3")
    monkeypatch.setattr(api, "sessions", {})
    ops.initialize()
    pc = TestClient(main.app, base_url=BASE, client=("127.0.0.1", 1000))
    other = TestClient(main.app, base_url=BASE, client=("192.168.0.7", 1000), headers=HEADERS)
    return pc, other


def connect(pc, other):
    code = pc.post("/api/ops/pair", json={}, headers=HEADERS).json()["code"]
    assert other.post("/api/ops/login", json={"code": code}).status_code == 200
    return code


def event(start, seq=1, result="active", ident="a"):
    return dict(id=ident*32, mode="full", started=start, at=start+1000*seq, seq=seq,
                stage="intro", since=start, durations={"intro":1000*seq}, result=result)


def test_connection_status(devices, monkeypatch):
    import base64
    from app.routes.link import _qr_png
    pc, other = devices
    monkeypatch.setattr(config, "phone_url", lambda: "http://192.168.0.20:8000/phone")
    path = "/api/ops/connection"
    def status():
        response = pc.post(path, json={}, headers=HEADERS)
        assert response.headers["Cache-Control"] == "no-store"
        return response.json()

    code = api.issue()
    first = status()
    assert first["url"] == "http://192.168.0.20:8000/ops/"
    assert base64.b64decode(first["qr"]) == _qr_png(first["url"])
    assert first["code"] == code and first["state"] == "valid"
    assert first["active"] == 0
    assert other.post(path, json={}).status_code == 403
    assert pc.post(path, json={}, headers={"Origin": "http://other"}).status_code == 403
    assert other.post("/api/ops/login", json={"code": code}).status_code == 200
    assert status()["state"] == "used" and not status()["code"]
    assert status()["active"] == 1
    assert other.post(path, json={}).status_code == 403
    second = TestClient(main.app, base_url=BASE, client=("192.168.0.8", 1000), headers=HEADERS)
    connect(pc, second)
    assert status()["active"] == 2
    assert other.get("/api/ops/live").status_code == 200
    assert second.post("/api/ops/logout", json={}).status_code == 200
    assert status()["active"] == 1
    token = other.cookies.get(api.COOKIE)
    until, seen = api.sessions[token]
    api.sessions[token] = (until, seen-16)
    assert status()["active"] == 0
    assert other.get("/api/ops/live").status_code == 200
    assert status()["active"] == 1
    api.sessions[token] = (0, seen)
    assert status()["active"] == 0 and token not in api.sessions


def test_connection_expiry_and_wifi(devices, monkeypatch):
    pc, other = devices
    monkeypatch.setattr(config, "phone_url", lambda: "http://127.0.0.1:8000/phone")
    api.issue()
    monkeypatch.setattr(api, "expires", 0)
    data = pc.post("/api/ops/connection", json={}, headers=HEADERS).json()
    assert data["state"] == "expired" and not data["code"]
    assert data["qr"] == data["url"] == ""


def test_default_off(monkeypatch):
    monkeypatch.delenv("MONJAN_OPS", raising=False)
    assert TestClient(main.app).get("/ops/").status_code == 404


def test_permissions(devices):
    pc, other = devices
    for path in ["live", "history", "export.csv"]:
        assert other.get("/api/ops/"+path).status_code == 401
    assert other.post("/api/ops/pair", json={}).status_code == 403
    code = connect(pc, other)
    assert other.post("/api/ops/login", json={"code":code}).status_code == 401
    assert other.post("/api/ops/event", json=event(ops.now())).status_code == 403
    assert other.post("/api/staff/print/x", json={}).status_code == 403
    assert other.post("/api/card-print/x").status_code == 403
    assert other.post("/api/ops/handoff", json={}, headers={"Origin":"http://other"}).status_code == 403
    assert other.get("/api/ops/live").status_code == 200
    assert other.post("/api/ops/logout", json={}).status_code == 200
    assert other.get("/api/ops/live").status_code == 401


def test_limits(devices,monkeypatch):
    pc,other=devices
    code=api.issue()
    monkeypatch.setattr(api,"expires",0)
    for _ in range(5):
        assert other.post("/api/ops/login",json={"code":code}).status_code==401
    assert other.post("/api/ops/login",json={"code":code}).status_code==429


def test_delayed_completion_does_not_replace_next_play(devices, monkeypatch):
    pc, _ = devices
    monkeypatch.setattr(api, "is_dry_run", lambda: False)
    start = ops.now() - 30000
    first = event(start)
    second = event(start + 10000, ident="b")
    done = event(start, 3, "done")
    for payload in (first, second, done, done):
        pc.post("/api/ops/event", json=payload, headers=HEADERS).raise_for_status()
    view = ops.snapshot()
    assert view["active"]["id"] == second["id"]
    assert view["summary"] == {"average": 3000, "total": 1}


def test_plays(devices, monkeypatch):
    pc, other = devices
    connect(pc, other)
    start = ops.now()-30000
    send = lambda e: pc.post("/api/ops/event", json=e, headers=HEADERS).raise_for_status()
    send(event(start,2,"done"))
    assert ops.snapshot()["summary"]["total"]==0
    monkeypatch.setattr(api, "is_dry_run", lambda: False)
    send(event(start+3000,1,ident="b"))
    send(event(start+3000,3,"done","b"))
    send(event(start+3000,2,"active","b"))
    send(event(start+3000,3,"done","b"))
    send(event(start+10000,1,ident="c"))
    send(event(start+12000,1,ident="d"))
    send(event(start+12000,2,"abort","d"))
    day=ops.day(start)
    rows=other.get("/api/ops/history?day="+day).json()
    assert [r["result"] for r in rows]==["abort","lost","done","done"]
    assert other.get("/api/ops/live").json()["summary"]=={"average":3000,"total":1}
    csv=other.get("/api/ops/export.csv?day="+day).content.decode("utf-8-sig")
    assert len(csv.splitlines())==5 and "テスト" in csv and "本番" in csv


def test_rollover_and_reboot(devices):
    start=int(datetime(2026,12,19,23,59,59,tzinfo=ops.JST).timestamp()*1000)
    for i in range(20):
        e=event(start+i*5000,3,"done")
        e["id"]=f"{i:032x}"
        ops.record(api.Event(**e),"",False)
    ops.initialize()
    assert len(ops.history("2026-12-19"))==1
    assert len(ops.history("2026-12-20"))==19


def test_print_pipeline(devices,monkeypatch):
    pc,other=devices
    connect(pc,other)
    monkeypatch.setenv("PRINT_MODE","printer")
    make_output(NAME)
    q=printing.PrintQueue(autostart=False,make_pdf=lambda n:config.OUTPUTS_DIR/n/"monster.png",
                          send=lambda *a,**kw:None)
    q.submit(NAME,3,"ゴリシザー")
    assert ops.snapshot()["jobs"][0]["status"]=="queued"
    q.drain()
    job=other.get("/api/ops/live").json()["jobs"][0]
    assert job["status"]=="sent"
    def change(v,a):
        return other.post("/api/ops/handoff",json={"id":job["id"],"version":v,"action":a}).status_code
    assert change(0,2)==409
    assert change(0,1)==200
    assert change(0,1)==409
    assert change(1,2)==200
    q.submit(NAME,3,"ゴリシザー",force=True)
    q.drain()
    ops.initialize()
    assert [j["hand"] for j in ops.snapshot()["jobs"]]==[0,2]
    assert change(2,1)==200


def test_failed_and_pdf(devices):
    for i,status in enumerate(["saved","failed","sent"]):
        ops.print_event(dict(output_dir=NAME,count=i+1,status=status))
    sent,failed,saved=ops.snapshot()["jobs"]
    assert not ops.handoff(sent["id"],0,3)
    assert ops.handoff(failed["id"],0,3)
    assert not ops.handoff(saved["id"],0,1)


def test_reconcile_interrupted(devices):
    ops.print_event(dict(output_dir=NAME,count=1,status="sending"))
    ops.reconcile(lambda name: ("ok", dict(output_dir=name,count=1,status="sent")))
    assert ops.snapshot()["jobs"][0]["status"]=="sent"
    ops.print_event(dict(output_dir=NAME,count=2,status="making"))
    ops.reconcile(lambda name: ("unreadable", None))
    assert ops.snapshot()["jobs"][0]["status"]=="failed"


def test_storage_failure_does_not_stop_print(devices, monkeypatch, tmp_path):
    monkeypatch.setenv("PRINT_MODE","printer")
    make_output(NAME)
    monkeypatch.setattr(ops,"DB",tmp_path)
    monkeypatch.setattr(ops,"fault",False)
    queue=printing.PrintQueue(autostart=False,make_pdf=lambda n:config.OUTPUTS_DIR/n/"monster.png",
                              send=lambda *a,**kw:None)
    queue.submit(NAME,1,"確認")
    queue.drain()
    assert printing.read_print_state(NAME)["status"]=="sent"
    assert ops.fault


def test_active_card_and_modes(devices, monkeypatch):
    pc,other=devices
    connect(pc,other)
    make_output(NAME)
    photo="f"*32
    api.session.photo_outputs[photo]=NAME
    start=ops.now()-30000
    for index,mode in enumerate(("full","cardOnly","battleOnly")):
        e=event(start+index*4000,ident="abc"[index])
        e.update(mode=mode,photo=NAME if mode=="battleOnly" else photo,stage="s4")
        pc.post("/api/ops/event",json=e,headers=HEADERS).raise_for_status()
        active=other.get("/api/ops/live").json()["active"]
        assert active["mode"]==mode and active["card"]["name"]=="ゴリシザー"
        e.update(result="done",seq=2)
        pc.post("/api/ops/event",json=e,headers=HEADERS).raise_for_status()
    assert other.get("/api/ops/live").json()["active"] is None
