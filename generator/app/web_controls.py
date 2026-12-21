"""F2からのWeb公開。プレビューと同じ公開対象だけを確定する。"""
import hashlib
import json
import os
import re
import ssl
import threading
import time
import urllib.request

import certifi

from . import config, publish, shared_gallery
from .env import env_flag, env_str
from .setup_sync import write_atomic


class ControlError(Exception):
    pass


_updating = threading.Event()


def _record(message, state="running"):
    path = config.BASE_DIR / "operations" / "web-update.json"
    path.parent.mkdir(exist_ok=True)
    value = {"at":time.strftime("%m/%d %H:%M:%S"), "message":message, "state":state}
    write_atomic(path,json.dumps(value,ensure_ascii=False).encode())


def last_update():
    try:
        data = json.loads((config.BASE_DIR/"operations"/"web-update.json").read_bytes())
        if data["state"]=="running" and not _updating.is_set():
            data.update(state="interrupted",message="前回の更新は完了未確認です。最後の処理　"+data["message"])
        return data
    except (OSError, ValueError, KeyError, TypeError):
        return None


def verify_live(expected):
    for delay in (0, 2, 4, 6):
        if delay:
            time.sleep(delay)
        try:
            if published_cards() == expected:
                return
        except ControlError:
            break
    raise ControlError("送信済みですが、公開サイトの一覧との一致を確認できません。時間をおいて再確認してください。")


def blocked():
    role = shared_gallery.role()
    if role == "B" or publish.publish_hub():
        return "Web公開はPC Aで操作してください。"
    if role == "invalid" or (role == "A" and not env_flag("MONJAN_SYNC")):
        return "共通図鑑の更新にはPC Aのクラウド同期を有効にしてください。"
    if publish.own_site_url() != shared_gallery.SITE:
        return "共通図鑑の公開先（PUBLISH_PROJECT）を確認してください。"
    if not all(env_str(k) for k in ("CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN")):
        return "PC AのCloudflare公開設定を確認してください。"
    return ""


def status():
    mode = publish.publish_mode()
    return {"auto":mode=="cloudflare" and not publish.publish_hub(), "lastUpdate":last_update(),
            "blocked":blocked(), "mode":mode}


def save_mode(enabled):
    path = config.BASE_DIR / ".env"
    raw = path.read_bytes()
    raw.decode("utf-8")
    mode = "cloudflare" if enabled else "off"
    value = b"PUBLISH_MODE=" + mode.encode()
    pattern = rb"(?m)^(?:\xef\xbb\xbf)?[ \t]*(?:export[ \t]+)?PUBLISH_MODE[ \t]*=[^\r\n]*"
    updated, count = re.subn(pattern, value, raw)
    if not count:
        nl = b"\r\n" if b"\r\n" in raw else b"\n"
        updated = raw + (nl if raw and not raw.endswith(b"\n") else b"") + value + nl
    if raw != path.read_bytes():
        raise ControlError("設定が変更されました。もう一度お試しください。")
    write_atomic(path,updated)
    os.environ["PUBLISH_MODE"] = mode


def published_cards():
    req = urllib.request.Request(shared_gallery.SITE+"cards.json?t="+str(time.time_ns()),
                                 headers={"User-Agent":"MonjanPublish/1.0","Cache-Control":"no-cache"})
    try:
        with urllib.request.urlopen(req,timeout=15,context=ssl.create_default_context(cafile=certifi.where())) as response:
            data = json.load(response)
        return {r["id"]:r["name"] for r in data["cards"]}
    except Exception as exc:
        raise ControlError("公開中の図鑑を取得できません。通信を確認してください。") from exc


def execute(action, confirmation):
    publisher = publish.publisher
    if not publisher._sync_lock.acquire(blocking=False):
        raise ControlError("図鑑を更新中です。完了後にもう一度お試しください。")
    try:
        if shared_gallery.role() in ("B","invalid") or publish.publish_hub():
            raise ControlError("Web公開はPC Aで操作してください。")
        if action=="off":
            save_mode(False)
            return status()
        reason = blocked()
        if reason:
            raise ControlError(reason)
        if action=="now":
            _updating.set()
            _record("公開対象を再確認中")
        live = published_cards()
        plan = publisher.plan()
        entries, inbox, hub = plan
        if hub:
            raise ControlError("親PCで操作してください。")
        combined = publish.merge_entries(entries,inbox)
        after = {e.get("slug") or publish.card_slug(e):e["name"] for e in combined}
        if len(after)!=len(combined):
            raise ControlError("同じ日付と番号のカードがあります。番号を確認してください。")
        digest = hashlib.sha256(json.dumps([live,combined,publish.publish_sources()],sort_keys=True,default=str).encode()).hexdigest()
        if action=="preview":
            return {"confirmation":digest,"before":len(live),"after":len(after),
                    "added":sorted(after.keys()-live.keys()),"removed":sorted(live.keys()-after.keys())}
        if confirmation!=digest:
            raise ControlError("公開対象が変わりました。もう一度内容を確認してください。")
        if action=="on":
            save_mode(True)
            publisher.start()
            publisher.wake()
        elif action=="now":
            result = publisher.sync(force=True,manual_plan=plan,progress=_record)
            if result["pending"]:
                raise ControlError(f"カード画像の作成に失敗（{result['pending']}体）。取り下げを含め、公開サイトは更新されていません。")
            if result["last_error"]:
                raise ControlError("Web更新に失敗しました。Cloudflareの設定と通信を確認してください。")
            _record("公開サイトの一覧を照合中")
            verify_live(after)
            _record(f"反映完了　公開{len(after)}体・追加{len(after.keys()-live.keys())}体・取り下げ{len(live.keys()-after.keys())}体","verified")
        return {**status(),"count":len(after)}
    except ControlError as exc:
        if action=="now":
            _record(str(exc),"error")
        raise
    except Exception:
        if action=="now":
            _record("更新に失敗しました。公開サイトへの反映は未確認です。","error")
        raise
    finally:
        if action=="now":
            _updating.clear()
        publisher._sync_lock.release()
