"""カードを Windows の GDI で 直接 刷る(2026年12月9日。依頼者と決めた。SumatraPDF の代わり)。

なぜ:SumatraPDF で送ると、表と うらの トンボが 左右に 約0.7mm 合わず、PDF の中で ずらしても 同じだけ残った
(Sumatra が 紙のどこに置くかが 外から分からない)。そこで PDF を 自分で絵にして、
**紙の左上の角を基準に 実寸・拡大縮小なしで** 置く。

- PDF のページ → pypdfium2 で プリンターの解像度の絵に(等倍)
- プリンターの「刷れないふち」(GetDeviceCaps の PHYSICALOFFSETX/Y)を引いて、ページの左上 = 紙の左上 にする
- 位置合わせの補正(mm。右・下が +)は 置くときに足す(PDF の中は ずらさない)
- 用紙の設定(DEVMODE。用紙の種類・品質 など ドライバー独自の部分も)は、表用・うら用を それぞれ 覚えておける
  (`remember_devmode`。開発者メニューの「印刷」)。覚えていなければ Windows の「印刷設定」の既定のまま
  (用紙サイズだけ はがきにする)
- Windows 専用。ctypes だけで書く(pywin32 は 使わない)

2026年12月15日(Canon TS3730 に替えて「少し大きい・うらと 合わない」と 言われて 作り直した。控えは archive/20261215_before_canon_calibration/):
- **大きさと位置の補正**(print_calibration.py):面ごとに ものさしを 刷って 測った 倍率・ずれの 逆で 置く
- **刷れる範囲の中だけを 等倍で 送る**:前は 絵を 紙の角(刷れる範囲の外 = マイナスの座標)から 置き、ドライバーに 切らせていた。
  いまは 絵を 置く大きさに 作り直し(倍率の補正も ここで)、刷れる範囲に 入る所だけを 切り出して 1画素 = 1画素で 送る
  (ドライバーの 拡大縮小・マイナスの座標の 扱いに たよらない)
- **実寸に ならない設定は 刷らずに 止める**:フチなし・拡大/縮小・出力用紙サイズが 用紙サイズと ちがう(Canon の「用紙に合わせる」)・
  割り付け・ポスター・用紙が はがきでない。設定は PrintTicket(prntvpt.dll)で 読む(読めない ドライバーは 調べない)
- ものさし(PNG・600dpi)も 同じ道で 刷る(補正なし)
"""

from __future__ import annotations

import base64
import ctypes
import json
import logging
import sys
import threading
import time
import xml.etree.ElementTree as ET
from ctypes import wintypes
from datetime import datetime
from pathlib import Path
from typing import Any, Callable

from PIL import Image

from . import config
from . import print_calibration as calib

logger = logging.getLogger(__name__)

SIDES = ("front", "back")
SIDE_LABELS = {"front": "表", "back": "うら"}
MM_PER_INCH = 25.4
PT_PER_INCH = 72.0
# 絵にする解像度の上限(それより細かいプリンターでも ここで描いて 広げて送る。メモリと時間のため)
MAX_RENDER_DPI = 600

# DEVMODEW の中の位置(バイト。UNICODE 版)
_DM_SIZE = 68
_DM_DRIVER_EXTRA = 70
_DM_FIELDS = 72
_DM_ORIENTATION = 76
_DM_PAPER_SIZE = 78
_DM_PAPER_LENGTH = 80
_DM_PAPER_WIDTH = 82
_DM_PRINT_QUALITY = 90
_DM_MEDIA_TYPE = 196
_DM_MIN_SIZE = 200   # dmMediaType まで 読めること

DM_ORIENTATION = 0x1
DM_PAPERSIZE = 0x2
DMORIENT_PORTRAIT = 1
DMPAPER_JAPANESE_POSTCARD = 43
DM_OUT_BUFFER = 2
DM_IN_BUFFER = 8

# GetDeviceCaps
HORZRES, VERTRES = 8, 10
LOGPIXELSX, LOGPIXELSY = 88, 90
PHYSICALWIDTH, PHYSICALHEIGHT = 110, 111
PHYSICALOFFSETX, PHYSICALOFFSETY = 112, 113

# DeviceCapabilities
DC_PAPERS = 2
DC_MEDIATYPENAMES = 34
DC_MEDIATYPES = 35

DIB_RGB_COLORS = 0
SRCCOPY = 0x00CC0020

INFO_CACHE_SECONDS = 60   # 開発者メニューは 2秒ごとに 状態を読むので、プリンターへの問い合わせは ためておく

# 用紙(はがき)の大きさの 許す差(mm)。ドライバーの 丸めで 0.01mm ほど ずれる
PAPER_MM = calib.PAPER_MM
PAPER_TOLERANCE_MM = 1.0


# ---------------------------------------------------------------- 計算(テストする)

def mm_to_px(mm: float, dpi: float) -> int:
    return round(mm / MM_PER_INCH * dpi)


def placement(page_pt: tuple[float, float], dpi: tuple[float, float],
              phys_offset_px: tuple[int, int], offset_mm: tuple[float, float],
              correction: calib.Correction = calib.IDENTITY) -> tuple[int, int, int, int]:
    """ページを 紙の左上の角に 実寸で置くときの (x, y, 幅, 高さ)(プリンターの座標。刷れる範囲の左上が 0)。

    page_pt:ページの大きさ(pt)/ dpi:プリンターの解像度 / phys_offset_px:刷れないふち(左・上。プリンターの画素)/
    offset_mm:位置合わせの補正(紙の上で 右・下へ。.env の PRINT_OFFSET_*)/
    correction:測った 倍率と ずれ(print_calibration)。紙の上で ページの左上が offset_mm に・実寸に 出るよう、逆に 置く
    """
    w = round(page_pt[0] / PT_PER_INCH * dpi[0] / correction.scale[0])
    h = round(page_pt[1] / PT_PER_INCH * dpi[1] / correction.scale[1])
    x = -phys_offset_px[0] + mm_to_px(correction.to_draw(offset_mm[0], 0), dpi[0])
    y = -phys_offset_px[1] + mm_to_px(correction.to_draw(offset_mm[1], 1), dpi[1])
    return x, y, w, h


def visible_part(box: tuple[int, int, int, int], area: tuple[int, int],
                 image_size: tuple[int, int]) -> tuple[tuple[int, int, int, int], tuple[int, int, int, int]] | None:
    """box(置く所)のうち 刷れる範囲 (0, 0)〜area に 入る所:(置く所, 絵の中の所)。どちらも (x, y, 幅, 高さ)。
    入らなければ None。絵が box と 同じ大きさなら 1画素 = 1画素(ドライバーに 拡大縮小させない)。"""
    x, y, w, h = box
    iw, ih = image_size
    x0, y0 = max(x, 0), max(y, 0)
    x1, y1 = min(x + w, area[0]), min(y + h, area[1])
    if x1 <= x0 or y1 <= y0 or w <= 0 or h <= 0:
        return None
    sx0, sx1 = round((x0 - x) * iw / w), round((x1 - x) * iw / w)
    sy0, sy1 = round((y0 - y) * ih / h), round((y1 - y) * ih / h)
    return (x0, y0, x1 - x0, y1 - y0), (sx0, sy0, sx1 - sx0, sy1 - sy0)


def geometry_problems(geo: dict[str, Any]) -> list[str]:
    """紙の大きさ・刷れないふちから 分かる「実寸に ならない」設定(どの プリンターでも 調べられる)。"""
    problems = []
    w, h = geo.get("paper_mm") or (0, 0)
    if abs(w - PAPER_MM[0]) > PAPER_TOLERANCE_MM or abs(h - PAPER_MM[1]) > PAPER_TOLERANCE_MM:
        problems.append(f"用紙サイズが はがき(100×148mm)では ありません(いまは {w:g}×{h:g}mm)")
    m = geo.get("margins_mm") or {}
    if m and m.get("left", 1) <= 0 and m.get("top", 1) <= 0:
        problems.append("フチなし に なっています(フチあり に)")
    return problems


def _local(name: str | None) -> str:
    return (name or "").split(":", 1)[-1]


def ticket_features(xml: str) -> dict[str, dict[str, Any]]:
    """PrintTicket の いちばん上の Feature:{名前: {"option": 選んだ値, "props": {名前: 値}}}(名前は 前置きを外す)。"""
    root = ET.fromstring(xml)
    features: dict[str, dict[str, Any]] = {}
    for el in root:
        if not el.tag.endswith("}Feature"):
            continue
        opt = el.find("{*}Option")
        props = {}
        if opt is not None:
            for sp in opt.findall("{*}ScoredProperty"):
                value = sp.find("{*}Value")
                props[_local(sp.get("name"))] = value.text if value is not None else None
        features[_local(el.get("name"))] = {"option": _local(opt.get("name")) if opt is not None else "", "props": props}
    return features


def problems_from_ticket(xml: str) -> list[str]:
    """PrintTicket から 分かる「実寸に ならない」設定(Canon の「用紙に合わせる」・拡大/縮小・フチなし・割り付け・ポスター)。"""
    f = ticket_features(xml)
    problems = []
    if (f.get("PageBorderless", {}).get("option") or "None") != "None":
        problems.append("フチなし に なっています(フチあり に)")
    if (f.get("PageScaling", {}).get("option") or "None") != "None":
        problems.append("拡大/縮小 が 入っています(等倍 に)")

    def size(name: str) -> tuple[int, int] | None:
        props = f.get(name, {}).get("props", {})
        try:
            return int(props["MediaSizeWidth"]), int(props["MediaSizeHeight"])
        except (KeyError, TypeError, ValueError):
            return None

    page, out = size("PageMediaSize"), size("PageOutputMediaSize")   # 出力用紙サイズは Canon の 独自の項目
    if page and out and (abs(page[0] - out[0]) > 500 or abs(page[1] - out[1]) > 500):   # 単位は 1/1000 mm
        problems.append(f"出力用紙サイズ({out[0] / 1000:g}×{out[1] / 1000:g}mm)が 用紙サイズと ちがいます(用紙に合わせて 拡大縮小される)")
    for name in ("JobNUpAllDocumentsContiguously", "DocumentNUp"):
        pages = f.get(name, {}).get("props", {}).get("PagesPerSheet")
        if pages not in (None, "1"):
            problems.append("割り付け印刷 に なっています")
            break
    if f.get("PagePoster", {}).get("props", {}).get("SheetsPerPage") not in (None, "1"):
        problems.append("ポスター印刷 に なっています")
    return problems


def render_scale(dpi: float) -> float:
    """PDF を 絵にするときの倍率(1pt = 1/72インチ)。"""
    return min(dpi, MAX_RENDER_DPI) / PT_PER_INCH


def devmode_summary(devmode: bytes, media_names: dict[int, str] | None = None) -> dict[str, Any]:
    """DEVMODE から 開発者メニューに出す値を読む。"""
    if len(devmode) < _DM_MIN_SIZE:
        return {}

    def short(at: int) -> int:
        return int.from_bytes(devmode[at:at + 2], "little", signed=True)

    media = int.from_bytes(devmode[_DM_MEDIA_TYPE:_DM_MEDIA_TYPE + 4], "little")
    return {
        "device": devmode[:64].decode("utf-16-le", "ignore").split("\0", 1)[0],
        "paper_size": short(_DM_PAPER_SIZE),
        "orientation": "縦" if short(_DM_ORIENTATION) == DMORIENT_PORTRAIT else "横",
        "print_quality": short(_DM_PRINT_QUALITY),
        "media_type": media,
        "media_name": (media_names or {}).get(media, ""),
    }


def set_short(devmode: bytearray, at: int, value: int) -> None:
    devmode[at:at + 2] = int(value).to_bytes(2, "little", signed=True)


def force_postcard(devmode: bytearray, supported_papers: list[int]) -> None:
    """覚えた設定がないとき:用紙サイズを はがき・縦 にする(ドライバーが はがきを知っているときだけ)。"""
    fields = int.from_bytes(devmode[_DM_FIELDS:_DM_FIELDS + 4], "little")
    set_short(devmode, _DM_ORIENTATION, DMORIENT_PORTRAIT)
    fields |= DM_ORIENTATION
    if DMPAPER_JAPANESE_POSTCARD in supported_papers:
        set_short(devmode, _DM_PAPER_SIZE, DMPAPER_JAPANESE_POSTCARD)
        fields |= DM_PAPERSIZE
    devmode[_DM_FIELDS:_DM_FIELDS + 4] = fields.to_bytes(4, "little")


# ---------------------------------------------------------------- 覚えた設定(ファイル)

def devmode_path(side: str) -> Path:
    return config.OUTPUTS_DIR / f"print-devmode-{side}.json"


def save_devmode(side: str, printer: str, devmode: bytes) -> dict[str, Any]:
    if side not in SIDES:
        raise ValueError(side)
    record = {
        "side": side, "printer": printer, "saved_at": datetime.now().isoformat(timespec="seconds"),
        "devmode": base64.b64encode(devmode).decode("ascii"),
    }
    config.OUTPUTS_DIR.mkdir(parents=True, exist_ok=True)
    devmode_path(side).write_text(json.dumps(record, ensure_ascii=False, indent=2), encoding="utf-8")
    return record


def load_devmode(side: str, printer: str) -> bytes | None:
    """覚えた設定(同じプリンターのものだけ)。なければ None。"""
    record = read_devmode_record(side)
    if not record:
        return None
    if record.get("printer") != printer:
        logger.warning("%s用に覚えた設定は ほかのプリンター(%s)のものなので 使いません", SIDE_LABELS[side], record.get("printer"))
        return None
    try:
        data = base64.b64decode(record["devmode"])
    except (KeyError, ValueError):
        return None
    return data if len(data) >= _DM_MIN_SIZE else None


def read_devmode_record(side: str) -> dict[str, Any] | None:
    try:
        return json.loads(devmode_path(side).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def forget_devmode(side: str) -> None:
    devmode_path(side).unlink(missing_ok=True)
    _invalidate()


# ---------------------------------------------------------------- Windows の GDI

class _Win:
    """winspool・gdi32 の 関数(はじめて使うときに 読む。Windows でないときは RuntimeError)。"""

    _loaded: "_Win | None" = None

    @classmethod
    def get(cls) -> "_Win":
        if cls._loaded is None:
            if sys.platform != "win32":
                raise RuntimeError("この刷り方は Windows だけで 使えます")
            cls._loaded = cls()
        return cls._loaded

    def __init__(self) -> None:
        ws = ctypes.WinDLL("winspool.drv", use_last_error=True)
        gdi = ctypes.WinDLL("gdi32", use_last_error=True)
        h = wintypes.HANDLE
        ws.OpenPrinterW.argtypes = [wintypes.LPCWSTR, ctypes.POINTER(h), ctypes.c_void_p]
        ws.OpenPrinterW.restype = wintypes.BOOL
        ws.ClosePrinter.argtypes = [h]
        ws.DocumentPropertiesW.argtypes = [wintypes.HWND, h, wintypes.LPCWSTR, ctypes.c_void_p, ctypes.c_void_p, wintypes.DWORD]
        ws.DocumentPropertiesW.restype = wintypes.LONG
        ws.GetPrinterW.argtypes = [h, wintypes.DWORD, ctypes.c_void_p, wintypes.DWORD, ctypes.POINTER(wintypes.DWORD)]
        ws.GetPrinterW.restype = wintypes.BOOL
        ws.GetDefaultPrinterW.argtypes = [wintypes.LPWSTR, ctypes.POINTER(wintypes.DWORD)]
        ws.GetDefaultPrinterW.restype = wintypes.BOOL
        ws.DeviceCapabilitiesW.argtypes = [wintypes.LPCWSTR, wintypes.LPCWSTR, wintypes.WORD, ctypes.c_void_p, ctypes.c_void_p]
        ws.DeviceCapabilitiesW.restype = ctypes.c_int
        gdi.CreateDCW.argtypes = [wintypes.LPCWSTR, wintypes.LPCWSTR, wintypes.LPCWSTR, ctypes.c_void_p]
        gdi.CreateDCW.restype = wintypes.HDC
        gdi.DeleteDC.argtypes = [wintypes.HDC]
        gdi.GetDeviceCaps.argtypes = [wintypes.HDC, ctypes.c_int]
        gdi.GetDeviceCaps.restype = ctypes.c_int
        gdi.StartDocW.argtypes = [wintypes.HDC, ctypes.c_void_p]
        gdi.StartDocW.restype = ctypes.c_int
        gdi.StartPage.argtypes = [wintypes.HDC]
        gdi.EndPage.argtypes = [wintypes.HDC]
        gdi.EndDoc.argtypes = [wintypes.HDC]
        gdi.AbortDoc.argtypes = [wintypes.HDC]
        gdi.StretchDIBits.argtypes = [wintypes.HDC] + [ctypes.c_int] * 8 + [ctypes.c_void_p, ctypes.c_void_p, wintypes.UINT, wintypes.DWORD]
        gdi.StretchDIBits.restype = ctypes.c_int
        self.ws, self.gdi = ws, gdi


class _DocInfo(ctypes.Structure):
    _fields_ = [("cbSize", ctypes.c_int), ("lpszDocName", wintypes.LPCWSTR), ("lpszOutput", wintypes.LPCWSTR),
                ("lpszDatatype", wintypes.LPCWSTR), ("fwType", wintypes.DWORD)]


class _BitmapInfoHeader(ctypes.Structure):
    _fields_ = [("biSize", wintypes.DWORD), ("biWidth", wintypes.LONG), ("biHeight", wintypes.LONG),
                ("biPlanes", wintypes.WORD), ("biBitCount", wintypes.WORD), ("biCompression", wintypes.DWORD),
                ("biSizeImage", wintypes.DWORD), ("biXPelsPerMeter", wintypes.LONG), ("biYPelsPerMeter", wintypes.LONG),
                ("biClrUsed", wintypes.DWORD), ("biClrImportant", wintypes.DWORD)]


def default_printer() -> str:
    win = _Win.get()
    size = wintypes.DWORD(0)
    win.ws.GetDefaultPrinterW(None, ctypes.byref(size))
    if not size.value:
        raise RuntimeError("既定のプリンターが ありません")
    buf = ctypes.create_unicode_buffer(size.value)
    if not win.ws.GetDefaultPrinterW(buf, ctypes.byref(size)):
        raise RuntimeError("既定のプリンターを 読めませんでした")
    return buf.value


def resolve_printer(name: str = "") -> str:
    return name or default_printer()


class _PrinterInfo2(ctypes.Structure):
    # Winspool.h の PRINTER_INFO_2。先頭の文字列と構造体はすべてポインター。
    _fields_ = [("pointers", ctypes.c_void_p * 13), ("attributes", wintypes.DWORD),
                ("priority_and_times", wintypes.DWORD * 4), ("status", wintypes.DWORD),
                ("jobs", wintypes.DWORD), ("average_ppm", wintypes.DWORD)]


def spool_state(name: str) -> tuple[int, int, int]:
    with _Printer(name) as printer:
        get = printer.win.ws.GetPrinterW
        size = wintypes.DWORD()
        get(printer.handle, 2, None, 0, ctypes.byref(size))
        if size.value >= ctypes.sizeof(_PrinterInfo2):
            data = ctypes.create_string_buffer(size.value)
            if get(printer.handle, 2, data, size.value, ctypes.byref(size)):
                info = _PrinterInfo2.from_buffer(data)
                return info.attributes, info.status, info.jobs
    raise RuntimeError("Windowsの印刷状態を確認できません。")


def check_ready(name: str, *, require_empty: bool = False):
    attributes, status, jobs = spool_state(name)
    if require_empty and jobs:
        raise RuntimeError(f"Windowsに印刷待ちが{jobs}件あります。先に印刷キューを確認してください。")
    if attributes & 0x400 or status & 0x80:  # WORK_OFFLINE / OFFLINE
        raise RuntimeError("プリンターがオフラインです。")
    if status & (0x8 | 0x10 | 0x20 | 0x40 | 0x800):
        raise RuntimeError("紙切れ・紙詰まりなど、用紙の状態を確認してください。")
    # 一時停止・エラー・削除中・利用不可・トナー切れ・要介入・メモリ不足・カバー開放
    if status & (0x1 | 0x2 | 0x4 | 0x1000 | 0x40000 | 0x100000 | 0x200000 | 0x400000):
        raise RuntimeError("プリンターが停止中かエラーです。Windowsの印刷状態を確認してください。")


class _Printer:
    def __init__(self, name: str) -> None:
        self.win = _Win.get()
        self.name = name
        self.handle = wintypes.HANDLE()
        if not self.win.ws.OpenPrinterW(name, ctypes.byref(self.handle), None):
            raise RuntimeError(f"プリンター「{name}」を 開けませんでした")

    def __enter__(self) -> "_Printer":
        return self

    def __exit__(self, *exc: Any) -> None:
        self.win.ws.ClosePrinter(self.handle)

    def _devmode_size(self) -> int:
        size = self.win.ws.DocumentPropertiesW(None, self.handle, self.name, None, None, 0)
        if size <= 0:
            raise RuntimeError("プリンターの設定を 読めませんでした")
        return size

    def user_default(self) -> bytes:
        """いまの「印刷設定」の既定(ユーザーごと → プリンターの順に 探す)を、ドライバーに 確かめさせた形で。"""
        raw = self._get_printer_devmode(9) or self._get_printer_devmode(2)
        return self.validated(raw)

    def validated(self, devmode: bytes | None) -> bytes:
        """ドライバーに 通して 正しい形にした DEVMODE(None なら ドライバーの既定)。"""
        out = ctypes.create_string_buffer(self._devmode_size())
        source = ctypes.create_string_buffer(bytes(devmode), len(devmode)) if devmode else None
        mode = DM_OUT_BUFFER | (DM_IN_BUFFER if source is not None else 0)
        if self.win.ws.DocumentPropertiesW(None, self.handle, self.name, out, source, mode) < 0:
            raise RuntimeError("プリンターの設定を 読めませんでした")
        size = int.from_bytes(out.raw[_DM_SIZE:_DM_SIZE + 2], "little") + int.from_bytes(out.raw[_DM_DRIVER_EXTRA:_DM_DRIVER_EXTRA + 2], "little")
        return out.raw[:size]

    def _get_printer_devmode(self, level: int) -> bytes | None:
        need = wintypes.DWORD(0)
        self.win.ws.GetPrinterW(self.handle, level, None, 0, ctypes.byref(need))
        if not need.value:
            return None
        buf = ctypes.create_string_buffer(need.value)
        if not self.win.ws.GetPrinterW(self.handle, level, buf, need.value, ctypes.byref(need)):
            return None
        index = 0 if level == 9 else 7   # PRINTER_INFO_9 は pDevMode だけ・PRINTER_INFO_2 は 8つ目
        pointer = ctypes.cast(buf, ctypes.POINTER(ctypes.c_void_p))[index]
        if not pointer:
            return None
        head = ctypes.string_at(pointer, _DM_FIELDS)
        size = int.from_bytes(head[_DM_SIZE:_DM_SIZE + 2], "little") + int.from_bytes(head[_DM_DRIVER_EXTRA:_DM_DRIVER_EXTRA + 2], "little")
        return ctypes.string_at(pointer, size) if size >= _DM_MIN_SIZE else None


def _papers(name: str) -> list[int]:
    win = _Win.get()
    count = win.ws.DeviceCapabilitiesW(name, None, DC_PAPERS, None, None)
    if count <= 0:
        return []
    buf = (wintypes.WORD * count)()
    win.ws.DeviceCapabilitiesW(name, None, DC_PAPERS, buf, None)
    return list(buf)


def media_names(name: str) -> dict[int, str]:
    """用紙の種類の 番号 → 名前(ドライバーが 答えれば)。"""
    try:
        win = _Win.get()
        count = win.ws.DeviceCapabilitiesW(name, None, DC_MEDIATYPES, None, None)
        if count <= 0:
            return {}
        ids = (wintypes.DWORD * count)()
        names = ctypes.create_unicode_buffer(64 * count)
        win.ws.DeviceCapabilitiesW(name, None, DC_MEDIATYPES, ids, None)
        if win.ws.DeviceCapabilitiesW(name, None, DC_MEDIATYPENAMES, names, None) != count:
            return {}
        raw = ctypes.wstring_at(ctypes.addressof(names), 64 * count)
        return {ids[i]: raw[i * 64:(i + 1) * 64].split("\0", 1)[0] for i in range(count)}
    except Exception:   # 名前は 見るだけなので 読めなくてよい
        return {}


class _PtApi:
    """PrintTicket の API(prntvpt.dll)。DEVMODE を XML にして ドライバー独自の 設定(出力用紙サイズ など)まで 読む。"""

    _loaded: "_PtApi | None" = None

    @classmethod
    def get(cls) -> "_PtApi":
        if cls._loaded is None:
            if sys.platform != "win32":
                raise RuntimeError("Windows だけ")
            cls._loaded = cls()
        return cls._loaded

    def __init__(self) -> None:
        pt = ctypes.WinDLL("prntvpt.dll")
        ole = ctypes.WinDLL("ole32.dll")
        k32 = ctypes.WinDLL("kernel32.dll")
        h = wintypes.HANDLE
        pt.PTOpenProvider.argtypes = [wintypes.LPCWSTR, wintypes.DWORD, ctypes.POINTER(h)]
        pt.PTOpenProvider.restype = ctypes.c_long
        pt.PTConvertDevModeToPrintTicket.argtypes = [h, wintypes.ULONG, ctypes.c_void_p, ctypes.c_int, ctypes.c_void_p]
        pt.PTConvertDevModeToPrintTicket.restype = ctypes.c_long
        pt.PTCloseProvider.argtypes = [h]
        pt.PTCloseProvider.restype = ctypes.c_long
        ole.CoInitializeEx.argtypes = [ctypes.c_void_p, wintypes.DWORD]
        ole.CoInitializeEx.restype = ctypes.c_long
        ole.CoUninitialize.argtypes = []
        ole.CreateStreamOnHGlobal.argtypes = [ctypes.c_void_p, wintypes.BOOL, ctypes.POINTER(ctypes.c_void_p)]
        ole.CreateStreamOnHGlobal.restype = ctypes.c_long
        ole.GetHGlobalFromStream.argtypes = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_void_p)]
        ole.GetHGlobalFromStream.restype = ctypes.c_long
        k32.GlobalLock.argtypes = [ctypes.c_void_p]
        k32.GlobalLock.restype = ctypes.c_void_p
        k32.GlobalUnlock.argtypes = [ctypes.c_void_p]
        self.pt, self.ole, self.k32 = pt, ole, k32


_PT_JOB_SCOPE = 2          # kPTJobScope(ページ・文書・仕事の 設定 すべて)
_STREAM_SEEK_CUR = 1
_STREAM_RELEASE = ctypes.WINFUNCTYPE(ctypes.c_ulong, ctypes.c_void_p)
_STREAM_SEEK = ctypes.WINFUNCTYPE(ctypes.c_long, ctypes.c_void_p, ctypes.c_longlong, ctypes.c_ulong, ctypes.POINTER(ctypes.c_ulonglong))


def devmode_to_ticket(printer: str, devmode: bytes) -> str | None:
    """DEVMODE を PrintTicket の XML に(読めなければ None。調べるだけで 刷らない)。"""
    try:
        api = _PtApi.get()
    except (OSError, RuntimeError):
        return None
    co = api.ole.CoInitializeEx(None, 0)   # COINIT_MULTITHREADED。ほかの形で 始まっていれば そのまま使う
    provider = wintypes.HANDLE()
    stream = ctypes.c_void_p()
    try:
        if api.pt.PTOpenProvider(printer, 1, ctypes.byref(provider)) < 0:
            return None
        try:
            if api.ole.CreateStreamOnHGlobal(None, True, ctypes.byref(stream)) < 0:
                return None
            buf = ctypes.create_string_buffer(bytes(devmode), len(devmode))
            if api.pt.PTConvertDevModeToPrintTicket(provider, len(devmode), buf, _PT_JOB_SCOPE, stream) < 0:
                return None
            vtbl = ctypes.cast(stream, ctypes.POINTER(ctypes.POINTER(ctypes.c_void_p)))[0]
            size = ctypes.c_ulonglong(0)
            if _STREAM_SEEK(vtbl[5])(stream, 0, _STREAM_SEEK_CUR, ctypes.byref(size)) < 0:   # 書いた長さ
                return None
            hglobal = ctypes.c_void_p()
            if api.ole.GetHGlobalFromStream(stream, ctypes.byref(hglobal)) < 0:
                return None
            pointer = api.k32.GlobalLock(hglobal)
            try:
                data = ctypes.string_at(pointer, size.value)
            finally:
                api.k32.GlobalUnlock(hglobal)
            return data.decode("utf-8", "replace")
        finally:
            if stream:
                _STREAM_RELEASE(ctypes.cast(stream, ctypes.POINTER(ctypes.POINTER(ctypes.c_void_p)))[0][2])(stream)
            api.pt.PTCloseProvider(provider)
    except OSError as e:
        logger.debug("PrintTicket を 読めませんでした(%s): %s", printer, e)
        return None
    finally:
        if co in (0, 1):   # S_OK / S_FALSE のときだけ 閉じる
            api.ole.CoUninitialize()


def ticket_problems(printer: str, devmode: bytes) -> list[str]:
    """ドライバーの 設定から 分かる「実寸に ならない」設定(読めない ドライバーは 調べない = 空)。"""
    xml = devmode_to_ticket(printer, devmode)
    if not xml:
        return []
    try:
        return problems_from_ticket(xml)
    except ET.ParseError as e:
        logger.debug("PrintTicket を 読めませんでした(%s): %s", printer, e)
        return []


def devmode_for(side: str, printer: str) -> tuple[bytes, str]:
    """刷るときの DEVMODE と その出どころ(remembered / default)。"""
    with _Printer(printer) as p:
        stored = load_devmode(side, printer)
        if stored:
            return p.validated(stored), "remembered"
        devmode = bytearray(p.user_default())
    force_postcard(devmode, _papers(printer))
    with _Printer(printer) as p:
        return p.validated(bytes(devmode)), "default"


class _DC:
    def __init__(self, printer: str, devmode: bytes) -> None:
        self.win = _Win.get()
        self._devmode = ctypes.create_string_buffer(devmode, len(devmode))
        self.hdc = self.win.gdi.CreateDCW("WINSPOOL", printer, None, self._devmode)
        if not self.hdc:
            raise RuntimeError(f"プリンター「{printer}」に 描けませんでした(CreateDC)")

    def __enter__(self) -> "_DC":
        return self

    def __exit__(self, *exc: Any) -> None:
        self.win.gdi.DeleteDC(self.hdc)

    def cap(self, index: int) -> int:
        return self.win.gdi.GetDeviceCaps(self.hdc, index)

    def geometry(self) -> dict[str, Any]:
        dpi = (self.cap(LOGPIXELSX), self.cap(LOGPIXELSY))
        phys = (self.cap(PHYSICALOFFSETX), self.cap(PHYSICALOFFSETY))
        size = (self.cap(PHYSICALWIDTH), self.cap(PHYSICALHEIGHT))
        printable = (self.cap(HORZRES), self.cap(VERTRES))

        def mm(px: int, d: int) -> float:
            return round(px / d * MM_PER_INCH, 2) if d else 0.0

        return {
            "dpi": dpi, "phys_offset_px": phys, "printable_px": printable,
            "paper_mm": [mm(size[0], dpi[0]), mm(size[1], dpi[1])],
            "margins_mm": {   # 刷れないふち
                "left": mm(phys[0], dpi[0]), "top": mm(phys[1], dpi[1]),
                "right": mm(size[0] - phys[0] - printable[0], dpi[0]),
                "bottom": mm(size[1] - phys[1] - printable[1], dpi[1]),
            },
        }


def render_pdf(pdf: Path, dpi: float) -> tuple[Any, tuple[float, float]]:
    """PDF の1ページ目を 絵(PIL の RGB)にする。戻りは (絵, ページの大きさ pt)。"""
    import pypdfium2 as pdfium   # 会場の PC にも 入れる(requirements.txt)

    doc = pdfium.PdfDocument(str(pdf))
    try:
        page = doc[0]
        size = page.get_size()
        image = page.render(scale=render_scale(dpi)).to_pil().convert("RGB")
        page.close()
    finally:
        doc.close()
    return image, (float(size[0]), float(size[1]))


def _draw(dc: _DC, image: Any, box: tuple[int, int, int, int]) -> None:
    stride = (image.width * 3 + 3) & ~3   # 1行は 4バイトの倍数
    bits = image.tobytes("raw", "BGR", stride, 1)
    header = _BitmapInfoHeader(biSize=ctypes.sizeof(_BitmapInfoHeader), biWidth=image.width, biHeight=-image.height,
                               biPlanes=1, biBitCount=24, biCompression=0)
    x, y, w, h = box
    done = dc.win.gdi.StretchDIBits(dc.hdc, x, y, w, h, 0, 0, image.width, image.height,
                                    bits, ctypes.byref(header), DIB_RGB_COLORS, SRCCOPY)
    if done <= 0:
        raise RuntimeError("プリンターへ 絵を送れませんでした(StretchDIBits)")


def load_page(path: Path, dpi: float) -> tuple[Any, tuple[float, float]]:
    """刷る1ページを 絵(PIL の RGB)に。PDF は 1ページ目を dpi で、PNG(ものさし)は そのまま(大きさは 中の dpi から)。
    戻りは (絵, ページの大きさ pt)。"""
    if path.suffix.lower() == ".pdf":
        return render_pdf(path, dpi)
    with Image.open(path) as src:
        image = src.convert("RGB")
        file_dpi = src.info.get("dpi") or (calib.SHEET_DPI, calib.SHEET_DPI)
    return image, (image.width / float(file_dpi[0]) * PT_PER_INCH, image.height / float(file_dpi[1]) * PT_PER_INCH)


def settings_problems(printer: str, devmode: bytes, geo: dict[str, Any]) -> list[str]:
    """実寸に ならない 設定(紙の大きさ・ふち と ドライバーの設定から。同じ文は 1回だけ)。"""
    problems: list[str] = []
    for text in geometry_problems(geo) + ticket_problems(printer, devmode):
        if text not in problems:
            problems.append(text)
    return problems


def print_pdf(pdf: Path, side: str = "front", copies: int = 1,
              offset_mm: tuple[float, float] = (0.0, 0.0), printer: str = "",
              calibrate: bool = True, before_send: Callable[[], None] | None = None) -> dict[str, Any]:
    """PDF の1ページ目(か ものさしの PNG)を 紙の左上の角を基準に 実寸で copies 枚 刷る。できなかったら RuntimeError。

    calibrate:面ごとに 測った 大きさと位置の補正を 使う(ものさしを 刷るときは False = 補正なし)。
    実寸に ならない 設定(フチなし・拡大縮小 など)なら 刷らずに RuntimeError。
    """
    if side not in SIDES:
        raise ValueError(side)
    name = resolve_printer(printer)
    devmode, source = devmode_for(side, name)
    correction = calib.load(side, name) if calibrate else None
    with _DC(name, devmode) as dc:
        geo = dc.geometry()
        problems = settings_problems(name, devmode, geo)
        if problems:
            raise RuntimeError(f"{SIDE_LABELS[side]}の 用紙の設定が 実寸に なっていません:" + "・".join(problems) +
                               "(「印刷設定」を 直して 開発者メニューの「用紙設定」で 覚え直す)")
        dpi = geo["dpi"]
        image, page_pt = load_page(pdf, max(dpi))
        box = placement(page_pt, dpi, geo["phys_offset_px"], offset_mm, correction or calib.IDENTITY)
        if max(dpi) <= MAX_RENDER_DPI and image.size != (box[2], box[3]):
            # 補正の倍率は ここで 絵を 作り直して 入れる(ドライバーに 拡大縮小させない)
            image = image.resize((box[2], box[3]), Image.Resampling.LANCZOS)
        part = visible_part(box, geo["printable_px"], image.size)
        if part is None:
            raise RuntimeError("刷れる範囲に 何も 入りません(位置の補正が 大きすぎます)")
        dest, src = part
        piece = image.crop((src[0], src[1], src[0] + src[2], src[1] + src[3]))
        doc = _DocInfo(cbSize=ctypes.sizeof(_DocInfo), lpszDocName=f"monjan {pdf.name}")
        if before_send:
            before_send()
        if dc.win.gdi.StartDocW(dc.hdc, ctypes.byref(doc)) <= 0:
            raise RuntimeError("印刷を 始められませんでした(StartDoc)")
        try:
            for _ in range(max(1, copies)):
                if dc.win.gdi.StartPage(dc.hdc) <= 0:
                    raise RuntimeError("ページを 始められませんでした(StartPage)")
                _draw(dc, piece, dest)
                if dc.win.gdi.EndPage(dc.hdc) <= 0:
                    raise RuntimeError("ページを 送れませんでした(EndPage)")
        except Exception:
            dc.win.gdi.AbortDoc(dc.hdc)
            raise
        if dc.win.gdi.EndDoc(dc.hdc) <= 0:
            raise RuntimeError("送信の完了を確認できません。Windowsの印刷待ちを確認してください。")
    scale = list(correction.scale) if correction else [1.0, 1.0]
    logger.info("GDI で刷りました:%s(%s・%s の設定・%d枚・置き場所 %s → 送った所 %s・補正 %s・ふち %s)",
                pdf.name, SIDE_LABELS[side], source, copies, box, dest,
                f"倍率 {scale[0]:.4f}×{scale[1]:.4f}" if correction else "なし", geo["margins_mm"])
    _invalidate()
    return {"printer": name, "source": source, "box": box, "drawn": dest, "calibrated": correction is not None,
            "scale": scale, **geo}


def remember_devmode(side: str, printer: str = "") -> dict[str, Any]:
    """いまの「印刷設定」の既定を side(表 / うら)用に 覚える。実寸に ならない設定なら problems に 理由(覚えは する)。"""
    if side not in SIDES:
        raise ValueError(side)
    name = resolve_printer(printer)
    with _Printer(name) as p:
        devmode = p.user_default()
    save_devmode(side, name, devmode)
    _invalidate()
    with _Printer(name) as p:
        checked = p.validated(devmode)
    with _DC(name, checked) as dc:
        problems = settings_problems(name, checked, dc.geometry())
    return {"side": side, "printer": name, "problems": problems, **devmode_summary(devmode, media_names(name))}


# ---------------------------------------------------------------- 開発者メニューに出す

_cache: dict[str, Any] = {}
_cache_lock = threading.Lock()


def forget_setup_cache() -> None:
    """ためておいた プリンターの情報を 捨てる(スタッフ画面の「再確認」。次の setup_info で 問い合わせ直す)。"""
    _invalidate()


def _invalidate() -> None:
    with _cache_lock:
        _cache.clear()


def setup_info(printer: str = "") -> dict[str, Any]:
    """プリンターの名前・刷れないふち・表とうらで使う設定(INFO_CACHE_SECONDS ためておく)。"""
    with _cache_lock:
        if _cache.get("key") == printer and time.monotonic() - _cache.get("at", 0) < INFO_CACHE_SECONDS:
            return _cache["info"]
    info: dict[str, Any] = {"ok": True, "sides": {}}
    try:
        name = resolve_printer(printer)
        info["printer"] = name
        names = media_names(name)
        for side in SIDES:
            record = read_devmode_record(side) or {}
            devmode, source = devmode_for(side, name)
            entry = {"source": source, "saved_at": record.get("saved_at", ""), **devmode_summary(devmode, names)}
            if record and record.get("printer") != name:
                entry["warning"] = f"覚えた設定は ほかのプリンター({record.get('printer')})のもの"
            with _DC(name, devmode) as dc:
                geo = dc.geometry()
            entry["problems"] = settings_problems(name, devmode, geo)   # あれば 刷らずに 止める
            if side == "front":
                info["margins_mm"] = geo["margins_mm"]
                info["dpi"] = geo["dpi"]
                info["paper_mm"] = geo["paper_mm"]
            info["sides"][side] = entry
    except Exception as e:   # プリンターが ない・つながっていない
        info = {"ok": False, "error": str(e), "sides": {}}
    with _cache_lock:
        _cache.update(key=printer, at=time.monotonic(), info=info)
    return info
