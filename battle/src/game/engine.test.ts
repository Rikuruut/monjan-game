import { describe, expect, it } from 'vitest';
import type { Hand } from '../types';
import type { Card, JankenCard } from './cards';
import { DEFAULT_BATTLE_CONFIG, type BattleConfig } from './config';

// ユーザーの HP は 100 で見る(ふだんは カードの ♥ で 90〜110。はばは シミュレーション用)。
// テストは 3体で見る:1 = 指南のある1体目・2 = 指南のない ふつうの敵(1体目と同じ数値)・3 = ボス(本番は 1体目・ボス の2体。下の「本番の並び」)
const [FIRST, BOSS] = DEFAULT_BATTLE_CONFIG.rounds;
const config: BattleConfig = {
  ...DEFAULT_BATTLE_CONFIG,
  playerHp: [100, 100],
  // 手札の補充は 下の「手札の補充」で見る(ほかのテストは 1枚ずつ引く前提)
  handRefillTo: 0,
  rounds: [FIRST, { ...FIRST, tutorial: false }, BOSS],
};
const realConfig: BattleConfig = { ...DEFAULT_BATTLE_CONFIG, playerHp: [100, 100] };
import {
  beginNextTurn,
  canUseSkill,
  healAmount,
  isLastRound,
  mergeAllPairs,
  mergeCards,
  openPack,
  playCard,
  resolveRendan,
  roundDestination,
  startMatch,
  startNextRound,
  tutorialStep,
  useSkill,
  type BattleState,
} from './engine';
import { seededRandom } from './simulate';

const janken = (id: string, hand: Hand, star: 1 | 2 | 3): JankenCard => ({ id, kind: 'janken', hand, star });
const heal: Card = { id: 'h', kind: 'skill', skill: 'heal' };
const seal: Card = { id: 's', kind: 'skill', skill: 'seal' };
const finisher: Card = { id: 'f', kind: 'finisher' };
const ATTACK = 10;

/** 自分のターンの状態を作る。相手は cpuHand の先頭を ふせている */
function playerTurn(options: {
  config?: BattleConfig;
  round?: number;
  turn?: number;
  hand: Card[];
  cpuHand: JankenCard[];
  playerHp?: number;
  cpuHp?: number;
  cpuMaxHp?: number;
  cpuAttack?: number;
}): BattleState {
  const base = startMatch(options.config ?? config, ATTACK, seededRandom(1));
  const cpuMaxHp = options.cpuMaxHp ?? 60;
  return {
    ...base,
    round: options.round ?? 2,
    turn: options.turn ?? 1,
    phase: 'player',
    player: { ...base.player, hp: options.playerHp ?? 100, hand: options.hand },
    cpu: {
      ...base.cpu,
      hp: options.cpuHp ?? cpuMaxHp,
      maxHp: cpuMaxHp,
      attack: options.cpuAttack ?? 10,
      hand: options.cpuHand,
      placedId: options.cpuHand[0].id,
    },
  };
}

const types = (events: { type: string }[]) => events.map((event) => event.type);
// 手札を「rock1」「heal」のような文字にする
const faces = (hand: Card[]) => hand.map((card) => (card.kind === 'janken' ? `${card.hand}${card.star}` : card.kind === 'skill' ? card.skill : card.kind));

describe('試合のはじまりとパック', () => {
  it('1体目のパック選びから始まる。HP は100、相手は HP80〜90・攻撃力10〜14', () => {
    const state = startMatch(config, ATTACK, seededRandom(1));
    // HP を渡すと その HP(カードの ♥ から)。乱数の並びは 渡さないときと同じ
    const given = startMatch(config, ATTACK, seededRandom(1), 110);
    expect(given.player).toMatchObject({ hp: 110, maxHp: 110 });
    expect(given.cpu.maxHp).toBe(state.cpu.maxHp);
    expect(state).toMatchObject({ round: 1, turn: 1, phase: 'pack', finisherUsed: false });
    expect(state.player).toMatchObject({ hp: 100, maxHp: 100, attack: ATTACK, hand: [] });
    expect(state.cpu.hp).toBe(state.cpu.maxHp);
    expect(state.cpu.hp).toBeGreaterThanOrEqual(80);
    expect(state.cpu.hp).toBeLessThanOrEqual(90);
    expect(state.cpu.attack).toBeGreaterThanOrEqual(10);
    expect(state.cpu.attack).toBeLessThanOrEqual(14);
  });

  it('パックを開けると5枚もらい、相手は3枚持って1枚ふせる。指南のあるラウンドは 決まった5枚で、相手は全部チョキ', () => {
    const { state, events } = openPack(startMatch(config, ATTACK, seededRandom(1)), seededRandom(2));
    expect(state.phase).toBe('player');
    expect(faces(state.player.hand)).toEqual(['heal', 'rock1', 'scissors1', 'scissors2', 'paper1']);
    expect(state.player.healDrawn).toBe(1);
    expect(state.cpu.hand).toHaveLength(3);
    expect(state.cpu.hand.every((card) => card.hand === 'scissors')).toBe(true);
    expect(state.cpu.hand.map((card) => card.id)).toContain(state.cpu.placedId);
    expect(types(events)).toEqual(['pack', 'cpu-place']);
    // id は かぶらない
    const ids = [...state.player.hand, ...state.cpu.hand].map((card) => card.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

it('ゴッドパック(仮):グー・チョキ・パーの★3 と 回復・封じ手の 決まった5枚。回復の枚数も数える。指南のあるラウンドでは 指南のパック', () => {
  const { state } = openPack({ ...startMatch(config, ATTACK, seededRandom(1)), round: 2 }, seededRandom(2), 'god');
  expect(state.phase).toBe('player');
  expect(faces(state.player.hand)).toEqual(['heal', 'seal', 'rock3', 'scissors3', 'paper3']);
  expect(faces(openPack(startMatch(config, ATTACK, seededRandom(1)), seededRandom(2), 'god').state.player.hand))
    .toEqual(['heal', 'rock1', 'scissors1', 'scissors2', 'paper1']);
  expect(state.player.healDrawn).toBe(1);
  expect(state.cpu.hand).toHaveLength(3);
});

describe('相手の手札(指南のほか)', () => {
  const handsOf = (state: BattleState) => state.cpu.hand.map((card) => card.hand);

  const ORDER = ['rock', 'scissors', 'paper'];
  const sorted = (hands: string[]) => hands.every((hand, i) => i === 0 || ORDER.indexOf(hands[i - 1]) <= ORDER.indexOf(hand));

  it('パックを開けると、相手は ランダムな手を3枚 持つ(同じ手が そろうこともある)。並びは グー・チョキ・パー の順', () => {
    let duplicated = false;
    for (let seed = 1; seed <= 30; seed += 1) {
      const { state } = openPack({ ...startMatch(config, ATTACK, seededRandom(1)), round: 2 }, seededRandom(seed));
      const hands = handsOf(state);
      expect(hands).toHaveLength(3);
      expect(sorted(hands)).toBe(true);
      if (new Set(hands).size < 3) duplicated = true;
    }
    expect(duplicated).toBe(true);
  });

  it('ふせたカードを出したあと、次のターンに 1枚 引き足す。残っていたカードは 入れかえない', () => {
    const start = playerTurn({
      hand: [janken('p', 'paper', 1), janken('q', 'rock', 1)],
      cpuHand: [janken('x', 'scissors', 2), janken('y', 'rock', 1), janken('z', 'paper', 3)],
    });
    const played = playCard(start, 'p').state;
    expect(handsOf(played)).toEqual(['rock', 'paper']);
    const next = beginNextTurn(played, seededRandom(7)).state;
    expect(next.cpu.hand).toHaveLength(3);
    expect(sorted(handsOf(next))).toBe(true);
    // 残っていたカード(★もそのまま)は 入れかえない
    expect(next.cpu.hand.filter((card) => card.id === 'y' || card.id === 'z')).toHaveLength(2);
  });
});

describe('じゃんけんの勝負', () => {
  it('勝つと ★のダメージ + 攻撃力 を与える。ふせたカードは相手の手札から なくなる', () => {
    const start = playerTurn({ hand: [janken('p', 'paper', 2)], cpuHand: [janken('x', 'rock', 3), janken('y', 'paper', 1), janken('z', 'rock', 1)] });
    const { state, events } = playCard(start, 'p');
    expect(state.cpu.hp).toBe(60 - (25 + ATTACK));
    expect(state.player.hp).toBe(100);
    expect(state.phase).toBe('turn_end');
    expect(state.cpu.hand.map((card) => card.id)).toEqual(['y', 'z']);
    expect(state.cpu.placedId).toBeNull();
    expect(events[0]).toMatchObject({ type: 'janken', winner: 'player', by: 'hand' });
    expect(events[1]).toEqual({ type: 'damage', target: 'cpu', amount: 35 });
  });

  it('負けると 相手のカードの★のダメージ + 相手の攻撃力 を受ける', () => {
    const start = playerTurn({ hand: [janken('c', 'scissors', 3)], cpuHand: [janken('x', 'rock', 1)], cpuAttack: 9 });
    const { state } = playCard(start, 'c');
    expect(state.player.hp).toBe(100 - (10 + 9));
    expect(state.cpu.hp).toBe(60);
  });

  it('あいこは★の多い方の勝ち', () => {
    const win = playCard(playerTurn({ hand: [janken('r', 'rock', 2)], cpuHand: [janken('x', 'rock', 1)] }), 'r');
    expect(win.events[0]).toMatchObject({ type: 'janken', winner: 'player', by: 'star' });
    expect(win.state.cpu.hp).toBe(60 - 35);
    const lose = playCard(playerTurn({ hand: [janken('r', 'rock', 1)], cpuHand: [janken('x', 'rock', 3)] }), 'r');
    expect(lose.events[0]).toMatchObject({ winner: 'cpu', by: 'star' });
    expect(lose.state.player.hp).toBe(100 - 60);
  });

  it('★も同じなら連打勝負。多く押した方が勝ち', () => {
    const start = playerTurn({ hand: [janken('r', 'rock', 1)], cpuHand: [janken('x', 'rock', 1)] });
    const tie = playCard(start, 'r');
    expect(tie.state.phase).toBe('rendan');
    expect(tie.events[0]).toMatchObject({ winner: 'rendan' });
    expect(tie.state.cpu.hp).toBe(60);

    expect(resolveRendan(tie.state, 3, 8).state.player.hp).toBe(80);
    expect(resolveRendan(tie.state, 9, 8).state.cpu.hp).toBe(40);
  });

  it('連打が同じ数なら いたみわけ:自分 → 相手 の順に、おたがい ふつうのダメージの半分(切り上げ)', () => {
    const tie = playCard(playerTurn({ hand: [janken('r', 'rock', 1)], cpuHand: [janken('x', 'rock', 1)] }), 'r');
    const same = resolveRendan(tie.state, 8, 8);
    expect(same.events.map((event) => event.type)).toEqual(['rendan', 'damage', 'damage']);
    expect(same.events[0]).toMatchObject({ type: 'rendan', winner: 'none' });
    expect(same.events[1]).toMatchObject({ target: 'cpu', amount: 10 });
    expect(same.events[2]).toMatchObject({ target: 'player', amount: 10 });
    expect(same.state.cpu.hp).toBe(50);
    expect(same.state.player.hp).toBe(90);
    expect(same.state.phase).toBe('turn_end');

    // 半端は 切り上げ(★1 の 10 + 攻撃力 11 = 21 → 11)
    const odd = playCard(playerTurn({ hand: [janken('r', 'rock', 1)], cpuHand: [janken('x', 'rock', 1)], cpuAttack: 11 }), 'r');
    expect(resolveRendan(odd.state, 7, 7).state.player.hp).toBe(100 - 11);
  });

  it('いたみわけ:自分の一撃で 相手が倒れたら 撃ち返さない(自分の勝ち)', () => {
    const tie = playCard(playerTurn({ hand: [janken('r', 'rock', 1)], cpuHand: [janken('x', 'rock', 1)], cpuHp: 8 }), 'r');
    const same = resolveRendan(tie.state, 6, 6);
    expect(same.events.filter((event) => event.type === 'damage')).toHaveLength(1);
    expect(same.state).toMatchObject({ phase: 'round_end', roundResult: 'win' });
    expect(same.state.player.hp).toBe(100);
  });

  it('スキルカードは出せない。自分のターン以外は出せない', () => {
    const start = playerTurn({ hand: [heal, janken('r', 'rock', 1)], cpuHand: [janken('x', 'paper', 1)] });
    expect(() => playCard(start, 'h')).toThrow();
    expect(() => playCard(start, 'ない')).toThrow();
    expect(() => playCard(playCard(start, 'r').state, 'h')).toThrow();
  });
});

describe('ラウンドの終わり', () => {
  it('相手の HP が0で勝ち。1体目・2体目は次のラウンドへ、ボスは全クリア', () => {
    const start = playerTurn({ round: 2, hand: [janken('p', 'paper', 3)], cpuHand: [janken('x', 'rock', 1)], cpuHp: 20 });
    const { state, events } = playCard(start, 'p');
    expect(state).toMatchObject({ phase: 'round_end', roundResult: 'win' });
    expect(state.cpu.hp).toBe(0);
    expect(events.at(-1)).toEqual({ type: 'round-end', result: 'win', destination: 'next-round' });
    expect(roundDestination({ config, round: 3 }, 'win')).toBe('clear');
  });

  it('自分の HP が0で負け。リザルトへ', () => {
    const start = playerTurn({ hand: [janken('c', 'scissors', 1)], cpuHand: [janken('x', 'rock', 3)], playerHp: 30 });
    const { state, events } = playCard(start, 'c');
    expect(state).toMatchObject({ phase: 'round_end', roundResult: 'lose' });
    expect(state.player.hp).toBe(0);
    expect(events.at(-1)).toMatchObject({ destination: 'defeat' });
    expect(() => startNextRound(state)).toThrow();
  });

  it('指南のあいだは 自分の HP が1より下がらない', () => {
    const start = playerTurn({ round: 1, hand: [janken('c', 'scissors', 1)], cpuHand: [janken('x', 'rock', 3)], playerHp: 5 });
    const { state } = playCard(start, 'c');
    expect(state.player.hp).toBe(1);
    expect(state.phase).toBe('turn_end');
  });

  it('次のラウンド:HP は全回復、手札は捨てる。パック選びから', () => {
    const start = playerTurn({ round: 2, hand: [janken('p', 'paper', 3), heal], cpuHand: [janken('x', 'rock', 1)], cpuHp: 20, playerHp: 40 });
    const next = startNextRound(playCard(start, 'p').state, seededRandom(5));
    expect(next).toMatchObject({ round: 3, turn: 1, phase: 'pack', roundResult: null });
    expect(next.player).toMatchObject({ hp: 100, hand: [], healDrawn: 0 });
    expect(next.cpu.hp).toBeGreaterThanOrEqual(55);
    expect(next.cpu.hp).toBeLessThanOrEqual(65);
    expect(next.cpu.hp).toBe(next.cpu.maxHp);
  });
});

describe('次のターン', () => {
  it('お互い1枚引いて、相手がまた1枚ふせる', () => {
    const start = playerTurn({ hand: [janken('p', 'paper', 1), janken('r', 'rock', 1)], cpuHand: [janken('x', 'rock', 1), janken('y', 'paper', 1), janken('z', 'rock', 1)] });
    const { state, events } = beginNextTurn(playCard(start, 'p').state, seededRandom(6));
    expect(state).toMatchObject({ turn: 2, phase: 'player' });
    expect(state.player.hand).toHaveLength(2);
    expect(state.cpu.hand).toHaveLength(3);
    expect(state.cpu.placedId).not.toBeNull();
    expect(types(events)).toEqual(['draw', 'cpu-place']);
  });

  it('手札に じゃんけんカードがなければ、かならず じゃんけんカードを引く', () => {
    for (let seed = 1; seed <= 200; seed += 1) {
      const start = playerTurn({ hand: [janken('p', 'paper', 1), seal], cpuHand: [janken('x', 'rock', 1)] });
      const { state } = beginNextTurn(playCard(start, 'p').state, seededRandom(seed));
      expect(state.player.hand.some((card) => card.kind === 'janken')).toBe(true);
    }
  });

  it('回復カードは 1ラウンドに1枚まで', () => {
    const random = seededRandom(7);
    for (let match = 0; match < 200; match += 1) {
      let state = openPack({ ...startMatch(config, ATTACK, random), round: 2 }, random).state;
      let heals = state.player.hand.filter((card) => card.kind === 'skill' && card.skill === 'heal').length;
      for (let turn = 0; turn < 8; turn += 1) {
        // カードを出さずに ターンだけ進める(手札は じゃんけんカード1枚にして 引けるようにする)
        const keep = state.player.hand.filter((card) => card.kind === 'janken').slice(0, 1);
        const step = beginNextTurn({ ...state, phase: 'turn_end', player: { ...state.player, hand: keep } }, random);
        heals += step.events.filter((event) => event.type === 'draw' && event.card.kind === 'skill' && event.card.skill === 'heal').length;
        state = step.state;
      }
      expect(heals).toBeLessThanOrEqual(1);
    }
  });
});

describe('手札の補充(ターンのはじめに handRefillTo まで)', () => {
  const refill: BattleConfig = { ...config, handRefillTo: 4 };
  const cpuHand = [janken('x', 'rock', 1), janken('y', 'paper', 1), janken('z', 'scissors', 1)];
  const fill = (count: number) => Array.from({ length: count }, (_, index) => janken(`j${index}`, 'rock', 1));
  // カードを出したあと(手札 count 枚)の ターンの終わり
  const ended = (count: number, extra: Partial<Parameters<typeof playerTurn>[0]> = {}) => {
    const start = playerTurn({ config: refill, hand: [janken('p', 'paper', 1), ...fill(count)], cpuHand, ...extra });
    return playCard(start, 'p').state;
  };
  const draws = (events: { type: string }[]) => events.filter((event) => event.type === 'draw').length;

  it('本番の設定は 4枚まで', () => {
    expect(DEFAULT_BATTLE_CONFIG.handRefillTo).toBe(4);
  });

  it('手札が 4枚より少ないと 4枚まで引く(1枚 → 3枚 引く)', () => {
    const { state, events } = beginNextTurn(ended(1), seededRandom(3));
    expect(state.player.hand).toHaveLength(4);
    expect(draws(events)).toBe(3);
    expect(types(events).slice(0, 3)).toEqual(['draw', 'draw', 'draw']);
  });

  it('手札が 0枚でも 4枚まで', () => {
    expect(beginNextTurn(ended(0), seededRandom(4)).state.player.hand).toHaveLength(4);
  });

  it('4枚以上なら これまでどおり1枚。上限7では引かない', () => {
    expect(draws(beginNextTurn(ended(4), seededRandom(5)).events)).toBe(1);
    expect(draws(beginNextTurn(ended(6), seededRandom(5)).events)).toBe(1);
    expect(draws(beginNextTurn(ended(7), seededRandom(5)).events)).toBe(0);
  });

  it('0 にすると 補充しない(1枚だけ)', () => {
    const start = playerTurn({ hand: [janken('p', 'paper', 1)], cpuHand });
    expect(draws(beginNextTurn(playCard(start, 'p').state, seededRandom(6)).events)).toBe(1);
  });

  it('必殺技の判定は 1枚目だけ(補充しても 来やすくならない)', () => {
    // ボスで 相手の HP が半分以下:1枚目は かならず必殺技。2枚目からは 来ない
    for (let seed = 1; seed <= 50; seed += 1) {
      const { state } = beginNextTurn(ended(0, { round: 3, cpuHp: 30, cpuMaxHp: 85 }), seededRandom(seed));
      expect(state.player.hand.filter((card) => card.kind === 'finisher')).toHaveLength(1);
    }
    // 2体目(10%):1枚だけのときと 4枚 引くときで 来る割合が ほぼ同じ
    let one = 0;
    let many = 0;
    const trials = 2000;
    for (let seed = 1; seed <= trials; seed += 1) {
      const hit = (count: number) =>
        beginNextTurn(ended(count, { round: 2, cpuHp: 30, cpuMaxHp: 85 }), seededRandom(seed)).state.player.hand.some((card) => card.kind === 'finisher');
      if (hit(4)) one += 1;
      if (hit(0)) many += 1;
    }
    expect(Math.abs(one - many) / trials).toBeLessThan(0.03);
  });

  it('指南のあいだは 決まった1枚だけ', () => {
    const { events } = beginNextTurn(ended(0, { round: 1, turn: 1 }), seededRandom(7));
    expect(draws(events)).toBe(1);
  });
});

describe('合成', () => {
  it('同じ手・同じ★の2枚が、★が1つ上の1枚になる(スキルの枠は使わない)', () => {
    const start = playerTurn({ hand: [janken('a', 'rock', 2), janken('b', 'rock', 2), janken('c', 'paper', 1)], cpuHand: [janken('x', 'rock', 1)] });
    const { state, events } = mergeCards(start, 'a', 'b');
    expect(state.player.hand).toHaveLength(2);
    expect(state.player.hand[0]).toMatchObject({ kind: 'janken', hand: 'rock', star: 3 });
    expect(state.player.skillsUsed).toBe(0);
    expect(state.phase).toBe('player');
    expect(events[0]).toMatchObject({ type: 'merge', card: { star: 3 } });
  });

  it('ちがう手・ちがう★・★3 は合成できない', () => {
    const start = playerTurn({
      hand: [janken('a', 'rock', 1), janken('b', 'paper', 1), janken('c', 'rock', 2), janken('d', 'rock', 3), janken('e', 'rock', 3)],
      cpuHand: [janken('x', 'rock', 1)],
    });
    expect(() => mergeCards(start, 'a', 'b')).toThrow();
    expect(() => mergeCards(start, 'a', 'c')).toThrow();
    expect(() => mergeCards(start, 'd', 'e')).toThrow();
    expect(() => mergeCards(start, 'a', 'a')).toThrow();
  });

  it('まとめて合成:いまある ペアを ぜんぶ1段で合成し、れんさは もう一度 呼ぶと 次の段', () => {
    const start = playerTurn({
      hand: [janken('a', 'rock', 1), janken('b', 'rock', 1), janken('c', 'paper', 1), janken('d', 'paper', 1), janken('e', 'paper', 2)],
      cpuHand: [janken('x', 'rock', 1)],
    });
    const first = mergeAllPairs(start);
    expect(first.events).toHaveLength(2);
    expect(first.events.map((event) => event.type)).toEqual(['merge', 'merge']);
    expect(first.state.player.hand.map((card) => card.kind === 'janken' && `${card.hand}${card.star}`)).toEqual(['rock2', 'paper2', 'paper2']);
    expect(first.state.player.skillsUsed).toBe(0);
    const second = mergeAllPairs(first.state);
    expect(second.events).toHaveLength(1);
    expect(second.state.player.hand.map((card) => card.kind === 'janken' && `${card.hand}${card.star}`)).toEqual(['rock2', 'paper3']);
    expect(() => mergeAllPairs(second.state)).toThrow();
  });
});

describe('スキル', () => {
  it('回復:HP が満タンにもどる。スキルは1ターンに1枚まで', () => {
    const start = playerTurn({ hand: [heal, seal, janken('r', 'rock', 1)], cpuHand: [janken('x', 'rock', 1), janken('y', 'paper', 1)], playerHp: 35 });
    expect(healAmount(start)).toBe(65);
    const { state, events } = useSkill(start, 'h');
    expect(state.player.hp).toBe(100);
    expect(events).toEqual([{ type: 'heal', amount: 65 }]);
    expect(state.player.hand.map((card) => card.id)).toEqual(['s', 'r']);
    expect(canUseSkill(state, seal)).toBe(false);
    expect(() => useSkill(state, 's')).toThrow();
    // 同じターンに じゃんけんカードは出せる
    expect(playCard(state, 'r').state.phase).not.toBe('player');
  });

  it('次のターンには また スキルを使える', () => {
    const start = playerTurn({ hand: [heal, seal, janken('r', 'rock', 1), janken('p', 'paper', 1)], cpuHand: [janken('x', 'scissors', 1), janken('y', 'paper', 1)] });
    const played = playCard(useSkill(start, 'h').state, 'r').state;
    const next = beginNextTurn(played, seededRandom(8)).state;
    expect(next.player.skillsUsed).toBe(0);
  });

  it('封じ手:相手が持っている手から1種類を封じ、相手は その手以外で出し直す', () => {
    for (let seed = 1; seed <= 100; seed += 1) {
      const start = playerTurn({ hand: [seal, janken('r', 'rock', 1)], cpuHand: [janken('x', 'rock', 1), janken('y', 'paper', 1), janken('z', 'rock', 2)] });
      const { state, events } = useSkill(start, 's', seededRandom(seed));
      expect(['rock', 'paper']).toContain(state.cpu.sealedHand);
      const placed = state.cpu.hand.find((card) => card.id === state.cpu.placedId);
      expect(placed?.hand).not.toBe(state.cpu.sealedHand);
      expect(types(events)).toEqual(['seal', 'cpu-place']);
    }
  });

  it('封じ手は そのターンだけ(ターンが終わると解ける)', () => {
    // ★がちがうので、どちらが残っても連打勝負にならずに ターンが終わる
    const start = playerTurn({ hand: [seal, janken('r', 'rock', 3)], cpuHand: [janken('x', 'rock', 1), janken('y', 'paper', 1)], cpuMaxHp: 200 });
    const sealed = useSkill(start, 's', seededRandom(1)).state;
    expect(sealed.cpu.sealedHand).not.toBeNull();
    const played = playCard(sealed, 'r').state;
    expect(played.phase).toBe('turn_end');
    expect(played.cpu.sealedHand).toBeNull();
  });

  it('相手の手札が全部同じ手のとき、封じ手は使えない', () => {
    const start = playerTurn({ hand: [seal, janken('r', 'rock', 1)], cpuHand: [janken('x', 'rock', 1), janken('y', 'rock', 2)] });
    expect(canUseSkill(start, seal)).toBe(false);
    expect(() => useSkill(start, 's')).toThrow();
  });
});

describe('スキル:ドロー(3まい ひく)・リセット(いれかえ)', () => {
  const draw3: Card = { id: 'd3', kind: 'skill', skill: 'draw3' };
  const reset: Card = { id: 'rs', kind: 'skill', skill: 'reset' };
  const cpuHand = [janken('x', 'rock', 1), janken('y', 'paper', 1), janken('z', 'scissors', 1)];
  const fill = (count: number) => Array.from({ length: count }, (_, index) => janken(`j${index}`, 'rock', 1));

  it('手札の上限は 7枚', () => {
    expect(config.handLimit).toBe(7);
  });

  it('ドロー:3枚 引いて 手札に入れる。ターンは進まず、スキルの枠を使う', () => {
    const start = playerTurn({ hand: [draw3, seal, ...fill(3)], cpuHand });
    const { state, events } = useSkill(start, 'd3', seededRandom(1));
    expect(state.phase).toBe('player');
    expect(state.player.hand).toHaveLength(4 + 3);
    expect(state.player.hand.some((card) => card.id === 'd3')).toBe(false);
    expect(events).toHaveLength(1);
    expect(events[0].type).toBe('skill-draw');
    if (events[0].type === 'skill-draw') {
      expect(events[0].cards).toHaveLength(3);
      expect(events[0].cards.every((card) => state.player.hand.some((held) => held.id === card.id))).toBe(true);
    }
    expect(state.player.skillsUsed).toBe(1);
    expect(canUseSkill(state, seal)).toBe(false);
  });

  it('ドロー:上限7枚を こえない分だけ引く。手札が上限でも 使った分の1枚は引ける', () => {
    const six = useSkill(playerTurn({ hand: [draw3, ...fill(5)], cpuHand }), 'd3', seededRandom(2)).state;
    expect(six.player.hand).toHaveLength(7);
    const full = playerTurn({ hand: [draw3, ...fill(6)], cpuHand });
    expect(canUseSkill(full, draw3)).toBe(true);
    expect(useSkill(full, 'd3', seededRandom(3)).state.player.hand).toHaveLength(7);
    // 上限をこえて持っているとき(開発者メニューで足した など)は 使えない
    const over = playerTurn({ hand: [draw3, ...fill(7)], cpuHand });
    expect(canUseSkill(over, draw3)).toBe(false);
  });

  it('ドロー:回復は 1ラウンドに1枚までを守る', () => {
    for (let seed = 1; seed <= 200; seed += 1) {
      const start = playerTurn({ hand: [draw3, janken('r', 'rock', 1)], cpuHand });
      const used = { ...start, player: { ...start.player, healDrawn: 1 } };
      const { state } = useSkill(used, 'd3', seededRandom(seed));
      expect(state.player.hand.some((card) => card.kind === 'skill' && card.skill === 'heal')).toBe(false);
    }
  });

  it('リセット:手札を 必殺技もふくめて 全部すてて 5枚 引きなおす。じゃんけんカードが かならず入る', () => {
    for (let seed = 1; seed <= 200; seed += 1) {
      const hand = [reset, finisher, heal, janken('r', 'rock', 3), janken('p', 'paper', 2)];
      const start = playerTurn({ hand, cpuHand });
      const { state, events } = useSkill(start, 'rs', seededRandom(seed));
      expect(state.phase).toBe('player');
      expect(state.player.hand).toHaveLength(5);
      const oldIds = hand.map((card) => card.id);
      expect(state.player.hand.some((card) => oldIds.includes(card.id))).toBe(false);
      expect(state.player.hand.some((card) => card.kind === 'janken')).toBe(true);
      expect(events[0].type).toBe('reset');
      if (events[0].type === 'reset') {
        expect(events[0].discarded.map((card) => card.id)).toEqual(['f', 'h', 'r', 'p']);
        expect(events[0].cards).toHaveLength(5);
      }
      expect(state.player.skillsUsed).toBe(1);
      // 必殺技を すてても「使った」にはならない(また来うる)
      expect(state.finisherUsed).toBe(false);
    }
  });

  it('リセットは いつでも使える(スキルの枠が残っていれば)', () => {
    expect(canUseSkill(playerTurn({ hand: [reset], cpuHand }), reset)).toBe(true);
    const used = { ...playerTurn({ hand: [reset], cpuHand }), player: { ...playerTurn({ hand: [reset], cpuHand }).player, skillsUsed: 1 } };
    expect(canUseSkill(used, reset)).toBe(false);
  });

  it('extraSkills が false のラウンドのドローでは 来ない。true なら来る', () => {
    const noExtra: BattleConfig = { ...config, rounds: config.rounds.map((round, index) => ({ ...round, extraSkills: index === 0 ? false : round.extraSkills })) };
    const count = (round: number) => {
      let found = 0;
      for (let seed = 1; seed <= 400; seed += 1) {
        const start = playerTurn({ config: noExtra, round, turn: 5, hand: [draw3, janken('r', 'rock', 1)], cpuHand });
        const { state } = useSkill(start, 'd3', seededRandom(seed));
        found += state.player.hand.filter((card) => card.kind === 'skill' && (card.skill === 'draw3' || card.skill === 'reset')).length;
      }
      return found;
    };
    expect(count(1)).toBe(0);
    expect(count(2)).toBeGreaterThan(0);
  });
});

describe('必殺技', () => {
  it('どの手にも勝ち、相手を かならず倒す。1試合に1回', () => {
    const start = playerTurn({ round: 3, hand: [finisher, heal], cpuHand: [janken('x', 'rock', 3)], cpuHp: 44, cpuMaxHp: 85, playerHp: 20 });
    const { state, events } = playCard(useSkill(start, 'h').state, 'f');
    expect(state.cpu.hp).toBe(0);
    expect(state).toMatchObject({ finisherUsed: true, phase: 'round_end', roundResult: 'win' });
    expect(types(events)).toEqual(['finisher', 'damage', 'round-end']);
    expect(events.at(-1)).toMatchObject({ destination: 'clear' });
  });

  // 相手の HP を半分以下にして ターンを終えた状態
  const afterHit = (round: number, extra: Partial<BattleState> = {}) => {
    const start = playerTurn({ round, hand: [janken('p', 'paper', 1), janken('r', 'rock', 1)], cpuHand: [janken('x', 'rock', 1), janken('y', 'rock', 1)], cpuHp: 50, cpuMaxHp: 85 });
    return { ...playCard(start, 'p').state, ...extra };
  };

  it('ボス:相手の HP が半分以下になったら、次のドローで かならず来る', () => {
    for (let seed = 1; seed <= 50; seed += 1) {
      const { events } = beginNextTurn(afterHit(3), seededRandom(seed));
      expect(events[0]).toMatchObject({ type: 'draw', card: { kind: 'finisher' } });
    }
  });

  it('使ったあと・手札にあるあいだは 来ない。指南のあいだは出ない', () => {
    for (let seed = 1; seed <= 50; seed += 1) {
      const used = beginNextTurn(afterHit(3, { finisherUsed: true }), seededRandom(seed));
      expect(used.state.player.hand.some((card) => card.kind === 'finisher')).toBe(false);

      const holding = afterHit(3);
      const kept = beginNextTurn({ ...holding, player: { ...holding.player, hand: [finisher, janken('r', 'rock', 1)] } }, seededRandom(seed));
      expect(kept.state.player.hand.filter((card) => card.kind === 'finisher')).toHaveLength(1);

      const practice = beginNextTurn(afterHit(1), seededRandom(seed));
      expect(practice.state.player.hand.some((card) => card.kind === 'finisher')).toBe(false);
    }
  });

  it('2体目:相手の HP が半分以下でも 確率(10%)。逆転のチャンス(自分の HP が3割以下)は50%', () => {
    let normal = 0;
    let comeback = 0;
    const trials = 2000;
    for (let seed = 1; seed <= trials; seed += 1) {
      const first = beginNextTurn(afterHit(2), seededRandom(seed)).events[0];
      if (first.type === 'draw' && first.card.kind === 'finisher') normal += 1;
      // 相手の HP は多いまま、自分の HP だけ3割以下
      const pinch = afterHit(2);
      const drawn = beginNextTurn(
        { ...pinch, cpu: { ...pinch.cpu, hp: 85 }, player: { ...pinch.player, hp: 30 } },
        seededRandom(seed),
      ).events[0];
      if (drawn.type === 'draw' && drawn.card.kind === 'finisher') comeback += 1;
    }
    expect(normal / trials).toBeGreaterThan(0.06);
    expect(normal / trials).toBeLessThan(0.14);
    expect(comeback / trials).toBeGreaterThan(0.44);
    expect(comeback / trials).toBeLessThan(0.56);
  });
});

describe('CPU のスキル', () => {
  // 相手の HP を hp にして、次のターンを始める
  const nextTurn = (round: number, turn: number, cpuHp: number, extra: Partial<BattleState['cpu']> = {}) => {
    const start = playerTurn({ round, turn, hand: [janken('c', 'scissors', 1), janken('r', 'rock', 1)], cpuHand: [janken('x', 'rock', 1), janken('y', 'rock', 1)], cpuHp, cpuMaxHp: 60 });
    const played = playCard(start, 'c').state;
    return beginNextTurn({ ...played, cpu: { ...played.cpu, ...extra } }, seededRandom(9));
  };

  it('回復:ボスは HP が4割以下になったターンの最初に、+30 を1回だけ', () => {
    const healed = nextTurn(3, 1, 24);
    expect(types(healed.events)).toContain('cpu-heal');
    expect(healed.state.cpu).toMatchObject({ hp: 54, healUsed: true });

    expect(types(nextTurn(3, 1, 25).events)).not.toContain('cpu-heal');
    expect(types(nextTurn(3, 1, 10, { healUsed: true }).events)).not.toContain('cpu-heal');
    // 指南のある1体目・ふつうの敵は使わない
    expect(types(nextTurn(2, 1, 10).events)).not.toContain('cpu-heal');
    expect(types(nextTurn(1, 1, 10).events)).not.toContain('cpu-heal');
  });
});

describe('指南(1体目の3ターン)', () => {
  // 指南どおりに打つ:合体できれば合体して、指南の手を出す
  const playStep = (state: BattleState, hand: Hand) => {
    const pairs = state.player.hand.filter((card): card is JankenCard => card.kind === 'janken' && card.hand === hand && card.star === 1);
    const merged = pairs.length >= 2 ? mergeCards(state, pairs[0].id, pairs[1].id).state : state;
    const card = merged.player.hand.find((item) => item.kind === 'janken' && item.hand === hand);
    if (!card) throw new Error(`${hand} がない`);
    return playCard(merged, card.id);
  };

  it.each([[12, 8, 0], [0, 8, 9], [8, 8, 1]])('合体 → あいこ（自分%d回、相手%d回、助け%d回）→ 通常のじゃんけんで決着', (ours, theirs, assist) => {
    const first = openPack(startMatch(realConfig, ATTACK, seededRandom(1)), seededRandom(2)).state;
    expect(tutorialStep(first)).toEqual({ cpu: 'scissors', cpuStar: 1, play: 'rock', merge: false });
    // パックの中では 合体できない(ターン1から合体させない)
    expect(first.player.hand.filter((card) => card.kind === 'janken' && card.hand === 'paper')).toHaveLength(1);

    const hit1 = playStep(first, 'rock');
    expect(hit1.events[0]).toMatchObject({ type: 'janken', winner: 'player' });
    expect(hit1.events[1]).toEqual({ type: 'damage', target: 'cpu', amount: 10 + ATTACK });

    const second = beginNextTurn(hit1.state, seededRandom(3));
    expect(second.events[0]).toMatchObject({ type: 'draw', card: { kind: 'janken', hand: 'paper', star: 1 } });
    expect(tutorialStep(second.state)).toEqual({ cpu: 'paper', cpuStar: 2, play: 'paper', merge: true });
    expect(second.state.cpu.hand.map(card => card.hand)).toEqual(['rock', 'scissors', 'paper']);
    expect(second.state.cpu.hand.find(card => card.id === second.state.cpu.placedId)).toMatchObject({ hand: 'paper', star: 2 });
    const duel = playStep(second.state, 'paper');
    expect(duel.state.phase).toBe('rendan');
    const hit2 = resolveRendan(duel.state, ours, theirs);
    expect(hit2.events[0]).toMatchObject({ type: 'rendan', winner: 'player', playerPresses: ours, cpuPresses: theirs });
    expect(hit2.events.find(event => event.type === 'rendan')?.assist ?? 0).toBe(assist);
    expect(hit2.state.player.hp).toBe(first.player.hp);
    expect(hit2.state.cpu.hp).toBe(first.cpu.hp - (10 + ATTACK) - (25 + ATTACK));
    const third = beginNextTurn(hit2.state, seededRandom(4)).state;
    expect(third.player.hand.some(card => card.kind === 'finisher' || (card.kind === 'janken' && card.star === 3))).toBe(false);
    expect(third.cpu.hand.map(card => card.hand)).toEqual(['rock', 'rock', 'paper']);
    expect(third.cpu.hand.find(card => card.id === third.cpu.placedId)?.hand).toBe('rock');
    const sealCard = third.player.hand.find(card => card.kind === 'skill' && card.skill === 'seal')!;
    const sealed = useSkill(third, sealCard.id, () => 0.999).state;
    expect(sealed.cpu.sealedHand).toBe('rock');
    expect(sealed.cpu.hand.find(card => card.id === sealed.cpu.placedId)?.hand).toBe('paper');
    const final = playStep(sealed, 'scissors');
    expect(final.events[0]).toMatchObject({
      type: 'janken', by: 'hand', winner: 'player', playerCard: { hand: 'scissors', star: 1 }, cpuCard: { hand: 'paper' },
    });
    expect(final.events[1]).toEqual({ type: 'damage', target: 'cpu', amount: third.cpu.hp });
    expect(final.state).toMatchObject({ turn: 3, phase: 'round_end', roundResult: 'win', finisherUsed: false, cpu: { hp: 0 } });
  });

  it('最低攻撃力・相手の最大HP・連打0回でも3手目の通常攻撃で倒せる', () => {
    const attack = Math.min(...realConfig.legacyAttack);
    const first = openPack(startMatch(realConfig, attack, () => 0.999), seededRandom(9)).state;
    expect(first.cpu.hp).toBe(realConfig.rounds[0].cpuHp[1]);
    const second = beginNextTurn(playStep(first, 'rock').state, seededRandom(10)).state;
    const assisted = resolveRendan(playStep(second, 'paper').state, 0, 22);
    const third = beginNextTurn(assisted.state, seededRandom(11)).state;
    expect(third.cpu.hp).toBeGreaterThan(0);
    const sealCard = third.player.hand.find(card => card.kind === 'skill' && card.skill === 'seal')!;
    const sealed = useSkill(third, sealCard.id, () => 0).state;
    expect(playStep(sealed, 'scissors').state).toMatchObject({
      phase: 'round_end', roundResult: 'win', turn: 3, cpu: { hp: 0 }, finisherUsed: false,
    });
  });

  it('指南が終わったら 自分の HP は 0 まで下がる', () => {
    const start = playerTurn({ round: 1, turn: 4, hand: [janken('c', 'scissors', 1)], cpuHand: [janken('x', 'rock', 3)], playerHp: 5 });
    expect(playCard(start, 'c').state).toMatchObject({ phase: 'round_end', roundResult: 'lose' });
  });
});

describe('本番の並び(1体目 → ボス)', () => {
  it('1体目に勝つと ボスへ、ボスに勝つと 全クリア', () => {
    expect(realConfig.rounds).toHaveLength(2);
    expect(realConfig.rounds.map((round) => round.tutorial)).toEqual([true, false]);
    const start = playerTurn({ config: realConfig, round: 1, turn: 3, hand: [janken('p', 'paper', 3)], cpuHand: [janken('x', 'rock', 1)], cpuHp: 20 });
    const won = playCard(start, 'p');
    expect(won.events.at(-1)).toEqual({ type: 'round-end', result: 'win', destination: 'next-round' });
    const boss = startNextRound(won.state, seededRandom(5));
    expect(boss).toMatchObject({ round: 2, turn: 1, phase: 'pack' });
    expect(isLastRound(boss)).toBe(true);
    expect(tutorialStep(boss)).toBeNull();
    expect(roundDestination(boss, 'win')).toBe('clear');
  });

  it('round を渡すと そのラウンドから始める(開発用)', () => {
    expect(startMatch(realConfig, ATTACK, seededRandom(1), undefined, 2).round).toBe(2);
    expect(startMatch(realConfig, ATTACK, seededRandom(1), undefined, 9).round).toBe(2);
  });
});
