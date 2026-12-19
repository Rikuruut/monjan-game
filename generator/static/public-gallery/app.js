// 公開版の みんなのカード(2026年12月10日)。cards.json を読んで 一覧にし、押すと 大きく見せる。
// 30秒ごとに 読み直し、新しいカードが来たら 知らせる。#c=<日付-No.> で そのカードを開いた状態から(QR から直接)。
// 大きく見せるとき・名前で しぼったときは 履歴を1つ積むので、スマホの「もどる」で 一覧へ もどる(ページから 出ない)。
// ページの 拡大・縮小は させず、カードを 大きく見せているときだけ 自分で 拡大する(2本指・2回 たたく)。
// cards.json の sources に ほかの PC の ずかんが あれば、その カードも いっしょに 並べる(2026年12月19日。load)。
"use strict";

const POLL_MS = 30_000;
const ELEMENT_ICONS = { 火: "🔥", 水: "💧", 草: "🌿", 光: "✨", 雷: "⚡", 闇: "🌙", 風: "🌪️", 土: "🪨", 無: "⚪" };
const ELEMENT_ORDER = ["火", "水", "草", "光", "雷", "闇", "風", "土", "無"];
const SAVE_HINT = "うまく いかないときは カードを ながおし してね";
const SAVE_PREFETCH_MS = 700;   // 同じカードを これだけ見ていたら ほぞん用の絵を 先に読む(はらって 通りすぎる カードは 読まない)

const $ = (id) => document.getElementById(id);
let cards = [];          // 見せている一覧(新しい順)
let waiting = [];        // 届いたが まだ 一覧に入れていない 新しいカード(下へ スクロールしているとき)
let filter = "";         // タイプで しぼる(空 = すべて)
let query = "";          // 名前で さがした ことば(カタカナに そろえたもの。空 = しぼらない)
let queryShown = "";     // 名前で さがした ことば(入れたまま。帯に 出す)
let viewing = -1;        // 大きく見せている カード(visible() の 何番目か)
let viewerPushed = false; // 大きく見せたときに 履歴を積んだか(積んだなら 閉じるのは history.back())

// 指で さわる 端末か(PC は ほぞんで 共有の画面を 出さず ダウンロード)
const coarsePointer = window.matchMedia("(pointer: coarse)");
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

// ---- しぼりこみ(タイプ・名前) ----
// 名前は ひらがなでも 半角でも さがせるよう、カタカナ・全角に そろえる
function normalizeName(text) {
  return String(text || "")
    .normalize("NFKC")
    .replace(/[ぁ-ゖ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) + 0x60))
    .replace(/[\s・!！?？]/g, "")
    .toLowerCase();
}

// No. で しぼる ことば(ほかの PC の ずかんと まぜると No. が かぶる。2026年12月19日)。
// 名前の ことばは 入力を そろえた ものなので、この 印(制御文字)では 始まらない
const NO_QUERY = "\u0001no";

function matchesQuery(c) {
  if (!query) return true;
  if (query.startsWith(NO_QUERY)) return c.no === Number(query.slice(NO_QUERY.length));
  return normalizeName(c.name).includes(query);
}

function matches(c) {
  return (!filter || c.element === filter) && matchesQuery(c);
}

function visible() {
  return cards.filter(matches);
}

function noText(no) {
  return "No." + String(no).padStart(4, "0");
}

// ほぞん用の絵(JPEG)。古い cards.json で ないときは 見る用の WebP
function saveUrl(c) {
  return c.save || c.card;
}

function cardFileName(c) {
  const ext = /\.jpe?g(\?|$)/.test(saveUrl(c)) ? "jpg" : "webp";
  return `monjan-card-${String(c.no).padStart(4, "0")}.${ext}`;
}

// ---- ほかの PC の ずかんも いっしょに 並べる(2026年12月19日) ----
// cards.json の sources(ほかの ずかんの URL)の cards.json も 読み、カードの 名前(id)に その ずかんの 印(tag)を 付けて まぜる。
// 読むのは 1段だけ(ほかの ずかんの sources は 読まない)。読めなかった ずかんは 前に 読めた 分を 出す
// (モバイル回線の とぎれで カードが 消えたり「あたらしい カード」に なったり しないように)
const SOURCE_TIMEOUT_MS = 8000;
const MAX_SOURCES = 4;
const TAG_RE = /^[a-z0-9]{1,8}$/;
const TIME_RE = /^\d{8}_\d{6}$/;
let ownTag = "";                 // この ずかんの 印(QR の #c= に 付いていたら 外して 探す)
const sourceData = new Map();    // ほかの ずかんの URL → 前に 読めた cards.json

async function fetchCardsJson(base, timeoutMs) {
  const ctrl = new AbortController();
  const timer = timeoutMs ? setTimeout(() => ctrl.abort(), timeoutMs) : 0;
  try {
    const res = await fetch(new URL("cards.json?t=" + Date.now(), base).href,
      { cache: "no-store", credentials: "omit", signal: ctrl.signal });
    if (!res.ok) throw new Error(res.status);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

// 並べる 順の もと(作った 時刻。古い cards.json は 日付だけ)
function timeKey(c) {
  return TIME_RE.test(c.t || "") ? c.t : String(c.id || "").slice(0, 8) + "_000000";
}

// ほかの ずかんの 絵は その ずかんの 中の パスだけ(よその サイトを 指していたら 使わない)
function onSource(base, path) {
  if (typeof path !== "string" || !path) return "";
  try {
    const url = new URL(path, base);
    return url.origin === new URL(base).origin ? url.href : "";
  } catch {
    return "";
  }
}

// ずかんの 印。書いていない ずかんは URL の いちばん前の 名前から(例 monjan-publish.pages.dev → monjanpu)
function sourceTag(data, base, used) {
  let tag = TAG_RE.test(data.tag || "") ? data.tag : "";
  if (!tag) tag = new URL(base).hostname.split(".")[0].toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8) || "x";
  for (let n = 2; used.has(tag); n++) tag = tag.slice(0, 7) + n;
  used.add(tag);
  return tag;
}

async function loadSource(base) {
  try {
    const data = await fetchCardsJson(base, SOURCE_TIMEOUT_MS);
    if (data && typeof data === "object") sourceData.set(base, data);
  } catch {
    // 読めなければ 前に 読めた 分(はじめから 読めなければ なし)
  }
  return sourceData.get(base) || null;
}

// ほかの ずかんの カードを この ずかんで 使う 形に(名前に 印・絵は その ずかんの URL)
function sourceCardsOf(data, base, tag) {
  const list = [];
  for (const c of Array.isArray(data.cards) ? data.cards : []) {
    if (!c || typeof c.id !== "string" || !/^[\w-]+$/.test(c.id)) continue;
    const card = onSource(base, c.card);
    const thumb = onSource(base, c.thumb);
    if (!card || !thumb) continue;
    list.push({ ...c, t: timeKey(c), id: `${c.id}-${tag}`, card, thumb, save: onSource(base, c.save) || card });
  }
  return list;
}

async function load() {
  const res = await fetch("cards.json?t=" + Date.now(), { cache: "no-store" });
  if (!res.ok) throw new Error(res.status);
  const data = await res.json();
  const own = Array.isArray(data.cards) ? data.cards : [];
  ownTag = TAG_RE.test(data.tag || "") ? data.tag : "";
  const sources = (Array.isArray(data.sources) ? data.sources : [])
    .filter((u) => typeof u === "string" && /^https?:\/\//.test(u)).slice(0, MAX_SOURCES);
  if (!sources.length) return own;
  const hide = new Set(Array.isArray(data.hide) ? data.hide : []);
  const loaded = await Promise.all(sources.map(loadSource));
  // 印は sources の 順に 決める(読み終わった 順で 決めると、印が かぶったときに 読み直すたびに 入れかわる)
  const used = new Set(ownTag ? [ownTag] : []);
  const others = [];
  sources.forEach((base, i) => {
    if (loaded[i]) others.push(...sourceCardsOf(loaded[i], base, sourceTag(loaded[i], base, used)));
  });
  // 同じ カード(会場で つないだ 2台目の カードが 両方の ずかんに ある)は 1まいだけ。この ずかんの ものを 残す
  const seen = new Set();
  const merged = [];
  for (const c of [...own, ...others.filter((x) => !hide.has(x.id))]) {
    const key = TIME_RE.test(c.t || "") ? `${c.t}|${c.no}|${c.name}` : "";
    if (key && seen.has(key)) continue;
    if (key) seen.add(key);
    merged.push(c);
  }
  // 新しい順(同じ 時刻なら この ずかんの ものが 先。sort は 順が 変わらない)
  return merged.sort((a, b) => {
    const ka = timeKey(a), kb = timeKey(b);
    return ka < kb ? 1 : ka > kb ? -1 : 0;
  });
}

function renderCount() {
  const total = cards.length;
  $("p-count").textContent = total ? `ぜんぶで ${total} まい` : "";
}

function renderFilters() {
  // 名前で しぼっているときは その中に ある タイプだけ
  const present = new Set(cards.filter(matchesQuery).map((c) => c.element));
  if (filter && !present.has(filter)) filter = "";
  const box = $("p-filters");
  box.textContent = "";
  if (present.size < 2) { updateFilterEdges(); return; }
  const add = (value, label) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.setAttribute("aria-pressed", String(filter === value));
    b.addEventListener("click", () => { filter = value; renderFilters(); renderGrid(); });
    box.append(b);
  };
  add("", "すべて");
  for (const el of ELEMENT_ORDER) if (present.has(el)) add(el, `${ELEMENT_ICONS[el] || ""} ${el}`);
  updateFilterEdges();
}

// タイプの ボタンが 横に はみ出しているとき、続きのある はしを うすく ぼかす(続きがあると 分かるように)
function updateFilterEdges() {
  const box = $("p-filters");
  const more = box.scrollWidth - box.clientWidth;
  box.classList.toggle("more-left", more > 2 && box.scrollLeft > 2);
  box.classList.toggle("more-right", more > 2 && box.scrollLeft < more - 2);
}
$("p-filters").addEventListener("scroll", updateFilterEdges, { passive: true });
window.addEventListener("resize", updateFilterEdges);

function makeItem(c, eager, isNew) {
  const li = document.createElement("li");
  li.className = "p-item" + (isNew ? " is-new" : "");
  li.dataset.id = c.id;
  const b = document.createElement("button");
  b.type = "button";
  b.setAttribute("aria-label", `${noText(c.no)} ${c.name}`);
  const img = document.createElement("img");
  img.src = c.thumb;
  img.alt = c.name;
  img.loading = eager ? "eager" : "lazy";
  img.decoding = "async";
  // 一覧の絵は小さく カードの字が読めないので、No. と 名前を 下に出す(No. は 通し番号なので 日付は出さない)
  const no = document.createElement("span");
  no.className = "p-no";
  no.textContent = noText(c.no);
  const name = document.createElement("span");
  name.className = "p-name";
  name.textContent = c.name;
  b.append(img, no, name);
  // 何番目かは 押したときに 数える(新しいカードが 先頭に 足されても ずれない)
  b.addEventListener("click", () => openViewer(visible().findIndex((x) => x.id === c.id)));
  li.append(b);
  return li;
}

function renderGrid() {
  const grid = $("p-grid");
  grid.textContent = "";
  grid.removeAttribute("aria-busy");
  visible().forEach((c, i) => grid.append(makeItem(c, i < 8, false)));
  $("p-empty").hidden = cards.length > 0;
}

// ---- ほぞん用の絵(押した瞬間に 共有できるよう、しばらく見ていたら 先に読む) ----
const blobs = new Map();   // 絵の URL → Promise<Blob>
function fetchBlob(url) {
  if (!blobs.has(url)) {
    if (blobs.size > 12) blobs.delete(blobs.keys().next().value);   // ためすぎない
    const p = fetch(url).then((r) => { if (!r.ok) throw new Error(r.status); return r.blob(); });
    p.catch(() => blobs.delete(url));
    blobs.set(url, p);
  }
  return blobs.get(url);
}

// ---- 履歴(もどる で 一覧・名前の しぼりこみ へ もどる) ----
// 履歴の state:{ viewer: true }(カードを 開いた)/ { search, shown }(名前で しぼった)
function historyState(extra = {}) {
  return query ? { search: query, shown: queryShown, ...extra } : { ...extra };
}

// ---- 大きく見せる ----
const viewer = $("p-viewer");
const cardBox = $("p-card-box");
const cardImg = $("p-card");
let opener = null;          // 開く前に 選ばれていた要素(閉じたら そこへ もどす)
let prefetchTimer = 0;

// 絵を 読み終わるまでは うすい枠にする(前の カードの 絵が 名前と 食いちがって 見えないように)
function showCardImage(c) {
  const want = new URL(c.card, location.href).href;
  if (cardImg.src !== want) {
    cardBox.classList.add("is-loading");
    cardImg.src = want;
  }
  if (cardImg.complete && cardImg.naturalWidth) cardBox.classList.remove("is-loading");
}
cardImg.addEventListener("load", () => cardBox.classList.remove("is-loading"));
cardImg.addEventListener("error", () => {
  cardBox.classList.remove("is-loading");
  $("p-save-msg").textContent = "カードを よみこめなかったよ。すこし まってから もういちど ひらいてね";
});

// 大きく見せているあいだは うしろの 一覧を 押せない・読み上げない(inert)
function setBackgroundInert(on) {
  for (const el of document.body.children) {
    if (el === viewer || el.tagName === "SCRIPT") continue;
    if (on) el.setAttribute("inert", ""); else el.removeAttribute("inert");
  }
}

// how:"push" = 一覧から開く(履歴を積む)/ "replace" = となりへ(履歴は増やさない)/ "none" = もどる・すすむ で来た
function openViewer(index, how = "push") {
  const list = visible();
  if (!list[index]) return;
  const firstOpen = viewing < 0;
  viewing = index;
  const c = list[index];
  resetZoom();
  showCardImage(c);
  cardImg.alt = `${noText(c.no)} ${c.name}`;
  $("p-viewer-title").textContent = `${noText(c.no)} ${c.name}`;
  $("p-viewer-pos").textContent = `${index + 1} / ${list.length}`;
  $("p-save-msg").textContent = SAVE_HINT;
  $("p-prev").disabled = index <= 0;
  $("p-next").disabled = index >= list.length - 1;
  viewer.hidden = false;
  document.body.classList.add("viewer-open");
  if (firstOpen) {
    opener = document.activeElement;
    setBackgroundInert(true);
    viewer.focus({ preventScroll: true });
  }
  // となりの絵を 先に読む(◀ ▶ が すぐ出るように)
  for (const j of [index - 1, index + 1]) if (list[j]) new Image().src = list[j].card;
  clearTimeout(prefetchTimer);
  prefetchTimer = setTimeout(() => {
    if (visible()[viewing] === c) fetchBlob(saveUrl(c)).catch(() => {});
  }, SAVE_PREFETCH_MS);
  const hash = "#c=" + c.id;
  if (how === "push" && !viewerPushed) {
    history.pushState(historyState({ viewer: true }), "", hash);
    viewerPushed = true;
  } else if (how !== "none") {
    history.replaceState(history.state, "", hash);
  }
}

function closeViewer() {
  if (viewing < 0) return;
  const last = visible()[viewing];
  resetCardMotion();
  resetZoom();
  clearTimeout(prefetchTimer);
  viewing = -1;
  viewerPushed = false;
  viewer.hidden = true;
  document.body.classList.remove("viewer-open");
  setBackgroundInert(false);
  // 最後に 見ていた カードへ もどす(◀ ▶ で 進んだときも)。一覧に なければ 開く前の 要素へ
  const item = last && [...$("p-grid").children].find((li) => li.dataset.id === last.id);
  const target = item ? item.querySelector("button") : opener;
  if (target && document.contains(target)) target.focus({ preventScroll: true });
  opener = null;
}

// × ・Esc・まわりを押す・下へ はらう:履歴を積んでいれば もどる(popstate で閉じる)。積んでいなければ その場で閉じる
function requestClose() {
  if (viewing < 0) return;
  if (viewerPushed) { history.back(); return; }
  closeViewer();
  history.replaceState(historyState(), "", location.pathname + location.search);
}

// ---- カードの 動き(となりへ すべる・下へ はらう) ----
const SLIDE_OUT_MS = 160;
const SLIDE_IN_MS = 220;
const CLOSE_DRAG_PX = 110;   // 下へ これだけ はらって はなすと とじる
let sliding = false;

function hasNeighbor(delta) {
  return viewing >= 0 && !!visible()[viewing + delta];
}

function setCardMotion(transform, opacity, ms, easing = "ease-out") {
  cardBox.style.transition = ms ? `transform ${ms}ms ${easing}, opacity ${ms}ms ${easing}` : "none";
  cardBox.style.transform = transform;
  cardBox.style.opacity = opacity;
}

function resetCardMotion() {
  cardBox.style.transition = "";
  cardBox.style.transform = "";
  cardBox.style.opacity = "";
  viewer.style.removeProperty("--dim");
}

function step(delta) {
  if (sliding || !hasNeighbor(delta)) return;
  if (reduceMotion.matches) { openViewer(viewing + delta, "replace"); return; }
  sliding = true;
  // 押した向きへ 出ていき、反対から 入ってくる(つぎ = 左へ 出る)
  const out = delta > 0 ? -1 : 1;
  setCardMotion(`translateX(${out * 70}%) rotate(${out * 6}deg)`, "0", SLIDE_OUT_MS, "ease-in");
  setTimeout(() => {
    if (viewing < 0) { resetCardMotion(); sliding = false; return; }   // すべるあいだに とじた
    openViewer(viewing + delta, "replace");
    setCardMotion(`translateX(${-out * 40}%)`, "0", 0);
    void cardBox.offsetWidth;   // いまの位置を 確定させてから 動かす
    setCardMotion("translateX(0)", "1", SLIDE_IN_MS);
    setTimeout(() => { resetCardMotion(); sliding = false; }, SLIDE_IN_MS);
  }, SLIDE_OUT_MS);
}

$("p-close").addEventListener("click", requestClose);
$("p-prev").addEventListener("click", () => step(-1));
$("p-next").addEventListener("click", () => step(1));
viewer.addEventListener("click", (e) => { if (e.target === viewer) requestClose(); });
document.addEventListener("keydown", (e) => {
  if (viewing < 0) return;
  if (e.key === "Escape") requestClose();
  else if (e.key === "ArrowLeft") step(-1);
  else if (e.key === "ArrowRight") step(1);
});

// ---- カードの 拡大(2本指で ひろげる・2回 たたく。拡大中は 1本指で 動かす) ----
const ZOOM_MAX = 4;
const ZOOM_TAP = 2.5;
const DOUBLE_TAP_MS = 300;
let zoom = { s: 1, x: 0, y: 0 };

function applyZoom(animate) {
  cardImg.style.transition = animate && !reduceMotion.matches ? "transform 0.22s ease-out" : "none";
  cardImg.style.transform = zoom.s > 1 ? `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.s})` : "";
  cardBox.classList.toggle("is-zoomed", zoom.s > 1);
}

// 絵の はしが 箱の 内側に 入りこまない 範囲に おさえる
function clampZoom() {
  const mx = ((zoom.s - 1) * cardBox.clientWidth) / 2;
  const my = ((zoom.s - 1) * cardBox.clientHeight) / 2;
  zoom.x = Math.max(-mx, Math.min(mx, zoom.x));
  zoom.y = Math.max(-my, Math.min(my, zoom.y));
}

function resetZoom(animate = false) {
  zoom = { s: 1, x: 0, y: 0 };
  applyZoom(animate);
}

// 画面の 点 → 箱の まんなかからの 位置
function boxPoint(clientX, clientY) {
  const r = cardBox.getBoundingClientRect();
  return { x: clientX - (r.left + r.width / 2), y: clientY - (r.top + r.height / 2) };
}

// その点を 中心に 拡大する / もどす
function toggleZoomAt(clientX, clientY) {
  if (zoom.s > 1) { resetZoom(true); return; }
  const p = boxPoint(clientX, clientY);
  zoom = { s: ZOOM_TAP, x: -p.x * (ZOOM_TAP - 1), y: -p.y * (ZOOM_TAP - 1) };
  clampZoom();
  applyZoom(true);
}
// PC の マウスの ダブルクリック。指で 2回 たたいたときも ブラウザが dblclick を 起こすので、
// 指で さわった すぐあとの dblclick は 無視する(2回 切りかわって もとに もどってしまう)
let lastTouchAt = 0;
cardImg.addEventListener("dblclick", (e) => {
  if (Date.now() - lastTouchAt < 1000) return;
  toggleZoomAt(e.clientX, e.clientY);
});

// ---- 指の 動き(カードを 見ているあいだ。ページの スクロール・拡大は viewer の touch-action で 止めてある) ----
let gesture = null;
let lastTap = null;

function touchDistance(t) {
  return Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
}
function touchMid(t) {
  return { x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2 };
}

function startOneFinger(t, target) {
  gesture = {
    mode: zoom.s > 1 ? "pan" : null,
    x: t.clientX, y: t.clientY, dx: 0, dy: 0, moved: false,
    t0: { x: zoom.x, y: zoom.y },
    onCard: cardBox.contains(target),
  };
}

viewer.addEventListener("touchstart", (e) => {
  lastTouchAt = Date.now();
  if (sliding) { gesture = null; return; }
  if (e.touches.length === 2) {
    const mid = touchMid(e.touches);
    resetCardMotion();
    gesture = { mode: "pinch", d0: touchDistance(e.touches), s0: zoom.s, t0: { x: zoom.x, y: zoom.y }, m0: boxPoint(mid.x, mid.y) };
    lastTap = null;
  } else if (e.touches.length === 1) {
    startOneFinger(e.touches[0], e.target);
  }
}, { passive: true });

viewer.addEventListener("touchmove", (e) => {
  if (!gesture) return;
  if (gesture.mode === "pinch") {
    if (e.touches.length !== 2) return;
    const s = Math.max(1, Math.min(ZOOM_MAX, (gesture.s0 * touchDistance(e.touches)) / gesture.d0));
    const mid = touchMid(e.touches);
    const m = boxPoint(mid.x, mid.y);
    // 指の あいだの 点が 同じ 絵の 場所の まま 大きくなるように
    zoom = { s, x: m.x - ((gesture.m0.x - gesture.t0.x) * s) / gesture.s0, y: m.y - ((gesture.m0.y - gesture.t0.y) * s) / gesture.s0 };
    clampZoom();
    applyZoom(false);
    return;
  }
  if (e.touches.length !== 1) return;
  const dx = e.touches[0].clientX - gesture.x;
  const dy = e.touches[0].clientY - gesture.y;
  gesture.dx = dx;
  gesture.dy = dy;
  if (!gesture.moved && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) gesture.moved = true;
  if (!gesture.moved) return;
  if (gesture.mode === "pan") {
    zoom.x = gesture.t0.x + dx;
    zoom.y = gesture.t0.y + dy;
    clampZoom();
    applyZoom(false);
    return;
  }
  if (gesture.mode === null) gesture.mode = Math.abs(dx) > Math.abs(dy) ? "swipe" : dy > 0 ? "down" : "none";
  if (gesture.mode === "swipe") {
    // となりが ない はしでは 重く(先が ないと 分かる)
    const shown = hasNeighbor(dx < 0 ? 1 : -1) || reduceMotion.matches ? dx : dx * 0.3;
    setCardMotion(`translateX(${shown}px) rotate(${shown / 40}deg)`, "1", 0);
  } else if (gesture.mode === "down") {
    const d = Math.max(0, dy);
    setCardMotion(`translateY(${d}px) scale(${1 - Math.min(d, 400) / 2000})`, String(1 - Math.min(d, 300) / 600), 0);
    viewer.style.setProperty("--dim", String(Math.max(0.35, 0.94 - d / 500)));
  }
}, { passive: true });

function endGesture(e) {
  if (!gesture) return;
  // 2本指から 1本だけ はなした:のこりの 指で 動かしつづける
  if (e.touches.length > 0) {
    if (gesture.mode === "pinch" && e.touches.length === 1) startOneFinger(e.touches[0], e.target);
    return;
  }
  const g = gesture;
  gesture = null;
  if (g.mode === "pinch") {
    if (zoom.s < 1.05) resetZoom(true);
    return;
  }
  if (g.mode === "swipe") {
    const delta = g.dx < 0 ? 1 : -1;
    if (Math.abs(g.dx) > 60 && hasNeighbor(delta)) {
      if (reduceMotion.matches) { resetCardMotion(); openViewer(viewing + delta, "replace"); return; }
      step(delta);   // 指の位置から そのまま 出ていく
    } else {
      bounceBack();
    }
    return;
  }
  if (g.mode === "down") {
    if (g.dy > CLOSE_DRAG_PX) requestClose(); else bounceBack();
    return;
  }
  // 動かさずに はなした:カードを 2回 たたくと 拡大 / もどす
  if (!g.moved && g.onCard) {
    const now = Date.now();
    if (lastTap && now - lastTap.t < DOUBLE_TAP_MS && Math.hypot(g.x - lastTap.x, g.y - lastTap.y) < 30) {
      toggleZoomAt(g.x, g.y);
      lastTap = null;
    } else {
      lastTap = { t: now, x: g.x, y: g.y };
    }
  }
}

function bounceBack() {
  setCardMotion("translate(0, 0)", "1", 200);
  viewer.style.removeProperty("--dim");
  setTimeout(() => { if (!gesture && !sliding) resetCardMotion(); }, 200);
}
viewer.addEventListener("touchend", endGesture);
viewer.addEventListener("touchcancel", endGesture);

// iPhone の Safari は viewport の 指定だけでは 2本指の 拡大を 止めないので、ページの 拡大の 合図を 止める
// (カードの 拡大は 上の touch で 自分で している)
for (const type of ["gesturestart", "gesturechange"]) {
  document.addEventListener(type, (e) => e.preventDefault(), { passive: false });
}

// ---- スマホの「もどる」「すすむ」 ----
window.addEventListener("popstate", () => {
  const st = history.state || {};
  syncQuery(st.search || "", st.shown || "");
  if (openFromHash("none")) { viewerPushed = !!st.viewer; return; }
  if (viewing >= 0) closeViewer();
});

function hashId() {
  const m = /^#c=([\w-]+)$/.exec(location.hash);
  if (!m) return null;
  // この ずかんの 印が 付いた 名前(まとめ先の ずかんへの QR <日付-No.>-<印>)は 印を 外して 探す。
  // ほかの ずかんの カードと 同じ 名前なら そちらが 先(印つきの 名前は ほかの ずかんの カードの 名前でもある)
  const id = m[1];
  const suffix = ownTag ? "-" + ownTag : "";
  if (suffix && id.endsWith(suffix) && ![...cards, ...waiting].some((c) => c.id === id)) return id.slice(0, -suffix.length);
  return id;
}

// しぼりこみを 外して ぜんぶの カードに もどす(No. で さがす・QR から 来たとき)
function clearNarrowing() {
  if (!filter && !query) return;
  filter = "";
  setQuery("", "");
}

// QR(カードゲットの「おうちで みる」)で 来たのに、まだ 上がっていない カード(「たたかう!」から 約1分)。
// # を のこしたまま 短い間かくで 読み直し、届いたら 自動で 開く(2026年12月11日)
let pendingId = null;
const PENDING_POLL_MS = 8000;

function openPending() {
  const id = pendingId;
  pendingId = null;
  $("p-search-msg").textContent = "";
  history.replaceState(historyState(), "", location.pathname + location.search);
  if (!visible().some((c) => c.id === id)) clearNarrowing();
  const i = visible().findIndex((c) => c.id === id);
  if (i >= 0) openViewer(i, "push");
}

function openFromHash(how) {
  const id = hashId();
  if (!id) return false;
  if (!visible().some((c) => c.id === id)) clearNarrowing();
  const i = visible().findIndex((c) => c.id === id);
  if (i < 0) return false;
  openViewer(i, how);
  return true;
}

// ---- ほぞん ----
// スマホは 共有の画面(iPhone は「画像を保存」)、PC と 共有できない 端末は ダウンロード。絵は JPEG(Android でも 開ける)
$("p-save").addEventListener("click", async () => {
  const c = visible()[viewing];
  if (!c) return;
  const msg = $("p-save-msg");
  let blob;
  try {
    blob = await fetchBlob(saveUrl(c));
  } catch {
    msg.textContent = "よみこめなかったよ。カードを ながおし してね";
    return;
  }
  const name = cardFileName(c);
  const file = new File([blob], name, { type: blob.type || (name.endsWith(".jpg") ? "image/jpeg" : "image/webp") });
  if (coarsePointer.matches && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      msg.textContent = "「がぞうを ほぞん」を えらぶと しゃしんに はいるよ";
      return;
    } catch (e) {
      if (e && e.name === "AbortError") { msg.textContent = SAVE_HINT; return; }   // 共有の画面を とじた
      if (e && e.name === "NotAllowedError") { msg.textContent = "もういちど おしてね"; return; }   // 読むのに 時間がかかった
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  msg.textContent = coarsePointer.matches ? "ほぞん したよ! しゃしん か ファイル の アプリを みてね" : `「${name}」を ダウンロード したよ`;
});

// ---- さがす(No. か 名前) ----
function setQuery(normalized, shown) {
  query = normalized;
  queryShown = normalized ? shown : "";
  const bar = $("p-result");
  if (query) {
    const n = cards.filter(matchesQuery).length;
    $("p-result-text").textContent = `「${shown}」の カード: ${n} まい`;
    bar.hidden = false;
  } else {
    bar.hidden = true;
  }
  renderFilters();
  renderGrid();
}

// 履歴の 名前に そろえる(もどる・すすむ)。同じなら 作り直さない
function syncQuery(normalized, shown) {
  if (normalized === query) return;
  setQuery(normalized, shown);
  if (!normalized) $("p-no").value = "";
}

$("p-result-clear").addEventListener("click", () => {
  $("p-no").value = "";
  // 名前で しぼったときに 積んだ 履歴が あれば もどる(もどる ボタンと 同じ 動き)
  if (history.state && history.state.search) history.back();
  else setQuery("", "");
});

// 打ちなおしはじめたら「みつからないよ」を 消す
$("p-no").addEventListener("input", () => { $("p-search-msg").textContent = ""; });

$("p-search").addEventListener("submit", (e) => {
  e.preventDefault();
  const input = $("p-no");
  const raw = input.value.trim();
  const msg = $("p-search-msg");
  mergeWaiting();
  if (!raw) { msg.textContent = "カードの No. か なまえを いれてね"; return; }
  // すうじだけ(全角も)なら No. で さがす
  const digits = raw.normalize("NFKC");
  if (/^(no\.?)?\s*[0-9]+$/i.test(digits)) {
    const no = Number(digits.replace(/[^0-9]/g, ""));
    const found = cards.filter((c) => c.no === no);
    if (!found.length) {
      msg.textContent = `${noText(no)} は まだ ないよ。あそんでから 1ぷんくらいで のるので、すこし まってから もういちど さがしてね`;
      return;
    }
    msg.textContent = "";
    input.blur();
    if (found.length === 1) {
      clearNarrowing();
      openViewer(visible().findIndex((c) => c.id === found[0].id));
      return;
    }
    // 同じ No. が 何まいか ある(PC ごとに 数えるので かぶる)ときは その カードだけに しぼる
    filter = "";
    narrowTo(NO_QUERY + no, noText(no));
    return;
  }
  // 名前で さがす(ひらがな・カタカナ・一部だけ でも)
  const q = normalizeName(raw);
  const found = cards.filter((c) => normalizeName(c.name).includes(q));
  if (!found.length) {
    msg.textContent = `「${raw}」の カードは みつからないよ。なまえの 一部だけ(さいしょの 2〜3もじ)でも さがせるよ`;
    return;
  }
  msg.textContent = "";
  input.blur();
  filter = "";
  if (found.length === 1) {
    setQuery("", "");
    openViewer(visible().findIndex((c) => c.id === found[0].id));
    return;
  }
  narrowTo(q, raw);
});

// しぼった 一覧は 履歴に 積む(もどる で ぜんぶの 一覧へ)。しぼっている 最中に さがしなおしたときは 置きかえる
function narrowTo(q, shown) {
  const inSearch = !!(history.state && history.state.search);
  setQuery(q, shown);
  if (inSearch) history.replaceState(historyState(), "", location.pathname + location.search);
  else history.pushState(historyState(), "", location.pathname + location.search);
  $("p-result").scrollIntoView({ block: "start", behavior: reduceMotion.matches ? "auto" : "smooth" });
}

// ---- 下へ スクロールしたら「▲ うえへ」(いちばん 上へ もどるだけ) ----
const TOP_BUTTON_Y = 700;
function onScroll() {
  $("p-top").hidden = window.scrollY < TOP_BUTTON_Y;
  // いちばん 上まで もどったら、待っていた 新しい カードを 一覧に 入れて 知らせを 消す
  if (window.scrollY <= 200 && waiting.length && viewing < 0) {
    mergeWaiting();
    $("p-toast").hidden = true;
  }
}
window.addEventListener("scroll", onScroll, { passive: true });
$("p-top").addEventListener("click", () => {
  window.scrollTo({ top: 0, behavior: reduceMotion.matches ? "auto" : "smooth" });
});

// ---- 新しいカード ----
function showToast(count) {
  const t = $("p-toast");
  t.textContent = `✨ あたらしい カードが ${count} まい!` + (window.scrollY > 200 ? " ▲ みる" : "");
  t.hidden = false;
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => { if (!waiting.length) t.hidden = true; }, 6000);
}

// 届いたカードを 一覧の先頭に 足す(全部を 作り直すと 絵が いったん消えて ちらつくので、足すだけ)
function mergeWaiting() {
  if (!waiting.length) return;
  const added = waiting;
  const ids = new Set(added.map((c) => c.id));
  cards = [...added, ...cards.filter((c) => !ids.has(c.id))];
  waiting = [];
  renderCount();
  renderFilters();
  const grid = $("p-grid");
  [...grid.children].forEach((li) => { if (!li.dataset.id || ids.has(li.dataset.id)) li.remove(); });
  const frag = document.createDocumentFragment();
  for (const c of added.filter(matches)) frag.append(makeItem(c, true, true));
  grid.prepend(frag);
  grid.removeAttribute("aria-busy");
  if (query) $("p-result-text").textContent = `「${queryShown}」の カード: ${cards.filter(matchesQuery).length} まい`;
  $("p-empty").hidden = cards.length > 0;
}

$("p-toast").addEventListener("click", () => {
  mergeWaiting();
  $("p-toast").hidden = true;
  window.scrollTo({ top: 0, behavior: "smooth" });
});

async function poll() {
  try {
    const fresh = await load();
    $("p-error").hidden = true;
    const known = new Set([...cards, ...waiting].map((c) => c.id));
    const freshIds = new Set(fresh.map((c) => c.id));
    const added = fresh.filter((c) => !known.has(c.id));
    const removed = cards.some((c) => !freshIds.has(c.id));
    if (removed && viewing < 0) {   // 隠したカードは 消す(見ているあいだは 待つ)
      cards = fresh;
      waiting = [];
      renderCount(); renderFilters(); renderGrid();
      if (pendingId && cards.some((c) => c.id === pendingId)) openPending();
      return;
    }
    if (!added.length) return;
    waiting = [...added, ...waiting];
    if (pendingId && added.some((c) => c.id === pendingId)) {   // 待っていた カードが 届いた
      mergeWaiting();
      openPending();
      return;
    }
    // いちばん上を見ていて、大きく見せていなければ すぐ入れる。下を見ているときは 知らせだけ(場所が ずれないように)
    if (window.scrollY <= 200 && viewing < 0) mergeWaiting();
    showToast(added.length);
  } catch {
    // つながらないときは だまって 次を待つ(モバイル回線の とぎれ)
  } finally {
    setTimeout(poll, pendingId ? PENDING_POLL_MS : POLL_MS);
  }
}

(async function start() {
  try {
    cards = await load();
  } catch {
    $("p-count").textContent = "";
    $("p-error").hidden = false;
    setTimeout(() => location.reload(), POLL_MS);
    return;
  }
  renderCount();
  renderFilters();
  renderGrid();
  // QR などで #c= から来たら:一覧の履歴の上に カードを積む(もどるで 一覧へ)。
  // 読みこみ直したときに 前の 名前の しぼりこみが 履歴に のこっていれば もどす
  const st = history.state || {};
  if (st.search) setQuery(st.search, st.shown || st.search);
  const id = hashId();
  if (id) {
    pendingId = id;
    if (cards.some((c) => c.id === id)) openPending();
    else $("p-search-msg").textContent = "きみの カードを とどけているよ! とどいたら ひらくから、このまま まってね";
  }
  setTimeout(poll, pendingId ? PENDING_POLL_MS : POLL_MS);
})();
