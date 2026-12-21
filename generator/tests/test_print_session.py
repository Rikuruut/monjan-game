"""家でのプレイや停止前の依頼を、あとから実機に送らない。実印刷なし。"""
import pytest
from fastapi.testclient import TestClient
from app import main, config, printing, print_session, winprint
from app.routes import monsters
from tests.helpers import make_output

CARD = "20261219_150001"
PATH = "/api/staff/print-switch"
SELECT = "/api/staff/printer"


def test_select_and_restart(venue, monkeypatch):
    pc, q, sent = venue
    current = pc.get(PATH).json()
    home, school = current["choices"]
    request = {**current, "destination": home}
    assert pc.post(SELECT, json={**request, "destination": "unknown"}).status_code == 409
    assert pc.post(SELECT, json=request, headers={"Origin": "http://elsewhere"}).status_code == 403
    assert pc.post(SELECT, json=request).status_code == 200
    assert pc.post(PATH, json={**request, "enabled": True}).status_code == 409
    monkeypatch.setattr(print_session, "session", print_session.PrintSession())
    assert printing.print_mode() == "off"
    assert printing.printer_name() == pc.get(PATH).json()["destination"] == home
    assert switch(pc, True).status_code == 200
    assert pc.post("/api/card-print/"+CARD).json()["queued"]
    def choose_school():
        return pc.post(SELECT, json={**pc.get(PATH).json(), "destination": school})
    assert choose_school().status_code == 409
    assert switch(pc, False).status_code == 200
    assert choose_school().status_code == 200
    assert printing.printer_name() == school
    assert switch(pc, True).status_code == 200
    q.drain()
    assert not sent
    assert q.submit(CARD, 1, "確認", force=True)["queued"]
    q.drain()
    assert len(sent) == 1


@pytest.fixture
def venue(monkeypatch):
    monkeypatch.setenv("PRINT_MODE", "printer")
    monkeypatch.setenv("PRINTER_NAME", "Canon")
    monkeypatch.setattr(print_session, "session", print_session.PrintSession())
    monkeypatch.setattr(winprint, "spool_state", lambda name: (0, 0, 0))
    make_output(CARD)
    sent = []
    q = printing.PrintQueue(autostart=False, make_pdf=lambda n: config.OUTPUTS_DIR/n/"monster.png",
                            send=lambda pdf, **kw: sent.append(pdf))
    monkeypatch.setattr(monsters, "print_queue", q)
    monkeypatch.setattr(printing, "print_queue", q)
    pc = TestClient(main.app, base_url="http://localhost:8000", client=("127.0.0.1", 50000),
                    headers={"Origin": "http://localhost:8000"})
    return pc, q, sent


def switch(pc, enabled):
    current = pc.get(PATH).json()
    return pc.post(PATH, json={**current, "enabled": enabled})


def test_home_play_never_requeued(venue):
    pc, q, sent = venue
    assert pc.get("/api/staff/setup").json()["make_ready"] is False
    assert pc.get("/api/print-jobs").json()["locked"]
    for path in [f"/api/card-print/{CARD}", f"/api/card-print/{CARD}?force=true",
                 "/api/card-back-print", "/api/print-calibration-sheet/front"]:
        assert not pc.post(path).json()["queued"]
    assert pc.post("/api/staff/print/"+CARD, json={"action":"first","expectedCount":0}).status_code == 409
    assert q.jobs() == [] and printing.read_print_state(CARD) is None
    assert switch(pc, True).status_code == 200
    q.drain()
    assert not sent
    assert pc.post("/api/card-print/"+CARD).json()["queued"]
    q.drain()
    assert len(sent) == 1
    assert switch(pc, False).status_code == 200
    assert not q.submit(CARD, 1, "確認", force=True)["queued"]


@pytest.mark.parametrize("state", [(0x400,0,0),(0,128,0),(0,16,0),(0,1,0),(0,2,0),(0,0,2)])
def test_block_at_start(venue, monkeypatch, state):
    pc,q,sent = venue
    monkeypatch.setattr(winprint, "spool_state", lambda name: state)
    assert switch(pc, True).status_code == 409
    assert printing.print_mode() == "off"
    assert not q.submit(CARD, 1, "確認")["queued"] and not sent


def test_status_read_failure(venue, monkeypatch):
    pc,_,_ = venue
    def broken(name):
        raise OSError("取得失敗")
    monkeypatch.setattr(winprint, "spool_state", broken)
    assert switch(pc, True).status_code == 409
    assert printing.print_mode() == "off"


@pytest.mark.parametrize("change", ["restart", "offline", "new_printer", "next_day"])
def test_change_after_acceptance(venue, monkeypatch, change):
    pc,q,sent = venue
    assert switch(pc, True).status_code == 200
    assert q.submit(CARD, 1, "確認")["queued"]
    if change == "restart":
        switch(pc, False)
        assert switch(pc, True).status_code == 200
    elif change == "offline":
        monkeypatch.setattr(winprint, "spool_state", lambda name: (0x400, 0, 0))
    elif change == "new_printer":
        monkeypatch.setenv("PRINTER_NAME", "別の機械")
    else:
        monkeypatch.setattr(print_session.session, "_day", None)
    q.drain()
    assert not sent
    assert q.jobs()[0]["status"] == "failed"
    assert printing.print_mode() == ("printer" if change == "restart" else "off")


def test_requires_local_and_current_confirmation(venue, monkeypatch):
    pc,_,_ = venue
    payload = {**pc.get(PATH).json(), "enabled": True}
    other = TestClient(main.app, client=("192.168.1.2", 50000))
    assert other.get(PATH).status_code == 403
    assert other.post(PATH, json=payload).status_code == 403
    assert pc.post(PATH, json=payload, headers={"Origin":"http://elsewhere"}).status_code == 403
    assert pc.post(PATH, json={**payload,"destination":"別の機械"}).status_code == 409
    switch(pc, False)
    assert pc.post(PATH, json=payload).status_code == 409
    for mode in ("off", "pdf"):
        monkeypatch.setenv("PRINT_MODE", mode)
        assert switch(pc, True).status_code == 409
        assert printing.print_mode() == mode
