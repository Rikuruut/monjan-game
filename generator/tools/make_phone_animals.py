"""スマホの動物えらびの絵を作る(依頼者の元の絵 → 小さな WebP)。

依頼者の元の絵は リポジトリ直下の animals/<フォルダ>/<key>.png(1024×1024 の PNG。47枚で約98MB。Git に入れない)。
スマホには重すぎるので、384×384 の WebP にして static/phone/animals/<key>.webp に書く(1枚 数十KB)。
タイルは 約100px × 画面の倍率3 なので 384px で足りる。透過の PNG は 透過のまま(タイルの地の色が うしろに出る)。
key は app/animals.py の CATEGORIES。フォルダ名は見ない(air・insects などでもよい)。
一覧にあって絵がない動物・絵があって一覧にない動物を 最後に出す(絵を足したときの 差の確かめにも使う)。
API は使わない。

使い方(generator/ で。絵を足した・差しかえたら、もう一度動かす):
    .\\.venv\\Scripts\\python.exe -m tools.make_phone_animals ..\\animals
"""

from __future__ import annotations

import argparse
from pathlib import Path

from PIL import Image

from app.animals import ALL_ANIMALS

OUT_DIR = Path(__file__).resolve().parent.parent / "static" / "phone" / "animals"
SIZE = 384
QUALITY = 82


def convert(src: Path, dest: Path) -> int:
    """1枚を WebP にする。書いた大きさ(バイト)を返す。"""
    with Image.open(src) as im:
        im = im.convert("RGBA") if im.mode in ("RGBA", "LA", "P") else im.convert("RGB")
        # 正方形でなければ 中央を正方形に切る(いまの絵は どれも正方形)
        w, h = im.size
        if w != h:
            side = min(w, h)
            im = im.crop(((w - side) // 2, (h - side) // 2, (w + side) // 2, (h + side) // 2))
        im = im.resize((SIZE, SIZE), Image.LANCZOS)
        im.save(dest, "WEBP", quality=QUALITY, method=6)
    return dest.stat().st_size


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("src", type=Path, help="元の絵のフォルダ(リポジトリ直下の animals)")
    args = parser.parse_args()

    files = {p.stem: p for p in sorted(args.src.rglob("*.png"))}
    known = {a.key: a for a in ALL_ANIMALS}
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    total = 0
    for key, animal in known.items():
        src = files.get(key)
        if not src:
            continue
        size = convert(src, OUT_DIR / f"{key}.webp")
        total += size
        print(f"{animal.name:<12} {src.relative_to(args.src)} → {key}.webp ({size // 1024}KB)")

    missing = [f"{a.name}({k})" for k, a in known.items() if k not in files]
    extra = [str(p.relative_to(args.src)) for k, p in files.items() if k not in known]
    print(f"\n{len(known) - len(missing)} 枚を書いた(合計 {total / 1024 / 1024:.1f}MB)→ {OUT_DIR}")
    print("絵がない動物:" + ("、".join(missing) if missing else "なし"))
    print("一覧にない絵:" + ("、".join(extra) if extra else "なし"))


if __name__ == "__main__":
    main()
