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


def main():
    for i, speed in enumerate((1., 1.06, 1.13, 1.21), 1):
        bus = np.zeros((round(.38*SR), 2))
        layer(bus, "punch-swing1", .68, 0, .115, 1.1, (240, 7300))
        layer(bus, "blow2", .94, .009, .238, 1.25, (70, 1400), trim=.055, fade=.09)
        layer(bus, "shakin3", .47, .012, .31, speed*1.48, (850, 8500), -.13, .082, .128)
        layer(bus, "kira2", .36, .085, .28, speed*1.23, (1000, 9300), .24, .08, .13)
        if i >= 3:
            layer(bus, "magic-ice1", .25, .072, .25, 1.35, (1900, 8600), -.32, .12, .11)
        save(bus, f"mash_clear_{i}", .208+i*.008)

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
