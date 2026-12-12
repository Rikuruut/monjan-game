r"""残り5型の4コマ原画と6属性の背景。生成には明示的な指定が必要。
generator で .venv\Scripts\python.exe -m tools.attack_impact_expand なら見積もりのみ。
"""
import argparse

from tools.attack_impact_trial import run_batch

# コマの順は ImpactSequence の左上・右上・左下・右下に合わせる。
FRAMES = {
    "bite": (
        "two facing rows of triangular fantasy energy teeth, no face or mouth",
        "wide open, moving together vertically, jaws snapping closed on a bright center spark, fading chips",
    ),
    "thrust": (
        "a narrow pointed horizontal light streak traveling left to right",
        "short streak, stretching toward center, piercing flash at center with horizontal trails, fading dashes",
    ),
    "sweep": (
        "a single broad crescent arc sweeping around the center",
        "small lower arc, rising curved ribbon, full wide circular sweep, dissolving curved fragments",
    ),
    "headbutt": (
        "an upward collision with three thick vertical speed lines",
        "energy compressing below center, rising, powerful upward burst, drifting star fragments",
    ),
    "tackle": (
        "a heavy sideways collision moving from left to right with oval pressure rings",
        "gathering energy, compressed speed lines, chunky central burst with two offset rings, dispersing sparks",
    ),
}
FIELDS = {
    "nature": "green leaf spirals with a few pink petals",
    "light": "warm ivory gold shafts of light and diamond glints",
    "dark": "deep violet curling wisps and purple sparks",
    "wind": "mint turquoise looping wind ribbons and thin white streaks",
    "earth": "ochre rocks and rising amber dust clouds",
    "neutral": "soft silver and pale orange circular shock waves, small white sparks",
}


def plans():
    for style, (shape, motion) in FRAMES.items():
        yield style, (
            f"Achromatic grayscale ONLY, pure white highlights and silver midtones. Bold arcade VFX: {shape}. "
            "One 2 by 2 sprite sheet with four equally sized square cells, no borders or separators. "
            f"Reading order top left to bottom right: {motion}. "
            "Each cell shows ONE isolated frame at the same scale and pivot, 10 percent clear black margins "
            "inside every cell. No overlapping cells. Brightest and largest frame is bottom LEFT."
        )
    for theme, shape in FIELDS.items():
        yield theme + "-field", (
            f"Single centered arcade environmental effect of {shape}. "
            "Form a wide U around an empty black center to frame a card. "
            "Keep the outermost 8 percent black. No sprite sheet, no card."
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--only", choices=("styles", "fields", "all"), default="all")
    parser.add_argument("--generate", action="store_true", help="有料。事前に枚数と料金の確認が必要")
    args = parser.parse_args()
    # 別の組で同じ原画を発注し直さないよう、既存の記録を調べる。
    from tools.attack_impact_trial import OUTPUTS
    selected = [(key, prompt) for key, prompt in plans()
                if args.only == "all" or (key in FRAMES) == (args.only == "styles")]
    for key, _ in selected:
        print(key)
        if args.generate and any(OUTPUTS.glob(f"attack-impact-expand-*/{key}.json")):
            raise SystemExit(f"{key} は発注記録あり。再発注しません")
    run_batch("attack-impact-expand-" + args.only, selected, args.generate)
