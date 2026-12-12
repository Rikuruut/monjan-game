"""動物ごとに 前に撮った写真で モンスターの絵を作り、ブラウザで見る一覧のページにする(2026年12月1日)。

どんなモンスターが出るか(崩れ・かたより・似た絵が続くか)を まとめて確かめるための道具。
本番と同じ「短いプロンプト」(simple)・同じ抽選(recognizer.choose_plan)で作る。名前・説明文は作らない。

- 写真は outputs/ に残っている 前の結果の photo.jpg と、そのときの判定(物の名前・パーツ2つ)を使う。
  人が写っているもの・実在のキャラクターの物(EXCLUDED_OBJECTS)は使わない。同じ物は いちばん新しい1枚だけ
- 動物ごとに ちがう物を当て、取り込み方(武器 / 体の部位)は 交互にする
- 途中の絵は作らない(追加の料金をかけない)。料金は outputs/api_usage_log.jsonl に残す
- できたものは outputs/prompt_test_<日時>/(絵・写真の縮小・log.json・index.html)。index.html をブラウザで開く。
  ページでは 1枚ずつ「OK / 微妙 / 崩れ」とメモを残せる(そのブラウザの localStorage)。「まとめをコピー」で文字にできる

使い方(generator/ で):
    .\\.venv\\Scripts\\python.exe -m tools.try_monsters --dry-run                 # API を呼ばない(料金0円)。組み合わせと指示だけのページ
    .\\.venv\\Scripts\\python.exe -m tools.try_monsters                           # 47種類 × 1枚(1枚 約2.6円)
    .\\.venv\\Scripts\\python.exe -m tools.try_monsters --animals タコ,クモ --count 3
    .\\.venv\\Scripts\\python.exe -m tools.try_monsters --html-only outputs\\prompt_test_20261201_180000   # ページだけ作りなおす
"""

from __future__ import annotations

import argparse
import html
import json
import logging
import os
import random
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path

from dotenv import load_dotenv
from PIL import Image

BASE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE_DIR))
load_dotenv(BASE_DIR / ".env", override=True)
os.environ["IMAGE_PARTIAL_IMAGES"] = "0"   # 途中の絵は作らない
for _name in ("FUSION_STYLE", "FUSION_PART", "BACKGROUND"):   # 抽選を本番と同じにする
    os.environ.pop(_name, None)

from app import recognizer  # noqa: E402
from app.animals import ALL_ANIMALS  # noqa: E402
from app.moods import MOOD_KEYS, default_mood, mood_label  # noqa: E402
from app.openai_client import is_dry_run  # noqa: E402
from app.pricing import to_yen  # noqa: E402
from app.prompts import ELEMENTS, body_type, build_image_prompt, element_effect_text  # noqa: E402
from app.storage import append_usage_log, iter_finished_outputs  # noqa: E402

OUTPUTS = BASE_DIR / "outputs"

# 使わない物。2026年12月2日から 写真ごとに判定をやり直し、キャラの物も 本番と同じ守り(顔を描かせない・
# CHARACTER_MODE)を通るので 空にした(前は「ワドルディのぬいぐるみ」「ねこの おもちゃ」を外していた)
EXCLUDED_OBJECTS: tuple[str, ...] = ()

# 1枚の料金の見こみ(円。sunburst / medium / 1024x768。2026年12月1日の実測 2.56〜2.62円)
YEN_PER_IMAGE = 2.6

# いっしょに作る枚数
WORKERS = 3

BODY_TYPE_LABELS = {
    "quadruped": "四本足", "arms": "腕・二本足", "bird": "鳥・翼", "swim": "泳ぐ",
    "shore": "水辺", "mollusk": "軟体", "insect": "昆虫", "arachnid": "8本足",
}

STYLE_LABELS = {"weapon": "武器", "body": "体の部位"}

# タイプが どの段で決まったか(app/element_rule.py)
SOURCE_LABELS = {"object": "物から", "animal": "動物から", "random": "くじ", "forced": "固定"}


def collect_photos() -> list[dict]:
    """前の結果から、使える写真と判定(物の名前・パーツ)を集める。同じ物は いちばん新しいもの。"""
    by_object: dict[str, dict] = {}
    for folder, result in iter_finished_outputs(OUTPUTS, newest_first=True):
        monster = result.get("monster") or {}
        name = (monster.get("object_name") or "").strip()
        photo = OUTPUTS / folder / "photo.jpg"
        if (not name or name in by_object or name in EXCLUDED_OBJECTS
                or monster.get("has_person") or not photo.is_file()):
            continue
        by_object[name] = {
            "folder": folder, "object_name": name,
            "object_part": (monster.get("object_part") or "").strip(),
            "object_sub_part": (monster.get("object_sub_part") or "").strip(),
        }
    return list(by_object.values())


def make_jobs(animals: list, photos: list[dict], count: int, seed: int, shuffle: bool = True,
              elements: list[str] | None = None, moods: list[str] | None = None) -> list[dict]:
    """動物ごとの組み合わせと、本番と同じ抽選の指示を決める(API なし)。

    `elements`(--element)があれば、1枚ずつ 順にそのタイプに固定する(判定のタイプは使わない。2026年12月3日)。
    `moods`(--mood)があれば、1枚ずつ 順にその系統にする(2026年12月12日)。なければ 動物の おすすめ
    (スマホで 選び直さなかったときと同じ)。
    """
    rng = random.Random(seed)
    order = photos[:]
    if shuffle:
        rng.shuffle(order)
    jobs = []
    for i, animal in enumerate(a for a in animals for _ in range(count)):
        photo = order[i % len(order)]
        style = ("weapon", "body")[i % 2]
        os.environ["FUSION_STYLE"] = style
        mood = moods[i % len(moods)] if moods else default_mood(animal.name)
        plan = recognizer.choose_plan(animal.name, simple=True, mood=mood)
        design_plan = {"object_part": photo["object_part"], "object_sub_part": photo["object_sub_part"]}
        plan.apply(design_plan, animal.name)
        element = elements[i % len(elements)] if elements else ""
        prompt = build_image_prompt(animal.name, photo["object_name"], element, design_plan, prompt_style="simple")
        jobs.append({
            "element": element, "element_forced": bool(element), "mood": mood,
            "no": i + 1, "animal": animal.name, "key": animal.key, "category": "",
            "body_type": body_type(animal.name), "style": style,
            "object_name": photo["object_name"], "photo_folder": photo["folder"],
            "fusion": design_plan.get("fusion_part_label", ""),
            "staging": plan.staging, "background_place": plan.background_place,
            "design_plan": design_plan, "prompt": prompt,
        })
    os.environ.pop("FUSION_STYLE", None)
    return jobs


def file_stem(job: dict) -> str:
    return f"{job['no']:02d}_{job['key']}"


def fresh_check(job: dict, photo: bytes) -> dict | None:
    """本番と同じ すぐ要る判定をやり直し、本番(pipeline._generate_split)と同じに 画像生成の引数を作る。

    ※ 2026年12月2日:それまでは 昔の判定(物の名前・パーツ)をそのまま使っていたので、キャラの守りや
      ロゴのパーツの捨て方を通らず、りんごのマーク・表紙の絵が パーツに残った。1枚 約0.1円 増える。
    撮り直しなら None(作らない)。
    """
    from app.recognizer import apply_element, carrier_parts, object_parts, quick_check
    from app.validator import uses_photo, validate_monster

    check = quick_check(photo)
    # 本番と同じ:タイプは 物 → 動物 → くじ(2026年12月3日)。--element で固定したときは あとで上書き
    job["element_source"] = apply_element(check, job["animal"])
    job["object_element"] = (check.raw or {}).get("object_element", "")
    job["check_usd"] = (check.usage or {}).get("estimated_cost_usd") or 0.0
    job["_check_raw"] = check.raw
    first, notes = validate_monster(check.raw, job["animal"], with_design_plan=False)
    job["check"] = {k: first.get(k) for k in ("object_name", "object_part", "object_sub_part", "character",
                                               "logo_shape", "generic_look", "generic_power", "element")}
    if job.get("element_forced"):
        job["element_source"] = "forced"
    else:
        job["element"] = first["element"]
    job["check_notes"] = notes
    if first["needs_retake"]:
        job["error"] = f"撮り直し:{first['retake_reason']}"
        return None
    use_photo = uses_photo(first)
    parts = object_parts(first) if use_photo else {}
    object_name = first["object_name"]
    carrier = "" if use_photo else first.get("carrier_object", "")
    if carrier:
        parts, object_name = carrier_parts(first), carrier
    for key in ("object_part", "object_sub_part"):
        job["design_plan"].pop(key, None)
    job["design_plan"].update(parts)
    job["object_name"] = object_name
    job["_first"] = first
    return dict(
        use_photo=use_photo, generic_look=first["generic_look"], generic_feature=first["generic_feature"],
        feature_place=first["feature_place"], generic_power=first["generic_power"],
        generic_creature=first["generic_creature"], carrier_object=carrier,
        signature_mark=first["signature_mark"], signature_from=first["signature_from"],
        character=first["character"], logo_shape=first["logo_shape"],
    )


def describe_one(job: dict, photo: bytes) -> None:
    """本番と同じ 名前・説明を作り、validator を通した 名前・説明を job に残す(--describe。1回 約0.2円)。"""
    from types import SimpleNamespace

    from app.recognizer import describe
    from app.validator import validate_monster

    first = job["_first"]
    plan = SimpleNamespace(fusion_part=job["design_plan"].get("fusion_part"),
                           fusion_style=job["design_plan"].get("fusion_style"),
                           mood=job.get("mood", "cool"))
    details = describe(photo, job["animal"], job["object_name"], plan, False,
                       job["design_plan"].get("object_part", ""), first["generic_power"], first["character"],
                       job["element"])
    job["describe_usd"] = (details.usage or {}).get("estimated_cost_usd") or 0.0
    monster, notes = validate_monster({**(job["_check_raw"] or {}), **(details.raw or {})}, job["animal"],
                                      with_design_plan=False)
    job["monster_name"] = monster["monster_name"]
    job["name_candidates"] = [c["name"] for c in monster["name_candidates"]]
    job["description"] = monster["description"]
    job["describe_notes"] = [n for n in notes if "名前" in n or "description" in n]


def generate_one(gen, job: dict, out_dir: Path) -> dict:
    """判定をやり直してから 1枚作って保存する。失敗しても止めず、エラーを残す。"""
    photo = (OUTPUTS / job["photo_folder"] / "photo.jpg").read_bytes()
    try:
        kwargs = fresh_check(job, photo)
        if kwargs is None:
            print(f"  {job['no']:02d} {job['animal']}: {job['error']}", flush=True)
            return job
        if job.get("describe"):
            describe_one(job, photo)
        r = gen.generate(photo, job["animal"], job["object_name"], job["element"], job["design_plan"], **kwargs)
    except Exception as e:   # コンテンツフィルターなど。同じ入力ではやり直さない
        job["error"] = f"{type(e).__name__}: {e}"
        print(f"  {job['no']:02d} {job['animal']}: 失敗 {job['error']}", flush=True)
        return job
    (out_dir / f"{file_stem(job)}.png").write_bytes(r.image_bytes)
    job["seconds"] = round(r.elapsed_seconds, 1)
    job["cost_usd"] = r.usage.get("estimated_cost_usd") or 0.0
    job["prompt"] = r.prompt
    print(f"  {job['no']:02d} {job['animal']} × {job['object_name']}  {r.elapsed_seconds:.0f}秒", flush=True)
    return job


def save_photo_thumbs(jobs: list[dict], out_dir: Path) -> None:
    """ページに出す 写真の縮小(元の写真は outputs/ の各フォルダのまま)。"""
    for folder in {j["photo_folder"] for j in jobs}:
        dest = out_dir / f"photo_{folder}.jpg"
        if not dest.exists():
            img = Image.open(OUTPUTS / folder / "photo.jpg").convert("RGB")
            img.thumbnail((240, 240))
            img.save(dest, quality=85)


# ----------------------------------------------------------------------
# 一覧のページ
# ----------------------------------------------------------------------
PAGE_STYLE = """
:root { --bg:#f6f3ec; --card:#fff; --ink:#2b2620; --sub:#6d655a; --line:#e3ddd1;
  --ok:#2f8f4e; --meh:#c98a12; --bad:#d0423b; --accent:#3b6fd8; }
@media (prefers-color-scheme: dark) { :root { --bg:#1b1916; --card:#262320; --ink:#eee8de; --sub:#a59d90; --line:#3a352f; } }
* { box-sizing:border-box; }
body { margin:0; background:var(--bg); color:var(--ink); font:14px/1.6 "Yu Gothic UI","Meiryo",sans-serif; }
header { position:sticky; top:0; z-index:2; background:var(--bg); border-bottom:1px solid var(--line); padding:12px 16px; }
h1 { font-size:18px; margin:0 0 6px; }
.meta { color:var(--sub); font-size:12px; }
.bar { display:flex; flex-wrap:wrap; gap:6px; margin-top:8px; align-items:center; }
.bar button, .mark button { border:1px solid var(--line); background:var(--card); color:var(--ink);
  border-radius:999px; padding:4px 12px; cursor:pointer; font:inherit; }
.bar select { border:1px solid var(--line); background:var(--card); color:var(--ink); border-radius:999px; padding:4px 10px; font:inherit; }
.bar button[aria-pressed=true] { background:var(--ink); color:var(--bg); }
.count { margin-left:auto; color:var(--sub); font-size:12px; }
main { display:grid; grid-template-columns:repeat(auto-fill,minmax(360px,1fr)); gap:14px; padding:16px; }
.card { background:var(--card); border:1px solid var(--line); border-radius:12px; overflow:hidden; display:flex; flex-direction:column; }
.card[data-mark=ok] { box-shadow:0 0 0 3px var(--ok); }
.card[data-mark=meh] { box-shadow:0 0 0 3px var(--meh); }
.card[data-mark=bad] { box-shadow:0 0 0 3px var(--bad); }
.pic { position:relative; aspect-ratio:4/3; background:#0002; cursor:zoom-in; }
.pic img { width:100%; height:100%; object-fit:cover; display:block; }
.pic .photo { position:absolute; right:8px; bottom:8px; width:72px; height:72px; object-fit:cover;
  border:2px solid #fff; border-radius:8px; box-shadow:0 2px 6px #0006; }
.pic .err { position:absolute; inset:0; display:grid; place-items:center; padding:16px; color:var(--bad); text-align:center; }
.body { padding:10px 12px 12px; display:flex; flex-direction:column; gap:6px; }
.title { font-weight:700; font-size:15px; }
.no { color:var(--sub); font-weight:400; margin-right:4px; }
.tags { display:flex; flex-wrap:wrap; gap:4px; }
.tag { font-size:11px; padding:1px 8px; border-radius:999px; background:var(--bg); border:1px solid var(--line); color:var(--sub); }
dl { margin:0; display:grid; grid-template-columns:auto 1fr; gap:2px 8px; font-size:12px; }
dt { color:var(--sub); }
dd { margin:0; }
details { font-size:12px; color:var(--sub); }
pre { white-space:pre-wrap; font:12px/1.5 inherit; background:var(--bg); padding:8px; border-radius:8px; color:var(--ink); }
.mark { display:flex; gap:6px; }
.mark button[data-v=ok][aria-pressed=true] { background:var(--ok); color:#fff; border-color:var(--ok); }
.mark button[data-v=meh][aria-pressed=true] { background:var(--meh); color:#fff; border-color:var(--meh); }
.mark button[data-v=bad][aria-pressed=true] { background:var(--bad); color:#fff; border-color:var(--bad); }
textarea { width:100%; min-height:44px; resize:vertical; font:inherit; font-size:12px; color:var(--ink);
  background:var(--bg); border:1px solid var(--line); border-radius:8px; padding:6px 8px; }
dialog { border:none; padding:0; background:transparent; max-width:96vw; max-height:96vh; }
dialog::backdrop { background:#000c; }
dialog img { max-width:96vw; max-height:96vh; display:block; border-radius:8px; }
@media (max-width:420px) { main { grid-template-columns:1fr; padding:16px; } }
"""

PAGE_SCRIPT = """
const KEY = 'monjan-try-' + document.body.dataset.run;
let marks = {};
try { marks = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { marks = {}; }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(marks)); } catch (e) {} };
const cards = [...document.querySelectorAll('.card')];
function paint(card) {
  const m = marks[card.dataset.no] || {};
  card.dataset.mark = m.v || '';
  card.querySelectorAll('.mark button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === m.v)));
  card.querySelector('textarea').value = m.memo || '';
}
cards.forEach(card => {
  paint(card);
  card.querySelectorAll('.mark button').forEach(b => b.addEventListener('click', () => {
    const m = marks[card.dataset.no] || {};
    m.v = m.v === b.dataset.v ? '' : b.dataset.v;
    marks[card.dataset.no] = m; save(); paint(card); applyFilter();
  }));
  card.querySelector('textarea').addEventListener('input', e => {
    const m = marks[card.dataset.no] || {};
    m.memo = e.target.value; marks[card.dataset.no] = m; save();
  });
});
let filter = 'all', typeFilter = 'all';
function applyFilter() {
  let shown = 0;
  cards.forEach(card => {
    const v = (marks[card.dataset.no] || {}).v || '';
    const ok = (filter === 'all' || (filter === 'none' ? !v : v === filter))
      && (typeFilter === 'all' || card.dataset.type === typeFilter);
    card.hidden = !ok; if (ok) shown++;
  });
  const n = k => cards.filter(c => ((marks[c.dataset.no] || {}).v || '') === k).length;
  document.querySelector('.count').textContent =
    `表示 ${shown} / ${cards.length} 枚 ・ OK ${n('ok')} ・ 微妙 ${n('meh')} ・ 崩れ ${n('bad')} ・ 未チェック ${n('')}`;
}
document.querySelectorAll('[data-filter]').forEach(b => b.addEventListener('click', () => {
  filter = b.dataset.filter;
  document.querySelectorAll('[data-filter]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  applyFilter();
}));
document.querySelector('#type').addEventListener('change', e => { typeFilter = e.target.value; applyFilter(); });
document.querySelector('#copy').addEventListener('click', async () => {
  const label = { ok: 'OK', meh: '微妙', bad: '崩れ' };
  const lines = cards.map(c => {
    const m = marks[c.dataset.no] || {};
    if (!m.v && !m.memo) return null;
    return `${c.dataset.no}. ${c.dataset.title} [${label[m.v] || '-'}] ${m.memo || ''}`.trim();
  }).filter(Boolean);
  const text = lines.join('\\n') || '(まだ印がありません)';
  try { await navigator.clipboard.writeText(text); alert('コピーしました(' + lines.length + '件)'); }
  catch (e) { prompt('コピーしてください', text); }
});
const dlg = document.querySelector('dialog');
document.querySelectorAll('.pic img:not(.photo)').forEach(img => img.addEventListener('click', () => {
  dlg.querySelector('img').src = img.src; dlg.showModal();
}));
dlg.addEventListener('click', () => dlg.close());
applyFilter();
"""


def write_page(out_dir: Path, jobs: list[dict], note: str) -> Path:
    e = html.escape
    types = sorted({j["body_type"] for j in jobs}, key=list(BODY_TYPE_LABELS).index)
    cards = []
    for j in jobs:
        st = j.get("staging") or {}
        title = f"{j['animal']} × {j['object_name']}"
        pic = (f'<div class="err">失敗:{e(j["error"])}</div>' if j.get("error")
               else f'<img src="{file_stem(j)}.png" alt="{e(title)}" loading="lazy">'
               if (out_dir / f"{file_stem(j)}.png").exists() else '<div class="err">(まだ作っていない)</div>')
        scene = st.get("scene") or "(時間帯なし)"
        cards.append(f"""
<article class="card" data-no="{j['no']}" data-type="{e(j['body_type'])}" data-title="{e(title)}">
  <div class="pic">{pic}<img class="photo" src="photo_{e(j['photo_folder'])}.jpg" alt="写真:{e(j['object_name'])}"></div>
  <div class="body">
    <div class="title"><span class="no">{j['no']:02d}</span>{e(title)}</div>
    <div class="tags"><span class="tag">{e(BODY_TYPE_LABELS.get(j['body_type'], j['body_type']))}</span>
      <span class="tag">{e(STYLE_LABELS.get(j['style'], j['style']))}</span>
      <span class="tag">{e(mood_label(j.get('mood')))}</span>
      {f'<span class="tag">{e(j["element"])}タイプ({e(SOURCE_LABELS.get(j.get("element_source", ""), "?"))})</span>' if j.get('element') else ''}</div>
    <dl>
      {f"<dt>エフェクト</dt><dd>{e(element_effect_text(j['animal'], j['element']) or 'なし')}</dd>" if j.get('element') else ''}
      <dt>取り込み</dt><dd>{e(j.get('fusion', ''))}</dd>
      <dt>ポーズ</dt><dd>{e(st.get('pose', ''))} ・ {e(st.get('view', ''))} ・ {e(st.get('expression', ''))}</dd>
      <dt>背景</dt><dd>{e(scene)} の {e(j.get('background_place') or '')}</dd>
      {f"<dt>名前</dt><dd>{e(j['monster_name'])}({e(' / '.join(j.get('name_candidates') or []))})</dd>" if j.get('monster_name') else ''}
      {f"<dt>説明</dt><dd>{e(j['description'])}</dd>" if j.get('description') else ''}
    </dl>
    <div class="mark"><button data-v="ok">OK</button><button data-v="meh">微妙</button><button data-v="bad">崩れ</button></div>
    <textarea placeholder="メモ(例:足が5本・物が分からない)"></textarea>
    <details><summary>送ったプロンプト</summary><pre>{e(j['prompt'])}</pre></details>
  </div>
</article>""")
    options = "".join(f'<option value="{t}">{e(BODY_TYPE_LABELS.get(t, t))}</option>' for t in types)
    page = f"""<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>モンスター確認</title><style>{PAGE_STYLE}</style></head>
<body data-run="{e(out_dir.name)}">
<header>
  <h1>モンスター確認 <span class="meta">{e(out_dir.name)}</span></h1>
  <div class="meta">{e(note)}</div>
  <div class="bar">
    <button data-filter="all" aria-pressed="true">全部</button>
    <button data-filter="none">未チェック</button>
    <button data-filter="bad">崩れ</button>
    <button data-filter="meh">微妙</button>
    <button data-filter="ok">OK</button>
    <select id="type"><option value="all">型:すべて</option>{options}</select>
    <button id="copy">まとめをコピー</button>
    <span class="count"></span>
  </div>
</header>
<main>{''.join(cards)}</main>
<dialog><img alt=""></dialog>
<script>{PAGE_SCRIPT}</script>
</body></html>"""
    path = out_dir / "index.html"
    path.write_text(page, encoding="utf-8")
    return path


def page_note(jobs: list[dict]) -> str:
    done = [j for j in jobs if "cost_usd" in j]
    yen = to_yen(sum(j["cost_usd"] for j in done)) or 0
    failed = sum(1 for j in jobs if j.get("error"))
    return (f"{len(jobs)}枚(できた {len(done)}・失敗 {failed})・料金 約{yen:.1f}円・"
            "写真は右下の小さな絵・絵を押すと大きく見られる・印はこのブラウザに残る")


def main() -> None:
    logging.basicConfig(level=logging.WARNING)
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--animals", help="動物名をカンマ区切りで(既定:スマホの一覧の全部)")
    parser.add_argument("--count", type=int, default=1, help="動物ごとの枚数(既定 1)")
    parser.add_argument("--seed", type=int, default=None, help="写真の割り当ての乱数の種")
    parser.add_argument("--describe", action="store_true", help="名前・説明も作る(本番と同じ。1枚 約0.2円 増える)")
    parser.add_argument("--photos", help="使う写真の outputs/ のフォルダ名をカンマ区切りで(この順に 動物へ当てる)")
    parser.add_argument("--element", help="タイプをカンマ区切りで(1枚ずつ順に固定。例:火,雷。既定:判定のタイプ)")
    parser.add_argument("--mood", help="系統をカンマ区切りで(1枚ずつ順に。cool・cute・scary。既定:動物の おすすめ)")
    parser.add_argument("--dry-run", action="store_true", help="API を呼ばない(組み合わせと指示だけのページ)")
    parser.add_argument("--html-only", metavar="DIR", help="log.json からページだけ作りなおす")
    args = parser.parse_args()

    if args.html_only:
        out_dir = Path(args.html_only).resolve()
        jobs = json.loads((out_dir / "log.json").read_text(encoding="utf-8"))
        print(write_page(out_dir, jobs, page_note(jobs)))
        return

    animals = list(ALL_ANIMALS)
    if args.animals:
        wanted = [w.strip() for w in args.animals.split(",") if w.strip()]
        unknown = [w for w in wanted if w not in {a.name for a in animals}]
        if unknown:
            raise SystemExit(f"一覧にない動物:{', '.join(unknown)}")
        animals = [a for a in animals if a.name in wanted]
    photos = collect_photos()
    if args.photos:
        wanted = [w.strip() for w in args.photos.split(",") if w.strip()]
        by_folder = {p["folder"]: p for p in photos}
        # 同じ物の古い写真(collect_photos は 新しい1枚だけ集める)も、フォルダを指定すれば使える
        for w in wanted:
            if w not in by_folder and (OUTPUTS / w / "photo.jpg").is_file():
                by_folder[w] = {"folder": w, "object_name": "(判定し直す)", "object_part": "", "object_sub_part": ""}
        missing = [w for w in wanted if w not in by_folder]
        if missing:
            raise SystemExit(f"使える写真がない フォルダ:{', '.join(missing)}")
        photos = [by_folder[w] for w in wanted]
    if not photos:
        raise SystemExit("使える写真が outputs/ にありません")
    seed = args.seed if args.seed is not None else random.randrange(10**6)
    elements = [w.strip() for w in (args.element or "").split(",") if w.strip()]
    unknown = [w for w in elements if w not in ELEMENTS]
    if unknown:
        raise SystemExit(f"タイプにない:{', '.join(unknown)}(使えるのは {' '.join(ELEMENTS)})")
    moods = [w.strip().lower() for w in (args.mood or "").split(",") if w.strip()]
    unknown = [w for w in moods if w not in MOOD_KEYS]
    if unknown:
        raise SystemExit(f"系統にない:{', '.join(unknown)}(使えるのは {' '.join(MOOD_KEYS)})")
    jobs = make_jobs(animals, photos, max(1, args.count), seed, shuffle=not args.photos, elements=elements,
                     moods=moods)

    for job in jobs:
        job["describe"] = args.describe
    out_dir = OUTPUTS / f"prompt_test_{datetime.now():%Y%m%d_%H%M%S}"
    out_dir.mkdir(parents=True)
    save_photo_thumbs(jobs, out_dir)
    print(f"{len(jobs)}枚・写真 {len(photos)}種類・種 {seed}・見こみ 約{len(jobs) * YEN_PER_IMAGE:.0f}円 → {out_dir}")

    if not args.dry_run:
        if is_dry_run():
            raise SystemExit(".env が からうち(DRY_RUN=true)です。API を呼ぶときは false にしてください")
        from app.generator import get_generator
        gen = get_generator()
        with ThreadPoolExecutor(max_workers=WORKERS) as pool:
            jobs = list(pool.map(lambda j: generate_one(gen, j, out_dir), jobs))
        total = sum(j.get("cost_usd", 0.0) + j.get("check_usd", 0.0) + j.get("describe_usd", 0.0) for j in jobs)
        for job in jobs:   # 判定の生の答え(キャラの名前が入りうる)は log.json に残さない
            job.pop("_check_raw", None)
            job.pop("_first", None)
        if total:
            append_usage_log(OUTPUTS, {"at": datetime.now().isoformat(timespec="seconds"),
                                       "cost_usd": round(total, 6), "note": f"モンスター確認 {out_dir.name}"})

    (out_dir / "log.json").write_text(json.dumps(jobs, ensure_ascii=False, indent=1), encoding="utf-8")
    print(page_note(jobs))
    print(write_page(out_dir, jobs, page_note(jobs)))


if __name__ == "__main__":
    main()
