// スマホ用ページの処理(common/shared.js のあとに読む)
import { animalForMood, resetAnimals, setAnimals } from "./phone/animal-picker.js";
import { prepareMood, resetMood, setMoods } from "./phone/mood-picker.js";
import { initPhotoCapture } from "./phone/photo-capture.js";

const VIEWS = ["view-wait", "view-ready", "view-mood", "view-confirm", "view-sending", "view-look", "view-note", "view-error"];

// 表示する画面を切り替える
// opts.curtain:PC と同じ「葉のカーテン」で切りかえる(common/curtain.js の swap。2026年12月1日)。
// 幕が閉じるまでに 別の画面へ切りかわったら(viewSeq が進んだら)、古い切りかえは しない
let viewSeq = 0;
let currentView = "";
function showView(id, opts = {}) {
  const seq = ++viewSeq;
  const apply = () => {
    if (seq !== viewSeq) return;
    currentView = id;
    VIEWS.forEach((v) => el(v).classList.toggle("hidden", v !== id));
    // 確認の画面を離れたら、写真のプレビューを片づける
    if (id !== "view-confirm") capture.clearPreview();
  };
  const curtain = window.monjanCurtain && window.monjanCurtain.swap;
  if (opts.curtain && curtain && currentView && currentView !== id) curtain(apply);
  else apply();
}

// iPhone の2本指のズームを止める(viewport の user-scalable は iPhone では効かない。ダブルタップは phone.css の touch-action)
document.addEventListener("gesturestart", (ev) => ev.preventDefault());

// 長押しで 文字・画像が選ばれたり、メニューが出たり、画像を引きずれたりしないように(2026年12月1日。CSS は phone.css の user-select)
// ※ 2026年12月16日に カードの画面(と ほぞん用の画像の 例外)を 外した
["contextmenu", "selectstart", "dragstart"].forEach((type) => document.addEventListener(type, (ev) => ev.preventDefault()));

// ----------------------------------------------------------------------
// 動物と系統は同じ一覧から準備し、撮影の合図ごとにまとめて初期化する。
async function loadAnimals() {
  const data = await fetchJson("/api/animals");
  setAnimals(data.categories || []);
  setMoods(data.moods || []);
  resetPicker();
}

function resetPicker() {
  resetAnimals();
  resetMood();
}

// 下に固定した操作欄の高さだけ、一覧の下をあける。
function observeFooter(view, footer) {
  if (!window.ResizeObserver) return;
  new ResizeObserver(() => {
    view.style.setProperty("--footer-h", footer.offsetHeight + "px");
  }).observe(footer);
}
observeFooter(el("view-ready"), el("pick-footer"));
observeFooter(el("view-mood"), el("mood-footer"));

el("btn-pick-go").addEventListener("click", () => {
  const animal = animalForMood();
  if (!animal) return;
  prepareMood(animal);
  showView("view-mood", { curtain: true });
});
el("btn-mood-back").addEventListener("click", () => showView("view-ready", { curtain: true }));

// ----------------------------------------------------------------------
// WebSocket(PCからの撮影の合図を受け取る)
// ----------------------------------------------------------------------
// 切れたら少し待って入り直す(shared.js の connectWebSocket)
function connectPhone() {
  connectWebSocket("phone", (msg) => {
    if (msg.type === "capture_request") {
      // 待機中に戻る予定があれば取り消す(撮影の画面が、あとから待機中に戻されないように)
      cancelBackToWait();
      resetPicker();
      capture.forget();
      showView("view-ready", { curtain: true });
    } else if (msg.type === "photo_rejected") {
      // 送った 写真を 大画面が 受け取らなかった(前の子の 体験の とちゅう。2026年12月18日)。写真を 残して 確認の 画面へ
      if (capture.onRejected(msg.photo_id)) cancelBackToWait();
    } else if (msg.type === "revealed") {
      // PC の大画面で、モンスターが登場し 名前が決まった(スマホには 絵・カードを 出さない。2026年12月16日)
      if (currentView === "view-look") setLookLead("うまれたよ!");
    } else if (msg.type === "progress") {
      // 生成の進み具合(下の showProgress を参照)
      showProgress(msg);
    }
  });
}

// ----------------------------------------------------------------------
// 写真の確認・送信中の画面も、ほかの場面と同じカーテンで切り替える。
const capture = initPhotoCapture({
  showView,
  showError,
  onSent: () => showLook("おくったよ!"),
});

function showError(message) {
  el("phone-error").textContent = message;
  showView("view-error");
}

el("btn-retry").addEventListener("click", () => showView("view-ready"));

// ----------------------------------------------------------------------
showView("view-wait");
loadAnimals().catch((e) => {
  showError("どうぶつの一覧を読めませんでした: " + e.message);
});
connectPhone();

// ----------------------------------------------------------------------
// 送ったあと:おおきい がめんを みてね(2026年12月16日。依頼者と決めた)
// ----------------------------------------------------------------------
// 文化祭(2026年12月11日)で、子供が スマホの たまご・カードを 見ていて 大きい画面の がったい・誕生を 見ていなかった。
// そこで 送ったあとの スマホは「おおきい がめんを みてね!」の1枚だけにし、生成中の たまご・進み具合のバー・
// できあがりのカード(めくる・ほぞん)は 出さない(前のコードは archive/20261216_before_phone_look_at_pc/)。
// 名前は PC の3つのボタンで選ぶ(2026年11月9日から)。PCで「がったい!」が押されると、サーバーから 進み具合(progress)が届く:
//   naming・drawing・names・partial・candidate:「おおきい がめんを みてね」のまま、上の1行だけ 変える
//   done:もうすぐ うまれるよ / revealed(PC で 名前が決まった):うまれたよ
//   retake / error:とりなおし・しっぱい の知らせ → 少しして 待機中へ
const BACK_TO_WAIT_SECONDS = 6;   // 撮り直し・失敗のあと、待機中に戻るまでの秒数
let backTimer = null;   // 少ししてから待機中に戻すタイマー(撮影の合図・次の生成が来たら取り消す)

// 上の1行(おくったよ! / がったい ちゅう! など)
function setLookLead(text) {
  const lead = el("look-lead");
  if (lead.textContent === text) return;
  lead.textContent = text;
  replayAnimation(lead, "is-popping");
}

function showLook(lead) {
  cancelBackToWait();
  setLookLead(lead);
  showView("view-look", { curtain: currentView !== "view-look" });
}

function showNote(title, reason) {
  el("note-title").innerHTML = title;
  el("note-reason").textContent = reason || "";
  el("note-reason").classList.toggle("hidden", !reason);
  showView("view-note", { curtain: true });
  backToWaitLater();
}

// 撮っている とちゅう(動物・系統えらび・写真の確認)の 画面。ほかの子の 生成の 進み具合では 切りかえない
// (大画面が 受け取れなかった 写真を 確認の 画面で 持っている あいだに、前の子の 進み具合で 消さないため)
const SHOOTING_VIEWS = ["view-ready", "view-mood", "view-confirm"];

function showProgress(msg) {
  if (SHOOTING_VIEWS.includes(currentView)) return;
  const stage = msg.stage;
  if (stage === "naming") {
    showLook("がったい スタート!");
  } else if (stage === "drawing" || stage === "names") {
    // 途中で 開き直したときも この画面へ(上の1行は そのまま)
    if (currentView !== "view-look") showLook("がったい ちゅう!");
  } else if (stage === "done") {
    if (msg.image_url) showLook("もうすぐ うまれるよ!");
    else backToWaitLater();
  } else if (stage === "retake") {
    showNote("もういちど<br>とってね", msg.reason || "");
  } else if (stage === "error") {
    showNote("うまく できなかったよ…", "");
  }
}

function backToWaitLater() {
  cancelBackToWait();
  backTimer = setTimeout(() => {
    backTimer = null;
    showView("view-wait");
  }, BACK_TO_WAIT_SECONDS * 1000);
}

function cancelBackToWait() {
  if (backTimer) clearTimeout(backTimer);
  backTimer = null;
}

// 前の版が 覚えていた 最後のカード(localStorage の monjan-phone-card)は もう使わないので 消しておく
try { localStorage.removeItem("monjan-phone-card"); } catch (e) { /* なにもしない */ }
