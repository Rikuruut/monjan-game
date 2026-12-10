"""outputs/ のモンスターの No. を 通し番号に振り直す(2026年12月10日。文化祭の 公開版の前に 1回だけ。依頼者と決めた)。API は使わない。

それまでの No. は「その日の何体目か」で、日ごとに 0001 から数えていたので、公開の一覧で 同じ No. が 何枚も並んだ。
- 古い順に 0001 から。ただし 同じ名前が 2体以上あるときは いちばん新しい1体だけを 先に数え、残り(載せない)は うしろの番号にする
- 載せない分は outputs/public-hidden.txt に足す。--mark を付けると 載せる分に 公開の印(publish.json)を付ける
- result.json の card.no を書きかえる(カードの PNG は 次に頼まれたとき 新しい No. で 撮り直される)
- もとの No. は archive/20261210_before_serial_no/card_numbers.json に 控える

使い方(generator/ で):
    .\\.venv\\Scripts\\python.exe -m tools.renumber_cards            # 書きかえずに 結果を見る
    .\\.venv\\Scripts\\python.exe -m tools.renumber_cards --apply --mark
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from app import config
from app.card import is_numbered
from app.publish import HIDDEN_NAME, mark_for_publish
from app.storage import iter_finished_outputs, write_result

BACKUP = Path(__file__).resolve().parent.parent / "archive" / "20261210_before_serial_no" / "card_numbers.json"


def plan() -> list[dict]:
    rows = [(name, result) for name, result in iter_finished_outputs(config.OUTPUTS_DIR) if is_numbered(result)]
    newest_by_name: dict[str, str] = {}
    for name, result in rows:   # 古い順なので 最後に来たものが いちばん新しい
        newest_by_name[(result.get("monster") or {}).get("monster_name") or ""] = name
    keep = [(n, r) for n, r in rows if newest_by_name[(r.get("monster") or {}).get("monster_name") or ""] == n]
    drop = [(n, r) for n, r in rows if (n, r) not in keep]
    out = []
    for i, (name, result) in enumerate(keep + drop, start=1):
        out.append({
            "id": name, "old": (result.get("card") or {}).get("no"), "new": i,
            "name": (result.get("monster") or {}).get("monster_name") or "", "publish": (name, result) in keep,
        })
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true", help="書きかえる(付けなければ 見るだけ)")
    ap.add_argument("--mark", action="store_true", help="載せる分に 公開の印を付ける")
    args = ap.parse_args()
    rows = plan()
    for r in rows:
        print(f"{r['id']}  No.{r['old']} → No.{r['new']:04d}  {r['name']}" + ("" if r["publish"] else "  (同じ名前の古いほう:載せない)"))
    print(f"\n載せる {sum(r['publish'] for r in rows)} 体・載せない {sum(not r['publish'] for r in rows)} 体・次の No. は {len(rows) + 1}")
    if not args.apply:
        print("(見るだけ。書きかえるときは --apply)")
        return
    BACKUP.parent.mkdir(parents=True, exist_ok=True)
    if not BACKUP.exists():   # 2回目に動かしても 最初の控えを 消さない
        BACKUP.write_text(json.dumps({r["id"]: r["old"] for r in rows}, ensure_ascii=False, indent=1), encoding="utf-8")
    for r in rows:
        out_dir = config.OUTPUTS_DIR / r["id"]
        result = json.loads((out_dir / "result.json").read_text(encoding="utf-8"))
        result["card"] = {**(result.get("card") or {}), "no": r["new"]}
        write_result(out_dir, result)
        if args.mark and r["publish"]:
            mark_for_publish(r["id"])
    hidden = config.OUTPUTS_DIR / HIDDEN_NAME
    lines = hidden.read_text(encoding="utf-8").splitlines() if hidden.exists() else []
    for r in rows:
        if not r["publish"] and r["id"] not in lines:
            lines.append(f"{r['id']}  # 同じ名前の古いほう({r['name']})")
    hidden.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"書きかえました。もとの No. の控え: {BACKUP}")


if __name__ == "__main__":
    main()
