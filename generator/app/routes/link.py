"""PC とスマホのつなぎ(WebSocket・スマホの URL と QR コード・撮影の合図・動物の一覧)。"""

from __future__ import annotations

import functools
import io
import json
import logging

import qrcode
from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse, Response

from .. import config, operations
from ..animals import ANIMAL_ICONS, ANIMALS, CATEGORIES, DEFAULT_ANIMAL_ICON
from ..moods import default_mood, moods_for_api
from ..uploads import PHOTO_ID_PATTERN
from ..ws_manager import ROLE_PC, ROLE_PHONE, ws_manager

logger = logging.getLogger(__name__)

router = APIRouter()


@router.websocket("/ws")
async def websocket_endpoint(ws: WebSocket, role: str = "pc") -> None:
    """PCとスマホの両方がつなぐWebSocket。

    接続先は /ws?role=pc または /ws?role=phone
    """
    if role not in (ROLE_PC, ROLE_PHONE):
        await ws.close(code=1008)
        return

    await ws_manager.connect(role, ws)
    try:
        while True:
            # 接続を保つために待ち受ける。PC からは 写真を 受け取れるかの 知らせが 届く(スマホからの 受信は 使っていない)
            text = await ws.receive_text()
            if role == ROLE_PC:
                await _on_pc_message(ws, text)
    except WebSocketDisconnect:
        pass
    except Exception:
        logger.debug("WebSocketでエラー(切断として扱う)", exc_info=True)
    finally:
        await ws_manager.disconnect(role, ws)


async def _on_pc_message(ws: WebSocket, text: str) -> None:
    """PC(core.js)からの 知らせ(2026年12月18日。design/staff-menu-review.md の 高1)。

    photo_gate      {"open": bool} いま 新しい 写真を 受け取れるか(撮影待ちの あいだだけ true)。/api/upload が 見る
    photo_rejected  {"photo_id"}   届いた 写真を 受け取らなかった(知らせと 写真が すれちがった)。送った スマホへ 伝える
    """
    try:
        msg = json.loads(text)
    except ValueError:
        return
    if not isinstance(msg, dict):
        return
    if msg.get("type") == "photo_gate":
        ws_manager.set_photo_gate(ws, msg.get("open") is True)
    elif msg.get("type") in ("photo_received_ack", "photo_rejected"):
        photo_id = msg.get("photo_id")
        if not isinstance(photo_id, str) or not PHOTO_ID_PATTERN.fullmatch(photo_id):
            return
        ws_manager.receipt(ws, photo_id, msg["type"] == "photo_received_ack")
        # ほかの PC(開発用の 2つめの タブ など)が 受け取れるなら、その写真は そちらが 使うので スマホを もどさない
        if msg["type"] == "photo_rejected" and ws_manager.photo_gate_closed():
            await ws_manager.notify_photo_rejected(photo_id)


# スマホの動物の絵(static/phone/animals/<key>.webp)。置いてあるものだけ image に入れる(ないときはスマホが絵文字の仮の絵を出す)
ANIMAL_IMAGE_DIR = config.STATIC_DIR / "phone" / "animals"


def _animal_categories() -> list[dict]:
    """スマホの「いきものを えらんでね!」に出す、カテゴリごとの一覧。"""
    def image(key: str) -> str:
        return f"/static/phone/animals/{key}.webp" if (ANIMAL_IMAGE_DIR / f"{key}.webp").is_file() else ""

    return [
        {
            "id": c.id,
            "label": c.label,
            "icon": c.icon,
            "animals": [
                {"name": a.name, "label": a.label, "key": a.key, "icon": a.icon, "image": image(a.key),
                 "mood": default_mood(a.name)}   # 系統えらびで はじめに選ばれている系統(moods.py)
                for a in c.animals
            ],
        }
        for c in CATEGORIES
    ]


@router.get("/api/animals")
async def api_animals() -> dict:
    """動物の一覧を返す。"""
    # icons は PC画面の「とどいたもの」で使う(一覧にない動物は default_icon)。categories はスマホの動物えらび
    # 絵のファイルは展示中に足してもよいように、毎回調べる(46件の stat だけなので軽い)
    # moods はスマホの「どんな モンスターに する?」(2026年12月12日。moods.py)
    return {
        "animals": ANIMALS,
        "icons": ANIMAL_ICONS,
        "default_icon": DEFAULT_ANIMAL_ICON,
        "categories": _animal_categories(),
        "moods": moods_for_api(),
    }


@router.get("/api/info")
async def api_info() -> dict:
    """PC画面に出す情報(スマホ用URL、設定値、接続状態)を返す。"""
    return {
        "phone_url": config.phone_url(),
        "operations": operations.enabled(),
        "phone_connected": ws_manager.phone_connected(),
        **config.current_settings(),
    }


@functools.lru_cache(maxsize=4)
def _qr_png(url: str) -> bytes:
    """URL の QR コード(PNG)。同じ URL なら作り直さない。"""
    buf = io.BytesIO()
    qrcode.make(url).save(buf, format="PNG")
    return buf.getvalue()


@router.get("/api/qr")
async def api_qr() -> Response:
    """スマホ用URLのQRコードをPNGで返す。"""
    png = await run_in_threadpool(_qr_png, config.phone_url())
    return Response(content=png, media_type="image/png")


@router.post("/api/capture-request")
async def api_capture_request() -> JSONResponse:
    """PCの「スマホでとる」ボタン。スマホに撮影の合図を送る。

    動物はスマホ側で選ぶので、ここでは送らない。
    """
    if not ws_manager.phone_connected():
        return JSONResponse(
            status_code=409,
            content={"ok": False, "error": "スマホがつながっていません"},
        )

    sent = await ws_manager.request_capture()
    logger.info("撮影の合図を送信: 送信先=%d台", sent)
    return JSONResponse({"ok": True, "sent": sent})
