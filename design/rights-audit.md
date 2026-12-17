# 著作権・ライセンス・クレジット表記の調査(2026年12月17日)

2027年1月16・17日の展示(イオンモール宮崎)の前に、外から来た素材が 規約に違反していないか・クレジット表記が要るかを 調べた結果。
**この文書は 報告だけ**で、コード・素材・Git の履歴は 変えていない。法律の判断ではなく、規約と ファイルを 読んだ 見立て(最後の節)。

前提(依頼者の答え):BGM は Suno の有料プラン・じゃんけんの声は 素材サイトの音声・記録のない絵は すべて 画像生成 AI。
リポジトリは GitHub の `Rikuruut/monjan-game`(`generator/static/sounds/README.md` に「公開」とある。公開設定そのものは この調査では 確かめていない)。

## 1. まとめ

**クレジット表記が 必須のものは 見つからなかった。** 問題は 表記ではなく、**「公開リポジトリに 音源ファイルを 置いていること」**(再配布)に 集まっている。

| 重さ | こと | 判定 |
|---|---|---|
| 高 | じゃんけんの声 `jankenpon_01.wav` が Git に入っている(素材サイトの音声・サイト名は 未特定) | 要対応 |
| 高 | Git の履歴に DOVA-SYNDROME の曲 `bgm.mp3` が 残っている(規約は ネット上での公開を 禁止) | 要対応 |
| 中 | がったい中の BGM `fusion1〜3.mp3` の 出どころが 分からない(Suno の印が ない) | 要確認 |
| 中 | 履歴に残る `adorable.mp3` の 出どころが 分からない | 要確認 |
| 中 | 人の写真から作った `monster_mitsuki.png` が Git と ゲームの読みこみ一覧に 入っていた | 対応済み(2026年12月17日に 絵と JSON を 外し、見本を ドライオンに。履歴には 残る)|
| 中 | 参加費を 取ると GSAP の無料ライセンスの 外になる(ポスターの「参加無料」は 未定) | 要確認 |
| 低 | 字体(OFL)の ライセンス文が 同梱されていない | 要対応(軽い) |
| 低 | バトルの ビルド済み JS に React などの 著作権表示が 残っていない | 要対応(軽い) |
| 低 | ポスター・フライヤーの「QR コード」に 登録商標の 注記が ない | 要確認 |
| 低 | Suno の mp3 の メタデータに アカウント名が 入ったまま 公開されている | 知らせるだけ |

## 2. 素材ごとの調査表

### 音

| 素材 | 置き場所 | 出どころ・根拠 | 規約の要点 | 判定 |
|---|---|---|---|---|
| BGM 8曲(title・battle・boss・win・lose・result・tutorial・generator-bgm)と 誕生の音 `birth_light.mp3` | `battle/public/audio/`・`generator/static/sounds/`(Git あり) | Suno。9ファイルとも メタデータに `made with suno` と 曲の URL(2026年11月27日〜12月14日 作成) | 有料プランで ダウンロードした曲は 商用利用できる(ゲームも 例に挙がる)。解約しても 続く。クレジットの 義務は 書かれていない。Suno が 付けた メタデータ・透かしを 消してはいけない。公開リポジトリに 置くことは 規約に 書かれていない(可とも 不可とも) | 問題なしの見こみ。条件は「有料プランの あいだに ダウンロードした」こと |
| がったい中の BGM `fusion1〜3.mp3` | `generator/static/sounds/`(Git あり) | **不明**。Suno の印が なく、作った道具の版も ほかの曲と ちがう。記録は「2026年11月2日に依頼者が足した。元のファイル名の #1・#2・#4」だけ | — | **要確認**(依頼者に 聞く) |
| じゃんけんの声 `jankenpon_01.wav` | `battle/public/audio/`・`generator/static/battle/audio/`(Git あり。2026年11月18日のコミット) | 素材サイトの音声(依頼者)。**サイト名は 未特定**。ファイルに メタデータなし。効果音ラボの 声素材の2ページには「じゃんけん」は なかった(全ページは 見ていない) | サイトによる。効果音ラボなら 再配布禁止 | **要対応**:サイトを 特定し、再配布禁止なら Git から 外す |
| 効果音ラボの mp3(約45個) | `generator/static/sfx/`(`.gitignore`。履歴にも なし) | 一覧は `generator/static/sounds/README.md` | 商用無料・クレジット不要(任意)・文化祭なども 例に あり・アプリへの 組みこみは 可(ファイルむき出しでも)・**再配布禁止**(改変したものも)・直リンク禁止 | 問題なし |
| 出どころ「未確認」と 書かれた3つ(`finisher-reveal`・`boss-alarm`・`boss-impact`) | 同上(Git なし) | 元の名前(ステータス治療2・警報が鳴る・文字表示の衝撃音3)は 効果音ラボの 題の 付け方と 同じ。サイトでの 照合は していない | 効果音ラボなら 上と同じ | 要確認(軽い。依頼者が サイトで 名前を 見るだけ) |
| 効果音ラボを 重ねた 加工音(`sfx/mash_clear_*.wav`・`mash_max.wav`・`limit_break.wav`・`cue-*.wav`・`pack-*.wav`) | `generator/static/sfx/`(Git なし) | `tools/mix_mash_clear.py`・`mix_game_cues.py` | 改変は 可・改変したものの 再配布は 禁止 | 問題なし(Git に 入れないまま にする) |
| 同じ名前の 自作音 `sounds/mash_clear_*.wav`・`mash_max.wav` | `generator/static/sounds/`(Git あり) | `tools/make_mash_jingles.py` が 数式だけで 合成(素材を 読まない) | 自作 | 問題なし |
| 合成の音(press・tick・crack・fanfare・thunder・rumble・gust・storm・zap・fusion_tap・birth_* の wav) | `generator/static/sounds/`(Git あり) | `tools/make_*.py` で 合成 | 自作 | 問題なし |
| バトルの 合成音 | コード(`gameAudio.ts`・`mashEnergyAudio.ts`) | Web Audio | 自作 | 問題なし |
| **履歴だけに 残る** `generator/static/sounds/bgm.mp3`(「光差し込む森」) | Git の履歴 | DOVA-SYNDROME(いまは OpenTracks) | クレジットは 原則 不要。**音源の 配布は 禁止で、ネット上での 公開も ふくむ**。利用者が ファイルを 取り出せる 状態での 利用も 禁止 | **要対応**:いまは 使っていないが、公開の履歴から 取り出せる |
| **履歴だけに 残る** `adorable.mp3`・`card-clash.mp3` | Git の履歴 | adorable は **不明**。card-clash は 題から Suno の見こみ(未確認) | — | 要確認 |
| 試聴用の パック(`generator/tools/*-local/`) | `.gitignore` | CC0 と itch.io の 無料パック。ゲームの コードからは 読んでいない | — | 問題なし |

### 絵

| 素材 | 置き場所 | 出どころ | 判定 |
|---|---|---|---|
| 道具で 描いた絵(ロゴ・マスコット・パック外装・たまご・攻撃の絵・MAX の絵・ボス・看板) | `battle/public/`・`generator/static/` | OpenAI の 画像 API(`generator/tools/make_*.py`。記録は CLAUDE.md) | 問題なし |
| 記録のない絵(スマホの動物47枚・背景 `bg.webp`・タイトル背景・じゃんけんの手・マーク) | 同上 | 画像生成 AI(依頼者の答え。サービス名は 未記録) | 問題なしの見こみ。サービス名を 記録に 残すとよい |
| 学校のロゴ `miyajyo-logo.png` | `battle/public/assets/` | 依頼者が 用意した 学校のロゴ | 要確認(学校の 了解が あるか) |
| 1体目の相手(子供・来場者の 記録から 作った 5体) | `battle/public/monsters/round1/` | 文化祭などの `outputs/`。元の物は 一般の物(まつぼっくり・ペンチ など) | 問題なしの見こみ |
| `monster_mitsuki.png` | `battle/public/monsters/`(Git あり・`assetManifest.ts` で 読みこむ) | **人の写真から 作られ 本人の顔立ちが 残る**(CLAUDE.md) | **要確認**:本人の 了解。なければ 外す |
| 来場者が 作る モンスター | `outputs/`(Git なし) | 来場者の 写真 + AI | 守りの行(キャラの顔・ロゴを 描かない)が `prompts.py` に 残っていることを 確かめた。似るかどうかは 絵ごとに 変わる |
| 古い `outputs/`(2026年12月2日より前。キャラ名・人の顔を ふくむ) | この PC だけ | — | 要対応(前から 分かっている):展示は 空の `outputs/` から |

### 字体・ライブラリ

| 素材 | ライセンス | いまの状態 | 判定 |
|---|---|---|---|
| Dela Gothic One・M PLUS Rounded 1c | SIL OFL 1.1 | woff2 を Git と 公開版(Cloudflare Pages)で 配っているが、**ライセンス文・著作権表示の ファイルが ない** | 要対応(軽い):OFL は 配るときに 同梱を 求める |
| GSAP 3.15(本体・SplitText・npm) | GreenSock の 無料ライセンス | 表記の義務なし。**利用者から 料金を 取る 製品は 対象外** | 参加無料なら 問題なし。有料なら 要確認 |
| tsParticles・Howler | MIT | LICENSE を 同梱 | 問題なし |
| React・react-dom・canvas-confetti・@gsap/react | MIT・ISC | ビルド済み JS(`generator/static/battle/assets/`)に 著作権表示が 残っていない | 要対応(軽い):一覧の ファイルを 1つ 添える |
| Python(FastAPI・Pillow・openai・qrcode・pypdfium2 など) | MIT・BSD・Apache 系 | 配っていない(会場の PC に 入れるだけ) | 問題なし |
| SumatraPDF(予備の印刷) | GPLv3 | Git に 入れていない・実行するだけ | 問題なし |
| `research/3d-hf/` の three.js・MindAR | MIT | LICENSE を 同梱 | 問題なし |
| `.claude/skills/` | MIT・Apache-2.0 | LICENSE・NOTICE を 同梱 | 問題なし |

### 著作権のほか

| こと | 分かったこと | 判定 |
|---|---|---|
| 「QR コード」の文字 | フライヤー・ポスターの HTML 12個に ある。デンソーウェーブの FAQ は 利用料・申請は 不要と 書く。商標の 書き方は 別ページ(未読)。色・形を 変えた QR は「推奨しない」(読み取りの 理由) | 要確認:注記を 入れるのが 慣例。モンじゃん風 QR は 実機で 読めることを 確かめ済み(`qr_style.py`) |
| 名前の商標(モンじゃん!・モンモン・モンスター名) | 調べていない | 要確認:J-PlatPat で 依頼者が 検索 |
| 他作品に 似せた所 | パックの 開封・誕生の演出は 仕組みと 雰囲気を 参考にしただけで、絵・音・名前は 借りていない(記録の上) | 問題なしの見こみ |
| 公開版に 載る 子供のカード | 写真・名前は 載せない。学校の許可・消す時期は 依頼者が 決める と 記録にある | 要確認(モールの 展示でも 同じ 決まりで よいか) |
| Suno の mp3 の メタデータ | 9ファイルに Suno の アカウント名が 入ったまま 公開。規約は メタデータを 消すことを 禁じる | 知らせるだけ |

## 3. クレジット表記

- **必須:なし**(効果音ラボ・Suno・OpenAI・GSAP・DOVA の どれも 義務なし)
- **入れるとよい**:
  - 「QRコードは(株)デンソーウェーブの登録商標です」(ポスター・フライヤーの 下に 小さく)
  - 効果音ラボ(任意と 書かれている。お礼として)
  - AI で 作ったこと(絵・音楽)。義務は 見つからなかったが、来場者・保護者への 説明として
- **置き場所の候補**:ポスター / フライヤーの 最下段・公開版(モンじゃんずかん)の 足もと・リポジトリの `CREDITS.md`
- じゃんけんの声と `fusion1〜3.mp3` は 出どころが 分かってから(サイトによっては 表記が 必須)

## 4. やることリスト(重い順)

| # | だれが | 何を |
|---|---|---|
| 1 | 依頼者 | じゃんけんの声を どのサイトから 取ったか 思い出す → 規約を 見る。再配布禁止なら Git から 外して `sfx/` と 同じ 扱いに(読めないときは いまも 合成音に なる) |
| 2 | 依頼者 | `fusion1〜3.mp3` と `adorable.mp3` の 出どころを 確かめる。分からなければ Suno の曲に 差しかえる |
| 3 | 依頼者と 決める | Git の履歴に 残る `bgm.mp3`(DOVA)の 扱い:履歴から 消す(書きかえ。友人の PC も 取り直しに なる)か、リポジトリを 非公開に するか。1・2 で 外す ファイルも 履歴には 残るので いっしょに 決める |
| 4 | 依頼者 | Suno の 9曲が 有料プランの あいだに ダウンロードした ものかを 確かめる(プランの 記録を 残しておく) |
| 5 | 済み | `monster_mitsuki.png` と JSON を Git から 外した(2026年12月17日)。履歴に 残る分は 3 と いっしょに 決める |
| 6 | 依頼者 | 参加費を 取るか 決める(取るなら GSAP の 有料ライセンスと、キャラの物を 刷って 渡す 件の 見直し) |
| 7 | 作業 | 字体の OFL の文と、ビルドに 入る ライブラリの 著作権表示の 一覧を 添える |
| 8 | 依頼者と 決める | ポスター・フライヤーに QR コードの 注記と クレジットを 入れるか |
| 9 | 依頼者 | 学校のロゴの 了解・「未確認」の 効果音3つの 照合・商標の 検索(J-PlatPat)・公開版の 決まり |
| 10 | 作業(前から) | 展示は 空の `outputs/` から 始める |

## 5. この調査の 限り

- 規約は 2026年12月17日に 公式ページを 読んだ(下の URL)。Suno の 規約は 前半だけ、DOVA は ゲーム向けの 細かい ページを 読んでいない。デンソーウェーブの 商標の ページ・OpenAI・GSAP・OFL の 本文は 今回 開いていない(OpenAI・OFL は 一般に 知られた 内容、GSAP は 検索結果の 要約から)
- 弁護士・学校・モールに 聞くこと:キャラクターの 物から 作った 絵を 刷って 渡すこと(顔が なくても 似ていると されうる)・料金を 取る 場合の 扱い・AI の 出力に 著作権が あるか(Suno も「保証しない」と 書く)・子供の カードの 公開

### 読んだページ
- 効果音ラボ 利用規約 https://soundeffect-lab.info/agreement/
- Suno https://suno.com/terms (2026年8月10日 改定・9月3日 発効)・https://help.suno.com/en/articles/9601665 ・https://help.suno.com/en/articles/2416769 ・https://help.suno.com/en/articles/13614785
- OpenTracks(旧 DOVA-SYNDROME)https://opentracks.com/help/articles/license/
- QR コード FAQ https://www.qrcode.com/faq.html (商標は https://www.denso-wave.com/ja/adcd/support/faq/trademark/ 。未読)
- GSAP https://gsap.com/community/standard-license/ (検索結果の 要約)
