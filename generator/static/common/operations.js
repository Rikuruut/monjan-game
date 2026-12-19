// 同じタブの導入・撮影・対戦をつなぐ。記録の応答を待ってゲームを止めない。
(() => {
  if (!["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)) return;
  const key = "monjan-ops-v1";
  const params = new URLSearchParams(location.search);
  const enabled = fetch("/api/info").then(r => r.json()).then(v => v.operations).catch(() => false);
  let play;
  try { play = JSON.parse(sessionStorage.getItem(key)); } catch {}
  const save = () => {
    try {
      if (play) sessionStorage.setItem(key, JSON.stringify(play));
      else sessionStorage.removeItem(key);
    } catch {}
  };
  function send() {
    if (!play) return;
    const at = Date.now();
    const durations = { ...play.durations };
    durations[play.stage] = (durations[play.stage] || 0) + at - play.since;
    play.seq++;
    save();
    const body = JSON.stringify({ ...play, at, durations });
    enabled.then(on => {
      if (on) fetch("/api/ops/event", {
        method: "POST", headers: {"Content-Type":"application/json"}, body, keepalive: true,
      }).catch(() => {});
    });
  }
  function end(result) {
    if (!play) return;
    play.result = result;
    send();
    play = null;
    save();
  }
  function start(mode, photo = "") {
    end("abort");
    const started = Date.now();
    const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2,"0")).join("");
    play = { id, started, mode, seq:0, since:started, photo, durations:{}, result:"active",
      stage:mode === "battleOnly" ? "battle" : "intro", requested:0 };
    send();
  }
  function stage(next, photo) {
    if (!play) return;
    if (photo !== undefined) play.photo = photo || "";
    if (next !== play.stage) {
      const t = Date.now();
      play.durations[play.stage] = (play.durations[play.stage] || 0) + t - play.since;
      play.stage = next;
      play.since = t;
    }
    send();
  }
  window.monjanOps = { start, stage, end, requestPrint(photo) {
    if (!play) return;
    play.requested = Date.now();
    play.photo = photo;
    send();
  }};
  if (params.has("demo") || params.has("autotest")) end("test");
  setInterval(send, 5000);
  window.addEventListener("pageshow", e => {
    if (e.persisted) {
      try { play = JSON.parse(sessionStorage.getItem(key)); } catch { play = null; }
    }
  });
})();
