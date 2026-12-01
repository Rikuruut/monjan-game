# 日報の素材を集める:指定した日(朝5時区切り・日本時間)の
# Claude Code の会話ログ(依頼者が打ったメッセージ)・Git のコミット・控えのフォルダを Markdown で出す。
# 使い方(リポジトリの直下から):
#   generator\.venv\Scripts\python.exe -I .claude\skills\nippou\collect_day.py            # 今日
#   generator\.venv\Scripts\python.exe -I .claude\skills\nippou\collect_day.py 2026-11-30 # その日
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


def collect_messages(target):
    out = []
    for d in LOG_DIRS:
        p = os.path.join(PROJECTS, d)
        for f in os.listdir(p):
            if not f.endswith(".jsonl"):
                continue
            # 前の日より前に終わったログは読まない(速くするため)
            mt = datetime.fromtimestamp(os.path.getmtime(os.path.join(p, f)), JST)
            if day_of(mt) < target:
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
                    if day_of(dt) == target:
                        out.append((dt, f[:8], t))
    return sorted(set(out))


def collect_commits(target):
    since = datetime.combine(target, datetime.min.time(), JST) + timedelta(hours=5)
    until = since + timedelta(days=1)
    r = subprocess.run(["git", "-C", REPO, "log", "--all", "--date=iso-strict",
                        f"--since={since.isoformat()}", f"--until={until.isoformat()}",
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


def fmt_block(a, b, target):
    def f(t):
        return ("翌" if t.date() > target else "") + f"{t.hour}:{t.minute:02d}"
    return f"{f(a)}ごろ" if (b - a) < timedelta(minutes=10) else f"{f(a)}〜{f(b)}"


def main():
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
