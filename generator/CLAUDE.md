# モンじゃん! プロトタイプ 開発指示書

撮影 → 合体 → 誕生の部分の指示書。仕様に迷ったらここを優先する。全体のこと(守ること・起動・バトルとのつなぎ方・開発者メニューの共通部分)は `../CLAUDE.md`。
経緯をくわしく残した以前の版は `archive/20261101_before_claude_md_trim/CLAUDE.md`。

## 1. 概要
- 今は**仕組みを確かめるプロトタイプ**。確かめること:処理時間・画質・物の判定の精度
- カードの印刷は**試作中**(2026年11月9日。レイアウトは仮。載せる項目は未定):
  - `/card?id=<photo_id・outputs のフォルダ名・demo>` がカード1枚(63×88mm。`static/card/`)。中身は `GET /api/card-data/{id}`(`app/card.py` の `to_card`。載せる項目を変えるときはここだけ)
  - 誕生(s4)の右「いんさつ」:見えない iframe で `/card?…&print=1` を開いて印刷し、同時に `POST /api/card-pdf/{id}` で `outputs/<フォルダ>/card.pdf` を残す(Edge をヘッドレスで起動。約8秒。Edge はコマンドが先に終わり、PDF はあとから書き出される)
  - レイアウトは依頼者の案:名前・タイプ(火・水 などの漢字。無は ノーマル)/ 動物 × 物 / 絵 / 攻撃(⚔ の枠3つ)・体力(♥ の枠5つ)。数だけ「満」/ 説明 / 下の段はタイプの色の帯に ロゴ・No.。文字は端から 3mm 内側
  - ロゴは `static/card/logo.png`。元は依頼者の `../カード用ロゴ.png`(背景のマス目が焼き込まれた RGB)で、`tools/make_card_logo.py` が茶色のふちの外側を透明にして作る(ロゴが変わったら `.venv\Scripts\python.exe -m tools.make_card_logo ..\カード用ロゴ.png`)。文字がつぶれないよう高さ 7.2mm より小さくしない
  - No. は**その日に作った順**(4けた)。絵ができたときに `result.json` の `card.no` に残す(`card.next_card_number`)。撮り直し・CPU用は数えず、CPU用は No.----。記録にない古いものは、読むときに同じ数え方で出す。展示中に `outputs/` のフォルダを消すと次の番号がずれるので消さない
  - `.env` の `KIOSK_PRINTING=true` でキオスクに `--kiosk-printing`(ダイアログなしで既定のプリンター。既定は false)
  - 開発者メニュー:「作ったモンスターで戦う」の各行に カード・PDF を作る(撮影側だけ)、確認用に カードを見る・いんさつ

## 2. 守ること(`../CLAUDE.md` の「守ること」に加えて)
- API は同じ確認で何度も呼ばない。API を使わずに済む確認は、からうちモード(`.env` の `DRY_RUN=true`。料金0円)か pytest で行う
  - ※ `app/config.py`(`app/main.py` が最初に読む)は `load_dotenv(override=True)` なので、**起動前に環境変数で `DRY_RUN=true` にしても `.env` の値に戻る**。
    `uvicorn` の一時サーバーはからうちにならない(`?demo=1` の画面は API を呼ばないので、それだけに使う)
  - `tests/conftest.py` は、からうちにしたうえで API を呼ぼうとしたら失敗させる
- OpenAI API の書き方・モデル名は、推測せず公式ドキュメントで確認する

## 3. 技術と構成
- Python 3.11+ / FastAPI + Uvicorn / WebSocket / Pillow / `openai` / python-dotenv / pytest
- 画面は HTML + CSS + 素の JavaScript(フレームワークなし)
- ライブラリとフォントは**ネットから読まず `static/vendor/` に置く**(会場の Wi-Fi 対策。ネットを止めて全ページの字体が出ることを確認済み)
  - GSAP 3.15.0(SplitText 含む。無料・商用可)/ tsParticles 4.5.0(MIT。3 と書き方が違い、色は `particles.paint.color`)/ Howler.js 2.2.4(MIT)/ フォント(SIL OFL 1.1)
- ノートPCでサーバーを `0.0.0.0` で動かし、PC とスマホのブラウザからつなぐ(同じ Wi-Fi。公共 Wi-Fi は端末同士の通信が禁止されがち)

```
app/      main.py(アプリを組み立てるだけ)・config.py(.env・フォルダの場所)・routes/(API と画面の入口:pages・link・generate・monsters・name_test)・
          pipeline.py(生成の流れ・料金・途中の絵)・session.py(名前の選択・photo_id とフォルダ)・uploads.py(届いた写真)・themes.py・
          battle.py(バトルへの受け渡し)・card.py・recognizer.py(判定)・generator.py(画像生成。別サービスに差し替えられる作り)・
          prompts.py・validator.py・animals.py・openai_client.py・pricing.py(単価)・storage.py(outputs/ の読み書き・料金の累計)・ws_manager.py・kiosk.py・env.py
static/   common/(shared.js:スマホと共通の道具 / core.js:場面の進行 / dev.js:開発者メニュー・見本・テストプレイ / boot.js:起動 /
          sound.js:効果音 / common.css)・themes/<名前>/・
          phone.html/js/css・vendor/・sounds/(今は仮の音。README 参照)・
          battle/(../battle/ をビルドしたもの。手で書きかえない)
tests/    pytest(API は呼ばない。いくつかのテストで使う道具は helpers.py)
outputs/  YYYYMMDD_HHMMSS/ に photo.jpg・monster.png・result.json(判定・モデル・画質・時間・料金 usage・バトルの ⚔♡ battle)
```

## 4. 処理の流れ
1. PC の「スマホでとる」→ WebSocket でスマホに合図 → スマホに動物のプルダウン(10種類)と「とる!」
2. スマホで撮影(`<input type="file" accept="image/*" capture="environment">`。`getUserMedia` は HTTPS が要るので使わない。カメラはスマホでのタップが必要)
3. スマホが canvas で**長辺1024pxの JPEG** にして、動物と一緒に `POST /api/upload`(HEIC 対策)。サーバーは Pillow で開けるか確かめ、動物を `photo_id` に紐づける
4. PC の「がったい!」→ `POST /api/generate`:判定 → チェック → (撮り直しなら理由を出して終了)→ 画像生成 → 保存(simple は 6. のとおり分けて同時に)
5. 画像を作っているあいだ、PC で子供が名前を選ぶ:候補(最大3つ)が届くと、下の3つのボタン(← / Enter / →)がそのまま3つの名前になり、押すと `POST /api/choose-name`。
   選ぶまで誕生は待ち(見出し「なまえを えらんでね!」)、絵ができてから60秒で1つ目に自動で決める(`core.js` の `chooseName`・`waitForName`・`AUTO_NAME_SECONDS`)。
   **名前えらびの前後は「雷パワーを ためる」連打**(2026年11月16日。待ち時間に退屈しないように。依頼者が選んだ):3つのボタンが どれも「⚡ れんだ!」で、押すたびにパワー +1(`POWER_MAX` 100)。
   手を止めて0.6秒たつと 1秒に4ずつ減る(満タンは減らない。同じ日に「たまるのが速すぎる」と言われて 30 → 100 にし、減るようにした。1秒6回で約17秒)。
   `#stage` に `--power`(0〜1)・`data-power-step`(0〜3)・`data-power-full`、`#power-percent` に「45%」、押すたびに `powertap` イベント(detail に `peak` = この回の いちばん高い値。テーマが見せる)。できる絵・名前・バトルの数値は変えない(fusion の誕生が強くなるだけ)。
   連打のまま候補が届いて うっかり決まらないよう、連打の最後から1秒(`NAME_LOCK_MS`)は名前のボタンを押せない。押した音は press ではなく `zap`(たまるほど高く)
   2026年11月9日まではスマホで選んでいた(スマホ → PC → スマホ と行き来するのが分かりにくかった。元は `archive/20261109_before_pc_naming/`)

- WebSocket は `/ws?role=pc|phone`。メッセージ:`capture_request` / `photo_received` / `phone_status` / `upload_done` /
  `progress`(`stage`:naming・drawing・names・partial・done・retake・error。drawing に `expected_seconds`(detailed では `name_choices` も)、
  names に `name_choices` と タイプ `element`(simple。絵を作っているあいだに届く。detailed では drawing に入る。2026年11月27日に element を足した)、partial に途中の絵の `image_url`・`index`・`total`、done に `image_url`)/ `name_chosen` / `revealed`(PC の誕生の演出が終わった。スマホはここで絵と決まった名前 `name` を見せる。PC が `POST /api/revealed` で知らせる)
- バトルとの受け渡し(`/api/battle-monster/{id}`・`/api/recent-monsters`・`/api/output-image/{フォルダ名}`)は `../CLAUDE.md`
- そのほかの API:`/api/photo/{photo_id}`・`/api/monster-image/{photo_id}`・`/api/partial-image/{photo_id}/{index}`(写真と絵と途中の絵。`uploads/`・`outputs/` は公開しない)・`/api/capture-request`・`/api/name-test`(名前だけを作る。1回0.1円以下)・`/api/themes`・`/api/qr`・`/api/info`
- 動物は一覧(`animals.py`:ライオン・ゾウ・ウサギ・ペンギン・ネコ・鷹・ワニ・ゴリラ・サメ・ティラノサウルス)から選ぶが、
  製品版は自由入力の予定なので、**どこでも任意の文字列として動くようにする**

## 5. 画面
### PC(`/`。展示の大画面 1920×1080)
- 1920×1080 の舞台を、モニターに合わせて拡大縮小(`core.js` の `fitStage`)。操作は3つのボタン = ← / Enter・Space / →。開発者メニュー(共通の項目は `../CLAUDE.md`)の撮影側だけの項目:テーマ・テストプレイ(見本のゴリラ × はさみで「がったい!」から誕生後まで通しで流す。がったい中 約25秒)・確認用の場面・演出・効果音のボタン(APIなし)・判定の JSON・時間・料金・名前のテスト
- 場面は `#stage` の `data-scene`:s1 しゃしんを とろう / s2 しゃしん × どうぶつ = ? / s3 がったい中 / s4 たんじょう(左 もう一回・中 たたかう!・右 いんさつ)。バトルの「スタート!」で s1 に来る
- **見た目はテーマで切りかえる**:`static/themes/<名前>/`(index.html・style.css・theme.json)。`/?theme=名前`、なければ `.env` の `PC_THEME`(既定 fusion。`.env` が知らない名前のときも fusion)。フォルダを足すだけで選べる
  - 今あるテーマは fusion(たんじょうのもり)だけ(2026年11月2日に依頼者が決めた。ほかのテーマと元の背景 bg.png は `archive/20261102_before_fusion_only/`)。
    写真と動物がうずのまわりを回りながら吸いこまれ、一点に縮んでから風がはじけて葉と花びらが舞う。背景は `static/themes/fusion/bg.webp`(依頼者の絵を 1920×1080 の WebP に)
  - がったい中は うずの中心に **モンスターのたまご**(2026年11月26日。依頼者と決めた。SVG で描く。280×358。元は `archive/20261126_before_egg/`、大きさ・ヒビ・跳ねる・出方の調整の前は `archive/20261126_before_egg_tune/`):
    **殻の絵は タイプごと**(2026年11月27日。依頼者と決めた。それまでの SVG の水玉の卵は `archive/20261127_before_egg_types/`):
    AI で作った 10枚 `static/themes/fusion/eggs/<key>.webp`(base = 無地、fire・water・nature・light・thunder・dark・wind・earth・neutral。`ELEMENT_STYLES` の el-◯◯ と同じ英字)。
    卵は 無地で出て、タイプが届くと(`names` の `element` → core.js の `setEggType` が `#stage` に `data-egg-type` と `eggtypechange`)、
    卵だけ 白く光って そのタイプの絵に**変身**し「🔥 火タイプの たまご!」(`.egg-type-pop`)。まだ出ていなければ 出るときから その絵。
    うしろの光・ヒビの光の色も タイプの色(style.css の `--egg-color`)。絵は SVG の `<image class="egg-art">` に 卵の外接 (14,8)〜(206,272) で のばして はり、卵の形・殻の上下で切りぬく(割れる前は 1枚の `.egg-whole` を敷いて つなぎ目を隠す)。
    絵の作り方は `tools/make_eggs.py`(base を `images.generate` → 9タイプは base を手本に `images.edit`。`--dry-run` で 仮の卵、`--recrop` で 切りぬき直し(API なし)。2026年11月27日は 10枚で 約32円)。
    確認用は **開発者メニューの「演出を見る」→「たまごのタイプ」**(無地 + 9タイプのボタン。押すと がったい中(0.6)にして 卵が出終わってから そのタイプに変身。
    メニューは開いたままで 続けて押せる。選んだタイプは テストプレイ・誕生の演出にも使う。`dev.js` の `demoEggType`)、
    または `&element=火`(`/?demo=1&scene=s3&progress=0.6&element=火`。テストプレイも同じ。どちらもなければ テストプレイは 見本の 風)。
    段2(絵をかき始めた)で 中心の光が集まり、卵の形の白い光(`.egg-flash`)が灯って ふくらむ → 光がうすれて 卵の色が見え、ふわっと下りて 着地 →
    ずっと **ぴょこぴょこ跳ねる**(`startHops`。進むほど 高く 10 → 40px・間が短く、段4 では ときどき2連続。足もとの影 `.egg-shadow` が 上がるほど小さく)→
    段3・段4 に入った瞬間に ピシッと ゆれて 音・かけら、段4 は 鼓動で ふくらむ →
    誕生で うずが縮むあいだ どんどん速くゆれ、光の筋が ふくらみ、つぶれて はじける(**縦のヒビで 左右に割れ**、左の殻は左へ・右の殻は右へ・光の筋は 大きく広がって消える・かけらは カードより手前を飛ぶ)。卵があったときは 割れるのを見せるため カードの登場を 0.3秒 おくらせる。
    **ヒビは まんなかを 縦に1本 + 小さな枝3本、そこから 光の筋が もれる**(2026年11月27日。依頼者が 参考画像を見せて決めた。形は固定で ランダムは使わない。effects.js の `buildCracks`・`VERT`・`BRANCHES`):
    本線は てっぺんから 底まで 細かいジグザグで、進捗 0.50 → 0.92 で 上から下へ伸びる。枝は 本線の 1/4・1/2・3/4 から 左・右・左へ ななめ下に短く(本線が とどいてから)。
    殻を 左右に分ける切りぬき(`#egg-clip-left`/`-right`・`.egg-left`/`.egg-right`)は 本線と同じ点 → そこから割れる。芯は細く(3)、光のにじみは ほぼ白。
    **光の筋** `.egg-rays`(12本。`.egg-hop` の中、殻の手前。卵の まんなか少し上から 放射状。内側の `.egg-rays-spin` が 40秒で1周):
    1本ずつ 出はじめる進捗 `--at`(0.52〜0.82)があり、進捗 + ブースト で 本数・長さ・明るさが 増える(style.css の静的な指定)。色は 白 → タイプの色。
    長さの決め方:path ごとの `--from`・`--span` と style.css の `stroke-dashoffset: calc(… clamp(…) …)`(pathLength="1")。光のにじみを ぜんぶ先に・芯を ぜんぶあとに描く(区間ごとだと つなぎ目が切れて見えた)。
    HTML の形は GSAP がないときの控え(effects.js の定数と そろえる)。その前の形の控え:網のヒビ・上下に割れる `archive/20261127_before_vertical_crack/`、
    ランダムな枝 `archive/20261126_before_egg_lower/`・`_before_egg_tree/`・`_before_egg_random/`。
    **連打すると いまのヒビ(と 光の筋)が 先取りして 早く伸びる**(2026年11月27日。依頼者と決めた。`boostCracks`):新しい線は足さない。卵が出ているあいだ 5回押すごとに
    `--crack-boost`(effects.js が `.egg` に書く)を +0.02(0.3 まで。減らない。新しい卵で 0)。style.css は 進捗 + ブースト で ヒビの長さと 光の筋の強さを決める。
    実際にヒビが伸びたとき(進捗 + ブーストが 0.5〜1.0)だけ 小さく ピシッ(ゆれ・かけら1つ・小さな crack の音)。
    その前は 5回ごとに ランダムな向きの細いヒビを足していたが、ヒビが ごちゃつくと言われて やめた(`archive/20261127_before_crack_boost/`)。ヒビは 卵の形で切りぬく(`#egg-clip-shape`)。
    かけらは `.egg-shards`。動かす要素は分けてある:`.egg` = 出る・鼓動 / `.egg-hop` = 跳ねる / `.egg-body` = ゆれる / `.egg-rays` = 誕生の ふくらみ(回るのは `.egg-rays-spin`)。
    見える・ヒビの長さ・光の強さは style.css の静的な指定、動きは effects.js(`eggLevel`・`eggAppear`・`startHops`・`crackSmall`・`crackBig`・`birth`)。
    ひとこと `.peek-caption` は段で変わる(なにが うまれるかな…? → たまごが あらわれた! → ヒビが はいった…! → もうすぐ うまれるよ!)。
    **途中の絵は見せない**(何が生まれるかは誕生まで ひみつ。`#partial-img` は core.js の約束なので残し、届いた合図 `partialchange` で 卵が ゴトッと ゆれる)。
    その前(2026年11月16日〜)は 途中の絵を 丸い窓で「かげ → ぼんやり」と見せていた(元は `archive/20261116_before_partial_reveal/`)
  - **進むほど天気が悪くなり、嵐の雷で生まれる**(2026年11月16日。依頼者と決めた:本格的な嵐・音は足さない。
    その前の「段ごとの見せ場」は `archive/20261116_before_storm/`、さらに前は `archive/20261116_before_level_shows/`):
    1 雲がかかる / 2 突風(風の筋・画面のふちが緑に光る)・小雨、このあと風の筋が流れ続ける / 3 大雨・遠くの稲光 /
    4 「もうすぐ!」+ うずへ落雷 → 2〜3.5秒ごとに落雷(うずと画面のあちこち。画面もゆれる)・鼓動 /
    誕生 うずへ特大の落雷 → はじける → 雲と雨が消え(s4 の CSS)上から光の筋(`.sun-break`)。
    雲・暗さ・雨は style.css の段ごとの静的な指定(暗さの幕 `.dim` がいちばん下)、動きは `effects.js` の `LEVEL_SHOWS`・`startWeather`・`strike`。
    光の点滅は1秒に3回以下(落雷どうしは2秒以上あけ、4段目は遠くの稲光をやめる。画面の白い光は 前から0.5秒以上あいたときだけ)。誕生のはじめ・撮り直しなどで `stopShows()` が止める
  - 連打のパワー(上の 4. の名前えらび):うずの右に 縦のゲージ(`.power-gauge`。90×460px)。段で色が変わり(緑 → 黄 → だいだい → 白く光る金)、中を しま模様が上へ流れ、
    たまった先が光り、1/3・2/3 の目盛りが こえると光り、下に「45%」。押すたびに 細い雷(3本を使い回し、7割は うずのふち・3割は地面、始まりは上のはしのどこでも。画面は光らせない)
    → 火花がゲージへ飛んで はずむ・画面が小さく揺れる(たまるほど強く)。1/3「いいぞ!」・2/3「もっと!」・満タン「パワー MAX!」+ 落雷(この回ではじめてこえたときだけ)、満タンのあいだゲージが脈打つ。
    誕生で 葉と花びらが 60〜120、満タンなら特大の落雷が2本。元は `archive/20261116_before_power_tap/`、手ごたえの調整の前は `archive/20261116_before_power_tune/`
  - **重くしないための約束**(2026年11月16日。「全体的に重い」と言われて直した。元は `archive/20261116_before_lighten/`):
    画面全体の要素に filter(drop-shadow・blur)を付けない(稲妻の光は 太くうすい線 `.bolt-glow` で描く)/ `#stage` に しょっちゅう書かない(連打の `--power` は `#power-meter` に、
    段と満タンは変わったときだけ、`--progress` は 0.02 きざみで変わったときだけ)/ 連打のたびに 形を測らない(火花の行き先は offset で1回だけ)/
    高さ・位置(height・bottom)を動かさず clip-path・transform で見せる / 揺らす層と 透明度を動かす大きな幕は s3 のあいだだけ `will-change`
  - 揺れ(`shakeScene`。同じ日に依頼者の希望で強くした):落雷 20px・うずへの落雷とパワー MAX 30px・誕生の特大 42px・突風 14px・連打 3〜7px(0.5秒、大きいほど少し回る)。強い揺れの最中は 弱い揺れで消さない
  - テーマに用意する要素(ID)は `core.js` 先頭の「テーマとの約束」。テーマの index.html は shared.js → core.js → dev.js → boot.js の順に読む
  - 進み具合は `#stage` の `--progress`(0〜1)と `data-level`(0〜5)を CSS で見せる。**段ごとの見た目は静的な指定で出し、transition やアニメーションを使わない**(回る・ゆれる要素の中で途中のまま止まって見えた)
  - 場面転換は `#stage.shut` を CSS で見せる。時間は `--scene-close-ms` / `--scene-open-ms`
  - JavaScript の演出は任意:`window.themeFx.birth(showCard)` で誕生をまかせられる(失敗しても `core.js` がカードを出す)。段が変わると `#stage` に `levelchange`。
    今は fusion の `effects.js`(GSAP・tsParticles)。ライブラリが読めないときは `<html>` に `fx` が付かず、CSS の演出で動く
  - 効果音 `window.sfx.play(名前, { rate, volume })`:press・tick(段が上がった)・crack・fanfare、嵐の thunder・rumble・gust と 雨風の環境音 `window.sfx.storm(0〜1)`(仮の音は `tools/make_storm_sounds.py`。くわしくは `static/sounds/README.md`)。themeFx のあるテーマは誕生の音を自分で鳴らす。fanfare は 開発者メニューの「誕生の音」で いまの音・合成した案1〜5(`tools/make_birth_sounds.py`。2026年11月26日)・6「光の誕生」から選べる(`sound.js` の `BIRTH_SES`)。**既定は 6 `sounds/birth_light.mp3`**(2026年11月27日。依頼者が Suno で作った。前奏 約1.25秒 → メインの和音):前奏の長さ `leadMs` だけ 卵が割れる瞬間(`pop`)より前に鳴らし始め、割れる瞬間に メインの和音を合わせる(effects.js の `birth`・`sfx.birthLeadMs()`。くわしくは `static/sounds/README.md`)。BGM は `sounds/bgm.mp3` をくり返す。がったい中(s3)は `fusion1〜3.mp3` の1つを流し、`bgm.mp3` を小さくする(開発者メニューで選ぶ)。`?sound=0` で消す
- **神秘の誕生音**(2026年11月26日。試作中):`/sound-test` の上の組。光の中から生まれる「ふぁーーーん」。A 合唱メイン・B ベル・キラキラメイン・C バランス型。ステレオ 4.2秒(0〜0.5秒 ふわっと立ち上がる → 〜2秒 合唱の「アー」+ ベル → 深い残響で消える)。
  和音は Cmaj9♯11(9度・リディアン)。合唱は デチューンした のこぎり波5本を 母音「ア」のフォルマント(帯域フィルター)に通す。`static/sound-test/mystic.js`(共通の道具は `synth.js`)。ピコピコ・8bit・暗い音にはしない(依頼者)
- 誕生のジングル(2026年11月26日。試作中。`/sound-test` の下の組「前回のジングル」):3パターン(A 明るい王道・B おごそか・C たんじょうのもり)を聴きくらべ、WAV に書き出す。Web Audio で合成(`static/sound-test/jingles.js`。素材・ライブラリなし)。構成は 溜め 0〜0.8秒 → ドン! → ファンファーレ 〜2.2秒 → キラキラ 〜3秒。DQM3 の誕生の雰囲気を参考にしたが、借りたのは構成と雰囲気だけ(旋律はオリジナル)。決まったら `sounds/birth_jingle.wav` にして fanfare と差しかえ、前の案1〜5(`BIRTH_SES`・`tools/make_birth_sounds.py`)は片づける予定
- 確認用(API なし):`/?theme=…&demo=1&scene=s3&progress=0.8&photo=…&img=…&animal=…&name=…`、`&play=birth` で割れる直前から誕生後まで流す、`&dev=1` で開発者メニュー。`photo`・`img` を付けなければ見本(`static/demo/`)を使う

### スマホ(`/phone`)
- 子供が触るので文字は大きく、ボタンは押しやすく。動物を選ぶのはスマホだけ(最初から1つ選んでおく)
- 待機中「PCの ボタンを まってね」→ 撮影待ち → 送信中「おくっているよ…」→「おくったよ! おおきい がめんを みてね」→ 進み具合(名前の候補が届くと「おおきい がめんで なまえを えらんでね」)→ できあがり(PC で決めた名前と絵。次の合図まで出したまま)
- スマホで操作するのは撮影と動物えらびだけ(名前は PC で選ぶ。`../CLAUDE.md` の要件)
- 見た目は `phone.css` に分けてある(大画面の変更の影響を受けないように)

## 6. 判定(テキスト用モデル)
- `TEXT_MODEL=gpt-6-luna`(画像入力・構造化出力に対応を確認済み)。`client.responses.parse(text_format=...)` で JSON を受け取る。実測 約8〜16秒(simple・1回で全部作っていたころは 14〜31秒)
- **simple では2つに分ける**(2026年11月2日。待ち時間を短くするため):
  すぐ要る判定 `quick_check`(`needs_retake`・`retake_reason`・`has_person`・`object_name`)→ 画像生成を始める →
  同時に名前・説明 `describe`(`element`・`monster_name`・`name_candidates`(3つ)・`description`)。design_plan(detailed だけ。6項目。`recognizer.MonsterInfo`)は作らない。
  指示文は部品に分けてあり(`prompts.py`)、detailed の `RECOGNIZE_INSTRUCTIONS` は分ける前と1字も変わらない(テストで確かめている)
- タイプ `element` は9つから1つ:火・水・草・光・雷・闇・風・土・無(2026年11月18日に雷を足した。光 = 光る物・雷 = 電気を使う物。バトルの属性と同じ。`prompts.ElementName`)。**画像プロンプトには入れない**(バトルとカードのバッジに使うだけ)
- 撮り直し:人が写っている・物がはっきりしない・子供にふさわしくない物。**物を持つ手や指だけなら人とみなさない**(指だけで人モードになり、人の特徴が描かれた)。
  判定の返答を読めない(モデルが断った)ときも撮り直し(不適切な写真で断られることが多いため)
- 説明文は小学3年までの漢字を使い(それより難しい漢字はひらがな。2026年11月9日)、50文字まで(依頼文のねらいは35〜45文字。「40〜50」と頼むと半分ほどが50をこえ、文のとちゅうで切れた)。simple では**たたかいかた**の紹介(物の使い方を技に変える。2026年11月9日。それまでの「図鑑の小さなお話」は、おちゃを いれる など子供向けすぎた)。絵と同じ「どのパーツを・武器にしたか」も伝える(`build_describe_prompt`)。
  ポーズ・表情は伝えない(伝えると、それを写しただけの「〜を はなつ、〜な ライオン!」という同じ型になった)。具体例は書かない
- 判定に考えさせる項目を増やすと時間が伸びる(30秒を超えてタイムアウトしたことがある)

### チェック(`validator.py`。テストあり)
| 項目 | ルール | 不正なとき |
|---|---|---|
| `element` | タイプ8種類のどれか | 無 |
| `name_candidates` | カタカナだけ・2〜10文字・NG語なし・小さい文字が続かない・物と動物を並べただけでない | 合格したものから 50/30/20% の重みで1つを `monster_name` に |
| `monster_name` | 候補がすべて不合格のときだけ使う。10文字以内で、候補と同じチェック | 切る。不合格・空なら「なぞのモンスター」 |
| `description` | 50文字以内 | 50文字までの最後の区切り(空白・、・。)で切る。15文字未満になるなら文字数で切る |
| `object_name` | 空でない | なにかのもの |
| `design_plan` の各項目 | 120文字以内 | 切る。空なら既定値 |
| JSON 全体 | 辞書 | すべて既定値 |

### モンスター名(`prompts.NAME_RULES`)
- 子供が最初に目にする「当たり外れ」なので、しっかり組んである。名前は子供が PC の3つのボタンで、判定の候補から選ぶ(作り直しはしない。画像ができて60秒で自動で決定。`core.js` の `AUTO_NAME_SECONDS`)。ボタンに出すので、10文字までに収める
- 2語を並べず音を混ぜて1語に。少なくとも片方の材料が分かる。カタカナ3〜8文字。物は言いかえてよい(はさみ → シザー・チョキ)
- 3つの作り方を1つずつ:A 重ね合わせ / B 言いかえ合体 / C 怪獣ネーム(両方の音をまぜてから強い語尾)
- 分かっている失敗:頭を2文字ずつつなげただけ(タカサミ)・物の飾りことば(カイネコ)・部位の言葉(〜テイル)・片方に語尾だけ(ウサギドン)。
  **指示文に具体例を書くとそのまま写される**ので、例は「ライオン × ドライヤー → ドライオン」だけ
- 残っている課題:ゴリラ×えんぴつはゴリペン・ゴリピツが続く。C が「〜ガ」をつけただけになりやすい
- 調整は PC の開発者メニュー「名前のテスト」で(写真・画像生成なし。結果は `outputs/name_tests.jsonl`)

## 7. 画像生成
- `IMAGE_MODEL=gpt-image-2.5-sunburst`(依頼者の指定。編集の正確さがいちばん高い)。速さが問題なら `gpt-image-2.5-flare`、元に戻すなら `gpt-image-2`。`chatgpt-image-latest` は非推奨なので使わない
- `client.images.edit(model, image=("photo.jpg", bytes, "image/jpeg"), prompt, size, output_format, n=1)` で写真を渡す。戻りは `data[0].b64_json`
- `IMAGE_QUALITY=medium` で動く。画質が原因で断られたときだけ、画質を外して1回やり直す(公式ドキュメントの記述が食い違っているため)
- `IMAGE_SIZE=1024x768`(4:3。幅・高さは16の倍数、縦横比 1:3〜3:1)/ PNG。実測 約25〜40秒(sunburst・medium は 18〜21秒)
- 途中の絵:`IMAGE_PARTIAL_IMAGES`(既定 2。0 で使わない)が1以上なら `stream=True`・`partial_images` で受け取り、がったい中のうずの中心に透かして見せる(スマホには出さない)。
  断られたら途中の絵なしで1回やり直す。途中の絵の追加料金は公式に書かれていないので `usage` で確かめる
- コンテンツフィルターで止められたら、同じ入力でリトライしない

### プロンプト(`prompts.py`。`IMAGE_PROMPT_STYLE` で切りかえ)
- 依頼者の基本:動物と写真を合成 / かっこよさ70%・かわいさ30% / 写真を最大限に生かす / 武器にしてもよい / 背景はモンスターに合うもの /
  画風「セミリアルなアニメ調、ハイファンタジー系、厚塗り、重厚な金属質感、シネマティックなライティング」/ 文字・ロゴ・数字なし
- `simple`:依頼者が Playground で良い絵が出た短いプロンプト + 「{物}の特徴は主に{場所}に」+ ポーズの1行 + 背景の1行(「背景は「月夜の森」」)。場所は動物ごとの一覧からランダム(`ANIMAL_FUSION_PARTS`。`FUSION_PART` で固定)。
  背景は「時間帯・天気の場所」の2語 + 場所の見どころ(例:背景は「夕焼けの砂漠」(遠くまで続く砂丘)。)。
  場所は 動物のすみか(`BACKGROUND_PLACES`)と どの動物にも合う場所(`COMMON_BACKGROUND_PLACES`)を半分ずつ(`BACKGROUND` で固定)。
  場所の系統・見どころは `BACKGROUND_PLACE_INFO`、時間帯の色は `SCENE_TONES`。どちらも袋から取り出し(一巡するまで同じものを出さない。共通の場所の袋は全部の動物で1つ)、直前と同じ系統は続けない。
  場所を先に選び、合わない時間帯は選ばない(`scene_candidates`:洞くつ・水の中は時間帯なし、雪はジャングル・砂漠などに付けない)。
  時間帯の夜は「満天の星空」だけ(夜が多いと、夜と満月の絵ばかりになった)。
  ※ 背景をまかせると、どの絵も「昼の青空・岩・飛び散る岩」になり、同じ構図に見えた(2026年11月2日)。複雑な指示は物の取り込みを不正確にするので、短くとどめる
  ※ 2026年11月16日:2語だけでは、場所がちがっても「あおり・足元の苔の岩・霧・崖・滝」の同じ構図で、雷・霧の暗い灰色が多いと指摘された。
    見どころを足し、雷の嵐・霧の朝を外し、共通の場所と系統を足した。「(合わなければ、近い景色でよい)」は無難な景色に戻るので外した。
    否定(「霧を描かない」)は書かない。変更前は `archive/20261116_before_background_variety/`
  判定にも**画像と同じ内容だけ**を伝える(伝えていない天気・よろいが説明文に書かれ、絵と食い違った)
- `detailed`:判定の `design_plan` を設計図として差し込む。融合の型(武器 / 体の部位 / よろい。`FUSION_TYPE` で固定)と演出(`STAGING_OPTIONS`)をランダムに選ぶ
- 方針:**大きな方向はプログラムがランダムに決め、細部は AI にまかせる**(AI にまかせると、ポーズも背景も毎回同じになった)
- 分かっている失敗(プロンプトを変えるときに注意):
  - 物をまるごと体の前に重ねて描く → 「まるごとの形で前に置かない」。武器型でも製品まるごとにせず、パーツ1つを作り変える(本物のはさみが胸を貫いた)
  - simple で「{物}の特徴を{場所}に取り入れて」と書くと、本物の物をくわえる・刺さる・重なる → 言いかえだけでは直らなかった(2026年11月2日)。
    今は、すぐ要る判定で物の目立つパーツを2つ答えてもらい、「「刃」は前足の武器に、「持ち手の輪」は頭の飾りに」と、パーツごとの行き先を1行で書く
    (`prompts.fusion_line`)。パーツ1つだけだと、持ち手がなくなり何の物か分かりにくくなった。
    取り込み方は 武器 / 体の部位 を半分ずつ(`FUSION_STYLE` で固定)。武器の場所は動物ごと(`WEAPON_PARTS`)、飾りには口・前足を使わない
  - 1つのパーツを2か所に使う・サブの融合がメインと同じ手足 → 物が2本ある・体を貫いて見える
  - simple で前足を武器にして「振り返りざまに技を放つ」→ 武器の前足と立つ前足を別々に描き、前足が2本多い(2026年11月2日)。
    「守ること」に手足の数の1行を足し、四本足の動物では「腕」と言わず「前足の先」、前足の回は立ち上がる・技を放つ・空中のポーズを外した
  - パーツを「いちばん目立つもの」で聞くと、はさみの持ち手が1つ目になり、前足の籠手になった(違和感) → 1つ目は「武器や体の一部にしても自然な、とがった・かたいパーツ」で聞く
  - サメに「高い岩の上から見下ろす」→ 岩の上に立った → 水の中の動物(`AQUATIC_ANIMALS`)は専用のポーズ(`AQUATIC_POSES`)から選び、背景は水の中だけ、背景の行に「泳いでいる」
  - 「振り返りざまに技を放つ」など体をねじるポーズ → 体の形が崩れる(ライオンの前足が増えた・サメのしっぽが2本に見えた) → ポーズの候補から外した
  - 必殺技を物の形のエフェクトで描く → 向きが逆になる。「必殺技」の型と「斜め後ろから」の視点は外した。同じ型・場所は2回続けない
- プロンプトを比べるときは1枚ずつでなく、決まった組み合わせ(ライオン×はさみ・ゾウ×はさみ・形の違う物)で試す
- どの設定で作ったかは `result.json` の `settings` と `monster.design_plan`(`fusion_type`・`fusion_part`・`staging`)に残る

## 8. エラーと料金
- タイムアウト:判定 60秒(`API_TIMEOUT_SECONDS`)/ 画像生成 120秒(`IMAGE_TIMEOUT_SECONDS`)
- 失敗はエラーの内容をそのまま PC 画面に出す(本番では用意した画像に差しかえる予定)。サーバーは止めない
- 料金(`app/pricing.py`。使う前に公式の単価を確認し直す):**今の設定で1回 約4円(3.8〜4.1円)**(2026年11月2日の実測から試算。1ドル150円)。
  内訳:判定(物の名前・撮り直し)約0.03円 + 名前・説明 約0.1円 + 画像 約2.8〜3.1円(sunburst / medium / 1024×768。出力 371〜441 トークン)+ 途中の絵2枚 約0.9円。
  sunburst は gpt-image-2 と単価が同じで、1枚の出力トークンが少ない(gpt-image-2 / medium は 1204 トークンで 約7円)。high は 約7円、xhigh は 約11円。
  途中の絵は1枚 100 画像出力トークン(公式)。API の使用量に入っていないので、`generator._add_partial_image_cost` が試算に足す
- 生成のたびに使用量と料金の試算を PC 画面と `result.json` の `usage` に出し(撮り直しなら判定の分だけ)、累計を `outputs/api_usage_log.jsonl` に足す(からうちは足さない)。
  本当の請求額は OpenAI の管理画面の Usage で確かめる
