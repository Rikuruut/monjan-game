// モンじゃん! 開発者メニューの ページ移動と 引き継ぎ(2026年12月14日。design/dev-menu.md の 5.)。
//
// ほかのページの 見本の表示・演出は、そのページへ移ってから 1回だけ 実行する。
// 指示は 同じタブの sessionStorage に 一時だけ置く:移動先・種類・操作 ID・許した引数・作った時刻・開く カテゴリー。
//   - 受け取る側は 移動先と 期限(30秒)を確かめ、読んだ時点で 消す(もどる・再読み込みで もう一度 走らない)
//   - 写真・生成記録・JSON は 置かない。印刷・公開・課金・設定の変更・対戦の書きかえは 引き継がない(shell.js が 目録の remote だけを通す)
(function () {
  "use strict";
  const root = (window.monjanDev = window.monjanDev || {});
  const HANDOFF_KEY = "monjan-dev-handoff-v1";
  const HANDOFF_TTL_MS = 30000;
  const KINDS = ["act", "set", "open"];

  function store() {
    try { return window.sessionStorage; } catch (e) { return null; }
  }

  /** 引き継ぎを 置けるか(プライベートモードなどで 使えないことがある) */
  function canStore() {
    const s = store();
    if (!s) return false;
    try {
      s.setItem(HANDOFF_KEY + "-probe", "1");
      s.removeItem(HANDOFF_KEY + "-probe");
      return true;
    } catch (e) { return false; }
  }

  /** 引き継ぎを 置く。handoff = { to, kind, id, args, value, category, reopen } */
  function save(handoff) {
    const s = store();
    if (!s) return false;
    try {
      s.setItem(HANDOFF_KEY, JSON.stringify(Object.assign({}, handoff, { at: Date.now() })));
      return true;
    } catch (e) { return false; }
  }

  /** このページ宛ての 引き継ぎを 取り出す(読んだら 消す)。宛先ちがい・期限切れ・こわれたものは 捨てて null */
  function take(page) {
    const s = store();
    if (!s) return null;
    let raw = null;
    try {
      raw = s.getItem(HANDOFF_KEY);
      if (raw !== null) s.removeItem(HANDOFF_KEY);
    } catch (e) { return null; }
    if (!raw) return null;
    try {
      const h = JSON.parse(raw);
      if (!h || typeof h !== "object" || h.to !== page) return null;
      if (!KINDS.includes(h.kind)) return null;
      const age = Date.now() - Number(h.at);
      if (!(age >= 0 && age <= HANDOFF_TTL_MS)) return null;
      return h;
    } catch (e) { return null; }
  }

  function clear() {
    const s = store();
    try { if (s) s.removeItem(HANDOFF_KEY); } catch (e) { /* 消せなくても 期限で 捨てる */ }
  }

  /** ページを移る。葉のカーテン(common/curtain.js)が あれば 閉じてから。navigate は ページ側の 移り方(バトルの navigateTo) */
  function go(url, navigate) {
    if (typeof navigate === "function") { navigate(url); return; }
    if (window.monjanCurtain && window.monjanCurtain.leave) window.monjanCurtain.leave(url);
    else window.location.href = url;
  }

  /** URL を 人が読める 行き先に */
  function describe(url) {
    const path = String(url).split("?")[0];
    const query = String(url).split("?")[1] || "";
    if (path.indexOf("/battle") === 0) {
      if (/play=(demo|sample)/.test(query)) return "バトル(見本)";
      if (/photo=/.test(query)) return "バトル(作ったモンスター)";
      return "バトル(タイトル)";
    }
    if (path.indexOf("/gallery") === 0) return /dev=1/.test(query) ? "カード + 記録" : "みんなのカード";
    if (path === "/") return /autotest=1/.test(query) ? "撮影(合体テスト)" : "撮影";
    return url;
  }

  root.nav = { HANDOFF_KEY, HANDOFF_TTL_MS, canStore, save, take, clear, go, describe };
})();
