"""展示スタッフの操作画面(F2)。展示前チェックのみ OpenAI のモデル情報を照会する。

どれも 会場 PC の キオスク(localhost)からだけ 使える(ループバックで ない つなぎは 403)。
書きこみ(POST)は 同じ オリジンからの JSON だけ(ほかの サイトの フォームや 画像から 送らせない)。
F2 を 押せること 自体は 本人確認に ならないので、サーバーの側で しぼる。スマホの 撮影の 道(/phone・/api/upload)は 変えない。

    GET  /api/staff/setup            印刷の 設定・カード作成のみを 始めてよいか・印刷待ち / 要確認 の 件数(?fresh=1 で 問い合わせ直す)
    GET  /api/staff/cards?q=…        この PC の カードを 探す(空なら 新しい順。offset・limit)
    GET  /api/staff/jobs             直近の 表の 印刷(新しい順)
    GET  /api/staff/card/{id}        その作品の 見出しだけ(再戦の 確かめ。印刷の 記録が 壊れていても 作品が あれば 200)
    GET  /api/staff/print/{id}       その作品の 見出しと 印刷の 状態(記録なしは status null・count 0。読めない記録は readable false)
    POST /api/staff/print/{id}       {"action": "first" | "reprint", "expectedCount": N, "expectedDestination": "…"}
                                     表 1枚を 受け付ける(公開の印は 付けない)。出力先・用紙の 設定を 確認できない・問題が ある・
                                     画面で 見た 出力先(expectedDestination。省くと 比べない)から 変わった ときは 409(高2)
"""

from __future__ import annotations

import ipaddress
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from .. import config, printing, staff, print_session, preflight

router = APIRouter(prefix="/api/staff")


def _is_loopback(host: str) -> bool:
    if host == "localhost":
        return True
    try:
        address = ipaddress.ip_address(host)
    except ValueError:
        return False
    if isinstance(address, ipaddress.IPv6Address) and address.ipv4_mapped:
        address = address.ipv4_mapped
    return address.is_loopback


def local_only(request: Request) -> None:
    """会場 PC の キオスク(ループバック)からの つなぎだけ 通す。"""
    host = request.client.host if request.client else ""
    if not _is_loopback(host):
        raise HTTPException(status_code=403, detail="この操作は 会場の PC からだけ 使えます")


def same_origin_json(request: Request) -> None:
    """書きこみは 同じ オリジンからの JSON だけ(Content-Type・Origin・Sec-Fetch-Site を 確かめる)。"""
    content_type = request.headers.get("content-type", "").split(";")[0].strip().lower()
    if content_type != "application/json":
        raise HTTPException(status_code=415, detail="JSON で 送ってください")
    site = request.headers.get("sec-fetch-site")
    if site and site not in ("same-origin", "none"):
        raise HTTPException(status_code=403, detail="ほかの ページからは 送れません")
    origin = request.headers.get("origin")
    if origin:
        parts = urlsplit(origin)
        host = request.headers.get("host", "")
        if parts.netloc != host or not _is_loopback((parts.hostname or "")):
            raise HTTPException(status_code=403, detail="ほかの ページからは 送れません")


@router.post("/preflight/{item}", dependencies=[Depends(local_only), Depends(same_origin_json)])
def check_before_opening(item: str):
    check = preflight.CHECKS.get(item)
    if not check:
        raise HTTPException(404)
    try:
        status, detail = check()
    except Exception:
        # API の例外本文には認証情報が含まれる場合がある。
        status, detail = "error", "確認できませんでした。接続と設定を確認して再チェックしてください。"
    return JSONResponse({"status": status, "detail": detail}, headers={"Cache-Control": "no-store"})


class PrinterSelection(BaseModel):
    generation: int
    destination: str


@router.post("/printer", dependencies=[Depends(local_only), Depends(same_origin_json)])
def select_printer(body: PrinterSelection):
    try:
        print_session.session.select(body.destination, body.generation)
    except OSError:
        return JSONResponse({"error": "印刷先を保存できませんでした。"}, status_code=500)
    except RuntimeError as exc:
        return JSONResponse({"error": str(exc)}, status_code=409)
    return {"ok": True}


class PrintSwitch(PrinterSelection):
    enabled: bool


@router.post("/print-switch", dependencies=[Depends(local_only), Depends(same_origin_json)])
def change_printing(body: PrintSwitch) -> JSONResponse:
    if body.enabled:
        try:
            print_session.session.start(body.destination, body.generation)
        except (OSError, RuntimeError) as exc:
            return JSONResponse({"error": staff.short_error(str(exc))}, status_code=409)
    else:
        print_session.session.stop()
    return JSONResponse({"ok": True, "mode": printing.print_mode()})


@router.get("/print-switch", dependencies=[Depends(local_only)])
def print_switch() -> dict:
    version, active, reason = print_session.session.snapshot()
    configured = print_session.configured()
    target = active or (printing.resolved_printer() if configured == "printer" else "")
    return {"generation": version, "enabled": bool(active), "destination": target,
            "choices": print_session.choices() if configured == "printer" else {},
            "configured": configured, "reason": staff.short_error(reason)}


@router.get("/setup", dependencies=[Depends(local_only)])
async def api_staff_setup(fresh: bool = False) -> JSONResponse:
    setup = await run_in_threadpool(staff.print_setup, fresh)
    try:
        counts = staff.job_counts(staff.job_rows(limit=printing.RECENT_JOBS_LIMIT))
    except Exception:   # 件数を 出せなくても 画面は 開く(前の値は 残さない)
        counts = None
    return JSONResponse({**setup, "counts": counts}, headers={"Cache-Control": "no-store"})


@router.get("/cards", dependencies=[Depends(local_only)])
async def api_staff_cards(q: str = "", offset: int = 0, limit: int = staff.RECENT_LIMIT) -> JSONResponse:
    found = await run_in_threadpool(staff.search_cards, config.OUTPUTS_DIR, q, offset, limit)
    return JSONResponse(found, headers={"Cache-Control": "no-store"})


@router.get("/jobs", dependencies=[Depends(local_only)])
async def api_staff_jobs() -> JSONResponse:
    rows = staff.job_rows(limit=printing.RECENT_JOBS_LIMIT)
    return JSONResponse({"jobs": rows, "counts": staff.job_counts(rows)}, headers={"Cache-Control": "no-store"})


def _target_view(monster_id: str) -> dict:
    out_name, result = staff.resolve_target(monster_id)
    return {**staff.card_summary(out_name, result), "print": staff.print_view(out_name), "mode": printing.print_mode()}


def _card_view(monster_id: str) -> dict:
    out_name, result = staff.resolve_target(monster_id)
    return staff.card_summary(out_name, result)


@router.get("/card/{monster_id}", dependencies=[Depends(local_only)])
async def api_staff_card(monster_id: str) -> JSONResponse:
    """再戦(バトルのみ)の 最後の 確かめ:作品が あるかだけを 見る(印刷の 記録には よらない。design/staff-menu-review.md の 中5)。"""
    view = await run_in_threadpool(_card_view, monster_id)
    return JSONResponse(view, headers={"Cache-Control": "no-store"})


@router.get("/print/{monster_id}", dependencies=[Depends(local_only)])
async def api_staff_print_state(monster_id: str) -> JSONResponse:
    view = await run_in_threadpool(_target_view, monster_id)
    return JSONResponse(view, headers={"Cache-Control": "no-store"})


class StaffPrintRequest(BaseModel):
    action: str
    expectedCount: int
    expectedDestination: str | None = None   # 確認画面に 出した 出力先(カード作成のみの 受付は 省く)


def _submit(monster_id: str, body: StaffPrintRequest) -> tuple[int, dict]:
    out_name, result = staff.resolve_target(monster_id)
    card = staff.card_summary(out_name, result)
    # 出力先・用紙の 設定は 列の ロックの 外で 確かめる(プリンターへの 問い合わせは 遅いことが ある。高2)
    problem = staff.print_problem(body.expectedDestination) if printing.print_mode() == "printer" else None
    res = printing.print_queue.submit_staff(
        out_name, card["no"], card["name"], body.action, body.expectedCount, setup_problem=problem)
    payload = {**res, "card": card}
    payload.pop("current", None)
    payload["print"] = staff.print_view(out_name)   # いつも 最新の 状態を 添える(画面は これで 出し直す)
    if problem and res.get("code") in ("setup", "setup_changed"):
        payload["setup"] = problem["setup"]   # 画面の 出力先を これで 出し直す(自動では 送り直さない)
    if res.get("ok"):
        return 200, payload
    code = res.get("code")
    status = {"conflict": 409, "unreadable": 409, "mode": 409, "setup": 409, "setup_changed": 409,
              "bad_action": 400, "write": 500}.get(code, 400)
    return status, payload


@router.post("/print/{monster_id}", dependencies=[Depends(local_only), Depends(same_origin_json)])
async def api_staff_print(monster_id: str, body: StaffPrintRequest) -> JSONResponse:
    status, payload = await run_in_threadpool(_submit, monster_id, body)
    return JSONResponse(payload, status_code=status, headers={"Cache-Control": "no-store"})
