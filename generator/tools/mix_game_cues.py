"""generator で python -m tools.mix_game_cues を実行。素材と加工音はローカル専用。
効果音ラボの候補 mp3 は static/sfx/candidates に置く。依存は mix_mash_clear と共通。
"""
import numpy as np

from .mix_mash_clear import SR, layer, save


def cue(name, duration, level, *parts):
    bus = np.zeros((round(SR * duration), 2))
    for source, gain, start, speed, trim, band in parts:
        length = duration - start
        layer(bus, source, gain, start, length, speed, band,
              trim=trim, fade=min(length * .45, .28))
    save(bus, "cue-" + name, level)


def main():
    paper = (240, 8500)
    bright = (750, 8500)
    body = (65, 2200)
    # 素材、相対音量、開始秒、再生速度、頭を削る秒数、通す周波数帯。
    # 選択は紙の一打、持ち上げは高くなる二拍。連続操作でも次の入力を隠さない。
    cue("select", .105, .112,
        ("card-put1", 1, 0, 1.35, 0, paper),
        ("cursor7", .55, 0, 1.14, 0, bright))
    cue("arm", .245, .115,
        ("card-pick1", 1, 0, 1.25, .245, paper),
        ("cursor7", .55, 0, 1, 0, bright),
        ("cursor7", .8, .087, 1.5, 0, bright))
    cue("toggle", .13, .106,
        ("cursor1", 1, 0, 1.15, .009, (350, 5600)),
        ("card-put1", .6, 0, .85, 0, paper))
    cue("reveal", .32, .132,
        ("card-turn-over1", 1, 0, 1.22, .105, paper),
        ("card-put1", .8, .114, 1, 0, body),
        ("shakin2", .48, .095, 1.25, .018, bright))
    cue("card-get", .87, .115,
        ("card-turn-over1", 1, 0, 1.15, .1, paper),
        ("item-get1", .84, .05, 1.16, 0, (300, 6600)))
    cue("rare-draw", .88, .113,
        ("highspeed-movement1", .52, 0, 1.4, 0, paper),
        ("kira1", 1, .045, 1.18, 0, bright),
        ("kira1", .35, .175, 1.77, 0, bright))
    # HP減少は命中音の後に残る低い響き。表彰のスタンプよりもタイトルを重く。
    cue("hp-loss", .27, .118,
        ("punch-middle2", 1, 0, .82, .01, body),
        ("stone-break1", .46, .015, .83, 0, paper))
    cue("whoosh", .38, .12,
        ("punch-swing1", .68, 0, .78, .01, paper),
        ("highspeed-movement1", 1, .05, .9, .02, (150, 5900)))
    cue("stamp", .155, .158,
        ("card-put1", .8, 0, .87, 0, paper),
        ("punch-middle2", 1, 0, 1.16, .02, body))
    cue("title-slam", .56, .16,
        ("doon1", 1, 0, 1.12, .015, body),
        ("rock-break1", .57, 0, 1.31, .006, paper))
    cue("tick", .105, .12,
        ("card-put1", .76, 0, 1.48, 0, paper),
        ("cursor9", 1, 0, 1.08, 0, (440, 6000)))
    cue("crack", .68, .126,
        ("stone-break1", 1, 0, 1.12, 0, (130, 7600)),
        ("glass-break2", .32, .034, 1.32, .008, bright),
        ("doon1", .55, 0, 1.65, .02, body))


if __name__ == "__main__":
    main()
