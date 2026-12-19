"""展示スタッフの操作画面(F2。2026年12月17日。design/staff-menu.md)の サーバー側の部品。API は呼ばない。

- カードを探す(4.):この PC の outputs/ の 全期間・全件から、No.(全角・No.・先頭の 0 を そろえて 完全一致)か
  名前(ひらがな・カタカナを そろえて 一部一致)で 探す。入力が 空なら 新しい順。見本・撮り直し・CPU用は 出さない
- 対象の 確かめ(6.3):photo_id か フォルダ名を find_monster で 引き、絵と 記録が ある 子供の作品だけを 通す
- 印刷の 設定と 件数(2.1・5.):カード作成のみを 始めてよいか(実機で 使えるときだけ)・印刷待ち / 要確認の 件数
写真・プロンプト・ファイルの 場所は 返さない。
"""

from __future__ import annotations

import re
import unicodedata
from pathlib import Path
from typing import Any

from fastapi import HTTPException

from . import config, printing, winprint
from .battle import DEMO_ID
from .card import card_number, is_numbered
from .gallery import gallery_entries
from .session import find_monster
from .storage import OUTPUT_NAME_PATTERN, monster_path

# 入力が 空のときに 出す 新しい順の 件数(「もっと見る」で 続き)
RECENT_LIMIT = 6
SEARCH_PAGE_MAX = 30

# 「No.0042」「no 42」「№42」(NFKC で No に なる)「0042」「42」
_NUMBER_QUERY = re.compile(r"^(?:no\.?\s*)?(\d+)$", re.IGNORECASE)
# 失敗の 理由は 短く(2.1。スタッフが 一目で 分かる 長さ)
ERROR_SUMMARY_CHARS = 80


def _nfkc(text: str) -> str:
    return unicodedata.normalize("NFKC", text or "").strip()


def number_query(query: str) -> int | None:
    """番号として 読める 入力なら 正の整数(全角は 半角に・前後の空白・No.・先頭の 0 を 除く)。読めなければ None。"""
    m = _NUMBER_QUERY.fullmatch(_nfkc(query))
    if not m:
        return None
    value = int(m.group(1))
    return value if value > 0 else None


def kana_key(text: str) -> str:
    """名前を 比べる形:NFKC(半角カナ → 全角)・カタカナ → ひらがな・英字は 小文字。"""
    folded = []
    for ch in _nfkc(text).lower():
        code = ord(ch)
        # カタカナ(ァ〜ヶ)を ひらがなへ。ー などは そのまま
        folded.append(chr(code - 0x60) if 0x30A1 <= code <= 0x30F6 else ch)
    return "".join(folded)


def _time_label(out_name: str) -> str:
    """フォルダ名(YYYYMMDD_HHMMSS)から「14:05」。"""
    m = re.match(r"^\d{8}_(\d{2})(\d{2})", out_name)
    return f"{m.group(1)}:{m.group(2)}" if m else ""


def _entry(entry: dict[str, Any]) -> dict[str, Any]:
    """一覧の 1件(gallery_entries の形 + 時刻)。写真・プロンプトは 入っていない。"""
    return {
        "id": entry["id"], "no": entry["no"], "name": entry["name"], "day": entry["day"], "time": _time_label(entry["id"]),
        "element": entry["element"], "animal": entry["animal"], "object": entry["object"],
        "attack": entry["attack"], "hp": entry["hp"], "thumb": entry["thumb"], "pending": entry["no"] is None,
    }


def search_cards(outputs_dir: Path, query: str = "", offset: int = 0, limit: int = RECENT_LIMIT) -> dict[str, Any]:
    """この PC の カードを 探す(新しい順)。返すのは 何で 探したか(recent / number / name)・全体の数・その ページ。"""
    entries = gallery_entries(outputs_dir)
    text = _nfkc(query)
    if not text:
        kind, found = "recent", entries
    else:
        number = number_query(text)
        if number is not None:
            kind, found = "number", [e for e in entries if e["no"] == number]
        else:
            key = kana_key(text)
            kind, found = "name", [e for e in entries if key in kana_key(e["name"])]
    offset = max(int(offset), 0)
    limit = min(max(int(limit), 1), SEARCH_PAGE_MAX)
    return {
        "kind": kind, "query": text, "total": len(found), "offset": offset,
        "cards": [_entry(e) for e in found[offset:offset + limit]],
    }


def resolve_target(monster_id: str) -> tuple[str, dict[str, Any]]:
    """スタッフ操作の 対象(photo_id か フォルダ名)を (フォルダ名, result.json) に。

    見本・看板・CPU用・撮り直し・絵のないもの・形の ちがう ID(任意の パス)は 通さない(HTTPException)。
    result.json を 読むので run_in_threadpool で 呼ぶ。
    """
    if not monster_id or monster_id == DEMO_ID or monster_id.startswith("boss-"):
        raise HTTPException(status_code=400, detail="見本の モンスターは 扱いません")
    if not (OUTPUT_NAME_PATTERN.fullmatch(monster_id) or re.fullmatch(r"[0-9a-f]{32}", monster_id)):
        raise HTTPException(status_code=400, detail="ID の形が 正しくありません")
    out_name, result, _ = find_monster(monster_id)
    if not OUTPUT_NAME_PATTERN.fullmatch(out_name):
        raise HTTPException(status_code=404, detail="その作品は 見つかりませんでした")
    if not is_numbered(result) or not (result.get("monster") or {}):
        raise HTTPException(status_code=400, detail="この作品は カードに しません(撮り直し・CPU用)")
    if not monster_path(config.OUTPUTS_DIR / out_name).is_file():
        raise HTTPException(status_code=404, detail="その作品の 絵が 見つかりませんでした")
    return out_name, result


def card_summary(out_name: str, result: dict[str, Any]) -> dict[str, Any]:
    """スタッフ画面に出す 作品の 見出し(No.・名前・素材・日付)。"""
    monster = result.get("monster") or {}
    no = card_number(config.OUTPUTS_DIR, out_name, result)
    m = OUTPUT_NAME_PATTERN.match(out_name)
    day = f"{int(m.group(1)[4:6])}/{int(m.group(1)[6:8])}" if m else ""
    return {
        "output_dir": out_name, "no": no, "pending": no is None, "name": monster.get("monster_name") or "",
        "animal": result.get("animal") or "", "object": monster.get("object_name") or "",
        "element": monster.get("element") or "", "day": day, "time": _time_label(out_name),
        "thumb": f"/api/gallery-thumb/{out_name}",
    }


def short_error(text: str) -> str:
    """失敗の 理由を 1行・短く(ファイルの 場所は 出さない)。"""
    line = " ".join(str(text or "").split())
    line = re.sub(r"[A-Za-z]:\\[^\s)」]+", "(ファイル)", line)
    return line if len(line) <= ERROR_SUMMARY_CHARS else line[:ERROR_SUMMARY_CHARS - 1] + "…"


def print_view(out_name: str) -> dict[str, Any]:
    """その作品の 印刷の状態(列・print.json)。

    記録が 壊れていても 例外に しない(「状態不明」= readable False。印刷だけを 止め、作品の 確かめ・再戦は 続ける。中5)。
    """
    try:
        view = printing.print_queue.staff_view(out_name)
    except Exception:   # 想定外の 記録の 形(読めないものとして 扱う)
        return {"readable": False, "status": None, "count": 0, "error": "", "queued_at": "", "finished_at": "",
                "number_missing": False, "active": False}
    view["error"] = short_error(view.get("error", ""))
    return view


# ---- 印刷の 設定(ヘッダー・カード作成のみの 確かめ) ----
def _mode_label(mode: str) -> str:
    return {"off": "印刷なし", "pdf": "PDFのみ", "printer": "印刷あり"}.get(mode, "確認できません")


def print_setup(fresh: bool = False) -> dict[str, Any]:
    """このPCの 印刷の 設定と、カード作成のみを 始めてよいか(実機で 使えるときだけ)。

    取得に 失敗したときは 前の成功を 使わず「確認できません」(2.1)。fresh は プリンターへ 問い合わせ直す(「再確認」)。
    """
    try:
        if fresh:
            winprint.forget_setup_cache()
        info = printing.printer_info()
    except Exception as e:   # 設定の取得の 失敗(プリンターの 問い合わせ など)
        return {"ok": False, "mode": "unknown", "label": "確認できません", "destination": "確認できません",
                "make_ready": False, "make_reason": "印刷の設定を 確認できません(" + short_error(str(e)) + ")"}
    mode = info.get("mode") or "off"
    gdi = info.get("gdi") or None
    printer = (gdi or {}).get("printer") if gdi and gdi.get("ok") else ""
    destination = "はがき・" + (printer or (info.get("printer") or "既定のプリンター"))
    ready, reason = False, ""
    if info.get("locked"):
        return {"ok": True, "mode": "off", "label": "印刷停止中", "destination": "停止中（実機印刷で開始）",
                "make_ready": False, "make_reason": "実機印刷は停止中です。タイトルで F2 →「実機印刷」から開始してください。"}
    if mode == "off":
        reason = "このPCは 印刷しない設定です(PRINT_MODE=off)。カード作成のみは 始められません"
        destination = "印刷なし"
    elif mode == "pdf":
        reason = "このPCは PDF だけを作る設定です(紙は出ません)。カード作成のみは 始められません"
        destination = "PDFのみ(紙は出ません)"
    elif info.get("engine") == "gdi":
        if not gdi or not gdi.get("ok"):
            reason = "プリンターを 確認できません(" + short_error((gdi or {}).get("error") or "応答なし") + ")"
        else:
            problems = ((gdi.get("sides") or {}).get("front") or {}).get("problems") or []
            if problems:
                reason = "プリンターの設定に 問題があります:" + short_error(" / ".join(map(str, problems)))
            else:
                ready = True
    else:   # sumatra
        if not info.get("sumatra_found"):
            reason = "SumatraPDF が 見つかりません(印刷できません)"
        else:
            ready = True
    return {"ok": True, "mode": mode, "label": _mode_label(mode), "destination": destination,
            "make_ready": ready, "make_reason": reason}


def print_problem(expected_destination: str | None = None) -> dict[str, Any] | None:
    """スタッフの 印刷を 受け付ける前の 確かめ(2026年12月18日。design/staff-menu-review.md の 高2)。

    出力先・用紙の 設定を 確認できない・設定に 問題が ある・確認した時(画面に 出した 出力先 expected_destination)から
    変わった ときは 送らない。問題が なければ None、あれば {code, error, setup}(code は setup / setup_changed)。
    プリンターへの 問い合わせを 含むので、印刷の 列の ロックの 外で 呼ぶ(問い合わせは 60秒 ためる。winprint.setup_info)。
    """
    setup = print_setup(False)
    if not setup.get("make_ready"):
        return {"code": "setup", "error": setup.get("make_reason") or "印刷の設定を 確認できません(送りません)", "setup": setup}
    if expected_destination is not None and expected_destination != setup.get("destination"):
        return {"code": "setup_changed", "setup": setup,
                "error": f"出力先が 確認した時と 変わりました(いま:{setup.get('destination')})。確かめてから もう一度 押してください"}
    return None


def _int(value: Any) -> int:
    """回数を 整数に(壊れた 記録でも 一覧を 出せるように。読めなければ 0)。"""
    if isinstance(value, bool):
        return 0
    try:
        return int(value or 0)
    except (TypeError, ValueError):
        return 0


def job_rows(limit: int = 30) -> list[dict[str, Any]]:
    """直近の 表の 印刷(新しい順。うら・ものさしは 除く)。"""
    rows = []
    for job in printing.print_queue.jobs():
        if job.get("kind") in ("back", "calib") or not job.get("output_dir"):
            continue
        rows.append({
            "output_dir": job["output_dir"], "no": job.get("no"), "name": job.get("name") or "",
            "queued_at": job.get("queued_at") or "", "finished_at": job.get("finished_at") or "",
            "status": job.get("status") or "", "count": _int(job.get("count")),
            "error": short_error(job.get("error") or ""), "number_missing": bool(job.get("number_missing")),
        })
        if len(rows) >= limit:
            break
    return rows


def job_counts(rows: list[dict[str, Any]]) -> dict[str, int]:
    """上段の件数:作品ごとに 最新の1件に しぼり、処理中の 4状態を「印刷待ち」、失敗を「要確認」(5.)。"""
    seen: set[str] = set()
    waiting = attention = 0
    for row in rows:   # 新しい順
        if row["output_dir"] in seen:
            continue
        seen.add(row["output_dir"])
        if row["status"] in printing.ACTIVE:
            waiting += 1
        elif row["status"] == printing.FAILED:
            attention += 1
    return {"waiting": waiting, "attention": attention}
