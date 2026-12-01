# 日報の素材を集める:指定した日(朝5時区切り・日本時間)の
# Claude Code の会話ログ(依頼者が打ったメッセージ)・Git のコミット・控えのフォルダを Markdown で出す。
# 合計時間(時間帯の長さの合計)と、API の料金(その日・これまでの合計)も出す。
# 使い方(リポジトリの直下から):
#   generator\.venv\Scripts\python.exe -I .claude\skills\nippou\collect_day.py            # 今日
#   generator\.venv\Scripts\python.exe -I .claude\skills\nippou\collect_day.py 2026-11-30 # その日
#   generator\.venv\Scripts\python.exe -I .claude\skills\nippou\collect_day.py --summary  # 全部の日の時間と料金の表
# 読むだけで、何も書きかえない。
import json, os, re, subprocess, sys
from datetime import datetime, timedelta, timezone, date

JST = timezone(timedelta(hours=9))
REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", ".."))
PROJECTS = os.path.join(os.path.expanduser("~"), ".claude", "projects")
# このゲームの会話ログのフォルダ(元の撮影側の試作もふくむ)
LOG_DIRS = [d for d in os.listdir(PROJECTS) if "monjan" in d.lower()] if os.path.isdir(PROJECTS) else []

AUTO = re.compile(r"^\s*<(system-reminder|task-notification|command-|local-command|bash-|user-prompt-submit)", re.I)
GAP = timedelta(hours=1)   # これより長く間があいたら 別の時間帯
FIRST_DAY = date(2026, 10, 28)   # 作り始めた日(--summary はここから)
# API の料金の記録(1行 = 1回。cost_usd)。11月2日までは 元の試作のフォルダ、そのあとは generator/outputs/
USAGE_LOGS = [
    os.path.join(REPO, "generator", "outputs", "api_usage_log.jsonl"),
    os.path.join(os.path.dirname(REPO), "monjan-prototype", "outputs", "api_usage_log.jsonl"),
]
YEN_PER_USD = 150.0   # generator/app/pricing.py と同じ換算


def day_of(dt):
    """朝5時区切りの日付(0〜5時は前の日)"""
    return (dt - timedelta(hours=5)).date()


def text_of(msg):
    c = msg.get("content")
    if isinstance(c, str):
        return c
    if isinstance(c, list):
        parts = []
        for p in c:
            if not isinstance(p, dict):
                continue
            if p.get("type") == "tool_result":
                return None
            if p.get("type") == "text":
                parts.append(p.get("text", ""))
        return "\n".join(parts)
    return None


def clean(t):
    t = re.sub(r"<system-reminder>.*?</system-reminder>", "", t, flags=re.S)
    t = re.sub(r"<ide_[a-z_]+>.*?</ide_[a-z_]+>", "", t, flags=re.S)
    t = re.sub(r"<pasted_content[^>]*>.*?</pasted_content[^>]*>", "[貼り付け]", t, flags=re.S)
    return t.strip()


def is_noise(t):
    return (not t or t.startswith("[Request interrupted") or "Caveat:" in t[:30]
            or t.startswith("This session is being continued")
            or "日報" in t or t.startswith("/nippou"))  # 日報づくりそのものの指示は入れない


def collect_messages(target=None):
    """依頼者のメッセージ。target が None なら全部の日(日付は (dt, …) の dt から day_of で出す)"""
    out = []
    for d in LOG_DIRS:
        p = os.path.join(PROJECTS, d)
        for f in os.listdir(p):
            if not f.endswith(".jsonl"):
                continue
            # 前の日より前に終わったログは読まない(速くするため)
            mt = datetime.fromtimestamp(os.path.getmtime(os.path.join(p, f)), JST)
            if target is not None and day_of(mt) < target:
                continue
            with open(os.path.join(p, f), encoding="utf-8", errors="replace") as fh:
                for line in fh:
                    if '"type":"user"' not in line:
                        continue
                    try:
                        o = json.loads(line)
                    except Exception:
                        continue
                    if o.get("type") != "user" or o.get("isSidechain") or o.get("isMeta"):
                        continue
                    t = text_of(o.get("message", {}))
                    if not t or AUTO.match(t):
                        continue
                    t = clean(t)
                    if is_noise(t):
                        continue
                    dt = datetime.fromisoformat(o["timestamp"].replace("Z", "+00:00")).astimezone(JST)
                    if target is None or day_of(dt) == target:
                        out.append((dt, f[:8], t))
    return sorted(set(out))


def collect_commits(target=None):
    """コミット。target が None なら全部の日"""
    span = []
    if target is not None:
        since = datetime.combine(target, datetime.min.time(), JST) + timedelta(hours=5)
        span = [f"--since={since.isoformat()}", f"--until={(since + timedelta(days=1)).isoformat()}"]
    r = subprocess.run(["git", "-C", REPO, "log", "--all", "--date=iso-strict", *span,
                        "--pretty=%ad\t%h\t%D\t%s"],
                       capture_output=True, text=True, encoding="utf-8")
    out = []
    for ln in r.stdout.splitlines():
        ad, h, refs, s = ln.split("\t", 3)
        out.append((datetime.fromisoformat(ad).astimezone(JST), h, refs, s))
    return sorted(out)


def collect_archive(target):
    p = os.path.join(REPO, "generator", "archive")
    key = target.strftime("%Y%m%d") + "_"
    return sorted(n[len(key):] for n in os.listdir(p) if n.startswith(key)) if os.path.isdir(p) else []


def time_blocks(ts):
    ts = sorted(ts)
    if not ts:
        return []
    blocks, s, e = [], ts[0], ts[0]
    for t in ts[1:]:
        if t - e > GAP:
            blocks.append((s, e))
            s = t
        e = t
    blocks.append((s, e))
    return blocks


def total_minutes(blocks):
    return round(sum((b - a).total_seconds() for a, b in blocks) / 60)


def fmt_minutes(m):
    h, mm = divmod(m, 60)
    return (f"{h}時間" if h else "") + (f"{mm}分" if mm or not h else "")


def collect_costs():
    """API の料金の記録を (日本時間, ドル) で全部。2つのログの重なりは1回に数える"""
    seen = set()
    for path in USAGE_LOGS:
        if not os.path.isfile(path):
            continue
        with open(path, encoding="utf-8", errors="replace") as fh:
            for line in fh:
                try:
                    o = json.loads(line)
                    at = datetime.fromisoformat(o["at"])
                    usd = float(o.get("cost_usd") or 0)
                except Exception:
                    continue
                at = at.replace(tzinfo=JST) if at.tzinfo is None else at.astimezone(JST)   # 記録は日本時間
                if (at, usd) not in seen:
                    seen.add((at, usd))
    return sorted(seen)


def cost_of_day(costs, target):
    """(その日の円・回数, その日までの合計の円)"""
    day = [u for at, u in costs if day_of(at) == target]
    upto = [u for at, u in costs if day_of(at) <= target]
    return round(sum(day) * YEN_PER_USD), len(day), round(sum(upto) * YEN_PER_USD)


def fmt_block(a, b, target):
    def f(t):
        return ("翌" if t.date() > target else "") + f"{t.hour}:{t.minute:02d}"
    return f"{f(a)}ごろ" if (b - a) < timedelta(minutes=10) else f"{f(a)}〜{f(b)}"


def summary():
    """全部の日の 時間帯・合計時間・料金 の表(日報の一覧表・見出しの下の行を そろえるとき)"""
    costs = collect_costs()
    msg_days = {day_of(m[0]) for m in collect_messages()}
    stamps = [m[0] for m in collect_messages()] + [c[0] for c in collect_commits()]
    days = sorted({day_of(t) for t in stamps} | {day_of(at) for at, _ in costs})
    days = [d for d in days if d >= FIRST_DAY]
    all_min = 0
    print("| 日付 | 時間帯 | 合計時間 | 料金(その日) | 料金(これまで) | 会話ログ |")
    print("|---|---|---|---|---|---|")
    for d in days:
        blocks = time_blocks([t for t in stamps if day_of(t) == d])
        mins = total_minutes(blocks)
        all_min += mins
        yen, n, cum = cost_of_day(costs, d)
        w = "月火水木金土日"[d.weekday()]
        print(f"| {d.month}/{d.day}({w}) | {'・'.join(fmt_block(a, b, d) for a, b in blocks) or '-'} "
              f"| {fmt_minutes(mins)} | 約{yen}円({n}回) | 約{cum}円 | {'あり' if d in msg_days else 'なし'} |")
    print()
    print(f"合計時間: {fmt_minutes(all_min)}(日数 {len(days)})")
    print(f"料金の合計: 約{round(sum(u for _, u in costs) * YEN_PER_USD)}円({len(costs)}回)")


def main():
    if len(sys.argv) > 1 and sys.argv[1] == "--summary":
        summary()
        return
    if len(sys.argv) > 1:
        target = date.fromisoformat(sys.argv[1])
    else:
        target = day_of(datetime.now(JST))
    msgs = collect_messages(target)
    commits = collect_commits(target)
    arch = collect_archive(target)
    blocks = time_blocks([m[0] for m in msgs] + [c[0] for c in commits])

    w = "月火水木金土日"[target.weekday()]
    print(f"# {target}({w}) の素材")
    print("時間帯: " + ("・".join(fmt_block(a, b, target) for a, b in blocks) if blocks else "(記録なし)"))
    print(f"合計時間: {fmt_minutes(total_minutes(blocks))}(時間帯の長さの合計。待ち時間をふくむ)")
    yen, n, cum = cost_of_day(collect_costs(), target)
    print(f"API の料金: この日 約{yen}円({n}回)/これまでの合計 約{cum}円")
    print(f"会話ログのフォルダ: {', '.join(LOG_DIRS) or '(なし)'}")
    if arch:
        print("控えのフォルダ(作り直す前): " + ", ".join(arch))
    print("\n## コミット")
    for dt, h, refs, s in commits:
        print(f"- {dt:%H:%M} {h} {s}" + (f"  [{refs}]" if refs else ""))
    if not commits:
        print("(なし)")
    print("\n## 依頼者のメッセージ(長いものは頭の400字)")
    for dt, sid, t in msgs:
        print(f"- {dt:%H:%M} ({sid}) " + re.sub(r"\s+", " ", t)[:400])
    if not msgs:
        print("(なし)")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
