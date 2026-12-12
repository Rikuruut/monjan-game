// 1体目の はじめの指南(チュートリアル。2026年11月19日 依頼者と決めた)。
// 1体目(RoundConfig の tutorial が true のラウンド)の はじめの数ターンだけ、相手の手・パック・ドローを決めておき、
// 画面は 案内役の モンモンが 短く話して やることを教える(card/TutorialGuide.tsx。2026年12月12日に 作り直した)。そのあとは 同じ相手が ふつうの敵になる。
//   ターン1:相手は チョキ だけ → グー で かつ
//   ターン1のドローで パー★1 が来て、パー★1 が2枚になる → 自分のターンの前に 自動で合体して パー★2
//   ターン2:相手は グー だけ → パー★2 で かつ
// パックに パーが2枚あると ターン1から合体できてしまうので、パーは1枚だけ(チョキは★がちがうので 合体できない)
import type { Hand } from '../types';
import type { CardFace, SkillName } from './cards';

export interface TutorialStep {
  /** 相手の手札(全部 この手。ふせるのも この手) */
  cpu: Hand;
  /** 出させる手(相手の手に勝つ手) */
  play: Hand;
  /** このターンの前に 出す手の ペアが 自動で合体する(モンモンが「がったい」を 話す・出す手を ★つきで言う) */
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

/**
 * その時の説明の 1つ(card/TutorialSpotlight.tsx が スポットライトで 切りぬいて、そばに 吹き出しを出す)。
 * target は 切りぬく部品の CSS セレクタ、place は 吹き出しを 部品の どちら側に出すか
 */
export interface TutorialTourStep {
  target: string;
  text: string;
  place: 'right' | 'left' | 'above' | 'below';
}

// ルール・カードの種類・画面の見方は バトルの前の あそびかた(screens/HowToScreen.tsx。2026年11月30日)で見せる。
// 試合を止める説明(スポットライト)は スキルだけ(はじめて手札に来た その時に 1つずつ)。
// ⚔・HP・山札・合体の説明は 2026年12月12日に やめ、指南の モンモンの セリフ(TutorialGuide.tsx)で 止めずに 流す
// (文化祭で 子供が 止める説明を 読まずに ● で 飛ばしていたため。依頼者と決めた)

/** その時の説明(スキルが はじめて手札に来た瞬間に 試合を止めて 1回だけ 見せる。useCardBattle.ts の pauseForTip) */
export type TutorialTipId = SkillTipId;

/** スキルの その時の説明:指南のあと、そのスキルが はじめて手札にあるターンの はじめ(1回に1つ) */
export type SkillTipId = `skill-${SkillName}`;

export const TUTORIAL_TIPS: Record<TutorialTipId, TutorialTourStep> = {
  // スキル(指南のあと、はじめて手札にある その種類の カード。決定2回で つかう。ターンは すすまない)
  'skill-heal': { target: '.cb-hand__cell[data-skill="heal"]', text: 'かいふく：じぶんの HP が もどる！', place: 'above' },
  'skill-seal': { target: '.cb-hand__cell[data-skill="seal"]', text: 'ふうじて：あいての て を 1つ つかえなく する！', place: 'above' },
  'skill-draw3': { target: '.cb-hand__cell[data-skill="draw3"]', text: '3まい ひく：カードが 3まい ふえる！', place: 'above' },
  'skill-reset': { target: '.cb-hand__cell[data-skill="reset"]', text: 'いれかえ：てふだ を ぜんぶ ひきなおす！', place: 'above' },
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
