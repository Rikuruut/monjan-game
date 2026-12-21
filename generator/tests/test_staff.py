"""展示スタッフの操作画面(F2。design/staff-menu.md)の サーバー側の テスト。

API(OpenAI)・実印刷・外部公開は 使わない。印刷の列は 差しかえ(drain() で その場で こなす)、
「実機の設定」は PRINT_MODE=printer と プリンターの 問い合わせの 差しかえで 模擬する(受付の 成功の道を 確かめるため)。
番号は 受け入れテスト(設計書の 7.)の 番号。
"""

import json
import threading

import pytest
from fastapi.testclient import TestClient

import app.main as main
from app import config, printing, session, staff, winprint
from app.printing import PRINT_STATE_NAME, SHEET_PDF_NAME, PrintQueue, read_print_state
from app.publish import MARK_NAME
from app.routes import monsters
from tests.helpers import make_output

pytestmark = pytest.mark.usefixtures("confirmed_printer")

LOCAL = ("127.0.0.1", 50000)
BASE = "http://localhost:8000"


@pytest.fixture
def local():
    """会場 PC の キオスク(ループバック)から つなぐ。"""
    return TestClient(main.app, base_url=BASE, client=LOCAL)


@pytest.fixture
def fake_queue(monkeypatch):
    """ブラウザ・プリンターを 使わない 列。通常の「たたかう!」と スタッフ操作の 両方が 同じ列を 使う。"""
    sent = []

    def make_pdf(out_name):
        path = config.OUTPUTS_DIR / out_name / SHEET_PDF_NAME
        path.write_bytes(b"%PDF-1.4")
        return path

    def send(pdf, **kw):
        sent.append(pdf.parent.name)

    q = PrintQueue(autostart=False, make_pdf=make_pdf, send=send, wait_number=lambda name, timeout: None)
    q.sent = sent
    monkeypatch.setattr(printing, "print_queue", q)
    monkeypatch.setattr(monsters, "print_queue", q)
    return q


@pytest.fixture
def printer_ready(monkeypatch):
    """実機の 設定(Canon・問題なし)を 模擬する。本物の プリンターには 問い合わせない。"""
    monkeypatch.setenv("PRINT_MODE", "printer")
    info = {"ok": True, "printer": "Canon TS3700 series", "sides": {"front": {"problems": []}, "back": {"problems": []}}}
    monkeypatch.setattr(winprint, "setup_info", lambda printer="": info)
    return info


def make_card(name, *, no=None, monster_name="ゴリシザー", pending=False, purpose=None, retake=False):
    make_output(name, monster_name=monster_name, retake=retake)
    path = config.OUTPUTS_DIR / name / "result.json"
    result = json.loads(path.read_text(encoding="utf-8"))
    if no is not None or pending:
        result["card"] = {"no": no, "pending": pending}
    if purpose:
        result["purpose"] = purpose
    path.write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")


def post_print(client, monster_id, action, expected, **headers):
    return client.post(f"/api/staff/print/{monster_id}", json={"action": action, "expectedCount": expected}, headers=headers)


# ---- 11:LAN 側・不正な 呼び出し ----
def test_staff_api_is_local_only():
    make_card("20261217_100000", no=1)
    for host in ("testclient", "192.168.10.23", "10.0.0.5"):
        client = TestClient(main.app, base_url=BASE, client=(host, 50000))
        assert client.get("/api/staff/cards").status_code == 403
        assert client.get("/api/staff/print/20261217_100000").status_code == 403
        assert post_print(client, "20261217_100000", "first", 0).status_code == 403
    for host in ("127.0.0.1", "::1"):
        client = TestClient(main.app, base_url=BASE, client=(host, 50000))
        assert client.get("/api/staff/cards").status_code == 200


def test_post_must_be_same_origin_json(local, fake_queue, printer_ready):
    make_card("20261217_100000", no=1)
    url = "/api/staff/print/20261217_100000"
    assert local.post(url, data={"action": "first", "expectedCount": "0"}).status_code == 415
    assert local.post(url, content=json.dumps({"action": "first", "expectedCount": 0}),
                      headers={"Content-Type": "text/plain"}).status_code == 415
    assert post_print(local, "20261217_100000", "first", 0, Origin="http://evil.example").status_code == 403
    assert post_print(local, "20261217_100000", "first", 0, **{"Sec-Fetch-Site": "cross-site"}).status_code == 403
    assert fake_queue.jobs() == []
    # 同じ オリジン(キオスク)なら 受け付ける
    res = post_print(local, "20261217_100000", "first", 0, Origin=BASE, **{"Sec-Fetch-Site": "same-origin"})
    assert res.status_code == 200 and res.json()["queued"]


def test_rejects_samples_cpu_retake_and_bad_ids(local, fake_queue, printer_ready):
    make_card("20261217_100001", purpose="CPU用")
    make_card("20261217_100002", retake=True)
    for monster_id, status in (("demo", 400), ("boss-lion_car", 400), ("abc", 400), ("..x", 400), ("20261217_100000.json", 400),
                               ("20261217_100001", 400), ("20261217_100002", 400), ("20261217_999999", 404),
                               ("0" * 32, 404)):
        assert local.get(f"/api/staff/print/{monster_id}").status_code == status, monster_id
        assert post_print(local, monster_id, "first", 0).status_code == status, monster_id
    assert fake_queue.jobs() == []


# ---- 04:番号の そろえ方・全期間の 検索 ----
@pytest.mark.parametrize("text", ["42", "０４２", "0042", "No.0042", " no.42 ", "NO 42", "№42", "ｎｏ．００４２"])
def test_number_query_normalizes(text):
    assert staff.number_query(text) == 42


@pytest.mark.parametrize("text", ["0", "000", "", "No.", "ラ", "4-2", "42a"])
def test_number_query_rejects(text):
    assert staff.number_query(text) is None


def test_search_finds_old_card_beyond_first_page(local):
    for i in range(1, 71):   # 70枚(一覧の 先頭60件・開発者向けの 直近30件より 多い)
        make_card(f"20261201_{i:06d}", no=i, monster_name=f"モン{i}")
    recent = local.get("/api/staff/cards").json()
    assert recent["kind"] == "recent" and recent["total"] == 70
    assert [c["no"] for c in recent["cards"]] == [70, 69, 68, 67, 66, 65]   # 入力前は 新しい順に 6件
    more = local.get("/api/staff/cards", params={"offset": 6}).json()
    assert [c["no"] for c in more["cards"]][:2] == [64, 63]
    found = local.get("/api/staff/cards", params={"q": "No.０００３"}).json()
    assert found["kind"] == "number" and found["total"] == 1
    card = found["cards"][0]
    assert card["id"] == "20261201_000003" and card["name"] == "モン3" and card["thumb"].endswith("20261201_000003")
    # 写真・プロンプト・ファイルの 場所は 返さない
    assert not {"photo", "image_prompt", "path"} & set(card)
    assert local.get("/api/staff/cards", params={"q": "300"}).json()["total"] == 0


def test_search_by_name_kana_same_name_and_pending(local):
    make_card("20261217_090000", no=7, monster_name="ゴリシザー")
    make_card("20261217_100000", no=8, monster_name="ゴリシザー")
    make_card("20261217_110000", no=9, monster_name="らいおんぐ")
    make_card("20261217_120000", pending=True, monster_name="ゴリラッパ")   # 2台目の 番号まち(No.----)
    hits = local.get("/api/staff/cards", params={"q": "ごりし"}).json()
    assert hits["kind"] == "name" and [c["id"] for c in hits["cards"]] == ["20261217_100000", "20261217_090000"]
    assert {c["time"] for c in hits["cards"]} == {"09:00", "10:00"}   # 同じ名前は 日付・時刻で 見分ける
    assert local.get("/api/staff/cards", params={"q": "ライオ"}).json()["cards"][0]["no"] == 9
    pending = local.get("/api/staff/cards", params={"q": "ｺﾞﾘﾗ"}).json()["cards"]
    assert len(pending) == 1 and pending[0]["no"] is None and pending[0]["pending"]
    assert local.get("/api/staff/cards", params={"q": "ドラゴン"}).json()["total"] == 0


# ---- 05・07:印刷の 状態と 受付 ----
def test_print_state_distinguishes_none_and_unreadable(local):
    make_card("20261217_100000", no=1)
    view = local.get("/api/staff/print/20261217_100000").json()
    assert view["output_dir"] == "20261217_100000" and view["no"] == 1 and view["name"] == "ゴリシザー"
    assert view["print"] == {**view["print"], "status": None, "count": 0, "readable": True}
    (config.OUTPUTS_DIR / "20261217_100000" / PRINT_STATE_NAME).write_text("{こわれた", encoding="utf-8")
    broken = local.get("/api/staff/print/20261217_100000").json()["print"]
    assert broken["readable"] is False and broken["status"] is None
    # 壊れた 記録は 初回と みなさない(送らない)
    with pytest.MonkeyPatch.context() as mp:
        mp.setenv("PRINT_MODE", "printer")
        res = post_print(local, "20261217_100000", "first", 0)
        assert res.status_code == 409 and res.json()["code"] == "unreadable"
        assert post_print(local, "20261217_100000", "reprint", 0).status_code == 409


def test_first_and_reprint_never_double_queue(local, fake_queue, printer_ready):
    make_card("20261217_100000", no=5)
    first = post_print(local, "20261217_100000", "first", 0)
    assert first.status_code == 200 and first.json()["queued"] and first.json()["job"]["count"] == 1
    assert first.json()["card"]["no"] == 5 and first.json()["print"]["status"] == "queued"
    # 再送・同時の クリック:処理中は 追加しない
    again = post_print(local, "20261217_100000", "first", 0)
    assert again.status_code == 409 and again.json()["print"]["status"] == "queued"
    assert post_print(local, "20261217_100000", "reprint", 0).status_code == 409
    fake_queue.drain()
    assert fake_queue.sent == ["20261217_100000"]
    assert read_print_state("20261217_100000")["status"] == "sent"
    # 記録が あれば 初回の 送信は 受けない・古い 確認画面(回数 0)からの 再印刷も 受けない
    assert post_print(local, "20261217_100000", "first", 0).status_code == 409
    assert post_print(local, "20261217_100000", "reprint", 0).status_code == 409
    # 明示した 再印刷(回数 1 を 見た)だけ 1件 増える
    reprint = post_print(local, "20261217_100000", "reprint", 1)
    assert reprint.status_code == 200 and reprint.json()["job"]["count"] == 2
    assert post_print(local, "20261217_100000", "reprint", 1).status_code == 409   # 同じ 画面からの 2回目
    fake_queue.drain()
    assert fake_queue.sent == ["20261217_100000", "20261217_100000"]
    # 公開の印は 付けない
    assert not (config.OUTPUTS_DIR / "20261217_100000" / MARK_NAME).exists()


def test_simultaneous_clicks_queue_exactly_one(local, fake_queue, printer_ready):
    make_card("20261217_100000", no=5)
    codes = []

    def click():
        codes.append(post_print(local, "20261217_100000", "first", 0).status_code)

    threads = [threading.Thread(target=click) for _ in range(8)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert sorted(codes) == [200] + [409] * 7
    assert len(fake_queue.jobs()) == 1


def test_failed_print_can_be_reprinted_once(local, fake_queue, printer_ready):
    make_card("20261217_100000", no=5)

    def broken_send(pdf, **kw):
        raise RuntimeError("紙づまり C:\\Users\\someone\\outputs\\x.pdf")

    fake_queue._send = broken_send
    post_print(local, "20261217_100000", "first", 0)
    fake_queue.drain()
    view = local.get("/api/staff/print/20261217_100000").json()["print"]
    assert view["status"] == "failed" and view["count"] == 1
    assert "紙づまり" in view["error"] and "C:\\" not in view["error"]   # ファイルの 場所は 出さない
    assert post_print(local, "20261217_100000", "reprint", 1).status_code == 200


def test_waiting_number_blocks_more_prints(local, fake_queue, printer_ready):
    """05:2台目で 番号まちの 仕事が あるあいだは 追加で 刷らない(現行の 最大90秒の 待ちは そのまま)。"""
    make_card("20261217_100000", pending=True)
    assert post_print(local, "20261217_100000", "first", 0).status_code == 200
    fake_queue._jobs[0]["status"] = printing.WAITING   # 番号まち(列の 作業スレッドが 待っている ところ)
    res = post_print(local, "20261217_100000", "reprint", 1)
    assert res.status_code == 409 and res.json()["print"]["status"] == "waiting_no"
    assert local.get("/api/staff/print/20261217_100000").json()["no"] is None


def test_write_failure_does_not_queue(local, fake_queue, printer_ready, monkeypatch):
    make_card("20261217_100000", no=5)
    monkeypatch.setattr(printing, "_write_print_state", lambda out_name, state: False)
    res = post_print(local, "20261217_100000", "first", 0)
    assert res.status_code == 500 and res.json()["code"] == "write"
    assert fake_queue.jobs() == []


# ---- 06:印刷 off・PDF のみ・設定の 取得失敗 ----
def test_modes_other_than_printer_do_not_queue(local, fake_queue, monkeypatch):
    make_card("20261217_100000", no=5)
    for mode, label in (("off", "印刷なし"), ("pdf", "PDFのみ")):
        monkeypatch.setenv("PRINT_MODE", mode)
        res = post_print(local, "20261217_100000", "first", 0)
        assert res.status_code == 409 and res.json()["code"] == "mode"
        setup = local.get("/api/staff/setup").json()
        assert setup["label"] == label and setup["make_ready"] is False and setup["make_reason"]
    assert fake_queue.jobs() == []


def test_setup_ready_only_with_working_printer(local, monkeypatch):
    monkeypatch.setenv("PRINT_MODE", "printer")
    # プリンターに つながらない(conftest の 差しかえ)
    blocked = local.get("/api/staff/setup").json()
    assert blocked["label"] == "印刷あり" and not blocked["make_ready"] and "確認できません" in blocked["make_reason"]
    bad = {"ok": True, "printer": "Canon", "sides": {"front": {"problems": ["フチなしに なっています"]}}}
    monkeypatch.setattr(winprint, "setup_info", lambda printer="": bad)
    problem = local.get("/api/staff/setup?fresh=1").json()
    assert not problem["make_ready"] and "フチなし" in problem["make_reason"]
    good = {"ok": True, "printer": "Canon TS3700 series", "sides": {"front": {"problems": []}}}
    monkeypatch.setattr(winprint, "setup_info", lambda printer="": good)
    ready = local.get("/api/staff/setup").json()
    assert ready["make_ready"] and ready["destination"] == "はがき・Canon TS3700 series"

    def fail():
        raise OSError("こわれた")

    monkeypatch.setattr(printing, "printer_info", fail)
    failed = local.get("/api/staff/setup").json()
    assert failed["mode"] == "unknown" and failed["label"] == "確認できません" and not failed["make_ready"]


def test_counts_use_latest_job_per_work(local, fake_queue, printer_ready):
    for i, name in enumerate(("20261217_100000", "20261217_110000", "20261217_120000"), start=1):
        make_card(name, no=i)
    fake_queue._send = lambda pdf, **kw: (_ for _ in ()).throw(RuntimeError("紙なし"))
    post_print(local, "20261217_100000", "first", 0)
    post_print(local, "20261217_110000", "first", 0)
    fake_queue.drain()                                         # 2件とも 失敗
    post_print(local, "20261217_100000", "reprint", 1)          # 1件は 刷り直し中(最新は 順番待ち)
    post_print(local, "20261217_120000", "first", 0)
    setup = local.get("/api/staff/setup").json()
    assert setup["counts"] == {"waiting": 2, "attention": 1}
    jobs = local.get("/api/staff/jobs").json()
    assert [j["output_dir"] for j in jobs["jobs"]][:2] == ["20261217_120000", "20261217_100000"]
    assert jobs["counts"] == setup["counts"]


# ---- 01:通常の「たたかう!」は これまでどおり(公開の印・1回だけ) ----
def test_normal_play_print_unchanged(fake_queue, printer_ready):
    make_card("20261217_100000", no=5)
    client = TestClient(main.app, client=LOCAL)
    res = client.post("/api/card-print/20261217_100000").json()
    assert res["queued"]
    assert (config.OUTPUTS_DIR / "20261217_100000" / MARK_NAME).exists()   # 公開の 印は これまでどおり
    assert client.post("/api/card-print/20261217_100000").json()["queued"] is False   # 同じ子は 1回だけ
    fake_queue.drain()
    assert fake_queue.sent == ["20261217_100000"]


# ---- 03・04:photo_id と フォルダ名(サーバーを 再起動しても フォルダ名で 引ける) ----
def test_photo_id_and_folder_resolve_to_same_work(local):
    make_card("20261217_100000", no=12, monster_name="ドラゴンボトル")
    photo_id = "a" * 32
    session.photo_outputs[photo_id] = "20261217_100000"
    by_photo = local.get(f"/api/staff/print/{photo_id}").json()
    assert by_photo["output_dir"] == "20261217_100000" and by_photo["no"] == 12
    session.photo_outputs.clear()   # サーバーの 再起動(photo_id は 引けなくなる)
    assert local.get(f"/api/staff/print/{photo_id}").status_code == 404
    folder = local.get("/api/staff/print/20261217_100000").json()
    assert folder["name"] == "ドラゴンボトル" and folder["animal"] == "ゴリラ" and folder["object"] == "はさみ"
    battle = TestClient(main.app, client=LOCAL).get("/api/battle-monster/20261217_100000").json()
    assert battle["name"] == "ドラゴンボトル" and battle["attack"] == 3000 and battle["hp"] == 5000


# ---- レビュー(design/staff-menu-review.md。2026年12月18日)----
def post_print_to(client, monster_id, action, expected, destination=None):
    body = {"action": action, "expectedCount": expected}
    if destination is not None:
        body["expectedDestination"] = destination
    return client.post(f"/api/staff/print/{monster_id}", json=body)


def test_unknown_or_bad_setup_never_queues_then_one_after_recovery(local, fake_queue, monkeypatch):
    """高2:出力先・用紙の 設定を 確認できない・問題が あるときは 初回も 再印刷も 0件。直ったら 確かめた 出力先へ 1件だけ。"""
    monkeypatch.setenv("PRINT_MODE", "printer")
    make_card("20261217_100000", no=5)
    make_card("20261217_110000", no=6)
    # 前回は 送った(再印刷の 対象)
    (config.OUTPUTS_DIR / "20261217_110000" / PRINT_STATE_NAME).write_text(json.dumps({
        "output_dir": "20261217_110000", "no": 6, "name": "ゴリシザー", "mode": "printer", "status": "sent",
        "error": "", "queued_at": "2026-12-17T11:00:00", "finished_at": "2026-12-17T11:00:09", "count": 1,
    }, ensure_ascii=False), encoding="utf-8")
    # ① 設定の 取得に 失敗(conftest の 差しかえ:プリンターに つながらない)
    for monster_id, action, expected in (("20261217_100000", "first", 0), ("20261217_110000", "reprint", 1)):
        res = post_print_to(local, monster_id, action, expected, "はがき・Canon TS3700 series")
        assert res.status_code == 409 and res.json()["code"] == "setup", res.json()
        assert res.json()["setup"]["make_ready"] is False and "確認できません" in res.json()["error"]
    # ② 設定に 問題(フチなし)
    bad = {"ok": True, "printer": "Canon TS3700 series", "sides": {"front": {"problems": ["フチなしに なっています"]}}}
    monkeypatch.setattr(winprint, "setup_info", lambda printer="": bad)
    res = post_print_to(local, "20261217_110000", "reprint", 1, "はがき・Canon TS3700 series")
    assert res.status_code == 409 and res.json()["code"] == "setup" and "フチなし" in res.json()["error"]
    # ③ 設定の 取得そのものが 例外
    printer_info = printing.printer_info
    monkeypatch.setattr(printing, "printer_info", lambda: (_ for _ in ()).throw(OSError("こわれた")))
    assert post_print_to(local, "20261217_100000", "first", 0).json()["code"] == "setup"
    assert fake_queue.jobs() == []
    # 直った:確かめた 出力先へ 1件だけ
    monkeypatch.setattr(printing, "printer_info", printer_info)
    good = {"ok": True, "printer": "Canon TS3700 series", "sides": {"front": {"problems": []}}}
    monkeypatch.setattr(winprint, "setup_info", lambda printer="": good)
    destination = local.get("/api/staff/setup").json()["destination"]
    ok = post_print_to(local, "20261217_110000", "reprint", 1, destination)
    assert ok.status_code == 200 and ok.json()["queued"]
    assert post_print_to(local, "20261217_110000", "reprint", 1, destination).status_code == 409   # 2回目は 積まない
    assert len(fake_queue.jobs()) == 1


def test_destination_changed_since_confirm_asks_again(local, fake_queue, printer_ready):
    """高2:確認画面で 見た 出力先から 変わっていたら 受け付けず、いまの 設定を 返す(画面は 出し直す)。"""
    make_card("20261217_100000", no=5)
    res = post_print_to(local, "20261217_100000", "first", 0, "はがき・EPSON EP-808A")
    assert res.status_code == 409 and res.json()["code"] == "setup_changed"
    assert res.json()["setup"]["destination"] == "はがき・Canon TS3700 series"
    assert "変わりました" in res.json()["error"] and res.json()["print"]["status"] is None
    assert fake_queue.jobs() == []
    ok = post_print_to(local, "20261217_100000", "first", 0, res.json()["setup"]["destination"])
    assert ok.status_code == 200 and len(fake_queue.jobs()) == 1


def test_printer_is_asked_outside_queue_lock(local, fake_queue, monkeypatch):
    """高2:プリンターへの 問い合わせは 印刷の 列の ロックの 外(遅い 問い合わせで 列の 画面を 止めない)。"""
    monkeypatch.setenv("PRINT_MODE", "printer")
    make_card("20261217_100000", no=5)
    seen = []

    def setup_info(printer=""):
        seen.append(fake_queue._lock.locked())
        return {"ok": True, "printer": "Canon TS3700 series", "sides": {"front": {"problems": []}}}

    monkeypatch.setattr(winprint, "setup_info", setup_info)
    assert post_print_to(local, "20261217_100000", "first", 0).status_code == 200
    assert seen and not any(seen)


def test_make_only_first_print_needs_working_setup(local, fake_queue):
    """カード作成のみの「カードを もらう！」(出力先を 添えない)も、設定を 確認できなければ 積まない。"""
    make_card("20261217_100000", no=5)
    with pytest.MonkeyPatch.context() as mp:
        mp.setenv("PRINT_MODE", "printer")
        res = post_print(local, "20261217_100000", "first", 0)
        assert res.status_code == 409 and res.json()["code"] == "setup"
    assert fake_queue.jobs() == []


def test_number_missing_is_reported_with_current_number(local, fake_queue, printer_ready):
    """中4:番号を 待ち切れずに No.---- で 刷った 記録は、あとから 番号が 付いても 見分けられる。"""
    make_card("20261217_100000", pending=True)
    assert post_print(local, "20261217_100000", "first", 0).status_code == 200
    fake_queue.drain()   # wait_number が None を 返す = 待ち切れずに 番号なしで 刷った
    # あとから 1台目の 番号が 付いた
    path = config.OUTPUTS_DIR / "20261217_100000" / "result.json"
    result = json.loads(path.read_text(encoding="utf-8"))
    result["card"] = {"no": 42, "pending": False}
    path.write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")
    view = local.get("/api/staff/print/20261217_100000").json()
    assert view["no"] == 42 and view["print"]["status"] == "sent" and view["print"]["number_missing"] is True
    row = local.get("/api/staff/jobs").json()["jobs"][0]
    assert row["output_dir"] == "20261217_100000" and row["number_missing"] is True
    # 自動では 刷り直さない(列は 1件の まま)
    assert len(fake_queue.jobs()) == 1


BROKEN_RECORDS = {
    "非数値の 回数": {"count": "abc"},
    "回数なし": {"count": None},
    "回数 0": {"count": 0},
    "回数が 真偽": {"count": True},
    "別の 作品": {"output_dir": "20261217_999999"},
    "知らない 状態": {"status": "printed"},
    "状態なし": {"status": None},
}


def _write_record(name, **changes):
    record = {
        "output_dir": name, "no": 5, "name": "ゴリシザー", "mode": "printer", "status": "sent",
        "error": "", "queued_at": "2026-12-17T10:00:00", "finished_at": "2026-12-17T10:00:09", "count": 1,
    }
    record.update(changes)
    record = {k: v for k, v in record.items() if v is not None}
    (config.OUTPUTS_DIR / name / PRINT_STATE_NAME).write_text(json.dumps(record, ensure_ascii=False), encoding="utf-8")


@pytest.mark.parametrize("label", list(BROKEN_RECORDS))
def test_broken_record_is_unknown_and_never_blocks_replay(local, fake_queue, printer_ready, label):
    """中5:形の おかしい 記録は「状態不明」で 印刷だけ 止める(例外に しない)。再戦の 確かめは 作品だけを 見る。"""
    make_card("20261217_100000", no=5)
    _write_record("20261217_100000", **BROKEN_RECORDS[label])
    view = local.get("/api/staff/print/20261217_100000")
    assert view.status_code == 200
    print_view = view.json()["print"]
    assert print_view["readable"] is False and print_view["status"] is None and print_view["count"] == 0
    for action, expected in (("first", 0), ("reprint", 1), ("reprint", 0)):
        res = post_print(local, "20261217_100000", action, expected)
        assert res.status_code == 409 and res.json()["code"] == "unreadable", (label, action, res.json())
    assert fake_queue.jobs() == []
    card = local.get("/api/staff/card/20261217_100000")
    assert card.status_code == 200 and card.json()["output_dir"] == "20261217_100000" and card.json()["no"] == 5
    assert "print" not in card.json()


def test_card_endpoint_rejects_like_print_view(local):
    make_card("20261217_100001", purpose="CPU用")
    assert local.get("/api/staff/card/20261217_100001").status_code == 400
    assert local.get("/api/staff/card/20261217_999999").status_code == 404
    assert local.get("/api/staff/card/demo").status_code == 400
    client = TestClient(main.app, base_url=BASE, client=("192.168.10.23", 50000))
    assert client.get("/api/staff/card/20261217_100001").status_code == 403


def test_old_format_record_is_still_readable(local, fake_queue, printer_ready):
    """中5:前の形(via・placed・sent_pdf_mtime_ns・number_missing の ない 12月3日〜の 記録)は 読めて 再印刷できる。"""
    make_card("20261217_100000", no=5)
    _write_record("20261217_100000")   # 12月3日の 形(9項目)
    view = local.get("/api/staff/print/20261217_100000").json()["print"]
    assert view["readable"] is True and view["status"] == "sent" and view["count"] == 1 and view["number_missing"] is False
    assert post_print(local, "20261217_100000", "reprint", 1).status_code == 200


def test_broken_records_do_not_break_lists_or_normal_print(local, fake_queue, printer_ready):
    """中5:サーバーを 起動し直したときの 中断の 記録が 壊れていても、一覧・件数・ふつうの「たたかう!」は 止まらない。"""
    make_card("20261217_100000", no=5)
    make_card("20261217_110000", no=6)
    _write_record("20261217_100000", status="queued", count="abc")   # 刷っている とちゅうで 止まった + 回数が 壊れた
    fake_queue.recover_interrupted()
    jobs = local.get("/api/staff/jobs")
    assert jobs.status_code == 200 and jobs.json()["jobs"][0]["count"] == 0
    assert local.get("/api/staff/setup").json()["counts"] is not None
    _write_record("20261217_110000", status="failed", count="x")
    res = TestClient(main.app, client=LOCAL).post("/api/card-print/20261217_110000").json()
    assert res["queued"] and res["job"]["count"] == 1
