# 効果音

**今の音は仮の音**(2026年11月1日に Python で合成したもの)。素材が決まったら、同じ名前で置きかえる。
名前や音量は `static/common/sound.js` の `SOUNDS` で決めている。mp3 にするときは、そこのファイル名も変える。

| 名前 | いつ鳴るか | 仮の音 |
|---|---|---|
| `press` | ボタンを押したとき(どのテーマも) | ポンッ |
| `tick` | がったい中に進み具合が1段上がったとき(どのテーマも) | コツッ |
| `crack` | 誕生の瞬間(たまごが割れる・パックが破れる など) | パリーン |
| `fanfare` | カードが出たとき | ジャーン |
| `thunder` | がったい中の嵐(fusion):落雷・誕生のはじめの特大の落雷(落ちるたびに 高さを少し変える) | バリッ + ドーン・ゴロゴロ |
| `rumble` | がったい中の嵐:遠くの稲光(3段目) | 遠くのゴロゴロ |
| `gust` | がったい中の嵐:突風(2段目) | ヒューッ |
| `zap` | がったい中の連打(雷パワーを ためる)。押した音 press のかわり。たまるほど高く鳴らす | ビリッ |

嵐の環境音:`storm.wav`(雨と風。8秒をくり返す)。2段目から誕生まで、がったい中の BGM の上に重ねて流し、段が進むほど大きくする(`sound.js` の `STORM_MAX_VOLUME`・`effects.js` の `STORM_LEVEL`)。誕生のはじめにフェードして止める(晴れて静かになる)。
嵐の4つと `zap` も**仮の音**(2026年11月16日に `tools/make_storm_sounds.py` で合成。`.venv\Scripts\python.exe -m tools.make_storm_sounds` で作り直せる)。素材を選んだら同じ名前で置きかえる。開発者メニューの「音」の「嵐(fusion)」で聞ける

誕生の音(`fanfare`)の案:`birth_fanfare.wav`(案1 ファンファーレ)・`birth_chiptune.wav`(案2 ピコピコ)・`birth_mystic.wav`(案3 ふしぎ)・`birth_forest.wav`(案4 もりのマリンバ)・`birth_harp.wav`(案5 まほうのハープ。4・5 は 依頼者が気に入った案2 の流れを、ビット音ではなく 森・ファンタジーの音色にしたもの)。2026年11月26日に `tools/make_birth_sounds.py` で合成した(`.venv\Scripts\python.exe -m tools.make_birth_sounds` で作り直せる)。どれを鳴らすかは開発者メニューの「音」の「誕生の音」で選ぶ(押すと1回鳴る。localStorage `monjan-birth-se` に残る。既定は 0 = いまの `fanfare.wav`)。番号とファイル・音量は `sound.js` の `BIRTH_SES`

BGM:`bgm.mp3`(「光差し込む森」。OpenTracks(旧 DOVA-SYNDROME)のフリー BGM。2026年11月2日に依頼者が選んだ)。撮影・合体のページを開いたらくり返し流す。音量は `sound.js` の `BGM`

がったい中の BGM:`fusion1.mp3`・`fusion2.mp3`・`fusion3.mp3`(2026年11月2日に依頼者が足した。元のファイル名の #1・#2・#4 の順)。がったい中(場面 s3。誕生の演出まで)だけくり返し流し、そのあいだ `bgm.mp3` は小さくする(`sound.js` の `BGM_DUCK_VOLUME`)。どれを流すかは開発者メニューの「がったい中の BGM」で選ぶ(1〜3・なし。ブラウザの localStorage `monjan-fusion-bgm` に残る。既定は 1)。音量は `FUSION_BGM_VOLUME`

## 効果音ラボの音(2026年11月18日。依頼者が聴いて選んだ)
[効果音ラボ](https://soundeffect-lab.info/)(商用無料・クレジット不要・**再配布禁止**)の mp3 を `generator/static/sfx/` に置いて使う。
**リポジトリが公開なので Git に入れない**(`.gitignore`)。会場の PC には このフォルダを手でコピーする。ファイルがないときは、これまでの音(下の仮の音・バトルの合成音)で鳴るので、動きは変わらない。
バトルは `battle/src/audio/gameAudio.ts` の `SAMPLES`(Web Audio で前もって読む。`/static/sfx/` なので `npm run dev` では合成音)、撮影・合体は `static/common/sound.js` の `lab`。大きさ・長さの上限もそこ。
`sfx/candidates/` と `sfx/listen.html` は 選んだときの候補と 聴き比べのページ(102個)。

| どこ | 場面 | ファイル | 効果音ラボの名前 | ページ |
|---|---|---|---|---|
| バトル | 決定(`start`。1.2秒まで) | `decision10.mp3` | 決定ボタンを押す10 | ボタン・システム音 |
| バトル | パックが破れる(`pack-tear`) | `treasure-chest1.mp3` | 宝箱を開ける | 演出・アニメ |
| バトル | 合体(`merge`) | `magic-statusup2.mp3` | ステータス上昇魔法2 | 戦闘 |
| バトル | 3まい ひく・いれかえ(`shuffle`。1.6秒まで) | `card-shuffle1.mp3` | カードをきる1 | 生活[3] |
| バトル | 相手が ふせる(`cpu-put`) | `card-pick1.mp3` | 相手の手札を抜き取る | 生活[3] |
| バトル | 攻撃:火 | `magic-flame1.mp3` | 火炎魔法1 | 戦闘 |
| バトル | 攻撃:水 | `sprinkle-water1.mp3` | 水をバシャッとかける1 | 生活 |
| バトル | 攻撃:草(1.2秒まで) | `dash-fallen-leaves1.mp3` | 落ち葉の上を走る | 生活 |
| バトル | 攻撃:光(1.5秒まで) | `magic-attack-holy1.mp3` | 聖魔法 | 戦闘 |
| バトル | 攻撃:雷(2026年11月18日) | `magic-electron2.mp3` | 雷魔法2 | 戦闘 |
| バトル | 攻撃:闇(1.4秒まで) | `magic-gravity1.mp3` | 重力魔法1 | 戦闘 |
| バトル | 攻撃:風 | `magic-wind1.mp3` | 風魔法1 | 戦闘 |
| バトル | 攻撃:土 | `blow4.mp3` | 打撃4 | 戦闘 |
| バトル | 命中(`impact`) | `blow2.mp3` | 打撃2 | 戦闘 |
| バトル | とどめ・必殺技の命中(`impact-big`) | `super-arts-hit1.mp3` | 必殺技ヒット | 戦闘 |
| バトル | 必殺技(`star-showdown`。2.5秒まで) | `aura2.mp3` | オーラ2 | 戦闘 |
| バトル | 封じ手の鎖(`seal`) | `metal1.mp3` | 金属 | 生活[3] |
| バトル | 回復(`heal`) | `gauge-recovery1.mp3` | ゲージ回復1 | ボタン・システム音 |
| 撮影 | ボタンを押した(`press`) | `decision34.mp3` | 決定ボタンを押す34 | ボタン・システム音 |
| 撮影 | 連打(`zap`) | `decision15.mp3` | 決定ボタンを押す15 | ボタン・システム音 |
| 撮影 | 突風(`gust`。頭の2.5秒) | `wind2.mp3` | 風が吹く2 | 環境音 |
| 撮影 | 嵐の環境音(`storm`。くり返し) | `thunderstorm1.mp3` | 雷雨 | 環境音 |

ほかの場面(カーソル・カードをめくる・あいこ・勝ち負け・ため技の予告・無タイプの攻撃・tick・crack・fanfare・落雷 など)は これまでの音のまま(依頼者が選んだ)。
なくしたときは、上の名前で 効果音ラボのページから保存しなおす(mp3 のファイル名は ページのリンクと同じ)。

素材を選ぶときの注意
- フリー素材サイトの**規約**を確認する(商用・展示で使えるか、クレジットの表記が要るか)
- 会場はさわがしいので、短くて音の立ち上がりがはっきりしたものがよい
- 音量のばらつきは `SOUNDS` の `volume`(0〜1)でそろえる
