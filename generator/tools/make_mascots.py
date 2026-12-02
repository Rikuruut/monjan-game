"""看板モンスター3体(ライオン × 目覚まし時計・イルカ × ハンマー・ティラノサウルス × はさみ)の絵を作る(2026年12月2日)。

本番の抽選(ポーズ・取り込み場所はランダム)ではなく、依頼者と決めた「合体のしかた」をプロンプトに書いて作る:
- ライオン × 目覚まし時計(雷):顔のまわりが文字盤・頭のベル2つが耳・ほえるとベルが鳴って衝撃波
- イルカ × ハンマー(水):尾びれがハンマーの頭(頭には付けない。シュモクザメに見えるため)・たたくと大波
- ティラノサウルス × はさみ(土):上下のあごが はさみの2枚の刃・頭のうしろに持ち手の輪
画風・「守ること」は 本番(prompts.py の simple)と同じ行を使う。写真は images.edit に渡す。

使い方(generator/ で):
    .\\.venv\\Scripts\\python.exe -m tools.make_mascots --dry-run          # API を呼ばない(料金0円)。写真とプロンプトだけ
    .\\.venv\\Scripts\\python.exe -m tools.make_mascots --count 2          # 3体 × 2枚(1枚 約3円 / high は 約7円)
    .\\.venv\\Scripts\\python.exe -m tools.make_mascots --only lion --count 3 --quality high

写真の既定は リポジトリ直下のスクリーンショット(目覚まし時計・ハンマー)と、前回の看板の試しの はさみ。
スクリーンショットの左下の札のアイコンは 背景の色で塗りつぶしてから渡す。
できたものは outputs/mascot_<日時>/(写真・絵・log.json・index.html)。料金は outputs/api_usage_log.jsonl に残す。
"""

from __future__ import annotations

import argparse
import base64
import html
import io
import json
import logging
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path

from dotenv import load_dotenv
from PIL import Image, ImageStat

BASE_DIR = Path(__file__).resolve().parent.parent
REPO_DIR = BASE_DIR.parent
sys.path.insert(0, str(BASE_DIR))
load_dotenv(BASE_DIR / ".env", override=True)

from app.openai_client import get_client, get_image_timeout, is_dry_run  # noqa: E402
from app.pricing import read_usage, to_yen  # noqa: E402
from app.prompts import NO_CHARACTER_LINE, NO_LOGO_LINE, body_line  # noqa: E402
from app.storage import append_usage_log  # noqa: E402

OUTPUTS = BASE_DIR / "outputs"

# 写真の既定(依頼者が置いたもの)
DEFAULT_PHOTOS = {
    "lion": REPO_DIR / "スクリーンショット 2026-12-02 125410.png",     # 目覚まし時計
    "dolphin": REPO_DIR / "スクリーンショット 2026-12-02 125359.png",  # ハンマー
    "trex": OUTPUTS / "prompt_test_20261202_123026_mascot" / "photo_7.jpg",  # はさみ
    "lion_car": REPO_DIR / "スクリーンショット 2026-12-02 141622.png",         # 黒いスポーツカー
    "dolphin_umbrella": REPO_DIR / "スクリーンショット 2026-12-02 141415.png",  # 黒いかさ
}
# ティラノサウルス × はさみ の ほかの案(2026年12月2日)は 同じ はさみの写真
for _key in ("trex_tail", "trex_back", "trex_arms", "trex_horn", "trex_claws", "trex_armor"):
    DEFAULT_PHOTOS[_key] = DEFAULT_PHOTOS["trex"]

# 1枚の料金の見こみ(円。写真あり・1024x768。medium は 2.8〜3.1円・high は 約7円)
YEN_PER_IMAGE = {"low": 1.5, "medium": 3.1, "high": 7.0}

WORKERS = 3

# 看板3体の設計。fusion は 写真の物の どこを 体の どこにするか(本番の fusion_line と同じく 製品のまま描かせない)
MASCOTS = [
    {
        "key": "lion", "animal": "ライオン", "object": "目覚まし時計", "element": "雷",
        "fusion": (
            "- ライオンの顔のまわりの たてがみを、目覚まし時計の 丸い文字盤の ふちにする。たてがみの輪に沿って 時計の目盛りの線が並び、"
            "顔の上に 時計の2本の針が重なって、ライオンの顔が 時計の まんなかに あるように見せる(数字は描かず、目盛りの線だけ)\n"
            "- 頭の上の 左右2つの 銀色のベルを、ライオンの 2つの耳にする\n"
            "- ほえると 耳のベルが鳴りひびき、まわりに 黄色い稲妻をまとった 音の衝撃波の輪が 広がっている\n"
        ),
        "colors": "金色の毛・銀色のベル・白い文字盤のふち、黄色い稲妻の光",
        "pose": "4本の足で岩の上に しっかり立ち、こちらへ向かって 大きく口を開けて ほえる",
        "view": "少し下から見上げる",
        "background": "雷雲の空の 岩山の頂上",
    },
    {
        "key": "dolphin", "animal": "イルカ", "object": "ハンマー", "element": "水",
        "fusion": (
            "- イルカの 尾びれを、ハンマーの 黒い鉄の頭にする。尾びれの先が 四角い 大きな鉄のかたまりになっていて、銀色の打つ面が光る\n"
            "- ハンマーの 赤と黒の柄の色を、尾びれへ つながる しっぽの付け根の 太い帯の模様と、背びれの ふちの色にする\n"
            "- 頭・口先は ふつうのイルカのまま(頭に ハンマーを付けない。シュモクザメにしない)\n"
            "- 尾びれのハンマーで 海面を たたきつけ、大きな波と 水しぶきが 高く上がっている\n"
        ),
        "colors": "青い体・黒と銀の鉄・赤のアクセント、白い水しぶき",
        "pose": "海面から 弧を描いて 高く跳び上がり、尾びれのハンマーを 海面へ振り下ろす(体はひねらない)",
        "view": "真横から",
        "background": "夕焼けの 大海原",
    },
    {
        "key": "trex", "animal": "ティラノサウルス", "object": "はさみ", "element": "土",
        "fusion": (
            "- ティラノサウルスの 上あごと 下あごを、はさみの 2枚の銀色の刃にする。刃のつなぎ目の 丸いネジが あごの付け根にあり、"
            "口を開けると はさみが開いたように見える\n"
            "- はさみの 黒い持ち手の 2つの輪を、頭のうしろの 2本の角飾りにする\n"
            "- 刃のあごを 大きく開いて、岩を かみ切ろうとしている\n"
        ),
        "colors": "深い緑の体・銀色の刃・黒い輪、土ぼこり",
        "pose": "太い2本の後ろ足で ふんばり、体を前にかがめて 刃のあごを大きく開く",
        "view": "少し下から見上げる",
        "background": "夕方の 岩の荒野",
    },
    # 2026年12月2日の午後に足した案(依頼者:イルカ × かさ・ライオン × 車)。
    # 前のイルカ × ハンマーは やさしい顔で かっこよさが弱かったので、表情と構図を強くした
    {
        "key": "lion_car", "animal": "ライオン", "object": "スポーツカー", "element": "火",
        "fusion": (
            "- ライオンの 肩・背中・腰を、スポーツカーの 黒く つやのある車体の装甲にする。ボンネットの するどい線と 空気の取り入れ口が 体に沿って流れる\n"
            "- 肩と腰の横に、スポーツカーの 黒いタイヤと ホイールの形の 丸い装甲を付ける(足の数は4本のまま。車輪を 足として足さない)\n"
            "- 車の ヘッドライトの形を 胸の装甲の左右に入れて 光らせ、腰の上には 車の うしろの羽(スポイラー)の形の ひれを付ける\n"
            "- 走ると 腰のうしろから 炎の排気が 噴き出し、たてがみが 風を切って 炎のように うしろへ なびく\n"
            "- 車に付いている エンブレム(紋章・マーク)は 描かない\n"
        ),
        "colors": "金色の毛・黒く光る車体・赤く光るライト、オレンジの炎",
        "pose": "4本の足で 地面を けって、こちらへ向かって 全速力で 駆けてくる",
        "view": "少し下から見上げる",
        "expression": "するどい目で 前を にらみ、牙を見せて 不敵に笑う",
        "background": "夕焼けの 荒野の一本道(うしろに 土けむりと 速さの線)",
    },
    {
        "key": "dolphin_umbrella", "animal": "イルカ", "object": "かさ", "element": "水",
        "fusion": (
            "- イルカの 背びれを、丸く開いた 黒いかさ 1本にする。背中から 柄が まっすぐ立ち、その上に ドームの形に開いた かさが 1つ乗る"
            "(上から見ると 円い形で、黒い布の三角の面が 8枚 並び、ふちに 銀色の骨の先が 等しく並ぶ。だれが見ても かさだと分かる形)\n"
            "- 胸びれ・尾びれは ふつうのイルカの ひれのまま(かさにしない。翼のように 広げない)\n"
            "- イルカの 口先の先に、かさの先の 銀色の とがった石突きを付け、するどい ほこのようにする\n"
            "- かさの ふちから 雨のしずくが 刃のように 外へ はじけ、まわりに 雨と 水のうずが 巻いている\n"
        ),
        "colors": "深い青と 黒の体・黒いかさの布・銀色の骨、白い水しぶき",
        "pose": "嵐の海面から 高く跳び上がり、背中のかさを 雨の中で 大きく開いて 見せる(体はひねらない)",
        "view": "少し下から見上げる",
        "expression": "するどい目で 相手を にらみ、口を少し開けて 挑む",
        "background": "嵐の 雨の大海原(稲光が 遠くに 光る)",
    },
    # 2026年12月2日の午後に足した ティラノサウルス × はさみ の ほかの合体の案(依頼者:もう3種類)
    {
        "key": "trex_tail", "animal": "ティラノサウルス", "object": "はさみ", "element": "土",
        "fusion": (
            "- ティラノサウルスの しっぽの先を、開いた はさみの 2枚の大きな銀色の刃にする。しっぽの先が 2つに分かれて 刃になり、"
            "分かれ目に 刃のつなぎ目の 丸いネジがある\n"
            "- はさみの 黒い持ち手の 2つの輪の形を、しっぽの付け根の 左右の 黒い輪の模様にする\n"
            "- 頭・あごは ふつうのティラノサウルスのまま\n"
            "- しっぽの刃を 大きく振って、うしろの岩を まっぷたつに 切りさいている(土ぼこりと 岩のかけら)\n"
        ),
        "colors": "深い緑の体・銀色の刃・黒い輪、茶色い土ぼこり",
        "pose": "太い2本の後ろ足で ふんばり、体をひねらずに しっぽの刃を 横へ大きく振る",
        "view": "ななめ横から",
        "expression": "するどい目で 前を にらみ、牙を見せて ほえる",
        "background": "夕方の 岩の荒野",
    },
    {
        "key": "trex_back", "animal": "ティラノサウルス", "object": "はさみ", "element": "土",
        "fusion": (
            "- ティラノサウルスの 首から しっぽまでの 背中に、はさみの 銀色の刃の形の 板が 1列に並ぶ(背びれのように 立つ。刃の先は 上を向く)\n"
            "- はさみの 黒い持ち手の 2つの輪を、両肩の 黒い よろいの輪にする\n"
            "- 刃のつなぎ目の 丸いネジの形を、胸の まんなかの 銀色の丸い飾りにする\n"
            "- ほえると 背中の刃が いっせいに光り、足もとの地面が 割れて 岩が とび上がる\n"
        ),
        "colors": "深い緑の体・銀色の刃・黒い輪、茶色い土と岩",
        "pose": "太い2本の後ろ足で 地面を ふみしめ、上を向いて 大きく口を開けて ほえる",
        "view": "少し下から見上げる",
        "expression": "するどい目で 空を にらみ、力強く ほえる",
        "background": "地割れの走る 夕方の 岩の荒野",
    },
    {
        "key": "trex_arms", "animal": "ティラノサウルス", "object": "はさみ", "element": "土",
        "fusion": (
            "- ティラノサウルスの 小さな2本の前足を、それぞれ はさみの 片方の 銀色の刃にする(カマキリのカマのように 肘から先が 刃になる。前足は 2本のまま)\n"
            "- 前足の付け根(肩)に、はさみの 黒い持ち手の 輪の形の よろいを付け、刃のつなぎ目の 丸いネジを 肘に付ける\n"
            "- 頭・あごは ふつうのティラノサウルスのまま\n"
            "- 2本の刃の前足を 胸の前で 交差させて かまえ、刃のまわりに 土ぼこりの 切りさく線が走る\n"
        ),
        "colors": "深い緑の体・銀色の刃・黒い輪、茶色い土ぼこり",
        "pose": "太い2本の後ろ足で ふんばり、こちらへ向かって 刃の前足を 交差させて かまえる",
        "view": "少し下から見上げる",
        "expression": "するどい目で 前を にらみ、牙を見せて 不敵に笑う",
        "background": "夕方の 岩の荒野",
    },
    # 同じ日の もう3つの案
    {
        "key": "trex_horn", "animal": "ティラノサウルス", "object": "はさみ", "element": "土",
        "fusion": (
            "- ティラノサウルスの 鼻先に、閉じた はさみの 2枚の銀色の刃を 重ねた形の 長い1本の角を 前へ まっすぐ のばす(サイの角のように 鼻から生える)\n"
            "- 刃のつなぎ目の 丸いネジを、角の付け根に付ける\n"
            "- はさみの 黒い持ち手の 2つの輪を、首のうしろの 左右の 黒い えりかざりにする\n"
            "- 頭を低くして 角で突進し、前の岩を つらぬいて くだいている\n"
        ),
        "colors": "深い緑の体・銀色の刃・黒い輪、茶色い土ぼこり",
        "pose": "太い2本の後ろ足で 地面を けり、頭を低くして こちらへ 突進してくる",
        "view": "少し下から見上げる",
        "expression": "するどい目で 前を にらみ、牙を見せて ほえる",
        "background": "夕方の 岩の荒野",
    },
    {
        "key": "trex_claws", "animal": "ティラノサウルス", "object": "はさみ", "element": "土",
        "fusion": (
            "- ティラノサウルスの 2本の後ろ足の 大きな爪を、はさみの 銀色の刃にする(どちらの足も 3本の指の爪が 刃の形)\n"
            "- 刃のつなぎ目の 丸いネジを、それぞれの 足首に付ける\n"
            "- はさみの 黒い持ち手の 2つの輪を、ひざの 黒い よろいの輪にする\n"
            "- 片足で 地面を ふみつけ、刃の爪で 地面に 深い切りあとが走り、岩が はじけ飛ぶ\n"
        ),
        "colors": "深い緑の体・銀色の刃・黒い輪、茶色い土と岩",
        "pose": "片方の後ろ足を 高く上げて 地面へ ふみおろす(前足は 小さいまま)",
        "view": "少し下から見上げる",
        "expression": "するどい目で 前を にらみ、口を大きく開けて ほえる",
        "background": "地割れの走る 夕方の 岩の荒野",
    },
    {
        "key": "trex_armor", "animal": "ティラノサウルス", "object": "はさみ", "element": "土",
        "fusion": (
            "- ティラノサウルスの 胸と おなかを、はさみの 銀色の刃の形の 板を 何枚も 重ねた よろいにする(うろこのように 上から下へ 重なる)\n"
            "- 刃のつなぎ目の 丸いネジを、よろいの まんなかの 大きな 銀色の飾りにする\n"
            "- はさみの 黒い持ち手の 2つの輪を、頭の左右の 黒い ほお当てにする(顔は ふつうのティラノサウルスのまま)\n"
            "- 体のまわりに 岩のかけらが うき上がり、よろいの刃が 夕日を はね返して光る\n"
        ),
        "colors": "深い緑の体・銀色の刃のよろい・黒い輪、茶色い岩",
        "pose": "太い2本の後ろ足で どっしり立ち、胸を張って こちらを 見下ろす",
        "view": "下から見上げる",
        "expression": "するどい目で こちらを 見下ろし、牙を見せて 不敵に笑う",
        "background": "夕方の 岩の荒野の 高い崖の上",
    },
]

# バトルの見本「チョキチョキザウルス」(battle/public/monsters/monster_saurus.png)の構成を 依頼者が気に入った(2026年12月2日)。
# 合体のしかたは そろえて、ポーズ・背景だけ変えた3つ
_SAURUS_FUSION = (
    "- 体の色を はさみと同じにする:背中・しっぽ・手足の外側は 黒く つやのある よろいの板、のど・おなかは 白っぽいクリーム色、ところどころに 銀色の刃の光\n"
    "- はさみの 黒い持ち手の 2つの大きな輪を、頭の上に 立つ 2本の角にする(ウサギの耳のように 輪が 2つ並ぶ)\n"
    "- 小さな2本の前足を、それぞれ 銀色の カマの形の刃にする(前足は 2本のまま)。刃のつなぎ目の 丸いネジを 両方の ひじ と 肩に付ける\n"
    "- 首の付け根から しっぽの先まで、銀色の刃の形の 板が うしろ向きに 並ぶ。上あごの先も 銀色の刃のように とがる\n"
)
_SAURUS_BASE = {"animal": "ティラノサウルス", "object": "はさみ", "element": "土", "fusion": _SAURUS_FUSION,
                "colors": "黒い よろい・クリーム色の おなか・銀色の刃"}
MASCOTS += [
    {**_SAURUS_BASE, "key": "saurus_roar",
     "pose": "太い2本の後ろ足で 岩をふみしめ、体を前にかがめて こちらへ 大きく口を開けて ほえる",
     "view": "少し下から見上げる", "expression": "黄色い目を 光らせ、牙を見せて 力強く ほえる",
     "background": "昼の青空の 岩の峡谷(切り立った岩山と 白い雲、足もとに 土けむりと 岩のかけら)"},
    {**_SAURUS_BASE, "key": "saurus_dash",
     "pose": "太い2本の後ろ足で 地面を けって 全速力で 走り、カマの前足を 前に かまえる(体はひねらない)",
     "view": "ななめ前から", "expression": "黄色い目で 前を にらみ、牙を見せて 不敵に笑う",
     "background": "夕焼けの 岩の荒野(うしろに 土けむりと 速さの線)"},
    {**_SAURUS_BASE, "key": "saurus_slash",
     "pose": "太い2本の後ろ足で ふんばり、カマの前足で 大きな岩を 切りさく(切った岩が まっぷたつに 割れて とぶ)",
     "view": "少し下から見上げる", "expression": "黄色い目を 光らせ、口を開けて 気合を入れる",
     "background": "昼の 岩山の 頂上(青空と 遠くの山なみ、銀色の 切りさく光の線)"},
]
for _m in MASCOTS[-3:]:
    DEFAULT_PHOTOS[_m["key"]] = DEFAULT_PHOTOS["trex"]


def build_prompt(m: dict) -> str:
    """本番の simple と同じ画風・守ることで、合体のしかただけを看板用に書いたプロンプト。"""
    return (
        f"添付写真の{m['object']}と{m['animal']}を融合させて、新たなモンスターを生成して。\n"
        f"{m['object']}を部品に分けて、体に作り変えて描いて。どれも体と同じ塗り方で体につなげる"
        f"({m['object']}を製品の形のまま描かない。くわえる・持つ・刺さる・上に重ねるのはしない)。\n"
        f"{m['fusion']}"
        f"色は {m['colors']}。\n"
        f"ポーズは「{m['pose']}」、視点は「{m['view']}」、表情は「{m.get('expression', '自信満々に目を輝かせる')}」で描いて。\n"
        f"背景は「{m['background']}」。\n"
        "画風は2Dデジタル風で、トレーディングカードに表示されてそうな画風。\n"
        "このゲームの看板になるモンスターなので、ひと目で 動物と物の両方が分かり、かっこよさ7割・かわいさ3割にして。\n"
        "ターゲットは小中学生で、親しみやすいデザインにして。\n"
        "\n守ること:\n"
        "- モンスター1体の全身を描く\n"
        "- 手足・しっぽの数は、動物本来の数のままにする(武器や飾りにした部位も数に入れ、足を足さない)\n"
        f"{body_line(m['animal'])}"
        "- 画像の中に文字・ロゴ・数字を入れない\n"
        f"{NO_CHARACTER_LINE}{NO_LOGO_LINE}"
    )


def clean_photo(path: Path) -> bytes:
    """写真を JPEG にする。スクリーンショット(PNG)は 左下の札のアイコンを 背景の色で塗りつぶし、長辺1024pxに。"""
    img = Image.open(path).convert("RGB")
    if path.suffix.lower() == ".png":
        w, h = img.size
        # 背景の色は アイコンのすぐ上(物の写っていない左下)から取る
        sample = img.crop((int(w * 0.02), int(h * 0.74), int(w * 0.10), int(h * 0.82)))
        color = tuple(int(c) for c in ImageStat.Stat(sample).median)
        img.paste(color, (0, int(h * 0.85), int(w * 0.14), h))   # 左下の札のアイコン
        # 上下のはしの 画面のふち(黒い線・角の丸み)を 背景の色に
        band = max(1, int(h * 0.05))
        px = img.load()
        for y in list(range(band)) + list(range(h - band, h)):
            for x in range(w):
                if sum(px[x, y]) < 270:
                    px[x, y] = color
    scale = 1024 / max(img.size)
    if scale > 1:
        img = img.resize((round(img.width * scale), round(img.height * scale)), Image.LANCZOS)
    buf = io.BytesIO()
    img.save(buf, "JPEG", quality=92)
    return buf.getvalue()


def generate_one(job: dict, photo: bytes, model: str, quality: str, out_dir: Path) -> dict:
    """1枚作る。失敗しても止めず、エラーを残す(同じ入力では やり直さない)。"""
    try:
        client = get_client(timeout=get_image_timeout())
        resp = client.images.edit(model=model, image=("photo.jpg", photo, "image/jpeg"), prompt=job["prompt"],
                                  size="1024x768", output_format="png", quality=quality, n=1)
    except Exception as e:
        job["error"] = f"{type(e).__name__}: {e}"
        print(f"  {job['file']}: 失敗 {job['error']}", flush=True)
        return job
    (out_dir / job["file"]).write_bytes(base64.b64decode(resp.data[0].b64_json))
    usage = read_usage(resp, model)
    job["cost_usd"] = usage.get("estimated_cost_usd") or 0.0
    print(f"  {job['file']}  約{to_yen(job['cost_usd']) or 0:.1f}円", flush=True)
    return job


def write_page(out_dir: Path, jobs: list[dict]) -> Path:
    cards = []
    for j in jobs:
        img = (f'<img src="{html.escape(j["file"])}">' if (out_dir / j["file"]).is_file()
               else f'<div class="none">{html.escape(j.get("error", "(まだ作っていない)"))}</div>')
        cards.append(
            f'<section><h2>{html.escape(j["animal"])} × {html.escape(j["object"])}({html.escape(j["element"])})'
            f' #{j["n"]}</h2><div class="row"><img class="photo" src="photo_{j["key"]}.jpg">{img}</div>'
            f'<details><summary>プロンプト</summary><pre>{html.escape(j["prompt"])}</pre></details></section>')
    page = out_dir / "index.html"
    page.write_text(
        '<!doctype html><meta charset="utf-8"><title>看板モンスター</title><style>'
        'body{font-family:sans-serif;background:#1d2a22;color:#eee;margin:24px}'
        'section{margin:0 0 32px}.row{display:flex;gap:12px;align-items:flex-start}'
        '.row img{max-width:820px;border-radius:8px}.row .photo{width:180px}'
        '.none{width:600px;padding:40px;background:#433;border-radius:8px}pre{white-space:pre-wrap}</style>'
        + "".join(cards), encoding="utf-8")
    return page


def main() -> None:
    logging.basicConfig(level=logging.WARNING)
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--only", help="作る看板をカンマ区切りで(" + ", ".join(m["key"] for m in MASCOTS) + "。既定 はじめの3体)")
    parser.add_argument("--count", type=int, default=2, help="1体あたりの枚数(既定 2)")
    parser.add_argument("--quality", choices=("low", "medium", "high"), default="medium")
    parser.add_argument("--dry-run", action="store_true", help="API を呼ばない(写真とプロンプトだけのページ)")
    for key in DEFAULT_PHOTOS:
        parser.add_argument(f"--{key}-photo", help=f"{key} の写真(既定 {DEFAULT_PHOTOS[key].name})")
    args = parser.parse_args()

    mascots = MASCOTS[:3]
    if args.only:
        wanted = {w.strip() for w in args.only.split(",") if w.strip()}
        mascots = [m for m in MASCOTS if m["key"] in wanted]
        if not mascots:
            raise SystemExit("--only は " + ", ".join(m["key"] for m in MASCOTS) + " から")

    out_dir = OUTPUTS / f"mascot_{datetime.now():%Y%m%d_%H%M%S}"
    out_dir.mkdir(parents=True)
    photos: dict[str, bytes] = {}
    for m in mascots:
        path = Path(getattr(args, f"{m['key']}_photo") or DEFAULT_PHOTOS[m["key"]])
        if not path.is_file():
            raise SystemExit(f"写真がない:{path}")
        photos[m["key"]] = clean_photo(path)
        (out_dir / f"photo_{m['key']}.jpg").write_bytes(photos[m["key"]])

    jobs = [{**{k: m[k] for k in ("key", "animal", "object", "element")}, "n": n + 1,
             "file": f"{m['key']}_{n + 1}.png", "prompt": build_prompt(m)}
            for m in mascots for n in range(max(1, args.count))]
    print(f"{len(jobs)}枚・画質 {args.quality}・見こみ 約{len(jobs) * YEN_PER_IMAGE[args.quality]:.0f}円 → {out_dir}")

    if not args.dry_run:
        if is_dry_run():
            raise SystemExit(".env が からうち(DRY_RUN=true)です。API を呼ぶときは false にしてください")
        import os
        model = os.getenv("IMAGE_MODEL") or "gpt-image-2"
        with ThreadPoolExecutor(max_workers=WORKERS) as pool:
            jobs = list(pool.map(lambda j: generate_one(j, photos[j["key"]], model, args.quality, out_dir), jobs))
        total = sum(j.get("cost_usd", 0.0) for j in jobs)
        if total:
            append_usage_log(OUTPUTS, {"at": datetime.now().isoformat(timespec="seconds"),
                                       "cost_usd": round(total, 6), "note": f"看板モンスター {out_dir.name}"})
        print(f"合計 約{to_yen(total) or 0:.1f}円")

    (out_dir / "log.json").write_text(json.dumps(jobs, ensure_ascii=False, indent=1), encoding="utf-8")
    print(write_page(out_dir, jobs))


if __name__ == "__main__":
    main()
