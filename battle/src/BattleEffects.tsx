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

// 攻撃の型ごとの 重ねる形の部品(2026年12月12日。design/attack-style.md)。CSS の仮の形で、AI の絵(下の STYLE_ART)が 読めないときに使う。
// 色は タイプ(.impact-effect--<タイプ> の --fx-a・--fx-b)。向きは 攻撃した側から(相手が右なら そのまま、左なら 左右反転)
const STRIKE_PARTS: Record<AttackStyle, { wind?: string[]; hit: string[] }> = {
  bite: { hit: ['ss-fang ss-fang--top', 'ss-fang ss-fang--bottom', 'ss-flash'] },
  slash: { hit: ['ss-claw', 'ss-claw', 'ss-claw'] },
  punch: { hit: ['ss-star', 'ss-ring'] },
  thrust: { hit: ['ss-spear', 'ss-star ss-star--small'] },
  sweep: { hit: ['ss-arc', 'ss-arc ss-arc--inner'] },
  headbutt: { hit: ['ss-rise', 'ss-rise', 'ss-rise'] },
  dive: { wind: ['ss-shadow', 'ss-fall'], hit: ['ss-land', 'ss-land ss-land--wide'] },
  tackle: { hit: ['ss-flare', 'ss-ring ss-ring--rebound'] },
};

// 型の AI の絵(2026年12月12日。作り方は generator/tools/make_attack_style_fx.py:形を 白黒で描き、9タイプの色に染めた)。
// 絵は battle/public/assets/fx/style/<file>-<タイプ>.webp。かみつきは 上の牙・下の牙の 2枚。
// 絵があるときは 仮の CSS の形の代わりに 絵を出し、keep の部品(輪・光)だけ CSS のまま重ねる
const STYLE_ART: Record<AttackStyle, { files: string[]; keep: string[] }> = {
  bite: { files: ['bite-top', 'bite-bottom'], keep: ['ss-flash'] },
  slash: { files: ['slash'], keep: [] },
  punch: { files: ['punch'], keep: ['ss-ring'] },
  thrust: { files: ['thrust'], keep: [] },
  sweep: { files: ['sweep'], keep: [] },
  headbutt: { files: ['headbutt'], keep: [] },
  dive: { files: ['dive'], keep: ['ss-land ss-land--wide'] },
  tackle: { files: ['tackle'], keep: [] },
};
/** 読み終わった 型の絵の URL(読めた絵だけ使う。読めない・まだのときは CSS の仮の形) */
const styleArtLoaded = new Set<string>();
const styleArtRequested = new Set<string>();
export const FIRE_FINISHER_ART = {
  sun: assetUrl('/assets/fx/finisher/fire-sun-6.webp'),
  blast: assetUrl('/assets/fx/finisher/fire-blast-6.webp'),
};

export const WATER_FINISHER_ART = {
  wave: assetUrl('/assets/fx/finisher/water-wave.webp'),
  splash: assetUrl('/assets/fx/finisher/water-splash-6.webp'),
};
export const NATURE_FINISHER_ART = { bloom: assetUrl('/assets/fx/finisher/nature-bloom.webp') };
export const LIGHT_FINISHER_ART = { halo: assetUrl('/assets/fx/finisher/light-halo.webp') };
export const THUNDER_FINISHER_ART = { storm: assetUrl('/assets/fx/finisher/thunder-storm.webp') };
export const DARK_FINISHER_ART = { vortex: assetUrl('/assets/fx/finisher/dark-vortex.webp') };
export const WIND_FINISHER_ART = { tornado: assetUrl('/assets/fx/finisher/wind-tornado.webp') };
export const EARTH_FINISHER_ART = { spire: assetUrl('/assets/fx/finisher/earth-spire.webp') };
const finisherArt = {
  fire: FIRE_FINISHER_ART, water: WATER_FINISHER_ART,
  nature: NATURE_FINISHER_ART, light: LIGHT_FINISHER_ART,
  thunder: THUNDER_FINISHER_ART, dark: DARK_FINISHER_ART,
  wind: WIND_FINISHER_ART, earth: EARTH_FINISHER_ART,
};
export type FinisherTheme = keyof typeof finisherArt;

function hasFinisher(theme: AttributeTheme): theme is FinisherTheme {
  return Object.hasOwn(finisherArt, theme);
}

export function finisherReady(theme: AttributeTheme): theme is FinisherTheme {
  return hasFinisher(theme) && Boolean(fxArt(theme, 'impact'))
    && Object.values(finisherArt[theme]).every(url => styleArtLoaded.has(url));
}

function styleArtUrls(style: AttackStyle, theme: AttributeTheme): string[] {
  return STYLE_ART[style].files.map((file) => assetUrl(`/assets/fx/style/${file}-${theme}.webp`));
}

/**
 * 戦いのはじめに自分と相手の分だけ読む。通常用の4コマと背景、必殺技・代替用の型の絵。
 * 全組を起動時に読む必要はないので assetManifest には含めない。
 */
export function preloadStyleArt(style: AttackStyle | null, theme: AttributeTheme, player = false): void {
  const field = fieldUrl(theme);
  const urls = style ? [...styleArtUrls(style, theme), impactSheetUrl(style, theme), field] : [field];
  if (player && hasFinisher(theme)) urls.push(...Object.values(finisherArt[theme]));
  for (const url of urls) {
    if (styleArtRequested.has(url)) continue;
    styleArtRequested.add(url);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => styleArtLoaded.add(url);
    img.onerror = () => styleArtRequested.delete(url);
    img.src = url;
    // 攻撃開始のフレームに大きなシートの展開が重ならないよう先に依頼する。
    void img.decode?.().catch(() => {});
  }
}

// 試作で選んだ素材Aの3組は元の色を使う。背景は型を問わず属性ごとに共有する。
const ORIGINAL_THEMES: Partial<Record<AttackStyle, AttributeTheme>> = {
  slash: 'fire', punch: 'thunder', dive: 'water',
};

function impactSheetUrl(style: AttackStyle, theme: AttributeTheme): string {
  const sheet = ORIGINAL_THEMES[style] === theme ? `${theme}-1` : `${style}-${theme}`;
  return assetUrl(`/assets/fx/impact-a/${sheet}.webp`);
}

function fieldUrl(theme: AttributeTheme): string {
  return assetUrl(`/assets/fx/impact-a/${theme}-field.webp`);
}

export function impactField(theme: AttributeTheme): string | null {
  const field = fieldUrl(theme);
  return fxArt(theme, 'impact') && styleArtLoaded.has(field) ? field : null;
}

/** 待機中の背景は読み込み後にブラウザが表示する。命中の予約とは独立。 */
export function auraField(theme: AttributeTheme): string | null {
  return fxArt(theme, 'impact') ? fieldUrl(theme) : null;
}

export function impactArt(style: AttackStyle | null, theme: AttributeTheme) {
  if (!style || !fxArt(theme, 'impact')) return null;
  const sheet = impactSheetUrl(style, theme);
  return styleArtLoaded.has(sheet) ? { sheet, field: impactField(theme) } : null;
}

/** 出せる型の絵(ぜんぶ読めていて、開発者メニューで 絵を消していないときだけ) */
function styleArt(style: AttackStyle, theme: AttributeTheme): string[] | null {
  try {
    if (window.localStorage.getItem(FX_ART_KEY) === 'off') return null;
  } catch { /* 読めなければ 出す */ }
  const urls = styleArtUrls(style, theme);
  return urls.every((url) => styleArtLoaded.has(url)) ? urls : null;
}

/**
 * 攻撃の型の形。at は 当たったカードの側。phase は wind(攻撃のあいだ。きゅうこうか の影と 落ちてくる光だけ)/ hit(命中)。
 * big は 必殺技の とどめ(1.5倍・金のふち)
 */
export function StyleStrike({ style, at, theme, phase, big = false, durationMs, power, tap }: {
  style: AttackStyle;
  at: Side;
  theme: AttributeTheme;
  phase: 'wind' | 'hit';
  big?: boolean;
  power?: 1 | 2 | 3;
  tap?: { atMs: number; index: number };
  /** wind の長さ(影が 大きくなる時間) */
  durationMs?: number;
}) {
  const art = phase === 'hit' ? styleArt(style, theme) : null;
  const parts = art ? STYLE_ART[style].keep : phase === 'wind' ? STRIKE_PARTS[style].wind : STRIKE_PARTS[style].hit;
  if (!art && (!parts || parts.length === 0)) return null;
  return (
    <div
      className={cx(
        'style-strike',
        `style-strike--${style}`,
        `style-strike--${phase}`,
        `style-strike--at-${at}`,
        `impact-effect--${theme}`,
        big && 'style-strike--big',
        tap && 'style-strike--tap',
        tap?.index === 1 && 'style-strike--second',
        tap && style === 'slash' && tap.atMs + 350 === durationMs && 'style-strike--cross',
        !big && power && `style-strike--power-${power}`,
        art && 'style-strike--art',
      )}
      style={{
        '--wind-ms': durationMs ? `${durationMs}ms` : undefined,
        '--tap-delay': tap ? `${tap.atMs - 70}ms` : undefined,
      } as CSSProperties}
      aria-hidden="true"
    >
      {!big && power && power > 1 && (style === 'sweep' || style === 'headbutt' || style === 'tackle') && (
        <span className="ss-trail" />
      )}
      {art?.map((src, index) => (
        <img
          key={src}
          className={cx('ss-art', `ss-art--${STYLE_ART[style].files[index]}`)}
          src={src}
          alt=""
          draggable={false}
        />
      ))}
      {parts?.map((part, index) => (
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
