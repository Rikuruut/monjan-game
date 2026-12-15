"""カードを GDI で 刷る(app/winprint.py)のテスト。本物のプリンターは 使わない(GDI の部分は 差しかえる)。"""

from pathlib import Path

import pytest
from PIL import Image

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
        return {"dpi": (360, 360), "phys_offset_px": (43, 43), "paper_mm": [99.98, 148.03],
                "margins_mm": {"left": 3.03, "top": 3.03, "right": 2.96, "bottom": 2.96}}


def test_print_pdf_places_on_corner_and_uses_side_settings(monkeypatch, tmp_path):
    drawn, asked = [], []
    monkeypatch.setattr(winprint, "resolve_printer", lambda name="": name or "EPSON")
    monkeypatch.setattr(winprint, "devmode_for", lambda side, printer: asked.append((side, printer)) or (b"DM-" + side.encode(), "remembered"))
    monkeypatch.setattr(winprint, "_DC", _FakeDC)
    monkeypatch.setattr(winprint, "render_pdf", lambda pdf, dpi: ("IMG", (283.0, 420.0)))
    monkeypatch.setattr(winprint, "_draw", lambda dc, image, box: drawn.append(box))
    _FakeDC.instances.clear()

    res = real_print_pdf(Path("back.pdf"), side="back", copies=3, offset_mm=(0, 0))
    assert asked == [("back", "EPSON")] and _FakeDC.instances[0].devmode == b"DM-back"
    assert drawn == [(-43, -43, 1415, 2100)] * 3                 # 3枚とも 紙の角に
    calls = _FakeDC.instances[0].win.gdi.calls
    assert calls.count("StartPage") == 3 and calls[0] == "StartDocW" and calls[-1] == "EndDoc"
    assert res["source"] == "remembered" and res["box"] == (-43, -43, 1415, 2100)

    drawn.clear()
    real_print_pdf(Path("front.pdf"), side="front", offset_mm=(-1.0, 0), printer="Canon")
    assert asked[-1] == ("front", "Canon") and drawn == [(-43 - 14, -43, 1415, 2100)]
    with pytest.raises(ValueError):
        real_print_pdf(Path("x.pdf"), side="ura")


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

    monkeypatch.setattr(monsters.winprint, "remember_devmode", lambda side, printer="": {"side": side, "media_type": 258, "media_name": "郵便はがき"})
    client = TestClient(main.app)
    res = client.post("/api/print-devmode/back").json()
    assert res["ok"] and res["side"] == "back" and res["media_type"] == 258
    assert client.post("/api/print-devmode/ura").status_code == 400
    winprint.save_devmode("front", "EPSON", bytes(_devmode()))
    assert client.post("/api/print-devmode/front", params={"forget": "true"}).json()["forgot"]
    assert winprint.read_devmode_record("front") is None
