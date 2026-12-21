"""作品ごとの許可範囲。送信先の起動設定とは独立して管理する。"""
import hashlib
import json
import sqlite3
from contextlib import contextmanager, closing
from datetime import datetime

from . import config, operations, storage

LEGACY = {"listed", "listed_friend"}
FRIEND = {"allow", "exhibit", "public", "listed_friend"}
VENUE = {"exhibit", "public"}
WEB = {"public"} | LEGACY
SHARED = FRIEND | VENUE | WEB


def catalog_row(entry):
    key = entry["id"]
    return dict(target=key, at=datetime.strptime(key[:15], "%Y%m%d_%H%M%S").isoformat(" "),
                **{k:entry[k] for k in ("no","name","animal","object","element","attack","hp")})


@contextmanager
def database():
    path = operations.DB.with_name("sharing.sqlite3")
    path.parent.mkdir(exist_ok=True, parents=True)
    with closing(sqlite3.connect(path)) as db, db:
        if db.execute("PRAGMA user_version").fetchone()[0] < 2:
            db.execute("BEGIN IMMEDIATE")
            if db.execute("PRAGMA user_version").fetchone()[0] < 2:
                old = db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='decisions'").fetchone()
                if old:
                    db.execute("ALTER TABLE decisions RENAME TO previous_decisions")
                db.execute("""CREATE TABLE decisions(
                    target TEXT PRIMARY KEY, state TEXT NOT NULL CHECK(state IN
                    ('pending','local','allow','exhibit','public','listed','listed_friend')),
                    version TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '')""")
                if old:
                    db.execute("INSERT INTO decisions SELECT target,state,version,reason FROM previous_decisions")
                    db.execute("DROP TABLE previous_decisions")
                db.execute("PRAGMA user_version=2")
        yield db


def version(row, image=None):
    target = row["target"]
    if not storage.OUTPUT_NAME_PATTERN.fullmatch(target):
        raise ValueError("作品ID不正")
    if image is None:
        image = storage.monster_path(config.OUTPUTS_DIR / target).read_bytes()
    h = hashlib.sha256(json.dumps(row, sort_keys=True).encode())
    h.update(image)
    return h.hexdigest()


def decisions():
    with database() as db:
        return {key: (state, rev, reason) for key, state, rev, reason in
                   db.execute("SELECT target,state,version,reason FROM decisions")}


def visible(entries, audience):
    choices = decisions()
    for entry in entries:
        state, previous, _ = choices.get(entry["id"], ("pending", "", ""))
        if state in audience:
            try:
                if previous and version(catalog_row(entry)) == previous:
                    yield entry
            except (OSError, ValueError):
                continue


def apply(data, for_sync):
    choices = decisions()
    allowed = {}
    for row in data["monsters"]:
        key = row["target"]
        state, previous, reason = choices.get(key, ("pending", "", ""))
        if for_sync and state not in FRIEND:
            continue
        try:
            rev = version(row)
        except (OSError, ValueError):
            rev = ""
        if state in SHARED and (not rev or rev != previous):
            state, reason = "pending", "作品変更・再確認"
        if for_sync:
            if state in FRIEND:
                allowed[key] = dict(row, _approved=rev)
        else:
            row.update(sharing=state, revision=rev, reason=reason)
    if for_sync:
        data["monsters"] = list(allowed.values())
        for row in data["plays"] + data["prints"]:
            # 印刷時の古い名前は送らない。承認済みの現在の情報だけを使う。
            work = allowed.get(row.pop("_target"), {})
            row.update(name=work.get("name"), no=work.get("no"))
    else:
        for row in data["plays"] + data["prints"]:
            row.pop("_target")
    return data


def decide(row, state, revision):
    if state in SHARED and (not revision or version(row) != revision):
        raise ValueError("作品が変わりました。最新に更新してください")
    with database() as db:
        db.execute("""INSERT INTO decisions(target,state,version) VALUES(?,?,?)
            ON CONFLICT(target) DO UPDATE SET state=excluded.state,version=excluded.version""",
            (row["target"], state, revision if state in SHARED else ""))
