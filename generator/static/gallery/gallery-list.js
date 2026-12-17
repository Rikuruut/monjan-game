// 会場の一覧。カードを開く操作は呼び出し元へ渡し、ここではデータとタイルを同じ順番で追加する。
const PAGE = 60;

// タイプのアイコン(card.js の ELEMENT_LABELS と同じ)
const ELEMENT_ICONS = {
  "火": "🔥", "水": "💧", "草": "🌿", "光": "✨", "雷": "⚡", "闇": "🌙", "風": "🌪️", "土": "🪨", "無": "⚪",
};

export function noLabel(m) {
  // PC 2台で 2台目の「番号まち」(1台目から まだ No. が 届いていない)は null
  return "No." + (Number.isInteger(m.no) ? String(m.no).padStart(4, "0") : "----");
}

function tileOf(m, index, onSelect) {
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
  btn.addEventListener("click", () => onSelect(index));
  li.append(btn);
  return li;
}

export function createGalleryList(onSelect) {
  const gridEl = document.getElementById("g-grid");
  const countEl = document.getElementById("g-count");
  const moreEl = document.getElementById("g-more");
  const monsters = [];
  let total = 0;
  let loading = null;

  async function appendPage() {
    try {
      const res = await fetch(`/api/gallery?offset=${monsters.length}&limit=${PAGE}`, { cache: "no-store" });
      if (!res.ok) throw new Error(res.status);
      const data = await res.json();
      total = data.total;
      const start = monsters.length;
      data.monsters.forEach((m, i) => {
        monsters.push(m);
        gridEl.append(tileOf(m, start + i, onSelect));
      });
      countEl.textContent = total ? `ぜんぶで ${total} たい` : "";
      document.getElementById("g-empty").hidden = total > 0;
      moreEl.hidden = monsters.length >= total;
    } catch (e) {
      console.warn("一覧を読めませんでした", e);
      document.getElementById("g-error").hidden = false;
    }
  }

  // 「もっと みる」と右ボタンが重なっても、同じページを二重に追加しない。
  function loadMore() {
    loading ??= appendPage().finally(() => { loading = null; });
    return loading;
  }
  moreEl.addEventListener("click", loadMore);

  function tileAt(index) {
    return gridEl.querySelector(`.g-tile[data-index="${index}"]`);
  }

  return { monsters, get total() { return total; }, loadMore, tileAt };
}
