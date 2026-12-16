"""物の判定(テキスト用モデル)。

写真と動物の名前をモデルに渡し、モンスター情報をJSONで受け取る。
決まった形式で受け取るため、OpenAI APIの構造化出力(JSONスキーマ指定)を使う。
"""

from __future__ import annotations

import base64
import dataclasses
import logging
import random
import time
from dataclasses import dataclass, field
from typing import Any, Callable, Literal

from pydantic import BaseModel

from .env import env_str
from .openai_client import allow_person, get_client, is_dry_run
from .element_rule import decide_element
from .pricing import format_cost, read_usage
from .prompts import (
    COMMON_BACKGROUND_PLACES,
    COMMON_BACKGROUND_RATIO,
    FUSION_PARTS,
    FUSION_STYLES,
    FUSION_TYPES,
    NAME_TEST_INSTRUCTIONS,
    QUICK_CHECK_PROMPT,
    STAGING_OPTIONS,
    ElementName,
    background_place_candidates,
    background_place_group,
    build_describe_instructions,
    build_describe_prompt,
    build_name_test_prompt,
    build_quick_check_instructions,
    build_recognize_instructions,
    build_recognize_prompt,
    common_background_place_candidates,
    MOOD_PLACES,
    mood_places,
    fusion_part_candidates,
    fusion_part_place,
    mood_expressions,
    mood_pose_candidates,
    pose_candidates,
    view_candidates,
    scene_candidates,
    scene_tone,
    sub_part_candidates,
    weapon_part,
)
from .validator import DEFAULT_RETAKE_REASON, choose_monster_name, validate_monster

logger = logging.getLogger(__name__)


class RecognizeError(RuntimeError):
    """判定に失敗したときのエラー。"""


class DesignPlan(BaseModel):
    """融合デザイン(画像生成プロンプトに差し込む設計図)。

    画像生成モデルに「どう融合させるか」を先に決めて渡すための項目。
    画像プロンプト(ChatGPTが考えたもの、2026年10月30日〜)の差し込み口に合わせている。
    """

    animal_identity: str    # 動物の特徴(顔つき・骨格・手足としっぽの数・足先の形)
    primary_fusion: str     # メインの融合(物のいちばん目立つ特徴を、どの部位にどう取り込むか)
    secondary_fusion: str   # サブの融合(2番目の特徴を、別の部位に控えめに)
    ability: str            # 能力(攻撃エフェクトとして描けるもの)
    pose: str               # ポーズ
    background: str         # 背景(動物のすみか × 物の使われ方)


class MonsterInfo(BaseModel):
    """モデルに返してもらう形式(構造化出力のスキーマになる)。

    element はタイプ9種類に限定するので、モデル側でも選択肢が守られやすくなる。
    それでも念のため validator.py でもう一度チェックする。
    """

    needs_retake: bool
    retake_reason: str
    object_name: str
    element: ElementName
    monster_name: str
    name_candidates: list[str]   # 名前の候補(simple は 5つ頼み、validator が 合格した良い順の3つから ランダムに選ぶ。detailed は 3つ)
    description: str
    design_plan: DesignPlan
    has_person: bool   # 写真に人がはっきり写っているか(人モードで人の節を入れるかどうかに使う)


def _to_data_url(photo_bytes: bytes) -> str:
    """写真をdata URL(base64)にして、画像入力として渡せる形にする。"""
    b64 = base64.b64encode(photo_bytes).decode("ascii")
    return f"data:image/jpeg;base64,{b64}"


def _pick_avoiding(pool, last: str | None) -> str:
    """候補からランダムに1つ選ぶ。直前(`last`)と同じものは選ばない(候補がそれしかなければ選ぶ)。"""
    return random.choice([x for x in pool if x != last] or list(pool))


# 直前に選んだ融合の型(同じ型が続かないようにするため。サーバーを再起動すると忘れる)
_last_fusion_type: str | None = None


def choose_fusion_type() -> str:
    """融合の型を1つ選ぶ。

    `.env` の FUSION_TYPE に型の名前(weapon / body / armor)があればそれに固定し、
    なければ毎回ランダムに選ぶ(同じ物でもモンスターに個性が出るように)。
    ランダムのときは、直前と同じ型を選ばない(4回続けて武器型になったことがあったため)。
    """
    global _last_fusion_type
    fixed = env_str("FUSION_TYPE", lower=True)
    if fixed in FUSION_TYPES:
        return fixed
    _last_fusion_type = _pick_avoiding(FUSION_TYPES, _last_fusion_type)
    return _last_fusion_type


# 直前に選んだ「物を取り込む場所」のパターン(同じ場所が続かないようにするため)
_last_fusion_part: str | None = None


def choose_fusion_part(animal: str) -> str:
    """物を取り込む場所のパターンを1つ選ぶ(短いプロンプト用)。

    `.env` の FUSION_PART にパターンの名前(jaw / tail / back / head / arm / armor / silhouette)があれば
    それに固定する(パターンごとに崩れないか確かめるとき用。動物の一覧に無いパターンでも使う)。
    なければ、その動物で使うパターンの中からランダムに選ぶ。直前と同じパターンは選ばない。
    """
    global _last_fusion_part
    fixed = env_str("FUSION_PART", lower=True)
    if fixed in FUSION_PARTS:
        return fixed
    _last_fusion_part = _pick_avoiding(fusion_part_candidates(animal), _last_fusion_part)
    return _last_fusion_part


def _set_fusion_part(design_plan: dict[str, Any], animal: str, part: str) -> None:
    """選んだパターンを design_plan に入れる(画像プロンプトと result.json・PC画面で使う)。"""
    design_plan["fusion_part"] = part
    design_plan["fusion_part_label"] = (
        f"{FUSION_PARTS[part]['label']}({fusion_part_place(animal, part)})"
    )


# 背景の袋(候補の並び → まだ出していない候補)と、直前に選んだ時間帯の色・場所の系統。
# 同じ色・系統が続かないようにするため(サーバーを再起動すると忘れる)
_background_bags: dict[tuple[str, ...], list[str]] = {}
_last_scene_tone: str | None = None
_last_place_group: str | None = None


def _draw_from_bag(
    pool: list[str], group_of: Callable[[str], str], last_group: str | None,
    allowed: list[str] | None = None,
) -> str:
    """候補を袋に入れて1つずつ取り出す。袋が空になるまで(一巡するまで)同じものは出さない。

    直前と同じ系統(`group_of` の値が `last_group`)は選ばない。袋の残りがその系統だけなら、
    残りを捨てて新しい一巡を始める(候補ぜんぶがその系統なら、しかたなく選ぶ)。
    `allowed` を渡すと、袋の中でもそれに入っているものだけを選ぶ(入っていないものは袋に残る)。
    ※ 2026年11月16日:「直前と同じものだけ避ける」では、霧の朝 → 雷の嵐 のように、
      言葉はちがっても見た目の似た色・場所が続いた(prompts.BACKGROUND_PLACES のコメント参照)
    """
    usable = set(pool if allowed is None else allowed)
    left = _background_bags.get(tuple(pool))
    if not left:
        left = _background_bags[tuple(pool)] = list(pool)
    choices = [x for x in left if x in usable and group_of(x) != last_group]
    if not choices:
        left[:] = list(pool)
        choices = ([x for x in left if x in usable and group_of(x) != last_group]
                   or [x for x in left if x in usable] or left)
    pick = random.choice(choices)
    left.remove(pick)
    return pick


def choose_staging(poses: list[str] | None = None, scenes: list[str] | None = None,
                   views: list[str] | None = None, expressions: list[str] | None = None) -> dict[str, str]:
    """演出(ポーズ・視点・表情・時間帯と天気)を、項目ごとにランダムに1つずつ選ぶ。

    大きな方向だけを決め、中身は判定と画像モデルにまかせる(prompts.STAGING_OPTIONS のコメント参照)。
    時間帯・天気は背景の色を大きく変えるので、袋から取り出し、直前と同じ色の系統(prompts.SCENE_TONES)は選ばない。
    `expressions` は 系統(かわいい・こわい)の表情の候補(prompts.mood_expressions。None なら 今の候補)。
    `scenes` は背景の場所に合う時間帯・天気(prompts.scene_candidates)。空のリストなら時間帯を付けない("")。
    """
    global _last_scene_tone
    staging = {key: random.choice(options) for key, options in STAGING_OPTIONS.items()}
    # ポーズは、取り込む場所や動物に合う候補から選ぶ(前足の回・水の中の動物:prompts.pose_candidates)
    staging["pose"] = random.choice(poses or STAGING_OPTIONS["pose"])
    # 視点も、虫・クモは専用の候補から(prompts.view_candidates。真横からは 脚が重なって増えた)
    if views:
        staging["view"] = random.choice(views)
    if expressions:
        staging["expression"] = random.choice(expressions)
    pool = STAGING_OPTIONS["scene"] if scenes is None else scenes
    staging["scene"] = _draw_from_bag(pool, scene_tone, _last_scene_tone) if pool else ""
    if staging["scene"]:
        _last_scene_tone = scene_tone(staging["scene"])
    return staging


def choose_background_place(animal: str, mood: str = "cool") -> str:
    """背景の場所を1つ選ぶ(短いプロンプト用。prompts.BACKGROUND_PLACES のコメント参照)。

    `.env` の BACKGROUND に場所の言葉(例:森)があれば、それに固定する(比べるとき用)。
    なければ、その動物のすみかと共通の場所を半分ずつ(prompts.COMMON_BACKGROUND_RATIO)選び、
    それぞれ袋から取り出す。直前と同じ系統(prompts.BACKGROUND_PLACE_INFO)の場所は選ばない。
    共通の場所の袋は、すべての動物で1つ(その動物のすみかと重なるものは、選ばずに袋に残す)。
    ※ 2026年11月16日:袋を動物ごとに分けていたら、試しの8枚(動物はすべてちがう)で「浮島」が2回出た
    `mood` が こわい なら、暗めの場所だけから選ぶ(prompts.mood_places。2026年12月12日)。
    """
    global _last_place_group
    fixed = env_str("BACKGROUND")
    if fixed:
        return fixed
    common = common_background_place_candidates(animal)
    allowed = MOOD_PLACES.get(mood)
    if allowed:
        # 共通の場所は 系統に合うものだけ(1つもなければ すみかから)
        common = [p for p in common if p in allowed]
    habitat = background_place_candidates(animal)
    # すみかに 系統に合う場所が1つもなければ(キリンの サバンナ・草原・丘の上 など)、共通の場所から選ぶ
    only_common = bool(allowed and common and not any(p in allowed for p in habitat))
    if common and (only_common or random.random() < COMMON_BACKGROUND_RATIO):
        place = _draw_from_bag(COMMON_BACKGROUND_PLACES, background_place_group, _last_place_group, common)
    else:
        place = _draw_from_bag(habitat, background_place_group, _last_place_group, mood_places(habitat, mood))
    _last_place_group = background_place_group(place)
    return place


@dataclass
class Plan:
    """判定の前にプログラムが決める「大きな方向」(prompts.STAGING_OPTIONS のコメント参照)。"""

    fusion_type: str            # 融合の型(詳しいプロンプトだけ。短いプロンプトでは "")
    fusion_part: str            # 物を取り込む場所のパターン(メインのパーツの行き先)
    staging: dict[str, str]     # 演出(ポーズ・視点・表情・時間帯と天気)
    background_place: str = ""  # 背景の場所(短いプロンプトだけ。詳しいプロンプトでは "")
    fusion_style: str = ""      # 取り込み方 weapon / body(短いプロンプトだけ)
    sub_fusion_part: str = ""   # サブのパーツ(飾り)の行き先(短いプロンプトだけ。候補がなければ "")
    mood: str = "cool"          # 系統(かっこいい / かわいい / こわい。moods.py。2026年12月12日)

    def apply(self, design_plan: dict[str, Any], animal: str) -> None:
        """選んだ方向を design_plan に入れる(画像プロンプトと result.json・PC画面で使う)。"""
        if self.fusion_type:
            design_plan["fusion_type"] = self.fusion_type
        design_plan["staging"] = self.staging
        design_plan["mood"] = self.mood   # 画像プロンプトの画風の行(prompts.mood_style_line)と result.json
        if self.background_place:
            design_plan["background_place"] = self.background_place
        _set_fusion_part(design_plan, animal, self.fusion_part)
        if self.fusion_style:
            design_plan["fusion_style"] = self.fusion_style
            main = fusion_part_place(animal, self.fusion_part)
            label = f"武器({main})" if self.fusion_style == "weapon" else design_plan["fusion_part_label"]
            if self.sub_fusion_part:
                design_plan["sub_fusion_part"] = self.sub_fusion_part
                label += f" + 飾り({fusion_part_place(animal, self.sub_fusion_part)})"
            design_plan["fusion_part_label"] = label


def choose_plan(animal: str, simple: bool, mood: str = "cool") -> Plan:
    """融合の型・取り込む場所・演出・背景の場所を選ぶ。

    融合の型は詳しいプロンプト(simple でない)だけ、背景の場所は短いプロンプトだけで選ぶ
    (詳しいプロンプトは、判定が設計図の中で背景を書く)。
    `mood`(系統)が かわいい・こわい なら、ポーズ・表情を その系統の候補から選ぶ。
    """
    if not simple:
        staging = choose_staging(mood_pose_candidates(animal, mood), expressions=mood_expressions(mood))
        return Plan(fusion_type=choose_fusion_type(), fusion_part=choose_fusion_part(animal), staging=staging, mood=mood)
    style = choose_fusion_style()
    main = weapon_part(animal) if style == "weapon" else choose_fusion_part(animal)
    subs = sub_part_candidates(animal, main)
    # 場所を先に選び、その場所に合う時間帯・天気を選ぶ(雪の降る日のジャングル・星空の洞くつ などにしない)
    place = choose_background_place(animal, mood)
    return Plan(
        fusion_type="",
        fusion_part=main,
        staging=choose_staging(pose_candidates(animal, main, mood), scene_candidates(place, mood), view_candidates(animal),
                               mood_expressions(mood)),
        background_place=place,
        fusion_style=style,
        sub_fusion_part=random.choice(subs) if subs else "",
        mood=mood,
    )


def variant_plan(base: Plan, animal: str, used_poses: set[str] | None = None) -> Plan:
    """絵の候補(「ほかの すがた」。2026年12月7日)の方向:取り込み(型・場所・飾り)は `base` と同じで、ポーズ・背景だけ選び直す。

    名前・説明文は 取り込みの場所と型から作るので、どの候補を選んでも 説明と食い違わない。
    背景と時間帯は 袋から取り出す(直前と同じ系統は続かない)ので、ほかの絵と自然に ちがう。
    ポーズは `used_poses`(これまでの絵のポーズ)と ちがうものを選ぶ(候補が それしかなければ 同じでよい)。
    系統(mood)も `base` と同じ。
    """
    place = choose_background_place(animal, base.mood)
    poses = pose_candidates(animal, base.fusion_part, base.mood)
    fresh = [p for p in poses if p not in (used_poses or set())]
    staging = choose_staging(fresh or poses, scene_candidates(place, base.mood), view_candidates(animal),
                             mood_expressions(base.mood))
    return dataclasses.replace(base, staging=staging, background_place=place)


def choose_fusion_style() -> str:
    """取り込み方を選ぶ(短いプロンプト用。prompts.fusion_line のコメント参照)。

    `.env` の FUSION_STYLE に weapon / body があればそれに固定し、なければ半分ずつ(依頼者の希望)。
    """
    fixed = env_str("FUSION_STYLE", lower=True)
    if fixed in FUSION_STYLES:
        return fixed
    return random.choice(FUSION_STYLES)


@dataclass
class RecognizeResult:
    """判定の結果。"""

    monster: dict[str, Any]          # モンスター情報(validator で補正したもの)
    notes: list[str]                 # 補正のメモ
    elapsed_seconds: float           # かかった時間
    model: str                       # 使ったモデル名
    usage: dict[str, Any] = field(default_factory=dict)   # 使ったトークン数と料金の試算


@dataclass
class StepResult:
    """判定を2つに分けたとき(短いプロンプト)の、片方の結果。中身は validator を通す前の辞書。"""

    raw: dict[str, Any] | None       # モデルの答え(読めなかったときは None)
    elapsed_seconds: float
    model: str
    usage: dict[str, Any] = field(default_factory=dict)


def _text_model() -> str:
    model = env_str("TEXT_MODEL")
    if not model:
        raise RecognizeError(".envの TEXT_MODEL が設定されていません")
    return model


def _ask(
    model: str,
    what: str,
    instructions: str,
    text: str,
    schema: type[BaseModel],
    photo_bytes: bytes | None = None,
    *,
    image_detail: Literal["high", "auto"] = "auto",
) -> tuple[dict[str, Any] | None, float, dict[str, Any]]:
    """テキスト用モデルに構造化出力(JSONスキーマ指定)で聞く。

    戻り値は (答えの辞書。読めなければ None, かかった秒数, 使用量)。呼び出しに失敗したら RecognizeError。
    `what` はログとエラーに出す名前(「判定」など)。
    """
    content: list[dict[str, Any]] = [{"type": "input_text", "text": text}]
    if photo_bytes is not None:
        content.append({"type": "input_image", "image_url": _to_data_url(photo_bytes), "detail": image_detail})

    client = get_client()
    started = time.monotonic()
    try:
        response = client.responses.parse(
            model=model,
            instructions=instructions,
            input=[{"role": "user", "content": content}],
            text_format=schema,
        )
    except Exception as e:
        logger.warning("%sに失敗しました(%.1f秒): %s", what, time.monotonic() - started, e)
        raise RecognizeError(f"{what}の呼び出しに失敗しました: {type(e).__name__}: {e}") from e
    elapsed = time.monotonic() - started

    parsed = response.output_parsed
    usage = read_usage(response, model)
    logger.info("%sが完了しました(%.1f秒, %sトークン, 試算 %s)", what, elapsed,
                usage.get("total_tokens", "?"), format_cost(usage.get("estimated_cost_usd")))
    return (parsed.model_dump() if parsed is not None else None), elapsed, usage


def _retake_when_unreadable(monster: dict[str, Any], notes: list[str]) -> None:
    """返答を読めなかった(モデルが断ったときなど)ので、撮り直しにする。

    ※ 2026年11月2日:それまでは既定値のまま画像生成まで進んでいた。
      モデルが断るのは、子供にふさわしくない写真のときが多いので、撮り直しの判定を通り抜けていた
    """
    logger.warning("判定の返答を読み取れませんでした(refusal など)。撮り直しにします")
    monster["needs_retake"] = True
    monster["retake_reason"] = DEFAULT_RETAKE_REASON
    notes.append("判定の返答を読み取れなかったので、撮り直しにしました")


# ----------------------------------------------------------------------
# 詳しいプロンプト(detailed)の判定:1回でモンスター情報と設計図をすべて作る
# ----------------------------------------------------------------------
def recognize(photo_bytes: bytes, animal: str, mood: str = "cool") -> RecognizeResult:
    """写真と動物からモンスター情報を作る(詳しいプロンプト用)。`mood` は 系統(画風の行・ポーズ・表情)。"""
    model = _text_model()
    # 融合の型・演出・取り込む場所を先に選び、design_plan に入れて画像プロンプトと result.json に渡す
    plan = choose_plan(animal, simple=False, mood=mood)

    # からうちモード:APIを呼ばずに決まった結果を返す(料金0円)
    if is_dry_run():
        logger.info("からうちモード(DRY_RUN)のため、判定のAPIは呼びません")
        monster, notes = validate_monster(animal=animal, raw={
            **_DRY_CHECK, **_DRY_DETAILS,
            "design_plan": {
                "animal_identity": "ダミーの顔つき。4本脚で、足先は肉球と爪。長いしっぽ",
                "primary_fusion": "ダミーのもの の形を、頭の角に取り込む",
                "secondary_fusion": "ダミーのもの の色を、しっぽの先に取り込む",
                "ability": "ダミーの ふしぎな光を放つ",
                "pose": "やや低い視点で、前に踏み出す構え",
                "background": "ダミーの 幻想的な景色",
            },
        })
        plan.apply(monster["design_plan"], animal)
        notes = notes + ["からうちモード(DRY_RUN)のため、APIは呼んでいません"]
        return RecognizeResult(monster, notes, 0.0, f"{model}(からうち)")

    raw, elapsed, usage = _ask(
        model, "判定", build_recognize_instructions(allow_person()),
        build_recognize_prompt(animal, plan.fusion_type, plan.staging, fusion_part_place(animal, plan.fusion_part)),
        MonsterInfo, photo_bytes, image_detail="high",
    )
    monster, notes = validate_monster(raw, animal)
    if raw is None:
        _retake_when_unreadable(monster, notes)
    plan.apply(monster["design_plan"], animal)
    logger.info("判定の結果: %s", monster)
    return RecognizeResult(monster, notes, elapsed, model, usage)


# ----------------------------------------------------------------------
# 短いプロンプト(simple)の判定:2つに分ける
# ----------------------------------------------------------------------
# ※ 2026年11月2日:待ち時間を短くするため、判定を2つに分けた。
#   それまでは1回の判定(14〜31秒)が終わってから画像生成(18〜21秒)を始めていた。
#   画像生成に要るのは物の名前と撮り直しかどうかだけなので、それだけを先に短く判定し(quick_check)、
#   名前・説明(describe)は画像生成と同時に作る(app/pipeline.py の _generate_split)。
#   simple では設計図(design_plan)を画像に使わないので、作らない。
class QuickCheck(BaseModel):
    """すぐ要る判定で返してもらう形式。"""

    needs_retake: bool
    retake_reason: str
    has_person: bool   # 写真に人がはっきり写っているか(人モードで人の節を入れるかどうかに使う)
    object_name: str
    object_part: str       # 物のいちばん目立つパーツ(画像では物の全体ではなく、パーツごとに作り変える)
    object_sub_part: str   # 2番目に目立つ別のパーツ(離れた部位の飾りにする)
    logo_shape: str        # 会社・商品のマークの形(会社名を使わない言葉。なければ空。画像で描かせない)
    # 実在のキャラクターに関わるか(著作権の対策。2026年12月2日。prompts._RULE_CHARACTER)
    # clear → 撮り直し / unclear → 写真を画像モデルに渡さず generic_look の言葉で描く / none → いままでどおり
    character: Literal["none", "unclear", "clear"]
    character_names: list[str]   # キャラ・作品の名前(はじく判定だけに使う。monster・カードには残さない)
    generic_look: str      # clear・unclear のときの 色2つ
    generic_feature: str   # clear・unclear のときの ありふれた形の特徴1つ(トゲ・ウロコ など。なければ空)
    feature_place: Literal["back", "head", "arm", "armor", "none"]   # その特徴が 元の物の どこにあったか
    # 力・もとの生き物・台の物(2026年12月2日。色だけでは そのものらしさが薄いので。prompts._RULE_CHARACTER)
    generic_power: Literal["炎", "電気", "水", "氷", "風", "光", "闇", "毒", "岩", "植物", "音", "none"]
    generic_creature: str   # キャラが もとにしている生き物(ネコ など。なければ空)
    signature_mark: str     # いちばん目をひく目印を 形と色だけで言いかえたもの(なければ空)
    signature_from: Literal["head", "face", "back", "arm", "armor", "tail", "none"]   # 目印が 元の物の どこにあったか
    carrier_object: str     # キャラの絵が 印刷されているだけの物の種類(筆箱 など。なければ空)
    carrier_part: str       # 台の物の 目立つパーツ
    carrier_sub_part: str   # 台の物の 2番目のパーツ
    # 物のタイプ(2026年12月3日。はっきりしなければ none。タイプは 物 → 動物 → くじ の順で決める:element_rule)
    object_element: Literal["火", "水", "草", "光", "雷", "闇", "風", "土", "none"]
    # 物の当たり方(2026年12月12日。バトルで 腕の型の攻撃を きりさき / なぐり / つき に分ける。battle.attack_style_of)
    object_strike: Literal["cut", "hit", "thrust"]


class MonsterDetails(BaseModel):
    """名前・説明で返してもらう形式(タイプは すぐ要る判定 QuickCheck で決める)。"""

    monster_name: str
    name_candidates: list[str]   # 名前の候補(simple は 5つ頼み、validator が 合格した良い順の3つから ランダムに選ぶ。detailed は 3つ)
    # 説明文を書く前の 技の案(2026年12月8日。カードには出さない)。構造化出力は 上から順に書くので、
    # description より前に置くと 案が決まってから 文になる(支離滅裂を減らす)
    description_idea: str
    description: str
    # 必殺技の名前の候補(2026年12月8日。カタカナ2語を「・」で。validator が 合格した1つ目を special_move に)
    special_move_candidates: list[str]


# からうちモードで返す答え
_DRY_CHECK = {"needs_retake": False, "retake_reason": "", "has_person": False, "object_name": "ダミーのもの",
              "object_part": "ダミーのパーツ", "object_sub_part": "ダミーのサブパーツ", "logo_shape": "",
              "character": "none", "character_names": [], "generic_look": "", "generic_feature": "", "feature_place": "none",
              "generic_power": "none", "generic_creature": "", "signature_mark": "",
              "signature_from": "none", "carrier_object": "", "carrier_part": "",
              "carrier_sub_part": "", "object_element": "none", "object_strike": "cut"}
_DRY_DETAILS = {
    "monster_name": "ダミーモン",
    "name_candidates": ["ダミーモン", "ダミガオン", "モノドラ"],
    "description_idea": "ダミーの働き → ダミーの技 → 相手がおどろく",
    "description": "からうちモードの ダミーの モンスター",
    "special_move_candidates": ["ダミーショット・ブースト"],
}


def quick_check(photo_bytes: bytes) -> StepResult:
    """すぐ要る判定:物の名前・撮り直しかどうか・人が写っているか。"""
    model = _text_model()
    if is_dry_run():
        logger.info("からうちモード(DRY_RUN)のため、判定のAPIは呼びません")
        return StepResult(dict(_DRY_CHECK), 0.0, f"{model}(からうち)")
    raw, elapsed, usage = _ask(
        model, "判定(物の名前・撮り直し)", build_quick_check_instructions(allow_person()),
        QUICK_CHECK_PROMPT, QuickCheck, photo_bytes, image_detail="high",
    )
    return StepResult(raw, elapsed, model, usage)


def describe(
    photo_bytes: bytes, animal: str, object_name: str, plan: Plan, person: bool = False,
    object_part: str = "",
    power: str = "",
    character: str = "none",
    element: str = "",
    creature: str = "",
    feature: str = "",
    carrier: bool = False,
) -> StepResult:
    """名前・説明:モンスター名の候補・説明文。画像生成と同時に呼ぶ。

    `creature`・`feature` は キャラクターに関わる物の もとの生き物・ありふれた特徴(名前の材料。2026年12月4日)。
    `carrier` は 物の名前が 台の物(キャラの絵が 印刷されているだけの物)のとき(その音は 名前に使ってよい)。

    `element` は すぐ要る判定で決めたタイプ(説明文の たたかいかたを 絵のエフェクトと そろえる。2026年12月3日)。

    `person` は、人モードで写真の主役が人のとき(名前や説明で本人をからかわないよう伝える)。
    `object_part` は、すぐ要る判定で分かった物のパーツ(絵で武器・体にしたもの。説明文の戦い方に使う)。
    `power` は、キャラクターに関わる物で 絵に描かせた力(prompts.power_line)。
    """
    model = _text_model()
    if is_dry_run():
        return StepResult(dict(_DRY_DETAILS), 0.0, f"{model}(からうち)")
    raw, elapsed, usage = _ask(
        model, "名前・説明", build_describe_instructions(person),
        build_describe_prompt(animal, object_name, fusion_part_place(animal, plan.fusion_part),
                              object_part, plan.fusion_style, power, character, element, creature, feature, carrier,
                              plan.mood),
        MonsterDetails, photo_bytes,
    )
    return StepResult(raw, elapsed, model, usage)


def apply_element(check: StepResult, animal: str) -> str:
    """すぐ要る判定の答えに、物 → 動物 → くじ の順で決めたタイプ(element)を入れ、決まった段を返す。

    `combine`・validator は これまでどおり element を読む(2026年12月3日。element_rule.decide_element)。
    返答を読めなかったとき(撮り直しになる)は 何もしない。
    """
    if check.raw is None:
        return ""
    element, source = decide_element(animal, check.raw.get("object_element"))
    check.raw["element"] = element
    return source


def object_parts(first: dict[str, Any]) -> dict[str, str]:
    """すぐ要る判定で分かった物のパーツ(object_part・object_sub_part。答えがあるものだけ)。

    画像では物の全体ではなく、パーツごとに別々の場所へ作り変える(prompts.fusion_line)。
    """
    return {key: first[key] for key in ("object_part", "object_sub_part") if first.get(key)}


def carrier_parts(first: dict[str, Any]) -> dict[str, str]:
    """台の物(キャラの絵が 印刷されているだけの物)のパーツを、object_part・object_sub_part の形で返す。

    画像プロンプトは 写真ありと同じ fusion_line で、物の名前の代わりに 台の物を使う(2026年12月2日)。
    """
    return {key: first[src] for key, src in (("object_part", "carrier_part"), ("object_sub_part", "carrier_sub_part"))
            if first.get(src)}


def image_design_plan(plan: Plan, animal: str, parts: dict[str, str]) -> dict[str, Any]:
    """短いプロンプトの画像生成に渡す design_plan(選んだ方向 + 物のパーツ)。"""
    design_plan: dict[str, Any] = {}
    plan.apply(design_plan, animal)
    design_plan.update(parts)
    return design_plan


def combine(
    animal: str, plan: Plan, check: StepResult, details: StepResult | None
) -> tuple[dict[str, Any], list[str]]:
    """2つの判定の答えを1つのモンスター情報にまとめ、validator でチェックする。

    `details` が None のとき(撮り直し・名前と説明の失敗)は、名前・説明を既定値にする。
    すぐ要る判定の返答を読めなかったときは、撮り直しにする。
    """
    raw = {**(check.raw or {}), **((details.raw if details else None) or {})}
    monster, notes = validate_monster(raw if check.raw is not None else None, animal, with_design_plan=False)
    if check.raw is None:
        _retake_when_unreadable(monster, notes)
        monster["design_plan"] = {}
    elif details is not None and details.raw is None:
        notes.append("名前・説明の返答を読み取れなかったので、既定値にしました")
    plan.apply(monster["design_plan"], animal)
    return monster, notes


# ----------------------------------------------------------------------
# 名前のテスト(PC画面の「名前のテスト」から使う)
# ----------------------------------------------------------------------
class NameIdeas(BaseModel):
    """名前のテストで返してもらう形式。"""

    name_candidates: list[str]   # 名前の候補(5つ頼み、合格した良い順の3つ)


def generate_names(animal: str, object_name: str) -> dict[str, Any]:
    """動物と物の名前だけから、モンスター名の候補を作る(写真も画像生成も使わない)。

    判定と同じ「名前のつけ方」(prompts.NAME_RULES)と、同じチェック(validator.choose_monster_name)を使う。
    取り込む場所も判定と同じように選び、名前のヒントとして渡す。
    料金は判定よりさらに少ない(写真を送らないため)。
    """
    model = _text_model()
    fusion_part = choose_fusion_part(animal)
    place = fusion_part_place(animal, fusion_part)
    result: dict[str, Any] = {"fusion_part": fusion_part, "fusion_place": place}

    # からうちモード:APIを呼ばずにダミーの候補を返す(料金0円)
    if is_dry_run():
        candidates = list(_DRY_DETAILS["name_candidates"])
        name, checked, notes = choose_monster_name(candidates, candidates[0], animal, object_name)
        return {**result, "name": name, "candidates": checked, "notes": notes,
                "seconds": 0.0, "model": f"{model}(からうち)", "usage": {}}

    raw, elapsed, usage = _ask(model, "名前の生成", NAME_TEST_INSTRUCTIONS,
                               build_name_test_prompt(animal, object_name, place), NameIdeas)
    candidates = (raw or {}).get("name_candidates") or []
    name, checked, notes = choose_monster_name(candidates, "", animal, object_name)
    return {**result, "name": name, "candidates": checked, "notes": notes,
            "seconds": round(elapsed, 2), "model": model, "usage": usage}
