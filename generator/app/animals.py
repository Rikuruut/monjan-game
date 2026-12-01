"""動物の一覧。

スマホの「いきものを えらんでね!」に、カテゴリごとに出す。
(2026年10月30日:依頼者の指定で、鷹・ワニ・ゴリラ、サメ・ティラノサウルスを足して10種類にした)
(2026年12月1日:依頼者の「採用生き物」の一覧で 5カテゴリ 46種類にした。鷹は タカ に名前を変えた。
  同じ日に 絵(リポジトリ直下の animals/)が届き、ゴキブリ → カイコ・リュウグウノツカイを足して 47種類。key は絵のファイル名。
  スマホはプルダウンから カテゴリの折りたたみ + 絵のタイルに変えた。名前はカタカナ・見出しは一覧の言葉)
製品版ではユーザーが自由に入力できるようにする予定なので、
動物名は「一覧の中の値」ではなく「任意の文字列」として扱えるようにしておく。
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Animal:
    name: str    # 名前(カタカナ)。スマホに出す名前で、プロンプト・保存・バトルにも使う
    key: str     # 英字。スマホの絵のファイル名(static/phone/animals/<key>.webp)
    icon: str    # 絵文字。絵がないときの仮の絵と、PC画面の「とどいたもの」

    @property
    def label(self) -> str:
        """スマホに出す名前。2026年12月1日に ひらがな → カタカナ(動物の名前は ふだんカタカナで見慣れているため)。"""
        return self.name


@dataclass(frozen=True)
class AnimalCategory:
    id: str
    label: str                    # 見出し(依頼者の一覧の言葉)
    icon: str                     # 帯の左の 代表の動物の絵文字
    animals: tuple[Animal, ...]


# 並びはスマホに出す順(依頼者の一覧の順)。絵文字がない動物は近いもの
CATEGORIES: tuple[AnimalCategory, ...] = (
    AnimalCategory("land", "陸の生き物", "🦁", (
        Animal("ライオン", "lion", "🦁"),
        Animal("ゾウ", "elephant", "🐘"),
        Animal("ネコ", "cat", "🐱"),
        Animal("ウサギ", "rabbit", "🐰"),
        Animal("ゴリラ", "gorilla", "🦍"),
        Animal("ホッキョクグマ", "polar_bear", "🐻‍❄️"),
        Animal("キリン", "giraffe", "🦒"),
        Animal("ハムスター", "hamster", "🐹"),
        Animal("ブタ", "pig", "🐷"),
        Animal("キツネ", "fox", "🦊"),
        Animal("オオカミ", "wolf", "🐺"),
        Animal("カンガルー", "kangaroo", "🦘"),
        Animal("カピバラ", "capybara", "🐾"),
        Animal("パンダ", "panda", "🐼"),
        Animal("ハリネズミ", "hedgehog", "🦔"),
    )),
    AnimalCategory("water", "水の生き物", "🐬", (
        Animal("ワニ", "crocodile", "🐊"),
        Animal("サメ", "shark", "🦈"),
        Animal("イルカ", "dolphin", "🐬"),
        Animal("クジラ", "whale", "🐳"),
        Animal("シャチ", "orca", "🐋"),
        Animal("イカ", "squid", "🦑"),
        Animal("タコ", "octopus", "🐙"),
        Animal("クラゲ", "jellyfish", "🪼"),
        Animal("リュウグウノツカイ", "oarfish", "🐟"),
        Animal("アザラシ", "seal", "🦭"),
        Animal("ウミガメ", "sea_turtle", "🐢"),
        Animal("ペンギン", "penguin", "🐧"),
    )),
    AnimalCategory("sky", "空の生き物", "🦅", (
        Animal("タカ", "hawk", "🦅"),
        Animal("クジャク", "peacock", "🦚"),
        Animal("フクロウ", "owl", "🦉"),
        Animal("フラミンゴ", "flamingo", "🦩"),
        Animal("オウム", "parrot", "🦜"),
    )),
    AnimalCategory("bug", "昆虫", "🪲", (
        Animal("カブトムシ", "rhinoceros_beetle", "🪲"),
        Animal("クワガタ", "stag_beetle", "🪲"),
        Animal("ハチ", "bee", "🐝"),
        Animal("カマキリ", "praying_mantis", "🦗"),
        Animal("アゲハチョウ", "swallowtail_butterfly", "🦋"),
        Animal("トノサマバッタ", "locust", "🦗"),
        Animal("トンボ", "dragonfly", "🐾"),
        Animal("サソリ", "scorpion", "🦂"),
        Animal("クモ", "jumping_spider", "🕷️"),
        Animal("カイコ", "silkworm", "🐛"),
    )),
    AnimalCategory("dino", "恐竜", "🦖", (
        Animal("ティラノサウルス", "tyrannosaurus", "🦖"),
        Animal("プテラノドン", "pteranodon", "🦅"),
        Animal("トリケラトプス", "triceratops", "🦕"),
        Animal("ブラキオサウルス", "brachiosaurus", "🦕"),
        Animal("モササウルス", "mosasaurus", "🐊"),
    )),
)

ALL_ANIMALS: tuple[Animal, ...] = tuple(a for c in CATEGORIES for a in c.animals)

# 動物と、そのアイコン(PC画面の「とどいたもの」で、写真 × 動物 を見せるのに使う)。並びはスマホの順。
# 一覧にない動物(製品版の自由入力)は DEFAULT_ANIMAL_ICON にする
ANIMAL_ICONS: dict[str, str] = {a.name: a.icon for a in ALL_ANIMALS}
ANIMALS: list[str] = list(ANIMAL_ICONS)
DEFAULT_ANIMAL_ICON = "🐾"

# 動物名が空だったときに使う値
DEFAULT_ANIMAL = ANIMALS[0]

# 動物名の長さの上限(製品版の自由入力を見越した安全策)
MAX_ANIMAL_LENGTH = 20


def normalize_animal(name: str | None) -> str:
    """送られてきた動物名を整える。

    一覧に無い名前でもそのまま通す(製品版の自由入力に備える)。
    空のときだけ既定の動物にし、長すぎるときは切り詰める。
    """
    cleaned = (name or "").strip()
    if not cleaned:
        return DEFAULT_ANIMAL
    return cleaned[:MAX_ANIMAL_LENGTH]
