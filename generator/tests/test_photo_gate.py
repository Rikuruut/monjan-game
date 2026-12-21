"""前の子の 体験の とちゅうに 届いた 写真で 上書きしない(2026年12月18日。design/staff-menu-review.md の 高1)。

PC(core.js)は 撮影待ちの あいだだけ「写真を 受け取れる」と WebSocket で 知らせる。サーバーは
どの PC も 受け取れないときは /api/upload を 409(code busy)で 断り、保存も PC への 知らせも しない。
知らせと 写真が すれちがって PC が 受け取らなかったときは、送った スマホへ photo_rejected を 返す。
API(OpenAI)は 使わない。
"""

import time
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient

import app.main as main
from app import config
from app.ws_manager import ws_manager
from tests.helpers import jpeg_bytes


@pytest.fixture(autouse=True)
def fresh_gate():
    """ほかの テストへ 受付の 状態を 持ちこさない(写真を 送る テストは PC なしで 受け付ける 前提)"""
    ws_manager._left_closed = False
    yield
    ws_manager._left_closed = False


def post_photo(client, animal="ライオン"):
    return client.post("/api/upload", files={"photo": ("photo.jpg", jpeg_bytes(), "image/jpeg")}, data={"animal": animal})


def wait_until(check, timeout=3.0):
    """WebSocket の 知らせを サーバーが 受け取るまで 待つ(送る側は 返事を 待たないため)。"""
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        if check():
            return True
        time.sleep(0.01)
    return False


def test_no_pc_connected_accepts_as_before():
    """PC が つながっていない(バトルの ページ・テストの 道具)ときは これまでどおり 受け付ける。"""
    client = TestClient(main.app)
    assert not ws_manager.photo_gate_closed()
    res = post_photo(client)
    assert res.status_code == 200 and res.json()["ok"]


def test_exhibition_waits_for_receipt_and_can_resend(monkeypatch):
    monkeypatch.setenv("MONJAN_OPS", "0")
    with TestClient(main.app) as client, ThreadPoolExecutor(1) as pool:
        def send():
            return client.post("/api/upload", files={"photo": ("photo.jpg", jpeg_bytes(), "image/jpeg")},
                               data={"require_pc": "true"})

        assert send().json()["code"] == "offline"
        assert not list(config.UPLOADS_DIR.glob("*.jpg"))
        with client.websocket_connect("/ws?role=pc") as pc:
            pc.receive_json()
            pc.send_json({"type": "photo_gate", "open": True})
            assert wait_until(lambda: ws_manager.receiver() is not None)
            task = pool.submit(send)
            received = pc.receive_json()
            assert not task.done()
            pc.send_json({"type": "photo_rejected", "photo_id": received["photo_id"]})
            assert task.result(timeout=3).json()["code"] == "busy"
            assert not list(config.UPLOADS_DIR.glob("*.jpg"))
            task = pool.submit(send)
            received = pc.receive_json()
            pc.send_json({"type": "photo_received_ack", "photo_id": received["photo_id"]})
            assert task.result(timeout=3).json()["photo_id"] == received["photo_id"]
            task = pool.submit(send)
            pc.receive_json()
        assert task.result(timeout=3).json()["code"] == "offline"
        assert not ws_manager._receipts


def test_closed_gate_rejects_without_saving_and_reopens():
    client = TestClient(main.app)
    with client.websocket_connect("/ws?role=pc") as pc, client.websocket_connect("/ws?role=phone") as phone:
        assert pc.receive_json()["type"] == "phone_status"
        assert pc.receive_json() == {"type": "phone_status", "connected": True}
        # 知らせて こない PC(古い ページ)は 受け取れる と みなす
        assert not ws_manager.photo_gate_closed()

        # 前の子の 体験の とちゅう(誕生・名前えらび・F2 など)
        pc.send_json({"type": "photo_gate", "open": False})
        assert wait_until(ws_manager.photo_gate_closed)
        busy = post_photo(client)
        assert busy.status_code == 409
        body = busy.json()
        assert body["ok"] is False and body["code"] == "busy" and "おわったら" in body["detail"]

        # 撮影待ちに もどった:受け取る(PC へ photo_received・スマホへ upload_done)
        pc.send_json({"type": "photo_gate", "open": True})
        assert wait_until(lambda: not ws_manager.photo_gate_closed())
        ok = post_photo(client, animal="ゴリラ")
        assert ok.status_code == 200
        received = pc.receive_json()
        assert received["type"] == "photo_received" and received["photo_id"] == ok.json()["photo_id"]
        assert received["animal"] == "ゴリラ"
        assert phone.receive_json() == {"type": "upload_done", "photo_id": ok.json()["photo_id"]}
    # 切れたら 受け付けに もどる(閉じた まま 残らない)
    assert wait_until(lambda: not ws_manager.photo_gate_closed())


def test_one_open_pc_is_enough():
    """開発用の 2つめの タブ などで PC が 2つ つながっていても、どちらかが 受け取れれば 受け付ける。"""
    client = TestClient(main.app)
    with client.websocket_connect("/ws?role=pc") as a, client.websocket_connect("/ws?role=pc") as b:
        a.receive_json()
        b.receive_json()
        a.send_json({"type": "photo_gate", "open": False})
        b.send_json({"type": "photo_gate", "open": True})
        assert wait_until(lambda: len(ws_manager._photo_gate) == 2)
        assert not ws_manager.photo_gate_closed()
        b.send_json({"type": "photo_gate", "open": False})
        assert wait_until(ws_manager.photo_gate_closed)
        assert post_photo(client).status_code == 409


def test_rejected_photo_is_returned_to_phone():
    """知らせと 写真が すれちがった:PC が 受け取らなかった 写真を、送った スマホへ 返す(写真を 残して 確認の 画面へ)。"""
    client = TestClient(main.app)
    with client.websocket_connect("/ws?role=pc") as pc, client.websocket_connect("/ws?role=phone") as phone:
        pc.receive_json()
        pc.receive_json()
        photo_id = "ab" * 16
        # まだ 受け取れる と 言っている あいだは 返さない(ほかの PC が 使うかもしれない)
        pc.send_json({"type": "photo_rejected", "photo_id": photo_id})
        # 閉じてから 断ると スマホへ 届く
        pc.send_json({"type": "photo_gate", "open": False})
        pc.send_json({"type": "photo_rejected", "photo_id": photo_id})
        assert phone.receive_json() == {"type": "photo_rejected", "photo_id": photo_id}
        # 形の おかしい ID・知らない 知らせ・JSON で ない 文字は 無視する(接続も 切らない)
        pc.send_json({"type": "photo_rejected", "photo_id": "../x"})
        pc.send_text("こわれた")
        pc.send_json(["photo_gate"])
        pc.send_json({"type": "photo_gate", "open": True})
        assert wait_until(lambda: not ws_manager.photo_gate_closed())


def test_phone_cannot_set_gate():
    """スマホから 送っても 受付は 変わらない(閉じられるのは PC だけ)。"""
    client = TestClient(main.app)
    with client.websocket_connect("/ws?role=pc") as pc, client.websocket_connect("/ws?role=phone") as phone:
        pc.receive_json()
        pc.receive_json()
        phone.send_json({"type": "photo_gate", "open": False})
        time.sleep(0.1)
        assert not ws_manager.photo_gate_closed()
        assert post_photo(client).status_code == 200


def test_last_pc_left_closed_keeps_rejecting_until_pc_returns():
    """前の子が バトルの ページへ 移った(撮影の ページは 閉じた まま 離れた):つぎに 撮影の ページが つながるまで 断る。"""
    client = TestClient(main.app)
    with client.websocket_connect("/ws?role=pc") as pc:
        pc.receive_json()
        pc.send_json({"type": "photo_gate", "open": False})
        assert wait_until(ws_manager.photo_gate_closed)
    # バトル中(PC は つながっていない)
    assert wait_until(lambda: ws_manager.count("pc") == 0)
    assert ws_manager.photo_gate_closed()
    res = post_photo(client)
    assert res.status_code == 409 and res.json()["code"] == "busy"
    # 撮影の ページへ もどった(まだ 知らせて いなくても 受け取れる と みなす)
    with client.websocket_connect("/ws?role=pc") as pc:
        pc.receive_json()
        assert not ws_manager.photo_gate_closed()
        pc.send_json({"type": "photo_gate", "open": True})
        assert post_photo(client).status_code == 200


def test_last_pc_left_open_accepts_as_before():
    """撮影待ちの まま 閉じた(開発中・つなぎ直し)ときは これまでどおり 受け付ける。"""
    client = TestClient(main.app)
    with client.websocket_connect("/ws?role=pc") as pc:
        pc.receive_json()
        pc.send_json({"type": "photo_gate", "open": True})
        assert wait_until(lambda: ws_manager._photo_gate and all(ws_manager._photo_gate.values()))
    assert wait_until(lambda: ws_manager.count("pc") == 0)
    assert not ws_manager.photo_gate_closed()
    assert post_photo(client).status_code == 200
