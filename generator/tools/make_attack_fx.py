"""攻撃エフェクトの絵(タイプごとの 飛び道具・命中)を作る(2026年12月7日。火・雷 で試して、同じ日に 9タイプ ぜんぶ)。

バトルの攻撃は CSS の光の玉・輪・かけら と 粒(attackParticles.ts)で、形は どのタイプも ほぼ同じ。
そこに タイプごとの 背景が透明な1枚絵を重ね、GSAP で動かす(絵は止まった1枚・動きは バトル側)。
プロンプトは 型を1つにして、タイプごとの 色と中身だけ替える(残りのタイプも 同じ型で足せる)。

使い方(generator/ で):
    .\\.venv\\Scripts\\python.exe -m tools.make_attack_fx --dry-run              # API を呼ばない(料金0円)。プロンプトと見こみだけ
    .\\.venv\\Scripts\\python.exe -m tools.make_attack_fx --count 2              # 火・雷 × 飛び道具・命中 × 2枚
    .\\.venv\\Scripts\\python.exe -m tools.make_attack_fx --only fire --count 1 --quality high
    .\\.venv\\Scripts\\python.exe -m tools.make_attack_fx --pick outputs/attackfx_<日時> fire-projectile=2 fire-impact=1 ...

背景は まず 透明(background="transparent")で頼む。モデルが 透明を受け付けないときは 黒の背景で描かせ、
明るさを アルファにして抜く(炎・稲妻の光は これで抜ける)。透明で頼んでも 不透明の絵が返ったときも 同じく抜く。
--pick は えらんだ番号の絵を 512px の WebP にして battle/public/assets/fx/<タイプ>-<種>.webp へ書き出す。
できたものは outputs/attackfx_<日時>/(絵・log.json・index.html)。料金は outputs/api_usage_log.jsonl に残す。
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
FX_DIR = REPO_DIR / "battle" / "public" / "assets" / "fx"

# 1枚の料金の見こみ(円。写真なし・1024x1024。じっさいの額は 返答のトークン数から出す)
YEN_PER_IMAGE = {"low": 1.5, "medium": 3.1, "high": 7.0}
WORKERS = 3
# 書き出す WebP の長辺(舞台の上では 飛び道具 約200px・命中 約420px で見せる)
EXPORT_SIZE = 512

# タイプごとの 色と中身。キーは バトルの AttributeTheme(attributes.ts)と同じ
ELEMENTS = {
    "fire": {
        "label": "火",
        "colors": "あざやかな オレンジ・黄色・芯は 白に近い黄色、ふちに 少し赤",
        "projectile": "うずを巻いて 燃えさかる 丸い火の玉。うしろに 炎の尾が 短く たなびく",
        "impact": "中心から 四方八方へ はじける 炎の爆発。花びらのように 広がる 炎の舌と、飛び散る 火の粉",
    },
    "thunder": {
        "label": "雷",
        "colors": "まぶしい 黄色・レモン色・芯は 白、ふちに 少し 水色",
        "projectile": "ばちばちと 稲妻をまとった 光る エネルギーの玉。玉のまわりを ジグザグの 小さな稲妻が 走る",
        "impact": "中心の 白い光から 四方へ ジグザグの 稲妻が 何本も 走る 放電のはじけ。小さな 光の火花も 散る",
    },
    # 残りの7タイプ(同じ日。依頼者と決めた)
    "water": {
        "label": "水",
        "colors": "すきとおった 水色・あざやかな 青・芯は 白、ふちに 濃い青",
        "projectile": "うずを巻いて 回る 丸い 水の玉。まわりに 小さな 水しぶきと しずくが 飛ぶ",
        "impact": "中心から 王冠のように 四方へ はじける 大きな 水しぶき。丸い しずくが たくさん 飛び散る",
    },
    "nature": {
        "label": "草",
        "colors": "あざやかな 若葉の 緑・黄緑・芯は 白に近い 黄緑、ところどころに 桃色の 花びら",
        "projectile": "緑の 葉っぱと 桃色の 花びらが うずを巻いて 集まった 丸い 光の玉",
        "impact": "中心の 緑の光から 葉っぱと 花びらが 放射状に 勢いよく 舞い散る はじけ",
    },
    "light": {
        "label": "光",
        "colors": "まぶしい 白・やわらかい 金色・淡い 黄色",
        "projectile": "まぶしく 輝く 丸い 光の玉。中心から 十字の 光の筋が のび、まわりに きらきらした 星の つぶ",
        "impact": "中心の 白い光から 放射状に のびる 金色の 光の筋と、大きな 星形の 閃光。小さな 星の つぶも 散る",
    },
    "dark": {
        "label": "闇",
        "colors": "あざやかな 紫・すみれ色・芯は 深い 黒紫、ふちに 明るい 紫の光",
        "projectile": "ゆらゆら 燃える 紫の 闇のエネルギーの 丸い玉。まわりを 紫の 煙のような もやが 回る",
        "impact": "中心から 四方へ はじける 紫の 闇のエネルギー。とげのような 紫の 光の筋と 紫の もやが 広がる",
    },
    "wind": {
        "label": "風",
        "colors": "白・あざやかな ミントグリーン・淡い 水色",
        "projectile": "白と ミントグリーンの 風が 小さな 竜巻のように うずを巻いた 丸い玉。風の筋が らせんに 回る",
        "impact": "中心から 四方へ 飛ぶ 三日月形の 風の刃と、うずまく 風の筋の はじけ。小さな 葉っぱが 1〜2枚 舞う",
    },
    "earth": {
        "label": "土",
        "colors": "あたたかい 茶色・砂色・こげ茶、ふちに 少し オレンジ",
        "projectile": "ごつごつした 茶色の 岩の かたまり。まわりに 砂けむりと 小さな 石の かけらが 回る",
        "impact": "中心から 四方へ はじける 岩の かけらと、もくもくと 広がる 砂けむり。地面が 割れたような 衝撃",
    },
    "neutral": {
        "label": "無",
        "colors": "白・あたたかい オレンジ・淡い 黄色",
        "projectile": "白く 光る 星形の 衝撃の玉。まわりに オレンジの 光の輪が 回る",
        "impact": "中心から 広がる 白い 衝撃波の 輪と、とがった 星形の 閃光。オレンジの 光の つぶが 散る",
    },
}
KINDS = {"projectile": "飛び道具", "impact": "命中"}


def build_prompt(theme: str, kind: str, black: bool) -> str:
    """型は1つ。タイプの 色と中身・背景(透明 か 黒)だけを替える。"""
    e = ELEMENTS[theme]
    background = ("背景は 完全な 黒一色(#000000)。光と 影の グラデーションも 背景に 出さない" if black
                  else "背景は 透明(何も描かない)")
    return (
        "子供向けの カードバトルゲームの、攻撃エフェクトの 素材を 1つ 描いて。\n"
        f"描くもの:{e[kind]}。\n"
        f"色は {e['colors']}。\n"
        "画風は 2Dの アニメ調の ゲームエフェクト(セル塗り + やわらかい 光)。明るく 元気で、迫力のある 形にして。\n"
        f"{background}。\n"
        "\n守ること:\n"
        "- エフェクト 1つだけを 画面の まんなかに 置き、はしで 切れないように 余白を とる\n"
        "- 生き物・キャラクター・人・顔・目 を 描かない(エフェクトだけ)\n"
        "- 文字・数字・ロゴ・マーク(文字のない 形だけの マークも)を 描かない\n"
        "- 実在の アニメ・ゲームの 技や エフェクトに 似せない\n"
    )


def key_out_black(img: Image.Image) -> Image.Image:
    """黒の背景を 明るさで抜く:アルファ = いちばん明るい色の値、色は アルファで割って 元の明るさへ戻す。"""
    rgb = img.convert("RGB")
    out = Image.new("RGBA", rgb.size)
    src = rgb.load()
    dst = out.load()
    for y in range(rgb.height):
        for x in range(rgb.width):
            r, g, b = src[x, y]
            a = max(r, g, b)
            if a < 12:          # 黒に近い所は ぜんぶ透明(背景の ざらつきを消す)
                dst[x, y] = (0, 0, 0, 0)
                continue
            k = 255 / a
            dst[x, y] = (min(255, round(r * k)), min(255, round(g * k)), min(255, round(b * k)), a)
    return out


def is_opaque(img: Image.Image) -> bool:
    """透明の画素が ほとんど無い(= 透明で頼んでも 背景が描かれた)か。"""
    if img.mode != "RGBA":
        return True
    alpha = img.getchannel("A")
    transparent = sum(alpha.histogram()[:16])
    return transparent < img.width * img.height * 0.05


def generate_one(job: dict, model: str, quality: str, out_dir: Path) -> dict:
    """1枚作る。透明を受け付けなければ 黒の背景で もう1回(失敗した呼び出しは 料金がかからない)。"""
    client = get_client(timeout=get_image_timeout())
    resp = None
    try:
        resp = client.images.generate(model=model, prompt=job["prompt"], size="1024x1024",
                                      background="transparent", output_format="png", quality=quality, n=1)
    except Exception as e:  # 透明を受け付けないモデル
        job["transparent_error"] = f"{type(e).__name__}: {e}"
        job["black"] = True
        job["prompt"] = build_prompt(job["theme"], job["kind"], black=True)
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
    """見くらべページ。透明が分かるよう 暗い地と 市松の地の 両方に置く。"""
    cards = []
    for j in jobs:
        if (out_dir / j["file"]).is_file():
            img = (f'<img class="dark" src="{html.escape(j["file"])}">'
                   f'<img class="check" src="{html.escape(j["file"])}">')
        else:
            img = f'<div class="none">{html.escape(j.get("error", "(まだ作っていない。--dry-run)"))}</div>'
        note = " ・黒を抜いた" if j.get("keyed") else ""
        cards.append(
            f'<section><h2>{html.escape(ELEMENTS[j["theme"]]["label"])} の {html.escape(KINDS[j["kind"]])}'
            f' #{j["n"]}<small>{note}</small></h2><div class="row">{img}</div>'
            f'<details><summary>プロンプト</summary><pre>{html.escape(j["prompt"])}</pre></details></section>')
    page = out_dir / "index.html"
    page.write_text(
        '<!doctype html><meta charset="utf-8"><title>攻撃エフェクト</title><style>'
        'body{font-family:sans-serif;background:#1d2a22;color:#eee;margin:24px}'
        'section{margin:0 0 32px}.row{display:flex;gap:12px}.row img{width:360px;border-radius:8px}'
        '.dark{background:#123}.check{background:repeating-conic-gradient(#888 0 25%,#bbb 0 50%) 0 0/32px 32px}'
        'small{font-weight:normal;margin-left:8px;color:#fc8}'
        '.none{width:600px;padding:40px;background:#433;border-radius:8px}pre{white-space:pre-wrap}</style>'
        + "".join(cards), encoding="utf-8")
    return page


def pick(folder: Path, choices: list[str]) -> None:
    """えらんだ絵(<タイプ>-<種>=<番号>)を 余白を詰めて 512px の WebP にし、battle/public/assets/fx/ へ。"""
    FX_DIR.mkdir(parents=True, exist_ok=True)
    for choice in choices:
        name, _, n = choice.partition("=")
        theme, _, kind = name.partition("-")
        if theme not in ELEMENTS or kind not in KINDS or not n.isdigit():
            raise SystemExit(f"--pick の形は <タイプ>-<種>=<番号>(例 fire-impact=2):{choice}")
        src = folder / f"{theme}-{kind}_{n}.png"
        if not src.is_file():
            raise SystemExit(f"絵がない:{src}")
        img = Image.open(src).convert("RGBA")
        box = img.getchannel("A").point(lambda a: 255 if a > 8 else 0).getbbox()
        if box:
            # 中心は そのままにして 正方形に切る(バトル側は 絵の中心で 回す・広げる)
            cx, cy = img.width / 2, img.height / 2
            half = max(cx - box[0], box[2] - cx, cy - box[1], box[3] - cy) + 8
            img = img.crop((round(cx - half), round(cy - half), round(cx + half), round(cy + half)))
        img = img.resize((EXPORT_SIZE, EXPORT_SIZE), Image.LANCZOS)
        dst = FX_DIR / f"{theme}-{kind}.webp"
        img.save(dst, "WEBP", quality=88, method=6)
        print(f"{src.name} → {dst.relative_to(REPO_DIR)}({dst.stat().st_size // 1024}KB)")


def main() -> None:
    logging.basicConfig(level=logging.WARNING)
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--only", help="作るタイプをカンマ区切りで(" + ", ".join(ELEMENTS) + "。既定 ぜんぶ)")
    parser.add_argument("--kind", choices=tuple(KINDS), help="飛び道具 か 命中 の 片方だけ")
    parser.add_argument("--count", type=int, default=2, help="1つあたりの枚数(既定 2)")
    parser.add_argument("--quality", choices=("low", "medium", "high"), default="medium")
    parser.add_argument("--dry-run", action="store_true", help="API を呼ばない(プロンプトだけのページ)")
    parser.add_argument("--pick", nargs="+", metavar="FOLDER CHOICE", help="出力フォルダと <タイプ>-<種>=<番号> …")
    args = parser.parse_args()

    if args.pick:
        folder = Path(args.pick[0])
        if not folder.is_absolute():
            folder = BASE_DIR / folder
        pick(folder, args.pick[1:])
        return

    themes = list(ELEMENTS)
    if args.only:
        themes = [t.strip() for t in args.only.split(",") if t.strip() in ELEMENTS]
        if not themes:
            raise SystemExit("--only は " + ", ".join(ELEMENTS) + " から")
    kinds = [args.kind] if args.kind else list(KINDS)

    out_dir = OUTPUTS / f"attackfx_{datetime.now():%Y%m%d_%H%M%S}"
    out_dir.mkdir(parents=True)
    jobs = [{"theme": t, "kind": k, "n": n + 1, "file": f"{t}-{k}_{n + 1}.png", "raw_file": f"raw_{t}-{k}_{n + 1}.png",
             "prompt": build_prompt(t, k, black=False)}
            for t in themes for k in kinds for n in range(max(1, args.count))]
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
                                       "cost_usd": round(total, 6), "note": f"攻撃エフェクト {out_dir.name}"})
        print(f"合計 約{to_yen(total) or 0:.1f}円")

    (out_dir / "log.json").write_text(json.dumps(jobs, ensure_ascii=False, indent=1), encoding="utf-8")
    print(write_page(out_dir, jobs))


if __name__ == "__main__":
    main()
