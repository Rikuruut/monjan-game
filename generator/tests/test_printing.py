"""カードの印刷(app/printing.py・/api/card-print・/api/print-jobs・/api/card-sheet-pdf・/api/card-back-*)のテスト。

API は呼ばない(料金0円)。ブラウザ・プリンター(SumatraPDF)は 起動せずに 差しかえる。
"""

import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image

import app.main as main
from app import config, printing, session
from app.printing import (
    BACK_PDF_NAME, PRINT_STATE_NAME, SHEET_PDF_NAME, PrintQueue, back_sheet_url, read_print_state, sheet_url, sumatra_command,
)
from app.routes import monsters
from tests.helpers import make_output

pytestmark = pytest.mark.usefixtures("confirmed_printer")

FOLDER = "20261203_100000"


@pytest.fixture
def client():
    return TestClient(main.app, client=("127.0.0.1", 1234))


@pytest.fixture
def fake_queue(monkeypatch):
    """ブラウザ・プリンターを使わない列(drain() で その場で こなす)。作った PDF・送った PDF を覚える。"""
    made, sent, copies = [], [], []

    def make_pdf(out_name):
        path = config.OUTPUTS_DIR / out_name / SHEET_PDF_NAME
        path.write_bytes(b"%PDF-1.4")
        made.append(out_name)
        return path

    def make_back():
        path = config.OUTPUTS_DIR / BACK_PDF_NAME
        path.write_bytes(b"%PDF-back")
        made.append("back")
        return path

    def send(pdf, copies_=1, **kw):
        sent.append(pdf)
        copies.append(kw.get("copies", copies_))

    q = PrintQueue(autostart=False, make_pdf=make_pdf, send=send, make_back_pdf=make_back)
    q.made, q.sent, q.copies = made, sent, copies
    monkeypatch.setattr(monsters, "print_queue", q)
    return q


def test_off_does_nothing(client, fake_queue):
    make_output(FOLDER)
    res = client.post(f"/api/card-print/{FOLDER}").json()
    assert res["ok"] and not res["queued"] and res["mode"] == "off"
    fake_queue.drain()
    assert fake_queue.made == [] and fake_queue.jobs() == []
    assert read_print_state(FOLDER) is None


def test_printer_mode_makes_pdf_and_sends(client, fake_queue, monkeypatch):
    monkeypatch.setenv("PRINT_MODE", "printer")
    make_output(FOLDER)
    res = client.post(f"/api/card-print/{FOLDER}").json()
    assert res["queued"] and res["job"]["status"] == "queued"
    assert res["job"]["name"] == "ゴリシザー" and res["job"]["no"] == 1
    fake_queue.drain()
    assert fake_queue.made == [FOLDER]
    assert fake_queue.sent == [config.OUTPUTS_DIR / FOLDER / SHEET_PDF_NAME]
    job = fake_queue.jobs()[0]
    assert job["status"] == "sent" and job["finished_at"]
    # print.json に残る(result.json は 書きかえない。書くと スマホの PNG が撮り直しになる)
    assert read_print_state(FOLDER)["status"] == "sent"


def test_pdf_mode_does_not_send(client, fake_queue, monkeypatch):
    monkeypatch.setenv("PRINT_MODE", "pdf")
    make_output(FOLDER)
    client.post(f"/api/card-print/{FOLDER}")
    fake_queue.drain()
    assert fake_queue.made == [FOLDER] and fake_queue.sent == []
    assert fake_queue.jobs()[0]["status"] == "saved"
    assert client.get(f"/api/card-sheet-pdf/{FOLDER}").content == b"%PDF-1.4"


def test_sent_pdf_expires_and_can_be_previewed_and_reprinted(client, fake_queue, monkeypatch):
    monkeypatch.setenv("PRINT_MODE", "printer")
    make_output(FOLDER)
    folder = config.OUTPUTS_DIR / FOLDER
    Image.new("RGB", (16, 16)).save(folder / "monster.webp", lossless=True)
    fake_queue.submit(FOLDER, 1, "見本")
    fake_queue.drain()
    sheet = folder / SHEET_PDF_NAME
    manual = folder / "card.pdf"
    manual.write_bytes(b"manual")
    assert fake_queue.clean_sent_pdfs() == 0 and sheet.exists()
    assert fake_queue.clean_sent_pdfs(now=time.time() + 23 * 3600) == 0
    assert fake_queue.clean_sent_pdfs(now=time.time() + 25 * 3600) == 1
    assert not sheet.exists() and manual.read_bytes() == b"manual"
    assert read_print_state(FOLDER)["status"] == "sent"
    monkeypatch.setattr(monsters, "make_sheet_pdf", fake_queue._make_pdf)
    assert client.get(f"/api/card-sheet-pdf/{FOLDER}").content == b"%PDF-1.4"
    assert len(fake_queue.sent) == 1
    assert fake_queue.submit(FOLDER, 1, "見本", force=True)["queued"]
    fake_queue.drain()
    assert len(fake_queue.sent) == 2


@pytest.mark.parametrize("scenario", ["failed", "saved", "legacy", "manual", "design", "queued", "missing", "broken", "recent"])
def test_preserve_non_expiring_pdfs(fake_queue, monkeypatch, scenario):
    monkeypatch.setenv("PRINT_MODE", "printer")
    make_output(FOLDER)
    folder = config.OUTPUTS_DIR / FOLDER
    if scenario != "broken":
        Image.new("RGB", (16, 16)).save(folder / "monster.png")
    fake_queue.submit(FOLDER, 1, "見本")
    fake_queue.drain()
    state = read_print_state(FOLDER)
    if scenario == "legacy":
        del state["sent_pdf_mtime_ns"]
    elif scenario == "manual":
        state["sent_pdf_mtime_ns"] -= 1
    elif scenario == "design":
        monkeypatch.setattr(printing, "card_design_mtime", lambda: float("inf"))
    elif scenario == "missing":
        (folder / "monster.png").unlink()
    elif scenario == "recent":
        state["finished_at"] = "2099-01-01T00:00:00"
    elif scenario != "broken":
        state["status"] = scenario
    printing._write_print_state(FOLDER, state)
    assert fake_queue.clean_sent_pdfs(now=time.time() + 25 * 3600) == 0 and (folder / SHEET_PDF_NAME).exists()


def test_same_monster_only_once_unless_forced(client, fake_queue, monkeypatch):
    monkeypatch.setenv("PRINT_MODE", "printer")
    make_output(FOLDER)
    client.post(f"/api/card-print/{FOLDER}")
    # 刷っているあいだ・刷ったあとは 積まない
    assert not client.post(f"/api/card-print/{FOLDER}").json()["queued"]
    fake_queue.drain()
    assert not client.post(f"/api/card-print/{FOLDER}").json()["queued"]
    # 刷り直し(開発者メニュー)は 積む。何回目かが 増える
    res = client.post(f"/api/card-print/{FOLDER}", params={"force": "true"}).json()
    assert res["queued"] and res["job"]["count"] == 2
    fake_queue.drain()
    assert len(fake_queue.sent) == 2


def test_photo_id_prints_its_folder(client, fake_queue, monkeypatch):
    # 「たたかう!」は photo_id で頼む
    monkeypatch.setenv("PRINT_MODE", "pdf")
    make_output(FOLDER)
    session.photo_outputs["b" * 32] = FOLDER
    assert client.post("/api/card-print/" + "b" * 32).json()["job"]["output_dir"] == FOLDER


def test_demo_and_unknown_are_refused(client, fake_queue, monkeypatch):
    monkeypatch.setenv("PRINT_MODE", "printer")
    assert client.post("/api/card-print/demo").status_code == 400
    assert client.post("/api/card-print/20991231_000000").status_code == 404
    assert client.get("/api/card-sheet-pdf/../x").status_code in (400, 404)
    assert client.get(f"/api/card-sheet-pdf/{FOLDER}").status_code == 404


def test_failure_is_recorded_and_retried_next_time(client, fake_queue, monkeypatch):
    monkeypatch.setenv("PRINT_MODE", "printer")
    make_output(FOLDER)

    def broken(pdf, **kw):
        raise RuntimeError("SumatraPDF が見つかりません")

    fake_queue._send = broken
    client.post(f"/api/card-print/{FOLDER}")
    fake_queue.drain()
    job = fake_queue.jobs()[0]
    assert job["status"] == "failed" and "SumatraPDF" in job["error"]
    # 失敗したものは、次に頼まれたら(force なしでも)もう一度
    fake_queue._send = lambda pdf, **kw: fake_queue.sent.append(pdf)
    assert client.post(f"/api/card-print/{FOLDER}").json()["queued"]
    fake_queue.drain()
    assert fake_queue.jobs()[0]["status"] == "sent"


def test_print_jobs_api(client, fake_queue, monkeypatch):
    monkeypatch.setenv("PRINT_MODE", "pdf")
    monkeypatch.setenv("PRINTER_NAME", "Canon TS3700 series")
    make_output(FOLDER)
    client.post(f"/api/card-print/{FOLDER}")
    data = client.get("/api/print-jobs").json()
    assert data["mode"] == "pdf" and data["printer"] == "Canon TS3700 series"
    assert data["jobs"][0]["output_dir"] == FOLDER


def test_unknown_mode_is_off(monkeypatch):
    monkeypatch.setenv("PRINT_MODE", "yes")
    assert printing.print_mode() == "off"


def test_sheet_url_with_offset(monkeypatch):
    monkeypatch.setenv("PRINT_ENGINE", "sumatra")   # PDF の中を ずらすのは sumatra のときだけ
    assert sheet_url("x").endswith("/card?id=x&sheet=hagaki")
    assert back_sheet_url().endswith("/card?sheet=hagaki&side=back")
    monkeypatch.setenv("PRINT_OFFSET_X_MM", "1.5")
    monkeypatch.setenv("PRINT_OFFSET_Y_MM", "-0.5")
    assert sheet_url("x").endswith("/card?id=x&sheet=hagaki&dx=1.5&dy=-0.5")
    assert back_sheet_url().endswith("&side=back&dx=1.5&dy=-0.5")   # うらも 同じだけ ずらす
    monkeypatch.setenv("PRINT_OFFSET_X_MM", "abc")   # 数でなければ 0
    assert sheet_url("x").endswith("&dx=0&dy=-0.5")


def test_gdi_does_not_shift_pdf_and_sends_side(monkeypatch, tmp_path):
    # gdi(既定)は PDF の中を ずらさず、置くときに 補正を足す。表とうらで 覚えた設定を分ける
    monkeypatch.setenv("PRINT_OFFSET_X_MM", "1.5")
    monkeypatch.setenv("PRINT_OFFSET_Y_MM", "-0.5")
    monkeypatch.setenv("PRINTER_NAME", "EPSON")
    assert printing.print_engine() == "gdi"
    assert sheet_url("x").endswith("/card?id=x&sheet=hagaki")
    calls = []
    monkeypatch.setattr(printing.winprint, "print_pdf", lambda pdf, **kw: calls.append(kw) or {"box": (1, 2, 3, 4)})
    assert printing.send_to_printer(tmp_path / "a.pdf", copies=3, side="back") == {"box": (1, 2, 3, 4)}
    assert calls == [{"side": "back", "copies": 3, "offset_mm": (1.5, -0.5), "printer": "EPSON", "calibrate": True}]
    # ものさしは 補正なし(測った補正も .env の ずれも 足さない)
    printing.send_to_printer(tmp_path / "s.png", side="front", raw=True)
    assert calls[-1] == {"side": "front", "copies": 1, "offset_mm": (0.0, 0.0), "printer": "EPSON", "calibrate": False}
    monkeypatch.setenv("PRINT_ENGINE", "nani")   # 知らない値は gdi
    assert printing.print_engine() == "gdi"


def test_sumatra_cannot_print_calibration_sheet(monkeypatch, tmp_path):
    monkeypatch.setenv("PRINT_ENGINE", "sumatra")
    with pytest.raises(RuntimeError, match="gdi のときだけ"):
        printing.send_to_printer(tmp_path / "s.png", raw=True)


def test_calibration_sheet_is_queued_and_sent_raw(client, fake_queue, monkeypatch):
    sheets, sent = [], []

    def make_calib(side):
        path = config.OUTPUTS_DIR / f"sheet-{side}.png"
        path.write_bytes(b"png")
        sheets.append(side)
        return path

    fake_queue._make_calib = make_calib
    fake_queue._send = lambda path, **kw: sent.append((path.name, kw)) or {"box": (-80, -70, 2362, 3496), "calibrated": False, "scale": [1, 1]}
    assert not client.post("/api/print-calibration-sheet/front").json()["queued"]   # off は 刷らない
    assert client.post("/api/print-calibration-sheet/ura").status_code == 400
    monkeypatch.setenv("PRINT_MODE", "printer")
    res = client.post("/api/print-calibration-sheet/back").json()
    assert res["queued"] and res["job"]["kind"] == "calib" and res["job"]["name"] == "ものさし うら用(宛名面)"
    fake_queue.drain()
    assert sheets == ["back"] and sent == [("sheet-back.png", {"side": "back", "raw": True})]
    job = fake_queue.jobs()[0]
    assert job["status"] == "sent" and job["placed"] == {"box": [-80, -70, 2362, 3496], "calibrated": False, "scale": [1, 1]}
    assert not list(config.OUTPUTS_DIR.glob(f"*/{PRINT_STATE_NAME}"))   # モンスターの 記録は 書かない


def test_calibration_api_saves_checks_and_forgets(client, monkeypatch):
    monkeypatch.setattr(monsters, "resolved_printer", lambda: "Canon TS3700 series")
    measured = {"left": 10.4, "right": 90.8, "top": 10.2, "bottom": 138.9}
    res = client.post("/api/print-calibration/front", json=measured).json()
    assert res["ok"] and res["printer"] == "Canon TS3700 series" and res["measured"] == measured
    assert res["info"]["sides"]["front"]["scale_pct"] == [100.5, 100.55]
    # 線を まちがえた値は 理由つきで 400(前の値は 残る)
    bad = client.post("/api/print-calibration/front", json={**measured, "right": 50})
    assert bad.status_code == 400 and "B が 50mm" in bad.json()["error"]
    assert client.post("/api/print-calibration/front").status_code == 400          # 値が ない
    assert client.post("/api/print-calibration/omote", json=measured).status_code == 400
    monkeypatch.setenv("PRINT_MODE", "pdf")
    info = client.get("/api/print-jobs").json()["calibration"]
    assert info["sides"]["front"]["measured"] == measured and info["sides"]["back"] is None
    assert client.post("/api/print-calibration/front", params={"forget": "true"}).json()["forgot"]
    assert client.get("/api/print-jobs").json()["calibration"]["sides"]["front"] is None


def test_calibration_sheet_image_api(client, monkeypatch):
    monkeypatch.setattr(printing, "resolved_printer", lambda: "Canon TS3700 series")
    res = client.get("/api/print-calibration-sheet/front")
    assert res.status_code == 200 and res.headers["content-type"] == "image/png" and res.content[:4] == b"\x89PNG"
    assert (config.OUTPUTS_DIR / "print-calibration-sheet-front.png").is_file()


def test_queue_tells_side(client, fake_queue, monkeypatch):
    monkeypatch.setenv("PRINT_MODE", "printer")
    make_output(FOLDER)
    sides = []
    fake_queue._send = lambda pdf, **kw: sides.append(kw)
    client.post(f"/api/card-print/{FOLDER}")
    client.post("/api/card-back-print", params={"copies": 2})
    fake_queue.drain()
    assert sides == [{"side": "front"}, {"copies": 2, "side": "back"}]


def test_sumatra_command():
    exe, pdf = Path("C:/tools/SumatraPDF.exe"), Path("C:/out/card-hagaki.pdf")
    cmd = sumatra_command(exe, pdf, "Canon TS3700 series", "noscale")
    assert cmd == [str(exe), "-print-to", "Canon TS3700 series", "-print-settings", "noscale", "-silent", str(pdf)]
    # 名前が空なら 既定のプリンター
    assert sumatra_command(exe, pdf, "", "noscale")[1] == "-print-to-default"
    # 何枚も刷るときは 部数(N x)を足す
    assert sumatra_command(exe, pdf, "", "noscale", copies=10)[3] == "noscale,10x"


def test_send_to_printer_without_sumatra(monkeypatch, tmp_path):
    monkeypatch.setenv("PRINT_ENGINE", "sumatra")
    monkeypatch.setenv("SUMATRA_PATH", str(tmp_path / "nai.exe"))
    with pytest.raises(RuntimeError, match="SumatraPDF"):
        printing.send_to_printer(tmp_path / "card-hagaki.pdf")


def test_send_to_printer_reports_exit_code(monkeypatch, tmp_path):
    monkeypatch.setenv("PRINT_ENGINE", "sumatra")
    exe = tmp_path / "SumatraPDF.exe"
    exe.write_bytes(b"")
    monkeypatch.setenv("SUMATRA_PATH", str(exe))
    calls = []

    class Done:
        returncode = 1

    monkeypatch.setattr(printing.subprocess, "run", lambda args, **kw: calls.append(args) or Done())
    with pytest.raises(RuntimeError, match="終了コード 1"):
        printing.send_to_printer(tmp_path / "card-hagaki.pdf")
    assert calls[0][0] == str(exe)


def test_card_page_has_sheet_parts(client):
    # はがきの面付け(塗り足し・トンボ・No.・うらの注意書き)は カードのページの中
    html = client.get("/card").text
    assert 'class="sheet-bleed"' in html and 'class="sheet-crop"' in html and 'id="sheet-no"' in html
    assert 'class="sheet-back-note"' in html and 'viewBox="0 0 100 148"' in html
    assert PRINT_STATE_NAME == "print.json"


def test_back_print_queues_copies(client, fake_queue, monkeypatch):
    monkeypatch.setenv("PRINT_MODE", "printer")
    res = client.post("/api/card-back-print", params={"copies": 12}).json()
    assert res["queued"] and res["job"]["kind"] == "back" and res["job"]["copies"] == 12
    fake_queue.drain()
    assert fake_queue.made == ["back"]
    assert fake_queue.sent == [config.OUTPUTS_DIR / BACK_PDF_NAME] and fake_queue.copies == [12]
    job = fake_queue.jobs()[0]
    assert job["status"] == "sent" and job["name"] == "カードの うら ×12"
    # うらは モンスターの フォルダが ないので print.json を書かない
    assert not list(config.OUTPUTS_DIR.glob(f"*/{PRINT_STATE_NAME}"))


def test_back_print_limits(client, fake_queue, monkeypatch):
    assert not client.post("/api/card-back-print").json()["queued"]   # off は 刷らない
    monkeypatch.setenv("PRINT_MODE", "pdf")
    assert client.post("/api/card-back-print", params={"copies": 0}).status_code == 400
    assert client.post("/api/card-back-print", params={"copies": 21}).status_code == 400
    assert client.post("/api/card-back-print", params={"copies": 1}).json()["queued"]
    fake_queue.drain()
    assert fake_queue.sent == [] and fake_queue.jobs()[0]["status"] == "saved"   # pdf は 送らない


def test_back_pdf_api(client, monkeypatch):
    def fake_make():
        path = config.OUTPUTS_DIR / BACK_PDF_NAME
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(b"%PDF-back")
        return path

    monkeypatch.setattr(monsters, "make_back_pdf", fake_make)
    assert client.get("/api/card-back-pdf").content == b"%PDF-back"


def test_front_pdf_can_be_made_without_printing(client, monkeypatch):
    make_output(FOLDER)

    def fake_make(out_name):
        path = config.OUTPUTS_DIR / out_name / SHEET_PDF_NAME
        path.write_bytes(b"%PDF-front")
        return path

    monkeypatch.setattr(monsters, "make_sheet_pdf", fake_make)
    assert client.get(f"/api/card-sheet-pdf/{FOLDER}", params={"make": "true"}).content == b"%PDF-front"
    assert client.get("/api/card-sheet-pdf/20991231_000000", params={"make": "true"}).status_code == 404


def test_restart_marks_unfinished_as_failed(client, fake_queue, monkeypatch):
    # 前のサーバーで 積んだまま 止まった(print.json が「待っている」のまま)
    monkeypatch.setenv("PRINT_MODE", "printer")
    make_output(FOLDER)
    make_output("20261203_100500")
    client.post(f"/api/card-print/{FOLDER}")
    client.post("/api/card-print/20261203_100500")
    fake_queue.drain()   # こちらは 送り終えた
    printing._write_print_state(FOLDER, {**read_print_state(FOLDER), "status": "queued"})

    # 新しいサーバー
    restarted = PrintQueue(autostart=False, make_pdf=fake_queue._make_pdf, send=fake_queue._send)
    monkeypatch.setattr(monsters, "print_queue", restarted)
    assert restarted.recover_interrupted() == [FOLDER]
    state = read_print_state(FOLDER)
    assert state["status"] == "failed" and "サーバーが止まって" in state["error"]
    assert read_print_state("20261203_100500")["status"] == "sent"   # 送り終えたものは そのまま
    # 開発者メニューの「印刷」に出る
    assert [j["output_dir"] for j in client.get("/api/print-jobs").json()["jobs"]] == [FOLDER]
    # 次に頼まれたら(force なしでも)刷る
    assert client.post(f"/api/card-print/{FOLDER}").json()["queued"]


def test_stale_queued_state_does_not_block(client, fake_queue, monkeypatch):
    # print.json が「待っている」でも、この列に なければ 刷る(起動の直しを 通らなかったときも)
    monkeypatch.setenv("PRINT_MODE", "pdf")
    make_output(FOLDER)
    printing._write_print_state(FOLDER, {"output_dir": FOLDER, "status": "making", "count": 1})
    res = client.post(f"/api/card-print/{FOLDER}").json()
    assert res["queued"] and res["job"]["count"] == 2
