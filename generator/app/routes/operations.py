"""展示運営の専用API。ゲームPCからの通知と、登録端末からの閲覧を分ける。"""
from __future__ import annotations

import base64
import csv
import io
import secrets
import time
from datetime import date, datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from .. import config, operations as ops, printing, session, staff, print_session
from ..storage import OUTPUT_NAME_PATTERN
from ..openai_client import is_dry_run
from ..publish import publisher
from ..ws_manager import ws_manager
from .staff import local_only, same_origin_json
from .link import _qr_png

COOKIE = "monjan_ops"
ACTIVE_SECONDS = 15
# 同じブラウザの複数タブは1台。値は認証期限と最後に通信した時刻。
sessions: dict[str, tuple[float, float]] = {}
code = ""
expires = 0
failures = []


def issue():
    global code, expires
    code = f"{secrets.randbelow(100000000):08d}"
    expires = time.monotonic() + 600
    failures.clear()
    return code


def dashboard_url():
    return config.phone_url().rsplit("/", 1)[0] + "/ops/"


def startup():
    sessions.clear()
    if ops.enabled():
        ops.initialize()
        print("  運営画面:", dashboard_url(), flush=True)
        print("  接続コード (10分・1回):", issue(), flush=True)


def available(response: Response):
    response.headers["Cache-Control"] = "no-store"
    if not ops.enabled():
        raise HTTPException(404)


async def access(request: Request):
    token = request.cookies.get(COOKIE)
    now = time.monotonic()
    until, _ = sessions.get(token, (0, 0))
    if until <= now:
        sessions.pop(token, None)
        raise HTTPException(401)
    sessions[token] = (until, now)


def origin(request: Request):
    if (request.headers.get("origin") != str(request.base_url).rstrip("/") or
            request.headers.get("content-type", "").split(";")[0] != "application/json"):
        raise HTTPException(403)


router = APIRouter(dependencies=[Depends(available)])
auth = [Depends(access)]
local = [Depends(local_only), Depends(same_origin_json)]


@router.get("/ops/")
def page():
    return FileResponse(config.STATIC_DIR / "ops/index.html", headers={
        "Cache-Control": "no-store", "Content-Security-Policy": "default-src 'self'; frame-ancestors 'none'"})


@router.post("/api/ops/pair", dependencies=local)
async def pair():
    return {"code": issue()}


@router.post("/api/ops/connection", dependencies=local)
async def connection():
    # 撮影用のQRとは別。コードはURLにも画像にも埋め込まない。
    now = time.monotonic()
    for token, (until, _) in list(sessions.items()):
        if until <= now:
            del sessions[token]
    url = dashboard_url()
    reachable = not url.startswith("http://127.0.0.1:")
    remaining = max(0, int(expires - now)) if code else 0
    return {
        "url": url if reachable else "",
        "qr": base64.b64encode(_qr_png(url)).decode("ascii") if reachable else "",
        "active": sum(now - seen < ACTIVE_SECONDS for _, seen in sessions.values()),
        "seconds": remaining,
        "code": code if remaining else "",
        "state": "valid" if remaining else ("expired" if code else "used"),
    }


class Login(BaseModel):
    code: str = Field(pattern=r"^[0-9]{8}$")


@router.post("/api/ops/login", dependencies=[Depends(origin)])
async def login(body: Login, request: Request, response: Response):
    global code
    now = time.monotonic()
    failures[:] = [t for t in failures if t > now-60]
    if len(failures) >= 5:
        raise HTTPException(429)
    if now >= expires or not secrets.compare_digest(code, body.code):
        failures.append(now)
        raise HTTPException(401)
    code = ""
    token = secrets.token_urlsafe(32)
    sessions.pop(request.cookies.get(COOKIE), None)
    sessions[token] = (now + 43200, now)
    response.set_cookie(COOKIE, token, httponly=True, samesite="strict", max_age=43200, path="/api/ops")
    return {"ok": True}


@router.post("/api/ops/logout", dependencies=[Depends(origin)])
async def logout(request: Request, response: Response):
    sessions.pop(request.cookies.get(COOKIE), None)
    response.delete_cookie(COOKIE, path="/api/ops")
    return {"ok": True}


class Event(BaseModel):
    id: str = Field(pattern=r"^[a-f0-9]{32}$")
    mode: str
    started: int = Field(ge=0, le=4102444800000)
    at: int
    since: int
    seq: int = Field(gt=0, lt=100000000)
    stage: str
    result: Literal["active", "done", "abort", "test"]
    durations: dict[str, int]
    photo: str = Field(default="", max_length=200)
    requested: int = 0


@router.post("/api/ops/event", dependencies=local)
def event(body: Event):
    if (body.mode not in ops.MODES or body.stage not in ops.STAGES or
            not body.started <= body.since <= body.at <= body.started + 86400000 or
            not 0 <= body.requested <= body.at or
            any(k not in ops.STAGES or not 0 <= v <= 86400000 for k,v in body.durations.items())):
        raise HTTPException(422)
    target = ""
    if OUTPUT_NAME_PATTERN.fullmatch(body.photo):
        target = body.photo
    elif body.photo:
        target = session.photo_outputs.get(body.photo, "")
    try:
        if printing.print_mode() != "printer":
            body.requested = 0
        ops.record(body, target, is_dry_run() or body.result == "test")
    except Exception:
        ops.failure()
        raise HTTPException(503)
    return {"ok": True}


@router.get("/api/ops/thumb/{out_name}", dependencies=auth)
async def ops_thumb(out_name: str):
    from .gallery import thumbnail
    return await thumbnail(out_name)


@router.get("/api/ops/live", dependencies=auth)
def live():
    try:
        data = ops.snapshot()
    except Exception:
        ops.failure()
        raise HTTPException(503, "運営記録の読取失敗")
    active = data["active"]
    if active and active["target"]:
        try:
            name, result, _ = session.find_monster(active["target"])
            summary = staff.card_summary(name, result)
            active["card"] = {k: summary[k] for k in ("output_dir", "name", "no")}
        except (HTTPException, TypeError, ValueError, AttributeError, OSError):
            active["cardError"] = True
    pub = publisher.status()
    mode = printing.print_mode()
    data.update(printLocked=mode == "off" and print_session.configured() == "printer",
                phone=ws_manager.phone_connected(), printing=mode, dry=is_dry_run(),
                publish=pub["mode"], pending=pub["pending"], publishError=bool(pub["last_error"]),
                modes=ops.MODES, stages=ops.STAGES, results=ops.RESULTS)
    return data


class Change(BaseModel):
    id: int = Field(gt=0, lt=2**63)
    version: int = Field(ge=0, lt=2**63)
    action: Literal[0, 1, 2, 3]


@router.post("/api/ops/handoff", dependencies=[Depends(origin), Depends(access)])
def handoff(body: Change):
    if not ops.handoff(body.id, body.version, body.action):
        raise HTTPException(409)
    return {"ok": True}


@router.get("/api/ops/history", dependencies=auth)
def history(day: date):
    return ops.history(day.isoformat())


@router.get("/api/ops/export.csv", dependencies=auth)
def export(day: date):
    stream = io.StringIO(newline="")
    writer = csv.writer(stream)
    writer.writerow(["日付", "開始時刻", "体験", "状態", "区分", "経過秒"] +
                    [s+"(秒)" for s in ops.STAGES.values()])
    for r in ops.history(day.isoformat()):
        start = datetime.fromtimestamp(r["started"]/1000, ops.JST)
        writer.writerow([day, start.strftime("%H:%M:%S"), ops.MODES[r["mode"]], ops.RESULTS[r["result"]],
                         "テスト" if r["test"] else "本番", (r["updated"]-r["started"])/1000] +
                        [r["durations"].get(k, 0)/1000 for k in ops.STAGES])
    return Response(stream.getvalue().encode("utf-8-sig"), media_type="text/csv", headers={
        "Content-Disposition": f'attachment; filename="monjan-{day}.csv"', "Cache-Control": "no-store"})
