// 1体目の はじめの指南(チュートリアル。2026年11月19日 依頼者と決めた)。
// 1体目(RoundConfig の tutorial が true のラウンド)の はじめの数ターンだけ、相手の手・パック・ドローを決めておき、
// 画面は 吹き出しで やることを教える(card/TutorialGuide.tsx)。そのあとは 同じ相手が ふつうの敵になる。
//   ターン1:相手は チョキ だけ → グー で かつ
//   ターン1のドローで パー★1 が来て、パー★1 が2枚になる
//   ターン2:相手は グー だけ → パー★1 を2枚 合体して パー★2 で かつ
// パックに パーが2枚あると ターン1から合体できてしまうので、パーは1枚だけ(チョキは★がちがうので 合体できない)
import type { Hand } from '../types';
import type { CardFace } from './cards';

export interface TutorialStep {
  /** 相手の手札(全部 この手。ふせるのも この手) */
  cpu: Hand;
  /** 出させる手(相手の手に勝つ手) */
  play: Hand;
  /** 出す前に 合体させる(出す手の ペアが あるとき) */
  merge: boolean;
}

export const TUTORIAL_STEPS: TutorialStep[] = [
  { cpu: 'scissors', play: 'rock', merge: false },
  { cpu: 'rock', play: 'paper', merge: true },
];

/** 指南のターン数 */
export const TUTORIAL_TURNS = TUTORIAL_STEPS.length;

/** 指南のあるラウンドの パック(決まった5枚。抽選しない) */
export const TUTORIAL_PACK: CardFace[] = [
  { kind: 'janken', hand: 'rock', star: 1 },
  { kind: 'janken', hand: 'scissors', star: 1 },
  { kind: 'janken', hand: 'scissors', star: 2 },
  { kind: 'janken', hand: 'paper', star: 1 },
  { kind: 'skill', skill: 'heal' },
];

/** 指南の あいだの ドロー(ターン2の はじめ):パー★1(パックの パー★1 と ペアになる) */
export const TUTORIAL_DRAW: CardFace = { kind: 'janken', hand: 'paper', star: 1 };

/** 指南の あいだ、自分の HP は これより下がらない */
export const TUTORIAL_HP_FLOOR = 1;

/** そのターンの指南(指南のないラウンド・指南が終わったあとは null) */
export function tutorialStepAt(tutorial: boolean, turn: number): TutorialStep | null {
  if (!tutorial || turn < 1 || turn > TUTORIAL_TURNS) return null;
  return TUTORIAL_STEPS[turn - 1];
}
