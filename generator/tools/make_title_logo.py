"""タイトルロゴ「モンじゃん!」を 清書する(2026年12月10日。依頼者と決めた:今の構成のまま 清書)。

前のロゴ(battle/public/assets/monjan-title-logo.png。友人の作)は 256色に減色された PNG で、
背景の抜き方も 透明か不透明かの 2段だけだったため、グラデーションが段になり、ふちに 白いフチ・雲のカスが出ていた。
元の フル画質の絵は 残っていない。そこで 今のロゴを images.edit に 下書きとして渡し、同じ構成で 描き直させる。
背景は 透明(background="transparent")で頼む。モデルが 透明を受け付けない・背景を描いたときは
灰色の地で描かせて、画像の はしから つながる 灰色を 抜く。

使い方(generator/ で):
    .\\.venv\\Scripts\\python.exe -m tools.make_title_logo --dry-run                # API を呼ばない(料金0円)。プロンプトだけ
    .\\.venv\\Scripts\\python.exe -m tools.make_title_logo --count 3 --quality high
    .\\.venv\\Scripts\\python.exe -m tools.make_title_logo --pick outputs/titlelogo_<日時> 2
    .\\.venv\\Scripts\\python.exe -m tools.make_title_logo --kind card --count 3   # カード用(文字だけ)
    .\\.venv\\Scripts\\python.exe -m tools.make_title_logo --kind card --pick outputs/cardlogo_<日時> 1

--kind card(2026年12月10日):清書した タイトルロゴを 手本に、後ろの モンスター・帯・稲妻・星の ない 文字だけの版を描く。
--pick で まわりの透明を切って 幅1200 の static/card/logo.png(カードの 下の帯。高さ 7.2mm で置く)へ。
前のカードのロゴ(元は リポジトリ直下の カード用ロゴ.png・tools/make_card_logo.py)は archive/<日付>_before_card_logo/ に控える。
スマホのアイコンは この絵の「モ」から tools/make_phone_icons.py で作る。

--pick は えらんだ番号の絵を、まわりの透明を切って 2:1 の 1774x887(前のロゴと同じ大きさ)の
フルカラー RGBA PNG にし、battle/public/assets/monjan-title-logo.png と static/phone/logo.webp(幅720)へ書き出す。
前のロゴは archive/<日付>_before_title_logo/ に控える。
できたものは outputs/titlelogo_<日時>/(絵・log.json・index.html。暗い地・明るい地・タイトル画面の背景に置いた見本つき)。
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

from dotenv import load_dotenv
from PIL import Image, ImageChops, ImageDraw, ImageFilter

BASE_DIR = Path(__file__).resolve().parent.parent
REPO_DIR = BASE_DIR.parent
sys.path.insert(0, str(BASE_DIR))
load_dotenv(BASE_DIR / ".env", override=True)

from app.openai_client import get_client, get_image_timeout, is_dry_run  # noqa: E402
from app.pricing import read_usage, to_yen  # noqa: E402
from app.storage import append_usage_log  # noqa: E402

OUTPUTS = BASE_DIR / "outputs"
LOGO_FILE = REPO_DIR / "battle" / "public" / "assets" / "monjan-title-logo.png"
CARD_LOGO = BASE_DIR / "static" / "card" / "logo.png"
CARD_LOGO_WIDTH = 1200
# 種類ごとの 出力フォルダの頭・ファイル名の頭
KINDS = {"title": ("titlelogo", "logo"), "card": ("cardlogo", "cardlogo")}
PHONE_LOGO = BASE_DIR / "static" / "phone" / "logo.webp"
TITLE_BG = REPO_DIR / "battle" / "public" / "backgrounds" / "fantasy-title-soft.webp"

# 1枚の料金の見こみ(円。絵1枚を渡す・1536x1024。じっさいの額は 返答のトークン数から出す)
YEN_PER_IMAGE = {"low": 5.0, "medium": 12.0, "high": 30.0}
WORKERS = 3
# 書き出す大きさ(前のロゴと同じ。Scenery.tsx の Logo の width/height と そろえる)
EXPORT_SIZE = (1774, 887)
# 書き出すときの まわりの余白(ロゴの外接の箱に対する割合)
EXPORT_MARGIN = 0.03
PHONE_WIDTH = 720
# 灰色の地で描かせたときの 地の色と、抜くときの 色の差の ゆるさ
KEY_GRAY = (128, 128, 128)
KEY_THRESH = 40


def build_prompt(gray: bool = False, kind: str = "title") -> str:
    background = ("背景は 単色の 灰色(#808080)で 塗りつぶし、ロゴの外には 何も描かない"
                  if gray else
                  "背景は 透明にする。ロゴの外には 何も描かない(影・光の もや・雲・粒も 描かない)")
    if kind == "card":
        return build_card_prompt(background)
    return (
        "子供向けゲーム「モンじゃん!」の タイトルロゴを 清書して。\n"
        "渡した 絵は 今のロゴの 下書き。構成・文字・色・飾りは 同じにして、"
        "線と 塗りを くっきり きれいに 描き直す(ぼやけ・ざらつき・にじみ・汚れを なくす)。\n"
        "\n描くもの(下書きと 同じ):\n"
        "- 大きな 文字「モンじゃん!」。ぷっくりした 丸い 太い文字で、つやのある ハイライト。"
        "1文字ずつ 色が ちがう:「モ」は オレンジ(上に クリーム色の 角が 2本・左下に 濃い オレンジの 丸い ぶち)、"
        "「ン」は 黄緑(上に 緑の 葉っぱ 1枚)、「じ」は 水色(濁点は 白い 目玉 2つ)、「ゃ」は ピンク、"
        "「ん」は 紫、「!」は 黄色(赤い ひっかき傷 3本)\n"
        "- 文字は ぜんぶ 太い こげ茶の ふちで 囲み、その外を 白い ふちで ひとまとめに 囲む(ステッカーのように)\n"
        "- 文字の うしろに、紺色の 丸っこい モンスター(とがった 耳・黄色い つり目)が 顔を 出し、"
        "右に 白い 爪の ある 手を かかげる。モンスターも くっきり 描き、ぼかさない\n"
        "- 文字の うしろに 黄色い 稲妻と 星を 少し。どれも ロゴの まとまりから はみ出しすぎない\n"
        "- 下に 紺色の 帯(金の ふち・木の 板・両はしに 緑の 葉)。帯の 文字は 2行:"
        "1行目「生き物×モノで、」(白)、2行目「キミだけのモンスター誕生!」"
        "(「モンスター」だけ 黄色〜金、ほかは 白。白い字は こげ茶の ふち)\n"
        "\n画風:日本の 子供向けゲームの タイトルロゴ。2Dの アニメ調、明るく 元気で ポップ。"
        "色は あざやかで なめらかな グラデーション。\n"
        f"{background}。\n"
        "\n守ること:\n"
        "- 文字は 上に 書いた ものだけ。字を 正しく 書き、ほかの 文字・数字・英字を 足さない\n"
        "- ロゴ全体を 画面の まんなかに 置き、はしで 切れないように 余白を とる\n"
        "- 会社・商品の ロゴや マーク(文字のない 形だけの マークも)を 描かない\n"
        "- 実在の アニメ・ゲーム・企業の キャラクターや ロゴに 似せない\n"
    )


def build_card_prompt(background: str) -> str:
    """カード用:清書した タイトルロゴの 文字の部分だけを 横長に描き直す。"""
    return (
        "子供向けゲーム「モンじゃん!」の ロゴの、文字だけの 版を 描いて(カードの すみに 小さく 置く)。\n"
        "渡した 絵は 完成した タイトルロゴ。その中の 大きな 文字「モンじゃん!」だけを、同じ 字形・色・飾り・質感で 描く。\n"
        "\n描くもの:\n"
        "- 文字「モンじゃん!」の 1行だけ。横に まっすぐ 並べ、横長に 大きく\n"
        "- 飾りは 渡した 絵と 同じ:「モ」の 上の クリーム色の 角 2本と 左下の 丸い ぶち、「ン」の 緑の 葉っぱ、"
        "「じ」の 濁点の 白い 目玉 2つ、「!」の 赤い ひっかき傷 3本\n"
        "- 文字は ぜんぶ 太い こげ茶の ふちで 囲む。その外の 白い ふちは 描かない\n"
        "- 線と 塗りは くっきり、なめらかな グラデーションと つやの ハイライト\n"
        f"{background}。\n"
        "\n守ること:\n"
        "- 後ろの モンスター・爪の 手・稲妻・星・下の 帯・帯の 文字は 描かない(文字「モンじゃん!」だけ)\n"
        "- 文字は 正しく 書き、ほかの 文字・数字・英字を 足さない\n"
        "- 文字の まとまりを 画面の まんなかに 置き、はしで 切れないように 余白を とる\n"
        "- 会社・商品の ロゴや マークに 似せない\n"
    )


def load_ref() -> tuple[str, bytes, str]:
    """今のロゴを 下書きとして渡す PNG にする(透明の所は 灰色。白い ふちが 見えるように)。"""
    img = Image.open(LOGO_FILE).convert("RGBA")
    base = Image.new("RGBA", img.size, KEY_GRAY + (255,))
    base.alpha_composite(img)
    buf = io.BytesIO()
    base.convert("RGB").save(buf, "PNG")
    return ("monjan-title-logo.png", buf.getvalue(), "image/png")


def is_opaque(img: Image.Image) -> bool:
    """透明の画素が ほとんど無い(= 透明で頼んでも 背景が描かれた)か。"""
    if img.mode != "RGBA":
        return True
    transparent = sum(img.getchannel("A").histogram()[:16])
    return transparent < img.width * img.height * 0.05


def key_out_flat(img: Image.Image) -> Image.Image:
    """画像の はしから つながる 地の色(四すみの色)を 透明にする。境目は 1px ぼかす。

    ロゴは 白い ふちで 閉じているので、ロゴの中の 灰色っぽい所は 残る。
    """
    rgb = img.convert("RGB")
    w, h = rgb.size
    work = rgb.copy()
    marker = (255, 0, 255)
    corners = [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)]
    for x, y in corners + [(w // 2, 0), (w // 2, h - 1), (0, h // 2), (w - 1, h // 2)]:
        if work.getpixel((x, y)) != marker:
            ImageDraw.floodfill(work, (x, y), marker, thresh=KEY_THRESH)
    diff = ImageChops.difference(work, Image.new("RGB", (w, h), marker)).convert("L")
    outside = diff.point(lambda v: 255 if v == 0 else 0)
    alpha = ImageChops.invert(outside).filter(ImageFilter.GaussianBlur(1.0))
    out = rgb.convert("RGBA")
    out.putalpha(alpha)
    return out


def generate_one(job: dict, ref: tuple, model: str, quality: str, out_dir: Path) -> dict:
    """1枚作る。透明を受け付けなければ 灰色の地で もう1回(失敗した呼び出しは 料金がかからない)。"""
    client = get_client(timeout=get_image_timeout())
    try:
        resp = client.images.edit(model=model, image=[ref], prompt=job["prompt"], size="1536x1024",
                                  background="transparent", output_format="png", quality=quality, n=1)
    except Exception as e:  # 透明を受け付けないモデル
        job["transparent_error"] = f"{type(e).__name__}: {e}"
        job["gray"] = True
        job["prompt"] = build_prompt(gray=True, kind=job.get("kind", "title"))
        try:
            resp = client.images.edit(model=model, image=[ref], prompt=job["prompt"], size="1536x1024",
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


def write_page(out_dir: Path, jobs: list[dict]) -> Path:
    """見くらべページ。前のロゴと、候補を 暗い地・明るい地・市松・タイトルの背景に置いて並べる。"""
    bg = TITLE_BG.as_uri() if TITLE_BG.is_file() else ""

    def row(src: str, title: str) -> str:
        s = html.escape(src)
        return (f'<section><h2>{html.escape(title)}</h2><div class="row">'
                f'<div class="box dark"><img src="{s}"></div><div class="box light"><img src="{s}"></div>'
                f'<div class="box check"><img src="{s}"></div>'
                f'<div class="box title" style="background-image:url({html.escape(bg)})"><img src="{s}"></div>'
                f'<div class="box zoom"><img src="{s}"></div></div></section>')

    before = CARD_LOGO if jobs and jobs[0].get("kind") == "card" else LOGO_FILE
    parts = [row(before.as_uri(), "前のロゴ")]
    for j in jobs:
        if (out_dir / j["file"]).is_file():
            parts.append(row(j["file"], f'#{j["n"]}' + ("(地の色を抜いた)" if j.get("keyed") else "")))
        else:
            parts.append(f'<section><h2>#{j["n"]}</h2><div class="none">'
                         f'{html.escape(j.get("error", "(まだ作っていない。--dry-run)"))}</div></section>')
    page = out_dir / "index.html"
    page.write_text(
        '<!doctype html><meta charset="utf-8"><title>タイトルロゴの清書</title><style>'
        'body{font-family:sans-serif;background:#222;color:#eee;margin:24px}section{margin:0 0 32px}'
        '.row{display:flex;gap:12px;flex-wrap:wrap}.box{width:420px;height:230px;border-radius:8px;display:flex;'
        'align-items:center;justify-content:center;overflow:hidden}.box img{width:92%}'
        '.dark{background:#14213d}.light{background:#f4efe2}'
        '.check{background:repeating-conic-gradient(#bbb 0 25%,#eee 0 50%) 0 0/24px 24px}'
        '.title{background:#284 center/cover}.zoom img{width:260%;transform:translate(18%,-8%)}.zoom{background:#14213d}'
        '.none{width:600px;padding:40px;background:#433;border-radius:8px}pre{white-space:pre-wrap}</style>'
        + "".join(parts)
        + f'<details><summary>プロンプト</summary><pre>{html.escape(jobs[0]["prompt"])}</pre></details>',
        encoding="utf-8")
    return page


def fit_export(img: Image.Image) -> Image.Image:
    """まわりの透明を切り、余白をつけて 2:1 の EXPORT_SIZE の まんなかに置く。"""
    img = img.convert("RGBA")
    # モデルの透明は 中身が 250〜254 で ほんの少し透けるので、250 以上を 不透明にのばす(ふちの なめらかさは残す)
    img.putalpha(img.getchannel("A").point(lambda v: min(255, round(v * 255 / 250))))
    box = img.getchannel("A").point(lambda v: 255 if v > 8 else 0).getbbox()
    if box:
        img = img.crop(box)
    w, h = img.size
    tw, th = EXPORT_SIZE
    scale = min(tw * (1 - 2 * EXPORT_MARGIN) / w, th * (1 - 2 * EXPORT_MARGIN) / h)
    img = img.resize((round(w * scale), round(h * scale)), Image.LANCZOS)
    canvas = Image.new("RGBA", EXPORT_SIZE, (0, 0, 0, 0))
    canvas.alpha_composite(img, ((tw - img.width) // 2, (th - img.height) // 2))
    return canvas


def pick_card(src: Path) -> None:
    archive = BASE_DIR / "archive" / f"{datetime.now():%Y%m%d}_before_card_logo"
    archive.mkdir(parents=True, exist_ok=True)
    if CARD_LOGO.is_file() and not (archive / CARD_LOGO.name).exists():
        shutil.copy2(CARD_LOGO, archive / CARD_LOGO.name)
    img = Image.open(src).convert("RGBA")
    img.putalpha(img.getchannel("A").point(lambda v: min(255, round(v * 255 / 250))))
    box = img.getchannel("A").point(lambda v: 255 if v > 8 else 0).getbbox()
    if box:
        img = img.crop(box)
    if img.width > CARD_LOGO_WIDTH:
        img = img.resize((CARD_LOGO_WIDTH, round(img.height * CARD_LOGO_WIDTH / img.width)), Image.LANCZOS)
    img.save(CARD_LOGO, "PNG", optimize=True)
    print(f"{src.name} → {CARD_LOGO.relative_to(REPO_DIR)}({img.width}×{img.height}・{CARD_LOGO.stat().st_size // 1024}KB)")
    print(f"前のカードのロゴの控え:{archive.relative_to(REPO_DIR)}")


def pick(folder: Path, n: str, kind: str = "title") -> None:
    src = folder / f"{KINDS[kind][1]}_{n}.png"
    if not src.is_file():
        raise SystemExit(f"絵がない:{src}")
    if kind == "card":
        pick_card(src)
        return
    archive = BASE_DIR / "archive" / f"{datetime.now():%Y%m%d}_before_title_logo"
    archive.mkdir(parents=True, exist_ok=True)
    for f in (LOGO_FILE, PHONE_LOGO):
        if f.is_file() and not (archive / f.name).exists():
            shutil.copy2(f, archive / f.name)
    logo = fit_export(Image.open(src))
    logo.save(LOGO_FILE, "PNG", optimize=True)  # 減色しない(フルカラー + なめらかな透明)
    phone = logo.resize((PHONE_WIDTH, round(PHONE_WIDTH * logo.height / logo.width)), Image.LANCZOS)
    phone.save(PHONE_LOGO, "WEBP", quality=90, method=6)
    for f in (LOGO_FILE, PHONE_LOGO):
        print(f"{src.name} → {f.relative_to(REPO_DIR)}({f.stat().st_size // 1024}KB)")
    print(f"前のロゴの控え:{archive.relative_to(REPO_DIR)}")


def main() -> None:
    logging.basicConfig(level=logging.WARNING)
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--count", type=int, default=3, help="候補の枚数(既定 3)")
    parser.add_argument("--quality", choices=("low", "medium", "high"), default="high")
    parser.add_argument("--dry-run", action="store_true", help="API を呼ばない(プロンプトだけのページ)")
    parser.add_argument("--kind", choices=tuple(KINDS), default="title", help="title = タイトルロゴ / card = カード用(文字だけ)")
    parser.add_argument("--pick", nargs=2, metavar=("FOLDER", "N"), help="出力フォルダと えらんだ番号")
    args = parser.parse_args()

    if args.pick:
        folder = Path(args.pick[0])
        if not folder.is_absolute():
            folder = BASE_DIR / folder
        pick(folder, args.pick[1], args.kind)
        return

    folder_head, file_head = KINDS[args.kind]
    out_dir = OUTPUTS / f"{folder_head}_{datetime.now():%Y%m%d_%H%M%S}"
    out_dir.mkdir(parents=True)
    prompt = build_prompt(kind=args.kind)
    jobs = [{"n": n + 1, "kind": args.kind, "file": f"{file_head}_{n + 1}.png", "raw_file": f"raw_{file_head}_{n + 1}.png",
             "prompt": prompt}
            for n in range(max(1, args.count))]
    print(f"{len(jobs)}枚・画質 {args.quality}・見こみ 約{len(jobs) * YEN_PER_IMAGE[args.quality]:.0f}円 → {out_dir}")

    if not args.dry_run:
        if is_dry_run():
            raise SystemExit(".env が からうち(DRY_RUN=true)です。API を呼ぶときは false にしてください")
        model = os.getenv("IMAGE_MODEL") or "gpt-image-2"
        ref = load_ref()
        with ThreadPoolExecutor(max_workers=WORKERS) as pool:
            jobs = list(pool.map(lambda j: generate_one(j, ref, model, args.quality, out_dir), jobs))
        total = sum(j.get("cost_usd", 0.0) for j in jobs)
        if total:
            append_usage_log(OUTPUTS, {"at": datetime.now().isoformat(timespec="seconds"),
                                       "cost_usd": round(total, 6), "note": f"ロゴの清書({args.kind}) {out_dir.name}"})
        print(f"合計 約{to_yen(total) or 0:.1f}円")

    (out_dir / "log.json").write_text(json.dumps(jobs, ensure_ascii=False, indent=1), encoding="utf-8")
    print(write_page(out_dir, jobs))


if __name__ == "__main__":
    main()
