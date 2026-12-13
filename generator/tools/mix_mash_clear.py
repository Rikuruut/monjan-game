"""ゲーム用の連打クリア音を作る。python -m tools.mix_mash_clear (numpy, scipy, soundfile)
効果音ラボ https://soundeffect-lab.info/agreement/ の素材を使用。加工後も素材の再配布禁止。
"""
from pathlib import Path
from functools import lru_cache

import numpy as np
import soundfile as sf
from scipy import signal

ROOT = Path(__file__).resolve().parents[1] / "static" / "sfx"
SR = 44100


@lru_cache
def load(name):
    data, rate = sf.read(ROOT / "candidates" / (name + ".mp3"), always_2d=True)
    return data.mean(axis=1), rate


def layer(bus, name, gain, start, duration, speed, band, pan=0, trim=0, fade=.05):
    mono, rate = load(name)
    offset = round(start * SR)
    count = min(len(bus)-offset, round(duration * SR))
    samples = np.interp((trim + np.arange(count)*speed/SR)*rate, np.arange(len(mono)), mono, right=0)
    filt = signal.butter(2, band, btype="bandpass", fs=SR, output="sos")
    samples = signal.sosfilt(filt, samples)
    t = np.arange(count) / SR
    samples *= np.minimum(1, t/.003) * np.minimum(1, (count/SR-t)/fade)**2
    # 20msごとの最大実効値で素材間の音量差をそろえる。
    peak = np.sqrt(np.max(np.convolve(samples**2, np.ones(882)/882, "same")))
    bus[offset:offset+count] += (samples * gain / peak)[:, None] * np.sqrt([1-pan, 1+pan])


def save(bus, name, target):
    # 左右でわずかに違う初期反射。モノラルでも中央の打撃を残す。
    for channel, delay in enumerate((.031, .047)):
        n = round(SR*delay)
        bus[n:,channel] += .12 * bus[:-n,1-channel].copy()
    mix = .89*np.tanh(bus * target / np.sqrt(np.mean(bus**2)))
    mix[-882:] *= np.linspace(1, 0, 882)[:,None]
    sf.write(ROOT / (name + ".wav"), mix, SR, subtype="PCM_16")
    print(name, "peak/rms dB", np.round(20*np.log10([abs(mix).max(), np.sqrt(np.mean(mix**2))]),1))


def make_rounds():
    # 13打目に短く強い一撃。約180ms後の着地でもう一度弾け、次の色には余韻だけを残す。
    # 1色目は閃光、2色目は氷、3色目は電撃、4色目は光の解放。
    accents = [
        ("shakin2", 1.27, .018, (660, 8200)),
        ("magic-ice1", 1.19, .210, (580, 8300)),
        ("magic-electron2", 1.28, .727, (420, 6900)),
        ("magic-attack-holy1", 1.42, .200, (510, 8500)),
    ]
    for i, (accent, speed, trim, band) in enumerate(accents, 1):
        bus = np.zeros((round(.54*SR), 2))
        layer(bus, "super-arts-hit1", .95, 0, .206, 1.48, (90, 3300), trim=.035, fade=.09)
        layer(bus, "super-arts-motion1", .60, 0, .174, 1.24, (480, 7800), -.18, .077, .068)
        layer(bus, "magic-statusup2", .52, .021, .21, 1.55+.08*i, (520, 5700), .16, .08, .07)
        layer(bus, "punch-high2", .83, .155, .19, 1.19, (105, 2100), trim=.009, fade=.108)
        layer(bus, accent, .93, .149, .36, speed, band, -.09, trim, .18)
        layer(bus, "shine5", .48, .163, .377, 1.14+.07*i, (1400, 9400), .38, .089, .21)
        if i >= 3:
            layer(bus, "highspeed-movement1", .49, .126, .22, 1.37, (250, 5100), -.35, .076, .13)
        if i == 4:
            layer(bus, "aura2", .58, .158, .35, 1.25, (125, 2500), .15, .397, .20)
        save(bus, f"mash_clear_{i}", .246 + i*.009)


def make_limit_break():
    # 通常MAXと聞き分けられる、短い上昇と着地の二段。
    bus = np.zeros((round(.89*SR), 2))
    layer(bus, "super-arts-motion1", .76, 0, .28, 1.5, (270, 7000), trim=.10, fade=.11)
    layer(bus, "magic-statusup2", .65, 0, .33, 1.67, (400, 6800), -.12, .11, .13)
    layer(bus, "super-arts-hit1", 1, .125, .58, 1.12, (65, 3800), trim=.02, fade=.29)
    layer(bus, "shakin2", .52, .143, .5, 1.25, (850, 7400), .24, .04, .23)
    layer(bus, "shine5", .32, .18, .71, 1.35, (1500, 9300), -.28, .13, .38)
    save(bus, "limit_break", .22)


def main():
    make_rounds()
    make_limit_break()
    bus = np.zeros((round(1.65*SR), 2))
    layer(bus, "super-arts-hit1", 1., 0, 1.22, .91, (47, 4400), fade=.49)
    layer(bus, "blow2", .63, 0, .38, .82, (55, 960), trim=.12, fade=.18)
    layer(bus, "highspeed-movement1", .39, .025, .46, 1.07, (310, 7200), -.3, .06, .22)
    layer(bus, "aura2", .35, .075, 1.26, 1.19, (140, 4100), .22, .08, .65)
    layer(bus, "magic-attack-holy1", .55, .098, 1.53, 1.08, (450, 8100), -.12, .03, .75)
    layer(bus, "shine5", .32, .29, 1.34, 1.25, (1800, 10000), .45, .04, .68)
    layer(bus, "shine5", .23, .39, 1.24, 1.04, (1600, 9500), -.48, .22, .63)
    save(bus, "mash_max", .217)


if __name__ == "__main__":
    main()
