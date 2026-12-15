"""有料の 3D 生成(fal.ai)で モンスターの絵から 3D(GLB)を作る試し。

**既定は 下見**:何も送らず、送る絵(切りぬき)を作って 料金の見積もりだけを出す(0円)。
本当に送るのは --yes を付けたときだけ。見積もりが --max-yen(既定 600円)をこえると 送らない。

使い方:
  .venv\\Scripts\\python.exe gen_paid.py                       # 既定の3体 × 3つの道具を 下見
  .venv\\Scripts\\python.exe gen_paid.py --yes                 # 送る(約440円)
  .venv\\Scripts\\python.exe gen_paid.py 20261208_131416 --engine tripo meshy6 --yes
  .venv\\Scripts\\python.exe gen_paid.py --redo                # 送らずに 手元の後処理(向き・index.json)だけ やり直す

キーは generator/.env の FAL_KEY(コードに書かない。https://fal.ai/dashboard/keys で作る)。
送るのは generator/outputs/<フォルダ>/ の モンスターの絵を 手元で 切りぬいた PNG だけ(写真・名前は 送らない)。
絵は fal の保管場所(推測できない URL)に上がる。
結果:site/data/paid/<道具>_<フォルダ>.glb(ar.html・compare.html が読む)と site/data/paid/index.json、
      out/paid/log.jsonl(かかった時間・料金の見積もり・request_id)。
料金は 2026年12月15日に fal の各モデルのページで見た値(1ドル150円で換算)。送る前に 下の ENGINES を見直す。
"""
import argparse
import json
import os
import sys
import time
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
OUTPUTS = ROOT / "generator" / "outputs"
WORK = HERE / "out" / "paid"
SITE = HERE / "site" / "data" / "paid"
YEN_PER_USD = 150.0  # generator/app/pricing.py と同じ目安

# 道具ごとの設定。usd は 1回の料金(この設定のとき)
ENGINES = {
    "hunyuan3": {
        "label": "Hunyuan3D v3(Tencent)", "model": "fal-ai/hunyuan3d-v3/image-to-3d", "usd": 0.375,
        "image_key": "input_image_url",
        # face_count を変えると +$0.15 なので 既定(50万面)のまま。重いので あとで 手元で 減らす
        "args": {"generate_type": "Normal", "enable_pbr": False},
        "glb": lambda r: r["model_glb"]["url"],
    },
    "tripo": {
        "label": "Tripo H3.1", "model": "tripo3d/h3.1/image-to-3d", "usd": 0.30,
        "image_key": "image_url",
        # orientation=align_image で 絵の向きに そろえる。quad にすると FBX になるので 使わない
        "args": {"texture": True, "pbr": False, "texture_quality": "standard", "geometry_quality": "standard",
                 "face_limit": 60000, "orientation": "align_image"},
        "glb": lambda r: r["model_mesh"]["url"],
    },
    "trellis2": {
        "label": "TRELLIS.2(Microsoft)", "model": "fal-ai/trellis-2", "usd": 0.30,
        "image_key": "image_url",
        "args": {"resolution": 1024, "texture_size": 2048, "decimation_target": 100000},
        "glb": lambda r: r["model_glb"]["url"],
    },
    "meshy6": {
        "label": "Meshy 6", "model": "fal-ai/meshy/v6/image-to-3d", "usd": 0.80,
        "image_key": "image_url",
        # 骨入れ(enable_rigging)は 人の形だけなので 使わない
        "args": {"target_polycount": 60000, "should_texture": True, "enable_pbr": False, "symmetry_mode": "auto"},
        "glb": lambda r: r["model_glb"]["url"],
    },
}
DEFAULT_ENGINES = ["hunyuan3", "tripo", "trellis2"]
# モササウルス × ひこうきのおもちゃ(水の生き物)・ゾウ × やかん(四本足)・クモ × まつぼっくり(脚の多い虫)
DEFAULT_FOLDERS = ["20261208_131416", "20261208_231603", "20261211_140903"]


def read_key() -> str | None:
    """generator/.env の FAL_KEY(なければ 環境変数)。値は 表示しない。"""
    env = ROOT / "generator" / ".env"
    if env.is_file():
        for line in env.read_text(encoding="utf-8").splitlines():
            k, _, v = line.partition("=")
            if k.strip() == "FAL_KEY" and v.strip():
                return v.strip().strip('"').strip("'")
    return os.environ.get("FAL_KEY")


def source_image(folder: str) -> Path:
    src = OUTPUTS / folder / "monster.webp"
    return src if src.is_file() else src.with_suffix(".png")


def cutout(folder: str) -> tuple[Path, np.ndarray]:
    """背景(森・花びら など)を 手元で 抜いた 正方形の PNG(透明の地)。マスクも返す(向きの推定に使う)。"""
    from project import mask_of  # isnet-anime(models/isnet-anime.onnx)
    img = Image.open(source_image(folder)).convert("RGB")
    mask = mask_of(img)
    # いちばん大きな かたまりだけ 残す(前の花・花びらを 落とす)
    try:
        from scipy import ndimage  # 入っていなければ そのまま
        lab, n = ndimage.label(mask)
        if n > 1:
            sizes = ndimage.sum(mask, lab, range(1, n + 1))
            mask = lab == (int(np.argmax(sizes)) + 1)
    except ImportError:
        pass
    WORK.joinpath("input").mkdir(parents=True, exist_ok=True)
    out = WORK / "input" / f"{folder}.png"
    if not out.is_file():
        ys, xs = np.nonzero(mask)
        x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
        rgba = img.convert("RGBA")
        rgba.putalpha(Image.fromarray((mask * 255).astype(np.uint8)))
        crop = rgba.crop((x0, y0, x1 + 1, y1 + 1))
        side = int(max(crop.size) * 1.12)
        sq = Image.new("RGBA", (side, side), (0, 0, 0, 0))
        sq.paste(crop, ((side - crop.width) // 2, (side - crop.height) // 2))
        sq.resize((1024, 1024), Image.LANCZOS).save(out)
    return out, mask


def postprocess(engine: str, folder: str, glb: Path, mask: np.ndarray, extra: dict) -> dict:
    """面の数・大きさ と、絵を描いた向き(project.fit:影絵と マスクの 重なりで探す)を 調べる。"""
    import trimesh
    from project import fit
    scene = trimesh.load(glb)
    mesh = scene.to_geometry() if hasattr(scene, "to_geometry") else scene
    _, info = fit(np.asarray(mesh.vertices), mask)
    r = json.loads((OUTPUTS / folder / "result.json").read_text(encoding="utf-8"))
    m = r.get("monster", {})
    return {
        "id": folder, "engine": engine, "label": ENGINES[engine]["label"], "file": glb.name,
        "name": m.get("monster_name"), "animal": r.get("animal"), "object": m.get("object_name"),
        "faces": int(len(mesh.faces)), "kb": glb.stat().st_size // 1024,
        "camera": info["camera"], "view": info["view"], "iou": info["iou"], **extra,
    }


def save_index(entry: dict) -> None:
    path = SITE / "index.json"
    items = json.loads(path.read_text(encoding="utf-8")) if path.is_file() else []
    items = [it for it in items if not (it["id"] == entry["id"] and it["engine"] == entry["engine"])] + [entry]
    path.write_text(json.dumps(items, ensure_ascii=False, indent=1), encoding="utf-8")


def run_one(engine: str, folder: str, png: Path, mask: np.ndarray) -> None:
    import fal_client
    import httpx
    cfg = ENGINES[engine]
    t = time.perf_counter()
    url = fal_client.upload_file(png)
    args = {cfg["image_key"]: url, **cfg["args"]}
    request_id = None

    def on_enqueue(rid: str) -> None:
        nonlocal request_id
        request_id = rid
        print(f"  受付 {rid}", flush=True)

    res = fal_client.subscribe(cfg["model"], arguments=args, on_enqueue=on_enqueue, client_timeout=900)
    sec = round(time.perf_counter() - t, 1)
    SITE.mkdir(parents=True, exist_ok=True)
    dst = SITE / f"{engine}_{folder}.glb"
    with httpx.Client(timeout=300, follow_redirects=True) as c:
        dst.write_bytes(c.get(cfg["glb"](res)).content)
    (WORK / f"{engine}_{folder}.json").write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")
    extra = {"seconds": sec, "usd": cfg["usd"], "yen": round(cfg["usd"] * YEN_PER_USD), "request_id": request_id}
    entry = postprocess(engine, folder, dst, mask, extra)
    save_index(entry)
    with (WORK / "log.jsonl").open("a", encoding="utf-8") as f:
        f.write(json.dumps({"at": time.strftime("%Y-%m-%d %H:%M:%S"), **entry}, ensure_ascii=False) + "\n")
    print(f"  できた {sec}秒・面 {entry['faces']:,}・{entry['kb'] / 1024:.1f}MB・絵との重なり {entry['iou']}", flush=True)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("folders", nargs="*", default=DEFAULT_FOLDERS)
    ap.add_argument("--engine", nargs="+", default=DEFAULT_ENGINES, choices=list(ENGINES))
    ap.add_argument("--yes", action="store_true", help="本当に送る(有料)")
    ap.add_argument("--max-yen", type=float, default=600, help="見積もりが これをこえたら 送らない")
    ap.add_argument("--redo", action="store_true", help="送らずに 手元の GLB の 後処理だけ やり直す")
    a = ap.parse_args()

    jobs = [(e, f) for f in a.folders for e in a.engine]
    yen = sum(ENGINES[e]["usd"] for e, _ in jobs) * YEN_PER_USD
    print(f"{len(a.folders)}体 × {len(a.engine)}つ = {len(jobs)}回・見積もり 約{yen:.0f}円(1ドル{YEN_PER_USD:.0f}円)")
    from ar_prep import prep  # カード AR の目印(カードの表)
    inputs = {}
    for f in a.folders:
        png, mask = cutout(f)
        inputs[f] = (png, mask)
        prep(f)
        art = HERE / "site" / "data" / f"{f}.jpg"  # 見くらべの「元の絵」
        if not art.is_file():
            Image.open(source_image(f)).convert("RGB").save(art, quality=88)
        print(f"  送る絵:{png.relative_to(HERE)}")
    for e, f in jobs:
        c = ENGINES[e]
        done = (SITE / f"{e}_{f}.glb").is_file()
        print(f"  {c['label']:<22} {f}  ${c['usd']:.3f}(約{c['usd'] * YEN_PER_USD:.0f}円){'  ※もうある(とばす)' if done else ''}")

    if a.redo:
        for e, f in jobs:
            glb = SITE / f"{e}_{f}.glb"
            if glb.is_file():
                save_index(postprocess(e, f, glb, inputs[f][1], {}))
                print("  やり直した", glb.name)
        return
    if not a.yes:
        print("下見だけ(0円)。送るときは --yes を付ける")
        return
    if yen > a.max_yen:
        sys.exit(f"見積もり 約{yen:.0f}円 が 上限 {a.max_yen:.0f}円 をこえるので 送らない(--max-yen で 変える)")
    key = read_key()
    if not key:
        sys.exit("FAL_KEY がない:generator/.env に FAL_KEY=… を 書く")
    os.environ["FAL_KEY"] = key
    for e, f in jobs:
        if (SITE / f"{e}_{f}.glb").is_file():
            continue
        print(f"{ENGINES[e]['label']} × {f}", flush=True)
        try:
            run_one(e, f, *inputs[f])
        except Exception as err:  # 1つ失敗しても 次へ(同じものを 自動で 送り直さない)
            print(f"  失敗:{type(err).__name__}: {str(err)[:300]}", flush=True)


if __name__ == "__main__":
    main()
