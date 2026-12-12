"""モンスターの系統(けいとう)。かっこいい / かわいい / こわい(2026年12月12日。依頼者と決めた。
同じ日に 3つめを「おもしろい」から「こわい」に替えた)。

スマホの動物えらびの次の画面「どんな モンスターに する?」で 子供が選ぶ。
選んだ系統で、絵の画風・ポーズ・表情(prompts.mood_style_line・mood_pose_candidates)と、
名前・説明文・技名の調子(prompts.mood_describe_paragraph)を変える。バトルの数値・演出は変えない。

はじめに選ばれている系統は 動物ごとのおすすめ(ANIMAL_DEFAULT_MOOD。ウサギなら かわいい)。
選ばずに進んでも その動物に合った系統になる。仕様は design/monster-mood.md。
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Mood:
    key: str     # 英字。保存・プロンプトの切りかえに使う
    label: str   # スマホに出す言葉
    icon: str    # スマホのタイルの絵文字
    note: str    # スマホのタイルの1行の説明


# 並びはスマホに出す順
MOODS: tuple[Mood, ...] = (
    Mood("cool", "かっこいい", "😎", "つよくて クール"),
    Mood("cute", "かわいい", "🥰", "まるくて ふわふわ"),
    Mood("scary", "こわい", "👻", "ぞくっと ダーク"),
)
MOOD_KEYS: tuple[str, ...] = tuple(m.key for m in MOODS)
MOOD_LABELS: dict[str, str] = {m.key: m.label for m in MOODS}

# どの動物にも おすすめがないときの系統(これまでの絵と同じ)
DEFAULT_MOOD = "cool"

# 動物ごとの おすすめ(スマホで はじめに選ばれている系統)。ここに ない動物は DEFAULT_MOOD。
# 依頼者が 直してよい表(2026年12月12日の たたき台)
ANIMAL_DEFAULT_MOOD: dict[str, str] = {
    # かわいい
    "ネコ": "cute", "ウサギ": "cute", "ハムスター": "cute", "ブタ": "cute", "カピバラ": "cute",
    "パンダ": "cute", "ハリネズミ": "cute", "イルカ": "cute", "クラゲ": "cute", "アザラシ": "cute",
    "ウミガメ": "cute", "ペンギン": "cute", "フクロウ": "cute", "フラミンゴ": "cute",
    "アゲハチョウ": "cute", "カイコ": "cute",
    "オウム": "cute",
    # こわい(子供が 楽しめる くらいの ダーク。血・けが・グロテスクは 描かない。prompts.MOOD_STYLES)
    "クモ": "scary", "サソリ": "scary", "リュウグウノツカイ": "scary",
}


def default_mood(animal: str | None) -> str:
    """その動物の おすすめの系統。"""
    return ANIMAL_DEFAULT_MOOD.get((animal or "").strip(), DEFAULT_MOOD)


def normalize_mood(mood: str | None, animal: str | None = None) -> str:
    """送られてきた系統を整える。知らない値・空なら その動物の おすすめ(それもなければ DEFAULT_MOOD)。"""
    value = (mood or "").strip().lower()
    return value if value in MOOD_KEYS else default_mood(animal)


def mood_label(mood: str | None) -> str:
    """系統の言葉(かわいい など)。知らない値は DEFAULT_MOOD の言葉。"""
    return MOOD_LABELS.get((mood or "").strip().lower(), MOOD_LABELS[DEFAULT_MOOD])


def moods_for_api() -> list[dict[str, str]]:
    """スマホに渡す 系統の一覧(/api/animals の moods)。"""
    return [{"key": m.key, "label": m.label, "icon": m.icon, "note": m.note} for m in MOODS]
