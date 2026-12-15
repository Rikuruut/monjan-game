"""色のない形(GLB)に、元の絵を 正面から映して 色を付ける。

1. isnet-anime で 絵の中の モンスターの形(マスク)を出す
2. 形を 4つの向きから見た 影絵と マスクを 重ね、いちばん合う 向き・大きさ・位置を探す
3. その向きから 絵を映す UV を付けて site/data/<フォルダ>.glb に書き出す(後ろ側は 前の絵が 鏡写しで映る)
使い方:.venv\\Scripts\\python.exe project.py 20261208_231603 20261208_131416
"""
import json
import sys
from pathlib import Path

import numpy as np
import onnxruntime as ort
import trimesh
from PIL import Image

HERE = Path(__file__).resolve().parent
OUTPUTS = HERE.parent.parent / "generator" / "outputs"
SITE = HERE / "site" / "data"
G = 4  # 影絵を 比べるときの 縮め方(1024×768 → 256×192)


def mask_of(img: Image.Image) -> np.ndarray:
    sess = ort.InferenceSession(str(HERE / "models" / "isnet-anime.onnx"), providers=["CPUExecutionProvider"])
    x = np.asarray(img.resize((1024, 1024), Image.LANCZOS), dtype=np.float32)
    x = x / max(x.max(), 1e-6) - np.array([0.485, 0.456, 0.406], dtype=np.float32)
    pred = sess.run(None, {sess.get_inputs()[0].name: x.transpose(2, 0, 1)[None]})[0][0, 0]
    pred = (pred - pred.min()) / max(pred.max() - pred.min(), 1e-6)
    m = Image.fromarray((pred * 255).astype(np.uint8)).resize(img.size, Image.LANCZOS)
    return np.asarray(m) > 64


def rot(yaw: float, pitch: float) -> np.ndarray:
    """y 軸まわりに yaw、x 軸まわりに pitch(度)回す行列。回したあと +z から 正射影で見る。"""
    a, b = np.radians(yaw), np.radians(pitch)
    ry = np.array([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]])
    rx = np.array([[1, 0, 0], [0, np.cos(b), -np.sin(b)], [0, np.sin(b), np.cos(b)]])
    return rx @ ry


def views(v: np.ndarray):
    """Hunyuan3D は 形を 横向きに そろえるが、絵は 斜めから 描かれている → 向きを ぐるっと 探す。
    (名前, 横の座標, カメラの向き(形の座標), 縦の座標)"""
    for pitch in (-20, -10, 0, 10, 20):
        for yaw in range(0, 360, 10):
            r = rot(yaw, pitch)
            p = v @ r.T
            yield f"yaw{yaw}_pitch{pitch}", p[:, 0], r.T @ np.array([0, 0, 1.0]), p[:, 1]


def splat(h, vy, k, w, hgt):
    """横 h・縦 vy(単位は 形の座標)を、1単位 k ピクセルで 中心に置いた 影絵。"""
    sil = np.zeros((hgt, w), bool)
    px = np.clip((h * k + w / 2).astype(int), 0, w - 1)
    py = np.clip((-vy * k + hgt / 2).astype(int), 0, hgt - 1)
    sil[py, px] = True
    # 点の すきまを うめる
    sil = sil | np.roll(sil, 1, 0) | np.roll(sil, 1, 1) | np.roll(sil, -1, 0) | np.roll(sil, -1, 1)
    return sil


def fit(verts: np.ndarray, mask: np.ndarray):
    H, W = mask.shape
    m = mask[::G, ::G]
    h_, w_ = m.shape
    ys, xs = np.nonzero(m)
    mcx, mcy = xs.mean(), ys.mean()
    # 1回目:向きだけを 粗く(点を 間引き、大きさは 外接の箱から)
    sub = verts[:: max(1, len(verts) // 30000)]
    coarse = []
    for name, hor, cam, vy in views(sub):
        hc, vc = hor - (hor.max() + hor.min()) / 2, vy - (vy.max() + vy.min()) / 2
        k0 = min((xs.max() - xs.min()) / np.ptp(hc), (ys.max() - ys.min()) / np.ptp(vc))
        sil = splat(hc, vc, k0, w_, h_)
        sy, sx = np.nonzero(sil)
        s = np.roll(sil, (int(round(mcy - sy.mean())), int(round(mcx - sx.mean()))), (0, 1))
        coarse.append(((s & m).sum() / max((s | m).sum(), 1), name))
    coarse.sort(reverse=True)
    keep = {n for _, n in coarse[:4]}
    # 2回目:よかった 向きの 近くで 大きさ・位置も
    best = None
    for name, hor, cam, vy in views(verts):
        if name not in keep:
            continue
        hc, vc = hor - (hor.max() + hor.min()) / 2, vy - (vy.max() + vy.min()) / 2
        k0 = min((xs.max() - xs.min()) / np.ptp(hc), (ys.max() - ys.min()) / np.ptp(vc))
        for k in k0 * np.arange(0.85, 1.16, 0.03):
            sil = splat(hc, vc, k, w_, h_)
            sy, sx = np.nonzero(sil)
            base = (int(round(mcx - sx.mean())), int(round(mcy - sy.mean())))
            for dx in range(-12, 13, 2):
                for dy in range(-12, 13, 2):
                    s = np.roll(sil, (base[1] + dy, base[0] + dx), (0, 1))
                    iou = (s & m).sum() / max((s | m).sum(), 1)
                    if best is None or iou > best[0]:
                        best = (iou, name, cam, k, base[0] + dx, base[1] + dy, hor, vy)
    iou, name, cam, k, ox, oy, hor, vy = best
    hc0, vc0 = (hor.max() + hor.min()) / 2, (vy.max() + vy.min()) / 2
    # 影絵の座標(縮めた画像)→ 元の画像の ピクセル
    px = ((hor - hc0) * k + w_ / 2 + ox) * G
    py = (-(vy - vc0) * k + h_ / 2 + oy) * G
    uv = np.stack([px / W, 1 - py / H], 1)
    return uv, {"view": name, "iou": round(float(iou), 3), "camera": cam.tolist()}


def main() -> None:
    SITE.mkdir(parents=True, exist_ok=True)
    index = []
    for folder in sys.argv[1:]:
        src = OUTPUTS / folder
        original = src / "monster.webp"
        img = Image.open(original if original.is_file() else src / "monster.png").convert("RGB")
        mask = mask_of(img)
        scene = trimesh.load(HERE / "out" / f"hy2shape_{folder}.glb")
        mesh = trimesh.util.concatenate(list(scene.geometry.values())) if hasattr(scene, "geometry") else scene
        # 面は へらさない(fast_simplification が この環境(Python 3.14)で 点43個の こわれた形を 返した)
        uv, info = fit(np.asarray(mesh.vertices), mask)
        mesh.visual = trimesh.visual.TextureVisuals(uv=uv, image=img)
        mesh.export(SITE / f"{folder}.glb")
        img.save(SITE / f"{folder}.jpg", quality=88)
        # 色なしの形も 比べる用に 置く
        plain = mesh.copy(); plain.visual = trimesh.visual.ColorVisuals(plain)
        plain.export(SITE / f"{folder}_shape.glb")
        r = json.loads((src / "result.json").read_text(encoding="utf-8"))
        m = r.get("monster", {})
        info.update(id=folder, name=m.get("monster_name"), animal=r.get("animal"), object=m.get("object_name"),
                    faces=int(len(mesh.faces)), kb=(SITE / f"{folder}.glb").stat().st_size // 1024)
        print(info)
        index.append(info)
    (SITE / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
