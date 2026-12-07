"""タイトルの背景を ぼかして・少し暗く・色をおさえた版にする(2026年12月7日。API は使わない)。

ロゴ(多色)と 風景(森・空・花)が ぶつかって見にくかったので、風景を一段おさえて ロゴとスタートの札を浮かせる。
CSS の blur は 動く背景に付けると毎フレーム重いので、前もって加工した画像を作る。
元の fantasy-title.png は 友人の素材なので変えず、別のファイルとして書き出す(battle/AGENTS.md)。

使い方(generator で):
    .venv\\Scripts\\python.exe -m tools.make_title_bg
    .venv\\Scripts\\python.exe -m tools.make_title_bg --blur 8 --bright 0.78 --out <ファイル>   # 強さを変えて見比べる
"""

from __future__ import annotations

import argparse
from pathlib import Path

from PIL import Image, ImageEnhance, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
# 元の絵は ビルドに入らないよう public の外に置く(2026年12月7日に移した。ゲームでは使わない)
SRC = ROOT / "battle" / "source-art" / "fantasy-title.png"
OUT = ROOT / "battle" / "public" / "backgrounds" / "fantasy-title-soft.webp"


def vignette(size: tuple[int, int], strength: float) -> Image.Image:
    """中央は 1、四すみに向かって 1 - strength まで暗くなる 掛け算用のマスク(L)"""
    w, h = size
    # 小さく作って のばす(なめらかで速い)
    sw, sh = 160, 90
    mask = Image.new("L", (sw, sh))
    px = mask.load()
    for y in range(sh):
        for x in range(sw):
            dx = (x - sw / 2) / (sw / 2)
            dy = (y - sh / 2) / (sh / 2)
            d = min(1.0, (dx * dx + dy * dy) ** 0.5 / 1.25)
            # 中央の 4割は そのまま、そこから ゆるやかに暗く
            t = max(0.0, (d - 0.4) / 0.6)
            px[x, y] = round(255 * (1 - strength * t * t))
    return mask.resize((w, h), Image.BICUBIC)


def make(blur: float, saturation: float, bright: float, edge: float, out: Path, quality: int) -> None:
    img = Image.open(SRC).convert("RGB")
    img = img.filter(ImageFilter.GaussianBlur(blur))
    img = ImageEnhance.Color(img).enhance(saturation)
    img = ImageEnhance.Brightness(img).enhance(bright)
    black = Image.new("RGB", img.size, (6, 18, 14))
    img = Image.composite(img, black, vignette(img.size, edge))
    out.parent.mkdir(parents=True, exist_ok=True)
    img.save(out, "WEBP", quality=quality, method=6)
    print(f"saved {out} ({out.stat().st_size // 1024} KB)")


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--blur", type=float, default=6.0, help="ぼかしの半径(px。元は 1671×941)")
    p.add_argument("--saturation", type=float, default=0.8, help="彩度の倍率")
    p.add_argument("--bright", type=float, default=0.82, help="明るさの倍率")
    p.add_argument("--edge", type=float, default=0.35, help="四すみを 何割 暗くするか")
    p.add_argument("--quality", type=int, default=85)
    p.add_argument("--out", type=Path, default=OUT)
    a = p.parse_args()
    make(a.blur, a.saturation, a.bright, a.edge, a.out, a.quality)


if __name__ == "__main__":
    main()
