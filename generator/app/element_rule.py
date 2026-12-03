"""モンスターのタイプ(火・水 など9つ)の決め方(2026年12月3日。依頼者と決めた)。

3段で決める:
1. 物のタイプ(すぐ要る判定の object_element)。物の使い方・中身・働きが そのタイプそのもののときだけ
   (電池 → 雷・ライター → 火)。見た目・素材だけの理由では決めない(prompts._RULE_OBJECT_ELEMENT)
2. 物で決まらなければ、子供が選んだ動物の すみか・らしさ(ANIMAL_ELEMENTS。表にない動物は 3. へ)
3. どちらでも決まらなければ、プログラムのくじ(無も出るが、ほかの半分の重み。RANDOM_WEIGHTS)

※ AI に「ランダムに選んで」と頼むと 偏るので、ランダムは ここで引く。AI が答えるのは 物のタイプか none だけ
※ タイプは 絵のエフェクト(prompts.element_effect_line)・卵・バトル・カードに使う。バトルに タイプの相性はない
"""

from __future__ import annotations

import random
from typing import Literal

from .prompts import ELEMENTS

# 物から決まるタイプ(無は 物からは選ばない。無は くじだけ)
OBJECT_ELEMENTS: tuple[str, ...] = tuple(e for e in ELEMENTS if e != "無")

ElementSource = Literal["object", "animal", "random"]

# 動物の すみか・らしさ のタイプ(スマホの一覧 47種類。依頼者が直す案。のっていない動物は くじ)
# ネコ・ハムスター・カイコは すみかが はっきりしないので のせていない
# 候補が2つ以上の動物は、その中から 同じ重みで くじ(ANIMAL_ELEMENT_CHOICES。2026年12月3日。依頼者と決めた)
ANIMAL_ELEMENTS: dict[str, str | tuple[str, ...]] = {
    # 陸の生き物
    "ライオン": "土",        # サバンナ
    "ゾウ": "土",
    "ウサギ": "草",
    "ゴリラ": "草",          # 森
    "ホッキョクグマ": "水",  # 氷の海
    "キリン": "土",
    "ブタ": "土",            # どろ
    "キツネ": "草",
    "オオカミ": "闇",        # 夜にほえる
    "カンガルー": "土",
    "カピバラ": "水",        # 水辺
    "パンダ": "草",          # 竹林
    "ハリネズミ": "草",
    # 水の生き物
    "ワニ": "水", "サメ": "水", "イルカ": "水", "クジラ": "水", "シャチ": "水", "イカ": "水",
    "タコ": "水",
    "クラゲ": ("水", "光"),  # 光るクラゲ
"リュウグウノツカイ": "水", "アザラシ": "水", "ウミガメ": "水", "ペンギン": "水",
    # 空の生き物
    "タカ": "風",
    "クジャク": "光",        # かがやく羽
    "フクロウ": "闇",        # 夜
    "フラミンゴ": "水",      # 水辺
    "オウム": "草",          # ジャングル
    # 昆虫
    "カブトムシ": "草", "クワガタ": "草",
    "ハチ": "草",            # 花
    "カマキリ": "草",
    "アゲハチョウ": "風",
    "トノサマバッタ": "草",
    "トンボ": "風",
    "サソリ": "土",          # 砂漠
    "クモ": "闇",
    # 恐竜
    "ティラノサウルス": ("火", "土"),  # 火山・大地
    "プテラノドン": "風",
    "トリケラトプス": "土",
    "ブラキオサウルス": "草",  # 植物を食べる
    "モササウルス": "水",
}

# くじの重み(無は エフェクトのない 地味な絵になるので、ほかの半分。依頼者と決めた)
RANDOM_WEIGHTS: dict[str, float] = {e: (0.5 if e == "無" else 1.0) for e in ELEMENTS}


def animal_element_choices(animal: str) -> tuple[str, ...]:
    """その動物の タイプの候補(表にない動物は 空 = くじ)。"""
    value = ANIMAL_ELEMENTS.get((animal or "").strip(), ())
    choices = (value,) if isinstance(value, str) else tuple(value)
    return tuple(e for e in choices if e in ELEMENTS)


def object_element_of(value: object) -> str:
    """判定の object_element を整える(8タイプのどれでもなければ 空 = 物では決まらない)。"""
    text = str(value or "").strip()
    return text if text in OBJECT_ELEMENTS else ""


def random_element(rng: random.Random | None = None) -> str:
    """くじでタイプを1つ引く(RANDOM_WEIGHTS)。"""
    names = list(RANDOM_WEIGHTS)
    return (rng or random).choices(names, weights=[RANDOM_WEIGHTS[n] for n in names])[0]


def decide_element(animal: str, object_element: object, rng: random.Random | None = None) -> tuple[str, ElementSource]:
    """物 → 動物 → くじ の順でタイプを決め、(タイプ, 決まった段) を返す。"""
    from_object = object_element_of(object_element)
    if from_object:
        return from_object, "object"
    choices = animal_element_choices(animal)
    if choices:
        return (rng or random).choice(choices), "animal"
    return random_element(rng), "random"
