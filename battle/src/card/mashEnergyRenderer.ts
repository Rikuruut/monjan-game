// 連打勝負「エネルギー対決」の描き手(2026年12月13日。MashDuel.tsx が使う)。
// 1枚の canvas に、自分と相手の ビーム・流れる粒・ぶつかる所の 光の玉・衝撃波 を 毎フレーム描く。
// - React は 描き直さない(MashDuelEnergy の requestAnimationFrame から render() を呼ぶだけ)
// - 粒の絵は はじめに タイプごとに 小さな canvas へ 1回だけ描いておき(光のぼかしも込み)、毎フレームは drawImage だけ
// - 粒は 決まった数の入れもの(プール)を使い回す。上限を こえたら 新しく 出さない
// - 勝ち負けの計算には 何も関わらない(見た目だけ)
import type { AttributeTheme } from '../attributes';

export type EnergyIntensity = 'low' | 'normal' | 'high';
export type EnergySide = 'player' | 'cpu';
type RGB = readonly [number, number, number];

const rgba = (c: RGB, a: number) => `rgba(${c[0]},${c[1]},${c[2]},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const WHITE: RGB = [255, 255, 255];
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

// タイプの色(本編の cb-type-* と CardAura の色に そろえた)。main = 本体・outer = 外の光・hot = 芯に近い明るい色
const PALETTE: Record<AttributeTheme, { main: RGB; outer: RGB; hot: RGB }> = {
  fire: { main: [255, 106, 0], outer: [255, 64, 16], hot: [255, 214, 120] },
  water: { main: [26, 143, 232], outer: [60, 196, 255], hot: [196, 240, 255] },
  nature: { main: [92, 194, 58], outer: [161, 239, 102], hot: [226, 255, 176] },
  light: { main: [255, 210, 63], outer: [255, 242, 163], hot: [255, 252, 226] },
  thunder: { main: [238, 242, 58], outer: [255, 239, 70], hot: [255, 255, 236] },
  dark: { main: [123, 79, 216], outer: [203, 153, 255], hot: [236, 214, 255] },
  wind: { main: [122, 217, 184], outer: [112, 255, 207], hot: [224, 255, 244] },
  earth: { main: [176, 132, 79], outer: [233, 174, 117], hot: [255, 228, 180] },
  neutral: { main: [239, 219, 255], outer: [255, 190, 120], hot: [255, 255, 255] },
};
// 自分・相手の ふちの色(本編の --leaf / --petal)。同じタイプ どうしでも 境目が分かるように ビームの へりに 細く引く
const SIDE_RIM: Record<EnergySide, RGB> = { player: [108, 192, 74], cpu: [247, 168, 196] };

// ---------- 粒の絵(はじめに1回だけ描く) ----------
function sprite(size: number, draw: (g: CanvasRenderingContext2D, s: number) => void): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d');
  if (g) draw(g, size);
  return canvas;
}
function glowSprite(c: RGB, core: RGB = WHITE): HTMLCanvasElement {
  return sprite(128, (g, s) => {
    const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    r.addColorStop(0, rgba(core, 1));
    r.addColorStop(0.18, rgba(mix(core, c, 0.4), 0.9));
    r.addColorStop(0.45, rgba(c, 0.38));
    r.addColorStop(1, rgba(c, 0));
    g.fillStyle = r;
    g.fillRect(0, 0, s, s);
  });
}
function dotSprite(c: RGB): HTMLCanvasElement {
  return sprite(32, (g, s) => {
    const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.3, rgba(c, 0.95));
    r.addColorStop(1, rgba(c, 0));
    g.fillStyle = r;
    g.fillRect(0, 0, s, s);
  });
}
// 横長の すじ(火花・風の流線)。右向きに描いて、回して使う
function streakSprite(c: RGB): HTMLCanvasElement {
  return sprite(64, (g, s) => {
    const l = g.createLinearGradient(0, 0, s, 0);
    l.addColorStop(0, rgba(c, 0));
    l.addColorStop(0.7, rgba(c, 0.9));
    l.addColorStop(1, 'rgba(255,255,255,1)');
    g.fillStyle = l;
    g.beginPath();
    g.ellipse(s / 2, s / 2, s / 2, s / 14, 0, 0, Math.PI * 2);
    g.fill();
  });
}
function shapeSprite(fill: string, path: (g: CanvasRenderingContext2D, s: number) => void, glow: string, stroke?: string): HTMLCanvasElement {
  return sprite(64, (g, s) => {
    g.shadowColor = glow;
    g.shadowBlur = 10;
    g.fillStyle = fill;
    g.beginPath();
    path(g, s);
    g.fill();
    if (stroke) {
      g.shadowBlur = 0;
      g.strokeStyle = stroke;
      g.lineWidth = 2;
      g.stroke();
    }
  });
}
const flamePath = (g: CanvasRenderingContext2D, s: number) => {
  // 右へ のびる 炎の しずく(先が細い)
  g.moveTo(s * 0.92, s * 0.5);
  g.bezierCurveTo(s * 0.6, s * 0.3, s * 0.35, s * 0.22, s * 0.2, s * 0.38);
  g.bezierCurveTo(s * 0.08, s * 0.5, s * 0.14, s * 0.66, s * 0.26, s * 0.7);
  g.bezierCurveTo(s * 0.42, s * 0.76, s * 0.62, s * 0.68, s * 0.92, s * 0.5);
};
const leafPath = (g: CanvasRenderingContext2D, s: number) => {
  g.moveTo(s * 0.1, s * 0.5);
  g.quadraticCurveTo(s * 0.5, s * 0.12, s * 0.9, s * 0.5);
  g.quadraticCurveTo(s * 0.5, s * 0.88, s * 0.1, s * 0.5);
};
const starPath = (points: number, inner: number) => (g: CanvasRenderingContext2D, s: number) => {
  for (let i = 0; i < points * 2; i++) {
    const r = (i % 2 ? inner : 0.46) * s;
    const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
    const x = s / 2 + Math.cos(a) * r;
    const y = s / 2 + Math.sin(a) * r;
    if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.closePath();
};
const boltPath = (g: CanvasRenderingContext2D, s: number) => {
  g.moveTo(s * 0.62, s * 0.06);
  g.lineTo(s * 0.22, s * 0.56);
  g.lineTo(s * 0.46, s * 0.56);
  g.lineTo(s * 0.34, s * 0.94);
  g.lineTo(s * 0.8, s * 0.4);
  g.lineTo(s * 0.55, s * 0.4);
  g.closePath();
};
const rockPath = (g: CanvasRenderingContext2D, s: number) => {
  const pts = [[0.2, 0.3], [0.5, 0.14], [0.8, 0.28], [0.86, 0.62], [0.58, 0.86], [0.24, 0.74], [0.12, 0.5]];
  pts.forEach(([x, y], i) => (i ? g.lineTo(x * s, y * s) : g.moveTo(x * s, y * s)));
  g.closePath();
};

/** 粒の種類。speed は 流れの速さの倍率・drift は 流れと直角の ゆれ・gravity は 下への力(px/秒²) */
interface ParticleKind {
  img: HTMLCanvasElement;
  size: readonly [number, number];
  life: readonly [number, number];
  speed: number;
  spread: number;
  drift: number;
  gravity: number;
  spin: number;
  grow: number;
  stretch: number;
  rise: number;
  alpha: number;
  over?: boolean; // 重ねず ふつうに描く(けむり・葉・岩:光らせない)
  weight: number;
}

// 共有するのは描き終えた絵と固定の設定だけ。粒の位置・経過時間は勝負ごとに初期化する。
const sprites = new Map<AttributeTheme, ParticleKind[]>();
export function prepareMashSprites(theme: AttributeTheme): ParticleKind[] {
  let kinds = sprites.get(theme);
  if (!kinds) {
    kinds = kindsFor(theme);
    sprites.set(theme, kinds);
  }
  return kinds;
}

function kindsFor(theme: AttributeTheme): ParticleKind[] {
  const p = PALETTE[theme];
  const base = { spread: 0.4, drift: 0, gravity: 0, spin: 0, grow: 0, stretch: 1, rise: 0, alpha: 1, weight: 1 };
  switch (theme) {
    case 'fire':
      return [
        { ...base, img: shapeSprite(rgba(p.main, 1), flamePath, rgba([255, 40, 0], 1)), size: [26, 46], life: [0.28, 0.5], speed: 1, rise: -70, grow: -0.6, weight: 3 },
        { ...base, img: dotSprite([255, 170, 40]), size: [7, 12], life: [0.5, 0.9], speed: 0.6, spread: 0.6, rise: -160, drift: 60, weight: 2 },
      ];
    case 'water':
      return [
        { ...base, img: sprite(64, (g, s) => { g.strokeStyle = 'rgba(210,245,255,.95)'; g.lineWidth = 4; g.shadowColor = rgba(p.outer, 1); g.shadowBlur = 8; g.beginPath(); g.arc(s / 2, s / 2, s * 0.32, 0, Math.PI * 2); g.stroke(); g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.arc(s * 0.4, s * 0.38, s * 0.07, 0, Math.PI * 2); g.fill(); }), size: [12, 26], life: [0.5, 0.9], speed: 0.65, drift: 50, weight: 2 },
        { ...base, img: shapeSprite(rgba(p.outer, 1), flamePath, rgba(p.main, 1)), size: [12, 20], life: [0.35, 0.6], speed: 1.25, spread: 0.7, gravity: 380, rise: -150, weight: 2 },
        { ...base, img: dotSprite(p.hot), size: [6, 10], life: [0.3, 0.5], speed: 1.1, weight: 1 },
      ];
    case 'nature':
      return [
        { ...base, img: shapeSprite(rgba([120, 210, 70], 1), leafPath, rgba([180, 255, 120], 1), 'rgba(40,110,30,.9)'), size: [18, 30], life: [0.5, 0.9], speed: 0.8, drift: 80, spin: 6, over: true, weight: 3 },
        { ...base, img: dotSprite(p.outer), size: [8, 14], life: [0.4, 0.7], speed: 1, weight: 2 },
      ];
    case 'thunder':
      return [
        { ...base, img: shapeSprite('rgba(255,255,220,1)', boltPath, rgba([255, 240, 60], 1)), size: [22, 38], life: [0.1, 0.2], speed: 1.7, spread: 0.6, spin: 0, weight: 2 },
        { ...base, img: streakSprite([255, 245, 120]), size: [26, 44], life: [0.12, 0.22], speed: 2, stretch: 2.2, weight: 2 },
        { ...base, img: dotSprite([255, 255, 160]), size: [6, 10], life: [0.2, 0.35], speed: 1.3, spread: 0.7, weight: 1 },
      ];
    case 'light':
      return [
        { ...base, img: shapeSprite('rgba(255,255,240,1)', starPath(4, 0.12), rgba([255, 220, 90], 1)), size: [16, 32], life: [0.4, 0.8], speed: 0.8, spin: 2, weight: 3 },
        { ...base, img: streakSprite([255, 236, 150]), size: [30, 50], life: [0.2, 0.35], speed: 1.8, stretch: 2, weight: 2 },
      ];
    case 'dark':
      return [
        { ...base, img: sprite(64, (g, s) => { const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); r.addColorStop(0, 'rgba(60,20,100,.85)'); r.addColorStop(0.5, 'rgba(40,10,70,.5)'); r.addColorStop(1, 'rgba(20,0,40,0)'); g.fillStyle = r; g.fillRect(0, 0, s, s); }), size: [44, 76], life: [0.6, 1], speed: 0.45, drift: 40, grow: 1.4, alpha: 0.75, over: true, weight: 3 },
        { ...base, img: dotSprite([214, 160, 255]), size: [7, 12], life: [0.4, 0.7], speed: 1.1, drift: 70, weight: 2 },
      ];
    case 'wind':
      return [
        { ...base, img: streakSprite([200, 255, 236]), size: [44, 80], life: [0.22, 0.38], speed: 2.1, stretch: 2.6, spread: 0.7, weight: 3 },
        { ...base, img: dotSprite(p.outer), size: [7, 12], life: [0.35, 0.55], speed: 1.4, drift: 120, weight: 2 },
      ];
    case 'earth':
      return [
        { ...base, img: shapeSprite('rgb(150,104,60)', rockPath, 'rgba(255,190,110,.9)', 'rgba(255,230,190,.8)'), size: [12, 24], life: [0.45, 0.75], speed: 0.9, spread: 0.6, gravity: 520, rise: -170, spin: 7, over: true, weight: 3 },
        { ...base, img: sprite(64, (g, s) => { const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); r.addColorStop(0, 'rgba(230,180,120,.6)'); r.addColorStop(1, 'rgba(200,150,90,0)'); g.fillStyle = r; g.fillRect(0, 0, s, s); }), size: [30, 54], life: [0.5, 0.8], speed: 0.4, grow: 1, alpha: 0.6, over: true, weight: 2 },
      ];
    case 'neutral':
    default:
      return [0, 60, 120, 180, 240, 300].map((hue): ParticleKind => {
        const c: RGB = hslToRgb(hue, 1, 0.72);
        return { ...base, img: shapeSprite(rgba(c, 1), starPath(5, 0.2), rgba(c, 1)), size: [14, 26], life: [0.4, 0.75], speed: 0.9, spin: 2.5, weight: 1 };
      }).concat([{ ...base, img: dotSprite([255, 255, 255]), size: [7, 12], life: [0.3, 0.5], speed: 1.2, weight: 2 }]);
  }
}
function hslToRgb(h: number, s: number, l: number): RGB {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}

interface Particle {
  on: boolean;
  side: EnergySide | 'clash';
  kind: ParticleKind;
  x: number; y: number; vx: number; vy: number;
  age: number; life: number; size: number; rot: number; vr: number; phase: number;
}
interface Pulse { side: EnergySide; age: number; strong: number }
interface Ring { x: number; age: number; life: number; radius: number; color: RGB; width: number }
type Bolt = Array<[number, number]>;

const INTENSITY: Record<EnergyIntensity, { particles: number; cap: number; glow: number; width: number }> = {
  low: { particles: 0.45, cap: 110, glow: 0.75, width: 0.85 },
  normal: { particles: 1, cap: 220, glow: 1, width: 1 },
  high: { particles: 1.7, cap: 340, glow: 1.2, width: 1.15 },
};

export interface EnergyFrame {
  /** つなひきの位置(0〜100。本編の ropePosition + ばね のまま) */
  pos: number;
  /** なめらかにした 勢い(0〜1) */
  heatP: number;
  heatC: number;
  /** 接戦の強さ(0〜1) */
  clash: number;
  /** 押し返した瞬間の もり上がり(0〜1。すぐ 減る) */
  boostP: number;
  boostC: number;
  /** 終わったあと ビームを 消していく(1 → 0) */
  fade: number;
}

export interface EnergyLayout {
  width: number;
  height: number;
  /** 自分の ビームの 出どころ(自分の絵の 右はし)と 相手の 出どころ(相手の絵の 左はし) */
  xL: number;
  xR: number;
  y: number;
}

export class EnergyRenderer {
  private g: CanvasRenderingContext2D;
  private kinds: Record<EnergySide, ParticleKind[]>;
  private glow: Record<EnergySide, HTMLCanvasElement>;
  private spark: HTMLCanvasElement[];
  private white: HTMLCanvasElement;
  private pool: Particle[] = [];
  private pulses: Pulse[] = [];
  private rings: Ring[] = [];
  private bolts: { side: EnergySide; pts: Bolt }[] = [];
  private arcs: Bolt[] = [];
  private boltAge = 1;
  private arcAge = 1;
  private spawnDebt: Record<EnergySide | 'clash', number> = { player: 0, cpu: 0, clash: 0 };
  private t = 0;
  private lastXc = 0;
  private settings: (typeof INTENSITY)[EnergyIntensity];
  private pal: Record<EnergySide, { main: RGB; outer: RGB; hot: RGB }>;

  constructor(
    private canvas: HTMLCanvasElement,
    private layout: EnergyLayout,
    private themes: Record<EnergySide, AttributeTheme>,
    intensity: EnergyIntensity,
    private reduce: boolean,
  ) {
    const g = canvas.getContext('2d');
    if (!g) throw new Error('canvas 2d が使えません');
    this.g = g;
    canvas.width = layout.width;
    canvas.height = layout.height;
    this.settings = INTENSITY[intensity];
    // 同じタイプ どうしは 相手の色を 少し ピンク寄りに(境目と どちらの力かが 分かるように)
    const same = themes.player === themes.cpu;
    const tint = (c: RGB): RGB => (same ? mix(c, SIDE_RIM.cpu, 0.32) : c);
    const cp = PALETTE[themes.cpu];
    this.pal = { player: PALETTE[themes.player], cpu: { main: tint(cp.main), outer: tint(cp.outer), hot: tint(cp.hot) } };
    this.kinds = { player: prepareMashSprites(themes.player), cpu: prepareMashSprites(themes.cpu) };
    this.glow = { player: glowSprite(this.pal.player.outer), cpu: glowSprite(this.pal.cpu.outer) };
    this.spark = [streakSprite(this.pal.player.hot), streakSprite(this.pal.cpu.hot), streakSprite([255, 250, 220])];
    this.white = glowSprite([255, 240, 200]);
    for (let i = 0; i < this.settings.cap; i++) this.pool.push({ on: false } as Particle);
    this.lastXc = (layout.xL + layout.xR) / 2;
  }

  /** 押した(CPU も):ビームの 根元から ぶつかる所へ 光の波が走る */
  pulse(side: EnergySide, strong = 1) {
    if (this.pulses.length > 12) this.pulses.shift();
    this.pulses.push({ side, age: 0, strong });
  }

  /** 衝撃波の輪(ぶつかる所から) */
  shockwave(strength: number, color: RGB = [255, 244, 210]) {
    if (this.rings.length > 8) this.rings.shift();
    this.rings.push({ x: this.lastXc, age: 0, life: 0.45 + strength * 0.25, radius: 90 + strength * 190, color, width: 6 + strength * 8 });
  }

  /** 火花を まとめて出す。dir は 飛ぶ向き(1 = 右 = 相手へ・-1 = 左・0 = ぜんぶの向き) */
  burst(count: number, dir: -1 | 0 | 1, speed = 1) {
    const n = Math.round(count * Math.min(1.3, this.settings.particles));
    for (let i = 0; i < n; i++) {
      const angle = dir === 0
        ? Math.random() * Math.PI * 2
        : (dir > 0 ? 0 : Math.PI) + (Math.random() - 0.5) * 1.8;
      this.spawnSpark(this.lastXc, this.layout.y, angle, (380 + Math.random() * 700) * speed);
    }
  }

  palette(side: EnergySide) {
    return this.pal[side];
  }

  render(f: EnergyFrame, dt: number) {
    const { g, layout } = this;
    this.t += dt;
    const t = this.t;
    const shake = this.reduce ? 0 : 1;
    // ぶつかる所(接戦は こまかく ふるえる)
    const jitter = shake * f.clash * 5;
    const xc = layout.xL + ((layout.xR - layout.xL) * f.pos) / 100 + (Math.random() - 0.5) * jitter;
    const yc = layout.y + (Math.random() - 0.5) * jitter * 0.7;
    this.lastXc = xc;

    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, layout.width, layout.height);

    // 稲妻の形は 0.06秒ごとに 作り直す(形が変わるだけで、明るさは 点滅させない)
    this.boltAge += dt;
    if (this.boltAge > 0.06) {
      this.boltAge = 0;
      this.bolts = [];
      for (const side of ['player', 'cpu'] as const) {
        if (this.themes[side] !== 'thunder') continue;
        const x0 = side === 'player' ? layout.xL : layout.xR;
        const w = this.beamWidth(side, f);
        for (let k = 0; k < 2; k++) this.bolts.push({ side, pts: jagged(x0, layout.y, xc, yc, 26, w * 0.55) });
      }
    }

    this.drawBeam('player', layout.xL, xc, yc, f, t);
    this.drawBeam('cpu', layout.xR, xc, yc, f, t);
    this.updateParticles(f, xc, dt);
    this.drawPulses(xc, yc, f, dt);
    this.drawEmitter('player', layout.xL, f, t);
    this.drawEmitter('cpu', layout.xR, f, t);
    this.drawCore(xc, yc, f, t, dt);
  }

  private beamWidth(side: EnergySide, f: EnergyFrame) {
    const heat = side === 'player' ? f.heatP : f.heatC;
    const boost = side === 'player' ? f.boostP : f.boostC;
    // レベル0 = 細い(18px)〜 レベル3 = 太い(70px)。押した瞬間・押し返した瞬間は もう一段
    return (18 + 52 * heat + 26 * boost) * this.settings.width * f.fade;
  }

  private drawBeam(side: EnergySide, x0: number, xc: number, yc: number, f: EnergyFrame, t: number) {
    const { g } = this;
    const theme = this.themes[side];
    const pal = this.pal[side];
    const heat = side === 'player' ? f.heatP : f.heatC;
    const len = Math.abs(xc - x0);
    if (len < 4 || f.fade <= 0.01) return;
    const dir = Math.sign(xc - x0) || 1;
    const breathe = 1 + (this.reduce ? 0 : 0.07 * Math.sin(t * 9 + (side === 'cpu' ? 1.7 : 0)));
    const W = this.beamWidth(side, f) * breathe;
    const glow = this.settings.glow;
    // うねり:タイプで 強さを変える(火・闇・水は 大きく、雷・光は ほぼ まっすぐ)
    const wave = this.reduce ? 0 : ({ fire: 0.32, water: 0.26, dark: 0.3, nature: 0.2, wind: 0.18, earth: 0.12, neutral: 0.16, light: 0.06, thunder: 0.05 } as const)[theme];
    const step = 16;
    const n = Math.max(2, Math.ceil(len / step));
    const path = new Path2D();
    for (let i = 0; i <= n; i++) {
      const s = (i / n) * len;
      // 根元と ぶつかる所では うねりを 0 に(きれいに つながるように)
      const env = Math.min(1, s / 80) * Math.min(1, (len - s) / 60);
      const y = layoutLerp(this.layout.y, yc, s / len) + Math.sin(s * 0.03 - t * 11) * W * wave * env;
      const x = x0 + dir * s;
      if (i === 0) path.moveTo(x, y); else path.lineTo(x, y);
    }
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.setLineDash([]);

    // 外の オーラ(2重)
    g.globalCompositeOperation = 'lighter';
    g.strokeStyle = rgba(pal.outer, (0.08 + 0.12 * heat) * glow);
    g.lineWidth = W * 2.6;
    g.stroke(path);
    g.strokeStyle = rgba(pal.outer, (0.18 + 0.2 * heat) * glow);
    g.lineWidth = W * 1.6;
    g.stroke(path);

    // 本体(闇は 暗い色を ふつうに重ねて「くらい力」に)
    if (theme === 'dark') {
      g.globalCompositeOperation = 'source-over';
      g.strokeStyle = 'rgba(46,14,86,.9)';
      g.lineWidth = W;
      g.stroke(path);
      g.globalCompositeOperation = 'lighter';
      g.strokeStyle = rgba(pal.main, 0.45);
      g.lineWidth = W * 0.7;
      g.stroke(path);
    } else if (theme === 'neutral') {
      const grad = g.createLinearGradient(x0, 0, xc, 0);
      for (let k = 0; k <= 6; k++) grad.addColorStop(k / 6, `hsla(${(k * 60 + t * 220 * dir) % 360},100%,70%,0.8)`);
      g.strokeStyle = grad;
      g.lineWidth = W;
      g.stroke(path);
    } else {
      g.strokeStyle = rgba(pal.main, theme === 'earth' ? 0.95 : 0.8);
      g.lineWidth = W;
      if (theme === 'earth') g.globalCompositeOperation = 'source-over';
      g.stroke(path);
      g.globalCompositeOperation = 'lighter';
    }

    // 火:外側に もう1本 うねる炎
    if (theme === 'fire' && !this.reduce) {
      const tongue = new Path2D();
      for (let i = 0; i <= n; i++) {
        const s = (i / n) * len;
        const env = Math.min(1, s / 80) * Math.min(1, (len - s) / 60);
        const y = layoutLerp(this.layout.y, yc, s / len) + Math.sin(s * 0.05 + t * 14) * W * 0.45 * env;
        if (i === 0) tongue.moveTo(x0 + dir * s, y); else tongue.lineTo(x0 + dir * s, y);
      }
      g.strokeStyle = rgba([255, 60, 0], 0.5);
      g.lineWidth = W * 0.6;
      g.stroke(tongue);
    }

    // 流れる 光の すじ(破線を 根元 → ぶつかる所へ 流す。速さは 勢いで)
    g.setLineDash([24 + 30 * heat, 40]);
    g.lineDashOffset = -t * (260 + 900 * heat);
    g.strokeStyle = rgba(pal.hot, 0.35 + 0.35 * heat);
    g.lineWidth = W * 0.5;
    g.stroke(path);
    g.setLineDash([]);

    // 水・風・草:まわりを まく すじ(らせん)
    const strands = theme === 'water' ? 2 : theme === 'wind' ? 3 : theme === 'nature' ? 1 : 0;
    if (strands && !this.reduce) {
      const freq = theme === 'wind' ? 0.07 : 0.045;
      const spin = (theme === 'wind' ? 22 : 12) * (0.6 + heat);
      g.strokeStyle = rgba(pal.hot, 0.65);
      g.lineWidth = theme === 'wind' ? 2.5 : 3.5;
      for (let k = 0; k < strands; k++) {
        const helix = new Path2D();
        for (let i = 0; i <= n; i++) {
          const s = (i / n) * len;
          const env = Math.min(1, s / 50) * Math.min(1, (len - s) / 40);
          const y = layoutLerp(this.layout.y, yc, s / len) + Math.sin(s * freq - t * spin + (k * Math.PI * 2) / strands) * W * 0.75 * env;
          if (i === 0) helix.moveTo(x0 + dir * s, y); else helix.lineTo(x0 + dir * s, y);
        }
        g.stroke(helix);
      }
    }

    // 雷:ギザギザの 稲妻が 芯を走る
    for (const bolt of this.bolts) {
      if (bolt.side !== side) continue;
      const p = new Path2D();
      bolt.pts.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
      g.strokeStyle = rgba([255, 240, 80], 0.5);
      g.lineWidth = 9;
      g.stroke(p);
      g.strokeStyle = 'rgba(255,255,255,.95)';
      g.lineWidth = 3 + 2 * heat;
      g.stroke(p);
    }

    // 芯:勢いが 強いほど 白く・太く
    g.strokeStyle = rgba(mix(pal.hot, WHITE, heat), 0.55 + 0.4 * heat);
    g.lineWidth = W * (0.22 + 0.12 * heat);
    g.stroke(path);

    // 自分・相手の へり(緑 / ピンク。同じタイプでも 境目が分かる)
    g.globalCompositeOperation = 'source-over';
    g.strokeStyle = rgba(SIDE_RIM[side], 0.75);
    g.lineWidth = 4;
    for (const off of [-1, 1]) {
      g.save();
      g.translate(0, off * W * 0.78);
      g.stroke(path);
      g.restore();
    }
    g.globalCompositeOperation = 'source-over';
  }

  private drawEmitter(side: EnergySide, x: number, f: EnergyFrame, t: number) {
    if (f.fade <= 0.01) return;
    const { g } = this;
    const heat = side === 'player' ? f.heatP : f.heatC;
    const pal = this.pal[side];
    const dir = side === 'player' ? 1 : -1;
    const r = (34 + 34 * heat) * f.fade;
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = (0.55 + 0.45 * heat) * f.fade;
    g.drawImage(this.glow[side], x - r * 1.6, this.layout.y - r * 1.6, r * 3.2, r * 3.2);
    g.globalAlpha = 1;
    // 出どころの 光の輪(ビームの向きに 向けた 輪。回る)
    g.strokeStyle = rgba(pal.hot, 0.85);
    g.lineWidth = 4;
    g.setLineDash([14, 10]);
    g.lineDashOffset = t * 60 * dir;
    g.beginPath();
    g.ellipse(x + dir * 6, this.layout.y, r * 0.38, r * 1.05, 0, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
    g.strokeStyle = rgba(pal.outer, 0.6);
    g.lineWidth = 2;
    g.beginPath();
    g.ellipse(x + dir * 18, this.layout.y, r * 0.26, r * 0.75, 0, 0, Math.PI * 2);
    g.stroke();
    g.globalCompositeOperation = 'source-over';
  }

  private drawPulses(xc: number, yc: number, f: EnergyFrame, dt: number) {
    const { g, layout } = this;
    g.globalCompositeOperation = 'lighter';
    for (let i = this.pulses.length - 1; i >= 0; i--) {
      const pulse = this.pulses[i];
      pulse.age += dt;
      const travel = pulse.side === 'player' ? 0.16 : 0.22;
      const k = pulse.age / travel;
      if (k >= 1) {
        // 着いた:小さく はじける
        this.burst(pulse.side === 'player' ? 3 : 1, pulse.side === 'player' ? 1 : -1, 0.7);
        this.pulses.splice(i, 1);
        continue;
      }
      const x0 = pulse.side === 'player' ? layout.xL : layout.xR;
      const x = x0 + (xc - x0) * k;
      const y = layoutLerp(layout.y, yc, k);
      // 波は ビームより 少し太い 光の こぶ(ビームの 向きに 長い)
      const w = this.beamWidth(pulse.side, f) * (1.05 + pulse.strong * 0.35) + 10;
      g.globalAlpha = (pulse.side === 'player' ? 0.85 : 0.45) * (1 - k * 0.5);
      g.drawImage(this.glow[pulse.side], x - w * 1.1, y - w * 0.55, w * 2.2, w * 1.1);
      g.drawImage(this.white, x - w * 0.45, y - w * 0.22, w * 0.9, w * 0.44);
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  private drawCore(xc: number, yc: number, f: EnergyFrame, t: number, dt: number) {
    const { g } = this;
    const heatSum = (f.heatP + f.heatC) / 2;
    const r = (30 + 30 * f.clash + 14 * heatSum + 10 * Math.max(f.boostP, f.boostC)) * this.settings.glow;
    g.globalCompositeOperation = 'lighter';

    // 外の光:左半分は 自分の色・右半分は 相手の色
    g.globalAlpha = 0.85;
    g.drawImage(this.glow.player, xc - r * 3.2 - r * 0.5, yc - r * 2.6, r * 5.2, r * 5.2);
    g.drawImage(this.glow.cpu, xc - r * 2.0 + r * 0.5, yc - r * 2.6, r * 5.2, r * 5.2);
    g.globalAlpha = 1;

    // 衝撃波の輪
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const ring = this.rings[i];
      ring.age += dt;
      const k = ring.age / ring.life;
      if (k >= 1) { this.rings.splice(i, 1); continue; }
      const ease = 1 - (1 - k) ** 3;
      g.strokeStyle = rgba(ring.color, 0.8 * (1 - k));
      g.lineWidth = ring.width * (1 - k * 0.7);
      g.beginPath();
      g.ellipse(ring.x, yc, 20 + ring.radius * ease, (20 + ring.radius * ease) * 0.62, 0, 0, Math.PI * 2);
      g.stroke();
    }

    // 白い芯の球
    const core = g.createRadialGradient(xc, yc, 0, xc, yc, r * 1.25);
    core.addColorStop(0, 'rgba(255,255,255,1)');
    core.addColorStop(0.45, 'rgba(255,252,230,.95)');
    core.addColorStop(0.75, 'rgba(255,230,160,.45)');
    core.addColorStop(1, 'rgba(255,220,140,0)');
    g.fillStyle = core;
    g.beginPath();
    g.arc(xc, yc, r * 1.25, 0, Math.PI * 2);
    g.fill();

    // 光の トゲ(💥 の形。ゆっくり回る。接戦・勢いで 長く)
    const spikes = 10;
    const spikeLen = r * (1.9 + 0.9 * f.clash + 0.5 * heatSum);
    const turn = this.reduce ? 0 : t * 0.8;
    g.fillStyle = 'rgba(255,246,200,.55)';
    g.beginPath();
    for (let i = 0; i < spikes; i++) {
      const a = turn + (i / spikes) * Math.PI * 2;
      const len = spikeLen * (i % 2 ? 0.62 : 1) * (1 + (this.reduce ? 0 : 0.12 * Math.sin(t * 13 + i * 2.1)));
      const half = Math.PI / spikes * 0.42;
      g.moveTo(xc + Math.cos(a - half) * r * 0.55, yc + Math.sin(a - half) * r * 0.55);
      g.lineTo(xc + Math.cos(a) * len, yc + Math.sin(a) * len);
      g.lineTo(xc + Math.cos(a + half) * r * 0.55, yc + Math.sin(a + half) * r * 0.55);
    }
    g.fill();

    // 回る 光の輪(2つ。逆まわり)
    const spin = this.reduce ? 0 : t * (2.2 + f.clash * 3);
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(255,255,255,.7)';
    g.beginPath();
    g.ellipse(xc, yc, r * 1.55, r * 0.5, spin, 0, Math.PI * 2);
    g.stroke();
    g.strokeStyle = 'rgba(255,214,120,.65)';
    g.beginPath();
    g.ellipse(xc, yc, r * 1.4, r * 0.45, -spin * 1.3 + 1, 0, Math.PI * 2);
    g.stroke();

    // 接戦:球のまわりに 電撃(形は 0.08秒ごとに 変える。明るさは 接戦の強さで なめらかに)
    this.arcAge += dt;
    if (f.clash > 0.12) {
      if (this.arcAge > 0.08) {
        this.arcAge = 0;
        const count = Math.round(2 + f.clash * 5);
        this.arcs = [];
        for (let i = 0; i < count; i++) {
          const a = Math.random() * Math.PI * 2;
          const r0 = r * 0.8;
          const r1 = r * (1.7 + f.clash * 1.1 + Math.random() * 0.5);
          this.arcs.push(jagged(xc + Math.cos(a) * r0, yc + Math.sin(a) * r0, xc + Math.cos(a) * r1, yc + Math.sin(a) * r1, 12, 10));
        }
      }
      for (const arc of this.arcs) {
        const p = new Path2D();
        arc.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
        g.strokeStyle = rgba(mix(this.palette('player').outer, this.palette('cpu').outer, 0.5), 0.4 * f.clash);
        g.lineWidth = 8;
        g.stroke(p);
        g.strokeStyle = rgba(WHITE, 0.85 * f.clash);
        g.lineWidth = 2.5;
        g.stroke(p);
      }
    }
    g.globalCompositeOperation = 'source-over';
  }

  private spawnSpark(x: number, y: number, angle: number, speed: number) {
    const slot = this.pool.find((p) => !p.on);
    if (!slot) return;
    const img = this.spark[Math.floor(Math.random() * this.spark.length)];
    slot.on = true;
    slot.side = 'clash';
    slot.kind = { img, size: [18, 34], life: [0.18, 0.34], speed: 1, spread: 0, drift: 0, gravity: 300, spin: 0, grow: -0.5, stretch: 2.4, rise: 0, alpha: 1, weight: 1 };
    slot.x = x; slot.y = y;
    slot.vx = Math.cos(angle) * speed;
    slot.vy = Math.sin(angle) * speed;
    slot.age = 0;
    slot.life = 0.18 + Math.random() * 0.18;
    slot.size = 18 + Math.random() * 16;
    slot.rot = 0; slot.vr = 0; slot.phase = 0;
  }

  private spawnFlow(side: EnergySide, xc: number, f: EnergyFrame) {
    const slot = this.pool.find((p) => !p.on);
    if (!slot) return;
    const kinds = this.kinds[side];
    const total = kinds.reduce((sum, k) => sum + k.weight, 0);
    let pick = Math.random() * total;
    let kind = kinds[0];
    for (const k of kinds) { pick -= k.weight; if (pick <= 0) { kind = k; break; } }
    const x0 = side === 'player' ? this.layout.xL : this.layout.xR;
    const dir = Math.sign(xc - x0) || 1;
    const heat = side === 'player' ? f.heatP : f.heatC;
    const W = this.beamWidth(side, f);
    const s = Math.random() * Math.abs(xc - x0) * 0.85;
    slot.on = true;
    slot.side = side;
    slot.kind = kind;
    slot.x = x0 + dir * s;
    slot.y = this.layout.y + (Math.random() - 0.5) * W * (0.6 + kind.spread);
    const speed = 420 * kind.speed * (0.6 + heat * 1.1);
    slot.vx = dir * speed * (0.8 + Math.random() * 0.4);
    slot.vy = kind.rise * (0.5 + Math.random()) + (Math.random() - 0.5) * 60 * kind.spread;
    slot.age = 0;
    slot.life = kind.life[0] + Math.random() * (kind.life[1] - kind.life[0]);
    slot.size = (kind.size[0] + Math.random() * (kind.size[1] - kind.size[0])) * (0.8 + heat * 0.5);
    slot.rot = kind.stretch > 1 ? 0 : Math.random() * Math.PI * 2;
    slot.vr = (Math.random() - 0.5) * 2 * kind.spin;
    slot.phase = Math.random() * Math.PI * 2;
  }

  private updateParticles(f: EnergyFrame, xc: number, dt: number) {
    const { g } = this;
    const mul = this.settings.particles * (this.reduce ? 0.35 : 1) * f.fade;
    // 流れる粒:勢い 0 でも 少し(1秒に 14)・いっぱいで 1秒に 150
    for (const side of ['player', 'cpu'] as const) {
      const heat = side === 'player' ? f.heatP : f.heatC;
      const boost = side === 'player' ? f.boostP : f.boostC;
      this.spawnDebt[side] += (14 + 136 * heat * heat + 80 * boost) * mul * dt;
      while (this.spawnDebt[side] >= 1) { this.spawnDebt[side] -= 1; this.spawnFlow(side, xc, f); }
    }
    // ぶつかる所の 火花:勢いと 接戦で ふえる。接戦は 上下へ 飛び散る
    const heatSum = (f.heatP + f.heatC) / 2;
    this.spawnDebt.clash += (6 + 50 * heatSum + 110 * f.clash) * mul * dt;
    while (this.spawnDebt.clash >= 1) {
      this.spawnDebt.clash -= 1;
      const vertical = Math.random() < f.clash * 0.85;
      const angle = vertical
        ? (Math.random() < 0.5 ? -Math.PI / 2 : Math.PI / 2) + (Math.random() - 0.5) * 1.1
        : Math.random() * Math.PI * 2;
      this.spawnSpark(xc, this.layout.y, angle, 260 + Math.random() * (300 + 400 * f.clash));
    }

    for (const p of this.pool) {
      if (!p.on) continue;
      p.age += dt;
      const k = p.kind;
      if (p.age >= p.life) { p.on = false; continue; }
      // 流れる粒は ぶつかる所を こえたら 消える(相手の ビームの中へは 入らない)
      if (p.side === 'player' && p.x > xc + 10) { p.on = false; continue; }
      if (p.side === 'cpu' && p.x < xc - 10) { p.on = false; continue; }
      p.vy += k.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt + (k.drift ? Math.sin(p.age * 9 + p.phase) * k.drift * dt : 0);
      p.rot += p.vr * dt;
      const life = p.age / p.life;
      const fadeIn = Math.min(1, p.age / 0.06);
      const alpha = k.alpha * fadeIn * (1 - life * life);
      const size = p.size * Math.max(0.15, 1 + k.grow * life);
      // すじ(火花・風)は 進む向きへ のばす
      const angle = k.stretch > 1 ? Math.atan2(p.vy, p.vx) : p.rot;
      const sx = size * (k.stretch > 1 ? k.stretch : 1);
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      g.globalCompositeOperation = k.over ? 'source-over' : 'lighter';
      g.globalAlpha = alpha;
      g.setTransform(cos, sin, -sin, cos, p.x, p.y);
      g.drawImage(k.img, -sx / 2, -size / 2, sx, size);
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  destroy() {
    this.pool.length = 0;
    this.pulses.length = 0;
    this.rings.length = 0;
    this.g.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }
}

function layoutLerp(a: number, b: number, k: number) {
  return a + (b - a) * clamp01(k);
}

/** 2点を ギザギザの線で つなぐ(稲妻) */
function jagged(x0: number, y0: number, x1: number, y1: number, segment: number, amp: number): Bolt {
  const len = Math.hypot(x1 - x0, y1 - y0);
  const n = Math.max(2, Math.round(len / segment));
  const nx = -(y1 - y0) / (len || 1);
  const ny = (x1 - x0) / (len || 1);
  const pts: Bolt = [];
  for (let i = 0; i <= n; i++) {
    const k = i / n;
    const off = i === 0 || i === n ? 0 : (Math.random() - 0.5) * 2 * amp;
    pts.push([x0 + (x1 - x0) * k + nx * off, y0 + (y1 - y0) * k + ny * off]);
  }
  return pts;
}
