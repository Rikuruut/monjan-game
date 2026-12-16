"""PC 2台の つなぎ(2026年12月16日。app/pc_link.py・../design/card-number-hub.md)の API。

1台目(PC_LINK=main)だけが 番号を 出す。どれも 合いことば(PC_LINK_KEY)が 合わなければ 断る。status は 開発者メニュー用(合いことば なし)。
"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel

from .. import pc_link

router = APIRouter()


def _check(request: Request, need_main: bool) -> None:
    if not pc_link.key_matches(request.headers.get(pc_link.KEY_HEADER, "")):
        raise HTTPException(status_code=403, detail="合いことばが ちがいます(2台の .env の PC_LINK_KEY を そろえる)")
    if need_main and pc_link.link_role() != "main":
        raise HTTPException(status_code=409, detail="この PC は 1台目(PC_LINK=main)では ありません")


@router.get("/api/pc-link/hello")
async def api_pc_link_hello(request: Request) -> dict:
    """相手の 役・名前・いまの 最後の 番号(2台目が 起動と 30秒ごとに 確かめる)。"""
    _check(request, need_main=False)
    role = pc_link.link_role()
    if role == "main":
        pc_link.note_seen(request.headers.get(pc_link.PC_HEADER, ""))
    last = await run_in_threadpool(pc_link.book.last) if role == "main" else None
    return {"role": role, "pc": pc_link.pc_name(), "last_no": last}


class NumberRequest(BaseModel):
    request_id: str
    pc: str = ""
    known_max: int = 0


@router.post("/api/pc-link/number")
async def api_pc_link_number(body: NumberRequest, request: Request) -> dict:
    """次の No. を 1つ 出す(同じ 頼みの ID には 同じ 番号)。"""
    _check(request, need_main=True)
    pc_link.note_seen(body.pc or request.headers.get(pc_link.PC_HEADER, ""))
    try:
        no = await run_in_threadpool(pc_link.book.issue, body.request_id, body.pc or "2台目", body.known_max)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    return {"no": no}


@router.get("/api/pc-link/status")
async def api_pc_link_status() -> dict:
    """この PC の 役・つながり・番号まちの 枚数(開発者メニューの「カード・印刷」)。"""
    return await run_in_threadpool(pc_link.status)
