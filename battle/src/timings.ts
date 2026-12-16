// バトルの進み方の時間(ミリ秒)。テストも ここから読む
// (2026年11月16日に これまでのじゃんけんバトルと入れかえたので、そちらだけで使っていた時間は外した)

// 連打勝負(あいこで ★も同じ)の時間と、そのあと どちらが勝ったかを見せる時間
// (2026年11月30日:「勝負をもう少し長く」「結果から攻撃に移るのが速い」と言われて 2500 → 5000ms・900 → 1800ms)
export const MASH_DUEL_MS = 5000;
export const MASH_RESULT_MS = 1800;
// いたみわけ(同じ数)は 何が起きたか わかるように、さらに長めに見せる(2026年11月30日)
export const MASH_TIE_RESULT_MS = 2500;
// 攻撃:ためる → 飛ぶ → 当たる を見せる(2026年11月2日 480 → 700ms)
const ATTACK_DISPLAY_MS = 700;
// 必殺技:カード → 技名とため → 決定受付 → 攻撃 → 命中
export const SPECIAL_CARD_MS = 600;
export const SPECIAL_CHARGE_MS = 2200;
export const SPECIAL_READY_MS = 3000;
export const SPECIAL_INPUT_MS = 1600;
export const SPECIAL_AUTO_PRESS_MS = 800;
export const SPECIAL_DECISION_MS = 510;
const SPECIAL_ATTACK_MS = 1000;
// 必殺技の命中で2つめの音を鳴らすまで
export const SPECIAL_SECOND_IMPACT_MS = 220;
// 起動のスプラッシュ(screens/SplashScreen.tsx。2026年11月30日):黒い画面に ロゴが浮かぶ あいだに 先に読む(boot/)。
// 2026年12月2日:はじめに 白い画面の「MIYAJYO presents」(学校のロゴ)を SPLASH_STUDIO_MS 見せてから、モンじゃん! のロゴ(2.4秒)。
// ロゴを見せる最短の時間と 読みこみの 両方が終わったら 黒へ消えて タイトルへ。読みこみが長くても 上限で打ち切る
// (上限 + 消える時間 で 7秒を こえないように)。タイトルコールなどを足すときは 最短の時間を のばす
export const SPLASH_STUDIO_MS = 2500;
export const SPLASH_MIN_MS = SPLASH_STUDIO_MS + 2400;
export const SPLASH_MAX_MS = 6500;
export const SPLASH_FADE_MS = 500;
// 導入(screens/IntroScreen.tsx。2026年12月12日):吹き出しの字を 1文字ずつ出す間かく
export const INTRO_CHAR_MS = 45;
// 戦闘の指南で モンモンが話す 1文字の間かく(導入と同じ。2026年12月12日。はじめ 30ms で「テンポが はやい」と言われた)
export const TUTORIAL_CHAR_MS = INTRO_CHAR_MS;
// 通しの自動プレイ(開発者メニュー):タイトル・リザルト・カードゲットで 中ボタンを押すまで / バトルで ボタンを1つ押す間かく
export const AUTOPLAY_TITLE_MS = 2000;
export const AUTOPLAY_WAIT_MS = 3000;
export const AUTOPLAY_KEY_MS = 700;
// 自動プレイ(2026年11月30日に作り直した。card/autoplay.ts):あそびかたの スライドを めくる間かく・その時の説明を 読む時間・
// パックの「● で バトル スタート!」・ラウンドの終わりの帯を 押すまで
export const AUTOPLAY_HOWTO_MS = 3000;
// 導入(screens/IntroScreen.tsx):自動プレイで ● を送る間かく(文字が出きる前なら 1回目は 全文を出すだけ)
export const AUTOPLAY_INTRO_MS = 2500;
export const AUTOPLAY_READ_MS = 2500;
export const AUTOPLAY_PACK_READY_MS = 2000;
export const AUTOPLAY_ROUND_END_MS = 2000;
// 押したのに 何も変わらなかったとき(受け付けない瞬間に押した など)、決め直すまで
export const AUTOPLAY_RETRY_MS = 3000;
// 自動プレイの「ゆっくり」(2026年12月9日。開発者メニューの ✓。全体の時間を 子供の速さに近づけて測る):
// 指南も 飛ばさず、決定を ゆっくり押す。わざと 時間切れにする ターンは なし(連打勝負の速さは 同じ)
export const AUTOPLAY_SLOW = {
  titleMs: 3000,
  waitMs: 5000,
  keyMs: 1300,
  confirmMs: 2200,
  howtoMs: 7000,
  introMs: 5000,
  readMs: 5000,
  packReadyMs: 3500,
  roundEndMs: 3500,
} as const;
// 開発者メニューの「演出を見る」:バトルの画面が出てから 演出を始めるまで(画面が落ち着くのを待つ)
export const CARD_DEV_DEMO_LEAD_MS = 700;

// ---- カードバトル(card/。戦闘システム設計書 8章の長さの目安に合わせる) ----
// じゃんけんの見せ場(ClashStage):大きなカード2枚が すべりこむ → じゃん・けん・ぽん の3拍 → めくって結果(約3.3秒)
// ※ 2026年11月14日:350 / 1000ms では速すぎて わかりにくかったので のばした。そのあと 1拍を 550 → 750ms(ワンテンポ遅く)
export const CARD_CLASH_IN_MS = 300;
// 自分のカードを出す:決定のあと、選んだカードが 裏向きで 手札から場へ飛んで置かれる(相手の ふせる と同じ。見せ場の前の ひと呼吸)
// 飛んで着地するまで 約 0.6 秒、そのあと 置いたカードを 少し見せてから 見せ場へ
// ※ 2026年11月16日:800ms では 着地してすぐ じゃんけんが始まり 速かったので のばした
export const CARD_PLAYER_PLACE_MS = 1400;
// じゃん・けん・ぽん の拍は 録音の声(public/audio/jankenpon_01.wav)に合わせる(2026年11月18日)。
// 声の始まりは じゃん 約90ms・けん 約850ms・ぽん 約1540ms(間が 等しくない)ので、拍は じゃん から数えた時刻で持つ。
// 声は じゃん の拍より JANKEN_VOICE_LEAD_MS 前に鳴らしはじめる(頭の無音の分)。
// ずれて聞こえたら:全体は JANKEN_VOICE_LEAD_MS を、拍ごとは CARD_JANKEN_BEATS_MS を 10〜20ms ずつ動かす
export const CARD_JANKEN_BEATS_MS = [0, 760, 1450] as const;
export const JANKEN_VOICE_LEAD_MS = 90;
// ぽん! から めくるまで
export const CARD_JANKEN_POP_TO_REVEAL_MS = 750;
// 見せ場の かけ声の長さ(じゃん → めくる)
export const CARD_JANKEN_TOTAL_MS = CARD_JANKEN_BEATS_MS[2] + CARD_JANKEN_POP_TO_REVEAL_MS;
export const CARD_REVEAL_MS = 1300;
// 相手のターン:考える(手札がゆれて「カードを えらんでいる…」)→ ふせる(裏向きのカードが 場へ飛んで置かれる)
// ※ 2026年11月14日:1.2秒では速すぎて 何をしているか わからなかったので、2つの段に分けて のばした
export const CARD_CPU_THINK_MS = 1400;
export const CARD_CPU_PLACE_MS = 1000;
export const CARD_CPU_TURN_MS = CARD_CPU_THINK_MS + CARD_CPU_PLACE_MS;
// 自分のターンのはじめに「あなたの ターン!」を出しておく時間
export const CARD_PLAYER_TURN_BANNER_MS = 900;
// ダメージ:数字が飛び出して HP バーが減る
export const CARD_DAMAGE_MS = 1400;
// ドロー:引いたカードを見せる
// ※ 2026年11月16日:山札から引いて 大きく見せてから 手札へ入れる動き(約 1.1 秒)にしたので 800 → 1300ms
export const CARD_DRAW_MS = 1300;
// ★3 を引いたとき(ドロー・補充・3まい ひく・いれかえ):せり上がった所で はじけて「★3 だ!」を見せる分 長く見せる(2026年12月11日 依頼者と決めた「中」)
export const CARD_RARE_DRAW_EXTRA_MS = 400;
// ★3 が せり上がりきって はじけるまで(CardBattle.tsx の drawFromDeck の頂点。音を ここで鳴らす)
export const CARD_RARE_DRAW_PEAK_MS = 520;
// パック開封で ★3 を めくったあと、次の1枚を めくるまで のばす時間
export const CARD_PACK_RARE_EXTRA_MS = 300;
// 合成・スキル(回復・封じ手)を使ったあと、結果を見せる
export const CARD_SKILL_MS = 1200;
// スキルの ドロー(3まい ひく):山札から 1枚ずつ 時間差で引く(CardBattle.tsx の drawFromDeck を CARD_SKILL_DRAW_STAGGER_S ずらして)
export const CARD_SKILL_DRAW_MS = 2100;
export const CARD_SKILL_DRAW_STAGGER_S = 0.35;
// スキルの リセット(いれかえ):手札が下へ落ちて消える(CARD_RESET_DISCARD_S)→ 5枚を 時間差で引く
export const CARD_RESET_MS = 3000;
export const CARD_RESET_DISCARD_S = 0.55;
export const CARD_RESET_STAGGER_S = 0.3;
// 回復(自分の回復カード・相手の回復):粒・✚・「+○○」・HP が数え上がる のを見せる
export const CARD_HEAL_MS = 1800;
// 回復で HP の数字が 数え上がる時間
export const CARD_HP_COUNT_MS = 800;
// 合体:ペアの2枚が 寄って 回りながら重なる → できたカードが ポンと出る(設計書8章「合成 約1.5秒」)。
// 2026年12月12日から 自動(自分のターンの前・3まい ひく / いれかえ のあと)。気づかせる「がったい できるよ!」は 要らなくなった
export const CARD_MERGE_MS = 1500;
// 連打前の説明に足す時間と、モンモンが助けたときの結果の表示時間
export const CARD_TUTORIAL_MASH_MS = 5200;
export const CARD_TUTORIAL_PUSH_MS = 2100;
export const CARD_TUTORIAL_ASSIST_MS = CARD_TUTORIAL_PUSH_MS + 1400;
export const CARD_TUTORIAL_SEAL_DRAW_EXTRA_MS = 1800;
// 指南の2ターンだけ ゆっくり(2026年12月12日。モンモンの セリフを 読み終わる前に 場面が 変わって「テンポが はやい」と言われた):
// 読む時間は指南だけ延ばす。合体は図と説明を一緒に見るため専用の長さ。
export const CARD_TUTORIAL_THINK_MS = 2600;
export const CARD_TUTORIAL_PLACE_MS = 3400;
export const CARD_TUTORIAL_HOLD_MS = 3000; // 命中・ドローに加算
export const CARD_TUTORIAL_REVEAL_EXTRA_MS = 1500;
export const CARD_TUTORIAL_MERGE_MS = 6500;
export const CARD_TUTORIAL_SEAL_MS = 4200;
// パック開封:あける(えらばなかったパックが消える → ため → 袋が破れる → カードが せり上がる)・
// 破れる瞬間(音と粒)・5枚が横に広がる・1枚めくる間隔・めくり終わって 押さなくても バトルへ進むまで
// (設計書8章は「選ぶ時間 + 約4秒」。2026年11月16日に 依頼者が「テンポが速い」と言ったので、約1.8倍の 約7秒にした。
//  それまでは あける 1500・破れる 700・広がる 450・めくる 380)
// 2026年12月13日に「開けるのを 少し遅く・破る表現を 強く」と言われて、あける 2600 → 3600・破れる 1400 → 2200 にした。
// 破れる前に 2回 引っぱる(グッ → ググッ → ビリッ!):CARD_PACK_TUG_MS は 1回目・2回目の 引っぱりの時刻
export const CARD_PACK_OPEN_MS = 3600;
export const CARD_PACK_TEAR_MS = 2200;
export const CARD_PACK_TUG_MS: readonly [number, number] = [1400, 1780];
export const CARD_PACK_SPREAD_MS = 900;
export const CARD_PACK_FLIP_MS = 700;
export const CARD_PACK_READY_AUTO_MS = 6000;
// エンカウント(バトル スタートのあと、最初の相手のターンの前。2026年11月19日):
// 白く2回光る → 斜めの帯で画面が割れる → 相手が 影から色づいて「あらわれた!」→ 自分「いけっ!」→ VS → 相手のターン。
// → 帯が開いて はける → 相手のターン。
// 段の始まりの時刻(flash からの ms)と 全体の長さ。どのボタンでも飛ばせる
// (2026年11月19日に「もうすこし ゆっくり・派手に」と言われて、約3.5秒から 約5.6秒にのばした。
//  それまでは 割れる 400・相手 900・自分 2000・VS 2800・終わり 3500 で、はける段は なかった)
export const CARD_ENCOUNTER_WIPE_MS = 500;
export const CARD_ENCOUNTER_CPU_MS = 1300;
export const CARD_ENCOUNTER_PLAYER_MS = 2900;
export const CARD_ENCOUNTER_VS_MS = 4100;
export const CARD_ENCOUNTER_OUT_MS = 5100;
export const CARD_ENCOUNTER_MS = 5600;
// ボスの登場(2026年12月13日。依頼者と決めた。試作は design/boss-intro.html):最後のラウンドだけ、上の通常戦の代わりに
// 警告 → ボスごとの登場 → 中央に大きく着地 → 王冠・BOSS・名前 → 右へ → 自分 → さいしゅう けっせん の VS → はける。
// 段の時刻は card/bossIntro.ts(ボスごとに 約8.6〜9.15秒。全体 = 着地の時刻 + 6.4秒)。ここは 場面の切れめで 止まって見せる「間」(ms)。
// 依頼者:はじめの案(約6.5〜7秒)は「ふつうの速さだと 早くて 分かりづらい」。動きの速さ(ドン!の切れ)は 変えず、間だけ のばした
export const CARD_BOSS_HOLD_MS = {
  /** 「ボスが くるぞ！！」を読む */
  warning: 350,
  /** ボスが出る直前の ため(ライト・水柱・X 斬り・光の球)。ロウガライドは 月が タイヤに なった 直後(bossIntro.ts の INTRO.wolf) */
  pre: 300,
  /** 着地の 余韻 */
  land: 250,
  /** ボスの名前を読む */
  name: 500,
  /** 自分の名前を見せてから VS */
  player: 300,
  /** VS の 余韻 */
  vs: 400,
} as const;
// ボスの着地の 衝撃音(boss-impact.mp3。2026年12月14日)を 着地より 先に 鳴らし始める時間。
// 音は 0.5秒かけて ふくらみ、0.5〜1.35秒が いちばん大きい(波形を測った)。ずれて聞こえたら 50ms ずつ 動かす
export const BOSS_IMPACT_LEAD_MS = 450;
// ドローで必殺技のカードが来たときは、長めに見せる
export const CARD_FINISHER_DRAW_MS = 1400;
// カードバトルの攻撃:勝った側が前へ出て、飛び道具が飛ぶ(main の攻撃と同じ長さ)。必殺技は ためを長く
export const CARD_ATTACK_MS = ATTACK_DISPLAY_MS;
export const CARD_FINISHER_ATTACK_MS = SPECIAL_ATTACK_MS;
// 光・雷・闇・風・土はためる分だけ長くする。相手が吹き飛んだあとの余韻は共通。
export const ELEMENT_FINISHER_END_HOLD_MS = 600;
export const ELEMENT_FINISHER_ATTACK_MS = 1600;
export const CHARGED_FINISHER_ATTACK_MS = 2100;
export const FIRE_FINISHER_FLIGHT_MS = 378;
// 攻撃の型(2026年12月12日。design/attack-style.md):最初の命中までの時間。連撃の2発目以降は350msずつ足す。型のないときは CARD_ATTACK_MS。
// 専用演出のない必殺技は型を問わず CARD_FINISHER_ATTACK_MS。もどる動きは命中後の CARD_ATTACK_RECOVER_MS。
export const CARD_ATTACK_STYLE_MS = {
  bite: 800,
  slash: 800,
  punch: 800,
  thrust: 800,
  sweep: 900,
  headbutt: 900,
  dive: 1250,
  tackle: 800,
} as const;
export const CARD_ATTACK_RECOVER_MS = 300;
