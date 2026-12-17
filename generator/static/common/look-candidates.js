// 誕生前後に届くすがたの候補を管理し、読み込み済みの絵を一覧に出す。
function createLookCandidates({ state, onChange }) {
  // looks[i] = { index(0 = 1枚目), url, status: "wait" | "ready" | "failed" }
  state.looks = [];

  function lookReady(look) { return !!look && look.status === "ready"; }
  function visibleLooks() { return state.looks.filter((l) => l && l.status !== "failed"); }

  // 候補の絵を 先に読みこんでから「描けた」にする(枠に すぐ出せるように)
  function setLook(index, url, status) {
    const look = state.looks[index] || (state.looks[index] = { index, url, status: "wait" });
    if (url) look.url = url;
    if (status === "failed") { look.status = "failed"; onChange(); return; }
    if (status !== "ready" || look.status === "ready") return;
    const img = new Image();
    img.onload = () => { if (state.looks[index] === look && look.status !== "failed") { look.status = "ready"; onChange(); } };
    img.onerror = () => { if (state.looks[index] === look) { look.status = "failed"; onChange(); } };
    img.src = look.url;
  }

  // サーバーからの知らせ(候補が 描けた / 描けなかった)。誕生の前に届いても 覚えておく
  function onCandidate(msg) {
    if (!msg.photo_id || msg.photo_id !== state.photoId) return;
    setLook(msg.index, msg.image_url, msg.ok ? "ready" : "failed");
  }

  // 1枚目の結果から 並びを用意する(先に届いた候補は そのまま)
  function prepareLooks(data) {
    const count = Number(data.candidates) || 0;
    const urls = data.candidate_urls || [];
    state.looks[0] = { index: 0, url: urls[0] || data.monster_url, status: "ready" };
    for (let i = 1; i <= count; i += 1) {
      if (!state.looks[i]) state.looks[i] = { index: i, url: urls[i] || "", status: "wait" };
    }
    state.looks.length = count + 1;
    return count;
  }

  function expirePending() {
    for (const look of state.looks) {
      if (look && look.status === "wait") look.status = "failed";
    }
    onChange();
  }

  function renderList(looks, { cursor, armed, done }) {
    const ul = el("look-list");
    if (ul) {
      // 枠の数が変わったときだけ 作り直す(毎回作ると 絵が ちらつく)
      if (ul.children.length !== looks.length || [...ul.children].some((li, i) => li.dataset.index !== String(looks[i].index))) {
        ul.innerHTML = "";
        looks.forEach((look) => {
          const li = document.createElement("li");
          li.dataset.index = look.index;
          const img = document.createElement("img");
          img.alt = "";
          img.draggable = false;
          const wait = document.createElement("span");
          wait.className = "look-wait";
          wait.textContent = "かいているよ…";
          li.append(img, wait);
          if (look.index === 0) {
            const tag = document.createElement("span");
            tag.className = "look-tag";
            tag.textContent = "いまの すがた";
            li.appendChild(tag);
          }
          ul.appendChild(li);
        });
      }
      [...ul.children].forEach((li, i) => {
        const look = looks[i];
        const img = li.querySelector("img");
        if (lookReady(look) && img.getAttribute("src") !== look.url) img.src = look.url;
        li.classList.toggle("pending", !lookReady(look));
        li.classList.toggle("cursor", i === cursor);
        li.classList.toggle("armed", i === cursor && armed);
        li.classList.toggle("chosen", done && look.index === state.chosenLook);
      });
    }
  }

  function clear() {
    state.looks = [];
    state.chosenLook = null;
    const ul = el("look-list");
    if (ul) ul.innerHTML = "";
  }

  return { prepareLooks, setLook, onCandidate, visibleLooks, lookReady, expirePending, renderList, clear };
}
