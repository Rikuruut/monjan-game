"""新しい一時ファイルの期限管理と、開発者メニュー用の容量集計。"""

from __future__ import annotations

import json
import logging
import os
import shutil
import stat
import time
from pathlib import Path

from . import config, session
from .env import env_flag
from .openai_client import MAX_IMAGE_CANDIDATES
from .storage import MONSTER_FILES, OUTPUT_NAME_PATTERN, PHOTO_NAME, RESULT_NAME, candidate_name
from .uploads import PHOTO_ID_PATTERN, remove_upload

logger = logging.getLogger(__name__)
TEMP_SECONDS = 3600
SWEEP_SECONDS = 600
CANDIDATE_FILES = {candidate_name(i) for i in range(MAX_IMAGE_CANDIDATES + 1)}


def clean_expired() -> None:
    """中断・通信失敗時の後始末。以前の写真や候補は日付だけでは消さない。"""
    cutoff = time.time() - TEMP_SECONDS
    for path in config.UPLOADS_DIR.iterdir():
        try:
            if path.suffix not in (".json", ".used", ".candidates") or path.is_symlink() or path.stat().st_mtime > cutoff:
                continue
            if path.suffix == ".candidates" and OUTPUT_NAME_PATTERN.fullmatch(path.stem):
                session.finish_candidates(path.stem)
            elif path.suffix in (".json", ".used") and PHOTO_ID_PATTERN.fullmatch(path.stem):
                meta = json.loads(path.read_text(encoding="utf-8"))
                if isinstance(meta, dict) and meta.get("temporary") is True:
                    remove_upload(path.stem)
        except (OSError, ValueError) as e:
            logger.warning("一時ファイルの確認をスキップしました: %s", e)


def storage_usage() -> dict:
    """フォルダ内のファイルサイズを集計する。外部リンクはたどらず、個別のパスは返さない。"""
    monsters = candidates = photos = 0
    partial = False

    def size(folder: Path) -> int:
        nonlocal monsters, candidates, photos, partial
        total = 0
        output = folder.parent == config.OUTPUTS_DIR and OUTPUT_NAME_PATTERN.fullmatch(folder.name)
        has_image = has_result = False
        try:
            with os.scandir(folder) as entries:
                for entry in entries:
                    try:
                        info = entry.stat(follow_symlinks=False)
                    except OSError:
                        partial = True
                        continue
                    if getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT:
                        continue
                    if stat.S_ISDIR(info.st_mode):
                        total += size(Path(entry.path))
                    elif stat.S_ISREG(info.st_mode):
                        total += info.st_size
                        if output:
                            has_image |= entry.name in MONSTER_FILES
                            has_result |= entry.name == RESULT_NAME
                            if entry.name in CANDIDATE_FILES:
                                candidates += info.st_size
                            elif entry.name == PHOTO_NAME:
                                photos += info.st_size
                        elif folder == config.UPLOADS_DIR and entry.name.endswith(".jpg"):
                            photos += info.st_size
        except OSError:
            partial = True
        if has_image and has_result:
            monsters += 1
        return total

    outputs = size(config.OUTPUTS_DIR)
    uploads = size(config.UPLOADS_DIR)
    return {
        "monsters": monsters, "outputs_bytes": outputs, "uploads_bytes": uploads,
        "candidate_bytes": candidates, "photo_bytes": photos,
        "free_bytes": shutil.disk_usage(config.OUTPUTS_DIR).free, "partial": partial,
        "keep_candidates": env_flag("KEEP_CANDIDATES"), "keep_photos": env_flag("KEEP_SOURCE_PHOTOS"),
    }
