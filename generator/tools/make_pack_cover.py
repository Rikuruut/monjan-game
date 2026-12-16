"""カードバトルのパックの外装の絵(看板モンスター3体)を作る(2026年12月8日。依頼者と決めた)。

前の外装(2026年11月16日)は 見本の3体(ライオン×ドライヤー・ティラノ×はさみ・サメ×かさ)、
2026年12月8日は ボスの看板3体(ライオン×車・イルカ×かさ・ティラノ×はさみ)だった(控えは archive/20261216_before_pack_cover/)。
2026年12月16日に 新しい看板3体(依頼者が決めた。まんなかに オオカミ×自転車・左に クラゲ×いちご・右に ハチ×飛行機)に替えた
(左は はじめ トリケラトプス×パイナップルで、同じ日に 依頼者が クラゲに 替えた)。
元の絵は battle/source-art/mascots/(ビルドに入らない)。
3体の絵を images.edit に渡し、紺の星空に3体が並ぶ 縦長の1枚絵を描かせる。
上の 8分の1 と 下の 4分の1 は 地の色だけにする(cardbattle.css の .cb-pack で「5まい いり」の帯と ロゴを重ねる)。

使い方(generator/ で):
    .\\.venv\\Scripts\\python.exe -m tools.make_pack_cover --dry-run            # API を呼ばない(料金0円)。プロンプトだけ
    .\\.venv\\Scripts\\python.exe -m tools.make_pack_cover --count 2            # 候補2枚
    .\\.venv\\Scripts\\python.exe -m tools.make_pack_cover --pick outputs/packcover_<日時> 2

--pick は えらんだ番号の絵を 780x1170 の WebP にして battle/public/assets/packs/pack-mascot.webp へ書き出す。
できたものは outputs/packcover_<日時>/(絵・log.json・index.html。パックの枠に重ねた見本つき)。料金は outputs/api_usage_log.jsonl に残す。
"""

from __future__ import annotations

import argparse
import base64
import html
import io
import json
import logging
import os
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path

from dotenv import load_dotenv
from PIL import Image

BASE_DIR = Path(__file__).resolve().parent.parent
REPO_DIR = BASE_DIR.parent
sys.path.insert(0, str(BASE_DIR))
load_dotenv(BASE_DIR / ".env", override=True)

from app.openai_client import get_client, get_image_timeout, is_dry_run  # noqa: E402
from app.pricing import read_usage, to_yen  # noqa: E402
from app.storage import append_usage_log  # noqa: E402

OUTPUTS = BASE_DIR / "outputs"
MONSTERS = REPO_DIR / "battle" / "source-art" / "mascots"
PACK_FILE = REPO_DIR / "battle" / "public" / "assets" / "packs" / "pack-mascot.webp"
LOGO_FILE = REPO_DIR / "battle" / "public" / "assets" / "monjan-title-logo.png"

# 1枚の料金の見こみ(円。絵3枚を渡す・1024x1536。じっさいの額は 返答のトークン数から出す)
# (2026年12月8日の medium は 実際に 1枚 約4.8円だった)
YEN_PER_IMAGE = {"low": 3.0, "medium": 5.0, "high": 12.0}
WORKERS = 2
# 書き出す大きさ(前の外装と同じ。パックは 260x400 の枠に cover で敷く)
EXPORT_SIZE = (780, 1170)

# 渡す絵(順番は プロンプトの 1枚目・2枚目・3枚目)
REFS = [
    ("wolf_bicycle.png", "1枚目:オオカミと 自転車が 合体した モンスター(灰色と 白の 毛に 赤と 黒の とがった よろい・"
     "肩と 背中に 自転車の タイヤ・前足に ハンドルと 赤い かぎづめ・赤い 目・紫の 闇の けむり)"),
    # 2026年12月16日の うちに トリケラトプス×パイナップル(triceratops_pineapple.webp)から 替えた(依頼者)
    ("jellyfish_strawberry.webp", "2枚目:クラゲと いちごが 合体した モンスター(すきとおった ピンクと 赤の かさが いちごの 実で"
     " 黄色い つぶ・かさの てっぺんに いちごの 緑の へた・大きな 赤い 目の にこにこ顔・"
     "すきとおった 触手の 先が 小さな いちご)"),
    ("bee_airplane.png", "3枚目:ハチと 飛行機が 合体した モンスター(白と 青の 飛行機の 胴体・窓の 列・青い 尾翼・"
     "すきとおった 4枚の 羽・触角の 先が ジェットエンジン・首の 白い ふわふわの 毛・青い 大きな 目)"),
]


def build_prompt() -> str:
    refs = "\n".join(f"- {text}" for _, text in REFS)
    return (
        "子供向けの カードバトルゲームの、カードパックの 外装の 絵を 1枚 描いて(縦長)。\n"
        "渡した 3枚の 絵の モンスター 3体を、1枚の 絵の中に いっしょに 描く。\n"
        f"{refs}\n"
        "3体の 形・色・合体の しかたは 渡した 絵と 同じにして、別の モンスターに 変えない。"
        "背景は 3枚とも 使わず、新しく 描く。\n"
        "\n構図:\n"
        "- 背景は 深い 紺色〜青の 星空(きらきらした 星と 淡い 星雲)。3体の うしろに やわらかい 光\n"
        "- 3体は 絵の まんなかに 集めて、迫力のある ポーズで 前へ 飛び出してくるように 並べる"
        "(まんなかの 手前に いちばん 大きく オオカミ、左うしろに ふわりと 浮かぶ クラゲ、"
        "右うしろの 少し 高い ところに 羽を 広げて 飛ぶ ハチ)\n"
        "- 絵の 上の 8分の1 と 下の 4分の1 には モンスターを 描かず、星空の 背景だけに する"
        "(あとで 文字の 帯を 重ねる)。モンスターは そのあいだに 収める\n"
        "- 3体とも 左右の はしで 大きく 切れないように する\n"
        "\n画風:2Dの アニメ調の ゲームの カードイラスト(セル塗り + やわらかい 光)。明るく かっこよく。\n"
        "\n守ること:\n"
        "- 文字・数字・ロゴ・マーク(文字のない 形だけの マークも)を 描かない\n"
        "- 人・実在の アニメ・ゲーム・企業の キャラクターを 描かない。実在の キャラクターに 似せない\n"
        "- 自転車・飛行機の メーカーの エンブレムや マークを 描かない\n"
    )


def load_refs() -> list[tuple[str, bytes, str]]:
    """渡す絵を PNG のバイトにする(透明の所は 白で うめる)。"""
    files = []
    for name, _ in REFS:
        img = Image.open(MONSTERS / name)
        if img.mode == "RGBA":
            base = Image.new("RGB", img.size, "white")
            base.paste(img, mask=img.getchannel("A"))
            img = base
        buf = io.BytesIO()
        img.convert("RGB").save(buf, "PNG")
        files.append((name, buf.getvalue(), "image/png"))
    return files


def generate_one(job: dict, refs: list, model: str, quality: str, out_dir: Path) -> dict:
    client = get_client(timeout=get_image_timeout())
    try:
        resp = client.images.edit(model=model, image=refs, prompt=job["prompt"],
                                  size="1024x1536", output_format="png", quality=quality, n=1)
    except Exception as e:
        job["error"] = f"{type(e).__name__}: {e}"
        print(f"  {job['file']}: 失敗 {job['error']}", flush=True)
        return job
    raw = base64.b64decode(resp.data[0].b64_json)
    (out_dir / job["file"]).write_bytes(raw)
    usage = read_usage(resp, model)
    job["cost_usd"] = usage.get("estimated_cost_usd") or 0.0
    print(f"  {job['file']}  約{to_yen(job['cost_usd']) or 0:.1f}円", flush=True)
    return job


def write_page(out_dir: Path, jobs: list[dict]) -> Path:
    """見くらべページ。絵そのものと、パックの枠(260x400・上の帯・下のロゴ)に重ねた見本を並べる。"""
    logo = LOGO_FILE.as_uri() if LOGO_FILE.is_file() else ""
    cards = []
    for j in jobs:
        if (out_dir / j["file"]).is_file():
            src = html.escape(j["file"])
            body = (f'<img class="raw" src="{src}">'
                    f'<div class="pack" style="background-image:url({src})"><span class="top">5まい いり</span>'
                    + (f'<img class="logo" src="{html.escape(logo)}">' if logo else "") + "</div>")
        else:
            body = f'<div class="none">{html.escape(j.get("error", "(まだ作っていない。--dry-run)"))}</div>'
        cards.append(f'<section><h2>#{j["n"]}</h2><div class="row">{body}</div></section>')
    page = out_dir / "index.html"
    page.write_text(
        '<!doctype html><meta charset="utf-8"><title>パックの外装</title><style>'
        'body{font-family:sans-serif;background:#1d2a22;color:#eee;margin:24px}'
        'section{margin:0 0 32px}.row{display:flex;gap:24px;align-items:flex-start}.raw{width:300px;border-radius:8px}'
        '.pack{position:relative;width:260px;height:400px;border:5px solid #1b1430;border-radius:16px;'
        'background:#0b1a4a center/cover no-repeat;box-shadow:0 0 0 4px #3fd68a,0 0 0 8px #1b1430}'
        '.top{position:absolute;left:-5px;right:-5px;top:-5px;height:46px;border:5px solid #1b1430;border-radius:16px 16px 4px 4px;'
        'background:linear-gradient(140deg,#0f7a64,#3fd68a);color:#fff;font-weight:bold;display:flex;align-items:center;justify-content:center}'
        '.logo{position:absolute;left:8%;width:84%;bottom:22px}'
        '.none{width:600px;padding:40px;background:#433;border-radius:8px}pre{white-space:pre-wrap}</style>'
        + "".join(cards)
        + f'<details><summary>プロンプト</summary><pre>{html.escape(jobs[0]["prompt"])}</pre></details>',
        encoding="utf-8")
    return page


def pick(folder: Path, n: str) -> None:
    src = folder / f"cover_{n}.png"
    if not src.is_file():
        raise SystemExit(f"絵がない:{src}")
    img = Image.open(src).convert("RGB")
    # 2:3 に切って(1024x1536 なら そのまま)前の外装と同じ大きさへ
    w, h = img.size
    tw = min(w, round(h * EXPORT_SIZE[0] / EXPORT_SIZE[1]))
    th = round(tw * EXPORT_SIZE[1] / EXPORT_SIZE[0])
    left, top = (w - tw) // 2, (h - th) // 2
    img = img.crop((left, top, left + tw, top + th)).resize(EXPORT_SIZE, Image.LANCZOS)
    img.save(PACK_FILE, "WEBP", quality=86, method=6)
    print(f"{src.name} → {PACK_FILE.relative_to(REPO_DIR)}({PACK_FILE.stat().st_size // 1024}KB)")


def main() -> None:
    logging.basicConfig(level=logging.WARNING)
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--count", type=int, default=2, help="候補の枚数(既定 2)")
    parser.add_argument("--quality", choices=("low", "medium", "high"), default="medium")
    parser.add_argument("--dry-run", action="store_true", help="API を呼ばない(プロンプトだけのページ)")
    parser.add_argument("--pick", nargs=2, metavar=("FOLDER", "N"), help="出力フォルダと えらんだ番号")
    args = parser.parse_args()

    if args.pick:
        folder = Path(args.pick[0])
        if not folder.is_absolute():
            folder = BASE_DIR / folder
        pick(folder, args.pick[1])
        return

    out_dir = OUTPUTS / f"packcover_{datetime.now():%Y%m%d_%H%M%S}"
    out_dir.mkdir(parents=True)
    prompt = build_prompt()
    jobs = [{"n": n + 1, "file": f"cover_{n + 1}.png", "prompt": prompt} for n in range(max(1, args.count))]
    print(f"{len(jobs)}枚・画質 {args.quality}・見こみ 約{len(jobs) * YEN_PER_IMAGE[args.quality]:.0f}円 → {out_dir}")

    if not args.dry_run:
        if is_dry_run():
            raise SystemExit(".env が からうち(DRY_RUN=true)です。API を呼ぶときは false にしてください")
        model = os.getenv("IMAGE_MODEL") or "gpt-image-2"
        refs = load_refs()
        with ThreadPoolExecutor(max_workers=WORKERS) as pool:
            jobs = list(pool.map(lambda j: generate_one(j, refs, model, args.quality, out_dir), jobs))
        total = sum(j.get("cost_usd", 0.0) for j in jobs)
        if total:
            append_usage_log(OUTPUTS, {"at": datetime.now().isoformat(timespec="seconds"),
                                       "cost_usd": round(total, 6), "note": f"パックの外装 {out_dir.name}"})
        print(f"合計 約{to_yen(total) or 0:.1f}円")

    (out_dir / "log.json").write_text(json.dumps(jobs, ensure_ascii=False, indent=1), encoding="utf-8")
    print(write_page(out_dir, jobs))


if __name__ == "__main__":
    main()
