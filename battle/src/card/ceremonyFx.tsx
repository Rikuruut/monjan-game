import { useId } from 'react';
import { getAttributeTheme } from '../attributes';
import { gsap, prefersReducedMotion } from '../fx/gsap';
import type { TitleDef } from '../game/titles';
import './ceremony.css';

// 決着の演出(RoundEndCeremony)と リザルト(CardResultScreen)で 使う 見た目の部品。
// 試作 design/result-ceremony.js から 移した(2026年12月13日)。どれも 見た目だけで、進み方は useTimers が決める

// タイプの色(cardbattle.css の .cb-type-* と同じ)
const TYPE_COLOR: Record<string, string> = {
  fire: '#ff6a00', water: '#1a8fe8', nature: '#5cc23a', light: '#ffd23f', thunder: '#eef23a',
  dark: '#7b4fd8', wind: '#7ad9b8', earth: '#b0844f', neutral: '#ff9f1c',
};
export function ceremonyColor(attribute: string) {
  return TYPE_COLOR[getAttributeTheme(attribute)] ?? TYPE_COLOR.neutral;
}

// ---- 金の見出し(1文字ずつ:ふちの層 → 金の面 → 上の白い照り) ----

/** 金の見出し。字は 1文字ずつ(たたきつける動き用)。読み上げ・テスト用に 全文を 見えない札で持つ */
export function GoldText({ text, tone = 'gold', className = '', size }: {
  text: string;
  tone?: 'gold' | 'rainbow' | 'blue' | 'warm';
  className?: string;
  size?: number;
}) {
  return (
    <div className={`cr-gold cr-gold--${tone} ${className}`.trim()} style={size ? { fontSize: size } : undefined}>
      <span className="cr-sr">{text}</span>
      {[...text].map((char, index) => (
        <span key={index} className="cr-gold__ch" data-c={char} aria-hidden="true">
          <span className="cr-gold__f">{char}</span>
        </span>
      ))}
    </div>
  );
}

/** 金の見出しの字を 大きい所から たたきつける(着地の時刻を返す) */
export function slamChars(tl: gsap.core.Timeline, root: Element | null, at: number, { from = 2.4, stagger = 0.05 } = {}): number {
  const chars = root ? Array.from(root.querySelectorAll('.cr-gold__ch')) : [];
  if (!chars.length) return at;
  tl.fromTo(chars, { opacity: 0, scale: from, y: -70, rotation: () => gsap.utils.random(-14, 14) },
    { opacity: 1, scale: 1, y: 0, rotation: 0, duration: 0.32, ease: 'back.out(2.2)', stagger }, at);
  return at + 0.32 + stagger * (chars.length - 1);
}

/** ポンと出る */
export function popInAt(tl: gsap.core.Timeline, target: gsap.TweenTarget, at: number, extra: gsap.TweenVars = {}) {
  tl.fromTo(target, { opacity: 0, scale: 0.4 }, { opacity: 1, scale: 1, duration: 0.36, ease: 'back.out(2.4)', ...extra }, at);
}

/** 字が はみ出すときだけ 小さくする(長い名前)。箱の幅ではなく 字の幅で測る */
export function fitText(node: HTMLElement | null, maxWidth: number, minRatio = 0.5) {
  if (!node || typeof getComputedStyle !== 'function') return;
  const base = parseFloat(getComputedStyle(node).fontSize);
  if (!Number.isFinite(base) || base <= 0) return;
  const saved = { width: node.style.width, maxWidth: node.style.maxWidth, flex: node.style.flex };
  node.style.width = 'max-content';
  node.style.maxWidth = 'none';
  node.style.flex = 'none';
  let size = base;
  while (node.offsetWidth > maxWidth && size > base * minRatio) {
    size -= 2;
    node.style.fontSize = `${size}px`;
  }
  node.style.width = saved.width;
  node.style.maxWidth = saved.maxWidth;
  node.style.flex = saved.flex;
}

/** 揺れ(fx/shake.ts と同じ考え:大きさ = 最大 × trauma²、だんだん弱まる)。タイムラインに積むので 飛ばすと 元の位置で止まる */
export function shakeAt(tl: gsap.core.Timeline, target: Element | null, at: number, trauma: number) {
  if (!target) return;
  const max = 34 * (prefersReducedMotion() ? 0.3 : 1);
  const step = 0.04;
  const count = Math.max(3, Math.round(trauma / 1.6 / step));
  for (let index = 0; index < count; index += 1) {
    const amount = max * (trauma * (1 - index / count)) ** 2;
    tl.to(target, {
      x: gsap.utils.random(-1, 1) * amount,
      y: gsap.utils.random(-1, 1) * amount * 0.65,
      rotation: gsap.utils.random(-1, 1) * amount * 0.03,
      duration: step,
      ease: 'sine.inOut',
    }, at + index * step);
  }
  tl.to(target, { x: 0, y: 0, rotation: 0, duration: step }, at + count * step);
}

// ---- 粒(canvas 2枚:back = カードの うしろ / front = カードの 前。顔に かぶせない粒は back) ----

export const GOLDS = ['#ffd75a', '#ffe9a8', '#ffb02e', '#fff6c2'];
export const RAINBOW = ['#ff5a5a', '#ffb02e', '#ffe14a', '#6ccf4a', '#3ab0ff', '#8e6cf2', '#ff7ab8', '#ffd75a', '#ffffff'];
export const LIGHT = ['#ffe9a8', '#ffffff', '#a6ec7c', '#f7a8c4', '#ffd75a'];

type Layer = 'back' | 'front';
interface Particle {
  layer: Layer;
  shape: 'rect' | 'star' | 'spark';
  x: number; y: number; vx: number; vy: number;
  g: number; drag: number; maxVy: number; sway: number;
  size: number; color: string; life: number; age: number;
  rot: number; vr: number; flip: number; vflip: number;
  delay: number; twinkle: boolean; tx?: number; ty?: number;
}

/** 粒の上限(重さ。内蔵 GPU でも 落ちないように) */
const PARTICLE_CAP = 360;
const STAGE_W = 1920;
const STAGE_H = 1080;

export interface CeremonyParticles {
  confettiRain(count: number, colors: string[], layer?: Layer): void;
  confettiCannon(x: number, y: number, angle: number, count: number, colors: string[], layer?: Layer): void;
  firework(x: number, y: number, colors: string[], count?: number, layer?: Layer): void;
  starBurst(x: number, y: number, count: number, colors?: string[], layer?: Layer, speed?: [number, number]): void;
  sparkleAround(cx: number, cy: number, rx: number, ry: number, count: number, colors?: string[], layer?: Layer): void;
  converge(tx: number, ty: number, count: number, layer?: Layer): void;
  /** 飛ばしているあいだは 粒を出さない */
  mute(value: boolean): void;
  dispose(): void;
}

const random = (min: number, max: number) => min + Math.random() * (max - min);
const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];

function starPath(ctx: CanvasRenderingContext2D, r: number) {
  ctx.beginPath();
  for (let index = 0; index < 10; index += 1) {
    const angle = (Math.PI / 5) * index - Math.PI / 2;
    const radius = index % 2 ? r * 0.45 : r;
    ctx.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
  }
  ctx.closePath();
}

/** 粒の仕組み(gsap.ticker で動かす。canvas が使えない(テストの jsdom)ときは 何もしない) */
export function createCeremonyParticles(canvases: Partial<Record<Layer, HTMLCanvasElement | null>>): CeremonyParticles {
  const layers: Partial<Record<Layer, CanvasRenderingContext2D>> = {};
  for (const name of ['back', 'front'] as Layer[]) {
    const canvas = canvases[name];
    const ctx = canvas?.getContext?.('2d') ?? null;
    if (canvas && ctx) {
      canvas.width = STAGE_W;
      canvas.height = STAGE_H;
      layers[name] = ctx;
    }
  }
  // 「動きを減らす」は 粒を 4割
  const mult = prefersReducedMotion() ? 0.4 : 1;
  const list: Particle[] = [];
  // 前のフレームに描いた層だけ消す。粒が尽きたら tick 自体を止める。
  const dirty = new Set<CanvasRenderingContext2D>();
  const clearLayers = () => {
    for (const ctx of dirty) ctx.clearRect(0, 0, STAGE_W, STAGE_H);
    dirty.clear();
  };
  let muted = false;
  const add = (p: Partial<Particle> & Pick<Particle, 'layer' | 'shape' | 'x' | 'y' | 'color' | 'life'>) => {
    if (muted || list.length >= PARTICLE_CAP || !layers[p.layer]) return;
    list.push({
      vx: 0, vy: 0, g: 0, drag: 0, maxVy: 0, sway: 0, size: 10, age: 0,
      rot: random(0, 6.28), vr: random(-6, 6), flip: random(0, 6.28), vflip: random(4, 10), delay: 0, twinkle: false,
      ...p,
    });
    if (list.length === 1) gsap.ticker.add(tick);
  };
  const scaled = (count: number) => Math.round(count * mult);

  const tick = (_time: number, deltaMs: number) => {
    const dt = Math.min(deltaMs, 50) / 1000;
    clearLayers();
    let kept = 0;
    for (const p of list) {
      p.age += dt;
      if (p.age >= p.life) continue;
      list[kept++] = p;
      if (p.delay && p.age < p.delay) continue;
      if (p.tx !== undefined && p.ty !== undefined) {
        // 集まる粒:メダルの位置へ 吸いこまれる
        const k = Math.min(1, dt * (4 + p.age * 10));
        p.x += (p.tx - p.x) * k;
        p.y += (p.ty - p.y) * k;
      } else {
        p.vy += p.g * dt;
        if (p.drag) {
          const f = Math.max(0, 1 - p.drag * dt);
          p.vx *= f;
          p.vy *= f;
        }
        if (p.maxVy && p.vy > p.maxVy) p.vy = p.maxVy;
        p.x += (p.vx + (p.sway ? Math.sin(p.age * 3 + p.flip) * p.sway : 0)) * dt;
        p.y += p.vy * dt;
      }
      p.rot += p.vr * dt;
      p.flip += p.vflip * dt;
      const ctx = layers[p.layer]!;
      dirty.add(ctx);
      const t = p.age / p.life;
      const alpha = p.twinkle ? Math.sin(Math.PI * t) : t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.save();
      ctx.translate(p.x, p.y);
      if (p.shape === 'rect') {
        ctx.globalCompositeOperation = 'source-over';
        ctx.rotate(p.rot);
        ctx.scale(1, Math.cos(p.flip));
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size * 0.3, p.size, p.size * 0.6);
      } else if (p.shape === 'star') {
        ctx.globalCompositeOperation = 'lighter';
        ctx.rotate(p.rot * 0.3);
        ctx.fillStyle = p.color;
        starPath(ctx, p.size);
        ctx.fill();
        ctx.fillStyle = '#ffffffcc';
        starPath(ctx, p.size * 0.45);
        ctx.fill();
      } else {
        // 火花(花火):点と 短い尾
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.size;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(-p.vx * 0.045, -p.vy * 0.045);
        ctx.stroke();
      }
      ctx.restore();
    }
    for (const ctx of dirty) ctx.globalAlpha = 1;
    list.length = kept;
    if (!kept) gsap.ticker.remove(tick);
  };

  return {
    confettiRain(count, colors, layer = 'back') {
      for (let index = 0; index < scaled(count); index += 1) {
        add({ layer, shape: 'rect', x: random(0, STAGE_W), y: random(-420, -20), vx: random(-40, 40), vy: random(120, 260), g: 220, maxVy: 300,
          sway: random(30, 70), size: random(14, 24), color: pick(colors), life: random(4.5, 6.5) });
      }
    },
    confettiCannon(x, y, angle, count, colors, layer = 'back') {
      for (let index = 0; index < scaled(count); index += 1) {
        const a = ((angle + random(-16, 16)) * Math.PI) / 180;
        const v = random(900, 1700);
        add({ layer, shape: 'rect', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 900, drag: 1.7, maxVy: 320, sway: random(20, 60),
          size: random(14, 26), color: pick(colors), life: random(3.2, 4.8) });
      }
    },
    firework(x, y, colors, count = 70, layer = 'back') {
      const n = scaled(count);
      const base = pick(colors);
      for (let index = 0; index < n; index += 1) {
        const a = (index / n) * Math.PI * 2 + random(-0.05, 0.05);
        const v = random(260, 520);
        add({ layer, shape: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 160, drag: 1.4, size: random(4, 7),
          color: Math.random() < 0.7 ? base : pick(colors), life: random(1.1, 1.7) });
      }
      for (let index = 0; index < n / 6; index += 1) {
        const a = random(0, 6.28);
        const v = random(100, 300);
        add({ layer, shape: 'star', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 120, drag: 1.2, size: random(7, 12), color: '#ffe680',
          life: random(1, 1.6), twinkle: true });
      }
    },
    starBurst(x, y, count, colors = GOLDS, layer = 'front', speed = [300, 700]) {
      for (let index = 0; index < scaled(count); index += 1) {
        const a = random(0, 6.28);
        const v = random(speed[0], speed[1]);
        add({ layer, shape: 'star', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120, g: 500, drag: 1.6, size: random(12, 22),
          color: pick(colors), life: random(0.7, 1.2) });
      }
    },
    sparkleAround(cx, cy, rx, ry, count, colors = GOLDS, layer = 'back') {
      for (let index = 0; index < scaled(count); index += 1) {
        const a = random(0, 6.28);
        const r = random(0.75, 1.1);
        add({ layer, shape: 'star', x: cx + Math.cos(a) * rx * r, y: cy + Math.sin(a) * ry * r, vx: random(-10, 10), vy: random(-60, -20),
          size: random(8, 16), color: pick(colors), life: random(1.2, 2.2), twinkle: true, delay: random(0, 0.6) });
      }
    },
    converge(tx, ty, count, layer = 'front') {
      for (let index = 0; index < scaled(count); index += 1) {
        const a = random(0, 6.28);
        const r = random(260, 520);
        add({ layer, shape: 'star', x: tx + Math.cos(a) * r, y: ty + Math.sin(a) * r, tx, ty, size: random(6, 11), color: pick(GOLDS),
          life: random(0.42, 0.55), twinkle: true, delay: random(0, 0.12) });
      }
    },
    mute(value) {
      muted = value;
    },
    dispose() {
      muted = true;
      gsap.ticker.remove(tick);
      list.length = 0;
      clearLayers();
    },
  };
}

// ---- SVG:メダル・王冠(絵文字は 使わない) ----

const INK = '#173A2E';
const HEART = 'M100 152 C62 126 46 106 50 84 C54 62 82 56 100 80 C118 56 146 62 150 84 C154 106 138 126 100 152Z';
const BOLT = 'M112 44 L80 104 L99 104 L86 160 L126 92 L106 92 L120 44Z';

function starD(cx: number, cy: number, outer: number, inner: number, points = 5) {
  let d = '';
  for (let index = 0; index < points * 2; index += 1) {
    const angle = (Math.PI / points) * index - Math.PI / 2;
    const radius = index % 2 ? inner : outer;
    d += `${index ? 'L' : 'M'}${(cx + Math.cos(angle) * radius).toFixed(1)} ${(cy + Math.sin(angle) * radius).toFixed(1)}`;
  }
  return `${d}Z`;
}

function GoldStops() {
  return (
    <>
      <stop offset="0" stopColor="#fff6c2" />
      <stop offset=".28" stopColor="#ffd65a" />
      <stop offset=".55" stopColor="#e0921c" />
      <stop offset=".78" stopColor="#ffe680" />
      <stop offset="1" stopColor="#b0640e" />
    </>
  );
}

/** メダルの まんなかの絵(称号ごと) */
function MedalIcon({ icon, gold }: { icon: TitleDef['icon']; gold: string }) {
  const stroke = { stroke: INK, strokeLinejoin: 'round' as const };
  switch (icon) {
    case 'crown':
      return (
        <>
          <path d="M56 130 L48 76 L74 100 L100 62 L126 100 L152 76 L144 130Z" fill={gold} {...stroke} strokeWidth={5} />
          <rect x="52" y="124" width="96" height="18" rx="5" fill={gold} stroke={INK} strokeWidth={5} />
          <circle cx="48" cy="74" r="7" fill="#fff" stroke={INK} strokeWidth={3} />
          <circle cx="100" cy="59" r="8" fill="#fff" stroke={INK} strokeWidth={3} />
          <circle cx="152" cy="74" r="7" fill="#fff" stroke={INK} strokeWidth={3} />
          <path d="M100 92 L110 106 L100 120 L90 106Z" fill="#e8304a" {...stroke} strokeWidth={3} />
          <circle cx="100" cy="133" r="5" fill="#e8304a" stroke={INK} strokeWidth={2} />
          <circle cx="76" cy="133" r="4" fill="#3aa0ff" stroke={INK} strokeWidth={2} />
          <circle cx="124" cy="133" r="4" fill="#4cd06a" stroke={INK} strokeWidth={2} />
        </>
      );
    case 'rendan':
      return (
        <>
          <path d="M100 36 C112 56 134 64 132 92 C142 88 144 78 143 70 C160 94 162 126 138 138 L62 138 C38 126 40 94 57 70 C56 78 58 88 68 92 C66 64 88 56 100 36Z" fill="#ff6a1e" {...stroke} strokeWidth={4} />
          <path d="M100 64 C108 78 122 86 120 104 C118 118 82 118 80 104 C78 88 92 78 100 64Z" fill="#ffd23f" />
          <path d="M56 120 L56 136 A44 15 0 0 0 144 136 L144 120Z" fill="#a8141c" {...stroke} strokeWidth={4} />
          <ellipse cx="100" cy="120" rx="44" ry="15" fill="#ff3b3b" stroke={INK} strokeWidth={4} />
          <ellipse cx="86" cy="116" rx="16" ry="5" fill="#fff" opacity=".65" />
        </>
      );
    case 'finisher':
      return (
        <>
          <path d={starD(100, 104, 54, 23)} fill="#fff4c0" {...stroke} strokeWidth={4} />
          <path d={BOLT} fill="#ffb02e" {...stroke} strokeWidth={4} />
          <path d="M108 52 L88 96" stroke="#fff" strokeWidth={4} strokeLinecap="round" opacity=".7" />
        </>
      );
    case 'merge':
      return (
        <>
          <g transform="rotate(-14 82 94)">
            <rect x="56" y="58" width="52" height="70" rx="8" fill="#fff8e6" stroke={INK} strokeWidth={4} />
            <rect x="63" y="66" width="38" height="30" rx="4" fill="#6cc04a" />
            <rect x="63" y="102" width="38" height="6" rx="3" fill="#cfd8c0" />
          </g>
          <g transform="rotate(12 118 92)">
            <rect x="92" y="56" width="52" height="70" rx="8" fill="#fff8e6" stroke={INK} strokeWidth={4} />
            <rect x="99" y="64" width="38" height="30" rx="4" fill="#f7a8c4" />
            <rect x="99" y="100" width="38" height="6" rx="3" fill="#cfd8c0" />
          </g>
          <path d={starD(70, 146, 14, 6)} fill={gold} {...stroke} strokeWidth={3} />
          <path d={starD(100, 152, 16, 7)} fill={gold} {...stroke} strokeWidth={3} />
          <path d={starD(130, 146, 14, 6)} fill={gold} {...stroke} strokeWidth={3} />
        </>
      );
    case 'comeback':
      return (
        <>
          <path d={HEART} fill="#ff3b5c" {...stroke} strokeWidth={5} />
          <ellipse cx="76" cy="82" rx="12" ry="7" fill="#fff" opacity=".6" transform="rotate(-30 76 82)" />
          <path d={BOLT} fill="#ffe14a" {...stroke} strokeWidth={4} transform="translate(9 3) scale(.95)" />
        </>
      );
    case 'tough':
      return (
        <>
          <path d="M100 40 L148 58 C148 110 132 136 100 158 C68 136 52 110 52 58Z" fill="#2f7fd8" {...stroke} strokeWidth={5} />
          <path d="M100 52 L136 66 C136 106 124 126 100 144 C76 126 64 106 64 66Z" fill="#7cc0ff" opacity=".55" />
          <path d={starD(100, 98, 30, 13)} fill={gold} {...stroke} strokeWidth={4} />
        </>
      );
    case 'buddy':
    default:
      return (
        <>
          <path d={HEART} fill="#ff6fae" {...stroke} strokeWidth={5} transform="translate(-6 6)" />
          <ellipse cx="70" cy="88" rx="12" ry="7" fill="#fff" opacity=".6" transform="rotate(-30 70 88)" />
          <path d={starD(136, 66, 22, 9)} fill={gold} {...stroke} strokeWidth={4} />
          <path d={starD(60, 140, 9, 4)} fill="#fff" {...stroke} strokeWidth={2.5} />
        </>
      );
  }
}

const BEADS = Array.from({ length: 28 }, (_, index) => {
  const angle = (index / 28) * Math.PI * 2;
  return { cx: (100 + Math.cos(angle) * 85).toFixed(1), cy: (100 + Math.sin(angle) * 85).toFixed(1) };
});

/** 称号の メダル(金の台・面と リボンの色・まんなかの絵)。照りの帯 .cr-gloss-band を 動かして 光らせる */
export function Medal({ title, className = '' }: { title: TitleDef; className?: string }) {
  const id = useId().replace(/:/g, '');
  const url = (name: string) => `url(#${id}${name})`;
  return (
    <svg className={className} viewBox="0 0 200 250" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}gold`} x1="0" y1="0" x2="1" y2="1"><GoldStops /></linearGradient>
        <linearGradient id={`${id}gold2`} x1="1" y1="1" x2="0" y2="0"><GoldStops /></linearGradient>
        <radialGradient id={`${id}face`} cx=".38" cy=".3" r=".85">
          <stop offset="0" stopColor={title.face[0]} />
          <stop offset=".55" stopColor={title.face[1]} />
          <stop offset="1" stopColor={title.face[2]} />
        </radialGradient>
        <linearGradient id={`${id}rib`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={title.ribbon[0]} />
          <stop offset="1" stopColor={title.ribbon[1]} />
        </linearGradient>
        <linearGradient id={`${id}shine`} x1="0" x2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset=".5" stopColor="#fff" stopOpacity=".9" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <clipPath id={`${id}clip`}><circle cx="100" cy="100" r="93" /></clipPath>
      </defs>
      <g stroke={INK} strokeWidth={5} strokeLinejoin="round">
        <path d="M68 150 L44 242 L64 230 L80 248 L100 166Z" fill={url('rib')} />
        <path d="M132 150 L156 242 L136 230 L120 248 L100 166Z" fill={url('rib')} />
      </g>
      <path d="M74 160 L58 226 M126 160 L142 226" stroke="#fff" strokeWidth={5} opacity=".35" />
      <circle cx="100" cy="100" r="94" fill={url('gold')} stroke={INK} strokeWidth={6} />
      {BEADS.map((bead, index) => <circle key={index} cx={bead.cx} cy={bead.cy} r="4.2" fill="#fff3b0" stroke="#a8600e" strokeWidth={1.2} />)}
      <circle cx="100" cy="100" r="76" fill={url('gold2')} stroke="#8a520f" strokeWidth={2} />
      <circle cx="100" cy="100" r="68" fill={url('face')} stroke={INK} strokeWidth={4} />
      <circle cx="100" cy="100" r="61" fill="none" stroke="#fff" strokeWidth={2} strokeDasharray="2 7" opacity=".5" />
      <MedalIcon icon={title.icon} gold={url('gold')} />
      <ellipse cx="74" cy="52" rx="36" ry="14" fill="#fff" opacity=".35" transform="rotate(-28 74 52)" />
      <g clipPath={url('clip')}>
        <g transform="rotate(22 100 100)">
          <rect className="cr-gloss-band" x="-120" y="-40" width="56" height="290" fill={url('shine')} />
        </g>
      </g>
    </svg>
  );
}

/** 王冠(ボスを たおした 自分のモンスターに のる) */
export function Crown() {
  const id = useId().replace(/:/g, '');
  const url = (name: string) => `url(#${id}${name})`;
  const pearls = [58, 123, 177, 242];
  return (
    <svg viewBox="0 0 300 200" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}c`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff6c2" />
          <stop offset=".3" stopColor="#ffd65a" />
          <stop offset=".62" stopColor="#e0921c" />
          <stop offset=".82" stopColor="#ffe680" />
          <stop offset="1" stopColor="#b0640e" />
        </linearGradient>
        <linearGradient id={`${id}b`} x1="0" y1="0" x2="1" y2="1"><GoldStops /></linearGradient>
        <radialGradient id={`${id}r`} cx=".35" cy=".3">
          <stop offset="0" stopColor="#ffb3be" />
          <stop offset=".5" stopColor="#e8304a" />
          <stop offset="1" stopColor="#7a0a1c" />
        </radialGradient>
        <radialGradient id={`${id}p`} cx=".35" cy=".3">
          <stop offset="0" stopColor="#fff" />
          <stop offset="1" stopColor="#e8dcc0" />
        </radialGradient>
        <linearGradient id={`${id}s`} x1="0" x2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset=".5" stopColor="#fff" stopOpacity=".95" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <clipPath id={`${id}k`}>
          <path d="M40 160 L24 58 L88 110 L150 26 L212 110 L276 58 L260 160Z" />
          <rect x="32" y="146" width="236" height="38" rx="10" />
        </clipPath>
      </defs>
      <path d="M40 160 L24 58 L88 110 L150 26 L212 110 L276 58 L260 160Z" fill={url('c')} stroke={INK} strokeWidth={8} strokeLinejoin="round" />
      <path d="M46 148 L36 80 L88 124 L150 48" fill="none" stroke="#fff" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" opacity=".55" />
      <path d="M150 90 L168 116 L150 142 L132 116Z" fill={url('r')} stroke={INK} strokeWidth={5} strokeLinejoin="round" />
      <circle cx="92" cy="134" r="9" fill="#3aa0ff" stroke={INK} strokeWidth={4} />
      <circle cx="208" cy="134" r="9" fill="#4cd06a" stroke={INK} strokeWidth={4} />
      <rect x="32" y="146" width="236" height="38" rx="10" fill={url('b')} stroke={INK} strokeWidth={8} />
      <circle cx="150" cy="165" r="12" fill={url('r')} stroke={INK} strokeWidth={4} />
      <circle cx="96" cy="165" r="8" fill="#3aa0ff" stroke={INK} strokeWidth={3.5} />
      <circle cx="204" cy="165" r="8" fill="#4cd06a" stroke={INK} strokeWidth={3.5} />
      {pearls.map((cx) => <circle key={cx} cx={cx} cy="165" r="5" fill={url('p')} stroke={INK} strokeWidth={2.5} />)}
      <circle cx="24" cy="58" r="13" fill={url('p')} stroke={INK} strokeWidth={6} />
      <circle cx="150" cy="24" r="15" fill={url('p')} stroke={INK} strokeWidth={6} />
      <circle cx="276" cy="58" r="13" fill={url('p')} stroke={INK} strokeWidth={6} />
      <g clipPath={url('k')}>
        <g transform="rotate(20 150 100)">
          <rect className="cr-gloss-band" x="-160" y="-60" width="60" height="320" fill={url('s')} />
        </g>
      </g>
    </svg>
  );
}
