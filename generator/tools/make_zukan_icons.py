"""みんなのカードを 見る アプリの アイコン「モンじゃんずかん」を作る(2026年12月11日。依頼者が 3案から 選んだ)。API は使わない。

撮影アプリ「モンじゃんカメラ」(tools/make_shoot_icons.py。空色の地)と 対になる:
扇に 広げた カード3枚(両わきは ゲームと 同じ うら面 = 金の ふち・深緑の パネル・三すくみの マーク、
まんなかは「モ」の 絵の 表)、まんなかの カードの うしろから「モ」の 角が のぞく。地は これまでの 深緑。
(はじめは 角の 生えた 赤い アルバムに したが、四角に 丸い マークで カメラに 見えたので 同じ日に 扇の カードへ 替えた)
光の筋・草・星・金の枠は tools/make_phone_icons.py と 同じ。角は make_shoot_icons.extract_horns で 取り出す。

使い方(generator/ で):
    .\\.venv\\Scripts\\python.exe -m tools.make_zukan_icons outputs\\cardlogo_20261210_235124\\cardlogo_1.png
    (--preview <PNG> で 書きかえず 見本だけ)

static/phone/ の zukan-icon-512.png・zukan-icon-192.png・zukan-favicon-32.png(角は透明)・
zukan-apple-touch-icon.png(180。四角いまま)を 書く。会場の /gallery と 公開版(app/publish.py の SITE_ASSETS)が 使う。
"""

from __future__ import annotations

import argparse
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

from . import make_phone_icons as P
from . import make_shoot_icons as C

S = P.SIZE
INK, CREAM = P.INK, P.CREAM
PAPER = (255, 248, 226)
BROWN = (107, 68, 16)
GOLD = (242, 193, 78)
HORN_SCALE = 1.25
HORN_CENTERS = (398, 626)            # まんなかの カードの うしろから のぞく 角


def _gradient(size, top, bottom) -> Image.Image:
    g = Image.linear_gradient("L").resize(size)
    return Image.composite(Image.new("RGB", size, bottom), Image.new("RGB", size, top), g)


def card(mo: Image.Image | None, w: int, h: int) -> Image.Image:
    """カード1枚(クリームの シールの ふち・こげ茶・金の ふち)。mo が あれば 表(名前の 帯・「モ」の 絵の 窓・ハート・No. の 札)、
    None なら うら(深緑の パネル・三すくみの マーク・四すみの 金の 点。ゲームの カードの うらと 同じ 色)。"""
    pad = 34
    im = Image.new("RGBA", (w + pad * 2, h + pad * 2), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    x0, y0, x1, y1 = pad, pad, pad + w, pad + h
    r = 42
    d.rounded_rectangle((x0 - 30, y0 - 30, x1 + 30, y1 + 30), r + 30, fill=CREAM)
    d.rounded_rectangle((x0 - 16, y0 - 16, x1 + 16, y1 + 16), r + 16, fill=INK)
    mask = Image.new("L", im.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((x0, y0, x1, y1), r, fill=255)
    gold = Image.new("RGB", im.size)
    gold.paste(_gradient((w, h), (255, 236, 160), (201, 138, 27)), (x0, y0))
    im.paste(gold, (0, 0), mask)
    b = 26
    ix0, iy0, ix1, iy1 = x0 + b, y0 + b, x1 - b, y1 - b
    d.rounded_rectangle((ix0 - 5, iy0 - 5, ix1 + 5, iy1 + 5), r - b + 5, fill=BROWN)
    if mo is None:
        panel_mask = Image.new("L", im.size, 0)
        ImageDraw.Draw(panel_mask).rounded_rectangle((ix0, iy0, ix1, iy1), r - b, fill=255)
        rad = Image.radial_gradient("L").resize((ix1 - ix0, iy1 - iy0))
        panel = Image.new("RGB", im.size)
        panel.paste(Image.composite(Image.new("RGB", rad.size, (13, 34, 25)), Image.new("RGB", rad.size, (47, 107, 76)), rad),
                    (ix0, iy0))
        im.paste(panel, (0, 0), panel_mask)
        mw = round((ix1 - ix0) * 0.72)
        im.alpha_composite(Image.open(C.MARK).convert("RGBA").resize((mw, mw), Image.LANCZOS),
                           ((ix0 + ix1 - mw) // 2, (iy0 + iy1 - mw) // 2))
        for cx, cy in ((ix0 + 22, iy0 + 22), (ix1 - 22, iy0 + 22), (ix0 + 22, iy1 - 22), (ix1 - 22, iy1 - 22)):
            d.ellipse((cx - 9, cy - 9, cx + 9, cy + 9), fill=GOLD)
        return im
    d.rounded_rectangle((ix0, iy0, ix1, iy1), r - b, fill=PAPER)
    d.rounded_rectangle((ix0 + 16, iy0 + 16, ix1 - 16, iy0 + 58), 14, fill=(46, 110, 70))
    d.rounded_rectangle((ix0 + 26, iy0 + 28, ix0 + 120, iy0 + 46), 8, fill=PAPER)
    d.ellipse((ix1 - 58, iy0 + 22, ix1 - 26, iy0 + 54), fill=(240, 120, 30))
    # 絵の 窓(空色 → 草)に「モ」
    wx0, wy0, wx1, wy1 = ix0 + 16, iy0 + 72, ix1 - 16, iy1 - 96
    d.rounded_rectangle((wx0 - 5, wy0 - 5, wx1 + 5, wy1 + 5), 14, fill=BROWN)
    win = _gradient((wx1 - wx0, wy1 - wy0), (120, 200, 240), (200, 240, 255))
    hill = Image.new("L", win.size, 0)
    ImageDraw.Draw(hill).ellipse((-40, win.height - 50, win.width + 40, win.height + 90), fill=255)
    win.paste((96, 176, 72), (0, 0), hill)
    wm = Image.new("L", win.size, 0)
    ImageDraw.Draw(wm).rounded_rectangle((0, 0, win.width - 1, win.height - 1), 10, fill=255)
    im.paste(win, (wx0, wy0), wm)
    mo_h = round((wy1 - wy0) * 0.86)
    small = mo.resize((round(mo.width * mo_h / mo.height), mo_h), Image.LANCZOS)
    im.alpha_composite(small, ((wx0 + wx1 - small.width) // 2, wy1 - small.height - 6))
    for i in range(3):
        cx = ix0 + 40 + i * 40
        d.ellipse((cx - 14, iy1 - 74, cx + 14, iy1 - 46), fill=(240, 90, 130))
    d.rounded_rectangle((ix1 - 150, iy1 - 52, ix1 - 18, iy1 - 16), 16, fill=(90, 50, 20))
    d.rounded_rectangle((ix1 - 132, iy1 - 40, ix1 - 36, iy1 - 28), 6, fill=PAPER)
    return im


def _paste_rotated(dest: Image.Image, art: Image.Image, angle: float, cx: int, cy: int) -> None:
    """回して 置く(下に うすい 影)。"""
    rot = art.rotate(angle, resample=Image.BICUBIC, expand=True)
    shadow = Image.new("RGBA", rot.size, (0, 0, 0, 0))
    shadow.putalpha(rot.getchannel("A").point(lambda v: v * 0.4))
    dest.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(10)), (cx - rot.width // 2, cy - rot.height // 2 + 16))
    dest.alpha_composite(rot, (cx - rot.width // 2, cy - rot.height // 2))


def fan(logo: Path) -> Image.Image:
    """透明な 1024 の 絵に、扇に 広げた カード3枚(両わき うら・まんなか 表)と 角。"""
    art = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    back = card(None, 330, 460)
    _paste_rotated(art, back, 20, 330, 560)
    _paste_rotated(art, back, -20, 694, 560)
    for horn, cx in zip(C.extract_horns(logo), HORN_CENTERS):
        horn = horn.resize((round(horn.width * HORN_SCALE), round(horn.height * HORN_SCALE)), Image.LANCZOS)
        art.alpha_composite(horn, (cx - horn.width // 2, 370 - horn.height))
    _paste_rotated(art, card(P.extract_mo(logo), 370, 520), 0, 512, 560)
    return art


def make_icon(art: Image.Image, full: bool) -> Image.Image:
    icon = P.background(full)
    icon.alpha_composite(art)   # 影は カードごとに 付けてある
    return icon


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("src", type=Path, help="清書した カード用ロゴの 元の絵(outputs/cardlogo_<日時>/cardlogo_<番号>.png)")
    parser.add_argument("--preview", type=Path, help="書きかえず、見本の PNG だけ ここへ")
    args = parser.parse_args()
    art = fan(args.src)
    rounded_icon = make_icon(art, full=False)
    if args.preview:
        rounded_icon.save(args.preview)
        print(f"見本:{args.preview}")
        return
    square_icon = make_icon(art, full=True)
    outs = {"zukan-icon-512.png": (rounded_icon, 512), "zukan-icon-192.png": (rounded_icon, 192),
            "zukan-favicon-32.png": (rounded_icon, 32), "zukan-apple-touch-icon.png": (square_icon, 180)}
    for name, (img, px) in outs.items():
        small = img.resize((px, px), Image.LANCZOS)
        if name == "zukan-apple-touch-icon.png":
            small = small.convert("RGB")
        small.save(P.PHONE_DIR / name, optimize=True)
        print(f"→ {(P.PHONE_DIR / name).relative_to(P.BASE_DIR)}({px}×{px})")


if __name__ == "__main__":
    main()
