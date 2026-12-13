import { describe, expect, it } from 'vitest';
import { cheerLines, isPinch, judgeTitles, NO_ACHIEVEMENTS, TOUGH_TURNS, type TitleInput } from './titles';

const base: TitleInput = { ...NO_ACHIEVEMENTS, cleared: false, finisherUsed: false, turns: 5 };
const keys = (input: Partial<TitleInput>) => judgeTitles({ ...base, ...input }).map((title) => title.key);

describe('称号(titles.ts)', () => {
  it('何もなければ「モンスターのあいぼう」(かならず 1つ)', () => {
    expect(keys({})).toEqual(['buddy']);
  });

  it('条件ごとに 取れる', () => {
    expect(keys({ cleared: true })).toEqual(['king']);
    expect(keys({ comebackWin: true })).toEqual(['comeback']);
    expect(keys({ maxedMash: 1 })).toEqual(['rendan']);
    expect(keys({ finisherUsed: true })).toEqual(['finisher']);
    expect(keys({ mergedStar3: 2 })).toEqual(['merge']);
    expect(keys({ turns: TOUGH_TURNS })).toEqual(['tough']);
    expect(keys({ turns: TOUGH_TURNS - 1 })).toEqual(['buddy']);
  });

  it('いくつも 取れたら 優先の順(王 → ぎゃくてん → れんだ → ひっさつ → がったい → ねばり)。あいぼうは 入らない', () => {
    expect(keys({ cleared: true, comebackWin: true, maxedMash: 1, finisherUsed: true, mergedStar3: 1, turns: 12 }))
      .toEqual(['king', 'comeback', 'rendan', 'finisher', 'merge', 'tough']);
    expect(keys({ finisherUsed: true, maxedMash: 1 })).toEqual(['rendan', 'finisher']);
  });

  it('ピンチ:0 より大きく 最大の 20% 以下(0 と 20% を こえたら 入らない)', () => {
    expect(isPinch(20, 100)).toBe(true);
    expect(isPinch(1, 100)).toBe(true);
    expect(isPinch(21, 100)).toBe(false);
    expect(isPinch(0, 100)).toBe(false);
    expect(isPinch(18, 90)).toBe(true);
    expect(isPinch(19, 90)).toBe(false);
  });

  it('負けの ことば:ボスか・たおした数・相手の のこり HP で かわる', () => {
    expect(cheerLines({ boss: false, defeated: 0, cpuHpRatio: 0.8 })).toEqual(['さいごまで がんばったね！', 'キミの モンスター かっこよかったよ！']);
    expect(cheerLines({ boss: false, defeated: 0, cpuHpRatio: 0.2 })[0]).toBe('あと すこしだったね！');
    expect(cheerLines({ boss: true, defeated: 1, cpuHpRatio: 0.8 })).toEqual(['ボスまで きたね！ すごい！', '1たいも たおしたね！']);
    expect(cheerLines({ boss: true, defeated: 1, cpuHpRatio: 0.1 })[0]).toBe('あと すこしで ボスに かてたね！');
  });
});
