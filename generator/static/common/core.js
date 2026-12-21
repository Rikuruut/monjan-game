// モンじゃん! 大画面(展示のモニター)の共通の動き(本体)
//
// 読む順:shared.js → 各画面のスクリプト → core.js(このファイル)→ dev.js(開発者メニュー・見本・テストプレイ)→ boot.js(起動)。
// どれも素の script なので、関数はページ全体で共有される。このファイルは読み込んだときに画面を動かさない
// (ボタン・キーの受け付けを登録するだけ。起動は boot.js)。
//
// 画面の見た目はテーマごとに static/themes/<テーマ名>/ に分けてあり、このファイルはどのテーマでも共通。
// テーマの切りかえ:/?theme=fusion のように付ける(何も付けないときは .env の PC_THEME)。
//
// 場面は4つ。#stage の data-scene で切りかえる。
//   s1 しゃしんを とろう      … 中ボタンでスマホに撮影の合図。写真が届いたら s2 へ(写真を 受け取るのは s1 の あいだだけ。photoGateOpen)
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
//   #stage(data-scene はこのファイル、data-level と --progress は fusion-progress.js が付ける)、#headline、
//   .lamps li[data-step="s1〜s4"](段階の印。done / now の class が付く)、
//   #photo(写真)、#animal-icon、#animal-name、
//   #btn-left / #btn-center / #btn-right(中に .knob-label。押せないときは disabled、出さないときは class="empty")、
//   #toast(class="show" が付く)、#name-help、#name-list、#st-naming / #st-drawing / #st-soon、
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
//   テーマが window.themeFx.birth(showCard, limitLevel) を用意していれば、誕生の演出をまかせる。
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
  // 今回の体験(スタッフ操作。2026年12月17日。design/staff-menu.md):full(ふつう)/ cardOnly(カード作成のみ)。
  // このページの あいだだけ(撮り直し・生成エラーの やり直し では 変えない)。決めるのは staff-host.js の boot
  experience: "full",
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
let fusionRun = 0;
let pcSocket = null;        // サーバーの WebSocket(connectPc。つながっていなければ null)
let sentPhotoGate = null;   // サーバーへ 最後に 送った「写真を 受け取れるか」(送れていなければ null)          // 何回目の「がったい!」か(取り消したあとに、待っていた誕生が動かないように見分ける)

function headlineFor(scene) {
  if (scene === "s3" && birthScreen.retry) return "えが よめなかったよ";
  if (scene === "s4" && !choiceScreen.busy) {
    if (activeFusion?.waitingNames) return "なまえを かんがえているよ…";
    return resultScreen.headline() || "たんじょう!";
  }
  if (scene === "s1" || scene === "s2") return captureScreen.headlineFor(scene);
  if (scene === "s3") return fusionScreen.headline();
  return choiceScreen.headline() || "たんじょう!";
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

const fusionProgress = createFusionProgress({ state, stage, sound, fusionBgm });
const fusionScreen = createFusionScreen({
  state, stage, params, progress: fusionProgress, sound, renderControls, flashButton, ELEMENT_STYLES,
});
const birthScreen = createBirthScreen({
  state, fusionScreen, getRun: () => fusionRun, sound, renderControls, renderScene, setScene, ELEMENT_STYLES,
});
const cardOutput = createCardOutput({
  state, toast, demoName: () => demoName(), isAutoplay: () => readAutoplay().on,
});
const resultScreen = createResultScreen({
  state, getRun: () => fusionRun, isFusionActive: () => !!activeFusion,
  birthScreen, cardOutput, renderControls, retryButtons, restart,
});
const choiceScreen = createChoiceScreen({
  state, stage, getRun: () => fusionRun, sound, toast, setPadText, renderControls,
  cardId: cardOutput.cardId, saveChoice: resultScreen.saveChoice,
});

// ボタンの中身。null は「ボタンを出さない」、disabled は「出すが押せない」
function buttonsFor(scene) {
  if (scene === "s1" || scene === "s2") return captureScreen.buttonsFor(scene);
  if (scene === "s3") {
    if (birthScreen.retry) return retryButtons(birthScreen.retry);
    if (state.generating) return fusionScreen.powerButtons();
    return { left: null, center: { label: "まってね", disabled: true }, right: null };
  }
  if (choiceScreen.busy) return choiceScreen.buttons();
  return resultScreen.buttons();
}

// 開発用のプレビューと印刷は、従来の関数名でも呼び出せるようにする。
function showCardPreview(id) { cardOutput.showCardPreview(id); }
function printCard() { cardOutput.printCard(); }

function retryButtons(retry) {
  return {
    left: { label: "はじめへ", action: restart },
    center: { label: "もういちど", action: retry },
    right: null,
  };
}

let currentButtons = buttonsFor("s1");

function renderScene(scene) {
  state.scene = scene;
  if (readAutoplay().on || state.photoId === "demo") window.monjanOps?.end("test");
  else window.monjanOps?.stage(scene, state.photoId || "");
  stage.dataset.scene = scene;
  if (scene !== "s3") fusionScreen.leave();
  // 手動・本番とも、お手本を出す回は卵の登場まで合体曲を待つ。見本の直接表示はすぐ鳴らす。
  fusionBgm(scene === "s3" && !(state.generating && fusionScreen.useMashGuide()));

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
  ["left", "center", "right"].forEach((pos) => {
    const btn = el("btn-" + pos);
    const conf = currentButtons[pos];
    btn.classList.toggle("empty", !conf);
    btn.disabled = !conf || !!conf.disabled;
    setPadText(btn.querySelector(".knob-label"), conf ? conf.label : "");
    // ⑤:読み上げ名に 位置と色を 残す(字が 空でも)。ほかの場面は 字のとおり
    const padLabel = fusionScreen.padLabel(pos, conf?.label);
    if (padLabel) btn.setAttribute("aria-label", padLabel);
    else btn.removeAttribute("aria-label");
  });
  syncPhotoGate();   // 場面・状態が 変わったら サーバーへ(写真を 受け取れるか)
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
  if (fusionScreen.animatePress(pos)) {
    if (!quiet) sound("press");
    return;
  }
  const btn = el("btn-" + pos);
  btn.classList.add("pressed");
  setTimeout(() => btn.classList.remove("pressed"), 160);
  if (!quiet) sound("press");
}

function press(pos) {
  // スタッフ操作で 中断して タイトルへ 移っているあいだは 何も しない(staff-host.js)
  if (typeof staffGen !== "undefined" && staffGen.leaving) return;
  const now = Date.now();
  if (choiceScreen.blockPress(pos, now)) return;
  if (fusionScreen.handlePress(pos, now)) return;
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
    if (t && t.closest && t.closest("input, textarea, select, [contenteditable='true'], .mdm, .msf-root")) return;
    ev.preventDefault();
  });
});

const PAD_KEYS = { ArrowLeft: "left", ArrowRight: "right", Enter: "center", " ": "center" };
// 会場のボタンは 押しっぱなしで「押す → はなす」を 自分で くり返す(repeat が 付かない)。押した瞬間の 1回に まとめる(common/pad-repeat.js)
const padRepeat = window.monjanPadRepeat ? window.monjanPadRepeat.create() : null;

document.addEventListener("keydown", (ev) => {
  // 開発者メニューの入力欄に文字を打っているときは、ボタンの操作にしない
  const tag = (ev.target.tagName || "").toLowerCase();
  if (tag === "input" || tag === "select" || tag === "textarea") return;
  // 開発者メニュー(共通パネル common/dev-menu/shell.js)は D キーと、開いているあいだの キーを 先に受けて ここへ渡さない。
  // 念のため、パネルの中から来たキーは ボタンの操作にしない
  const inPanel = !!(ev.target.closest && ev.target.closest(".mdm, .mdm-preview, .msf-root"));
  const pos = PAD_KEYS[ev.key] || null;
  // フォーカスの残った画面のボタンが Enter・Space で 一緒に押されないよう、くり返しでも 先に止める(バトルの integration.ts と同じ)
  if (pos === "center" && !inPanel) ev.preventDefault();
  if (ev.repeat) return;
  const run = () => onPadKey(ev, pos, inPanel);
  // テストプレイ・テストが 送る キー(isTrusted でない)は そのまま
  if (pos && padRepeat && ev.isTrusted) padRepeat.feed(ev.key, ev.timeStamp, run);
  else run();
});

function onPadKey(ev, pos, inPanel) {
  // カードを重ねて見せているあいだは、どのキーでも閉じるだけにする(うしろの画面は動かさない)
  if (el("card-preview")) {
    ev.preventDefault();
    cardOutput.closeCardPreview();
    return;
  }
  if (inPanel || !pos) return;
  press(pos);
}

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

// 新しい 写真を 受け取ってよいか(2026年12月18日。design/staff-menu-review.md の 高1):撮影待ち(s1)の あいだだけ。
// 写真の確認(s2)・がったい・誕生・すがた / 名前えらび・保存・印刷の 受付・撮り直しの 知らせ・F2 の 表示中・ページの 移動中は
// いまの子の 写真を 固定する。届いた 写真は 使わず、サーバーが スマホに「おわったら もういちど おくってね」を 出させる。
// 撮り直しは 大画面の「とりなおす」(s1 へ もどる)の あとで 受け取る。変わったら サーバーへ 知らせる(syncPhotoGate)
let switchingToPhoto = false;
function photoGateOpen() {
  if (state.scene !== "s1" || switchingToPhoto) return false;
  if (state.generating || activeFusion || birthScreen.retry || resultScreen.busy) return false;
  if (manualPlayHooks) return false;   // 手動テストプレイ(見本で 流している)
  if (typeof staffGen !== "undefined" && staffGen.leaving) return false;
  if (window.monjanStaff && window.monjanStaff.isOpen && window.monjanStaff.isOpen()) return false;
  return true;
}

function onPhotoReceived(msg) {
  if (!photoGateOpen()) {
    rejectPhoto(msg);
    return;
  }
  clearTimeout(endTimer);         // 撮り直し・失敗のあとに s1 へ戻る予定があれば取り消す(届いた写真を消さないように)
  captureScreen.receivePhoto(msg);
  // シャッターが閉じるまで場面は s1 のまま。ここで次の写真の受付を止める。
  switchingToPhoto = true;
  syncPhotoGate();
  setScene("s2").finally(() => {
    switchingToPhoto = false;
    syncPhotoGate();
  });
  sendPc({ type: "photo_received_ack", photo_id: msg.photo_id });
}

// サーバーとの つなぎ(connectPc)。写真を 受け取れるかは 変わるたびに 送る(サーバーの /api/upload が 見て、受け取れないときは 保存しない)
function sendPc(message) {
  if (!pcSocket || pcSocket.readyState !== WebSocket.OPEN) return false;
  try { pcSocket.send(JSON.stringify(message)); return true; } catch (e) { return false; }
}
function syncPhotoGate(force = false) {
  const open = photoGateOpen();
  if (!force && open === sentPhotoGate) return;
  sentPhotoGate = sendPc({ type: "photo_gate", open }) ? open : null;
}
// 知らせと 写真が すれちがった(受け取れる と 送った すぐあとに 閉じた など):受け取らなかったことを 送った スマホへ
function rejectPhoto(msg) {
  syncPhotoGate(true);
  if (msg && msg.photo_id) sendPc({ type: "photo_rejected", photo_id: msg.photo_id });
}
// 場面・状態は renderControls のたびに 見るが、F2 の 開閉や タイマーで 変わる分も 取りこぼさないよう 1秒ごとにも 見る
setInterval(() => syncPhotoGate(), 1000);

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
    if (data.code === "save_failed") {
      showDevError(data.error);
      endWithMessage("ほぞん できなかったよ", "スタッフを よんでね");
    } else if (!data.ok) {
      failFusion((data.step ? "【" + data.step + "】で失敗\n" : "") + (data.error || "生成に失敗しました"));
    } else if (data.needs_retake) {
      endWithMessage("もういちど とってね", data.retake_reason || "");
    } else {
      // 名前の候補が WebSocket で届かなかったとき(つなぎ直しの最中など)は、結果の候補を使う
      choiceScreen.ensureNames(data.monster);
      // 誕生 → なまええらび(名前は 誕生のあとに 落ち着いて選ぶ。2026年11月27日)
      // 先に誕生したら同じ絵を使い続け、確定した説明だけを更新する。
      if (job.preview) birthScreen.updateDetails(data);
      const shown = job.preview && await job.preview;
      if (run !== fusionRun) return;
      if (!shown) await birthScreen.show(data);
      if (run !== fusionRun) return;
      // 誕生 → ほかの すがた(絵の候補があるとき。2026年12月7日)→ なまええらび
      const looked = await choiceScreen.runLooks(data);
      if (run !== fusionRun) return;
      await choiceScreen.runNaming(data.monster, { afterLook: looked });
      if (run !== fusionRun) return;   // 待っているあいだに「はじめに もどす」などで取り消された
      activeFusion = null;
      await resultScreen.finishChoices();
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

async function beginFusion() {
  const run = fusionRun;
  state.generating = true;
  resetMachine();
  await setScene("s3");
  if (run !== fusionRun) return;
  void resultScreen.warmBattle(run);
  fusionScreen.start();
}

// 撮り直し・失敗:見出しで知らせて、少ししたら s1 に戻る
let endTimer = null;
function endWithMessage(headline, detail) {
  cancelRunning();
  renderScene("s3");
  window.monjanOps?.stage("retry", "");
  // 名前の候補を消す(撮り直し・失敗のあとに なまええらびが出ないように)
  state.nameChoices = [];
  renderControls();
  fusionBgm(false);   // 撮り直し・エラーの表示のあいだは、がったい中の BGM を止める
  el("headline").textContent = headline;
  if (detail) toast(detail, 4.5);
  clearTimeout(endTimer);
  endTimer = setTimeout(restart, 5000);
}

// 動いているもの(撮り直しのあとの戻り・テストプレイ・ローディングのタイマー)を止める
function cancelRunning() {
  activeFusion = null;
  birthScreen.cancel();
  resultScreen.cancel();
  clearTimeout(endTimer);
  stopTestPlay();
  fusionScreen.stop();
  choiceScreen.cancel();
  fusionRun += 1;   // 名前を待っている「がったい!」の続き(誕生・なまええらび)を動かさない
  state.generating = false;
}

function restart() {
  cancelRunning();
  state.photoId = null;
  state.animal = "";
  resetMachine();   // 名前の候補・選んだ名前も消す
  captureScreen.clearPhoto();
  birthScreen.clearImage();
  setScene("s1");
}

// 合体中の進捗通知。誕生の先行表示と名前の受け渡しはここで管理する。
function onProgress(msg) {
  // テストプレイの仮IDは state.photoId と異なる。本物の合体中だけ照合する。
  if (activeFusion && msg.photo_id && msg.photo_id !== activeFusion.photoId) return;
  if (state.scene !== "s3") return;
  if (msg.stage === "birth") {
    const job = activeFusion;
    if (!job || job.received || job.preview || job.photoId !== msg.photo_id || !msg.image_url) return;
    job.preview = birthScreen.show({
      monster_url: msg.image_url,
      monster: { element: msg.element, object_name: msg.object_name },
    }, { preview: true }).then((shown) => {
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
    // 進捗タイマーは合体開始時に動いているので、段の札だけを変える。
    fusionProgress.setSteps("naming");
  } else if (msg.stage === "drawing") {
    fusionProgress.setSteps("drawing");
    // 詳しいプロンプトでは、名前の候補はここで届く(短いプロンプトでは届かないので、空で上書きしない)
    const names = nameChoicesOf(msg);
    if (names.length) choiceScreen.setNameChoices(names);
    if (msg.element) fusionScreen.setEggType(msg.element);
    fusionProgress.startDrawing(msg.expected_seconds);
  } else if (msg.stage === "names") {
    // 短いプロンプトでは、名前の候補は絵を作っているあいだに届く
    choiceScreen.setNameChoices(nameChoicesOf(msg));
    // タイプも このとき届く(2026年11月27日。fusion は がったい中の卵が そのタイプの卵に変わる)
    if (msg.element) fusionScreen.setEggType(msg.element);
  } else if (msg.stage === "partial") {
    fusionScreen.showPartial(msg.image_url, msg.index);
  } else if (msg.stage === "done" && state.generating) {
    fusionScreen.finishPower();
  }
}

function resetMachine() {
  resultScreen.resetSaves();
  choiceScreen.stopLooks();
  fusionProgress.reset();
  choiceScreen.resetNames();
  fusionScreen.clearPartial();
  fusionScreen.resetPower();
}

// ----------------------------------------------------------------------
// WebSocket
// ----------------------------------------------------------------------
function connectPc() {
  connectWebSocket("pc", (msg) => {
    // 中断して 移っているあいだに 遅れて届いた 知らせは 使わない(写真は 受け取らなかったと スマホへ 返す)
    if (typeof staffGen !== "undefined" && staffGen.leaving) {
      if (msg.type === "photo_received") rejectPhoto(msg);
      return;
    }
    if (msg.type === "phone_status") setPhoneStatus(msg.connected);
    else if (msg.type === "photo_received") onPhotoReceived(msg);
    else if (msg.type === "progress" && msg.stage === "candidate") choiceScreen.onCandidate(msg);   // 誕生のあとにも届く
    else if (msg.type === "progress") onProgress(msg);
    else if (msg.type === "name_chosen") choiceScreen.onNameChosen(msg);
  }, () => {
    pcSocket = null;
    sentPhotoGate = null;
    setPhoneStatus(false);
  }, (ws) => {
    pcSocket = ws;
    syncPhotoGate(true);   // つないだら すぐ いまの 状態を 知らせる
  });
}

// スマホの接続の表示(開発者メニューの「スマホ接続」。共通パネル dev-menu/services.js が 同じ ID で 画面に足す)
function setPhoneStatus(connected) {
  const s = el("phone-status");
  s.textContent = connected ? "接続中" : "未接続";
  s.className = "status " + (connected ? "status-on" : "status-off");
}
