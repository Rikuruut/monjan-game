"""PC B は公開許可済みのカード表だけを渡す。PC A だけが共通サイトを更新する。"""
import io
import os
import re
from datetime import datetime

from PIL import Image

from . import cloud_sync, config, operations, sharing, storage
from .card import CARD_PNG_NAME, card_png_is_fresh
from .image_store import image_path

SITE = "https://monjan-publish.pages.dev/"


def role():
    # 登録のみ・同期停止中も古いPC B の自動公開やURL連携に戻さない。
    path = operations.DB.with_name("sync-profile.json")
    if not path.exists():
        return "invalid" if cloud_sync.env_flag("MONJAN_SYNC") else ""
    try:
        return cloud_sync.read_profile(path)["device"]
    except (OSError, ValueError):
        return "invalid"


def slug(target, no):
    return f"{target[:8]}-{no:04d}-b{target[9:].replace('_', '-')}"


def _cover(remote, db, entry, rev):
    from . import publish
    key = entry["id"]
    folder = config.OUTPUTS_DIR / key
    source = image_path(folder / CARD_PNG_NAME)
    if not card_png_is_fresh(source, folder / storage.RESULT_NAME):
        publish.render_card_png(key)
        source = image_path(folder / CARD_PNG_NAME)
    stamp = f"{rev}-{source.stat().st_mtime_ns}-{source.stat().st_size}"
    found = db.execute("SELECT hash FROM images WHERE target=? AND stamp=?", ("cover:"+key,stamp)).fetchone()
    if found:
        return found[0]
    with Image.open(source) as im:
        pixels = im.convert("RGBA")
        pixels.info.clear()
        pixels.thumbnail((1200,1800),Image.LANCZOS)
        buf = io.BytesIO()
        pixels.save(buf,"WEBP",quality=94)
    raw = buf.getvalue()
    if len(raw)>cloud_sync.MAX_IMAGE or sharing.version(sharing.catalog_row(entry)) != rev:
        raise ValueError("公開カードが変更されました")
    digest = cloud_sync.digest(raw)
    if not remote.request("covers/"+digest, raw).get("ok"):
        raise ValueError("公開カード送信失敗")
    with db:
        db.execute("INSERT OR REPLACE INTO images VALUES(?,?,?)",("cover:"+key,stamp,digest))
    return digest


def send_cards(remote, db):
    from . import publish
    if remote.device != "B":
        raise ValueError("PC B 専用")
    choices = sharing.decisions()
    entries = {e["id"]: e for e in publish.public_entries() if choices.get(e["id"], ("",))[0]=="public"}
    previous = remote.request("gallery")["cards"]
    # 取消を先に確定。新しいカードの描画失敗で取り下げが遅れないようにする。
    keep = [c for c in previous if c["target"] in entries]
    if keep != previous and not remote.request("gallery",keep).get("ok"):
        raise ValueError("掲載解除失敗")
    cards = []
    for key, entry in entries.items():
        rev = choices[key][1]
        cover = _cover(remote, db, entry, rev)
        cards.append(dict(target=key, no=entry["no"], name=entry["name"], element=entry["element"], card=cover))
    if cards != keep and not remote.request("gallery",cards).get("ok"):
        raise ValueError("掲載リスト送信失敗")


def received(remote, hidden):
    if remote.device != "A":
        raise ValueError("PC A 専用")
    entries = []
    for card in remote.request("gallery")["cards"]:
        key, no, digest = card["target"], card["no"], card["card"]
        if not storage.OUTPUT_NAME_PATTERN.fullmatch(key) or type(no) is not int or no<=0:
            raise ValueError("掲載情報不正")
        if not re.fullmatch("[0-9a-f]{64}",digest):
            raise ValueError("公開画像ID不正")
        ident = slug(key,no)
        if ident in hidden or str(no) in hidden or f"{key[:8]}-{no:04d}-b" in hidden:
            continue
        date = datetime.strptime(key[:15],"%Y%m%d_%H%M%S")
        path = remote.database().parent / ("covers-"+remote.namespace) / (digest+".webp")
        if not path.is_file() or cloud_sync.digest(path.read_bytes()) != digest:
            raw = remote.request("covers/"+digest)
            if cloud_sync.digest(raw) != digest:
                raise ValueError("公開カードの内容不一致")
            with Image.open(io.BytesIO(raw)) as image:
                if image.format!="WEBP" or image.width>1200 or image.height>1800 or image.is_animated:
                    raise ValueError("公開カードの形式不正")
                image.load()
            path.parent.mkdir(parents=True, exist_ok=True)
            tmp = path.with_suffix(".tmp")
            tmp.write_bytes(raw)
            os.replace(tmp,path)
        entries.append(dict(id=key,slug=ident,no=no,name=card["name"],element=card["element"],
                            day=f"{date.month}/{date.day}",source=path,version=int(digest[:12],16)))
    return entries
