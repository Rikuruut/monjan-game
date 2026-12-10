"""スマホの 撮影アプリ(/phone)の アイコン「モンじゃんカメラ」を作る(2026年12月11日。依頼者が 3案から 選んだ)。API は使わない。

スマホは 撮る専用に したので、みんなのカード(会場・公開版)の「モ」の アイコンと 見分けられる 別の アイコンにする:
「モ」の 角が 生えた 黄色の カメラ(色は「モ」と 同じ 黄 → オレンジ・ぶち つき)、レンズは 三すくみの マーク(static/card/mark.png)、
地は 空色(みんなのカードの 深緑と 見分ける)。光の筋・草・星・金の枠は tools/make_phone_icons.py と 同じ。
角は 清書した カード用ロゴの「モ」から クリーム色の 部分だけを 取り出し、こげ茶・クリームの ふちを 描き直す。

使い方(generator/ で):
    .\\.venv\\Scripts\\python.exe -m tools.make_shoot_icons outputs\\cardlogo_20261210_235124\\cardlogo_1.png
    (--preview <PNG> で 書きかえず 見本だけ)

static/phone/ の camera-icon-512.png・camera-icon-192.png・camera-favicon-32.png(角は透明)・
camera-apple-touch-icon.png(180。iPhone が 角を丸めるので 四角いまま)を 書く。みんなのカードの アイコン(icon-*.png など)は 変えない。
"""

from __future__ import annotations

import argparse
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter

from . import make_phone_icons as P

S = P.SIZE
INK, CREAM = P.INK, P.CREAM
MARK = P.BASE_DIR / "static" / "card" / "mark.png"
OUT = P.PHONE_DIR
SKY_EDGE, SKY_CENTER = (18, 62, 118), (96, 176, 226)   # 空色の 地(ふち・まんなか)
CAM_OUTLINE, CAM_STICKER = 22, 12                      # カメラの こげ茶の ふち・その外の クリームの ふち
HORN_OUTLINE, HORN_STICKER = 16, 9
# 角を 探す 種(カード用ロゴの「モ」の 範囲 MO_BOX の中。左・右。cardlogo_20261210_235124 の 1 で 決めた)
HORN_SEEDS = ((160, 100), (395, 100))
BODY = (196, 410, 828, 810)        # カメラの 体
BODY_RADIUS = 100
SHUTTER = (447, 352, 577, 430)     # 角の あいだの シャッター
LENS = (512, 612, 178)             # レンズの 中心・半径
HORN_SCALE = 1.5
HORN_CENTERS = (290, 734)


def _sticker(mask_dist, outline: int, sticker: int, size: tuple[int, int]) -> Image.Image:
    """距離から クリームの ふち + こげ茶の ふち の 層を作る。"""
    out = Image.new("RGBA", size, (0, 0, 0, 0))
    out.alpha_composite(Image.merge("RGBA", (*Image.new("RGB", size, CREAM).split(), P.grown(mask_dist, outline + sticker))))
    out.alpha_composite(Image.merge("RGBA", (*Image.new("RGB", size, INK).split(), P.grown(mask_dist, outline))))
    return out


def extract_horns(logo: Path) -> list[Image.Image]:
    """カード用ロゴの「モ」の 角2本(クリーム色の 部分)。ふちを 描き直す。左・右の 順。"""
    src = Image.open(logo).convert("RGBA").crop(P.MO_BOX)
    w, h = src.size
    px = src.load()
    m = Image.new("L", (w, h))
    mp = m.load()
    for y in range(min(h, 260)):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a > 200 and r > 170 and g > 150 and b > 120 and r - b < 90:   # クリーム色(体の 黄色は b が 小さい)
                mp[x, y] = 255
    m = m.filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.MinFilter(9))   # しまの 線を うめる
    horns = []
    for seed in HORN_SEEDS:
        if m.getpixel(seed) != 255:
            raise SystemExit(f"角が 見つかりません(HORN_SEEDS を 見直す): {seed}")
        # 細い つながり(「モ」の つやの 線)を 切ってから 角だけ 取り、元の 大きさに もどす
        one = m.filter(ImageFilter.MinFilter(15))
        ImageDraw.floodfill(one, seed, 128)
        one = one.point(lambda v: 255 if v == 128 else 0).filter(ImageFilter.MaxFilter(17))
        one = ImageChops.multiply(one, m)
        dist = P.distance_to(one)
        out = _sticker(dist, HORN_OUTLINE, HORN_STICKER, (w, h))
        color = src.copy()
        color.putalpha(ImageChops.multiply(P.grown(dist, 1), src.getchannel("A")))
        out.alpha_composite(color)
        box = out.getchannel("A").point(lambda v: 255 if v > 8 else 0).getbbox()
        horns.append(out.crop(box))
    return horns


def _gradient(box, top, bottom) -> Image.Image:
    x0, y0, x1, y1 = box
    g = Image.linear_gradient("L").resize((x1 - x0, y1 - y0))
    return Image.composite(Image.new("RGB", g.size, bottom), Image.new("RGB", g.size, top), g)


def camera(logo: Path) -> Image.Image:
    """透明な 1024 の 絵に、角の 生えた カメラ(シールの ふち つき)。"""
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    # 角は 体の 後ろに 差しこむ(根もとは 体に かくれる)
    for horn, cx in zip(extract_horns(logo), HORN_CENTERS):
        horn = horn.resize((round(horn.width * HORN_SCALE), round(horn.height * HORN_SCALE)), Image.LANCZOS)
        img.alpha_composite(horn, (cx - horn.width // 2, BODY[1] + 40 - horn.height))
    # 体と シャッターの 形の ふち
    sil = Image.new("L", (S, S), 0)
    d = ImageDraw.Draw(sil)
    d.rounded_rectangle(BODY, BODY_RADIUS, fill=255)
    d.rounded_rectangle(SHUTTER, 26, fill=255)
    img.alpha_composite(_sticker(P.distance_to(sil), CAM_OUTLINE, CAM_STICKER, (S, S)))
    d = ImageDraw.Draw(img)
    # シャッター(赤・上に つや)
    d.rounded_rectangle(SHUTTER, 26, fill=(235, 72, 72))
    d.rounded_rectangle((SHUTTER[0] + 18, SHUTTER[1] + 12, SHUTTER[2] - 18, SHUTTER[1] + 30), 9, fill=(255, 160, 150))
    # 体:「モ」と 同じ 黄 → オレンジ(角の 根もとの 上にも こげ茶の ふち)
    d.rounded_rectangle((BODY[0] - CAM_OUTLINE, BODY[1] - CAM_OUTLINE, BODY[2] + CAM_OUTLINE, BODY[3] + CAM_OUTLINE),
                        BODY_RADIUS + CAM_OUTLINE, fill=INK)
    body_mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(body_mask).rounded_rectangle(BODY, BODY_RADIUS, fill=255)
    grad = Image.new("RGB", (S, S))
    grad.paste(_gradient(BODY, (255, 222, 70), (246, 130, 22)), BODY[:2])
    img.paste(grad, (0, 0), body_mask)
    gloss = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(gloss).rounded_rectangle((BODY[0] + 30, BODY[1] + 22, BODY[2] - 30, BODY[1] + 70), 24,
                                            fill=(255, 255, 255, 110))
    img.alpha_composite(gloss)
    d = ImageDraw.Draw(img)
    d.rectangle((BODY[0], 690, BODY[2], 712), fill=(214, 100, 18))   # 下の 濃い帯
    # フラッシュ
    fl = (700, 452, 790, 512)
    d.rounded_rectangle((fl[0] - 10, fl[1] - 10, fl[2] + 10, fl[3] + 10), 20, fill=INK)
    d.rounded_rectangle(fl, 12, fill=(255, 252, 230))
    d.rounded_rectangle((fl[0] + 10, fl[1] + 8, fl[0] + 40, fl[1] + 22), 6, fill=(255, 255, 255))
    # ぶち(「モ」と 同じ オレンジの 丸)
    for cx, cy, r in ((262, 500, 22), (300, 546, 15), (254, 560, 13)):
        d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(240, 120, 30))
    # レンズ:こげ茶 → 鏡筒 → こげ茶 → 三すくみの マーク → つや
    cx, cy, r = LENS
    d.ellipse((cx - r - 22, cy - r - 22, cx + r + 22, cy + r + 22), fill=INK)
    d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(74, 60, 54))
    d.ellipse((cx - r + 16, cy - r + 16, cx + r - 16, cy + r - 16), fill=INK)
    mr = r - 26
    img.alpha_composite(Image.open(MARK).convert("RGBA").resize((mr * 2, mr * 2), Image.LANCZOS), (cx - mr, cy - mr))
    shine = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shine)
    sd.ellipse((cx - 112, cy - 128, cx - 30, cy - 70), fill=(255, 255, 255, 150))
    sd.ellipse((cx + 60, cy + 70, cx + 92, cy + 100), fill=(255, 255, 255, 110))
    img.alpha_composite(shine.filter(ImageFilter.GaussianBlur(3)))
    return img


def make_icon(cam: Image.Image, full: bool) -> Image.Image:
    """空色の 地(make_phone_icons の 地の 色だけ 替える)に カメラと 影。"""
    edge, center = P.BG_EDGE, P.BG_CENTER
    P.BG_EDGE, P.BG_CENTER = SKY_EDGE, SKY_CENTER
    try:
        icon = P.background(full)
    finally:
        P.BG_EDGE, P.BG_CENTER = edge, center
    shadow = Image.new("RGBA", cam.size, (0, 0, 0, 0))
    shadow.putalpha(cam.getchannel("A").point(lambda v: v * 0.45))
    icon.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(10)), (0, 28))
    icon.alpha_composite(cam, (0, 10))
    return icon


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("src", type=Path, help="清書した カード用ロゴの 元の絵(outputs/cardlogo_<日時>/cardlogo_<番号>.png)")
    parser.add_argument("--preview", type=Path, help="書きかえず、見本の PNG だけ ここへ")
    args = parser.parse_args()
    cam = camera(args.src)
    rounded_icon = make_icon(cam, full=False)
    if args.preview:
        rounded_icon.save(args.preview)
        print(f"見本:{args.preview}")
        return
    square_icon = make_icon(cam, full=True)
    outs = {"camera-icon-512.png": (rounded_icon, 512), "camera-icon-192.png": (rounded_icon, 192),
            "camera-favicon-32.png": (rounded_icon, 32), "camera-apple-touch-icon.png": (square_icon, 180)}
    for name, (img, px) in outs.items():
        small = img.resize((px, px), Image.LANCZOS)
        if name == "camera-apple-touch-icon.png":
            small = small.convert("RGB")
        small.save(OUT / name, optimize=True)
        print(f"→ {(OUT / name).relative_to(P.BASE_DIR)}({px}×{px})")


if __name__ == "__main__":
    main()
