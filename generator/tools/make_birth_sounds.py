"""誕生の瞬間の効果音を 3案 合成する(2026年11月26日)。

    .venv\\Scripts\\python.exe -m tools.make_birth_sounds

static/sounds/ に 3つの wav を書き出す(モノラル・44100Hz・16bit。乱数の種を固定してあるので 毎回同じ音):
  birth_fanfare.wav  … 案1 明るいファンファーレ:ジャ・ジャ・ジャーン!(金管風の和音 + ドン + シンバル)→ キラキラが下りる
  birth_chiptune.wav … 案2 ピコピコ:四角い波の 上がるアルペジオ → タ・ターン!(レトロゲームの パワーアップ風)
  birth_mystic.wav   … 案3 ふしぎ:ふわっと ふくらむ → ベルの和音(余韻が長い)→ シャラランと上がる
  birth_forest.wav   … 案4 もりのマリンバ:案2 の流れを 木の音・弦とホルン・ティンパニ・葉の舞う風で
  birth_harp.wav     … 案5 まほうのハープ:案2 の流れを ハープ・ベル・弦で(案4 より やわらかい)

鳴るのは 誕生で カードが出たとき(effects.js の pop+0.4秒。sound.js の fanfare)。どれを鳴らすかは 開発者メニューの「誕生の音」で選ぶ。
音は 聴いて決めるので、直すときは ここの数字(音の高さ・長さ・音量)を変えて 作り直す。
numpy は入っていないので、Python に最初から入っている道具だけで作る(tools/make_storm_sounds.py と同じ)。
"""

from __future__ import annotations

import math
import random
import struct
import wave
from pathlib import Path

RATE = 44100
OUT_DIR = Path(__file__).resolve().parent.parent / "static" / "sounds"
TAU = 2 * math.pi


def midi(note: float) -> float:
    """MIDI の番号 → 周波数(69 = ラ 440Hz。60 = 真ん中の ド)"""
    return 440.0 * 2 ** ((note - 69) / 12)


def buffer(seconds: float) -> list[float]:
    return [0.0] * int(RATE * seconds)


def lowpass(samples: list[float], cutoff: float) -> list[float]:
    """1次の ローパス(cutoff Hz より高い音を弱める)"""
    a = 1 - math.exp(-TAU * cutoff / RATE)
    y = 0.0
    out = []
    for x in samples:
        y += a * (x - y)
        out.append(y)
    return out


def highpass(samples: list[float], cutoff: float) -> list[float]:
    low = lowpass(samples, cutoff)
    return [x - l for x, l in zip(samples, low)]


def normalize(samples: list[float], peak: float) -> list[float]:
    top = max(abs(s) for s in samples) or 1
    return [s * peak / top for s in samples]


def fade_edges(samples: list[float], fade_in: float = 0.003, fade_out: float = 0.15) -> list[float]:
    """はしで ぷつっと鳴らないよう、はじめと終わりを 少しだけ フェード"""
    n_in, n_out = int(RATE * fade_in), int(RATE * fade_out)
    out = list(samples)
    for i in range(min(n_in, len(out))):
        out[i] *= i / n_in
    for i in range(min(n_out, len(out))):
        out[-1 - i] *= i / n_out
    return out


def mix_into(dest: list[float], src: list[float], start: float, gain: float = 1.0) -> None:
    """src を dest の start 秒の位置に 足す(はみ出した分は捨てる)"""
    offset = int(RATE * start)
    for i, s in enumerate(src):
        j = offset + i
        if j >= len(dest):
            break
        dest[j] += s * gain


def adsr(t: float, dur: float, attack: float, decay: float, sustain: float, release: float) -> float:
    """音の大きさの形:立ち上がり → 少し下がる → のばす(dur まで)→ 消える"""
    if t < attack:
        return t / attack
    if t < attack + decay:
        return 1 - (1 - sustain) * (t - attack) / decay
    if t < dur:
        return sustain
    return sustain * max(0.0, 1 - (t - dur) / release)


def reverb(samples: list[float], wet: float, room: float = 1.0) -> list[float]:
    """かんたんな響き(くし形フィルタ4つ + オールパス2つ。Schroeder 型)。合成音を 広い場所で鳴らしたように聞かせる"""
    combs = [(int(d * room), fb) for d, fb in ((1557, 0.84), (1617, 0.83), (1491, 0.85), (1422, 0.82))]
    n = len(samples)
    wet_sum = [0.0] * n
    for delay, fb in combs:
        buf = [0.0] * delay
        k = 0
        for i in range(n):
            y = buf[k]
            buf[k] = samples[i] + y * fb
            k = (k + 1) % delay
            wet_sum[i] += y
    for delay, g in ((225, 0.5), (556, 0.5)):
        buf = [0.0] * delay
        k = 0
        for i in range(n):
            b = buf[k]
            x = wet_sum[i]
            y = -x * g + b
            buf[k] = x + b * g
            k = (k + 1) % delay
            wet_sum[i] = y
    top = max(abs(s) for s in wet_sum) or 1
    dry_top = max(abs(s) for s in samples) or 1
    scale = dry_top / top
    return [s + w * scale * wet for s, w in zip(samples, wet_sum)]


# ----------------------------------------------------------------------
# 音の部品
# ----------------------------------------------------------------------
def brass(freq: float, dur: float, release: float = 0.35, vibrato: float = 0.0) -> list[float]:
    """金管風:のこぎり波(倍音を足して作る)を、吹きはじめに明るく → だんだん やわらかく"""
    n = int(RATE * (dur + release))
    out = []
    phase = 0.0
    harmonics = max(1, min(12, int(9000 / freq)))
    for i in range(n):
        t = i / RATE
        vib = 1 + vibrato * math.sin(TAU * 5.5 * t) * min(1, max(0, t - 0.25) / 0.3)
        phase += TAU * freq * vib / RATE
        # 吹きはじめは 高い倍音まで、のばすと 高い倍音が弱まる
        bright = 0.45 + 0.55 * math.exp(-t / 0.18)
        s = 0.0
        for h in range(1, harmonics + 1):
            s += math.sin(phase * h) / h * bright ** (h - 1)
        out.append(s * adsr(t, dur, 0.015, 0.12, 0.75, release))
    return out


def square(freq: float, dur: float, duty: float = 0.5, release: float = 0.04,
           decay: float = 0.0, vibrato: float = 0.0) -> list[float]:
    """四角い波(レトロゲームの音)。duty で 音色が変わる(0.5 = まるい・0.25 = ほそい・0.125 = するどい)"""
    n = int(RATE * (dur + release))
    out = []
    phase = 0.0
    for i in range(n):
        t = i / RATE
        vib = 1 + vibrato * math.sin(TAU * 6 * t) * min(1, max(0, t - 0.15) / 0.2)
        phase = (phase + freq * vib / RATE) % 1.0
        s = 1.0 if phase < duty else -1.0
        env = adsr(t, dur, 0.002, 0.0001, 1.0, release)
        if decay:
            env *= math.exp(-t / decay)
        out.append(s * env)
    return out


def triangle(freq: float, dur: float, release: float = 0.05) -> list[float]:
    """三角の波(レトロゲームの ベース)"""
    n = int(RATE * (dur + release))
    out = []
    phase = 0.0
    for i in range(n):
        t = i / RATE
        phase = (phase + freq / RATE) % 1.0
        s = 4 * abs(phase - 0.5) - 1
        out.append(s * adsr(t, dur, 0.003, 0.0001, 1.0, release))
    return out


def ping(freq: float, length: float, decay: float) -> list[float]:
    """キラッ:高いサイン波 + 少しの倍音が すぐ消える"""
    n = int(RATE * length)
    out = []
    for i in range(n):
        t = i / RATE
        s = math.sin(TAU * freq * t) + 0.25 * math.sin(TAU * freq * 2.76 * t) * math.exp(-t / 0.03)
        out.append(s * min(1, t / 0.002) * math.exp(-t / decay))
    return out


def bell(freq: float, length: float, decay: float, index: float = 3.0, ratio: float = 3.5) -> list[float]:
    """ベル(FM 合成):はじめは キンと金属っぽく、余韻は すんだ音になる"""
    n = int(RATE * length)
    out = []
    for i in range(n):
        t = i / RATE
        env = min(1, t / 0.004) * math.exp(-t / decay)
        mod = index * math.exp(-t / (decay * 0.35)) * math.sin(TAU * freq * ratio * t)
        out.append(math.sin(TAU * freq * t + mod) * env)
    return out


def pluck(freq: float, length: float, decay: float) -> list[float]:
    """ハープ風:サイン波に 倍音を少し、はじいて消える"""
    n = int(RATE * length)
    out = []
    for i in range(n):
        t = i / RATE
        s = (math.sin(TAU * freq * t) + 0.4 * math.sin(TAU * freq * 2 * t) * math.exp(-t / 0.08)
             + 0.15 * math.sin(TAU * freq * 3 * t) * math.exp(-t / 0.04))
        out.append(s * min(1, t / 0.003) * math.exp(-t / decay))
    return out


def boom(rng: random.Random, length: float = 0.6) -> list[float]:
    """ドン:下がっていく低いサイン波 + はじめの ノイズ"""
    n = int(RATE * length)
    out = []
    phase = 0.0
    for i in range(n):
        t = i / RATE
        freq = 45 + 90 * math.exp(-t / 0.05)
        phase += TAU * freq / RATE
        click = rng.uniform(-1, 1) * math.exp(-t / 0.006) * 0.5
        out.append((math.sin(phase) * math.exp(-t / 0.22)) + click)
    return out


def cymbal(rng: random.Random, length: float, decay: float, cutoff: float = 5000) -> list[float]:
    """シャーン:高い音のノイズが ゆっくり消える"""
    src = highpass([rng.uniform(-1, 1) for _ in range(int(RATE * length))], cutoff)
    return [s * min(1, i / (RATE * 0.003)) * math.exp(-(i / RATE) / decay) for i, s in enumerate(src)]


def chip_noise(rng: random.Random, length: float, decay: float) -> list[float]:
    """レトロゲームの ノイズ(ザッ)。同じ値を 少しのあいだ保って ざらつかせる"""
    n = int(RATE * length)
    out = []
    value = 0.0
    for i in range(n):
        if i % 6 == 0:
            value = rng.choice((-1.0, 1.0))
        out.append(value * math.exp(-(i / RATE) / decay))
    return out


# ----------------------------------------------------------------------
# 3つの案
# ----------------------------------------------------------------------
def make_fanfare(rng: random.Random) -> list[float]:
    """案1:ジャ・ジャ・ジャーン!(ソ・ソ・ド の和音)→ キラキラが下りる"""
    out = buffer(2.8)
    # ジャ・ジャ:みじかい ソの和音(ソ・シ・レ)
    for start in (0.0, 0.13):
        for note in (67, 71, 74, 79):
            mix_into(out, brass(midi(note), 0.07, release=0.06), start, 0.22)
    # ジャーン:ドの大きな和音(ド・ミ・ソ・ド・ミ)。上の音に 少しビブラート
    big = 0.27
    for note, gain in ((48, 0.25), (60, 0.22), (64, 0.2), (67, 0.2), (72, 0.22), (76, 0.18)):
        mix_into(out, brass(midi(note), 1.15, release=0.6, vibrato=0.004 if note >= 72 else 0), big, gain)
    mix_into(out, boom(rng), big, 0.9)
    mix_into(out, cymbal(rng, 2.0, 0.6), big, 0.22)
    # キラキラ:高い ド・ラ・ソ・ミ・レ・ド と 下りる
    for k, note in enumerate((96, 93, 91, 88, 86, 84, 81, 79)):
        mix_into(out, ping(midi(note), 0.6, 0.18), big + 0.15 + k * 0.075, 0.16)
    return fade_edges(normalize(reverb(out, 0.25), 0.9))


def make_chiptune(rng: random.Random) -> list[float]:
    """案2:ピロピロッと上がる → タ・ターン!(レトロゲームの パワーアップ風)"""
    out = buffer(2.0)
    # 上がるアルペジオ:ド・ミ・ソ を 3オクターブ
    arp = (60, 64, 67, 72, 76, 79, 84, 88, 91, 96)
    step = 0.035
    for k, note in enumerate(arp):
        mix_into(out, square(midi(note), step * 0.9, duty=0.25, release=0.01), k * step, 0.18)
        # 少しおくれて 小さく同じ音(こだま)
        mix_into(out, square(midi(note), step * 0.9, duty=0.25, release=0.01), k * step + 0.1, 0.06)
    t1 = len(arp) * step + 0.06          # タ
    t2 = t1 + 0.14                       # ターン
    # タ:ソの和音(みじかく)
    for note in (79, 83, 86):
        mix_into(out, square(midi(note), 0.09, duty=0.5, release=0.02), t1, 0.11)
    mix_into(out, triangle(midi(43), 0.09), t1, 0.35)
    mix_into(out, chip_noise(rng, 0.08, 0.025), t1, 0.15)
    # ターン:ドの和音をのばす(上は ほそい音で ビブラート)
    mix_into(out, square(midi(84), 0.9, duty=0.125, release=0.3, decay=1.2, vibrato=0.006), t2, 0.13)
    mix_into(out, square(midi(88), 0.9, duty=0.25, release=0.3, decay=1.2), t2, 0.1)
    mix_into(out, square(midi(91), 0.9, duty=0.5, release=0.3, decay=1.2), t2, 0.08)
    mix_into(out, triangle(midi(48), 0.75, release=0.2), t2, 0.4)
    mix_into(out, chip_noise(rng, 0.25, 0.08), t2, 0.2)
    # しめの キラッ(高い ド・ソ)
    for k, note in enumerate((96, 103, 108)):
        mix_into(out, square(midi(note), 0.04, duty=0.125, release=0.01), t2 + 0.5 + k * 0.06, 0.07)
    return fade_edges(normalize(out, 0.85))


def make_mystic(rng: random.Random) -> list[float]:
    """案3:ふわっと ふくらむ → ベルの和音(長い余韻)→ シャラランと上がる"""
    out = buffer(3.6)
    # ふくらむ:低いうなり(上がっていく サイン波 + 高さの上がる 風の音)0.35秒
    swell = 0.35
    n = int(RATE * swell)
    phase = 0.0
    air = [rng.uniform(-1, 1) for _ in range(n)]
    y = 0.0
    rise = []
    for i in range(n):
        t = i / n
        phase += TAU * (110 + 330 * t * t) / RATE
        cutoff = 400 + 4000 * t * t
        a = 1 - math.exp(-TAU * cutoff / RATE)
        y += a * (air[i] - y)
        rise.append((math.sin(phase) * 0.6 + y * 0.8) * t * t)
    mix_into(out, rise, 0.0, 0.5)
    # ベルの和音:ド・ソ・シ・レ・ミ(ふしぎな ひびきの 長調)
    for k, (note, gain) in enumerate(((60, 0.3), (67, 0.25), (71, 0.2), (74, 0.2), (76, 0.18), (84, 0.14))):
        mix_into(out, bell(midi(note), 2.8, 0.9, index=2.2, ratio=3.5), swell + k * 0.012, gain)
    # うしろで 低い ドを やわらかく
    pad = [math.sin(TAU * midi(48) * i / RATE) * min(1, i / (RATE * 0.05)) * math.exp(-(i / RATE) / 1.2)
           for i in range(int(RATE * 2.8))]
    mix_into(out, pad, swell, 0.25)
    mix_into(out, cymbal(rng, 2.5, 0.9, cutoff=7000), swell, 0.06)
    # シャララン:ハープ風に ド・レ・ミ・ソ・ラ(ペンタトニック)で 2オクターブ上がる
    harp = (72, 74, 76, 79, 81, 84, 86, 88, 91, 93, 96)
    for k, note in enumerate(harp):
        mix_into(out, pluck(midi(note), 1.2, 0.35), swell + 0.25 + k * 0.055, 0.12)
    # さいごに 高い ベルを ひとつ
    mix_into(out, bell(midi(96), 1.6, 0.6, index=1.2, ratio=2.0), swell + 0.25 + len(harp) * 0.055 + 0.05, 0.13)
    return fade_edges(normalize(reverb(out, 0.45, room=1.3), 0.85), fade_out=0.4)


# ----------------------------------------------------------------------
# 案2 の流れ(ピロピロッ → タ・ターン!)を、たんじょうのもり の音色で(2026年11月26日。
# 依頼者:「ピコピコは よかった。ビット音は雰囲気に合わないので作り変えて」)
# ----------------------------------------------------------------------
ARP = (60, 64, 67, 72, 76, 79, 84, 88, 91, 96)   # ド・ミ・ソ を 3オクターブ(案2 と同じ)
ARP_STEP = 0.035
TA = len(ARP) * ARP_STEP + 0.06    # タ
TAAN = TA + 0.14                   # ターン


def marimba(freq: float, length: float = 0.6) -> list[float]:
    """木の音(マリンバ):基音 + 木琴らしい 高い倍音(3.93倍・9.2倍)が すぐ消える"""
    n = int(RATE * length)
    out = []
    for i in range(n):
        t = i / RATE
        s = (math.sin(TAU * freq * t) * math.exp(-t / 0.25)
             + 0.35 * math.sin(TAU * freq * 3.93 * t) * math.exp(-t / 0.04)
             + 0.12 * math.sin(TAU * freq * 9.2 * t) * math.exp(-t / 0.012))
        out.append(s * min(1, t / 0.0015))
    return out


def strings(freq: float, dur: float, release: float = 0.5, attack: float = 0.03) -> list[float]:
    """弦と ホルンを まぜたような あたたかい和音の1音:少しずつ ずらした のこぎり波3つを やわらかくする"""
    n = int(RATE * (dur + release))
    phases = [0.0, 0.33, 0.66]
    detune = (1.0, 1.004, 0.996)
    raw = []
    for i in range(n):
        t = i / RATE
        vib = 1 + 0.003 * math.sin(TAU * 5.2 * t) * min(1, max(0, t - 0.2) / 0.3)
        s = 0.0
        for k in range(3):
            phases[k] = (phases[k] + freq * detune[k] * vib / RATE) % 1.0
            s += 2 * phases[k] - 1
        raw.append(s / 3 * adsr(t, dur, attack, 0.15, 0.7, release))
    cutoff = min(5000, freq * 6)
    return lowpass(lowpass(raw, cutoff), cutoff)


def timpani(rng: random.Random, freq: float, length: float = 1.2) -> list[float]:
    """ティンパニ風の ドーン:少し下がる 低い音 + 皮をたたく ノイズ"""
    n = int(RATE * length)
    out = []
    phase = 0.0
    hit = lowpass([rng.uniform(-1, 1) for _ in range(n)], 900)
    for i in range(n):
        t = i / RATE
        f = freq * (1 + 0.15 * math.exp(-t / 0.03))
        phase += TAU * f / RATE
        s = math.sin(phase) + 0.3 * math.sin(phase * 1.5) * math.exp(-t / 0.15)
        out.append(s * math.exp(-t / 0.45) + hit[i] * 3 * math.exp(-t / 0.02))
    return out


def leaf_swish(rng: random.Random, length: float, peak_at: float) -> list[float]:
    """葉が 風に舞う サーッ:高さが上がっていく 風の音が peak_at 秒で いちばん強くなり、すっと消える"""
    n = int(RATE * length)
    y_low = y_high = 0.0
    out = []
    for i in range(n):
        t = i / RATE
        x = rng.uniform(-1, 1)
        u = min(1.0, t / peak_at)
        cutoff = 800 + 6000 * u * u
        a = 1 - math.exp(-TAU * cutoff / RATE)
        y_low += a * (x - y_low)
        b = 1 - math.exp(-TAU * (cutoff * 0.5) / RATE)
        y_high += b * (y_low - y_high)
        env = u * u if t < peak_at else math.exp(-(t - peak_at) / 0.25)
        out.append((y_low - y_high) * env)
    return out


def chimes(rng: random.Random, start: float, count: int, spread: float) -> list[tuple[float, float]]:
    """ウインドチャイムの きらめき:高い ペンタトニックの音を ばらばらの時間に(時刻, 高さ)"""
    scale = (84, 86, 88, 91, 93, 96, 98, 100, 103)
    return sorted((start + rng.uniform(0, spread), midi(rng.choice(scale))) for _ in range(count))


def make_forest(rng: random.Random) -> list[float]:
    """案4 もりのマリンバ:木の音で ピロピロッ → 弾くような タ → 弦とホルンの ターン!+ ティンパニ + 葉が舞う"""
    out = buffer(2.4)
    # 葉が舞う 風(アルペジオで高まって、ターンで はじける)
    mix_into(out, leaf_swish(rng, 1.0, TAAN), 0.0, 0.18)
    # ピロピロッ:マリンバ + 1オクターブ上の 鉄琴(ping)を 小さく重ねる
    for k, note in enumerate(ARP):
        mix_into(out, marimba(midi(note)), k * ARP_STEP, 0.32)
        mix_into(out, ping(midi(note + 12), 0.3, 0.08), k * ARP_STEP, 0.06)
    # タ:ソの和音を はじいて短く(ピチカート風)
    for note in (67, 71, 74, 79):
        mix_into(out, pluck(midi(note), 0.3, 0.06), TA, 0.16)
    mix_into(out, marimba(midi(43), 0.3), TA, 0.3)
    # ターン:ドの和音を 弦とホルンで のばす + ティンパニ + シンバルは ごく小さく
    for note, gain in ((48, 0.28), (60, 0.24), (64, 0.2), (67, 0.2), (72, 0.2), (76, 0.15)):
        mix_into(out, strings(midi(note), 0.85, release=0.6), TAAN, gain)
    mix_into(out, marimba(midi(84), 0.8), TAAN, 0.25)
    mix_into(out, timpani(rng, midi(36)), TAAN, 0.55)
    mix_into(out, cymbal(rng, 1.5, 0.5, cutoff=6000), TAAN, 0.08)
    # しめの きらめき(案2 の しめの キラッ のかわり)
    for at, freq in chimes(rng, TAAN + 0.35, 6, 0.6):
        mix_into(out, ping(freq, 0.7, 0.22), at, 0.07)
    return fade_edges(normalize(reverb(out, 0.3), 0.88), fade_out=0.3)


def make_harp(rng: random.Random) -> list[float]:
    """案5 まほうのハープ:ハープで ピロピロッ → ベルの タ → ベルと弦の ターン!(案4 より やわらかく 魔法っぽい)"""
    out = buffer(2.6)
    mix_into(out, leaf_swish(rng, 1.0, TAAN), 0.0, 0.12)
    # ピロピロッ:ハープ(少し長く響く)
    for k, note in enumerate(ARP):
        mix_into(out, pluck(midi(note), 0.9, 0.3), k * ARP_STEP, 0.2)
    # タ:ソの和音を ベルで
    for note in (79, 83, 86):
        mix_into(out, bell(midi(note), 0.5, 0.12, index=1.5, ratio=3.5), TA, 0.12)
    mix_into(out, pluck(midi(55), 0.4, 0.12), TA, 0.25)
    # ターン:ベルの和音 + うしろに 弦(ゆっくり立ち上がる)+ 低い ドーン は やわらかく
    for note, gain in ((72, 0.22), (76, 0.18), (79, 0.17), (84, 0.15)):
        mix_into(out, bell(midi(note), 1.8, 0.6, index=2.0, ratio=3.5), TAAN, gain)
    for note, gain in ((48, 0.22), (60, 0.18), (64, 0.15), (67, 0.15)):
        mix_into(out, strings(midi(note), 0.9, release=0.7, attack=0.08), TAAN, gain)
    mix_into(out, timpani(rng, midi(36)), TAAN, 0.35)
    for at, freq in chimes(rng, TAAN + 0.25, 8, 0.8):
        mix_into(out, ping(freq, 0.8, 0.25), at, 0.06)
    return fade_edges(normalize(reverb(out, 0.4, room=1.2), 0.85), fade_out=0.35)


def write_wav(name: str, samples: list[float]) -> None:
    path = OUT_DIR / name
    with wave.open(str(path), "wb") as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(RATE)
        f.writeframes(b"".join(struct.pack("<h", int(max(-1, min(1, s)) * 32767)) for s in samples))
    peak = max(abs(s) for s in samples)
    print(f"{path.name}: {len(samples) / RATE:.1f}秒 / {path.stat().st_size // 1024}KB / 最大 {peak:.2f}")


def main() -> None:
    write_wav("birth_fanfare.wav", make_fanfare(random.Random(20261126)))
    write_wav("birth_chiptune.wav", make_chiptune(random.Random(20261127)))
    write_wav("birth_mystic.wav", make_mystic(random.Random(20261128)))
    write_wav("birth_forest.wav", make_forest(random.Random(20261129)))
    write_wav("birth_harp.wav", make_harp(random.Random(20261130)))


if __name__ == "__main__":
    main()
