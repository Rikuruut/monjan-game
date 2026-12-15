"""印刷の 大きさと位置の 補正(app/print_calibration.py)のテスト。プリンターは 使わない。"""

import pytest

from app import print_calibration as calib

# 横 0.5%・縦 約0.47% 大きく、右へ 0.25mm・上へ 約0.25mm ずれて 出る プリンター
MEASURED = {"left": 10.3, "right": 90.7, "top": 9.8, "bottom": 138.4}


def test_from_measured_gives_scale_and_shift():
    c = calib.from_measured(MEASURED)
    assert c.scale == pytest.approx((80.4 / 80, 128.6 / 128))
    assert c.shift_mm == pytest.approx((10.3 - 10.05, 9.8 - 10 * 128.6 / 128))
    # 測った線は 測った所に 出る
    assert c.on_paper(10, 0) == pytest.approx(10.3) and c.on_paper(90, 0) == pytest.approx(90.7)
    assert c.on_paper(138, 1) == pytest.approx(138.4)
    # 逆に 置けば 紙の上で ねらった所に 出る
    for p in (calib.CARD_BOX_MM[0], calib.CARD_BOX_MM[2]):   # カードの 左右の トンボ
        assert c.on_paper(c.to_draw(p, 0), 0) == pytest.approx(p)
    assert calib.IDENTITY.to_draw(17.0, 0) == 17.0


@pytest.mark.parametrize("bad, message", [
    ({**MEASURED, "right": 60}, "B が 60mm"),                  # ちがう線を 測った
    ({**MEASURED, "left": "abc"}, "A の 値が ありません"),
    ({k: v for k, v in MEASURED.items() if k != "top"}, "C の 値が ありません"),
    ({**MEASURED, "left": 15.9, "right": 84.1}, "横の 倍率が 85"),   # 範囲の中でも 倍率が ありえない
])
def test_from_measured_refuses_wrong_values(bad, message):
    with pytest.raises(ValueError, match=message):
        calib.from_measured(bad)


def test_save_load_is_per_side_and_printer():
    calib.save("back", "Canon TS3700 series", MEASURED)
    assert calib.load("back", "Canon TS3700 series") == calib.from_measured(MEASURED)
    assert calib.load("front", "Canon TS3700 series") is None          # 表は 測っていない
    assert calib.load("back", "EPSON") is None                         # ほかの プリンターでは 使わない
    record = calib.read_record("back")
    assert record["measured"] == MEASURED and record["printer"] == "Canon TS3700 series"
    with pytest.raises(ValueError):
        calib.save("back", "Canon TS3700 series", {**MEASURED, "bottom": 150})
    assert calib.read_record("back")["measured"] == MEASURED          # おかしな値では 上書きしない
    calib.forget("back")
    assert calib.load("back", "Canon TS3700 series") is None
    with pytest.raises(ValueError):
        calib.save("ura", "Canon", MEASURED)


def test_face_mismatch_doubles_horizontal_shift():
    # 表も うらも 同じだけ 右へ 1mm ずれる(倍率は 等倍)プリンター:紙を 左右に 裏返すので 表と うらは 2mm 合わない。上下は 合う
    shifted = calib.Correction(shift_mm=(1.0, 0.7))
    assert calib.face_mismatch(shifted, shifted) == {"x_mm": 2.0, "y_mm": 0.0}
    # 表も うらも 同じだけ 0.5% 大きく 出ても、それぞれの面の 左の ふちから 伸びるので 裏返すと 0.5mm 合わない
    bigger = calib.Correction(scale=(1.005, 1.0))
    assert calib.face_mismatch(bigger, bigger)["x_mm"] == pytest.approx(0.5, abs=0.01)
    assert calib.face_mismatch(bigger, calib.IDENTITY)["x_mm"] == pytest.approx(0.41, abs=0.01)
    assert calib.CARD_BOX_MM == (18.5, 38.0, 81.5, 126.0)   # 63×88mm を 左右の真ん中・上 38mm(card.css と そろえる)


def test_info_shows_uncorrected_card_and_mismatch():
    assert calib.info("Canon") == {"sides": {"front": None, "back": None}, "uncorrected_mismatch": None,
                                   "lines_x": [10.0, 90.0], "lines_y": [10.0, 138.0]}
    calib.save("front", "Canon", MEASURED)
    calib.save("back", "Canon", {"left": 9.0, "right": 89.0, "top": 10.0, "bottom": 138.0})
    data = calib.info("Canon")
    front = data["sides"]["front"]
    assert front["scale_pct"] == [100.5, 100.47] and "warning" not in front
    # 補正なしだと カード(63×88mm)は 63.32×88.41mm で 出る
    assert front["uncorrected_card"]["size_mm"] == [63.32, 88.41]
    assert data["uncorrected_mismatch"]["x_mm"] > 0
    # ほかの プリンターで 測ったものは 出すが 使わない(ずれも 出さない)
    other = calib.info("EPSON")
    assert "warning" in other["sides"]["front"] and other["uncorrected_mismatch"] is None


def test_card_box_matches_card_page():
    # カードの大きさ・トンボの位置は card.css・card.html・card.js・CARD_BOX_MM の 4か所で そろえる(2026年12月15日に 63×88mm へ もどした)
    import re
    from app import config
    left, top, right, bottom = calib.CARD_BOX_MM
    w, h = right - left, bottom - top
    card_dir = config.STATIC_DIR / "card"
    css = (card_dir / "card.css").read_text(encoding="utf-8")
    html = (card_dir / "card.html").read_text(encoding="utf-8")
    js = (card_dir / "card.js").read_text(encoding="utf-8")
    assert re.search(rf"\.card \{{\s*width: {w:g}mm;\s*height: {h:g}mm;", css)
    assert f"size: {w:g}mm {h:g}mm;" in css
    assert re.search(rf"\.sheet-hagaki \.card \{{[^}}]*left: calc\({left:g}mm[^}}]*top: calc\({top:g}mm", css)
    assert f"const CARD_SIZE_MM = [{w:g}, {h:g}];" in js
    # 表は塗り足しの1mm外、うらは金の塗り足しに2.5mm入る。切る位置は共通。
    for side, gap in (("front", 4), ("back", 0.5)):
        path = re.search(rf'<path class="crop-{side}" d="([^"]+)"', html)
        assert path is not None
        marks = path.group(1)
        for x in (left, right):
            assert f"M{x:g} {top - gap:g}V-10" in marks and f"M{x:g} {bottom + gap:g}V158" in marks
        for y in (top, bottom):
            assert f"M{left - gap:g} {y:g}H-10" in marks and f"M{right + gap:g} {y:g}H110" in marks
    assert left + right == pytest.approx(calib.PAPER_MM[0])   # 左右は 真ん中(紙を 左右に 裏返しても 表と うらが 合う)


def test_sheet_has_lines_where_measured(tmp_path):
    img = calib.make_sheet("back", "Canon TS3700 series")
    assert img.size == (2362, 3496) and img.mode == "L"
    px = calib._px
    # 縦の線 A・B(x = 10・90mm)と 横の線 C・D(y = 10・138mm)は 黒、その 1mm 外は 白
    for x in calib.LINES_X:
        assert img.getpixel((px(x), px(100))) == 0 and img.getpixel((px(x + 1), px(100))) == 255
    for y in calib.LINES_Y:
        assert img.getpixel((px(30), px(y))) == 0 and img.getpixel((px(30), px(y) + px(1))) == 255
    path = calib.make_sheet_png("front", tmp_path / "s.png")
    from PIL import Image
    with Image.open(path) as saved:
        assert saved.info["dpi"] == pytest.approx((600, 600), abs=0.01)
    with pytest.raises(ValueError):
        calib.make_sheet("ura")
