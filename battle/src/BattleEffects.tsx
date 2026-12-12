import { forwardRef, type CSSProperties } from 'react';
import type { AttributeTheme } from './attributes';
import { cx } from './cx';
import { assetUrl } from './integration';
import type { AttackStyle } from './types';

// 戦闘のエフェクト(見た目は styles/effects.css)。
// 攻撃(attack)で、攻撃した側のカードから相手のカードへタイプごとの飛び道具が飛び、
// 命中(impact)で、当たったカードの上に光の輪とかけらがはじける。あいこは両方から飛んで真ん中でぶつかる。
// その上に、タイプごとの粒(attackParticles.ts。canvas-confetti)を ParticleLayer の canvas に出す

export type Side = 'player' | 'cpu';

// 飛び道具のうしろに続く粒の数(--i で大きさと遅れを変える)
const TRAIL = 6;
// 命中ではじけるかけらの数(--i で向きを変える)
const SHARDS = 10;

// タイプごとの AI の絵(2026年12月7日。火・雷 で試して、同じ日に 9タイプ ぜんぶ。作り方は generator/tools/make_attack_fx.py)。
// 背景が透明な 512px の 1枚絵を、今の CSS の玉・輪・粒の上に重ねて CSS で動かす(transform と opacity だけ)。
// ここに無いタイプは これまでどおり。絵は battle/public/assets/fx/<タイプ>-projectile.webp・-impact.webp
const FX_ART_THEMES: readonly AttributeTheme[] = ['fire', 'water', 'nature', 'light', 'thunder', 'dark', 'wind', 'earth', 'neutral'];
export const FX_ART_PATHS = FX_ART_THEMES.flatMap((theme) => [
  assetUrl(`/assets/fx/${theme}-projectile.webp`),
  assetUrl(`/assets/fx/${theme}-impact.webp`),
]);
/** 開発者メニューの 見くらべ用(localStorage が 'off' なら 絵を出さない) */
export const FX_ART_KEY = 'monjan-fx-art';

function fxArt(theme: AttributeTheme, kind: 'projectile' | 'impact'): string | null {
  if (!FX_ART_THEMES.includes(theme)) return null;
  try {
    if (window.localStorage.getItem(FX_ART_KEY) === 'off') return null;
  } catch { /* 読めなければ 出す */ }
  return assetUrl(`/assets/fx/${theme}-${kind}.webp`);
}

function indexed(count: number, className?: string) {
  return Array.from({ length: count }, (_, index) => (
    <i key={index} className={className} style={{ '--i': index } as CSSProperties} />
  ));
}

/** 攻撃の飛び道具。meet は あいこ(両方から飛んで、真ん中でぶつかる) */
export function AttackProjectile({ from, theme, meet = false }: { from: Side; theme: AttributeTheme; meet?: boolean }) {
  const art = fxArt(theme, 'projectile');
  return (
    <div
      className={[
        'projectile',
        `projectile--from-${from}`,
        `projectile--${theme}`,
        meet ? 'projectile--meet' : '',
        art ? 'projectile--art' : '',
      ].filter(Boolean).join(' ')}
      aria-hidden="true"
    >
      <b className="projectile__core" />
      {indexed(TRAIL, 'projectile__trail')}
      {art && <img className="projectile__art" src={art} alt="" draggable={false} />}
    </div>
  );
}

/** 当たったところで はじける光の輪とかけら。at は当たったカードの側(center は あいこの真ん中) */
export function ImpactBurst({ at, theme }: { at: Side | 'center'; theme: AttributeTheme }) {
  const art = fxArt(theme, 'impact');
  return (
    <div className={`impact-effect impact-effect--${at} impact-effect--${theme}${art ? ' impact-effect--art' : ''}`} aria-hidden="true">
      <span className="impact-glow" />
      {art && <img className="impact-art" src={art} alt="" draggable={false} />}
      <span className="impact-ring" />
      <span className="impact-ring impact-ring--late" />
      <span className="impact-ring impact-ring--wide" />
      {indexed(SHARDS, 'impact-shard')}
      <b className="impact-star">✦</b>
    </div>
  );
}

// 攻撃の型ごとの 重ねる形の部品(2026年12月12日。design/attack-style.md)。いまは CSS の仮の形で、あとで AI の絵に差しかえる。
// 色は タイプ(.impact-effect--<タイプ> の --fx-a・--fx-b)。向きは 攻撃した側から(相手が右なら そのまま、左なら 左右反転)
const STRIKE_PARTS: Record<AttackStyle, { wind?: string[]; hit: string[] }> = {
  bite: { hit: ['ss-fang ss-fang--top', 'ss-fang ss-fang--bottom', 'ss-flash'] },
  slash: { hit: ['ss-claw', 'ss-claw', 'ss-claw'] },
  punch: { hit: ['ss-star', 'ss-ring'] },
  thrust: { hit: ['ss-spear', 'ss-star ss-star--small'] },
  sweep: { hit: ['ss-arc', 'ss-arc ss-arc--inner'] },
  headbutt: { hit: ['ss-rise', 'ss-rise', 'ss-rise'] },
  dive: { wind: ['ss-shadow'], hit: ['ss-land', 'ss-land ss-land--wide'] },
  tackle: { hit: ['ss-flare', 'ss-ring ss-ring--rebound'] },
};

/**
 * 攻撃の型の形。at は 当たったカードの側。phase は wind(攻撃のあいだ。きゅうこうか の影だけ)/ hit(命中)。
 * big は 必殺技の とどめ(1.5倍・金のふち)
 */
export function StyleStrike({ style, at, theme, phase, big = false, durationMs }: {
  style: AttackStyle;
  at: Side;
  theme: AttributeTheme;
  phase: 'wind' | 'hit';
  big?: boolean;
  /** wind の長さ(影が 大きくなる時間) */
  durationMs?: number;
}) {
  const parts = phase === 'wind' ? STRIKE_PARTS[style].wind : STRIKE_PARTS[style].hit;
  if (!parts || parts.length === 0) return null;
  return (
    <div
      className={cx(
        'style-strike',
        `style-strike--${style}`,
        `style-strike--${phase}`,
        `style-strike--at-${at}`,
        `impact-effect--${theme}`,
        big && 'style-strike--big',
      )}
      style={durationMs ? ({ '--wind-ms': `${durationMs}ms` } as CSSProperties) : undefined}
      aria-hidden="true"
    >
      {parts.map((part, index) => (
        <i key={index} className={part} style={{ '--i': index } as CSSProperties} />
      ))}
    </div>
  );
}

/** 粒を描く canvas(舞台と同じ 1920×1080)。描くのは attackParticles.ts */
export const ParticleLayer = forwardRef<HTMLCanvasElement>(function ParticleLayer(_, ref) {
  return <canvas ref={ref} className="particle-layer" width={1920} height={1080} aria-hidden="true" />;
});

// 舞い落ちる葉と花びら(位置・遅れ・時間。どの画面でも同じなので、描くたびに作らない)
const LEAVES = [
  { left: 180, delay: 0, time: 13 },
  { left: 520, delay: -4, time: 15 },
  { left: 820, delay: -9, time: 17, petal: true },
  { left: 1240, delay: -2, time: 14 },
  { left: 1520, delay: -7, time: 16, petal: true },
  { left: 1760, delay: -11, time: 13 },
].map((leaf) => ({
  key: leaf.left,
  className: leaf.petal ? 'drift petal' : 'drift',
  style: { left: leaf.left, '--d': `${leaf.delay}s`, '--t': `${leaf.time}s` } as CSSProperties,
}));

/** 舞い落ちる葉と花びら(撮影・合体の画面の .drift と同じ飾り) */
export function Drift() {
  return (
    <div className="drift-layer" aria-hidden="true">
      {LEAVES.map((leaf) => <span key={leaf.key} className={leaf.className} style={leaf.style} />)}
    </div>
  );
}
