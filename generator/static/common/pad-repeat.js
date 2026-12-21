// 会場のボタンの「押しっぱなし」を 押した瞬間の 1回に まとめる(2026年12月20日)。
//
// 会場の ボタン(Raspberry Pi Pico W の USB キーボード)は、押しっぱなしの あいだ Windows の キーの くり返しと 同じことを
// 自分で する:押した瞬間に「押す → はなす」(約20ms)→ 約0.45秒 あいて → そのあと 約89msごと(1秒に 約11回)に「押す → はなす」。
// どれも 新しく 押したのと 同じ形(KeyboardEvent.repeat が 付かない)で、物理的に はなしたことは 届かない。そのため
// ゲームの「くり返しは 数えない」が 効かず、合体の 色連打・バトルの 連打勝負が 押しっぱなしで たまり、「決定2回」も ● の 長押しで 通っていた。
// 時間の 並びだけで 見分ける(キーごと。時刻は KeyboardEvent.timeStamp = OS が キーを 受けた時刻。ページが 重くても ずれない):
//   ・同じキーの 前の押下から HOLD_DELAY で 来た押下は、すぐ 渡さず WAIT_MS だけ 待つ。そのあいだに 同じキーが HOLD_RATE で
//     来たら 押しっぱなし(待っていた分も 捨てる)。来なければ 遅れて 渡す
//   ・押しっぱなしと 分かったあとは、HOLD_RATE で 続くあいだ 捨てる(間が あいたら もとへ)
//   ・ページを 開いた とき もう 押しっぱなしだった:そのキーで まだ ふつうの 間を 見ていないうちに HOLD_RATE が 2回 続いたら 押しっぱなし
// 代わりに:前の押下から 約0.4〜0.5秒で 押した 1回は 約0.125秒 遅れて 届く。0.4〜0.5秒 手を止めたあと 1秒に 9回より 速く 連打すると、
// 押しっぱなしと まちがえて 捨てることがある(子供の 連打は 1秒に 4〜8回)。
// 使うのは 本物の キー(isTrusted)だけ。通しの自動プレイ・テストが 送る キーは 呼ぶ側が ここを 通さない。
// 撮影(/)は <script> で、バトル(/battle/)は Vite が 同じファイルを 取りこむ(battle/src/integration.ts)。
// テストは battle/src/padRepeat.test.ts(撮影の ページには JS の テストが ないので バトルで まとめて 確かめる)
(function () {
  "use strict";
  if (window.monjanPadRepeat) return;   // 2回 読んでも 1つ

  // 測った値(2026年12月20日。この PC の 確認ページで ◀ ● ▶ と 3つ同時を 3秒ずつ 長押し):
  // はじめの 間 414〜453ms・続きの 間 80〜98ms(となりどうしの 差は 最大 16ms)
  const HOLD_DELAY = [380, 520];
  const HOLD_RATE = [70, 110];
  const WAIT_MS = HOLD_RATE[1] + 15;

  const within = (value, range) => value >= range[0] && value <= range[1];

  // schedule・cancel はテスト用(省くと setTimeout・clearTimeout)
  function create(options) {
    const schedule = (options && options.schedule) || ((fn, ms) => setTimeout(fn, ms));
    const cancel = (options && options.cancel) || ((id) => clearTimeout(id));
    // キー → { last: 前の押下の時刻, gap: その前との間, held: 押しっぱなしの 最中, steady: ふつうの間を 見たか, pending: 待っている押下 }
    const keys = new Map();

    // 待っている押下を ぜんぶ 渡す(ほかのキーを すぐ 渡す前に。押した順を 保つ)
    function flush() {
      for (const s of keys.values()) {
        const pending = s.pending;
        if (!pending) continue;
        s.pending = null;
        cancel(pending.id);
        pending.run();
      }
    }

    // run は 今・あとで・呼ばない の どれか。返り値は "now" / "later" / "drop"(テスト用)
    function feed(key, time, run) {
      let s = keys.get(key);
      if (!s) {
        s = { last: -Infinity, gap: Infinity, held: false, steady: false, pending: null };
        keys.set(key, s);
      }
      const gap = time - s.last;
      const prevGap = s.gap;
      s.last = time;
      s.gap = gap;

      if (within(gap, HOLD_RATE) && (s.held || s.pending || (!s.steady && within(prevGap, HOLD_RATE)))) {
        if (s.pending) { cancel(s.pending.id); s.pending = null; }
        s.held = true;
        return "drop";
      }
      s.held = false;
      if (Number.isFinite(gap) && !within(gap, HOLD_RATE)) s.steady = true;

      if (within(gap, HOLD_DELAY)) {
        const pending = { run, id: null };
        pending.id = schedule(() => {
          if (s.pending !== pending) return;
          s.pending = null;
          run();
        }, WAIT_MS);
        s.pending = pending;
        return "later";
      }
      flush();
      run();
      return "now";
    }

    function reset() {
      for (const s of keys.values()) if (s.pending) cancel(s.pending.id);
      keys.clear();
    }

    return { feed, reset };
  }

  window.monjanPadRepeat = { create, HOLD_DELAY, HOLD_RATE, WAIT_MS };
})();
