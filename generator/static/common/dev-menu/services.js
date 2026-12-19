// モンじゃん! 開発者メニューの ページに よらない 部分(2026年12月14日。design/dev-menu.md)。
//
// サーバーの いまの API を 読み書きするだけの 入れ物(目録 catalog.js の slot: "svc-…")を 作る。
// どのページでも 同じものが 動く:通し自動プレイ・負荷計測・モンスターの一覧・カードの確認・はがき印刷・スマホ接続・公開・名前生成テスト。
// 手で押す 有料 API・実印刷・外部公開は、対象と 出力先を 出して 確かめてから 1回だけ 送る(送っているあいだは 押せない・失敗しても 送り直さない)。
// ふつうの プレイの 自動印刷・自動公開(「たたかう!」)には さわらない。
(function () {
  "use strict";
  const root = (window.monjanDev = window.monjanDev || {});
  const AUTOPLAY_KEY = "monjan-autoplay";   // 通しの自動プレイ(撮影 dev.js・バトル devTools.ts と 同じ形)
  const PRINT_POLL_MS = 2000;
  const PUBLISH_POLL_MS = 3000;
  const PHONE_POLL_MS = 3000;
  const NAME_TEST_YEN = 0.1;   // 名前生成テスト 1回の 料金の目安(円。これ以下)

  const services = { server: null, slots: {}, selected: null };
  root.services = services;

  function h(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }
  function button(label, cls, title) {
    const btn = h("button", "mdm-btn" + (cls ? " " + cls : ""), label);
    btn.type = "button";
    if (title) btn.title = title;
    return btn;
  }
  function row() { const p = h("p", "mdm-row"); p.append.apply(p, arguments); return p; }
  function fillList(ul, texts) {
    ul.textContent = "";
    texts.forEach((text) => ul.append(h("li", null, text)));
  }
  function timeOf(iso) { return iso ? String(iso).slice(11, 19) : ""; }
  function idUrl(id) { return encodeURIComponent(id); }

  async function api(url, options) {
    const res = await fetch(url, options);
    let data = null;
    try { data = await res.json(); } catch (e) { /* JSON でない返事 */ }
    if (!res.ok) throw new Error((data && (data.detail || data.error)) || (res.status ? "サーバーの返事 " + res.status : "サーバーに つながりません"));
    return data || {};
  }

  /** 送っているあいだ ボタンを 押せなくする(連打で 2回 送らない)。失敗しても 送り直さない */
  async function guarded(btn, work) {
    if (btn.disabled) return;
    btn.disabled = true;
    try { await work(); } finally { btn.disabled = false; }
  }

  /** 生成サーバーに つながるか(バトルの 単体起動では つながらない) */
  services.ping = async function () {
    try {
      await api("/api/info");
      services.server = true;
    } catch (e) {
      services.server = false;
    }
    return services.server;
  };

  // ---- 通し自動プレイ(sessionStorage で ページを またぐ)----
  services.readAutoplay = function () {
    try {
      const value = JSON.parse(window.sessionStorage.getItem(AUTOPLAY_KEY) || "null");
      const slow = !!(value && value.slow === true);
      return value && value.on === true ? { on: true, loops: Number(value.loops) || 0, slow } : { on: false, loops: 0, slow };
    } catch (e) {
      return { on: false, loops: 0, slow: false };
    }
  };
  services.writeAutoplay = function (autoplay) {
    try {
      if (autoplay.on || autoplay.slow) window.sessionStorage.setItem(AUTOPLAY_KEY, JSON.stringify(autoplay));
      else window.sessionStorage.removeItem(AUTOPLAY_KEY);
    } catch (e) { /* 保存できなくても、このページの中では動く */ }
  };

  services.slots["svc-autoplay"] = function (box, shell) {
    const go = button("", "mdm-btn--primary");
    const state = h("span", "mdm-state");
    const slow = h("input");
    slow.type = "checkbox";
    const slowLabel = h("label", "mdm-check");
    slowLabel.append(slow, h("strong", null, "ゆっくり"), h("small", null, "子供の速さで決定・時間切れなし(全体の時間を測るとき)"), h("span", "mdm-keep", "このタブ内"));
    box.append(
      h("p", "mdm-note", "タイトル → 合体テスト → バトル(手はランダム)→ 結果 → カードゲット → タイトル を、止めるまで くり返します(API・印刷・公開なし)。" +
        "止めるのは この「■ 停止」。バトルでは パネルを開いているあいだ 一時停止します。"),
      row(go, state), slowLabel);
    const refresh = () => {
      const a = services.readAutoplay();
      go.textContent = a.on ? "■ 停止" : "▶ 通し自動プレイを開始";
      go.classList.toggle("mdm-btn--primary", !a.on);
      state.textContent = a.on ? "実行中(周回数 " + a.loops + ")" : "停止中";
      slow.checked = a.slow;
    };
    go.addEventListener("click", () => {
      const host = shell.host();
      const a = services.readAutoplay();
      const control = host && host.autoplay;
      if (a.on) {
        if (control) control.stop();
        else services.writeAutoplay({ on: false, loops: 0, slow: a.slow });
      } else if (control) {
        control.start();
      } else {
        // このページ(一覧)には 流すものが ないので、タイトルへ 移って 始める
        services.writeAutoplay({ on: true, loops: 0, slow: a.slow });
        shell.leave("/battle/", null, box.closest(".mdm-group"));
      }
      shell.refresh();
    });
    slow.addEventListener("change", () => {
      const host = shell.host();
      if (host && host.autoplay) host.autoplay.setSlow(slow.checked);
      else services.writeAutoplay(Object.assign({}, services.readAutoplay(), { slow: slow.checked }));
      shell.refresh();
    });
    refresh();
    return { refresh, show: refresh };
  };

  // ---- 負荷計測(common/perf-meter.js。ページを またいで つづく)----
  function ensurePerf(done) {
    if (window.monjanPerf) return;
    let script = document.querySelector('script[src*="perf-meter.js"]');
    if (!script) {
      script = document.createElement("script");
      script.src = "/static/common/perf-meter.js";
      document.head.appendChild(script);
    }
    script.addEventListener("load", done);
  }
  services.ensurePerf = ensurePerf;

  services.slots["svc-perf"] = function (box, shell, item) {
    const go = button("", "mdm-btn--primary");
    const clear = button("集計を消す", "mdm-btn--danger");
    const log = h("pre");
    const details = h("details", "mdm-text");
    details.open = !item.compact;
    details.append(h("summary", null, "場面ごとの集計(長いコマの多い順)"), log);
    box.append(
      h("p", "mdm-note", "左上に FPS と「長いコマ」(50ms 以上)の数を出し、場面ごとに集計します。通し自動プレイと いっしょに使うと、どの場面が重いか 分かります。"),
      row(go, clear, h("span", "mdm-keep", "このブラウザに保存")), details);
    const refresh = () => {
      const perf = window.monjanPerf;
      go.disabled = clear.disabled = !perf;
      go.textContent = perf && perf.isOn() ? "■ 計測を止める" : "▶ 計測を始める";
      go.classList.toggle("mdm-btn--primary", !(perf && perf.isOn()));
      if (details.open) log.textContent = perf ? perf.summaryText() : "(計器を 読みこめませんでした。サーバーから開いたときだけ 使えます)";
    };
    go.addEventListener("click", () => { if (window.monjanPerf) window.monjanPerf.toggle(); shell.refresh(); });
    clear.addEventListener("click", () => { if (window.monjanPerf) window.monjanPerf.clear(); shell.refresh(); });
    details.addEventListener("toggle", refresh);
    ensurePerf(() => shell.refresh());
    return { refresh, show: refresh };
  };

  // ---- カードの PDF・印刷(いまの API)----
  function saveCardPdf(id) {
    return api("/api/card-pdf/" + idUrl(id), { method: "POST" });
  }

  // ブラウザで印刷:見えない iframe で カードのページを開く(ページが 自分で 印刷する)。いっしょに PDF も残す
  const PRINT_FRAME_CLEANUP_MS = 10000;
  function browserPrint(id) {
    const old = document.getElementById("mdm-print-frame");
    if (old) old.remove();
    const frame = document.createElement("iframe");
    frame.id = "mdm-print-frame";
    frame.className = "mdm-print-frame";
    frame.setAttribute("aria-hidden", "true");
    frame.src = "/card?id=" + idUrl(id) + "&print=1";
    document.body.appendChild(frame);
    return saveCardPdf(id).catch((e) => ({ ok: false, error: e.message }));
  }
  window.addEventListener("message", (ev) => {
    if (ev.origin !== window.location.origin || ev.data !== "monjan-card-printed") return;
    const frame = document.getElementById("mdm-print-frame");
    if (frame && ev.source === frame.contentWindow) {
      setTimeout(() => { if (document.getElementById("mdm-print-frame") === frame) frame.remove(); }, PRINT_FRAME_CLEANUP_MS);
    }
  });

  // 印刷の設定と 直近の印刷(/api/print-jobs)。カードの確認と はがき印刷の 2つの入れ物が 同じものを見る
  const PRINT_MODES = { off: "off(刷らない)", pdf: "pdf(PDF を作るだけ)", printer: "printer(プリンターへ送る)" };
  const PRINT_STATUS = {
    queued: "待っている", waiting_no: "番号まち(1台目から No. を 待っている)", making: "PDF を作っている", sending: "プリンターへ送っている",
    sent: "✓ 送った", saved: "✓ PDF だけ(pdf)", failed: "× 失敗",
  };
  let printData = null;       // 最後に読めた /api/print-jobs
  let printError = "";
  const printWatchers = new Set();
  let printTimer = 0;
  async function loadPrint() {
    clearTimeout(printTimer);
    if (!printWatchers.size) return;
    try {
      printData = await api("/api/print-jobs");
      printError = "";
    } catch (e) {
      printError = "印刷の状態を 読めませんでした(" + e.message + ")";
    }
    printWatchers.forEach((fn) => fn());
    if (printWatchers.size) printTimer = setTimeout(loadPrint, PRINT_POLL_MS);   // 見ているあいだは 2秒ごとに
  }
  function watchPrint(fn) {
    return {
      show: () => { printWatchers.add(fn); loadPrint(); },
      hide: () => { printWatchers.delete(fn); if (!printWatchers.size) clearTimeout(printTimer); },
      refresh: fn,
    };
  }
  /** いまの 印刷のモードで できること:{ ok, label, reason, real } */
  function printAbility() {
    if (!printData) return { ok: false, reason: printError || "印刷の設定を 取得中です" };
    if (printData.locked) return { ok: false, reason: "印刷停止中です。タイトルで F2 → 実機印刷 から開始してください" };
    if (printData.mode === "off") return { ok: false, reason: "PRINT_MODE=off のため 印刷できません(.env を変えて サーバーを 起動し直す)" };
    if (printData.mode === "pdf") return { ok: true, real: false };
    return { ok: true, real: true };
  }
  function printerLabel() {
    if (!printData) return "未取得";
    return printData.mode === "printer" ? (printData.printer || "既定のプリンター") + "(PRINT_MODE=printer)" : "PDF だけ(PRINT_MODE=pdf。プリンターへは 送りません)";
  }

  /** はがきの 表を 刷る列に積む(刷ったことがあっても もう一度)。実印刷なら 対象・面・枚数・出力先を 確かめてから */
  async function requestCardPrint(shell, target, msgBox) {
    const ability = printAbility();
    if (!ability.ok) { msgBox.textContent = ability.reason; return; }
    if (ability.real) {
      const ok = await shell.confirm({
        title: "はがきを 印刷します(実印刷)",
        rows: [["対象", target.label], ["面", "表(光沢の面)"], ["枚数", "1枚"], ["出力先", printerLabel()]],
        ok: "印刷する", danger: true,
      });
      if (!ok) { msgBox.textContent = "キャンセルしました(送っていません)。"; return; }
    }
    try {
      const res = await api("/api/card-print/" + idUrl(target.id) + "?force=true", { method: "POST" });
      msgBox.textContent = res.queued ? "刷る列に 積みました(" + res.mode + ")" : res.reason || res.error || "積みませんでした";
    } catch (e) {
      msgBox.textContent = "積めませんでした(" + e.message + ")。自動では 送り直しません。";
    }
    loadPrint();
  }

  // 「計測・記録」を開いたときと手動更新のときだけ集計する。
  function fileSize(bytes) {
    const units = ["B", "KiB", "MiB", "GiB", "TiB"];
    let i = 0;
    while (bytes >= 1024 && i < units.length - 1) { bytes /= 1024; i++; }
    return bytes.toLocaleString("ja-JP", { maximumFractionDigits: 2 }) + " " + units[i];
  }

  services.slots["svc-storage"] = function (box) {
    const reload = button("容量を更新");
    const status = h("span", "mdm-state");
    status.setAttribute("role", "status");
    const stats = h("dl", "mdm-storage");
    const details = h("div", "mdm-state");
    box.append(stats, details, row(reload, status));
    const load = () => guarded(reload, async () => {
      status.textContent = "集計中…";
      try {
        const data = await api("/api/storage-usage", { cache: "no-store" });
        if (!Number.isFinite(data.outputs_bytes)) throw new Error();
        stats.replaceChildren();
        for (const [label, value] of [
          ["保存モンスター", data.monsters.toLocaleString("ja-JP") + "体"],
          ["使用容量", fileSize(data.outputs_bytes + data.uploads_bytes)],
          ["ドライブの空き", fileSize(data.free_bytes)],
        ]) {
          const cell = h("div");
          cell.append(h("dt", null, label), h("dd", null, value));
          stats.append(cell);
        }
        details.replaceChildren(
          h("div", null, "outputs と uploads の合計のうち、候補画像 " + fileSize(data.candidate_bytes) +
            "、撮影写真 " + fileSize(data.photo_bytes) + "（過去の分を含む）"),
          h("div", null, "新規の候補画像は" + (data.keep_candidates ? "保存" : "選択確定後に整理") +
            "、撮影写真は" + (data.keep_photos ? "生成成功時に保存" : "生成後に整理")),
        );
        status.textContent = data.partial ? "読み取れた分のみ表示" : new Date().toLocaleTimeString("ja-JP") + " 更新";
      } catch {
        stats.replaceChildren();
        details.replaceChildren();
        status.textContent = "容量を取得できません。生成サーバーへの接続を確認してください。";
      }
    });
    reload.addEventListener("click", load);
    return { show: load };
  };

  // ---- PC 2台の つなぎ(/api/pc-link/status。app/pc_link.py。2026年12月16日)----
  // 2台で 展示するときに、どちらの PC か・1台目と つながっているか・番号まちの 枚数を 見る(読むだけ)
  const PCLINK_POLL_MS = 5000;
  services.slots["svc-pclink"] = function (box) {
    const stats = h("dl", "mdm-storage");
    const problems = h("ul", "mdm-state");
    const note = h("p", "mdm-note",
      ".env の PC_LINK(off = 1台だけ / main = 1台目(番号係)/ sub = 2台目)。2台目は 1台目から No. を もらい、" +
      "つながらないあいだは「番号まち」(刷るときに 最大90秒 待ち、来なければ No.---- で 刷る)。");
    box.append(stats, problems, note);
    let timer = 0;
    let shown = false;
    const put = (pairs) => {
      stats.replaceChildren();
      for (const [label, value] of pairs) {
        const cell = h("div");
        cell.append(h("dt", null, label), h("dd", null, value));
        stats.append(cell);
      }
    };
    async function load() {
      clearTimeout(timer);
      if (!shown) return;
      try {
        const s = await api("/api/pc-link/status", { cache: "no-store" });
        const pairs = [["この PC", (s.role_label || s.role) + "(" + (s.pc || "?") + ")"]];
        if (s.role === "main") {
          pairs.push(["最後に 出した No.", Number.isInteger(s.last_no) ? String(s.last_no).padStart(4, "0") : "まだ"]);
          const seen = Object.entries(s.seen || {}).map(([pc, at]) => pc + " " + timeOf(at));
          pairs.push(["2台目から", seen.length ? seen.join("・") : "まだ 連絡なし"]);
        } else if (s.role === "sub") {
          pairs.push(["1台目", s.main_url || "(MAIN_PC_URL が 空)"]);
          pairs.push(["つながり", s.connected === true ? "✓ つながっている" : s.connected === false ? "× つながらない" : "確かめ中"]);
          pairs.push(["番号まち", (s.pending || 0) + " 枚"]);
          if (s.last_error) pairs.push(["最後の エラー", s.last_error]);
        }
        put(pairs);
        fillList(problems, (s.problems || []).map((p) => "⚠ " + p));
      } catch (e) {
        put([["この PC", "(読めませんでした)"]]);
        fillList(problems, []);
      }
      timer = setTimeout(load, PCLINK_POLL_MS);
    }
    return { show: () => { shown = true; load(); }, hide: () => { shown = false; clearTimeout(timer); } };
  };

  // ---- モンスター(outputs/ の 新しい順に 30件)----
  services.slots["svc-monsters"] = function (box, shell) {
    const list = h("ul", "mdm-monsters");
    const msg = h("p", "mdm-msg");
    const reload = button("更新");
    box.append(row(reload, h("span", "mdm-state", "outputs/ の 新しい順に 30件")), msg, list);
    const groupEl = () => box.closest(".mdm-group");
    async function load() {
      try {
        const data = await api("/api/recent-monsters");
        const monsters = Array.isArray(data.monsters) ? data.monsters : [];
        list.textContent = "";
        monsters.forEach((m) => {
          const li = h("li");
          const img = h("img");
          img.src = m.image;
          img.width = img.height = 56;
          img.loading = "lazy";
          img.alt = "";
          const text = h("span", "mdm-monsters__text");
          text.append(h("strong", null, m.name), h("small", null, m.animal + " × " + m.object + "・" + String(m.created_at).replace("T", " ")));
          const actions = h("span", "mdm-monsters__actions");
          const target = { id: m.id, label: m.name + "(" + m.id + ")" };
          const fight = button("戦う", "mdm-btn--primary", "このモンスターで バトルへ(印刷・公開は しません)");
          fight.addEventListener("click", () => shell.leave("/battle/?photo=" + idUrl(m.id), null, groupEl()));
          const card = button("カードを見る", "", "カードを 画面に重ねて見る");
          card.addEventListener("click", () => shell.preview("/card?id=" + idUrl(m.id) + "&embed=1"));
          const pdf = button("PDFを保存", "", "outputs/ のフォルダに card.pdf を残す(約8秒)");
          pdf.addEventListener("click", () => guarded(pdf, async () => {
            msg.textContent = m.name + " の PDF を 作っています(約8秒)…";
            try {
              const res = await saveCardPdf(m.id);
              msg.textContent = res.ok ? "outputs/" + res.output_dir + "/" + res.file + " に 保存しました" : "PDF を 作れませんでした(" + (res.error || "?") + ")";
            } catch (e) {
              msg.textContent = "PDF を 作れませんでした(" + e.message + ")";
            }
          }));
          const print = button("印刷へ", "", "このモンスターを 対象にして「カード・印刷」を開く");
          print.addEventListener("click", () => { services.selected = target; shell.select("print"); });
          const record = button("生成記録", "", "一覧で このカードと 生成記録(プロンプトなど)を開く");
          record.addEventListener("click", () => shell.leave("/gallery?dev=1&open=" + idUrl(m.id), null, groupEl()));
          actions.append(fight, card, pdf, print, record);
          li.append(img, text, actions);
          list.append(li);
        });
        msg.textContent = monsters.length ? "" : "まだ ありません(outputs/ が空)。";
      } catch (e) {
        list.textContent = "";
        msg.textContent = "一覧を 読めませんでした(生成サーバーに つないだときだけ 使えます)。";
      }
    }
    reload.addEventListener("click", load);
    return { show: load };
  };

  // ---- カードの確認(いまのカード / モンスターで えらんだカード)----
  services.slots["svc-card"] = function (box, shell) {
    const targetLine = h("p", "mdm-target");
    const back = button("現在のカードに戻す");
    const view = button("カードを見る", "", "画面に重ねて見るだけ(無料)");
    const pdf = button("PDFを保存", "", "outputs/ に card.pdf を残す(約8秒)");
    const browser = button("ブラウザで印刷", "", "このブラウザの印刷で 1枚(PDF も保存)");
    const hagaki = button("はがきを印刷", "mdm-btn--danger", "サーバーが はがきの表を プリンターへ送る");
    const msg = h("p", "mdm-msg");
    box.append(targetLine, row(view, pdf), row(browser, hagaki), msg);
    const current = () => {
      if (services.selected) return Object.assign({ chosen: true, viewUrl: "/card?id=" + idUrl(services.selected.id) + "&embed=1" }, services.selected);
      const host = shell.host();
      return (host && host.cardTarget && host.cardTarget()) || null;
    };
    const refresh = () => {
      const target = current();
      targetLine.textContent = target
        ? (target.chosen ? "対象(モンスターで選択):" : "対象(現在のカード):") + target.label
        : "対象:なし(「モンスター」で えらぶと ここに入ります)";
      if (target && target.chosen) targetLine.append(" ", back);
      const real = !!(target && target.id && target.id !== "demo");
      const ability = printAbility();
      view.disabled = !(target && target.viewUrl);
      pdf.disabled = browser.disabled = !real;
      pdf.title = browser.title = real ? "" : "見本・未保存のカードは 対象外です";
      hagaki.disabled = !real || !ability.ok;
      hagaki.textContent = ability.ok && !ability.real ? "はがきの PDF を作る(印刷しない)" : "はがきを印刷";
      hagaki.classList.toggle("mdm-btn--danger", !(ability.ok && !ability.real));
      hagaki.title = !real ? "見本・未保存のカードは 対象外です" : ability.ok ? "" : ability.reason;
    };
    back.addEventListener("click", () => { services.selected = null; shell.refresh(); });
    view.addEventListener("click", () => { const t = current(); if (t && t.viewUrl) shell.preview(t.viewUrl); });
    pdf.addEventListener("click", () => guarded(pdf, async () => {
      const t = current();
      msg.textContent = "PDF を 作っています(約8秒)…";
      try {
        const res = await saveCardPdf(t.id);
        msg.textContent = res.ok ? "outputs/" + res.output_dir + "/" + res.file + " に 保存しました" : "PDF を 作れませんでした(" + (res.error || "?") + ")";
      } catch (e) { msg.textContent = "PDF を 作れませんでした(" + e.message + ")"; }
    }));
    browser.addEventListener("click", () => guarded(browser, async () => {
      const t = current();
      const ok = await shell.confirm({
        title: "ブラウザで 印刷します(実印刷)",
        rows: [["対象", t.label], ["面", "表"], ["枚数", "1枚"], ["出力先", "このブラウザの印刷(キオスクでは 既定のプリンターへ すぐ)+ PDF 保存"]],
        ok: "印刷する", danger: true,
      });
      if (!ok) { msg.textContent = "キャンセルしました(送っていません)。"; return; }
      msg.textContent = "ブラウザの印刷へ 送りました。PDF も 作っています…";
      const res = await browserPrint(t.id);
      msg.textContent = res && res.ok ? "ブラウザの印刷へ 送りました。PDF:outputs/" + res.output_dir + "/" + res.file : "ブラウザの印刷へ 送りました(PDF は 作れませんでした)";
    }));
    hagaki.addEventListener("click", () => guarded(hagaki, () => requestCardPrint(shell, current(), msg)));
    return watchPrint(refresh);
  };

  // ---- はがき印刷(サーバー経由。app/printing.py)----
  services.slots["svc-print"] = function (box, shell) {
    const info = h("ul", "mdm-info");
    const test = button("最新を試し刷り", "mdm-btn--danger", "outputs/ の いちばん新しいモンスターを もう一度 刷る(位置合わせ用)");
    const frontPdf = button("表の PDF(最新)", "", "刷らずに、いちばん新しいモンスターの 表の PDF を作って 見る(約8秒)");
    const reload = button("更新");
    const msg = h("p", "mdm-msg");
    const copies = h("input");
    copies.type = "number"; copies.min = "1"; copies.max = "20"; copies.value = "10";
    const copiesLabel = h("label", "mdm-field", "うら面の枚数 ");
    copiesLabel.append(copies);
    const backPrint = button("うら面を印刷", "mdm-btn--danger", "うらを 刷る列に積む");
    const backPdf = button("うらの PDF", "", "うらの PDF を作って 見る(約8秒)");
    const backMsg = h("p", "mdm-msg");
    const paper = h("details", "mdm-text");
    const paperInfo = h("ul", "mdm-info");
    const front = button("いまの既定を 表用に覚える");
    const back = button("いまの既定を うら用に覚える");
    const forget = button("覚えた設定を削除", "mdm-btn--danger");
    const paperMsg = h("p", "mdm-msg");
    paper.append(h("summary", null, "用紙設定(表用・うら用を 覚える)"),
      h("p", "mdm-note", "PRINT_ENGINE=gdi(既定)のとき。覚えていない面は その時の 既定(用紙サイズだけ はがき)で 刷ります。" +
        "フチなし・拡大/縮小・出力用紙サイズが はがき以外 などの 実寸に ならない 設定は、刷らずに 止めます(⚠ に 理由)。"),
      paperInfo, row(front, back, forget), paperMsg);

    // 大きさと位置の補正(2026年12月15日。app/print_calibration.py):面ごとに ものさしを 補正なしで 刷り、
    // 紙の ふちから 4本の線まで 定規で 測って 入れる。gdi は その面の 倍率・ずれの 逆で 置く
    const calibBox = h("details", "mdm-text");
    calibBox.open = true;
    const calibInfo = h("ul", "mdm-info");
    const calibMsg = h("p", "mdm-msg");
    const sheetFront = button("ものさしを刷る(表用)", "mdm-btn--danger", "補正なしで 1枚。はがきの 光沢の面に 刷る");
    const sheetBack = button("ものさしを刷る(うら用)", "mdm-btn--danger", "補正なしで 1枚。同じ はがきを 左右に 裏返して 宛名面に 刷る");
    const sheetView = button("ものさしを見る", "", "刷らずに 見る(無料)");
    const MEASURES = [["left", "A 左のふち→左の線", 10], ["right", "B 左のふち→右の線", 90], ["top", "C 上のふち→上の線", 10], ["bottom", "D 上のふち→下の線", 138]];
    const CALIB_SIDES = [["front", "表用(光沢の面)"], ["back", "うら用(宛名面)"]];
    const calibForms = {};
    const calibBlocks = CALIB_SIDES.map(([side, label]) => {
      const inputs = {};
      const fields = MEASURES.map(([key, text, guess]) => {
        const input = h("input");
        input.type = "number"; input.step = "0.1"; input.placeholder = String(guess);
        input.style.width = "6.5em";   // 「138.9」が 欠けない 幅
        input.addEventListener("input", () => { calibForms[side].dirty = true; });
        inputs[key] = input;
        const lab = h("label", "mdm-field", text + " ");
        lab.append(input, " mm");
        return lab;
      });
      const save = button("保存", "mdm-btn--primary", "測った 4つを 覚える(刷るときに 使う)");
      const clear = button("削除", "", "この面の 補正を 消す(補正なしで 刷る)");
      const state = h("p", "mdm-note");
      calibForms[side] = { inputs, state, save, clear, dirty: false };
      const block = h("div");
      block.append(h("h5", null, label), row(fields[0], fields[1]), row(fields[2], fields[3]), row(save, clear), state);
      return block;
    });
    calibBox.append(h("summary", null, "大きさと位置の補正(ものさし)"),
      h("p", "mdm-note", "プリンターは 実寸で 送っても 紙の上で 少し ずれ・わずかに 伸び縮み します。うらは 紙を 左右に 裏返すので 横の ずれは 2倍に 効きます。" +
        "面ごとに 1回 測ると、カードが 63×88mm ぴったり・表と うらが 重なるように 直します(gdi のとき。プリンター・用紙の種類を 替えたら 測り直す)。"),
      h("p", "mdm-note", "① 表用を はがきの 光沢の面に 刷る ② 同じ はがきを 左右に 裏返し(郵便番号の辺は 先のまま)うら用を 宛名面に 刷る " +
        "③ それぞれの面を 上にして(郵便番号の辺が 上)、紙の ふちから 線の まんなか まで 短い棒の所を 定規で 測り、下に 入れて 保存 ④「最新を試し刷り」で トンボが 63×88mm か 確かめる"),
      row(sheetFront, sheetBack, sheetView), calibInfo, ...calibBlocks, calibMsg);

    const table = h("table", "mdm-table");
    table.innerHTML = "<thead><tr><th>No.</th><th>名前</th><th>状態</th><th>時刻</th><th></th></tr></thead><tbody></tbody>";
    const tbody = table.querySelector("tbody");
    box.append(
      h("p", "mdm-note", "ふつうの プレイでは「たたかう!」で 自動で 刷ります(見本・通し自動プレイでは 刷りません)。ここは 手で 刷り直す・確かめる ための 操作です。"),
      h("h5", null, "印刷先"), info, row(test, frontPdf, reload), msg,
      h("h5", null, "カードのうら(前の日に まとめて刷る)"), row(copiesLabel, backPrint, backPdf), backMsg,
      paper, calibBox, h("h5", null, "印刷の履歴(新しい順・サーバーを起動してから)"), table);

    async function newest() {
      const data = await api("/api/recent-monsters");
      const monsters = Array.isArray(data.monsters) ? data.monsters : [];
      return monsters.length ? monsters[0] : null;
    }
    const refresh = () => {
      const ability = printAbility();
      const real = ability.ok && ability.real;
      test.disabled = backPrint.disabled = sheetFront.disabled = sheetBack.disabled = !ability.ok;
      test.title = backPrint.title = ability.ok ? "" : ability.reason;
      test.textContent = ability.ok && !real ? "最新の PDF を作る(印刷しない)" : "最新を試し刷り";
      backPrint.textContent = ability.ok && !real ? "うら面の PDF を作る(印刷しない)" : "うら面を印刷";
      sheetFront.textContent = ability.ok && !real ? "ものさしを作る(表用・印刷しない)" : "ものさしを刷る(表用)";
      sheetBack.textContent = ability.ok && !real ? "ものさしを作る(うら用・印刷しない)" : "ものさしを刷る(うら用)";
      [test, backPrint, sheetFront, sheetBack].forEach((btn) => btn.classList.toggle("mdm-btn--danger", !(ability.ok && !real)));
      if (printData) refreshCalibration(printData);
      if (!printData) { fillList(info, [printError || "取得中…"]); return; }
      const d = printData;
      fillList(info, [
        "出力先:" + (PRINT_MODES[d.mode] || d.mode),
        "プリンター:" + d.printer + "(" + d.settings + ")",
        d.engine === "sumatra"
          ? "送り方:SumatraPDF(" + (d.sumatra_found ? "✓ " : "× 見つかりません ") + d.sumatra + ")"
          : "送り方:gdi(紙の左上の角を基準に 実寸で置く)",
        "位置のずれ:右 " + (d.offset_mm || [0, 0])[0] + "mm・下 " + (d.offset_mm || [0, 0])[1] + "mm",
      ].concat(printError ? ["⚠ " + printError] : []));
      // 用紙設定(gdi):表用・うら用に 覚えた設定・プリンターの 刷れないふち
      const lines = [];
      const gdi = d.gdi;
      if (d.engine !== "gdi") lines.push("PRINT_ENGINE=sumatra なので 使いません(印刷設定の既定で 刷ります)");
      else if (!gdi) lines.push("PRINT_MODE=printer のときに プリンターへ 問い合わせます");
      else if (!gdi.ok) lines.push("× プリンターを 読めません:" + gdi.error);
      else {
        const m = gdi.margins_mm;
        lines.push("プリンター:" + gdi.printer + "(" + gdi.dpi[0] + "dpi・紙 " + gdi.paper_mm.join("×") + "mm)");
        lines.push("刷れないふち:左 " + m.left + "・上 " + m.top + "・右 " + m.right + "・下 " + m.bottom + "mm");
        [["front", "表"], ["back", "うら"]].forEach(([side, label]) => {
          const s = gdi.sides[side] || {};
          const from = s.source === "remembered" ? "覚えた設定(" + String(s.saved_at).replace("T", " ") + ")" : "いまの既定";
          lines.push(label + ":" + from + "・用紙の種類 " + (s.media_name || "?") + "(番号 " + s.media_type + ")・用紙サイズ " + s.paper_size +
            (s.paper_size === 43 ? "(はがき)" : "") + "・" + s.orientation + (s.warning ? "・⚠ " + s.warning : "") +
            (s.problems && s.problems.length ? "・⚠ このままでは 刷れません:" + s.problems.join("・") : ""));
        });
      }
      fillList(paperInfo, lines);
      // 履歴
      tbody.textContent = "";
      (d.jobs || []).forEach((job) => {
        const tr = h("tr");
        [
          Number.isInteger(job.no) ? String(job.no).padStart(4, "0") : "----",
          job.name + (job.count > 1 ? "(" + job.count + "回目)" : ""),
          (PRINT_STATUS[job.status] || job.status) + (job.error ? ":" + job.error : ""),
          timeOf(job.queued_at) + (job.finished_at ? " → " + timeOf(job.finished_at) : ""),
        ].forEach((text, i) => {
          const td = h("td", i === 2 && job.status === "failed" ? "mdm-error" : null, text);
          tr.append(td);
        });
        const actions = h("td");
        const isBack = job.kind === "back";   // カードの うら(モンスターの フォルダが ない)
        if (!isBack) {
          const again = button("再印刷");
          again.disabled = !ability.ok;
          again.title = ability.ok ? "" : ability.reason;
          again.addEventListener("click", () => guarded(again, () => requestCardPrint(shell, { id: job.output_dir, label: job.name + "(" + job.output_dir + ")" }, msg)));
          actions.append(again);
        }
        const pdf = button("PDF");
        pdf.disabled = !["sent", "saved", "sending"].includes(job.status);
        pdf.addEventListener("click", () => shell.preview(isBack ? "/api/card-back-pdf" : "/api/card-sheet-pdf/" + idUrl(job.output_dir), "カードのPDF"));
        actions.append(pdf);
        tr.append(actions);
        tbody.append(tr);
      });
      if (!(d.jobs || []).length) tbody.innerHTML = '<tr><td colspan="5">まだ ありません</td></tr>';
    };

    /** 大きさと位置の補正の 表示(2秒ごと)。入力中の値は 上書きしない(まだ さわっていない 空の欄だけ 覚えた値で うめる) */
    function refreshCalibration(d) {
      const c = d.calibration || { sides: {} };
      const lines = [];
      if (d.engine !== "gdi") lines.push("⚠ PRINT_ENGINE=sumatra なので 補正は 使いません");
      CALIB_SIDES.forEach(([side, label]) => {
        const s = c.sides && c.sides[side];
        const form = calibForms[side];
        if (!s) {
          form.state.textContent = "まだ 測っていません(補正なしで 刷ります)";
          return;
        }
        const sign = (v) => (v >= 0 ? "+" : "") + v;
        form.state.textContent = (s.warning ? "⚠ " + s.warning + "。" : "") +
          "覚えた補正(" + String(s.saved_at).replace("T", " ") + "):倍率 横 " + s.scale_pct[0] + "%・縦 " + s.scale_pct[1] +
          "%・ずれ 横 " + sign(s.shift_mm[0]) + "mm・縦 " + sign(s.shift_mm[1]) + "mm。補正なしだと カードは " +
          s.uncorrected_card.size_mm.join("×") + "mm で 出ます(63×88mm に 直して 刷ります)";
        if (!form.dirty && s.measured) {
          MEASURES.forEach(([key]) => {
            const input = form.inputs[key];
            if (input.value === "" && document.activeElement !== input) input.value = String(s.measured[key]);
          });
        }
      });
      if (c.uncorrected_mismatch) {
        lines.push("補正なしだと 表と うらの カードは 横に " + c.uncorrected_mismatch.x_mm + "mm・縦に " + c.uncorrected_mismatch.y_mm + "mm ずれます(補正して 重ねます)");
      }
      fillList(calibInfo, lines);
    }
    async function printSheet(side) {
      const ability = printAbility();
      if (!ability.ok) { calibMsg.textContent = ability.reason; return; }
      const label = side === "front" ? "表用(光沢の面に)" : "うら用(宛名面に。はがきを 左右に 裏返して)";
      if (ability.real) {
        const ok = await shell.confirm({
          title: "ものさしを 印刷します(実印刷)",
          rows: [["対象", "ものさし " + label], ["補正", "なし(測るため)"], ["枚数", "1枚"], ["出力先", printerLabel()]],
          ok: "印刷する", danger: true,
        });
        if (!ok) { calibMsg.textContent = "キャンセルしました(送っていません)。"; return; }
      }
      try {
        const res = await api("/api/print-calibration-sheet/" + side, { method: "POST" });
        calibMsg.textContent = res.queued ? "ものさし " + label + " を 刷る列に 積みました(" + res.mode + ")" : res.reason || res.error || "積みませんでした";
      } catch (e) {
        calibMsg.textContent = "積めませんでした(" + e.message + ")。自動では 送り直しません。";
      }
      loadPrint();
    }
    sheetFront.addEventListener("click", () => guarded(sheetFront, () => printSheet("front")));
    sheetBack.addEventListener("click", () => guarded(sheetBack, () => printSheet("back")));
    sheetView.addEventListener("click", () => shell.preview("/api/print-calibration-sheet/front", "ものさし(表用)"));
    CALIB_SIDES.forEach(([side, label]) => {
      const form = calibForms[side];
      form.save.addEventListener("click", () => guarded(form.save, async () => {
        const body = {};
        for (const [key, text] of MEASURES) {
          const value = Number(form.inputs[key].value);
          if (form.inputs[key].value === "" || !Number.isFinite(value)) { calibMsg.textContent = label + ":" + text + " を 入れてください"; return; }
          body[key] = value;
        }
        try {
          const res = await api("/api/print-calibration/" + side, {
            method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
          });
          form.dirty = false;
          const s = res.info && res.info.sides && res.info.sides[side];
          calibMsg.textContent = label + " の 補正を 覚えました" + (s ? "(倍率 横 " + s.scale_pct[0] + "%・縦 " + s.scale_pct[1] + "%)" : "") +
            "。「最新を試し刷り」で トンボを 確かめてください。";
        } catch (e) {
          calibMsg.textContent = label + ":覚えられませんでした(" + e.message + ")";
        }
        loadPrint();
      }));
      form.clear.addEventListener("click", () => guarded(form.clear, async () => {
        const ok = await shell.confirm({
          title: "大きさと位置の補正を 削除します(設定)",
          rows: [["対象", label], ["このあと", "補正なしで 刷ります"]],
          ok: "削除する", danger: true,
        });
        if (!ok) return;
        try {
          await api("/api/print-calibration/" + side + "?forget=true", { method: "POST" });
          MEASURES.forEach(([key]) => { form.inputs[key].value = ""; });
          form.dirty = false;
          calibMsg.textContent = label + " の 補正を 削除しました。";
        } catch (e) {
          calibMsg.textContent = "削除できませんでした(" + e.message + ")";
        }
        loadPrint();
      }));
    });

    reload.addEventListener("click", loadPrint);
    test.addEventListener("click", () => guarded(test, async () => {
      try {
        const m = await newest();
        if (!m) { msg.textContent = "outputs/ に モンスターが ありません。"; return; }
        await requestCardPrint(shell, { id: m.id, label: "最新:" + m.name + "(" + m.id + ")" }, msg);
      } catch (e) { msg.textContent = "一覧を 読めませんでした。"; }
    }));
    frontPdf.addEventListener("click", () => guarded(frontPdf, async () => {
      try {
        const m = await newest();
        if (!m) { msg.textContent = "outputs/ に モンスターが ありません。"; return; }
        msg.textContent = "";
        shell.preview("/api/card-sheet-pdf/" + idUrl(m.id) + "?make=true", m.name + " の表のPDF");
      } catch (e) { msg.textContent = "一覧を 読めませんでした。"; }
    }));
    backPdf.addEventListener("click", () => {
      backMsg.textContent = "";
      shell.preview("/api/card-back-pdf", "カードのうらのPDF");
    });
    backPrint.addEventListener("click", () => guarded(backPrint, async () => {
      const ability = printAbility();
      const count = Math.max(1, Math.min(20, Number(copies.value) || 0));
      if (!ability.ok) { backMsg.textContent = ability.reason; return; }
      if (ability.real) {
        const ok = await shell.confirm({
          title: "カードの うら面を 印刷します(実印刷)",
          rows: [["対象", "カードの うら(全員 同じ)"], ["面", "うら(宛名面)"], ["枚数", count + "枚"], ["出力先", printerLabel()]],
          ok: "印刷する", danger: true,
        });
        if (!ok) { backMsg.textContent = "キャンセルしました(送っていません)。"; return; }
      }
      try {
        const res = await api("/api/card-back-print?copies=" + count, { method: "POST" });
        backMsg.textContent = res.queued ? "うらを " + count + "枚 刷る列に 積みました(" + res.mode + ")" : res.reason || res.error || "積みませんでした";
      } catch (e) {
        backMsg.textContent = "積めませんでした(" + e.message + ")。自動では 送り直しません。";
      }
      loadPrint();
    }));
    async function remember(side, forgetIt) {
      try {
        const data = await api("/api/print-devmode/" + side + (forgetIt ? "?forget=true" : ""), { method: "POST" });
        paperMsg.textContent = forgetIt ? "覚えた設定を 削除しました。"
          : (side === "front" ? "表" : "うら") + "用に 覚えました:用紙の種類 " + (data.media_name || "?") + "(番号 " + data.media_type + ")" +
            (data.problems && data.problems.length ? "。⚠ このままでは 刷れません:" + data.problems.join("・") + "(印刷設定を 直して もう一度 覚える)" : "");
      } catch (e) {
        paperMsg.textContent = "できませんでした(" + e.message + ")";
      }
      loadPrint();
    }
    front.addEventListener("click", () => guarded(front, () => remember("front")));
    back.addEventListener("click", () => guarded(back, () => remember("back")));
    forget.addEventListener("click", () => guarded(forget, async () => {
      const ok = await shell.confirm({
        title: "覚えた 用紙設定を 削除します(設定)",
        rows: [["対象", "表用・うら用の 両方"], ["このあと", "その時の「印刷設定」の既定で 刷ります"]],
        ok: "削除する", danger: true,
      });
      if (!ok) return;
      await remember("front", true);
      await remember("back", true);
    }));
    return watchPrint(refresh);
  };

  // ---- スマホ接続 ----
  // 撮影ページでは core.js・boot.js が 同じ ID(phone-status・phone-url)へ 書くので、ID は 変えない
  services.slots["svc-phone"] = function (box, shell) {
    const onGen = shell.host() && shell.host().page === "gen";
    const status = h("span", "status status-off", "未取得");
    const url = h("code", null, "読み込み中...");
    const qr = h("img", "mdm-qr");
    qr.alt = "接続用の QR コード";
    qr.width = qr.height = 160;
    if (onGen) { status.id = "phone-status"; url.id = "phone-url"; qr.id = "qr"; status.textContent = "未接続"; }
    const state = h("p", null, "接続状態:");
    state.append(status);
    const urlLine = h("p", null, "接続用 URL:");
    urlLine.append(url);
    box.append(state, urlLine, qr, h("p", "mdm-note", "スマホで この URL を開くか、QR コードを読みます。スマホは 会場の PC と 同じ Wi-Fi に つないでください。"));
    let timer = 0;
    let shown = false;
    async function load() {
      clearTimeout(timer);
      if (!shown) return;
      if (!qr.getAttribute("src")) qr.src = "/api/qr";
      try {
        const info = await api("/api/info");
        url.textContent = info.phone_url || "未取得";
        status.textContent = info.phone_connected ? "接続中" : "未接続";
        status.className = "status " + (info.phone_connected ? "status-on" : "status-off");
      } catch (e) {
        if (!onGen) { status.textContent = "未取得"; url.textContent = "(読めませんでした)"; }
      }
      timer = setTimeout(load, PHONE_POLL_MS);
    }
    return { show: () => { shown = true; load(); }, hide: () => { shown = false; clearTimeout(timer); } };
  };

  // ---- 公開(app/publish.py)----
  const PUBLISH_MODES = { off: "off(公開しない)", local: "local(手元に作るだけ)", cloudflare: "cloudflare(上げる)" };
  services.slots["svc-publish"] = function (box, shell) {
    const info = h("ul", "mdm-info");
    const now = button("手動で更新(いま 上げる)", "mdm-btn--danger");
    const previewBtn = button("手元で確認", "", "上げる中身を 手元で見る(/public-preview/)");
    const reload = button("状態を再取得");
    const msg = h("p", "mdm-msg");
    const url = h("code");
    const qr = h("img", "mdm-qr");
    qr.alt = "公開ページの QR コード";
    qr.width = qr.height = 240;
    qr.hidden = true;
    const links = h("ul", "mdm-info");
    [["/flyer?design=all", "フライヤー(A4)の 4案を 見くらべる"], ["/flyer?size=a3", "フライヤー 案A を A3 で"],
      ["/flyer?design=guide", "遊び方の紙(A4)"], ["/flyer?design=guide&size=a3", "遊び方の紙(A3)"]].forEach(([href, text]) => {
      const a = h("a", null, text);
      a.href = href;
      a.addEventListener("click", (ev) => {
        ev.preventDefault();
        shell.preview(href, text);
      });
      const li = h("li");
      li.append(a);
      links.append(li);
    });
    box.append(
      h("p", "mdm-note", "ふつうの プレイでは「たたかう!」を押した カードの表だけを 自動で 上げます。ここは 手で 更新する・確かめる ための 操作です。"),
      h("h5", null, "公開先と状態"), info, row(now, previewBtn, reload), msg,
      h("h5", null, "会場に貼る QR"), row(url), qr,
      h("p", "mdm-note", "スマホのカメラで読むと 公開のページが開きます。この画面を写すか、右クリックで 画像を保存して 刷ってください。"),
      h("h5", null, "フライヤー・遊び方の紙(開いて Ctrl + P)"), links);
    let status = null;
    let timer = 0;
    let shown = false;
    const refresh = () => {
      const s = status;
      const off = !s || s.mode === "off";
      now.disabled = off;
      now.title = !s ? "公開の状態を 取得中です" : s.mode === "off" ? "PUBLISH_MODE=off のため 公開できません(.env を変えて サーバーを 起動し直す)" : "";
      const local = s && s.mode === "local";
      now.textContent = local ? "手元のフォルダを更新(公開しない)" : "手動で更新(いま 上げる)";
      now.classList.toggle("mdm-btn--danger", !local);
      if (!s) return;
      const lines = [
        "PUBLISH_MODE:" + (PUBLISH_MODES[s.mode] || s.mode) + (s.running ? "" : "(作業は 止まっています。.env を変えたら サーバーを 起動し直す)"),
        "プロジェクト:" + (s.project || "(PUBLISH_PROJECT が ありません)"),
        "載せている カード:" + s.count + " まい" + (s.pending ? "(絵を まだ 作れていない:" + s.pending + " まい)" : ""),
        "最後に作った:" + (s.last_build ? timeOf(s.last_build) : "まだ") + "・最後に上げた:" + (s.deploying ? "いま 上げています…" : (s.last_deploy ? timeOf(s.last_deploy) : "まだ")),
      ];
      if (s.last_error) lines.push("⚠ " + s.last_error);
      fillList(info, lines);
      url.textContent = s.url || "(PUBLISH_PROJECT か PUBLISH_URL を .env に)";
      if (s.url && qr.dataset.url !== s.url) { qr.src = "/api/publish-qr?u=" + encodeURIComponent(s.url); qr.dataset.url = s.url; }
      qr.hidden = !s.url;
    };
    async function load() {
      clearTimeout(timer);
      if (!shown) return;
      try {
        status = await api("/api/publish-status");
      } catch (e) {
        fillList(info, ["公開の状態を 読めませんでした(" + e.message + ")"]);
      }
      refresh();
      timer = setTimeout(load, PUBLISH_POLL_MS);
    }
    reload.addEventListener("click", load);
    previewBtn.addEventListener("click", () => window.open("/public-preview/", "_blank"));
    now.addEventListener("click", () => guarded(now, async () => {
      const s = status;
      if (!s || s.mode === "off") return;
      if (s.mode === "cloudflare") {
        const ok = await shell.confirm({
          title: "インターネットに 公開します(外部公開)",
          rows: [["公開先", s.url || s.project || "Cloudflare Pages"], ["対象範囲", "「たたかう!」を押した カードの表 " + s.count + " まい(写真・プロンプトは 含みません)"],
            ["かかる時間", "10〜20秒(はじめの1回は 1分ほど)"]],
          ok: "公開する", danger: true,
        });
        if (!ok) { msg.textContent = "キャンセルしました(送っていません)。"; return; }
      }
      msg.textContent = "見に行っています…";
      try {
        const data = await api("/api/publish-now", { method: "POST" });
        msg.textContent = data.last_error ? "⚠ " + data.last_error : "できました(" + data.count + " まい)";
      } catch (e) {
        msg.textContent = "⚠ " + e.message + "(自動では 送り直しません)";
      }
      load();
    }));
    return { show: () => { shown = true; load(); }, hide: () => { shown = false; clearTimeout(timer); }, refresh };
  };

  // ---- 名前生成テスト(有料 API。写真・画像生成なし)----
  services.slots["svc-nametest"] = function (box, shell) {
    const animal = h("select");
    const object = h("input");
    object.type = "text"; object.value = "はさみ"; object.maxLength = 30;
    const count = h("input");
    count.type = "number"; count.value = "5"; count.min = "1"; count.max = "10";
    const go = button("名前を作る(有料)", "mdm-btn--danger");
    const msg = h("p", "mdm-msg");
    const table = h("table", "mdm-table");
    table.hidden = true;
    table.innerHTML = "<thead><tr><th>回</th><th>採用</th><th>候補(× は使わなかったもの)</th><th>場所</th></tr></thead><tbody></tbody>";
    const field = (label, input) => { const l = h("label", "mdm-field", label + " "); l.append(input); return l; };
    box.append(
      h("p", "mdm-note", "動物と物の名前だけから、モンスター名を 何回か作ります。1回 " + NAME_TEST_YEN + "円以下の API 料金が かかります。結果は outputs/name_tests.jsonl にも残ります。"),
      row(field("動物", animal), field("物", object), field("回数", count), go), msg, table);
    let loaded = false;
    async function loadAnimals() {
      if (loaded) return;
      try {
        const data = await api("/api/animals");
        (data.animals || []).forEach((name) => { const o = h("option", null, name); o.value = name; animal.append(o); });
        loaded = true;
      } catch (e) {
        msg.textContent = "動物の一覧を 読めませんでした(生成サーバーに つないだときだけ 使えます)。";
      }
      go.disabled = !loaded;
    }
    go.disabled = true;
    go.addEventListener("click", () => guarded(go, async () => {
      const times = Math.max(1, Math.min(10, Number(count.value) || 1));
      const ok = await shell.confirm({
        title: "名前生成テストを 実行します(有料 API)",
        rows: [["内容", animal.value + " × " + object.value], ["回数", times + "回"], ["料金の目安", "約 " + (times * NAME_TEST_YEN).toFixed(1) + "円 以下"]],
        ok: "実行する(有料)", danger: true,
      });
      if (!ok) { msg.textContent = "キャンセルしました(API は 呼んでいません)。"; return; }
      msg.textContent = "名前を作っています…";
      const tbody = table.querySelector("tbody");
      tbody.textContent = "";
      try {
        const body = new FormData();
        body.append("animal", animal.value);
        body.append("object_name", object.value);
        body.append("count", String(times));
        const data = await api("/api/name-test", { method: "POST", body });
        (data.runs || []).forEach((run, i) => {
          const tr = h("tr");
          const cells = [String(i + 1)];
          if (run.error) cells.push("(失敗)", run.error, "");
          else cells.push(run.name, (run.candidates || []).map((c) => (c.ok ? c.name : "× " + c.name + "(" + c.reason + ")")).join(" / "), run.fusion_place || "");
          cells.forEach((text, j) => { const td = h("td", null, text); if (j === 1) td.style.fontWeight = "bold"; tr.append(td); });
          tbody.append(tr);
        });
        table.hidden = false;
        let text = data.animal + " × " + data.object_name + " を " + (data.runs || []).length + " 回作りました。料金(試算):約 " + data.total_cost_yen + " 円";
        if (data.cumulative_cost_yen != null) text += "(これまでの累計 約 " + data.cumulative_cost_yen + " 円)";
        msg.textContent = text;
      } catch (e) {
        msg.textContent = "名前のテストに 失敗しました: " + e.message + "(自動では やり直しません)";
      }
    }));
    return { show: loadAnimals };
  };
})();
