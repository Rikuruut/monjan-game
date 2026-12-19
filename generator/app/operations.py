"""展示運営の記録。管理端末がなくてもゲームPCだけで保存する。"""
from __future__ import annotations

import json
import logging
import os
import sqlite3
import time
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone

from . import config

JST = timezone(timedelta(hours=9))
DB = config.BASE_DIR / "operations" / "records.sqlite3"
MODES = {"full": "フル体験", "cardOnly": "カード作成のみ", "battleOnly": "再戦"}
STAGES = {"intro": "導入", "s1": "撮影待ち", "s2": "写真確認", "s3": "合体",
          "s4": "誕生・選択", "retry": "撮り直し", "howto": "遊び方", "battle": "1戦目",
          "boss": "ボス戦", "result": "結果", "card": "カードゲット", "error": "要確認"}
RESULTS = {"done": "完了", "active": "進行中", "abort": "中断", "lost": "終了未確認", "test": "テスト"}
fault = False


def enabled():
    return os.getenv("MONJAN_OPS") == "1"


def day(ms=None):
    return datetime.fromtimestamp((ms if ms is not None else now()) / 1000, JST).date().isoformat()


def now():
    return int(time.time() * 1000)


@contextmanager
def database():
    DB.parent.mkdir(exist_ok=True, parents=True)
    db = sqlite3.connect(DB, timeout=0.3)
    db.row_factory = sqlite3.Row
    try:
        with db:
            yield db
    finally:
        db.close()


def failure():
    global fault
    fault = True
    logging.getLogger(__name__).exception("運営記録の更新に失敗しました")


def initialize():
    global fault
    fault = False
    try:
        with database() as db:
            db.executescript("""
            PRAGMA journal_mode=WAL;
            CREATE TABLE IF NOT EXISTS plays(
                id TEXT PRIMARY KEY, day TEXT, mode TEXT, started INTEGER, updated INTEGER,
                seq INTEGER, stage TEXT, since INTEGER, result TEXT, durations TEXT,
                target TEXT, test INTEGER, requested INTEGER);
            CREATE INDEX IF NOT EXISTS by_day ON plays(day, started);
            CREATE TABLE IF NOT EXISTS prints(
                id INTEGER PRIMARY KEY, target TEXT, attempt INTEGER, day TEXT, status TEXT,
                name TEXT, no INTEGER, missing INTEGER, hand INTEGER DEFAULT 0, version INTEGER DEFAULT 0,
                UNIQUE(target, attempt));
            CREATE TABLE IF NOT EXISTS changes(
                job INTEGER, version INTEGER, action INTEGER, at INTEGER, PRIMARY KEY(job,version));
            """)
            db.execute("UPDATE plays SET result='lost' WHERE result='active'")
    except Exception:
        failure()


def reconcile(read_state):
    # 印刷履歴を書いた直後に電源が落ちても、次の起動で途中の記録を照合する。
    if not enabled():
        return
    try:
        with database() as db:
            pending = db.execute("""SELECT target,attempt FROM prints WHERE status IN
                                 ('queued','waiting_no','making','sending')""").fetchall()
        for row in pending:
            kind, state = read_state(row["target"])
            if (kind == "ok" and state and state["count"] == row["attempt"]
                    and state["status"] in ("sent", "saved", "failed")):
                print_event(state)
            else:
                with database() as db:
                    db.execute("UPDATE prints SET status='failed' WHERE target=? AND attempt=?",
                               (row["target"], row["attempt"]))
    except Exception:
        failure()


def record(event, target, test):
    # 各通知が開始からの内訳を持つ。遅れて届いた古い通知で画面を戻さない。
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        previous = db.execute("SELECT * FROM plays WHERE id=?", (event.id,)).fetchone()
        if previous and (previous["seq"] >= event.seq or previous["result"] not in ("active", "lost")):
            return
        result = event.result
        if result == "active" and db.execute("SELECT 1 FROM plays WHERE started>? LIMIT 1", (event.started,)).fetchone():
            result = "lost"
        db.execute("UPDATE plays SET result='lost' WHERE result='active' AND started<?", (event.started,))
        db.execute("""INSERT OR REPLACE INTO plays VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                   (event.id, day(event.started), event.mode, event.started, event.at, event.seq,
                    event.stage, event.since, result, json.dumps(event.durations), target,
                    bool(test or (previous and previous["test"])), event.requested))


def print_event(job):
    if not enabled() or job.get("kind") in ("back", "calib"):
        return
    try:
        with database() as db:
            db.execute("""INSERT INTO prints(target,attempt,day,status,name,no,missing) VALUES(?,?,?,?,?,?,?)
                ON CONFLICT(target,attempt) DO UPDATE SET status=excluded.status,no=excluded.no,
                missing=excluded.missing, name=excluded.name""",
                       (job["output_dir"], job["count"], (job.get("queued_at") or day())[:10],
                        job["status"], job.get("name", ""), job.get("no"), int(bool(job.get("number_missing")))))
    except Exception:
        failure()


def handoff(job, version, action):
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute("SELECT * FROM prints WHERE id=?", (job,)).fetchone()
        if not row or row["status"] not in ("sent", "failed") or row["version"] != version:
            return False
        # 0 未確認、1 手渡し待ち、2 完了、3 排紙なしを確認
        moves = {0: [1], 1: [0, 2], 2: [1], 3: [0]}
        if row["status"] == "failed":
            moves[0].append(3)
        if action not in moves[row["hand"]]:
            return False
        db.execute("UPDATE prints SET hand=?, version=version+1 WHERE id=?", (action, job))
        db.execute("INSERT INTO changes VALUES(?,?,?,?)", (job, version, action, now()))
        return True


def history(date):
    with database() as db:
        rows = db.execute("SELECT * FROM plays WHERE day=? ORDER BY started DESC", (date,)).fetchall()
    return [dict(dict(r), durations=json.loads(r["durations"])) for r in rows]


def snapshot():
    today = day()
    with database() as db:
        active = db.execute("SELECT * FROM plays WHERE result='active' ORDER BY started DESC LIMIT 1").fetchone()
        summary = db.execute("""SELECT count(*) AS total,avg(updated-started) AS average
            FROM plays WHERE day=? AND result='done' AND test=0""", (today,)).fetchone()
        jobs = db.execute("""SELECT * FROM prints WHERE day=? OR
            (hand<2 AND status IN ('sent','failed')) ORDER BY id DESC""", (today,)).fetchall()
        missing = db.execute("""SELECT target FROM plays WHERE day=? AND requested>0 AND requested<?
            AND target!='' AND NOT EXISTS(SELECT 1 FROM prints WHERE prints.target=plays.target)""",
                             (today, now()-15000)).fetchall()
    return dict(day=today, now=now(), active=dict(active) if active else None,
                summary=dict(summary), jobs=[dict(j) for j in jobs], missing=[r[0] for r in missing], fault=fault)
