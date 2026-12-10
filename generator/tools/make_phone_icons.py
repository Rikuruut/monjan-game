"""スマホ(/phone)・みんなのカード・公開版の アイコンを作る(2026年12月10日。ロゴの清書に合わせて 作り直した)。

前のアイコン(2026年12月1日)は 前のタイトルロゴの 角つきの「モ」を 四角く切りぬいたもので、ふちが ぼやけて ギザギザだった。
ここでは 清書した カード用のロゴ(tools/make_title_logo.py の --kind card の絵)から「モ」だけを取り出し、
深緑の地・木もれ日の光の筋・草・星・金の角丸の枠 の上に置く(デザインは 前と同じ。背景も ここで描く)。API は使わない。

「モ」と「ン」は こげ茶の ふちが つながっているので、色の部分(オレンジ・黄色・角のクリーム色)だけを 取り出し、
こげ茶の ふちは その形から 描き直す(四角く切ると 切り口が 残るため)。

使い方(generator/ で):
    .\\.venv\\Scripts\\python.exe -m tools.make_phone_icons outputs\\cardlogo_20261210_235124\\cardlogo_1.png

static/phone/ の favicon-32.png・icon-192.png・icon-512.png(角は透明)・apple-touch-icon.png(180。iPhone が 角を丸めるので 四角いまま)を書きかえる。
前のものは archive/<日付>_before_phone_icons/ に控える。
"""

from __future__ import annotations

import argparse
import math
import random
import shutil
from datetime import datetime
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter

BASE_DIR = Path(__file__).resolve().parent.parent
PHONE_DIR = BASE_DIR / "static" / "phone"
SIZE = 1024                     # 描く大きさ(縮めて 書き出す)
# 「モ」を探す範囲(カード用ロゴの 元の絵 1536x1024 の中。「モ」と 角が 入り、「ン」の 色は 少しだけ 入る)
MO_BOX = (0, 230, 520, 800)
# 「モ」の 本体・左の角・右の角 の中の点(MO_BOX の中の座標。cardlogo_20261210_235124 の 1 で 決めた。絵を替えたら 見直す)
MO_SEEDS = [(240, 330), (300, 190), (330, 410), (160, 100), (395, 100)]
OUTLINE = 26                   # 描き直す こげ茶の ふちの 太さ(元の絵の px。元の ふちと 同じくらい)
STICKER = 12                    # その外の クリーム色の ふち(前のアイコンと同じ シールの縁)
INK = (43, 20, 10)              # こげ茶
CREAM = (255, 248, 226)
BG_EDGE = (16, 41, 30)          # 地の ふちの色(apple-touch-icon の 四すみも この色)
BG_CENTER = (78, 120, 72)
GOLD_A, GOLD_B = (255, 226, 120), (196, 132, 30)


def distance_to(mask: Image.Image) -> list[list[float]]:
    """mask(L。255 = 中)の 中からの 距離(2パスの チャムファー距離。px)。"""
    w, h = mask.size
    m = mask.load()
    inf = 1e9
    d = [[0.0 if m[x, y] > 127 else inf for x in range(w)] for y in range(h)]
    a, b = 1.0, math.sqrt(2)
    for y in range(h):
        row, up = d[y], d[y - 1] if y else None
        for x in range(w):
            v = row[x]
            if x and row[x - 1] + a < v:
                v = row[x - 1] + a
            if up:
                if up[x] + a < v:
                    v = up[x] + a
                if x and up[x - 1] + b < v:
                    v = up[x - 1] + b
                if x + 1 < w and up[x + 1] + b < v:
                    v = up[x + 1] + b
            row[x] = v
    for y in range(h - 1, -1, -1):
        row, dn = d[y], d[y + 1] if y + 1 < h else None
        for x in range(w - 1, -1, -1):
            v = row[x]
            if x + 1 < w and row[x + 1] + a < v:
                v = row[x + 1] + a
            if dn:
                if dn[x] + a < v:
                    v = dn[x] + a
                if x + 1 < w and dn[x + 1] + b < v:
                    v = dn[x + 1] + b
                if x and dn[x - 1] + b < v:
                    v = dn[x - 1] + b
            row[x] = v
    return d


def grown(dist: list[list[float]], r: float) -> Image.Image:
    """距離が r 以下の所を 255 にした L(ふちは 1px で なめらかに)。"""
    h, w = len(dist), len(dist[0])
    out = Image.new("L", (w, h))
    out.putdata([max(0, min(255, round((r + 0.5 - v) * 255))) for row in dist for v in row])
    return out


def mo_mask(src: Image.Image) -> Image.Image:
    """「モ」の 色の部分(緑・青・暗い ふち・透明を のぞく。角も ふくむ)。"""
    w, h = src.size
    px = src.load()
    mask = Image.new("L", (w, h))
    mp = mask.load()
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a < 200 or max(r, g, b) < 120:
                continue
            if g > r + 25 or b > r:      # 「ン」の 緑・葉・「じ」の 青
                continue
            mp[x, y] = 255
    # 「モ」の 中の 小さな 暗い所(ぶちの ふち・角の 線)を 埋める
    mask = mask.filter(ImageFilter.MaxFilter(11)).filter(ImageFilter.MinFilter(11))
    # 「モ」の 本体と 角2本に つながる所だけ 残す(「ン」の つやの 明るい所を 拾わない)
    for seed in MO_SEEDS:
        if mask.getpixel(seed) == 255:
            ImageDraw.floodfill(mask, seed, 128)
    return mask.point(lambda v: 255 if v == 128 else 0)


def extract_mo(src_path: Path) -> Image.Image:
    src = Image.open(src_path).convert("RGBA").crop(MO_BOX)
    fill = mo_mask(src)
    dist = distance_to(fill)
    inner = grown(dist, 2)                       # 色の部分(元の 絵の ふちの 内がわの影も 少し 入れる)
    outline = grown(dist, OUTLINE)
    sticker = grown(dist, OUTLINE + STICKER)
    w, h = src.size
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    out.alpha_composite(Image.merge("RGBA", (*Image.new("RGB", (w, h), CREAM).split(), sticker)))
    out.alpha_composite(Image.merge("RGBA", (*Image.new("RGB", (w, h), INK).split(), outline)))
    color = src.copy()
    color.putalpha(ImageChops.multiply(inner, src.getchannel("A")))
    out.alpha_composite(color)
    box = out.getchannel("A").point(lambda v: 255 if v > 8 else 0).getbbox()
    return out.crop(box) if box else out


def rounded(size: int, inset: int, radius: int) -> Image.Image:
    m = Image.new("L", (size, size), 0)
    ImageDraw.Draw(m).rounded_rectangle((inset, inset, size - 1 - inset, size - 1 - inset), radius, fill=255)
    return m


def star(draw: ImageDraw.ImageDraw, cx: float, cy: float, r: float, fill, outline) -> None:
    pts = []
    for i in range(10):
        a = -math.pi / 2 + i * math.pi / 5
        rr = r if i % 2 == 0 else r * 0.45
        pts.append((cx + rr * math.cos(a), cy + rr * math.sin(a)))
    draw.polygon(pts, fill=fill, outline=outline, width=max(2, round(r * 0.14)))


def background(full: bool) -> Image.Image:
    """地(深緑のグラデーション + 光の筋 + 草 + 星 + 金の枠)。full = 枠の外も 地の色で うめる(apple-touch-icon)。"""
    s = SIZE
    # 地:まんなかが 明るい 深緑(まるい グラデーション)
    grad = Image.radial_gradient("L").resize((s, s))
    bg = Image.composite(Image.new("RGB", (s, s), BG_EDGE), Image.new("RGB", (s, s), BG_CENTER),
                         grad.point(lambda v: min(255, round(v * 1.15))))
    # 光の筋(まんなかから 18本。ひとつおきに うすく 明るい)
    rays = Image.new("L", (s, s), 0)
    d = ImageDraw.Draw(rays)
    c = s / 2
    for i in range(18):
        a0 = (i / 18) * 2 * math.pi
        a1 = a0 + math.pi / 18
        d.polygon([(c, c), (c + s * math.cos(a0), c + s * math.sin(a0)), (c + s * math.cos(a1), c + s * math.sin(a1))], fill=38)
    rays = ImageChops.multiply(rays, grad.point(lambda v: 255 - min(255, round(v * 0.8))))
    bg = Image.composite(Image.new("RGB", (s, s), (200, 235, 170)), bg, rays)
    canvas = bg.convert("RGBA")
    d = ImageDraw.Draw(canvas)
    # 草(下の 左右に まるい 丘)
    d.ellipse((-260, 770, 400, 1200), fill=(76, 160, 64), outline=(40, 100, 40), width=6)
    d.ellipse((640, 790, 1300, 1220), fill=(70, 150, 60), outline=(40, 100, 40), width=6)
    # 花びらの 粒・星
    rnd = random.Random(7)
    for _ in range(7):
        x, y = rnd.choice([(150, 190), (880, 560), (130, 600), (900, 300), (260, 90), (760, 120), (180, 470)])
        r = rnd.uniform(10, 14)
        d.ellipse((x - r, y - r, x + r, y + r), fill=(255, 170, 205))
    star(d, 830, 170, 56, (255, 214, 70), (150, 90, 20))
    star(d, 165, 790, 44, (255, 214, 70), (150, 90, 20))
    star(d, 900, 720, 26, (255, 236, 140), (150, 90, 20))
    # 金の 角丸の枠(外に 細い こげ茶・内に 金の グラデーション)
    frame_out, frame_in = rounded(s, 18, 190), rounded(s, 58, 150)
    gold = Image.linear_gradient("L").resize((s, s))
    gold_rgb = Image.composite(Image.new("RGB", (s, s), GOLD_B), Image.new("RGB", (s, s), GOLD_A), gold)
    ring = ImageChops.subtract(frame_out, frame_in)
    canvas.paste(gold_rgb, (0, 0), ring)
    ImageDraw.Draw(canvas).rounded_rectangle((18, 18, s - 19, s - 19), 190, outline=(90, 55, 15), width=7)
    ImageDraw.Draw(canvas).rounded_rectangle((58, 58, s - 59, s - 59), 150, outline=(120, 75, 20), width=5)
    ImageDraw.Draw(canvas).rounded_rectangle((30, 30, s - 31, s - 31), 180, outline=(255, 246, 200), width=4)
    if full:
        base = Image.new("RGBA", (s, s), BG_EDGE + (255,))
        base.paste(canvas, (0, 0), frame_out)
        return base
    canvas.putalpha(frame_out)
    return canvas


def make_icon(mo: Image.Image, full: bool) -> Image.Image:
    icon = background(full)
    # 「モ」は 枠の内がわ(高さの 約70%)の まんなか、少し 下へ
    target_h = round(SIZE * 0.70)
    scale = target_h / mo.height
    m = mo.resize((round(mo.width * scale), target_h), Image.LANCZOS)
    x, y = (SIZE - m.width) // 2, (SIZE - m.height) // 2 + 20
    shadow = Image.new("RGBA", m.size, (0, 0, 0, 0))
    shadow.putalpha(m.getchannel("A").point(lambda v: v * 0.45))
    icon.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(10)), (x, y + 18))
    icon.alpha_composite(m, (x, y))
    return icon


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("src", type=Path, help="清書した カード用ロゴの 元の絵(outputs/cardlogo_<日時>/cardlogo_<番号>.png)")
    parser.add_argument("--preview", type=Path, help="書きかえず、見本の PNG だけ ここへ")
    args = parser.parse_args()
    mo = extract_mo(args.src)
    rounded_icon = make_icon(mo, full=False)
    square_icon = make_icon(mo, full=True)
    if args.preview:
        rounded_icon.save(args.preview)
        print(f"見本:{args.preview}")
        return
    archive = BASE_DIR / "archive" / f"{datetime.now():%Y%m%d}_before_phone_icons"
    archive.mkdir(parents=True, exist_ok=True)
    outs = {"icon-512.png": (rounded_icon, 512), "icon-192.png": (rounded_icon, 192),
            "favicon-32.png": (rounded_icon, 32), "apple-touch-icon.png": (square_icon, 180)}
    for name, (img, px) in outs.items():
        dst = PHONE_DIR / name
        if dst.is_file() and not (archive / name).exists():
            shutil.copy2(dst, archive / name)
        small = img.resize((px, px), Image.LANCZOS)
        if name == "apple-touch-icon.png":
            small = small.convert("RGB")
        small.save(dst, optimize=True)
        print(f"→ {dst.relative_to(BASE_DIR)}({px}×{px})")
    print(f"前のアイコンの控え:{archive.relative_to(BASE_DIR)}")


if __name__ == "__main__":
    main()
