"""キャラクターの物の写真で、すぐ要る判定と 名前・説明だけを 本番と同じに作り、ブラウザで見る一覧にする(2026年12月4日)。

キャラの物の モンスター名(力・もとの生き物・ありふれた特徴を 材料にする。prompts.character_name_materials)を
確かめるための道具。画像は作らない。1組 約0.3円(2026年12月4日の実測 0.21〜0.40円)。

- 写真は 12月2日に キャラの守りを試した写真(DEFAULT_SOURCES。他人の作品・商標なので Git に入れない)。
  その試しの log.json に 前の名前が残っていれば「前の名前」として並べる(料金0円)
- できたものは outputs/name_test_<日時>/(写真の縮小・log.json・index.html)。料金は outputs/api_usage_log.jsonl に残す

使い方(generator/ で):
    .\\.venv\\Scripts\\python.exe -m tools.try_names --dry-run          # API を呼ばない。組み合わせと依頼文だけのページ
    .\\.venv\\Scripts\\python.exe -m tools.try_names                    # 全部(14組 × 1回 約4.3円)
    .\\.venv\\Scripts\\python.exe -m tools.try_names --repeat 2 --only 1,2,3
    .\\.venv\\Scripts\\python.exe -m tools.try_names --photo outputs\\20261202_022444 --animals タカ,ゴリラ
"""

from __future__ import annotations

import argparse
import html
import json
import logging
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path

from dotenv import load_dotenv
from PIL import Image

BASE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE_DIR))
load_dotenv(BASE_DIR / ".env", override=True)

from app import recognizer  # noqa: E402
from app.openai_client import is_dry_run  # noqa: E402
from app.pricing import to_yen  # noqa: E402
from app.prompts import build_describe_prompt  # noqa: E402
from app.storage import append_usage_log  # noqa: E402
from app.validator import validate_monster  # noqa: E402

OUTPUTS = BASE_DIR / "outputs"
WORKERS = 4
YEN_PER_JOB = 0.31   # 2026年12月4日の実測(14組 4.28円。判定が長いキャラの写真で 0.21〜0.40円)

# 12月2日の キャラの試し(写真のある所)。(写真の場所, 前の試しの log.json と その番号 または None)
# outputs/<フォルダ>/photo.jpg は 本番の結果。prompt_test_* の photo_N.jpg は log.json の N 番目と組
_FILES1 = "prompt_test_20261202_115209_character_files"
_FILES2 = "prompt_test_20261202_121512_character_files2"
_FOUR = "prompt_test_20261202_112402"


def default_sources() -> list[dict]:
    """写真・動物・前の名前の組。前の試しの log.json から 動物と名前を読む。"""
    sources = []
    four = _read_log(_FOUR)
    for folder in ("20261202_022444", "20261202_023145", "20261201_131219"):
        prev = next((j for j in four if j.get("photo_folder") == folder), {})
        sources.append({"photo": OUTPUTS / folder / "photo.jpg", "animal": prev.get("animal", "ゴリラ"),
                        "prev_names": prev.get("name_candidates") or []})
    for test in (_FILES1, _FILES2):
        for j in _read_log(test):
            sources.append({"photo": OUTPUTS / test / f"photo_{j['no']}.jpg", "animal": j["animal"],
                            "prev_names": j.get("name_candidates") or []})
    return sources


# キャラの判定より前の 古い結果で、キャラの物かもしれない物の名前(ふつうの物の試しから外す)
_TOY_WORDS = ("人形", "ぬいぐるみ", "おもちゃ", "フィギュア", "キーホルダー", "まんが", "絵", "ゴジラ", "ワドルディ")


def recent_sources(count: int) -> list[dict]:
    """outputs/ の新しい ふつうの物(キャラでない・人なし)の写真を、物が重ならないように count 枚(2026年12月4日)。

    動物は そのときの記録のとおり、前の名前は そのときの name_candidates。
    """
    from app.storage import iter_finished_outputs

    sources, seen = [], set()
    for folder, result in iter_finished_outputs(OUTPUTS, newest_first=True):
        monster = result.get("monster") or {}
        name = (monster.get("object_name") or "").strip()
        photo = OUTPUTS / folder / "photo.jpg"
        animal = result.get("animal") or monster.get("animal") or ""
        if (not name or name in seen or not animal or monster.get("has_person")
                or monster.get("character", "none") != "none" or not photo.is_file()
                or ("character" not in monster and any(w in name for w in _TOY_WORDS))):
            continue
        seen.add(name)
        prev = [c["name"] if isinstance(c, dict) else c for c in monster.get("name_candidates") or []]
        sources.append({"photo": photo, "animal": animal, "prev_names": prev,
                        "prev_description": monster.get("description") or ""})
        if len(sources) >= count:
            break
    return sources


def _read_log(test: str) -> list[dict]:
    path = OUTPUTS / test / "log.json"
    return json.loads(path.read_text(encoding="utf-8")) if path.is_file() else []


def run_job(job: dict) -> dict:
    """本番(pipeline._generate_split)と同じ:すぐ要る判定 → validator → 名前・説明 → validator。"""
    photo = Path(job["photo"]).read_bytes()
    try:
        check = recognizer.quick_check(photo)
        recognizer.apply_element(check, job["animal"])
        job["usd"] = (check.usage or {}).get("estimated_cost_usd") or 0.0
        first, _ = validate_monster(check.raw, job["animal"], with_design_plan=False)
        job["check"] = {k: first.get(k) for k in ("object_name", "character", "generic_power", "generic_creature",
                                                   "generic_feature", "carrier_object", "object_part")}
        if first["needs_retake"]:
            job["error"] = f"撮り直し:{first['retake_reason']}"
            return job
        if first["character"] == "none":
            job["note"] = "キャラではない(ふつうの物の名前のつけ方)"
        plan = recognizer.choose_plan(job["animal"], simple=True)
        details = recognizer.describe(
            photo, job["animal"], first["object_name"], plan, False, first.get("object_part", ""),
            first["generic_power"], first["character"], first["element"],
            first["generic_creature"], first["generic_feature"], bool(first.get("carrier_object")),
        )
        job["usd"] += (details.usage or {}).get("estimated_cost_usd") or 0.0
        monster, notes = validate_monster({**(check.raw or {}), **(details.raw or {})}, job["animal"],
                                          with_design_plan=False)
        job["monster_name"] = monster["monster_name"]
        job["candidates"] = monster["name_candidates"]   # name・ok・reason(キャラの名前は 伏せてある)
        job["description"] = monster["description"]
        job["description_idea"] = monster.get("description_idea", "")   # 説明文の前の 技の案(2026年12月8日)
        job["element"] = monster["element"]
        job["special_move"] = monster["special_move"]                     # 必殺技の名前(2026年12月8日)
        job["move_candidates"] = monster["special_move_candidates"]
        job["notes"] = [n for n in notes if "名前" in n or "description" in n or "必殺技" in n]
    except Exception as e:   # 1組の失敗で 全体を止めない
        job["error"] = f"{type(e).__name__}: {e}"
    return job


def save_thumbs(jobs: list[dict], out_dir: Path) -> None:
    done = {}
    for job in jobs:
        src = str(job["photo"])
        if src not in done:
            name = f"photo_{len(done) + 1}.jpg"
            with Image.open(src) as im:
                im.thumbnail((360, 360))
                im.convert("RGB").save(out_dir / name, quality=85)
            done[src] = name
        job["thumb"] = done[src]


def write_page(out_dir: Path, jobs: list[dict]) -> Path:
    e = html.escape
    total = sum(j.get("usd", 0.0) for j in jobs)
    rows = []
    for j in jobs:
        c = j.get("check") or {}
        info = "".join(f"<div><b>{e(label)}</b> {e(str(c.get(key) or '—'))}</div>" for label, key in (
            ("物", "object_name"), ("キャラ", "character"), ("力", "generic_power"), ("生き物", "generic_creature"),
            ("特徴", "generic_feature"), ("台の物", "carrier_object")))
        if j.get("error"):
            names = f"<div class=err>{e(j['error'])}</div>"
        elif j.get("candidates") is not None:
            names = "".join(
                f"<div class='{'ok' if x['ok'] else 'ng'}'>{e(x['name'])}"
                f"{'' if x['ok'] else ' <small>(' + e(x['reason']) + ')</small>'}"
                f"{' ★' if x['name'] == j['monster_name'] else ''}</div>" for x in j["candidates"])
            names += f"<p class=desc>{e(j['description'])} <small>({len(j['description'])}字)</small></p>"
            if j.get("description_idea"):
                names += f"<p class=idea>案:{e(j['description_idea'])}</p>"
            # 必殺技の名前の候補(★ = カットインに出るもの。空なら いつもの「物 + タイプの言葉」)
            names += f"<div class=move><b>必殺技({e(j.get('element') or '')})</b>" + "".join(
                f"<div class='{'ok' if x['ok'] else 'ng'}'>{e(x['name'])}"
                f"{'' if x['ok'] else ' <small>(' + e(x['reason']) + ')</small>'}"
                f"{' ★' if x['name'] == j.get('special_move') else ''}</div>"
                for x in j.get("move_candidates") or []) + "</div>"
        else:
            names = f"<details><summary>依頼文</summary><pre>{e(j.get('prompt', ''))}</pre></details>"
        prev = " / ".join(e(n) for n in j.get("prev_names") or []) or "—"
        if j.get("prev_description"):   # 前の説明文(ふつうの物は そのときの result.json。2026年12月8日)
            prev += f"<p class=desc>{e(j['prev_description'])}</p>"
        note = f"<div class=note>{e(j['note'])}</div>" if j.get("note") else ""
        rows.append(f"<tr><td>{j['no']}</td><td><img src='{e(j['thumb'])}'></td><td><b>{e(j['animal'])}</b>{note}</td>"
                    f"<td class=info>{info}</td><td>{names}</td><td class=prev>{prev}</td></tr>")
    page = f"""<!doctype html><meta charset=utf-8><title>名前の試し {e(out_dir.name)}</title>
<style>body{{font-family:sans-serif;margin:16px}}table{{border-collapse:collapse}}td{{border:1px solid #ccc;padding:6px;vertical-align:top}}
img{{width:140px}}.info div{{font-size:13px}}.ok{{font-size:18px;font-weight:bold}}.ng{{color:#999;text-decoration:line-through}}
.err{{color:#c00}}.desc{{font-size:13px;color:#333;max-width:300px}}.prev{{color:#777;font-size:14px}}.note{{color:#a60;font-size:12px}}.move{{margin-top:6px;font-size:15px}}.idea{{font-size:12px;color:#06c;max-width:300px}}
pre{{white-space:pre-wrap;max-width:520px;font-size:12px}}</style>
<h1>モンスター名の試し</h1><p>{len(jobs)}組・料金 約{to_yen(total):.2f}円。★ が選ばれた名前、取り消し線は validator が外した候補。右はしは 前の名前(キャラの写真は 12月2日・ふつうの物は そのときの記録)</p>
<table><tr><th>#</th><th>写真</th><th>動物</th><th>判定</th><th>名前の候補・説明</th><th>前の名前・説明</th></tr>{''.join(rows)}</table>"""
    path = out_dir / "index.html"
    path.write_text(page, encoding="utf-8")
    return path


def main() -> None:
    logging.basicConfig(level=logging.WARNING)
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--dry-run", action="store_true", help="API を呼ばない(料金0円)")
    parser.add_argument("--repeat", type=int, default=1, help="同じ写真を 何回ずつ")
    parser.add_argument("--only", help="使う組の番号(1から)をカンマ区切りで")
    parser.add_argument("--photo", help="写真(画像ファイル か outputs/ のフォルダ)。--animals と組で")
    parser.add_argument("--animals", help="--photo のときの動物(カンマ区切り)")
    parser.add_argument("--recent", type=int, default=0, help="ふつうの物の 新しい写真を N 枚 足す(キャラの写真のあとに)")
    parser.add_argument("--no-character", action="store_true", help="キャラの写真を使わない(--recent だけ)")
    args = parser.parse_args()

    if args.photo:
        path = Path(args.photo)
        path = path / "photo.jpg" if path.is_dir() else path
        sources = [{"photo": path, "animal": a.strip(), "prev_names": []}
                   for a in (args.animals or "ゴリラ").split(",") if a.strip()]
    else:
        sources = [] if args.no_character else default_sources()
        sources += recent_sources(args.recent) if args.recent else []
    if args.only:
        picks = {int(x) for x in args.only.split(",")}
        sources = [s for i, s in enumerate(sources, 1) if i in picks]
    sources = [s for s in sources if Path(s["photo"]).is_file()]
    jobs = [{**s, "no": i + 1} for i, s in enumerate(s for s in sources for _ in range(args.repeat))]
    if not jobs:
        sys.exit("写真が見つかりません")

    out_dir = OUTPUTS / f"name_test_{datetime.now():%Y%m%d_%H%M%S}"
    out_dir.mkdir(parents=True)
    save_thumbs(jobs, out_dir)
    if args.dry_run or is_dry_run():
        for j in jobs:   # 判定がないので 材料は 見本で 依頼文の形だけ見せる
            if args.no_character:   # ふつうの物(はさみの刃を 胸に。説明文の依頼の形を見る。2026年12月8日)
                j["prompt"] = build_describe_prompt(j["animal"], "はさみ", "胸・おなか(よろいのように)", "刃",
                                                    "body", element="土")
            else:   # キャラの物(力・生き物・特徴)
                j["prompt"] = build_describe_prompt(j["animal"], "フィギュア", power="炎", character="clear",
                                                    creature="恐竜", feature="大きなトゲが何列も並ぶ")
    else:
        print(f"{len(jobs)}組を作ります(見こみ 約{len(jobs) * YEN_PER_JOB:.1f}円)")
        with ThreadPoolExecutor(WORKERS) as pool:
            jobs = list(pool.map(run_job, jobs))
    log = [{k: (str(v) if k == "photo" else v) for k, v in j.items()} for j in jobs]
    (out_dir / "log.json").write_text(json.dumps(log, ensure_ascii=False, indent=1), encoding="utf-8")
    page = write_page(out_dir, jobs)
    total = sum(j.get("usd", 0.0) for j in jobs)
    if total:
        append_usage_log(OUTPUTS, {"at": datetime.now().isoformat(timespec="seconds"),
                                   "cost_usd": round(total, 6), "note": f"名前の試し {out_dir.name}"})
    print(f"料金 約{to_yen(total):.2f}円")
    print(page)


if __name__ == "__main__":
    main()
