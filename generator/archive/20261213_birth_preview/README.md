# 誕生の演出プレビュー(現行 / 改善)

`design/birth-handoff.md` の ④ を 本編に入れる前に 見くらべるためのページ(2026年12月13日)。本編のファイルは変えていない。このフォルダを消せば 元どおり。

## 開き方
```powershell
cd generator
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8765 --lifespan off
```
ブラウザで http://127.0.0.1:8765/static/preview/birth/index.html

- `--lifespan off` は 起動時の 印刷の列・公開(Cloudflare)を 動かさないため(`.env` が printer / cloudflare でも 何も送らない)。
  ふだんの起動(`python -m app.main`)のままでも http://localhost:8000/static/preview/birth/index.html で開ける
- 見本の道(`demo=1`)なので API は呼ばない(0円)。撮影・印刷・保存・公開は 起こさない

## できること
- 左 = 現行(本物の `themes/fusion/effects.js`)・右 = 改善(`effects-v2.js`)。同じ見本の絵・同じ条件・同じ大きさ
- 条件:属性 9つ・連打パワー(0 / 半分 / 満タン)・卵 あり / なし・音(なし / 現行 / 改善 / 両方)・ほかの すがた あり / なし・名前(ゴリザミ / 10文字)・名前の決め方(手で / 自動で ● ● / 候補1つ)・動きを減らす(改善)・速さ 1× / 0.5×(GSAP の動きだけ)
- ◀ ● ▶ ボタンか キーボードの ← / Enter / → で「この すがたで いい?」→ なまええらび まで 本物の流れで操作できる
- 舞台の下に 誕生の始まりからの秒(静寂・割れる・絵が出た・属性の一撃・たんじょう!・カードに収まった・birth 終わり・名前の決定 など)
- 「読み直さずに もう一度」:ページを読み直さずに くり返し、要素の数が増えないかを見る

## ファイル
| ファイル | 中身 |
|---|---|
| `index.html`・`preview.css`・`preview.js` | 比較ページ(操作は上の帯) |
| `stage.html` | 本物の撮影ページ(`/?theme=fusion`)を読み、改善版だけ effects を差しかえて描く |
| `harness.js` | 舞台の中の道具(条件を入れる・時刻を知らせる・自動で ●) |
| `effects-v2.js`・`birth-v2.css` | 改善版。effects.js の写しで、`birth()` だけ作り直した |

## 本編へ入れるとき
`effects-v2.js` の `birth()` まわり(と s4 から離れたときの片づけの1行)を `themes/fusion/effects.js` へ移し、`birth-v2.css` を `style.css` へ。
BGM を絞るのは プレビューでは Howler の中を探しているので、`sound.js` に 絞る / 戻す 関数を足す。そのあと このフォルダを消す。
