"""ゲームPC用の閲覧索引。原本を更新せず、管理画面を開いたときに再構築する。"""
import json
import math
import sqlite3
import threading
from contextlib import closing
from datetime import datetime

from . import config, gallery, operations as ops, printing, storage, sharing

_lock = threading.Lock()

SCHEMA = """
CREATE TABLE IF NOT EXISTS monsters(
    target TEXT PRIMARY KEY, at TEXT, no INTEGER, name TEXT, animal TEXT, object TEXT,
    element TEXT, attack INTEGER, hp INTEGER);
CREATE TABLE IF NOT EXISTS plays(
    id TEXT PRIMARY KEY, at TEXT, mode TEXT, result TEXT, test INTEGER, seconds REAL, target TEXT);
CREATE TABLE IF NOT EXISTS prints(
    target TEXT, attempt INTEGER, at TEXT, status TEXT, hand INTEGER, no INTEGER, name TEXT,
    PRIMARY KEY(target,attempt));
CREATE TABLE IF NOT EXISTS costs(
    line INTEGER PRIMARY KEY, at TEXT, kind TEXT, usd REAL);
CREATE TABLE IF NOT EXISTS refresh(at TEXT, skipped INTEGER, ops_missing INTEGER);
CREATE INDEX IF NOT EXISTS by_creation ON monsters(at);
CREATE INDEX IF NOT EXISTS by_start ON plays(at);
CREATE INDEX IF NOT EXISTS by_print ON prints(at);
CREATE INDEX IF NOT EXISTS by_charge ON costs(at);
"""


def catalog_path():
    return ops.DB.with_name("catalog.sqlite3")


def _time(value):
    dt = datetime.fromisoformat(value)
    if dt.tzinfo:
        dt = dt.astimezone(ops.JST)
    return dt.strftime("%Y-%m-%d %H:%M:%S")


def _load_costs(db):
    log = config.OUTPUTS_DIR / storage.USAGE_LOG_NAME
    skipped = 0
    if not log.exists():
        return 0
    with log.open("rb") as source:
        for line, raw in enumerate(source, 1):
            if not raw.strip():
                continue
            try:
                entry = json.loads(raw)
                usd = entry["cost_usd"]
                if type(usd) not in (float, int) or not math.isfinite(usd) or usd < 0:
                    raise ValueError
                kind = "追加候補" if entry.get("kind") == "candidate" else "通常"
                db.execute("INSERT INTO costs VALUES(?,?,?,?)", (line, _time(entry["at"]), kind, usd))
            except (ValueError, TypeError, KeyError, OverflowError):
                skipped += 1
    return skipped


def _load_ops(db):
    if not ops.DB.is_file():
        return
    # 運営DBは読み取り専用で開く。起動時の初期化・終了未確認への変更は行わない。
    with closing(sqlite3.connect(ops.DB.resolve().as_uri() + "?mode=ro", uri=True)) as source:
        source.row_factory = sqlite3.Row
        source.execute("BEGIN")
        for r in source.execute("SELECT * FROM plays"):
            at = datetime.fromtimestamp(r["started"] / 1000, ops.JST).strftime("%Y-%m-%d %H:%M:%S")
            db.execute("INSERT INTO plays VALUES(?,?,?,?,?,?,?)", (
                r["id"], at, ops.MODES.get(r["mode"], "不明"), ops.RESULTS.get(r["result"], "不明"),
                r["test"], (r["updated"] - r["started"]) / 1000, r["target"]))
        db.executemany("INSERT INTO prints VALUES(?,?,?,?,?,?,?)", source.execute(
            "SELECT target,attempt,day,status,hand,no,name FROM prints"))


def refresh():
    """全件を1トランザクションで入れ替える。失敗時は直前の索引を維持する。"""
    with _lock:
        path = catalog_path()
        path.parent.mkdir(parents=True, exist_ok=True)
        with closing(sqlite3.connect(path)) as db, db:
            db.executescript(SCHEMA)
            db.execute("BEGIN IMMEDIATE")
            for table in ("monsters", "plays", "prints", "costs", "refresh"):
                db.execute(f"DELETE FROM {table}")
            _load_ops(db)
            skipped = _load_costs(db)
            for row in gallery.gallery_entries(config.OUTPUTS_DIR):
                db.execute("""INSERT INTO monsters VALUES(:target,:at,:no,:name,:animal,:object,
                           :element,:attack,:hp)""", sharing.catalog_row(row))
            # 旧版は作品別の最新印刷しか残っていない。運営DBと同じ試行は数えない。
            for file in config.OUTPUTS_DIR.glob("*/print.json"):
                key = file.parent.name
                if not storage.OUTPUT_NAME_PATTERN.fullmatch(key):
                    continue
                kind, job = printing.read_print_state_checked(key)
                if kind != "ok":
                    skipped += 1
                    continue
                try:
                    at = _time(job.get("queued_at") or job.get("finished_at"))
                except (TypeError, ValueError):
                    skipped += 1
                    continue
                db.execute("""INSERT INTO prints VALUES(?,?,?,?,?,?,?)
                    ON CONFLICT(target,attempt) DO UPDATE SET at=excluded.at""",
                    (key, job["count"], at, job["status"], None, job.get("no"), job.get("name", "")))
            db.execute("INSERT INTO refresh VALUES(?,?,?)", (
                datetime.now(ops.JST).strftime("%Y-%m-%d %H:%M:%S"), skipped, not ops.DB.is_file()))


def records(start, end, *, for_sync=False):
    with closing(sqlite3.connect(catalog_path().resolve().as_uri() + "?mode=ro", uri=True)) as db:
        db.row_factory = sqlite3.Row
        db.execute("BEGIN")
        def rows(query):
            result = [dict(r) for r in db.execute(query, (start, end + " 23:59:59"))]
            if not for_sync:
                for row in result:
                    row.pop("_key", None)
            return result

        data = {
            "info": dict(db.execute("SELECT * FROM refresh").fetchone()),
            "monsters": rows("SELECT * FROM monsters WHERE at BETWEEN ? AND ? ORDER BY at DESC,target DESC"),
            "plays": rows("""SELECT p.id AS _key,p.target AS _target,p.at,p.mode,p.result,p.test,p.seconds,m.no,m.name
                FROM plays p LEFT JOIN monsters m ON m.target=p.target
                WHERE p.at BETWEEN ? AND ? ORDER BY p.at DESC"""),
            "prints": rows("""SELECT p.target || ':' || p.attempt AS _key,p.target AS _target,p.at,p.attempt,p.status,p.hand,coalesce(p.no,m.no) no,
                coalesce(nullif(p.name,''),m.name) name FROM prints p LEFT JOIN monsters m ON m.target=p.target
                WHERE p.at BETWEEN ? AND ? ORDER BY p.at DESC"""),
            "costs": rows("SELECT line AS _key,at,kind,usd FROM costs WHERE at BETWEEN ? AND ? ORDER BY at DESC,line DESC"),
        }
    return sharing.apply(data, for_sync)


def change_sharing(target, state, revision):
    with closing(sqlite3.connect(catalog_path().resolve().as_uri()+"?mode=ro", uri=True)) as db:
        db.row_factory = sqlite3.Row
        row = db.execute("SELECT * FROM monsters WHERE target=?", (target,)).fetchone()
        if row is None:
            raise ValueError("作品が見つかりません")
        if state in sharing.LEGACY:
            old = sharing.decisions().get(target)
            if not old or old[0] not in sharing.LEGACY or old[1] != revision:
                raise ValueError("既存Web掲載作品のみ変更できます")
        if state in sharing.SHARED:
            entry = next((e for e in gallery.gallery_entries(config.OUTPUTS_DIR) if e["id"] == target), None)
            if not entry or sharing.catalog_row(entry) != dict(row):
                raise ValueError("作品が変わりました。最新に更新してください")
            if state in sharing.WEB:
                from . import publish
                if publish.web_blocked(entry, publish.read_hidden()):
                    raise ValueError("Web掲載の除外リストまたは番号待ちのため一般公開できません")
        sharing.decide(dict(row), state, revision)
