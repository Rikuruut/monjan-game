// スマホ用ページの処理(common/shared.js のあとに読む)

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
    if (id !== "view-confirm") clearPendingPhoto();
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
// 動物えらび(カテゴリの折りたたみ + 絵のタイル。2026年12月1日。それまではプルダウン)
// ----------------------------------------------------------------------
// 開くカテゴリは1つだけ。はじめは 1つ目のカテゴリを開き、1つ目の動物を選んでおく(撮影の合図のたびに もどす)
// 2026年12月1日(2回目。「見やすさを もっと」):名前はカタカナ・帯はカテゴリの色と代表の動物の絵・
// 下に「えらんだ札」・開いた帯を 一覧の いちばん上へ送る・下の固定の部分の高さだけ 一覧の下をあける
let animalCategories = [];
let animalsByName = {};
let selectedAnimal = "";

async function loadAnimals() {
  const data = await fetchJson("/api/animals");
  animalCategories = data.categories || [];
  animalsByName = {};
  animalCategories.forEach((cat) => cat.animals.forEach((a) => { animalsByName[a.name] = a; }));
  moodList = data.moods || [];
  buildPicker();
  buildMoods();
  resetPicker();
}

function buildPicker() {
  const list = el("pick-list");
  list.innerHTML = "";
  list.appendChild(buildRandomBand());
  animalCategories.forEach((cat) => {
    const section = document.createElement("section");
    section.className = "pick-cat";
    section.dataset.cat = cat.id;

    const head = document.createElement("button");
    head.type = "button";
    head.className = "pick-cat-head";
    head.innerHTML = '<span class="pick-cat-icon" aria-hidden="true"></span><span class="pick-cat-label"></span><span class="pick-chevron" aria-hidden="true"></span>';
    head.querySelector(".pick-cat-icon").textContent = cat.icon || "🐾";
    head.querySelector(".pick-cat-label").textContent = cat.label;
    head.addEventListener("click", () => toggleCategory(cat.id));

    const grid = document.createElement("div");
    grid.className = "pick-grid";
    cat.animals.forEach((animal) => grid.appendChild(buildTile(animal)));

    section.append(head, grid);
    list.appendChild(section);
  });
}

function buildTile(animal) {
  const tile = document.createElement("button");
  tile.type = "button";
  tile.className = "pick-tile";
  tile.dataset.name = animal.name;

  const art = document.createElement("span");
  art.className = "pick-art";
  art.appendChild(buildArt(animal));

  // 名前。字の大きさは 枠の幅と字数から CSS が決める(1行に かならず収まる。phone.css の .pick-name)
  // ※ 2026年12月1日:それまでは JS で測って横に縮めていたが、測るタイミング(画面が隠れている・字体の読みこみ前)で
  //   効かないことがあり、実機で はみ出た
  const name = document.createElement("span");
  name.className = "pick-name";
  name.textContent = animal.label;
  name.style.setProperty("--len", Math.max(3, [...animal.label].length));

  const check = document.createElement("span");
  check.className = "pick-check";
  check.setAttribute("aria-hidden", "true");

  tile.append(art, name, check);
  tile.addEventListener("click", () => {
    stopRoll();   // ルーレット中に じかに押したら そのタイルを優先
    selectAnimal(animal.name, true);
  });
  return tile;
}

// ----------------------------------------------------------------------
// おまかせ(2026年12月7日。依頼者が選んだ:47種類あると 決められない子がいるので、一覧の先頭に帯を置く)
// 押すと 下の えらんだ札が 動物を くるくる切りかえ、だんだん遅くなって 約1.5秒で止まる →
// その動物のカテゴリを開き、タイルを選んで 見える位置へ送る。API は使わない
// ----------------------------------------------------------------------
const ROLL_STEPS = 14;          // 切りかわる回数
const ROLL_FIRST_MS = 50;       // はじめの間隔
const ROLL_LAST_MS = 230;       // 最後の間隔(この間で だんだん遅くする)
let rollTimer = 0;

function buildRandomBand() {
  const section = document.createElement("section");
  section.className = "pick-cat pick-random-wrap";
  section.dataset.cat = "random";
  const head = document.createElement("button");
  head.type = "button";
  head.id = "pick-random";
  head.className = "pick-cat-head pick-random";
  head.innerHTML = '<span class="pick-cat-icon pick-dice" aria-hidden="true">🎲</span>'
    + '<span class="pick-cat-label">おまかせ!</span><span class="pick-random-spark" aria-hidden="true">✦</span>';
  head.addEventListener("click", rollRandom);
  section.appendChild(head);
  return section;
}

function allAnimals() {
  return animalCategories.flatMap((cat) => cat.animals);
}

// 直前と ちがう動物を1つ
function pickOther(list, notName) {
  const pool = list.length > 1 ? list.filter((a) => a.name !== notName) : list;
  return pool[Math.floor(Math.random() * pool.length)];
}

function rollRandom() {
  const list = allAnimals();
  if (!list.length || rollTimer) return;
  el("view-ready").classList.add("is-rolling");
  // 当たりは はじめに決める(いまの動物とは ちがうもの)
  const winner = pickOther(list, selectedAnimal);
  let shown = selectedAnimal;
  let step = 0;
  const tick = () => {
    step += 1;
    if (step >= ROLL_STEPS) {
      rollTimer = 0;
      el("view-ready").classList.remove("is-rolling");
      selectAnimal(winner.name, true);
      revealTile(winner.name);
      return;
    }
    const a = pickOther(list, shown);
    shown = a.name;
    showChosen(a);
    // 0 → 1 を 2乗で のばして、終わりほど 遅くする
    const t = step / ROLL_STEPS;
    rollTimer = setTimeout(tick, ROLL_FIRST_MS + (ROLL_LAST_MS - ROLL_FIRST_MS) * t * t);
  };
  rollTimer = setTimeout(tick, ROLL_FIRST_MS);
}

function stopRoll() {
  if (!rollTimer) return;
  clearTimeout(rollTimer);
  rollTimer = 0;
  el("view-ready").classList.remove("is-rolling");
}

// 当たった動物のカテゴリを開いて、そのタイルを 一覧の まんなかへ
function revealTile(name) {
  openCategory(categoryOf(name));
  const tile = document.querySelector('.pick-tile[data-name="' + CSS.escape(name) + '"]');
  if (tile) tile.scrollIntoView({ block: "center", behavior: "smooth" });
}

// 動物の絵(画像があれば画像。ないか読めないときは 絵文字の仮の絵)
function buildArt(animal) {
  if (!animal.image) return emojiArt(animal.icon);
  const img = document.createElement("img");
  img.src = animal.image;
  img.alt = "";
  img.loading = "lazy";
  img.addEventListener("error", () => img.replaceWith(emojiArt(animal.icon)));
  return img;
}

function emojiArt(icon) {
  const span = document.createElement("span");
  span.className = "pick-emoji";
  span.textContent = icon || "🐾";
  return span;
}

function toggleCategory(id) {
  const section = document.querySelector('.pick-cat[data-cat="' + id + '"]');
  const opening = !(section && section.classList.contains("is-open"));
  openCategory(opening ? id : "");
  // 開いた帯を 一覧の いちばん上へ送る(タイルが すぐ全部見えるように)
  if (opening && section) {
    const list = el("pick-list");
    list.scrollTo({ top: section.offsetTop - list.offsetTop - 2, behavior: "smooth" });
  }
}

function openCategory(id) {
  document.querySelectorAll(".pick-cat:not(.pick-random-wrap)").forEach((section) => {
    const open = section.dataset.cat === id;
    section.classList.toggle("is-open", open);
    section.querySelector(".pick-cat-head").setAttribute("aria-expanded", String(open));
  });
}

// pop:選んだ瞬間の はずみを出すか(撮影の合図で もどすときは出さない)
function selectAnimal(name, pop) {
  selectedAnimal = name;
  document.querySelectorAll(".pick-tile").forEach((tile) => {
    const on = tile.dataset.name === name;
    tile.classList.toggle("is-selected", on);
    tile.setAttribute("aria-pressed", String(on));
    if (on && pop) replayClass(tile, "is-popping");
  });

  // えらんだ札
  const animal = animalsByName[name];
  if (!animal) return;
  showChosen(animal);
  if (pop) replayClass(el("pick-chosen"), "is-popping");
}

// えらんだ札に 動物を出す(おまかせの ルーレットでも使う)
function showChosen(animal) {
  const art = el("pick-chosen-art");
  art.innerHTML = "";
  art.appendChild(buildArt(animal));
  el("pick-chosen-name").textContent = animal.label;
  el("pick-chosen-name").style.setProperty("--len", Math.max(6, [...animal.label].length));
  el("pick-chosen").dataset.cat = categoryOf(animal.name);
}

function categoryOf(name) {
  const cat = animalCategories.find((c) => c.animals.some((a) => a.name === name));
  return cat ? cat.id : "";
}

// CSS のアニメーションを 頭から もう一度
function replayClass(node, cls) {
  node.classList.remove(cls);
  void node.offsetWidth;
  node.classList.add(cls);
}

// 次の子のために、はじめの状態へもどす
// ※ 2026年12月15日:カテゴリは ぜんぶ閉じた状態で出す(依頼者:陸が開いていると その下の帯が見にくい)。
//   選んでおく動物(陸の先頭 = ライオン)は これまでどおりで、下の えらんだ札に出る
function resetPicker() {
  stopRoll();
  moodAnimal = "";   // 系統も 次に開いたとき おすすめに もどす
  const first = animalCategories[0];
  if (!first) return;
  openCategory("");
  if (first.animals[0]) selectAnimal(first.animals[0].name, false);
  el("pick-list").scrollTop = 0;
}

// 下に固定の部分(えらんだ札 + これにする!)の高さだけ、一覧の下をあける(最後の列が かくれないように)
if (window.ResizeObserver) {
  new ResizeObserver(() => {
    el("view-ready").style.setProperty("--footer-h", el("pick-footer").offsetHeight + "px");
  }).observe(el("pick-footer"));
  new ResizeObserver(() => {
    el("view-mood").style.setProperty("--footer-h", el("mood-footer").offsetHeight + "px");
  }).observe(el("mood-footer"));
}

// 「これにする!」→ 系統えらびへ(おまかせの ルーレット中は 押せない。phone.css の .is-rolling)
el("btn-pick-go").addEventListener("click", () => {
  if (rollTimer || !selectedAnimal) return;
  openMood();
});

// ----------------------------------------------------------------------
// 系統えらび(2026年12月12日。依頼者と決めた:かっこいい / かわいい / こわい)
// はじめは 動物ごとの おすすめ(/api/animals の animals[].mood。app/moods.py)を選んでおき、「おすすめ」の札を付ける。
// 動物を選び直して もどってきたときは おすすめから。同じ動物なら 子供が選んだものを 残す。
// 選んだ系統は 写真と いっしょに送り、絵の画風・ポーズ・名前の調子が変わる(サーバーの prompts.py)
// ----------------------------------------------------------------------
let moodList = [];
let selectedMood = "";
let moodAnimal = "";   // 系統を選んだときの動物(ちがう動物になったら おすすめに もどす)

function buildMoods() {
  const list = el("mood-list");
  list.innerHTML = "";
  moodList.forEach((mood) => {
    const tile = document.createElement("button");
    tile.type = "button";
    tile.className = "mood-tile";
    tile.dataset.mood = mood.key;

    const icon = document.createElement("span");
    icon.className = "mood-icon";
    icon.textContent = mood.icon;

    const text = document.createElement("span");
    text.className = "mood-text";
    const label = document.createElement("span");
    label.className = "mood-label";
    label.textContent = mood.label;
    const note = document.createElement("span");
    note.className = "mood-note";
    note.textContent = mood.note;
    text.append(label, note);

    const badge = document.createElement("span");
    badge.className = "mood-badge";
    badge.textContent = "おすすめ";

    const check = document.createElement("span");
    check.className = "pick-check";
    check.setAttribute("aria-hidden", "true");

    tile.append(icon, text, badge, check);
    tile.addEventListener("click", () => selectMood(mood.key, true));
    list.appendChild(tile);
  });
}

function recommendedMood(animalName) {
  const animal = animalsByName[animalName];
  const key = animal && animal.mood;
  if (moodList.some((m) => m.key === key)) return key;
  return moodList.length ? moodList[0].key : "";
}

function openMood() {
  const animal = animalsByName[selectedAnimal];
  const art = el("mood-animal-art");
  art.innerHTML = "";
  if (animal) art.appendChild(buildArt(animal));
  art.dataset.cat = categoryOf(selectedAnimal);
  el("mood-animal-name").textContent = animal ? animal.label : selectedAnimal;
  el("mood-animal-name").style.setProperty("--len", Math.max(6, [...(animal ? animal.label : selectedAnimal)].length));

  const recommended = recommendedMood(selectedAnimal);
  document.querySelectorAll(".mood-tile").forEach((tile) => {
    tile.classList.toggle("is-recommended", tile.dataset.mood === recommended);
  });
  if (moodAnimal !== selectedAnimal || !selectedMood) {
    moodAnimal = selectedAnimal;
    selectMood(recommended, false);
  }
  showView("view-mood", { curtain: true });
}

// pop:選んだ瞬間の はずみを出すか
function selectMood(key, pop) {
  selectedMood = key;
  document.querySelectorAll(".mood-tile").forEach((tile) => {
    const on = tile.dataset.mood === key;
    tile.classList.toggle("is-selected", on);
    tile.setAttribute("aria-pressed", String(on));
    if (on && pop) replayClass(tile, "is-popping");
  });
}

function moodLabel(key) {
  const mood = moodList.find((m) => m.key === key);
  return mood ? mood.label : "";
}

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
      showView("view-ready", { curtain: true });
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
// 撮影 → JPEGに変換 → 確認(この しゃしんで いい?)→ 送信
// ----------------------------------------------------------------------
// 2026年12月1日:撮ったら すぐ送っていたのを、確認の画面をはさむ形にした(依頼者が選んだ)
let pendingPhoto = null;   // 確認中の写真 { blob, animal, mood, url }
let sending = false;       // 「おくる!」の二度押しを防ぐ

el("camera").addEventListener("change", async (ev) => {
  const file = ev.target.files && ev.target.files[0];
  // 同じ写真でもまた選べるように値を消す
  ev.target.value = "";
  if (!file) return;

  // 選んだ動物と系統。撮影した時点の値を使う(空ならサーバーが 既定の動物・その動物の おすすめにする)
  const animal = selectedAnimal;
  const mood = selectedMood;
  try {
    // 先に JPEG にしておく(見せる写真と 送る中身を同じにする)
    const blob = await toJpeg(file, 1024);
    showConfirm(blob, animal, mood);
  } catch (e) {
    el("phone-error").textContent = e.message;
    showView("view-error");
  }
});

function showConfirm(blob, animal, mood) {
  clearPendingPhoto();
  const url = URL.createObjectURL(blob);
  el("confirm-img").src = url;
  const info = animalsByName[animal];
  const art = el("confirm-animal-art");
  art.innerHTML = "";
  if (info) art.appendChild(buildArt(info));
  art.dataset.cat = categoryOf(animal);
  el("confirm-animal-name").textContent = info ? info.label : animal;
  // 「かわいい ウサギ と がったい!」(系統の言葉は 名前の上に小さく)
  const label = moodLabel(mood);
  el("confirm-mood").textContent = label;
  el("confirm-mood").classList.toggle("hidden", !label);
  showView("view-confirm", { curtain: true });
  pendingPhoto = { blob, animal, mood, url };   // showView が片づけたあとに入れる(確認の画面へは 片づけない)
  sending = false;
}

function clearPendingPhoto() {
  if (pendingPhoto) URL.revokeObjectURL(pendingPhoto.url);
  pendingPhoto = null;
  el("confirm-img").removeAttribute("src");
}

el("btn-send").addEventListener("click", () => {
  if (!pendingPhoto || sending) return;
  sending = true;
  const { blob, animal, mood } = pendingPhoto;
  sendPhoto(blob, animal, mood).finally(() => { sending = false; });
});

async function sendPhoto(blob, animal, mood) {
  showView("view-sending", { curtain: true });
  try {
    const body = new FormData();
    body.append("photo", blob, "photo.jpg");   // ファイル名を付けるので postForm は使わない
    body.append("animal", animal);
    body.append("mood", mood || "");   // 系統(空なら サーバーが その動物の おすすめ)

    const res = await fetch("/api/upload", { method: "POST", body });
    if (!res.ok) {
      let detail = "";
      try {
        const data = await res.json();
        detail = data.detail || "";
      } catch (parseError) {
        detail = "";
      }
      throw new Error(detail || ("サーバーエラー (" + res.status + ")"));
    }

    // 送ったら すぐ 大きい画面へ 目を向けさせる(2026年12月16日。それまでは「おくったよ!」→ 3秒で 待機中 → 生成中の たまご)。
    // 次の 撮影の合図まで この画面のまま(撮り直し・失敗だけ 知らせを出す)
    showLook("おくったよ!");

  } catch (e) {
    el("phone-error").textContent = e.message;
    showView("view-error");
  }
}

el("btn-retry").addEventListener("click", () => showView("view-ready"));

/**
 * 写真を長辺 maxSize px のJPEGに変換する。
 * 容量を減らすためと、iPhoneのHEIC形式への対策のためにcanvasを通す。
 */
function toJpeg(file, maxSize) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      URL.revokeObjectURL(url);

      // 長辺を maxSize に合わせる(小さい写真は拡大しない)
      const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
      const w = Math.round(img.width * scale);
      const h = Math.round(img.height * scale);

      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      canvas.getContext("2d").drawImage(img, 0, 0, w, h);

      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error("JPEGに変換できませんでした"))),
        "image/jpeg",
        0.9
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("写真を読み込めませんでした(対応していない形式かもしれません)"));
    };

    img.src = url;
  });
}

// ----------------------------------------------------------------------
showView("view-wait");
loadAnimals().catch((e) => {
  el("phone-error").textContent = "どうぶつの一覧を読めませんでした: " + e.message;
  showView("view-error");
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
  replayClass(lead, "is-popping");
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

function showProgress(msg) {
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
