// 公開版の みんなのカード(2026年12月10日)。cards.json を読んで 一覧にし、押すと 大きく見せる。
// 30秒ごとに 読み直し、新しいカードが来たら 知らせる。#c=<日付-No.> で そのカードを開いた状態から(QR から直接)。
"use strict";

const POLL_MS = 30_000;
const ELEMENT_ICONS = { 火: "🔥", 水: "💧", 草: "🌿", 光: "✨", 雷: "⚡", 闇: "🌙", 風: "🌪️", 土: "🪨", 無: "⚪" };
const ELEMENT_ORDER = ["火", "水", "草", "光", "雷", "闇", "風", "土", "無"];

const $ = (id) => document.getElementById(id);
let cards = [];          // 見せている一覧(新しい順)
let waiting = [];        // 届いたが まだ 一覧に入れていない 新しいカード(下へ スクロールしているとき)
let filter = "";         // タイプで しぼる(空 = すべて)
let viewing = -1;        // 大きく見せている カード(visible() の 何番目か)

function visible() {
  return filter ? cards.filter((c) => c.element === filter) : cards;
}

function noText(no) {
  return "No." + String(no).padStart(4, "0");
}

async function load() {
  const res = await fetch("cards.json?t=" + Date.now(), { cache: "no-store" });
  if (!res.ok) throw new Error(res.status);
  const data = await res.json();
  return Array.isArray(data.cards) ? data.cards : [];
}

function multipleDays(list) {
  return new Set(list.map((c) => c.day)).size > 1;
}

function renderCount() {
  const total = cards.length;
  $("p-count").textContent = total ? `ぜんぶで ${total} まい` : "";
}

function renderFilters() {
  const present = new Set(cards.map((c) => c.element));
  const box = $("p-filters");
  box.textContent = "";
  if (present.size < 2) return;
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
}

function renderGrid(newIds = new Set()) {
  const grid = $("p-grid");
  const list = visible();
  const showDay = multipleDays(cards);
  grid.textContent = "";
  list.forEach((c, i) => {
    const li = document.createElement("li");
    li.className = "p-item" + (newIds.has(c.id) ? " is-new" : "");
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("aria-label", `${noText(c.no)} ${c.name}`);
    const img = document.createElement("img");
    img.src = c.thumb;
    img.alt = c.name;
    img.loading = i < 8 ? "eager" : "lazy";
    img.decoding = "async";
    const label = document.createElement("span");
    label.className = "p-no";
    label.textContent = (showDay ? c.day + " " : "") + noText(c.no);
    b.append(img, label);
    b.addEventListener("click", () => openViewer(i));
    li.append(b);
    grid.append(li);
  });
  $("p-empty").hidden = cards.length > 0;
}

// ---- 大きく見せる ----
function openViewer(index, pushHash = true) {
  const list = visible();
  if (!list[index]) return;
  viewing = index;
  const c = list[index];
  const img = $("p-card");
  img.src = c.card;
  img.alt = `${noText(c.no)} ${c.name}`;
  $("p-prev").disabled = index <= 0;
  $("p-next").disabled = index >= list.length - 1;
  $("p-viewer").hidden = false;
  document.body.classList.add("viewer-open");
  // となりの絵を 先に読む(◀ ▶ が すぐ出るように)
  for (const j of [index - 1, index + 1]) if (list[j]) new Image().src = list[j].card;
  if (pushHash) history.replaceState(null, "", "#c=" + c.id);
}

function closeViewer() {
  viewing = -1;
  $("p-viewer").hidden = true;
  document.body.classList.remove("viewer-open");
  history.replaceState(null, "", location.pathname + location.search);
}

function step(delta) {
  if (viewing < 0) return;
  const next = viewing + delta;
  if (visible()[next]) openViewer(next);
}

$("p-close").addEventListener("click", closeViewer);
$("p-prev").addEventListener("click", () => step(-1));
$("p-next").addEventListener("click", () => step(1));
$("p-viewer").addEventListener("click", (e) => { if (e.target === $("p-viewer")) closeViewer(); });
document.addEventListener("keydown", (e) => {
  if (viewing < 0) return;
  if (e.key === "Escape") closeViewer();
  else if (e.key === "ArrowLeft") step(-1);
  else if (e.key === "ArrowRight") step(1);
});
// 指で 左右に はらうと となりへ
let touchX = null;
$("p-viewer").addEventListener("touchstart", (e) => { touchX = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
$("p-viewer").addEventListener("touchend", (e) => {
  if (touchX === null) return;
  const dx = e.changedTouches[0].clientX - touchX;
  touchX = null;
  if (Math.abs(dx) > 60) step(dx < 0 ? 1 : -1);
});

function openFromHash() {
  const m = /^#c=([\w-]+)$/.exec(location.hash);
  if (!m) return false;
  filter = "";
  const i = visible().findIndex((c) => c.id === m[1]);
  if (i < 0) return false;
  openViewer(i, false);
  return true;
}

// ---- No. で さがす ----
$("p-search").addEventListener("submit", (e) => {
  e.preventDefault();
  const input = $("p-no");
  const digits = input.value.replace(/[^0-9０-９]/g, "").replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xFEE0));
  const msg = $("p-search-msg");
  if (!digits) { msg.textContent = "カードの No. の すうじを いれてね"; return; }
  const no = Number(digits);
  if (filter) { filter = ""; renderFilters(); renderGrid(); }
  const i = visible().findIndex((c) => c.no === no);   // 新しい順なので いちばん新しい日の No.
  if (i < 0) { msg.textContent = `${noText(no)} は まだ ないよ。すこし まってから もういちど さがしてね`; return; }
  msg.textContent = "";
  input.blur();
  openViewer(i);
});

// ---- 新しいカード ----
function showToast(count) {
  const t = $("p-toast");
  t.textContent = `✨ あたらしい カードが ${count} まい!` + (window.scrollY > 200 ? " ▲ みる" : "");
  t.hidden = false;
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => { if (!waiting.length) t.hidden = true; }, 6000);
}

function mergeWaiting() {
  if (!waiting.length) return;
  const ids = new Set(waiting.map((c) => c.id));
  cards = [...waiting, ...cards.filter((c) => !ids.has(c.id))];
  waiting = [];
  renderCount();
  renderFilters();
  renderGrid(ids);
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
      return;
    }
    if (!added.length) return;
    waiting = [...added, ...waiting];
    // いちばん上を見ていて、大きく見せていなければ すぐ入れる。下を見ているときは 知らせだけ(場所が ずれないように)
    if (window.scrollY <= 200 && viewing < 0) mergeWaiting();
    showToast(added.length);
  } catch {
    // つながらないときは だまって 次を待つ(モバイル回線の とぎれ)
  } finally {
    setTimeout(poll, POLL_MS);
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
  openFromHash();
  window.addEventListener("hashchange", () => { if (!openFromHash() && viewing >= 0 && !location.hash) closeViewer(); });
  setTimeout(poll, POLL_MS);
})();
