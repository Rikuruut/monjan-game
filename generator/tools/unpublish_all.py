"""公開版の みんなのカード(app/publish.py)を 全部 取り下げる。「おわりました」だけの ページを 上げなおす。API(OpenAI)は使わない。

先に .env の PUBLISH_MODE を off にして サーバーを止めておく(動いていると また上げてしまう)。
サイトごと消すときは Cloudflare の管理画面(Workers & Pages → プロジェクト → 設定 → 削除)。古い公開の記録(デプロイ)も そこで消せる。

使い方(generator/ で):
    .\\.venv\\Scripts\\python.exe -m tools.unpublish_all
"""

from __future__ import annotations

import sys

from app import config  # noqa: F401  .env を読む
from app.publish import deploy_to_cloudflare, publish_mode, publish_url

CLOSED_PAGE = """<!doctype html>
<html lang="ja"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>モンじゃん!</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#1F4D3A;color:#FFF8E6;
font-family:"Hiragino Maru Gothic ProN","Meiryo",sans-serif;text-align:center;font-size:20px;padding:24px}</style>
</head><body><p>モンじゃん! の みんなの カード は おわりました。<br>あそんでくれて ありがとう!</p></body></html>
"""


def main() -> int:
    if publish_mode() == "cloudflare":
        print("先に .env の PUBLISH_MODE を off にして、サーバーを止めてください(動いていると また上げます)。")
        return 1
    folder = config.OUTPUTS_DIR / "public-closed"
    folder.mkdir(parents=True, exist_ok=True)
    for old in folder.iterdir():
        if old.is_file():
            old.unlink()
    (folder / "index.html").write_text(CLOSED_PAGE, encoding="utf-8")
    (folder / "robots.txt").write_text("User-agent: *\nDisallow: /\n", encoding="utf-8")
    (folder / "_headers").write_text("/*\n  X-Robots-Tag: noindex, nofollow\n", encoding="utf-8")
    print("「おわりました」の ページを 上げています…")
    print(deploy_to_cloudflare(folder))
    print(f"取り下げました: {publish_url()}(前の公開の記録は Cloudflare の管理画面で 消せます)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
