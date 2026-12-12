"""攻撃演出素材の事前生成。引数なしは見積もりだけ。--generate は初回試作用。"""
import base64
import json
import os
import sys
from datetime import datetime

from tools.make_attack_style_fx import (
    OUTPUTS, YEN_PER_IMAGE, append_usage_log, get_client, is_dry_run,
    read_usage, to_yen,
)

EFFECTS = {
    "fire": ("orange vermilion flaming diagonal claw slash, sharp curved parallel trails", "low fan of flame pillars and rising embers"),
    "thunder": ("gold electric punch impact star, jagged sparks and bright yellow forks", "branching golden electrical arcs radiating from center"),
    "water": ("blue descending water comet with splash at the base", "turquoise geyser with two tall plumes around an empty center"),
}


def jobs():
    for key, (attack, field) in EFFECTS.items():
        for index, look in enumerate(("bold chunky arcade shapes", "elegant sweeping ink shapes"), 1):
            yield f"{key}-{index}", f"""VFX sprite sheet, exactly 2 columns by 2 rows of identical square cells without lines.
Four chronological keyframes of one {attack}, {look}. Top left anticipation, top right growing strike,
bottom left biggest full contact burst, bottom right fading fragments. Each effect centered in its own quadrant
with 10% clear black padding on all sides. Strictly separate, no crossing cells."""
        yield key + "-field", f"One single centered environmental VFX, {field}. Entire effect contained in square, generous black margin."


def main():
    run_batch("attack-impact-trial-01", list(jobs()), sys.argv[1:] == ["--generate"])


def run_batch(folder_name, plans, generate=False):
    print(f"{len(plans)} images, estimated JPY {len(plans) * YEN_PER_IMAGE['medium']:.1f}", flush=True)
    if not generate or is_dry_run():
        return
    client = get_client(timeout=180)
    if client.base_url.host != "api.openai.com":
        raise SystemExit("Unexpected endpoint")
    # 通信できない環境では課金対象のリクエストを送らない
    import socket
    with socket.create_connection(("api.openai.com", 443), timeout=8):
        pass
    folder = OUTPUTS / folder_name
    folder.mkdir(exist_ok=False, parents=True)
    model = os.environ["IMAGE_MODEL"]
    for key, desc in plans:
        prompt = desc + " Japanese children's arcade card game, cel shaded, vivid luminous strokes on pure flat black #000000. Effects ONLY. No characters, scenery, hands, typography, labels, grid, borders or UI."
        meta = dict(model=model, prompt=prompt)
        record = folder / (key + ".json")
        record.write_text(json.dumps(meta), encoding="utf8")
        try:
            result = client.images.generate(model=model, prompt=prompt, quality="medium", size="1024x1024", output_format="png", n=1)
            meta["usage"] = read_usage(result, model)
            record.write_text(json.dumps(meta), encoding="utf8")
            cost = meta["usage"].get("estimated_cost_usd")
            if cost:
                append_usage_log(OUTPUTS, dict(at=datetime.now().isoformat(timespec="seconds"), cost_usd=cost, note=folder_name + " " + key))
            (folder / (key + ".png")).write_bytes(base64.b64decode(result.data[0].b64_json))
            print(key, "JPY", to_yen(cost) if cost else "unknown", flush=True)
        except Exception as exc:
            print(key, type(exc).__name__, getattr(exc, "status_code", None), getattr(exc, "code", None))
            raise SystemExit(1) from None


if __name__ == "__main__":
    main()
