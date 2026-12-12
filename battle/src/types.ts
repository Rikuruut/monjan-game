export const HANDS = ['rock', 'scissors', 'paper'] as const;

export type Hand = (typeof HANDS)[number];
export type Winner = 'player' | 'cpu' | 'none';
export type GameOutcome = 'ongoing' | 'victory' | 'defeat' | 'draw';

export interface Monster {
  id: string;
  name: string;
  source: { animal: string; object: string };
  attribute: string;
  attack: 1000 | 2000 | 3000;
  hp: 1000 | 2000 | 3000 | 4000 | 5000;
  description: string;
  image: string;
  /** 必殺技の名前(撮影側が作る。カタカナ2語を「・」で。なければ 撮った物 + タイプの言葉。2026年12月8日) */
  special_move?: string;
  /** 攻撃の型(物を合体させた場所から 撮影側が決める。なければ これまでの突進と飛び道具。2026年12月12日。design/attack-style.md) */
  attack_style?: AttackStyle;
}

/** 攻撃の型:かみつき・きりさき・なぐり・つき・なぎはらい・ずつき・きゅうこうか・たいあたり */
export const ATTACK_STYLES = ['bite', 'slash', 'punch', 'thrust', 'sweep', 'headbutt', 'dive', 'tackle'] as const;
export type AttackStyle = (typeof ATTACK_STYLES)[number];

export function isAttackStyle(value: unknown): value is AttackStyle {
  return typeof value === 'string' && (ATTACK_STYLES as readonly string[]).includes(value);
}

export interface RoundResult {
  winner: Winner;
  // hand:じゃんけんで決まった / mash:あいこの連打勝負で決まった(同じ数なら winner は none)
  reason: 'hand' | 'mash';
  // とどめのチャンス(相手の♡が1)に じゃんけんで勝った必殺技(ダメージはふつうの⚔の数。演出を特別にする)
  special: boolean;
  playerDamage: number;
  cpuDamage: number;
  playerHp: number;
  cpuHp: number;
}
