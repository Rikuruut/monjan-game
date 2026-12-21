// モンじゃん! 展示スタッフの操作画面(F2。2026年12月17日。design/staff-menu.md)。
//
// 会場の スタッフが キーボードと マウスで 使う(子供の 3つのボタンでは 開かない)。開発者メニュー(D)とは 別の パネルで、同時には 開かない。
// 撮影(/)は <script> で、バトル(/battle/)は Vite が 同じファイルを 取りこむ(battle/src/StaffMenu.tsx)。見た目は staff.css(名前は msf- で始める)。
//
// ページ側は attach(host) で つなぐ。host の形:
//   page                "battle" | "gen"
//   context()           いま 開けるか と 中身。null = 開かない(対戦中・見本・自動プレイ・ページ移動中 など)
//                         { kind: "title" }                         タイトル:体験を えらぶ・印刷状況・ゲーム設定
//                         { kind: "card", id, label }               カードゲット・再戦の結果:表示中の その子
//                         { kind: "simple", label, note }           プレイ中:プレイを続ける / 中断してタイトルへ
//                         { kind: "makeError", id }                 カード作成のみの 印刷受付エラー:対象を 固定
//   startFull() / startMake() / startReplay(id) / showCard(id) / abort() / toTitle()
//                       体験を 始める・移る。文字を返したら できなかった理由(パネルに出して 閉じない)
//   sound               { get() → {enabled, bgm, sfx}(0〜1), toggle(), setBgm(v), setSfx(v) }(バトルだけ。ゲーム設定)
//   onOpenChange(open)
//
// 入力(設計書の 2.3):F2 で 開く・最上位で もう一度 F2 か Esc で 閉じる。Esc は 確認の取り消し → 前の画面 → 閉じる。
// 開いているあいだは どのキーも 背面の ゲームへ 渡さない。会場の 決定ボタンも Enter / Space を 送るので、パネルの中では
// この 2キーで ボタンを 実行させない(確定は クリック)。検索欄の Enter は 検索だけ(IME の 変換中は 無視)。
// 開いていたあいだに 押された キーの 長押し・離しは、閉じたあとも 離されるまで 次の画面へ 渡さない。
// 表示中の 応答は 画面を 移ったら・閉じたら 捨てる(遅れて届いた 検索で 別の カードに 差しかわらない)。
(function () {
  "use strict";
  if (window.monjanStaff && window.monjanStaff.attach) return;   // 2回 読んでも 1つ

  const HANDOFF_KEY = "monjan-staff-handoff-v1";
  const HANDOFF_TTL_MS = 30000;
  const POLL_MS = 2000;
  const HELD_EXPIRE_MS = 5000;
  const ACTIVE = ["queued", "waiting_no", "making", "sending"];
  const ACCEPTED = ACTIVE.concat(["sent"]);
  const STATUS = {
    none: ["未受付", "none"],
    queued: ["順番待ち", "wait"],
    waiting_no: ["番号待ち", "wait"],
    making: ["カード作成中", "wait"],
    sending: ["プリンターに送信中", "wait"],
    sent: ["プリンターへ送信済み", "done"],
    saved: ["PDF保存のみ", "pdf"],
    failed: ["要確認", "bad"],
    unknown: ["状態不明", "bad"],
  };
  const LOCATION = { title: "タイトル", card: "カードゲット", simple: "プレイ中", makeError: "印刷受付エラー" };

  let host = null;
  let dom = null;
  let open = false;
  let ctx = null;
  let stack = [];
  let gen = 0;            // 画面を 移る・閉じるたびに 増やす(古い 応答を 捨てる)
  let pollTimer = 0;
  let setup = null;       // この 開いているあいだに 読んだ 印刷の設定(失敗したら null。前の成功を 残さない)
  let setupSeq = 0;       // 印刷の設定を 読みに行くたびに 増やす(遅れて届いた 古い 応答で 上書きしない)
  let setupLoading = false;   // いちばん新しい 読みこみが まだ 届いていない
  let setupLatest = null;     // いちばん新しい 読みこみ(古い 呼び出しは これの 答えを 待つ)
  let inerted = [];
  let toastTimer = 0;
  let onSetup = null;     // いまの画面の「印刷の設定が 届いたら 描き直す」
  const held = new Map(); // 開いているあいだに 押された キー → 押した 時刻

  // ---------------------------------------------------------------- 引き継ぎ(ページを 移る 直前だけ。6.1)
  function store() { try { return window.sessionStorage; } catch (e) { return null; } }
  function canStore() {
    const s = store();
    if (!s) return false;
    try { s.setItem(HANDOFF_KEY + "-probe", "1"); s.removeItem(HANDOFF_KEY + "-probe"); return true; } catch (e) { return false; }
  }
  /** 行き先(gen / battle)・用途(make / card / replay)・作品の ID を 置く。置けたら true */
  function saveHandoff(to, purpose, id) {
    const s = store();
    if (!s) return false;
    try {
      s.setItem(HANDOFF_KEY, JSON.stringify({ to, purpose, id: id || "", at: Date.now() }));
      return true;
    } catch (e) { return false; }
  }
  let taken;   // このページで 1回だけ 取り出す(2回目からは 同じ答え)
  /** このページ宛ての 引き継ぎを 取り出して 消す。宛先・用途・期限(30秒)が 合わなければ null */
  function takeHandoff(page, purpose) {
    if (taken === undefined) {
      taken = null;
      const s = store();
      try {
        const raw = s ? s.getItem(HANDOFF_KEY) : null;
        if (raw !== null && s) s.removeItem(HANDOFF_KEY);
        const h = raw ? JSON.parse(raw) : null;
        const age = h ? Date.now() - Number(h.at) : -1;
        if (h && typeof h === "object" && age >= 0 && age <= HANDOFF_TTL_MS) taken = h;
      } catch (e) { taken = null; }
    }
    if (!taken || taken.to !== page || taken.purpose !== purpose) return null;
    return taken;
  }
  function clearHandoff() {
    const s = store();
    try { if (s) s.removeItem(HANDOFF_KEY); } catch (e) { /* 期限で 捨てる */ }
  }

  // ---------------------------------------------------------------- 道具
  function h(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }
  function button(label, cls, onClick, opts) {
    const b = h("button", "msf-btn " + (cls || ""), label);
    b.type = "button";
    if (opts && opts.disabled) b.disabled = true;
    b.addEventListener("click", (ev) => {
      ev.preventDefault();
      if (b.disabled || !open) return;
      onClick(ev);
    });
    return b;
  }
  function noLabel(no) {
    if (no === null || no === undefined || no === "") return "No.----";
    return "No." + String(no).padStart(4, "0");
  }
  function statusOf(view) {
    if (!view || view.readable === false) return "unknown";
    return view.status || "none";
  }
  function badge(key) {
    const s = STATUS[key] || STATUS.unknown;
    return h("span", "msf-badge msf-badge--" + s[1], s[0]);
  }
  function clock(iso) {
    const m = /T(\d{2}:\d{2}:\d{2})/.exec(iso || "");
    return m ? m[1] : "";
  }
  function encode(id) { return encodeURIComponent(id); }
  /**
   * 前回の 印刷が 番号なし(No.----)だった かもしれない ときの 文(design/staff-menu-review.md の 中4)。
   * 2台目で 番号を 待ち切れずに 刷ると、紙は No.---- の まま、あとから 番号が 付く。いまの 番号と 並べて 出す(自動では 刷り直さない)
   */
  function numberMissingNote(print, no) {
    if (!print || !print.number_missing) return "";
    const now = no === null || no === undefined || no === "" ? "いまも 番号は 付いていません" : "いまの 番号は " + noLabel(no);
    return "前回は 番号なし(No.----)で 印刷した 可能性が あります(" + now + ")。紙の カードは 絵と名前で 照合してください";
  }

  async function api(path, opts) {
    const mine = gen;
    const options = opts || {};
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), options.timeout || 8000);
    try {
      const res = await fetch(path, {
        method: options.method || "GET", cache: "no-store", signal: ctl.signal, credentials: "same-origin",
        headers: options.body ? { "Content-Type": "application/json" } : undefined,
        body: options.body ? JSON.stringify(options.body) : undefined,
      });
      let body = null;
      try { body = await res.json(); } catch (e) { body = null; }
      return { mine, ok: res.ok, status: res.status, body };
    } catch (e) {
      return { mine, ok: false, status: 0, body: null };
    } finally {
      clearTimeout(timer);
    }
  }
  function stale(res) { return !open || res.mine !== gen; }

  // ---------------------------------------------------------------- 開く・閉じる
  function build() {
    const root = h("div", "msf-root");
    root.hidden = true;
    const backdrop = h("div", "msf-backdrop");
    // うしろの ゲームへ クリックを 渡さない
    ["pointerdown", "pointerup", "click", "mousedown", "mouseup", "touchstart", "touchend", "wheel", "contextmenu"].forEach((type) => {
      backdrop.addEventListener(type, (ev) => { ev.stopPropagation(); if (ev.cancelable && type !== "wheel") ev.preventDefault(); });
    });
    const panel = h("section", "msf");
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    panel.setAttribute("aria-label", "スタッフ操作");
    const head = h("header", "msf-head");
    const title = h("strong", "msf-title", "スタッフ操作");
    const where = h("span", "msf-where");
    const printer = h("span", "msf-printer");
    const close = button("閉じる Esc", "msf-close", () => closePanel());
    head.append(title, where, printer, close);
    const flash = h("p", "msf-flash");
    flash.setAttribute("role", "status");
    const body = h("div", "msf-body");
    panel.append(head, flash, body);
    root.append(backdrop, panel);
    document.body.append(root);
    const toast = h("p", "msf-toast");
    toast.setAttribute("role", "status");
    document.body.append(toast);
    dom = { root, panel, where, printer, close, flash, body, toast };
  }

  function fit() {
    if (!dom) return;
    const scale = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
    dom.root.style.setProperty("--msf-scale", String(scale > 0 ? scale : 1));
  }
  window.addEventListener("resize", fit);

  function devOpen() {
    const shell = window.monjanDev && window.monjanDev.shell;
    return !!(shell && shell.isOpen && shell.isOpen());
  }

  function deny(text) {
    if (!dom) return;
    dom.toast.textContent = text;
    dom.toast.classList.add("msf-toast--show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => dom && dom.toast.classList.remove("msf-toast--show"), 2200);
  }

  function tryOpen() {
    if (!host || !dom || open || devOpen()) return;
    let next = null;
    try { next = host.context ? host.context() : null; } catch (e) { next = null; }
    if (!next) { deny("スタッフ操作は いまは 使えません(カードゲットか タイトルで 開いてください)"); return; }
    ctx = next;
    open = true;
    setup = null;
    setupSeq += 1;
    setupLoading = false;
    held.clear();
    fit();
    dom.where.textContent = next.label || LOCATION[next.kind] || "";
    dom.printer.textContent = "このPCの印刷 …";
    dom.flash.textContent = "";
    dom.root.hidden = false;
    // うしろを 操作できなく する(パネルの 外の body の 子)
    inerted = [];
    Array.from(document.body.children).forEach((node) => {
      if (node === dom.root || node === dom.toast || node.inert) return;
      node.inert = true;
      inerted.push(node);
    });
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    const first = { title: "home", card: "card", simple: "simple", makeError: "makeError" }[next.kind] || "simple";
    stack = [];
    show(first, {});
    loadSetup(false);
    if (host.onOpenChange) host.onOpenChange(true);
  }

  function closePanel() {
    if (!open) return;
    open = false;
    gen += 1;
    clearInterval(pollTimer);
    stack = [];
    ctx = null;
    setup = null;
    setupSeq += 1;
    setupLoading = false;
    onSetup = null;
    if (dom) {
      dom.root.hidden = true;
      dom.body.textContent = "";   // 入力欄と 候補を 消す
      dom.flash.textContent = "";
    }
    inerted.forEach((node) => { node.inert = false; });
    inerted = [];
    // 元の 画面へ もどす(ゲームの ボタンに フォーカスを 置かない。決定ボタンの Enter / Space で 押されないように)
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    if (host && host.onOpenChange) host.onOpenChange(false);
  }

  /** 画面を 出す(push:前の画面を 積む)。古い 応答・見回りを 止める */
  function show(name, args, replace) {
    gen += 1;
    clearInterval(pollTimer);
    say("");
    if (replace) stack.pop();
    stack.push({ name, args: args || {} });
    render();
  }
  function back() {
    if (stack.length <= 1) { closePanel(); return; }
    stack.pop();
    gen += 1;
    clearInterval(pollTimer);
    render();
  }
  function render() {
    const top = stack[stack.length - 1];
    onSetup = null;
    dom.body.textContent = "";
    const focus = VIEWS[top.name](dom.body, top.args) || dom.close;
    // 表示が できてから フォーカス(初期フォーカスは 画面ごとに 決める)
    setTimeout(() => { if (open && focus && focus.isConnected) focus.focus({ preventScroll: true }); }, 0);
  }
  /** あとから 描き直した画面で フォーカスが パネルの外(body)へ 落ちていたら fallback へ もどす */
  function keepFocus(fallback) {
    if (!open || !dom) return;
    const a = document.activeElement;
    if (a && a !== document.body && a.isConnected && dom.panel.contains(a)) return;
    if (fallback && fallback.isConnected) fallback.focus({ preventScroll: true });
  }
  function say(text, error) {
    if (!dom) return;
    dom.flash.textContent = text || "";
    dom.flash.classList.toggle("msf-flash--error", !!error);
  }
  function poll(fn) {
    clearInterval(pollTimer);
    const mine = gen;
    pollTimer = setInterval(() => { if (open && mine === gen) fn(); else clearInterval(pollTimer); }, POLL_MS);
  }
  /** host の 操作を 呼ぶ。理由の 文字が 返ったら 出して 閉じない */
  function runHost(fn, args) {
    let result;
    try { result = fn.apply(host, args || []); } catch (e) { result = (e && e.message) || "実行できませんでした"; }
    if (typeof result === "string" && result) { say(result, true); return false; }
    closePanel();
    return true;
  }

  // 印刷の設定を 読む(design/staff-menu-review.md の 高2)。読みに行くたびに 世代を 進め、いちばん新しい 応答だけを 使う
  // (遅い 応答が あとから 届いて 新しい 結果を 上書きしない)。読んでいるあいだは 印刷の ボタンを 押せない(setupLoading)
  function loadSetup(fresh) {
    const mine = ++setupSeq;
    setupLoading = true;
    const task = (async () => {
      const res = await api("/api/staff/setup" + (fresh ? "?fresh=1" : ""), { timeout: 15000 });
      if (mine !== setupSeq) return setupLatest;   // あとから 読みに行った ものの 答えを 使う
      setupLoading = false;
      if (!open || !dom) return null;
      applySetup(res.ok && res.body ? res.body : null);
      return setup;
    })();
    setupLatest = task;
    if (onSetup) onSetup();   // 「確認しています」を 出す
    return task;
  }
  /** 印刷の設定を 入れて 画面を 描き直す(送信の 応答に 添えられた 最新の 設定も ここ。読みに行っている 古い 応答は 捨てる) */
  function applySetup(next, fromResponse) {
    if (fromResponse) { setupSeq += 1; setupLoading = false; }
    setup = next;
    if (!dom) return;
    dom.printer.textContent = "このPCの印刷 " + (setup ? setup.destination : "確認できません");
    if (onSetup) onSetup();
  }
  function printPart() {
    if (!setup) return "確認できません";
    return setup.label || "確認できません";
  }

  // ---------------------------------------------------------------- 画面
  const VIEWS = {};

  // タイトル:今回の体験を えらぶ(2.1)
  VIEWS.home = function (body) {
    body.append(h("h2", "msf-h2", "今回の体験を選ぶ"));
    const row = h("div", "msf-modes");
    const cost = {};
    function mode(key, title, sub, onClick) {
      const b = button("", "msf-mode msf-mode--" + key, onClick);
      b.append(h("span", "msf-mode__title", title), h("span", "msf-mode__sub", sub));
      cost[key] = h("span", "msf-mode__cost");
      b.append(cost[key]);
      row.append(b);
      return b;
    }
    mode("full", "フル体験", "作ってたたかう", () => runHost(host.startFull));
    mode("make", "カード作成のみ", "作って持ち帰る", () => startMake(false));
    mode("battle", "バトルのみ", "手元のカードで", () => show("search", { purpose: "replay" }));
    body.append(row, h("p", "msf-note", "この選択は今回だけです。終了後はフル体験に戻ります。"));
    const foot = h("div", "msf-foot");
    foot.append(button("印刷状況・再印刷", "", () => show("prints")));
    foot.append(button("実機印刷", "", () => show("printSwitch")));
    if (host.sound) foot.append(button("ゲーム設定", "", () => show("settings")));
    foot.append(button("運営端末の接続", "", () => show("connection")));
    foot.append(button("展示前チェック", "", () => show("preflight")));
    foot.append(button("データ管理", "msf-primary", () => show("management")));
    const counts = h("span", "msf-counts", "件数を確認しています…");
    foot.append(counts);
    body.append(foot);
    function paint() {
      cost.full.textContent = "生成あり・" + printPart();
      cost.make.textContent = "生成あり・" + printPart();
      cost.battle.textContent = "生成なし・印刷なし";
      const c = setup && setup.counts;
      counts.textContent = c ? `印刷待ち ${c.waiting}件　要確認 ${c.attention}件` : (setup ? "件数を確認できません" : "印刷の状態を確認できません");
      counts.classList.toggle("msf-counts--alert", !!(c && c.attention));
    }
    paint();
    onSetup = paint;
    poll(() => loadSetup(false));
    return dom.close;   // 初期フォーカスは「閉じる」
  };

  // カード作成のみ:選んだ時に 印刷の 設定を 確かめる(3.B の 1)
  async function startMake(fresh) {
    say("印刷の設定を確認しています…");
    const mine = gen;
    const got = await loadSetup(fresh);
    if (!open || mine !== gen) return;
    if (got && got.make_ready) {
      say("");
      runHost(host.startMake);
      return;
    }
    say("");
    show("makeBlocked", { reason: got ? got.make_reason : "印刷の設定を 確認できません(通信に 失敗しました)" });
  }
  VIEWS.makeBlocked = function (body, args) {
    body.append(h("h2", "msf-h2", "カード作成のみは 始められません"));
    body.append(h("p", "msf-alert", args.reason || "印刷を 確認できません"));
    body.append(h("p", "msf-note", "生成の前に 止めています。プリンターや設定を 直してから「再確認」を押してください。バトルのみは 印刷に 関係なく 選べます。"));
    const row = h("div", "msf-actions");
    const backBtn = button("戻る", "", back);
    row.append(backBtn, button("再確認", "msf-primary", () => { stack.pop(); startMake(true); }));
    body.append(row);
    return backBtn;
  };

  // カードを 探す(4.)。purpose:replay(バトルのみ)/ print(再印刷)
  VIEWS.search = function (body, args) {
    const purpose = args.purpose === "print" ? "print" : "replay";
    body.append(h("h2", "msf-h2", purpose === "replay" ? "バトルのみ ― このPCで作ったカードを検索" : "印刷 ― このPCで作ったカードを検索"));
    const bar = h("div", "msf-search");
    const input = h("input", "msf-input");
    input.type = "search";
    input.placeholder = "カード番号 または モンスター名";
    input.setAttribute("aria-label", "カード番号 または モンスター名");
    input.autocomplete = "off";
    input.dataset.enter = "search";
    const go = button("検索", "msf-primary", () => run(input.value, 0, false));
    const clear = button("クリア", "", () => { input.value = ""; run("", 0, false); input.focus(); });
    bar.append(input, go, clear);
    const msg = h("p", "msf-msg");
    const list = h("ul", "msf-list");
    const more = button("もっと見る", "msf-more", () => run(last.q, last.next, true));
    more.hidden = true;
    body.append(bar, msg, list, more);
    const last = { q: "", next: 0 };
    let token = 0;
    async function run(query, offset, append) {
      const mine = ++token;
      msg.textContent = "探しています…";
      msg.classList.remove("msf-msg--error");
      if (!append) { list.textContent = ""; more.hidden = true; }
      const q = String(query || "").trim();
      const res = await api(`/api/staff/cards?q=${encode(q)}&offset=${offset}&limit=6`);
      if (stale(res) || mine !== token) return;   // 画面を 閉じた・移った・新しい検索が ある
      if (!res.ok || !res.body) {
        list.textContent = "";
        more.hidden = true;
        msg.textContent = "一覧を取得できません。";
        msg.classList.add("msf-msg--error");
        msg.append(" ", button("再読み込み", "msf-inline", () => run(q, 0, false)));
        return;
      }
      const data = res.body;
      last.q = q;
      last.next = offset + data.cards.length;
      if (!data.total) {
        msg.textContent = q ? "このPCでは見つかりません。名前で探すか、作ったPCで確認してください" : "このPCには まだ カードが ありません";
      } else {
        msg.textContent = q ? `${data.total}件 見つかりました(1件でも 自動では 始めません。絵と名前を 確かめてください)` : "このPCの 新しい順";
      }
      data.cards.forEach((card) => list.append(row(card)));
      more.hidden = last.next >= data.total;
    }
    function row(card) {
      const li = h("li", "msf-row");
      const img = h("img", "msf-thumb");
      img.alt = "";
      img.loading = "lazy";
      img.src = card.thumb;
      const no = h("span", "msf-no", noLabel(card.no));
      const name = h("span", "msf-name", card.name);
      const meta = h("span", "msf-meta", `${card.day} ${card.time}`.trim());
      const recipe = h("span", "msf-recipe", [card.animal, card.object].filter(Boolean).join(" × "));
      const info = h("span", "msf-rowinfo");
      info.append(name, recipe);
      const pick = button("確認", "msf-primary", () => {
        if (purpose === "replay") show("replayConfirm", { card });
        else show("printConfirm", { id: card.id });
      });
      li.append(img, no, info, meta, pick);
      return li;
    }
    run("", 0, false);
    return input;
  };

  // バトルのみ:選んだ カードを 大きく 見せて 確かめる(4.)
  VIEWS.replayConfirm = function (body, args) {
    const card = args.card || {};
    const id = card.id || card.output_dir;
    body.append(h("h2", "msf-h2", "選んだカード"));
    const wrap = h("div", "msf-confirm");
    wrap.append(cardFrame(id));
    const side = h("div", "msf-confirm__side");
    side.append(h("p", "msf-bigno", noLabel(card.no)), h("p", "msf-bigname", card.name || ""));
    side.append(h("p", "msf-meta", [[card.animal, card.object].filter(Boolean).join(" × "), `${card.day || ""} ${card.time || ""}`.trim()].filter(Boolean).join(" ・ ")));
    side.append(h("p", "msf-costline", "新規生成なし ／ 印刷なし"));
    side.append(h("p", "msf-note", "絵と名前が 本人の カードと 同じか 確かめてください。相手や山札は ふつうの 新しい対戦と 同じ決め方です。"));
    const msg = h("p", "msf-msg");
    const row = h("div", "msf-actions");
    const again = button("選び直す", "", back);
    const go = button("このモンスターでたたかう", "msf-primary msf-go", async () => {
      go.disabled = true;
      msg.textContent = "確認しています…";
      // 作品が あるかだけを 見る(印刷の 記録が 壊れていても 再戦は できる。design/staff-menu-review.md の 中5)
      const res = await api(`/api/staff/card/${encode(id)}`);
      if (stale(res)) return;
      if (!res.ok || !res.body || !res.body.output_dir) {
        go.disabled = false;
        msg.textContent = res.status === 404 || res.status === 400 ? "このカードは もう 見つかりません。再検索してください" : "確認できませんでした。通信を 確かめて もう一度 押してください";
        msg.classList.add("msf-msg--error");
        return;
      }
      runHost(host.startReplay, [res.body.output_dir]);
    });
    row.append(again, go);
    side.append(row, msg);
    wrap.append(side);
    body.append(wrap);
    return again;
  };

  function cardFrame(id) {
    const box = h("div", "msf-card");
    const frame = h("iframe", "msf-card__frame");
    frame.title = "カード";
    frame.tabIndex = -1;
    frame.src = "/card?id=" + encode(id) + "&embed=1";
    box.append(frame);
    return box;
  }

  // 印刷状況(5.):直近の 表の 印刷(新しい順。表示中だけ 2秒ごと)
  VIEWS.prints = function (body) {
    body.append(h("h2", "msf-h2", "印刷状況・再印刷"));
    const tools = h("div", "msf-foot");
    const find = button("カードを探して印刷", "msf-primary", () => show("search", { purpose: "print" }));
    tools.append(find, h("span", "msf-note", "直近の 表の 印刷(この PC の 列)。2秒ごとに 更新します。"));
    const msg = h("p", "msf-msg");
    const table = h("ul", "msf-list msf-jobs");
    body.append(tools, msg, table);
    async function load() {
      const res = await api("/api/staff/jobs");
      if (stale(res)) return;
      // 2秒ごとに 作り直すので、一覧の中の フォーカスは 同じ 順番の ボタンへ もどす
      const focusedAt = Array.from(table.querySelectorAll("button")).indexOf(document.activeElement);
      table.textContent = "";
      if (!res.ok || !res.body) {
        msg.textContent = "印刷の一覧を取得できません。";
        msg.classList.add("msf-msg--error");
        return;
      }
      msg.classList.remove("msf-msg--error");
      const jobs = res.body.jobs || [];
      const c = res.body.counts;
      msg.textContent = jobs.length ? `印刷待ち ${c.waiting}件　要確認 ${c.attention}件` : "直近の 印刷は ありません";
      jobs.forEach((job) => {
        const li = h("li", "msf-row msf-row--job");
        li.append(
          h("span", "msf-no", noLabel(job.no)),
          h("span", "msf-name", job.name),
          h("span", "msf-meta", "受付 " + clock(job.queued_at)),
          badge(job.status || "unknown"),
          h("span", "msf-meta", job.count + "回目"),
          button("確認", "", () => show("printConfirm", { id: job.output_dir })),
        );
        if (job.error) li.append(h("span", "msf-err", job.error));
        // 番号を 待ち切れずに No.---- で 刷った(中4。いまの 番号は 確認の 画面で 並べて 出す)
        if (job.number_missing) li.append(h("span", "msf-err", "番号なし(No.----)で 印刷した 可能性あり。確認で 照合"));
        table.append(li);
      });
      if (focusedAt >= 0) keepFocus(table.querySelectorAll("button")[focusedAt] || find);
    }
    load();
    poll(load);
    return find;
  };

  // 1作品の 印刷の 確認(5.)。初期選択は「戻る」。送ったら この画面に とどまらない
  // 送れるのは 印刷の設定(出力先・用紙)を この画面で 確かめられた ときだけ(design/staff-menu-review.md の 高2):
  // 読みこみ中・取得の 失敗・設定の 問題(フチなし など)では 押せず、理由と「状態を再確認」を 出す。
  // 送るときは 画面に 出した 出力先を 添え、サーバーが いまの 出力先と ちがえば 受け付けない(最新を 出し直す)
  VIEWS.printConfirm = function (body, args) {
    const id = args.id;
    body.append(h("h2", "msf-h2", "印刷の確認"));
    const wrap = h("div", "msf-confirm");
    const side = h("div", "msf-confirm__side");
    wrap.append(cardFrame(id), side);
    body.append(wrap);
    const backBtn = button("戻る", "", back);
    let sending = false;
    let shown = null;   // いま 出している { view, status, note }(印刷の設定が 届いたら これで 描き直す)
    async function load(note) {
      shown = null;
      side.textContent = "";
      side.append(h("p", "msf-msg", "状態を 確認しています…"));
      const res = await api(`/api/staff/print/${encode(id)}`);
      if (stale(res)) return;
      paint(res.ok ? res.body : null, res.status, note);
    }
    /** 状態と 印刷の設定を もう一度 読む(設定は プリンターへ 問い合わせ直す) */
    function recheck() {
      loadSetup(true);
      load();
    }
    function paint(view, status, note) {
      shown = { view, status, note };
      side.textContent = "";
      if (!view) {
        side.append(h("p", "msf-alert", status === 404 || status === 400 ? "このカードは 見つかりません。再検索してください" : "状態不明(通信できません)。送信しません。"));
        const row = h("div", "msf-actions");
        row.append(backBtn, button("状態を再確認", "", recheck));
        side.append(row);
        keepFocus(backBtn);
        return;
      }
      const p = view.print || {};
      const key = statusOf(p);
      side.append(h("p", "msf-bigno", noLabel(view.no)), h("p", "msf-bigname", view.name));
      const state = h("p", "msf-state", "前回の状態 ");
      state.append(badge(key));
      if (p.count) state.append(h("span", "msf-meta", ` ${p.count}回 受付`));
      side.append(state);
      if (p.error) side.append(h("p", "msf-err", "原因:" + p.error));
      const missing = numberMissingNote(p, view.no);
      if (missing) side.append(h("p", "msf-alert msf-alert--number", missing));
      else if (view.pending) side.append(h("p", "msf-note", "番号待ち(No.----)の カードです。名前と絵で 照合してください。"));
      // 出力先:この画面で 確かめた 値(読みこみ中・取得できない ときは そう 出す)
      const destination = setup && !setupLoading ? setup.destination : "";
      side.append(h("p", "msf-costline", "表(光沢面)・1枚・" + (setupLoading ? "出力先を確認しています…" : destination || "出力先を確認できません")));
      const guide = {
        none: "まだ 受け付けていません。対象を 確かめてから 印刷してください。",
        queued: "順番待ちです。追加では 送れません。", making: "カードを 作っています。追加では 送れません。",
        sending: "プリンターへ 送っています。追加では 送れません。",
        waiting_no: "番号待ちです(最大90秒)。そのあと 番号なしで 出力されます。追加では 送れません。",
        sent: "プリンターへ 送りました。まず 現物を 確かめてください。紙づまりなどで 必要なときだけ 再印刷します。",
        saved: "PDF を 保存しただけです(紙は 出ていません)。実機の 設定を 確かめてください。",
        failed: "排紙と プリンター側の 待ち行列を 確かめてから 再印刷してください。",
        unknown: "記録を 読めないため 状態が 分かりません。送信しません。",
      }[key];
      side.append(h("p", "msf-note", guide));
      if (note) side.append(h("p", "msf-flashline", note));
      const row = h("div", "msf-actions");
      row.append(backBtn);
      let action = null;
      let label = "";
      let reason = "";
      if (view.mode !== "printer") reason = view.mode === "pdf" ? "このPCは PDF だけを作る設定です(紙は出ません)" : "このPCは 印刷しない設定です";
      else if (key === "none") { action = "first"; label = "1枚印刷する"; }
      else if (key === "sent" || key === "saved" || key === "failed") { action = "reprint"; label = "1枚再印刷する"; }
      // 印刷の設定を 確かめられるまで 送らない(初回も 再印刷も)
      if (action && view.mode === "printer") {
        if (setupLoading) { reason = "印刷の設定を 確認しています…"; action = null; }
        else if (!setup) { reason = "印刷の設定(出力先)を 確認できません。送信しません。「状態を再確認」を 押してください"; action = null; }
        else if (!setup.make_ready) { reason = (setup.make_reason || "印刷の設定に 問題が あります") + "(送信しません)"; action = null; }
      }
      if (action) {
        const send = button(label, "msf-primary msf-go", () => submit(action, Number(p.count) || 0, destination, send));
        row.append(send);
      } else {
        row.append(button(label || "送信できません", "msf-primary", () => {}, { disabled: true }));
      }
      row.append(button("状態を再確認", "", recheck));
      side.append(row);
      if (reason) side.append(h("p", "msf-err", reason));
      keepFocus(backBtn);   // 初期選択は「戻る」(読みこみの前は まだ 画面に ないので ここで)
    }
    async function submit(action, expected, destination, btn) {
      if (sending) return;
      sending = true;
      btn.disabled = true;
      btn.textContent = "送信中…";
      const res = await api(`/api/staff/print/${encode(id)}`, {
        method: "POST", body: { action, expectedCount: expected, expectedDestination: destination }, timeout: 15000,
      });
      sending = false;
      if (stale(res)) return;
      if (res.ok && res.body && res.body.queued) {
        back();
        say("印刷を受け付けました(" + noLabel(res.body.card && res.body.card.no) + " " + ((res.body.card && res.body.card.name) || "") + ")");
        return;
      }
      if (res.body && res.body.setup) applySetup(res.body.setup, true);   // 出力先が 変わった・設定に 問題(最新の 設定で 出し直す)
      if (res.body && res.body.print) {
        // 状態が 変わっていた・送れない:最新を 出し直す(自動では 送り直さない)
        const latest = { ...(res.body.card || {}), print: res.body.print, mode: res.body.mode || (setup && setup.mode) };
        paint(latest, res.status, res.body.error || "最新の状態を 表示しています");
        return;
      }
      // 応答なし:同じ作品の 状態を 取り直す(受付済みなら それを使う。自動では 再送しない)
      load("応答が ありませんでした。最新の 状態を 確かめてください(自動では 送り直しません)");
    }
    // 印刷の設定が 届いた・変わった:いま 出している 状態の まま 描き直す(送っている あいだは 描き直さない)
    onSetup = () => { if (shown && !sending) paint(shown.view, shown.status, shown.note); };
    load();
    loadSetup(false);   // この画面に 来るたびに 出力先を 読み直す
    return backBtn;
  };

  VIEWS.management = function (body) {
    const frame = h("iframe", "msf-management");
    frame.title = "データ管理";
    frame.src = "/manage/";
    const bar = h("div", "msf-actions");
    const home = button("スタッフ操作に戻る", "msf-inline", back);
    bar.append(home, h("span", "msf-note", "ゲームPC専用　・　元の作品や記録は変更しません"));
    body.append(bar, frame);
    return home;
  };

  // 項目ごとに結果を表示し、遅い問い合わせでほかの結果を待たせない。
  VIEWS.preflight = function (body) {
    const checks = [
      ["network", "インターネット"], ["image", "画像生成API"], ["printer", "プリンター"],
      ["operations", "運営システム"], ["storage", "ストレージ"], ["game", "ゲームデータ"],
    ];
    const labels = { ok: "正常", warn: "要確認", error: "異常" };
    const summary = h("strong", "msf-counts");
    summary.setAttribute("role", "status");
    const head = h("div", "msf-actions");
    head.append(h("h2", "msf-h2", "展示前チェック"), summary);
    const list = h("div", "msf-checks");
    const foot = h("div", "msf-foot");
    const retry = button("再チェック", "msf-primary", () => show("preflight", {}, true));
    retry.disabled = true;
    const home = button("戻る", "", back);
    foot.append(home, retry, h("span", "msf-note", "画像の生成・印刷・印刷の開始は行いません。"));
    body.append(head, list, foot);
    let done = 0, errors = 0, warnings = 0;
    summary.textContent = "確認中　0 / 6";
    checks.forEach(async ([key, title]) => {
      const row = h("div", "msf-check");
      const state = h("strong", "msf-check-state", "確認中");
      const detail = h("span");
      row.append(h("strong", "", title), state, detail);
      list.append(row);
      const res = await api("/api/staff/preflight/" + key, { method: "POST", body: {}, timeout: 10000 });
      if (stale(res)) return;
      const valid = res.ok && res.body && Object.hasOwn(labels, res.body.status);
      const status = valid ? res.body.status : "error";
      state.textContent = labels[status];
      state.dataset.status = status;
      detail.textContent = valid ? res.body.detail : "応答を確認できません。ゲームPCで再チェックしてください。";
      if (status === "error") errors++;
      if (status === "warn") warnings++;
      done++;
      if (done === checks.length) {
        summary.textContent = errors || warnings
          ? "異常 " + errors + " 件　要確認 " + warnings + " 件"
          : "全項目 正常";
        summary.classList.toggle("msf-counts--alert", errors > 0);
        retry.disabled = false;
      } else {
        summary.textContent = "確認中　" + done + " / " + checks.length;
      }
    });
    return home;
  };

  // 印刷開始はゲームPCで起動ごとに確認する。確認画面を開くだけでは送信しない。
  VIEWS.printSwitch = function (body) {
    const state = h("h2", "msf-h2", "実機印刷を確認しています…");
    const printers = h("div", "msf-actions");
    const target = h("p", "msf-note");
    const note = h("p", "msf-alert");
    const message = h("p", "msf-note");
    message.setAttribute("role", "status");
    const foot = h("div", "msf-foot");
    const cancel = button("戻る", "", back);
    const again = button("再確認", "", () => load());
    const change = button("開始", "msf-primary", submit);
    foot.append(cancel, again, change);
    body.append(state, printers, target, note, message, foot);
    let current;
    function lock() {
      again.disabled = change.disabled = true;
      for (const item of printers.children) item.disabled = true;
    }
    async function selectPrinter(destination) {
      lock();
      message.textContent = "印刷先を保存しています…";
      const res = await api("/api/staff/printer", { method: "POST",
        body: { destination, generation: current.generation } });
      if (stale(res)) return;
      if (!res.ok) {
        again.disabled = false;
        message.textContent = res.body && res.body.error || "「再確認」で印刷先を確認してください。";
        return;
      }
      loadSetup(false);
      await load();
    }
    async function load() {
      lock();
      printers.replaceChildren();
      message.textContent = "";
      const res = await api("/api/staff/print-switch");
      if (stale(res)) return;
      again.disabled = false;
      current = res.ok && res.body;
      if (!current) {
        state.textContent = "実機印刷の状態を確認できません";
        target.textContent = "";
        note.textContent = "通信を確認してから「再確認」を押してください。";
        return;
      }
      const active = current.enabled;
      const usable = current.configured === "printer";
      for (const [name, label] of Object.entries(current.choices || {})) {
        const selected = name === current.destination;
        const item = button((selected ? "✓ " : "") + label + "　" + name,
          selected ? "msf-primary" : "", () => { if (!selected) selectPrinter(name); });
        item.setAttribute("aria-pressed", String(selected));
        item.disabled = active;
        printers.append(item);
      }
      state.textContent = active ? "実機印刷中" : "実機印刷は停止中です";
      target.textContent = usable ? "出力先　" + (current.destination || "確認できません") : "設定　PRINT_MODE=" + current.configured;
      note.textContent = !usable ? "機器に送るには .env を PRINT_MODE=printer にしてから再起動してください。"
        : active ? "印刷先を変えるには、先に印刷を停止してください。Windowsやプリンターに送った分は取り消せません。"
        : "印刷先を選び、接続・電源・用紙を確認してください。開始後は「たたかう！」と個別印刷の両方でこの印刷先を使います。";
      message.textContent = current.reason || (usable && !active ? "再起動や日付の変更で、実機印刷は停止します。" : "");
      change.textContent = active ? "印刷を停止する" : "接続と用紙を確認して印刷を開始";
      change.disabled = !usable || (!active && !current.destination);
    }
    async function submit() {
      lock();
      const enabled = !current.enabled;
      message.textContent = enabled ? "Windowsの印刷待ちを確認しています…" : "停止しています…";
      const res = await api("/api/staff/print-switch", { method: "POST", timeout: 15000,
        body: { enabled, generation: current.generation, destination: current.destination } });
      if (stale(res)) return;
      if (!res.ok) {
        again.disabled = false;
        if (enabled && res.status === 409) {
          for (const item of printers.children) item.disabled = false;
        }
        message.textContent = res.body && res.body.error || "結果を確認できません。「再確認」で状態を確認してください。";
        return;
      }
      loadSetup(false);
      await load();
    }
    load();
    return cancel;
  };

  // 運営端末の接続。会場の画面にコードを出し続けない。
  VIEWS.connection = function (body) {
    const title = h("div", "msf-connect-title");
    const count = h("strong", "msf-connect-count", "接続を確認中…");
    title.append(h("h2", "msf-h2", "運営端末の接続"), count);
    const box = h("div", "msf-connect");
    const left = h("div", "msf-connect-step");
    const right = h("div", "msf-connect-step");
    const qr = h("img", "msf-connect-qr");
    qr.alt = "運営画面を開くQRコード";
    qr.hidden = true;
    const url = h("strong", "msf-connect-url");
    left.append(h("b", "", "① 同じ Wi-Fi で運営画面を開く"), qr, url,
      h("p", "msf-note", "QRコードを読むか、上のURLを入力します。"));
    const digits = h("strong", "msf-connect-digits");
    const expiry = h("p", "msf-note");
    const notice = h("p", "msf-note", "接続情報を取得しています…");
    notice.setAttribute("role", "status");
    let info = null, hideTimer = 0, loading = false, confirming = false;
    const reveal = button("コードを表示", "msf-primary", () => hideTimer ? mask() : displayCode());
    const renew = button("再発行", "", () => {
      mask();
      confirming = true;
      paint();
      cancel.focus();
    });
    const cancel = button("やめる", "", () => {
      confirming = false;
      paint();
      renew.focus();
    });
    const issue = button("再発行する", "msf-primary", () => refresh(true));
    const controls = h("div", "msf-connect-controls");
    controls.append(reveal, renew, cancel, issue);
    right.append(h("b", "", "② 8桁の接続コードを入力する"), digits, expiry, controls, notice);
    const foot = h("div", "msf-foot");
    const backButton = button("戻る", "", back);
    foot.append(backButton, h("span", "msf-note", "直近15秒以内に通信した運営ブラウザを集計します。同じブラウザの複数タブは1台です。"));
    box.append(left, right);
    body.append(title, box, foot);
    function mask() {
      clearTimeout(hideTimer);
      hideTimer = 0;
      digits.textContent = info && info.code ? "•••• ••••" : "—";
      reveal.textContent = "コードを表示";
    }
    function displayCode() {
      if (!info || !info.code) return;
      digits.textContent = info.code.slice(0, 4) + " " + info.code.slice(4);
      reveal.textContent = "コードを隠す";
      hideTimer = setTimeout(mask, Math.min(30000, info.seconds * 1000));
    }
    function paint() {
      reveal.hidden = confirming || !info || !info.code;
      renew.hidden = confirming || !info;
      cancel.hidden = issue.hidden = !confirming;
      if (!info) {
        mask();
        qr.hidden = true;
        qr.removeAttribute("src");
        delete qr.dataset.url;
        url.textContent = expiry.textContent = "";
        count.textContent = "接続数を確認できません";
        return;
      }
      count.textContent = "接続中　" + info.active + "台";
      url.textContent = info.url || "ゲームPCの Wi-Fi 接続を確認してください";
      qr.hidden = !info.qr;
      if (info.qr && qr.dataset.url !== info.url) {
        qr.src = "data:image/png;base64," + info.qr;
        qr.dataset.url = info.url;
      }
      if (!hideTimer) mask();
      const seconds = info.seconds;
      expiry.textContent = info.code
        ? "残り " + Math.floor(seconds / 60) + "分" + String(seconds % 60).padStart(2, "0") + "秒　・　1回限り"
        : info.state === "expired" ? "期限切れです。再発行してください。" : "使用済みです。別の端末には再発行してください。";
      notice.textContent = confirming ? "古いコードは使えなくなります。新しいコードを30秒間表示します。接続済みの端末はそのまま使えます。"
        : "周囲を確認して表示してください。30秒で隠れます。";
    }
    async function refresh(reissue) {
      if (loading) return;
      loading = true;
      const options = { method: "POST", body: {}, timeout: 4000 };
      issue.disabled = cancel.disabled = true;
      const issued = reissue ? await api("/api/ops/pair", options) : null;
      if (issued && stale(issued)) return;
      const res = await api("/api/ops/connection", options);
      if (stale(res)) return;
      loading = false;
      issue.disabled = cancel.disabled = false;
      if (reissue) confirming = false;
      const next = res.ok && res.body;
      if (!next || !info || next.code !== info.code) mask();
      info = next || null;
      if (!info) {
        confirming = false;
        notice.textContent = res.status === 404 ? "運営機能がオフです。ゲームPCで ./start を実行してください。"
          : "接続情報を取得できません。再接続しています。";
      }
      paint();
      if (issued && info) {
        if (issued.ok && issued.body && issued.body.code === info.code) displayCode();
        else notice.textContent = "再発行を確認できません。現在のコードを確認してください。";
      }
      keepFocus(backButton);
    }
    for (const b of [reveal, renew, cancel, issue]) b.hidden = true;
    refresh(false);
    poll(() => refresh(false));
    return backButton;
  };

  // ゲーム設定(2.1):消音・BGM・効果音は ゲームと 同じ値を すぐ変える。印刷の 設定は 見るだけ
  VIEWS.settings = function (body) {
    body.append(h("h2", "msf-h2", "ゲーム設定"));
    const snd = host.sound;
    const now = snd.get();
    const grid = h("div", "msf-settings");
    const mute = button("", "msf-toggle", () => { snd.toggle(); paint(); });
    function slider(label, value, set) {
      const wrap = h("label", "msf-slider");
      const text = h("span", "msf-slider__label", label);
      const input = h("input", "msf-range");
      input.type = "range"; input.min = "0"; input.max = "100"; input.step = "5";
      input.value = String(Math.round(value * 100));
      const out = h("output", "msf-slider__value", input.value);
      input.addEventListener("input", () => { set(Number(input.value) / 100); out.textContent = input.value; });
      wrap.append(text, input, out);
      return wrap;
    }
    function paint() {
      const s = snd.get();
      mute.textContent = s.enabled ? "音:オン(押すと 消音)" : "音:消音中(押すと オン)";
      mute.setAttribute("aria-pressed", String(!s.enabled));
    }
    paint();
    grid.append(h("span", "msf-slider__label", "消音"), mute);
    body.append(grid, slider("BGM", now.bgm, (v) => snd.setBgm(v)), slider("効果音", now.sfx, (v) => snd.setSfx(v)));
    const ro = h("dl", "msf-readonly");
    const mode = h("dd", null, "…");
    const dest = h("dd", null, "…");
    ro.append(h("dt", null, "印刷モード"), mode, h("dt", null, "出力先"), dest);
    body.append(ro, h("p", "msf-note", "印刷モードと出力先は 見るだけです。調整や 試し刷りは D の 開発者メニューで 行います。"));
    function paintSetup() {
      mode.textContent = setup ? setup.label : "確認できません";
      dest.textContent = setup ? setup.destination : "確認できません";
    }
    paintSetup();
    onSetup = paintSetup;
    return mute;
  };

  // カードゲット・再戦の結果:表示中の その子(2.2)
  VIEWS.card = function (body) {
    const id = ctx.id;
    body.append(h("h2", "msf-h2", "いまの カード"));
    const wrap = h("div", "msf-confirm");
    const side = h("div", "msf-confirm__side");
    wrap.append(cardFrame(id), side);
    body.append(wrap);
    const closeBtn = button("閉じる", "", closePanel);
    side.append(h("p", "msf-msg", "確認しています…"));
    (async () => {
      const res = await api(`/api/staff/print/${encode(id)}`);
      if (stale(res)) return;
      side.textContent = "";
      if (!res.ok || !res.body) {
        side.append(h("p", "msf-alert", "この カードの 情報を 取得できません。"));
      } else {
        const v = res.body;
        side.append(h("p", "msf-bigno", noLabel(v.no)), h("p", "msf-bigname", v.name));
        const missing = numberMissingNote(v.print, v.no);
        if (missing) side.append(h("p", "msf-alert msf-alert--number", missing));
        else if (v.pending) side.append(h("p", "msf-note", "番号待ち(No.----)。名前と絵で 照合してください。"));
        const again = button("この子でもう一度", "msf-primary msf-go", () => show("replayConfirm", { card: { ...v, id: v.output_dir } }));
        side.append(again);
        const state = h("p", "msf-state", "印刷 ");
        state.append(badge(statusOf(v.print)));
        side.append(state);
        side.append(button("印刷状況・再印刷", "", () => show("printConfirm", { id: v.output_dir })));
      }
      const row = h("div", "msf-actions");
      row.append(closeBtn, button("タイトルへ戻る", "", () => runHost(host.toTitle)));
      side.append(row, h("p", "msf-note", "別の子を 探すときは タイトルで F2 を 押してください。"));
      closeBtn.focus({ preventScroll: true });
    })();
    return closeBtn;
  };

  // プレイ中(導入・撮影・合体・誕生・名前・保存エラー):続ける / 中断(2.2)
  VIEWS.simple = function (body) {
    body.append(h("h2", "msf-h2", "プレイ中です"));
    if (ctx.note) body.append(h("p", "msf-alert", ctx.note));
    const row = h("div", "msf-actions msf-actions--big");
    const keep = button("プレイを続ける", "msf-primary", closePanel);
    row.append(keep, button("中断してタイトルへ", "msf-danger", () => show("abortConfirm")));
    body.append(row);
    return keep;
  };
  VIEWS.abortConfirm = function (body) {
    body.append(h("h2", "msf-h2", "いまの体験を終了しますか？"));
    body.append(h("p", "msf-alert", "すでに始まった生成や印刷は止まりません"));
    const row = h("div", "msf-actions msf-actions--big");
    const keep = button("続ける", "msf-primary", back);
    row.append(keep, button("終了する", "msf-danger", () => runHost(host.abort)));
    body.append(row);
    return keep;
  };

  // カード作成のみの 印刷受付エラー(3.B の 6):対象を 固定
  VIEWS.makeError = function (body) {
    const id = ctx.id;
    body.append(h("h2", "msf-h2", "カード作成のみ ― 印刷の受付を確認"));
    const wrap = h("div", "msf-confirm");
    const side = h("div", "msf-confirm__side");
    wrap.append(cardFrame(id), side);
    body.append(wrap);
    const head = h("div");
    const stateLine = h("p", "msf-state", "印刷 ");
    const statusBadge = h("span");
    stateLine.append(statusBadge);
    const err = h("p", "msf-err");
    const row = h("div", "msf-actions");
    const status = button("印刷状況・再印刷", "", () => show("printConfirm", { id: target || id }));
    const showCard = button("カードを表示", "msf-primary", () => runHost(host.showCard, [target || id]), { disabled: true });
    const title = button("タイトルへ戻る", "", () => runHost(host.toTitle));
    row.append(status, showCard, title);
    side.append(head, stateLine, err, row,
      h("p", "msf-note", "受付を 確かめてから「カードを表示」で 子供に カードを 見せます。生成の やり直しは 要りません。"));
    let target = "";
    async function load() {
      const res = await api(`/api/staff/print/${encode(id)}`);
      if (stale(res)) return;
      head.textContent = "";
      statusBadge.textContent = "";
      if (!res.ok || !res.body) {
        statusBadge.append(badge("unknown"));
        err.textContent = "状態を 取得できません。";
        showCard.disabled = true;
        return;
      }
      const v = res.body;
      target = v.output_dir;
      head.append(h("p", "msf-bigno", noLabel(v.no)), h("p", "msf-bigname", v.name));
      const key = statusOf(v.print);
      statusBadge.append(badge(key));
      const missing = numberMissingNote(v.print, v.no);
      err.textContent = [v.print && v.print.error ? "原因:" + v.print.error : "", missing].filter(Boolean).join(" ");
      showCard.disabled = ACCEPTED.indexOf(key) < 0;   // 受付を 確かめるまで 押せない
    }
    load();
    poll(load);
    return title;
  };

  // ---------------------------------------------------------------- キー(どの 受け口より 先に。読みこんだ時に 1回だけ 登録)
  function isTextInput(target) {
    if (!target || !target.tagName) return false;
    const tag = target.tagName.toLowerCase();
    if (tag === "textarea") return true;
    return tag === "input" && ["text", "search", ""].indexOf((target.type || "").toLowerCase()) >= 0;
  }
  function keyId(ev) { return ev.code || ev.key; }
  function trap(ev) {
    const items = Array.from(dom.panel.querySelectorAll("button, input, select, textarea, [tabindex]"))
      .filter((n) => !n.disabled && n.tabIndex >= 0 && !n.hidden && n.offsetParent !== null);
    if (!items.length) { ev.preventDefault(); return; }
    const index = items.indexOf(document.activeElement);
    let next = index + (ev.shiftKey ? -1 : 1);
    if (index < 0) next = ev.shiftKey ? items.length - 1 : 0;
    if (next < 0) next = items.length - 1;
    if (next >= items.length) next = 0;
    ev.preventDefault();
    items[next].focus();
  }
  function onKey(ev) {
    const isF2 = ev.key === "F2";
    const id = keyId(ev);
    if (!open) {
      // 開いていたあいだに 押された キー(長押し・離し)は 離されるまで 渡さない
      if (held.has(id)) {
        if (Date.now() - held.get(id) < HELD_EXPIRE_MS || ev.type === "keyup") {
          ev.stopImmediatePropagation();
          ev.preventDefault();
          if (ev.type === "keyup") held.delete(id);
          return;
        }
        held.delete(id);
      }
      if (!isF2 || !host) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      if (ev.type === "keydown" && !ev.repeat) tryOpen();
      return;
    }
    ev.stopImmediatePropagation();   // 開いているあいだは 背面の ゲームへ 何も 渡さない
    if (ev.type === "keyup") {
      held.delete(id);
      if ((ev.key === " " || ev.key === "Enter") && !isTextInput(ev.target)) ev.preventDefault();   // Space の 離しで ボタンを 押させない
      return;
    }
    if (ev.type !== "keydown") return;
    held.set(id, Date.now());
    const composing = ev.isComposing || ev.keyCode === 229;
    if (isF2) {
      ev.preventDefault();
      if (!ev.repeat && stack.length <= 1) closePanel();
      return;
    }
    if (ev.key === "Escape") {
      if (composing) return;   // IME の 変換を 取り消すだけ
      ev.preventDefault();
      if (!ev.repeat) back();
      return;
    }
    if (ev.key === "Tab") { trap(ev); return; }
    const text = isTextInput(ev.target);
    if (ev.key === "Enter") {
      ev.preventDefault();   // ボタンを Enter で 実行させない
      if (text && !composing && !ev.repeat && ev.target.dataset.enter === "search") {
        const go = ev.target.parentNode && ev.target.parentNode.querySelector(".msf-primary");
        if (go) go.click();
      }
      return;
    }
    if (ev.key === " ") { if (!text) ev.preventDefault(); return; }
    if (/^Arrow/.test(ev.key) && !text) { ev.preventDefault(); return; }
    if (!(ev.target instanceof Node && dom.panel.contains(ev.target))) ev.preventDefault();
  }
  ["keydown", "keyup", "keypress"].forEach((type) => window.addEventListener(type, onKey, true));
  window.addEventListener("blur", () => { if (!open) held.clear(); });

  // ---------------------------------------------------------------- つなぐ・外す
  function attach(nextHost) {
    detach();
    host = nextHost;
    if (!dom) build();
    return () => { if (host === nextHost) detach(); };
  }
  function detach() {
    closePanel();
    host = null;
  }

  window.monjanStaff = {
    attach, detach,
    isOpen: () => open,
    close: closePanel,
    handoff: { KEY: HANDOFF_KEY, TTL_MS: HANDOFF_TTL_MS, canStore, save: saveHandoff, take: takeHandoff, clear: clearHandoff },
    ACCEPTED_STATUSES: ACCEPTED,
  };
})();
