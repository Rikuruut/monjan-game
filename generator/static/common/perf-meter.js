// モンじゃん! 重さの計器(開発者メニューの「重さを測る」。2026年11月30日)
//
// 撮影・合体のページ(dev.js が読む)と バトルのページ(battle/src/main.tsx が読む)の両方で 同じものを使う。依存なし。
// オンにすると 画面の左上に FPS と「長いコマ」の数を出し、場面ごとに集計する。オン/オフと集計は localStorage に残すので、
// ページをまたいでも(タイトル → 撮影 → バトル)測りつづけられる。通しの自動プレイと組み合わせて、どの場面が重いかを見る。
//
//   - コマの時間は requestAnimationFrame の間かく。34ms 以上 = カクつき(2コマ以上落ちた)、50ms 以上 = 長いコマ
//   - 場面:撮影は #stage の data-scene、バトルは main.screen の class(カードバトルは cb-screen--<段階>)
//   - 1秒以上 あいたら(タブが隠れた など)数えない
//   - window.monjanPerf:on() / off() / toggle() / isOn() / clear() / summary()(場面ごとの集計。重い順)
(function () {
  "use strict";
  if (window.monjanPerf) return;

  const ON_KEY = "monjan-perf";
  const LOG_KEY = "monjan-perf-log";
  const JANK_MS = 34;
  const LONG_MS = 50;
  const SKIP_MS = 1000;

  const store = {
    get(key) { try { return window.localStorage.getItem(key); } catch (e) { return null; } },
    set(key, value) { try { window.localStorage.setItem(key, value); } catch (e) { /* 残せなくても 測れる */ } },
    remove(key) { try { window.localStorage.removeItem(key); } catch (e) { /* なし */ } },
  };

  // 場面ごとの集計:キー「ページ / 場面」→ { frames, ms, jank, long, worst }
  let log = {};
  try { log = JSON.parse(store.get(LOG_KEY) || "{}") || {}; } catch (e) { log = {}; }

  let running = false;
  let rafId = 0;
  let last = 0;
  let panel = null;
  let saveTimer = 0;
  let paintTimer = 0;
  // 直近1秒の FPS
  let secFrames = 0;
  let secStart = 0;
  let fps = 0;
  let recentWorst = 0;
  let worstAt = 0;

  function pageName() {
    return location.pathname.indexOf("/battle") === 0 ? "バトル" : "撮影";
  }

  function sceneName() {
    const stage = document.getElementById("stage");
    if (stage && stage.dataset.scene) return stage.dataset.scene;
    const screen = document.querySelector("main.screen");
    if (!screen) return "(なし)";
    const classes = Array.prototype.slice.call(screen.classList);
    // 段階の class(cb-screen--<view>)。相手のターンの小さな段(cb-screen--cpu-<段>)と 演出の種類(cb-screen--notice-<種類>)は 除く
    const view = classes.find(function (c) {
      if (!/^cb-screen--[a-z-]+$/.test(c) || c.indexOf("cb-screen--notice-") === 0) return false;
      return c === "cb-screen--cpu-turn" || c.indexOf("cb-screen--cpu-") !== 0;
    });
    if (view) return view.replace("cb-screen--", "バトル:");
    return classes.find(function (c) { return c !== "screen"; }) || "screen";
  }

  function frame(now) {
    if (!running) return;
    const delta = now - last;
    last = now;
    if (delta > 0 && delta < SKIP_MS) {
      const key = pageName() + " / " + sceneName();
      const entry = log[key] || (log[key] = { frames: 0, ms: 0, jank: 0, long: 0, worst: 0 });
      entry.frames += 1;
      entry.ms += delta;
      if (delta >= JANK_MS) entry.jank += 1;
      if (delta >= LONG_MS) entry.long += 1;
      if (delta > entry.worst) entry.worst = Math.round(delta);
      if (delta > recentWorst || now - worstAt > 5000) { recentWorst = delta; worstAt = now; }
      secFrames += 1;
    }
    if (now - secStart >= 1000) {
      fps = Math.round((secFrames * 1000) / (now - secStart));
      secFrames = 0;
      secStart = now;
    }
    rafId = requestAnimationFrame(frame);
  }

  function ensurePanel() {
    if (panel) return panel;
    panel = document.createElement("div");
    panel.id = "monjan-perf";
    panel.setAttribute("aria-hidden", "true");
    panel.style.cssText = [
      "position:fixed", "left:8px", "top:8px", "z-index:2147483647", "pointer-events:none",
      "padding:6px 10px", "border-radius:8px", "background:rgba(0,0,0,.72)", "color:#fff",
      "font:600 13px/1.45 Consolas,monospace", "white-space:pre", "min-width:220px",
    ].join(";");
    document.body.appendChild(panel);
    return panel;
  }

  function memoryText() {
    const memory = performance.memory;
    return memory ? Math.round(memory.usedJSHeapSize / 1048576) + "MB" : "-";
  }

  function paint() {
    if (!panel) return;
    const key = pageName() + " / " + sceneName();
    const entry = log[key];
    const sceneFps = entry && entry.ms > 0 ? Math.round((entry.frames * 1000) / entry.ms) : 0;
    const color = fps >= 50 ? "#7CFC9A" : fps >= 30 ? "#FFD966" : "#FF7A7A";
    panel.innerHTML =
      '<span style="color:' + color + '">FPS ' + fps + "</span>  最悪 " + Math.round(recentWorst) + "ms(5秒)\n" +
      key + "\n" +
      "  平均 " + sceneFps + "fps  カクつき " + (entry ? entry.jank : 0) + "  長いコマ " + (entry ? entry.long : 0) + "\n" +
      "JS メモリ " + memoryText();
  }

  function save() {
    store.set(LOG_KEY, JSON.stringify(log));
  }

  function start() {
    if (running) return;
    running = true;
    ensurePanel().style.display = "block";
    last = performance.now();
    secStart = last;
    secFrames = 0;
    rafId = requestAnimationFrame(frame);
    paintTimer = window.setInterval(paint, 250);
    saveTimer = window.setInterval(save, 2000);
    paint();
  }

  function stop() {
    running = false;
    cancelAnimationFrame(rafId);
    window.clearInterval(paintTimer);
    window.clearInterval(saveTimer);
    save();
    if (panel) panel.style.display = "none";
  }

  /** 場面ごとの集計(長いコマの多い順)。表にして 開発者メニューに出す */
  function summary() {
    return Object.keys(log).map(function (key) {
      const e = log[key];
      return {
        scene: key,
        fps: e.ms > 0 ? Math.round((e.frames * 1000) / e.ms) : 0,
        seconds: Math.round(e.ms / 1000),
        jank: e.jank,
        long: e.long,
        worst: e.worst,
      };
    }).sort(function (a, b) { return b.long - a.long || b.jank - a.jank || a.fps - b.fps; });
  }

  /** 集計を 等幅の表の文字にする */
  function summaryText() {
    const rows = summary();
    if (!rows.length) return "(まだ ない)";
    return "平均fps  秒  カクつき 長いコマ 最悪ms  場面\n" + rows.map(function (r) {
      const pad = function (v, n) { return String(v).padStart(n); };
      return pad(r.fps, 6) + pad(r.seconds, 5) + pad(r.jank, 8) + pad(r.long, 8) + pad(r.worst, 8) + "  " + r.scene;
    }).join("\n");
  }

  window.monjanPerf = {
    isOn: function () { return running; },
    on: function () { store.set(ON_KEY, "1"); start(); },
    off: function () { store.remove(ON_KEY); stop(); },
    toggle: function () { if (running) this.off(); else this.on(); return running; },
    clear: function () { log = {}; store.remove(LOG_KEY); paint(); },
    summary: summary,
    summaryText: summaryText,
  };

  // ページを移る前に 残す(つぎのページで 集計を つづける)
  window.addEventListener("pagehide", function () { if (running) save(); });

  if (store.get(ON_KEY) === "1") {
    if (document.body) start();
    else document.addEventListener("DOMContentLoaded", start, { once: true });
  }
})();
