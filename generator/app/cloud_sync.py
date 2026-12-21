"""2台の管理画面を同期する。ゲーム・公開サイト・印刷の原本には書き込まない。"""
import hashlib
import io
import json
import logging
import re
import sqlite3
import ssl
import threading
import urllib.request
from contextlib import closing
from datetime import datetime
from pathlib import Path

import anyio
import certifi
from PIL import Image

from . import config, management, operations, storage, sharing
from .env import env_flag

KINDS = ("monsters", "plays", "prints", "costs")
MAX_IMAGE = 8 * 1024 * 1024
_lock = threading.Lock()
_state = "待機中"
logger = logging.getLogger(__name__)


def profile():
    if not env_flag("MONJAN_SYNC"):
        return None
    return read_profile(operations.DB.parent / "sync-profile.json")


def read_profile(path: Path):
    if path.stat().st_size > 4096:
        raise ValueError("認証ファイルのサイズが不正です")
    settings = json.loads(path.read_text(encoding="utf-8-sig"))
    if (not isinstance(settings, dict) or set(settings) != {"device", "url", "token"} or
            settings["device"] not in ("A", "B") or
            settings["url"] != "https://monjan-sync.monjan-event-9de0ed.workers.dev" or
            not isinstance(settings["token"], str) or
            not re.fullmatch(r"[a-zA-Z0-9_-]{32,100}", settings["token"])):
        raise ValueError("同期設定を確認してください")
    return settings


def digest(data):
    return hashlib.sha256(data).hexdigest()


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


class Remote:
    def __init__(self, settings):
        self.device = settings["device"]
        self.peer = "B" if self.device == "A" else "A"
        self.url = settings["url"]
        self.token = settings["token"]
        self.namespace = digest((self.url + self.device).encode())[:20]
        context = ssl.create_default_context(cafile=certifi.where())
        self.http = urllib.request.build_opener(NoRedirect(), urllib.request.HTTPSHandler(context=context))

    def request(self, path, body=None):
        image = path.startswith(("art/", "covers/"))
        method = "GET" if body is None else ("PUT" if image else "POST")
        if body is not None and not image:
            body = json.dumps(body, ensure_ascii=False).encode()
        req = urllib.request.Request(self.url + "/v1/" + path, data=body, method=method, headers={
            "User-Agent": "MonjanSync/1.0",
            "Authorization": "Bearer " + self.token,
            "Content-Type": "image/webp" if image else "application/json",
        })
        with self.http.open(req, timeout=20) as response:
            raw = response.read(MAX_IMAGE + 1)
        if len(raw) > MAX_IMAGE:
            raise ValueError("サイズ超過")
        return raw if image and method == "GET" else json.loads(raw)

    def database(self):
        return operations.DB.with_name("sync-" + self.namespace + ".sqlite3")

    def art(self, key):
        if not re.fullmatch("[0-9a-f]{64}", key):
            raise ValueError("画像ID不正")
        return operations.DB.parent / ("art-" + self.namespace) / (key + ".webp")


def _prepare(db):
    db.executescript("""
        CREATE TABLE IF NOT EXISTS sent(kind TEXT,item TEXT,version TEXT,PRIMARY KEY(kind,item));
        CREATE TABLE IF NOT EXISTS images(target TEXT PRIMARY KEY,stamp TEXT,hash TEXT);
        CREATE TABLE IF NOT EXISTS received(kind TEXT,item TEXT,body TEXT,day TEXT,PRIMARY KEY(kind,item));
        CREATE INDEX IF NOT EXISTS by_day ON received(day);
        CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY,value);
    """)


def _image(db, remote, row, stamp):
    target = row["target"]
    if not storage.OUTPUT_NAME_PATTERN.fullmatch(target):
        raise ValueError("作品ID不正")
    path = storage.monster_path(config.OUTPUTS_DIR / target)
    raw = path.read_bytes()
    if not stamp or sharing.version(row, raw) != stamp:
        raise ValueError("未確認の画像です")
    cached = db.execute("SELECT hash FROM images WHERE target=? AND stamp=?", (target, stamp)).fetchone()
    if cached:
        return cached[0]
    # 完成したモンスターだけを画素から再構成。元写真・EXIF・プロンプトを含めない。
    with Image.open(io.BytesIO(raw)) as source:
        pixels = source.convert("RGBA")
        pixels.info.clear()
        buf = io.BytesIO()
        pixels.save(buf, "WEBP", lossless=True, method=2)
    data = buf.getvalue()
    if len(data) > MAX_IMAGE:
        raise ValueError("画像サイズ超過")
    key = digest(data)
    if not remote.request("art/" + key, data).get("ok"):
        raise RuntimeError
    with db:
        db.execute("INSERT OR REPLACE INTO images VALUES(?,?,?)", (target, stamp, key))
    return key


def _push(db, remote, snapshot):
    previous = {(k,i): v for k,i,v in db.execute("SELECT kind,item,version FROM sent")}
    batch, versions = [], []

    def send():
        if batch and remote.request("items", batch).get("ok"):
            with db:
                db.executemany("INSERT OR REPLACE INTO sent VALUES(?,?,?)", versions)
            batch.clear()
            versions.clear()
        elif batch:
            raise RuntimeError

    for kind in KINDS:
        for original in snapshot[kind]:
            row = original.copy()
            identity = row.pop("_key", row.get("target"))
            if kind == "monsters":
                approval = row.pop("_approved")
                row["image"] = _image(db, remote, row, approval)
            if kind == "costs":
                identity = f"{identity}:{row['at']}"
            item = digest(str(identity).encode())
            version = digest(json.dumps(row, sort_keys=True).encode())
            if previous.get((kind,item)) == version:
                continue
            batch.append({"kind":kind, "item":item, "body":row})
            versions.append((kind,item,version))
            if len(batch) >= 30:
                send()
    send()


def _pull(db, remote):
    cursor = dict(db.execute("SELECT * FROM meta")).get("cursor", 0)
    while True:
        page = remote.request(f"items?after={cursor}")
        if page["device"] != remote.peer:
            raise ValueError("端末不一致")
        for entry in page["rows"]:
            kind, row = entry["kind"], entry["body"]
            if kind not in KINDS or entry["seq"] <= cursor:
                raise ValueError("同期データ不正")
            if kind == "monsters":
                key = row["image"]
                dest = remote.art(key)
                if not dest.exists():
                    data = remote.request("art/" + key)
                    if digest(data) != key:
                        raise ValueError("画像不一致")
                    dest.parent.mkdir(exist_ok=True)
                    with Image.open(io.BytesIO(data)) as image:
                        image.thumbnail((384,384))
                        image.save(dest.with_suffix(".tmp"), format="WEBP")
                    dest.with_suffix(".tmp").replace(dest)
            cursor = entry["seq"]
            # 画像を含めて保存できた位置から再開する。
            with db:
                db.execute("INSERT OR REPLACE INTO received VALUES(?,?,?,?)",
                           (kind,entry["item"],json.dumps(row,ensure_ascii=False),row["at"][:10]))
                db.execute("INSERT OR REPLACE INTO meta VALUES('cursor',?)", (cursor,))
        if len(page["rows"]) < 100:
            break


def sync_once(remote):
    status = remote.request("status")
    if status["device"] != remote.device or not status["ready"]:
        raise ValueError("接続先・端末の設定を確認してください")
    management.refresh()
    with closing(sqlite3.connect(remote.database())) as db:
        _prepare(db)
        gallery_error = None
        if remote.device == "B" and status.get("gallery")==1:
            from .shared_gallery import send_cards
            try:
                send_cards(remote, db)
            except Exception as exc:
                gallery_error = exc
        _pull(db, remote)
        snapshot = management.records("0001-01-01","9999-12-31",for_sync=True)
        _push(db, remote, snapshot)
        if gallery_error:
            raise RuntimeError("共通図鑑の更新保留") from gallery_error
        with db:
            db.execute("INSERT OR REPLACE INTO meta VALUES('last',?)",
                       (datetime.now(operations.JST).strftime("%Y-%m-%d %H:%M:%S"),))


def run():
    global _state
    if not _lock.acquire(blocking=False):
        return
    try:
        settings = profile()
        if settings:
            _state = "同期中"
            sync_once(Remote(settings))
            _state = "同期済み"
    except Exception as exc:
        _state = "同期保留・設定と回線を確認してください"
        logger.warning("クラウド同期を保留します (%s)", type(exc).__name__)
    finally:
        _lock.release()


async def background():
    if not env_flag("MONJAN_SYNC"):
        return
    while True:
        await anyio.to_thread.run_sync(run, abandon_on_cancel=True)
        await anyio.sleep(60)


def merge(data, start, end):
    if not env_flag("MONJAN_SYNC"):
        data["sync"] = {"enabled":False}
        return
    try:
        remote = Remote(profile())
        for kind in KINDS:
            for row in data[kind]:
                row["device"] = remote.device
        info = {"enabled":True, "device":remote.device, "state":_state, "last":None}
        data["sync"] = info
        if not remote.database().exists():
            return
        with closing(sqlite3.connect(remote.database().resolve().as_uri()+"?mode=ro",uri=True)) as db:
            db.execute("BEGIN")
            info["last"] = dict(db.execute("SELECT * FROM meta")).get("last")
            for kind, raw in db.execute("SELECT kind,body FROM received WHERE day BETWEEN ? AND ?",(start,end)):
                data[kind].append({**json.loads(raw), "device":remote.peer})
        for kind in KINDS:
            data[kind].sort(key=lambda r:r["at"], reverse=True)
    except Exception:
        data["sync"] = {"enabled":True, "state":"同期設定と受信記録を確認してください"}
