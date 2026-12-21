// 同じタブの導入・撮影・対戦をつなぐ。記録の応答を待ってゲームを止めない。
(() => {
  if (!["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)) return;
  const key = "monjan-ops-v1";
  const params = new URLSearchParams(location.search);
  const pendingKey = "monjan-ops-pending-v1";
  let enabled;
  function checkEnabled() {
    // 明示的にオフの場合だけ停止。通信失敗なら次回に再確認する。
    if (!enabled) enabled = fetch("/api/info", { signal: AbortSignal.timeout(5000) })
      .then(async r => {
        if (!r.ok) throw new Error();
        const info = await r.json();
        if (typeof info.operations !== "boolean") throw new Error();
        return info.operations;
      }).catch(() => { enabled = undefined; return null; });
    return enabled;
  }
  async function post(body) {
    try {
      const on = await checkEnabled();
      if (!on) return on === false;
      const response = await fetch("/api/ops/event", {
        method: "POST", headers: {"Content-Type":"application/json"}, body,
        keepalive: true, signal: AbortSignal.timeout(5000),
      });
      return response.ok && (await response.json()).ok === true;
    } catch { return false; }
  }
  // 終了時刻と連番を固定したまま、画面遷移をまたいで再送する。
  const pending = new Map();
  let sending = false;
  const retries = new Map();
  function restore() {
    try {
      const entries = JSON.parse(sessionStorage.getItem(pendingKey) || "[]");
      pending.clear();
      for (const [id, body] of entries) pending.set(id, body);
    } catch {}
  }
  function persist() {
    try {
      if (pending.size) sessionStorage.setItem(pendingKey, JSON.stringify([...pending]));
      else sessionStorage.removeItem(pendingKey);
    } catch {}
  }
  async function flush() {
    if (sending) return;
    sending = true;
    try {
      for (const [id, body] of pending) {
        const retry = retries.get(id);
        if (retry && (retry.count >= 12 || retry.after > Date.now())) continue;
        if (await post(body)) {
          pending.delete(id);
          retries.delete(id);
          persist();
        } else if (pending.has(id)) {
          // 1件の失敗で後続を止めない。回線復帰・画面遷移時はすぐに試す。
          const count = (retry?.count || 0) + 1;
          retries.set(id, { count, after: Date.now() + Math.min(60000, 5000 * 2 ** (count - 1)) });
        }
      }
    } finally { sending = false; }
  }
  restore();
  checkEnabled();
  flush();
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
    if (play.result === "active") {
      void post(body);
    } else {
      pending.set(play.id, body);
      if (pending.size > 64) {
        const oldest = pending.keys().next().value;
        pending.delete(oldest);
        retries.delete(oldest);
      }
      persist();
      void flush();
    }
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
  setInterval(() => { send(); flush(); }, 5000);
  window.addEventListener("online", () => { retries.clear(); flush(); });
  window.addEventListener("pageshow", e => {
    if (e.persisted) {
      retries.clear();
      restore();
      flush();
      try { play = JSON.parse(sessionStorage.getItem(key)); } catch { play = null; }
    }
  });
})();
