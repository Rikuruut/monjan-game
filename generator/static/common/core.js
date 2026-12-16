// モンじゃん! 大画面(展示のモニター)の共通の動き(本体)
//
// 読む順:shared.js → core.js(このファイル)→ dev.js(開発者メニュー・見本・テストプレイ)→ boot.js(起動)。
// どれも素の script なので、関数はページ全体で共有される。このファイルは読み込んだときに画面を動かさない
// (ボタン・キーの受け付けを登録するだけ。起動は boot.js)。
//
// 画面の見た目はテーマごとに static/themes/<テーマ名>/ に分けてあり、このファイルはどのテーマでも共通。
// テーマの切りかえ:/?theme=fusion のように付ける(何も付けないときは .env の PC_THEME)。
//
// 場面は4つ。#stage の data-scene で切りかえる。
//   s1 しゃしんを とろう      … 中ボタンでスマホに撮影の合図。写真が届いたら s2 へ
//   s2 しゃしん × どうぶつ = ? … 中ボタン「がったい!」で生成を始めて s3 へ。左ボタンで撮り直し
//   s3 がったい中            … サーバーからの progress に合わせて、進み具合を画面に渡す。3つのボタンは ずっと連打。
//                              名前の候補は 裏で受け取るだけ。結果が届いたら 誕生して s4 へ
//   s4 たんじょう            … カードを見せる。はじめに「この すがたで いい?」(絵の候補があるとき。下の「ほかの すがた」)→
//                              なまええらび(←→ で えらび、● 2回で けってい)、
//                              そのあと 左「もう一回」/中「たたかう!」(じゃんけんバトル /battle/ へ)。右は なし(「いんさつ」は 2026年11月30日に外した)
// 操作は3つのボタン。キーボードの ← / Enter(Space)/ → でも押せる(USB の大きなボタンはキーとして届く)。
// 開発者メニューは右下のボタンか D キーで開く(このファイルが画面に足す)。
//
// ── テーマとの約束(新しいテーマを作るときは、index.html にこれらを用意する)──
//   #stage(data-scene / data-level / --progress をこのファイルが付ける)、#headline、
//   .lamps li[data-step="s1〜s4"](段階の印。done / now の class が付く)、
//   #photo(写真)、#animal-icon、#animal-name、
//   #btn-left / #btn-center / #btn-right(中に .knob-label。押せないときは disabled、出さないときは class="empty")、
//   #toast(class="show" が付く)、#tip、#name-help、#name-list、#st-naming / #st-drawing / #st-soon、
//   #card-name、#card-element、#card-recipe、#card-desc、#card-img
//   (なくてもよい)#stage.naming:誕生のあとの なまええらびのあいだ付く。data-name-step は wait(連打の勢いを待つ。押せない)/
//     pick(←→ で えらぶ)/ armed(● を1回押した。もう1回で けってい)。#name-list の li には cursor・armed が付く。
//     #name-help に いまの案内を書く
//   (なくてもよい)#look-list:誕生のあとの すがたえらび(絵の候補。2026年12月7日)。たずねる段は #stage に asking、すがたえらびは looking が付く。
//     li には cursor・armed・pending(まだ描いている)・chosen が付き、中に img と .look-wait・.look-tag(1枚目)。data-name-step は なまええらびと同じ + done(決めた直後)
//   (なくてもよい)#ask-choices:たずねる段の札2枚(.ask-choice の data-i が 0 = これにする・1 = ほかの すがたを みる)。カーソルの札に cursor、
//     中の .ask-hint に 案内(● で けってい / ● で みる / てを はなしてね)
//   (なくてもよい)#partial-img:画像生成の途中の絵。届くと src が入り、#stage に data-partial(何枚目か。1から)が付く。
//     読みこめたときに #stage に partialchange イベント(detail: { index })も送る
//   (なくてもよい)がったい中の連打のパワー:#power-meter(なければ #stage)の --power(0〜1)、#stage の data-power-step(0〜3)・data-power-full(満タン)、
//     #power-percent(あれば「45%」を書く)、押すたびに powertap イベント(detail: { power, peak, max, pos })。テーマは ゲージなどで見せる
// ── 進み具合の見せ方 ──
//   #stage に CSS 変数 --progress(0〜1)と data-level(0〜5)を付ける。
//   level:0 まだ / 1 なまえを考えている / 2 絵をかき始めた / 3 半分すぎ / 4 もうすぐ / 5 できた
//   テーマはこれを CSS で見せ方に変える(fusion:うずの帯・風の筋の明るさ)。JavaScript は書かなくてよい。
//   段が変わったときは、#stage に levelchange イベント(detail: { level, prev })も送る。
// ── テーマの演出(なくてもよい)──
//   テーマが window.themeFx.birth(showCard) を用意していれば、誕生の演出をまかせる。
//   テーマは「ため」の演出のあと showCard()(s4 にする)を呼び、演出が終わったら Promise を終える。
//   用意していないテーマ・途中で失敗したときは、すぐに s4 にして CSS の演出で見せる。
//   誕生の効果音(crack・fanfare)も、themeFx を用意したテーマは自分で鳴らす(演出に合わせるため)。
// ── 効果音 ──
//   static/common/sound.js(window.sfx)を core.js より前に読む。読んでいなければ鳴らないだけ。
// ── 場面転換 ──
//   切りかえのあいだ #stage に class="shut" が付く。閉じる・開く時間は、テーマの CSS 変数
//   --scene-close-ms / --scene-open-ms で変えられる(初期値 340 / 140)。
// 確認用:?demo=1&scene=s3&progress=0.8&photo=…&img=…&animal=…&name=… で、APIを使わずにその場面を表示する。&dev=1 で開発者メニューを開く。
//   ?demo=1&play=birth で、割れる直前から誕生後までの流れを見本のデータで動かす。
//   同じことは、開発者メニューの「演出を見る」のボタンからもできる(ふつうの画面のまま使える。dev.js)。

const sound = (name, options) => { if (window.sfx) window.sfx.play(name, options); };
const fusionBgm = (on) => { if (window.sfx && window.sfx.fusionBgm) window.sfx.fusionBgm(on); };
const stage = el("stage");
const params = new URLSearchParams(location.search);

const state = {
  scene: "s1",
  photoId: null,
  animal: "",
  mood: "",            // スマホで選んだ 系統の英字(cool / cute / scary。写真が届くたびに 上書き。たまごの性格に使う)
  generating: false,   // がったい中か(この間に届いた写真は無視する)
  nameChoices: [],
  chosenName: "",
  power: 0,            // がったい中に 連打でためた パワー(0〜POWER_MAX。手を止めると 少しずつ減る)
  powerPeak: 0,        // この回で いちばん たまった値(区切りの ひとことを 1回だけ出すため)
};

// ----------------------------------------------------------------------
// 舞台の拡大・縮小(1920×1080 を、モニターの大きさに合わせる)
// ----------------------------------------------------------------------
function fitStage() {
  const scale = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
  document.documentElement.style.setProperty("--scale", scale);
}
window.addEventListener("resize", fitStage);
fitStage();

// ----------------------------------------------------------------------
// 場面ごとの見出しとボタン
// ----------------------------------------------------------------------
const SCENES = ["s1", "s2", "s3", "s4"];
let activeFusion = null;
let imageRetry = null;
let battleLeaving = false;
let saveStatus = "";
let choiceSaves = [];

function headlineFor(scene) {
  if (scene === "s3" && imageRetry) return "えが よめなかったよ";
  if (scene === "s4" && !naming.active && !namedHold) {
    if (activeFusion?.waitingNames) return "なまえを かんがえているよ…";
    if (saveStatus === "error") return "カードを ほぞんできなかったよ";
    if (saveStatus === "saving") return "カードを じゅんびしているよ…";
  }
  if (scene === "s4" && naming.active && naming.mode === "ask") return "この すがたで いい?";
  if (scene === "s4" && naming.active && naming.mode === "look") return "すがたを えらぼう!";
  if (scene === "s1") return "スマホで しゃしんを とってね";
  if (scene === "s2") return "しゃしん × " + (state.animal || "どうぶつ") + " = ?";
  if (scene === "s3") {
    if (!state.generating) return "なにが うまれるかな...?";
    if (limitBreak.active) {
      if (limitBreak.level === 5) return "ちょうかくせい！ さらに れんだ！";
      return limitBreak.level ? "げんかい とっぱ！ Lv." + limitBreak.level : "まだまだ パワーが たまるぞ！";
    }
    if (stage.classList.contains("egg-waiting")) return "ひかりを ためているよ…";
    if (eggCall.phase === "rush") return "あとすこし！ どのいろでも れんだ！";
    // 色連打の あいだ(下の EGG_MASH):色が 出ている・色の あいだは「おなじ いろを れんだ!」、卵を 待つ・変身の あいだは 問いだけ
    if (mashActive()) return eggCallShowing() ? "おなじ いろを れんだ!" : "なにが うまれるかな...?";
    // たまごの色あそびの あいだ(下の「たまごの色あそび」)。最初の成功までだけ 問いを出し、あとは 吹き出しと「おして!」だけ。
    // 空でも 見出しの高さは保つ( )
    if (eggCallShowing()) return eggCall.phase === "ask" && !eggCall.solved ? "おなじ いろを おして!" : " ";
    if (state.power >= POWER_MAX) return "なにが うまれるかな...?";   // 満タンのあとは「パワーを ためよう」を おわる
    return "ボタンを れんだ! パワーを ためよう";
  }
  if (naming.active) return "なまえを きめよう!";
  return "たんじょう!";
}

// ----------------------------------------------------------------------
// なまええらび(2026年11月27日。依頼者と決めた。それまでは がったい中に 3つのボタンが そのまま候補になり 1回で決まった。
// 卵・天気で 画面の情報が多く、連打の勢いで うっかり決まったので、誕生のあとに 落ち着いて選ぶ形にした。元は archive/20261127_before_name_after_birth/)
// ← → で カーソル(端で止まる)、● の1回目で「もういちど で けってい!」、2回目で けってい。←→ で 1回目を取り消す。
// 連打の勢いで決まらないための守り(押しつづけていると、手を止めるまで のびる):
//   ・出てから NAME_ENTRY_MS は どのボタンも効かない
//   ・最初の1回は、前に押してから NAME_QUIET_MS あいていないと効かない(がったい中・誕生中の連打も数える)
//   ・1回 受け付けたあと(naming.ready。手を止めた証拠)は、←→ は 続けて押せる。1回目の ●(もういちど で けってい! にする)は
//     前に押してから NAME_ARM_GAP_MS だけ あければよい(●●● の速い連打だけ はじく)。はじいても「てを はなして」には せず、守りも のばさない
//     (2026年12月7日。それまでは ready のあとも 1回目の ● に NAME_QUIET_MS を求め、はじくたびに のびたので、
//      「▶ ●」と ふつうに押すと効かず、効かないので また押すと ずっと効かなかった)
//   ・2回目の ●(けってい)は すぐ押せる(NAME_CONFIRM_GAP_MS だけ。1回目で 連打は いったん止まっているので。
//     2026年12月2日。それまでは 2回目も 0.7秒あける必要があり、ふつうに ● ● と押すと 決まらなかった)
//   ・けってい したあとも、NAME_DONE_MS たって 手を止めるまで s4 のボタン(たたかう! など)は効かない
// ----------------------------------------------------------------------
const NAME_MAX = 3;               // 候補の数(札の数)
const NAME_ENTRY_MS = 1200;       // なまええらびが出てから この時間は 押せない
const NAME_QUIET_MS = 700;        // 前に押してから この時間あいていないと 効かない(上の守り)
const NAME_CONFIRM_GAP_MS = 120;  // 2回目の ●(けってい)は この時間だけ あければよい(ボタンの ばたつきを除くだけ)
const NAME_ARM_GAP_MS = 250;      // 1回 受け付けたあとの 1回目の ● は この時間だけ あければよい(1秒に4回より速い連打だけ はじく)
const NAME_OPEN_DELAY_MS = 800;   // 誕生の演出が終わってから なまええらびを出すまで
const NAME_DONE_MS = 900;         // けってい してから s4 のボタンを出すまで(カードの名前が ポンと出るのを見せる)
// mode:"name"(なまええらび)/ "ask"(この すがたで いい?)/ "look"(すがたえらび)。ask・look は 下の「ほかの すがた」。守りは同じ。
// done:すがたを決めた直後(押せない)
const naming = { active: false, ready: false, hold: false, cursor: 0, armed: false, openedAt: 0, mode: "name", done: false };
let lastPress = 0;                // 最後に ボタン(キー)が押された時刻。連打も 押せないボタンも 数える
let namingTimer = null;           // 守りの時間が明けたら 描き直す
let namedHold = false;            // けってい した直後は s4 のボタンを押せない
let namedTimer = null;
let namedAt = 0;

// この1回(pos)を受け付けるか。prev は この1回の前に押した時刻
function namingAccepts(pos, prev, now) {
  if (now - naming.openedAt < NAME_ENTRY_MS) return false;
  const gap = now - prev;
  // はじめの1回(がったい中・誕生中の連打の持ちこし):手を止めるまで 効かない
  if (!naming.ready) return gap >= NAME_QUIET_MS;
  if (pos !== "center") return true;
  return gap >= (naming.armed ? NAME_CONFIRM_GAP_MS : NAME_ARM_GAP_MS);
}

// 見せ方の「まってね」(札をうすく・ボタンを暗く・「てを はなしてね」)か
function namingLocked() {
  const now = Date.now();
  if (now - naming.openedAt < NAME_ENTRY_MS) return true;
  // 1回 受け付けたあとは 押せる見た目のまま(速い連打を はじいても 暗くしない)
  return !naming.ready && now - lastPress < NAME_QUIET_MS;
}

// 守りの時間が明ける時刻に 描き直す(ボタンを押せるようにする)
function scheduleNamingUnlock() {
  clearTimeout(namingTimer);
  if (!naming.active) return;
  const wait = Math.max(naming.openedAt + NAME_ENTRY_MS, lastPress + NAME_QUIET_MS) - Date.now();
  if (wait > 0) {
    namingTimer = setTimeout(() => { naming.hold = false; renderNaming(); }, wait + 20);
  } else {
    naming.hold = false;
  }
}

// けってい した直後の守りを、NAME_DONE_MS たって 手を止めてから 解く
function scheduleNamedRelease() {
  clearTimeout(namedTimer);
  const wait = Math.max(namedAt + NAME_DONE_MS, lastPress + NAME_QUIET_MS) - Date.now();
  namedTimer = setTimeout(() => {
    namedHold = false;
    stage.classList.remove("named");
    if (state.scene === "s4") renderControls();
  }, Math.max(0, wait) + 20);
}

// いま えらんでいるものの数(なまえ / すがた)
function pickCount() {
  return naming.mode === "look" ? visibleLooks().length : state.nameChoices.length;
}

function namingButtons() {
  if (naming.mode === "ask") return askButtons();
  const locked = namingLocked() || naming.done;
  const last = pickCount() - 1;
  // すがたは まだ描いている絵では 決められない
  const notReady = naming.mode === "look" && !lookReady(visibleLooks()[naming.cursor]);
  return {
    left: { label: "◀", action: () => moveNameCursor(-1), disabled: locked || naming.cursor <= 0 },
    center: { label: naming.armed ? "けってい!" : "きめる", action: pressNameCenter, disabled: locked || notReady },
    right: { label: "▶", action: () => moveNameCursor(1), disabled: locked || naming.cursor >= last },
  };
}

function moveNameCursor(delta) {
  const next = Math.max(0, Math.min(pickCount() - 1, naming.cursor + delta));
  naming.armed = false;   // ←→ で 1回目を取り消す
  naming.cursor = next;
  renderNaming();
}

function pressNameCenter() {
  if (naming.mode === "look") {
    if (!lookReady(visibleLooks()[naming.cursor])) return;
    if (!naming.armed) { naming.armed = true; renderNaming(); return; }
    chooseLook(visibleLooks()[naming.cursor]);
    return;
  }
  if (!naming.armed) {
    naming.armed = true;
    renderNaming();
    return;
  }
  chooseName(state.nameChoices[naming.cursor]);
}

// 札・案内・カードの名前のプレビューを いまの状態に合わせる
function renderNaming() {
  if (!naming.active) return;
  if (naming.mode === "look") { renderLooks(); return; }
  if (naming.mode === "ask") { renderAsk(); return; }
  const locked = namingLocked();
  stage.dataset.nameStep = locked ? "wait" : naming.armed ? "armed" : "pick";
  el("name-list").querySelectorAll("li").forEach((li, i) => {
    li.classList.toggle("cursor", i === naming.cursor);
    li.classList.toggle("armed", i === naming.cursor && naming.armed);
  });
  // 案内の帯(段ごとの色は テーマの CSS が data-name-step で決める)
  setPadText(el("name-help"), locked ? "✋ ボタンから てを はなしてね"
    : naming.armed ? "「" + state.nameChoices[naming.cursor] + "」で いい? もういちど ● で けってい!"
    : "◀ ▶ で えらんで ● を おしてね");
  // カードの名前の欄に カーソルの名前を うすく出す
  const card = el("card-name");
  card.textContent = state.nameChoices[naming.cursor] || "???";
  card.classList.add("preview");
  if (state.scene === "s4") renderControls();
}

function openNaming(mode = "name") {
  naming.active = true;
  naming.mode = mode;
  naming.done = false;
  naming.ready = false;
  naming.hold = false;
  naming.cursor = 0;
  naming.armed = false;
  naming.openedAt = Date.now();
  // naming:名前の板(カードを縮める)/ looking:すがたの板(カードを隠す)/ asking:たずねる(カードは そのまま)
  stage.classList.toggle("naming", mode === "name");
  stage.classList.toggle("looking", mode === "look");
  stage.classList.toggle("asking", mode === "ask");
  sound("tick");
  renderNaming();
  scheduleNamingUnlock();
}

function closeNaming() {
  naming.active = false;
  naming.armed = false;
  naming.done = false;
  naming.mode = "name";
  clearTimeout(namingTimer);
  stage.classList.remove("naming", "looking", "asking");
  delete stage.dataset.nameStep;
  el("card-name").classList.remove("preview");
}

// 誕生のあと:なまええらびをして、決まったら終わる。候補が1つ以下なら すぐ決める。
// afterLook:たずねる段・すがたえらびの すぐあと(誕生の待ちは もう済んでいるので 待たずに 名前へ切りかえる)
async function runNaming(monster, { afterLook = false } = {}) {
  if (state.chosenName) { if (naming.active) closeNaming(); return; }
  if (!state.nameChoices.length) setNameChoices(nameChoicesFromMonster(monster));
  if (state.nameChoices.length <= 1) {
    chooseName(state.nameChoices[0] || (monster && monster.monster_name) || "なぞのモンスター");
    return;
  }
  const run = fusionRun;
  if (!afterLook) await new Promise((r) => setTimeout(r, NAME_OPEN_DELAY_MS));
  if (run !== fusionRun || state.chosenName || state.scene !== "s4") return;
  const done = waitForName();
  openNaming();
  await done;
}

// ----------------------------------------------------------------------
// ほかの すがた(2026年12月7日。依頼者と決めた)。サーバーは 1枚目と同時に 絵の候補を作る(.env の IMAGE_CANDIDATES。既定 2)。
// 誕生は 1枚目のまま・ふつうの大きさ。そのあと なまええらびの前に「この すがたで いい?」とたずねる(mode ask):
//   中「これにする」→ なまええらび / 右「ほかの すがた」→ すがたえらび(mode look)。押すまで 待つ
//   (2026年12月15日。依頼者と決めた。それまでは 押さなければ 20秒で「これにする」)。
//   ※ はじめは 誕生のすぐあとに 3枚を並べていたが、本番で試した依頼者に「カードが小さい・いつも全部見えてしまう」と言われ、
//     子供が ほかにしたいときだけ見せる形にした(同じ日)
// すがたえらび:カードを隠し、1枚目と候補を大きく並べて ←→ で見くらべ、● 2回で決める(守りは なまええらびと同じ)。
// 候補は 生成時間に差があり あとから届くので、まだの枠は「かいているよ…」で待つ。開いてから LOOK_WAIT_MS たっても届かない枠・
// 失敗した枠は 消す(1枚目しか残らなければ 1枚目のまま なまええらびへ)。押すまで 待つ(2026年12月15日に 40秒の自動決定を外した)。
// 候補が全部 失敗と分かっていれば「ほかの すがた」は出さない。
// 選んだ絵は POST /api/choose-image で monster.png になる(カード・バトル・印刷も その絵。見本では 送らない)
// ----------------------------------------------------------------------
const LOOK_WAIT_MS = 20000;        // すがたえらびを開いてから、まだの候補を この時間まで待つ
const LOOK_OPEN_LOCK_MS = 400;     // すがたえらびを開いた直後は 押せない(右ボタンの押しっぱなしで 動かないように)
const LOOK_DONE_MS = 900;          // 決めてから なまええらびへ 切りかえるまで(選んだ絵が はじけるのを見せる)
// looks[i] = { index(0 = 1枚目), url, status: "wait" | "ready" | "failed" }
state.looks = [];
state.chosenLook = null;
let lookWaiter = null;
let lookWaitTimer = null;

function lookReady(look) { return !!look && look.status === "ready"; }
function visibleLooks() { return state.looks.filter((l) => l && l.status !== "failed"); }
function hasOtherLooks() { return visibleLooks().length > 1; }

// 候補の絵を 先に読みこんでから「描けた」にする(枠に すぐ出せるように)
function setLook(index, url, status) {
  const look = state.looks[index] || (state.looks[index] = { index, url, status: "wait" });
  if (url) look.url = url;
  if (status === "failed") { look.status = "failed"; afterLooksChanged(); return; }
  if (status !== "ready" || look.status === "ready") return;
  const img = new Image();
  img.onload = () => { if (state.looks[index] === look && look.status !== "failed") { look.status = "ready"; afterLooksChanged(); } };
  img.onerror = () => { if (state.looks[index] === look) { look.status = "failed"; afterLooksChanged(); } };
  img.src = look.url;
}

// サーバーからの知らせ(候補が 描けた / 描けなかった)。誕生の前に届いても 覚えておく
function onCandidate(msg) {
  if (!msg.photo_id || msg.photo_id !== state.photoId) return;
  setLook(msg.index, msg.image_url, msg.ok ? "ready" : "failed");
}

function afterLooksChanged() {
  if (!naming.active) return;
  if (naming.mode === "ask") {
    if (!hasOtherLooks()) keepFirstLook();   // 候補が全部 描けなかった:たずねずに 1枚目のまま
    else renderNaming();
    return;
  }
  if (naming.mode !== "look" || naming.done) return;
  if (!hasOtherLooks()) {   // 1枚目だけに なった:1枚目のまま なまええらびへ
    toast("ほかの すがたは かけなかったよ");
    finishLook(state.looks[0]);
    return;
  }
  naming.cursor = Math.min(naming.cursor, visibleLooks().length - 1);
  renderNaming();
}

// 1枚目の結果から 並びを用意する(先に届いた候補は そのまま)
function prepareLooks(data) {
  const count = Number(data.candidates) || 0;
  const urls = data.candidate_urls || [];
  state.looks[0] = { index: 0, url: urls[0] || data.monster_url, status: "ready" };
  for (let i = 1; i <= count; i += 1) {
    if (!state.looks[i]) state.looks[i] = { index: i, url: urls[i] || "", status: "wait" };
  }
  state.looks.length = count + 1;
  return count;
}

// たずねる段:画面の札2枚(#ask-choices。0 = これにする・1 = ほかの すがたを みる)を ←→ で えらび、● 1回で決める。
// はじめの カーソルは「これにする」なので、そのまま ● 1回で 1枚目に決まる。
// 2026年12月7日:はじめは 中ボタン =「これにする」・右ボタン =「ほかのにする」と ボタンごとに答えを割りつけていたが、
// 「見づらい(左右対称でない)」と言われ、ほかのゲームの「はい / いいえ」(画面の選択肢を カーソルで選ぶ)・
// このゲームの パック選び・なまええらびと同じ形にした(依頼者が選んだ)
function askButtons() {
  const locked = namingLocked();
  return {
    left: { label: "◀", action: () => moveAskCursor(0), disabled: locked || naming.cursor <= 0 },
    center: { label: "けってい", action: pressAskCenter, disabled: locked },
    right: { label: "▶", action: () => moveAskCursor(1), disabled: locked || naming.cursor >= 1 },
  };
}

function moveAskCursor(index) {
  if (naming.cursor === index) return;
  naming.cursor = index;
  sound("tick");
  renderNaming();
}

function pressAskCenter() {
  if (naming.cursor === 1 && hasOtherLooks()) openLookPicker();
  else keepFirstLook();
}

function renderAsk() {
  const locked = namingLocked();
  stage.dataset.nameStep = locked ? "wait" : "pick";
  const box = el("ask-choices");
  if (box) {
    box.querySelectorAll(".ask-choice").forEach((c) => {
      const i = Number(c.dataset.i);
      c.classList.toggle("cursor", i === naming.cursor);
      const hint = c.querySelector(".ask-hint");
      if (hint) setPadText(hint, locked ? "✋ てを はなしてね" : i === 0 ? "● で けってい" : "● で みる");
    });
  }
  if (state.scene === "s4") renderControls();
}

function renderLooks() {
  const locked = namingLocked();
  const looks = visibleLooks();
  const cur = looks[naming.cursor];
  stage.dataset.nameStep = naming.done ? "done" : locked ? "wait" : naming.armed ? "armed" : "pick";
  const ul = el("look-list");
  if (ul) {
    // 枠の数が変わったときだけ 作り直す(毎回作ると 絵が ちらつく)
    if (ul.children.length !== looks.length || [...ul.children].some((li, i) => li.dataset.index !== String(looks[i].index))) {
      ul.innerHTML = "";
      looks.forEach((look) => {
        const li = document.createElement("li");
        li.dataset.index = look.index;
        const img = document.createElement("img");
        img.alt = "";
        img.draggable = false;
        const wait = document.createElement("span");
        wait.className = "look-wait";
        wait.textContent = "かいているよ…";
        li.append(img, wait);
        if (look.index === 0) {
          const tag = document.createElement("span");
          tag.className = "look-tag";
          tag.textContent = "いまの すがた";
          li.appendChild(tag);
        }
        ul.appendChild(li);
      });
    }
    [...ul.children].forEach((li, i) => {
      const look = looks[i];
      const img = li.querySelector("img");
      if (lookReady(look) && img.getAttribute("src") !== look.url) img.src = look.url;
      li.classList.toggle("pending", !lookReady(look));
      li.classList.toggle("cursor", i === naming.cursor);
      li.classList.toggle("armed", i === naming.cursor && naming.armed);
      li.classList.toggle("chosen", naming.done && look.index === state.chosenLook);
    });
  }
  setPadText(el("name-help"), naming.done ? "この すがたに けってい!"
    : locked ? "✋ ボタンから てを はなしてね"
    : !lookReady(cur) ? "まだ かいているよ… ◀ ▶ で ほかを みてね"
    : naming.armed ? "この すがたで いい? もういちど ● で けってい!"
    : "◀ ▶ で えらんで ● を おしてね");
  if (state.scene === "s4") renderControls();
}

// 誕生のあと:たずねる段(→ すがたえらび)。候補を作っていない(見本・IMAGE_CANDIDATES=0)・全部 描けなかったときは 何もしない。
// 終わったら true(なまええらびを 待たずに出す)
async function runLooks(data) {
  const count = prepareLooks(data);
  if (!count || state.chosenLook !== null) return false;
  const run = fusionRun;
  await new Promise((r) => setTimeout(r, NAME_OPEN_DELAY_MS));
  if (run !== fusionRun || state.scene !== "s4" || state.chosenLook !== null) return false;
  if (!hasOtherLooks()) return false;
  const done = new Promise((resolve) => { lookWaiter = resolve; });
  openNaming("ask");
  await done;
  return run === fusionRun;
}

// 右「ほかの すがた」:すがたえらびを開く(カードを隠し、1枚目と候補を大きく並べる)
function openLookPicker() {
  if (!naming.active || naming.mode !== "ask") return;
  naming.mode = "look";
  naming.cursor = 0;
  naming.armed = false;
  naming.ready = true;   // ←→ は 続けて押せる(● の1回目は NAME_ARM_GAP_MS あければ よい)
  naming.openedAt = Date.now() - NAME_ENTRY_MS + LOOK_OPEN_LOCK_MS;
  stage.classList.remove("asking");
  stage.classList.add("looking");
  clearTimeout(lookWaitTimer);
  lookWaitTimer = setTimeout(() => {
    state.looks.forEach((l) => { if (l && l.status === "wait") l.status = "failed"; });
    afterLooksChanged();
  }, LOOK_WAIT_MS);
  renderNaming();
  scheduleNamingUnlock();
}

// 中「これにする」(たずねる段)・候補が全部 描けなかった:1枚目のまま なまええらびへ
function keepFirstLook() {
  if (!naming.active || naming.mode !== "ask") return;
  state.chosenLook = 0;
  finishLook(state.looks[0], { quiet: true });
}

// すがたを決めた(子供が ● 2回で)。選んだ絵を はじけさせて 少し見せてから なまええらびへ
function chooseLook(look) {
  if (!naming.active || naming.mode !== "look" || naming.done || !lookReady(look)) return;
  sound("tick", { rate: 1.5 });
  state.chosenLook = look.index;
  naming.done = true;
  naming.armed = false;
  sendChosenLook(look.index);
  renderNaming();
  setTimeout(() => finishLook(look, { quiet: true }), LOOK_DONE_MS);
}

// すがたえらび・たずねる段を終える(1枚目しか残らなかったときは 演出なしで)
function finishLook(look, { quiet = false } = {}) {
  clearTimeout(lookWaitTimer);
  const target = lookReady(look) ? look : state.looks[0];
  if (!quiet && state.chosenLook === null && target) {
    state.chosenLook = target.index;
    sendChosenLook(target.index);
  }
  // カードの絵を 選んだ絵にする(1枚目のままなら 変えない。見えている絵が ちらつかないように)
  if (target && target.index !== 0 && target.url) el("card-img").src = target.url;
  naming.done = false;
  const resolve = lookWaiter;
  lookWaiter = null;
  if (resolve) resolve();
}

// 選んだ絵をサーバーに知らせる(monster.png になる)。1枚目のままなら送らない。見本(写真の ID がない)も送らない
function sendChosenLook(index) {
  if (!index || cardId() === "demo") return;
  saveChoice("/api/choose-image", { photo_id: state.photoId, index });
}

function stopLooks() {
  clearTimeout(lookWaitTimer);
  lookWaiter = null;
  state.looks = [];
  state.chosenLook = null;
  const ul = el("look-list");
  if (ul) ul.innerHTML = "";
}

// がったい中の「雷パワーを ためる」連打(2026年11月16日。待ち時間に 退屈しないように。依頼者が選んだ)。
// がったい中の3つのボタンは ずっと「⚡ れんだ!」(名前えらびは 誕生のあと。上の「なまええらび」)。押すたびに パワー +1。
// たまり具合は #stage の --power(0〜1)・data-power-step(0〜3)・data-power-full、#power-percent(あれば「45%」)、
// 押すたびに powertap イベント(テーマが見せ方を決める)。
// できる絵・名前・バトルの数値は 変えない(テーマの誕生の演出が強くなるだけ)
// 2026年11月16日の調整:30回では 4〜6秒で満タンになり 速すぎたので 100回にし、手を止めると 少しずつ減るようにした
// (1秒に6回の連打で 約17秒。満タンになったら 減らさない)
const POWER_MAX = 100;
const POWER_DECAY_DELAY_MS = 600;   // 最後に押してから この時間たつと 減りはじめる
const POWER_DECAY_PER_SEC = 4;
const POWER_DECAY_TICK_MS = 100;
let lastPowerTap = 0;
let powerDecayTimer = null;

function powerButtons() {
  // 色あそびの あいだは 対象だけ「おして!」・ほかは 字なし(押したら ボタンの面だけ 反応する。press が 分ける)。
  // 満タンのあとは ふつうの しるし(◀ ● ▶)。押せば これまでの 連打の反応。
  // ⑤:面に 同じ記号が あるので 満タンのあとの 字は 空(次の 呼びかけで「おして!」は もどる)
  // 色連打(下の EGG_MASH):対象だけ「れんだ!」。色が 出ていない あいだ(卵を 待つ・変身・色の あいだ)は 字なし(⑤)か しるし
  const full = state.power >= POWER_MAX;
  const MARKS = { left: "◀", center: "●", right: "▶" };
  const label = (pos) => {
    if (limitBreak.active || eggCall.phase === "rush") return "れんだ!";
    if (eggCallShowing()) {
      const asked = (eggCall.phase === "ask" || eggCall.phase === "mash") && eggCall.target === pos;
      return asked ? (eggCall.phase === "mash" ? "れんだ!" : "おして!") : "";
    }
    if (full || mashActive()) return pad5Active() ? "" : MARKS[pos];
    return "⚡ れんだ!";
  };
  // 色連打の あいだの 色の外の 押下(卵を 待つ・変身の あいだ):反応だけ(パワーは 増えない)
  const tap = (pos) => ({
    label: label(pos), quiet: true,
    action: () => {
      if (eggCall.phase === "rush") rushHit(pos);
      else if (limitBreak.active || limitBreak.pending) limitHit(pos);
      else tapPower(pos, mashActive() ? 0 : undefined);
    },
  });
  return { left: tap("left"), center: tap("center"), right: tap("right") };
}

// ※ 軽くするため(2026年11月16日):--power は ゲージ(#power-meter)に書く。#stage に書くと 連打のたび・減るたびに
//   舞台ぜんたいのスタイルを計算し直して重かった。#stage の data-power-step・data-power-full と「45%」は 変わったときだけ書く
let shownPower = { ratio: null, step: null, full: null, percent: null };
let earnedCount = 0;
function showPower() {
  const ratio = state.power / POWER_MAX;
  if (ratio !== shownPower.ratio) {
    const meter = el("power-meter") || stage;
    meter.classList.toggle("has-charge", ratio > 0);
    meter.style.setProperty("--power", ratio);
    const count = Math.floor(ratio * EGG_MASH.TAPS.length);
    if (count !== earnedCount) {
      meter.classList.toggle("banking", count > earnedCount);
      meter.style.setProperty("--banked", (100 * count / EGG_MASH.TAPS.length) + "%");
      // 画面のふちの影は区画が埋まったときだけ進める。
      stage.dataset.powerSections = count;
      earnedCount = count;
    }
    shownPower.ratio = ratio;
  }
  // 段:0 〜1/3 / 1 〜2/3 / 2 〜満タン前 / 3 満タン(テーマが ゲージの色・目盛りを変える)
  const step = ratio >= 1 ? 3 : ratio >= 2 / 3 ? 2 : ratio >= 1 / 3 ? 1 : 0;
  if (step !== shownPower.step) { stage.dataset.powerStep = step; shownPower.step = step; }
  const full = ratio >= 1;
  if (full !== shownPower.full) {
    if (full) stage.dataset.powerFull = "";
    else delete stage.dataset.powerFull;
    shownPower.full = full;
  }
  const percent = Math.floor(ratio * 100);
  const percentEl = el("power-percent");
  if (percentEl && percent !== shownPower.percent) { percentEl.textContent = percent + "%"; shownPower.percent = percent; }
}

// add:増やす量(省くと これまでの +1。色連打は 1色 = ゲージの20%・色の外は 0)。
// onlyMax:区切りの ひとことは MAX だけ(色連打。1色ごとに卵が進化する)
function tapPower(pos, add, onlyMax = eggCall.mashOn) {
  lastPowerTap = Date.now();
  const previousPower = state.power;
  const wasFull = state.power >= POWER_MAX;
  state.power = Math.min(POWER_MAX, add === undefined ? Math.floor(state.power) + 1 : state.power + add);
  if (POWER_MAX - state.power < 1e-6) state.power = POWER_MAX;   // 2.5 ずつの 足し算の はしたを 満タンに
  state.powerPeak = Math.max(state.powerPeak, state.power);
  showPower();
  // 満タンになった瞬間:見出しと ボタンを 満タンのあとの形にする(1回だけ)
  if (!wasFull && state.power >= POWER_MAX && state.scene === "s3") renderControls();
  // ビリッ:たまるほど 高く。④B は 短い打音 tap(読めていなければ これまでの zap。遅れて まとめて 鳴らさない)
  if (pos) sound(eggPressOn && window.sfx && window.sfx.ready && window.sfx.ready("tap") ? "tap" : "zap",
    { rate: 0.85 + 0.5 * (state.power / POWER_MAX) });
  // 演出のための間だけを共有。入力や満タン判定は待たせない。
  const gained = state.power > previousPower;
  const releaseMs = gained && state.power === POWER_MAX && pos && !matchMedia("(prefers-reduced-motion: reduce)").matches ? 100 : 0;
  // 各色の最後は通常の上音を休み、区切り専用のSEを鳴らす。MAXは翼が開く瞬間に合わせる。
  const full = state.power === POWER_MAX;
  const colorClear = eggCall.mashOn && eggCall.mashCount === EGG_MASH.TAPS[eggCall.mashDone];
  const jingle = gained && (full || colorClear) &&
    window.sfx?.mashClear?.(full ? "max" : eggCall.mashDone + 1, releaseMs);
  if (pos && gained && !jingle && eggPressOn) window.sfx?.chargeHit?.(state.power / POWER_MAX, releaseMs);
  if (gained && colorClear && !full && !jingle) sound("press", { rate: 1 + .08 * (eggCall.mashDone + 1) });
  // peak:この回で いちばん たまった値(テーマは 区切りを こえた「はじめての1回」だけ ほめる)
  stage.dispatchEvent(new CustomEvent("powertap", { detail: { power: state.power, peak: state.powerPeak, max: POWER_MAX, pos, gained, releaseMs, onlyMax: !!onlyMax } }));
  if (!eggCall.mashOn) startPowerDecay();   // 色連打は 減らさない(がんばった分を 消さない)
}

// 手を止めると 少しずつ減る(満タンは減らない)。0 になったら タイマーを止める
function startPowerDecay() {
  if (powerDecayTimer) return;
  powerDecayTimer = setInterval(() => {
    if (state.scene !== "s3" || !state.generating || state.power <= 0) { stopPowerDecay(); return; }
    if (state.power >= POWER_MAX || Date.now() - lastPowerTap < POWER_DECAY_DELAY_MS) return;
    if (eggCallShowing()) return;   // 色あそびの 予告から 自由連打に もどるまでは 減らさない
    state.power = Math.max(0, state.power - POWER_DECAY_PER_SEC * POWER_DECAY_TICK_MS / 1000);
    showPower();
  }, POWER_DECAY_TICK_MS);
}

function stopPowerDecay() {
  clearInterval(powerDecayTimer);
  powerDecayTimer = null;
}

function resetPower() {
  resetLimit();
  window.sfx?.stopCharge?.();
  state.power = 0;
  state.powerPeak = 0;
  lastPowerTap = 0;
  stopPowerDecay();
  showPower();
}

// ----------------------------------------------------------------------
// たまごの色あそび(2026年12月13日。design/fusion-wait-01.md の ①。文化祭で 生成が長い回に 満タンのあと 退屈する子がいたため)
// たまごが 1色を おねがいする(たまごの上の 吹き出しに 色の丸 + ◀ ● ▶)→ 子供が 同じ色のボタン → たまごが すぐ 跳ねて よろこぶ。
//   free(自由連打)→ notice(予告。卵が 小さく2回 はずむ。色は まだ出さない)→ ask(返事待ち。吹き出しと 対象のボタンを 同じ瞬間に)
//   → joy(正解。すぐ よろこぶ)/ skip(時間切れ。合図だけ 静かに消す。失敗の表示・音・減点なし)→ free
// ・予約は 取り消せる setTimeout 1本だけ(毎フレームの監視は しない。遅れた回を まとめて出さない)
// ・呼びかけ専用の押下は 連打(tapPower)に 数えない。予告から free に もどるまで パワーは 減らない。加点も ペナルティも なし
// ・完了の知らせ・誕生・撮り直し・エラー・リセット・場面の移動で すぐ止める(stopEggCall。見出しは 書かない = 次の画面を 上書きしない)
// ・タイプの変身が 始まったら 中断して free(問題は 再開しない)。次は 変身が おわって 2秒以上あと
// ・見た目は テーマ(window.themeFx の callNotice・callJoy・callTilt・callEnd・callCancel・callBlockMs)。なければ 吹き出しと ボタンだけ。
//   テーマに 吹き出し(#egg-call)が なければ 何もしない(これまでどおり)
// ・?eggcall=0 で 止める(負荷の比較・切り分け用)
// ② たまごの性格と もう一度の呼びかけ(2026年12月14日。design/fusion-wait-02.md。足した表示は なし):
// ・②A しぐさ:自由連打で 手を止めて 見ている子に、卵が 無音の 小さな動き(takeEggGesture が 時間の条件を見て、テーマの 跳ねるループが 1回分を 置きかえる)
// ・②B 性格:スマホで選んだ 系統(state.mood。cool / cute / scary)で しぐさと 最後の よろこび方が 変わる(属性・数値・生成には 関係しない)
// ・②C 2色:1色に 答えられたら 次の回は 1色ずつ 続けて 2回(hop = 1色目の 小ジャンプ。着地で 2色目)。時間切れで 1色に もどる
// ・?eggpart2=0 で ② を ぜんぶ、?eggchain=0 で ②C だけ 切る(①と 比べる 開発用)。?eggcall=0 は ①② とも 止める
// ----------------------------------------------------------------------
const EGG_CALL = {
  FIRST_MS: 8000,              // がったい開始から 最初の予告まで(卵の登場・大きな演出が 済んでいなければ 待つ)
  NOTICE_MS: 400,              // 予告(卵が 2回 はずむ)
  ANSWER_MS: 5000,             // 返事を待つ いちばん長い時間
  JOY_MS: 650,                 // よろこぶ(この あいだの 押下は ボタンの面だけ 反応)
  SKIP_MS: 200,                // 時間切れで 合図を 消す
  NEXT_MS: [7000, 10000],      // free に もどってから 次の予告まで(満タン前)
  NEXT_FULL_MS: [5000, 8000],  // 同じ(満タンのあと)
  AFTER_TRANSFORM_MS: 2000,    // 変身で 中断したあと、少なくとも これだけ あける(テーマの callBlockMs も 同じ考え)
  RECENT_PRESS_MS: 600,        // 色を出す前の この時間に 押した色は、ほかに 候補があれば 出さない
  WRONG_GAP_MS: 350,           // ちがう色での 首かしげは この間隔に 1回まで
  RETRY_MS: 300,               // 予告できなかった(卵の登場中など)ときの 見直しの いちばん短い間隔
  // ② 2色の呼びかけ(2026年12月14日。design/fusion-wait-02.md の ②C)
  HOP_MS: 280,                 // 1色目の正解の 小ジャンプ(着地と 同時に 2色目を出す)
  CHAIN_MAX: 2,                // 1回に呼ぶ 色の数の 上限
  LAST_PRESS_RATE: 1.12,       // 2色の回の 最後の正解の press の 速さ(音程)
  // ② しぐさ(②A)
  GESTURE_IDLE_MS: 2500,       // 最後の操作(まだ押していなければ 自由連打に入った時)から これだけ たったら
  GESTURE_LEAD_MS: 1500,       // 次の予告まで これだけ 残っていなければ 見送る
  GESTURE_GAP_MS: 8000,        // 前の しぐさから 少なくとも これだけ あける(自由連打の 一区間に 1回まで)
};
// ④ 一打ずつ 手応えが返る ボタン・卵・打音(2026年12月14日。design/fusion-wait-04.md)。?eggpress=0 で ④の前(①〜③の スイッチとは 別)。
// 開発者メニューの「④ 押し心地」は window.monjanEggPress(on) で その場で 切りかえる
let eggPressOn = params.get("eggpress") !== "0";
function setEggPress(on) {
  eggPressOn = !!on;
  stage.classList.toggle("press4", eggPressOn);
  if (window.themeFx && window.themeFx.setPressOn) window.themeFx.setPressOn(eggPressOn);
}
window.monjanEggPress = (on) => { if (on === undefined) return eggPressOn; setEggPress(on); return eggPressOn; };
stage.classList.toggle("press4", eggPressOn);
// ⑤ ひと目で分かる 3色の ボタン(2026年12月14日。design/fusion-wait-05.md)。見た目は テーマの CSS(#stage の pad5 × がったい中)。
// ?eggpad=0 で ⑤だけ 切る(ラベル・吹き出しも ④までに もどる)。④の スイッチとは 別(?eggpress=0 でも 大きさ・記号は ⑤のまま)
const EGG_PAD_ON = params.get("eggpad") !== "0";
stage.classList.toggle("pad5", EGG_PAD_ON);
const pad5Active = () => EGG_PAD_ON && state.scene === "s3";
// ⑤の あいだの ボタンの 読み上げ名(記号・ラベルが 空でも 残す)。s3 を 離れたら 外して 字のとおりに もどす
const PAD_NAMES = { left: "左・きいろ", center: "まんなか・みどり", right: "右・あか" };
const EGG_CALL_ON = params.get("eggcall") !== "0";                       // ?eggcall=0:①②とも 止める(いちばん強い)
const EGG_PART2_ON = EGG_CALL_ON && params.get("eggpart2") !== "0";      // ?eggpart2=0:②を ぜんぶ 切る(①だけ)
const EGG_CHAIN_ON = EGG_PART2_ON && params.get("eggchain") !== "0";     // ?eggchain=0:②C(2色)だけ 切る
// 色をそろえて5段階で進化。1色目は緑、以降は前と違う色。各区間はゲージの20%。
// ?eggmash=0 で自由連打 + 色あそび、?eggcall=0 で呼びかけも止める。
const EGG_MASH = {
  TAPS: [9, 10, 11, 12, 14],
  CHANGE_MS: [500, 1200, 600, 1500],
  FIRST: "center",
  NOTICE_MS: 400,
  RUSH_MS: 4000,
  MAX_BEAT_MS: 1100,
  AWAKE_MS: 2000,
};
const MASH_TOTAL = EGG_MASH.TAPS.reduce((sum, count) => sum + count, 0);
const EGG_MASH_ON = EGG_CALL_ON && params.get("eggmash") !== "0";
const EGG_CALL_MARKS = { left: "◀", center: "●", right: "▶" };
const EGG_MOODS = ["cool", "cute", "scary"];
// phase:off / free / notice / ask / hop(2色の回の 1色目と 2色目の あいだの 小ジャンプ)/ joy / skip。
// solved:この回で 1回でも 正解したか(最初の問いの見出しを 出すのは それまで)。
// len:いまの回の 色の数・step:いま 何色目か(0 から)・nextLen:次の回の 色の数(回を 終えたときだけ 決める。中断では 変えない)。
// 時刻:lastAt は Date.now(① の 色えらび)、freeSince・lastPerf・dueAt・gestureAt は performance.now(しぐさ。同じ時計で くらべる)
// 色連打:mashOn = この回は 色連打か(がったいの はじめに 決める)・mashCount = いまの色の 回数・mashDone = おわった色の数・
const eggCall = {
  phase: "off", target: null, prev: null, solved: false, timer: null, lastPos: null, lastAt: 0, wrongAt: 0,
  len: 1, step: 0, nextLen: 1,
  freeSince: 0, lastPerf: 0, dueAt: 0, gestured: false, gestureAt: -Infinity,
  mashOn: false, mashCount: 0, mashDone: 0,
};

// 呼びかけの あいだか(予告・返事待ち・色連打・小ジャンプ・よろこぶ・見送り)
function eggCallShowing() {
  return eggCall.phase === "notice" || eggCall.phase === "ask" || eggCall.phase === "mash" || eggCall.phase === "hop" || eggCall.phase === "joy" || eggCall.phase === "skip";
}
// 色連打の とちゅうか(MAX の あとは これまでの 色あそび)
function mashActive() { return eggCall.mashOn && state.power < POWER_MAX; }
function eggCallLive() { return eggCall.phase !== "off" && state.scene === "s3" && state.generating; }

// たまごの性格(②B):スマホで選んだ 系統。未指定・知らない値・?eggpart2=0 は ""(① の ふつうの動き)
function eggMood() {
  return EGG_PART2_ON && EGG_MOODS.includes(state.mood) ? state.mood : "";
}

// テーマの 見せ方を呼ぶ(なければ 何もしない。失敗しても 進行は 止めない)。arg は そのまま 渡す
function eggCallFx(name, arg) {
  const fx = window.themeFx;
  if (!fx || typeof fx[name] !== "function") return undefined;
  try { return fx[name](arg); } catch (e) { console.error("たまごの色あそびの演出に失敗しました", e); return undefined; }
}

function eggCallAfter(ms, fn) {
  clearTimeout(eggCall.timer);
  eggCall.dueAt = performance.now() + ms;   // しぐさが「次の予告まで」を 見る(予約は この 1本だけ)
  eggCall.timer = setTimeout(() => { eggCall.timer = null; fn(); }, ms);
}

// 自由連打に 入った(しぐさの 余白と 一区間の 数えを 取り直す)
function enterEggFree() {
  eggCall.phase = "free";
  eggCall.target = null;
  eggCall.freeSince = performance.now();
  eggCall.gestured = false;
}

// しぐさ(②A)を してよいか。よければ 系統を返して「した」と 記録する(テーマの 跳ねるループが 次のジャンプの前に 1回だけ 聞く)。
// 卵の側の 事情(登場・変身・節目の文字・ヒビの 強い ゆれ)は テーマが 先に 見る。だめなら ""(ふつうの ジャンプ)
function takeEggGesture() {
  const mood = eggMood();
  // 色連打の MAX の あとは 呼びかけが ないので、予約が なくても よい(一区間に 1回では なく GESTURE_GAP_MS ごと)
  const afterMax = eggCall.mashOn && !mashActive();
  if (!mood || !eggCallLive() || eggCall.phase !== "free") return "";
  if (!afterMax && (eggCall.gestured || !eggCall.timer)) return "";
  const now = performance.now();
  if (now - Math.max(eggCall.freeSince, eggCall.lastPerf) < EGG_CALL.GESTURE_IDLE_MS) return "";
  if (!afterMax && eggCall.dueAt - now < EGG_CALL.GESTURE_LEAD_MS) return "";   // 呼びかけを 遅らせない
  if (now - eggCall.gestureAt < EGG_CALL.GESTURE_GAP_MS) return "";
  eggCall.gestured = true;
  eggCall.gestureAt = now;
  return mood;
}
window.eggCallTakeGesture = takeEggGesture;

// がったいの はじめ(beginFusion)。再プレイでは 最初の問いの見出しも 1色からも もどる
function startEggCall() {
  stopEggCall();
  eggCall.prev = null;
  eggCall.solved = false;
  eggCall.lastPos = null;
  eggCall.lastAt = 0;
  eggCall.lastPerf = 0;
  eggCall.nextLen = 1;
  eggCall.gestureAt = -Infinity;
  eggCall.mashCount = 0;
  eggCall.mashDone = 0;
  cancelFinish();
  if (!EGG_CALL_ON || !el("egg-call")) return;
  eggCall.mashOn = EGG_MASH_ON;
  enterEggFree();
  // 色連打は 卵が 出おわったら すぐ 1色目(tryEggNotice が 卵を 待つ)。それまでの 見出し・ボタンも 色連打の形に
  if (eggCall.mashOn) {
    evolution.hits = evolution.used = evolution.awakeAt = 0;
    evolution.element = "";
    // 先読みから孵化まで同じ系統を使う。未指定の見本は従来の絵。
    stage.dataset.eggMood = eggMood() || "cool";
    showEvolution(1);
    if (state.scene === "s3" && state.generating) renderControls();
    tryEggNotice();
  }
  else eggCallAfter(EGG_CALL.FIRST_MS, tryEggNotice);
}

// 予告を はじめられるなら はじめる。卵が まだ・登場中・変身中・節目の文字の表示中なら 見直しを 1本だけ 予約する
function tryEggNotice() {
  if (!eggCallLive() || eggCall.phase !== "free") return;
  if (Number(stage.dataset.level || 0) < 2) { eggCallAfter(EGG_CALL.RETRY_MS * 2, tryEggNotice); return; }
  const mash = mashActive();
  const block = Number(eggCallFx("callBlockMs", { mash })) || 0;
  if (block > 0) {
    eggCallAfter(Math.max(EGG_CALL.RETRY_MS, Number.isFinite(block) ? block : 1000), tryEggNotice);
    return;
  }
  eggCall.phase = "notice";
  eggCall.len = mash ? 1 : eggCall.nextLen;   // 前の回の 結果で 決まった 色の数(合体の はじめ・時間切れの あとは 1)
  eggCall.step = 0;
  eggCallFx("callNotice", { direct: false });
  renderEggCall();
  eggCallAfter(mash ? EGG_MASH.NOTICE_MS : EGG_CALL.NOTICE_MS, startEggAsk);
}

// 返事待ち:色を決めて、吹き出しと 対象のボタンを 同じ瞬間に出す(予告のあと・2色の回の 小ジャンプの 着地から)
function startEggAsk() {
  if (!eggCallLive() || (eggCall.phase !== "notice" && eggCall.phase !== "hop")) return;
  // 色連打の1色目は緑。時間切れはなし。
  if (mashActive() && eggCall.mashDone === 0) {
    eggCall.target = EGG_MASH.FIRST;
    eggCall.mashCount = 0;
    eggCall.prev = eggCall.target;
    startMashColor();
    return;
  }
  // 前回と 同じ色は 続けない。直前に押していた色も、ほかに 候補が残れば 出さない(押しっぱなし・連打の 持ちこしで 当たらないように)
  let picks = ["left", "center", "right"].filter((p) => p !== eggCall.prev);
  if (eggCall.lastPos && Date.now() - eggCall.lastAt <= EGG_CALL.RECENT_PRESS_MS) {
    const fewer = picks.filter((p) => p !== eggCall.lastPos);
    if (fewer.length) picks = fewer;
  }
  eggCall.target = picks[Math.floor(Math.random() * picks.length)];
  eggCall.prev = eggCall.target;
  if (mashActive()) {
    eggCall.mashCount = 0;
    startMashColor();
    return;
  }
  eggCall.phase = "ask";
  renderEggCall();
  eggCallAfter(EGG_CALL.ANSWER_MS, () => endEggAsk(false));
}

// 返事待ちを おえる(ok:正解 / 時間切れ)。正解は 押した処理の中で すぐ 音と 変形を はじめる
// 2色の回(②C):1色目の正解は 小ジャンプ → 着地と 同時に 2色目。最後の正解で 系統ごとに よろこぶ。
// 回の 成功は 最後の色で 決まる(次は 2色。上限 CHAIN_MAX)・時間切れは 次を 1色に(1色目の 反応は 取り消さない)
function endEggAsk(ok) {
  if (eggCall.phase !== "ask") return;
  if (ok) eggCall.solved = true;
  if (ok && eggCall.step < eggCall.len - 1) {
    eggCall.phase = "hop";   // ここで 受付を閉じる(小ジャンプ中の 押下は 面だけ・予約しない)
    eggCall.step += 1;
    sound("press");
    eggCallFx("callHop", { ms: EGG_CALL.HOP_MS });
    renderEggCall();
    eggCallAfter(EGG_CALL.HOP_MS, startEggAsk);   // 着地と 同時に 次の色を出し 受付も はじめる(追加の 入力禁止は なし)
    return;
  }
  eggCall.phase = ok ? "joy" : "skip";   // ここで 受付を閉じる(同時押し・連打でも 成功は 1回だけ)
  if (ok) {
    eggCall.nextLen = EGG_CHAIN_ON ? Math.min(EGG_CALL.CHAIN_MAX, eggCall.len + 1) : 1;
    sound("press", eggCall.len > 1 ? { rate: EGG_CALL.LAST_PRESS_RATE } : undefined);
    eggCallFx("callJoy", { mood: eggMood() });   // 1色の回も 2色の回も 同じ よろこび方(2色の回は 音程で ちがいを出す)
  } else {
    eggCall.nextLen = 1;
  }
  renderEggCall();
  eggCallAfter(ok ? EGG_CALL.JOY_MS : EGG_CALL.SKIP_MS, backToFreePlay);
}

function backToFreePlay() {
  if (!eggCallLive()) return;
  enterEggFree();
  lastPowerTap = Date.now();   // 減りはじめるまでの 猶予(POWER_DECAY_DELAY_MS)を 取り直す
  eggCallFx("callEnd");
  renderEggCall();
  const [a, b] = state.power >= POWER_MAX ? EGG_CALL.NEXT_FULL_MS : EGG_CALL.NEXT_MS;
  eggCallAfter(a + Math.random() * (b - a), tryEggNotice);
}

// ----- 色連打(上の EGG_MASH)-----
// 色を 出す:吹き出しと 対象の ボタンを 同じ瞬間に(返事の 時間切れは なし。予約も しない)
function startMashColor() {
  clearTimeout(eggCall.timer);
  eggCall.timer = null;
  eggCall.phase = "mash";
  renderEggCall();
  renderMashProgress();
}

// 生成進捗の level と卵の進化は別。演出中・属性待ちの正解も hits に残す。
// used は表示に反映済みの打数。次の区切りをまたいで一気には反映しない。
const evolution = { hits: 0, used: 0, element: "", awakeAt: 0, timer: null };

function showEvolution(level, duration = 0) {
  stage.dataset.evolution = level;
  if (level === 3) revealEggType(evolution.element);
  if (level === 5) evolution.awakeAt = performance.now();
  stage.dispatchEvent(new CustomEvent("eggevolution", { detail: { level, duration } }));
}

function mashHit(pos) {
  evolution.hits = Math.min(MASH_TOTAL, evolution.hits + 1);
  advanceMash(pos);
}

function advanceMash(pos) {
  const rush = eggCall.phase === "rush";
  if (!rush && eggCall.phase !== "mash") return;
  const index = eggCall.mashDone;
  const needed = EGG_MASH.TAPS[index];
  const add = Math.min(evolution.hits - evolution.used, needed - eggCall.mashCount);
  if (add > 0) {
    evolution.used += add;
    eggCall.mashCount += add;
    const goal = POWER_MAX * (index + eggCall.mashCount / needed) / EGG_MASH.TAPS.length;
    tapPower(pos, goal - state.power);
    renderMashProgress();
  } else if (pos) tapPower(pos, 0);

  if (eggCall.mashCount < needed || evolution.timer !== null) return;
  if (index === 1 && !evolution.element) {
    if (!stage.classList.contains("egg-waiting")) {
      stage.classList.add("egg-waiting");
      renderControls();
    }
    return;
  }
  stage.classList.remove("egg-waiting");
  if (index === EGG_MASH.TAPS.length - 1) {
    if (rush) finishAwake(true);
    else endMashColor();
    return;
  }
  const duration = Math.min(EGG_MASH.CHANGE_MS[index], rush ? 470 : Infinity);
  stage.dispatchEvent(new CustomEvent("eggchanging", { detail: { level: index + 2, duration } }));
  // 光が最も強い瞬間に絵と次のボタンを切り替える。途中でスパートに入る場合も同じ順。
  const swap = Math.round(duration * .36);
  evolution.timer = setTimeout(() => {
    eggCall.mashDone++;
    eggCall.mashCount = 0;
    showEvolution(index + 2, duration - swap);
    if (eggCall.phase === "mash") {
      eggCall.solved = true;
      eggCall.phase = "notice";
      startEggAsk();
    } else renderControls();
    evolution.timer = setTimeout(() => {
      evolution.timer = null;
      advanceMash();
    }, duration - swap);
    advanceMash();
  }, swap);
}

// 限界突破は表示専用。通常のパワーと生成結果には触れず、完成したら即終了する。
const LIMIT_HITS = 20;
const limitBreak = { pending: false, active: false, level: 0, hits: 0 };

function resetLimit() {
  limitBreak.active = limitBreak.pending = false;
  limitBreak.level = limitBreak.hits = 0;
  delete stage.dataset.limit;
  stage.classList.remove("limit-playing");
  el("power-meter")?.style.removeProperty("--bonus");
  el("power-meter")?.classList.remove("limit-flow", "has-bonus");
}

function showLimitGauge(newRound = false) {
  const ratio = limitBreak.hits / LIMIT_HITS;
  const meter = el("power-meter");
  meter?.classList.toggle("has-bonus", ratio > 0);
  // 満タン直後の連打では、前の周から逆向きに波が戻らないようにする。
  meter?.classList.toggle("limit-flow", !newRound && limitBreak.hits > 0 && limitBreak.hits < LIMIT_HITS);
  meter?.style.setProperty("--bonus", ratio);
}

function startLimit() {
  if (!limitBreak.pending || finishGate || !eggCallLive()) return;
  limitBreak.pending = false;
  limitBreak.active = true;
  stage.classList.add("limit-playing");
  stage.dataset.limit = "0";
  showLimitGauge();
  renderControls();
}

function limitHit(pos) {
  if (limitBreak.pending) startLimit();
  if (!limitBreak.active || finishGate) return;
  const newRound = limitBreak.hits === LIMIT_HITS;
  if (newRound) {
    clearTimeout(eggCall.timer);
    limitBreak.hits = 0;
  }
  limitBreak.hits++;
  // 通常MAXのまま、押し心地と粒だけを共用する。
  tapPower(pos, 0, true);
  showLimitGauge(newRound);
  if (limitBreak.hits !== LIMIT_HITS) return;
  const repeat = limitBreak.level === 5;
  limitBreak.level = Math.min(5, limitBreak.level + 1);
  stage.dataset.limit = String(limitBreak.level);
  renderControls();
  const rate = [1, .96, 1, 1.05, 1.1, 1.16][limitBreak.level];
  if (window.sfx?.ready("limitBreak")) sound("limitBreak", { rate });
  else sound("tick", { rate });
  eggCallFx("limitBurst", { level: limitBreak.level, repeat });
  // 次の一打はすぐ受け付け、休んだ場合だけ満タンの余韻を残して次の周へ。
  eggCallAfter(650, () => {
    if (!limitBreak.active) return;
    limitBreak.hits = 0;
    showLimitGauge();
  });
}

// MAXの見せ場を残す。連打を続けた場合は次の一打から限界突破を数える。
function endMashColor() {
  eggCall.mashDone++;
  eggCall.solved = true;
  enterEggFree();
  eggCallFx("callEnd");
  limitBreak.pending = true;
  eggCallAfter(1350, startLimit);
  renderEggCall();
}

// いまの色の すすみ具合(吹き出しの まわりの 輪。--mash 0〜1)。吹き出しだけに 書く
function renderMashProgress() {
  const box = el("egg-call");
  if (box) box.style.setProperty("--mash", eggCall.phase === "mash" ? eggCall.mashCount / EGG_MASH.TAPS[eggCall.mashDone] : 0);
}

// 完了通知と生成結果はどちらが先でも同じ待ち時間を共有する。
let finishGate = null;
function cancelFinish() {
  if (!finishGate) return;
  clearTimeout(finishGate.timer);
  finishGate.resolve(false);
  finishGate = null;
  stage.classList.remove("last-spurt");
}

function finishPower() {
  if (finishGate) return finishGate.ready;
  clearInterval(drawTimer);
  const gate = { timer: null };
  gate.ready = new Promise(resolve => { gate.resolve = resolve; });
  finishGate = gate;
  if (!eggCall.mashOn || !state.generating) {
    finishProgress();
    return gate.ready;
  }

  if (state.power >= POWER_MAX) {
    finishAwake(false);
    return gate.ready;
  }
  // 登場中の卵に対していきなり連打を求めない。登場後に4秒を計り始める。
  clearTimeout(eggCall.timer);
  if (Number(stage.dataset.level || 0) < 2) setProgress(.3);
  setSteps("soon");
  function startRush() {
    if (gate !== finishGate) return;
    if (eggCallFx("rushBlocked")) {
      gate.timer = setTimeout(startRush, 80);
      return;
    }
    eggCallFx("callCancel");
    eggCall.phase = "rush";
    eggCall.target = null;
    gate.start = evolution.hits;
    const ratio = state.power / POWER_MAX;
    gate.tapsLeft = Math.min(MASH_TOTAL - gate.start, ratio < .4 ? 10 : ratio < .8 ? 7 : 5);
    stage.classList.add("last-spurt");
    renderEggCall();
    renderMashProgress();
    const start = performance.now();
    // 操作がなくても4秒で残りを加算。タップで先行した分はそのまま。
    function tick() {
      const fraction = Math.min(1, (performance.now() - start) / EGG_MASH.RUSH_MS);
      const auto = gate.start + Math.floor((MASH_TOTAL - gate.start) * fraction);
      evolution.hits = Math.max(evolution.hits, auto);
      advanceMash();
      if (evolution.hits < MASH_TOTAL) gate.timer = setTimeout(tick, 100);
    }
    tick();
  }
  startRush();
  return gate.ready;
}

function rushHit(pos) {
  const gate = finishGate;
  if (!gate || eggCall.phase !== "rush") return;
  if (gate.tapsLeft > 0) {
    evolution.hits += Math.ceil((MASH_TOTAL - evolution.hits) / gate.tapsLeft);
    gate.tapsLeft--;
  }
  advanceMash(pos);
}

function finishAwake(rushed) {
  clearTimeout(finishGate.timer);
  stage.classList.remove("last-spurt");
  stopEggCall();
  renderControls();
  const remaining = evolution.awakeAt + EGG_MASH.AWAKE_MS - performance.now();
  finishGate.timer = setTimeout(finishProgress, Math.max(remaining, rushed ? EGG_MASH.MAX_BEAT_MS : 0));
}

function finishProgress() {
  if (!finishGate) return;
  if (eggCall.phase !== "off") { stopEggCall(); renderControls(); }
  setProgress(1);
  finishGate.resolve(true);
}

// 呼びかけの あいだの 押下(press から)。ボタンは どれも すぐ 反応する
function pressDuringEggCall(pos) {
  if (eggCall.phase === "mash") {
    flashButton(pos, { quiet: true });
    if (pos === eggCall.target) { mashHit(pos); return; }
    const now = Date.now();
    if (now - eggCall.wrongAt < EGG_CALL.WRONG_GAP_MS) return;
    eggCall.wrongAt = now;
    eggCallFx("callTilt");   // ちがう色:首を かしげる(進まないだけ)
    return;
  }
  if (eggCall.phase === "ask" && pos === eggCall.target) {
    endEggAsk(true);
    flashButton(pos, { quiet: true });
    return;
  }
  flashButton(pos, { quiet: true });
  if (eggCall.phase !== "ask") return;   // 予告・よろこぶ・見送りの あいだは 面だけ(予約もしない)
  const now = Date.now();
  if (now - eggCall.wrongAt < EGG_CALL.WRONG_GAP_MS) return;
  eggCall.wrongAt = now;
  eggCallFx("callTilt");   // ちがう色:卵が 小さく 首を かしげる(合図は そのまま・受付時間は のばさない)
}

// タイプの変身が はじまる(setEggType から):呼びかけ中なら 静かに 中断して free へ
function interruptEggCall() {
  if (!eggCallLive() || !eggCallShowing()) return;   // しぐさ(free)は テーマの 変身が 自分で 止める
  enterEggFree();   // 途中の色・順番は すてる(次の 色の数 nextLen は 中断前に 終えた回の まま)
  lastPowerTap = Date.now();
  eggCallFx("callEnd");
  renderEggCall();
  renderMashProgress();
  eggCallAfter(EGG_CALL.AFTER_TRANSFORM_MS, tryEggNotice);
}

// すぐ止める(何度 呼んでも よい)。合図・予約・専用の動き・遅れて鳴る音を 解く。見出しは 書かない
function stopEggCall() {
  clearTimeout(evolution.timer);
  evolution.timer = null;
  stage.classList.remove("egg-waiting");
  limitBreak.active = limitBreak.pending = false;
  stage.classList.remove("limit-playing", "show-mash-guide");
  clearTimeout(eggCall.timer);
  eggCall.timer = null;
  const was = eggCall.phase;
  eggCall.phase = "off";
  eggCall.target = null;
  eggCall.mashOn = false;   // 色連打も おわり(次の がったいで startEggCall が 決め直す)
  renderEggCall();
  renderMashProgress();
  if (was !== "off") eggCallFx("callCancel");
}

// 吹き出し・操作盤・ひとことを いまの段に合わせる(段が変わるときだけ 呼ぶ。#stage には 書かない)
function renderEggCall() {
  const box = el("egg-call");
  if (!box) return;
  const asking = eggCall.phase === "ask" || eggCall.phase === "mash";
  box.classList.toggle("mash", eggCall.phase === "mash");   // 色連打は 吹き出しの まわりに すすみ具合の 輪
  if (asking) {
    const mark = box.querySelector(".pad-mark");
    mark.className = "pad-mark pad-mark--" + eggCall.target;
    mark.querySelector(".pad-mark__glyph").textContent = EGG_CALL_MARKS[eggCall.target];
    // ⑤:下の ボタンの面と 同じ 記号(要素は 作らない。href だけ 差しかえる。?eggpad=0 では CSS が 隠す)
    const use = mark.querySelector(".knob-mark use");
    if (use) use.setAttribute("href", "#knob-glyph-" + eggCall.target);
  }
  box.dataset.out = eggCall.phase === "joy" || eggCall.phase === "hop" ? "fast" : "";   // 正解は すぐ消す・時間切れは 静かに
  box.classList.toggle("show", asking);
  const deck = document.querySelector(".deck");
  if (deck) {
    if (eggCallShowing()) deck.dataset.call = eggCall.phase === "mash" ? "ask" : eggCall.phase;   // 色連打も ほかの ボタンを 弱める
    else delete deck.dataset.call;
  }
  ["left", "center", "right"].forEach((p) => el("btn-" + p).classList.toggle("call-target", asking && p === eggCall.target));
  const caption = stage.querySelector(".peek-caption");
  if (caption) caption.classList.toggle("call-hide", eggCallShowing());
  if (eggCall.phase !== "off" && state.scene === "s3" && state.generating) renderControls();
}

// ボタンの中身。null は「ボタンを出さない」、disabled は「出すが押せない」
function buttonsFor(scene) {
  if (scene === "s1") return { left: null, center: { label: "スマホで とる", action: requestCapture }, right: null };
  if (scene === "s2") return {
    left: { label: "とりなおす", action: requestCapture },
    center: { label: "がったい!", action: startFusion },
    right: null,
  };
  if (scene === "s3") {
    if (imageRetry) return retryButtons(imageRetry);
    if (state.generating) return powerButtons();
    return { left: null, center: { label: "まってね", disabled: true }, right: null };
  }
  if (naming.active) return namingButtons();
  // 誕生したが まだ名前が決まっていない(なまええらびが出るまでの短い間)・けってい した直後は 押せない
  if (namedHold) return { left: null, center: { label: "けってい!", disabled: true }, right: null };
  if (saveStatus === "error") return retryButtons(finishChoices);
  if (activeFusion || saveStatus || battleLeaving) {
    return { left: null, center: { label: "まってね", disabled: true }, right: null };
  }
  if (!state.chosenName && state.nameChoices.length > 1) return { left: null, center: { label: "まってね", disabled: true }, right: null };
  return {
    left: { label: "もう一回", action: restart },
    center: { label: "たたかう!", action: goBattle },
    right: null,
  };
}

// ----------------------------------------------------------------------
// カードの印刷(2026年11月9日の試作。カードのページは /card。static/card/・app/card.py)
// ----------------------------------------------------------------------
// いまのモンスターのカードの id。テストプレイ・見本(写真の ID がない)は demo
function cardId() {
  const id = state.photoId || "";
  return /^[0-9a-f]{32}$/.test(id) ? id : "demo";
}

// 見本(demo)のモンスターの名前(テストプレイで選んだことにした名前。なければ見本の名前)
function shownDemoName() { return state.chosenName || demoName(); }

function cardUrl(id, extra = "") {
  const name = id === "demo" ? "&name=" + encodeURIComponent(shownDemoName()) : "";
  return "/card?id=" + encodeURIComponent(id) + name + extra;
}

// カードの PDF を outputs/<フォルダ>/card.pdf に残す(見本は残さない)。終わるまで画面は待たない
function saveCardPdf(id) {
  if (id === "demo") return Promise.resolve(null);
  return fetchJson("/api/card-pdf/" + encodeURIComponent(id), { method: "POST" })
    .catch((e) => ({ ok: false, error: String(e) }));
}

// カードを、いまの画面の上に重ねて見せる(開発者メニュー用)。
// ※ 2026年11月9日:はじめは新しいタブで開いていたが、キオスクにはタブの切りかえがなく、戻れなかった。
//   閉じるのは「とじる」・外側のクリック・どのキーでも(カードの中でキーを押したときは card.js が知らせてくる)
function showCardPreview(id) {
  closeCardPreview();
  const box = document.createElement("div");
  box.id = "card-preview";
  box.className = "card-preview";
  box.innerHTML = '<iframe class="card-preview-frame" title="カード"></iframe>' +
    '<button type="button" class="card-preview-close">× とじる(どのキーでも)</button>';
  box.querySelector("iframe").src = cardUrl(id);
  box.addEventListener("click", (ev) => { if (ev.target === box) closeCardPreview(); });
  box.querySelector("button").addEventListener("click", closeCardPreview);
  document.body.appendChild(box);
}

function closeCardPreview() {
  const box = el("card-preview");
  if (!box) return false;
  box.remove();
  return true;
}

// 印刷が終わったら、見えない iframe を外す(カードのページのキラキラが、見えないまま動き続けないように)。
// 念のため少し待つ(印刷の送り出しの途中で外さないように)
const PRINT_FRAME_CLEANUP_MS = 10000;

window.addEventListener("message", (ev) => {
  if (ev.origin !== location.origin) return;
  if (ev.data === "monjan-card-close") closeCardPreview();
  else if (ev.data === "monjan-card-printed") {
    const frame = el("print-frame");
    if (frame && ev.source === frame.contentWindow) {
      setTimeout(() => { if (el("print-frame") === frame) frame.remove(); }, PRINT_FRAME_CLEANUP_MS);
    }
  }
});

// 印刷(開発者メニューの「いんさつ」。誕生の右ボタンは 2026年11月30日に外した):いまの画面のまま、見えない iframe でカードのページを開いて印刷する(ページが自分で印刷する)。
// .env の KIOSK_PRINTING=true のキオスクでは、ダイアログを出さずに既定のプリンターで刷る
function printCard() {
  const id = cardId();
  el("print-frame")?.remove();
  const frame = document.createElement("iframe");
  frame.id = "print-frame";
  frame.className = "print-frame";
  frame.setAttribute("aria-hidden", "true");
  frame.src = cardUrl(id, "&print=1");
  document.body.appendChild(frame);
  toast("いんさつ しているよ");
  saveCardPdf(id).then((res) => {
    if (res && !res.ok) console.warn("カードの PDF を作れませんでした:", res.error);
  });
}

// じゃんけんバトル(友人の担当。/battle/)へ。できたモンスターは、バトルが /api/battle-monster/<photo_id> から読む。
// テストプレイ・確認用の見本(写真の ID がない)では、見本のゴリラ × はさみで戦う(名前は選んだことにしたもの)
// カードを刷りはじめる(2026年12月3日。依頼者と決めた:「たたかう!」を押したとき・ボタンなし・遊び終わったら手渡し)。
// サーバーが 列に積んで 刷る(app/printing.py。.env の PRINT_MODE。既定 off)。ページが移っても 届くよう keepalive で、返事は待たない。
// 見本(テストプレイ)と 通しの自動プレイでは 刷らない(紙とインクの むだ遣い。自動プレイの印は dev.js と同じ sessionStorage)
function startCardPrint(id) {
  if (id === "demo") return;
  let autoplay = false;
  try { autoplay = JSON.parse(sessionStorage.getItem("monjan-autoplay") || "null")?.on === true; } catch { /* 読めなければ 刷る */ }
  if (autoplay) return;
  fetch("/api/card-print/" + encodeURIComponent(id), { method: "POST", keepalive: true })
    .catch((e) => console.warn("カードを 刷る列に積めませんでした:", e));
}

function retryButtons(retry) {
  return {
    left: { label: "はじめへ", action: restart },
    center: { label: "もういちど", action: retry },
    right: null,
  };
}

function goBattle() {
  if (battleLeaving || activeFusion || saveStatus || imageRetry) return;
  battleLeaving = true;
  renderControls();
  const id = cardId();
  startCardPrint(id);
  const url = id !== "demo"
    ? "/battle/?photo=" + id
    : "/battle/?play=demo&name=" + encodeURIComponent(shownDemoName());
  // 葉のカーテン(common/curtain.js)を閉じてから移る。読めていなければ すぐ移る
  if (window.monjanCurtain) window.monjanCurtain.leave(url);
  else location.href = url;
}

let currentButtons = buttonsFor("s1");

function renderScene(scene) {
  state.scene = scene;
  stage.dataset.scene = scene;
  if (scene !== "s3") { cancelFinish(); stopEggCall(); resetLimit(); }
  // 手動・本番とも、お手本を出す回は卵の登場まで合体曲を待つ。見本の直接表示はすぐ鳴らす。
  fusionBgm(scene === "s3" && !(state.generating && useMashGuide()));

  // 段階のランプ
  const index = SCENES.indexOf(scene);
  document.querySelectorAll(".lamps li").forEach((li) => {
    const i = SCENES.indexOf(li.dataset.step);
    li.classList.toggle("done", i < index);
    li.classList.toggle("now", i === index);
  });

  renderControls();
}

// 会場の3つのボタン(左から 黄・緑・赤。2026年12月11日。依頼者と決めた)の しるし:
// 文の中の ◀ ● ▶ を「その色の丸 + 白い矢印」で描く(まんなかは 緑の丸だけ)。字は ◀ ● ▶ のまま 中に残す。
// 見た目は common.css の .pad-mark(バトルの components/PadMark.tsx・base.css と同じ)
const PAD_MARKS = { "◀": "left", "●": "center", "▶": "right" };
function setPadText(node, text) {
  node.textContent = "";
  String(text).split(/([◀●▶])/).forEach((part) => {
    if (!part) return;
    const pos = PAD_MARKS[part];
    if (!pos) { node.appendChild(document.createTextNode(part)); return; }
    const mark = document.createElement("span");
    mark.className = "pad-mark pad-mark--" + pos;
    const glyph = document.createElement("span");
    glyph.className = "pad-mark__glyph";
    glyph.textContent = part;
    mark.appendChild(glyph);
    node.appendChild(mark);
  });
}

// 見出しと操作盤だけを、いまの場面・状態に合わせて描き直す(場面はそのまま。名前の候補が届いた・決まったときにも使う)
function renderControls() {
  const scene = state.scene;
  el("headline").textContent = headlineFor(scene);
  currentButtons = buttonsFor(scene);
  const padNamed = pad5Active();
  ["left", "center", "right"].forEach((pos) => {
    const btn = el("btn-" + pos);
    const conf = currentButtons[pos];
    btn.classList.toggle("empty", !conf);
    btn.disabled = !conf || !!conf.disabled;
    setPadText(btn.querySelector(".knob-label"), conf ? conf.label : "");
    // ⑤:読み上げ名に 位置と色を 残す(字が 空でも)。ほかの場面は 字のとおり
    if (padNamed) btn.setAttribute("aria-label", PAD_NAMES[pos] + (conf && conf.label ? " " + conf.label : ""));
    else btn.removeAttribute("aria-label");
  });
}

// 場面転換の時間(テーマの CSS 変数)。テーマの CSS は途中で変わらないので、最初に使うときに1回だけ読む
let sceneTimes = null;
function getSceneTimes() {
  if (!sceneTimes) {
    const style = getComputedStyle(stage);
    sceneTimes = {
      closeMs: parseInt(style.getPropertyValue("--scene-close-ms"), 10) || 340,
      openMs: parseInt(style.getPropertyValue("--scene-open-ms"), 10) || 140,
    };
  }
  return sceneTimes;
}

// 場面を切りかえる。ふつうは鉄のシャッターが閉じて開く。instant のときはすぐ切りかえる(誕生の演出など)
function setScene(scene, { instant = false } = {}) {
  if (instant || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    renderScene(scene);
    return Promise.resolve();
  }
  const { closeMs, openMs } = getSceneTimes();
  return new Promise((resolve) => {
    stage.classList.add("shut");
    setTimeout(() => {
      renderScene(scene);
      setTimeout(() => {
        stage.classList.remove("shut");
        resolve();
      }, openMs);
    }, closeMs);
  });
}

// ----------------------------------------------------------------------
// ボタン(クリックとキーボードの両方)
// ----------------------------------------------------------------------
// ボタンを押した見た目と音(テストプレイで「押したことにする」ときも使う)
// quiet:押した音(press)を鳴らさない(連打のボタン。かわりに それぞれの音を鳴らす)
// ④(design/fusion-wait-04.md):がったい中は テーマの knobPress が 押した面だけを 沈めて はね返す(.pressed と 160ms の タイマーは 使わない)。
//   ほかの場面・?eggpress=0・テーマに knobPress が ないときは これまでどおり
function flashButton(pos, { quiet = false } = {}) {
  if (eggPressOn && state.scene === "s3" && state.generating && window.themeFx && window.themeFx.knobPress && window.themeFx.knobPress(pos)) {
    if (!quiet) sound("press");
    return;
  }
  const btn = el("btn-" + pos);
  btn.classList.add("pressed");
  setTimeout(() => btn.classList.remove("pressed"), 160);
  if (!quiet) sound("press");
}

function press(pos) {
  // 押せないボタンも「押した」と数える(連打しつづけているあいだは なまええらびを受け付けない)。
  // 受け付けるかどうかは、この1回の前に押した時刻で決める
  const prev = lastPress;
  const now = Date.now();
  lastPress = now;
  if (namedHold) {   // けってい した直後:手を止めるまで のばす
    scheduleNamedRelease();
    return;
  }
  if (naming.active) {
    if (!namingAccepts(pos, prev, now)) {
      if (naming.ready && now - naming.openedAt >= NAME_ENTRY_MS) return;   // 1回 受け付けたあとの 速い連打:何もしない(守りも のばさない)
      naming.hold = true;   // 「てを はなしてね」を 守りが明けるまで出す
      renderNaming();
      scheduleNamingUnlock();
      return;
    }
    naming.ready = true;
    naming.hold = false;
    renderControls();   // 守りが明けた直後(描き直す前)に押されても 効くように
  }
  // がったい中の たまごの色あそび:押した色と時刻を控え(次の色えらび)、呼びかけの あいだは 専用の扱い(連打に 数えない)
  if (state.scene === "s3" && state.generating && eggCall.phase !== "off") {
    eggCall.lastPos = pos;
    eggCall.lastAt = now;
    eggCall.lastPerf = performance.now();   // しぐさの「最後の操作から」
    if (eggCallShowing()) { pressDuringEggCall(pos); return; }
  }
  const btn = el("btn-" + pos);
  const conf = currentButtons[pos];
  if (!conf || conf.disabled || btn.disabled) return;
  flashButton(pos, { quiet: !!conf.quiet });
  conf.action();
}

["left", "center", "right"].forEach((pos) => {
  el("btn-" + pos).addEventListener("click", () => press(pos));
});

// キオスクで 右クリック・長押しのメニュー(画像検索など)・ドラッグ・文字の選択を 始めさせない(CSS の common.css と2重に)。
// 入力欄と 開発者メニューの中は ふつうのまま(バトル側は battle/src/main.tsx に同じもの)
["contextmenu", "dragstart", "selectstart"].forEach((type) => {
  document.addEventListener(type, (ev) => {
    // selectstart は 文字(テキストノード)が対象になることがあるので、そのときは 親の要素で見る
    const t = ev.target && ev.target.nodeType === Node.TEXT_NODE ? ev.target.parentElement : ev.target;
    if (t && t.closest && t.closest("input, textarea, select, [contenteditable='true'], .mdm")) return;
    ev.preventDefault();
  });
});

document.addEventListener("keydown", (ev) => {
  // 開発者メニューの入力欄に文字を打っているときは、ボタンの操作にしない
  const tag = (ev.target.tagName || "").toLowerCase();
  if (tag === "input" || tag === "select" || tag === "textarea") return;
  if (ev.repeat) return;
  // カードを重ねて見せているあいだは、どのキーでも閉じるだけにする(うしろの画面は動かさない)
  if (el("card-preview")) {
    ev.preventDefault();
    closeCardPreview();
    return;
  }
  // 開発者メニュー(共通パネル common/dev-menu/shell.js)は D キーと、開いているあいだの キーを 先に受けて ここへ渡さない。
  // 念のため、パネルの中から来たキーは ボタンの操作にしない
  if (ev.target.closest && ev.target.closest(".mdm, .mdm-preview")) return;

  if (ev.key === "ArrowLeft") press("left");
  else if (ev.key === "ArrowRight") press("right");
  else if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); press("center"); }
});

// ----------------------------------------------------------------------
// 短いお知らせ
// ----------------------------------------------------------------------
let toastTimer = null;
function toast(text, seconds = 2.5) {
  const t = el("toast");
  t.textContent = text;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), seconds * 1000);
}

// ----------------------------------------------------------------------
// s1 → s2:撮影の合図と、写真の受け取り
// ----------------------------------------------------------------------
// 手動テストプレイ(dev.js)のあいだは、撮影の合図・「がったい!」を 見本の流れに差しかえる(API・スマホを使わない)。
// dev.js が関数を入れる。true を返したら 本番の処理はしない
let manualPlayHooks = null;   // { capture: () => boolean, fusion: () => boolean }

async function requestCapture() {
  if (manualPlayHooks && manualPlayHooks.capture()) return;
  try {
    const data = await fetchJson("/api/capture-request", { method: "POST" });
    if (data.ok) {
      toast("スマホを みてね!");
      if (state.scene !== "s1") setScene("s1");
    } else {
      toast("スマホが つながっていないよ");
      showDevError(data.error || "合図を送れませんでした");
    }
  } catch (e) {
    toast("つうしんに しっぱいしたよ");
    showDevError("通信に失敗しました: " + e.message);
  }
}

function onPhotoReceived(msg) {
  if (state.generating || activeFusion || imageRetry || saveStatus || battleLeaving) return;
  clearTimeout(endTimer);         // 撮り直し・失敗のあとに s1 へ戻る予定があれば取り消す(届いた写真を消さないように)
  state.photoId = msg.photo_id;
  state.animal = msg.animal || "";
  state.mood = msg.mood || "";   // 英字のまま(表示の mood_label・動物から 推しはからない。前の子の値を 残さない)
  el("photo").src = msg.photo_url + "?t=" + Date.now();
  showAnimalIcon(state.animal);
  // スマホで選んだ系統(2026年12月12日。app/moods.py)を 動物の名前の前に「かわいい ウサギ」
  el("animal-name").textContent = [msg.mood_label, state.animal].filter(Boolean).join(" ") || "どうぶつ";
  stage.classList.add("has-photo", "has-animal");
  setScene("s2");
}

// ----------------------------------------------------------------------
// s2 → s3 → s4:がったい と たんじょう
// ----------------------------------------------------------------------
async function startFusion() {
  if (manualPlayHooks && manualPlayHooks.fusion()) return;
  if (!state.photoId || state.generating || activeFusion) return;
  const run = fusionRun;
  const photoId = state.photoId;
  await beginFusion();
  if (run !== fusionRun) return;
  const job = { photoId, preview: null, waitingNames: false, received: false };
  activeFusion = job;

  try {
    const data = await postForm("/api/generate", { photo_id: photoId }).then((r) => r.json());
    if (run !== fusionRun) return;
    job.received = true;
    job.waitingNames = false;
    showDevResult(data);
    if (!data.ok) {
      failFusion((data.step ? "【" + data.step + "】で失敗\n" : "") + (data.error || "生成に失敗しました"));
    } else if (data.needs_retake) {
      endWithMessage("もういちど とってね", data.retake_reason || "");
    } else {
      // 名前の候補が WebSocket で届かなかったとき(つなぎ直しの最中など)は、結果の候補を使う
      if (!state.nameChoices.length) setNameChoices(nameChoicesFromMonster(data.monster));
      // 誕生 → なまええらび(名前は 誕生のあとに 落ち着いて選ぶ。2026年11月27日)
      // 先に誕生したら同じ絵を使い続け、確定した説明だけを更新する。
      if (job.preview) fillCard(data, false);
      const shown = job.preview && await job.preview;
      if (run !== fusionRun) return;
      if (!shown) await birth(data);
      if (run !== fusionRun) return;
      // 誕生 → ほかの すがた(絵の候補があるとき。2026年12月7日)→ なまええらび
      const looked = await runLooks(data);
      if (run !== fusionRun) return;
      await runNaming(data.monster, { afterLook: looked });
      if (run !== fusionRun) return;   // 待っているあいだに「はじめに もどす」などで取り消された
      activeFusion = null;
      await finishChoices();
    }
  } catch (e) {
    if (run === fusionRun) failFusion("通信に失敗しました: " + e.message);
  }
}

// 生成の失敗:開発者メニューに理由を出し、画面には「うまく できなかったよ…」
function failFusion(devMessage) {
  showDevError(devMessage);
  endWithMessage("うまく できなかったよ…", "もういちど とってね");
}

// がったい中(s3)にして、ローディングを始める(本番とテストプレイで共通)
const MASH_GUIDE_MS = 5000;
let guideUntil = 0;
function useMashGuide() {
  return EGG_MASH_ON && !!el("egg-call") && !!stage.querySelector(".mash-guide");
}

// 導入で渡された固定素材を、生成待ちの間だけ2本ずつ読む。読めなければ対戦側で取得する。
async function warmBattle(run) {
  let paths;
  try { paths = JSON.parse(sessionStorage.getItem("monjan-battle-assets")); } catch { return; }
  if (!Array.isArray(paths)) return;
  const files = paths.filter(path => typeof path === "string" &&
    /^\/battle\/(assets|backgrounds|monsters|audio)\/[a-zA-Z0-9_/-]+\.(png|webp|mp3|wav)$/.test(path));
  async function worker() {
    while (run === fusionRun && state.generating && files.length) {
      try {
        const res = await fetch(files.shift(), { priority: "low" });
        if (res.ok) await res.arrayBuffer();
      } catch { /* 通信が切れても対戦を止めない */ }
    }
  }
  await Promise.all([worker(), worker()]);
}

async function beginFusion() {
  const run = fusionRun;
  state.generating = true;
  resetMachine();
  await setScene("s3");
  if (run !== fusionRun) return;
  void warmBattle(run);
  startTips();
  startEggCall();
  if (useMashGuide()) {
    stage.style.setProperty("--guide-time", MASH_GUIDE_MS + "ms");
    stage.classList.add("show-mash-guide");
    guideUntil = performance.now() + MASH_GUIDE_MS;
  }
  startNaming();
}

// 撮り直し・失敗:見出しで知らせて、少ししたら s1 に戻る
let endTimer = null;
function endWithMessage(headline, detail) {
  cancelRunning();
  renderScene("s3");
  // 名前の候補を消す(撮り直し・失敗のあとに なまええらびが出ないように)
  state.nameChoices = [];
  renderControls();
  fusionBgm(false);   // 撮り直し・エラーの表示のあいだは、がったい中の BGM を止める
  el("headline").textContent = headline;
  if (detail) toast(detail, 4.5);
  clearTimeout(endTimer);
  endTimer = setTimeout(restart, 5000);
}

// たんじょう:カードを用意し、画像を読みこんでから、誕生の演出で見せる
async function birth(data, preview = false) {
  const beatRun = fusionRun;
  // 変身中に読み込みが失敗しても、必ず結果を受け取る。
  fillCard(data, false);
  const loaded = loadBirthImage(data.monster_url);
  if (eggCall.mashOn && !stage.dataset.eggType) {
    // 途中通知が欠けても、結果だけで進化を最後まで進められるようにする。
    const element = data.monster?.element;
    setEggType(ELEMENT_STYLES[element] ? element : evolution.element || "無");
  }
  if (!(await finishPower()) || beatRun !== fusionRun) return;
  stopTimers();
  state.generating = false;
  if (state.scene === "s3") renderControls();   // 連打のボタンを「まってね」に戻す(誕生の演出中は ためない)
  // たまごが タイプの絵に変わるのを 見せてから 割る(タイプが 結果の直前・結果だけで 届いたとき。2026年12月2日)
  await settleEggType((data.monster || {}).element);
  let ok = await loaded;
  if (beatRun !== fusionRun) return false;
  if (preview && !ok) return false; // 保存済みURLが届いたらそちらで再試行
  if (!ok) ok = await loadBirthImage(data.monster_url);
  while (!ok && beatRun === fusionRun) {
    await new Promise((resolve) => {
      imageRetry = resolve;
      renderControls();
    });
    if (beatRun !== fusionRun) return false;
    imageRetry = null;
    renderControls();
    ok = await loadBirthImage(data.monster_url);
  }
  if (beatRun !== fusionRun) return false;
  await playBirth();
  return beatRun === fusionRun;
}

let cancelBirthLoad = null;
function loadBirthImage(url) {
  if (!url) return Promise.resolve(true);
  return new Promise((resolve) => {
    const img = el("card-img");
    const finish = (ok) => {
      if (cancelBirthLoad !== cancel) return;
      clearTimeout(timer);
      cancelBirthLoad = null;
      img.onload = img.onerror = null;
      resolve(ok);
    };
    const cancel = () => finish(false);
    cancelBirthLoad?.();
    cancelBirthLoad = cancel;
    const timer = setTimeout(cancel, 5000);
    img.onload = () => finish(img.naturalWidth > 0);
    img.onerror = cancel;
    img.src = url + (url.includes("?") ? "&" : "?") + "t=" + Date.now();
    if (img.complete) finish(img.naturalWidth > 0);
  });
}

// 選んだ瞬間から保存。確定演出中に結果を確認し、失敗した項目だけを再送する。
function saveChoice(url, fields) {
  const save = async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      const res = await postForm(url, fields, controller.signal);
      if (!res.ok || !(await res.json()).ok) throw new Error(String(res.status));
      return true;
    } catch (error) {
      if (state.photoId === fields.photo_id) showDevError("カードの保存に失敗しました: " + error.message);
      return false;
    } finally {
      clearTimeout(timer);
    }
  };
  choiceSaves.push({ save, pending: save() });
}

async function finishChoices() {
  const run = fusionRun;
  if (saveStatus === "error") {
    for (const entry of choiceSaves) entry.pending = entry.save();
  }
  saveStatus = "saving";
  renderControls();
  const saved = await Promise.all(choiceSaves.map(entry => entry.pending));
  if (run !== fusionRun) return;
  choiceSaves = choiceSaves.filter((_, i) => !saved[i]);
  saveStatus = choiceSaves.length ? "error" : "";
  renderControls();
  if (!saveStatus) void reportRevealed(state.photoId);
}

// PC で誕生の演出が終わったことをサーバーに知らせる(サーバーがスマホに revealed を送り、スマホが絵を見せる)
async function reportRevealed(photoId) {
  if (!photoId) return;
  const chosen = state.chosenLook ?? 0;
  try {
    // 絵と名前の確定を知らせる。保存された絵と選択が一致したときだけ候補が片付く。
    await postForm("/api/revealed", { photo_id: photoId, chosen_image: chosen });
  } catch (e) {
    // 送れなくても、スマホは少し待てば絵を見せる(phone.js の REVEAL_FALLBACK_SECONDS)
  }
}

const CSS_BIRTH_MS = 1800;   // themeFx のないテーマで、CSS のカードの登場が終わるまで(テーマの card-born。いちばん長いガチャが 0.95秒待って 0.8秒)

// 誕生の演出。テーマの演出(window.themeFx.birth)があればまかせ、なければすぐ s4 にする
async function playBirth() {
  const run = fusionRun;
  const fx = window.themeFx;
  if (!fx || typeof fx.birth !== "function") {
    sound("crack");
    // CSS のカードの登場(0.5秒あと)に合わせる。前奏のある誕生の音は その分 早く(0.5秒より長い前奏は すぐ鳴らす)
    const lead = window.sfx && window.sfx.birthLeadMs ? window.sfx.birthLeadMs() : 0;
    setTimeout(() => sound("fanfare"), Math.max(0, 500 - lead));
    await setScene("s4", { instant: true });
    // CSS のカードの登場が終わるまで待つ(終わってからスマホに絵を見せるため)
    return new Promise((resolve) => setTimeout(resolve, CSS_BIRTH_MS));
  }
  let shown = false;
  const showCard = () => { if (!shown && run === fusionRun) { shown = true; renderScene("s4"); } };
  try {
    await fx.birth(showCard, limitBreak.level);
  } catch (e) {
    console.error("テーマの演出に失敗しました", e);
  }
  showCard();   // テーマが呼ばなかった・失敗したときも、かならずカードは見せる
}

// タイプごとのアイコンと色(カードの右上のバッジ)。タイプと色はじゃんけんバトルの属性と同じ
const ELEMENT_STYLES = {
  "火": { icon: "🔥", cls: "el-fire" },
  "水": { icon: "💧", cls: "el-water" },
  "草": { icon: "🌿", cls: "el-nature" },
  "光": { icon: "✨", cls: "el-light" },
  "雷": { icon: "⚡", cls: "el-thunder" },
  "闇": { icon: "🌙", cls: "el-dark" },
  "風": { icon: "🌪️", cls: "el-wind" },
  "土": { icon: "🪨", cls: "el-earth" },
  "無": { icon: "⚪", cls: "el-neutral" },
};

function fillCard(data, setImage = true) {
  const m = data.monster || {};
  // 名前は 誕生のあとの なまええらびで決める。それまでは「???」(候補が1つ以下のときは runNaming が すぐ決める)
  el("card-name").textContent = state.chosenName || "???";
  const st = ELEMENT_STYLES[m.element] || { icon: "", cls: "" };
  el("card-element").className = "card-element " + st.cls;
  el("card-element").textContent = m.element ? st.icon + " " + m.element + "タイプ" : "";
  const animal = (data.settings || {}).animal || state.animal;
  el("card-recipe").textContent = animal && m.object_name ? animal + " × " + m.object_name : "";
  el("card-desc").textContent = m.description || "";
  if (setImage && data.monster_url) el("card-img").src = data.monster_url + "?t=" + Date.now();
}

// 動いているもの(撮り直しのあとの戻り・テストプレイ・ローディングのタイマー)を止める
function cancelRunning() {
  activeFusion = null;
  cancelBirthLoad?.();
  imageRetry?.();
  imageRetry = null;
  saveStatus = "";
  choiceSaves = [];
  battleLeaving = false;
  clearTimeout(endTimer);
  stopTestPlay();
  stopTimers();
  stopNameWait();
  stopLooks();
  closeNaming();
  clearNamed();
  fusionRun += 1;   // 名前を待っている「がったい!」の続き(誕生・なまええらび)を動かさない
  state.generating = false;
}

function restart() {
  cancelRunning();
  state.photoId = null;
  state.animal = "";
  resetMachine();   // 名前の候補・選んだ名前も消す
  el("photo").removeAttribute("src");
  showAnimalIcon("");
  el("animal-name").textContent = "どうぶつ";
  el("card-img").removeAttribute("src");
  stage.classList.remove("has-photo", "has-animal");
  setScene("s1");
}

// ----------------------------------------------------------------------
// がったい中(進み具合・あそびかた・なまえ)
// ----------------------------------------------------------------------
const SOON_RATIO = 0.7;
let drawTimer = null;
let tipTimer = null;

// ※ あそびかたの説明は仮の文。対戦システム(友人の担当)のルールが決まったら差しかえる
const TIPS = [
  "モンスターは 3つの ボタンで たたかうよ",
  "せいしつは 6しゅるい 🔥💧⚡🪨🗡️☁️",
  "いろんな ものを とると ちがう モンスターに なるよ",
  "うまれたら なまえを えらぶよ",
  "うまれた モンスターは カードに なるよ",
];

// 進み具合(0〜1)を画面に渡す。見せ方はテーマの CSS が決める(--progress と data-level)。
// 同じ値のときは書かない(#stage に書くと、舞台全体のスタイルを計算し直すため。目安の時間を過ぎると 0.95 のまま続く)
let shownProgress = null;
const PROGRESS_STEP = 0.02;
function setProgress(ratio) {
  const r = Math.max(0, Math.min(1, ratio));
  // 0.02 きざみに丸めて、変わったときだけ書く(2026年11月16日。軽くするため。絵を描いているあいだ 0.4秒ごとに書いていた。
  // 書くたびに うずの大きさ・玉の輪(幅と高さ)を計算し直すので、約1秒に1回に減らした。段(data-level)は 丸める前の値で決める)
  const shown = Math.round(r / PROGRESS_STEP) / Math.round(1 / PROGRESS_STEP);
  if (shown !== shownProgress) {
    stage.style.setProperty("--progress", shown);
    shownProgress = shown;
  }
  const prev = Number(stage.dataset.level || 0);
  const level = r <= 0 ? 0 : r < 0.3 ? 1 : r < 0.5 ? 2 : r < 0.7 ? 3 : r < 1 ? 4 : 5;
  if (level !== 1 && stage.classList.contains("show-mash-guide")) {
    stage.classList.remove("show-mash-guide");
    if (level >= 2 && state.generating && state.scene === "s3") fusionBgm(true);
  }
  if (stage.dataset.level !== String(level)) stage.dataset.level = level;
  if (level !== prev) stage.dispatchEvent(new CustomEvent("levelchange", { detail: { level, prev } }));
  if (state.scene === "s3" && level > prev && level < 5) sound("tick");
}

function setSteps(now) {
  const order = ["naming", "drawing", "soon"];
  const index = order.indexOf(now);
  order.forEach((name, i) => {
    const li = el("st-" + name);
    li.classList.toggle("done", i < index);
    li.classList.toggle("now", i === index);
  });
}

// がったいを始めてから 卵が出る(段2 = 進み具合 0.3)までの時間(2026年12月7日)。
// それまでは 判定が終わって drawing が届くまで 卵が出ず、判定が 12〜20秒かかった回(キャラの物)は 長く待たせた。
// 判定を待たず この時間で 卵を出す(タイプの変身は 判定が終わって drawing の element が届いてから)
const EGG_EARLY_MS = 3000;

function startNaming() {
  setSteps("naming");
  setProgress(0.12);
  const started = Date.now();
  const duration = stage.classList.contains("show-mash-guide") ? MASH_GUIDE_MS : EGG_EARLY_MS;
  clearInterval(drawTimer);
  drawTimer = setInterval(() => {
    const r = (Date.now() - started) / duration;
    if (r >= 1) { setProgress(0.3); clearInterval(drawTimer); return; }
    setProgress(0.12 + r * 0.18);
  }, 200);
}

// 決まった進み具合で止めて見せる(見本・開発者メニュー)
function showProgressAt(ratio) {
  setSteps(ratio >= SOON_RATIO ? "soon" : "drawing");
  setProgress(ratio);
}


function onProgress(msg) {
  // テストプレイの仮IDは state.photoId と異なる。本物の合体中だけ照合する。
  if (activeFusion && msg.photo_id && msg.photo_id !== activeFusion.photoId) return;
  if (state.scene !== "s3") return;
  if (msg.stage === "birth") {
    const job = activeFusion;
    if (!job || job.received || job.preview || job.photoId !== msg.photo_id || !msg.image_url) return;
    job.preview = birth({
      monster_url: msg.image_url,
      monster: { element: msg.element, object_name: msg.object_name },
    }, true).then((shown) => {
      if (shown && activeFusion === job && !job.received) {
        job.waitingNames = true;
        renderControls();
      }
      return shown;
    }).catch(() => false);
    return;
  }
  if (activeFusion?.preview) return; // 確定した名前の候補はPOSTの結果から取得
  if (msg.stage === "naming") {
    // 進み具合(卵を出すタイマー)は がったい開始の beginFusion → startNaming で もう動いているので、段の札だけ
    setSteps("naming");
  } else if (msg.stage === "drawing") {
    setSteps("drawing");
    // 詳しいプロンプトでは、名前の候補はここで届く(短いプロンプトでは届かないので、空で上書きしない)
    if (nameChoicesOf(msg).length) setNameChoices(nameChoicesOf(msg));
    if (msg.element) setEggType(msg.element);
    // 画像生成の目安の時間にあわせて、30% → 95% まで進める(目安を過ぎても 95% で止める)
    const expected = Math.max(5, msg.expected_seconds || 30);
    const started = Date.now();
    clearInterval(drawTimer);
    drawTimer = setInterval(() => {
      // 判定が早くても説明を途中で切らない。生成完了時の finishPower はそのまま優先。
      if (stage.classList.contains("show-mash-guide") && performance.now() < guideUntil) return;
      const r = (Date.now() - started) / 1000 / expected;
      setProgress(0.3 + Math.min(r, 1) * 0.65);
      if (r >= SOON_RATIO) setSteps("soon");
    }, 400);
  } else if (msg.stage === "names") {
    // 短いプロンプトでは、名前の候補は絵を作っているあいだに届く
    setNameChoices(nameChoicesOf(msg));
    // タイプも このとき届く(2026年11月27日。fusion は がったい中の卵が そのタイプの卵に変わる)
    if (msg.element) setEggType(msg.element);
  } else if (msg.stage === "partial") {
    showPartial(msg.image_url, msg.index);
  } else if (msg.stage === "done" && state.generating) {
    finishPower();
  }
}

// 画像生成の途中の絵。テーマに #partial-img があるときだけ見せる(fusion はうずの中心に透かす)。
// 見せ方はテーマの CSS が決める(#stage の data-partial = 何枚目か。1 から)。
// 読みこめたら partialchange イベントも送る(テーマが1回きりの演出を足せるように)
function showPartial(url, index) {
  const img = el("partial-img");
  if (!img) return;
  img.onload = () => {   // 読みこめてから見せる(読みこみ中に空の枠が出ないように)
    stage.dataset.partial = index;
    stage.dispatchEvent(new CustomEvent("partialchange", { detail: { index } }));
  };
  img.src = url;
}

// がったい中に分かった タイプ(火 など)。#stage に data-egg-type(fire など。ELEMENT_STYLES の el-◯◯ の英字)を付け、
// eggtypechange イベント(detail: { element, key })を送る。見せ方は テーマが決める(fusion:卵が そのタイプの卵に変わる)
// element が空なら タイプなし(無地。key は base)に戻す(開発者メニューの「無地」)
let eggTypeAt = 0;   // タイプを付けた時刻(誕生を 変身のあとまで待つため。settleEggType)
const EGG_TYPE_SHOW_MS = 1800;   // タイプを付けてから 誕生まで 最低これだけ見せる(変身 約1秒 +「火タイプの たまご!」が読める)

// 誕生の前に:たまごが出ていて、タイプが まだ付いていなければ 付けて(変身が始まる)、変身が見えるまで待つ。
// タイプは ふつう 絵ができる前の names で届くが、名前・説明が 絵より遅いと 結果の直前・結果だけで届き、変身の前に 割れていた
function settleEggType(element) {
  if (state.scene !== "s3" || Number(stage.dataset.level || 0) < 2) return Promise.resolve();
  if (!stage.dataset.eggType && element) setEggType(element);
  if (!stage.dataset.eggType || !eggTypeAt) return Promise.resolve();
  const wait = eggTypeAt + EGG_TYPE_SHOW_MS - Date.now();
  return wait > 0 ? new Promise((r) => setTimeout(r, wait)) : Promise.resolve();
}

function setEggType(element) {
  if (!element) {
    if (!stage.dataset.eggType) return;
    eggTypeAt = 0;
    delete stage.dataset.eggType;
    stage.dispatchEvent(new CustomEvent("eggtypechange", { detail: { element: "", key: "base" } }));
    return;
  }
  if (!ELEMENT_STYLES[element]) return;
  if (eggCall.mashOn && !stage.dataset.eggType) {
    if (evolution.element === element) return;
    evolution.element = element;
    const key = ELEMENT_STYLES[element].cls.replace(/^el-/, "");
    stage.dispatchEvent(new CustomEvent("eggprepare", { detail: { key } }));
    advanceMash();
    return;
  }
  revealEggType(element);
}

function revealEggType(element) {
  const st = ELEMENT_STYLES[element];
  const key = st.cls.replace(/^el-/, "");
  if (stage.dataset.eggType === key) return;
  if (!eggCall.mashOn) interruptEggCall();
  stage.dataset.eggType = key;
  eggTypeAt = Date.now();
  stage.dispatchEvent(new CustomEvent("eggtypechange", { detail: { element, key } }));
}

function clearPartial() {
  delete stage.dataset.evolution;
  delete stage.dataset.eggMood;
  delete stage.dataset.partial;
  delete stage.dataset.eggType;   // タイプも 新しい がったいで 消す
  eggTypeAt = 0;
  const img = el("partial-img");
  if (img) { img.onload = null; img.removeAttribute("src"); }
}

// 名前の候補(3つまで)を受け取り、札を作っておく(見せるのは 誕生のあとの なまええらび)
function setNameChoices(names) {
  state.nameChoices = (names || []).slice(0, NAME_MAX);
  const ul = el("name-list");
  ul.innerHTML = "";
  state.nameChoices.forEach((n) => {
    const li = document.createElement("li");
    li.textContent = n;
    li.classList.toggle("chosen", n === state.chosenName);
    ul.appendChild(li);
  });
  if (naming.active) {
    naming.cursor = Math.min(naming.cursor, Math.max(0, state.nameChoices.length - 1));
    renderNaming();
  }
}

// 生成の結果(monster)から名前の候補を作る(サーバーの session.remember_name_choices と同じ並び:採用した名前 → 合格した候補)
function nameChoicesFromMonster(monster) {
  const m = monster || {};
  const names = [m.monster_name];
  (m.name_candidates || []).forEach((c) => {
    if (c && c.ok && c.name && !names.includes(c.name)) names.push(c.name);
  });
  return names.filter(Boolean);
}

// 名前が決まった(PC のボタン・サーバーからの知らせ・開発者メニュー)
function applyChosenName(name) {
  const fromNaming = naming.active;
  state.chosenName = name;
  closeNaming();
  setNameChoices(state.nameChoices.length ? state.nameChoices : [name]);
  const card = el("card-name");
  card.textContent = name;
  replayAnimation(card, "pop");
  if (fromNaming) {
    // なまええらびで決めた:決まった札が はじけて、カードの名前が ポンと出るのを 少し見せてから s4 のボタンを出す
    sound("tick", { rate: 1.5 });
    stage.classList.add("named");
    el("name-help").textContent = "「" + name + "」に けってい!";
    namedHold = true;
    namedAt = Date.now();
    scheduleNamedRelease();
  } else if (state.scene === "s4") {
    toast("なまえは「" + name + "」に けってい!");
  }
  renderControls();
  finishNameWait();
}

function clearNamed() {
  namedHold = false;
  clearTimeout(namedTimer);
  stage.classList.remove("named");
}

// 子供が なまええらびで名前を選んだ。サーバーに送って、保存する名前にする(バトル・カードもこの名前)。
// テストプレイ・見本は送らない。保存は finishChoices で確認する。
function chooseName(name) {
  if (state.chosenName || !name) return;
  applyChosenName(name);
  if (cardId() !== "demo") {
    saveChoice("/api/choose-name", { photo_id: state.photoId, name });
  }
}

// サーバーからの知らせ(自分で選んだ名前が返ってくる・開発者が別の画面から選んだ)
function onNameChosen(msg) {
  if (msg.photo_id && state.photoId && msg.photo_id !== state.photoId) return;
  if (msg.name && msg.name !== state.chosenName) applyChosenName(msg.name);
}

// なまええらびで 名前が決まるまで待つ(決まるまで s4 のボタンは出さない)。押すまで 待つ
// (2026年12月15日。依頼者と決めた。それまでは 押さなければ 60秒で カーソルの名前に決めていた)
let nameWaiter = null;      // 名前を待っている Promise を終わらせる関数
let fusionRun = 0;          // 何回目の「がったい!」か(取り消したあとに、待っていた誕生が動かないように見分ける)

function waitForName() {
  if (state.chosenName || !state.nameChoices.length) return Promise.resolve();
  return new Promise((resolve) => { nameWaiter = resolve; });
}

function finishNameWait() {
  const resolve = nameWaiter;
  nameWaiter = null;
  if (resolve) resolve();
}

// 待つのをやめる(誕生には進まない)
function stopNameWait() {
  nameWaiter = null;
}

function startTips() {
  let i = 0;
  el("tip").textContent = TIPS[0];
  clearInterval(tipTimer);
  tipTimer = setInterval(() => {
    i = (i + 1) % TIPS.length;
    el("tip").textContent = TIPS[i];
  }, 6000);
}

function stopTimers() {
  cancelFinish();
  clearInterval(drawTimer);
  clearInterval(tipTimer);
  stopEggCall();   // たまごの色あそび(誕生・撮り直し・エラー・リセットは ここを通る)
}

function resetMachine() {
  choiceSaves = [];
  saveStatus = "";
  stopLooks();
  setProgress(0);
  setSteps("");
  state.nameChoices = [];
  state.chosenName = "";
  el("name-list").innerHTML = "";
  el("name-help").textContent = "";
  closeNaming();
  clearNamed();
  el("card-name").textContent = "???";
  clearPartial();
  resetPower();
}

// ----------------------------------------------------------------------
// 動物のアイコン
// ----------------------------------------------------------------------
let animalIcons = {};
let defaultAnimalIcon = "🐾";
function iconFor(animal) {
  return animalIcons[animal] || (animal ? defaultAnimalIcon : "");
}

// 右の玉の動物は スマホの動物えらびと同じ絵(static/phone/animals/<key>.webp。2026年12月3日)。
// 名前 → 絵のパスは boot.js の loadAnimals が /api/animals の categories から入れる。
// 絵がない・読めないときは これまでの絵文字。fallback は 絵文字もないときの代わり(見本の 🦍)
let animalImages = {};
function showAnimalIcon(animal, fallback = "") {
  const box = el("animal-icon");
  const emoji = () => { box.textContent = iconFor(animal) || fallback; };
  const src = animal ? animalImages[animal] : "";
  if (!src) { emoji(); return; }
  const img = document.createElement("img");
  img.className = "orb-animal-img";
  img.alt = "";
  img.draggable = false;
  img.addEventListener("error", () => { if (img.parentNode === box) emoji(); });
  img.src = src;
  box.replaceChildren(img);
}

// ----------------------------------------------------------------------
// WebSocket
// ----------------------------------------------------------------------
function connectPc() {
  connectWebSocket("pc", (msg) => {
    if (msg.type === "phone_status") setPhoneStatus(msg.connected);
    else if (msg.type === "photo_received") onPhotoReceived(msg);
    else if (msg.type === "progress" && msg.stage === "candidate") onCandidate(msg);   // 誕生のあとにも届く
    else if (msg.type === "progress") onProgress(msg);
    else if (msg.type === "name_chosen") onNameChosen(msg);
  }, () => setPhoneStatus(false));
}

// スマホの接続の表示(開発者メニューの「スマホ接続」。共通パネル dev-menu/services.js が 同じ ID で 画面に足す)
function setPhoneStatus(connected) {
  const s = el("phone-status");
  s.textContent = connected ? "接続中" : "未接続";
  s.className = "status " + (connected ? "status-on" : "status-off");
}
