// 攻撃の型(2026年12月12日。design/attack-style.md)。
// 物を合体させた場所で 攻撃の形を変える(色は タイプのまま)。型は 撮影側が決めて モンスターの attack_style で届く。
// 型のないモンスター(古い outputs/・見本・ボスの代わり)は これまでの突進と飛び道具
import { CARD_ATTACK_MS, CARD_ATTACK_STYLE_MS, CARD_FINISHER_ATTACK_MS, ELEMENT_FINISHER_ATTACK_MS, CHARGED_FINISHER_ATTACK_MS } from '../timings';
import type { FinisherTheme } from '../BattleEffects';
import { isAttackStyle, type AttackStyle, type Monster } from '../types';

/** 開発者メニューの 見くらべ用(localStorage)。'none' = いつも型なし / 型の名前 = 両方を その型に / なし = モンスターのまま */
export const ATTACK_STYLE_DEV_KEY = 'monjan-attack-style';

/** 開発者メニューに出す名前 */
export const ATTACK_STYLE_LABELS: Record<AttackStyle, string> = {
  bite: 'かみつき',
  slash: 'きりさき',
  punch: 'なぐり',
  thrust: 'つき',
  sweep: 'なぎはらい',
  headbutt: 'ずつき',
  dive: 'きゅうこうか',
  tackle: 'たいあたり',
};

function devOverride(): AttackStyle | 'none' | null {
  try {
    const value = window.localStorage.getItem(ATTACK_STYLE_DEV_KEY);
    if (value === 'none' || isAttackStyle(value)) return value;
  } catch { /* 読めなければ モンスターのまま */ }
  return null;
}

/** そのモンスターの 攻撃の型(開発者メニューの 見くらべが 先)。なければ null */
export function attackStyleOf(monster: Monster | null | undefined): AttackStyle | null {
  const dev = devOverride();
  if (dev === 'none') return null;
  if (dev) return dev;
  return monster?.attack_style ?? null;
}

/** 最後の一撃より何ms前に小さく当てるか。HPの変更は最後だけ。 */
export function leadHits(style: AttackStyle, power: 1 | 2 | 3): number[] {
  if (style !== 'slash' && style !== 'punch' && style !== 'bite' && style !== 'thrust') return [];
  return power === 3 ? [700, 350] : power === 2 ? [350] : [];
}

/** 攻撃の段の長さ(= 命中まで)。必殺技は どの型でも同じ */
export function attackDurationMs(style: AttackStyle | null, finisher: boolean, power: 1 | 2 | 3, theme?: FinisherTheme): number {
  if (finisher && theme && ['light', 'thunder', 'dark', 'wind', 'earth'].includes(theme)) return CHARGED_FINISHER_ATTACK_MS;
  if (finisher) return theme ? ELEMENT_FINISHER_ATTACK_MS : CARD_FINISHER_ATTACK_MS;
  return style ? CARD_ATTACK_STYLE_MS[style] + (leadHits(style, power)[0] ?? 0) : CARD_ATTACK_MS;
}
