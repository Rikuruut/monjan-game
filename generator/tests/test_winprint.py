"""カードを GDI で 刷る(app/winprint.py)のテスト。本物のプリンターは 使わない(GDI の部分は 差しかえる)。"""

from pathlib import Path

import pytest
from PIL import Image

from app import print_calibration as calib
from app import winprint
from app.winprint import print_pdf as real_print_pdf   # conftest が 差しかえる前の 本物
from app.winprint import setup_info as real_setup_info


def test_placement_puts_page_on_paper_corner():
    # はがきの PDF(283×420pt)を 360dpi・刷れないふち 43px(3.03mm)の プリンターで
    page = (283.0, 420.0)
    assert winprint.placement(page, (360, 360), (43, 43), (0, 0)) == (-43, -43, 1415, 2100)
    # 補正は 置くときに足す(右 1mm・上 0.5mm)
    x, y, w, h = winprint.placement(page, (360, 360), (43, 43), (1.0, -0.5))
    assert (x, y) == (-43 + 14, -43 - 7) and (w, h) == (1415, 2100)
    # 解像度が 縦横で ちがっても 実寸
    assert winprint.placement(page, (600, 300), (0, 0), (0, 0))[2:] == (2358, 1750)


def test_render_scale_is_capped():
    assert winprint.render_scale(360) == 5.0
    assert winprint.render_scale(1200) == winprint.MAX_RENDER_DPI / 72


def _devmode(paper=9, media=261, orientation=2) -> bytearray:
    dm = bytearray(220)
    dm[:12] = "EPSON TEST".encode("utf-16-le")[:12]
    dm[68:70] = (220).to_bytes(2, "little")
    winprint.set_short(dm, 76, orientation)
    winprint.set_short(dm, 78, paper)
    winprint.set_short(dm, 90, 360)
    dm[196:200] = media.to_bytes(4, "little")
    return dm


def test_devmode_summary_and_force_postcard():
    dm = _devmode()
    s = winprint.devmode_summary(bytes(dm), {261: "フォト用紙(光沢)"})
    assert s["paper_size"] == 9 and s["media_type"] == 261 and s["media_name"] == "フォト用紙(光沢)"
    assert s["orientation"] == "横" and s["print_quality"] == 360 and s["device"].startswith("EPSON")
    winprint.force_postcard(dm, [9, 43])
    s = winprint.devmode_summary(bytes(dm))
    assert s["paper_size"] == 43 and s["orientation"] == "縦"
    assert int.from_bytes(dm[72:76], "little") & (winprint.DM_PAPERSIZE | winprint.DM_ORIENTATION) == 3
    # ドライバーが はがきを 知らなければ 用紙サイズは そのまま
    dm = _devmode()
    winprint.force_postcard(dm, [9])
    assert winprint.devmode_summary(bytes(dm))["paper_size"] == 9
    assert winprint.devmode_summary(b"short") == {}


def test_remembered_devmode_is_per_side_and_printer():
    dm = bytes(_devmode(media=258))
    winprint.save_devmode("back", "EPSON", dm)
    assert winprint.load_devmode("back", "EPSON") == dm
    assert winprint.load_devmode("front", "EPSON") is None          # 表は 覚えていない
    assert winprint.load_devmode("back", "Canon TS3700") is None    # ほかのプリンターの設定は 使わない
    assert winprint.read_devmode_record("back")["printer"] == "EPSON"
    winprint.forget_devmode("back")
    assert winprint.load_devmode("back", "EPSON") is None
    with pytest.raises(ValueError):
        winprint.save_devmode("side", "EPSON", dm)


def test_render_pdf_keeps_page_size(tmp_path):
    pdf = tmp_path / "card.pdf"
    Image.new("RGB", (283, 420), "white").save(pdf, "PDF", resolution=72)
    image, page_pt = winprint.render_pdf(pdf, 144)
    assert page_pt == pytest.approx((283, 420), abs=0.5)
    assert image.size == (566, 840) and image.mode == "RGB"


class _FakeGdi:
    def __init__(self):
        self.calls = []

    def __getattr__(self, name):
        def call(*args):
            self.calls.append(name)
            return 1
        return call


class _FakeDC:
    instances = []
    geo = {"dpi": (360, 360), "phys_offset_px": (43, 43), "printable_px": (1330, 2015), "paper_mm": [99.98, 148.03],
           "margins_mm": {"left": 3.03, "top": 3.03, "right": 2.96, "bottom": 2.96}}

    def __init__(self, printer, devmode):
        self.printer, self.devmode = printer, devmode
        self.win = type("W", (), {"gdi": _FakeGdi()})()
        self.hdc = 1
        _FakeDC.instances.append(self)

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        pass

    def geometry(self):
        return dict(_FakeDC.geo)


@pytest.fixture
def fake_gdi(monkeypatch):
    """プリンターを使わない print_pdf:送った (置く所, 絵の大きさ) と 聞いた面を 覚える。"""
    drawn, asked = [], []
    monkeypatch.setattr(winprint, "resolve_printer", lambda name="": name or "EPSON")
    monkeypatch.setattr(winprint, "devmode_for", lambda side, printer: asked.append((side, printer)) or (b"DM-" + side.encode(), "remembered"))
    monkeypatch.setattr(winprint, "_DC", _FakeDC)
    monkeypatch.setattr(winprint, "ticket_problems", lambda printer, devmode: [])
    # はがきの PDF(283×420pt)を 360dpi で 絵にしたもの
    monkeypatch.setattr(winprint, "render_pdf", lambda pdf, dpi: (Image.new("RGB", (1415, 2100), "white"), (283.0, 420.0)))
    monkeypatch.setattr(winprint, "_draw", lambda dc, image, box: drawn.append((box, image.size)))
    _FakeDC.instances.clear()
    return drawn, asked


def test_guard_before_spooling(fake_gdi):
    def stop():
        raise RuntimeError("送信停止")
    with pytest.raises(RuntimeError, match="送信停止"):
        real_print_pdf(Path("front.pdf"), before_send=stop)
    assert "StartDocW" not in _FakeDC.instances[0].win.gdi.calls


def test_print_pdf_sends_only_printable_part_one_to_one(fake_gdi):
    drawn, asked = fake_gdi
    res = real_print_pdf(Path("back.pdf"), side="back", copies=3, offset_mm=(0, 0))
    assert asked == [("back", "EPSON")] and _FakeDC.instances[0].devmode == b"DM-back"
    # 紙の角(-43, -43)に置く ページの うち、刷れる範囲(0〜1330 × 0〜2015)の 所だけを 1画素 = 1画素で 送る
    assert drawn == [((0, 0, 1330, 2015), (1330, 2015))] * 3
    calls = _FakeDC.instances[0].win.gdi.calls
    assert calls.count("StartPage") == 3 and calls[0] == "StartDocW" and calls[-1] == "EndDoc"
    assert res["source"] == "remembered" and res["box"] == (-43, -43, 1415, 2100) and not res["calibrated"]

    drawn.clear()
    res = real_print_pdf(Path("front.pdf"), side="front", offset_mm=(-1.0, 0), printer="Canon")
    assert asked[-1] == ("front", "Canon") and res["box"] == (-43 - 14, -43, 1415, 2100)
    assert drawn == [((0, 0, 1330, 2015), (1330, 2015))]   # 左へ 1mm 寄せた分 絵の 左の 14画素も 切れる
    with pytest.raises(ValueError):
        real_print_pdf(Path("x.pdf"), side="ura")


def test_print_pdf_uses_calibration_of_side_and_printer(fake_gdi):
    drawn, _ = fake_gdi
    # 表は 横 0.5%・縦 1% 大きく、右へ 0.4mm ずれて 出る プリンター(EPSON で 測った)
    calib.save("front", "EPSON", {"left": 10.45, "right": 90.85, "top": 10.1, "bottom": 139.38})
    c = calib.load("front", "EPSON")
    res = real_print_pdf(Path("front.pdf"), side="front")
    x, y, w, h = res["box"]
    assert res["calibrated"] and res["scale"] == pytest.approx(list(c.scale))
    assert (w, h) == (round(1415 / c.scale[0]), round(2100 / c.scale[1]))   # 小さめに 置く
    assert x == -43 + round(c.to_draw(0, 0) / 25.4 * 360)
    assert drawn[0][1] == (drawn[0][0][2], drawn[0][0][3])                 # 絵は 置く大きさに 作り直して 等倍で 送る
    # ものさし(補正なし)・ほかの面・ほかの プリンターは 補正しない
    assert real_print_pdf(Path("front.pdf"), side="front", calibrate=False)["box"] == (-43, -43, 1415, 2100)
    assert real_print_pdf(Path("back.pdf"), side="back")["box"] == (-43, -43, 1415, 2100)
    assert real_print_pdf(Path("front.pdf"), side="front", printer="Canon")["box"] == (-43, -43, 1415, 2100)


def test_print_pdf_refuses_settings_that_are_not_actual_size(fake_gdi, monkeypatch):
    drawn, _ = fake_gdi
    monkeypatch.setattr(winprint, "ticket_problems", lambda printer, devmode: ["フチなし に なっています(フチあり に)"])
    with pytest.raises(RuntimeError, match="表の 用紙の設定が 実寸に なっていません:フチなし"):
        real_print_pdf(Path("front.pdf"), side="front")
    assert drawn == [] and "StartDocW" not in _FakeDC.instances[0].win.gdi.calls
    monkeypatch.setattr(winprint, "ticket_problems", lambda printer, devmode: [])
    monkeypatch.setattr(_FakeDC, "geo", {**_FakeDC.geo, "paper_mm": [210.0, 297.0]})
    with pytest.raises(RuntimeError, match="はがき"):
        real_print_pdf(Path("front.pdf"), side="front")


def test_placement_with_correction_lands_on_paper_exactly():
    # 横 1% 大きく 右へ 0.5mm・縦 0.5% 大きく 上へ 0.3mm 出る プリンター(600dpi・ふち 80×70px)
    c = calib.Correction(scale=(1.01, 1.005), shift_mm=(0.5, -0.3))
    x, y, w, h = winprint.placement((283.0, 420.0), (600, 600), (80, 70), (0, 0), c)
    assert (w, h) == (round(2358.33 / 1.01), round(3500 / 1.005))
    # カードの 左の トンボ(17mm)は 紙の上で 17mm に 出る(画素の 丸めで 0.05mm まで)
    for axis, start, size, page_mm in ((0, x + 80, w, 283.0 / 72 * 25.4), (1, y + 70, h, 420.0 / 72 * 25.4)):
        for p in (calib.CARD_BOX_MM[0], calib.CARD_BOX_MM[2]) if axis == 0 else (calib.CARD_BOX_MM[1], calib.CARD_BOX_MM[3]):
            drawn_mm = (start + p / page_mm * size) / 600 * 25.4
            assert c.on_paper(drawn_mm, axis) == pytest.approx(p, abs=0.05)


def test_visible_part_clips_to_printable_area():
    box, area = (-80, -70, 2358, 3500), (2201, 3307)
    assert winprint.visible_part(box, area, (2358, 3500)) == ((0, 0, 2201, 3307), (80, 70, 2201, 3307))
    # 絵が 半分の大きさなら 絵の中の所も 半分(ドライバーが 2倍に のばす)
    assert winprint.visible_part(box, area, (1179, 1750)) == ((0, 0, 2201, 3307), (40, 35, 1100, 1653))
    assert winprint.visible_part((3000, 0, 100, 100), area, (100, 100)) is None


def test_geometry_problems():
    ok = {"paper_mm": [99.99, 148.0], "margins_mm": {"left": 3.39, "top": 2.96, "right": 3.43, "bottom": 5.04}}
    assert winprint.geometry_problems(ok) == []
    assert "はがき" in winprint.geometry_problems({**ok, "paper_mm": [210.0, 297.0]})[0]
    assert winprint.geometry_problems({**ok, "margins_mm": {"left": 0, "top": 0, "right": 0, "bottom": 0}}) == ["フチなし に なっています(フチあり に)"]


_TICKET = """<?xml version="1.0" encoding="UTF-8"?>
<psf:PrintTicket xmlns:psf="http://schemas.microsoft.com/windows/2003/08/printing/printschemaframework"
  xmlns:psk="http://schemas.microsoft.com/windows/2003/08/printing/printschemakeywords"
  xmlns:ns0000="http://schemas.canon.com/ij/printschema/2010/01" version="1">
 <psf:Feature name="psk:PageMediaSize"><psf:Option name="psk:JapanHagakiPostcard">
  <psf:ScoredProperty name="psk:MediaSizeWidth"><psf:Value>100000</psf:Value></psf:ScoredProperty>
  <psf:ScoredProperty name="psk:MediaSizeHeight"><psf:Value>148000</psf:Value></psf:ScoredProperty></psf:Option></psf:Feature>
 <psf:Feature name="ns0000:PageOutputMediaSize"><psf:Option name="ns0000:{OUT}">
  <psf:ScoredProperty name="ns0000:MediaSizeWidth"><psf:Value>{OUT_W}</psf:Value></psf:ScoredProperty>
  <psf:ScoredProperty name="ns0000:MediaSizeHeight"><psf:Value>{OUT_H}</psf:Value></psf:ScoredProperty></psf:Option></psf:Feature>
 <psf:Feature name="psk:PageBorderless"><psf:Option name="psk:{BORDERLESS}" /></psf:Feature>
 <psf:Feature name="psk:PageScaling"><psf:Option name="psk:{SCALING}" /></psf:Feature>
 <psf:Feature name="psk:JobNUpAllDocumentsContiguously"><psf:Option name="ns0000:None">
  <psf:ScoredProperty name="psk:PagesPerSheet"><psf:Value>{NUP}</psf:Value></psf:ScoredProperty></psf:Option></psf:Feature>
</psf:PrintTicket>"""


def _ticket(out="JapanHagakiPostcard", out_w=100000, out_h=148000, borderless="None", scaling="None", nup=1):
    return (_TICKET.replace("{OUT}", out).replace("{OUT_W}", str(out_w)).replace("{OUT_H}", str(out_h))
            .replace("{BORDERLESS}", borderless).replace("{SCALING}", scaling).replace("{NUP}", str(nup)))


def test_problems_from_ticket():
    # Canon で 読んだ 表用の設定と 同じ形(はがき → はがき・フチあり・等倍)
    assert winprint.problems_from_ticket(_ticket()) == []
    assert winprint.ticket_features(_ticket())["PageOutputMediaSize"]["props"]["MediaSizeWidth"] == "100000"
    assert winprint.problems_from_ticket(_ticket(borderless="Borderless")) == ["フチなし に なっています(フチあり に)"]
    assert winprint.problems_from_ticket(_ticket(scaling="Custom")) == ["拡大/縮小 が 入っています(等倍 に)"]
    # Canon の「用紙に合わせる」:出力用紙サイズが A4
    assert "出力用紙サイズ(210×297mm)" in winprint.problems_from_ticket(_ticket(out="ISOA4", out_w=210000, out_h=297000))[0]
    assert winprint.problems_from_ticket(_ticket(nup=2)) == ["割り付け印刷 に なっています"]


def test_load_page_reads_calibration_png(tmp_path):
    path = calib.make_sheet_png("front", tmp_path / "sheet.png")
    image, page_pt = winprint.load_page(path, 600)
    assert image.mode == "RGB" and image.size == (2362, 3496)
    assert page_pt[0] / 72 * 25.4 == pytest.approx(100.0, abs=0.02) and page_pt[1] / 72 * 25.4 == pytest.approx(148.0, abs=0.02)


def test_setup_info_reports_failure_without_printer(monkeypatch):
    def no_printer(name=""):
        raise RuntimeError("既定のプリンターが ありません")

    monkeypatch.setattr(winprint, "resolve_printer", no_printer)
    winprint._invalidate()
    info = real_setup_info()
    assert info == {"ok": False, "error": "既定のプリンターが ありません", "sides": {}}
    winprint._invalidate()


def test_remember_api(monkeypatch):
    from fastapi.testclient import TestClient

    import app.main as main
    from app.routes import monsters

    monkeypatch.setattr(monsters.winprint, "remember_devmode", lambda side, printer="": {"side": side, "media_type": 258, "media_name": "郵便はがき", "problems": []})
    client = TestClient(main.app)
    res = client.post("/api/print-devmode/back").json()
    assert res["ok"] and res["side"] == "back" and res["media_type"] == 258
    assert client.post("/api/print-devmode/ura").status_code == 400
    winprint.save_devmode("front", "EPSON", bytes(_devmode()))
    assert client.post("/api/print-devmode/front", params={"forget": "true"}).json()["forgot"]
    assert winprint.read_devmode_record("front") is None
