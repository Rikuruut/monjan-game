// 体験版(ポートフォリオのサイト用)の つなぎ。core.js のあとに読む。
//
// 合体・誕生の画面は 展示版の部品(generator/static/common/・themes/fusion/)を そのまま使い、
// 展示版で dev.js・boot.js・サーバーが受け持つ所だけを ここで差しかえる:
//   ・えらぶ画面(s1)と、選んだたまごの中身(eggs.js)
//   ・サーバーの知らせ(progress)の代わり。順番は 展示版の見本(dev.js の runManualFusion)と同じ
//   ・3色のボタンの代わりの キー(← → Enter)と、その言葉
// サーバーも API も使わない。仕様は design/portfolio-demo.md

// ---- 展示版の dev.js が持っている関数の代わり(core.js から呼ばれる)----
const demoTimers = [];
function readAutoplay() { return { on: false }; }
function demoName() { return ""; }
function showDevError(message) { if (message) console.warn("[体験版]", message); }
function showDevResult() {}
function stopTestPlay() { demoTimers.splice(0).forEach(clearTimeout); }

// ---- 通信の口をふさぐ。動物の絵だけ 手元の一覧で答え、ほかは どこにも送らない ----
fetchJson = (url) => url === "/api/animals"
  ? Promise.resolve({ categories: [{ animals: window.MONJAN_EGGS.map((egg) => ({ name: egg.animal, image: egg.animalImage })) }] })
  : Promise.reject(new Error("体験版は通信しません: " + url));
postForm = (url) => Promise.reject(new Error("体験版は通信しません: " + url));

(() => {
  const EGGS = window.MONJAN_EGGS;
  const LOCKED = EGGS.length;        // 棚のいちばん右(展示版の紹介)
  const MIX_MS = 2500;               // 「ゾウ × やかん = ?」を見せる時間(押せば すぐ がったい)
  const DRAW_SECONDS = 20;           // 進み具合のバーの速さ(展示版の「絵ができるまでの目安」)
  const IDLE_FINISH_MS = 10000;      // 一度も押さないとき。このあと 4秒の仕上げが自動で入り 約15秒で割れはじめる
  const PLAY_FINISH_MS = 19000;      // 連打しているとき(満タンになれば これより早く)
  const FULL_BEAT_MS = 1500;         // 満タンを見せてから 仕上げるまで
  const touch = matchMedia("(hover: none) and (pointer: coarse)").matches;
  document.documentElement.classList.toggle("touch", touch);

  let cursor = 0;
  let egg = null;
  let born = false;
  const later = (ms, fn) => demoTimers.push(setTimeout(fn, ms));

  // ---- えらぶ画面 ----
  const shelf = el("egg-shelf");
  const dialog = el("full-version");
  const make = (tag, className, text) => {
    const node = document.createElement(tag);
    node.className = className;
    if (text) node.textContent = text;
    return node;
  };
  const picture = (className, src) => {
    const img = make("img", className);
    img.alt = "";
    img.draggable = false;
    img.src = src;
    return img;
  };
  const decideHint = () => {
    const hint = make("span", "egg-slot__hint");
    hint.append(...(touch ? ["もう一度タップ"] : [make("kbd", "key-cap", "Enter"), "で決定"]));
    return hint;
  };

  const slots = [...EGGS, null].map((item, i) => {
    const slot = make("div", item ? "egg-slot" : "egg-slot egg-slot--locked");
    slot.id = "egg-" + i;
    slot.setAttribute("role", "option");
    slot.setAttribute("aria-label", item
      ? item.animal + " かける " + item.object + "。何が生まれるかは秘密"
      : "きみの物 かける 好きな動物。展示版だけの遊び。説明を開く");
    const shell = make("span", "egg-slot__egg");
    shell.append(picture("egg-slot__shell", "/static/themes/fusion/eggs/base.webp"), make("span", "egg-slot__q", item ? "?" : "📷"));
    const pair = make("span", "egg-slot__pair");
    if (item) pair.append(picture("", item.animalImage), make("i", "", "×"), picture("", item.objectImage));
    else pair.append(make("span", "egg-slot__lock", "🔒 展示版で遊べます"));
    slot.append(shell, pair,
      make("b", "egg-slot__name", item ? item.animal + " × " + item.object : "きみの物 × 好きな動物"), decideHint());
    slot.addEventListener("click", () => {
      if (state.scene !== "s1") return;
      if (i !== cursor) moveTo(i);
      else press("center");
    });
    shelf.append(slot);
    return slot;
  });

  function showCursor() {
    slots.forEach((slot, i) => {
      slot.setAttribute("aria-selected", String(i === cursor));
      slot.tabIndex = i === cursor ? 0 : -1;
    });
  }
  function moveTo(i) {
    cursor = Math.max(0, Math.min(LOCKED, i));
    showCursor();
    slots[cursor].focus({ preventScroll: true });
    sound("tick");
    renderControls();
  }

  function decide() {
    if (cursor === LOCKED) { dialog.showModal(); return; }
    choose(EGGS[cursor]);
  }

  // 紹介の窓のなかの キーは 窓だけで使う(うしろの たまごを動かさない)。開いた Enter の押しっぱなしでは 閉じない
  dialog.addEventListener("keydown", (ev) => {
    ev.stopPropagation();
    if (ev.repeat) ev.preventDefault();
  });
  dialog.addEventListener("close", () => sound("press"));
  // 窓の外を押したら閉じる(closedby="any")。まだ使えないブラウザでは 押した場所で見分ける
  if (!("closedBy" in HTMLDialogElement.prototype)) {
    dialog.addEventListener("click", (ev) => {
      if (!ev.detail) return;   // キーで押したボタンは 場所を持たない
      const box = dialog.getBoundingClientRect();
      const inside = ev.clientX >= box.left && ev.clientX <= box.right && ev.clientY >= box.top && ev.clientY <= box.bottom;
      if (!inside) dialog.close();
    });
  }

  // ---- タイトル。押すまで 音は鳴らない(ブラウザの決まり)ので、「スタート！」から 音が入る ----
  let title = el("title-screen");
  let intro = window.monjanIntro;   // タイトルの つぎの モンモンの説明(intro.js)。バトルから もどったときは ない
  let starting = false;
  function start() {
    if (starting) return;
    starting = true;
    sound("start");
    monjanCurtain.swap(() => {
      title.remove();
      title = null;
      intro.open(showShelf, renderControls);
    });
  }
  function showShelf() {
    monjanCurtain.swap(() => {
      intro.remove();
      intro = null;
      renderControls();
      slots[cursor].focus({ preventScroll: true });
    });
  }
  if (title) title.addEventListener("click", () => press("center"));

  // ---- えらぶ → あわせる → がったい → たんじょう ----
  async function choose(picked) {
    egg = picked;
    born = false;
    monjanSong.fusion();
    state.photoId = "demo";
    state.animal = egg.animal;
    state.mood = "cool";
    captureScreen.showPhoto(egg.objectImage);
    stage.querySelector(".orb-left .tag").textContent = egg.object;
    el("from-object").src = egg.objectImage;
    el("from-object-name").textContent = egg.object;
    el("from-animal").src = egg.animalImage;
    el("from-animal-name").textContent = egg.animal;
    new Image().src = "/static/battle/backgrounds/fantasy-title-soft.webp";   // がったいの はじめの お手本の背景
    monjanFonts("site");
    const run = fusionRun;
    await setScene("s2");
    if (run === fusionRun) later(MIX_MS, fuse);
  }

  async function fuse() {
    if (state.scene !== "s2" || state.generating) return;
    stopTestPlay();
    const run = fusionRun;
    await beginFusion();
    if (run !== fusionRun) return;
    onProgress({ stage: "drawing", expected_seconds: DRAW_SECONDS, element: egg.element });
    const started = performance.now();
    let limit = PLAY_FINISH_MS;
    (function wait() {
      const passed = performance.now() - started;
      if (state.power >= 100) limit = Math.min(limit, passed + FULL_BEAT_MS);
      if (passed < (state.powerPeak > 0 ? limit : IDLE_FINISH_MS)) later(200, wait);
      else hatch(run);
    })();
  }

  async function hatch(run) {
    const shown = await birthScreen.show({
      monster_url: egg.image,
      monster: { element: egg.element, object_name: egg.object, description: egg.description },
      settings: { animal: egg.animal },
    });
    if (!shown || run !== fusionRun) return;
    born = true;
    // 名前は「???」で生まれて、ここで名のる(テーマが #card-name の pop を見て「〇〇!!」と出す)
    state.chosenName = egg.name;
    el("card-name").textContent = egg.name;
    replayAnimation(el("card-name"), "pop");
    stage.classList.add("born-done");
    renderControls();
  }

  function backToShelf() {
    born = false;
    stage.classList.remove("born-done");
    monjanSong.title();
    restart();
  }

  // バトルは 別のページ(demo/battle/)。展示版と同じ 葉のカーテンで移る
  let leaving = false;
  function fight() {
    if (leaving) return;
    leaving = true;
    const url = "battle/?egg=" + egg.id;
    if (window.monjanCurtain) window.monjanCurtain.leave(url);
    else location.href = url;
  }
  // ブラウザの「もどる」で 前の画面のまま 出てきたら、えらぶ所から
  addEventListener("pageshow", (ev) => { if (ev.persisted) location.reload(); });

  // ---- 場面ごとの 見出しとボタン ----
  const WAIT = { left: null, center: { label: "待ってね", disabled: true }, right: null };
  captureScreen.headlineFor = (scene) => scene === "s1"
    ? "何が生まれる？ たまごを選んでね"
    : egg.animal + " × " + egg.object + " = ?";
  captureScreen.buttonsFor = (scene) => title
    ? { left: null, center: { label: "スタート！", quiet: true, action: start }, right: null }
    : intro
    ? {
      left: { label: "戻る", quiet: true, disabled: intro.page === 0, action: intro.back },
      center: { label: intro.ready() ? "始める！" : "次へ", quiet: true, action: intro.next },
      right: { label: intro.ready() ? "始める！" : "次へ", quiet: true, action: intro.next },
    }
    : scene === "s1"
    ? {
      left: { label: "", quiet: true, disabled: cursor === 0, action: () => moveTo(cursor - 1) },
      center: { label: cursor === LOCKED ? "くわしく見る" : "決定", action: decide },
      right: { label: "", quiet: true, disabled: cursor === LOCKED, action: () => moveTo(cursor + 1) },
    }
    : { left: null, center: { label: "合体！", action: fuse }, right: null };
  resultScreen.headline = () => "";
  resultScreen.buttons = () => born
    ? {
      left: { label: "ほかのたまご", action: backToShelf },
      center: { label: "戦う！", action: fight },
      right: null,
    }
    : WAIT;

  // 「いろ」「ボタン」の言葉を キーの言葉に
  const words = touch
    ? { "同じ色を連打！": "光ったボタンを連打！", "あと少し！ どの色でも連打！": "あと少し！ どのボタンでも連打！" }
    : { "同じ色を連打！": "光ったキーを連打！", "あと少し！ どの色でも連打！": "あと少し！ どのキーでも連打！" };
  const fusionHeadline = fusionScreen.headline;
  words["ボタンを連打！ パワーをためよう"] = "何が生まれるかな…？";   // 卵が出るまでの一瞬だけの言葉
  fusionScreen.headline = () => { const text = fusionHeadline(); return words[text] || text; };
  const KEY_NAMES = { left: "左の矢印キー", center: "Enterキー", right: "右の矢印キー" };
  const KEY_ACTIONS = { left: "前のたまご", right: "次のたまご" };
  fusionScreen.padLabel = (pos, label) =>
    KEY_NAMES[pos] + " " + (label || (state.scene === "s1" && KEY_ACTIONS[pos]) || "");
  if (touch) {
    document.querySelector(".mash-guide .intro__mark").textContent = "光ったボタン";
    el("knob-glyph-center").innerHTML = '<text class="glyph-text" x="50" y="65" text-anchor="middle" font-size="44">OK</text>';
  }

  // ---- はじめる ----
  captureScreen.loadAnimals();
  showCursor();
  renderScene("s1");
})();
