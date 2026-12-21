// node --test tests/operations-retry.test.cjs で、通信と時計だけを差し替える。
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const { webcrypto } = require("node:crypto");
const script = fs.readFileSync(path.join(__dirname, "../static/common/operations.js"), "utf8");
const settle = () => new Promise(resolve => setImmediate(resolve));

function tab() {
  const store = new Map();
  const requests = [];
  const t = { now: 1000, fail: true, requests, store };
  t.load = () => {
    const window = { addEventListener: (name, handler) => { t[name] = handler; } };
    vm.runInNewContext(script, {
      window, location: { hostname: "127.0.0.1", search: "" },
      URLSearchParams, crypto: webcrypto, AbortSignal, Date: { now: () => t.now },
      sessionStorage: { getItem: k => store.get(k), setItem: (k,v) => store.set(k,v), removeItem: k => store.delete(k) },
      setInterval(fn) { t.tick = fn; },
      async fetch(url, opts) {
        if (url === "/api/info") {
          if (t.infoDown) throw new Error("切断");
          return { ok: true, json: async () => ({operations: true}) };
        }
        const event = JSON.parse(opts.body);
        requests.push(event);
        return { ok: !t.fail || event.result === "active", json: async () => ({ok:true}) };
      },
    });
    t.ops = window.monjanOps;
  };
  return t;
}

test("完了通知の失敗後に次の体験が始まっても、古い完了日時と連番で再送する", async () => {
  const t = tab();
  t.load();
  t.ops.start("full");
  t.now += 15000;
  t.ops.end("done");
  await settle();
  const done = () => t.requests.filter(x => x.result === "done");
  assert.equal(done().length, 1);
  t.ops.start("battleOnly");
  t.fail = false;
  t.now += 5000;
  t.tick();
  await settle();
  assert.deepEqual(done()[0], done()[1]);
  t.tick();
  await settle();
  assert.equal(done().length, 2);
  assert.notEqual(t.requests.at(-1).id, done()[0].id);
});

test("初回の機能確認が失敗しても、次のページで保留分だけを送れる", async () => {
  const t = tab();
  t.infoDown = true;
  t.load();
  t.ops.start("full");
  t.ops.end("done");
  await settle();
  assert.equal(t.requests.length, 0);
  t.infoDown = t.fail = false;
  t.load();
  await settle();
  assert.equal(t.requests.length, 1);
  assert.equal(t.requests[0].result, "done");
  assert.equal(t.store.size, 0);
});

test("再試行は上限で止まり、回線が復帰したら再開する", async () => {
  const t = tab();
  t.load();
  t.ops.start("full");
  t.ops.end("done");
  await settle();
  for (let i = 0; i < 16; i++) {
    t.now += 60000;
    t.tick();
    await settle();
  }
  assert.equal(t.requests.filter(x => x.result === "done").length, 12);
  t.fail = false;
  t.online();
  await settle();
  assert.equal(t.store.size, 0);
});
