"""モンじゃん風の QR(2026年12月10日。文化祭の フライヤー /flyer 用。依頼者と決めた:飾りは ほどほど・まんなかに 三すくみのマーク)。

ふつうの QR(routes/link.py の _qr_png)と 同じ URL を、SVG で 描く(刷っても ぼけない)。
- 誤り訂正は いちばん強い H(約30% 欠けても 読める)。まんなかを マークの分だけ 空ける(全体の 約5%)
- 点は 紺の 角の丸い四角・地は クリーム。角の3つの目は 角を 少し丸めた 紺の輪 + 紺の芯、輪の外に 金の細い線
- 目・位置合わせの小さな四角・タイミングの列は 空けない(読み取りに 要る)
読み取りの 確かめ(2026年12月10日。読み取り器 zxing と OpenCV で、小さく・ぼかし・暗く・回転・ななめ の 9とおり):
  点を 丸・目を 大きく 丸めた 形は zxing 9/9・OpenCV 0/9 だったので、いまの 形(zxing 9/9・OpenCV 6/9)にした。
  ふつうの QR は どちらも 9/9。目を 丸めるほど・点を 丸にするほど 読みにくくなる。
  当日の前に スマホ(iPhone・Android の 両方。遠く・ななめからも)で 読めるかを 確かめる。だめなら フライヤーを /flyer?qr=plain で ふつうの QR に
"""

from __future__ import annotations

import base64
import io
from functools import lru_cache
from pathlib import Path

import qrcode
from PIL import Image
from qrcode.util import pattern_position

NAVY = "#142a5e"       # 点・目(タイトルの札の いちばん深い紺。flyer.css の --navy-deep)
GOLD = "#F2C14E"       # 目の まわりの 線
CREAM = "#fff8e6"      # 地(flyer.css の --cream)
QUIET = 4              # まわりの 余白(マス。QR の きまり)
DOT_SIZE = 0.92        # 点の 1辺(マス。1 で となりと くっつく)
DOT_RX = 0.28          # 点の 角の丸み(マス。0.46 で ほぼ丸。丸いほど 読みにくい)
CENTER_RATIO = 0.25    # まんなかの マークの 直径(QR の 1辺に 対して)
MARK_PX = 192          # SVG に 埋める マークの 大きさ(px)


@lru_cache(maxsize=4)
def _mark_data_uri(mark_path: str) -> str:
    """マーク(PNG)を 小さくして data: URI に(<img> で 読む SVG は 外の ファイルを 読めないため)。"""
    with Image.open(mark_path) as im:
        im = im.convert("RGBA")
        im.thumbnail((MARK_PX, MARK_PX), Image.LANCZOS)
        buf = io.BytesIO()
        im.save(buf, format="PNG", optimize=True)
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode("ascii")


def _protected(n: int, version: int) -> set[tuple[int, int]]:
    """空けては いけない マス:目(+ まわりの 白)・位置合わせの 四角・タイミングの 列。"""
    keep: set[tuple[int, int]] = set()
    for (r0, c0) in ((0, 0), (0, n - 7), (n - 7, 0)):
        for r in range(r0 - 1, r0 + 8):
            for c in range(c0 - 1, c0 + 8):
                keep.add((r, c))
    centers = pattern_position(version)
    for r in centers:
        for c in centers:
            for dr in range(-2, 3):
                for dc in range(-2, 3):
                    keep.add((r + dr, c + dc))
    for i in range(n):
        keep.add((6, i))
        keep.add((i, 6))
    return keep


def _finder(x: int, y: int) -> str:
    """角の 目(7×7)。紺の輪(太さ1)+ 白 + 紺の芯(3×3)。輪の 外に 金の 細い線。角は 少しだけ 丸める(大きく丸めると 読みにくい)。"""
    return (
        f'<rect x="{x - 0.35}" y="{y - 0.35}" width="7.7" height="7.7" rx="1.2" fill="none" stroke="{GOLD}" stroke-width="0.5"/>'
        f'<rect x="{x + 0.5}" y="{y + 0.5}" width="6" height="6" rx="0.6" fill="none" stroke="{NAVY}" stroke-width="1"/>'
        f'<rect x="{x + 2}" y="{y + 2}" width="3" height="3" rx="0.3" fill="{NAVY}"/>'
    )


def styled_qr_svg(url: str, mark_path: Path | None = None) -> str:
    """URL の モンじゃん風 QR を SVG の 文字列で 返す。mark_path が なければ まんなかは 空けない。"""
    qr = qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_H, border=0)
    qr.add_data(url)
    qr.make(fit=True)
    matrix = qr.get_matrix()
    n = len(matrix)
    keep = _protected(n, qr.version)

    has_mark = mark_path is not None and mark_path.is_file()
    mid = (n - 1) / 2
    hole_r = (n * CENTER_RATIO) / 2 + 0.6   # マークの まわりに 少し すきま

    def in_hole(r: int, c: int) -> bool:
        return has_mark and (r, c) not in keep and (r - mid) ** 2 + (c - mid) ** 2 <= hole_r ** 2

    finder_cells = {(r, c) for (r0, c0) in ((0, 0), (0, n - 7), (n - 7, 0))
                    for r in range(r0, r0 + 7) for c in range(c0, c0 + 7)}
    pad = (1 - DOT_SIZE) / 2
    dots = []
    for r, row in enumerate(matrix):
        for c, on in enumerate(row):
            if on and (r, c) not in finder_cells and not in_hole(r, c):
                dots.append(f'<rect x="{c + pad:.2f}" y="{r + pad:.2f}" width="{DOT_SIZE}" height="{DOT_SIZE}" rx="{DOT_RX}"/>')

    size = n + QUIET * 2
    parts = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{-QUIET} {-QUIET} {size} {size}" width="{size * 10}" height="{size * 10}" shape-rendering="geometricPrecision">',
        f'<rect x="{-QUIET}" y="{-QUIET}" width="{size}" height="{size}" fill="{CREAM}"/>',
        f'<g fill="{NAVY}">{"".join(dots)}</g>',
        _finder(0, 0), _finder(n - 7, 0), _finder(0, n - 7),
    ]
    if has_mark:
        d = n * CENTER_RATIO
        cx = n / 2
        parts.append(f'<circle cx="{cx}" cy="{cx}" r="{d / 2 + 0.25}" fill="{CREAM}"/>')
        parts.append(
            f'<image href="{_mark_data_uri(str(mark_path))}" x="{cx - d / 2}" y="{cx - d / 2}" width="{d}" height="{d}"/>'
        )
    parts.append("</svg>")
    return "".join(parts)
