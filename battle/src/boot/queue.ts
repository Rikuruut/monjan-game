/** 後で使う素材が操作中の通信をふさがないよう、同時に始める件数を抑える。 */
export async function inBatches<T>(items: readonly T[], concurrency: number, work: (item: T) => Promise<unknown>) {
  let next = 0;
  async function worker() {
    while (next < items.length) await work(items[next++]);
  }
  await Promise.all(Array.from({ length: Math.min(items.length, concurrency) }, worker));
}
