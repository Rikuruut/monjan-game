import { CARD_BOSS_HOLD_MS } from '../timings';
import type { Monster } from '../types';

// ボスの登場(2026年12月13日。依頼者と決めた。試作は design/boss-intro.html。仕様は CLAUDE.md の「ボスの登場」)。
// 段の時刻を ここ1か所で決める:useCardBattle.ts(タイマーで 段と終わりを進める)と BossEncounter.tsx(見た目の GSAP)が 同じ表を読む。

/** ボスごとの 登場のしかた。ここに ない id のボスは common(これから増えるボス) */
export type BossIntroStyle = 'lion' | 'dolphin' | 'trex' | 'common';

const STYLE_BY_ID: Record<string, BossIntroStyle> = {
  'MON-0007': 'lion', // ブロロオン(ライオン × くるま):ヘッドライト → 爆走で 突入 → ドリフト
  'MON-0008': 'dolphin', // アンブレルカ(イルカ × かさ):雨 → 水柱で 浮かび上がる → 着水
  'MON-0009': 'trex', // ジョキザウルス(ティラノ × はさみ):X 斬り → 画面が 割れて 開く → 咆哮
};

export function bossIntroStyle(monster: Pick<Monster, 'id'>): BossIntroStyle {
  return STYLE_BY_ID[monster.id] ?? 'common';
}

// ボスごとの 固有の登場の 時刻(秒。間を のばす前):pre = ボスが 出る直前、land = 着地
const INTRO: Record<BossIntroStyle, { pre: number; land: number }> = {
  lion: { pre: 2.15, land: 2.35 },
  dolphin: { pre: 1.95, land: 2.65 },
  trex: { pre: 2.15, land: 2.45 },
  common: { pre: 2.15, land: 2.2 },
};

/** 警告の 帯が はける 時刻(秒。間を のばす前) */
export const BOSS_WARNING_EXIT = 1.2;

export interface BossIntroTimes {
  /** 間を のばす前の 時刻(秒)。BossEncounter は この時刻で 組んでから 間を足す */
  raw: { pre: number; land: number; name: number; move: number; player: number; vs: number; out: number };
  /** 間:[この時刻(raw)より あとの 動きを, この秒 ずらす] */
  gaps: [number, number][];
  /** raw の 時刻 → 間を のばしたあとの 時刻(秒) */
  at: (t: number) => number;
  /** 間を のばしたあとの 段の始まり(ms。useCardBattle のタイマー用) */
  ms: { land: number; player: number; vs: number; out: number; end: number };
}

export function bossIntroTimes(style: BossIntroStyle): BossIntroTimes {
  const { pre, land } = INTRO[style];
  const name = land + 0.5;
  const move = name + 0.9;
  const player = move + 0.4;
  const vs = player + 1.0;
  const out = vs + 1.0;
  const hold = CARD_BOSS_HOLD_MS;
  const gaps: [number, number][] = [
    [BOSS_WARNING_EXIT, hold.warning / 1000],
    [pre, hold.pre / 1000],
    [name, hold.land / 1000],
    [move, hold.name / 1000],
    [vs, hold.player / 1000],
    [out, hold.vs / 1000],
  ];
  const at = (t: number) => t + gaps.reduce((sum, [g, amount]) => sum + (t >= g ? amount : 0), 0);
  const ms = (t: number) => Math.round(t * 1000);
  return {
    raw: { pre, land, name, move, player, vs, out },
    gaps,
    at,
    ms: { land: ms(at(land)), player: ms(at(player)), vs: ms(at(vs)), out: ms(at(out)), end: ms(at(out) + 0.5) },
  };
}
