// モンじゃん! 開発者メニューの 共通パネル(2026年12月14日。design/dev-menu.md)。
//
// どのページ(撮影 / ・バトル /battle/ ・一覧 /gallery)でも 同じパネルを 同じ順で出す。フレームワークなしの JS で、
// 撮影・一覧は <script> で、バトルは Vite が 同じファイルを 取りこむ(battle/src/DevMenu.tsx)。
// 読む順:catalog.js → navigation.js → services.js → shell.js。見た目は menu.css(名前は mdm- で始める)。
//
// ページ側は attach(host) で つなぐ。host の形(どれも なくてよい):
//   page           "gen" | "battle" | "gallery"
//   location()     現在地(「バトル › ボス」)
//   status()       { data: "見本を使用中" | "実データ" | …, manual: 手動テスト中の ひとこと | "" }
//   run(id, args)  目録(catalog.js)の 操作を 実行する。できないときは Error を投げる(理由を その場に出す)
//   can(id)        いまは 使えない理由(使えるなら null)
//   get(id) / set(id, value) / options(id)   えらぶ・✓ の 値
//   text(id)       折りたたむ 文字
//   slots          { 入れ物の ID: (box, ctx) => { show, hide, refresh } }
//   leaveRisk()    ページを移ると 失うもの(なければ null)
//   navigate(url)  ページの移り方(なければ 葉のカーテン)
//   autoplay       { start(), stop(), setSlow(bool) }(通しの自動プレイ。なければ タイトルへ移って始める)
//   cardTarget()   { id, label, viewUrl } いまのカード
//   onOpenChange(open)
//   eager          true なら カテゴリーの中身を はじめに ぜんぶ 作る(撮影ページ:core.js・boot.js が 中の要素を 読みこみ時から 使う)。
//                  ふつうは はじめて 開いたときに 作る
(function () {
  "use strict";
  const root = (window.monjanDev = window.monjanDev || {});
  const catalog = root.catalog;
  const nav = root.nav;
  const CAT_KEY = "monjan-dev-category-v1";   // 最後に選んだ カテゴリー(全ページ共通。前の monjan-dev-tab-* は さわらない)
  const HEADER_TICK_MS = 1000;
  const AUTOPLAY_BLOCK = "通し自動プレイ中です。「テストプレイ」の「■ 停止」を押してから 実行してください。";

  let host = null;
  let dom = null;
  let open = false;
  let current = "fav";
  let lastFocus = null;
  let headerTimer = 0;
  let pinged = false;
  let confirmDone = null;
  const values = {};       // パネルが持つ 値(page: "shell" の えらぶ)
  let updaters = {};       // カテゴリーごとの 表示の更新
  let slotApis = {};       // カテゴリーごとの 入れ物
  let built = {};          // 中身を 作り終えた カテゴリー
  let catEls = {};
  let tabEls = {};

  function h(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }
  function safely(fn, fallback) { try { return fn(); } catch (e) { return fallback; } }
  function serverMissing() { return !!(root.services && root.services.server === false); }
  function autoplayNow() { return root.services ? root.services.readAutoplay() : { on: false, loops: 0, slow: false }; }
  function needsServer(url) { return url.indexOf("/battle/") !== 0 || /play=demo|photo=/.test(url); }
  function navUrl(item) { return serverMissing() && item.navStandalone ? item.navStandalone : item.nav; }
  function pageUrl(page) {
    if (page === "battle") return "/battle/" + (serverMissing() ? "?play=sample" : "?play=demo");
    return catalog.PAGES[page].url;
  }

  // ---- いま 使えるか ----
  // mode: local(このページで実行)/ remote(移動してから実行)/ nav(ページを開く)/ off(使えない。reason)
  function availability(item) {
    const noServer = "生成サーバーに つながっていません(バトルの 単体起動)";
    if (item.nav) return serverMissing() && needsServer(navUrl(item)) ? { mode: "off", reason: noServer } : { mode: "nav" };
    if (!item.page || item.page === "shell" || item.page === "any") return { mode: "local" };
    if (item.page === host.page) {
      const reason = host.can ? host.can(item.id) : null;
      return reason ? { mode: "off", reason } : { mode: "local" };
    }
    if (item.remote) {
      if (item.page !== "battle" && serverMissing()) return { mode: "off", reason: noServer, away: item.page };
      return { mode: "remote" };
    }
    return { mode: "off", reason: catalog.PAGES[item.page].label + "ページで 使えます。", away: item.page };
  }

  function say(groupEl, text, error) {
    const box = groupEl && groupEl.querySelector(".mdm-msg");
    if (!box) return;
    box.textContent = text || "";
    box.classList.toggle("mdm-msg--error", !!error);
  }

  function collectArgs(item) {
    const args = {};
    (item.args || []).forEach((key) => { args[key] = values[key]; });
    return args;
  }

  // ---- ページを移る(失うものが あれば たずねる) ----
  async function leave(url, handoff, groupEl) {
    const risk = host.leaveRisk ? host.leaveRisk() : null;
    const cannotCarry = !!handoff && !nav.canStore();
    if (risk || cannotCarry) {
      const rows = [["移動先", nav.describe(url)], ["失う内容", risk || "なし"]];
      if (cannotCarry) rows.push(["引き継ぎ", "このブラウザでは 保存できません。移動先で もう一度 えらんでください"]);
      const ok = await confirm({
        title: "ページを移動します", rows, ok: "移動する",
        note: "サーバーで進んでいる 生成・印刷・公開は、移動しても 止まりません。",
      });
      if (!ok) return false;
    }
    if (handoff && !cannotCarry) nav.save(handoff);
    say(groupEl, "移動しています…");
    nav.go(url, host.navigate);
    return true;
  }

  // ---- 操作を 実行する ----
  async function runItem(item, groupEl) {
    say(groupEl, "");
    if (item.test && autoplayNow().on) { say(groupEl, AUTOPLAY_BLOCK, true); return; }
    const state = availability(item);
    if (state.mode === "off") { say(groupEl, state.reason, true); return; }
    if (state.mode === "nav") { await leave(navUrl(item), null, groupEl); return; }
    if (state.mode === "local") {
      try {
        const result = host.run ? host.run(item.id, collectArgs(item)) : undefined;
        if (typeof result === "string") say(groupEl, result);
        if (item.close) setOpen(false);
      } catch (e) {
        say(groupEl, (e && e.message) || "実行できませんでした", true);
      }
      refresh();
      return;
    }
    // ほかのページの操作:移動してから 1回だけ
    if (item.remote && item.remote.url) { await leave(item.remote.url, null, groupEl); return; }
    await leave(pageUrl(item.page), {
      to: item.page, kind: "act", id: item.id, args: collectArgs(item), category: current, reopen: !item.close,
    }, groupEl);
  }

  async function setChoice(item, value, groupEl) {
    say(groupEl, "");
    if (item.page === "shell") { values[item.id] = value; refresh(); return; }
    if (item.test && autoplayNow().on) { say(groupEl, AUTOPLAY_BLOCK, true); refresh(); return; }
    const state = availability(item);
    if (state.mode === "off") { say(groupEl, state.reason, true); refresh(); return; }
    if (state.mode === "local") {
      try {
        if (host.set) host.set(item.id, value);
        if (item.close) setOpen(false);
      } catch (e) {
        say(groupEl, (e && e.message) || "変更できませんでした", true);
      }
      refresh();
      return;
    }
    await leave(pageUrl(item.page), { to: item.page, kind: "set", id: item.id, value, category: current, reopen: !item.close }, groupEl);
    refresh();
  }

  // ---- 項目を 描く ----
  function keepTag(item) {
    return item.keep ? h("span", "mdm-keep", catalog.KEEP[item.keep]) : null;
  }

  function renderAct(item, groupEl, update) {
    const btn = h("button", "mdm-act" + (item.primary ? " mdm-act--primary" : "") + (item.danger ? " mdm-act--danger" : ""));
    btn.type = "button";
    btn.dataset.id = item.id;
    btn.append(h("strong", null, item.label));
    if (item.note) btn.append(h("small", null, item.note));
    const tag = h("em", "mdm-act__tag");
    btn.append(tag);
    btn.addEventListener("click", () => runItem(item, groupEl));
    update.push(() => {
      const state = availability(item);
      btn.disabled = state.mode === "off";
      btn.title = state.mode === "off" ? state.reason : "";
      tag.textContent = state.mode === "remote"
        ? "→ " + catalog.PAGES[item.page].label + "へ移動" + (item.page === "battle" ? "(見本)" : "")
        : state.mode === "nav" ? "→ ページを開く" : "";
      tag.hidden = !tag.textContent;
    });
    return btn;
  }

  function renderChoice(item, groupEl, update) {
    const box = h("div", "mdm-choice");
    box.setAttribute("role", "radiogroup");
    box.setAttribute("aria-label", item.label);
    const label = h("span", "mdm-choice__label", item.label);
    const tag = keepTag(item);
    if (tag) label.append(tag);
    const list = h("span", "mdm-choice__list");
    box.append(label, list);
    let built = null;
    const build = (options) => {
      list.textContent = "";
      built = options.map((option) => {
        const btn = h("button", null, option.label);
        btn.type = "button";
        btn.setAttribute("role", "radio");
        btn.addEventListener("click", () => setChoice(item, option.value, groupEl));
        list.append(btn);
        return { btn, value: option.value };
      });
    };
    if (item.options) build(item.options);
    update.push(() => {
      const state = availability(item);
      if (!built) {
        const options = state.mode === "local" && host.options ? host.options(item.id) : null;
        if (options) build(options);
        else { list.textContent = state.mode === "off" ? "" : "(えらべません)"; }
      }
      if (!built) return;
      const value = item.page === "shell" ? values[item.id] : (state.mode === "local" && host.get ? host.get(item.id) : undefined);
      built.forEach((entry) => {
        entry.btn.disabled = state.mode === "off";
        entry.btn.title = state.mode === "off" ? state.reason : "";
        entry.btn.setAttribute("aria-checked", String(value !== undefined && entry.value === value));
      });
    });
    return box;
  }

  function renderSelect(item, update) {
    const label = h("label", "mdm-select");
    label.append(h("span", "mdm-choice__label", item.label));
    const select = h("select");
    item.options.forEach((option) => {
      const node = h("option", null, option.label);
      node.value = String(option.value);
      select.append(node);
    });
    select.addEventListener("change", () => { values[item.id] = select.value; });
    label.append(select);
    const tag = keepTag(item);
    if (tag) label.append(tag);
    update.push(() => { select.value = String(values[item.id]); });
    return label;
  }

  function renderCheck(item, groupEl, update) {
    const label = h("label", "mdm-check");
    const input = h("input");
    input.type = "checkbox";
    input.addEventListener("change", () => setChoice(item, input.checked, groupEl));
    label.append(input, h("strong", null, item.label));
    if (item.note) label.append(h("small", null, item.note));
    const tag = keepTag(item);
    if (tag) label.append(tag);
    update.push(() => {
      const state = availability(item);
      input.disabled = state.mode !== "local";
      label.title = state.mode === "off" ? state.reason : "";
      if (state.mode === "local" && host.get) input.checked = !!host.get(item.id);
    });
    return label;
  }

  function renderText(item, update) {
    if (item.page !== host.page) return item.away ? h("p", "mdm-away", item.away) : null;
    const details = h("details", "mdm-text");
    details.open = !!item.open;
    details.append(h("summary", null, item.label));
    const pre = h("pre");
    details.append(pre);
    const fill = () => { pre.textContent = safely(() => (host.text ? host.text(item.id) : ""), "(読めませんでした)") || "(まだ ありません)"; };
    update.push(fill);
    return details;
  }

  function renderSlot(item, catId) {
    const box = h("div", "mdm-slot");
    box.dataset.slot = item.id;
    let provider = null;
    if (item.page === "any") provider = root.services && root.services.slots[item.id];
    else if (item.page === host.page) provider = host.slots && host.slots[item.id];
    if (!provider) {
      box.append(h("p", "mdm-away", item.away || "このページでは 使えません。"));
      return box;
    }
    const api = safely(() => provider(box, api_, item), null);
    if (api) slotApis[catId].push(api);
    return box;
  }

  function renderGroup(group, catId) {
    const update = updaters[catId];
    const el = h("section", "mdm-group");
    const head = h("h4", null, group.title);
    if (group.badge) head.append(h("span", "mdm-badge mdm-badge--" + group.badge, catalog.BADGES[group.badge]));
    el.append(head);
    if (group.note) el.append(h("p", "mdm-note", group.note));
    const acts = h("div", "mdm-acts");
    const others = h("div", "mdm-rows");
    group.items.forEach((item) => {
      let node = null;
      if (item.t === "act") { acts.append(renderAct(item, el, update)); return; }
      if (item.t === "choice") node = renderChoice(item, el, update);
      else if (item.t === "select") node = renderSelect(item, update);
      else if (item.t === "check") node = renderCheck(item, el, update);
      else if (item.t === "text") node = renderText(item, update);
      else if (item.t === "slot") node = renderSlot(item, catId);
      else if (item.t === "goto") {
        node = h("button", "mdm-goto", item.label + " ›");
        node.type = "button";
        node.addEventListener("click", () => showCat(item.cat, true));
      }
      if (node) others.append(node);
    });
    if (others.childNodes.length) el.append(others);
    if (acts.childNodes.length) el.append(acts);

    // 使えない項目が あるとき:理由と 行き先
    const notice = h("p", "mdm-notice");
    const noticeText = h("span");
    const noticeBtn = h("button");
    noticeBtn.type = "button";
    notice.append(noticeText, noticeBtn);
    notice.hidden = true;
    let noticeGo = null;
    noticeBtn.addEventListener("click", () => { if (noticeGo) noticeGo(); });
    el.append(notice);
    const msg = h("p", "mdm-msg");
    msg.setAttribute("role", "status");
    el.append(msg);
    update.push(() => {
      let off = null;
      for (const item of group.items) {
        if (!item.id || item.t === "select" || item.t === "goto") continue;
        if (item.t === "slot" && item.page === "any") continue;
        const state = availability(item);
        if (state.mode === "off") { off = { item, state }; break; }
      }
      notice.hidden = !off;
      if (!off) return;
      const fix = group.fix ? catalog.find(group.fix) : null;
      const away = off.state.away;
      const silent = (off.item.t === "slot" || off.item.t === "text") && away;   // 理由は 項目が 自分で出している
      noticeText.textContent = fix && away ? "対戦中のみ 変更できます。" : silent ? "" : off.state.reason;
      if (fix) {
        noticeBtn.textContent = fix.label;
        noticeGo = () => runItem(fix, el);
        noticeBtn.hidden = false;
      } else if (away && !(away !== "battle" && serverMissing())) {
        noticeBtn.textContent = catalog.PAGES[away].label + "ページで開く";
        noticeGo = () => leave(away === "battle" ? "/battle/" : catalog.PAGES[away].url, { to: away, kind: "open", category: current, reopen: true }, el);
        noticeBtn.hidden = false;
      } else {
        noticeBtn.hidden = true;
      }
    });
    return el;
  }

  // ---- 表示 ----
  // カテゴリーの中身は はじめて 開いたときに 作る(開く前から 13カテゴリー分を 作ると 重い)
  function buildCat(id) {
    const cat = catalog.category(id);
    const section = catEls[id];
    if (!cat || !section || built[id]) return;
    built[id] = true;
    cat.groups.forEach((group) => section.append(renderGroup(group, cat.id)));
    if (cat.help) {
      const help = h("details", "mdm-help");
      help.append(h("summary", null, "操作の説明"), h("p", null, cat.help));
      section.append(help);
    }
  }

  function showCat(id, focus) {
    if (!catEls[id]) id = "fav";
    buildCat(id);
    const changed = id !== current;
    current = id;
    safely(() => window.localStorage.setItem(CAT_KEY, id));   // 覚えられなくても動く
    Object.keys(catEls).forEach((key) => {
      catEls[key].hidden = key !== id;
      tabEls[key].setAttribute("aria-selected", String(key === id));
      tabEls[key].tabIndex = key === id ? 0 : -1;
    });
    dom.select.value = id;
    if (changed) {
      dom.body.scrollTop = 0;
      dom.panel.querySelectorAll(".mdm-msg").forEach((box) => { box.textContent = ""; });
    }
    tabEls[id].classList.remove("mdm-tab--alert");
    if (tabEls[id].scrollIntoView) tabEls[id].scrollIntoView({ block: "nearest" });
    if (focus && open) tabEls[id].focus();
    syncSlots();
    refresh();
  }

  function syncSlots() {
    Object.keys(slotApis).forEach((key) => {
      const visible = open && key === current;
      slotApis[key].forEach((api) => safely(() => (visible ? api.show && api.show() : api.hide && api.hide())));
    });
  }

  function refreshHeader() {
    if (!dom || !host) return;
    dom.where.textContent = safely(() => host.location && host.location(), "") || "未取得";
    const status = safely(() => (host.status ? host.status() : null), null) || {};
    const auto = autoplayNow();
    const perf = window.monjanPerf;
    const chips = [
      ["data", status.data || "データ 未取得", false],
      ["manual", status.manual || "", true],
      ["auto", auto.on ? (host.page === "battle" ? "自動プレイ 一時停止" : "自動プレイ 実行中") + "(" + auto.loops + "周)" : "自動プレイ 停止", auto.on],
      ["perf", perf ? (perf.isOn() ? "計測 ON" : "計測 OFF") : "計測 未取得", !!(perf && perf.isOn())],
    ];
    chips.forEach(([key, text, on]) => {
      const chip = dom.chips[key];
      chip.textContent = text;
      chip.hidden = !text;
      chip.classList.toggle("mdm-chip--on", !!on);
    });
  }

  function refresh() {
    if (!dom || !host || !open) return;
    refreshHeader();
    (updaters[current] || []).forEach((fn) => safely(fn));
    (slotApis[current] || []).forEach((api) => safely(() => api.refresh && api.refresh()));
  }

  function setOpen(next) {
    if (!dom || !host || open === next) return;
    open = next;
    dom.panel.hidden = !open;
    dom.backdrop.hidden = !open;
    clearInterval(headerTimer);
    if (open) {
      lastFocus = document.activeElement;
      showCat(current, true);
      headerTimer = setInterval(refreshHeader, HEADER_TICK_MS);
      if (!pinged && root.services) {
        pinged = true;
        root.services.ping().then(() => refresh());
      }
    } else {
      closeConfirm(false);
      closePreview();
      syncSlots();
      // 閉じたら 元の操作位置へ(パネルの中の ボタンに フォーカスを 残さない)
      const back = lastFocus && lastFocus !== document.body && document.contains(lastFocus) && !dom.panel.contains(lastFocus) ? lastFocus : null;
      if (back && back.focus) back.focus();
      else if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      lastFocus = null;
    }
    if (host.onOpenChange) host.onOpenChange(open);
  }

  // ---- 確認の画面 ----
  function confirm(options) {
    closeConfirm(false);
    const box = dom.confirm;
    box.textContent = "";
    const card = h("div", "mdm-confirm__card");
    card.setAttribute("role", "alertdialog");
    card.setAttribute("aria-label", options.title);
    card.append(h("h4", null, options.title));
    const list = h("dl");
    (options.rows || []).forEach(([key, value]) => { list.append(h("dt", null, key), h("dd", null, String(value))); });
    card.append(list);
    if (options.note) card.append(h("p", "mdm-note", options.note));
    const row = h("p", "mdm-confirm__row");
    const cancel = h("button", "mdm-act", "キャンセル");
    cancel.type = "button";
    const ok = h("button", "mdm-act " + (options.danger ? "mdm-act--danger" : "mdm-act--primary"), options.ok || "実行する");
    ok.type = "button";
    row.append(cancel, ok);
    card.append(row);
    box.append(card);
    box.hidden = false;
    return new Promise((resolve) => {
      confirmDone = resolve;
      cancel.addEventListener("click", () => closeConfirm(false));
      ok.addEventListener("click", () => closeConfirm(true));
      cancel.focus();
    });
  }
  function closeConfirm(result) {
    if (!confirmDone) return;
    const done = confirmDone;
    confirmDone = null;
    dom.confirm.hidden = true;
    dom.confirm.textContent = "";
    done(result);
  }

  // ---- カード・PDF・配布資料を メニューの上に重ねて見る ----
  let previewFocus = null;
  function preview(url, documentTitle) {
    previewFocus = document.activeElement;
    dom.preview.textContent = "";
    dom.preview.classList.toggle("mdm-preview--document", !!documentTitle);
    const frame = h("iframe", "mdm-preview__frame");
    frame.title = documentTitle || "カード";
    if (url.startsWith("/flyer?")) {
      frame.addEventListener("load", () => {
        // 見くらべから個別の案を開くときも、戻るボタンを残す。
        frame.contentDocument?.querySelectorAll("a.item").forEach((a) => { a.target = "_self"; });
        frame.contentWindow.addEventListener("keydown", onDocumentKey);
      });
    }
    frame.src = url;
    const close = h("button", "mdm-preview__close", "← 開発者メニューに戻る");
    close.type = "button";
    close.addEventListener("click", closePreview);
    dom.preview.append(close, frame);
    dom.preview.hidden = false;
    dom.panel.inert = true;
    close.focus();
  }
  function onDocumentKey(ev) {
    if (ev.key === "Escape") {
      ev.preventDefault();
      closePreview();
    } else if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "p") {
      // メニュー全体ではなく、配布資料だけを印刷する。
      ev.preventDefault();
      dom.preview.querySelector("iframe").contentWindow.print();
    }
  }
  function closePreview() {
    if (!dom || dom.preview.hidden) return false;
    dom.preview.hidden = true;
    dom.preview.textContent = "";
    dom.panel.inert = false;
    if (open && previewFocus?.isConnected) previewFocus.focus({ preventScroll: true });
    previewFocus = null;
    return true;
  }

  // ---- キー(ページの どの受け口より 先に受ける。読みこんだ時に 1回だけ 登録) ----
  function isTyping(target) {
    if (!target || !target.tagName) return false;
    const tag = target.tagName.toLowerCase();
    return tag === "input" || tag === "textarea" || tag === "select" || target.isContentEditable === true;
  }
  function onKey(ev) {
    if (!host || !dom) return;
    const dKey = (ev.key === "d" || ev.key === "D") && !ev.ctrlKey && !ev.metaKey && !ev.altKey;
    if (dKey && !isTyping(ev.target)) {
      // D:開く・閉じる(押しっぱなしの くり返しは 無視。ゲームへは 渡さない)
      ev.stopImmediatePropagation();
      if (ev.type === "keydown") {
        ev.preventDefault();
        if (!ev.repeat) setOpen(!open);
      }
      return;
    }
    if (!open) return;
    // 開いているあいだは 左右・決定を うしろのゲームへ 渡さない(パネルの中の 入力・ボタンは ブラウザが そのまま動かす)
    ev.stopImmediatePropagation();
    if (ev.type !== "keydown") return;
    if (dom.preview.querySelector('iframe[src^="/flyer?"]')) {
      onDocumentKey(ev);
      return;
    }
    const inside = ev.target && ev.target.nodeType === 1 && (dom.panel.contains(ev.target) || dom.preview.contains(ev.target));
    if (ev.key === "Escape") {
      ev.preventDefault();
      if (closePreview()) return;
      if (confirmDone) { closeConfirm(false); return; }
      setOpen(false);
      return;
    }
    const active = document.activeElement;
    if ((ev.key === "ArrowDown" || ev.key === "ArrowUp") && active && active.classList && active.classList.contains("mdm-tab")) {
      ev.preventDefault();
      const ids = catalog.categories.map((cat) => cat.id);
      const next = ids[Math.max(0, Math.min(ids.length - 1, ids.indexOf(current) + (ev.key === "ArrowDown" ? 1 : -1)))];
      showCat(next, true);
      return;
    }
    // フォーカスが パネルの外にあるときの 矢印・決定で、うしろのページを 動かさない(スクロール・ボタン)
    if (!inside && ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Enter", " "].includes(ev.key)) ev.preventDefault();
  }
  ["keydown", "keyup", "keypress"].forEach((type) => window.addEventListener(type, onKey, true));

  window.addEventListener("message", (ev) => {
    if (ev.origin !== window.location.origin) return;
    if (ev.data === "monjan-card-close") closePreview();
  });

  // ---- つなぐ・外す ----
  const api_ = {
    confirm, preview, leave, say,
    host: () => host,
    select: (id) => showCat(id, true),
    close: () => setOpen(false),
    refresh,
    value: (id) => values[id],
  };

  function attach(nextHost) {
    detach();
    host = nextHost;
    open = false;
    pinged = false;
    updaters = {};
    slotApis = {};
    catEls = {};
    tabEls = {};
    // パネルが持つ 値の はじめ(ページから もらえるものは もらう)
    catalog.categories.forEach((cat) => cat.groups.forEach((group) => group.items.forEach((item) => {
      if (item.page !== "shell" || item.id in values) return;
      const initial = host.get ? safely(() => host.get(item.id), undefined) : undefined;
      values[item.id] = initial !== undefined && initial !== null ? initial : item.def;
    })));
    const saved = safely(() => window.localStorage.getItem(CAT_KEY), null);
    current = catalog.category(saved) ? saved : "fav";

    const toggle = h("button", "mdm-toggle", "⚙");
    toggle.type = "button";
    toggle.title = "開発者メニュー(D キー)";
    toggle.setAttribute("aria-label", "開発者メニューを開く");
    toggle.addEventListener("click", () => setOpen(!open));

    const backdrop = h("div", "mdm-backdrop");
    backdrop.hidden = true;
    // うしろの ゲームへ クリックを 渡さない
    ["pointerdown", "pointerup", "click", "mousedown", "mouseup", "touchstart", "touchend", "wheel"].forEach((type) => {
      backdrop.addEventListener(type, (ev) => { ev.stopPropagation(); if (ev.cancelable && type !== "wheel") ev.preventDefault(); });
    });

    const panel = h("aside", "mdm");
    panel.setAttribute("aria-label", "開発者メニュー");
    panel.hidden = true;

    const head = h("header", "mdm-head");
    const row = h("div", "mdm-head__row");
    const where = h("b");
    const whereBox = h("span", "mdm-where", "現在地 ");
    whereBox.append(where);
    const close = h("button", "mdm-close", "×");
    close.type = "button";
    close.title = "とじる(D キー)";
    close.setAttribute("aria-label", "とじる");
    close.addEventListener("click", () => setOpen(false));
    row.append(h("strong", "mdm-title", "開発者メニュー"), whereBox, close);
    const chipRow = h("div", "mdm-chips");
    const chips = {};
    ["data", "manual", "auto", "perf"].forEach((key) => { chips[key] = h("span", "mdm-chip"); chipRow.append(chips[key]); });
    head.append(row, chipRow);

    const main = h("div", "mdm-main");
    const tabs = h("nav", "mdm-nav");
    tabs.setAttribute("role", "tablist");
    tabs.setAttribute("aria-orientation", "vertical");
    tabs.setAttribute("aria-label", "カテゴリー");
    const select = h("select", "mdm-catselect");
    select.setAttribute("aria-label", "カテゴリー");
    select.addEventListener("change", () => showCat(select.value, false));
    const body = h("div", "mdm-body");

    catalog.categories.forEach((cat) => {
      const tab = h("button", "mdm-tab" + (cat.gap ? " mdm-tab--gap" : ""), cat.label);
      tab.type = "button";
      tab.setAttribute("role", "tab");
      tab.addEventListener("click", () => showCat(cat.id, false));
      tabs.append(tab);
      tabEls[cat.id] = tab;
      const option = h("option", null, cat.label);
      option.value = cat.id;
      select.append(option);

      updaters[cat.id] = [];
      slotApis[cat.id] = [];
      const section = h("section", "mdm-cat");
      section.setAttribute("role", "tabpanel");
      section.setAttribute("aria-label", cat.label);
      section.dataset.cat = cat.id;
      section.hidden = true;
      section.append(h("h3", null, cat.label));
      body.append(section);
      catEls[cat.id] = section;
    });
    built = {};
    // ページの部品が 中の要素を 読みこみ時から 使う ページ(撮影)だけ、はじめに ぜんぶ 作る
    if (host.eager) catalog.categories.forEach((cat) => buildCat(cat.id));
    main.append(tabs, select, body);

    const confirmBox = h("div", "mdm-confirm");
    confirmBox.hidden = true;
    panel.append(head, main, confirmBox);
    const previewBox = h("div", "mdm-preview");
    previewBox.hidden = true;
    previewBox.addEventListener("click", (ev) => { if (ev.target === previewBox) closePreview(); });

    document.body.append(toggle, backdrop, panel, previewBox);
    dom = { toggle, backdrop, panel, where, chips, body, select, confirm: confirmBox, preview: previewBox };
    // 返す「外す」は 自分が つないだ分だけ(あとから 別のページ部品が つなぎ直していたら 何もしない。
    // React は 前の画面の 後片づけを 次の画面の 取り付けより あとに 走らせることがある)
    return () => { if (host === nextHost) detach(); };
  }

  function detach() {
    if (!dom) { host = null; return; }
    clearInterval(headerTimer);
    closeConfirm(false);
    open = false;
    Object.keys(slotApis).forEach((key) => slotApis[key].forEach((api) => safely(() => { if (api.hide) api.hide(); if (api.destroy) api.destroy(); })));
    [dom.toggle, dom.backdrop, dom.panel, dom.preview].forEach((node) => node.remove());
    dom = null;
    host = null;
    updaters = {};
    slotApis = {};
  }

  // ---- ほかのページからの 引き継ぎを 1回だけ 実行する ----
  // 目録で remote と決めた 見本の表示・演出だけ。引数も 目録の 選択肢にあるものだけを通す。
  // 返す値:見本の表示・演出を 実行したら true(ページの 自動開始と 同時に 走らせないため)
  function receive() {
    if (!host || !dom) return false;
    const handoff = nav.take(host.page);
    if (!handoff) return false;
    if (handoff.category && catalog.category(handoff.category)) {
      current = handoff.category;
      safely(() => window.localStorage.setItem(CAT_KEY, current));
    }
    let ran = false;
    if (handoff.kind !== "open") {
      const item = catalog.find(handoff.id);
      const kindOk = item && ((handoff.kind === "act" && item.t === "act") || (handoff.kind === "set" && item.t === "choice"));
      if (!kindOk || item.page !== host.page || item.remote !== true) return false;
      if (item.test && autoplayNow().on) return false;
      try {
        if (handoff.kind === "act") {
          const args = {};
          for (const key of item.args || []) {
            const choice = catalog.find(key);
            const value = handoff.args ? handoff.args[key] : undefined;
            if (!choice || !choice.options || !choice.options.some((option) => option.value === value)) return false;
            args[key] = value;
            values[key] = value;
          }
          if (host.run) host.run(item.id, args);
        } else {
          if (!item.options || !item.options.some((option) => option.value === handoff.value)) return false;
          if (host.set) host.set(item.id, handoff.value);
        }
        ran = true;
      } catch (e) {
        return false;
      }
    }
    if (handoff.reopen) setOpen(true);
    return ran;
  }

  root.shell = {
    attach, detach, receive, refresh,
    open: () => setOpen(true),
    close: () => setOpen(false),
    toggle: () => setOpen(!open),
    isOpen: () => open,
    select: (id) => showCat(id, true),
    value: (id) => values[id],
    setAlert: (catId, on) => {
      const tab = tabEls[catId];
      if (tab) tab.classList.toggle("mdm-tab--alert", !!on && !(open && current === catId));
    },
    confirm, preview,
  };
})();
