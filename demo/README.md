# モンじゃん! 体験版

ポートフォリオのサイトに置く、軽く遊べる版。サーバーも API も使わないので、遊ばれても料金はかからない。
仕様は [design/portfolio-demo.md](../design/portfolio-demo.md)。

## 開き方(この PC)
リポジトリの直下で:

```powershell
generator\.venv\Scripts\python.exe demo\build.py --serve
```

http://127.0.0.1:8123/monjan-demo/ を開く。止めるときは Ctrl + C。

スマホの版は、次のどちらかで見る(パソコンの画面では、パソコンの版に切りかわる)。
- パソコンの Edge:F12 → Ctrl + Shift + M でスマホの表示にして、読み直す
- 本物のスマホ:`--serve --lan` を付けて起動し、同じ Wi-Fi のスマホで、出てきた URL を開く。この開き方では https ではないので、「リンクをコピー」は長押しの案内になる(公開したあとはコピーできる)

組み立てには、効果音のファイル(`generator/static/sfx/`)も要る。Git に入っていないので、音のある PC で組み立てる(ないと止まる)。
組み立てには Node が要る(バトルのビルドに `battle/node_modules` を使う。なければ `cd battle; npm.cmd install`)。遊ぶ側には要らない。

## 中身
| 場所 | 中身 |
|---|---|
| `src/eggs.js` | たまご3つの中身(動物・物・名前・タイプ・説明・⚔♡・技の名前) |
| `src/select.html` | タイトル・モンモンの説明の入れ物・えらぶ画面・展示版の紹介の窓・消音ボタン |
| `src/intro.html`・`intro.css`・`intro.js` | タイトルのつぎの、モンモンの説明4枚とスキップ(パソコンとスマホの共通。`build.py` が両方のページに入れる)。セリフは `intro.js` の `LINES`、絵や字の大きさは `intro.css` の `--pic` など |
| `src/demo.js` | 展示版の部品とのつなぎ、時間(ファイルの先頭の `MIX_MS` など) |
| `src/demo.css` | キーボードの見た目と、えらぶ画面 |
| `kanji.json` | 展示版のひらがなの文 → 体験版の漢字の文の表。`static` は撮影側、`battle` はバトル側のファイルごと。組み立てるときに当てる |
| `src/title.css`・`title.js` | タイトルの見た目と、出すきっかけ・曲の切りかえ(タイトルの曲 ⇔ 合体の画面の曲。パソコンとスマホの共通。大きさは `--t`)。見た目は展示版の `battle/src/styles/title.css` に合わせてある |
| `src/keys.css` | キーの絵と消音ボタン(えらぶ画面とバトルの共通) |
| `src/phone.html`・`phone.css`・`phone.js` | スマホの版(1ページで、タイトル → モンモンの説明 → えらぶ → 合体 → 誕生 → カード → 動画)。時間と連打の数は `phone.js` の先頭。合体の画面は展示版に合わせてある(台座のゲージ・天気・金の翼の台座・ヒビの光)。うずの線・天気の模様・オーラの動きは `build.py` が展示版から取り出して入れ、粒は展示版の `evolution/particles.js` を使う。カードは展示版の印刷カード(`generator/static/card/`)の HTML と CSS を `build.py` が取り出して入れる |
| `src/fonts.js` | これから出る字の字体を先に読む(3つのページの共通)。プログラムの中の字は `build.py` が集めて入れる |
| `src/sounds.js` | 録音の効果音とじゃんけんの声を、画面ごとのまとめ(`dist/assets/sound/` の `site`・`phone`・`battle`)から取り出す(3つのページの共通)。読めないときは仮の音・合成音で鳴る |
| `src/mute.js` | 消音ボタン(えらぶ画面とスマホの版の共通) |
| `src/site.js` | おわりの「作品ページへ戻る」の行き先。リンクの最後の印(`?from=a` など)ごとに、ここに登録する |
| `share/` | リンクを貼ったときに出る紹介画像(`assets/share.jpg`・1200×630)のもと |
| `public/README.md` | 公開するリポジトリに入れる説明 |
| `licenses/` | 字体のライセンス文。`build.py` がほかの部品の分と合わせて `dist/licenses.txt` にする |
| `battle/` | バトルのページ。`App.tsx` が進み方、`Ending.tsx` がおわりの画面、`monsters.ts` が相手2体、`words.ts` がキー用・タップ用の言いかえ |
| `battle/swap/` | 展示版の部品の代わりに使うもの(操作盤・ボタンの印・勝ったあとの2択 など) |
| `battle/build.mjs` | `battle/src/` を体験版用にビルドする(`build.py` が呼ぶ) |
| `assets/` | たまご3つと、展示版の紹介の窓で使うモンスターの絵と物の写真。`assets/battle/` はスマホの版で見せるバトルの動画と表紙。`assets/phone/` はスマホの版の台座(展示版の `forest-dais.png`・`forest-dais-max.png` を 1200×400 の WebP に縮めたもの)と、カードのロゴ・攻撃の剣(展示版の `logo.png`・`monjan_attack_crossed_swords.png` を縮めたもの)、モンモンの絵(展示版の `battle/public/assets/guide/` を 400×400 に縮めたもの) |
| `build.py` | `dist/` に組み立てる。録音の音は、展示版のプログラムに書いてある分から集めて1つのファイルにまとめる(使わない音・切る長さは `SITE_CUTS`・`PHONE_SKIP`・`BATTLE_SKIP`)。公開してはいけないものが混ざると止まる |
| `dist/` | できあがり(Git に入れない) |

- 合体と誕生の画面は、展示版(`generator/static/`)のファイルを写して使う。バトルは `battle/src/` をそのまま読み、`battle/swap/` にある部品だけ差しかえて `dist/battle/` に作る。どちらも展示版のファイルは変えない。
- 展示版の文言やファイル名を変えると、組み立てが `build.py` の `swap`・`kanji.json`・`build.mjs` で止まることがある。止まった行を今の文言に合わせる。
- 文を足すときは漢字で書く。ふりがなは出さない。展示版から来る文は `kanji.json` に、体験版だけの文はそのファイルに直接書く。`words.ts` の言いかえは、漢字にしたあとの文に当たる。
- 小さい札の漢字は、太い見出しの字体だと画がつぶれるので、丸ゴシックにする(`battle/demo-battle.css` の最後)。
- `battle/main.tsx` の読みこみ順(部品 → `styles/`)は展示版と同じにしておく。逆にすると結果の画面がくずれる。

## 素材の出どころ
- モンスターの絵:展示版の AI(`generator/outputs/` の `20261208_231603`・`20261219_134543`・`20261222_133653`)
- モンモンの説明と紹介の窓のロウガライド:`battle/public/monsters/boss_wolf_bicycle.png`
- タブとホーム画面のアイコン:`design/windows-icon/a3.png`(展示版の「モンじゃん！.exe」と同じ絵。`build.py` が 3つの大きさに縮める)
- モンモン:展示版の案内役(`battle/public/assets/guide/`。AI で描いたもの)
- やかん・はさみ・自転車:自分たちで撮った写真(自転車は、メーカー名・車種名・登録シールを消してある)
- くし:Nataliya Vaitkevich / Pexels( https://www.pexels.com/photo/black-comb-on-white-surface-8468152/ )
- じゃんけんの声:あみたろの声素材工房( https://amitaro.net/ )。クレジットが必須なので、タイトルのいちばん下・バトルのおわりの画面・`licenses.txt`・公開するリポジトリの説明に書いてある。消さない
- 効果音:効果音ラボ( https://soundeffect-lab.info/ )。アプリに組みこんで GitHub に置くのは可(できる範囲で音のファイルを隠す)。音だけを配るのは禁止なので、まとめて中身もずらしてある。パックを開ける音は Kenney(CC0)
- 合体中の曲(`fusion1.mp3`):ElevenLabs( https://elevenlabs.io/ )の効果音作成(無料プラン)。クレジットが必須なので、タイトルのいちばん下・`licenses.txt`・公開するリポジトリの説明に書いてある。音だけのファイルとして出すのは禁止なので、効果音と同じ まとめに入れてある(`design/portfolio-demo.md` の 12)
- ほかの曲と誕生の音:Suno
- バトルの動画3本:体験版のバトルを Edge で動かして撮り、約29秒に切りつないだもの(音なし・960×540・1本 約3MB)。バトルの見た目や、文・たまごのモンスターを変えたら撮り直す

## 遊びの流れ
タイトル → モンモンの説明 → 選ぶ → 合体 → 誕生 → 遊び方 → 1体目(サメラソル。はじめは指南つき)→「ボスに挑む / ここで終わる」→ ボス(ブロロオン)→ おわり。

- 負けたら「もう一度 / 終わる」。もう一度は負けた相手から。
- 同じタブの2回目からは、遊び方と指南を出さない。
- タイトルとモンモンの説明は、ページを開いたときに出る(説明は右上の「スキップ」か Esc でとばせる)。「ほかのたまごも割る」で戻ったときは出さず、選ぶ画面から。
- バトルの途中で読み直すと、タイトルに戻る。
- スマホ(画面の短い辺が 600px より小さい)は、タイトル → モンモンの説明 → 選ぶ → 連打で合体 → 誕生 → カード → バトルの動画 →「続きはパソコンで遊べます」。

## できている所
パソコンとタブレットで、最初から最後まで遊べる。スマホは、誕生までを遊んで、バトルは動画で見る。
まだ:本物のタブレットと iPhone、Edge 以外のブラウザでの確認。

## 公開
公開するのは `dist/` の中身だけ。場所は `build.py` の `SITE`(仮に https://rikuruut.github.io/monjan-demo/ )。リポジトリの名前を変えたら、`SITE` と `public/README.md` も直す(紹介画像は、場所が合っていないと出ない)。

| 渡すリンク | おわりの画面 |
|---|---|
| `…/monjan-demo/?from=a` | 「作品ページへ戻る」→ 依頼者のサイトのトップ(`index.html`。2026年12月30日に `works.html` から変えた) |
| `…/monjan-demo/?from=b` | 「作品ページへ戻る」→ 友人の作品ページ |
| `…/monjan-demo/` | 「作品ページへ戻る」を出さない |

公開用のフォルダは `Desktop\monjan-demo`(リポジトリ https://github.com/Rikuruut/monjan-demo )。直したときは、組み立てたあと中身をそろえて、そのフォルダでコミットして送る。

CSS と JS の読みこみには、`build.py` が中身の印(`?v=…`)を付ける。ブラウザは前に読んだファイルを10分使いつづけるので、印がないと、直した直後に開いた人の画面で前の版とまざってくずれる(2026年12月28日に起きた)。

```powershell
robocopy demo\dist ..\monjan-demo /MIR /XD .git
```

紹介画像を作り直すときは、組み立てたあと `demo/` を手元のサーバーで配り、`share/share.html` を 1200×630 で撮って `share/make.py` に渡す。
