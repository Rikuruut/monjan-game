"""印刷の 大きさと位置の 補正(2026年12月15日。依頼者と決めた:Canon TS3730 で 刷ったら 少し大きく、うらとも 合わなかった)。

PDF は 実寸で(紙の左上の角を基準に)送っていても、紙の上では 少し ずれて・わずかに 伸び縮みして 出る
(紙送り・紙の位置の 誤差。プリンター・面・用紙の種類ごとに ちがう)。
うらは 紙を 左右に 裏返して 刷るので、**横の ずれは 表と うらで 2倍に 効く**
(横に 1mm ずれる プリンターなら、表と うらで 2mm 合わない)。上下は 同じ辺から 入れるので 打ち消し合う。

そこで 面(表用・うら用の 用紙の設定)ごとに「ものさし」を 補正なしで 刷り、紙の ふちから 4本の線まで 定規で 測って 入れる:
  A:左の ふち → 左の線(x = 10mm のはず)   B:左の ふち → 右の線(x = 90mm のはず)
  C:上の ふち → 上の線(y = 10mm のはず)   D:上の ふち → 下の線(y = 138mm のはず)
2本ずつの線から 紙の上での 倍率と ずれ(紙の上の位置 = 倍率 × 置いた位置 + ずれ)を 縦・横 べつに 求め、
刷るときは その逆で 置く(winprint.placement)。うらは うらの面を 上に(郵便番号の辺を 上に)して、その面の 左・上の ふちから 測る。

覚えた値は outputs/print-calibration-<面>.json に プリンター名つきで 残す(ほかの プリンターでは 使わない)。
"""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFont

from . import config

logger = logging.getLogger(__name__)

SIDES = ("front", "back")
SIDE_LABELS = {"front": "表用(光沢の面)", "back": "うら用(宛名面)"}

PAPER_MM = (100.0, 148.0)            # はがき
CARD_BOX_MM = (18.5, 38.0, 81.5, 126.0)   # 切ったあとの カード 63×88mm(左・上・右・下。static/card/card.css の .sheet-hagaki と そろえる)

# ものさしの 線(紙の 左上の角から mm)。刷れないふち(Canon 3.4mm・下 5.0mm)より 十分 内側で、なるべく 離す(倍率の 精度のため)
LINES_X = (10.0, 90.0)    # A・B(縦の線)
LINES_Y = (10.0, 138.0)   # C・D(横の線)
MEASURE_KEYS = ("left", "right", "top", "bottom")   # A・B・C・D
# 測った値として ありうる 範囲(これより外は 線や ふちを まちがえた とみなす)
MEASURE_RANGES = {"left": (4.0, 16.0), "right": (84.0, 96.0), "top": (4.0, 16.0), "bottom": (132.0, 144.0)}
SCALE_RANGE = (0.97, 1.03)   # 倍率が これより外なら 測りまちがい(ふつうの プリンターの 誤差は 1% 未満)

SHEET_DPI = 600
LINE_MM = 0.2                # 線の太さ
FONT_FILES = ("meiryo.ttc", "YuGothM.ttc", "BIZ-UDGothicR.ttc", "msgothic.ttc")   # Windows の 日本語の字体(なければ 英数字だけ)


@dataclass(frozen=True)
class Correction:
    """紙の上で どう出るか(測った値):紙の上の位置 = scale × 置いた位置 + shift_mm(mm。横・縦)。"""

    scale: tuple[float, float] = (1.0, 1.0)
    shift_mm: tuple[float, float] = (0.0, 0.0)

    def on_paper(self, mm: float, axis: int) -> float:
        """置いた位置 mm が 紙の上で どこに 出るか。"""
        return self.scale[axis] * mm + self.shift_mm[axis]

    def to_draw(self, mm: float, axis: int) -> float:
        """紙の上で mm に 出したいとき、どこに 置くか(on_paper の 逆)。"""
        return (mm - self.shift_mm[axis]) / self.scale[axis]


IDENTITY = Correction()


def from_measured(measured: dict[str, Any]) -> Correction:
    """測った4つ(mm)から 倍率と ずれを 求める。おかしな値なら ValueError(理由つき)。"""
    values: dict[str, float] = {}
    for key in MEASURE_KEYS:
        try:
            value = float(measured[key])
        except (KeyError, TypeError, ValueError):
            raise ValueError(f"{_letter(key)} の 値が ありません") from None
        low, high = MEASURE_RANGES[key]
        if not low <= value <= high:
            raise ValueError(f"{_letter(key)} が {value:g}mm です({low:g}〜{high:g}mm の はず。線か ふちを まちがえて いませんか)")
        values[key] = value
    sx = (values["right"] - values["left"]) / (LINES_X[1] - LINES_X[0])
    sy = (values["bottom"] - values["top"]) / (LINES_Y[1] - LINES_Y[0])
    for axis, s in (("横", sx), ("縦", sy)):
        if not SCALE_RANGE[0] <= s <= SCALE_RANGE[1]:
            raise ValueError(f"{axis}の 倍率が {s * 100:.1f}% に なります(測りまちがい かもしれません)")
    return Correction(scale=(sx, sy), shift_mm=(values["left"] - sx * LINES_X[0], values["top"] - sy * LINES_Y[0]))


def _letter(key: str) -> str:
    return "ABCD"[MEASURE_KEYS.index(key)]


# ---------------------------------------------------------------- 覚えた値(ファイル)

def calibration_path(side: str) -> Path:
    return config.OUTPUTS_DIR / f"print-calibration-{side}.json"


def save(side: str, printer: str, measured: dict[str, Any]) -> dict[str, Any]:
    """測った値を 覚える(先に from_measured で 確かめる)。"""
    if side not in SIDES:
        raise ValueError(side)
    c = from_measured(measured)
    record = {
        "side": side, "printer": printer, "saved_at": datetime.now().isoformat(timespec="seconds"),
        "measured": {k: float(measured[k]) for k in MEASURE_KEYS},
        "scale": list(c.scale), "shift_mm": list(c.shift_mm),
    }
    config.OUTPUTS_DIR.mkdir(parents=True, exist_ok=True)
    calibration_path(side).write_text(json.dumps(record, ensure_ascii=False, indent=2), encoding="utf-8")
    logger.info("印刷の補正を 覚えました(%s・%s):倍率 %.4f × %.4f・ずれ %+.2f / %+.2f mm",
                SIDE_LABELS[side], printer, c.scale[0], c.scale[1], c.shift_mm[0], c.shift_mm[1])
    return record


def read_record(side: str) -> dict[str, Any] | None:
    try:
        record = json.loads(calibration_path(side).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return record if isinstance(record, dict) else None


def _correction_of(record: dict[str, Any]) -> Correction | None:
    try:
        return from_measured(record["measured"])
    except (KeyError, TypeError, ValueError):
        return None


def load(side: str, printer: str) -> Correction | None:
    """刷るときに使う 補正(同じプリンターで 覚えたものだけ)。なければ None(補正なし)。"""
    record = read_record(side)
    if not record:
        return None
    if record.get("printer") != printer:
        logger.warning("%sの 補正は ほかのプリンター(%s)で 測ったものなので 使いません", SIDE_LABELS[side], record.get("printer"))
        return None
    return _correction_of(record)


def forget(side: str) -> None:
    calibration_path(side).unlink(missing_ok=True)


# ---------------------------------------------------------------- 開発者メニューに出す

def _card_on_paper(c: Correction) -> dict[str, list[float]]:
    """補正なしで刷ると、切る カード(トンボ)が 紙の上で どこに・何 mm で 出るか。"""
    left, top, right, bottom = CARD_BOX_MM
    x0, x1 = c.on_paper(left, 0), c.on_paper(right, 0)
    y0, y1 = c.on_paper(top, 1), c.on_paper(bottom, 1)
    return {"at_mm": [round(x0, 2), round(y0, 2)], "size_mm": [round(x1 - x0, 2), round(y1 - y0, 2)]}


def face_mismatch(front: Correction, back: Correction) -> dict[str, float]:
    """補正なしで 表と うらを 刷ったときの カードの ずれ(mm。紙を 左右に 裏返す。はがきの幅は 100mm とみなす)。"""
    left, top, right, bottom = CARD_BOX_MM
    width = PAPER_MM[0]
    # うらの面の x は、表の面から見ると 左右が 逆(x_表 = 幅 - x_うら)。うらの 右の トンボ(83)が 表の 左の トンボ(17)と 重なるはず
    dx = max(abs((width - back.on_paper(right, 0)) - front.on_paper(left, 0)),
             abs((width - back.on_paper(left, 0)) - front.on_paper(right, 0)))
    dy = max(abs(back.on_paper(top, 1) - front.on_paper(top, 1)), abs(back.on_paper(bottom, 1) - front.on_paper(bottom, 1)))
    return {"x_mm": round(dx, 2), "y_mm": round(dy, 2)}


def info(printer: str) -> dict[str, Any]:
    """面ごとの 覚えた補正と、補正なしのときの ずれ(開発者メニューの「大きさと位置の補正」)。"""
    sides: dict[str, Any] = {}
    used: dict[str, Correction] = {}
    for side in SIDES:
        record = read_record(side)
        c = _correction_of(record) if record else None
        if not record or c is None:
            sides[side] = None
            continue
        entry = {
            "saved_at": record.get("saved_at", ""), "printer": record.get("printer", ""), "measured": record.get("measured"),
            "scale_pct": [round(c.scale[0] * 100, 2), round(c.scale[1] * 100, 2)],
            "shift_mm": [round(c.shift_mm[0], 2), round(c.shift_mm[1], 2)],
            "uncorrected_card": _card_on_paper(c),
        }
        if printer and record.get("printer") != printer:
            entry["warning"] = f"ほかのプリンター({record.get('printer')})で 測ったもの(使いません)"
        else:
            used[side] = c
        sides[side] = entry
    mismatch = face_mismatch(used["front"], used["back"]) if len(used) == 2 else None
    return {"sides": sides, "uncorrected_mismatch": mismatch, "lines_x": list(LINES_X), "lines_y": list(LINES_Y)}


# ---------------------------------------------------------------- ものさしの紙

def _px(mm: float) -> int:
    return round(mm / 25.4 * SHEET_DPI)


def _font(size_mm: float) -> tuple[Any, bool]:
    """日本語の字体(なければ Pillow の 既定。そのときは False)。"""
    size = _px(size_mm)
    fonts = Path("C:/Windows/Fonts")
    for name in FONT_FILES:
        try:
            return ImageFont.truetype(str(fonts / name), size), True
        except OSError:
            continue
    return ImageFont.load_default(size), False


def make_sheet(side: str, printer: str = "") -> Image.Image:
    """ものさしの はがき(600dpi・100×148mm・白黒)。この絵を 補正なしで 実寸に 刷り、紙の ふちから 線まで 測る。"""
    if side not in SIDES:
        raise ValueError(side)
    img = Image.new("L", (_px(PAPER_MM[0]), _px(PAPER_MM[1])), 255)
    d = ImageDraw.Draw(img)
    half = max(1, _px(LINE_MM) // 2)
    for x in LINES_X:   # 縦の線 A・B
        c = _px(x)
        d.rectangle([c - half, _px(4), c + half, _px(PAPER_MM[1] - 4)], fill=0)
    for y in LINES_Y:   # 横の線 C・D
        c = _px(y)
        d.rectangle([_px(4), c - half, _px(PAPER_MM[0] - 4), c + half], fill=0)
    # 測る所の しるし(線を 横切る 短い棒。ここで ふちから 測る)
    mid_y, mid_x = _px(74), _px(50)
    for x in LINES_X:
        d.rectangle([_px(x - 3), mid_y - half, _px(x + 3), mid_y + half], fill=0)
    for y in LINES_Y:
        d.rectangle([mid_x - half, _px(y - 3), mid_x + half, _px(y + 3)], fill=0)

    big, has_ja = _font(4.2)
    mid, _ = _font(2.8)
    small, _ = _font(2.0)
    letter, _ = _font(5.0)
    d.text((_px(LINES_X[0] + 1.5), _px(66)), "A", font=letter, fill=0)
    d.text((_px(LINES_X[1] - 5.5), _px(66)), "B", font=letter, fill=0)
    d.text((_px(52), _px(LINES_Y[0] + 1.0)), "C", font=letter, fill=0)
    d.text((_px(52), _px(LINES_Y[1] - 6.5)), "D", font=letter, fill=0)
    if has_ja:
        title = "ものさし " + ("表用(光沢の面)" if side == "front" else "うら用(宛名面)")
        lines = [
            (big, title),
            (mid, "↑ この辺(郵便番号の辺)から 入れて 刷る"),
            (mid, ""),
            (mid, "紙の ふちから 線の まんなか まで 測る"),
            (mid, "(短い棒の ところで・mm)"),
            (mid, "A 左のふち → 左の線 …… 10 くらい"),
            (mid, "B 左のふち → 右の線 …… 90 くらい"),
            (mid, "C 上のふち → 上の線 …… 10 くらい"),
            (mid, "D 上のふち → 下の線 …… 138 くらい"),
            (mid, ""),
            (mid, "開発者メニュー「カード・印刷」→"),
            (mid, "「大きさと位置の補正」に 入れる"),
        ]
    else:
        lines = [(big, f"CALIBRATION {side.upper()}"), (mid, "A=10 B=90 C=10 D=138 (mm from edges)")]
    y = _px(22)
    for font, text in lines:
        if text:
            width = d.textlength(text, font=font)
            d.text(((img.width - width) / 2, y), text, font=font, fill=0)
        y += round(font.size * 1.45)
    stamp = datetime.now().strftime("%Y-%m-%d %H:%M") + ("  " + printer if printer else "")
    width = d.textlength(stamp, font=small)
    d.text(((img.width - width) / 2, _px(118)), stamp, font=small, fill=80)
    return img


def make_sheet_png(side: str, out_path: Path, printer: str = "") -> Path:
    """ものさしを PNG(600dpi の 印つき)に 書き出す。刷るときは winprint が この dpi から 紙の大きさを 決める。"""
    out_path.parent.mkdir(parents=True, exist_ok=True)
    make_sheet(side, printer).save(out_path, "PNG", dpi=(SHEET_DPI, SHEET_DPI))
    return out_path
