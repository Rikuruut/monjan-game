"""できたモンスターを渡す(じゃんけんバトル・カード・開発者メニューの「作ったモンスターで戦う」)。API は呼ばない。"""

from __future__ import annotations

import asyncio
import json
import logging
from pathlib import Path
from tempfile import TemporaryDirectory

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse, JSONResponse, Response
from pydantic import BaseModel

from .. import config
from ..battle import DEMO_ID, demo_battle_monster, output_image_url, recent_monster_entry, to_battle_monster
from ..card import (
    CARD_PDF_NAME, CARD_PNG_NAME, card_number, card_png_filename, card_png_is_fresh, make_card_pdf, make_card_png, to_card,
)
from ..kiosk import find_browser
from ..data_usage import storage_usage
from ..image_store import image_path, png_bytes, save_image
from .. import print_calibration, winprint
from ..publish import mark_for_publish, publisher
from ..printing import (
    SENT, SHEET_PDF_NAME, make_back_pdf, make_calibration_sheet, make_sheet_pdf, print_queue, printer_info, printer_name,
    read_print_state, resolved_printer,
)
from ..session import find_monster
from ..storage import OUTPUT_NAME_PATTERN, RESULT_NAME, iter_finished_outputs, monster_path

from .. import operations
from .staff import local_only, _is_loopback
from .gallery import require_venue

logger = logging.getLogger(__name__)


def restrict_print(request: Request):
    # 運営用の起動時も、従来の印刷経路を使えるのはゲームPCだけ。
    if operations.enabled():
        local_only(request)


def check_saved_card(request: Request):
    """保存済み作品への会場からの直接アクセスも一覧と同じ判定にする。"""
    if request.client and _is_loopback(request.client.host):
        return
    for key in request.path_params.values():
        if OUTPUT_NAME_PATTERN.fullmatch(key):
            require_venue(key)


router = APIRouter(dependencies=[Depends(check_saved_card)])

RECENT_MONSTERS_LIMIT = 30


@router.get(f"/api/battle-monster/{DEMO_ID}")
async def api_battle_monster_demo(name: str | None = None) -> JSONResponse:
    """テストプレイ・確認用の見本(ゴリラ × はさみ)を、バトルが読む形で返す(バトルの /battle/?play=demo が読む)。
    下の {photo_id} より先に書く(先に書いたほうが使われる)。"""
    return JSONResponse(demo_battle_monster(name))


@router.get("/api/battle-monster/{photo_id}")
async def api_battle_monster(photo_id: str) -> JSONResponse:
    """できたモンスターを、じゃんけんバトルが読む形で返す(バトルの /battle/?photo=<photo_id> が読む)。

    photo_id の代わりに outputs/ のフォルダ名も受け付ける(開発者メニューの「作ったモンスターで戦う」。
    サーバーを再起動したあとでも、前に作ったモンスターで戦える)。
    """
    _, result, image = await run_in_threadpool(find_monster, photo_id)
    return JSONResponse(to_battle_monster(photo_id, result, image=image))


# ----------------------------------------------------------------------
# モンスターカード(印刷用。2026年11月9日の試作。app/card.py・static/card/)
# ----------------------------------------------------------------------
def _card_data(monster_id: str) -> dict:
    out_name, result, _ = find_monster(monster_id)
    # 絵は、サーバーを再起動したあとでも見られるフォルダ名の URL にする
    monster = to_battle_monster(monster_id, result, image=output_image_url(out_name))
    no = card_number(config.OUTPUTS_DIR, out_name, result)
    # output_dir:スマホが 最後のカードを覚えておくための フォルダ名(photo_id はサーバーを再起動すると引けないため。2026年12月1日)
    return {**to_card(monster, result.get("created_at") or "", no), "output_dir": out_name}


# 看板モンスター3体(バトルのボス)のカード(2026年12月10日。文化祭の フライヤー /flyer に 載せる)。
# 中身は ビルド済みの バトルの JSON(static/battle/data/monsters/boss_<key>.json)。名前・数字は バトルと同じ(まだ仮)。
# key は パスに使うので、決まった3つだけ 受け付ける。刷る・公開する には つながない(見せるだけ)
BOSS_CARD_PREFIX = "boss-"
BOSS_CARD_KEYS = ("lion_car", "dolphin_umbrella", "trex_scissors")


def _boss_card_data(key: str) -> dict:
    if key not in BOSS_CARD_KEYS:
        raise HTTPException(status_code=404, detail="看板モンスターが 見つかりません")
    path = config.STATIC_DIR / "battle" / "data" / "monsters" / f"boss_{key}.json"
    try:
        monster = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        raise HTTPException(status_code=404, detail="看板モンスターの JSON を 読めません(バトルを ビルドしてください)") from e
    # 絵の パスは バトルの中の パス(/monsters/…)なので、サーバーの /battle/ を 前に付ける
    image = monster.get("image") or ""
    if image.startswith("/") and not image.startswith("/battle/"):
        image = "/battle" + image
    return to_card({**monster, "image": image}, no=None)


@router.get("/api/card-data/{monster_id}")
async def api_card_data(monster_id: str, request: Request, name: str | None = None) -> JSONResponse:
    """カードに載せる情報。demo は見本のゴリラ × はさみ(?name= で名前)・boss-<key> は 看板モンスター。"""
    if monster_id == DEMO_ID:
        return JSONResponse(to_card(demo_battle_monster(name), no=0))
    if monster_id.startswith(BOSS_CARD_PREFIX):
        return JSONResponse(await run_in_threadpool(_boss_card_data, monster_id[len(BOSS_CARD_PREFIX):]))
    card = await run_in_threadpool(_card_data, monster_id)
    if not OUTPUT_NAME_PATTERN.fullmatch(monster_id) and request.client and not _is_loopback(request.client.host):
        card["image"] = f"/api/monster-image/{monster_id}"
    return JSONResponse(card)


@router.post("/api/card-pdf/{monster_id}")
async def api_card_pdf(monster_id: str) -> JSONResponse:
    """カードを PDF にして outputs/<フォルダ>/card.pdf に残す(ブラウザを画面に出さずに使う。API は使わない)。"""
    if monster_id == DEMO_ID:
        return JSONResponse({"ok": False, "error": "見本のモンスターは PDF にしません"}, status_code=400)
    out_name, _, _ = await run_in_threadpool(find_monster, monster_id)
    browser = find_browser()
    if browser is None:
        return JSONResponse({"ok": False, "error": "ブラウザ(Edge / Chrome)が見つかりません"}, status_code=500)
    out_path = config.OUTPUTS_DIR / out_name / CARD_PDF_NAME
    url = f"http://localhost:{config.PORT}/card?id={out_name}"
    try:
        # ブラウザがこのサーバーからカードのページを読むので、待つあいだもサーバーが止まらないよう別のスレッドで
        await run_in_threadpool(make_card_pdf, browser, url, out_path)
    except RuntimeError as e:
        logger.warning("カードの PDF を作れませんでした(%s): %s", out_name, e)
        return JSONResponse({"ok": False, "error": str(e)}, status_code=500)
    logger.info("カードの PDF を保存しました: %s", out_path)
    return JSONResponse({"ok": True, "output_dir": out_name, "file": CARD_PDF_NAME})


# 印刷(2026年12月3日。app/printing.py):「たたかう!」で 自動で 刷る列に積む。刷り直し・ためし刷りは 開発者メニューから
@router.post("/api/card-print/{monster_id}", dependencies=[Depends(restrict_print)])
async def api_card_print(monster_id: str, force: bool = False) -> JSONResponse:
    """カードを 刷る列に積んで すぐ返す(刷り上がりは待たない)。同じモンスターは1回だけ(force で もう一度)。"""
    if monster_id == DEMO_ID:
        return JSONResponse({"ok": False, "error": "見本のモンスターは 刷りません"}, status_code=400)
    card = await run_in_threadpool(_card_data, monster_id)
    # 旧版の出力履歴を残す。印だけでWeb掲載を許可しない。
    if await run_in_threadpool(mark_for_publish, card["output_dir"]):
        publisher.wake()
    res = await run_in_threadpool(print_queue.submit, card["output_dir"], card.get("no"), card.get("name") or "", force)
    return JSONResponse(res)


@router.get("/api/print-jobs")
async def api_print_jobs() -> dict:
    """いまの印刷の設定と、直近の印刷(新しい順。開発者メニューの「印刷」)。"""
    info = await run_in_threadpool(printer_info)   # gdi は プリンターへ 問い合わせる(60秒 ためておく)
    return {**info, "jobs": print_queue.jobs()}


@router.get("/api/card-sheet-pdf/{out_name}")
async def api_card_sheet_pdf(out_name: str, make: bool = False) -> FileResponse:
    """はがきの 表の PDF(開発者メニューの「PDF を見る」)。make=true なら 刷らずに いま作る(確かめる用。約8秒)。"""
    if not OUTPUT_NAME_PATTERN.match(out_name or ""):
        raise HTTPException(status_code=400, detail="フォルダの名前の形が正しくありません")
    path = config.OUTPUTS_DIR / out_name / SHEET_PDF_NAME
    if not make and not path.is_file():
        state = read_print_state(out_name)
        make = bool(isinstance(state, dict) and state.get("status") == SENT and state.get("sent_pdf_mtime_ns"))
    if make:
        if not (config.OUTPUTS_DIR / out_name / RESULT_NAME).is_file():
            raise HTTPException(status_code=404, detail="そのモンスターは 見つかりませんでした")
        try:
            # ブラウザがこのサーバーからカードのページを読むので、待つあいだもサーバーが止まらないよう別のスレッドで
            path = await run_in_threadpool(make_sheet_pdf, out_name)
        except RuntimeError as e:
            raise HTTPException(status_code=500, detail=str(e)) from e
    if not path.is_file():
        raise HTTPException(status_code=404, detail="まだ PDF がありません")
    return FileResponse(path, media_type="application/pdf", headers={"Cache-Control": "no-cache"})


# カードの うら(2026年12月7日):全員同じなので、前の日に はがきへ まとめて刷る
@router.get("/api/card-back-pdf")
async def api_card_back_pdf() -> FileResponse:
    """はがきの うらの PDF を いま作って返す(開発者メニューの「うらの PDF を見る」。約8秒)。"""
    try:
        path = await run_in_threadpool(make_back_pdf)
    except RuntimeError as e:
        raise HTTPException(status_code=500, detail=str(e)) from e
    return FileResponse(path, media_type="application/pdf", headers={"Cache-Control": "no-cache"})


# 表・うら の 用紙の設定を 覚える(2026年12月9日。app/winprint.py。PRINT_ENGINE=gdi のとき 使う):
# Windows の「印刷設定」の既定を 表用(光沢)/ うら用(郵便はがき)にして 押すと、その設定を outputs/print-devmode-<面>.json に残す
@router.post("/api/print-devmode/{side}", dependencies=[Depends(restrict_print)])
async def api_print_devmode(side: str, forget: bool = False) -> dict:
    if side not in winprint.SIDES:
        raise HTTPException(status_code=400, detail="面は front か back です")
    if forget:
        winprint.forget_devmode(side)
        return {"ok": True, "side": side, "forgot": True}
    try:
        return {"ok": True, **await run_in_threadpool(winprint.remember_devmode, side, printer_name())}
    except RuntimeError as e:
        raise HTTPException(status_code=500, detail=str(e)) from e


@router.post("/api/card-back-print", dependencies=[Depends(restrict_print)])
async def api_card_back_print(copies: int = 10) -> JSONResponse:
    """カードの うらを copies 枚(1〜MAX_BACK_COPIES)刷る列に積んで すぐ返す。"""
    res = await run_in_threadpool(print_queue.submit_back, copies)
    return JSONResponse(res, status_code=200 if res["ok"] else 400)


# 大きさと位置の補正(2026年12月15日。app/print_calibration.py):面ごとに ものさしを 補正なしで 刷り、
# 紙の ふちから 4本の線まで 測った値を 覚える。gdi は 刷るときに その面の 倍率・ずれの 逆で 置く
def _check_side(side: str) -> None:
    if side not in print_calibration.SIDES:
        raise HTTPException(status_code=400, detail="面は front か back です")


@router.post("/api/print-calibration-sheet/{side}", dependencies=[Depends(restrict_print)])
async def api_print_calibration_sheet(side: str) -> JSONResponse:
    """ものさしを 1枚 刷る列に積んで すぐ返す(補正なし。表用は 光沢の面・うら用は 宛名面に)。"""
    _check_side(side)
    res = await run_in_threadpool(print_queue.submit_calibration, side)
    return JSONResponse(res, status_code=200 if res["ok"] else 400)


@router.get("/api/print-calibration-sheet/{side}")
async def api_print_calibration_sheet_image(side: str) -> FileResponse:
    """ものさしの 絵(刷らずに 見る)。"""
    _check_side(side)
    path = await run_in_threadpool(make_calibration_sheet, side)
    return FileResponse(path, media_type="image/png", headers={"Cache-Control": "no-cache"})


class CalibrationMeasured(BaseModel):
    """紙の ふちから 線の まんなか までの mm(A 左→左の線・B 左→右の線・C 上→上の線・D 上→下の線)。"""

    left: float
    right: float
    top: float
    bottom: float


@router.post("/api/print-calibration/{side}", dependencies=[Depends(restrict_print)])
async def api_print_calibration(side: str, measured: CalibrationMeasured | None = None, forget: bool = False) -> JSONResponse:
    """測った値を 覚える(forget=true で 消す = 補正なし)。おかしな値は 400(理由つき)。"""
    _check_side(side)
    if forget:
        print_calibration.forget(side)
        return JSONResponse({"ok": True, "side": side, "forgot": True})
    if measured is None:
        raise HTTPException(status_code=400, detail="測った値(left・right・top・bottom)が ありません")
    printer = await run_in_threadpool(resolved_printer)
    try:
        record = print_calibration.save(side, printer, measured.model_dump())
    except ValueError as e:
        return JSONResponse({"ok": False, "error": str(e)}, status_code=400)
    return JSONResponse({"ok": True, **record, "info": print_calibration.info(printer)})


# スマホの「ほぞん」(2026年12月2日):カードの表を PNG にして返す。
# 初回はブラウザで撮り、原寸で保存。スマホには保存形式によらず PNG を渡す。
# 同じフォルダを 同時に撮らないよう、フォルダごとに 鍵をかける(スマホが 先に頼んだのと ほぞんを押したのが 重なっても1回)
_png_locks: dict[str, asyncio.Lock] = {}
# 撮るブラウザは 1つずつ(2026年12月10日):PNG のプロフィールは 1つなので、ちがうフォルダでも 同時に撮ると
# 2つ目の Edge が 1つ目に 引き継いで すぐ終わり、PNG が書き出されずに 500 になった(公開の作業と 重なったとき)
_png_browser_lock = asyncio.Lock()


def _capture_card(browser: Path, url: str, folder: Path) -> bytes:
    # 再撮影に失敗しても前のカードを失わないよう、一時フォルダで撮る。
    with TemporaryDirectory(dir=folder) as tmp:
        shot = Path(tmp) / CARD_PNG_NAME
        make_card_png(browser, url, shot)
        data = shot.read_bytes()
    save_image(folder / CARD_PNG_NAME, data)
    return data


@router.get("/api/card-image/{monster_id}")
async def api_card_image(monster_id: str) -> Response:
    """カードの表の PNG(スマホで 長押しして カメラロールに ほぞんする)。API は使わない。"""
    if monster_id == DEMO_ID:
        raise HTTPException(status_code=400, detail="見本のモンスターは 画像にしません")
    out_name, result, _ = await run_in_threadpool(find_monster, monster_id)
    out_dir = config.OUTPUTS_DIR / out_name
    lock = _png_locks.setdefault(out_name, asyncio.Lock())
    async with lock:
        cached = image_path(out_dir / CARD_PNG_NAME)
        if card_png_is_fresh(cached, out_dir / RESULT_NAME):
            data = await run_in_threadpool(png_bytes, cached)
        else:
            browser = find_browser()
            if browser is None:
                raise HTTPException(status_code=500, detail="ブラウザ(Edge / Chrome)が見つかりません")
            url = f"http://localhost:{config.PORT}/card?id={out_name}&embed=1"
            try:
                # ブラウザがこのサーバーからカードのページを読むので、待つあいだもサーバーが止まらないよう別のスレッドで
                async with _png_browser_lock:
                    data = await run_in_threadpool(_capture_card, browser, url, out_dir)
            except (OSError, RuntimeError) as e:
                logger.warning("カードの PNG を作れませんでした(%s): %s", out_name, e)
                raise HTTPException(status_code=500, detail=str(e)) from e
            logger.info("カードの原画を保存しました: %s", out_name)
    filename = card_png_filename(card_number(config.OUTPUTS_DIR, out_name, result))
    return Response(
        data,
        media_type="image/png",
        headers={"Content-Disposition": f'inline; filename="{filename}"', "Cache-Control": "no-cache"},
    )


# ----------------------------------------------------------------------
# 開発者メニューの「作ったモンスターで戦う」(outputs/ に残っている絵から選ぶ)
# ----------------------------------------------------------------------
def _recent_monsters() -> list[dict]:
    monsters = []
    for out_name, result in iter_finished_outputs(config.OUTPUTS_DIR, newest_first=True):
        if result.get("needs_retake"):
            continue
        monsters.append(recent_monster_entry(out_name, result))
        if len(monsters) >= RECENT_MONSTERS_LIMIT:
            break
    return monsters


@router.get("/api/storage-usage")
async def api_storage_usage() -> JSONResponse:
    return JSONResponse(await run_in_threadpool(storage_usage), headers={"Cache-Control": "no-store"})


@router.get("/api/recent-monsters", dependencies=[Depends(local_only)])
async def api_recent_monsters() -> dict:
    """outputs/ にある、絵までできたモンスター(新しい順に最大30件)。"""
    return {"monsters": await run_in_threadpool(_recent_monsters)}


@router.get("/api/output-image/{out_name}")
async def api_output_image(out_name: str) -> FileResponse:
    """outputs/<out_name>/ のモンスターの絵。フォルダ名の形を確かめて、outputs/ の外は読ませない。"""
    if not OUTPUT_NAME_PATTERN.match(out_name or ""):
        raise HTTPException(status_code=400, detail="フォルダの名前の形が正しくありません")
    path = monster_path(config.OUTPUTS_DIR / out_name)
    if not path.is_file():
        raise HTTPException(status_code=404, detail="その絵は見つかりませんでした")
    return FileResponse(path, media_type="image/" + path.suffix[1:], headers={"Cache-Control": "no-cache"})
