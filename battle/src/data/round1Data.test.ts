// 1体目(チュートリアル)の相手の一覧 public/data/round1.json を、本物のファイルで確かめる(2026年12月16日)。
// loadGameData.test.ts は 作りものの データで 選び方を見る。こちらは 一覧に 書いた モンスターが
// ぜんぶ 読めて(JSON の形・絵のファイル・攻撃の型)、ランダムで どれも 出ることを見る。
// 一覧を 入れ替えたり 足したりしたら、ここが 壊れていないかを 教えてくれる
import { describe, expect, it } from 'vitest';
import { PHOTO_ID, publicFetcher, publicFileExists, publicJson } from '../test/publicData';
import { loadGameData } from './loadGameData';

const BASE = import.meta.env.BASE_URL;

const round1 = publicJson<{ opponents: string[]; attack_styles?: Record<string, string> }>('/data/round1.json')!;
const listed = round1.opponents.map((path) => ({
  path,
  ...publicJson<{ id: string; name: string; image: string }>(path)!,
}));

describe('1体目の相手の一覧(本物の round1.json)', () => {
  it('一覧の モンスターは 5体で、id が 重ならない', () => {
    expect(listed).toHaveLength(5);
    expect(new Set(listed.map((m) => m.id)).size).toBe(5);
  });

  it('どの モンスターも JSON と 絵が そろっていて、攻撃の型が 付く', () => {
    for (const m of listed) {
      expect(publicFileExists(m.image), `${m.name} の絵 ${m.image}`).toBe(true);
      expect(round1.attack_styles?.[m.path], `${m.name} の攻撃の型`).toBeTruthy();
    }
  });

  it.each([
    ['見本の道', {}],
    ['撮影の道', { photoId: PHOTO_ID }],
  ])('%s:えらぶ番号ごとに 5体の どれもが 1体目の相手に なる', async (_label, options) => {
    const picked = [];
    for (let i = 0; i < listed.length; i += 1) {
      // ボスの抽選にも pickIndex が使われるので、長さに合わせて 折り返す
      const data = await loadGameData(publicFetcher, { ...options, pickIndex: (length) => i % length });
      picked.push(data.practiceCpu);
    }
    expect(picked.map((m) => m.id).sort()).toEqual(listed.map((m) => m.id).sort());
    for (const m of picked) {
      expect(m.attack_style, `${m.name} の攻撃の型`).toBeTruthy();
      expect(m.image.startsWith(BASE), `${m.name} の絵の URL`).toBe(true);
    }
  });

  it('ふつうの乱数で 1000回 選ぶと、5体とも だいたい 同じくらい(15〜25%)出る', async () => {
    const counts = new Map<string, number>(listed.map((m) => [m.name, 0]));
    for (let n = 0; n < 1000; n += 1) {
      const data = await loadGameData(publicFetcher, { photoId: PHOTO_ID });
      counts.set(data.practiceCpu.name, (counts.get(data.practiceCpu.name) ?? 0) + 1);
    }
    console.log('1体目の相手 1000回:', Object.fromEntries(counts));
    expect([...counts.keys()].sort()).toEqual(listed.map((m) => m.name).sort());
    for (const [name, count] of counts) {
      expect(count, name).toBeGreaterThanOrEqual(150);
      expect(count, name).toBeLessThanOrEqual(250);
    }
    // 1000回 読むので、ほかのテストと いっしょに 回すと 5秒(既定)では 足りない(約11秒だった)
  }, 60_000);
});
