"""がったい中の「パワー MAX!」で 卵の うしろに 出す 属性の絵を作る(2026年12月14日。依頼者と決めた:③ 大の SVG の 線だけでは 地味)。

色連打で MAX に なった瞬間、卵の うしろに タイプごとの 背景が透明な1枚絵を 大きく出す(動きは effects.js)。
バトルの 命中の絵(make_attack_fx.py)とは 別に、「卵から 力が あふれ出る」形で 描かせる:
まんなか(卵が 手前に 来る所)は 明るい光だけにして、そこから 外・上へ 力が ひろがる。

使い方(generator/ で):
    .\\.venv\\Scripts\\python.exe -m tools.make_egg_max_fx --dry-run              # API を呼ばない(料金0円)。プロンプトと見こみだけ
    .\\.venv\\Scripts\\python.exe -m tools.make_egg_max_fx --count 2              # 9タイプ × 2枚(中画質で 約56円)
    .\\.venv\\Scripts\\python.exe -m tools.make_egg_max_fx --only fire,water --count 1
    .\\.venv\\Scripts\\python.exe -m tools.make_egg_max_fx --pick outputs/eggmaxfx_<日時> fire=2 water=1 ...

背景は 透明で頼み、受け付けない・不透明が 返ったときは 黒で描かせて 明るさで抜く(make_attack_fx と同じ)。
--pick は えらんだ番号の絵を 中心を保って 正方形に切り、1024px の WebP にして static/themes/fusion/aura/<タイプ>.webp へ。
できたものは outputs/eggmaxfx_<日時>/(絵・log.json・index.html。index.html は 本物の 卵の絵を 手前に 重ねて 見くらべる)。
料金は outputs/api_usage_log.jsonl に残す。
"""

from __future__ import annotations

import argparse
import base64
import html
import io
import json
import logging
import os
import shutil
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path

from PIL import Image

from tools.make_attack_fx import ELEMENTS as ATTACK_ELEMENTS, is_opaque, key_out_black  # .env も ここで 読む

BASE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE_DIR))

from app.openai_client import get_client, get_image_timeout, is_dry_run  # noqa: E402
from app.pricing import read_usage, to_yen  # noqa: E402
from app.storage import append_usage_log  # noqa: E402

OUTPUTS = BASE_DIR / "outputs"
FUSION_DIR = BASE_DIR / "static" / "themes" / "fusion"
AURA_DIR = FUSION_DIR / "aura"
EGG_DIR = FUSION_DIR / "eggs"

YEN_PER_IMAGE = {"low": 1.5, "medium": 3.1, "high": 7.0}   # 写真なし・1024x1024 の 見こみ
WORKERS = 3
EXPORT_SIZE = 1024   # 舞台の上では 約 800px で 見せる

# タイプごとの 中身。色は バトルの 攻撃の絵と そろえる(無だけ がったい中の ③ に 合わせて 銀)。キーは 卵の絵と 同じ
SHAPES = {
    "fire": "卵の うしろで 左右へ 大きく ひろがる 炎の翼と、上へ 高く 燃え上がる 炎の柱。まわりに 火の粉が 舞う",
    "water": "足もとから 王冠のように 立ち上がる 水の柱と、左右で うずを巻く 大きな 波。丸い しずくが 飛び散る",
    "nature": "卵の うしろに 大きく ひらく 花と、左右へ のびる 若葉・つる。花びらと 葉っぱが 舞い上がる",
    "thunder": "うしろの 光の輪から 上下左右へ 太い ジグザグの 稲妻が 何本も 走る。小さな 光の火花も 散る",
    "light": "うしろに 大きな 後光(光の輪)と、放射状に のびる 金色の 光の筋。きらきらした 星の つぶ",
    "dark": "卵の うしろで 左右へ ひろがる 紫の もやの翼と、とげのような 紫の 光の筋。うずまく 紫の もや",
    "wind": "卵を とりまいて 上へ 吹き上がる 竜巻のような 風の うずと、三日月形の 風の刃。小さな 葉っぱが 舞う",
    "earth": "足もとから 王冠のように せり上がる 岩の柱と、飛び散る 岩の かけら・もくもくと 広がる 砂けむり",
    "neutral": "うしろに 何重にも ひろがる 銀白の 衝撃の輪と、とがった 星形の 閃光。淡い 虹色の きらめき",
}
COLORS = {t: ATTACK_ELEMENTS[t]["colors"] for t in SHAPES}
COLORS["neutral"] = "白・銀色・淡い 虹色の きらめき"
LABELS = {t: ATTACK_ELEMENTS[t]["label"] for t in SHAPES}


def build_prompt(theme: str, black: bool) -> str:
    """型は1つ。タイプの 形と色・背景(透明 か 黒)だけを替える。"""
    background = ("背景は 完全な 黒一色(#000000)。光と 影の グラデーションも 背景に 出さない" if black
                  else "背景は 透明(何も描かない)")
    return (
        "子供向けの ゲームの、たまごが パワー全開に なった瞬間の 演出の 素材を 1つ 描いて。\n"
        "この絵の 手前の まんなかに あとから たまごを 重ねるので、たまごは 描かない。"
        "まんなか(幅の 3割・高さの 4割くらい)は 明るい 光の芯だけにして、そこから 力が 外へ・上へ あふれ出る 形にする。\n"
        f"描くもの:{SHAPES[theme]}。\n"
        f"色は {COLORS[theme]}。\n"
        "左右は ほぼ 対称に。画風は 2Dの アニメ調の ゲームエフェクト(セル塗り + やわらかい 光)。明るく 元気で、迫力のある 形にして。\n"
        f"{background}。\n"
        "\n守ること:\n"
        "- エフェクト 1つだけを 画面の まんなかに 置き、はしで 切れないように 余白を とる\n"
        "- たまご・生き物・キャラクター・人・顔・目 を 描かない(エフェクトだけ)\n"
        "- 文字・数字・ロゴ・マーク(文字のない 形だけの マークも)を 描かない\n"
        "- 実在の アニメ・ゲームの 技や エフェクトに 似せない\n"
    )


def generate_one(job: dict, model: str, quality: str, out_dir: Path) -> dict:
    """1枚作る。透明を受け付けなければ 黒の背景で もう1回(失敗した呼び出しは 料金がかからない)。"""
    client = get_client(timeout=get_image_timeout())
    try:
        resp = client.images.generate(model=model, prompt=job["prompt"], size="1024x1024",
                                      background="transparent", output_format="png", quality=quality, n=1)
    except Exception as e:  # 透明を受け付けないモデル
        job["transparent_error"] = f"{type(e).__name__}: {e}"
        job["black"] = True
        job["prompt"] = build_prompt(job["theme"], black=True)
        try:
            resp = client.images.generate(model=model, prompt=job["prompt"], size="1024x1024",
                                          output_format="png", quality=quality, n=1)
        except Exception as e2:
            job["error"] = f"{type(e2).__name__}: {e2}"
            print(f"  {job['file']}: 失敗 {job['error']}", flush=True)
            return job
    raw = base64.b64decode(resp.data[0].b64_json)
    (out_dir / job["raw_file"]).write_bytes(raw)
    img = Image.open(io.BytesIO(raw))
    if job.get("black") or is_opaque(img):
        job["keyed"] = True
        img = key_out_black(img)
    img.convert("RGBA").save(out_dir / job["file"])
    usage = read_usage(resp, model)
    job["cost_usd"] = usage.get("estimated_cost_usd") or 0.0
    note = "(黒を抜いた)" if job.get("keyed") else ""
    print(f"  {job['file']}  約{to_yen(job['cost_usd']) or 0:.1f}円{note}", flush=True)
    return job


def write_page(out_dir: Path, jobs: list[dict]) -> Path:
    """見くらべページ。がったい中に 近い 暗い緑の地に 絵を置き、その タイプの 卵を 手前に 重ねる(舞台の 大きさの 比で)。
    卵の絵は このフォルダへ 写す(ページだけで 開けるように)。"""
    eggs = out_dir / "eggs"
    eggs.mkdir(exist_ok=True)
    cards = []
    for j in jobs:
        egg = EGG_DIR / f"{j['theme']}.webp"
        if egg.is_file() and not (eggs / egg.name).is_file():
            shutil.copy(egg, eggs / egg.name)
        if (out_dir / j["file"]).is_file():
            src = html.escape(j["file"])
            body = (f'<div class="stage"><img class="fx" src="{src}"><img class="egg" src="eggs/{j["theme"]}.webp"></div>'
                    f'<img class="check" src="{src}">')
        else:
            body = f'<div class="none">{html.escape(j.get("error", "(まだ作っていない。--dry-run)"))}</div>'
        note = " ・黒を抜いた" if j.get("keyed") else ""
        cards.append(
            f'<section><h2>{html.escape(LABELS[j["theme"]])}({j["theme"]}) #{j["n"]}<small>{note}</small></h2>'
            f'<div class="row">{body}</div>'
            f'<details><summary>プロンプト</summary><pre>{html.escape(j["prompt"])}</pre></details></section>')
    page = out_dir / "index.html"
    page.write_text(
        '<!doctype html><meta charset="utf-8"><title>パワー MAX の 属性の絵</title><style>'
        'body{font-family:sans-serif;background:#1d2a22;color:#eee;margin:24px}'
        'section{margin:0 0 32px}.row{display:flex;gap:12px;align-items:center}'
        # 舞台 1920 の 中で 絵 約800px・卵 280×358 → ここでは 0.6倍(絵 480px・卵 168×215)
        '.stage{position:relative;width:480px;height:480px;border-radius:8px;'
        'background:radial-gradient(circle at 50% 60%,#3e7a4a,#173a2e 70%)}'
        '.stage .fx{position:absolute;inset:0;width:100%;height:100%}'
        '.stage .egg{position:absolute;left:50%;top:52%;width:168px;height:215px;transform:translate(-50%,-50%);object-fit:contain;clip-path:ellipse(47% 50% at 50% 52%)}'
        '.check{width:360px;border-radius:8px;background:repeating-conic-gradient(#888 0 25%,#bbb 0 50%) 0 0/32px 32px}'
        'small{font-weight:normal;margin-left:8px;color:#fc8}'
        '.none{width:600px;padding:40px;background:#433;border-radius:8px}pre{white-space:pre-wrap}</style>'
        '<h1>パワー MAX の 属性の絵(左:卵を 手前に 重ねた見本 / 右:絵だけ)</h1>'
        + "".join(cards), encoding="utf-8")
    return page


def pick(folder: Path, choices: list[str]) -> None:
    """えらんだ絵(<タイプ>=<番号>)を 中心を保って 正方形に切り、1024px の WebP にして static/themes/fusion/aura/ へ。"""
    AURA_DIR.mkdir(parents=True, exist_ok=True)
    for choice in choices:
        theme, _, n = choice.partition("=")
        if theme not in SHAPES or not n.isdigit():
            raise SystemExit(f"--pick の形は <タイプ>=<番号>(例 fire=2):{choice}")
        src = folder / f"{theme}_{n}.png"
        if not src.is_file():
            raise SystemExit(f"絵がない:{src}")
        img = Image.open(src).convert("RGBA")
        box = img.getchannel("A").point(lambda a: 255 if a > 8 else 0).getbbox()
        if box:
            # 中心は そのまま(卵の 中心と 合わせる)
            cx, cy = img.width / 2, img.height / 2
            half = max(cx - box[0], box[2] - cx, cy - box[1], box[3] - cy) + 8
            img = img.crop((round(cx - half), round(cy - half), round(cx + half), round(cy + half)))
        img = img.resize((EXPORT_SIZE, EXPORT_SIZE), Image.LANCZOS)
        dst = AURA_DIR / f"{theme}.webp"
        img.save(dst, "WEBP", quality=86, method=6)
        print(f"{src.name} → {dst.relative_to(BASE_DIR)}({dst.stat().st_size // 1024}KB)")


def main() -> None:
    logging.basicConfig(level=logging.WARNING)
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--only", help="作るタイプをカンマ区切りで(" + ", ".join(SHAPES) + "。既定 ぜんぶ)")
    parser.add_argument("--count", type=int, default=2, help="1タイプあたりの枚数(既定 2)")
    parser.add_argument("--quality", choices=("low", "medium", "high"), default="medium")
    parser.add_argument("--dry-run", action="store_true", help="API を呼ばない(プロンプトだけのページ)")
    parser.add_argument("--pick", nargs="+", metavar="FOLDER CHOICE", help="出力フォルダと <タイプ>=<番号> …")
    args = parser.parse_args()

    if args.pick:
        folder = Path(args.pick[0])
        if not folder.is_absolute():
            folder = BASE_DIR / folder
        pick(folder, args.pick[1:])
        return

    themes = list(SHAPES)
    if args.only:
        themes = [t.strip() for t in args.only.split(",") if t.strip() in SHAPES]
        if not themes:
            raise SystemExit("--only は " + ", ".join(SHAPES) + " から")

    out_dir = OUTPUTS / f"eggmaxfx_{datetime.now():%Y%m%d_%H%M%S}"
    out_dir.mkdir(parents=True)
    jobs = [{"theme": t, "n": n + 1, "file": f"{t}_{n + 1}.png", "raw_file": f"raw_{t}_{n + 1}.png",
             "prompt": build_prompt(t, black=False)}
            for t in themes for n in range(max(1, args.count))]
    print(f"{len(jobs)}枚・画質 {args.quality}・見こみ 約{len(jobs) * YEN_PER_IMAGE[args.quality]:.0f}円 → {out_dir}")

    if not args.dry_run:
        if is_dry_run():
            raise SystemExit(".env が からうち(DRY_RUN=true)です。API を呼ぶときは false にしてください")
        model = os.getenv("IMAGE_MODEL") or "gpt-image-2"
        with ThreadPoolExecutor(max_workers=WORKERS) as pool:
            jobs = list(pool.map(lambda j: generate_one(j, model, args.quality, out_dir), jobs))
        total = sum(j.get("cost_usd", 0.0) for j in jobs)
        if total:
            append_usage_log(OUTPUTS, {"at": datetime.now().isoformat(timespec="seconds"),
                                       "cost_usd": round(total, 6), "note": f"パワー MAX の 属性の絵 {out_dir.name}"})
        print(f"合計 約{to_yen(total) or 0:.1f}円")

    (out_dir / "log.json").write_text(json.dumps(jobs, ensure_ascii=False, indent=1), encoding="utf-8")
    print(write_page(out_dir, jobs))


if __name__ == "__main__":
    main()
