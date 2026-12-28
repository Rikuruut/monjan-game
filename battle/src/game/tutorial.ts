// 1体目はグーで勝つ → 合体したパー★2であいこ・連打 → グーを封じてチョキ★1で決着。
import type { Hand } from '../types';
import type { CardFace, SkillName } from './cards';

export interface TutorialStep {
  play: Hand;
  cpu: Hand;
  cpuStar: 1 | 2;
  merge: boolean;
  /** このターンだけ指定の手を封じてからじゃんけんする。 */
  seal?: Hand;
}

export const TUTORIAL_STEPS: TutorialStep[] = [
  { cpu: 'scissors', cpuStar: 1, play: 'rock', merge: false },
  { cpu: 'paper', cpuStar: 2, play: 'paper', merge: true },
  { cpu: 'paper', cpuStar: 1, play: 'scissors', merge: false, seal: 'rock' },
];

/** 画面とシミュレーションで同じ順番のカードを使う。 */
export function tutorialCardMatches(card: CardFace, step: TutorialStep, sealed: Hand | null): boolean {
  if (step.seal && !sealed) return card.kind === 'skill' && card.skill === 'seal';
  return card.kind === 'janken' && card.hand === step.play && card.star === (step.merge ? 2 : 1);
}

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

// ルール・カードの種類・画面の見方は バトルの前の あそびかた(screens/HowToScreen.tsx。2026年11月30日)で見せる。
// 試合を止める説明(スポットライト)は スキルだけ(はじめて手札に来た その時に 1つずつ)。
// ⚔・HP・山札・合体の説明は 2026年12月12日に やめ、指南の モンモンの セリフ(TutorialGuide.tsx)で 止めずに 流す
// (文化祭で 遊んだ人が 止める説明を 読まずに ● で 飛ばしていたため。依頼者と決めた)

/** その時の説明(スキルが はじめて手札に来た瞬間に 試合を止めて 1回だけ 見せる。useCardBattle.ts の pauseForTip) */
export type TutorialTipId = SkillTipId;

/** スキルの その時の説明:指南のあと、そのスキルが はじめて手札にあるターンの はじめ(1回に1つ) */
export type SkillTipId = `skill-${SkillName}`;

export const TUTORIAL_TIPS: Record<TutorialTipId, { text: string }> = {
  // スキル(指南のあと、はじめて手札にある その種類の カード。決定2回で つかう。ターンは すすまない)
  'skill-heal': { text: '回復：自分の HP が もどる！' },
  'skill-seal': { text: 'ふうじて：相手の 手を 1つ 使えなくする！' },
  'skill-draw3': { text: '3まい ひく：カードが 3枚 増える！' },
  'skill-reset': { text: 'いれかえ：手札を 全部 引き直す！' },
};

/** 手札の スキルのうち、まだ 説明していない いちばん左の 種類(なければ null) */
export function nextSkillTip(hand: readonly CardFace[], seen: ReadonlySet<TutorialTipId>): SkillTipId | null {
  for (const card of hand) {
    if (card.kind !== 'skill') continue;
    const id: SkillTipId = `skill-${card.skill}`;
    if (!seen.has(id)) return id;
  }
  return null;
}
