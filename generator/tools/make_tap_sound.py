"""がったい中の連打の 短い打音を作る(2026年12月14日。design/fusion-wait-04.md の ④B)。

    .venv\\Scripts\\python.exe -m tools.make_tap_sound

static/sounds/fusion_tap.wav に書き出す(モノラル・44100Hz・16bit。乱数の種を固定してあるので 毎回同じ音)。
  「カッ」… はじめの 2〜6ms の 芯(帯域を しぼった 雑音 + 高めの 正弦。耳に刺さらないよう 6kHz より上を 弱める)
  「ポッ」… そのあとに 軽く残る 胴(620 → 420Hz へ 下がる 正弦。約60ms で 消える)
  長さ 約90ms・冒頭の無音 0ms・最後の 20ms を なめらかに 消す。

これまでの 連打の音(zap = sfx/decision15.mp3)は 等速で 約450ms まで 大きな音が 残り、毎秒6〜8回の 連打で 前の音の 余韻に
次の音が 重なっていた。元のファイルは 変えない(sound.js の tap で 鳴らし、?eggpress=0 で もとの zap に もどる)。
効果音ラボの 素材は 再配布禁止なので 切り出さずに 合成した(この wav は Git に入れてよい)。numpy は 使わない。
"""

from __future__ import annotations

import math
import random
import struct
import wave
from pathlib import Path

RATE = 44100
OUT = Path(__file__).resolve().parent.parent / "static" / "sounds" / "fusion_tap.wav"

LENGTH_MS = 90      # 等速の 長さ(音程 0.85倍 でも 約106ms)
FADE_MS = 20        # 最後に なめらかに 消す長さ
PEAK = 0.72         # いちばん大きい所(-2.9dBFS。音量は sound.js の volume で 合わせる)


def lowpass(samples: list[float], cutoff: float) -> list[float]:
    a = 1 - math.exp(-2 * math.pi * cutoff / RATE)
    y = 0.0
    out = []
    for x in samples:
        y += a * (x - y)
        out.append(y)
    return out


def highpass(samples: list[float], cutoff: float) -> list[float]:
    low = lowpass(samples, cutoff)
    return [x - l for x, l in zip(samples, low)]


def make() -> list[float]:
    rnd = random.Random(20261214)
    n = int(RATE * LENGTH_MS / 1000)
    t = [i / RATE for i in range(n)]

    # カッ:帯域を しぼった 雑音(1.6〜5.5kHz)を 1.4ms で 消す + 2.2kHz の 正弦を 4ms で 消す
    noise = [rnd.uniform(-1, 1) for _ in range(n)]
    noise = lowpass(highpass(noise, 1600), 5500)
    click = [
        0.9 * noise[i] * math.exp(-t[i] / 0.0014) + 0.35 * math.sin(2 * math.pi * 2200 * t[i]) * math.exp(-t[i] / 0.004)
        for i in range(n)
    ]

    # ポッ:620 → 420Hz へ 下がる 正弦(位相を 積み上げる)。立ち上がり 1.5ms・減衰 22ms。少しだけ 2倍音
    body = []
    phase = 0.0
    for i in range(n):
        f = 420 + 200 * math.exp(-t[i] / 0.012)
        phase += 2 * math.pi * f / RATE
        env = min(1.0, t[i] / 0.0015) * math.exp(-t[i] / 0.022)
        body.append(env * (math.sin(phase) + 0.15 * math.sin(2 * phase)))

    mix = [0.55 * c + 0.75 * b for c, b in zip(click, body)]
    mix = lowpass(mix, 7000)

    # 最後の 20ms を コサインで 消す
    fade_n = int(RATE * FADE_MS / 1000)
    for k in range(fade_n):
        i = n - fade_n + k
        mix[i] *= 0.5 * (1 + math.cos(math.pi * (k + 1) / fade_n))

    peak = max(abs(x) for x in mix) or 1.0
    return [x / peak * PEAK for x in mix]


def main() -> None:
    samples = make()
    with wave.open(str(OUT), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(b"".join(struct.pack("<h", int(max(-1, min(1, x)) * 32767)) for x in samples))
    lead = next(i for i, x in enumerate(samples) if abs(x) > 0.01)
    print(f"{OUT}  {len(samples) / RATE * 1000:.1f}ms  冒頭の無音 {lead / RATE * 1000:.2f}ms")


if __name__ == "__main__":
    main()
