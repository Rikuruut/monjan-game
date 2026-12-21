"""1回の生成の流れ(判定 → 画像生成 → 保存)と、料金の記録・途中の絵。

POST /api/generate(app/routes/generate.py)から呼ぶ。
エラーが起きてもサーバーは止めず、内容をPCの画面に出せる形(JSONResponse)で返す。
短いプロンプト(simple)と詳しいプロンプト(detailed)で、判定のしかたが違う(_generate_split / _generate_detailed)。
"""

from __future__ import annotations

import asyncio
import functools
import logging
import time
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

import anyio
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse

from . import config, session
from .battle import make_battle_stats, monster_image_url
from . import pc_link
from .env import env_flag
from .generator import GenerationResult, PartialCallback, get_generator
from .openai_client import allow_person, character_mode, image_candidates, image_prompt_style
from .pricing import format_cost, to_yen
from .prompts import element_effect_text
from .recognizer import (Plan, apply_element, carrier_parts, choose_plan, combine, describe, image_design_plan,
                         object_parts, quick_check, recognize, variant_plan)
from .validator import uses_photo
from .storage import append_usage_log, save_result
from .uploads import claim_upload, load_photo, remove_upload
from .ws_manager import ROLE_PC, ws_manager

logger = logging.getLogger(__name__)

# 画像生成にかかる時間の目安(秒)。ローディングの「もうすぐ!」の切り替えに使う。
# 最初は実測(gpt-image-2.5-sunburst / high で約39秒、medium で約24秒)の間くらいにしておき、
# 生成するたびに前回の実測で置きかえる
last_generate_seconds: float = 30.0

# 途中の絵(photo_id → 何枚目か → PNG)。いま作っている1回分だけを持つ(次の生成を始めるときに消す)
partials: dict[str, dict[int, bytes]] = {}
# 1枚目が名前より早く完成したときの、PCの誕生演出用。保存・失敗・中断時に破棄する。
birth_images: dict[str, bytes] = {}

# 生成は1つずつ(PCのタブが2つあるときなどに、2回呼ばれて料金が2回かからないように)
generate_lock = asyncio.Lock()

# 絵の候補(「ほかの すがた」)を待って保存する 裏の仕事。終わるまで 参照を持っておく(持たないと 途中で消されることがある)
_candidate_jobs: set[asyncio.Task] = set()


@dataclass
class _Candidate:
    """1枚目と同時に作る 絵の候補(2026年12月7日。依頼者と決めた)。ポーズ・背景だけ 1枚目と ちがう。"""

    index: int                       # 1〜(0 は 1枚目)
    design_plan: dict[str, Any]
    task: asyncio.Task


def now_iso() -> str:
    """いまの日時(記録に残す形。秒まで)。"""
    return datetime.now().isoformat(timespec="seconds")


def log_cost(cost_usd: float, at: str | None = None, **fields: Any) -> float:
    """料金の記録(outputs/api_usage_log.jsonl)に1行足し、これまでの合計(ドル)を返す。"""
    return append_usage_log(config.OUTPUTS_DIR, {"at": at or now_iso(), "cost_usd": cost_usd, **fields})


def build_usage(**parts: dict[str, Any] | None) -> dict[str, Any]:
    """処理ごとの使用量をまとめ、1回あたりの料金を試算する。

    `parts` は処理の名前ごとの使用量(recognize:判定 / check:すぐ要る判定 / describe:名前と説明 / generate:画像生成)。
    どれだけAPIを使ったかを、結果のJSONとPC画面の両方で確認できるようにする。
    料金の記録のファイルを読み書きするので、`run_in_threadpool` で呼ぶ。
    """
    costs = [u["estimated_cost_usd"] for u in parts.values() if u and u.get("estimated_cost_usd") is not None]
    total = round(sum(costs), 6) if costs else None

    usage = {
        **{name: u or {} for name, u in parts.items()},
        "total_cost_usd": total,
        "total_cost_yen": None if total is None else round(to_yen(total), 2),
        "note": "料金は2026年10月28日時点の単価による試算です(app/pricing.py)",
    }

    # APIを使ったときだけ、累計の記録に1行足す(からうちモードは記録しない)
    if total:
        cumulative = log_cost(total, **{f"{name}_tokens": (u or {}).get("total_tokens") for name, u in parts.items()})
        usage["cumulative_cost_usd"] = cumulative
        usage["cumulative_cost_yen"] = round(to_yen(cumulative), 2)

    return usage


def _seconds_since(started: float) -> float:
    return round(time.monotonic() - started, 2)


@dataclass
class _Run:
    """1回の生成の記録(写真・設定・かかった時間・使用量)。"""

    photo_id: str
    animal: str
    photo_bytes: bytes
    mood: str = "cool"      # 系統(かっこいい / かわいい / こわい。moods.py。2026年12月12日)
    started: float = field(default_factory=time.monotonic)
    settings: dict[str, Any] = field(default_factory=dict)
    timings: dict[str, float] = field(default_factory=dict)
    usages: dict[str, dict[str, Any] | None] = field(default_factory=dict)
    candidates: list[_Candidate] = field(default_factory=list)
    candidate_output: str | None = None
    claimed: bool = False

    def __post_init__(self) -> None:
        self.settings = {"animal": self.animal, "mood": self.mood, **config.current_settings()}

    def record(self, step: str, seconds: float, usage: dict[str, Any] | None) -> None:
        """1つの処理の時間と使用量を残す(step:recognize / check / describe / generate)。"""
        self.timings[step] = round(seconds, 2)
        self.usages[step] = usage

    async def report(self, monster: dict[str, Any], notes: list[str], **extra: Any) -> dict[str, Any]:
        """result.json と画面への返事に共通する項目。"""
        timings = {**self.timings, "total": _seconds_since(self.started)}
        usage = await run_in_threadpool(build_usage, **self.usages)
        return {"monster": monster, "validator_notes": notes, "settings": self.settings,
                "timings": timings, "usage": usage, **extra}


def _failed(step: str, error: str, **extra: Any) -> JSONResponse:
    """失敗の返事(PC画面にそのまま出す。ステータスは 200)。"""
    return JSONResponse(status_code=200, content={"ok": False, "step": step, "error": error, **extra})


async def generate(photo_id: str) -> JSONResponse:
    """判定と画像生成を実行して、結果を保存する。

    動物はスマホから届いたものを`photo_id`から読み出して使う。
    生成中にもう一度呼ばれたら、409 を返す(同時に2つは作らない)。
    """
    if generate_lock.locked():
        return JSONResponse(
            status_code=409,
            content={"ok": False, "step": "受付", "error": "ほかの生成が終わるまで待ってください"},
        )
    async with generate_lock:
        animal, photo_bytes, mood = await run_in_threadpool(load_photo, photo_id)
        partials.clear()
        run = _Run(photo_id, animal, photo_bytes, mood)
        logger.info("生成を開始します: photo_id=%s animal=%s mood=%s", photo_id, animal, mood)
        try:
            if image_prompt_style() == "simple":
                return await _generate_split(run)
            return await _generate_detailed(run)
        except Exception as e:
            # 判定・画像生成の失敗は、それぞれの関数の中で返す。ここに来るのは保存の失敗など、思わぬエラー。
            # スマホがローディングのまま止まらないよう、かならず error を知らせる
            logger.exception("生成の途中で思わぬエラーが起きました")
            await ws_manager.notify_progress("error")
            if run.claimed or isinstance(e, OSError):
                return _failed("サーバー", "処理を完了できません。保存先と空き容量を確認してください。", code="save_failed")
            return _failed("サーバー", f"{type(e).__name__}: {e}")
        finally:
            birth_images.pop(photo_id, None)
            # 追加候補は本体の保存成否を問わず、使用量を一度だけ回収する。
            _watch_candidates(run, run.candidates, run.candidate_output)
            if run.claimed:
                await run_in_threadpool(remove_upload, photo_id)


async def _generate_detailed(run: _Run) -> JSONResponse:
    """詳しいプロンプト:判定(設計図まで1回で作る)→(撮り直しなら終了)→ 画像生成 → 保存。

    画像プロンプトに判定の設計図(design_plan)を使うので、判定が終わってから画像生成を始める。
    """
    # ローディング:「名前を かんがえているよ」
    await ws_manager.notify_progress("naming")
    try:
        recognized = await run_in_threadpool(recognize, run.photo_bytes, run.animal, run.mood)
    except Exception as e:
        return await _recognize_failed(run, e)
    run.settings["text_model"] = recognized.model
    run.record("recognize", recognized.elapsed_seconds, recognized.usage)
    monster, notes = recognized.monster, recognized.notes

    if monster["needs_retake"]:
        return await _finish_retake(run, monster, notes)

    # ローディング:「え を かいているよ」。かかる時間の目安(前回の実測)と、名前の候補も送る
    await ws_manager.notify_progress(
        "drawing",
        expected_seconds=round(last_generate_seconds, 1),
        monster_name=monster.get("monster_name", ""),
        photo_id=run.photo_id,
        # 名前の候補(PC の3つのボタンに出す)。採用した名前を先頭にする
        name_choices=session.remember_name_choices(run.photo_id, monster),
        # タイプ(PC の がったい中の卵が そのタイプの卵に変わる。2026年11月27日)
        element=monster.get("element", ""),
    )
    await run_in_threadpool(claim_upload, run.photo_id)
    run.claimed = True
    try:
        generation = await _draw(run, monster["object_name"], monster["element"],
                                 monster.get("design_plan"), monster.get("has_person", False))
    except Exception as e:
        return await _draw_failed(run, monster, notes, e)
    return await _save_success(run, monster, notes, generation)


async def _generate_split(run: _Run) -> JSONResponse:
    """短いプロンプト:すぐ要る判定 →(撮り直しなら終了)→ 画像生成と、名前・説明を同時に → 保存。

    ※ 2026年11月2日:待ち時間を短くするため、判定を2つに分けて、名前・説明を画像生成と重ねた
      (recognizer.py の「短いプロンプトの判定」のコメント参照)。
    """
    await ws_manager.notify_progress("naming")
    # 取り込む場所・演出を先に決める(画像プロンプトと、名前・説明の両方に同じものを伝える)
    plan = choose_plan(run.animal, simple=True, mood=run.mood)
    try:
        check = await run_in_threadpool(quick_check, run.photo_bytes)
    except Exception as e:
        return await _recognize_failed(run, e)
    run.settings["text_model"] = check.model
    run.record("check", check.elapsed_seconds, check.usage)
    # タイプを 物 → 動物 → くじ の順で決める(2026年12月3日。element_rule)。どの段で決まったかを残す
    run.settings["element_source"] = apply_element(check, run.animal)
    run.settings["object_element"] = (check.raw or {}).get("object_element", "")
    # 物の当たり方(バトルの 腕の型の攻撃に使う。battle.attack_style_of。2026年12月12日)
    run.settings["object_strike"] = (check.raw or {}).get("object_strike", "")

    # 撮り直しかどうかは、すぐ要る判定だけで決まる
    first, first_notes = combine(run.animal, plan, check, None)
    if first["needs_retake"]:
        return await _finish_retake(run, first, first_notes)
    object_name, has_person = first["object_name"], first["has_person"]
    # キャラクターに関わる物は、写真もパーツ(耳・ほっぺ など特徴になりやすい)も画像モデルに渡さず、
    # 色と物の種類の言葉だけで描く(著作権の対策。2026年12月2日。prompts._RULE_CHARACTER)
    use_photo = uses_photo(first)
    parts = object_parts(first) if use_photo else {}
    generic_look = first.get("generic_look", "")
    generic_feature = first.get("generic_feature", "")
    feature_place = first.get("feature_place", "")
    # 力・もとの生き物・台の物(2026年12月2日。色だけでは そのものらしさが薄いので。prompts._RULE_CHARACTER)
    generic_power = first.get("generic_power", "")
    generic_creature = first.get("generic_creature", "")
    carrier_object = "" if use_photo else first.get("carrier_object", "")
    if carrier_object:
        # キャラの絵が 印刷されているだけの物は、絵ではなく 物そのもののパーツで合体させる(写真は 渡さないまま)
        parts = carrier_parts(first)
        object_name = carrier_object
    run.settings["photo_used"] = use_photo
    run.settings["power"] = generic_power
    run.settings["creature"] = generic_creature
    run.settings["carrier_object"] = carrier_object
    # 目印(形と色に言いかえ、元とちがう場所へ。同じ日)
    signature_mark = first.get("signature_mark", "")
    signature_from = first.get("signature_from", "")
    run.settings["signature_mark"] = signature_mark
    run.settings["character_mode"] = character_mode()
    # タイプ(上の apply_element で決めた。絵に そのタイプのエフェクトを描く。2026年12月3日。卵に知らせるのは これまでどおり names)
    element = first.get("element", "")
    run.settings["element_effect"] = element if element_effect_text(run.animal, element) else ""

    # ローディング:「え を かいているよ」(名前の候補は、名前・説明ができてから names で送る)。
    # タイプは すぐ要る判定で もう決まっているので ここで送る(卵が すぐ そのタイプに変わる。2026年12月7日。
    # それまでは names だけで送っていて、絵の候補を同時に描くようにしたら 名前・説明が遅れ、卵の変身も遅れた)
    await ws_manager.notify_progress(
        "drawing", expected_seconds=round(last_generate_seconds, 1), photo_id=run.photo_id,
        element=first.get("element", ""),
    )
    design_plan = image_design_plan(plan, run.animal, parts)
    draw_options = dict(use_photo=use_photo, generic_look=generic_look,
                        generic_feature=generic_feature, feature_place=feature_place,
                        generic_power=generic_power, generic_creature=generic_creature,
                        carrier_object=carrier_object, signature_mark=signature_mark,
                        signature_from=signature_from, character=first["character"],
                        logo_shape=first.get("logo_shape", ""))
    # 完成した絵のみ先に見せる。スマホ・印刷・候補の確定は保存後のまま。
    names_pending = True

    async def draw_first() -> GenerationResult:
        picture = await _draw(run, object_name, element, design_plan, has_person, **draw_options)
        if names_pending:
            birth_images[run.photo_id] = picture.image_bytes
            await ws_manager.broadcast(ROLE_PC, {
                "type": "progress", "stage": "birth", "photo_id": run.photo_id,
                "image_url": f"/api/birth-image/{run.photo_id}", "element": element,
                "object_name": first["object_name"],
            })
        return picture

    await run_in_threadpool(claim_upload, run.photo_id)
    run.claimed = True
    draw_task = asyncio.create_task(draw_first())
    # 絵の候補(「ほかの すがた」)も 同時に描きはじめる。1枚目を待たせないよう、途中の絵なし・あとから届く
    candidates = _start_candidates(run, plan, parts, object_name, element, has_person, draw_options)

    # 名前・説明(画像生成と同時)。失敗しても止めず、既定の名前で続ける
    describe_error = ""
    try:
        details = await run_in_threadpool(
            describe, run.photo_bytes, run.animal, object_name, plan, has_person and allow_person(),
            parts.get("object_part", ""), generic_power, first["character"], element,
            # キャラの物の 名前の材料(2026年12月4日)。台の物(絵が 印刷されているだけの物)は 写真ありでも その音を使ってよい
            generic_creature, generic_feature, bool(first.get("carrier_object")),
        )
        run.record("describe", details.elapsed_seconds, details.usage)
    except Exception as e:
        logger.warning("名前・説明を作れませんでした(既定値で続けます): %s", e)
        details, describe_error = None, str(e)
    names_pending = False
    monster, notes = combine(run.animal, plan, check, details)
    monster["design_plan"].update(parts)
    if describe_error:
        notes.append(f"名前・説明を作れなかったので、既定値にしました: {describe_error}")

    # 名前の候補をスマホに送る(子供は、絵ができるのを待つあいだに選ぶ)
    await ws_manager.notify_progress(
        "names",
        monster_name=monster.get("monster_name", ""),
        photo_id=run.photo_id,
        name_choices=session.remember_name_choices(run.photo_id, monster),
        # タイプ(PC の がったい中の卵が そのタイプの卵に変わる。2026年11月27日)
        element=monster.get("element", ""),
    )
    try:
        generation = await draw_task
    except Exception as e:
        # 1枚目が描けなかった:候補は 選ぶ画面に出ないので 保存しない(料金の記録だけ 残す)
        return await _draw_failed(run, monster, notes, e)
    return await _save_success(run, monster, notes, generation, candidates)


def candidate_image_url(photo_id: str, index: int) -> str:
    return f"/api/candidate-image/{photo_id}/{index}"


def _start_candidates(
    run: _Run, plan: Plan, parts: dict[str, str], object_name: str, element: str, has_person: bool,
    draw_options: dict[str, Any],
) -> list[_Candidate]:
    """絵の候補を `IMAGE_CANDIDATES` 枚、1枚目と同時に描きはじめる(2026年12月7日。依頼者と決めた)。

    取り込み(型・場所・パーツ)は 1枚目と同じで、ポーズ・背景だけ選び直す(recognizer.variant_plan)。
    名前・説明文・タイプ・キャラとロゴの守りは 1枚目と同じものを使う。1枚 約3円(途中の絵なし)。
    """
    count = image_candidates()
    candidates = run.candidates
    used_poses = {plan.staging.get("pose", "")}
    for index in range(1, count + 1):
        variant = variant_plan(plan, run.animal, used_poses)   # 系統は plan と同じ
        used_poses.add(variant.staging.get("pose", ""))
        design_plan = image_design_plan(variant, run.animal, parts)
        task = asyncio.create_task(_draw(run, object_name, element, design_plan, has_person,
                                         partial=False, record=False, **draw_options))
        candidates.append(_Candidate(index, design_plan, task))
    return candidates


def _watch_candidates(run: _Run, candidates: list[_Candidate], out_name: str | None) -> None:
    """候補の できあがりを 裏で待つ(1枚目の返事・誕生は 待たせない)。"""
    if not candidates:
        return
    job = asyncio.create_task(_finish_candidates(run, candidates, out_name))
    _candidate_jobs.add(job)
    job.add_done_callback(_candidate_jobs.discard)


async def _finish_candidates(run: _Run, candidates: list[_Candidate], out_name: str | None) -> None:
    """候補ができた順に outputs/<フォルダ>/candidate_<n>.png へ保存して PC に知らせ、料金を記録する。

    `out_name` が None(1枚目が描けなかった)なら 保存も 知らせも しない。
    失敗した候補は 知らせるだけ(コンテンツフィルターでも やり直さない)。最後に result.json の candidates に まとめて残す。
    """
    async def one(c: _Candidate) -> dict[str, Any]:
        entry: dict[str, Any] = {"index": c.index, "design_plan": c.design_plan}
        try:
            generation: GenerationResult = await c.task
        except Exception as e:
            logger.warning("絵の候補 %d を描けませんでした(1枚目は そのまま): %s", c.index, e)
            entry["error"] = str(e)
            if out_name:
                await ws_manager.notify_progress("candidate", photo_id=run.photo_id, index=c.index, ok=False)
            return entry
        entry.update(prompt=generation.prompt, elapsed_seconds=round(generation.elapsed_seconds, 2),
                     usage=generation.usage, notes=generation.notes)
        cost = (generation.usage or {}).get("estimated_cost_usd")
        if cost:
            await run_in_threadpool(functools.partial(
                log_cost, cost, kind="candidate", photo_id=run.photo_id, index=c.index,
                generate_tokens=generation.usage.get("total_tokens"),
            ))
        if out_name and await run_in_threadpool(session.save_candidate, out_name, c.index, generation.image_bytes):
            await ws_manager.notify_progress("candidate", photo_id=run.photo_id, index=c.index, ok=True,
                                             image_url=candidate_image_url(run.photo_id, c.index))
        return entry

    entries = await asyncio.gather(*(one(c) for c in candidates))
    if not out_name:
        return
    costs = [e["usage"]["estimated_cost_usd"] for e in entries if (e.get("usage") or {}).get("estimated_cost_usd")]

    def change(data: dict[str, Any]) -> None:
        data["candidates"] = entries
        if costs:
            usage = data.setdefault("usage", {})
            usage["candidates_cost_usd"] = round(sum(costs), 6)
            usage["candidates_cost_yen"] = round(to_yen(sum(costs)), 2)

    await run_in_threadpool(session.edit_result, out_name, change)
    logger.info("絵の候補を保存しました: %s(%d/%d枚)", out_name,
                sum(1 for e in entries if "error" not in e), len(entries))


def partial_image_url(photo_id: str, index: int) -> str:
    return f"/api/partial-image/{photo_id}/{index}"


def _partial_sender(photo_id: str, total: int) -> PartialCallback | None:
    """途中の絵を受け取って、PC画面に知らせる関数を作る(画像生成のスレッドから呼ばれる)。"""
    if total <= 0:
        return None

    def send(index: int, png: bytes) -> None:
        partials.setdefault(photo_id, {})[index] = png
        # スレッドから、非同期の WebSocket の送信を呼ぶ
        anyio.from_thread.run(functools.partial(
            ws_manager.notify_progress, "partial",
            photo_id=photo_id, index=index + 1, total=total,
            image_url=partial_image_url(photo_id, index),
        ))

    return send


async def _draw(
    run: _Run, object_name: str, element: str, design_plan: dict[str, Any] | None, has_person: bool,
    use_photo: bool = True, generic_look: str = "", generic_feature: str = "", feature_place: str = "",
    generic_power: str = "", generic_creature: str = "", carrier_object: str = "",
    signature_mark: str = "", signature_from: str = "", character: str = "none", logo_shape: str = "",
    partial: bool = True, record: bool = True,
) -> GenerationResult:
    """画像生成。設定・時間・使用量を run に残す。失敗したら例外のまま返す。

    `use_photo` が False のときは、写真を画像モデルに渡さず `generic_look` の言葉で描く(キャラクターの絵がある物)。
    絵の候補(「ほかの すがた」)は `partial=False`(途中の絵なし)・`record=False`(run には残さず、_finish_candidates が残す)。
    """
    global last_generate_seconds
    generator = get_generator()
    on_partial = _partial_sender(run.photo_id, getattr(generator, "partial_images", 0)) if partial else None
    generation = await run_in_threadpool(
        functools.partial(
            generator.generate, run.photo_bytes, run.animal, object_name, element,
            design_plan, has_person, on_partial, use_photo=use_photo, generic_look=generic_look,
            generic_feature=generic_feature, feature_place=feature_place, generic_power=generic_power,
            generic_creature=generic_creature, carrier_object=carrier_object,
            signature_mark=signature_mark, signature_from=signature_from, character=character,
            logo_shape=logo_shape,
        ),
    )
    if not record:
        return generation
    run.settings["image_model"] = generation.model
    run.settings["image_quality"] = generation.quality
    run.settings["image_size"] = generation.size
    run.record("generate", generation.elapsed_seconds, generation.usage)
    # 次のローディングで使う「画像生成にかかる時間の目安」を更新する(からうちモードの0秒は使わない)
    if generation.elapsed_seconds > 1:
        last_generate_seconds = generation.elapsed_seconds
    return generation


async def _recognize_failed(run: _Run, e: Exception) -> JSONResponse:
    logger.warning("判定に失敗しました: %s", e)
    await ws_manager.notify_progress("error")
    return _failed("判定", str(e), settings=run.settings)


async def _finish_retake(run: _Run, monster: dict[str, Any], notes: list[str]) -> JSONResponse:
    """撮り直し:画像生成は呼ばずに終わる(判定の分だけ料金がかかる)。"""
    report = await run.report(monster, notes, needs_retake=True)
    result = {"created_at": now_iso(), "animal": run.animal, **report}
    await run_in_threadpool(save_result, config.OUTPUTS_DIR, None, None, result)
    await run_in_threadpool(remove_upload, run.photo_id)

    logger.info("撮り直しと判定されました: %s", monster["retake_reason"])
    await ws_manager.notify_progress("retake", reason=monster["retake_reason"])
    return JSONResponse({"ok": True, "retake_reason": monster["retake_reason"], **report})


async def _draw_failed(run: _Run, monster: dict[str, Any], notes: list[str], e: Exception) -> JSONResponse:
    logger.warning("画像生成に失敗しました: %s", e)
    await ws_manager.notify_progress("error")
    # 判定までは成功しているので、その分の料金は発生している
    return _failed("画像生成", str(e), **(await run.report(monster, notes)))


async def _save_success(
    run: _Run, monster: dict[str, Any], notes: list[str], generation: GenerationResult,
    candidates: list[_Candidate] | None = None,
) -> JSONResponse:
    """できた絵と結果を保存し、PC とスマホに知らせる。"""
    report = await run.report(monster, notes, generator_notes=generation.notes)
    now = datetime.now()
    # カードの No.(通し番号。2026年12月10日から。app/card.py)。生成は generate_lock で1つずつなので、番号はかぶらない。
    # PC 2台(.env の PC_LINK)のときは 1台目が 2台分を 出す。2台目は 返事を 最大2秒 待ち、なければ 番号まち(app/pc_link.py)
    card = await run_in_threadpool(pc_link.assign_card_number, pc_link.new_request_id())

    # 画像を作っているあいだに、子供がスマホで名前を選んでいたら、その名前にする
    # (report の monster は同じ辞書なので、ここで変えれば返事と result.json の両方に入る)
    session.apply_chosen_name(run.photo_id, monster)
    result = {
        "created_at": now.isoformat(timespec="seconds"),
        "animal": run.animal,
        **report,
        "image_prompt": generation.prompt,
        "needs_retake": False,
        # じゃんけんバトルの ⚔ と ♡(app/battle.py)
        "battle": make_battle_stats(),
        "card": card,
    }
    photo = run.photo_bytes if env_flag("KEEP_SOURCE_PHOTOS") else None
    out_dir = await run_in_threadpool(save_result, config.OUTPUTS_DIR, photo, generation.image_bytes, result)
    monster_url = monster_image_url(run.photo_id)
    candidate_count = len(candidates or [])
    if candidate_count:
        # 1枚目に戻せるよう控えを保存する。ほかの候補は裏で届いた順に保存する。
        await run_in_threadpool(session.save_candidate, out_dir.name, 0, generation.image_bytes)
        run.candidate_output = out_dir.name
    session.photo_outputs[run.photo_id] = out_dir.name
    if card.get("pending"):
        pc_link.filler.wake()   # 保存したので 番号まちを 埋めに 行かせる

    # ローディング:終わり。スマホにもモンスターの絵を見せるため、画像のURLも送る
    await ws_manager.notify_progress(
        "done",
        photo_id=run.photo_id,
        monster_name=monster.get("monster_name", ""),
        image_url=monster_url,
        candidates=candidate_count,
    )

    logger.info("生成が完了しました: %s (合計 %.1f秒, 試算 %s)",
                out_dir.name, report["timings"]["total"], format_cost(report["usage"].get("total_cost_usd")))

    return JSONResponse({
        "ok": True,
        "needs_retake": False,
        **report,
        "monster_url": monster_url,
        "output_dir": out_dir.name,
        # 1枚目のほかに 作っている絵の候補の数(PC が「ほかの すがた」を出すか決める。届くのは WebSocket の candidate)
        "candidates": candidate_count,
        "candidate_urls": [candidate_image_url(run.photo_id, i) for i in range(candidate_count + 1)],
    })
