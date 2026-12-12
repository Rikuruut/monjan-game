"""導入の 案内役のマスコット(仮の名前「モンモン」)の絵を描く(2026年12月12日。依頼者と決めた)。

導入(battle/src/screens/IntroScreen.tsx)で 左下に立ち、吹き出しで 話す。絵は 2枚:
  ふつう(口を閉じた にっこり)と、口を開けた絵(話すあいだ かわりばんこに出す)。
1. ふつうの絵:タイトルロゴを 画風の手本に images.edit に渡し、候補を 何枚か描く
2. 口を開けた絵:えらんだ ふつうの絵を渡し、口だけを 変えて描かせる(--talk-from)
3. --pick で えらんだ絵を 720×720 の WebP にし、battle/public/assets/guide/ へ(ふつう = mascot.webp・口 = mascot-talk.webp)
   2枚が ずれないように、まわりは 切らずに 正方形のまま 縮める

使い方(generator/ で):
    .\\.venv\\Scripts\\python.exe -m tools.make_guide_mascot --dry-run                    # API を呼ばない(料金0円)。プロンプトだけ
    .\\.venv\\Scripts\\python.exe -m tools.make_guide_mascot --count 3                    # ふつうの絵の候補
    .\\.venv\\Scripts\\python.exe -m tools.make_guide_mascot --pick outputs/guide_<日時> 2
    .\\.venv\\Scripts\\python.exe -m tools.make_guide_mascot --talk-from outputs/guide_<日時> 2 --count 2
    .\\.venv\\Scripts\\python.exe -m tools.make_guide_mascot --pick outputs/guidetalk_<日時> 1 --as talk

できたものは outputs/guide_<日時>/(口は guidetalk_<日時>/。絵・log.json・index.html)。料金は outputs/api_usage_log.jsonl に残す。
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
from pathlib import Path

from PIL import Image

from tools.make_title_logo import BASE_DIR, LOGO_FILE, OUTPUTS, REPO_DIR, TITLE_BG, is_opaque, key_out_flat

from app.openai_client import get_client, get_image_timeout, is_dry_run  # noqa: E402
from app.pricing import read_usage, to_yen  # noqa: E402
from app.storage import append_usage_log  # noqa: E402

GUIDE_DIR = REPO_DIR / "battle" / "public" / "assets" / "guide"
EXPORTS = {"idle": GUIDE_DIR / "mascot.webp", "talk": GUIDE_DIR / "mascot-talk.webp"}
EXPORT_SIZE = 720
SIZE = "1024x1024"
# 1枚の料金の見こみ(円。絵1枚を渡す。じっさいの額は 返答のトークン数から出す)
YEN_PER_IMAGE = {"low": 3.0, "medium": 8.0, "high": 20.0}
WORKERS = 3

CHARACTER = (
    "- 小さくて まんまるの ぽっちゃりした からだ(頭と からだが ひとつの 丸)。大きさは 両手で 抱えられる くらい\n"
    "- 色は ロゴの「モ」の文字と 同じ:あざやかな オレンジ〜黄色の グラデーションに つやの ハイライト、"
    "ほっぺの あたりに 濃い オレンジの 丸い ぶち\n"
    "- 頭の上に クリーム色の 短い 角が 2本(ロゴの「モ」の 角と 同じ形)、そのあいだに 緑の 小さな 葉っぱが 1枚\n"
    "- 大きくて きらきらした 黒い目(白い ハイライト)・ピンクの ほっぺ・小さな 手と 短い 足\n"
    "- やさしくて 元気な 子供向けの 案内役。こわくない\n"
)


def build_prompt(gray: bool = False) -> str:
    background = ("背景は 単色の 灰色(#808080)で 塗りつぶし、キャラの外には 何も描かない"
                  if gray else
                  "背景は 透明にする。キャラの外には 何も描かない(地面・影・光の もや・粒も 描かない)")
    return (
        "子供向けゲーム「モンじゃん!」の 案内役の マスコットキャラクターを 1体 描いて。\n"
        "渡した 絵は ゲームの タイトルロゴ。画風・線・色・つやは この ロゴに そろえる(ロゴそのものは 描かない)。\n"
        "\nキャラ(この ゲームだけの オリジナル):\n"
        f"{CHARACTER}"
        "\nポーズ:正面から 少し ななめ。片手を 上げて 元気に 手を ふる。口は 閉じて にっこり。全身を 描く。\n"
        "\n画風:日本の 子供向けゲームの マスコット。2Dの アニメ調、太い こげ茶の ふち線、明るく あざやか、なめらかな グラデーション。\n"
        f"{background}。\n"
        "\n守ること:\n"
        "- キャラを 画面の まんなかに 大きく 置き、はしで 切れないように 少し 余白を とる\n"
        "- 文字・数字・英字を 描かない\n"
        "- 会社・商品の ロゴや マーク(文字のない 形だけの マークも)を 描かない\n"
        "- 実在の アニメ・ゲーム・企業の キャラクターに 似せない(オリジナルの デザインにする)\n"
    )


def build_talk_prompt(gray: bool = False) -> str:
    background = "背景は 単色の 灰色(#808080)で 塗りつぶす" if gray else "背景は 透明にする"
    return (
        "渡した 絵の キャラクターを、口だけ 変えて 描き直して。\n"
        "キャラの 形・色・ポーズ・手の位置・大きさ・画面の中の 位置・向き・線は 渡した 絵と まったく 同じにする。\n"
        "ちがうのは 口だけ:口を 大きく 開けて、楽しそうに しゃべっている(口の中は 赤〜ピンク、小さな 舌)。目も にっこりの まま。\n"
        f"{background}。キャラの外には 何も描かない。文字は 描かない。\n"
    )


def load_png(path: Path, name: str) -> tuple[str, bytes, str]:
    """渡す絵を PNG にする(透明の所は 灰色)。"""
    img = Image.open(path).convert("RGBA")
    base = Image.new("RGBA", img.size, (128, 128, 128, 255))
    base.alpha_composite(img)
    buf = io.BytesIO()
    base.convert("RGB").save(buf, "PNG")
    return (name, buf.getvalue(), "image/png")


def generate_one(job: dict, ref: tuple, model: str, quality: str, out_dir: Path) -> dict:
    """1枚作る。透明を受け付けなければ 灰色の地で もう1回描いて 地の色を抜く。"""
    client = get_client(timeout=get_image_timeout())
    talk = job["pose"] == "talk"
    try:
        resp = client.images.edit(model=model, image=[ref], prompt=job["prompt"], size=SIZE,
                                  background="transparent", output_format="png", quality=quality, n=1)
    except Exception as e:  # 透明を受け付けないモデル
        job["transparent_error"] = f"{type(e).__name__}: {e}"
        job["gray"] = True
        job["prompt"] = build_talk_prompt(gray=True) if talk else build_prompt(gray=True)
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


def write_page(out_dir: Path, jobs: list[dict], base: Path | None) -> Path:
    """見くらべページ。候補を 暗い地・市松・タイトルの背景に置いて並べる(口の絵は 元の絵と交互に動かす)。"""
    bg = TITLE_BG.as_uri() if TITLE_BG.is_file() else ""

    def row(src: str, title: str) -> str:
        s = html.escape(src)
        anim = ""
        if base is not None:
            b = html.escape(base.as_uri())
            anim = f'<div class="box check swap"><img src="{b}"><img class="talk" src="{s}"></div>'
        return (f'<section><h2>{html.escape(title)}</h2><div class="row">'
                f'<div class="box dark"><img src="{s}"></div><div class="box check"><img src="{s}"></div>'
                f'<div class="box title" style="background-image:url({html.escape(bg)})"><img src="{s}"></div>'
                f'{anim}</div></section>')

    parts = []
    if base is not None:
        parts.append(row(base.as_uri(), "元の絵(ふつう)"))
    for j in jobs:
        if (out_dir / j["file"]).is_file():
            parts.append(row(j["file"], f'#{j["n"]}' + ("(地の色を抜いた)" if j.get("keyed") else "")))
        else:
            parts.append(f'<section><h2>#{j["n"]}</h2><div class="none">'
                         f'{html.escape(j.get("error", "(まだ作っていない。--dry-run)"))}</div></section>')
    page = out_dir / "index.html"
    page.write_text(
        '<!doctype html><meta charset="utf-8"><title>案内役のマスコット</title><style>'
        'body{font-family:sans-serif;background:#222;color:#eee;margin:24px}section{margin:0 0 32px}'
        '.row{display:flex;gap:12px;flex-wrap:wrap}.box{position:relative;width:300px;height:300px;border-radius:8px;'
        'display:flex;align-items:center;justify-content:center;overflow:hidden}.box img{width:96%}'
        '.dark{background:#14213d}.check{background:repeating-conic-gradient(#bbb 0 25%,#eee 0 50%) 0 0/24px 24px}'
        '.title{background:#284 center/cover}.swap img{position:absolute}.swap .talk{animation:t .48s steps(1) infinite}'
        '@keyframes t{50%{opacity:0}}'
        '.none{width:600px;padding:40px;background:#433;border-radius:8px}pre{white-space:pre-wrap}</style>'
        + "".join(parts)
        + f'<details><summary>プロンプト</summary><pre>{html.escape(jobs[0]["prompt"])}</pre></details>',
        encoding="utf-8")
    return page


def pick(folder: Path, n: str, as_: str) -> None:
    head = "talk" if folder.name.startswith("guidetalk_") else "guide"
    src = folder / f"{head}_{n}.png"
    if not src.is_file():
        raise SystemExit(f"絵がない:{src}")
    img = Image.open(src).convert("RGBA")
    # モデルの透明は 中身が 250〜254 で ほんの少し透けるので、250 以上を 不透明にのばす
    img.putalpha(img.getchannel("A").point(lambda v: min(255, round(v * 255 / 250))))
    side = max(img.size)
    canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    canvas.alpha_composite(img, ((side - img.width) // 2, (side - img.height) // 2))
    canvas = canvas.resize((EXPORT_SIZE, EXPORT_SIZE), Image.LANCZOS)
    GUIDE_DIR.mkdir(parents=True, exist_ok=True)
    dest = EXPORTS[as_]
    canvas.save(dest, "WEBP", quality=90, method=6)
    print(f"{src.name} → {dest.relative_to(REPO_DIR)}({dest.stat().st_size // 1024}KB)")


def main() -> None:
    logging.basicConfig(level=logging.WARNING)
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--count", type=int, default=3, help="候補の枚数(既定 3)")
    parser.add_argument("--quality", choices=("low", "medium", "high"), default="high")
    parser.add_argument("--dry-run", action="store_true", help="API を呼ばない(プロンプトだけのページ)")
    parser.add_argument("--talk-from", nargs=2, metavar=("FOLDER", "N"), help="えらんだ ふつうの絵から 口を開けた絵を描く")
    parser.add_argument("--pick", nargs=2, metavar=("FOLDER", "N"), help="出力フォルダと えらんだ番号")
    parser.add_argument("--as", dest="as_", choices=tuple(EXPORTS), default="idle", help="--pick の書き出し先(idle = ふつう / talk = 口)")
    args = parser.parse_args()

    def folder_of(text: str) -> Path:
        path = Path(text)
        return path if path.is_absolute() else BASE_DIR / path

    if args.pick:
        pick(folder_of(args.pick[0]), args.pick[1], args.as_)
        return

    base: Path | None = None
    if args.talk_from:
        base = folder_of(args.talk_from[0]) / f"guide_{args.talk_from[1]}.png"
        if not base.is_file():
            raise SystemExit(f"絵がない:{base}")
    pose = "talk" if base else "idle"
    head = "talk" if base else "guide"
    out_dir = OUTPUTS / f"{'guidetalk' if base else 'guide'}_{datetime.now():%Y%m%d_%H%M%S}"
    out_dir.mkdir(parents=True)
    prompt = build_talk_prompt() if base else build_prompt()
    jobs = [{"n": n + 1, "pose": pose, "file": f"{head}_{n + 1}.png", "raw_file": f"raw_{head}_{n + 1}.png", "prompt": prompt}
            for n in range(max(1, args.count))]
    print(f"{len(jobs)}枚・画質 {args.quality}・見こみ 約{len(jobs) * YEN_PER_IMAGE[args.quality]:.0f}円 → {out_dir}")

    if not args.dry_run:
        if is_dry_run():
            raise SystemExit(".env が からうち(DRY_RUN=true)です。API を呼ぶときは false にしてください")
        model = os.getenv("IMAGE_MODEL") or "gpt-image-2"
        ref = load_png(base, "mascot.png") if base else load_png(LOGO_FILE, "monjan-title-logo.png")
        with ThreadPoolExecutor(max_workers=WORKERS) as pool:
            jobs = list(pool.map(lambda j: generate_one(j, ref, model, args.quality, out_dir), jobs))
        total = sum(j.get("cost_usd", 0.0) for j in jobs)
        if total:
            append_usage_log(OUTPUTS, {"at": datetime.now().isoformat(timespec="seconds"),
                                       "cost_usd": round(total, 6), "note": f"案内役のマスコット({pose}) {out_dir.name}"})
        print(f"合計 約{to_yen(total) or 0:.1f}円")

    (out_dir / "log.json").write_text(json.dumps(jobs, ensure_ascii=False, indent=1), encoding="utf-8")
    print(write_page(out_dir, jobs, base))


if __name__ == "__main__":
    main()
