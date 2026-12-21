"""撮影 → 合体 → 誕生(写真を受け取る・生成する・名前を選ぶ・絵を返す)。"""

from __future__ import annotations

import logging

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse, JSONResponse, Response

from .. import config, pipeline, session
from ..battle import monster_image_url
from ..openai_client import MAX_IMAGE_CANDIDATES
from ..storage import candidate_name, monster_path
from ..uploads import check_photo_id, photo_path, save_upload, remove_upload
from ..ws_manager import ws_manager

logger = logging.getLogger(__name__)

router = APIRouter()

# 大画面が 写真を 受け取れないときに スマホへ 出す 言葉(子供が 読む)
PHOTO_BUSY_MESSAGE = "まえの ひとが まだ あそんでいるよ。おわったら もういちど おくってね"


def _not_received(code):
    detail = PHOTO_BUSY_MESSAGE if code == "busy" else "おおきな がめんを たしかめてね。しゃしんが でていなければ もういちど おくってね"
    return JSONResponse(status_code=409, content={"ok": False, "code": code, "detail": detail})


@router.post("/api/upload")
async def api_upload(
    photo: UploadFile = File(...),
    animal: str = Form(""),
    mood: str = Form(""),
    require_pc: bool = Form(False),
) -> JSONResponse:
    """スマホから写真と、スマホで選ばれた動物・系統(かっこいい など。app/moods.py)を受け取る。

    動物の名前と系統は`photo_id`に紐づけて覚えておき、生成のときに使う(app/uploads.py)。

    大画面が 前の子の 体験の とちゅう(がったい・誕生・名前えらび・保存・印刷の 受付・スタッフ操作)なら 受け取らない
    (2026年12月18日。design/staff-menu-review.md の 高1)。保存も PC への 知らせも しないで 409 を 返し、スマホは 写真を
    残したまま「おわったら もういちど おくってね」を 出す。撮影待ちに なってから 送り直せば 受け取る。
    """
    if ws_manager.photo_gate_closed():
        return _not_received("busy")
    if require_pc and ws_manager.receiver() is None:
        return _not_received("offline")
    data = await photo.read()
    if not data:
        raise HTTPException(status_code=400, detail="写真が空です")

    photo_id, animal_name, mood_key = await run_in_threadpool(save_upload, data, animal, mood)
    photo_url = f"/api/photo/{photo_id}"

    # PCに「写真が届いた」と知らせる / スマホに受け取り完了を伝える
    result = await ws_manager.notify_photo_received(photo_id, photo_url, animal_name, mood_key, require_pc=require_pc)
    if result != "ok":
        # 返事だけ消えた場合はPCが使用中かもしれないため、期限切れ時に整理する。
        if result == "busy":
            await run_in_threadpool(remove_upload, photo_id)
        return _not_received(result)
    await ws_manager.notify_upload_done(photo_id)

    return JSONResponse({
        "ok": True,
        "photo_id": photo_id,
        "photo_url": photo_url,
        "animal": animal_name,
        "mood": mood_key,
    })


@router.get("/api/photo/{photo_id}")
async def api_photo(photo_id: str) -> FileResponse:
    """スマホから届いた写真(PC画面に出す)。"""
    path = photo_path(check_photo_id(photo_id))
    if not path.is_file():
        raise HTTPException(status_code=404, detail="その写真は見つかりませんでした")
    return FileResponse(path, media_type="image/jpeg", headers={"Cache-Control": "no-store"})


@router.get("/api/birth-image/{photo_id}")
async def api_birth_image(photo_id: str) -> Response:
    """名前の処理中にPCで使う1枚目。取得前に保存が完了したら保存済みの絵を返す。"""
    image = pipeline.birth_images.get(check_photo_id(photo_id))
    if image is None:
        return await api_monster_image(photo_id)
    return Response(content=image, media_type="image/png", headers={"Cache-Control": "no-store"})


@router.get("/api/monster-image/{photo_id}")
async def api_monster_image(photo_id: str) -> FileResponse:
    """できたモンスターの絵(PC画面とスマホに出す)。サーバーを再起動すると、前の絵はここからは見られない。"""
    out_name = session.photo_outputs.get(check_photo_id(photo_id))
    path = monster_path(config.OUTPUTS_DIR / out_name) if out_name else None
    if path is None or not path.is_file():
        raise HTTPException(status_code=404, detail="その絵は見つかりませんでした")
    # 「ほかの すがた」で原画が入れかわるため、毎回新しさを確かめる。
    return FileResponse(path, media_type="image/" + path.suffix[1:], headers={"Cache-Control": "no-cache"})


@router.get("/api/candidate-image/{photo_id}/{index}")
async def api_candidate_image(photo_id: str, index: int) -> FileResponse:
    """絵の候補(「ほかの すがた」。0 は 1枚目の控え、1〜 は 同時に作った候補。2026年12月7日)。"""
    out_name = session.photo_outputs.get(check_photo_id(photo_id))
    path = config.OUTPUTS_DIR / out_name / candidate_name(index) if out_name and 0 <= index <= 9 else None
    if path is None or not path.is_file():
        raise HTTPException(status_code=404, detail="その絵の候補は見つかりませんでした")
    return FileResponse(path, media_type="image/png")


@router.post("/api/choose-image")
async def api_choose_image(photo_id: str = Form(...), index: int = Form(...)) -> JSONResponse:
    """子供が「ほかの すがた」で選んだ絵を原画として保存する。

    カード・バトル・ギャラリー・印刷は選んだ絵を共用する。
    印刷は「たたかう!」で始まるので、それより前に選ぶ。
    """
    out_name = session.photo_outputs.get(check_photo_id(photo_id))
    if not out_name:
        raise HTTPException(status_code=404, detail="その写真のモンスターは見つかりませんでした")
    try:
        await run_in_threadpool(session.choose_image, out_name, index)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="その絵の候補は見つかりませんでした")
    except OSError:
        raise HTTPException(status_code=503, detail="絵を保存できませんでした")
    logger.info("子供が絵の候補を選びました: %s → %d", photo_id, index)
    return JSONResponse({"ok": True, "index": index, "image_url": monster_image_url(photo_id)})


@router.get("/api/partial-image/{photo_id}/{index}")
async def api_partial_image(photo_id: str, index: int) -> Response:
    """画像生成の途中の絵(PC画面のがったい中に、うずの中心に透かして見せる)。"""
    png = pipeline.partials.get(check_photo_id(photo_id), {}).get(index)
    if png is None:
        raise HTTPException(status_code=404, detail="その途中の絵は見つかりませんでした")
    return Response(content=png, media_type="image/png")


@router.post("/api/generate")
async def api_generate(photo_id: str = Form(...)) -> JSONResponse:
    """判定と画像生成を実行して、結果を保存する(app/pipeline.py)。"""
    return await pipeline.generate(photo_id)


@router.post("/api/revealed")
async def api_revealed(
    photo_id: str = Form(...), chosen_image: int | None = Form(None, ge=0, le=MAX_IMAGE_CANDIDATES),
) -> JSONResponse:
    """PC 画面で誕生の演出が終わったことを受け取り、スマホにも絵を見せるよう知らせる。

    ※ 2026年11月2日:それまでスマホは、絵ができた(done)ときにすぐ絵を見せていたので、
      PC のたまごが割れる前に、スマホにモンスターが出てしまっていた。
    """
    if check_photo_id(photo_id) not in session.photo_outputs:
        raise HTTPException(status_code=404, detail="その写真のモンスターは見つかりませんでした")
    choices = session.name_choices.get(photo_id) or [""]
    name = session.chosen_names.get(photo_id) or choices[0]
    await ws_manager.notify_revealed(photo_id, monster_image_url(photo_id), name)
    await run_in_threadpool(session.finish_candidates, session.photo_outputs[photo_id], chosen_image)
    return JSONResponse({"ok": True})


@router.post("/api/choose-name")
async def api_choose_name(photo_id: str = Form(...), name: str = Form(...)) -> JSONResponse:
    """子供が PC の3つのボタンで選んだ名前を受け取る(choices.js の chooseName。2026年11月9日まではスマホで選んでいた)。

    画像を作っている途中なら、保存のときにその名前にする。
    画像ができたあとなら、保存した result.json の名前を書きかえる。
    どちらの場合も、PC画面のカードの名前を書きかえるよう知らせる。
    """
    choices = session.name_choices.get(photo_id)
    if not choices:
        raise HTTPException(status_code=404, detail="この写真の名前の候補が見つかりません")
    if name not in choices:
        raise HTTPException(status_code=400, detail="候補にない名前です")

    out_name = session.photo_outputs.get(photo_id)
    if out_name and not await run_in_threadpool(session.save_chosen_name, out_name, name):
        raise HTTPException(status_code=503, detail="名前を保存できませんでした")
    session.chosen_names[photo_id] = name

    await ws_manager.notify_name_chosen(photo_id, name)
    logger.info("子供が名前を選びました: %s → %s", photo_id, name)
    return JSONResponse({"ok": True, "name": name})
