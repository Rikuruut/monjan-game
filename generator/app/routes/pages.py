"""画面のページ(PC用・スマホ用・カード)と、PC用ページのテーマの一覧。"""

from __future__ import annotations

from fastapi import APIRouter
from fastapi.responses import FileResponse

from .. import config
from ..themes import list_themes, resolve_theme

router = APIRouter()


@router.get("/")
async def page_pc(theme: str | None = None) -> FileResponse:
    """PC用ページ(展示の大画面)。?theme= で見た目を切りかえる。"""
    return FileResponse(config.THEMES_DIR / resolve_theme(theme) / "index.html")


@router.get("/api/themes")
async def api_themes() -> dict:
    """使えるテーマの一覧と、いま何も付けないときに使われるテーマ。"""
    themes = list_themes()
    return {"themes": themes, "default": resolve_theme(None, themes)}


@router.get("/phone")
async def page_phone() -> FileResponse:
    """スマホ用ページ。"""
    return FileResponse(config.STATIC_DIR / "phone.html")


@router.get("/card")
async def page_card() -> FileResponse:
    """カードのページ(印刷用。2026年11月9日の試作。app/card.py・static/card/)。

    /card?id=<photo_id か outputs のフォルダ名か demo>(&print=1 で印刷)。
    """
    return FileResponse(config.STATIC_DIR / "card" / "card.html")


# フライヤーの 案(2026年12月11日):a = 夜空(はじめの 案)・b = 森・c = 白地の ポスター・d = パックの 絵。all = 4案の 見くらべ。
# guide = あそびかたの紙(保護者向けに 遊びの流れ。QR なし)。
# poster〜poster-d = 本番(2027年1月16・17日 イオンモール宮崎)の ポスターの 4案(2026年12月16日)・posters = その見くらべ
FLYER_DESIGNS = {
    "a": "index.html", "b": "b.html", "c": "c.html", "d": "d.html", "all": "all.html",
    "guide": "guide.html",
    "poster": "poster.html", "poster-b": "poster-b.html", "poster-c": "poster-c.html", "poster-d": "poster-d.html",
    "posters": "poster-all.html",
}


@router.get("/flyer")
async def page_flyer(design: str | None = None) -> FileResponse:
    """文化祭(2026年12月11日)に 机・ホワイトボードに 置く A4 の紙(static/flyer/)。
    公開版の みんなのカードの QR(/api/publish-qr.svg)と 看板モンスター3体の カード(/card?id=boss-…)。ブラウザで 印刷する。
    ?design= で 案を えらぶ(知らない 値は a)。"""
    name = FLYER_DESIGNS.get((design or "a").lower(), FLYER_DESIGNS["a"])
    return FileResponse(config.STATIC_DIR / "flyer" / name)


@router.get("/sound-test")
async def page_sound_test() -> FileResponse:
    """誕生のジングルの聴きくらべ(開発用。2026年11月26日。static/sound-test/)。Web Audio で合成し、WAV に書き出せる。"""
    return FileResponse(config.STATIC_DIR / "sound-test" / "index.html")
