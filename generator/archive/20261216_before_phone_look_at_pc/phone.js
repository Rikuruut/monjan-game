// スマホ用ページの処理(common/shared.js のあとに読む)

const VIEWS = ["view-wait", "view-ready", "view-mood", "view-confirm", "view-sending", "view-done", "view-progress", "view-card", "view-error"];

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
    // カードは 隠れた画面で読みこむので、見えてから 大きさを合わせ直させる(iPhone の Safari は 自分では resize を送らない)
    if (id === "view-card") requestAnimationFrame(refitCardFrames);
  };
  const curtain = window.monjanCurtain && window.monjanCurtain.swap;
  if (opts.curtain && curtain && currentView && currentView !== id) curtain(apply);
  else apply();
}

// iPhone の2本指のズームを止める(viewport の user-scalable は iPhone では効かない。ダブルタップは phone.css の touch-action)
document.addEventListener("gesturestart", (ev) => ev.preventDefault());

// 長押しで 文字・画像が選ばれたり、メニューが出たり、画像を引きずれたりしないように(2026年12月1日。CSS は phone.css の user-select)
// ただし ほぞん用の カードの画像(.save-img)の上は止めない(Android の長押しの「画像をダウンロード」は contextmenu で出る。2026年12月2日)
["contextmenu", "selectstart", "dragstart"].forEach((type) => document.addEventListener(type, (ev) => {
  if (ev.target instanceof Element && ev.target.closest(".save-img")) return;
  ev.preventDefault();
}));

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
      clearPendingResult();
      forgetCard();
      closeSaveSheet();
      resetPicker();
      showView("view-ready", { curtain: true });
    } else if (msg.type === "revealed") {
      // PC の大画面で、モンスターが登場し終わった(ここで初めてスマホにも絵を見せる)
      if (pendingResult && msg.photo_id === pendingResult.photoId) revealResult(msg.name);
    } else if (msg.type === "progress") {
      // 生成の進み具合(ローディングと名前えらび。下の showProgress を参照)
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

    showView("view-done", { curtain: true });
    // 数秒後に待機中に戻る(そのあいだに生成が始まってローディングに変わっていたら、戻さない)
    setTimeout(() => {
      if (!el("view-done").classList.contains("hidden")) showView("view-wait");
    }, 3000);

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
// 生成中のローディングと、できあがりの絵
// ----------------------------------------------------------------------
// 名前は PC の大画面で、3つのボタンから選ぶ(2026年11月9日。それまではスマホで選んでいたが、
// スマホ → PC → スマホ と行き来するのが分かりにくかった。元は archive/20261109_before_pc_naming/)。
// スマホは写真と動物を送るまで。そのあとは進み具合を出すだけ。
// PCで「がったい!」が押されると、サーバーから進み具合(progress)が届く。
//   naming :なまえを かんがえているよ
//   drawing:え を かいているよ
//   names  :名前の候補が届いた(PC で選んでいる)→「おおきい がめんで なまえを えらんでね」
//   partial:途中の絵(スマホでは使わない)
//   done   :できたよ!(絵はまだ見せない。PC で誕生の演出が終わると revealed が届くので、そこで絵と決まった名前を見せる)
//   retake / error:とりなおし・しっぱい
const BACK_TO_WAIT_SECONDS = 6;   // 撮り直し・失敗のあと、待機中に戻るまでの秒数

let barTimer = null;
let backTimer = null;   // 少ししてから待機中に戻すタイマー(撮影の合図・次の生成が来たら取り消す)
let pendingResult = null;        // できあがったが、まだ見せていない絵(PC の登場が終わるのを待っている)
let revealFallbackTimer = null;
// PC から登場の知らせが来なくても(PC の画面を読みこみ直したときなど)、この秒数たったら絵を見せる。
// PC は すがた・名前を 押すまで待つ(2026年12月15日に 自動決定を外した)ので、ふつうに 選び終わる時間より 十分 長くする
const REVEAL_FALLBACK_SECONDS = 180;

function setStage(html) { el("ph-stage").innerHTML = html; }

// たまご(PC と同じ絵。キーは PC の core.js の ELEMENT_STYLES の el-◯◯ と同じ英字。2026年12月1日)
const EGG_TYPES = {
  "火": { key: "fire", icon: "🔥" }, "水": { key: "water", icon: "💧" }, "草": { key: "nature", icon: "🌿" },
  "光": { key: "light", icon: "✨" }, "雷": { key: "thunder", icon: "⚡" }, "闇": { key: "dark", icon: "🌙" },
  "風": { key: "wind", icon: "🌪️" }, "土": { key: "earth", icon: "🪨" }, "無": { key: "neutral", icon: "⚪" },
};
const eggSrc = (key) => "/static/themes/fusion/eggs/" + key + ".webp";
let eggType = "";
let eggSwapTimer = null;

// 無地のたまごに もどして出す
function resetEgg() {
  eggType = "";
  if (eggSwapTimer) clearTimeout(eggSwapTimer);
  const egg = el("ph-egg");
  egg.classList.remove("hidden", "is-changing", "is-ready");
  egg.style.setProperty("--hop", "1.1s");
  el("ph-egg-img").src = eggSrc("base");
  el("ph-egg-pop").classList.remove("is-shown");
}
function hideEgg() { el("ph-egg").classList.add("hidden"); }

// タイプが分かった:白く光って そのタイプの絵に変わり「🔥 火タイプの たまご!」(PC と同じ文)
function setEggType(element) {
  const t = EGG_TYPES[element];
  if (!t || eggType === element) return;
  eggType = element;
  const egg = el("ph-egg");
  egg.classList.remove("hidden");
  replayClass(egg, "is-changing");
  if (eggSwapTimer) clearTimeout(eggSwapTimer);
  eggSwapTimer = setTimeout(() => { el("ph-egg-img").src = eggSrc(t.key); }, 250);   // 白く光った いちばん明るいところで
  egg.style.setProperty("--egg-glow", "#ffffffaa");
  const pop = el("ph-egg-pop");
  pop.textContent = t.icon + " " + element + "タイプの たまご!";
  replayClass(pop, "is-shown");
}
function setBar(percent) { el("ph-bar-fill").style.width = Math.max(0, Math.min(100, percent)) + "%"; }
function stopBarTimer() { if (barTimer) clearInterval(barTimer); barTimer = null; }

// 進み具合のバーを出す(できあがりは カードの画面 view-card。2026年12月1日に 名前と絵だけの表示から変えた)
function hideResult() {
  document.querySelector(".ph-bar").classList.remove("hidden");
}

function hideNote() { el("ph-name-decided").classList.add("hidden"); }

function showProgress(msg) {
  const stage = msg.stage;

  if (stage === "naming") {
    cancelBackToWait();
    clearPendingResult();
    forgetCard();
    hideNote();
    hideResult();
    resetEgg();
    showView("view-progress");
    setStage("なまえを<br>かんがえているよ");
    setBar(10);

  } else if (stage === "drawing") {
    showView("view-progress");
    setStage("え を かいているよ");
    // 画像生成の目安の時間にあわせてバーを進める(目安を過ぎても 95% で止める)
    const expected = Math.max(5, msg.expected_seconds || 30);
    const started = Date.now();
    stopBarTimer();
    barTimer = setInterval(() => {
      const ratio = (Date.now() - started) / 1000 / expected;
      setBar(30 + Math.min(ratio, 1) * 65);
      // 進むほど たまごが 速く跳ねる(1.1秒 → 0.7秒)
      el("ph-egg").style.setProperty("--hop", (1.1 - 0.4 * Math.min(ratio, 1)).toFixed(2) + "s");
    }, 500);
    if (el("ph-egg").classList.contains("hidden")) resetEgg();
    if (msg.element) setEggType(msg.element);
    if (nameChoicesOf(msg).length) askToLookAtPc();

  } else if (stage === "names") {
    if (msg.element) setEggType(msg.element);
    askToLookAtPc();

  } else if (stage === "done") {
    stopBarTimer();
    setBar(100);
    // 絵はまだ見せない。PC の大画面で誕生の演出が終わってから(revealed が届いてから)見せる
    // ※ 2026年11月2日:(当時の)たまごのテーマで、たまごが割れる前にスマホにモンスターが出てしまったため
    setStage("もうすぐ うまれるよ!<br>おおきい がめんを みてね");
    el("ph-egg").classList.add("is-ready");
    if (msg.image_url) {
      pendingResult = { photoId: msg.photo_id || "", imageUrl: msg.image_url, monsterName: msg.monster_name };
      // PC から知らせが来ないとき(PC の画面を読みこみ直したときなど)も、少し待てば見せる
      revealFallbackTimer = setTimeout(() => revealResult(), REVEAL_FALLBACK_SECONDS * 1000);
    } else {
      backToWaitLater();
    }

  } else if (stage === "retake") {
    stopBarTimer();
    showView("view-progress");
    hideResult();
    hideEgg();
    setStage("もういちど<br>とってね");
    el("ph-name-decided").textContent = msg.reason || "";
    el("ph-name-decided").classList.remove("hidden");
    backToWaitLater();

  } else if (stage === "error") {
    stopBarTimer();
    hideNote();
    hideResult();
    hideEgg();
    setStage("うまく できなかったよ…");
    backToWaitLater();
  }
}

// 名前の候補が届いた:PC の大画面を見てもらう(名前は 誕生のあとに PC で選ぶ。2026年11月27日)
function askToLookAtPc() {
  showView("view-progress");
  setStage("おおきい がめんを みてね<br>うまれたら なまえを えらぶよ");
}

// PC で登場し終わったら、スマホにもモンスターの絵を見せる。name は PC で決めた名前(revealed に入っている)
function revealResult(name) {
  if (!pendingResult) return;
  const result = pendingResult;
  clearPendingResult();
  showCardFor(result.photoId, name || result.monsterName);
}

function clearPendingResult() {
  pendingResult = null;
  if (revealFallbackTimer) clearTimeout(revealFallbackTimer);
  revealFallbackTimer = null;
}

function backToWaitLater() {
  cancelBackToWait();
  backTimer = setTimeout(() => {
    backTimer = null;
    hideNote();
    showView("view-wait");
  }, BACK_TO_WAIT_SECONDS * 1000);
}

function cancelBackToWait() {
  if (backTimer) clearTimeout(backTimer);
  backTimer = null;
}

// ----------------------------------------------------------------------
// できあがりのカード(2026年12月1日。ポケポケ風。依頼者が決めた)
// ----------------------------------------------------------------------
// 裏向きで出て「タップして めくろう!」→ タップで くるっと表に(タイプの色の光がはじける)→
// 指でなぞると 3D に傾き、光の反射と虹のホロが動く(はなすと ふわっと戻る。スマホを傾けて動かすのは https が要るので使わない)。
// 表・裏は 印刷と同じ /card を iframe で出す(表 = embed=1・裏 = side=back)。
// 最後の1枚は localStorage に覚え、読みこみ直しても 表向きで出す(撮影の合図・次の生成で消す)。
// ※ 集めたカードの一覧は、将来 サーバーで持つ予定(いまは このスマホの 最後の1枚だけ)
const CARD_KEY = "monjan-phone-card";
const TILT_MAX_DEG = 15;
// タイプの色(めくったときの光。カードの枠の色に近いもの)
const TYPE_COLORS = {
  "火": "#ff6b3d", "水": "#4aa8ff", "草": "#6cc04a", "光": "#ffe066", "雷": "#ffd23f",
  "闇": "#a67bff", "風": "#7ee0c3", "土": "#d49a5a", "無": "#f2f2f2",
};
let cardHintTimer = null;

// PC で生まれた:カードのデータを読んで(フォルダ名とタイプ)、裏向きで出す
async function showCardFor(photoId, name) {
  let card = { id: photoId, name: name || "", element: "" };
  try {
    const data = await fetchJson("/api/card-data/" + encodeURIComponent(photoId));
    card = { id: data.output_dir || photoId, name: name || data.name || "", element: data.element || "" };
  } catch (e) {
    // 読めなくても photo_id のまま出す(カードのページが 自分で読みにいく)
  }
  hideEgg();
  setupCard(card, false);
  showView("view-card", { curtain: true });
}

// カードを用意する。faceUp:はじめから表向き(読みこみ直したとき)
function setupCard(card, faceUp) {
  const box = el("pcard");
  const base = "/card?id=" + encodeURIComponent(card.id) + "&embed=1";
  el("pcard-front").src = base;
  el("pcard-back").src = base + "&side=back";
  box.dataset.cardId = card.id;
  box.dataset.name = card.name || "";
  box.dataset.element = card.element || "";
  box.style.setProperty("--type-color", TYPE_COLORS[card.element] || "#ffe9a8");
  box.classList.remove("is-revealed", "is-dragging");
  box.querySelector(".pcard-flip").classList.remove("flip-out", "flip-in");
  flipping = false;
  box.classList.toggle("is-back", !faceUp);
  replayClass(box, "is-entering");
  resetTilt();
  if (cardHintTimer) clearTimeout(cardHintTimer);
  setCardHint(faceUp ? "PC で たたかおう!" : "タップして めくろう!", !faceUp);
  closeSaveSheet();
  el("pcard-save").classList.toggle("hidden", !faceUp);
  prefetchCardImage(card.id);
}

// カードの iframe に「大きさが変わった」と知らせる(static/card/card.js の fitPreview が 合わせ直す)
function refitCardFrames() {
  ["pcard-front", "pcard-back"].forEach((id) => {
    try { el(id).contentWindow.dispatchEvent(new Event("resize")); } catch (e) { /* まだ読めていなければ 読んだときに合う */ }
  });
}

function setCardHint(text, calling) {
  const hint = el("pcard-hint");
  hint.textContent = text;
  hint.classList.toggle("is-calling", !!calling);
}

// タップで めくる(裏のときだけ)。めくったら 覚えておく
const FLIP_HALF_MS = 300;   // めくる前半(90° まで)。phone.css の pcard-flip-out と同じ
const FLIP_IN_MS = 500;
let flipping = false;
function flipCard() {
  const box = el("pcard");
  if (!box.classList.contains("is-back") || flipping) return;
  flipping = true;
  const flip = box.querySelector(".pcard-flip");
  flip.classList.add("flip-out");
  setTimeout(() => {
    // 横向き(見えない)になったところで 裏 → 表 に入れかえ、戻ってくる
    box.classList.remove("is-back");
    flip.classList.remove("flip-out");
    flip.classList.add("flip-in");
    replayClass(box, "is-revealed");
    setTimeout(() => { flip.classList.remove("flip-in"); flipping = false; }, FLIP_IN_MS);
  }, FLIP_HALF_MS);
  saveCard({ id: box.dataset.cardId, name: box.dataset.name, element: box.dataset.element });
  el("pcard-save").classList.remove("hidden");
  setCardHint("なぞって みてね ✦", false);
  if (cardHintTimer) clearTimeout(cardHintTimer);
  cardHintTimer = setTimeout(() => setCardHint("PC で たたかおう!", false), 4000);
}

// 指でなぞると 傾く(表のときだけ)。位置は CSS 変数へ(見た目だけ。rAF で まとめて書く)
let tiltFrame = 0;
let tiltPoint = null;
function onCardPointer(ev) {
  const box = el("pcard");
  if (box.classList.contains("is-back")) return;
  const rect = box.getBoundingClientRect();
  const px = Math.min(1, Math.max(0, (ev.clientX - rect.left) / rect.width));
  const py = Math.min(1, Math.max(0, (ev.clientY - rect.top) / rect.height));
  tiltPoint = { px, py };
  box.classList.add("is-dragging");
  if (!tiltFrame) {
    tiltFrame = requestAnimationFrame(() => {
      tiltFrame = 0;
      if (!tiltPoint) return;
      const { px: x, py: y } = tiltPoint;
      box.style.setProperty("--ry", ((x - 0.5) * 2 * TILT_MAX_DEG).toFixed(2) + "deg");
      box.style.setProperty("--rx", (-(y - 0.5) * 2 * TILT_MAX_DEG).toFixed(2) + "deg");
      box.style.setProperty("--gx", (x * 100).toFixed(1) + "%");
      box.style.setProperty("--gy", (y * 100).toFixed(1) + "%");
      box.style.setProperty("--glare", "1");
    });
  }
}
function resetTilt() {
  const box = el("pcard");
  tiltPoint = null;
  box.classList.remove("is-dragging");
  box.style.setProperty("--rx", "0deg");
  box.style.setProperty("--ry", "0deg");
  box.style.setProperty("--gx", "50%");
  box.style.setProperty("--gy", "50%");
  box.style.setProperty("--glare", "0");
}

const cardHit = el("pcard-hit");
cardHit.addEventListener("click", flipCard);
cardHit.addEventListener("pointerdown", onCardPointer);
cardHit.addEventListener("pointermove", (ev) => { if (ev.pointerType !== "mouse" || ev.buttons) onCardPointer(ev); });
["pointerup", "pointercancel", "pointerleave"].forEach((type) => cardHit.addEventListener(type, resetTilt));

// ----------------------------------------------------------------------
// カードを ほぞん(2026年12月2日。会場のスマホの カメラロールへ)
// ----------------------------------------------------------------------
// サーバーが カードの表を PNG に撮る(/api/card-image。はじめの1回は 約6秒、つぎからは 残したものを返す)。
// カードを出した時点で 先に頼んでおき、「カードを ほぞん」で その画像を 大きく出す → 長押しで ほぞん
// (iPhone は「"写真"に追加」、Android は「画像をダウンロード」。http なので 共有シートは使えない)。
// Android には「ダウンロード」のボタンも出す(iPhone で <a download> は「ファイル」に入るので出さない)
const IS_IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
let cardImage = { id: "", ready: null };   // ready:撮れたら true になる Promise(失敗したら null に戻して 押したときに やり直す)
let saveSeq = 0;

function cardImageUrl(id) {
  return "/api/card-image/" + encodeURIComponent(id);
}

function prefetchCardImage(id) {
  if (!id) return Promise.resolve(false);
  if (cardImage.id === id && cardImage.ready) return cardImage.ready;
  const entry = { id, ready: null };
  entry.ready = fetch(cardImageUrl(id))
    .then((r) => r.ok)
    .catch(() => false)
    .then((ok) => {
      if (!ok && cardImage === entry) entry.ready = null;
      return ok;
    });
  cardImage = entry;
  return entry.ready;
}

async function openSaveSheet() {
  const id = el("pcard").dataset.cardId;
  if (!id) return;
  const seq = ++saveSeq;
  const img = el("save-img");
  img.classList.add("hidden");
  img.removeAttribute("src");
  el("save-download").classList.add("hidden");
  el("save-title").textContent = "つくっているよ…";
  el("save-guide").textContent = "";
  el("save-sheet").classList.remove("hidden");
  const ok = await prefetchCardImage(id);
  if (seq !== saveSeq) return;   // 待つあいだに 閉じた・別のカードになった
  if (!ok) {
    showSaveError();
    return;
  }
  img.onload = () => {
    if (seq !== saveSeq) return;
    img.classList.remove("hidden");
    el("save-title").textContent = "カードを ほぞん しよう!";
    el("save-guide").innerHTML = IS_IOS
      ? "カードを ながおし して<br>「“写真”に追加」を おしてね"
      : "カードを ながおし して<br>「がぞうを ダウンロード」を おしてね";
    if (!IS_IOS) {
      const link = el("save-download");
      link.href = img.src;
      link.classList.remove("hidden");
    }
  };
  img.onerror = () => { if (seq === saveSeq) showSaveError(); };
  img.src = cardImageUrl(id);
}

function showSaveError() {
  el("save-title").textContent = "いまは ほぞん できないよ";
  el("save-guide").textContent = "あとで もういちど ためしてね";
}

function closeSaveSheet() {
  saveSeq++;
  el("save-sheet").classList.add("hidden");
}

el("pcard-save").addEventListener("click", openSaveSheet);
el("save-close").addEventListener("click", closeSaveSheet);


// 最後の1枚を覚える・忘れる・読む(読めない・書けないときは 覚えないだけ)
function saveCard(card) {
  try { localStorage.setItem(CARD_KEY, JSON.stringify(card)); } catch (e) { /* 覚えられなくても 出すのは そのまま */ }
}
function forgetCard() {
  try { localStorage.removeItem(CARD_KEY); } catch (e) { /* なにもしない */ }
}
function savedCard() {
  try {
    const card = JSON.parse(localStorage.getItem(CARD_KEY) || "null");
    return card && card.id ? card : null;
  } catch (e) {
    return null;
  }
}

// ページを開いたとき:最後のカードがあれば 表向きで出す(待機中の代わり)
(() => {
  const card = savedCard();
  if (!card) return;
  setupCard(card, true);
  showView("view-card");
})();
