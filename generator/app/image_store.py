"""原寸画像の保存。PNG と同じ画素で、小さくなる場合だけ可逆 WebP にする。"""

from __future__ import annotations

import io
import logging
import os
from pathlib import Path
from tempfile import NamedTemporaryFile

from PIL import Image

logger = logging.getLogger(__name__)


def image_path(png: Path) -> Path:
    """既存の PNG、変換後の WebP のどちらでも読めるようにする。"""
    webp = png.with_suffix(".webp")
    return webp if webp.is_file() else png


def same_pixels(png: bytes, stored: Path) -> bool:
    with Image.open(io.BytesIO(png)) as source, Image.open(stored) as saved:
        return (source.size == saved.size
                and source.convert("RGBA").tobytes() == saved.convert("RGBA").tobytes())


def _encode(png: bytes, method: int) -> bytes:
    with Image.open(io.BytesIO(png)) as source:
        # 色管理・撮影情報付きや16ビットの画像を勝手に変換しない。
        if (source.format != "PNG" or source.mode not in ("RGB", "RGBA") or png[24] != 8
                or source.is_animated or source.info):
            return png
        buf = io.BytesIO()
        source.save(buf, format="WEBP", lossless=True, exact=True, method=method)
        return buf.getvalue() if buf.tell() < len(png) else png


def _write_verified(target: Path, data: bytes, png: bytes, stamp: int | None) -> None:
    with NamedTemporaryFile(dir=target.parent, suffix=".tmp", delete=False) as f:
        tmp = Path(f.name)
    try:
        tmp.write_bytes(data)
        if target.suffix == ".webp" and not same_pixels(png, tmp):
            raise ValueError("圧縮前後で画素が一致しません")
        if stamp is not None:
            os.utime(tmp, ns=(stamp, stamp))
        tmp.replace(target)
    finally:
        tmp.unlink(missing_ok=True)


def save_image(png_path: Path, png: bytes, *, method: int = 1, stamp: int | None = None) -> Path:
    """完成した画像を同じフォルダで検証してから差し替える。圧縮できない場合は PNG を使う。"""
    webp = png_path.with_suffix(".webp")
    try:
        data = _encode(png, method)
        if data is not png:
            _write_verified(webp, data, png, stamp)
            png_path.unlink(missing_ok=True)
            return webp
    except (OSError, ValueError, KeyError, RuntimeError) as exc:
        logger.warning("WebP にできないため PNG を使います (%s): %s", png_path.name, exc)
    _write_verified(png_path, png, png, stamp)
    webp.unlink(missing_ok=True)
    return png_path


def png_bytes(path: Path) -> bytes:
    """スマホにはこれまでどおり PNG を渡す。変換後の PNG はディスクに残さない。"""
    if path.suffix == ".png":
        return path.read_bytes()
    with Image.open(path) as image:
        buf = io.BytesIO()
        image.save(buf, format="PNG", compress_level=2)
        return buf.getvalue()
