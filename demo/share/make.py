"""紹介の画像(demo/assets/share.jpg)を 撮った PNG から作る。使い方:python demo/share/make.py <撮った PNG>"""
import sys
from pathlib import Path

from PIL import Image

Image.open(sys.argv[1]).convert("RGB").save(Path(__file__).parent.parent / "assets/share.jpg", quality=86, optimize=True, progressive=True)
