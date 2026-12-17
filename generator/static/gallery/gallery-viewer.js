// 詳細と開発者メニューで、印刷用ページの同じカードを表示する。
export function cardViewUrl(id) {
  return `/card?id=${encodeURIComponent(id)}&embed=1`;
}

export function createCardViewer({ showRecord, onMove, onClose }) {
  const viewerEl = document.getElementById("g-viewer");
  const cardEl = document.getElementById("g-card");
  const devEl = document.getElementById("g-dev");
  const prevEl = document.getElementById("g-prev");
  const nextEl = document.getElementById("g-next");
  const closeEl = document.getElementById("g-close");
  if (showRecord) {
    viewerEl.classList.add("g-viewer--record");
    closeEl.textContent = "← 一覧に戻る";
  }
  let current = null;

  function open(monster, index, total) {
    if (!monster) return;
    current = monster;
    cardEl.src = cardViewUrl(monster.id);
    viewerEl.hidden = false;
    document.body.classList.add("viewer-open");
    prevEl.disabled = index <= 0;
    nextEl.disabled = index >= total - 1;
    if (showRecord) showDetail(monster);
  }

  function close() {
    current = null;
    viewerEl.hidden = true;
    cardEl.src = "about:blank";
    document.body.classList.remove("viewer-open");
    onClose();
  }

  prevEl.addEventListener("click", () => onMove(-1));
  nextEl.addEventListener("click", () => onMove(1));
  closeEl.addEventListener("click", close);
  // カードの外(暗いところ)を押しても とじる
  viewerEl.addEventListener("click", (e) => {
    if (e.target === viewerEl) close();
  });

  // 開発者向け:作り方の記録
  async function showDetail(m) {
    devEl.hidden = false;
    devEl.textContent = "よみこみ中…";
    try {
      const res = await fetch(`/api/gallery-detail/${encodeURIComponent(m.id)}`, { cache: "no-store" });
      if (!res.ok) throw new Error(res.status);
      const d = await res.json();
      if (current?.id !== m.id) return;   // 読むあいだに となりへ移った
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

  return { open, close, get current() { return current; } };
}
