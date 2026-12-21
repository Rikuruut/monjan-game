"""F2の公開設定。実際の公開サイト・.env・認証情報にはアクセスしない。"""
from unittest.mock import Mock

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app import config, main, publish, web_controls
from tests.test_publish import _make

URL = "/api/manage/web"
KEY = "20261211_090000"


@pytest.fixture
def pc(monkeypatch,tmp_path):
    monkeypatch.setattr(config,"BASE_DIR",tmp_path)
    env = tmp_path/".env"
    env.write_bytes(b"# config\r\nPUBLISH_MODE=off\r\nOTHER=123\r\n")
    monkeypatch.setenv("PUBLISH_PROJECT","monjan-publish")
    monkeypatch.setenv("CLOUDFLARE_API_TOKEN","fake")
    monkeypatch.setenv("CLOUDFLARE_ACCOUNT_ID","fake")
    monkeypatch.setenv("PUBLISH_URL","")
    monkeypatch.setattr(web_controls,"published_cards",lambda:{"20261210-0002":"以前"})
    def render(key):
        Image.new("RGB",(16,24),"red").save(config.OUTPUTS_DIR/key/"card.png")
    p = publish.Publisher(render=render,deploy=Mock(return_value="ok"))
    p.start=Mock()
    monkeypatch.setattr(publish,"publisher",p)
    _make(KEY)
    client=TestClient(main.app,base_url="http://127.0.0.1",client=("127.0.0.1",1234))
    return client,p,env


def preview(client):
    res=client.post(URL,json={"action":"preview"})
    assert res.status_code==200
    return res.json()


def test_manual_while_off_and_repeat(pc,monkeypatch):
    client,p,env=pc
    raw=env.read_bytes()
    data=preview(client)
    assert data["added"]==["20261211-0001"] and data["removed"]==["20261210-0002"]
    p._deploy.assert_not_called()
    live={"20261210-0002":"以前"}
    monkeypatch.setattr(web_controls,"published_cards",lambda:live.copy())
    def deploy(site):
        assert client.get("/api/manage/web-status").json()["state"]=="running"
        live.clear()
        live.update({"20261211-0001":"ゴリシザー"})
        return "ok"
    p._deploy.side_effect=deploy
    for _ in range(2):
        res=client.post(URL,json=dict(action="now",confirmation=preview(client)["confirmation"]))
        assert res.status_code==200 and res.json()["count"]==1 and not res.json()["auto"]
    assert p._deploy.call_count==2
    assert client.get("/api/manage/web-status").json()["state"]=="verified"
    assert raw==env.read_bytes() and publish.publish_mode()=="off"
    p.start.assert_not_called()


def test_stale_public_listing_is_not_success(pc,monkeypatch):
    client,p,env=pc
    monkeypatch.setattr(web_controls.time,"sleep",lambda _:None)
    res=client.post(URL,json=dict(action="now",confirmation=preview(client)["confirmation"]))
    p._deploy.assert_called_once()
    assert res.status_code==409
    assert client.get("/api/manage/web-status").json()["state"]=="error"


def test_interrupted_update(pc):
    client,p,env=pc
    web_controls._record("カード画像を作成中")
    assert client.get("/api/manage/web-status").json()["state"]=="interrupted"


def test_toggle_and_persist(pc):
    client,p,env=pc
    token=preview(client)["confirmation"]
    assert client.post(URL,json=dict(action="on",confirmation=token)).json()["auto"]
    p.start.assert_called_once()
    assert publish.publish_mode()=="cloudflare"
    assert env.read_bytes()==b"# config\r\nPUBLISH_MODE=cloudflare\r\nOTHER=123\r\n"
    assert not client.post(URL,json=dict(action="off")).json()["auto"]
    assert publish.publish_mode()=="off"
    p.sync()
    p._deploy.assert_not_called()


def test_conflict_and_access(pc,monkeypatch):
    client,p,env=pc
    guest=TestClient(main.app,client=("192.168.0.15",1234))
    assert guest.post(URL,json=dict(action="off")).status_code==403
    assert client.post(URL,json=dict(action="off"),headers={"Origin":"https://example.org"}).status_code==403
    assert client.post(URL,json=dict(action="now")).status_code==409
    token=preview(client)["confirmation"]
    (config.OUTPUTS_DIR/"public-hidden.txt").write_text(KEY)
    assert client.post(URL,json=dict(action="now",confirmation=token)).status_code==409
    monkeypatch.setattr(publish.shared_gallery,"role",lambda:"B")
    assert client.post(URL,json=dict(action="preview")).status_code==409
    p._deploy.assert_not_called()


@pytest.mark.parametrize("stage",["render","deploy"])
def test_failure_does_not_enable_or_report_success(pc,stage):
    client,p,env=pc
    setattr(p,"_"+stage,Mock(side_effect=RuntimeError("sensitive")))
    res=client.post(URL,json=dict(action="now",confirmation=preview(client)["confirmation"]))
    assert res.status_code==409 and "sensitive" not in res.text
    assert publish.publish_mode()=="off"
    if stage=="render":
        p._deploy.assert_not_called()
