"""絵の候補(「ほかの すがた」。2026年12月7日)のテスト。からうちモードなので料金0円。"""

import time

import pytest
from fastapi.testclient import TestClient

import app.main as main
from app import config, generator, openai_client, recognizer, session, pipeline
from app.image_store import same_pixels
from app.storage import monster_path, read_result
from app.recognizer import choose_plan, variant_plan
from app.ws_manager import ws_manager
from tests.helpers import upload


@pytest.fixture
def client():
    # with で使う:候補は 返事のあとに 裏で保存するので、同じイベントループを 開いたままにする
    with TestClient(main.app) as c:
        yield c


@pytest.fixture
def stages(monkeypatch):
    sent = []

    async def record(stage, **extra):
        sent.append((stage, extra))

    monkeypatch.setattr(ws_manager, "notify_progress", record)
    return sent


def wait_for(check, seconds=5.0):
    """裏の仕事が終わるのを待つ(からうちなので すぐ終わる)。"""
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        if check():
            return True
        time.sleep(0.02)
    return check()


def result_of(data):
    # 候補の保存(裏のスレッド)が result.json を差しかえる瞬間と重なっても読めるよう、アプリと同じ読み方にする
    return read_result(config.OUTPUTS_DIR / data["output_dir"]) or {}


def test_failed_save_consumes_id_and_records_candidate_costs(client, monkeypatch):
    monkeypatch.setenv("IMAGE_CANDIDATES", "2")
    calls = []
    costs = []
    original = pipeline._draw

    async def draw(*args, **kwargs):
        calls.append(1)
        result = await original(*args, **kwargs)
        if kwargs.get("record") is False:
            result.usage = {"estimated_cost_usd": 0.01}
        return result

    def fail(*args):
        raise OSError("保存失敗")

    monkeypatch.setattr(pipeline, "_draw", draw)
    monkeypatch.setattr(pipeline, "save_result", fail)
    monkeypatch.setattr(pipeline, "log_cost", lambda cost, **kw: costs.append((kw["index"], cost)))
    pid = upload(client)["photo_id"]
    data = {"photo_id": pid}
    assert client.post("/api/generate", data=data).json()["code"] == "save_failed"
    assert client.post("/api/generate", data=data).status_code == 404
    assert wait_for(lambda: len(costs) == 2)
    assert sorted(costs) == [(1, 0.01), (2, 0.01)]
    assert len(calls) == 3
    assert not list(config.UPLOADS_DIR.glob(pid + ".*"))


def test_parallel_costs_are_counted_once(tmp_path):
    from concurrent.futures import ThreadPoolExecutor
    from app.storage import append_usage_log
    with ThreadPoolExecutor(4) as pool:
        totals = list(pool.map(lambda _: append_usage_log(tmp_path, {"cost_usd": 0.01}), range(20)))
    assert sorted(totals) == [n / 100 for n in range(1, 21)]


def test_recent_session_limit(monkeypatch):
    monkeypatch.setattr(session, "RECENT_PHOTOS", 3)
    for key in "abcdef":
        session.remember_name_choices(key, {"monster_name": "テスト"})
        session.chosen_names[key] = "テスト"
        session.photo_outputs[key] = "保存先"
    for store in (session.name_choices, session.chosen_names, session.photo_outputs):
        assert list(store) == list("def")


def test_image_candidates_setting(monkeypatch):
    monkeypatch.delenv("IMAGE_CANDIDATES", raising=False)
    assert openai_client.image_candidates() == 2
    for value, expected in (("0", 0), ("1", 1), ("5", 2), ("-1", 0), ("abc", 2)):
        monkeypatch.setenv("IMAGE_CANDIDATES", value)
        assert openai_client.image_candidates() == expected


def test_variant_plan_keeps_fusion_and_changes_pose():
    base = choose_plan("ライオン", simple=True)
    v = variant_plan(base, "ライオン", {base.staging["pose"]})
    # 取り込み(名前・説明文の材料)は同じ
    assert (v.fusion_part, v.fusion_style, v.sub_fusion_part) == (base.fusion_part, base.fusion_style, base.sub_fusion_part)
    # ポーズは ちがう(候補が2つ以上ある動物)
    assert v.staging["pose"] != base.staging["pose"]
    assert v.background_place


def test_candidates_are_saved_and_announced(client, stages, monkeypatch):
    monkeypatch.setenv("IMAGE_CANDIDATES", "2")
    photo_id = upload(client)["photo_id"]
    data = client.post("/api/generate", data={"photo_id": photo_id}).json()
    assert data["ok"] is True
    assert data["candidates"] == 2
    assert data["candidate_urls"] == [f"/api/candidate-image/{photo_id}/{i}" for i in range(3)]
    out_dir = config.OUTPUTS_DIR / data["output_dir"]
    # 1枚目の控えは 返事の前に 保存してある
    assert same_pixels((out_dir / "candidate_0.png").read_bytes(), monster_path(out_dir))
    # done にも 候補の数が入る
    assert dict(stages)["done"]["candidates"] == 2

    # 候補は 裏で 保存され、1枚ずつ知らせる
    assert wait_for(lambda: "candidates" in result_of(data))
    announced = sorted(extra["index"] for stage, extra in stages if stage == "candidate" and extra["ok"])
    assert announced == [1, 2]
    for i in range(3):
        res = client.get(f"/api/candidate-image/{photo_id}/{i}")
        assert res.status_code == 200 and res.headers["content-type"] == "image/png"
    entries = result_of(data)["candidates"]
    assert [e["index"] for e in entries] == [1, 2]
    # 取り込みは 1枚目と同じ
    first = result_of(data)["monster"]["design_plan"]
    for e in entries:
        assert e["design_plan"]["fusion_part"] == first["fusion_part"]
    # 途中の絵は 1枚目の2枚だけ(候補は 途中の絵なし)
    assert len([1 for stage, _ in stages if stage == "partial"]) == 2


def test_choose_image_swaps_monster_png(client, stages, monkeypatch):
    monkeypatch.setenv("IMAGE_CANDIDATES", "2")
    photo_id = upload(client)["photo_id"]
    data = client.post("/api/generate", data={"photo_id": photo_id}).json()
    out_dir = config.OUTPUTS_DIR / data["output_dir"]
    assert wait_for(lambda: (out_dir / "candidate_2.png").is_file())
    # 見分けられるよう 候補の中身を書きかえておく
    (out_dir / "candidate_2.png").write_bytes(b"\x89PNG-candidate-2")

    res = client.post("/api/choose-image", data={"photo_id": photo_id, "index": "2"})
    assert res.status_code == 200 and res.json()["ok"] is True
    assert (out_dir / "monster.png").read_bytes() == b"\x89PNG-candidate-2"
    assert wait_for(lambda: result_of(data).get("chosen_image") == 2)
    # monster-image は 毎回 新しさを確かめさせる
    img = client.get(f"/api/monster-image/{photo_id}")
    assert img.content == b"\x89PNG-candidate-2" and img.headers["cache-control"] == "no-cache"

    # 1枚目に もどせる
    client.post("/api/choose-image", data={"photo_id": photo_id, "index": "0"})
    assert same_pixels((out_dir / "candidate_0.png").read_bytes(), monster_path(out_dir))
    # ない候補は 404
    assert client.post("/api/choose-image", data={"photo_id": photo_id, "index": "7"}).status_code == 404


def test_choose_name_and_candidates_keep_both(client, stages, monkeypatch):
    # 名前えらびと 候補の保存が 重なっても、result.json の どちらも 消えない
    monkeypatch.setenv("IMAGE_CANDIDATES", "2")
    photo_id = upload(client)["photo_id"]
    data = client.post("/api/generate", data={"photo_id": photo_id}).json()
    name = session.name_choices[photo_id][-1]
    client.post("/api/choose-name", data={"photo_id": photo_id, "name": name})
    assert wait_for(lambda: "candidates" in result_of(data))
    result = result_of(data)
    assert result["monster"]["monster_name"] == name


def test_no_candidates_when_disabled(client, stages, monkeypatch):
    monkeypatch.setenv("IMAGE_CANDIDATES", "0")
    photo_id = upload(client)["photo_id"]
    data = client.post("/api/generate", data={"photo_id": photo_id}).json()
    assert data["ok"] is True and data["candidates"] == 0
    out_dir = config.OUTPUTS_DIR / data["output_dir"]
    assert not list(out_dir.glob("candidate_*.png"))
    assert "candidate" not in [stage for stage, _ in stages]


def test_failed_candidate_does_not_stop_first(client, stages, monkeypatch):
    # 候補の1枚が失敗しても、1枚目と もう1枚は そのまま
    monkeypatch.setenv("IMAGE_CANDIDATES", "2")
    real = generator.OpenAIImageGenerator.generate
    calls = {"n": 0}

    def flaky(self, *args, **kwargs):
        if args[6] is None if len(args) > 6 else kwargs.get("on_partial") is None:   # 候補(途中の絵なし)だけ数える
            calls["n"] += 1
            if calls["n"] == 1:
                raise generator.ContentFilterError("止められました")
        return real(self, *args, **kwargs)

    monkeypatch.setattr(generator.OpenAIImageGenerator, "generate", flaky)
    photo_id = upload(client)["photo_id"]
    data = client.post("/api/generate", data={"photo_id": photo_id}).json()
    assert data["ok"] is True
    assert wait_for(lambda: "candidates" in result_of(data))
    results = sorted((extra["index"], extra["ok"]) for stage, extra in stages if stage == "candidate")
    assert [ok for _, ok in results].count(False) == 1
    assert [ok for _, ok in results].count(True) == 1
    assert sum(1 for e in result_of(data)["candidates"] if "error" in e) == 1
