"""展示前チェック。外部通信も実機印刷も行わない。"""
from unittest.mock import Mock

from fastapi.testclient import TestClient

from app import config, main, operations, preflight, print_session, winprint


def test_access_and_safe_error(monkeypatch):
    path = "/api/staff/preflight/network"
    probe = Mock(side_effect=RuntimeError("secret-value"))
    monkeypatch.setitem(preflight.CHECKS, "network", probe)
    assert TestClient(main.app).post(path, json={}).status_code == 403
    local = TestClient(main.app, base_url="http://localhost:8000", client=("127.0.0.1", 50000))
    assert local.post(path, json={}, headers={"Origin": "http://example.org"}).status_code == 403
    probe.assert_not_called()
    result = local.post(path, json={})
    assert result.json()["status"] == "error"
    assert "secret-value" not in result.text


def test_network_down(monkeypatch):
    monkeypatch.setattr(preflight.socket, "create_connection", Mock(side_effect=TimeoutError))
    assert preflight.network()[0] == "error"


def test_no_generation(monkeypatch):
    client = Mock()
    make_client = Mock(return_value=client)
    monkeypatch.setattr(preflight.openai_client, "get_client", make_client)
    assert preflight.image_api()[0] == "warn"
    monkeypatch.setenv("DRY_RUN", "false")
    monkeypatch.setenv("OPENAI_API_KEY", "")
    assert preflight.image_api()[0] == "error"
    make_client.assert_not_called()
    monkeypatch.setenv("OPENAI_API_KEY", "fake")
    assert preflight.image_api()[0] == "ok"
    client.models.retrieve.assert_called_once_with("test-image-model")
    assert len(client.mock_calls) == 1


def test_queue_and_gate(monkeypatch, confirmed_printer):
    monkeypatch.setenv("PRINT_MODE", "printer")
    assert preflight.printer()[0] == "ok"
    print_session.session.stop()
    assert preflight.printer()[0] == "warn"
    monkeypatch.setattr(winprint, "spool_state", lambda name: (0, 0, 3))
    status, text = preflight.printer()
    assert status == "error" and "3件" in text
    assert print_session.session.mode()[0] == "off"


def test_dashboard(monkeypatch, tmp_path):
    monkeypatch.setenv("MONJAN_OPS", "1")
    monkeypatch.setattr(operations, "DB", tmp_path / "ops.sqlite3")
    monkeypatch.setattr(operations, "fault", False)
    monkeypatch.setattr(config, "phone_url", lambda: "http://192.168.1.10:8000/phone")
    assert preflight.dashboard()[0] == "error"
    operations.initialize()
    assert preflight.dashboard()[0] == "ok"


def test_low_space(monkeypatch):
    monkeypatch.setattr(preflight.shutil, "disk_usage", lambda path: Mock(free=1000))
    assert preflight.storage()[0] == "warn"


def test_game_files(monkeypatch, tmp_path):
    assert preflight.game()[0] == "ok"
    monkeypatch.setattr(config, "BATTLE_DIR", tmp_path)
    assert preflight.game()[0] == "error"
