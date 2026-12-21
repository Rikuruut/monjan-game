"""みんなのカード(/gallery。2026年12月3日。app/gallery.py・static/gallery/)。API は呼ばない。"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse

from .. import config, sharing
from .staff import local_only
from ..gallery import ensure_thumb, gallery_detail, gallery_entries
from ..storage import OUTPUT_NAME_PATTERN, monster_path

router = APIRouter()

# 1回に返す数の上限(スマホで 一度に何百枚も 絵を読まないように。続きは「もっと みる」で)
GALLERY_PAGE_MAX = 60


def _out_dir(out_name: str):
    """フォルダ名の形を確かめて、outputs/ の外は読ませない。絵がなければ 404。"""
    if not OUTPUT_NAME_PATTERN.match(out_name or ""):
        raise HTTPException(status_code=400, detail="フォルダの名前の形が正しくありません")
    out_dir = config.OUTPUTS_DIR / out_name
    if not monster_path(out_dir).is_file():
        raise HTTPException(status_code=404, detail="そのモンスターは見つかりませんでした")
    return out_dir


@router.get("/gallery")
async def page_gallery() -> FileResponse:
    """みんなのカード(PC・スマホ)。?dev=1 で 作り方の記録(プロンプトなど)も出す。"""
    return FileResponse(config.STATIC_DIR / "gallery" / "index.html")


def venue_entries():
    return list(sharing.visible(gallery_entries(config.OUTPUTS_DIR), sharing.VENUE))


def require_venue(key):
    if not any(sharing.visible((e for e in gallery_entries(config.OUTPUTS_DIR) if e["id"] == key),
                               sharing.VENUE)):
        raise HTTPException(404)


@router.get("/api/gallery")
async def api_gallery(offset: int = 0, limit: int = GALLERY_PAGE_MAX) -> dict:
    """子供が作ったモンスター(新しい順)。offset から limit 件と、ぜんぶの数。"""
    entries = await run_in_threadpool(venue_entries)
    offset = max(offset, 0)
    limit = min(max(limit, 1), GALLERY_PAGE_MAX)
    return {"total": len(entries), "offset": offset, "monsters": entries[offset:offset + limit]}


@router.get("/api/gallery-thumb/{out_name}")
async def api_gallery_thumb(out_name: str) -> FileResponse:
    """一覧用の小さな絵(outputs/<フォルダ>/thumb.webp。はじめて頼まれたときに作る)。"""
    _out_dir(out_name)
    await run_in_threadpool(require_venue, out_name)
    return await thumbnail(out_name)


async def thumbnail(out_name: str):
    out_dir = _out_dir(out_name)
    try:
        path = await run_in_threadpool(ensure_thumb, out_dir)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"小さな絵を作れませんでした: {e}") from e
    return FileResponse(path, media_type="image/webp", headers={"Cache-Control": "private, no-store"})


@router.get("/api/gallery-detail/{out_name}")
async def api_gallery_detail(out_name: str, request: Request) -> dict:
    """開発者向けの欄(?dev=1)の 作り方の記録(画像のプロンプト・設定・料金)。"""
    local_only(request)
    detail = await run_in_threadpool(gallery_detail, _out_dir(out_name))
    if detail is None:
        raise HTTPException(status_code=404, detail="記録を読めませんでした")
    return detail
