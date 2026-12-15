"""カード AR の試作(site/ar.html)のために、カードの表の絵を 目印(ターゲット)用に 置く。API は使わない。

使い方:.venv\\Scripts\\python.exe ar_prep.py 20261208_131416 20261208_231603
読むのは generator/outputs/<フォルダ>/card.webp(なければ card.png)。
書くのは site/data/<フォルダ>_card.jpg(横 720px。透明の角は 白で うめる。印刷の紙の白と そろえる)。
3D の形(site/data/<フォルダ>.glb)は project.py で 先に作っておく。
"""
import sys
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
OUTPUTS = HERE.parent.parent / "generator" / "outputs"
SITE = HERE / "site" / "data"
WIDTH = 720  # MindAR の目印は 大きすぎると 学習(コンパイル)が遅いだけなので 縮める


def prep(folder: str) -> Path:
    """site/data/<フォルダ>_card.jpg を書いて そのパスを返す(gen_paid.py も使う)。"""
    SITE.mkdir(parents=True, exist_ok=True)
    src = OUTPUTS / folder / "card.webp"
    if not src.is_file():
        src = src.with_suffix(".png")
    card = Image.open(src).convert("RGBA")
    flat = Image.new("RGB", card.size, "white")
    flat.paste(card, mask=card.getchannel("A"))
    h = round(card.height * WIDTH / card.width)
    dst = SITE / f"{folder}_card.jpg"
    flat.resize((WIDTH, h), Image.LANCZOS).save(dst, quality=90)
    return dst


def main() -> None:
    for folder in sys.argv[1:]:
        print(folder, "→", prep(folder).name)


if __name__ == "__main__":
    main()
