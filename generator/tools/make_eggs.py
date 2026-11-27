"""がったい中の「モンスターのたまご」の絵を API で作って、fusion テーマに置く(2026年11月27日)。

タイプ(9つ)ごとの卵と、タイプが分かる前の 無地の卵(base)の 10枚。
まず base を images.generate で作り、9タイプは その base を手本に images.edit で 殻の色と模様だけを変える
(形・向き・画風・大きさを そろえるため)。

できた絵は 白い背景を手がかりに 卵の部分で切りぬき、縦横比 220:280(卵の SVG の外接)にそろえて
static/themes/fusion/eggs/<key>.webp に書く。元の PNG は outputs/eggs/ に、料金は outputs/api_usage_log.jsonl に残す。

使い方(generator/ で):
    .\\.venv\\Scripts\\python.exe -m tools.make_eggs --dry-run            # API を呼ばない(料金0円)。仮の卵(色をぬっただけ)を書く
    .\\.venv\\Scripts\\python.exe -m tools.make_eggs --keys base          # 無地の卵だけ(1枚)
    .\\.venv\\Scripts\\python.exe -m tools.make_eggs --keys types         # 9タイプ(outputs/eggs/base.png を手本に)
    .\\.venv\\Scripts\\python.exe -m tools.make_eggs --keys fire,water    # えらんだものだけ 作り直す
"""

from __future__ import annotations

import argparse
import base64
import io
import logging
import os
import sys
from datetime import datetime
from pathlib import Path

from dotenv import load_dotenv
from PIL import Image, ImageDraw

BASE_DIR = Path(__file__).resolve().parent.parent
EGG_DIR = BASE_DIR / "static" / "themes" / "fusion" / "eggs"
RAW_DIR = BASE_DIR / "outputs" / "eggs"

# .env を読んでから app を読み込む(main.py と同じく .env を優先する)
load_dotenv(BASE_DIR / ".env", override=True)

from app.openai_client import get_client, get_image_timeout  # noqa: E402
from app.pricing import read_usage, to_yen  # noqa: E402
from app.storage import append_usage_log  # noqa: E402

logger = logging.getLogger("make_eggs")

SIZE = "1024x1024"
# 書き出す大きさ(卵の SVG の外接 192×264 の 縦横比。画面では 280×358 の卵の中に のばして はる)
OUT_W, OUT_H = 440, 605

COMMON = (
    "ゲームのアイテムの絵。モンスターのたまごが 1つだけ、正面から見て まっすぐ立っている。"
    "たまごは 画面の上下いっぱいに大きく、まんなかに置く。たまごの形は ふつうの鶏の卵のように 上が少し細く 下がふっくら。"
    "背景は まっしろな無地(#FFFFFF)。影・床・台・まわりの飾り・光の粒は 描かない。"
    "子ども向けの 明るく かわいい アニメ調のゲームの絵で、殻には つやと立体感がある"
    "(やわらかい陰影、左上に白いハイライト)。たまごの ふちの線は 描かない。文字・ロゴ・顔は 描かない。"
)
BASE_PROMPT = COMMON + (
    "殻は あたたかい クリーム色がかった白。模様は ごくうすい 小さな まだら だけで、"
    "まだ 何のタイプか わからない ふしぎな たまご。"
)
EDIT_LEAD = (
    "この たまごの 形・大きさ・位置・向き・画風・つや・ハイライトは そのままにして、殻の色と模様だけを 変える。"
    "背景は まっしろな無地のまま。影・床・まわりの飾り・文字は 描かない。"
)
# タイプ → (書き出す名前, 殻の色と模様)。名前は core.js の ELEMENT_STYLES の el-◯◯ と同じ英字
TYPES = {
    "火": ("fire", "殻は あざやかな赤から だいだい色の グラデーション。下から 燃えあがる ほのおの模様(黄色と白の ほのお)。"),
    "水": ("water", "殻は すんだ水色から 青の グラデーション。やさしい 波の線と、しずくの模様。"),
    "草": ("nature", "殻は 明るい若葉色から 緑の グラデーション。葉っぱと くるっと巻いた つるの模様。"),
    "光": ("light", "殻は 白と 明るい金色。きらきら光る 星と きらめきの模様。"),
    "雷": ("thunder", "殻は あざやかな黄色。まんなかを ぐるりと ギザギザの いなずまの帯(こい だいだい色と白)。"),
    "闇": ("dark", "殻は こい むらさきから 紺の グラデーション。黄色い 三日月と 小さな星の模様。"),
    "風": ("wind", "殻は 白から ミント色・水色の グラデーション。うずを まく 風の線の模様。"),
    "土": ("earth", "殻は あたたかい 茶色と こげ茶。岩や 地層のような しま模様と 小石の もよう。"),
    "無": ("neutral", "殻は 白から うすい灰色。シンプルな 大きめの まる模様(うすい灰色)。"),
}
# --dry-run の 仮の卵の色(本物の絵ができるまで 画面づくりに使う)
DRY_COLORS = {
    "base": (250, 244, 225), "fire": (240, 110, 60), "water": (90, 160, 235), "nature": (110, 190, 90),
    "light": (250, 225, 140), "thunder": (250, 210, 60), "dark": (110, 80, 160), "wind": (160, 225, 215),
    "earth": (160, 110, 70), "neutral": (215, 215, 215),
}


def crop_egg(png: bytes) -> Image.Image:
    """卵の部分で切りぬき、OUT_W×OUT_H にそろえる。

    白い背景で返ってきたときは まっしろに近くない画素の範囲、
    背景が透明で返ってきたとき(images.edit で そうなることがある)は ほぼ不透明な画素の範囲を 卵とする
    (透明のまま RGB にすると 背景が黒くなり、卵のまわりの うすい光も 範囲に入ってしまうため。白の上に重ねてから切る)。
    """
    img = Image.open(io.BytesIO(png))
    if img.mode in ("RGBA", "LA") or "transparency" in img.info:
        rgba = img.convert("RGBA")
        box = rgba.getchannel("A").point(lambda v: 255 if v > 200 else 0).getbbox()
        white = Image.new("RGBA", rgba.size, (255, 255, 255, 255))
        img = Image.alpha_composite(white, rgba).convert("RGB")
    else:
        img = img.convert("RGB")
        box = img.convert("L").point(lambda v: 255 if v < 238 else 0).getbbox()
    box = box or (0, 0, img.width, img.height)
    return img.crop(box).resize((OUT_W, OUT_H), Image.LANCZOS)


def save_egg(key: str, img: Image.Image) -> Path:
    EGG_DIR.mkdir(parents=True, exist_ok=True)
    path = EGG_DIR / f"{key}.webp"
    img.save(path, "WEBP", quality=88)
    return path


def dry_egg(key: str) -> Image.Image:
    """仮の卵(色をぬって 左上に つやを足しただけ)。"""
    img = Image.new("RGB", (OUT_W, OUT_H), DRY_COLORS[key])
    draw = ImageDraw.Draw(img)
    draw.ellipse((80, 70, 200, 300), fill=tuple(min(255, c + 50) for c in DRY_COLORS[key]))
    return img


def call_api(prompt: str, base_png: bytes | None) -> tuple[bytes, dict]:
    model = (os.getenv("IMAGE_MODEL") or "").strip()
    quality = (os.getenv("IMAGE_QUALITY") or "medium").strip()
    client = get_client(timeout=get_image_timeout())
    params = {"model": model, "prompt": prompt, "size": SIZE, "quality": quality, "output_format": "png", "n": 1}
    if base_png is None:
        response = client.images.generate(**params)
    else:
        response = client.images.edit(image=("base.png", base_png, "image/png"), **params)
    png = base64.b64decode(response.data[0].b64_json)
    return png, read_usage(response, model)


def make(key: str, prompt: str, base_png: bytes | None, dry: bool) -> float:
    """1枚作って 置く。料金(USD)を返す。"""
    if dry:
        path = save_egg(key, dry_egg(key))
        print(f"  {key}: 仮の卵を書きました → {path.relative_to(BASE_DIR)}(0円)")
        return 0.0
    png, usage = call_api(prompt, base_png)
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    (RAW_DIR / f"{key}_{stamp}.png").write_bytes(png)
    (RAW_DIR / f"{key}.png").write_bytes(png)   # いちばん新しいもの(タイプの手本に base.png を使う)
    path = save_egg(key, crop_egg(png))
    cost = usage.get("estimated_cost_usd") or 0.0
    print(f"  {key}: {path.relative_to(BASE_DIR)}(約{to_yen(cost) or 0:.1f}円)")
    return cost


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--dry-run", action="store_true", help="API を呼ばない(料金0円)。仮の卵を書く")
    parser.add_argument("--keys", default="all", help="all / base / types / fire,water など(カンマ区切り)")
    parser.add_argument("--recrop", action="store_true",
                        help="API を呼ばず、outputs/eggs/<key>.png から 切りぬき直すだけ(料金0円)")
    args = parser.parse_args()
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    logging.basicConfig(level=logging.WARNING)

    by_key = {key: (element, desc) for element, (key, desc) in TYPES.items()}
    if args.keys == "all":
        keys = ["base", *by_key]
    elif args.keys == "types":
        keys = list(by_key)
    else:
        keys = [k.strip() for k in args.keys.split(",") if k.strip()]
    unknown = [k for k in keys if k != "base" and k not in by_key]
    if unknown:
        parser.error(f"知らない名前: {', '.join(unknown)}(base と {', '.join(by_key)} から)")

    if args.recrop:
        for key in keys:
            raw = RAW_DIR / f"{key}.png"
            if not raw.exists():
                print(f"  {key}: 元の絵 {raw.relative_to(BASE_DIR)} が ありません")
                continue
            print(f"  {key}: 切りぬき直しました → {save_egg(key, crop_egg(raw.read_bytes())).relative_to(BASE_DIR)}")
        return

    print(f"たまごの絵を {len(keys)} 枚つくります({'からうち' if args.dry_run else 'API を使う'})")
    total = 0.0
    for key in keys:
        try:
            if key == "base":
                total += make("base", BASE_PROMPT, None, args.dry_run)
                continue
            base_path = RAW_DIR / "base.png"
            if not args.dry_run and not base_path.exists():
                raise RuntimeError("手本の outputs/eggs/base.png が ありません。先に --keys base で作ってください")
            element, desc = by_key[key]
            prompt = EDIT_LEAD + f"{element}タイプの たまごにする。" + desc
            total += make(key, prompt, None if args.dry_run else base_path.read_bytes(), args.dry_run)
        except Exception as e:   # 1枚失敗しても、ほかは続ける
            print(f"  {key}: 失敗しました: {type(e).__name__}: {e}")
    if total:
        append_usage_log(BASE_DIR / "outputs", {
            "at": datetime.now().isoformat(timespec="seconds"), "cost_usd": round(total, 6), "note": "たまごの絵",
        })
    print(f"合計 約{to_yen(total) or 0:.1f}円")


if __name__ == "__main__":
    main()
