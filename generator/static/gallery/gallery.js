// みんなのカード(/gallery。2026年12月3日)。
// 会場のノートPC の outputs/ にある 子供のモンスターを 新しい順に並べ、押すと 印刷と同じカードを 大きく見せる。
//   一覧:/api/gallery(app/gallery.py。60件ずつ。「もっと みる」で つづき)・絵は /api/gallery-thumb/<フォルダ>(小さな WebP)
//   カード:/card?id=<フォルダ>&embed=1(static/card/)
//   ?dev=1:大きく見せたとき 横に 作り方の記録(/api/gallery-detail/<フォルダ>。画像のプロンプトなど)
//   ?open=<フォルダ名>:そのカードを 大きく見せた状態から
//   ?from=title:PC のタイトルの → から来た(「もどる」で /battle/ へ。90秒 押されなければ 自動で もどる)
//   ?from=phone:スマホの重ね窓(phone.js)の中(「もどる」で 親のページに 閉じてと知らせる)
// 操作は タップ・クリックと、会場の3つのボタン(← / Enter・Space / →)だけで できる
"use strict";

const params = new URLSearchParams(location.search);
const DEV = params.get("dev") === "1";
const PAGE = 60;
const FROM = params.get("from");
const HAS_BACK = FROM === "title" || FROM === "phone";
// PC で 放っておかれたら タイトルへ もどる(キオスクが 一覧のまま止まらないように)
const IDLE_BACK_MS = 90_000;

// タイプのアイコン(card.js の ELEMENT_LABELS と同じ)
const ELEMENT_ICONS = {
  "火": "🔥", "水": "💧", "草": "🌿", "光": "✨", "雷": "⚡", "闇": "🌙", "風": "🌪️", "土": "🪨", "無": "⚪",
};

const gridEl = document.getElementById("g-grid");
const countEl = document.getElementById("g-count");
const moreEl = document.getElementById("g-more");
const viewerEl = document.getElementById("g-viewer");
const cardEl = document.getElementById("g-card");
const devEl = document.getElementById("g-dev");
const prevEl = document.getElementById("g-prev");
const nextEl = document.getElementById("g-next");
const backEl = document.getElementById("g-back");

const monsters = [];   // 読んだぶん(新しい順)
let total = 0;
let cursor = 0;        // ← → で えらんでいる位置(-1 = 「もどる」)
let viewing = -1;      // 大きく見せている位置(-1 = 一覧)
let loading = null;

// ---- キオスク・スマホで 選択・長押しのメニュー・ドラッグを止める(開発者向けの欄の中は ふつう) ----
for (const type of ["contextmenu", "dragstart", "selectstart"]) {
  document.addEventListener(type, (e) => {
    if (!(e.target instanceof Element && e.target.closest(".g-dev"))) e.preventDefault();
  });
}

function noLabel(m) {
  return "No." + String(m.no).padStart(4, "0");
}

function tileOf(m, index) {
  const li = document.createElement("li");
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "g-tile";
  btn.dataset.element = m.element;
  btn.dataset.index = String(index);
  btn.setAttribute("aria-label", `${m.name}(${noLabel(m)})`);

  const img = document.createElement("img");
  img.className = "g-thumb";
  img.src = m.thumb;
  img.alt = "";
  img.loading = "lazy";
  img.decoding = "async";

  const info = document.createElement("div");
  info.className = "g-info";
  const meta = document.createElement("div");
  meta.className = "g-meta";
  const no = document.createElement("span");
  no.textContent = `${m.day} ${noLabel(m)}`;
  const el = document.createElement("span");
  el.textContent = ELEMENT_ICONS[m.element] || "";
  meta.append(no, el);
  const name = document.createElement("p");
  name.className = "g-name";
  name.textContent = m.name;
  const recipe = document.createElement("p");
  recipe.className = "g-recipe";
  recipe.textContent = [m.animal, m.object].filter(Boolean).join(" × ");
  info.append(meta, name, recipe);

  btn.append(img, info);
  btn.addEventListener("click", () => {
    setCursor(index, false);
    openViewer(index);
  });
  li.append(btn);
  return li;
}

async function loadMore() {
  if (loading) return loading;
  loading = (async () => {
    try {
      const res = await fetch(`/api/gallery?offset=${monsters.length}&limit=${PAGE}`, { cache: "no-store" });
      if (!res.ok) throw new Error(res.status);
      const data = await res.json();
      total = data.total;
      const start = monsters.length;
      data.monsters.forEach((m, i) => {
        monsters.push(m);
        gridEl.append(tileOf(m, start + i));
      });
      countEl.textContent = total ? `ぜんぶで ${total} たい` : "";
      document.getElementById("g-empty").hidden = total > 0;
      moreEl.hidden = monsters.length >= total;
    } catch (e) {
      console.warn("一覧を読めませんでした", e);
      document.getElementById("g-error").hidden = false;
    } finally {
      loading = null;
    }
  })();
  return loading;
}
moreEl.addEventListener("click", () => loadMore());

function tileAt(index) {
  return gridEl.querySelector(`.g-tile[data-index="${index}"]`);
}

function setCursor(index, scroll = true) {
  document.querySelector(".is-cursor")?.classList.remove("is-cursor");
  // 先頭のカードで ← を押すと「もどる」へ(大きく見せているあいだは カードだけ)
  const min = HAS_BACK && viewing < 0 ? -1 : 0;
  cursor = Math.max(min, Math.min(index, monsters.length - 1));
  const target = cursor < 0 ? backEl : tileAt(cursor);
  if (!target) return;
  target.classList.add("is-cursor");
  if (scroll) target.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

// 端まで来たら つづきを読む(会場のボタンでも ぜんぶ見られるように)
async function moveCursor(step) {
  let next = cursor + step;
  if (next >= monsters.length && monsters.length < total) {
    await loadMore();
  }
  if (viewing >= 0) {
    next = Math.max(0, Math.min(next, monsters.length - 1));
    if (next !== viewing) openViewer(next);
    setCursor(next, false);
  } else {
    setCursor(next);
  }
}

// ---- 大きく見せる ----
function openViewer(index) {
  const m = monsters[index];
  if (!m) return;
  viewing = index;
  cardEl.src = `/card?id=${encodeURIComponent(m.id)}&embed=1`;
  viewerEl.hidden = false;
  document.body.classList.add("viewer-open");
  prevEl.disabled = index <= 0;
  nextEl.disabled = index >= total - 1;
  if (DEV) showDetail(m);
}

function closeViewer() {
  viewing = -1;
  viewerEl.hidden = true;
  cardEl.src = "about:blank";
  document.body.classList.remove("viewer-open");
  setCursor(cursor);
}

prevEl.addEventListener("click", () => moveCursor(-1));
nextEl.addEventListener("click", () => moveCursor(1));
document.getElementById("g-close").addEventListener("click", closeViewer);
// カードの外(暗いところ)を押しても とじる
viewerEl.addEventListener("click", (e) => {
  if (e.target === viewerEl) closeViewer();
});

// 開発者向け:作り方の記録
async function showDetail(m) {
  devEl.hidden = false;
  devEl.textContent = "よみこみ中…";
  try {
    const res = await fetch(`/api/gallery-detail/${encodeURIComponent(m.id)}`, { cache: "no-store" });
    if (!res.ok) throw new Error(res.status);
    const d = await res.json();
    if (monsters[viewing]?.id !== m.id) return;   // 読むあいだに となりへ移った
    devEl.textContent = "";
    const section = (title, text) => {
      const h = document.createElement("h2");
      h.textContent = title;
      const pre = document.createElement("pre");
      pre.textContent = text;
      devEl.append(h, pre);
    };
    section("フォルダ", `${d.id}(${d.created_at})${d.cost_yen != null ? ` 約${Number(d.cost_yen).toFixed(1)}円` : ""}`);
    section("説明", d.description || "(なし)");
    section("画像のプロンプト", d.image_prompt || "(なし)");
    section("design_plan", JSON.stringify(d.design_plan, null, 2));
    section("settings", JSON.stringify(d.settings, null, 2));
  } catch (e) {
    devEl.textContent = "記録を読めませんでした";
  }
}

// ---- もどる ----
function goBack() {
  if (FROM === "title") {
    // 葉のカーテン(common/curtain.js)で 閉じてから タイトルへ。読めていなければ すぐ移る
    if (window.monjanCurtain) window.monjanCurtain.leave("/battle/");
    else location.href = "/battle/";
  } else if (FROM === "phone") {
    window.parent.postMessage({ type: "monjan-gallery-close" }, location.origin);
  }
}
if (HAS_BACK) {
  backEl.hidden = false;
  backEl.textContent = FROM === "title" ? "◀ タイトルへ" : "◀ もどる";
  backEl.addEventListener("click", goBack);
}

// PC(タイトルから来たとき)だけ:何も押されないまま 90秒たったら タイトルへ
let idleTimer = 0;
function resetIdle() {
  if (FROM !== "title") return;
  clearTimeout(idleTimer);
  idleTimer = setTimeout(goBack, IDLE_BACK_MS);
}
for (const type of ["keydown", "pointerdown", "wheel", "touchmove"]) {
  document.addEventListener(type, resetIdle, { passive: true });
}
resetIdle();

// ---- 会場の3つのボタン(キー)----
document.addEventListener("keydown", (e) => {
  if (e.target instanceof Element && e.target.closest(".g-dev")) return;
  const key = e.key;
  let handled = true;
  if (key === "ArrowLeft") moveCursor(-1);
  else if (key === "ArrowRight") moveCursor(1);
  else if (key === "Enter" || key === " ") {
    if (viewing >= 0) closeViewer();
    else if (cursor < 0) goBack();
    else openViewer(cursor);
  } else if (key === "Escape" && viewing >= 0) closeViewer();
  else handled = false;
  if (handled) {
    e.preventDefault();
    document.body.classList.add("keys");
    if (viewing < 0) setCursor(cursor);
  }
});
// タップ・マウスに もどったら カーソルの光と キーの案内を消す
document.addEventListener("pointerdown", () => {
  document.body.classList.remove("keys");
  if (viewing < 0) document.querySelector(".is-cursor")?.classList.remove("is-cursor");
});

// ?open=<フォルダ名>:そのカードを 大きく見せた状態から はじめる(はじめの60件の中にあるときだけ)
loadMore().then(() => {
  // カードが1枚もないときは はじめから「もどる」に
  if (!monsters.length && HAS_BACK) cursor = -1;
  const index = monsters.findIndex((m) => m.id === params.get("open"));
  if (index >= 0) {
    setCursor(index, false);
    openViewer(index);
  }
});
