"""連打の区切りと全クリアのオリジナルSE。generator で python -m tools.make_mash_jingles"""
import math
import random
import struct
import wave
from pathlib import Path

RATE = 44100
OUT = Path(__file__).resolve().parents[1] / "static" / "sounds"
rng = random.Random(513)
sin, exp, tau = math.sin, math.exp, math.tau


def note(start, midi, length, gain, voice="bell"):
    hz = 440 * 2 ** ((midi - 69) / 12)
    offset = round(start * RATE)
    for i in range(min(round(length * RATE), len(mix) - offset)):
        t = i / RATE
        u = t / length
        ph = tau * hz * t
        env = min(1, t / .004, (length - t) / .035)
        if voice == "bell":
            v = sin(ph) + .36 * sin(ph * 2.01) + .15 * sin(ph * 3.97) * exp(-16*t)
            v *= exp(-3.6*u)
        elif voice == "brass":
            ph += .045 * sin(tau * 5 * t)
            v = sin(ph) + .47 * sin(2*ph) + .29 * sin(3*ph) + .13 * sin(4*ph)
            v += .35 * sin(ph * 1.006)
            v *= min(1, t/.014) * (1-u)**.7
        elif voice == "kick":
            v = (sin(ph + 17 * (1-exp(-55*t))) + .22 * sin(2*ph)) * exp(-5*u)
        else:
            v = rng.uniform(-1, 1) * exp(-6*u)
        mix[offset+i] += gain * v * env


def write(name):
    # やわらかな飽和で同時に鳴る和音のピークを抑える。
    samples = [math.tanh(v*1.5) for v in mix]
    peak = max(map(abs, samples))
    with wave.open(str(OUT / (name + ".wav")), "wb") as out:
        out.setparams((1, 2, RATE, 0, "NONE", ""))
        out.writeframes(b"".join(struct.pack("<h", round(v * 28900 / peak)) for v in samples))


for stage, root in enumerate((67, 69, 72, 74), 1):
    mix = [0.] * round(.41 * RATE)
    note(0, root-24, .16, .55, "kick")
    for t, step in ((0, 0), (.059, 4), (.116, 7), (.176, 12)):
        note(t, root+step, .215, .44)
    note(.176, root, .192, .23, "brass")
    note(.176, root-12, .185, .32, "brass")
    note(.176, 0, .07, .12, "noise")
    write(f"mash_clear_{stage}")

# 低音と短い金管のかけ合い → 高いドの長い和音 → 星が飛び散るベル。
mix = [0.] * round(1.46 * RATE)
for t, chord, length in ((0, (48, 60, 64, 67), .18), (.185, (50, 62, 67, 71), .12),
                         (.313, (52, 64, 67, 72), .14), (.47, (48, 60, 64, 67, 72, 76), .76)):
    note(t, 36, .31, .68, "kick")
    note(t, 0, .35 if t == .47 else .13, .17, "noise")
    for key in chord:
        note(t, key, length, .28 if key < 60 else .155, "brass")
    note(t, chord[-1]+12, length, .28)
for i, key in enumerate((72, 76, 79, 84, 88, 91, 96)):
    note(.48+i*.066, key, .55, .21-i*.013)
write("mash_max")
