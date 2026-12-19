"""起動用 exe に返す結果を、実際のブラウザを開かずに確認する。"""
from unittest.mock import Mock

import pytest

from app import desktop


@pytest.mark.parametrize("busy, enabled, expected", [
    (True, True, 20), (False, False, 23), (False, True, 21),
])
def test_preflight(monkeypatch, busy, enabled, expected):
    monkeypatch.setattr(desktop, "port_in_use", lambda port: busy)
    monkeypatch.setattr(desktop.kiosk, "kiosk_enabled", lambda: enabled)
    monkeypatch.setattr(desktop.kiosk, "find_browser", lambda: None)
    assert desktop.main() == expected


@pytest.mark.parametrize("status, lifetime, expected", [(0, 30, 0), (0, 1, 0), (1, 1, 22)])
def test_browser_close(monkeypatch, tmp_path, status, lifetime, expected):
    server = desktop.DesktopServer(tmp_path / "browser.exe")
    process = Mock()
    process.wait.return_value = status
    monkeypatch.setattr(desktop.subprocess, "Popen", Mock(return_value=process))
    monkeypatch.setattr(desktop.time, "monotonic", Mock(side_effect=[100, 100 + lifetime]))
    handoff = Mock(side_effect=lambda browser: assert_running(server))
    monkeypatch.setattr(desktop, "wait_for_handoff", handoff)
    server._launch()
    assert handoff.called == (status == 0 and lifetime == 1)
    assert server.should_exit
    assert server.exit_code == expected


def assert_running(server):
    assert not server.should_exit


def test_browser_launch_failed(monkeypatch, tmp_path):
    monkeypatch.setattr(desktop.subprocess, "Popen", Mock(side_effect=OSError))
    server = desktop.DesktopServer(tmp_path / "browser.exe")
    server._launch()
    assert server.should_exit
    assert server.exit_code == 22
