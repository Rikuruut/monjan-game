"""モンじゃん! プロトタイプ のFastAPIサーバー。

PCのブラウザとスマホのブラウザの両方からアクセスして使う。
起動すると、スマホで開くURLをターミナルに表示する。

ここではアプリを組み立てるだけ。中身は次のとおり分けてある。
    config.py(.env・フォルダの場所)/ routes/(API と画面の入口)/ pipeline.py(生成の流れ)/
    session.py(名前の選択・photo_id とフォルダ)/ uploads.py(届いた写真)/ themes.py(PC用ページの見た目)
"""

from __future__ import annotations

import logging
import os
import re
import sys
from contextlib import asynccontextmanager

import anyio
from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from starlette.datastructures import MutableHeaders

from . import config  # 先に読み込む(.env の読み込みとログの設定)
from . import cloud_sync
from . import data_usage, pc_link, pipeline
from .kiosk import kiosk_enabled, open_kiosk_in_background
from .net_utils import port_in_use
from .printing import print_queue, read_print_state_checked
from . import operations, print_session
from .publish import publisher
from .routes import gallery, generate, link, monsters, name_test, pages, publish
from .routes import pc_link as pc_link_routes
from .routes import staff as staff_routes
from .routes import operations as ops_routes
from .routes import management as management_routes

logger = logging.getLogger(__name__)


async def _clean_temporary_files() -> None:
    while True:
        try:
            if not pipeline.generate_lock.locked():
                await anyio.to_thread.run_sync(data_usage.clean_expired)
                await anyio.to_thread.run_sync(print_queue.clean_sent_pdfs)
        except OSError as e:
            logger.warning("一時ファイルの整理を見送りました: %s", e)
        await anyio.sleep(data_usage.SWEEP_SECONDS)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """起動したときに、スマホで開くURLをターミナルに表示する。"""
    print("", flush=True)
    print("=" * 56)
    print("  モンじゃん! プロトタイプ サーバーを起動しました")
    print("=" * 56)
    print(f"  PC用ページ   : http://localhost:{config.PORT}/")
    print(f"  スマホ用ページ: {config.phone_url()}", flush=True)
    print("", flush=True)
    print("  ※ PCとスマホを同じWi-Fiにつないでください")
    # PC 2台の つなぎ(app/pc_link.py。.env の PC_LINK が off なら 何も出さない)。役を 大きく 出す(書き忘れに 気づくため)
    print_session.session.stop()
    if print_session.configured() == "printer":
        print("  実機印刷は停止中です。会場でタイトルの F2 →「実機印刷」から開始してください。", flush=True)
    ops_routes.startup()
    for line in pc_link.startup_lines():
        print(line)
    print("=" * 56)
    print("", flush=True)
    # 前のサーバーで 刷り終わらなかった カードを「失敗」に直す(開発者メニューの「印刷」から 刷りなおせる)
    try:
        print_queue.recover_interrupted()
        operations.reconcile(read_print_state_checked)
    except Exception as e:   # 印刷の記録が読めなくても 展示は止めない
        logger.warning("印刷の記録を 確かめられませんでした: %s", e)
    # 公開版の みんなのカード(app/publish.py。.env の PUBLISH_MODE が off なら 何もしない)。止まっていたあいだの分も 追いつく
    publisher.start()
    # (2台目)番号まちの カードに 1台目から 番号を もらう 作業スレッド。止まっていたあいだの 番号まちも 埋める
    pc_link.filler.start()
    if publisher.status()["url"] and publisher.status()["mode"] == "cloudflare":
        print(f"  公開の みんなのカード: {publisher.status()['url']}", flush=True)
    async with anyio.create_task_group() as tasks:
        tasks.start_soon(_clean_temporary_files)
        tasks.start_soon(cloud_sync.background)
        try:
            yield
        finally:
            print_session.session.stop()
            tasks.cancel_scope.cancel()


class NoCacheForPages:
    """画面のファイル(HTML・CSS・JavaScript)に「毎回、変わっていないか確認する」指示を付ける。

    ※ 2026年10月31日:PC画面を作り直したあと、ブラウザが古い pc.js と style.css を使い回し、
      新しい pc.html と組み合わさって画面が崩れた(サーバーへの読み込みが1回もなかった)。
      指示がないと、ブラウザは自分の判断で古いファイルを使うことがあるため。
      変わっていなければ短い返事(304)で済むので、表示は遅くならない。
    ※ 2026年11月9日:@app.middleware("http") から、軽い ASGI の形に書きかえた
      (API の返事や絵まで、すべての返事を包み直していたため。付ける指示は同じ)。
    """

    def __init__(self, app) -> None:
        self.app = app

    @staticmethod
    def is_page(path: str) -> bool:
        return path in ("/", "/phone", "/card") or path.startswith(("/static/", "/battle"))

    async def __call__(self, scope, receive, send) -> None:
        if scope["type"] != "http" or not self.is_page(scope["path"]):
            await self.app(scope, receive, send)
            return

        async def send_with_header(message) -> None:
            if message["type"] == "http.response.start":
                # ビルドごとに名前が変わるJS/CSSだけを再確認なしで使う。
                hashed = re.fullmatch(r"/(?:static/)?battle/assets/index-[\w-]{8,}\.(?:js|css)", scope["path"])
                immutable = hashed and message["status"] == 200
                MutableHeaders(scope=message)["Cache-Control"] = "public, max-age=31536000, immutable" if immutable else "no-cache"
            await send(message)

        await self.app(scope, receive, send_with_header)


app = FastAPI(title="モンじゃん! プロトタイプ", lifespan=lifespan)
app.add_middleware(NoCacheForPages)

# 静的ファイルの配信
# uploads/ と outputs/ は丸ごとは公開しない(届いた写真と、できた絵だけを API で返す)。
# ※ 2026年11月2日:それまでは両方を公開していて、outputs/ のフォルダ名は日時なので、
#   同じ Wi-Fi の誰でも、子供の写真(photo.jpg)や記録のファイルを推測して開けた
app.mount("/static", StaticFiles(directory=config.STATIC_DIR), name="static")

# じゃんけんバトル(友人の担当。React で作り、ビルドしたものを static/battle/ に置く)。
# タイトル画面もここにあるので、展示は /battle/ から始まる
if (config.BATTLE_DIR / "index.html").is_file():
    app.mount("/battle", StaticFiles(directory=config.BATTLE_DIR, html=True), name="battle")
else:
    logger.warning("static/battle/ がありません。battle/ で npm.cmd run build してください")

for module in (pages, link, generate, monsters, name_test, gallery, publish, pc_link_routes, staff_routes, ops_routes, management_routes):
    app.include_router(module.router)


def main() -> None:
    """`python -m app.main` で起動するための入口。"""
    import uvicorn

    port = config.PORT
    # ※ 2026年11月2日:前のサーバーが窓のないまま残っていると、新しいサーバーは起動に失敗するのに、
    #   キオスクは前のサーバーの画面を開いてしまい、古いコードのまま動いているように見えた
    if port_in_use(port):
        print(f"\n  ポート {port} は、もう別のサーバーが使っています(前のサーバーが残っているかもしれません)。\n"
              "  タスクマネージャーで python.exe を終わらせるか、PC を再起動してから、もう一度起動してください。\n", flush=True)
        raise SystemExit(1)

    server = uvicorn.Server(uvicorn.Config("app.main:app", host="0.0.0.0", port=port, reload=False))

    # PC用ページをキオスクモードで開く(.env の KIOSK_MODE=false で開かない)。ブラウザを閉じたらサーバーも止める。
    # uvicorn を直接動かしたとき(確認用の一時サーバーなど)は開かないよう、ここで行う
    if kiosk_enabled():
        open_kiosk_in_background(port, on_close=lambda: setattr(server, "should_exit", True))

    server.run()
    # ※ 2026年12月11日:キオスクを閉じて uvicorn が止まっても、裏の作業(カードの絵を撮る Edge・wrangler の
    #   取りこみ などの スレッド)を Python が 待ちつづけ、ポートを閉じた サーバーが いくつも残った。
    #   残った サーバーは 公開の見回りを続け、届かない 自分へ 絵を頼んでは 警告を 出しつづけた。
    #   止まったら 残りを待たずに 終わる(刷っている途中の印刷は 次の起動で「失敗」に直り、刷り直せる)
    logger.info("サーバーを止めました")
    logging.shutdown()
    sys.stdout.flush()
    sys.stderr.flush()
    os._exit(0)


if __name__ == "__main__":
    main()
