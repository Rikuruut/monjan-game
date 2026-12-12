"""攻撃の型の絵(かみつき・きりさき など 8つの形)を作る(2026年12月12日。`design/attack-style.md` の 案B)。

型の攻撃は 近づいて当てるので、命中のところに 型の形(牙・爪あと・星形の衝撃 など)を出す。
いまは CSS の仮の形なので「地味で 分かりにくい」と言われた。そこで 形を AI で 白〜灰色の1枚絵に描き、
色は Python で 9タイプに染める(形 8つ × 候補2枚 = 16枚 描けば、72枚 そろう。タイプごとに描くと 72枚で 約220円)。

使い方(generator/ で):
    .\\.venv\\Scripts\\python.exe -m tools.make_attack_style_fx --dry-run          # API を呼ばない(料金0円)。プロンプトと見こみだけ
    .\\.venv\\Scripts\\python.exe -m tools.make_attack_style_fx --count 2          # 8つの形 × 2枚(約50円の見こみ。medium)
    .\\.venv\\Scripts\\python.exe -m tools.make_attack_style_fx --only bite,slash --count 1
    .\\.venv\\Scripts\\python.exe -m tools.make_attack_style_fx --pick outputs/attackstyle_<日時> bite=2 slash=1 ...
    .\\.venv\\Scripts\\python.exe -m tools.make_attack_style_fx --tint-test <白黒の絵.png>   # 染め方だけ見る(0円)

背景は make_attack_fx と同じく まず透明で頼み、だめなら 黒で描かせて 明るさで抜く。
--pick は えらんだ絵を 余白を詰めて 512px にし、9タイプの色に染めて battle/public/assets/fx/style/<型>-<タイプ>.webp へ。
かみつき は 上の牙・下の牙を 1枚に描かせ、上下の半分に分けて <bite-top|bite-bottom>-<タイプ>.webp にする(バトルで 上下から 閉じる)。
染め方:絵の明るさ L(0〜1)で、暗い所 = タイプの濃い色 → 中くらい = 明るい色 → いちばん明るい所 = 白(透明度は 元のまま)。
タイプの色は battle/src/styles/effects.css の --fx-a / --fx-b(下の TYPE_COLORS)を もとに、うすい色のタイプは TINT_OVERRIDE で濃くする。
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
from tools.make_attack_fx import YEN_PER_IMAGE, is_opaque, key_out_black  # noqa: E402

OUTPUTS = BASE_DIR / "outputs"
STYLE_DIR = REPO_DIR / "battle" / "public" / "assets" / "fx" / "style"
WORKERS = 3
EXPORT_SIZE = 512
GAMMA = 2.0  # 白へ寄る速さ(大きいほど いちばん明るい所だけ 白)
MID = 0.6    # この明るさまでは 濃い色 → 明るい色、そこから上で 白へ

# 型ごとの形。キーは バトルの AttackStyle(battle/src/types.ts)と同じ
SHAPES = {
    "bite": {
        "label": "かみつき",
        "shape": "上あごと 下あごの するどい 牙の列が、上下から がちっと かみ合う 瞬間。"
                 "上半分に 下向きの 牙の列、下半分に 上向きの 牙の列。あいだに 細い すきま。"
                 "牙のまわりに 小さな 衝撃の かけら",
    },
    "slash": {
        "label": "きりさき",
        "shape": "右上から 左下へ ななめに 走る、3本の 平行な するどい 爪あとの 光の筋。"
                 "筋は 中央が 太く 両はしが 細く とがる。筋のまわりに 小さな 火花",
    },
    "punch": {
        "label": "なぐり",
        "shape": "中心から 四方八方へ とがった 光が 飛び出す、大きな 星形の 衝撃の はじけ(コミックの 打撃の 形)。"
                 "外側に 衝撃波の 輪が 1つ",
    },
    "thrust": {
        "label": "つき",
        "shape": "左から 右へ まっすぐ のびる、先の とがった 槍のような 光の 一閃。"
                 "先端で 小さな 星形の 光が はじける。うしろに 速さの 線",
    },
    "sweep": {
        "label": "なぎはらい",
        "shape": "下から 上へ 大きく 振りぬいた、太い 三日月形の 斬撃の 光の弧(半円より 少し 大きい)。"
                 "弧の 内側に もう1本 細い 弧。弧の 先に 風の 筋",
    },
    "headbutt": {
        "label": "ずつき",
        "shape": "下から 上へ 突き上げる 衝撃。中心の 丸い 衝撃の はじけから、上向きの 太い 光の 線が 3本 立ちのぼる。"
                 "まわりに 小さな 星",
    },
    "dive": {
        "label": "きゅうこうか",
        "shape": "上から 地面へ 落ちてきた 着地の 衝撃。下のほうに 横に 広がる 楕円の 衝撃波の 輪と、"
                 "上へ はね上がる 土けむりと かけら。上から 下へ 落ちる 速さの 線",
    },
    "tackle": {
        "label": "たいあたり",
        "shape": "正面から ぶつかった 大きな 衝撃の 閃光。ぎざぎざの ふちの 大きな はじけと、"
                 "はね返る 衝撃波の 輪が 2重。左向きに 飛ぶ かけら",
    },
}

# タイプの色(--fx-a 明るい色 / --fx-b 濃い色)。battle/src/styles/effects.css と同じ
TYPE_COLORS = {
    "fire": ("#ffb02e", "#e0301e"),
    "water": ("#7fd8ff", "#1a6fd1"),
    "nature": ("#8fdc5a", "#F7A8C4"),
    "light": ("#fff6b0", "#ffc928"),
    "thunder": ("#fffbd0", "#ffe600"),
    "dark": ("#b48cff", "#3a1b6e"),
    "wind": ("#f4fff6", "#7ad9b8"),
    "earth": ("#e8cfa4", "#8a6a4a"),
    "neutral": ("#fff6d0", "#ff9f1c"),
}
# 染めるときだけの色(明るい色, 濃い色)。CSS の色は うすい(白い絵に重ねる前提)ので、
# 白黒の絵を染めると 光・雷・風・土・無 が ほぼ白になって 見分けられなかった。草の濃い色は 桃色(花びら)なので 緑に
TINT_OVERRIDE = {
    "nature": ("#8fdc5a", "#3f9a2e"),
    "light": ("#ffe680", "#e8a800"),
    "thunder": ("#fff04a", "#d9b000"),
    "wind": ("#9ff0d0", "#2fae86"),
    "earth": ("#e0b070", "#7a5230"),
    "neutral": ("#ffc868", "#ff8a00"),
}


def build_prompt(style: str, black: bool) -> str:
    """型ごとの 形だけを替える。色は あとで染めるので 白〜灰色で描かせる。"""
    background = ("背景は 完全な 黒一色(#000000)。背景に グラデーションを 出さない" if black
                  else "背景は 透明(何も描かない)")
    return (
        "子供向けの カードバトルゲームの、攻撃が 当たった瞬間の エフェクトの 素材を 1つ 描いて。\n"
        f"描くもの:{SHAPES[style]['shape']}。\n"
        "色は 白と 明るい灰色だけ(色を 付けない。あとで ゲームの中で 色を 付ける)。"
        "いちばん 強い所は 真っ白、ふちに向かって 灰色に。太くて はっきりした 形にして。\n"
        "画風は 2Dの アニメ調の ゲームエフェクト(くっきりした セル塗りの 形 + やわらかい 光)。迫力があって、ひと目で 形が 分かるように。\n"
        f"{background}。\n"
        "\n守ること:\n"
        "- エフェクト 1つだけを 画面の まんなかに 置き、はしで 切れないように 余白を とる\n"
        "- 生き物・キャラクター・人・顔・目・手・武器の 道具 を 描かない(エフェクトの 形だけ)\n"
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
        job["prompt"] = build_prompt(job["style"], black=True)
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


def _rgb(hex_color: str) -> tuple[int, int, int]:
    h = hex_color.lstrip("#")
    return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)


def _mix(a: tuple[int, int, int], b: tuple[int, int, int], t: float) -> tuple[int, int, int]:
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))  # type: ignore[return-value]


def tint_lut(theme: str) -> list[tuple[int, int, int]]:
    """明るさ 0〜255 → 色 の表。暗い = 濃い色 → 半分 = 明るい色 → 明るい = 白(γ で 白は いちばん明るい所だけ)。"""
    light, dark = TINT_OVERRIDE.get(theme, TYPE_COLORS[theme])
    a, b, white = _rgb(light), _rgb(dark), (255, 255, 255)
    lut = []
    for v in range(256):
        lum = v / 255
        if lum < MID:
            lut.append(_mix(b, a, lum / MID))
        else:
            lut.append(_mix(a, white, ((lum - MID) / (1 - MID)) ** GAMMA))
    return lut


def tint(img: Image.Image, theme: str) -> Image.Image:
    """白黒の絵を タイプの色に染める。透明度は 元のまま。"""
    rgba = img.convert("RGBA")
    lum = rgba.convert("L")
    lut = tint_lut(theme)
    r = lum.point([c[0] for c in lut])
    g = lum.point([c[1] for c in lut])
    b = lum.point([c[2] for c in lut])
    return Image.merge("RGBA", (r, g, b, rgba.getchannel("A")))


def trim_square(img: Image.Image) -> Image.Image:
    """中心は そのままにして 余白を詰め、正方形に切る(バトル側は 絵の中心で 広げる)。"""
    box = img.getchannel("A").point(lambda a: 255 if a > 8 else 0).getbbox()
    if not box:
        return img
    cx, cy = img.width / 2, img.height / 2
    half = max(cx - box[0], box[2] - cx, cy - box[1], box[3] - cy) + 8
    return img.crop((round(cx - half), round(cy - half), round(cx + half), round(cy + half)))


def split_bite(img: Image.Image) -> dict[str, Image.Image]:
    """かみつきの絵を 上の牙・下の牙に分ける。切る高さは 透明な行が いちばん多い 真ん中あたり(牙の すきま)。"""
    alpha = img.getchannel("A")
    w, h = img.size
    rows = [sum(1 for x in range(0, w, 4) if alpha.getpixel((x, y)) > 24) for y in range(h)]
    lo, hi = int(h * 0.35), int(h * 0.65)
    cut = min(range(lo, hi), key=lambda y: rows[y])
    top = Image.new("RGBA", img.size)
    bottom = Image.new("RGBA", img.size)
    top.paste(img.crop((0, 0, w, cut)), (0, 0))
    bottom.paste(img.crop((0, cut, w, h)), (0, cut))
    return {"bite-top": top, "bite-bottom": bottom}


def export(img: Image.Image, name: str, made: list[str]) -> None:
    """1つの形を 9タイプに染めて 書き出す。"""
    for theme in TYPE_COLORS:
        dst = STYLE_DIR / f"{name}-{theme}.webp"
        tint(img, theme).save(dst, "WEBP", quality=88, method=4)  # method=6 は 1枚 約22秒かかった
        made.append(f"{dst.name}({dst.stat().st_size // 1024}KB)")


def prepare(src: Path, style: str) -> dict[str, Image.Image]:
    """えらんだ絵を 512px にし、かみつきは 上下に分ける。"""
    img = trim_square(Image.open(src).convert("RGBA")).resize((EXPORT_SIZE, EXPORT_SIZE), Image.LANCZOS)
    return split_bite(img) if style == "bite" else {style: img}


def pick(folder: Path, choices: list[str]) -> None:
    """えらんだ絵(<型>=<番号>)を 9タイプに染めて battle/public/assets/fx/style/ へ。"""
    STYLE_DIR.mkdir(parents=True, exist_ok=True)
    for choice in choices:
        style, _, n = choice.partition("=")
        if style not in SHAPES or not n.isdigit():
            raise SystemExit(f"--pick の形は <型>=<番号>(例 bite=2):{choice}")
        src = folder / f"{style}_{n}.png"
        if not src.is_file():
            raise SystemExit(f"絵がない:{src}")
        made: list[str] = []
        for name, img in prepare(src, style).items():
            export(img, name, made)
        print(f"{src.name} → {STYLE_DIR.relative_to(REPO_DIR)}:{len(made)}枚")


def write_page(out_dir: Path, jobs: list[dict]) -> Path:
    """見くらべページ。白黒の元と、火・水・闇・無 に染めた見本を 暗い地に並べる。"""
    preview = ("fire", "water", "dark", "neutral")
    cards = []
    for j in jobs:
        src = out_dir / j["file"]
        if src.is_file():
            imgs = [f'<figure><img class="check" src="{html.escape(j["file"])}"><figcaption>元</figcaption></figure>']
            base = trim_square(Image.open(src).convert("RGBA")).resize((360, 360), Image.LANCZOS)
            for theme in preview:
                name = f"tint_{j['style']}_{j['n']}_{theme}.png"
                tint(base, theme).save(out_dir / name)
                imgs.append(f'<figure><img class="dark" src="{name}"><figcaption>{theme}</figcaption></figure>')
            body = "".join(imgs)
        else:
            body = f'<div class="none">{html.escape(j.get("error", "(まだ作っていない。--dry-run)"))}</div>'
        note = " ・黒を抜いた" if j.get("keyed") else ""
        cards.append(
            f'<section><h2>{html.escape(SHAPES[j["style"]]["label"])}({j["style"]}) #{j["n"]}'
            f'<small>{note}</small></h2><div class="row">{body}</div>'
            f'<details><summary>プロンプト</summary><pre>{html.escape(j["prompt"])}</pre></details></section>')
    page = out_dir / "index.html"
    page.write_text(
        '<!doctype html><meta charset="utf-8"><title>攻撃の型の絵</title><style>'
        'body{font-family:sans-serif;background:#1d2a22;color:#eee;margin:24px}'
        'section{margin:0 0 32px}.row{display:flex;gap:12px;flex-wrap:wrap}figure{margin:0}'
        '.row img{width:240px;border-radius:8px}figcaption{text-align:center;font-size:13px}'
        '.dark{background:#2c3e2f}.check{background:repeating-conic-gradient(#888 0 25%,#bbb 0 50%) 0 0/32px 32px}'
        'small{font-weight:normal;margin-left:8px;color:#fc8}'
        '.none{width:600px;padding:40px;background:#433;border-radius:8px}pre{white-space:pre-wrap}</style>'
        + "".join(cards), encoding="utf-8")
    return page


def tint_test(src: Path) -> None:
    """白黒の絵1枚を 9タイプに染めて 並べる(API なし)。"""
    out_dir = OUTPUTS / f"attackstyle_tint_{datetime.now():%Y%m%d_%H%M%S}"
    out_dir.mkdir(parents=True)
    base = trim_square(Image.open(src).convert("RGBA")).resize((320, 320), Image.LANCZOS)
    figs = []
    for theme in TYPE_COLORS:
        tint(base, theme).save(out_dir / f"{theme}.png")
        figs.append(f'<figure><img src="{theme}.png"><figcaption>{theme}</figcaption></figure>')
    page = out_dir / "index.html"
    page.write_text('<!doctype html><meta charset="utf-8"><style>body{background:#2c3e2f;color:#eee;'
                    'font-family:sans-serif;display:flex;flex-wrap:wrap;gap:12px}img{width:240px}'
                    'figure{margin:0;text-align:center}</style>' + "".join(figs), encoding="utf-8")
    print(page)


def main() -> None:
    logging.basicConfig(level=logging.WARNING)
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--only", help="作る型をカンマ区切りで(" + ", ".join(SHAPES) + "。既定 ぜんぶ)")
    parser.add_argument("--count", type=int, default=2, help="1つの型あたりの枚数(既定 2)")
    parser.add_argument("--quality", choices=("low", "medium", "high"), default="medium")
    parser.add_argument("--dry-run", action="store_true", help="API を呼ばない(プロンプトだけのページ)")
    parser.add_argument("--pick", nargs="+", metavar="FOLDER CHOICE", help="出力フォルダと <型>=<番号> …")
    parser.add_argument("--tint-test", metavar="PNG", help="白黒の絵1枚を 9タイプに染めて見る(API なし)")
    args = parser.parse_args()

    if args.tint_test:
        tint_test(Path(args.tint_test))
        return
    if args.pick:
        folder = Path(args.pick[0])
        if not folder.is_absolute():
            folder = BASE_DIR / folder
        pick(folder, args.pick[1:])
        return

    styles = list(SHAPES)
    if args.only:
        styles = [s.strip() for s in args.only.split(",") if s.strip() in SHAPES]
        if not styles:
            raise SystemExit("--only は " + ", ".join(SHAPES) + " から")

    out_dir = OUTPUTS / f"attackstyle_{datetime.now():%Y%m%d_%H%M%S}"
    out_dir.mkdir(parents=True)
    jobs = [{"style": s, "n": n + 1, "file": f"{s}_{n + 1}.png", "raw_file": f"raw_{s}_{n + 1}.png",
             "prompt": build_prompt(s, black=False)}
            for s in styles for n in range(max(1, args.count))]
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
                                       "cost_usd": round(total, 6), "note": f"攻撃の型の絵 {out_dir.name}"})
        print(f"合計 約{to_yen(total) or 0:.1f}円")

    (out_dir / "log.json").write_text(json.dumps(jobs, ensure_ascii=False, indent=1), encoding="utf-8")
    print(write_page(out_dir, jobs))


if __name__ == "__main__":
    main()
