"""公開版の「みんなの カード」(2026年12月10日。app/publish.py)の 開発者メニュー向けの API と、手元での見本。"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse, RedirectResponse, Response

from .. import config
from ..battle import DEMO_ID
from ..pc_link import KEY_HEADER, key_matches, link_role
from ..publish import (
    INBOX_MAX_BYTES,
    inbox_versions,
    public_card_link,
    publish_mode,
    publish_url,
    publisher,
    save_inbox_card,
    site_dir,
)
from ..qr_style import styled_qr_svg
from ..session import find_monster
from .link import _qr_png

router = APIRouter()


@router.get("/api/publish-status")
async def api_publish_status() -> dict:
    """設定・まい数・最後に上げた時刻・失敗の内容(開発者メニューの「公開」)。"""
    return publisher.status()


@router.post("/api/publish-now")
async def api_publish_now() -> dict:
    """いま 1回 見に行って、変わっていれば 間かくを待たずに 上げる(終わるまで待つ。上げると 10〜20秒)。"""
    if publish_mode() == "off":
        raise HTTPException(status_code=400, detail="PUBLISH_MODE=off です(.env で local か cloudflare に)")
    return await run_in_threadpool(publisher.sync, True)


# 2台目の PC から カードを 受け取る(2026年12月16日。PC 2台の カードを 1つの サイトに まとめる。app/publish.py)。
# 会場の Wi-Fi の 中だけで 使う。1台目(PC_LINK=main)だけが 受け、合いことば(PC_LINK_KEY)が 合わなければ 受け取らない
def _check_hub_request(request: Request) -> None:
    if not key_matches(request.headers.get(KEY_HEADER, "")):
        raise HTTPException(status_code=403, detail="合いことばが ちがいます(2台の .env の PC_LINK_KEY を そろえる)")
    if link_role() != "main":
        raise HTTPException(status_code=409, detail="この PC は 1台目(PC_LINK=main)では ありません")
    if publish_mode() == "off":
        raise HTTPException(status_code=409, detail="この PC は PUBLISH_MODE=off です")


@router.get("/api/publish-inbox")
async def api_publish_inbox(request: Request) -> dict:
    """もう 届いている カード(日付-No. → 絵の版)。"""
    _check_hub_request(request)
    return {"cards": await run_in_threadpool(inbox_versions)}


@router.post("/api/publish-inbox/{slug}")
async def api_publish_inbox_card(
    slug: str, request: Request, no: int = 0, version: int = 0,
    name: str = "", element: str = "", day: str = "", created: str = "",
) -> dict:
    """カード1枚(本文が 絵)を 受け取り、すぐ サイトを 作り直させる。"""
    _check_hub_request(request)
    if int(request.headers.get("content-length") or 0) > INBOX_MAX_BYTES:
        raise HTTPException(status_code=413, detail="絵が 大きすぎます")
    data = await request.body()
    meta = {"no": no, "version": version, "name": name, "element": element, "day": day, "created": created}
    try:
        saved = await run_in_threadpool(save_inbox_card, slug, meta, data)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    publisher.wake()
    return {"ok": True, "slug": saved["slug"]}


@router.get("/api/publish-qr")
async def api_publish_qr() -> Response:
    """公開ページの URL の QR(会場に貼る)。"""
    url = publish_url()
    if not url:
        raise HTTPException(status_code=404, detail="PUBLISH_PROJECT か PUBLISH_URL を .env に 書いてください")
    png = await run_in_threadpool(_qr_png, url)
    return Response(content=png, media_type="image/png")


@router.get("/api/publish-qr.svg")
async def api_publish_qr_svg() -> Response:
    """公開ページの URL の モンじゃん風 QR(SVG。フライヤー /flyer に 刷る。app/qr_style.py)。"""
    url = publish_url()
    if not url:
        raise HTTPException(status_code=404, detail="PUBLISH_PROJECT か PUBLISH_URL を .env に 書いてください")
    svg = await run_in_threadpool(styled_qr_svg, url, config.STATIC_DIR / "card" / "mark.png")
    return Response(content=svg, media_type="image/svg+xml")


# その子の カードを 公開版で 開く(2026年12月11日。撮影アプリと みんなのカードを つなぐ 案A。
# カードゲットの画面の「おうちで みる」QR・スマホの カードの画面。見本・印のないもの・公開 off は 404)
def _card_link(monster_id: str) -> dict[str, str]:
    if monster_id == DEMO_ID:
        raise HTTPException(status_code=404, detail="見本は 公開しません")
    out_name, _, _ = find_monster(monster_id)
    link = public_card_link(out_name)
    if link is None:
        raise HTTPException(status_code=404, detail="公開していない カードです")
    return link


@router.get("/api/public-link/{monster_id}")
async def api_public_link(monster_id: str) -> dict:
    """{slug, url, qr}。qr は その URL の モンじゃん風 QR(SVG)の パス。"""
    link = await run_in_threadpool(_card_link, monster_id)
    return {**link, "qr": f"/api/public-link-qr/{monster_id}"}


@router.get("/api/public-link-qr/{monster_id}")
async def api_public_link_qr(monster_id: str) -> Response:
    link = await run_in_threadpool(_card_link, monster_id)
    svg = await run_in_threadpool(styled_qr_svg, link["url"], config.STATIC_DIR / "card" / "mark.png")
    return Response(content=svg, media_type="image/svg+xml", headers={"Cache-Control": "no-cache"})


# 手元で 公開するフォルダを見る(PUBLISH_MODE=local の 確かめ。中身は ぜんぶ 外に出てよいものだけ)
@router.get("/public-preview")
async def public_preview_root() -> RedirectResponse:
    return RedirectResponse("/public-preview/")


@router.get("/public-preview/{path:path}")
async def public_preview(path: str) -> FileResponse:
    if publish_mode() != "local":
        raise HTTPException(404)
    root = site_dir().resolve()
    target = (root / (path or "index.html")).resolve()
    if root not in target.parents and target != root:
        raise HTTPException(status_code=404)
    if target.is_dir():
        target = target / "index.html"
    if not target.is_file():
        raise HTTPException(status_code=404)
    return FileResponse(target, headers={"Cache-Control": "no-cache"})
