"""公開版の「みんなの カード」(2026年12月10日。app/publish.py)の 開発者メニュー向けの API と、手元での見本。"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse, RedirectResponse, Response

from .. import config
from ..battle import DEMO_ID
from ..publish import public_card_link, publish_mode, publish_url, publisher, site_dir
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
    root = site_dir().resolve()
    target = (root / (path or "index.html")).resolve()
    if root not in target.parents and target != root:
        raise HTTPException(status_code=404)
    if target.is_dir():
        target = target / "index.html"
    if not target.is_file():
        raise HTTPException(status_code=404)
    return FileResponse(target, headers={"Cache-Control": "no-cache"})
