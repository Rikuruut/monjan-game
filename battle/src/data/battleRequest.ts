// 開発者メニュー用。URLや写真ID、名前は保存しない。
let latest: string[] = [];
export function battleTimings() {
  return latest.join('\n');
}

// 対戦入口のGETと候補確認のHEADに限定。
export function battleRequest(parent: AbortSignal): typeof fetch {
  const lines: string[] = [];
  latest = lines;
  return async (input, init) => {
    const head = init?.method === 'HEAD';
    const path = String(input).split('?')[0];
    const label = path.startsWith('/api/') ? 'プレイヤー' : path.split('/').pop();
    const optional = head || /\/(bosses|round1)\.json$|\/monsters\/(boss_|round1\/)/.test(path);
    // 欠けた候補は loadGameData が除外する。通信が不調なGETだけ個別に1回再試行する。
    for (let attempt = 1; ; attempt++) {
      parent.throwIfAborted();
      const timeout = AbortSignal.timeout(optional ? 1200 : 2500);
      const signal = AbortSignal.any([parent, timeout]);
      const start = performance.now();
      const title = `${head ? 'HEAD' : 'GET'} ${label}${attempt > 1 ? ' (再取得)' : ''}`;
      const row = lines.push('… ' + title) - 1;
      const record = (status: string) => {
        lines[row] = `${Math.round(performance.now() - start)}ms [${status}] ${title}`;
      };
      try {
        const response = await fetch(input, { ...init, signal });
        record(String(response.status));
        const transient = response.status >= 500 || response.status === 408;
        if (!transient || optional || attempt === 2) return response;
        void response.body?.cancel();
      } catch (error) {
        record(parent.aborted ? '中断' : timeout.aborted ? '時間切れ' : '通信失敗');
        if (parent.aborted || optional) throw error;
        if (attempt === 2) {
          throw new Error(timeout.aborted ? 'じかんが かかっています。' : 'つうしんが うまく いきませんでした。');
        }
      }
      console.warn('[モンじゃん！] 対戦データを再取得', label);
      await new Promise(resolve => window.setTimeout(resolve, 200));
    }
  };
}
