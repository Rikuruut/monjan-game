"""体験版(ポートフォリオのサイト用)を demo/dist/ に組み立てる。API もサーバーも使わない。

  generator\\.venv\\Scripts\\python.exe demo\\build.py            組み立てる
  generator\\.venv\\Scripts\\python.exe demo\\build.py --serve    組み立てて http://127.0.0.1:8123/monjan-demo/ で配る
  (--serve に --lan を足すと、同じ Wi-Fi の スマホからも 開ける)

展示版のファイル(generator/static/)は読むだけで変えない。体験版で使うものだけを写し、
  ・/static/… を 相対の場所に直す(GitHub Pages は /<リポジトリ名>/ の下で配るため)
  ・体験版で変える言葉・外す部品を 置きかえる(下の swap。展示版が変わって見つからなければ 止まって知らせる)
  ・ひらがなの文を 漢字の文に かえる(kanji.json の表。遊ぶのは 子供に かぎらないため)
バトル(dist/battle/)は 展示版の battle/src/ を demo/battle/ の設定で ビルドし(Node と battle/node_modules が要る)、
使う絵・曲だけを写す。generator/static/battle/ には書き出さない。
仕様は design/portfolio-demo.md
"""
import hashlib
import io
import json
import posixpath
import re
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
STATIC = ROOT / "generator" / "static"
DEMO = ROOT / "demo"
DIST = DEMO / "dist"

SCRIPTS_OUT = ["common/operations", "common/pad-repeat", "common/dev-menu/catalog", "common/dev-menu/navigation",
               "common/dev-menu/services", "common/dev-menu/shell", "common/dev", "common/staff-menu/staff",
               "common/staff-host", "common/boot"]
# 使わない曲と 学校のロゴは 入れない。効果音ラボの音と じゃんけんの声は、そのままのファイルでは置かない(下の sound_pack で まとめる)
NEVER = re.compile(r"static/(sfx/|sounds/fusion\d)|jankenpon|miyajyo")

# バトルで使う絵と曲(battle/public/ の中)。攻撃は (タイプ, 攻撃の型):たまご3つ・サメラソル・ブロロオンの順。
# eggs.js や monsters.ts で タイプ・型・相手を変えたら ここも変える(足りない絵は 確認のときに 404 になる)
FIGHTERS = [("water", "sweep"), ("wind", "dive"), ("nature", "bite"), ("water", "bite"), ("fire", "tackle")]
BATTLE_FILES = [
    "backgrounds/card-table-battle.png", "backgrounds/fantasy-meadow-battle.png", "backgrounds/fantasy-title-soft.webp",
    "assets/card-mark.png", "assets/monjan-title-logo.png", "assets/monjan_attack_crossed_swords.png",
    "assets/guide/mascot.webp", "assets/guide/mascot-talk.webp", "assets/packs/pack-mascot.webp",
    *(f"assets/janken/janken_{hand}_256.png" for hand in ("gu", "choki", "pa")),
    "monsters/cpu_shark_umbrella.png", "monsters/boss_lion_car.png",
    *(f"audio/{song}-bgm.mp3" for song in ("tutorial", "battle", "boss", "win", "lose", "result")),
    *(f"assets/fx/finisher/{name}.webp" for name in ("water-wave", "water-splash-6", "wind-tornado", "nature-bloom")),
    *sorted({f"assets/fx/{element}-{part}.webp" for element, _ in FIGHTERS for part in ("projectile", "impact")}),
    *sorted({f"assets/fx/impact-a/{element}-field.webp" for element, _ in FIGHTERS}),
    *(f"assets/fx/impact-a/{style}-{element}.webp" for element, style in FIGHTERS),
    *(f"assets/fx/style/{part}-{element}.webp" for element, style in FIGHTERS
      for part in (("bite-top", "bite-bottom") if style == "bite" else (style,))),
]

ARROW = '<path class="glyph-line" d="M74 50H28M46 30L26 50l20 20"/>'
KEY_GLYPHS = {
    "left": ARROW,
    "right": f'<g transform="matrix(-1 0 0 1 100 0)">{ARROW}</g>',
    "center": '<text class="glyph-text" x="50" y="42" text-anchor="middle" font-size="31">Enter</text>'
              '<path class="glyph-line" style="stroke-width:7" d="M72 54v16H30M42 58L29 70l13 12"/>',
}


def swap(text, old, new, count=1):
    found = text.count(old)
    if found != count:
        sys.exit(f"展示版のファイルが変わったようです。{count}か所のはずが {found}か所: {old[:80]}")
    return text.replace(old, new)


KANJI = json.loads((DEMO / "kanji.json").read_text(encoding="utf-8"))["static"]


def kanji(rel, text):
    """kanji.json の表を 1回で当てる(長い文から。かえたあとの字には もう当てない)"""
    words = dict(KANJI.get(rel, []))
    if not words:
        return text
    left = set(words)

    def change(found):
        left.discard(found[0])
        return words[found[0]]

    text = re.sub("|".join(re.escape(word) for word in sorted(words, key=len, reverse=True)), change, text)
    if left:
        sys.exit(f"展示版の文が変わったようです。kanji.json の {rel} を 直してください: {sorted(left)}")
    return text


# 公開する場所。リンクを貼ったときの 紹介の画像は、http から始まる場所でないと 出ない
SITE = "https://rikuruut.github.io/monjan-demo/"
ABOUT = "動物と身の回りの物を合体させて、モンスターを誕生させるゲームの体験版。"
SHARE = f"""<meta name="description" content="{ABOUT}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="モンじゃん!">
  <meta property="og:title" content="モンじゃん! 体験版 — 何が生まれる？">
  <meta property="og:description" content="{ABOUT}">
  <meta property="og:url" content="{SITE}">
  <meta property="og:image" content="{SITE}assets/share.jpg">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="「?」の付いた たまごが 3つ並んだ、体験版の紹介画像">
  <meta name="twitter:card" content="summary_large_image">"""


def page():
    html = (STATIC / "themes/fusion/index.html").read_text(encoding="utf-8")
    html = re.sub(r"<!--.*?-->\s*", "", html, flags=re.S)
    html = swap(html, "<title>モンじゃん! たんじょうのもり</title>", "<title>モンじゃん! 体験版</title>")
    html = swap(html, "<small>たんじょうのもり</small>", "<small>体験版</small>")
    html = swap(html, 'aria-label="たんじょうのもり"', 'aria-label="誕生の森"')
    html = swap(html, '<link rel="preload" as="image" href="/static/battle/backgrounds/fantasy-title-soft.webp">', "")   # demo.js が選んだときに読む
    for name in SCRIPTS_OUT:
        html = swap(html, f'<script src="/static/{name}.js"></script>', "")
    html = swap(html, "いまの だんかい", "今の段階")
    for old, new in (("とる", "選ぶ"), ("あわせる", "合わせる"), ("がったい", "合体"), ("たんじょう", "誕生")):
        html = swap(html, f'<span class="lamp"></span>{old}</li>', f'<span class="lamp"></span>{new}</li>')
    html = swap(html, "スマホで しゃしんを とってね</h2>", "何が生まれる？</h2>")
    # その場で AI が作っているように見せない(絵は前もって作ってある)
    html = swap(html, "なまえを かんがえているよ", "2つを合わせているよ")
    html = swap(html, "え を かいているよ", "育っているよ")
    # スマホ・タブレットのブラウザが 縮める前の舞台(1920px)に合わせて 画面を広げ、左右が切れるのを防ぐ
    html = swap(html, 'content="width=device-width, initial-scale=1.0"', 'content="width=device-width, initial-scale=1, minimum-scale=1"')
    # スマホは 短い版へ(重い絵を 読みはじめる前に。反対の条件は phone.html)
    html = swap(html, '<meta charset="UTF-8">', '<meta charset="UTF-8">\n  <script>if (Math.min(screen.width, screen.height) < 600) location.replace("phone.html" + location.search);</script>')
    html = swap(html, "</title>", '</title>\n  <link rel="icon" type="image/png" sizes="32x32" href="assets/icon-32.png">\n  <link rel="icon" type="image/png" sizes="192x192" href="assets/icon-192.png">\n  <link rel="apple-touch-icon" href="assets/icon-180.png">')
    html = swap(html, "れんだの おてほん", "連打のお手本")
    html = swap(html, "ひかった ボタン</span>を れんだして", "光ったキー</span>を連打して")
    html = swap(html, "パワー</span>を おくろう！", "パワー</span>を送ろう！")
    for pos, glyph in KEY_GLYPHS.items():
        html, n = re.subn(rf'(<symbol id="knob-glyph-{pos}"[^>]*>).*?(</symbol>)', rf"\g<1>{glyph}\g<2>", html, flags=re.S)
        assert n == 1, pos
    select = from_show((DEMO / "src/select.html").read_text(encoding="utf-8"))
    html = swap(html, '<footer class="deck">', re.sub(r"<!--.*?-->\s*", "", select, flags=re.S) + '<footer class="deck">')
    html = swap(html, "</head>", SHARE + '\n<link rel="stylesheet" href="keys.css">\n<link rel="stylesheet" href="title.css">\n<link rel="stylesheet" href="demo.css">\n<link rel="stylesheet" href="intro.css">\n</head>')
    howler = '<script src="/static/common/sound.js"></script>'
    html = swap(html, howler, f'<script src="sounds.js" data-pack="site"></script>\n{howler}')
    core = '<script src="/static/common/core.js"></script>'
    return swap(html, core, f'<script src="site.js"></script>\n<script src="eggs.js"></script>\n<script src="fonts.js"></script>\n<script src="title.js"></script>\n<script src="intro.js"></script>\n{core}\n<script src="demo.js"></script>\n<script src="mute.js"></script>')


def phone_fonts(text):
    """スマホの版で使う字の 字体だけ(元の CSS は 350KB あり、読み終わるまで 画面が出ない)"""
    css = (STATIC / "vendor/fonts/phone.css").read_text(encoding="utf-8")
    used = {ord(c) for c in text}

    def needed(face):
        ranges = re.findall(r"U\+([0-9a-f]+)(?:-([0-9a-f]+))?", face.split("unicode-range:")[1])
        return any(int(low, 16) <= c <= int(high or low, 16) for low, high in ranges for c in used)

    return "\n".join(face for face in re.findall(r"@font-face\s*\{.*?\}", css, re.S) if needed(face))


def letters(text):
    """プログラムの "…"・'…'・`…` の中に書いてある字(1つずつ)。fonts.js が 字体を先に読むのに使う"""
    inside = "".join("".join(found) for found in re.findall(r'"([^"\n]*)"|\'([^\'\n]*)\'|`([^`]*)`', re.sub(r"^\s*//.*$|\s// .*$", "", text, flags=re.M)))
    return "".join(sorted(set(re.findall(r"[!-~、-ヿ一-鿿！-～★×＋…→←◀▶⚠]", inside)) - set("\"\\")))


def mp3_head(data, seconds):
    """MP3 の はじめの seconds 秒ぶんだけ(音は 作り直さず、区切りで切る)"""
    rates = (0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320)
    at = 10 + sum(byte << 7 * (3 - i) for i, byte in enumerate(data[6:10])) if data[:3] == b"ID3" else 0
    start, played, frames = at, 0.0, 0
    while played < seconds and at + 4 <= len(data):
        if data[at] != 0xFF or data[at + 1] & 0xFE != 0xFA:
            sys.exit("効果音の MP3 が 思っていた形(MPEG1 Layer3)では ありません")
        rate = (44100, 48000, 32000)[data[at + 2] >> 2 & 3]
        at += 144000 * rates[data[at + 2] >> 4] // rate + (data[at + 2] >> 1 & 1)
        played, frames = played + 1152 / rate, frames + 1
    head = bytearray(data[start:at])
    info = head.find(b"Info", 0, 200)
    if info >= 0:   # 頭に書いてある 全体の長さも 合わせる
        head[info + 8:info + 16] = (frames - 1).to_bytes(4, "big") + len(head).to_bytes(4, "big")
    return bytes(head)


# 合体の画面で使う長さ(秒)。突風は 2.5秒まで(少し速く鳴らす)・雨と風は 合体が いちばん長いときまで
SITE_CUTS = {"wind2.mp3": 3.3, "thunderstorm1.mp3": 27, "decision10.mp3": 1.4}
FUSION_SONG = "fusion1.mp3"   # 合体中の曲。ElevenLabs の 無料プランで作ったもの(音だけのファイルで 出すのは 禁止なので まとめに入れる)
PHONE_SKIP = {"decision15.mp3", "limit_break.wav", "thunderstorm1.mp3"}   # スマホの版に その場面はない
# 体験版に出てこない ボス(オオカミ・ハチ)と タイプ(光・雷・闇・土)の音
BATTLE_SKIP = {"boss-howl.mp3", "boss-jet.mp3", "magic-attack-holy1.mp3", "magic-electron2.mp3", "magic-gravity1.mp3", "blow4.mp3"}


def sound_lists():
    """画面ごとの {音の名前: 使う長さ(秒)か None}。展示版のプログラムに書いてある音から 集める"""
    site = re.findall(r'lab: "/static/sfx/([^"]+)"', (STATIC / "common/sound.js").read_text(encoding="utf-8")) + ["decision10.mp3", FUSION_SONG]   # 「スタート！」(展示版では バトルの側の音)と 合体中の曲
    battle = {}
    for name, rest in re.findall(r"\{ file: '([^']+)'([^}]*)\}", (ROOT / "battle/src/audio/gameAudio.ts").read_text(encoding="utf-8")):
        value = {key: float(number) for key, number in re.findall(r"(\w+): ([\d.]+)", rest)}
        battle.setdefault(name, []).append(value["maxSec"] + value.get("offsetSec", 0) + 0.2 if "maxSec" in value else None)
    for known, found in ((SITE_CUTS.keys() | PHONE_SKIP, set(site)), (BATTLE_SKIP, set(battle))):
        if not found or known - found:
            sys.exit(f"展示版の音が変わったようです。build.py の一覧を 直してください: {sorted(known - found)}")
    return {
        "site": {name: SITE_CUTS.get(name) for name in site},
        "phone": {name: SITE_CUTS.get(name) for name in site if name not in PHONE_SKIP},
        "battle": {name: None if None in ends else max(ends) for name, ends in battle.items() if name not in BATTLE_SKIP},
    }


def sound_pack(names, voice=False):
    """録音の音を 1つのファイルに まとめる(sounds.js が ほどく)。
    効果音ラボは「できる範囲で 音のファイルを隠す」ことを求めているので、中身も 1バイトずつ ずらして MP3・WAV のままでは 取り出せなくする"""
    parts = [("voice", (ROOT / "battle/public/audio/jankenpon_01.wav").read_bytes())] if voice else []
    for name, seconds in names.items():
        source = STATIC / ("sounds" if name == FUSION_SONG else "sfx") / name
        if not source.is_file():
            sys.exit(f"効果音がありません: {source.relative_to(ROOT).as_posix()}(Git に入っていないので、音のある PC で 組み立ててください)")
        data = source.read_bytes()
        parts.append((name, mp3_head(data, seconds) if seconds and source.suffix == ".mp3" else data))
    index = json.dumps([[name, len(data)] for name, data in parts]).encode()
    plain = len(index).to_bytes(4, "little") + index + b"".join(data for _, data in parts)
    key = bytes((i * 31 + 165) & 255 for i in range(256))
    return (int.from_bytes(plain, "little") ^ int.from_bytes((key * (len(plain) // 256 + 1))[:len(plain)], "little")).to_bytes(len(plain), "little")


def patched(rel, text):
    text = kanji(rel, text)
    if rel == "common/sound.js":
        # 録音の音は まとめ(sounds.js)から。読み終わるまで待ち、読めなければ 展示版と同じ しくみで 仮の音に かわる
        text = re.sub(r'lab: "/static/sfx/([^"]+)"', r'lab: "\1"', text)
        text = swap(text, "new Howl({ src: [conf.lab], ...options,", "new Howl({ ...window.monjanSounds.howl(conf.lab), ...options,")
        text = swap(text, "for (const [name, conf] of Object.entries(SOUNDS)) {",
                    """Object.entries(SOUNDS).forEach(async ([name, conf]) => {
      // まとめが 届くまでに押しても 無音に ならないように(ボタンの音だけ。5KB)
      if (name === "start" || name === "press" || name === "tick") howls[name] = new Howl({ src: [conf.src], volume: conf.volume });
      if (conf.lab && !(await window.monjanSounds.needs(conf.lab))) return;""")
        text = swap(text, "usingLab[name] = loaded.lab;\n    }", "usingLab[name] = loaded.lab;\n    });")
        # タイトルの「スタート！」の音。展示版の gameAudio.ts の start と 同じ大きさ(0.143 × 全体の 3.78)・長さ(1.2秒。終わりの 0.25秒で 消える)
        text = swap(text, "  const SOUNDS = {\n", """  const SOUNDS = {
    start: { src: "/static/sounds/press.wav", volume: 0.357, lab: "decision10.mp3", labVolume: 0.541, maxMs: 1200, fadeMs: 250 },\n""")
        text = swap(text, "      if (maxMs) {\n", "      if (maxMs) {\n        const fadeMs = SOUNDS[name].fadeMs ?? LAB_FADE_MS;\n")
        text = swap(text, "h.fade(h.volume(id), 0, LAB_FADE_MS, id), Math.max(0, maxMs - LAB_FADE_MS))", "h.fade(h.volume(id), 0, fadeMs, id), Math.max(0, maxMs - fadeMs))")
        # 合体の画面の曲は、たまごを選んでから(それまでは タイトルの曲。title.js が 切りかえる)
        text = swap(text, "loop: true, html5: true, autoplay: true });", "loop: true, html5: true, preload: false });")
        text = swap(text, "  window.sfx = {\n", """  // iPhone・iPad は 曲の音量を 変えられない。小さくする代わりに 止めないと、合体中に 2曲が 重なる
  const volumeFixed = (() => { const probe = new Audio(); probe.volume = 0.5; return probe.volume !== 0.5; })();
  let bgmOn = false;

  window.sfx = {
    loadBgm() { if (bgm && bgm.state() === "unloaded") bgm.load(); },
    bgm(on) {
      if (!bgm || on === bgmOn) return;
      bgmOn = on;
      if (!on) { bgm.stop(); return; }
      this.loadBgm();
      bgm.volume(bgmVol(BGM.volume));
      bgm.play();
    },\n""")
        text = swap(text, "    fadeTo(bgm, bgmVol(fusionHowl ? BGM_DUCK_VOLUME : BGM.volume));\n",
                    "    fadeTo(bgm, bgmVol(fusionHowl ? BGM_DUCK_VOLUME : BGM.volume));\n    if (volumeFixed) bgm.mute(!!fusionHowl);\n")
        # 前の体験版が「合体中の曲なし」を ブラウザに残しているので、読まない
        text = swap(text, "let fusionNumber = readFusionNumber();", "let fusionNumber = DEFAULT_FUSION_BGM;")
        for n in (1, 2, 3):
            text = swap(text, f'{n}: "/static/sounds/fusion{n}.mp3"', f'{n}: "{FUSION_SONG if n == 1 else ""}"')
        text = swap(text, "if (!bgm || !src) return;", "if (!bgm || !window.monjanSounds.has(src)) return;")
        text = swap(text, "new Howl({ src: [src], volume: 0, loop: true, html5: true })", "new Howl({ ...window.monjanSounds.howl(src), volume: 0, loop: true, html5: true })")
        # 消音を 画面のボタンで 切りかえられるように(展示版は ページを開いたときだけ読む)
        text = swap(text, "const userMuted = ", "let userMuted = ")
        text = swap(text, "userMuted() { return userMuted; },",
                    "userMuted() { return userMuted; },\n    setUserMuted(on) { userMuted = on; if (window.Howler) Howler.mute(on); },")
    if rel == "common/curtain.js":
        text = swap(text, 'location.pathname.startsWith("/battle/")', 'location.pathname.includes("/battle/")')
    return text


def from_show(text):
    """印に、展示版の部品や 共通の部品を 入れる(同じ形を 二重に書かない)。@intro モンモンの説明(パソコンと スマホで 共通)・
    @vortex うずの線・@show 天気の模様とオーラの動き・@card 印刷カード(card.css の mm は カードの幅に合わせた --mm に)"""
    def take(name, *patterns, folder="themes/fusion"):
        source = (STATIC / folder / name).read_text(encoding="utf-8")
        found = [re.search(pattern, source, re.S) for pattern in patterns]
        if None in found:
            sys.exit(f"展示版のファイルが変わったようです。{name} に ありません: {patterns[found.index(None)]}")
        return [m[1] for m in found]

    text = text.replace("<!--@share-->", SHARE).replace("<!--@intro-->", (DEMO / "src/intro.html").read_text(encoding="utf-8"))
    if "<!--@vortex-->" in text:
        text = text.replace("<!--@vortex-->", "".join(take("index.html", *(rf'(<svg class="arms arms-{n}".*?</svg>)' for n in "ab"))))
    if "/*@show*/" in text:
        places = {f'[data-type="{key}"] .wx-{n}': rf'\.rain-{n}' if key == "water" else rf'\.stage\[data-egg-type="{key}"\] \.wx-{n}'
                  for key in ("water", "wind", "nature") for n in "ab"}
        images = take("style.css", *(place + r' \{\s*background-image: (url\("[^"]+"\))' for place in places.values()))
        moves = take("evolution/view.css", *(rf"(@keyframes egg-{n} \{{(?:[^{{}}]|\{{[^{{}}]*\}})*\}})"
                                             for n in ("float", "breathe", "tide", "fountain", "sprout", "gust")))
        text = text.replace("/*@show*/", "\n".join([*(f"{to} {{ background-image: {image}; }}" for to, image in zip(places, images)), *moves]))
    if "<!--@card-->" in text:
        card, = take("card.html", r'(<article id="card" class="card".*?</article>)', folder="card")
        card = swap(card, '<h1 id="card-name" class="card-name"></h1>', '<h2 id="card-name" class="card-name"></h2>')
        text = text.replace("<!--@card-->", swap(card, "/static/card/logo.png", "assets/phone/card-logo.webp"))
    if "/*@card*/" in text:
        colors, body, shine = take("card.css", r":root \{(.*?)\n\}", r"(\.card\[data-element=.*?)/\* -+ 裏面",
                                   r"/\* -+ キラキラ[^\n]*\*/(.*?)/\* はがきを 画面で見るとき", folder="card")
        css = re.sub(r"(-?[\d.]+)mm\b", r"calc(var(--mm) * \1)", f".card {{{colors}\n}}\n{body}{shine}")
        text = text.replace("/*@card*/", re.sub(r"/\*.*?\*/\s*", "", css, flags=re.S))
    return text


def relocate(text, rel):
    """/static/x を、CSS は そのファイルから、ほかは ページから見た場所にする"""
    if rel.endswith(".css") and "/" in rel:
        return text.replace("/static/", "../" * rel.count("/"))
    return text.replace("/static/", "static/")


def licenses():
    """使っている部品・字体の ライセンス文と、音・写真の出どころを 1つのファイルに(もとの文は 展示版と battle/node_modules/ と demo/licenses/ にある)"""
    vendor, modules = STATIC / "vendor", ROOT / "battle/node_modules"
    gsap = "Copyright GreenSock. All rights reserved.\nStandard 'no charge' license: https://gsap.com/standard-license"
    parts = [
        ("字体 Dela Gothic One", DEMO / "licenses/DelaGothicOne-OFL.txt"),
        ("字体 M PLUS Rounded 1c", DEMO / "licenses/MPLUSRounded1c-OFL.txt"),
        ("howler.js", vendor / "howler/LICENSE.md"),
        ("tsParticles", vendor / "tsparticles/LICENSE"),
        ("React", modules / "react/LICENSE"),
        ("React DOM", modules / "react-dom/LICENSE"),
        ("Scheduler", modules / "scheduler/LICENSE"),
        ("canvas-confetti", modules / "canvas-confetti/LICENSE"),
        ("GSAP / @gsap/react", gsap),
        ("じゃんけんの声", "あみたろの声素材工房\nhttps://amitaro.net/\n利用規約: https://amitaro.net/voice/voice_rule/\n\n"
         "この声を ほかで使うときは、上の利用規約を読み、サイトから ダウンロードしてください。"),
        ("効果音", "効果音ラボ https://soundeffect-lab.info/(一部は 切りつめ・重ね合わせの加工あり)\n"
         "Kenney Casino Audio (CC0) https://kenney.nl/assets/casino-audio\n\n"
         "ゲームに組みこんで使っています。音だけを 取り出して 配ることは できません(Kenney を のぞく)。"),
        ("合体中の曲", "ElevenLabs https://elevenlabs.io/(elevenlabs.io)\n\nゲームに組みこんで使っています。音だけを 取り出して 配ることは できません。"),
        ("くしの写真", "Nataliya Vaitkevich / Pexels\nhttps://www.pexels.com/photo/black-comb-on-white-surface-8468152/"),
    ]
    line = "=" * 72
    return "モンじゃん! 体験版で使っている 部品・字体・音・写真\n\n" + "\n".join(
        f"{line}\n{name}\n{line}\n\n{(text if isinstance(text, str) else text.read_text(encoding='utf-8')).strip()}\n" for name, text in parts)


def build_battle(folder):
    """バトルの画面を folder にビルドする"""
    done = subprocess.run(["node", str(DEMO / "battle/build.mjs"), folder], cwd=ROOT, capture_output=True, text=True, encoding="utf-8")
    if done.returncode:
        sys.exit(f"バトルのビルドに失敗しました\n{done.stdout}{done.stderr}")


def webp(source):
    """PNG を 見た目の変わらない範囲で 軽い WebP に"""
    out = io.BytesIO()
    Image.open(source).save(out, "WEBP", quality=88, method=4)
    return out.getvalue()


def icon(size):
    """タブと ホーム画面のアイコン。元は 展示版の「モンじゃん！.exe」と同じ絵(tools/launcher/build.ps1)"""
    art = Image.open(ROOT / "design/windows-icon/a3.png").convert("RGBA").resize((size, size), Image.LANCZOS)
    if size == 180:   # iPhone の ホーム画面。すきとおった角は 黒くなるので、ふちの金で うめる
        back = Image.new("RGBA", art.size, "#e8a417")
        back.alpha_composite(art)
        art = back.convert("RGB")
    out = io.BytesIO()
    art.save(out, "PNG", optimize=True)
    return out.getvalue()


def main():
    done, written, pages = set(), set(), {}

    def emit(rel, data):
        """dist/ に書く。同じ中身なら触らない(作り直しを速く・配っている最中でも 消えないように)"""
        if rel.endswith(".html"):
            pages[rel] = data   # ページは ほかのファイルが そろってから、最後に書く(stamped)
            return
        write(rel, data)

    def write(rel, data):
        if isinstance(data, str):
            data = data.encode("utf-8")
        target = DIST / rel
        written.add(target)
        if target.is_file() and target.read_bytes() == data:
            return
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)

    def bring(rel):
        """static/ の1つを写し、その中で使っている /static/… も たどって写す"""
        if rel in done:
            return
        done.add(rel)
        source = STATIC / rel
        if not source.is_file():
            sys.exit(f"ファイルがありません: generator/static/{rel}")
        if source.suffix in (".css", ".js"):
            text = patched(rel, source.read_text(encoding="utf-8"))
            follow(text)
            emit(f"static/{rel}", relocate(text, rel))
        else:
            emit(f"static/{rel}", source.read_bytes())

    def follow(text):
        code = re.sub(r"^\s*(//|/\*|\*).*$", "", text, flags=re.M)   # 説明の行に書いてある名前は 使っていない
        for rel in re.findall(r"/static/([\w./-]+\.(?:css|js|webp|png|jpg|mp3|wav|woff2|svg))\b", code):
            bring(rel)

    html = page()
    follow(html)
    emit("index.html", relocate(html, "index.html"))
    fonts = phone_fonts("".join(from_show((DEMO / "src" / name).read_text(encoding="utf-8")) for name in ("phone.html", "phone.js", "intro.js", "mute.js", "eggs.js")))
    follow(fonts)
    emit("phone-fonts.css", relocate(fonts, "phone-fonts.css"))
    for name in ("eggs.js", "site.js", "mute.js", "demo.js", "title.js", "intro.js", "keys.css", "title.css", "demo.css", "intro.css", "phone.html", "phone.js", "phone.css"):
        text = from_show((DEMO / "src" / name).read_text(encoding="utf-8"))
        if name.endswith(".html"):
            text = re.sub(r"<!--.*?-->\s*", "", text, flags=re.S)
        follow(text)
        emit(name, relocate(text, name))
    emit("licenses.txt", licenses())
    emit("README.md", (DEMO / "public/README.md").read_text(encoding="utf-8"))
    emit(".nojekyll", "")   # GitHub Pages に ファイルを そのまま配ってもらう
    for source in [p for p in (DEMO / "assets").rglob("*") if p.is_file()]:
        emit(source.relative_to(DEMO).as_posix(), source.read_bytes())
    for size in (32, 180, 192):
        emit(f"assets/icon-{size}.png", icon(size))

    # 名前を その場で組み立てて読む絵(卵の進化)。たまご3つの タイプの分だけ
    for key in ("fire", "water", "nature", "light", "thunder", "dark", "wind", "earth", "neutral"):
        bring(f"themes/fusion/eggs/{key}.webp")
    bring("themes/fusion/evolution/stardust.webp")
    for key in ("water", "wind", "nature"):
        bring(f"themes/fusion/evolution/{key}-growth.webp")
        bring(f"themes/fusion/evolution/{key}-awakened.webp")
        bring(f"themes/fusion/aura/{key}.webp")

    battle_words = ""
    with tempfile.TemporaryDirectory() as folder:
        build_battle(folder)
        for source in [p for p in Path(folder).rglob("*") if p.is_file()]:
            text = source.read_text(encoding="utf-8")
            if source.suffix == ".css":
                text = re.sub(r"(url\(\.\./[^)]+)\.png\)", r"\1.webp)", text)
                text = re.sub(r"font-weight:\s*900", "font-weight:800", text)   # 数か所だけの太さ。字体を もう1組 読まずに すむように
            follow(text.replace("../static/", "/static/"))
            if source.suffix == ".js":
                battle_words += text
            emit("battle/" + source.relative_to(folder).as_posix(), text)
    read = {name: (DEMO / "src" / name).read_text(encoding="utf-8") for name in ("eggs.js", "demo.js", "phone.js", "intro.js", "fonts.js")}
    changed = "\n".join(f'"{new}"' for pairs in KANJI.values() for _, new in pairs)
    sets = {"site": read["eggs.js"] + read["demo.js"] + read["intro.js"] + changed, "phone": read["eggs.js"] + read["phone.js"] + read["intro.js"], "battle": battle_words}
    emit("fonts.js", swap(read["fonts.js"], "/*@letters*/", ", ".join(f"{page}: {json.dumps(letters(text), ensure_ascii=False)}" for page, text in sets.items())))

    marks = {}
    for name, sounds in sound_lists().items():
        data = sound_pack(sounds, voice=name == "battle")
        marks[name] = hashlib.sha256(data).hexdigest()[:8]
        emit(f"assets/sound/{name}.bin", data)
    emit("sounds.js", swap((DEMO / "src/sounds.js").read_text(encoding="utf-8"), "/*@packs*/", ", ".join(f'{name}: "{mark}"' for name, mark in marks.items())))

    for rel in BATTLE_FILES:
        source = ROOT / "battle/public" / rel
        target = "battle/" + re.sub(r"\.png$", ".webp", rel)
        out = DIST / target
        if out.is_file() and out.stat().st_mtime >= source.stat().st_mtime:
            written.add(out)
        else:
            emit(target, webp(source) if source.suffix == ".png" else source.read_bytes())

    def stamped(rel, html):
        """CSS と JS の名前の後ろに 中身の印(?v=…)を付ける。
        ブラウザは 前に読んだファイルを 10分 使いつづける(GitHub Pages の決まり)ので、印がないと 直したあとに 前の版と まざって くずれる"""
        def mark(found):
            data = (DIST / posixpath.normpath(posixpath.join(posixpath.dirname(rel), found[2]))).read_bytes()
            return f'{found[1]}="{found[2]}?v={hashlib.sha256(data).hexdigest()[:8]}"'
        return re.sub(r'\b(href|src)="([^":?]+\.(?:css|js))"', mark, html)

    for rel, html in pages.items():
        write(rel, stamped(rel, html if isinstance(html, str) else html.decode("utf-8")))

    for old in [p for p in DIST.rglob("*") if p.is_file() and p not in written]:
        old.unlink()   # 前に作って、もう使わないもの(dist/ は このスクリプトだけが書く)
    files = sorted(written)
    for p in files:
        rel = p.relative_to(DIST).as_posix()
        if NEVER.search(rel):
            sys.exit(f"公開しないファイルが まざりました: {rel}")
        if p.suffix not in (".html", ".css", ".js"):
            continue
        text = p.read_text(encoding="utf-8")
        if p.suffix == ".html" and re.search(r'\b(?:href|src)="[^"?:]+\.(?:css|js)"', text):
            sys.exit(f"印(?v=)の付いていない 読みこみがあります: {rel}")
        if '"/static/' in text:
            sys.exit(f"/static/ が残っています: {rel}")
        if rel.startswith("battle/") and re.search(r"/api/|/static/sfx/|jankenpon|miyajyo", text):
            sys.exit(f"バトルに サーバー・公開しない音の名前が 残っています: {rel}")
    print(f"demo/dist/ に {len(files)}個・{sum(p.stat().st_size for p in files) / 1e6:.1f}MB を書き出しました")


def lan_address():
    """同じ Wi-Fi から見える この PC の場所(UDP なので 何も送らない)"""
    import socket
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        s.connect(("192.0.2.1", 80))
        return s.getsockname()[0]


def serve(lan=False, port=8123):
    from functools import partial
    from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

    class Handler(SimpleHTTPRequestHandler):
        """GitHub Pages と同じように /monjan-demo/ の下で配る"""
        def translate_path(self, path):
            return super().translate_path(path.removeprefix("/monjan-demo"))

    print(f"http://{lan_address() if lan else '127.0.0.1'}:{port}/monjan-demo/ を開いてください(終わるときは Ctrl + C)", flush=True)
    ThreadingHTTPServer(("0.0.0.0" if lan else "127.0.0.1", port), partial(Handler, directory=str(DIST))).serve_forever()


if __name__ == "__main__":
    main()
    if "--serve" in sys.argv:
        serve(lan="--lan" in sys.argv)
