"""Hugging Face の無料デモ(TRELLIS.2 / Hunyuan3D-2.1)で モンスターの絵から 3D(GLB)を作る試し。

使い方:.venv\\Scripts\\python.exe gen.py trellis 20261208_231603
送るのは generator/outputs/<フォルダ>/ の原画だけ。結果は out/<エンジン>_<フォルダ>.glb
"""
import json
import shutil
import sys
import time
from pathlib import Path

from gradio_client import Client, handle_file

HERE = Path(__file__).resolve().parent
OUTPUTS = HERE.parent.parent / "generator" / "outputs"
OUT = HERE / "out"


def trellis(img: Path) -> tuple[Path, dict]:
    c = Client("microsoft/TRELLIS.2", verbose=False)
    c.predict(api_name="/start_session")
    pre = c.predict(handle_file(str(img)), api_name="/preprocess_image")
    glb = c.predict(
        image=handle_file(pre if isinstance(pre, str) else pre["path"]),
        seed=0, resolution="512",
        decimation_target=150000, texture_size=1024,
        api_name="/generate_glb",
    )
    return Path(glb if isinstance(glb, str) else glb["value"]), {"resolution": 512, "faces": 150000, "texture": 1024}


def hunyuan(img: Path) -> tuple[Path, dict]:
    c = Client("tencent/Hunyuan3D-2.1", verbose=False)
    res = c.predict(
        image=handle_file(str(img)), steps=30, guidance_scale=5.0, seed=1234,
        octree_resolution=256, check_box_rembg=True, num_chunks=8000, randomize_seed=False,
        api_name="/generation_all",
    )
    # 戻りは (形だけ, 色つき, html, 統計, seed)
    textured = res[1] if res[1] else res[0]
    return Path(textured if isinstance(textured, str) else textured["value"]), {"stats": res[3]}


def sf3d(img: Path) -> tuple[Path, dict]:
    """Stable Fast 3D。背景抜きの下見(requires_bg_remove)→ 作る(run_button)。"""
    c = Client("stabilityai/stable-fast-3d", verbose=False)
    pre = c.predict(handle_file(str(img)), 0.85, api_name="/requires_bg_remove")
    res = c.predict(handle_file(str(img)), 0.85, "None", -1, 1024, api_name="/run_button")
    glb = res[1]
    return Path(glb if isinstance(glb, str) else glb["value"]), {"preview": str(pre[0]) if isinstance(pre, (list, tuple)) else str(pre)}


def hunyuan2_shape(img: Path) -> tuple[Path, dict]:
    """Hunyuan3D-2(前の版)の 形だけ。色は付かない。"""
    c = Client("tencent/Hunyuan3D-2", verbose=False)
    res = c.predict(caption=None, image=handle_file(str(img)), steps=30, guidance_scale=5.0, seed=1234,
                    octree_resolution=256, check_box_rembg=True, num_chunks=8000, randomize_seed=False,
                    api_name="/shape_generation")
    f = res[0]
    return Path(f if isinstance(f, str) else f["value"]), {"stats": res[2]}


def hunyuan2_all(img: Path) -> tuple[Path, dict]:
    """Hunyuan3D-2(前の版)の 形 + 色。"""
    c = Client("tencent/Hunyuan3D-2", verbose=False)
    res = c.predict(caption=None, image=handle_file(str(img)), steps=30, guidance_scale=5.0, seed=1234,
                    octree_resolution=256, check_box_rembg=True, num_chunks=8000, randomize_seed=False,
                    api_name="/generation_all")
    f = res[1] or res[0]
    return Path(f if isinstance(f, str) else f["value"]), {"stats": res[3]}


def main() -> None:
    engine, folder = sys.argv[1], sys.argv[2]
    img = OUTPUTS / folder / "monster.webp"
    if not img.is_file():
        img = img.with_suffix(".png")
    OUT.mkdir(exist_ok=True)
    t = time.perf_counter()
    path, info = {"trellis": trellis, "hunyuan": hunyuan, "sf3d": sf3d, "hy2shape": hunyuan2_shape, "hy2": hunyuan2_all}[engine](img)
    sec = round(time.perf_counter() - t, 1)
    dst = OUT / f"{engine}_{folder}{path.suffix}"
    shutil.copy(path, dst)
    print(json.dumps({"engine": engine, "folder": folder, "seconds": sec, "file": dst.name,
                      "kb": dst.stat().st_size // 1024, **info}, ensure_ascii=False, default=str))


if __name__ == "__main__":
    main()
