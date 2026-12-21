# モンじゃん！ 同期サーバー

既存のカード公開サイトとは別の Cloudflare Worker を使います。プレイ中の原本は両PCに残ります。ゲーム側の設定方法は [SETUP.md](../SETUP.md) を参照してください。

## 既存環境の保守

- Worker と D1 の名前は monjan-sync、非公開 R2 バケットの名前は monjan-sync-art です。R2 に公開URLは不要です。
- このディレクトリの wrangler.jsonc は作業PC専用です。Git に含まれないので、別の保守PCでは wrangler.example.jsonc をコピーし、既存 D1 の database_id を設定してください。運営PCでの通常起動には不要です。
- R2 を有効化してバケットを作成したら、wrangler.jsonc の r2_buckets を見本と同じにします。バケット名・対象アカウントを確認してから、このディレクトリで以下を実行します。

```powershell
npx.cmd wrangler@4 d1 execute DB --remote --file schema.sql
npx.cmd wrangler@4 deploy
```

- KEY_A と KEY_B は Worker のシークレットです。各端末で異なる十分に長いランダムな値を使います。初回または紛失時だけ `npx.cmd wrangler@4 secret put KEY_A` などで更新し、該当端末の設定を入れ替えます。端末設定は device（A または B）、url（Worker の HTTPS URL、末尾の / なし）、token（該当するキー）の JSON ファイルです。キーや設定ファイルはGitに追加しません。
- 認証キーを持つ端末は相手側のデータを読めます。信頼できる2台のみを登録してください。管理画面は各PCのローカル接続専用です。

## 保存範囲と復旧

共通図鑑には Worker の `/v1/gallery`（Bが掲載リストを置き換え、AとBが読む）と `/v1/covers/<hash>`（Bが送信、Aが読む）を使います。非公開R2の `gallery/B/` にカード表のWebPと最新のリストを保存します。D1の移行は不要です。Workerだけを更新するにはこのフォルダーで `npx.cmd wrangler@4 deploy` を実行します。認証確認は `/v1/status` の `gallery: 1` で行えます。権限のテストは `node --test worker.test.mjs` です。

D1 は端末・記録の種類・レコードID単位に最新の値を保持します。料金は行番号と時刻で識別するため、既存の料金ログは並べ替えず、追記方式で管理します。R2 に保存するのは生成済みモンスターの画像を WebP に変換したものです。相手側には一覧用の縮小画像を保存します。プレイ状況や料金の集計用であり、双方向にゲームを編集する機能はありません。

同期を止める場合は両方のPCで MONJAN_SYNC=false にしてゲームを再起動します。停止してもクラウドに送信した記録と画像は残ります。削除は自動伝播しません。データベースやバケットを作り直した場合は、停止中に両方のPCの generator/operations 内の sync-*.sqlite3 と art-* を別の場所に退避してから再同期してください。records.sqlite3 は原本のため移動しません。

## 開発時の確認

通常の `python -m pytest tests/test_cloud_sync.py` はメモリー上の模擬サーバーを使います。ローカルの Wrangler でテストする場合は本番とは別の一時フォルダーに worker.mjs、schema.sql、見本の設定を置き、テスト用の .dev.vars を用意します。テストキーは tests/test_cloud_sync.py のローカル専用値を使います。

```powershell
npx.cmd wrangler@4 d1 execute DB --local --file schema.sql
npx.cmd wrangler@4 dev --local --ip 127.0.0.1 --port 8793
```

別のターミナルで generator に移動し、MONJAN_TEST_LOCAL_WORKER=1 をテスト時のみ環境変数に設定して同じテストを実行します。テスト専用の空のローカルDBを使い、実データと分けてください。
