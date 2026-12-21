"""案内役のマスコット「モンモン」の 四面図(前・左・うしろ・右)を 描く(2026年12月21日。依頼者と決めた)。

キャラクター設定資料(ポートフォリオ/キャラクター資料/)に 載せる。ゲームの絵(battle/ の素材)は 変えない。
いまの ふつうの絵(battle/public/assets/guide/mascot.webp)を 手本に images.edit へ渡し、
4つの向きを 1枚の 横長の絵に 並べて描かせる(1枚ずつだと 向きごとに 形・色が ずれやすいため)。

使い方(generator/ で):
    .\\.venv\\Scripts\\python.exe -m tools.make_guide_turnaround --dry-run       # API を呼ばない(料金0円)。プロンプトだけ
    .\\.venv\\Scripts\\python.exe -m tools.make_guide_turnaround --count 2       # 候補を描く(1枚 約15円の見こみ)

できたものは outputs/turnaround_<日時>/(絵・log.json・index.html)。料金は outputs/api_usage_log.jsonl に残す。
"""

from __future__ import annotations

import argparse
import base64
import html
import io
import json
import logging
import os
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

from PIL import Image

from tools.make_guide_mascot import EXPORTS, load_png
from tools.make_title_logo import OUTPUTS, is_opaque, key_out_flat

from app.openai_client import get_client, get_image_timeout, is_dry_run  # noqa: E402
from app.pricing import read_usage, to_yen  # noqa: E402
from app.storage import append_usage_log  # noqa: E402

SIZE = "1536x1024"
# 1枚の料金の見こみ(円。絵1枚を渡す・横長。じっさいの額は 返答のトークン数から出す)
YEN_PER_IMAGE = {"low": 4.0, "medium": 10.0, "high": 15.0}
WORKERS = 2


def build_prompt(gray: bool = False) -> str:
    background = ("背景は 単色の 灰色(#808080)で 塗りつぶし、キャラの外には 何も描かない"
                  if gray else
                  "背景は 透明にする。キャラの外には 何も描かない(地面・影・光の もや・粒・線・枠も 描かない)")
    return (
        "渡した 絵の キャラクター(子供向けゲームの 案内役の マスコット)の 四面図を 1枚に 描いて。"
        "ゲーム会社の キャラクター設定資料に 載せる ターンアラウンドの 絵。\n"
        "\n並べ方(左から 順に 4体。同じ キャラ・同じ 大きさ・足の裏を 同じ 高さに そろえ、間を 同じ だけ あけて 重ねない):\n"
        "1. 正面\n"
        "2. 左の 真横(キャラの 左の 側面が 見える。顔は 画面の 左を 向く)\n"
        "3. うしろ姿(真後ろ。目・口・ほっぺは 見えない)\n"
        "4. 右の 真横(キャラの 右の 側面が 見える。顔は 画面の 右を 向く)\n"
        "\nキャラは 渡した 絵と まったく 同じに する(形・色・つや・線・頭身・パーツの 位置):\n"
        "- 黄色〜オレンジの まんまるの からだ。上半分に 割れた たまごの からの ぼうし(ふちは ギザギザ)、"
        "下半分に 割れた たまごの からの カップ(ふちは ギザギザ)。からは クリーム色で 小さな ひび\n"
        "- からの ぼうしの 上に クリーム色の 角が 2本、そのあいだに 緑の 葉っぱが 1枚\n"
        "- からだの 黄色の 部分と からに オレンジの 丸い ぶち\n"
        "- 大きな きらきらの 黒い目・ピンクの ほっぺ・にっこりの 口(正面と 横だけ)\n"
        "- 短い 黄色の 手が 2本と、オレンジ〜黄色の 短い 足が 2本\n"
        "- うしろ姿でも 角・葉っぱ・からの ギザギザ・ぶちは 前と つながる 形で 描く\n"
        "\nポーズ:4体とも 同じ 気をつけの 立ち姿。手は 下ろして からだから 少し 離す(手を ふらない)。口は 閉じた にっこり。全身を 描く。\n"
        "\n画風:渡した 絵と 同じ 2Dの アニメ調。太い こげ茶の ふち線、明るく あざやか、なめらかな グラデーションと つや。\n"
        f"{background}。\n"
        "\n守ること:\n"
        "- 4体とも はしで 切れないように 少し 余白を とる\n"
        "- 文字・数字・英字・矢印・寸法の 線を 描かない\n"
        "- 会社・商品の ロゴや マーク(文字のない 形だけの マークも)を 描かない\n"
        "- 実在の アニメ・ゲーム・企業の キャラクターに 似せない\n"
    )


def generate_one(job: dict, ref: tuple, model: str, quality: str, out_dir) -> dict:
    """1枚作る。透明を受け付けなければ 灰色の地で もう1回描いて 地の色を抜く。"""
    client = get_client(timeout=get_image_timeout())
    try:
        resp = client.images.edit(model=model, image=[ref], prompt=job["prompt"], size=SIZE,
                                  background="transparent", output_format="png", quality=quality, n=1)
    except Exception as e:  # 透明を受け付けないモデル
        job["transparent_error"] = f"{type(e).__name__}: {e}"
        job["gray"] = True
        job["prompt"] = build_prompt(gray=True)
        try:
            resp = client.images.edit(model=model, image=[ref], prompt=job["prompt"], size=SIZE,
                                      output_format="png", quality=quality, n=1)
        except Exception as e2:
            job["error"] = f"{type(e2).__name__}: {e2}"
            print(f"  {job['file']}: 失敗 {job['error']}", flush=True)
            return job
    raw = base64.b64decode(resp.data[0].b64_json)
    (out_dir / job["raw_file"]).write_bytes(raw)
    img = Image.open(io.BytesIO(raw))
    if job.get("gray") or is_opaque(img):
        job["keyed"] = True
        img = key_out_flat(img)
    img.convert("RGBA").save(out_dir / job["file"])
    usage = read_usage(resp, model)
    job["cost_usd"] = usage.get("estimated_cost_usd") or 0.0
    note = "(地の色を抜いた)" if job.get("keyed") else ""
    print(f"  {job['file']}  約{to_yen(job['cost_usd']) or 0:.1f}円{note}", flush=True)
    return job


def write_page(out_dir, jobs: list[dict]) -> str:
    """見くらべページ。手本の絵と 候補を 白・市松・暗い地に 置いて 並べる。"""
    ref = EXPORTS["idle"].as_uri()
    parts = [f'<section><h2>手本(いまの ふつうの絵)</h2><div class="box white" style="width:300px"><img src="{html.escape(ref)}"></div></section>']
    for j in jobs:
        if (out_dir / j["file"]).is_file():
            s = html.escape(j["file"])
            parts.append(f'<section><h2>#{j["n"]}' + ("(地の色を抜いた)" if j.get("keyed") else "") + '</h2>'
                         f'<div class="box white"><img src="{s}"></div><div class="box check"><img src="{s}"></div>'
                         f'<div class="box dark"><img src="{s}"></div></section>')
        else:
            parts.append(f'<section><h2>#{j["n"]}</h2><div class="none">'
                         f'{html.escape(j.get("error", "(まだ作っていない。--dry-run)"))}</div></section>')
    page = out_dir / "index.html"
    page.write_text(
        '<!doctype html><meta charset="utf-8"><title>モンモンの 四面図</title><style>'
        'body{font-family:sans-serif;background:#222;color:#eee;margin:24px}section{margin:0 0 32px}'
        '.box{width:900px;border-radius:8px;margin:0 0 10px;overflow:hidden}.box img{width:100%;display:block}'
        '.white{background:#fff}.dark{background:#14213d}.check{background:repeating-conic-gradient(#bbb 0 25%,#eee 0 50%) 0 0/24px 24px}'
        '.none{width:600px;padding:40px;background:#433;border-radius:8px}pre{white-space:pre-wrap}</style>'
        + "".join(parts)
        + f'<details><summary>プロンプト</summary><pre>{html.escape(jobs[0]["prompt"])}</pre></details>',
        encoding="utf-8")
    return str(page)


def main() -> None:
    logging.basicConfig(level=logging.WARNING)
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--count", type=int, default=2, help="候補の枚数(既定 2)")
    parser.add_argument("--quality", choices=("low", "medium", "high"), default="high")
    parser.add_argument("--dry-run", action="store_true", help="API を呼ばない(プロンプトだけのページ)")
    args = parser.parse_args()

    out_dir = OUTPUTS / f"turnaround_{datetime.now():%Y%m%d_%H%M%S}"
    out_dir.mkdir(parents=True)
    prompt = build_prompt()
    jobs = [{"n": n + 1, "file": f"turnaround_{n + 1}.png", "raw_file": f"raw_turnaround_{n + 1}.png", "prompt": prompt}
            for n in range(max(1, args.count))]
    print(f"{len(jobs)}枚・画質 {args.quality}・{SIZE}・見こみ 約{len(jobs) * YEN_PER_IMAGE[args.quality]:.0f}円 → {out_dir}")

    if not args.dry_run:
        if is_dry_run():
            raise SystemExit(".env が からうち(DRY_RUN=true)です。API を呼ぶときは false にしてください")
        model = os.getenv("IMAGE_MODEL") or "gpt-image-2"
        ref = load_png(EXPORTS["idle"], "mascot.png")
        with ThreadPoolExecutor(max_workers=WORKERS) as pool:
            jobs = list(pool.map(lambda j: generate_one(j, ref, model, args.quality, out_dir), jobs))
        total = sum(j.get("cost_usd", 0.0) for j in jobs)
        if total:
            append_usage_log(OUTPUTS, {"at": datetime.now().isoformat(timespec="seconds"),
                                       "cost_usd": round(total, 6), "note": f"モンモンの 四面図 {out_dir.name}"})
        print(f"合計 約{to_yen(total) or 0:.1f}円")

    (out_dir / "log.json").write_text(json.dumps(jobs, ensure_ascii=False, indent=1), encoding="utf-8")
    print(write_page(out_dir, jobs))


if __name__ == "__main__":
    main()
