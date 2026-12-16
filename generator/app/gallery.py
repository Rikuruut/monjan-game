"""みんなのカード(/gallery。2026年12月3日)。outputs/ にある 子供が作ったモンスターの一覧と、一覧用の小さな絵。

サーバーは 会場のノートPC のまま(費用0円)。同じ Wi-Fi の PC・スマホから 見られる。API は呼ばない。
クラウドへは上げない(子供の作品をネットに置くには 保護者の同意などが要るため。依頼者と決めた)。
※ 文化祭(2026年12月11日)のために、カードの表だけを公開する版を足した(app/publish.py)。
一覧に出すのは 名前・タイプ・動物 × 物・⚔♡・No. と 絵だけ。写真(photo.jpg)は出さない。
画像のプロンプトなどは 開発者向け(?dev=1)の欄だけで読む(gallery_detail)。
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any

from PIL import Image

from .validator import DEFAULT_MONSTER_NAME
from .card import is_numbered
from .storage import OUTPUT_NAME_PATTERN, iter_finished_outputs, monster_path, read_result

THUMB_NAME = "thumb.webp"
# 一覧の絵の幅(px)。スマホの3列・PC の大画面でも ぼやけない大きさ。元の monster.png(約1.5MB)は 何百枚も読むと重いため
THUMB_WIDTH = 360
THUMB_QUALITY = 80


def _day_label(out_name: str) -> str:
    """フォルダ名(YYYYMMDD_HHMMSS)から「12/3」の形の日付。"""
    m = OUTPUT_NAME_PATTERN.match(out_name)
    if not m:
        return ""
    day = m.group(1)
    return f"{int(day[4:6])}/{int(day[6:8])}"


def gallery_entries(outputs_dir: Path) -> list[dict[str, Any]]:
    """一覧に出すモンスター(新しい順)。撮り直し・CPU用は出さない。

    No. は card.card_number と同じ決め方(残っていればそれ、なければ 全体の何番目か。通し番号)。
    1体ずつ card_number を呼ぶと 毎回 数え直して遅いので、ここで古い順に1回だけ数える。
    """
    entries: list[dict[str, Any]] = []
    count = 0
    for out_name, result in iter_finished_outputs(outputs_dir):
        if not is_numbered(result):
            continue
        count += 1   # 通し番号(2026年12月10日。card.card_number と同じ)
        card = result.get("card") or {}
        saved = card.get("no")
        monster = result.get("monster") or {}
        battle = result.get("battle") or {}
        entries.append({
            "id": out_name,
            # 番号まち(pc_link)は None(No.----)
            "no": saved if isinstance(saved, int) else (None if card.get("pending") else count),
            "day": _day_label(out_name),
            "name": monster.get("monster_name") or DEFAULT_MONSTER_NAME,
            "element": monster.get("element") or "",
            "animal": result.get("animal") or "",
            "object": monster.get("object_name") or "",
            "attack": int(battle.get("attack") or 0) // 1000,
            "hp": int(battle.get("hp") or 0) // 1000,
            "thumb": f"/api/gallery-thumb/{out_name}",
        })
    entries.reverse()
    return entries


def gallery_detail(out_dir: Path) -> dict[str, Any] | None:
    """開発者向けの欄(?dev=1)に出す、作り方の記録。読めなければ None。"""
    result = read_result(out_dir)
    if result is None:
        return None
    monster = result.get("monster") or {}
    return {
        "id": out_dir.name,
        "created_at": result.get("created_at") or "",
        "image_prompt": result.get("image_prompt") or "",
        "description": monster.get("description") or "",
        "design_plan": monster.get("design_plan") or {},
        "settings": result.get("settings") or {},
        "cost_yen": (result.get("usage") or {}).get("total_cost_yen"),
    }


def ensure_thumb(out_dir: Path) -> Path:
    """outputs/<フォルダ>/thumb.webp を返す。ないか、原画のほうが新しければ 作り直す。

    同時に頼まれても こわれないよう、別の名前に書いてから 置きかえる。
    """
    src = monster_path(out_dir)
    thumb = out_dir / THUMB_NAME
    if thumb.is_file() and thumb.stat().st_mtime >= src.stat().st_mtime:
        return thumb
    with Image.open(src) as im:
        im = im.convert("RGBA") if im.mode in ("RGBA", "LA", "P") else im.convert("RGB")
        if im.width > THUMB_WIDTH:
            im = im.resize((THUMB_WIDTH, round(im.height * THUMB_WIDTH / im.width)), Image.LANCZOS)
        tmp = out_dir / f".{THUMB_NAME}.{os.getpid()}.{id(im)}.tmp"
        im.save(tmp, format="WEBP", quality=THUMB_QUALITY, method=4)
    os.replace(tmp, thumb)
    return thumb
