// ボスの一覧 public/data/bosses.json を、本物のファイルで確かめる(2026年12月16日。ボスを
// ブロロオン・ロウガライド・ビーグライドに 入れ替えたとき)。round1Data.test.ts の ボス版。
// 一覧に 書いた ボスが ぜんぶ 読めて(JSON の形・絵のファイル・攻撃の型)、ランダムで どれも 出ることを見る
import { describe, expect, it } from 'vitest';
import { PHOTO_ID, publicFetcher, publicFileExists, publicJson } from '../test/publicData';
import { loadGameData } from './loadGameData';

const BASE = import.meta.env.BASE_URL;

const bosses = publicJson<{ bosses: string[]; attack_styles?: Record<string, string> }>('/data/bosses.json')!;
const listed = bosses.bosses.map((path) => ({
  path,
  ...publicJson<{ id: string; name: string; image: string; attack: number; hp: number }>(path)!,
}));

describe('ボスの一覧(本物の bosses.json)', () => {
  it('いまの ボスは ブロロオン・ロウガライド・ビーグライドで、id が 重ならない', () => {
    expect(listed.map((m) => m.name)).toEqual(['ブロロオン', 'ロウガライド', 'ビーグライド']);
    expect(new Set(listed.map((m) => m.id)).size).toBe(listed.length);
  });

  it('どの ボスも JSON と 絵が そろっていて、攻撃の型が 付く', () => {
    for (const m of listed) {
      expect(publicFileExists(m.image), `${m.name} の絵 ${m.image}`).toBe(true);
      expect(bosses.attack_styles?.[m.path], `${m.name} の攻撃の型`).toBeTruthy();
      expect(m.attack, `${m.name} の ⚔`).toBe(3000);
      expect(m.hp, `${m.name} の ♡`).toBe(4000);
    }
  });

  it.each([
    ['見本の道', {}],
    ['撮影の道', { photoId: PHOTO_ID }],
  ])('%s:えらぶ番号ごとに どの ボスも 相手に なる', async (_label, options) => {
    const picked = [];
    for (let i = 0; i < listed.length; i += 1) {
      // 1体目の相手の抽選にも pickIndex が使われるので、長さに合わせて 折り返す
      const data = await loadGameData(publicFetcher, { ...options, pickIndex: (length) => i % length });
      picked.push(data.cpu);
    }
    expect(picked.map((m) => m.id).sort()).toEqual(listed.map((m) => m.id).sort());
    for (const m of picked) {
      expect(m.attack_style, `${m.name} の攻撃の型`).toBeTruthy();
      expect(m.image.startsWith(BASE), `${m.name} の絵の URL`).toBe(true);
    }
  });
});
