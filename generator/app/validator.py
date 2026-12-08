"""AIの返答のチェックと補正。

CLAUDE.md のチェックのルールに従って、不正な値をデフォルト値で補う。

| 項目 | ルール | 不正なときの扱い |
|---|---|---|
| element | タイプ9種類(火・水・草・光・雷・闇・風・土・無)のどれか | 「無」にする |
| monster_name | 10文字以内 | 10文字で切る。候補がすべて不合格で、これもチェックに不合格なら「なぞのモンスター」 |
| name_candidates | カタカナだけ・2〜10文字・NGの言葉なし・言いやすい・単語を並べただけでない | 合格した候補からランダムに1つを monster_name にする |
| description | 50文字以内 | 50文字までの区切りで切る |
| special_move_candidates | カタカナ2語を「・」で・1語2〜8文字・あわせて14文字まで・NGの言葉なし・撮った物の名前そのままなし・キャラの名前なし | 合格した1つ目を special_move に。なければ空(バトルが前の作り方の名前にする) |
| object_name | 空でない | 「なにかのもの」にする |
| character | none / unclear / clear(ないときは none) | unclear にする(CHARACTER_MODE=text のとき unclear・clear は写真を使わない) |
| object_part・object_sub_part | キャラの物を写真から描くときは 顔の部位を含まない | 使わない(1つ目なら2つ目も) |
| logo_shape | 15文字以内・英字を含まない | 使わない |
| generic_look | unclear・clear のときだけ・30文字以内 | 切り詰める |
| generic_feature | unclear・clear のときだけ・25文字以内・顔/耳/しっぽ/模様 などを含まない | 使わない |
| generic_power | unclear・clear のときだけ・CHARACTER_POWERS のどれか | 使わない |
| generic_creature | unclear・clear のときだけ・10文字以内・人/妖怪 などを含まない | 使わない |
| signature_mark | unclear・clear で台の物がないときだけ・15文字以内・顔/耳/鈴/服/マーク などを含まない(場所の言葉は取り除く) | 使わない |
| carrier_object | unclear のときだけ・12文字以内・絵/本/ぬいぐるみ などを含まない | 使わない(色だけ) |
| carrier_part・carrier_sub_part | 台の物があるときだけ・12文字以内・ロゴ/絵/顔 などを含まない | 使わない |
| design_plan | 6項目が空でなく120文字以内 | 既定値にする / 切り詰める |
| JSON全体 | 形式が正しい | すべてデフォルト値にする |
"""

from __future__ import annotations

import copy
import logging
import random
import re
from typing import Any

from .openai_client import character_mode
from .move_parts import MOVE_SEPARATOR, MOVE_TOTAL_MAX, MOVE_WORD_MAX, MOVE_WORD_MIN
from .prompts import CHARACTER_POWERS, DEFAULT_DESIGN_PLAN, DEFAULT_ELEMENT, ELEMENTS, FEATURE_PLACES, _kana_key

logger = logging.getLogger(__name__)

# 文字数の上限
MAX_MONSTER_NAME = 10
MAX_DESCRIPTION = 50   # 2026年11月9日に40から(説明文を「たたかいかた」にしたため)
MAX_DESCRIPTION_IDEA = 80   # 説明文の前の 技の案(記録だけ。2026年12月8日)
MAX_RETAKE_REASON = 60
MAX_OBJECT_PART = 12
MAX_GENERIC_LOOK = 30
MAX_GENERIC_FEATURE = 25   # 2026年12月2日に 15 から(並び方・大きさも書けるように)
# 融合デザインの各項目の上限(画像プロンプトが長くなりすぎないように)
MAX_DESIGN_FIELD = 120

# モンスター名の候補の数の上限
MAX_NAME_CANDIDATES = 5
# PC の なまええらびに出す数(2026年12月4日。依頼文では 名前・説明に 5つ頼み、合格した良い順の3つを出す)
NAME_SHOW_COUNT = 3

# モンスター名に入っていたら使わない言葉(子供ががっかりしたり、保護者が困ったりする言葉)
# ※ 完全なリストではない。プロンプトでも避けるよう伝えている。見つけたらここに足す
NAME_NG_WORDS: list[str] = [
    "バカ", "アホ", "ブス", "デブ", "ハゲ", "チビ", "キモ", "ウザ",
    "ウンコ", "ウンチ", "クソ", "オシッコ", "ゲロ", "ハナクソ",
    "シネ", "コロス", "ゴミ", "クズ",
]

# カタカナだけ(長音「ー」と「ヴ」を含む)
_KATAKANA_ONLY = re.compile(r"^[ァ-ヴー]+$")
# 小さい「ッ」「ャ」などが2つ続く(言いにくい)
_SMALL_KANA_RUN = re.compile(r"[ッャュョァィゥェォ]{2,}")


def _to_katakana(text: str) -> str:
    """ひらがなをカタカナに直す(物の名前と比べるため)。"""
    return "".join(chr(ord(c) + 0x60) if "ぁ" <= c <= "ゖ" else c for c in text)


# 合格した名前の候補から選ぶときの重み(候補は良い順に並んでいるので、前ほど選ばれやすくする)。
# 2026年11月1日:それまでは同じ確率で選んでいて、弱い候補も3回に1回は使われていた
NAME_PICK_WEIGHTS = [50, 30, 20]


def check_monster_name(name: str, animal: str = "", object_name: str = "") -> str:
    """モンスター名をチェックする。問題がなければ空文字、あれば理由を返す。"""
    if not name:
        return "空"
    if not _KATAKANA_ONLY.match(name):
        return "カタカナ以外の文字がある"
    if len(name) < 2:
        return "短すぎる"
    if len(name) > MAX_MONSTER_NAME:
        return f"{MAX_MONSTER_NAME}文字をこえている"
    # 「〜ウ」+「ザウルス」(リュウザウルス など)の「ウザ」は 悪口ではないので 数えない(2026年12月4日。部品の ザウルス で起きた)
    ng_target = name.replace("ウザウルス", "ウ・ザウルス")
    for word in NAME_NG_WORDS:
        if word in ng_target:
            return f"使わない言葉「{word}」が入っている"
    if _SMALL_KANA_RUN.search(name):
        return "小さい文字が続いて言いにくい"
    # 物の名前と動物の名前を、そのまま両方とも含んでいる(並べただけ)
    animal_kana = _to_katakana(animal.strip())
    object_kana = _to_katakana(object_name.replace(" ", "").strip())
    if (animal_kana and object_kana and _KATAKANA_ONLY.match(animal_kana) and _KATAKANA_ONLY.match(object_kana)
            and animal_kana in name and object_kana in name):
        return "物と動物の名前を並べただけ"
    return ""


# 必殺技の名前(2026年12月8日。依頼者と決めた。prompts.special_move_paragraph)
MAX_SPECIAL_MOVE_CANDIDATES = 3
# 「・」の書き方の ゆれ(半角の・中黒の点・空白)
_MOVE_SPLIT = re.compile(r"[・･·\s　]+")


def normalize_special_move(text: str) -> str:
    """技名の 書き方の ゆれを そろえる(区切りを「・」に・最後の「!」を取る)。"""
    text = (text or "").strip().rstrip("!！")
    return MOVE_SEPARATOR.join(w for w in _MOVE_SPLIT.split(text) if w)


def check_special_move(move: str, object_name: str = "") -> str:
    """必殺技の名前(normalize_special_move のあと)をチェックする。問題がなければ空文字、あれば理由を返す。

    小さい字の続き(ショット の「ョッ」)は 技名では ふつうなので はじかない(モンスター名とちがう)。
    """
    if not move:
        return "空"
    words = move.split(MOVE_SEPARATOR)
    if len(words) != 2:
        return "ことばが2つでない"
    for word in words:
        if not _KATAKANA_ONLY.match(word):
            return "カタカナ以外の文字がある"
        if not MOVE_WORD_MIN <= len(word) <= MOVE_WORD_MAX:
            return f"ことばが{MOVE_WORD_MIN}〜{MOVE_WORD_MAX}文字でない"
    joined = "".join(words)
    if len(joined) > MOVE_TOTAL_MAX:
        return f"{MOVE_TOTAL_MAX}文字をこえている"
    for word in NAME_NG_WORDS:
        if word in joined:
            return f"使わない言葉「{word}」が入っている"
    # 撮った物の名前を そのまま使った(「テニスボール・リーフ」のような 安直な名前。依頼者が直したかったもの)
    object_kana = _to_katakana((object_name or "").replace(" ", "").replace("　", "").strip())
    if len(object_kana) >= 2 and _KATAKANA_ONLY.match(object_kana) and object_kana in joined:
        return "撮った物の名前そのまま"
    if words[0] == words[1]:
        return "同じことばが2つ"
    return ""


def choose_special_move(
    candidates: Any, object_name: str = "", banned: list[str] | None = None,
) -> tuple[str, list[dict[str, Any]], list[str]]:
    """技名の候補をチェックし、合格した いちばん良い(前の)ものを選ぶ。なければ空。

    戻り値は (選んだ技名, 候補ごとのチェック結果, 補正のメモ)。キャラの名前の入った候補は 名前を伏せて残す。
    """
    checked: list[dict[str, Any]] = []
    for item in (candidates if isinstance(candidates, list) else [])[:MAX_SPECIAL_MOVE_CANDIDATES]:
        move = normalize_special_move(_as_text(item))
        if banned and has_banned(move, banned):
            checked.append({"name": HIDDEN_NAME, "ok": False, "reason": "キャラクターの名前が入っている"})
            continue
        reason = check_special_move(move, object_name)
        checked.append({"name": move, "ok": not reason, "reason": reason})
    notes = [f"必殺技の候補「{c['name']}」は使いません({c['reason']})" for c in checked if not c["ok"]]
    chosen = next((c["name"] for c in checked if c["ok"]), "")
    if not chosen and checked:
        notes.append("使える必殺技の名前がないので、バトルの いつもの名前にします")
    return chosen, checked, notes


# キャラクターの名前(判定の character_names)。はじく判定だけに使い、monster・result.json・カードには残さない
# (依拠性の対策。2026年12月2日。依頼者と決めた)
MAX_CHARACTER_NAMES = 3
HIDDEN_NAME = "(キャラクターの名前)"


def banned_words(names: Any) -> list[str]:
    """はじく言葉:名前それぞれと、4文字以上の名前は その頭の3文字(名前の音を混ぜた「ワドルオン」も はじく)。かなはカナにそろえる。"""
    words: list[str] = []
    for item in (names if isinstance(names, list) else [])[:MAX_CHARACTER_NAMES]:
        name = _kana_key(_as_text(item)).replace(" ", "").replace("　", "")
        if len(name) < 2:
            continue
        words.append(name)
        if len(name) >= 4:
            words.append(name[:3])
    return list(dict.fromkeys(words))


def has_banned(text: str, banned: list[str]) -> bool:
    """キャラクターの名前(かその頭の3文字)が入っているか(かな/カナ・大文字小文字の違いは同じとみなす)。"""
    key = _kana_key(text or "").replace(" ", "").replace("　", "").lower()
    return any(word.lower() in key for word in banned)


def kind_sound_words(object_name: str) -> list[str]:
    """キャラクターに関わる物の 物の種類(フィギュア など)の音:カタカナにした名前と、4文字以上なら 頭と おしりの3文字
    (フィギュア → フィギ・ギュア。2026年12月2日の試しの「ゾウギュア」「フィギラノドン」の どちらも はじく)。

    カタカナにならない名前(「絵」「人形」など 漢字)は 名前に そのまま入らないので 何もしない。
    """
    kana = _to_katakana((object_name or "").replace(" ", "").replace("　", "").strip())
    if len(kana) < 2 or not _KATAKANA_ONLY.match(kana):
        return []
    return list(dict.fromkeys([kana] + ([kana[:3], kana[-3:]] if len(kana) >= 4 else [])))


def choose_monster_name(
    candidates: Any, fallback: str, animal: str = "", object_name: str = "", banned: list[str] | None = None,
    kind_words: list[str] | None = None,
) -> tuple[str, list[dict[str, Any]], list[str]]:
    """名前の候補をチェックし、合格したものの中からランダムに1つ選ぶ。

    ランダムにするのは、同じ動物と物の組み合わせでも、毎回ちがう名前が出るようにするため。
    候補は良い順に並んでいるので、前のものほど選ばれやすくする(NAME_PICK_WEIGHTS)。
    合格した候補が1つもなければ、モデルが選んだ名前(fallback)を使う。
    戻り値は (選んだ名前, 候補ごとのチェック結果, 補正のメモ)。
    """
    notes: list[str] = []
    checked: list[dict[str, Any]] = []
    for item in (candidates if isinstance(candidates, list) else [])[:MAX_NAME_CANDIDATES]:
        name = _as_text(item)
        if banned and has_banned(name, banned):
            # 名前そのものは残さない
            checked.append({"name": HIDDEN_NAME, "ok": False, "reason": "キャラクターの名前が入っている"})
            continue
        reason = check_monster_name(name, animal, object_name)
        checked.append({"name": name, "ok": not reason, "reason": reason})

    # 同じ名前が2回出たら 2回目は使わない
    seen: set[str] = set()
    for c in checked:
        if c["ok"] and c["name"] in seen:
            c["ok"], c["reason"] = False, "同じ名前"
        seen.add(c["name"])

    # 合格した候補を 良い順に 最大 NAME_SHOW_COUNT(3)つ にする(2026年12月4日。依頼者:PC に いつも3つ 出す)。
    # 依頼文では 5つ 頼むので、チェックで いくつか外れても 3つ 残る。
    # キャラの物で 物の種類の音(フィギュア → フィギ など)が入った候補は 後ろへ回し、3つに足りないときだけ使う
    # (どのフィギュアでも同じ名前になるため。依頼者と決めた)
    ok = [c for c in checked if c["ok"]]
    kind = [c for c in ok if kind_words and any(w in c["name"] for w in kind_words)]
    shown = ([c for c in ok if c not in kind] + kind)[:NAME_SHOW_COUNT]
    for c in ok:
        if c not in shown:
            c["ok"], c["reason"] = False, ("物の種類の音" if c in kind else "予備(4つ目より後ろ)")

    passed = [c["name"] for c in shown]
    for c in checked:
        if not c["ok"]:
            notes.append(f"名前の候補「{c['name']}」は使いません({c['reason']})")
    if passed:
        # 候補が重みの数より多いとき(最大 MAX_NAME_CANDIDATES)は、最後の重みでそろえる
        weights = (NAME_PICK_WEIGHTS + [NAME_PICK_WEIGHTS[-1]] * len(passed))[:len(passed)]
        return random.choices(passed, weights=weights, k=1)[0], checked, notes

    # 合格した候補がない:モデルが選んだ名前(fallback)を、同じチェックに通して使う。
    # ※ 2026年11月2日:それまでは、チェックに不合格でもそのまま使っていたので、
    #   NGの言葉が入った名前が子供の画面に出るおそれがあった。不合格なら既定の名前にする
    name = _as_text(fallback)
    if len(name) > MAX_MONSTER_NAME:
        name = name[:MAX_MONSTER_NAME]
        notes.append(f"monster_name が長いので{MAX_MONSTER_NAME}文字で切りました")
    if banned and has_banned(name, banned):
        notes.append(f"使える名前がないので「{DEFAULT_MONSTER_NAME}」にしました(monster_name:キャラクターの名前が入っている)")
        return DEFAULT_MONSTER_NAME, checked, notes
    reason = check_monster_name(name, animal, object_name)
    if reason:
        notes.append(f"使える名前がないので「{DEFAULT_MONSTER_NAME}」にしました(monster_name「{name}」:{reason})")
        return DEFAULT_MONSTER_NAME, checked, notes
    return name, checked, notes


# 不正なときに使う値
DEFAULT_OBJECT_NAME = "なにかのもの"
CHARACTER_OBJECT_NAME = "おもちゃ"   # キャラの物で 物の名前にキャラの名前が入っていたとき
DEFAULT_MONSTER_NAME = "なぞのモンスター"
DEFAULT_DESCRIPTION = "なぞの わざで あいてを まどわせる モンスター"
DEFAULT_RETAKE_REASON = "もういちど とってみてね"

# 実在のキャラクター(著作権の対策。2026年12月2日。prompts._RULE_CHARACTER)
# clear・unclear は 写真を使わず色だけで描く(uses_photo)。clear も撮り直しにはしない(同じ日に依頼者と決めた)
CHARACTER_LEVELS = ("none", "unclear", "clear")


# パーツに入っていたら使わない言葉(会社・商品のロゴが体の飾りとして描かれないように。2026年12月2日。
# prompts._RULE_OBJECT_PART でも頼んでいる)
# (ひらがなの「もじ」は「もじゃもじゃ」にも当たるので入れない)
LOGO_PART_WORDS = ("ロゴ", "マーク", "文字", "ラベル", "シール", "ステッカー", "ブランド", "しょうひょう", "商標")


def _is_logo_part(part: str) -> bool:
    return any(word in part for word in LOGO_PART_WORDS)


# キャラクターの「ありふれた特徴」(generic_feature)に入っていたら使わない言葉。
# 顔まわり・しっぽの形・飾り・模様は そのキャラらしさになりやすい(prompts._RULE_CHARACTER でも頼んでいる)
CHARACTER_FEATURE_WORDS = ("顔", "かお", "目", "耳", "みみ", "ほっぺ", "ほお", "口", "くち", "鼻", "はな", "ひげ",
                           "しっぽ", "尾", "鈴", "すず", "首輪", "服", "ふく", "帽子", "ぼうし", "リボン",
                           "模様", "もよう", "マーク", "ロゴ", "文字")


# 特徴の言葉に入りがちな 場所の言葉(「トゲが背中に並ぶ」の「背中に」)。場所は feature_place で決めるので取り除く。
# ※ 2026年12月2日:ゴジラ × タコで「『足の先』を、…「とげが背中に大きく並ぶ」のある…形に」と 文が食い違った。
#   「かたい」「あしもと」などを取り違えないよう、後ろに に・の・から・まで・じゅうに が続くときだけ取り除く。
#   翼・羽は 特徴そのもの(「羽のようなトゲ」)にもなるので、「の」のときは残す
_FEATURE_PLACE_WORDS = (
    re.compile(r"(背中|せなか|背びれ|頭|あたま|腕|うで|胸|むね|肩|体|からだ|全身)(じゅうに|全体に|から|まで|に|の)"),
    re.compile(r"(翼|つばさ|羽根|羽)(じゅうに|全体に|から|まで|に)"),
)


def strip_feature_place_words(feature: str) -> str:
    """特徴の言葉から 場所の言葉を取り除く(「トゲが背中にたくさん並ぶ」→「トゲがたくさん並ぶ」)。"""
    for pattern in _FEATURE_PLACE_WORDS:
        feature = pattern.sub("", feature)
    return feature.strip(" 　、")


# 台の物(carrier_object)に入っていたら使わない言葉。絵が主役の物・キャラそのものの形の物は 台の物にしない
# (2026年12月2日。前に「イラスト」を物の名前で渡したら 額縁・胸の笑顔が描かれた)
CARRIER_BLOCK_WORDS = ("絵", "イラスト", "写真", "しゃしん", "本", "ほん", "表紙", "ひょうし", "ポスター", "カード",
                       "画面", "がめん", "テレビ", "ぬいぐるみ", "人形", "にんぎょう", "フィギュア", "キャラ", "まんが", "漫画",
                       "マンガ", "えほん", "絵本")
MAX_CARRIER_OBJECT = 12
# 台のパーツに入っていたら使わない言葉(印刷された絵・写真)。ほかに LOGO_PART_WORDS
# (CHARACTER_FEATURE_WORDS は「口」で コップの「飲み口」まで はじくので、顔まわりだけ)
CARRIER_PART_BLOCK_WORDS = ("絵", "イラスト", "写真", "プリント", "印刷", "いんさつ", "キャラ", "模様", "もよう",
                            "顔", "かお", "耳", "みみ", "ほっぺ", "しっぽ")

# もとの生き物(generic_creature)に入っていたら使わない言葉(人・作品だけの呼び名)
MAX_GENERIC_CREATURE = 10
CREATURE_BLOCK_WORDS = ("人", "男の子", "女の子", "こども", "子供", "子ども", "キャラ", "妖怪", "ようかい",
                        "モンスター", "ロボット", "宇宙人")


# 目印(signature_mark)に入っていたら使わない言葉(部位・持ち物・服の名前。形と色だけで言いかえてもらう)。
# CHARACTER_FEATURE_WORDS と ちがい「模様」は許す(形と色で言いかえた模様は 目印になる)
MAX_SIGNATURE_MARK = 15
SIGNATURE_BLOCK_WORDS = ("顔", "かお", "目", "耳", "みみ", "ほっぺ", "ほお", "口", "くち", "鼻", "ひげ", "しっぽ", "尾",
                         "鈴", "すず", "首輪", "服", "ふく", "帽子", "ぼうし", "リボン", "手袋", "てぶくろ", "くつ", "靴",
                         "マーク", "ロゴ", "文字", "キャラ")
SIGNATURE_ORIGINS = ("head", "face", "back", "arm", "armor", "tail")


def _carrier_part_ok(part: str) -> bool:
    return bool(part) and len(part) <= MAX_OBJECT_PART and not any(
        word in part for word in LOGO_PART_WORDS + CARRIER_PART_BLOCK_WORDS)


def uses_photo(monster: dict[str, Any]) -> bool:
    """写真を画像モデルに渡すか。

    キャラクターに関わらない物は いつも。関わる物は CHARACTER_MODE が photo(既定。2026年12月2日。依頼者が決めた)のとき
    (顔だけ描かせない。prompts.character_face_line)。text のときは 渡さず 言葉だけで描く。
    """
    return monster.get("character", "none") == "none" or character_mode() == "photo"


# 写真から描くキャラの物で、パーツに入っていたら使わない言葉(顔の部位。依頼者の方針:顔だけ取り込まない)
FACE_PART_WORDS = ("顔", "かお", "目", "口", "くち", "鼻", "はな", "ほっぺ", "ほお", "表情", "まゆ", "ひげ")
MAX_LOGO_SHAPE = 15
_ASCII_LETTERS = re.compile(r"[A-Za-zＡ-Ｚａ-ｚ]")

# 形式がまったく読めなかったときに返す内容
DEFAULT_MONSTER: dict[str, Any] = {
    "needs_retake": False,
    "has_person": False,
    "retake_reason": "",
    "object_name": DEFAULT_OBJECT_NAME,
    "object_part": "",
    "object_sub_part": "",
    "logo_shape": "",
    "character": "none",
    "generic_look": "",
    "generic_feature": "",
    "feature_place": "",
    "generic_power": "",
    "generic_creature": "",
    "signature_mark": "",
    "signature_from": "",
    "carrier_object": "",
    "carrier_part": "",
    "carrier_sub_part": "",
    "element": DEFAULT_ELEMENT,
    "monster_name": DEFAULT_MONSTER_NAME,
    "name_candidates": [],
    "description": DEFAULT_DESCRIPTION,
    "description_idea": "",
    "special_move": "",
    "special_move_candidates": [],
    "design_plan": dict(DEFAULT_DESIGN_PLAN),
}


# 説明文を切ってよい区切り(ここで終わっても、ことばの途中にならない)
_DESCRIPTION_BREAKS = (" ", "　", "、", "。", "!", "!", "?", "?")
# 区切りで切ったとき、これより短くなるなら、区切りを使わず文字数で切る(短すぎる説明文にしない)
MIN_CUT_DESCRIPTION = 15


def cut_description(text: str) -> str:
    """説明文を MAX_DESCRIPTION 文字以内にする。

    ことばの途中で終わらないように、MAX_DESCRIPTION 文字までにある最後の区切りで切る。
    ※ 2026年11月2日:それまでは40文字で機械的に切っていたので、
      「…ペンギンかいじゅ」「…ワニモンスタ」のように、ことばの途中で終わる説明文があった。
    """
    if len(text) <= MAX_DESCRIPTION:
        return text
    head = text[:MAX_DESCRIPTION + 1]   # MAX_DESCRIPTION + 1 文字目が区切りなら、ちょうど MAX_DESCRIPTION 文字で切れる
    cut = max(head.rfind(mark) for mark in _DESCRIPTION_BREAKS)
    if cut < MIN_CUT_DESCRIPTION:
        return text[:MAX_DESCRIPTION]
    # 「。」「!」などは残し、空白・「、」は落とす
    end = cut + 1 if head[cut] in "。!!??" else cut
    return text[:end].rstrip(" 　、")


def _as_text(value: Any) -> str:
    """文字列として取り出す。文字列でなければ空文字にする。"""
    return value.strip() if isinstance(value, str) else ""


def validate_monster(
    raw: Any, animal: str = "", with_design_plan: bool = True
) -> tuple[dict[str, Any], list[str]]:
    """AIの返答をチェックして補正する。

    戻り値は (補正後の内容, 補正した項目のメモ) 。
    メモは、何を直したかをPC画面やログで確認するために使う。
    `with_design_plan` が False のとき(短いプロンプト。設計図を作らない)は、design_plan を空にし、既定値も入れない。
    """
    notes: list[str] = []

    # JSON全体の形式が正しくない場合は、すべてデフォルト値にする
    if not isinstance(raw, dict):
        logger.warning("判定の返答が辞書ではありません: %r", type(raw))
        # 深いコピーにする(design_plan をあとで書きかえても、既定値が変わらないように)
        return copy.deepcopy(DEFAULT_MONSTER), ["返答の形式が読めなかったので、すべて既定値にしました"]

    # --- 撮り直しの判定 ---
    needs_retake = raw.get("needs_retake")
    if not isinstance(needs_retake, bool):
        notes.append("needs_retake が true/false ではないので false にしました")
        needs_retake = False

    retake_reason = _as_text(raw.get("retake_reason"))
    if len(retake_reason) > MAX_RETAKE_REASON:
        retake_reason = retake_reason[:MAX_RETAKE_REASON]
        notes.append(f"retake_reason が長いので{MAX_RETAKE_REASON}文字で切りました")
    if needs_retake and not retake_reason:
        retake_reason = DEFAULT_RETAKE_REASON
        notes.append("撮り直しの理由が空だったので、既定の文にしました")
    if not needs_retake and retake_reason:
        # 撮り直しでないのに理由が入っている場合は消す
        retake_reason = ""

    # --- 人が写っているか(true/false でなければ false) ---
    has_person = raw.get("has_person")
    if not isinstance(has_person, bool):
        if has_person is not None:
            notes.append("has_person が true/false ではないので false にしました")
        has_person = False

    # --- 物の名前(空でないこと) ---
    # --- 物のいちばん特徴的なパーツ(短いプロンプトの、すぐ要る判定だけ。長すぎれば使わない) ---
    object_part = _as_text(raw.get("object_part"))
    # ロゴ・マーク・文字のパーツは使わない(2つ目を繰り上げず、パーツ1つ / 物の全体の書き方に落とす)
    for key in ("object_part", "object_sub_part"):
        value = _as_text(raw.get(key))
        if value and _is_logo_part(value):
            notes.append(f"{key}「{value}」はロゴ・文字なので使いません")
            if key == "object_part":
                object_part = ""
    if len(object_part) > MAX_OBJECT_PART:
        notes.append(f"object_part「{object_part}」が長いので使いません(物の全体で描きます)")
        object_part = ""
    # 2番目のパーツ(メインがないとき・メインと同じとき・長すぎるときは使わない)
    object_sub_part = _as_text(raw.get("object_sub_part"))
    if _is_logo_part(object_sub_part):
        object_sub_part = ""
    if object_sub_part and (not object_part or object_sub_part == object_part or len(object_sub_part) > MAX_OBJECT_PART):
        notes.append(f"object_sub_part「{object_sub_part}」は使いません(パーツ1つで描きます)")
        object_sub_part = ""

    object_name = _as_text(raw.get("object_name"))
    if not object_name:
        object_name = DEFAULT_OBJECT_NAME
        notes.append(f"object_name が空なので「{DEFAULT_OBJECT_NAME}」にしました")

    # --- キャラクターの名前(はじく判定だけに使う。monster には残さない。依拠性の対策) ---
    banned = banned_words(raw.get("character_names")) if raw.get("character") not in (None, "none") else []
    if banned:
        if has_banned(object_name, banned):
            object_name = CHARACTER_OBJECT_NAME
            notes.append(f"object_name にキャラクターの名前が入っていたので「{CHARACTER_OBJECT_NAME}」にしました")
        if object_part and has_banned(object_part, banned):
            notes.append("object_part にキャラクターの名前が入っていたので使いません")
            object_part = object_sub_part = ""
        if object_sub_part and has_banned(object_sub_part, banned):
            notes.append("object_sub_part にキャラクターの名前が入っていたので使いません")
            object_sub_part = ""

    # --- 実在のキャラクター(すぐ要る判定だけ。ない返答 = 詳しいプロンプト・古い記録は none) ---
    # 値が3つのどれでもないときは、安全側の unclear(写真を画像モデルに渡さない)にする
    character = raw.get("character")
    if character is None:
        character = "none"
    elif character not in CHARACTER_LEVELS:
        notes.append(f"character「{character}」が読めないので unclear(写真を使わない)にしました")
        character = "unclear"
    generic_look = _as_text(raw.get("generic_look")) if character != "none" else ""
    if character != "none" and character_mode() == "text":
        # パーツ(耳・ほっぺ など)はキャラクターの特徴になりやすいので使わない(色と物の種類だけで描く)
        object_part = object_sub_part = ""
    elif character != "none":
        # 写真から描くときは 顔の部位だけ使わない。1つ目が顔なら 2つ目(顔でなければ)を繰り上げる
        # ※ 2026年12月2日:それまでは 2つ目も捨てていた。アンパンマンの絵で 1つ目が「赤い鼻」→ パーツが空になり、
        #   物の全体の書き方(形と色は残し)に落ちて 服が そのまま貼りついた
        if object_sub_part and any(word in object_sub_part for word in FACE_PART_WORDS):
            notes.append(f"object_sub_part「{object_sub_part}」は顔なので使いません")
            object_sub_part = ""
        if any(word in object_part for word in FACE_PART_WORDS):
            notes.append(f"object_part「{object_part}」は顔なので使いません"
                         + (f"(「{object_sub_part}」を繰り上げます)" if object_sub_part else ""))
            object_part, object_sub_part = object_sub_part, ""
    # 会社・商品のマークの形(画像で 名指しで描かせない。英字(会社名)・長すぎるものは使わない)
    logo_shape = _as_text(raw.get("logo_shape"))
    if logo_shape and (len(logo_shape) > MAX_LOGO_SHAPE or _ASCII_LETTERS.search(logo_shape)):
        notes.append(f"logo_shape「{logo_shape}」は使いません")
        logo_shape = ""
    if len(generic_look) > MAX_GENERIC_LOOK:
        generic_look = generic_look[:MAX_GENERIC_LOOK]
        notes.append(f"generic_look が長いので{MAX_GENERIC_LOOK}文字で切りました")
    # ありふれた形の特徴1つ(キャラらしさになりやすい言葉・長すぎるものは使わない。切ると意味が変わるので切らない)
    generic_feature = _as_text(raw.get("generic_feature")) if character != "none" else ""
    without_place = strip_feature_place_words(generic_feature)
    if without_place != generic_feature:
        notes.append(f"generic_feature「{generic_feature}」から 場所の言葉を取り除きました")
        generic_feature = without_place
    if generic_feature and (len(generic_feature) > MAX_GENERIC_FEATURE
                            or any(word in generic_feature for word in CHARACTER_FEATURE_WORDS)):
        notes.append(f"generic_feature「{generic_feature}」は使いません(色だけで描きます)")
        generic_feature = ""
    # 特徴の場所(背中・頭・腕・胸と肩のどれか。特徴がないときは なし)
    feature_place = raw.get("feature_place") if generic_feature else ""
    if feature_place not in FEATURE_PLACES:
        feature_place = ""

    # 力(一覧のどれか。ないとき・none は空)
    generic_power = _as_text(raw.get("generic_power")) if character != "none" else ""
    if generic_power not in CHARACTER_POWERS:
        if generic_power and generic_power != "none":
            notes.append(f"generic_power「{generic_power}」は一覧に無いので使いません")
        generic_power = ""
    # もとの生き物(短い ふつうの名前だけ。人・作品の呼び名は使わない)
    generic_creature = _as_text(raw.get("generic_creature")) if character != "none" else ""
    if generic_creature and (len(generic_creature) > MAX_GENERIC_CREATURE
                             or any(word in generic_creature for word in CREATURE_BLOCK_WORDS)):
        notes.append(f"generic_creature「{generic_creature}」は使いません")
        generic_creature = ""
    # 台の物(unclear で 絵が印刷されているだけの物。絵が主役の物・キャラそのものの形の物は使わない)
    carrier_object = _as_text(raw.get("carrier_object")) if character == "unclear" else ""
    if carrier_object and (len(carrier_object) > MAX_CARRIER_OBJECT
                           or any(word in carrier_object for word in CARRIER_BLOCK_WORDS)):
        notes.append(f"carrier_object「{carrier_object}」は使いません(色だけで描きます)")
        carrier_object = ""
    carrier_part = _as_text(raw.get("carrier_part")) if carrier_object else ""
    carrier_sub_part = _as_text(raw.get("carrier_sub_part")) if carrier_object else ""
    if carrier_part and not _carrier_part_ok(carrier_part):
        notes.append(f"carrier_part「{carrier_part}」は使いません")
        carrier_part = ""
    if carrier_sub_part and (not carrier_part or carrier_sub_part == carrier_part
                             or not _carrier_part_ok(carrier_sub_part)):
        carrier_sub_part = ""
    # 目印(形と色だけ。台の物があるときは パーツで描くので使わない)
    signature_mark = _as_text(raw.get("signature_mark")) if character != "none" and not carrier_object else ""
    signature_mark = strip_feature_place_words(signature_mark)
    if signature_mark and (len(signature_mark) > MAX_SIGNATURE_MARK or signature_mark == generic_feature
                           or any(word in signature_mark for word in SIGNATURE_BLOCK_WORDS)):
        notes.append(f"signature_mark「{signature_mark}」は使いません")
        signature_mark = ""
    signature_from = raw.get("signature_from") if signature_mark else ""
    if signature_mark and signature_from not in SIGNATURE_ORIGINS:
        signature_from = "none"

    # --- タイプ(9種類のどれか) ---
    element = _as_text(raw.get("element"))
    if element not in ELEMENTS:
        notes.append(
            f"element「{element or '(空)'}」は9種類に無いので「{DEFAULT_ELEMENT}」にしました"
        )
        element = DEFAULT_ELEMENT

    # --- モンスター名(候補をチェックし、合格したものからランダムに1つ) ---
    # キャラの物(台の物がないとき)は 物の種類の音を 名前に使わせない(2026年12月4日。prompts.character_name_materials)
    kind_words = kind_sound_words(object_name) if character != "none" and not carrier_object else []
    monster_name, name_candidates, name_notes = choose_monster_name(
        raw.get("name_candidates"), raw.get("monster_name"), animal, object_name, banned, kind_words
    )
    notes.extend(name_notes)

    # --- 説明文(MAX_DESCRIPTION 文字以内) ---
    description = _as_text(raw.get("description"))
    if description and banned and has_banned(description, banned):
        description = DEFAULT_DESCRIPTION
        notes.append("description にキャラクターの名前が入っていたので既定の文にしました")
    if not description:
        description = DEFAULT_DESCRIPTION
        notes.append("description が空なので既定の文にしました")
    elif len(description) > MAX_DESCRIPTION:
        description = cut_description(description)
        notes.append(f"description が長いので、{MAX_DESCRIPTION}文字までの区切りで切りました")
    # 説明文の前に考えた 技の案(2026年12月8日。カードには出さず、調整のために result.json に残すだけ)。
    # キャラの名前は 記録にも残さない決まりなので、入っていたら捨てる
    description_idea = _as_text(raw.get("description_idea"))[:MAX_DESCRIPTION_IDEA]
    if description_idea and banned and has_banned(description_idea, banned):
        description_idea = ""

    # --- 必殺技の名前(合格した1つ目。なければ空で、バトルが いつもの名前にする) ---
    special_move, special_move_candidates, move_notes = choose_special_move(
        raw.get("special_move_candidates"), object_name, banned
    )
    notes.extend(move_notes)

    # --- 融合デザイン(文の項目。空や長すぎるときは既定値・切り詰め) ---
    raw_plan = raw.get("design_plan") if with_design_plan else {}
    if not isinstance(raw_plan, dict):
        if raw_plan is not None:
            notes.append("design_plan の形式が読めないので既定値にしました")
        raw_plan = {}
    design_plan: dict[str, str] = {}
    for key, default_value in (DEFAULT_DESIGN_PLAN if with_design_plan else {}).items():
        value = _as_text(raw_plan.get(key))
        if not value:
            value = default_value
            notes.append(f"design_plan.{key} が空なので既定値にしました")
        elif len(value) > MAX_DESIGN_FIELD:
            value = value[:MAX_DESIGN_FIELD]
            notes.append(f"design_plan.{key} が長いので{MAX_DESIGN_FIELD}文字で切りました")
        design_plan[key] = value

    monster = {
        "needs_retake": needs_retake,
        "has_person": has_person,
        "retake_reason": retake_reason,
        "object_name": object_name,
        "object_part": object_part,
        "object_sub_part": object_sub_part,
        "logo_shape": logo_shape,
        "character": character,
        "generic_look": generic_look,
        "generic_feature": generic_feature,
        "feature_place": feature_place,
        "generic_power": generic_power,
        "generic_creature": generic_creature,
        "signature_mark": signature_mark,
        "signature_from": signature_from,
        "carrier_object": carrier_object,
        "carrier_part": carrier_part,
        "carrier_sub_part": carrier_sub_part,
        "element": element,
        "monster_name": monster_name,
        "name_candidates": name_candidates,
        "description": description,
        "description_idea": description_idea,
        "special_move": special_move,
        "special_move_candidates": special_move_candidates,
        "design_plan": design_plan,
    }

    if notes:
        logger.info("判定の返答を補正しました: %s", " / ".join(notes))

    return monster, notes
