"""管理画面とデータはゲームPCからだけ利用できる。"""
import logging
from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel

from .. import cloud_sync, config, management, pricing, publish, pc_link, operations, shared_gallery
from .gallery import thumbnail
from .. import web_controls
from .staff import _is_loopback, local_only, same_origin_json


def local_host(request: Request):
    if not _is_loopback(request.url.hostname or ""):
        raise HTTPException(403)


router = APIRouter(dependencies=[Depends(local_only), Depends(local_host)])


@router.get("/manage/")
def page():
    return FileResponse(config.STATIC_DIR / "management/index.html", headers={
        "Cache-Control": "no-store",
        "Content-Security-Policy": "default-src 'self'; frame-ancestors 'self'; object-src 'none'; base-uri 'none'",
    })


class Query(BaseModel):
    start: date = date.min
    end: date = date.max
    refresh: bool = False


@router.post("/api/manage/records", dependencies=[Depends(same_origin_json)])
def records(body: Query):
    if body.start > body.end:
        raise HTTPException(422, "日付の範囲を確認してください")
    try:
        if body.refresh or not management.catalog_path().exists():
            management.refresh()
        data = management.records(body.start.isoformat(), body.end.isoformat())
    except Exception:
        logging.getLogger(__name__).exception("データ管理の読み込みに失敗しました")
        raise HTTPException(503, "作品フォルダーと記録ファイルを確認してください") from None
    cloud_sync.merge(data, body.start.isoformat(), body.end.isoformat())
    data["rate"] = pricing.YEN_PER_USD
    data["webControls"] = web_controls.status()
    data["channels"] = {"web": publish.publish_mode(), "role":shared_gallery.role(), "relay": bool(publish.publish_hub()),
                        "link": pc_link.link_role(), "ops": operations.enabled()}
    return JSONResponse(data, headers={"Cache-Control": "no-store"})


@router.get("/api/manage/web-status")
def web_status():
    return JSONResponse(web_controls.last_update(),headers={"Cache-Control":"no-store"})


class WebAction(BaseModel):
    action: Literal["preview", "on", "off", "now"]
    confirmation: str = ""


@router.post("/api/manage/web", dependencies=[Depends(same_origin_json)])
def web_action(body: WebAction):
    try:
        return web_controls.execute(body.action, body.confirmation)
    except web_controls.ControlError as exc:
        raise HTTPException(409, str(exc)) from None
    except Exception:
        logging.getLogger(__name__).exception("図鑑の設定・更新に失敗しました")
        raise HTTPException(503, "図鑑を更新できません。設定ファイルと通信を確認してください。") from None


class Decision(BaseModel):
    target: str
    state: Literal["allow", "local", "pending", "exhibit", "public", "listed", "listed_friend"]
    revision: str


@router.post("/api/manage/sharing", dependencies=[Depends(same_origin_json)])
def sharing(body: Decision):
    if not cloud_sync._lock.acquire(blocking=False):
        raise HTTPException(409, "同期中です。完了後にもう一度お試しください")
    try:
        if not publish.publisher._sync_lock.acquire(blocking=False):
            raise HTTPException(409, "公開処理中です。完了後にもう一度お試しください")
        try:
            management.change_sharing(body.target, body.state, body.revision)
        finally:
            publish.publisher._sync_lock.release()
    except ValueError as exc:
        raise HTTPException(409, str(exc)) from None
    finally:
        cloud_sync._lock.release()
    return {"ok": True}


@router.get("/api/manage/thumb/{out_name}")
async def local_thumb(out_name: str):
    return await thumbnail(out_name)


@router.get("/api/manage/art/{key}")
def remote_art(key: str):
    try:
        settings = cloud_sync.profile()
        if settings:
            path = cloud_sync.Remote(settings).art(key)
            if path.is_file():
                return FileResponse(path, media_type="image/webp", headers={"Cache-Control": "private, no-store"})
    except (OSError, TypeError, KeyError, ValueError):
        pass
    raise HTTPException(404)
