// 誕生の演出 くらべ(比較ページ)。条件を そろえて 2つの舞台(stage.html)を 同時に読み直す
(() => {
  const LONG_NAME = "ギガントシザーザウルス";   // 10文字(ボタンに出す名前の上限)
  const DEFAULTS = { layout: "both", speed: "1", element: "風", power: "0.5", egg: "1", sound: "v2", looks: "1", name: "short", namemode: "manual", rm: "0" };
  const STORE = "monjan-birth-preview";
  let settings = { ...DEFAULTS };
  try { settings = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(STORE) || "{}") }; } catch (e) { /* 既定のまま */ }

  const frames = Array.from(document.querySelectorAll(".frame"));
  const frameOf = (fx) => frames.find((f) => f.dataset.fx === fx);

  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(settings)); } catch (e) { /* 残せなくてもよい */ }
  }

  function stageUrl(fx) {
    const q = new URLSearchParams({
      fx,
      demo: "1",
      play: "birth",
      element: settings.element,
      power: settings.power,
      egg: settings.egg,
      looks: settings.looks,
      speed: settings.speed,
      namemode: settings.namemode === "auto" ? "auto" : "manual",
    });
    if (settings.namemode === "single") q.set("names", "1");
    if (settings.name === "long") q.set("name", LONG_NAME);
    const soundOn = settings.sound === "both" || settings.sound === fx;
    if (!soundOn) q.set("sound", "0");
    if (fx === "v2" && settings.rm === "1") q.set("rm", "1");
    return "stage.html?" + q.toString();
  }

  function visibleFrames() {
    return frames.filter((f) => !f.hidden);
  }

  function applyLayout() {
    frames.forEach((f) => { f.hidden = settings.layout !== "both" && settings.layout !== f.dataset.fx; });
    document.body.classList.toggle("layout-one", settings.layout !== "both");
  }

  function play() {
    applyLayout();
    visibleFrames().forEach((f) => {
      f.querySelector(".marks").replaceChildren();
      f.querySelector("iframe").src = stageUrl(f.dataset.fx);
    });
    // 隠した舞台は 止める(音も 止まる)
    frames.filter((f) => f.hidden).forEach((f) => { f.querySelector("iframe").src = "about:blank"; });
    const q = new URLSearchParams({ theme: "fusion", demo: "1", play: "birth", element: settings.element });
    if (settings.name === "long") q.set("name", LONG_NAME);
    document.getElementById("open-current").href = "/?" + q.toString();
  }

  function post(frame, msg) {
    const win = frame.querySelector("iframe").contentWindow;
    if (win) win.postMessage({ target: "birth-preview", ...msg }, location.origin);
  }

  function sendKey(key) {
    visibleFrames().forEach((f) => post(f, { cmd: "key", key }));
  }

  // 条件のボタン(押すと 保存して 読み直す。表示・速さも 同じ)
  document.querySelectorAll(".group").forEach((group) => {
    const key = group.dataset.key;
    const buttons = Array.from(group.querySelectorAll("button"));
    const mark = () => buttons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.value === settings[key])));
    mark();
    buttons.forEach((b) => b.addEventListener("click", () => {
      settings[key] = b.dataset.value;
      save();
      mark();
      b.blur();
      play();
    }));
  });

  document.getElementById("play").addEventListener("click", (ev) => { ev.currentTarget.blur(); play(); });
  document.getElementById("replay").addEventListener("click", (ev) => {
    ev.currentTarget.blur();
    visibleFrames().forEach((f) => {
      f.querySelector(".marks").replaceChildren();
      post(f, { cmd: "replay" });
    });
  });
  document.querySelectorAll("[data-key-send]").forEach((b) => b.addEventListener("click", () => { b.blur(); sendKey(b.dataset.keySend); }));

  // キーボードの ← / Enter / Space / → は 舞台へ(ページのボタンは 押さない)
  window.addEventListener("keydown", (ev) => {
    if (ev.repeat) return;
    const map = { ArrowLeft: "ArrowLeft", ArrowRight: "ArrowRight", Enter: "Enter", " ": "Enter" };
    if (!map[ev.key]) return;
    ev.preventDefault();
    sendKey(map[ev.key]);
  });

  // 舞台から届く 時刻・要素の数
  window.addEventListener("message", (ev) => {
    if (ev.origin !== location.origin) return;
    const d = ev.data || {};
    if (d.source !== "birth-preview") return;
    const frame = frameOf(d.fx);
    if (!frame) return;
    const list = frame.querySelector(".marks");
    const li = document.createElement("li");
    if (d.type === "start") { list.replaceChildren(); li.innerHTML = "<b>0.00s</b>誕生の始まり"; }
    else if (d.type === "mark") { li.innerHTML = `<b>${d.t.toFixed(2)}s</b>`; li.append(d.label); }
    else if (d.type === "count") { li.className = "count"; li.textContent = `要素 ${d.all}(足した ${d.added})・粒 ${d.motes}`; }
    else if (d.type === "note") { li.textContent = d.text; }
    else return;
    list.appendChild(li);
  });

  play();
})();
