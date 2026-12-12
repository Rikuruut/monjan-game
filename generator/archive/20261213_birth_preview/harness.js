// 誕生プレビューの 舞台の中の道具(stage.html が effects のあとに差しこむ。本編では読まない)
//
//   - 比較ページ(index.html)と同じ条件で 誕生を流すため、themeFx.birth を包んで 呼ばれる直前に 条件を入れる:
//       power=0〜1(連打のパワー)・egg=0(卵なし)・names=1(名前の候補を1つ = その場で決まる)
//   - looks=0:見本の「ほかの すがた」を なしにする(demoSample の candidates を 0 に)
//   - namemode=auto:「この すがたで いい?」・なまええらびで ● を自動で押す(本物のキー入力と同じ道)
//   - 時刻(誕生の始まりからの秒)を 親のページへ知らせる:start・pop(showCard)・birth の解決・名前の決定 など
//   - freezeAt=秒:誕生の始まりから その秒で GSAP を止める(画面を撮って確かめる用)
//   - speed=0.5 など:GSAP の動きだけ ゆっくりにする(core.js の setTimeout・CSS のアニメーションは そのまま)
//   - 親からの命令:key(← / Enter / →)・replay(ページを読み直さずに もう一度)
(() => {
  const q = new URLSearchParams(location.search);
  const fx = q.get("fx") === "v2" ? "v2" : "current";
  const power = Math.max(0, Math.min(1, Number(q.get("power") ?? 0.5) || 0));
  const eggOn = q.get("egg") !== "0";
  const looksOn = q.get("looks") !== "0";
  const singleName = q.get("names") === "1";
  const nameMode = q.get("namemode") || "manual";
  const freezeAt = q.get("freezeAt");
  const speed = Number(q.get("speed") || 1) || 1;

  const send = (msg) => {
    try { if (parent !== window) parent.postMessage({ source: "birth-preview", fx, ...msg }, "*"); } catch (e) { /* 親がいなくてもよい */ }
  };
  let t0 = 0;
  const elapsed = () => (t0 ? (performance.now() - t0) / 1000 : 0);
  // effects-v2.js も ここから 時刻を知らせる(window.birthPreviewMark("絵が出た") など)
  const mark = (label) => {
    const t = elapsed();
    console.info(`[birth-preview] ${fx} ${t.toFixed(2)}s ${label}`);
    send({ type: "mark", label, t });
  };
  window.birthPreviewMark = mark;

  const stage = document.getElementById("stage");
  if (window.gsap && speed !== 1) gsap.globalTimeline.timeScale(speed);

  // 誕生の直前に 条件を入れる
  function prepare() {
    const meter = document.getElementById("power-meter") || stage;
    meter.style.setProperty("--power", power);
    stage.dataset.powerStep = String(Math.min(3, Math.floor(power * 3 + 1e-9)));
    if (power >= 1) stage.dataset.powerFull = "";
    else delete stage.dataset.powerFull;
    // 卵なし:段を 1 にすると effects.js の eggVisible() が false になり、style.css でも 卵が出ない(判定が速すぎて 段2 より前に 絵ができたときと同じ)
    if (!eggOn) stage.dataset.level = "1";
    if (singleName && typeof window.setNameChoices === "function" && typeof window.demoName === "function") {
      window.setNameChoices([window.demoName()]);
    }
  }

  const api = window.themeFx;
  if (api && typeof api.birth === "function") {
    const original = api.birth;
    api.birth = (showCard) => {
      prepare();
      t0 = performance.now();
      send({ type: "start" });
      if (freezeAt && window.gsap) gsap.delayedCall(Number(freezeAt),() => gsap.globalTimeline.pause());
      let shown = false;
      const show = () => { if (!shown) { shown = true; mark("割れる(showCard)"); } showCard(); };
      return Promise.resolve(original(show)).then(() => { mark("birth 終わり"); report(); });
    };
  } else {
    // GSAP が読めない・OS の「動きを減らす」で effects.js が何もしないとき(CSS の演出だけ)
    send({ type: "note", text: "themeFx なし(CSS の演出のみ)" });
  }

  // 名前が決まった(core.js の applyChosenName が #card-name に pop を付ける。カーソル移動・仮の表示では 付かない)
  const nameEl = document.getElementById("card-name");
  if (nameEl) {
    let hadPop = false;
    new MutationObserver(() => {
      const pop = nameEl.classList.contains("pop");
      if (pop && !hadPop) mark("名前の決定:" + nameEl.textContent);
      hadPop = pop;
    }).observe(nameEl, { attributes: true, attributeFilter: ["class"] });
  }

  // 一時要素の数(リロードせずに くり返して 増えないか見る)
  function report() {
    send({
      type: "count",
      all: stage.querySelectorAll("*").length,
      added: stage.querySelectorAll("[data-bv2]").length,
      motes: (stage.querySelector(".inflow") || { childElementCount: 0 }).childElementCount,
    });
  }

  function key(name) {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));
  }

  // ● を自動で押す(「この すがたで いい?」は ● 1回・なまええらびは ● 2回。core.js の連打の守りに かからない間をあける)
  if (nameMode === "auto") {
    let lastPress = 0;
    let stepSince = 0;
    let lastStep = "";
    setInterval(() => {
      const step = stage.dataset.nameStep || "";
      const now = performance.now();
      if (step !== lastStep) { lastStep = step; stepSince = now; }
      if (step === "pick" && now - stepSince > 900 && now - lastPress > 1000) { lastPress = now; key("Enter"); }
      else if (step === "armed" && now - lastPress > 600) { lastPress = now; key("Enter"); }
    }, 150);
  }

  window.addEventListener("message", (ev) => {
    const d = ev.data || {};
    if (d.target !== "birth-preview") return;
    if (d.cmd === "key") key(d.key);
    if (d.cmd === "replay" && typeof window.playBirthDemo === "function") {
      if (window.gsap) gsap.globalTimeline.resume();
      window.playBirthDemo();
    }
    if (d.cmd === "count") report();
  });

  document.addEventListener("DOMContentLoaded", () => {
    // 見本の カードの属性を 選んだ属性に そろえる(dev.js の見本は いつも 風。卵の色は &element= で変わるので、カードの札だけ ずれていた)
    // ほかの すがた なし:候補の数を 0 に
    if (typeof window.demoSample === "function") {
      const base = window.demoSample;
      const element = q.get("element");
      window.demoSample = () => {
        const s = base();
        if (element) s.monster = { ...s.monster, element };
        if (!looksOn) s.candidates = 0;
        return s;
      };
    }
    send({ type: "ready" });
  });
})();
