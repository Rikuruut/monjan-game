"""公開版の「みんなの カード」(2026年12月10日。app/publish.py)の 開発者メニュー向けの API と、手元での見本。"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse, RedirectResponse, Response

from ..publish import publish_mode, publish_url, publisher, site_dir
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
