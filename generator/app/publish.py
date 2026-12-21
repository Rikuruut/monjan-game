"""公開版の「みんなの カード」(2026年12月10日。文化祭 2026年12月11日 用。依頼者と決めた)。API(OpenAI)は使わない。

プリンターが まだ届かないので、刷って手渡す代わりに、作ったカードを インターネット上の一覧で見られるようにする。
来場者のスマホは モバイル回線(会場の Wi-Fi には つながない)ので、会場の /gallery では 届かない。

- 置き場所は Cloudflare Pages(Direct Upload。無料・URL が変わらない)。展示 PC は 外から見えず、静的なサイトのフォルダを
  作って 変わったときだけ wrangler で上げる(変わった画像だけ 送られる)。PC を止めても サイトは残る
- 載せるのは「たたかう!」を押したモンスターの カードの表だけ(印は outputs/<フォルダ>/publish.json。routes/monsters.py の
  api_card_print が書く)。撮った写真・プロンプト・判定は 載せない。見本・通しの自動プレイ・撮り直し・CPU 用・古い outputs/ は 載せない
- カードの絵は GET /api/card-image/<id>(Edge で撮影。フォルダごとの鍵・作り直しの判定つき)を
  このサーバーへ頼んで作り、WebP に縮めて outputs/public-site/ に置く
- 1枚 隠すときは outputs/public-hidden.txt に フォルダ名か No. を1行(# から後ろは メモ)
- .env:
    PUBLISH_MODE   … off(既定)/ local(フォルダを作るだけ。/public-preview/ で見る)/ cloudflare(上げる)
    PUBLISH_PROJECT… Cloudflare Pages の プロジェクト名(英小文字・数字・-)
    PUBLISH_URL    … 公開の URL(QR に使う。空なら https://<PUBLISH_PROJECT>.pages.dev/)
    CLOUDFLARE_API_TOKEN・CLOUDFLARE_ACCOUNT_ID … wrangler が読む(コードに書かない)
- 同期登録済みの場合、PC B が一般公開を許可したカードを shared_gallery 経由で送り、PC AだけがPagesを更新する。
  以下のLAN転送と別図鑑の読み込みは、同期用プロファイル未登録の場合だけ使う。
- PC 2台で 展示するとき(2026年12月16日。依頼者と決めた。app/pc_link.py):Pages は 上げるたびに サイトを 丸ごと 置きかえるので、
  上げるのは 1台目(PC_LINK=main)だけ。2台目(PC_LINK=sub)は 自分の カードの絵を 会場の Wi-Fi ごしに
  1台目(MAIN_PC_URL)の /api/publish-inbox へ 届ける(outputs/public-inbox/)。1台目は 自分の カードと 届いた カードを まぜて 1つの サイトにする。
  No. は 1台目が 2台分を 1本の 通し番号で 出す(番号まちの カードは 番号が 付いてから 載せる)。合いことばは PC_LINK_KEY
- ほかの PC の ずかんも 並べる(2026年12月19日。依頼者と決めた:別の場所で 作っても 1つの ずかん(monjan-publish)で 見る・No. は かぶってよい):
  それぞれの PC は これまでどおり 自分の Cloudflare に 上げ、ページ(static/public-gallery/app.js)が ほかの PC の ずかんの cards.json も 読んで
  いっしょに 並べる(上げ直さないので 鍵の 共有も 上書きも ない)。cards.json に 書くのは:
    tag     … この PC の 印(.env の PUBLISH_TAG)。ほかの ずかんでは この PC の カードの 名前が <日付-No.>-<印> に なる
    sources … いっしょに 並べる ほかの ずかんの URL(.env の PUBLISH_ALSO。1段だけ 読む = ほかの ずかんの sources は 読まない)
    hide    … ほかの ずかんの カードで この ずかんでは 隠すもの(public-hidden.txt の <日付-No.>-<印> の 行)
    cards[].t … 作った 時刻(フォルダ名)。ずかんを まぜて 新しい順に 並べる
※ generator/CLAUDE.md の「みんなのカード」は「クラウドには上げない」と決めていた。文化祭のために 依頼者が変えた
  (学校の許可・いつ消すかは 依頼者が決める。取り下げは tools/unpublish_all)
"""

from __future__ import annotations

import hashlib
import io
import json
import logging
import os
import re
import shutil
import subprocess
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable
from datetime import datetime
from pathlib import Path
from typing import Any

from PIL import Image

from . import config
from .card import CARD_PNG_NAME, card_png_is_fresh
from .env import env_str
from .gallery import gallery_entries
from . import sharing, shared_gallery, cloud_sync
from .image_store import image_path
from .pc_link import KEY_HEADER as HUB_KEY_HEADER, link_key, link_role, main_pc_url
from .storage import RESULT_NAME

logger = logging.getLogger(__name__)

PUBLISH_MODES = ("off", "local", "cloudflare")
MARK_NAME = "publish.json"          # 「たたかう!」を押した印(この印のあるものだけ 載せる)
SITE_DIR_NAME = "public-site"       # outputs/ の下に作る 公開するフォルダ(中身は ぜんぶ 外に出てよいもの)
HIDDEN_NAME = "public-hidden.txt"   # 隠すカード(フォルダ名か No. を1行ずつ)
SITE_SOURCE = config.STATIC_DIR / "public-gallery"   # ページの元(index.html・app.js・style.css・robots.txt・_headers)
# ページで使う絵(スマホと同じ ロゴ・アプリ「モンじゃんずかん」の アイコン。tools/make_zukan_icons.py)。公開するフォルダへ 写す
SITE_ASSETS = {
    "logo.webp": config.STATIC_DIR / "phone" / "logo.webp",
    "favicon-32.png": config.STATIC_DIR / "phone" / "zukan-favicon-32.png",
    "apple-touch-icon.png": config.STATIC_DIR / "phone" / "zukan-apple-touch-icon.png",
    # ホーム画面に 追加したときの アイコン(manifest.webmanifest)
    "icon-192.png": config.STATIC_DIR / "phone" / "zukan-icon-192.png",
    "icon-512.png": config.STATIC_DIR / "phone" / "zukan-icon-512.png",
}

# 見出し・名前の字体(ゲームと同じ Dela Gothic One)。unicode-range の 小分けファイルなので、
# スマホは 使う字の分だけ 読む(全部で 約1.8MB・1回に 数十KB)。読めなければ 端末の字体のまま
FONT_SOURCE_CSS = config.STATIC_DIR / "vendor" / "fonts" / "phone.css"
FONT_FAMILY = "Dela Gothic One"
FONT_CSS_NAME = "fonts.css"
FONT_DIR_NAME = "fonts"

CARD_WIDTH = 900       # 大きく見せるカード(元の card.png は 1428px・約3MB)
THUMB_WIDTH = 360       # 一覧のカード
WEBP_QUALITY = 82
# ほぞん用(「カードを ほぞん」)。WebP は Android の 写真アプリで 開けない機種があるので JPEG(角の透明は 白)。
# 1枚 約370KB なので 見るときは 読まず、ほぞんの ボタンの前に 読む
SAVE_WIDTH = 1200
SAVE_QUALITY = 88
SAVE_BACKGROUND = (255, 255, 255)
THUMB_QUALITY = 78

# 2台目の PC から 届いた カード(2026年12月16日)。outputs/public-inbox/<日付-No.>.card(絵)と .json(名前など)
INBOX_DIR_NAME = "public-inbox"
INBOX_CARD_SUFFIX = ".card"
INBOX_MAX_BYTES = 12 * 1024 * 1024      # カードの絵は 約3MB
SLUG_PATTERN = re.compile(r"^\d{8}-\d{4}$")
CREATED_PATTERN = re.compile(r"^\d{8}_\d{6}$")
HUB_TIMEOUT_SECONDS = 30

# ほかの PC の ずかん(2026年12月19日)。印は 英小文字・数字 1〜8文字(公開の URL に 出るので 個人名を 入れない)
TAG_PATTERN = re.compile(r"^[a-z0-9]{1,8}$")
SOURCE_URL_PATTERN = re.compile(r"^https://[a-z0-9.-]+(?::\d{1,5})?/(?:[\w.~-]+/)*$", re.I)
MAX_SOURCES = 4
EXTERNAL_ID_PATTERN = re.compile(r"^\d{8}-\d{4}-[a-z0-9]{1,8}$")   # ほかの ずかんの カード(<日付-No.>-<印>)

SCAN_SECONDS = 10           # 印の付いたフォルダを 見に行く間かく
DEPLOY_GAP_SECONDS = 30     # 上げる間かく(Cloudflare Pages の無料は 月500回まで)
DEPLOY_TIMEOUT_SECONDS = 300   # はじめの1回は wrangler の取りこみ(npx)で 長くかかる
RENDER_TIMEOUT_SECONDS = 90    # カードの PNG(Edge で撮る。はじめの1回 約7秒)
PROJECT_PATTERN = re.compile(r"^[a-z0-9][a-z0-9-]{0,56}[a-z0-9]$")
WRANGLER = "wrangler@4"     # 版の大きい数を 固定する(npx が その中の 新しい版を使う)


def publish_mode() -> str:
    role = shared_gallery.role()
    if role and (role != "A" or not cloud_sync.env_flag("MONJAN_SYNC")):
        return "off"
    mode = env_str("PUBLISH_MODE", lower=True) or "off"
    return mode if mode in PUBLISH_MODES else "off"


def publish_project() -> str:
    return env_str("PUBLISH_PROJECT", lower=True)


def publish_url() -> str:
    if shared_gallery.role() in ("A","B"):
        return shared_gallery.SITE
    url = env_str("PUBLISH_URL")
    if url:
        return url if url.endswith("/") else url + "/"
    project = publish_project()
    return f"https://{project}.pages.dev/" if project else ""


def own_site_url() -> str:
    """この PC が 上げる サイトの URL(PUBLISH_URL が ほかの ずかんを 指していても、上げ先は PUBLISH_PROJECT)。"""
    project = publish_project()
    return f"https://{project}.pages.dev/" if project else ""


def publish_tag() -> str:
    if shared_gallery.role():
        return ""
    """この PC の 印(PUBLISH_TAG)。形が ちがえば 空。"""
    tag = env_str("PUBLISH_TAG", lower=True)
    return tag if TAG_PATTERN.match(tag) else ""


def _parse_sources() -> tuple[list[str], list[str]]:
    """PUBLISH_ALSO を 読む(使える URL, 使えない 書き方)。"""
    if shared_gallery.role():
        return [], []
    own = {u.lower() for u in (publish_url(), own_site_url()) if u}
    sources: list[str] = []
    bad: list[str] = []
    for raw in re.split(r"[\s,]+", env_str("PUBLISH_ALSO")):
        if not raw:
            continue
        url = raw if raw.endswith("/") else raw + "/"
        if not SOURCE_URL_PATTERN.match(url):
            bad.append(raw)
            continue
        if url.lower() in own or url.lower() in {s.lower() for s in sources}:
            continue
        sources.append(url)
    return sources[:MAX_SOURCES], bad


def publish_sources() -> list[str]:
    """いっしょに 並べる ほかの PC の ずかん(PUBLISH_ALSO。空白か , で 区切る)。https だけ・自分の サイトは 除く。"""
    return _parse_sources()[0]


def hidden_external(hidden: set[str] | None = None) -> list[str]:
    """ほかの ずかんの カードで 隠すもの(public-hidden.txt の <日付-No.>-<印> の 行)。"""
    hidden = read_hidden() if hidden is None else hidden
    own = f"-{publish_tag()}" if publish_tag() else ""
    # 自分の 印の 行は 自分の カード(public_entries で 隠す)
    return sorted(w for w in hidden if EXTERNAL_ID_PATTERN.match(w) and not (own and w.endswith(own)))


def link_problems() -> list[str]:
    """ほかの PC の ずかんと まとめる 設定の まちがい(起動の ログ・/api/publish-status)。"""
    if shared_gallery.role():
        return []
    problems = []
    raw_tag = env_str("PUBLISH_TAG", lower=True)
    if raw_tag and not publish_tag():
        problems.append(f"PUBLISH_TAG={raw_tag} は 使えません(英小文字・数字 1〜8文字)")
    for raw in _parse_sources()[1]:
        problems.append(f"PUBLISH_ALSO の {raw} は 使えません(https://<名前>.pages.dev/ の 形で 書く)")
    url = publish_url()
    own = own_site_url()
    # QR・ポスターが ほかの ずかん(まとめ先)を 指すのに 印が ないと、まとめ先の 同じ 日付-No. の カードが 開いてしまう
    if url and own and url.lower() != own.lower() and not publish_tag():
        problems.append(f"PUBLISH_URL が ほかの ずかん({url})を 指していますが PUBLISH_TAG が ありません"
                        "(「おうちで みる」の QR で ちがう カードが 開くことが あります。自分の サイトなら 気にしなくて よい)")
    return problems


def publish_hub() -> str:
    """(2台目の PC だけ)カードを 届ける 1台目の PC の URL(pc_link の MAIN_PC_URL)。空なら 自分で 上げる。"""
    return main_pc_url() if not shared_gallery.role() and link_role() == "sub" else ""


def hub_key() -> str:
    """届け先の 合いことば(pc_link の PC_LINK_KEY。2台で 同じ)。"""
    return link_key()


def site_base_url() -> str:
    """来場者が開く 一覧の URL。local は 会場の Wi-Fi から 手元の見本(/public-preview/)、cloudflare は 公開の URL。"""
    mode = publish_mode()
    if mode == "local":
        return f"http://{config.get_lan_ip()}:{config.PORT}/public-preview/"
    return publish_url() if mode == "cloudflare" else ""


def public_card_link(out_name: str) -> dict[str, str] | None:
    """その子の カードを 公開版で 開く URL(…#c=<日付-No.>)。カードゲットの「おうちで みる」QR・スマホの カードの画面に使う。

    載せる印が あり・隠していない ときだけ(「たたかう!」の直後は まだ 上がっていないが、URL は先に 決まる。
    ページは 届くまで 待って 自動で 開く)。公開が off・URL が ないときは None。
    この PC に 印(PUBLISH_TAG)が あれば # の 名前に 付ける(PUBLISH_URL の まとめ先の ずかんでは <日付-No.>-<印> で 並ぶ。
    自分の サイトで 開いても ページが 自分の 印を 外して 探す)。
    """
    if shared_gallery.role()=="B" and cloud_sync.env_flag("MONJAN_SYNC"):
        if sharing.decisions().get(out_name, ("",))[0]!="public":
            return None
        entry = next((e for e in public_entries() if e["id"]==out_name), None)
        if not entry:
            return None
        slug = shared_gallery.slug(out_name,entry["no"])
        return {"slug":slug,"url":shared_gallery.SITE+"#c="+slug}
    base = site_base_url()
    if not base:
        return None
    entry = next((e for e in public_entries() if e["id"] == out_name), None)
    if entry is None:
        return None
    slug = card_slug(entry)
    # 会場で 2台目(PC_LINK=sub)の あいだは 1台目が 印なしの 名前で 上げるので 付けない
    tag = "" if publish_hub() else publish_tag()
    return {"slug": slug, "url": f"{base}#c={slug}" + (f"-{tag}" if tag else "")}


def site_dir() -> Path:
    return config.OUTPUTS_DIR / SITE_DIR_NAME


def inbox_dir() -> Path:
    return config.OUTPUTS_DIR / INBOX_DIR_NAME


def _now() -> str:
    return datetime.now().isoformat(timespec="seconds")


# ---- 印 ----

def mark_for_publish(out_name: str) -> bool:
    """旧版と互換の参加記録を残す。Web掲載の許可は sharing で確認する。"""
    out_dir = config.OUTPUTS_DIR / out_name
    path = out_dir / MARK_NAME
    if path.is_file() or not out_dir.is_dir():
        return False
    try:
        path.write_text(json.dumps({"requested_at": _now()}, ensure_ascii=False), encoding="utf-8")
    except OSError as e:
        logger.warning("公開の印を 付けられませんでした(%s): %s", out_name, e)
        return False
    return True


def read_hidden() -> set[str]:
    """隠すカード(フォルダ名か No.。No. は 0 を取った数字で そろえる)。"""
    path = config.OUTPUTS_DIR / HIDDEN_NAME
    if not path.is_file():
        return set()
    hidden = set()
    for line in path.read_text(encoding="utf-8-sig").splitlines():
        word = line.split("#", 1)[0].strip()
        if not word:
            continue
        word = word.removeprefix("No.").removeprefix("no.").strip()
        hidden.add(str(int(word)) if word.isdigit() else word)
    return hidden


def card_slug(entry: dict[str, Any]) -> str:
    """公開の絵の名前・ページの # の名前(日付-No.。例 20261211-0007)。"""
    return f"{entry['id'][:8]}-{int(entry['no']):04d}"


def web_blocked(entry, hidden):
    if not isinstance(entry["no"], int):
        return True
    slug = card_slug(entry)
    tag = publish_tag()
    return bool({entry["id"], str(entry["no"]), slug} & hidden or (tag and f"{slug}-{tag}" in hidden))


def public_entries(outputs_dir: Path | None = None) -> list[dict[str, Any]]:
    """このPCのWeb許可済み作品。旧除外リストは引き続き優先する。"""
    outputs_dir = outputs_dir or config.OUTPUTS_DIR
    hidden = read_hidden()
    entries = []
    for e in sharing.visible(gallery_entries(outputs_dir), sharing.WEB):
        if web_blocked(e, hidden):
            continue
        entries.append(e)
    return entries


# ---- 2台目の PC から 届いた カード(1台目の側) ----

def save_inbox_card(slug: str, meta: dict[str, Any], data: bytes) -> dict[str, Any]:
    """届いた カードを outputs/public-inbox/ に 残す。おかしければ ValueError(理由)。残した 名前など を返す。"""
    if not SLUG_PATTERN.match(slug or ""):
        raise ValueError("カードの名前(日付-No.)が おかしい")
    if not data or len(data) > INBOX_MAX_BYTES:
        raise ValueError("絵が 空か 大きすぎる")
    try:
        with Image.open(io.BytesIO(data)) as im:
            im.verify()
    except Exception as e:
        raise ValueError(f"絵として 開けない: {e}") from e
    created = str(meta.get("created") or "")
    clean = {
        "slug": slug,
        "no": int(slug[9:]),
        "day": str(meta.get("day") or "")[:12],
        "name": str(meta.get("name") or "")[:20],
        "element": str(meta.get("element") or "")[:4],
        "created": created if CREATED_PATTERN.match(created) else slug[:8] + "_000000",
        "version": int(meta.get("version") or 0),
        "received_at": _now(),
    }
    folder = inbox_dir()
    folder.mkdir(parents=True, exist_ok=True)
    tmp = folder / f".{slug}.{os.getpid()}.tmp"
    tmp.write_bytes(data)
    os.replace(tmp, folder / (slug + INBOX_CARD_SUFFIX))
    # 名前など は 絵の あとに 書く(.json が あれば 絵も そろっている)
    tmp.write_text(json.dumps(clean, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, folder / (slug + ".json"))
    return clean


def _read_inbox() -> list[dict[str, Any]]:
    folder = inbox_dir()
    items = []
    for path in sorted(folder.glob("*.json")) if folder.is_dir() else []:
        if not SLUG_PATTERN.match(path.stem) or not (folder / (path.stem + INBOX_CARD_SUFFIX)).is_file():
            continue
        try:
            meta = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if isinstance(meta, dict):
            items.append({**meta, "slug": path.stem})
    return items


def inbox_numbers() -> list[int]:
    """届いている カードの No.(1台目の 番号の 帳面が 消えたときの 安全網。pc_link.NumberBook)。"""
    return [int(m.get("no") or 0) for m in _read_inbox()]


def inbox_versions() -> dict[str, int]:
    """届いている カード(日付-No. → 絵の版)。2台目が「どれを 届けるか」を 決めるのに 使う。"""
    return {m["slug"]: int(m.get("version") or 0) for m in _read_inbox()}


def inbox_entries() -> list[dict[str, Any]]:
    """届いた カードを build_site に渡す形で(隠したものは 出さない。隠すのは 1台目の public-hidden.txt に 日付-No. か No.)。"""
    hidden = read_hidden()
    entries = []
    for m in _read_inbox():
        no = int(m.get("no") or 0)
        if m["slug"] in hidden or str(no) in hidden:
            continue
        entries.append({
            "id": str(m.get("created") or m["slug"]),
            "slug": m["slug"],
            "no": no,
            "day": str(m.get("day") or ""),
            "name": str(m.get("name") or ""),
            "element": str(m.get("element") or ""),
            "source": inbox_dir() / (m["slug"] + INBOX_CARD_SUFFIX),
            "version": int(m.get("version") or 0),
        })
    return entries


def merge_entries(local: list[dict[str, Any]], inbox: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """この PC の カードと 届いた カードを 新しい順に まぜる。同じ 日付-No. は この PC のものを 残す。"""
    if not inbox:
        return local
    slugs = {card_slug(e) for e in local}
    extra = []
    for e in inbox:
        if e["slug"] in slugs:
            logger.warning("届いた カード %s は この PC の カードと 同じ No. なので 載せません(2台を つないでいない(PC_LINK=off)・1台目の outputs/ を 片づけた など)", e["slug"])
            continue
        extra.append(e)
    return sorted(local + extra, key=lambda e: e["id"], reverse=True)


# ---- 1台目へ 届ける(2台目の側) ----

def hub_list(hub: str) -> dict[str, int]:
    """1台目に もう 届いている カード(日付-No. → 絵の版)。"""
    req = urllib.request.Request(hub + "/api/publish-inbox", headers={HUB_KEY_HEADER: hub_key()})
    with urllib.request.urlopen(req, timeout=HUB_TIMEOUT_SECONDS) as res:
        cards = json.loads(res.read().decode("utf-8")).get("cards") or {}
    return {str(k): int(v) for k, v in cards.items()}


def hub_send(hub: str, slug: str, meta: dict[str, Any], data: bytes) -> None:
    """カード1枚を 1台目へ 送る(名前など は URL に・絵は 本文に)。"""
    query = urllib.parse.urlencode({k: str(v) for k, v in meta.items()})
    req = urllib.request.Request(
        f"{hub}/api/publish-inbox/{slug}?{query}", data=data, method="POST",
        headers={HUB_KEY_HEADER: hub_key(), "Content-Type": "application/octet-stream"},
    )
    with urllib.request.urlopen(req, timeout=HUB_TIMEOUT_SECONDS) as res:
        res.read()


# ---- カードの絵 ----

def render_card_png(out_name: str) -> None:
    """このサーバーの /api/card-image に頼んでカードを作る(鍵・作り直しの判定を共用)。"""
    url = f"http://127.0.0.1:{config.PORT}/api/card-image/{out_name}"
    with urllib.request.urlopen(url, timeout=RENDER_TIMEOUT_SECONDS) as res:
        res.read()


def _save_webp(src: Path, dest: Path, width: int, quality: int) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(src) as im:
        im = im.convert("RGBA")
        if im.width > width:
            im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
        tmp = dest.with_name(f".{dest.name}.{os.getpid()}.tmp")
        im.save(tmp, format="WEBP", quality=quality, method=4)
    os.replace(tmp, dest)


def _save_jpeg(src: Path, dest: Path, width: int, quality: int) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(src) as im:
        im = im.convert("RGBA")
        if im.width > width:
            im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
        flat = Image.new("RGB", im.size, SAVE_BACKGROUND)
        flat.paste(im, mask=im.getchannel("A"))
        tmp = dest.with_name(f".{dest.name}.{os.getpid()}.tmp")
        flat.save(tmp, format="JPEG", quality=quality, optimize=True)
    os.replace(tmp, dest)


def _copy_if_changed(src: Path, dest: Path) -> None:
    if dest.is_file() and dest.read_bytes() == src.read_bytes():
        return
    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(src, dest)


def _write_if_changed(dest: Path, text: str) -> None:
    if dest.is_file() and dest.read_text(encoding="utf-8") == text:
        return
    dest.write_text(text, encoding="utf-8")


_FONT_FACE = re.compile(r"@font-face\s*\{[^}]*\}")
_FONT_URL = re.compile(r"url\(/static/vendor/fonts/files/([\w.-]+\.woff2)\)")


def build_fonts(dest: Path, source_css: Path = FONT_SOURCE_CSS) -> str:
    """見出しの字体を 公開するフォルダへ 写す(fonts.css と fonts/*.woff2)。書いた CSS を返す(ないときは 空)。

    10秒ごとに 呼ばれるので、字体のファイルは ないか 大きさが ちがうときだけ 写す。
    """
    if not source_css.is_file():
        return ""
    faces = [f for f in _FONT_FACE.findall(source_css.read_text(encoding="utf-8")) if FONT_FAMILY in f]
    files_dir = source_css.parent / "files"
    out_dir = dest / FONT_DIR_NAME
    kept: list[str] = []
    for face in faces:
        m = _FONT_URL.search(face)
        if not m or not (files_dir / m.group(1)).is_file():
            continue
        src = files_dir / m.group(1)
        target = out_dir / src.name
        if not target.is_file() or target.stat().st_size != src.stat().st_size:
            out_dir.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(src, target)
        face = _FONT_URL.sub(lambda mm: f"url({FONT_DIR_NAME}/{mm.group(1)})", face)
        # 読みこむあいだ 端末の字体で 出してから 切りかえる(swap)と、見出しが 一瞬 ちがう字で 出る。
        # block は 読みこむまで(最大 約3秒)字を 隠し、読めたら この字体で 出す
        kept.append(re.sub(r"font-display:\s*\w+", "font-display: block", face))
    css = "\n".join(kept) + ("\n" if kept else "")
    if css:
        _write_if_changed(dest / FONT_CSS_NAME, css)
    return css


def build_site(entries: list[dict[str, Any]], dest: Path | None = None) -> dict[str, Any]:
    """保存したカードから公開用フォルダを作る。中身の目印(signature)と枚数を返す。

    出すのは カードの絵(見る用・一覧用の WebP と ほぞん用の JPEG)と 名前・タイプ・No.・日付だけ。写真・プロンプト・判定は 出さない。
    """
    dest = dest or site_dir()
    dest.mkdir(parents=True, exist_ok=True)
    for path in SITE_SOURCE.iterdir():
        if path.is_file():
            _copy_if_changed(path, dest / path.name)
    for name, src in SITE_ASSETS.items():
        if src.is_file():
            _copy_if_changed(src, dest / name)
    font_css = build_fonts(dest)

    cards = []
    keep: set[str] = set()
    try:
        before = json.loads((dest/"cards.json").read_bytes())
        versions = {c["id"]:c["card"] for c in before["cards"]}
    except (OSError, ValueError, TypeError, KeyError):
        versions = {}
    for e in entries:
        # 届いた カード(inbox_entries)は 絵の場所・名前・版を 持っている
        source = e.get("source") or image_path(config.OUTPUTS_DIR / e["id"] / CARD_PNG_NAME)
        if not source.is_file():
            continue
        slug = e.get("slug") or card_slug(e)
        full = dest / "cards" / f"{slug}.webp"
        thumb = dest / "thumbs" / f"{slug}.webp"
        save = dest / "save" / f"{slug}.jpg"
        for out, width, quality in ((full, CARD_WIDTH, WEBP_QUALITY), (thumb, THUMB_WIDTH, THUMB_QUALITY), (save, SAVE_WIDTH, SAVE_QUALITY)):
            changed = e.get("version") and versions.get(slug) != f"cards/{slug}.webp?v={e['version']}"
            if changed or not out.is_file() or out.stat().st_mtime < source.stat().st_mtime:
                (_save_jpeg if out.suffix == ".jpg" else _save_webp)(source, out, width, quality)
        # 絵が作り直されたら URL を変える(スマホに 前の絵が 残らないように)
        version = e.get("version") or int(source.stat().st_mtime)
        keep.add(slug)
        card = {
            "id": slug,
            "no": int(e["no"]),
            "day": e["day"],
            "name": e["name"],
            "element": e["element"],
            "card": f"cards/{slug}.webp?v={version}",
            "thumb": f"thumbs/{slug}.webp?v={version}",
            "save": f"save/{slug}.jpg?v={version}",
        }
        # 作った 時刻(ほかの PC の ずかんと まぜて 新しい順に 並べる。2026年12月19日)
        if CREATED_PATTERN.match(str(e["id"])):
            card["t"] = e["id"]
        cards.append(card)
    # 隠した・消したカードの絵は 消す(次に上げると サイトからも消える)
    for folder, pattern in (("cards", "*.webp"), ("thumbs", "*.webp"), ("save", "*.jpg")):
        for path in (dest / folder).glob(pattern) if (dest / folder).is_dir() else []:
            if path.stem not in keep:
                path.unlink(missing_ok=True)

    # 取り下げた画像は以前のクエリ付きURLからも開けないようにする。
    redirects = dest / "_redirects"
    lines = redirects.read_text(encoding="utf-8").splitlines() if redirects.exists() else []
    paths = (("cards","webp"),("thumbs","webp"),("save","jpg"))
    restored = {f"/{folder}/{key}.{ext} / 302" for key in keep for folder,ext in paths}
    rules = [line for line in lines if line not in restored]
    for key in sorted(versions.keys() - keep):
        if re.fullmatch(r"[a-zA-Z0-9_-]+", key):
            for folder,ext in paths:
                rule = f"/{folder}/{key}.{ext} / 302"
                if rule not in rules:
                    rules.append(rule)
    if rules != lines:
        redirects.write_text("".join(line+"\n" for line in rules), encoding="utf-8")

    # ほかの PC の ずかんを いっしょに 並べる 決まり(2026年12月19日。ページが 読む)
    links = {"tag": publish_tag(), "sources": publish_sources(), "hide": hidden_external()}
    body = json.dumps({"cards": cards, **links}, ensure_ascii=False, sort_keys=True)
    signature = hashlib.sha256(body.encode("utf-8"))
    for path in sorted(SITE_SOURCE.iterdir()):
        if path.is_file():
            signature.update(path.read_bytes())
    # ロゴ・アイコンも 目印に入れる(ロゴだけ 差しかえたときも 上げ直すように。2026年12月10日)
    for name, src in sorted(SITE_ASSETS.items()):
        if src.is_file():
            signature.update(name.encode("utf-8") + src.read_bytes())
    signature.update(font_css.encode("utf-8"))
    signature = signature.hexdigest()[:16]
    data = {"count": len(cards), "updated_at": _now(), **links, "cards": cards}
    # updated_at だけ 変わっても 書きかえない(上げる回数を ふやさない)
    old = dest / "cards.json"
    try:
        previous = json.loads(old.read_text(encoding="utf-8")) if old.is_file() else None
    except ValueError:
        previous = None
    if not previous or previous.get("cards") != cards or any(previous.get(k) != v for k, v in links.items()):
        _write_if_changed(old, json.dumps(data, ensure_ascii=False, indent=1))
    return {"signature": signature, "count": len(cards)}


# ---- Cloudflare Pages ----

def _npx() -> str:
    return "npx.cmd" if os.name == "nt" else "npx"


def deploy_command(folder: Path, project: str) -> list[str]:
    return [_npx(), "--yes", WRANGLER, "pages", "deploy", str(folder),
            f"--project-name={project}", "--branch=main", "--commit-dirty=true"]


def create_project_command(project: str) -> list[str]:
    # --force:wrangler 4.172 からは Pages の作成が Workers へ 回され、静的なフォルダを 見つけられずに 失敗した(2026年12月10日)。
    #   --force で これまでの Pages のまま 作る(トークンの権限も Pages の編集だけ)
    return [_npx(), "--yes", WRANGLER, "pages", "project", "create", project, "--production-branch=main", "--force"]


def _run(command: list[str]) -> subprocess.CompletedProcess:
    return subprocess.run(
        command, capture_output=True, text=True, encoding="utf-8", errors="replace",
        timeout=DEPLOY_TIMEOUT_SECONDS, cwd=str(config.BASE_DIR),
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )


def deploy_to_cloudflare(folder: Path) -> str:
    """フォルダを Cloudflare Pages へ上げる。プロジェクトが まだなければ 作ってから。うまくいかなければ RuntimeError。"""
    project = publish_project()
    if not PROJECT_PATTERN.match(project):
        raise RuntimeError("PUBLISH_PROJECT を 英小文字・数字・- で 書いてください")
    for name in ("CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID"):
        if not env_str(name):
            raise RuntimeError(f".env に {name} が ありません")
    if shutil.which(_npx()) is None:
        raise RuntimeError("Node(npx)が 見つかりません")
    result = _run(deploy_command(folder, project))
    output = (result.stdout or "") + (result.stderr or "")
    if result.returncode != 0 and re.search(r"not found|does not exist|8000007", output, re.I):
        created = _run(create_project_command(project))
        if created.returncode != 0:
            raise RuntimeError("プロジェクトを 作れませんでした: " + _tail(created.stdout + created.stderr))
        logger.info("Cloudflare Pages の プロジェクトを 作りました: %s", project)
        result = _run(deploy_command(folder, project))
        output = (result.stdout or "") + (result.stderr or "")
    if result.returncode != 0:
        raise RuntimeError("上げられませんでした: " + _tail(output))
    return _tail(output, 300)


# 端末の制御文字(色・カーソル移動 などの CSI、リンク などの OSC、そのほかの ESC の1文字)。
# wrangler は 色だけでなく カーソルを動かす 制御文字も出し、警告・開発者メニューに そのまま出ていた
_ANSI = re.compile(r"\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[@-Z\\-_]")
_CONTROL = re.compile(r"[\x00-\x08\x0b-\x1f\x7f]")


def clean_output(text: str) -> str:
    """wrangler の出力から 制御文字を取りのぞく(改行は残す。\\r だけの行の上書きは 改行にする)。"""
    text = _ANSI.sub("", text or "").replace("\r\n", "\n").replace("\r", "\n")
    text = _CONTROL.sub("", text)
    return re.sub(r"\n{3,}", "\n\n", text)


def _tail(text: str, limit: int = 500) -> str:
    return clean_output(text).strip()[-limit:]


# ---- 作業スレッド ----

class Publisher:
    """印の付いたカードを 公開するフォルダへ集め、変わったら 上げる。1本の作業スレッドで 順に。

    テストでは start() を呼ばずに sync(force=True) を その場で呼ぶ。render・deploy は 差しかえられる。
    """

    def __init__(
        self,
        render: Callable[[str], None] = render_card_png,
        deploy: Callable[[Path], str] = deploy_to_cloudflare,
    ) -> None:
        self._hub_warned = False
        self._render = render
        self._deploy = deploy
        self._wake = threading.Event()
        self._lock = threading.Lock()
        self._sync_lock = threading.RLock()
        self._thread: threading.Thread | None = None
        self._deployed_signature = ""
        self._last_deploy_at = 0.0
        self._failed_renders: dict[str, float] = {}
        self._status: dict[str, Any] = {
            "count": 0, "pending": 0, "last_build": "", "last_deploy": "", "last_error": "", "deploying": False,
            "deploy_log": "", "inbox": 0, "relayed": 0, "relay_pending": 0, "last_relay": "",
        }

    def start(self) -> None:
        if publish_mode() == "off":
            return
        with self._lock:
            if self._thread and self._thread.is_alive():
                return
            self._thread = threading.Thread(target=self._loop, name="card-publish", daemon=True)
            self._thread.start()
        logger.info("カードの公開を はじめました(PUBLISH_MODE=%s・%s)", publish_mode(), publish_url() or "URL なし")
        for problem in link_problems():
            logger.warning(problem)
        if publish_sources():
            logger.info("ほかの PC の ずかんも いっしょに 並べます: %s", " ".join(publish_sources()))

    def wake(self) -> None:
        """すぐ 見に行く(「たたかう!」・開発者メニューの「いま上げる」)。"""
        self._wake.set()

    def status(self) -> dict[str, Any]:
        with self._lock:
            return {**self._status, "mode": publish_mode(), "project": publish_project(), "url": publish_url(),
                    "hub": publish_hub(), "tag": publish_tag(), "also": publish_sources(), "link_problems": link_problems(),
                    "running": bool(self._thread and self._thread.is_alive())}

    def _set(self, **changes: Any) -> None:
        with self._lock:
            self._status.update(changes)

    def _loop(self) -> None:
        time.sleep(3)   # サーバーが 受け付けを はじめるのを待つ(card.png は このサーバーへ 頼むため)
        while True:
            try:
                self.sync()
            except Exception as e:   # 作業スレッドを止めない(展示は つづける)
                logger.warning("カードの公開で 失敗しました: %s", e)
                self._set(last_error=f"{_now()[11:]} {e}")
            self._wake.wait(SCAN_SECONDS)
            self._wake.clear()

    def plan(self):
        entries = public_entries()
        hub = publish_hub()
        if shared_gallery.role()=="A":
            remote = cloud_sync.Remote(cloud_sync.profile())
            inbox = shared_gallery.received(remote, read_hidden())
        else:
            inbox = [] if hub else inbox_entries()
        return entries, inbox, hub

    def sync(self, force: bool = False, *, manual_plan=None, progress=None) -> dict[str, Any]:
        """1回 見に行く:絵を作る → フォルダを作る → (cloudflare なら)変わっていれば 上げる。"""
        with self._sync_lock:
            manual = manual_plan is not None
            mode = "cloudflare" if manual else publish_mode()
            if mode == "off":
                return self.status()
            if shared_gallery.role()=="A" and mode=="cloudflare" and own_site_url()!=shared_gallery.SITE:
                raise ValueError("共通図鑑のプロジェクトを確認してください")
            entries, inbox, hub = manual_plan if manual else self.plan()
            pending = 0
            for e in entries:
                out_dir = config.OUTPUTS_DIR / e["id"]
                if card_png_is_fresh(image_path(out_dir / CARD_PNG_NAME), out_dir / RESULT_NAME):
                    continue
                # 失敗した絵は 1分 あけて やり直す(Edge が 動かないときに 毎回 待たない)
                if not manual and time.monotonic() - self._failed_renders.get(e["id"], -1e9) < 60:
                    pending += 1
                    continue
                try:
                    if progress:
                        progress(f"カード画像を作成中　No.{e['no']:04d}")
                    self._render(e["id"])
                    if self._failed_renders.pop(e["id"], None) is not None:
                        logger.info("公開する カードの絵を 作れました(%s)", e["id"])
                except Exception as err:
                    # 警告は カードごとに はじめの1回だけ(1分ごとの やり直しで 同じ警告を くり返さない)
                    if e["id"] not in self._failed_renders:
                        logger.warning("公開する カードの絵を 作れませんでした(%s。1分ごとに やり直します): %s", e["id"], err)
                    self._failed_renders[e["id"]] = time.monotonic()
                    pending += 1
                    self._set(last_error=f"{_now()[11:]} 絵を作れませんでした({e['id']}): {err}")
            if pending and mode=="cloudflare":
                self._set(pending=pending)
                return self.status()
            combined = merge_entries(entries, inbox)
            if progress:
                progress(f"公開用ファイルを準備中　{len(combined)}体")
            built = build_site(combined)
            if mode=="cloudflare" and built["count"] != len(combined):
                raise RuntimeError("公開する画像が不足しています")
            self._set(count=built["count"], pending=pending, last_build=_now(), inbox=len(inbox))
            if hub:
                self._relay(hub, entries)
                return self.status()
            if mode != "cloudflare" or (not manual and built["signature"] == self._deployed_signature):
                return self.status()
            if not force and time.monotonic() - self._last_deploy_at < DEPLOY_GAP_SECONDS:
                return self.status()   # 次の見回り(SCAN_SECONDS あと)で もう一度
            if progress:
                progress("Cloudflareに送信中")
            self._set(deploying=True)
            self._last_deploy_at = time.monotonic()
            try:
                log = self._deploy(site_dir())
            except Exception as e:
                logger.warning("カードを 上げられませんでした: %s", e)
                self._set(deploying=False, last_error=f"{_now()[11:]} {e}")
                return self.status()
            self._deployed_signature = built["signature"]
            self._set(deploying=False, last_deploy=_now(), last_error="", deploy_log=log)
            logger.info("カードを 上げました(%d まい): %s", built["count"], publish_url())
            return self.status()

    def _relay(self, hub: str, entries: list[dict[str, Any]]) -> None:
        """(2台目)まだ 届いていない・絵が 変わった カードを 1台目へ 送る。つながらなければ 次の 見回りで もう一度。"""
        try:
            have = hub_list(hub)
            sent = waiting = 0
            for e in entries:
                source = image_path(config.OUTPUTS_DIR / e["id"] / CARD_PNG_NAME)
                if not source.is_file():
                    waiting += 1
                    continue
                slug = card_slug(e)
                version = int(source.stat().st_mtime)
                if have.get(slug) == version:
                    continue
                meta = {"no": int(e["no"]), "day": e["day"], "name": e["name"], "element": e["element"],
                        "created": e["id"], "version": version}
                hub_send(hub, slug, meta, source.read_bytes())
                sent += 1
        except Exception as e:
            detail = e.read().decode("utf-8", "replace")[:200] if isinstance(e, urllib.error.HTTPError) else ""
            if not self._hub_warned:
                logger.warning("1台目の PC(%s)へ カードを 届けられませんでした(10秒ごとに やり直します): %s %s", hub, e, detail)
                self._hub_warned = True
            self._set(last_error=f"{_now()[11:]} 1台目へ 届けられませんでした: {e} {detail}".strip())
            return
        if self._hub_warned:
            logger.info("1台目の PC へ つながりました(%s)", hub)
            self._hub_warned = False
        changes: dict[str, Any] = {"relayed": len(entries) - waiting, "relay_pending": waiting, "last_error": ""}
        if sent:
            changes["last_relay"] = _now()
            logger.info("カードを 1台目の PC へ 届けました(%d まい)", sent)
        self._set(**changes)


publisher = Publisher()
