// 撮影画面のカードの識別、プレビュー、ブラウザ印刷、バトル開始時の印刷依頼。
function createCardOutput({ state, toast, demoName, isAutoplay }) {
  // いまのモンスターのカードの id。テストプレイ・見本(写真の ID がない)は demo
  function cardId() {
    const id = state.photoId || "";
    return /^[0-9a-f]{32}$/.test(id) ? id : "demo";
  }

  // 見本(demo)のモンスターの名前(テストプレイで選んだことにした名前。なければ見本の名前)
  function shownDemoName() { return state.chosenName || demoName(); }

  function cardUrl(id, extra = "") {
    const name = id === "demo" ? "&name=" + encodeURIComponent(shownDemoName()) : "";
    return "/card?id=" + encodeURIComponent(id) + name + extra;
  }

  // カードの PDF を outputs/<フォルダ>/card.pdf に残す(見本は残さない)。終わるまで画面は待たない
  function saveCardPdf(id) {
    if (id === "demo") return Promise.resolve(null);
    return fetchJson("/api/card-pdf/" + encodeURIComponent(id), { method: "POST" })
      .catch((e) => ({ ok: false, error: String(e) }));
  }

  // カードを、いまの画面の上に重ねて見せる(開発者メニュー用)。
  // ※ 2026年11月9日:はじめは新しいタブで開いていたが、キオスクにはタブの切りかえがなく、戻れなかった。
  //   閉じるのは「とじる」・外側のクリック・どのキーでも(カードの中でキーを押したときは card.js が知らせてくる)
  function showCardPreview(id) {
    closeCardPreview();
    const box = document.createElement("div");
    box.id = "card-preview";
    box.className = "card-preview";
    box.innerHTML = '<iframe class="card-preview-frame" title="カード"></iframe>' +
      '<button type="button" class="card-preview-close">× とじる(どのキーでも)</button>';
    box.querySelector("iframe").src = cardUrl(id);
    box.addEventListener("click", (ev) => { if (ev.target === box) closeCardPreview(); });
    box.querySelector("button").addEventListener("click", closeCardPreview);
    document.body.appendChild(box);
  }

  function closeCardPreview() {
    const box = el("card-preview");
    if (!box) return false;
    box.remove();
    return true;
  }

  // 印刷が終わったら、見えない iframe を外す(カードのページのキラキラが、見えないまま動き続けないように)。
  // 念のため少し待つ(印刷の送り出しの途中で外さないように)
  const PRINT_FRAME_CLEANUP_MS = 10000;

  window.addEventListener("message", (ev) => {
    if (ev.origin !== location.origin) return;
    if (ev.data === "monjan-card-close") closeCardPreview();
    else if (ev.data === "monjan-card-printed") {
      const frame = el("print-frame");
      if (frame && ev.source === frame.contentWindow) {
        setTimeout(() => { if (el("print-frame") === frame) frame.remove(); }, PRINT_FRAME_CLEANUP_MS);
      }
    }
  });

  // 印刷(開発者メニューの「いんさつ」。誕生の右ボタンは 2026年11月30日に外した):いまの画面のまま、見えない iframe でカードのページを開いて印刷する(ページが自分で印刷する)。
  // .env の KIOSK_PRINTING=true のキオスクでは、ダイアログを出さずに既定のプリンターで刷る
  function printCard() {
    const id = cardId();
    el("print-frame")?.remove();
    const frame = document.createElement("iframe");
    frame.id = "print-frame";
    frame.className = "print-frame";
    frame.setAttribute("aria-hidden", "true");
    frame.src = cardUrl(id, "&print=1");
    document.body.appendChild(frame);
    toast("いんさつ しているよ");
    saveCardPdf(id).then((res) => {
      if (res && !res.ok) console.warn("カードの PDF を作れませんでした:", res.error);
    });
  }

  // サーバーが印刷の列に積む。バトルへの移動後も送信を続け、返事は待たない。
  function startCardPrint(id) {
    if (id === "demo" || isAutoplay()) return;
    window.monjanOps?.requestPrint(id);
    fetch("/api/card-print/" + encodeURIComponent(id), { method: "POST", keepalive: true })
      .catch((e) => console.warn("カードを 刷る列に積めませんでした:", e));
  }

  // カード作成のみ(スタッフ操作。design/staff-menu.md の 3.B):表 1枚の 受付を 待つ(排紙は 待たない)。
  // 通常の startCardPrint(「たたかう!」・公開の印つき・待たない)とは 別。公開の印は 付けない。
  // 応答が ない・断られたときは 同じ作品の 状態を 取り直し、処理中・送信済みなら その受付を 使う(自動では 送り直さない)。
  // 返す値:{ ok, card }(card は 見出し {output_dir, no, name, print} か null)
  const MAKE_TIMEOUT_MS = 12000;
  const MAKE_ACCEPTED = ["queued", "waiting_no", "making", "sending", "sent"];
  async function staffFetch(url, options, ms) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), ms);
    try {
      return await fetch(url, Object.assign({ cache: "no-store", signal: ctl.signal }, options));
    } finally {
      clearTimeout(timer);
    }
  }
  async function makeState(id) {
    try {
      const res = await staffFetch("/api/staff/print/" + encodeURIComponent(id), {}, 6000);
      return res.ok ? await res.json() : null;
    } catch (e) { return null; }
  }
  async function requestMakePrint(id) {
    if (id === "demo" || isAutoplay()) return { ok: false, card: null };
    let body = null;
    try {
      const res = await staffFetch("/api/staff/print/" + encodeURIComponent(id), {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "first", expectedCount: 0 }),
      }, MAKE_TIMEOUT_MS);
      body = await res.json().catch(() => null);
      if (res.ok && body && body.queued) return { ok: true, card: Object.assign({}, body.card, { print: body.print }) };
    } catch (e) {
      console.warn("カードの 受付の 応答が ありません:", e);
    }
    const view = await makeState(id);
    if (view && view.print && MAKE_ACCEPTED.indexOf(view.print.status) >= 0) return { ok: true, card: view };
    return { ok: false, card: view || (body && body.card) || null };
  }

  return { cardId, shownDemoName, cardUrl, showCardPreview, closeCardPreview, printCard, startCardPrint, requestMakePrint };
}
