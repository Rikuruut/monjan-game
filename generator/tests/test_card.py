"""モンスターカード(app/card.py・/card・/api/card-data・/api/card-pdf・/api/card-image)のテスト。

API は呼ばない(料金0円)。PDF を作るところは、ブラウザを起動せずに差し替えて確かめる。
"""

import json
import os
from datetime import datetime
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

import app.main as main
from app import card, kiosk
from app.card import (
    CARD_PDF_NAME,
    CARD_PNG_NAME,
    card_number,
    next_card_number,
    pdf_command,
    png_command,
    to_card,
)
from app import config, session, storage
from app.routes import monsters
from tests.helpers import make_output, upload


def edit_result(name, **fields):
    """make_output で作った result.json に項目を足す。"""
    path = config.OUTPUTS_DIR / name / "result.json"
    result = json.loads(path.read_text(encoding="utf-8"))
    result.update(fields)
    path.write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")
    return result


@pytest.fixture
def client():
    return TestClient(main.app, client=("127.0.0.1", 1234))


def test_to_card_counts_stats():
    # ⚔♡は 1000 = 1個なので、カードには個数で載せる
    c = to_card({
        "id": "x", "name": "ゴリシザー", "attribute": "風", "attack": 3000, "hp": 4000,
        "source": {"animal": "ゴリラ", "object": "はさみ"}, "description": "せつめい", "image": "/img",
    }, "2026-11-02T10:00:00", 42)
    assert c == {
        "id": "x", "name": "ゴリシザー", "element": "風", "attack": 3, "hp": 4,
        "animal": "ゴリラ", "object": "はさみ", "description": "せつめい", "image": "/img",
        "created_at": "2026-11-02T10:00:00", "no": 42,
    }


def test_card_data_by_output_folder(client):
    make_output("20261102_090000")
    c = client.get("/api/card-data/20261102_090000").json()
    assert (c["name"], c["element"], c["attack"], c["hp"]) == ("ゴリシザー", "風", 3, 5)
    assert (c["animal"], c["object"]) == ("ゴリラ", "はさみ")
    assert c["created_at"] == "2026-11-02T10:00:00"
    assert c["image"] == "/api/output-image/20261102_090000"
    assert client.get(c["image"]).status_code == 200


def test_card_data_by_photo_id_uses_folder_image(client):
    # いま作ったモンスター(photo_id)でも、絵はサーバーを再起動しても見られるフォルダの URL にする
    make_output("20261102_090000")
    session.photo_outputs["a" * 32] = "20261102_090000"
    c = client.get("/api/card-data/" + "a" * 32).json()
    assert c["id"] == "a" * 32
    assert c["image"] == "/api/output-image/20261102_090000"
    # スマホは このフォルダ名で 最後のカードを覚える(再起動しても /card?id=<フォルダ名> で出せる)
    assert c["output_dir"] == "20261102_090000"


def test_card_data_demo_and_bad_ids(client):
    c = client.get("/api/card-data/demo", params={"name": "テスト"}).json()
    assert c["name"] == "テスト" and c["attack"] == 2 and c["hp"] == 4
    assert c["no"] == 0
    assert client.get("/api/card-data/nai").status_code == 400
    assert client.get("/api/card-data/" + "b" * 32).status_code == 404
    assert client.get("/api/card-data/20261102_000000").status_code == 404


def test_card_page_is_served(client):
    res = client.get("/card", params={"id": "demo"})
    assert res.status_code == 200
    assert 'id="card"' in res.text
    assert res.headers["cache-control"] == "no-cache"


def test_pdf_command():
    cmd = pdf_command(Path("C:/edge/msedge.exe"), "http://localhost:8000/card?id=x", Path("C:/out/card.pdf"))
    assert cmd[0].endswith("msedge.exe")
    assert "--headless" in cmd
    assert "--print-to-pdf=" + str(Path("C:/out/card.pdf")) in cmd
    assert cmd[-1] == "http://localhost:8000/card?id=x"
    # キオスクの窓とぶつからないよう、別のプロフィールを使う
    assert f"--user-data-dir={card.PDF_PROFILE_DIR}" in cmd
    assert card.PDF_PROFILE_DIR != kiosk.PROFILE_DIR


def test_card_pdf_api_saves_into_output_folder(client, monkeypatch):
    make_output("20261102_090000")
    calls = []

    def fake_run(args, **kwargs):
        calls.append(args)
        out = next(a for a in args if a.startswith("--print-to-pdf=")).split("=", 1)[1]
        Path(out).write_bytes(b"%PDF-1.4")

    monkeypatch.setattr(monsters, "find_browser", lambda: Path("C:/edge/msedge.exe"))
    monkeypatch.setattr(card.subprocess, "run", fake_run)
    monkeypatch.setattr(card, "PDF_POLL_SECONDS", 0.05)
    res =client.post("/api/card-pdf/20261102_090000").json()
    assert res == {"ok": True, "output_dir": "20261102_090000", "file": CARD_PDF_NAME}
    assert (config.OUTPUTS_DIR / "20261102_090000" / CARD_PDF_NAME).read_bytes() == b"%PDF-1.4"
    assert calls[0][-1].endswith("/card?id=20261102_090000")


def test_card_pdf_api_reports_failure(client, monkeypatch):
    make_output("20261102_090000")
    monkeypatch.setattr(monsters, "find_browser", lambda: Path("C:/edge/msedge.exe"))
    monkeypatch.setattr(card.subprocess, "run", lambda args, **kwargs: None)   # PDF を書き出さない
    monkeypatch.setattr(card, "PDF_WRITE_WAIT_SECONDS", 0.3)
    monkeypatch.setattr(card, "PDF_POLL_SECONDS", 0.05)
    res = client.post("/api/card-pdf/20261102_090000")
    assert res.status_code == 500 and res.json()["ok"] is False
    assert client.post("/api/card-pdf/demo").status_code == 400


def test_png_command():
    cmd = png_command(Path("C:/edge/msedge.exe"), "http://localhost:8000/card?id=x&embed=1", Path("C:/out/card.png"))
    assert cmd[0] == str(Path("C:/edge/msedge.exe"))
    assert "--headless" in cmd and "--hide-scrollbars" in cmd
    assert "--screenshot=" + str(Path("C:/out/card.png")) in cmd
    assert "--window-size=714,998" in cmd and "--force-device-scale-factor=2" in cmd   # 63×88mm の 3倍(2026年12月15日)
    assert "--default-background-color=00000000" in cmd
    # PDF とは別のプロフィール(同時に動いても ぶつからない)
    assert f"--user-data-dir={card.PNG_PROFILE_DIR}" in cmd and card.PNG_PROFILE_DIR != card.PDF_PROFILE_DIR
    assert cmd[-1].endswith("embed=1")


def fake_png_browser(monkeypatch, calls):
    def fake_run(args, **kwargs):
        calls.append(args)
        out = next(a for a in args if a.startswith("--screenshot=")).split("=", 1)[1]
        Path(out).write_bytes(b"PNG fake")

    monkeypatch.setattr(monsters, "find_browser", lambda: Path("C:/edge/msedge.exe"))
    monkeypatch.setattr(card.subprocess, "run", fake_run)
    monkeypatch.setattr(card, "PDF_POLL_SECONDS", 0.05)


def test_card_image_api_shoots_once_and_reuses(client, monkeypatch):
    make_output("20261102_090000")
    edit_result("20261102_090000", card={"no": 7})
    calls = []
    fake_png_browser(monkeypatch, calls)
    res = client.get("/api/card-image/20261102_090000")
    assert res.status_code == 200 and res.content == b"PNG fake"
    assert res.headers["content-type"] == "image/png"
    assert 'filename="monjan-card-0007.png"' in res.headers["content-disposition"]
    assert (config.OUTPUTS_DIR / "20261102_090000" / CARD_PNG_NAME).is_file()
    assert calls[0][-1].endswith("/card?id=20261102_090000&embed=1")
    # 2回目は 残っている PNG を返す(ブラウザを呼ばない)
    assert client.get("/api/card-image/20261102_090000").status_code == 200
    assert len(calls) == 1


def test_card_image_api_reshoots_after_result_changes(client, monkeypatch):
    make_output("20261102_090000")
    out_dir = config.OUTPUTS_DIR / "20261102_090000"
    calls = []
    fake_png_browser(monkeypatch, calls)
    client.get("/api/card-image/20261102_090000")
    # 名前を選び直したなどで result.json が PNG より新しくなったら 撮り直す
    png = out_dir / CARD_PNG_NAME
    old = png.stat().st_mtime - 10
    os.utime(png, (old, old))
    client.get("/api/card-image/20261102_090000")
    assert len(calls) == 2


def test_card_image_api_bad_ids_and_failure(client, monkeypatch):
    assert client.get("/api/card-image/demo").status_code == 400
    assert client.get("/api/card-image/20991231_000000").status_code == 404
    make_output("20261102_090000")
    monkeypatch.setattr(monsters, "find_browser", lambda: Path("C:/edge/msedge.exe"))
    monkeypatch.setattr(card.subprocess, "run", lambda args, **kwargs: None)   # PNG を書き出さない
    monkeypatch.setattr(card, "PDF_WRITE_WAIT_SECONDS", 0.3)
    monkeypatch.setattr(card, "PNG_WRITE_WAIT_SECONDS", 0.3)
    monkeypatch.setattr(card, "PDF_POLL_SECONDS", 0.05)
    assert client.get("/api/card-image/20261102_090000").status_code == 500
    monkeypatch.setattr(monsters, "find_browser", lambda: None)
    assert client.get("/api/card-image/20261102_090000").status_code == 500


def test_kiosk_printing_flag(monkeypatch):
    browser = Path("C:/edge/msedge.exe")
    monkeypatch.setenv("KIOSK_PRINTING", "false")
    assert "--kiosk-printing" not in kiosk.kiosk_args(browser, "http://x/")
    monkeypatch.setenv("KIOSK_PRINTING", "true")
    assert "--kiosk-printing" in kiosk.kiosk_args(browser, "http://x/")


# ---- No.(通し番号。2026年12月10日に その日に作った順から変えた) ----
def test_card_number_counts_all_days():
    make_output("20261101_230000")                 # 前の日
    make_output("20261102_090000")
    make_output("20261102_093000", retake=True)    # 撮り直し
    make_output("20261102_094000", image=False)    # 絵がない
    make_output("20261102_095000")
    make_output("20261102_100000")
    edit_result("20261102_100000", purpose="CPU用")  # CPU 用
    out = config.OUTPUTS_DIR
    read = lambda n: json.loads((out / n / "result.json").read_text(encoding="utf-8"))
    assert card_number(out, "20261101_230000", read("20261101_230000")) == 1
    assert card_number(out, "20261102_090000", read("20261102_090000")) == 2
    assert card_number(out, "20261102_095000", read("20261102_095000")) == 3
    assert card_number(out, "20261102_100000", read("20261102_100000")) is None   # CPU 用は番号なし
    assert next_card_number(out) == 4
    assert next_card_number(out, "20261103") == 4                                  # 次の日も つづき


def test_saved_card_number_wins():
    make_output("20261102_090000")
    edit_result("20261102_090000", card={"no": 7})
    out = config.OUTPUTS_DIR
    result = json.loads((out / "20261102_090000" / "result.json").read_text(encoding="utf-8"))
    assert card_number(out, "20261102_090000", result) == 7
    assert next_card_number(out, "20261102") == 8   # 残っている番号の次


def test_generate_saves_card_number(client):
    nos = []
    for _ in range(2):
        photo_id = upload(client, animal="ゴリラ")["photo_id"]
        data = client.post("/api/generate", data={"photo_id": photo_id}).json()
        assert data["ok"] is True, data
        # 候補の保存(裏のスレッド)が result.json を差しかえる瞬間と重なっても読めるよう、アプリと同じ読み方にする
        result = storage.read_result(config.OUTPUTS_DIR / data["output_dir"])
        assert data["output_dir"].startswith(datetime.now().strftime("%Y%m%d"))
        nos.append(result["card"]["no"])
        assert client.get("/api/card-data/" + photo_id).json()["no"] == result["card"]["no"]
    assert nos == [1, 2]


def test_card_data_numbers_old_records(client):
    make_output("20261102_090000")
    make_output("20261102_100000")
    assert client.get("/api/card-data/20261102_100000").json()["no"] == 2
    edit_result("20261102_100000", purpose="CPU用")
    assert client.get("/api/card-data/20261102_100000").json()["no"] is None


# ---- 続けて撮っても 失敗しない(2026年12月10日)----
def test_browser_retries_once_when_nothing_written(monkeypatch, tmp_path):
    """前のブラウザに 仕事を渡して すぐ終わった(書き出さなかった)ときは 1回 やり直す。"""
    out = tmp_path / "card.png"
    calls = []

    def fake_run(args, **kwargs):
        calls.append(args)
        if len(calls) == 2:   # 2回目で 書き出す
            out.write_bytes(b"png")

    monkeypatch.setattr(card.subprocess, "run", fake_run)
    monkeypatch.setattr(card, "PNG_WRITE_WAIT_SECONDS", 0.3)
    monkeypatch.setattr(card, "PDF_POLL_SECONDS", 0.05)
    monkeypatch.setattr(card, "PNG_PROFILE_DIR", tmp_path / "profile")
    card.make_card_png(Path("C:/edge/msedge.exe"), "http://x/", out)
    assert len(calls) == 2 and out.read_bytes() == b"png"


def test_waits_until_previous_browser_releases_profile(monkeypatch, tmp_path):
    profile = tmp_path / "profile"
    profile.mkdir()
    (profile / "lockfile").write_text("")
    assert card.profile_in_use(profile) is False      # 開けるなら 使われていない
    busy = iter([True, True, False])
    monkeypatch.setattr(card, "profile_in_use", lambda d: next(busy))
    monkeypatch.setattr(card.time, "sleep", lambda s: None)
    card._wait_profile_free(profile, timeout=5)
    assert next(busy, "空") == "空"                   # 空くまで 3回 見た


def test_card_png_is_retaken_when_card_design_changes(tmp_path):
    """カードの 見た目の元(ロゴ など)が PNG より 新しければ 撮り直す(2026年12月10日。ロゴの清書)。"""
    design = tmp_path / "card"
    design.mkdir()
    (design / "logo.png").write_bytes(b"old")
    result = tmp_path / "result.json"
    result.write_text("{}", encoding="utf-8")
    png = tmp_path / "card.png"
    png.write_bytes(b"png")
    os.utime(design / "logo.png", (1000, 1000))
    os.utime(result, (1000, 1000))
    os.utime(png, (2000, 2000))
    assert card.card_png_is_fresh(png, result, design) is True
    os.utime(design / "logo.png", (3000, 3000))   # ロゴを 差しかえた
    assert card.card_png_is_fresh(png, result, design) is False
    os.utime(png, (4000, 4000))                    # 撮り直した
    assert card.card_png_is_fresh(png, result, design) is True
