import json

import pytest

from app import setup_sync as setup

PROFILE = dict(device="B", token="x" * 48, url="https://monjan-sync.monjan-event-9de0ed.workers.dev")
ORIGINAL = b"# local\r\nOTHER=keep\r\n"


@pytest.fixture
def pc(tmp_path, monkeypatch):
    monkeypatch.setattr(setup.config, "BASE_DIR", tmp_path)
    env = tmp_path / ".env"
    env.write_bytes(ORIGINAL)
    source = tmp_path / "monjan-B.json"
    source.write_text(json.dumps(PROFILE))
    monkeypatch.setattr(setup, "choose", lambda: str(source))
    calls = []

    def status(self, path, body=None):
        assert path == "status" and body is None
        calls.append(self.device)
        return {"device": self.device, "ready": True}

    monkeypatch.setattr(setup.cloud_sync.Remote, "request", status)

    def run(*choices):
        answers = iter(choices)
        monkeypatch.setattr("builtins.input", lambda prompt: next(answers))
        setup.main()

    return run, env, source, tmp_path / "operations/sync-profile.json", calls


def test_register_enable_stop(pc, capsys):
    run, env, source, target, calls = pc
    run("1", "1")
    assert env.read_bytes() == ORIGINAL + b"MONJAN_SYNC=false\r\n"
    assert json.loads(target.read_bytes()) == PROFILE
    source.unlink()
    run("2", "2", "B")
    assert env.read_bytes() == ORIGINAL + b"MONJAN_SYNC=true\r\n"
    run("3")
    assert env.read_bytes() == ORIGINAL + b"MONJAN_SYNC=false\r\n"
    assert calls == ["B", "B"]
    assert PROFILE["token"] not in capsys.readouterr().out


@pytest.mark.parametrize("choices", [("0",), ("1", "0"), ("1", "2", "A")])
def test_cancel(pc, choices):
    run, env, _, target, _ = pc
    run(*choices)
    assert not target.exists() and env.read_bytes() == ORIGINAL


@pytest.mark.parametrize("change", [dict(device="A"), dict(url="https://other.workers.dev"), dict(token="bad")])
def test_invalid_before_network(pc, change):
    run, env, source, target, calls = pc
    source.write_text(json.dumps(PROFILE | change))
    with pytest.raises(ValueError):
        run("1", "1")
    assert not calls and not target.exists() and env.read_bytes() == ORIGINAL


def test_wrong_server_identity(pc, monkeypatch):
    run, env, _, target, _ = pc
    monkeypatch.setattr(setup.cloud_sync.Remote, "request", lambda *_: dict(device="A", ready=True))
    with pytest.raises(ValueError):
        run("1", "1")
    assert not target.exists() and env.read_bytes() == ORIGINAL


def test_wrong_pc(pc):
    run, env, _, target, _ = pc
    target.parent.mkdir()
    target.write_text(json.dumps(PROFILE | dict(device="A")))
    with pytest.raises(ValueError):
        run("1", "1")
    assert json.loads(target.read_bytes())["device"] == "A"
    assert env.read_bytes() == ORIGINAL


def test_rollback(pc, monkeypatch):
    run, env, _, target, _ = pc
    write = setup.write_atomic

    def fail_env(path, data):
        if path == env:
            raise PermissionError
        write(path, data)

    monkeypatch.setattr(setup, "write_atomic", fail_env)
    with pytest.raises(PermissionError):
        run("1", "1")
    assert not target.exists() and env.read_bytes() == ORIGINAL
