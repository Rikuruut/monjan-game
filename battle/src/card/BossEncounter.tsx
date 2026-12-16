import { useRef, type CSSProperties } from 'react';
import { getAttributeTheme } from '../attributes';
import { gsap, prefersReducedMotion, useGSAP } from '../fx/gsap';
import type { Monster } from '../types';
import {
  BEE_HOVER_AT, BEE_PASS_AT, BOSS_WARNING_EXIT, LION_DRIFT_AT, LION_ENGINE_AT, LION_IGNITE_AT, LION_LAUNCH_AT, LION_REV_AT, LION_ROAR_AT,
  WOLF_HOWL_AT, WOLF_TEMPO, bossIntroStyle, bossIntroTimes, wolfTime, type BossIntroStyle,
} from './bossIntro';
import { Fighter } from './EncounterIntro';
import type { EncounterStep } from './useCardBattle';
import './bossEncounter.css';

// ボスの登場(2026年12月13日。依頼者と決めた。試作 design/boss-intro.html の「ゆっくりめ」を そのまま写した)。
// 最後のラウンドだけ、通常戦の EncounterIntro の代わりに出す。
//   ① 警告:暗転 → 赤黒・黄黒の 警告帯・⚠ ・「ボスが くるぞ！！」・地鳴り
//   ③ ボスごとの登場(id で決める。bossIntro.ts):ライオン × 車 = 暗闇で エンジンが かかる → 空ぶかし → 咆哮 → 急発進 → ドリフトで もどる /
//      イルカ = 雨・波紋 → 水柱で 浮かび上がる → 着水 / ティラノ = X 斬り → 画面が 4つに割れて 開く → 咆哮 /
//      オオカミ = 満月 → 影の 遠吠え → 月が タイヤに → 飛び乗って 転がりおりる → 紫の 煙 /
//      ハチ × ひこうき = 青空 → 白い 影が 手前を 2回 横切る(突風・花びら・飛行機雲)→ 正面から 突っこんで ピタッと ホバリング → 風の 輪 /
//      共通 = 光が集まる → 丸く開く
//   ② 中央に 大きく着地(衝撃の輪・後光・集中線・金の粒。粒は 額縁の ふちから出して 顔に かぶせない)
//   ④ 王冠・BOSS・名前(手前から 飛びこむ・光沢が 横切る)
//   ⑤ ボスが 右へ(王冠の札)→ 自分が 左から →「さいしゅう けっせん」・VS・稲妻 →「ボスに いどもう！」→ はける
// 段と終わりを進めるのは useCardBattle.ts のタイマー(同じ bossIntro.ts の 時刻)。ここは 見た目だけで、出たときに 1本の timeline を流す。
// 飛ばす(どのボタンでも)と この部品ごと 消えて、useGSAP が 動きを もどし、足した粒も 片づける。
// 白く光るのは 着地と VS の 2回だけ(約3秒あく。WCAG 2.3.1)。「動きを減らす」では 光らせず、揺れ 3割・粒 半分

const CROWN_PATHS = (
  <>
    <path d="M10 80 L5 24 L34 50 L60 8 L86 50 L115 24 L110 80 Z" fill="#ffd34d" stroke="#3a0a00" strokeWidth="6" strokeLinejoin="round" />
    <path d="M14 66 H106" stroke="#ff9f1c" strokeWidth="7" />
    <circle cx="60" cy="8" r="7" fill="#ff3a5a" stroke="#3a0a00" strokeWidth="4" />
    <circle cx="5" cy="24" r="6" fill="#3ad0ff" stroke="#3a0a00" strokeWidth="4" />
    <circle cx="115" cy="24" r="6" fill="#3ad0ff" stroke="#3a0a00" strokeWidth="4" />
    <circle cx="60" cy="52" r="8" fill="#ff3a5a" stroke="#3a0a00" strokeWidth="4" />
  </>
);

/** 下の ひとこと(読み上げも する)。見える札は 自分・VS の段だけ(警告と 名前は 大きな字で 見せる) */
export function bossEncounterCopy(step: EncounterStep, player: Monster, cpu: Monster): string {
  if (step === 'cpu') return `ボスの ${cpu.name} が あらわれた！`;
  if (step === 'player') return `いけっ！ ${player.name}！`;
  if (step === 'vs' || step === 'out') return 'ボスに いどもう！';
  return 'ボスが くるぞ！！';
}

// 中央の大きな絵(840×630。中心 960,465)→ 右の場所(600×450。中心 1450,510)
const HERO = { cx: 960, cy: 465, toX: 490, toY: 45, toScale: 600 / 840 };

type Timeline = gsap.core.Timeline;
interface Fx {
  /** 揺れの強さ(「動きを減らす」で 3割) */
  shake: number;
  /** 粒の数(「動きを減らす」で 半分) */
  count: number;
  flash: boolean;
}

function el(cls: string, parent: Element, html?: string): HTMLElement {
  const node = document.createElement('div');
  node.className = cls;
  if (html) node.innerHTML = html;
  parent.appendChild(node);
  return node;
}
const rand = (a: number, b: number) => gsap.utils.random(a, b);

// 揺れ:fx/shake.ts と同じ考え(揺れ = 34px × trauma²、trauma は 1秒に 1.6 減る)を、時刻つきの 小さな tween に ならべる
// (timeline の 中で 時刻どおりに 起き、飛ばすと いっしょに 消える。flat は 地鳴り(弱めずに 続ける)・xOnly は 横だけ(突風))
function shake(tl: Timeline, target: Element, t: number, trauma: number, fx: Fx, opts: { dur?: number; max?: number; flat?: boolean; xOnly?: boolean } = {}) {
  const max = (opts.max ?? 34) * fx.shake;
  if (max <= 0) return;
  const step = 0.045;
  const dur = opts.dur ?? trauma / 1.6;
  const n = Math.max(2, Math.round(dur / step));
  for (let i = 0; i < n; i++) {
    const tr = opts.flat ? trauma : trauma * (1 - i / n);
    const a = max * tr * tr;
    const side = opts.xOnly ? 0 : 1;
    tl.to(target, { x: rand(-1, 1) * a, y: rand(-1, 1) * a * 0.65 * side, rotation: rand(-1, 1) * a * 0.035 * side, duration: step, ease: 'sine.inOut' }, t + i * step);
  }
  tl.to(target, { x: 0, y: 0, rotation: 0, duration: step }, t + n * step);
}

interface BurstOptions {
  n: number;
  cls: string;
  html?: string;
  x: number;
  y: number;
  dist: [number, number];
  dur: number;
  /** 飛ぶ向きの はんい(ラジアン。ないときは 四方) */
  angle?: [number, number];
  /** 出る場所の 横の ばらつき */
  spread?: number;
  /** [横, 縦] の だ円の ふちから 出す(顔に かぶらないように) */
  rim?: [number, number];
  /** 落ちる(px) */
  gravity?: number;
  spin?: boolean;
  scale?: number;
  endScale?: number;
  /** 出はじめを ばらす(秒) */
  stagger?: number;
}

// 粒:x, y から はじける
function burst(tl: Timeline, t: number, parent: Element, o: BurstOptions, fx: Fx) {
  const n = Math.round(o.n * fx.count);
  for (let i = 0; i < n; i++) {
    const p = el('bx-p ' + o.cls, parent, o.html);
    const ang = o.angle ? rand(o.angle[0], o.angle[1]) : rand(0, Math.PI * 2);
    const far = rand(o.dist[0], o.dist[1]);
    const d = o.dur * rand(0.7, 1);
    const x = o.x + (o.spread ? rand(-o.spread, o.spread) : 0) + (o.rim ? Math.cos(ang) * o.rim[0] : 0);
    const y = o.y + (o.rim ? Math.sin(ang) * o.rim[1] : 0);
    const at = t + (o.stagger ? rand(0, o.stagger) : 0);
    const s0 = (o.scale ?? 1) * rand(0.6, 1.3);
    gsap.set(p, { left: x, top: y });
    tl.fromTo(p, { x: 0, y: 0, scale: s0, opacity: 1, rotation: o.spin ? rand(-90, 90) : 0 },
      { x: Math.cos(ang) * far, rotation: o.spin ? rand(-540, 540) : 0, duration: d, ease: 'power3.out', immediateRender: false }, at);
    if (o.gravity) {
      const peak = Math.sin(ang) * far;
      tl.to(p, { y: peak, duration: d * 0.45, ease: 'power2.out' }, at)
        .to(p, { y: peak + o.gravity, duration: d * 0.55, ease: 'power2.in' }, at + d * 0.45);
    } else {
      tl.to(p, { y: Math.sin(ang) * far, duration: d, ease: 'power3.out' }, at);
    }
    tl.to(p, { opacity: 0, scale: s0 * (o.endScale ?? 0.2), duration: d * 0.45, ease: 'power1.in' }, at + d * 0.55);
  }
}

// 本編の burst(すでにある ✦ を まんなかから はじく。EncounterIntro.tsx と同じ)
function burstEls(tl: Timeline, t: number, els: Element[], dist: [number, number], duration: number) {
  els.forEach((spark) => {
    const angle = rand(0, Math.PI * 2);
    const far = rand(dist[0], dist[1]);
    tl.fromTo(spark, { x: 0, y: 0, scale: rand(0.6, 1.4), rotation: 0, opacity: 1 },
      { x: Math.cos(angle) * far, y: Math.sin(angle) * far, rotation: rand(-180, 180), scale: 0, opacity: 0, duration: duration * rand(0.7, 1), ease: 'power3.out', immediateRender: false }, t);
  });
}

interface IntroContext {
  tl: Timeline;
  one: (selector: string) => Element;
  fx: Element;
  front: Element;
  hero: Element;
  parts: Element;
  shaker: Element;
  effects: Fx;
  /** 間を のばしたあとで 組む ずっと続く動き(雨)。at は のばしたあとの 時刻、moveAt は ボスが 右へ 移る時刻 */
  later: ((at: (t: number) => number, moveAt: number) => void)[];
}

// ---------- A. ライオン × 車(ブロロオン。2026年12月16日に 作り直した。design/boss-intro-lion.md「エンジン ぜんかい」):
// 暗闇に 沈んだ 絵 → エンジンの セル → かかって ブォン(胸の ライトが 点く・排気の 炎)→ 空ぶかし → 3回目が 咆哮(赤く 照らす)→
// ブルブル(間)→ 急発進で 左へ 画面の 外へ(タイヤの 煙・跡)→ からっぽ(スピード線)→ 右から ドリフトで もどる(煙・弧の 跡・火花)→ 着地。
// 音は useCardBattle(同じ LION_* の 時刻)。文字の 説明は 出さない・白く 光らせない・ぼかしの filter は 使わない
// 胸の ライト(絵 1024×768 の (205, 365)・(460, 385) を 舞台へ。傾きは 絵に 合わせる)
const LION_EYES = [{ x: 708, y: 449, rotation: 52 }, { x: 917, y: 466, rotation: -18 }];
// 車の うしろ(排気の 炎が 出る 所)・足もと(タイヤ)
const LION_EXHAUST = { x: 1340, y: 430 };
const LION_FEET_Y = 760;
// ドリフトで もどる 道:[秒, 絵の x のずれ, 傾き, skew]
const LION_DRIFT: [number, number, number, number][] = [[LION_DRIFT_AT, 1600, 0, -18], [LION_DRIFT_AT + 0.35, 260, -9, -6], [LION_DRIFT_AT + 0.6, -40, -4, 0]];

function lionIntro({ tl, fx, front, hero, parts, shaker, effects, one, later }: IntroContext) {
  const T = bossIntroTimes('lion').raw.land;
  const shade = one('.bx-shade');
  const ground = el('lx-ground', fx);
  const skids = el('lx-skids', fx,
    // 描き直す 範囲を 小さく するため、跡の ある 下の 帯(y 760〜1000)だけの SVG
    '<svg viewBox="0 760 1920 240">' +
    '<path class="lx-skid lx-skid--launch" d="M1180 790 C980 794 780 800 560 812" pathLength="1"/><path class="lx-skid lx-skid--launch" d="M1200 846 C1000 850 800 856 580 868" pathLength="1"/>' +
    '<path class="lx-skid lx-skid--drift" d="M1980 900 C1700 930 1400 880 1060 805" pathLength="1"/><path class="lx-skid lx-skid--drift" d="M1980 955 C1700 985 1400 935 1060 860" pathLength="1"/></svg>');
  const eyes = LION_EYES.map(({ x, y, rotation }) => {
    const eye = el('lx-eye', front);
    gsap.set(eye, { left: x, top: y, rotation });
    return eye;
  });
  const red = el('lx-red', front);
  // 絵と いっしょに 動く もの(ライト・赤い 照らし)
  const body = [hero, ...eyes, red];

  // 1. 暗闇に 沈んだ 絵と 暗い 赤の 地面
  tl.set(hero, { opacity: 1 }, LION_ENGINE_AT)
    .fromTo(shade, { opacity: 1 }, { opacity: 1, duration: 0.01, immediateRender: false }, LION_ENGINE_AT)
    .fromTo(ground, { opacity: 0 }, { opacity: 1, duration: 0.3, immediateRender: false }, LION_ENGINE_AT);
  // 2. セル:小刻みに ゆれる(音の 0.1秒ごとの 山に 合わせる)
  for (let i = 0; i < 6; i++) tl.to(body, { y: 4, duration: 0.04, ease: 'power1.out', yoyo: true, repeat: 1 }, LION_ENGINE_AT + 0.05 + i * 0.1);
  // 排気の 炎(車の うしろから 右上へ)
  const exhaust = (t: number, n: number, far: number) =>
    burst(tl, t, parts, { n, cls: 'lx-flame', x: LION_EXHAUST.x, y: LION_EXHAUST.y, spread: 20, angle: [-Math.PI * 0.08, Math.PI * 0.04], dist: [far * 0.4, far], dur: 0.45, scale: 1.1, endScale: 1.6 }, effects);
  const squat = (t: number, depth: number) =>
    tl.to(body, { y: depth, duration: 0.07, ease: 'power2.out' }, t).to(body, { y: 0, duration: 0.3, ease: 'elastic.out(1, 0.45)' }, t + 0.07);
  // 3. かかって ブォン:胸の ライトが 目を 開くように 点く
  tl.fromTo(eyes, { opacity: 0, scaleX: 0.2, scaleY: 0 }, { opacity: 1, scaleX: 1, scaleY: 1, duration: 0.2, ease: 'back.out(2)', immediateRender: false }, LION_IGNITE_AT);
  squat(LION_IGNITE_AT, 10);
  exhaust(LION_IGNITE_AT, 10, 260);
  shake(tl, shaker, LION_IGNITE_AT, 0.35, effects);
  // 4. 空ぶかし 2回目(強く)
  squat(LION_REV_AT, 16);
  exhaust(LION_REV_AT, 14, 380);
  shake(tl, shaker, LION_REV_AT, 0.45, effects);
  tl.to(eyes, { scale: 1.25, duration: 0.12, ease: 'power2.out', yoyo: true, repeat: 1 }, LION_REV_AT);
  // 5. 3回目 = 咆哮:幕が うすく なり 赤く 照らされる・赤い 音の 輪・火の粉
  tl.to(shade, { opacity: 0.55, duration: 0.2, ease: 'power2.out' }, LION_ROAR_AT)
    .fromTo(red, { opacity: 0 }, { opacity: 0.6, duration: 0.15, ease: 'power2.out', immediateRender: false }, LION_ROAR_AT)
    .to(red, { opacity: 0.35, duration: 0.4, ease: 'sine.inOut' }, LION_ROAR_AT + 0.15)
    .to(hero, { scale: 1.05, duration: 0.1, ease: 'power2.out' }, LION_ROAR_AT)
    .to(hero, { scale: 1, duration: 0.5, ease: 'elastic.out(1, 0.35)' }, LION_ROAR_AT + 0.1);
  for (let i = 0; i < 3; i++) {
    const ring = el('lx-roar', front);
    // 額縁の ふち(約 1.7倍)から 広げて 顔に かぶせない
    tl.fromTo(ring, { scale: 1.7, opacity: 1 }, { scale: 3.6, opacity: 0, duration: 0.7, ease: 'power2.out', immediateRender: false }, LION_ROAR_AT + i * 0.13);
  }
  burst(tl, LION_ROAR_AT, parts, { n: 20, cls: 'bx-p-ember', x: HERO.cx, y: HERO.cy, rim: [430, 330], dist: [150, 450], dur: 1.0, scale: 1.2, endScale: 0.5 }, effects);
  shake(tl, shaker, LION_ROAR_AT, 0.6, effects);

  // 6. 急発進:うしろへ 沈んで → 左へ 一気に 画面の 外へ。タイヤの 煙と まっすぐの 跡
  const go = LION_LAUNCH_AT;
  tl.to(body, { x: 35, duration: 0.06, ease: 'power2.out' }, go)
    .to(body, { x: -1700, skewX: 22, duration: 0.14, ease: 'power3.in' }, go + 0.06)
    .set([...eyes, red], { opacity: 0 }, go + 0.2)
    .set(shade, { opacity: 0 }, go + 0.2);
  burst(tl, go, parts, { n: 12, cls: 'lx-smoke', x: 980, y: LION_FEET_Y, spread: 260, angle: [-Math.PI * 0.45, -Math.PI * 0.05], dist: [80, 260], dur: 1.0, scale: 1.2, endScale: 2.4 }, effects);
  tl.fromTo(all(skids, '.lx-skid--launch'), { strokeDashoffset: 1, opacity: 1 }, { strokeDashoffset: 0, duration: 0.16, ease: 'power2.in', immediateRender: false }, go + 0.04);
  shake(tl, shaker, go + 0.06, 0.5, effects);
  // 7. からっぽの 画面を スピード線が 流れる(画面の 外を 回っている あいだ)
  const n = Math.round(20 * effects.count);
  for (let i = 0; i < n; i++) {
    const line = el('lx-speed', fx);
    const width = rand(400, 1000);
    gsap.set(line, { top: rand(120, 980), width, height: rand(4, 12), left: 0 });
    const t = rand(go + 0.1, LION_DRIFT_AT + 0.25);
    tl.fromTo(line, { x: -width - 50, opacity: 1 }, { x: 1950, duration: rand(0.2, 0.32), ease: 'none', immediateRender: false }, t)
      .set(line, { opacity: 0 }, '>');
  }
  // 8. 右から ドリフトで もどる(ふつうの 明るさ)。煙の 弧・タイヤの 跡・火花
  const [t0, x0, r0, k0] = LION_DRIFT[0];
  tl.set(hero, { x: x0, rotation: r0, skewX: k0 }, t0);
  for (let i = 1; i < LION_DRIFT.length; i++) {
    const [ta] = LION_DRIFT[i - 1];
    const [tb, x, rotation, skewX] = LION_DRIFT[i];
    tl.to(hero, { x, rotation, skewX, duration: tb - ta, ease: i === 1 ? 'power2.out' : 'sine.inOut' }, ta);
  }
  const [tLast] = LION_DRIFT[LION_DRIFT.length - 1];
  tl.to(hero, { x: 0, rotation: 0, skewX: 0, duration: T - tLast, ease: 'power1.out' }, tLast);
  tl.fromTo(all(skids, '.lx-skid--drift'), { strokeDashoffset: 1, opacity: 1 }, { strokeDashoffset: 0, duration: T - t0 - 0.05, ease: 'power2.out', immediateRender: false }, t0 + 0.05);
  const puffs = Math.round(16 * effects.count);
  for (let i = 0; i < puffs; i++) {
    const p = i / Math.max(1, puffs - 1);
    const puff = el('bx-p lx-smoke', parts);
    const at = t0 + 0.05 + p * (T - t0 - 0.1);
    gsap.set(puff, { left: 1800 - p * 760 + rand(-40, 40), top: 900 - p * 80 + rand(-20, 20) });
    tl.fromTo(puff, { scale: 0.6, opacity: 0.75, y: 0 }, { scale: 2.6, opacity: 0, y: -90, duration: 0.9, ease: 'power1.out', immediateRender: false }, at);
  }
  burst(tl, t0 + 0.1, parts, { n: 24, cls: 'bx-p-spark', x: 1350, y: 820, spread: 200, angle: [-Math.PI * 0.15, Math.PI * 0.1], dist: [200, 600], dur: 0.6, gravity: 200 }, effects);
  shake(tl, shaker, t0 + 0.1, 0.32, effects, { flat: true, dur: T - t0 - 0.15, max: 14 });
  // 9. 着地:ぐっと つぶれて もどる・火の粉
  tl.to(hero, { scaleX: 1.05, scaleY: 0.95, duration: 0.07, ease: 'power2.out' }, T)
    .to(hero, { scaleX: 1, scaleY: 1, duration: 0.5, ease: 'elastic.out(1, 0.4)' }, T + 0.07);
  burst(tl, T, parts, { n: 14, cls: 'bx-p-ember', x: HERO.cx, y: 740, spread: 380, angle: [-Math.PI * 0.85, -Math.PI * 0.15], dist: [140, 420], dur: 1.0, scale: 1.4, endScale: 0.5 }, effects);
  shake(tl, shaker, T, 0.85, effects);

  later.push((at, moveAt) => {
    // ブルブル:咆哮の あと 間を またいで 急発進まで 細かく ふるえる(「動きを減らす」では なし)
    if (effects.count >= 1) {
      const from = at(LION_ROAR_AT + 0.25);
      const span = at(go) - from;
      const steps = Math.max(2, Math.round(span / 0.05 / 2) * 2);
      tl.to(body, { x: 4, duration: span / steps, ease: 'sine.inOut', yoyo: true, repeat: steps - 1 }, from);
    }
    // ボスが 右へ 移るとき 地面と タイヤの 跡を 消す
    tl.to([ground, skids], { opacity: 0, duration: 0.3, ease: 'power1.in', overwrite: false }, moveAt);
  });
}

const all = (root: Element, selector: string) => [...root.querySelectorAll(selector)];

// ---------- B. イルカ × 傘:青く暗く → 雨 → 波紋 → 水柱と いっしょに 浮かび上がる → 着水の しぶき・水の輪・泡
function dolphinIntro({ tl, fx, hero, shaker, effects, later }: IntroContext) {
  const tint = el('dx-tint', fx);
  tl.fromTo(tint, { opacity: 0 }, { opacity: 1, duration: 0.3, immediateRender: false }, 1.25);
  // 雨(ボスが 右へ 移るまで)
  const drops = Array.from({ length: Math.round(60 * effects.count) }, () => {
    const d = el('dx-rain', fx);
    gsap.set(d, { left: rand(-100, 1950), top: -140 });
    return { d, dur: rand(0.32, 0.48), lag: Math.random() };
  });
  later.push((_at, moveAt) => drops.forEach(({ d, dur, lag }) => {
    const start = 1.3 + lag * dur;
    const reps = Math.max(0, Math.ceil((moveAt - 0.3 - start) / dur));
    tl.set(d, { opacity: 1 }, start)
      .fromTo(d, { y: 0, x: 0 }, { y: 1300, x: -270, duration: dur, ease: 'none', repeat: reps, immediateRender: false }, start)
      .set(d, { opacity: 0 }, start + dur * (reps + 1));
  }));
  // 水面の 波紋
  for (let i = 0; i < 6; i++) {
    const ripple = el('dx-ripple', fx);
    gsap.set(ripple, { left: rand(260, 1660), top: rand(880, 1010) });
    tl.fromTo(ripple, { scale: 0.2, opacity: 1 }, { scale: 2.2, opacity: 0, duration: 0.9, ease: 'power2.out', immediateRender: false }, 1.45 + i * 0.1);
  }
  // 巨大な 水柱が 下から 噴き上がる(絵の うしろ)
  const pillar = el('dx-pillar', fx);
  tl.fromTo(pillar, { scaleY: 0, scaleX: 0.6, opacity: 1 }, { scaleY: 1, scaleX: 1, duration: 0.32, ease: 'power3.out', immediateRender: false }, 1.85)
    .to(pillar, { scaleX: 1.08, duration: 0.12, ease: 'sine.inOut', yoyo: true, repeat: 3 }, 2.15)
    .to(pillar, { scaleY: 0, opacity: 0, duration: 0.35, ease: 'power2.in' }, 2.5);
  shake(tl, shaker, 1.85, 0.4, effects, { flat: true, dur: 0.5, max: 18 });
  burst(tl, 2.05, fx, { n: 26, cls: 'bx-p-drop', x: 960, y: 120, spread: 200, angle: [-Math.PI * 0.95, -Math.PI * 0.05], dist: [200, 520], dur: 1.0, gravity: 700 }, effects);
  // ボスが 水柱と いっしょに 上がる → 少し 浮かぶ → 着水
  const T = 2.65;
  tl.set(hero, { opacity: 1 }, 1.95)
    .fromTo(hero, { y: 820, scale: 0.85 }, { y: -70, scale: 1, duration: 0.45, ease: 'power3.out', immediateRender: false }, 1.95)
    .to(hero, { y: -40, duration: 0.25, ease: 'sine.inOut' }, 2.4)
    .to(hero, { y: 0, duration: 0.14, ease: 'power2.in' }, T - 0.14)
    .to(hero, { scaleX: 1.06, scaleY: 0.94, duration: 0.08 }, T)
    .to(hero, { scaleX: 1, scaleY: 1, duration: 0.5, ease: 'elastic.out(1, 0.4)' }, T + 0.08);
  // 着水:しぶき・水の輪・泡(絵の うしろから)
  burst(tl, T, fx, { n: 40, cls: 'bx-p-drop', x: 960, y: 790, spread: 360, angle: [-Math.PI * 0.95, -Math.PI * 0.05], dist: [250, 620], dur: 1.0, gravity: 650 }, effects);
  for (let i = 0; i < 2; i++) {
    const ring = el('dx-wring', fx);
    tl.fromTo(ring, { scale: 0.3, opacity: 1 }, { scale: 2.8, opacity: 0, duration: 0.9, ease: 'power2.out', immediateRender: false }, T + i * 0.15);
  }
  burst(tl, T + 0.1, fx, { n: 16, cls: 'bx-p-bubble', x: 960, y: 900, spread: 600, angle: [-Math.PI * 0.6, -Math.PI * 0.4], dist: [300, 700], dur: 1.6, endScale: 0.9, stagger: 0.4 }, effects);
  shake(tl, shaker, T, 0.7, effects);
}

// ---------- C. ティラノ × はさみ:地鳴り → 斜めに 切り傷 → 反対からも → X → 画面が 4つに 割れて 開く → 奥から ボス → 咆哮・破片
function trexIntro({ tl, front, hero, parts, shaker, effects, one }: IntroContext) {
  // 画面(暗い板)を 4枚の三角で 置く。X の線は 角から角なので まんなかで 交わる
  const keys = ['t', 'r', 'b', 'l'] as const;
  const pieces = keys.map((k) => el('tx-piece tx-piece--' + k, front));
  tl.set(pieces, { opacity: 1 }, 1.25);
  shake(tl, shaker, 1.25, 0.38, effects, { flat: true, dur: 0.9, max: 22 }); // 地鳴り
  burst(tl, 1.3, parts, { n: 14, cls: 'bx-p-dust', x: 960, y: -20, spread: 900, angle: [Math.PI * 0.45, Math.PI * 0.55], dist: [200, 500], dur: 0.9, gravity: 500, stagger: 0.5, spin: true }, effects);
  const angle = (Math.atan2(1080, 1920) * 180) / Math.PI; // 29.4°
  // 外の箱を まんなかで 傾け、中の線を 端から のばす
  const w1 = el('tx-slash', front, '<i></i>');
  const w2 = el('tx-slash', front, '<i></i>');
  gsap.set(w1, { rotation: angle });
  gsap.set(w2, { rotation: -angle });
  const s1 = w1.firstElementChild!;
  const s2 = w2.firstElementChild!;
  gsap.set(s1, { transformOrigin: '0% 50%' });
  gsap.set(s2, { transformOrigin: '100% 50%' });
  // 1つめ:左上 → 右下
  tl.fromTo(s1, { scaleX: 0, opacity: 1 }, { scaleX: 1, duration: 0.11, ease: 'power4.in', immediateRender: false }, 1.5)
    .to(s1, { scaleY: 0.35, duration: 0.25, ease: 'power2.out' }, 1.61);
  shake(tl, shaker, 1.61, 0.5, effects);
  burst(tl, 1.61, parts, { n: 12, cls: 'bx-p-spark', x: 960, y: 540, spread: 500, dist: [80, 260], dur: 0.5 }, effects);
  // 2つめ:右上 → 左下
  tl.fromTo(s2, { scaleX: 0, opacity: 1 }, { scaleX: 1, duration: 0.11, ease: 'power4.in', immediateRender: false }, 1.8)
    .to(s2, { scaleY: 0.35, duration: 0.25, ease: 'power2.out' }, 1.91);
  shake(tl, shaker, 1.91, 0.55, effects);
  // X の まんなかが 光る
  const flare = el('tx-xflare', front);
  tl.fromTo(flare, { scale: 0, opacity: 1 }, { scale: 1.4, duration: 0.18, ease: 'back.out(2)', immediateRender: false }, 1.95)
    .to(flare, { scale: 0.6, opacity: 0, duration: 0.25, ease: 'power2.in' }, 2.13);
  // 4枚が 開く。うしろで ボスが 奥から せまる
  const O = 2.15;
  const open = { t: { y: -760, rotation: -6 }, r: { x: 1150, rotation: 8 }, b: { y: 760, rotation: 6 }, l: { x: -1150, rotation: -8 } };
  keys.forEach((k, i) => tl.to(pieces[i], { ...open[k], duration: 0.35, ease: 'power3.in' }, O));
  tl.to([s1, s2], { opacity: 0, duration: 0.15 }, O)
    .set(hero, { opacity: 1 }, O)
    .fromTo(hero, { scale: 0.5 }, { scale: 1, duration: 0.3, ease: 'power3.out', immediateRender: false }, O)
    .fromTo(one('.bx-shade'), { opacity: 0.85 }, { opacity: 0, duration: 0.4, ease: 'power1.out', immediateRender: false }, O + 0.05);
  // 咆哮:音の輪・破片・強い揺れ
  const T = O + 0.3;
  for (let i = 0; i < 3; i++) {
    const ring = el('tx-roar', front);
    tl.fromTo(ring, { scale: 0.4, opacity: 1 }, { scale: 3.4, opacity: 0, duration: 0.7, ease: 'power2.out', immediateRender: false }, T + i * 0.14);
  }
  tl.to(hero, { scale: 1.07, duration: 0.1, ease: 'power2.out' }, T)
    .to(hero, { scale: 1, duration: 0.6, ease: 'elastic.out(1, 0.35)' }, T + 0.1);
  burst(tl, T, parts, { n: 28, cls: 'bx-p-shard', x: 960, y: 465, rim: [430, 330], dist: [300, 800], dur: 1.0, spin: true, endScale: 0.6 }, effects);
  shake(tl, shaker, T, 1.0, effects, { dur: 0.75 });
}

// ---------- D. オオカミ × 自転車(ロウガライド。2026年12月16日。design/boss-intro-wolf.md):
// 夜空 → 満月が のぼる → 尾根の 影が 遠吠え → 月が タイヤに なる(間)→ 影が 飛び乗る → いっしょに 弧を えがいて 転がりおりる → 紫の 煙 → 着地。
// 文字の 説明は 出さない(発見を こわさない)。色は 紺・紫・月の 白(スポークの 赤は 絵に 合わせる)。ぼかしの filter は 使わない
const WOLF_PATH =
  'M6 214 C20 200 40 196 62 200 C60 172 72 140 94 120 C108 106 118 92 124 72 L122 30 L146 48 ' +
  'C154 42 162 38 170 34 C180 28 188 22 196 16 L210 14 C214 18 213 24 208 26 L190 40 L204 40 ' +
  'C198 50 190 60 178 66 C172 84 178 104 180 124 C182 148 180 168 178 184 L184 214 L166 214 L164 180 ' +
  'C156 186 146 190 138 196 L144 214 L70 214 C50 212 26 214 6 214 Z';
const RIDGE_POINTS = '0,190 180,150 320,120 440,95 560,70 640,92 760,130 900,118 1040,150 1180,135 1340,168 1500,150 1680,185 1920,160';
// 月(= タイヤ)の 中心(1300, 400)・半径 190。影の 足もと(560, 822)= 尾根の いちばん高い所
const MOON = { cx: 1300, cy: 400, r: 190 };
const WOLF_FEET = { x: 560, y: 822 };
// 転がる 道:[秒, 月の 中心 x, y, 大きさ]。影は いつも タイヤの てっぺん(中心 - 182 × 大きさ)に 乗る。
// 影は 遠くへ 跳んだので 0.6倍(大きいままだと 画面の 上から はみ出す)
const ROLL: [number, number, number, number][] = [[wolfTime(2.35), 1300, 400, 1], [wolfTime(2.5), 1140, 400, 1.1], [wolfTime(2.75), 960, 560, 1.4]];
const RIDE_SCALE = 0.6;

function wolfIntro({ tl, fx, front, hero, parts, shaker, effects, later }: IntroContext) {
  const sky = el('wx-sky', fx);
  const stars = Array.from({ length: Math.round(50 * effects.count) }, () => {
    const star = el('wx-star', fx);
    const size = rand(3, 6);
    gsap.set(star, { left: rand(20, 1900), top: rand(20, 700), width: size, height: size });
    return star;
  });
  const moon = el('wx-moon', fx,
    '<i class="wx-glow"></i><i class="wx-face"></i><svg class="wx-tire" viewBox="0 0 380 380">' +
    '<circle cx="190" cy="190" r="176" fill="none" stroke="#17161a" stroke-width="28"/>' +
    '<circle cx="190" cy="190" r="176" fill="none" stroke="#34323a" stroke-width="22" stroke-dasharray="14 9"/>' +
    '<circle cx="190" cy="190" r="158" fill="none" stroke="#b9bfca" stroke-width="7"/>' +
    Array.from({ length: 12 }, (_, i) => {
      const a = (Math.PI * 2 * i) / 12;
      return `<line x1="190" y1="190" x2="${(190 + Math.cos(a) * 155).toFixed(1)}" y2="${(190 + Math.sin(a) * 155).toFixed(1)}" stroke="#d8262f" stroke-width="6" stroke-linecap="round"/>`;
    }).join('') +
    '<circle cx="190" cy="190" r="24" fill="#d8262f" stroke="#17161a" stroke-width="6"/></svg>');
  const glow = moon.querySelector('.wx-glow')!;
  const face = moon.querySelector('.wx-face')!;
  const tire = moon.querySelector('.wx-tire')!;
  const ridge = el('wx-ridge', fx,
    `<svg viewBox="0 0 1920 330" preserveAspectRatio="none"><polygon points="0,330 ${RIDGE_POINTS} 1920,330" fill="#0c1330"/>` +
    `<polyline points="${RIDGE_POINTS}" fill="none" stroke="#c9d6f0" stroke-width="5" stroke-opacity="0.75" stroke-linejoin="round"/></svg>`);
  const wolf = el('wx-wolf', fx, `<svg viewBox="0 0 240 220"><path d="${WOLF_PATH}" fill="#050816"/></svg>`);
  gsap.set(wolf, { transformOrigin: '50% 100%' });

  // 時刻は はじめに 組んだ 速さで 書き、w() で WOLF_TEMPO 倍に のばす(長さは k 倍。着地の 衝撃は 短いまま)
  const w = wolfTime;
  const k = WOLF_TEMPO;
  // 1. 夜空と 星・雪の 尾根
  tl.fromTo([sky, ridge], { opacity: 0 }, { opacity: 1, duration: 0.3 * k, ease: 'power1.out', immediateRender: false }, w(1.25))
    .fromTo(ridge, { y: 60 }, { y: 0, duration: 0.4 * k, ease: 'power2.out', immediateRender: false }, w(1.25));
  stars.forEach((star) => tl.fromTo(star, { opacity: 0 }, { opacity: rand(0.6, 1), duration: 0.3 * k, immediateRender: false }, w(1.3 + rand(0, 0.3))));
  // 2. 尾根の うしろから 満月が のぼる
  tl.fromTo(moon, { y: 430, opacity: 0 }, { y: 0, opacity: 1, duration: 0.5 * k, ease: 'power2.out', immediateRender: false }, w(1.35));
  // 3. 影が 現れて 頭を 上げ、遠吠え(音は useCardBattle が WOLF_HOWL_AT に 鳴らす)。月の 光が ゆっくり 1回 ふくらむ
  tl.fromTo(wolf, { opacity: 0, rotation: 10 }, { opacity: 1, duration: 0.25 * k, immediateRender: false }, w(1.45))
    .to(wolf, { rotation: -3, scaleY: 1.04, duration: 0.35 * k, ease: 'power2.out' }, WOLF_HOWL_AT)
    .fromTo(glow, { scale: 1 }, { scale: 1.3, duration: 0.4 * k, ease: 'sine.inOut', yoyo: true, repeat: 1, immediateRender: false }, WOLF_HOWL_AT);
  for (let i = 0; i < 2; i++) {
    const ring = el('wx-howl', fx);
    gsap.set(ring, { left: WOLF_FEET.x + 85, top: WOLF_FEET.y - 225 });
    tl.fromTo(ring, { scale: 0.4, opacity: 0.7, x: 0, y: 0 }, { scale: 1.8, opacity: 0, x: 90, y: -70, duration: 0.7 * k, ease: 'power1.out', immediateRender: false }, WOLF_HOWL_AT + (0.05 + i * 0.22) * k);
  }
  // 4. 月に スポークと みぞが 出て タイヤになる(このあと 間)
  tl.fromTo(tire, { opacity: 0, scale: 1.15 }, { opacity: 1, scale: 1, duration: 0.25 * k, ease: 'back.out(1.6)', immediateRender: false }, w(2.0))
    .to(face, { opacity: 0.55, duration: 0.25 * k }, w(2.0))
    .to(glow, { opacity: 0.5, duration: 0.25 * k }, w(2.0));
  // 5. 影が 尾根から 跳んで タイヤの てっぺんに 乗る
  const feetOn = (cx: number, cy: number, scale: number) => ({ x: cx - WOLF_FEET.x, y: cy - (MOON.r - 8) * scale - WOLF_FEET.y });
  const onTop = feetOn(MOON.cx, MOON.cy, 1);
  tl.to(wolf, { x: onTop.x, rotation: 0, duration: 0.2 * k, ease: 'power1.inOut' }, w(2.15))
    .to(wolf, { scale: RIDE_SCALE, duration: 0.12 * k, ease: 'power1.out' }, w(2.15))
    .to(wolf, { y: onTop.y - 50, duration: 0.12 * k, ease: 'power2.out' }, w(2.15))
    .to(wolf, { y: onTop.y, duration: 0.08 * k, ease: 'power2.in' }, w(2.27));
  // 6. タイヤ(影が 乗ったまま)が 弧を えがいて まんなかへ 転がりおりる。紫の 煙の 尾
  for (let i = 1; i < ROLL.length; i++) {
    const [t0] = ROLL[i - 1];
    const [t1, cx, cy, scale] = ROLL[i];
    const ease = i === 1 ? 'power1.out' : 'power2.in';
    const feet = feetOn(cx, cy, scale);
    tl.to(moon, { x: cx - MOON.cx, y: cy - MOON.cy, scale, duration: t1 - t0, ease }, t0)
      .to(wolf, { x: feet.x, y: feet.y, scale: RIDE_SCALE * scale, duration: t1 - t0, ease }, t0);
  }
  const trail = Math.round(18 * effects.count);
  for (let i = 0; i < trail; i++) {
    const p = i / trail;
    const [, x0, y0] = ROLL[0];
    const [, x2, y2, s2] = ROLL[2];
    const puff = el('wx-puff', fx);
    gsap.set(puff, { left: x0 + (x2 - x0) * p + 40, top: y0 + (y2 - y0) * p + MOON.r * (1 + (s2 - 1) * p) * 0.8 });
    tl.fromTo(puff, { scale: 0.4, opacity: 0.8 }, { scale: 1.6, opacity: 0, duration: 0.6 * k, ease: 'power1.out', immediateRender: false }, w(2.35 + 0.4 * p));
  }
  // 7. 着地:ぶつかって 紫の 煙が はじけ、タイヤと 影は 煙の中で 消え、ロウガライドの 絵が 現れる
  const T = w(2.75);
  const cloud = el('wx-cloud', front);
  tl.to([moon, wolf], { opacity: 0, duration: 0.12 }, T - 0.03)
    .fromTo(cloud, { scale: 0.5, opacity: 0.9 }, { scale: 1.9, opacity: 0, duration: 0.5, ease: 'power2.out', immediateRender: false }, T)
    .set(hero, { opacity: 0 }, T - 0.05)
    .to(hero, { opacity: 1, duration: 0.2, ease: 'power1.out' }, T - 0.03)
    .fromTo(hero, { scale: 1.12 }, { scale: 1, duration: 0.55, ease: 'elastic.out(1, 0.4)', immediateRender: false }, T);
  burst(tl, T, parts, { n: 40, cls: 'wx-puff', x: HERO.cx, y: HERO.cy, rim: [420, 320], dist: [60, 220], dur: 1.0, endScale: 2.2 }, effects);
  shake(tl, shaker, T, 0.75, effects);

  later.push((at, moveAt) => {
    // タイヤは 間を またいで 回りつづける(shiftChildren では のびないので、のばしたあとの 時刻で 組む)
    const turns = effects.count < 1 ? 0.5 : 1;
    tl.to(tire, { rotation: -180 * turns, duration: at(w(2.35)) - at(w(2.0)), ease: 'sine.in' }, at(w(2.0)))
      .to(tire, { rotation: -180 * turns - 720 * turns, duration: at(w(2.75)) - at(w(2.35)), ease: 'none' }, at(w(2.35)));
    // 星は ゆっくり またたく(1つの 星で 1秒に 1回 以下)
    stars.forEach((star) => {
      const dur = rand(1.2, 2.0);
      const start = at(w(1.6)) + rand(0, 0.6);
      const reps = Math.max(0, Math.floor((moveAt - start) / dur) - 1);
      tl.to(star, { opacity: rand(0.25, 0.45), duration: dur / 2, ease: 'sine.inOut', yoyo: true, repeat: reps * 2 + 1 }, start);
    });
    // ボスが 右へ 移るとき 夜を 消す
    tl.to([sky, ridge, ...stars], { opacity: 0, duration: 0.3, ease: 'power1.in', overwrite: false }, moveAt);
  });
}

// ---------- E. ハチ × ひこうき(ビーグライド。2026年12月16日。design/boss-intro-bee.md「ジェット とっかん」):
// 青空と 雪山 → 左奥の 点 → 白い 影が 手前を 左から右へ 横切る(突風・花びら・飛行機雲)→ 右奥で 旋回して もっと 手前を 右から左へ →
// 正面から まっすぐ 突っこんで ピタッと ホバリング(間)→ すっと 下りて 風の 輪 → 着地。
// 影は 白 + 青の ふち(本物の 絵は 着地まで とっておく)。横切りでは 光らせない・ぼかしの filter は 使わない・文字の 説明も 出さない
const BEE_FILL = '#e8f0ff';
const BEE_LINE = '#2f5fb3';
// 横向きの 影(右向き。1100×400):胴 = 機体(ハチの しま)・右の 丸い 頭・前へ のびる 触角の 先に ジェット・すけた 羽・主翼・尾翼
const BEE_SIDE_SVG =
  `<svg viewBox="0 0 1100 400" fill="${BEE_FILL}" stroke="${BEE_LINE}" stroke-width="9" stroke-linejoin="round" stroke-linecap="round">` +
  // すけた 羽(うしろへ 倒す)
  `<path d="M560 190 C500 60 380 10 300 30 C360 80 440 150 520 200 Z" fill="#f4f9ffaa" stroke-width="6"/>` +
  `<path d="M640 190 C620 70 540 0 470 6 C510 70 560 140 600 200 Z" fill="#f4f9ffaa" stroke-width="6"/>` +
  // 尾翼
  `<path d="M210 200 L120 40 L190 40 L320 190 Z"/>` +
  `<path d="M220 240 L110 300 L180 300 L320 250 Z"/>` +
  // 機体(胴)
  `<path d="M180 220 C200 170 300 160 420 160 L840 160 C930 160 980 190 990 225 C980 262 930 285 840 285 L420 285 C300 285 200 272 180 220 Z"/>` +
  // ハチの しま
  `<path d="M330 165 L360 165 L360 282 L330 282 Z M420 162 L452 162 L452 285 L420 285 Z M510 162 L542 162 L542 285 L510 285 Z" fill="${BEE_LINE}" stroke="none"/>` +
  // 主翼
  `<path d="M520 250 L700 250 L560 380 L470 380 Z"/>` +
  // 頭
  `<circle cx="930" cy="200" r="92"/>` +
  `<path d="M860 150 C900 120 980 130 1010 170" fill="none" stroke-width="16"/>` +
  // 触角 → ジェット
  `<path d="M920 112 C930 70 960 50 990 46 M960 120 C990 96 1020 92 1040 96" fill="none" stroke-width="10"/>` +
  `<rect x="960" y="22" width="110" height="46" rx="22"/><rect x="1010" y="78" width="80" height="38" rx="18"/>` +
  `</svg>`;
// 正面の 影(640×480):丸い 頭・左右へ のびる 主翼・触角の ジェット(まるい 吸いこみ口)。羽は 別の 箱で ふるわせる
// ジェットの 正面(羽根車)。目玉に 見えないように 黒い 丸は 置かず、すじの 入った 輪にする
const beeEngine = (cx: number, cy: number) =>
  `<circle cx="${cx}" cy="${cy}" r="50"/><circle cx="${cx}" cy="${cy}" r="36" fill="#c9d6ea" stroke-width="5"/>` +
  Array.from({ length: 10 }, (_, i) => {
    const a = (Math.PI * 2 * i) / 10;
    return `<line x1="${cx}" y1="${cy}" x2="${(cx + Math.cos(a) * 34).toFixed(1)}" y2="${(cy + Math.sin(a) * 34).toFixed(1)}" stroke-width="4"/>`;
  }).join('') +
  `<circle cx="${cx}" cy="${cy}" r="9" fill="${BEE_LINE}" stroke="none"/>`;
// 正面の 影(640×480):丸い 頭(= 機首)・左右へ のびる 主翼・触角の 先の ジェット・ふさふさの 胸。羽は 別の 箱で ふるわせる
const BEE_FRONT_SVG =
  `<svg viewBox="0 0 640 480" fill="${BEE_FILL}" stroke="${BEE_LINE}" stroke-width="9" stroke-linejoin="round" stroke-linecap="round">` +
  `<path d="M30 300 L250 270 L390 270 L610 300 L610 322 L390 320 L250 320 L30 322 Z"/>` +
  `<path d="M262 236 C240 170 220 120 168 86 M378 236 C400 170 420 120 472 86" fill="none" stroke-width="12"/>` +
  beeEngine(168, 80) + beeEngine(472, 80) +
  `<ellipse cx="320" cy="350" rx="110" ry="86"/>` +
  `<circle cx="320" cy="250" r="112"/>` +
  `<path d="M302 140 L338 140 L332 250 L308 250 Z" fill="${BEE_LINE}" stroke="none"/>` +
  `</svg>`;
const BEE_WING_SVG =
  `<svg viewBox="0 0 280 220"><path d="M270 200 C200 190 60 140 18 70 C0 34 40 10 90 22 C170 44 250 130 270 200 Z" ` +
  `fill="#f4f9ffb0" stroke="${BEE_LINE}" stroke-width="7" stroke-linejoin="round"/>` +
  `<path d="M262 190 C200 150 130 100 70 50 M262 190 C190 170 120 140 60 90" fill="none" stroke="${BEE_LINE}" stroke-width="3" stroke-opacity="0.5"/></svg>`;
const BEE_MOUNTAINS =
  '<svg viewBox="0 0 1920 420" preserveAspectRatio="none">' +
  '<polygon points="0,420 0,230 160,150 300,210 470,90 640,200 780,140 960,240 1120,120 1280,210 1460,70 1640,190 1800,130 1920,180 1920,420" fill="#9fbbe3"/>' +
  '<polygon points="430,120 470,90 515,122 490,135 470,125 450,138" fill="#fff"/>' +
  '<polygon points="1085,148 1120,120 1160,150 1135,160 1120,152 1100,162" fill="#fff"/>' +
  '<polygon points="1415,104 1460,70 1508,108 1480,118 1460,108 1438,120" fill="#fff"/>' +
  '<polygon points="0,420 0,300 220,250 420,300 620,240 840,310 1060,260 1300,320 1520,250 1740,300 1920,270 1920,420" fill="#7fa1d0"/>' +
  '<rect x="0" y="360" width="1920" height="60" fill="#f4f8ff"/></svg>';

/** 横向きの 影の 通り道:[秒(raw), 中心 x, 中心 y, 大きさ(1 = 幅 1100px)] */
type BeePath = [number, number, number, number][];
// 1回目:左奥の 点 → 手前を 左から右へ 下りながら(幅 1100)。2回目:右奥で 小さく 弧 → もっと 手前を 右から左へ 下りながら(幅 1500)。
// どちらも 奥(上)から 来るので、2本の 飛行機雲は 画面の 右寄り(約 1500, 510)で 交わる
const BEE_PASS1: BeePath = [[1.35, 200, 300, 0.03], [1.55, 300, 320, 0.08], [BEE_PASS_AT[0], 960, 430, 1], [1.95, 3200, 760, 1.15]];
const BEE_PASS2: BeePath = [[2.0, 1650, 260, 0.05], [2.08, 1720, 300, 0.07], [2.16, 1650, 340, 0.1], [BEE_PASS_AT[1], 960, 560, 1500 / 1100], [2.5, -1700, 800, 1.55]];

function beeIntro({ tl, fx, front, hero, parts, shaker, effects, later }: IntroContext) {
  const sky = el('bz-sky', fx);
  const mountains = el('bz-mountains', fx, BEE_MOUNTAINS);
  const clouds = [[260, 150, 1], [980, 90, 1.3], [1560, 190, 0.9]].map(([x, y, s]) => {
    const cloud = el('bz-cloud', fx);
    gsap.set(cloud, { left: x, top: y, scale: s });
    return cloud;
  });
  // 1. 青空・雪山・雲
  tl.fromTo([sky, mountains, ...clouds], { opacity: 0 }, { opacity: 1, duration: 0.3, ease: 'power1.out', immediateRender: false }, 1.25)
    .fromTo(mountains, { y: 50 }, { y: 0, duration: 0.4, ease: 'power2.out', immediateRender: false }, 1.25);

  // 横切る 影・飛行機雲・速さの 線・花びら
  const trails: HTMLElement[] = [];
  const pass = (path: BeePath, dir: 1 | -1) => {
    const side = el('bz-side' + (dir < 0 ? ' bz-side--flip' : ''), front, BEE_SIDE_SVG);
    const [t0, x0, y0, s0] = path[0];
    tl.fromTo(side, { x: x0 - 550, y: y0 - 200, scale: s0, opacity: 0 }, { opacity: 1, duration: 0.08, immediateRender: false }, t0);
    for (let i = 1; i < path.length; i++) {
      const [ta] = path[i - 1];
      const [tb, x, y, s] = path[i];
      // 点 → 手前は だんだん 速く(power2.in)、横切った あとは そのまま 抜ける(none)
      const ease = i === path.length - 1 ? 'none' : i === path.length - 2 ? 'power2.in' : 'sine.inOut';
      tl.to(side, { x: x - 550, y: y - 200, scale: s, duration: tb - ta, ease }, ta);
    }
    const tEnd = path[path.length - 1][0];
    tl.set(side, { opacity: 0 }, tEnd);
    // 飛行機雲:手前へ 来た 所から 抜ける 所までの 白い 帯。のびて → 太く うすく なって 残る
    const [tc, xc, yc] = path[path.length - 2];
    const [, xe, ye] = path[path.length - 1];
    const from = { x: xc - (xe - xc) * 0.45, y: yc - (ye - yc) * 0.45 };
    const to = { x: dir > 0 ? 1980 : -60, y: yc + ((ye - yc) * ((dir > 0 ? 1980 : -60) - xc)) / (xe - xc) };
    const trail = el('bz-trail', fx);
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    gsap.set(trail, { left: from.x, top: from.y, width: length, rotation: (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI, transformOrigin: '0% 50%' });
    tl.fromTo(trail, { scaleX: 0, scaleY: 1, opacity: 0.95 }, { scaleX: 1, duration: tEnd - tc + 0.12, ease: 'power1.in', immediateRender: false }, tc - 0.12)
      .to(trail, { scaleY: 2.6, opacity: 0.5, duration: 0.8, ease: 'power1.out' }, tEnd);
    trails.push(trail);
    // 速さの 線(白い 細い 帯が 一瞬で 走る)
    const lines = Math.round(12 * effects.count);
    for (let i = 0; i < lines; i++) {
      const line = el('bz-line', front);
      const width = rand(300, 700);
      gsap.set(line, { top: yc + rand(-260, 260), width, height: rand(4, 9), left: 0 });
      const t = tc + rand(-0.1, 0.08);
      tl.fromTo(line, { x: dir > 0 ? -width : 1920, opacity: 0.9 }, { x: dir > 0 ? 1920 : -width, duration: rand(0.16, 0.26), ease: 'none', immediateRender: false }, t)
        .set(line, { opacity: 0 }, '>');
    }
    // 突風:横だけの 小さな 揺れと、花びら・葉が 同じ 向きへ 流れる
    if (effects.shake >= 1) shake(tl, shaker, tc, 0.45, effects, { xOnly: true, dur: 0.35, max: 22 });
    const petals = Math.round(30 * effects.count);
    for (let i = 0; i < petals; i++) {
      const p = el('bx-p ' + (i % 3 === 2 ? 'bz-leaf' : 'bz-petal'), parts);
      const start = dir > 0 ? rand(-220, 700) : rand(1220, 2140);
      const at = tc + rand(-0.04, 0.22);
      const d = rand(0.9, 1.4);
      gsap.set(p, { left: start, top: rand(120, 1000) });
      tl.fromTo(p, { x: 0, y: 0, rotation: rand(0, 360), opacity: 1, scale: rand(0.7, 1.3) },
        { x: dir * rand(900, 1700), y: rand(-160, 240), rotation: `+=${dir * rand(360, 900)}`, duration: d, ease: 'power2.out', immediateRender: false }, at)
        .to(p, { opacity: 0, duration: d * 0.4, ease: 'power1.in' }, at + d * 0.6);
    }
  };
  pass(BEE_PASS1, 1);
  pass(BEE_PASS2, -1);

  // 正面から 突っこんで くる → ピタッ(少し 大きく 行きすぎて もどる)
  const bee = el('bz-front', front, BEE_FRONT_SVG);
  const wings = [el('bz-wing bz-wing--l', bee, BEE_WING_SVG), el('bz-wing bz-wing--r', bee, BEE_WING_SVG)];
  const stopAt = BEE_HOVER_AT;
  tl.fromTo(bee, { x: 0, y: -80, scale: 30 / 640, opacity: 0 }, { opacity: 1, duration: 0.08, immediateRender: false }, 2.65)
    .to(bee, { y: 0, scale: 1.06, duration: stopAt - 0.07 - 2.65, ease: 'power3.in' }, 2.65)
    .to(bee, { scale: 1, duration: 0.07, ease: 'power2.out' }, stopAt - 0.07);
  // ピタッの 空気の 輪(光らない)
  const brake = el('bz-ring', front);
  tl.fromTo(brake, { scale: 0.5, opacity: 0.8 }, { scale: 1.6, opacity: 0, duration: 0.45, ease: 'power2.out', immediateRender: false }, stopAt);

  // 着地:すっと 下りて 風の 輪が はじけ、影が 消えて ビーグライドの 絵が 現れる
  const T = 3.35;
  tl.to(bee, { y: 40, duration: T - 3.0, ease: 'power2.in' }, 3.0)
    .to(bee, { opacity: 0, duration: 0.12 }, T - 0.03)
    .set(hero, { opacity: 0 }, T - 0.05)
    .to(hero, { opacity: 1, duration: 0.2, ease: 'power1.out' }, T - 0.03)
    .fromTo(hero, { scale: 1.12 }, { scale: 1, duration: 0.55, ease: 'elastic.out(1, 0.4)', immediateRender: false }, T);
  for (let i = 0; i < 2; i++) {
    const ring = el('bz-wind', front);
    tl.fromTo(ring, { scale: 0.4, opacity: 0.9 }, { scale: 2.6, opacity: 0, duration: 0.7, ease: 'power2.out', immediateRender: false }, T + i * 0.12);
  }
  burst(tl, T, parts, { n: 26, cls: 'bz-petal', x: HERO.cx, y: HERO.cy, rim: [420, 320], dist: [160, 520], dur: 1.2, spin: true, endScale: 0.6 }, effects);
  burst(tl, T, parts, { n: 14, cls: 'bz-leaf', x: HERO.cx, y: HERO.cy, rim: [420, 320], dist: [160, 520], dur: 1.2, spin: true, endScale: 0.6 }, effects);
  shake(tl, shaker, T, 0.75, effects);

  later.push((at, moveAt) => {
    // ホバリング:間を またいで 上下に ふわふわ・羽が 細かく ふるえる(着地まで)
    // ふわふわは 間の あいだだけ(下りる 動きと 同じ y を 取り合わない)。上下 1往復 約0.3秒・かならず 元の 高さで 終わる
    const hoverFrom = at(stopAt);
    const bobSpan = at(3.0) - hoverFrom;
    const bobs = Math.max(2, Math.round(bobSpan / 0.3) * 2);
    tl.to(bee, { y: -14, duration: bobSpan / bobs, ease: 'sine.inOut', yoyo: true, repeat: bobs - 1 }, hoverFrom);
    // 羽は 突っこんで くる 途中から 着地まで ふるえる(光らない。「動きを減らす」では ゆっくり)
    const flap = effects.count < 1 ? 0.09 : 0.035;
    const flapFrom = at(2.75);
    const flaps = Math.floor((at(T) - flapFrom) / flap) | 1;
    tl.fromTo(wings[0], { rotation: 0 }, { rotation: -16, duration: flap, ease: 'sine.inOut', yoyo: true, repeat: flaps, immediateRender: false }, flapFrom)
      .fromTo(wings[1], { rotation: 0 }, { rotation: 16, duration: flap, ease: 'sine.inOut', yoyo: true, repeat: flaps, immediateRender: false }, flapFrom);
    // 雲は ゆっくり 流れる
    clouds.forEach((cloud, i) => tl.to(cloud, { x: -60 - i * 30, duration: moveAt - at(1.25), ease: 'none' }, at(1.25)));
    // ボスが 右へ 移るとき 青空を 消す
    tl.to([sky, mountains, ...clouds, ...trails], { opacity: 0, duration: 0.3, ease: 'power1.in', overwrite: false }, moveAt);
  });
}

// ---------- 共通(個別の演出がないボス):金の光が まんなかへ 集まる → 光の球 → 丸く 開いて 姿が出る
function commonIntro({ tl, fx, hero, one, shaker, effects }: IntroContext) {
  const tint = el('cx-tint', fx);
  tl.fromTo(tint, { opacity: 0 }, { opacity: 1, duration: 0.3, immediateRender: false }, 1.25);
  const n = 20;
  for (let i = 0; i < n; i++) {
    const ray = el('cx-ray', fx, '<i></i>');
    gsap.set(ray, { rotation: (360 / n) * i + rand(-6, 6) });
    tl.fromTo(ray.firstElementChild, { x: 1300, opacity: 1, scaleX: 0.4 }, { x: 60, scaleX: 1, duration: 0.45, ease: 'power3.in', immediateRender: false }, 1.35 + rand(0, 0.3))
      .to(ray.firstElementChild, { opacity: 0, duration: 0.1 }, '>');
  }
  const orb = el('cx-orb', fx);
  tl.fromTo(orb, { scale: 0, opacity: 1 }, { scale: 1.3, duration: 0.4, ease: 'power2.in', immediateRender: false }, 1.75)
    .to(orb, { scale: 3, opacity: 0, duration: 0.3, ease: 'power2.out' }, 2.15);
  shake(tl, shaker, 1.6, 0.3, effects, { flat: true, dur: 0.5, max: 18 });
  const T = 2.15;
  const frame = one('.bx-frame');
  tl.set(hero, { opacity: 1 }, T)
    .fromTo(frame, { clipPath: 'circle(0% at 50% 50%)' }, { clipPath: 'circle(75% at 50% 50%)', duration: 0.35, ease: 'power3.out', immediateRender: false }, T)
    .fromTo(hero, { scale: 1.2 }, { scale: 1, duration: 0.5, ease: 'elastic.out(1, 0.4)', immediateRender: false }, T)
    .set(frame, { clipPath: 'none' }, T + 0.36);
  shake(tl, shaker, T + 0.05, 0.8, effects);
}

const INTROS: Record<BossIntroStyle, (context: IntroContext) => void> = { lion: lionIntro, dolphin: dolphinIntro, trex: trexIntro, wolf: wolfIntro, bee: beeIntro, common: commonIntro };

export function BossEncounter({ player, cpu, step }: { player: Monster; cpu: Monster; step: EncounterStep }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const style = bossIntroStyle(cpu);

  useGSAP(() => {
    const root = rootRef.current;
    if (!root) return;
    const one = (selector: string) => root.querySelector(selector)!;
    const all = (selector: string) => [...root.querySelectorAll(selector)];
    const reduced = prefersReducedMotion();
    const effects: Fx = { shake: reduced ? 0.3 : 1, count: reduced ? 0.5 : 1, flash: !reduced };
    const shaker = one('.bx-shaker');
    const hero = one('.bx-hero');
    const fx = one('.bx-fx');
    const front = one('.bx-front');
    const parts = one('.bx-parts');
    const flash = one('.bx-flash');
    const times = bossIntroTimes(style);
    const { land: L, name: N, move: M, player: P, vs: V, out: O } = times.raw;
    const tl = gsap.timeline();

    // ---- ① 警告(0.0〜)
    tl.to(one('.bx-dark'), { opacity: 0.92, duration: 0.25, ease: 'power1.out' }, 0);
    // 赤い ふちが 2回 ゆっくり 脈打つ(点滅にしない)
    tl.fromTo(one('.bx-vignette'), { opacity: 0 }, { opacity: 0.95, duration: 0.25, ease: 'sine.out', immediateRender: false }, 0.2)
      .to(one('.bx-vignette'), { opacity: 0.35, duration: 0.3, ease: 'sine.inOut' }, 0.45)
      .to(one('.bx-vignette'), { opacity: 0.95, duration: 0.25, ease: 'sine.inOut' }, 0.75)
      .to(one('.bx-vignette'), { opacity: 0, duration: 0.35, ease: 'sine.in' }, 1.15)
      // x: 0 も 書く(CSS の translateX(±105%) を GSAP が px の x として 読みこまないように。EncounterIntro と同じ)
      .fromTo(one('.bx-band--top'), { x: 0, xPercent: -105 }, { xPercent: 0, duration: 0.3, ease: 'power4.out', immediateRender: false }, 0.2)
      .fromTo(one('.bx-band--bottom'), { x: 0, xPercent: 105 }, { xPercent: 0, duration: 0.3, ease: 'power4.out', immediateRender: false }, 0.2)
      .fromTo(one('.bx-sign'), { scale: 0, rotation: -25 }, { scale: 1, rotation: 0, duration: 0.4, ease: 'back.out(2.4)', immediateRender: false }, 0.32)
      .to(one('.bx-sign'), { scale: 1.1, duration: 0.25, ease: 'sine.inOut', yoyo: true, repeat: 1 }, 0.8)
      .fromTo(one('.bx-warntext'), { scale: 2.8, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.2, ease: 'power4.in', immediateRender: false }, 0.45)
      .to(one('.bx-warntext'), { scaleX: 1.08, scaleY: 0.86, duration: 0.07 }, 0.65)
      .to(one('.bx-warntext'), { scaleX: 1, scaleY: 1, duration: 0.45, ease: 'elastic.out(1, 0.4)' }, 0.72);
    shake(tl, shaker, 0.65, 0.45, effects);
    // 警告が はける
    tl.to(one('.bx-band--top'), { xPercent: 105, duration: 0.25, ease: 'power3.in' }, BOSS_WARNING_EXIT)
      .to(one('.bx-band--bottom'), { xPercent: -105, duration: 0.25, ease: 'power3.in' }, BOSS_WARNING_EXIT)
      .to(all('.bx-sign, .bx-warntext'), { scale: 0.5, opacity: 0, duration: 0.2, ease: 'power2.in' }, BOSS_WARNING_EXIT);

    // ---- ③ ボスごとの登場
    const later: IntroContext['later'] = [];
    INTROS[style]({ tl, one, fx, front, hero, parts, shaker, effects, later });

    // ---- ② 着地の共通(衝撃・後光・集中線・金の粒)
    tl.fromTo(one('.bx-rays'), { opacity: 0, scale: 0.3 }, { opacity: 1, scale: 1, duration: 0.5, ease: 'back.out(1.5)', immediateRender: false }, L)
      .fromTo(one('.bx-lines'), { opacity: 0, scale: 1.5 }, { opacity: 1, scale: 1, duration: 0.4, ease: 'power2.out', immediateRender: false }, L)
      .fromTo(all('.bx-ring'), { scale: 0.3, opacity: 1 }, { scale: 2.4, opacity: 0, duration: 0.8, ease: 'power2.out', stagger: 0.15, immediateRender: false }, L);
    if (effects.flash) tl.fromTo(flash, { opacity: 0.55 }, { opacity: 0, duration: 0.35, ease: 'power1.in', immediateRender: false }, L);
    burst(tl, L, parts, { n: 30, cls: 'bx-p-star', html: '✦', x: HERO.cx, y: HERO.cy, rim: [440, 340], dist: [120, 480], dur: 1.1, spin: true }, effects);

    // ---- ④ 名前の発表
    tl.fromTo(one('.bx-crownrow'), { opacity: 0 }, { opacity: 1, duration: 0.01, immediateRender: false }, N)
      .fromTo(one('.bx-crown'), { y: -260, rotation: -25 }, { y: 0, rotation: 0, duration: 0.3, ease: 'back.out(2)', immediateRender: false }, N)
      .fromTo(one('.bx-bossword'), { scale: 3, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.18, ease: 'power4.in', immediateRender: false }, N + 0.08)
      .fromTo(one('.bx-name b'), { scale: 2.8, opacity: 0, y: -60 }, { scale: 1, opacity: 1, y: 0, duration: 0.24, ease: 'power4.in', immediateRender: false }, N + 0.2)
      .to(one('.bx-name b'), { scaleX: 1.1, scaleY: 0.84, duration: 0.07 }, N + 0.44)
      .to(one('.bx-name b'), { scaleX: 1, scaleY: 1, duration: 0.5, ease: 'elastic.out(1, 0.4)' }, N + 0.51)
      // 光沢が 文字を 横切る
      .set(one('.bx-name i'), { opacity: 1 }, N + 0.5)
      .fromTo(one('.bx-name i'), { backgroundPosition: '120% 0' }, { backgroundPosition: '-20% 0', duration: 0.6, ease: 'power2.inOut', immediateRender: false }, N + 0.55);
    shake(tl, shaker, N + 0.44, 0.42, effects);
    burst(tl, N + 0.44, parts, { n: 18, cls: 'bx-p-star', html: '✦', x: 960, y: 870, spread: 380, dist: [80, 260], dur: 0.8, angle: [-Math.PI, 0] }, effects);

    // ---- ⑤ ボスが 右へ → 自分が 左から → VS
    tl.to(one('.bx-title'), { opacity: 0, scale: 1.15, duration: 0.25, ease: 'power2.in' }, M)
      .to(hero, { x: HERO.toX, y: HERO.toY, scale: HERO.toScale, duration: 0.45, ease: 'power3.inOut' }, M)
      .to(one('.bx-rays'), { scale: 0.8, duration: 0.45 }, M)
      .fromTo(one('.bx-side--boss'), { opacity: 0, xPercent: 40 }, { opacity: 1, xPercent: 0, duration: 0.4, ease: 'power3.out', immediateRender: false }, M + 0.1)
      .fromTo(one('.bx-badge'), { opacity: 0, scale: 0.3, y: 40 }, { opacity: 1, scale: 1, y: 0, duration: 0.35, ease: 'back.out(2.2)', immediateRender: false }, M + 0.35)
      .fromTo(one('.bx-head'), { opacity: 0, y: -120 }, { opacity: 1, y: 0, duration: 0.35, ease: 'back.out(1.8)', immediateRender: false }, M + 0.3);
    const meBox = one('.bx-me');
    const me = one('.bx-me .cb-encounter__fighter');
    tl.set(meBox, { opacity: 1 }, P)
      .fromTo(one('.bx-side--me'), { opacity: 0, xPercent: -40 }, { opacity: 1, xPercent: 0, duration: 0.4, ease: 'power3.out', immediateRender: false }, P)
      .fromTo(me, { opacity: 1, x: -1100, skewX: -18, rotation: -6 }, { x: 0, skewX: 0, rotation: 0, duration: 0.45, ease: 'power4.out', immediateRender: false }, P)
      .to(me, { scaleX: 0.88, scaleY: 1.12, duration: 0.08 }, P + 0.45)
      .to(me, { scaleX: 1, scaleY: 1, duration: 0.5, ease: 'elastic.out(1, 0.4)' }, P + 0.53)
      .fromTo(all('.bx-me .cb-encounter__ring'), { scale: 0.3, opacity: 1 }, { scale: 1.9, opacity: 0, duration: 0.7, ease: 'power2.out', stagger: 0.15, immediateRender: false }, P + 0.45)
      .fromTo(one('.bx-me .cb-encounter__rays'), { opacity: 0, scale: 0.4 }, { opacity: 1, scale: 1, duration: 0.5, ease: 'back.out(1.6)', immediateRender: false }, P + 0.5)
      .fromTo(one('.bx-me .cb-encounter__plate'), { opacity: 0, y: 40, scale: 0.6 }, { opacity: 1, y: 0, scale: 1, duration: 0.4, ease: 'back.out(2)', immediateRender: false }, P + 0.6);
    shake(tl, shaker, P + 0.45, 0.25, effects);
    burstEls(tl, P + 0.45, all('.bx-me .cb-encounter__spark'), [200, 380], 0.8);

    const vs = one('.bx-vs');
    const bolt = one('.bx-bolt polyline');
    const boltLength = 1300;
    tl.set(vs, { opacity: 1 }, V)
      .fromTo(one('.bx-vs__v'), { x: -1000, rotation: -35, scale: 2.4 }, { x: 0, rotation: 0, scale: 1, duration: 0.26, ease: 'power4.in', immediateRender: false }, V)
      .fromTo(one('.bx-vs__s'), { x: 1000, rotation: 35, scale: 2.4 }, { x: 0, rotation: 0, scale: 1, duration: 0.26, ease: 'power4.in', immediateRender: false }, V)
      .fromTo(vs, { scale: 1.6 }, { scale: 1, duration: 0.55, ease: 'elastic.out(1, 0.3)', immediateRender: false }, V + 0.26)
      // 稲妻が まんなかを 上から下へ 走る(1回だけ。点滅させない)
      .set(one('.bx-bolt'), { opacity: 1 }, V + 0.22)
      .fromTo(bolt, { strokeDasharray: boltLength, strokeDashoffset: boltLength }, { strokeDashoffset: 0, duration: 0.12, ease: 'power1.in', immediateRender: false }, V + 0.18)
      .to(one('.bx-bolt'), { opacity: 0, duration: 0.5, ease: 'power2.in' }, V + 0.45)
      .fromTo(all('.bx-shock'), { scale: 0.2, opacity: 1 }, { scale: 3.6, opacity: 0, duration: 0.85, ease: 'power2.out', stagger: 0.1, immediateRender: false }, V + 0.26)
      .to(meBox, { x: 60, rotation: 4, duration: 0.15, ease: 'power2.out', yoyo: true, repeat: 1 }, V + 0.26)
      .to(hero, { x: HERO.toX - 60, rotation: -4, duration: 0.15, ease: 'power2.out', yoyo: true, repeat: 1 }, V + 0.26)
      .to(vs, { scale: 1.08, duration: 0.3, ease: 'sine.inOut', yoyo: true, repeat: 1 }, V + 0.8);
    if (effects.flash) tl.fromTo(flash, { opacity: 0.75 }, { opacity: 0, duration: 0.3, ease: 'power1.in', immediateRender: false }, V + 0.26);
    shake(tl, shaker, V + 0.26, 0.95, effects);
    burst(tl, V + 0.26, parts, { n: 34, cls: 'bx-p-star', html: '✦', x: 960, y: 515, dist: [320, 760], dur: 1.1, spin: true }, effects);

    // ---- はける → パック選び
    tl.to(meBox, { x: -1300, rotation: -10, duration: 0.4, ease: 'power3.in' }, O)
      .to(hero, { x: HERO.toX + 1300, rotation: 10, duration: 0.4, ease: 'power3.in' }, O)
      .to(vs, { scale: 2.6, opacity: 0, duration: 0.4, ease: 'power2.in' }, O)
      .to(all('.bx-side, .bx-head, .bx-copy-area, .bx-lines, .bx-fx, .bx-front'), { opacity: 0, duration: 0.35, ease: 'power1.in' }, O + 0.05)
      .to(one('.bx-dark'), { opacity: 0, duration: 0.4, ease: 'power1.in' }, O + 0.1);

    // ---- 間(ため)を のばす(依頼者:ふつうの速さだと 早くて 分かりづらい)。動きの速さは 変えず、場面の 切れめで 止まって 見せる。
    // shiftChildren は その時刻より あとに 始まる 動きを ずらす(あとの 切れめから 順に)
    [...times.gaps].sort((a, b) => b[0] - a[0]).forEach(([t, amount]) => tl.shiftChildren(amount, false, t));
    const { at } = times;
    const end = at(O) + 0.5;
    // ずっと続く動き(のばしたあとの 時刻で)
    const warnFor = at(BOSS_WARNING_EXIT) + 0.3 - 0.2;
    tl.fromTo(one('.bx-band--top span'), { x: 0 }, { x: (-700 * warnFor) / 1.3, duration: warnFor, ease: 'none', immediateRender: false }, 0.2)
      .fromTo(one('.bx-band--bottom span'), { x: -1400 }, { x: -1400 + (700 * warnFor) / 1.3, duration: warnFor, ease: 'none', immediateRender: false }, 0.2)
      .to(one('.bx-rays'), { rotation: (360 * (end - at(L))) / 14, duration: end - at(L), ease: 'none' }, at(L))
      .to(one('.bx-lines'), { rotation: (-360 * (end - at(L))) / 30, duration: end - at(L), ease: 'none' }, at(L))
      .to(one('.bx-me .cb-encounter__rays'), { rotation: (-360 * (end - at(P))) / 10, duration: end - at(P), ease: 'none' }, at(P));
    shake(tl, shaker, 0.75, 0.32, effects, { flat: true, dur: at(BOSS_WARNING_EXIT) - 0.75 + 0.1, max: 26 }); // 地鳴り
    later.forEach((build) => build(at, at(M)));

    // 足した粒・板を 片づける(飛ばしたとき・StrictMode の 2回目の前)
    return () => [fx, front, parts].forEach((layer) => layer.replaceChildren());
  }, { scope: rootRef, dependencies: [] });

  const theme = getAttributeTheme(cpu.attribute);
  const playerTheme = getAttributeTheme(player.attribute);
  const copy = bossEncounterCopy(step, player, cpu);
  const copyShown = step === 'player' || step === 'vs' || step === 'out';
  // 長い名前は 字を小さく(1700px に おさめる)
  const nameStyle = { fontSize: `${Math.min(150, Math.floor(1700 / Math.max(1, [...cpu.name].length)))}px` } as CSSProperties;
  return (
    <div ref={rootRef} className={`bx bx--${style} cb-type-${theme}`} data-testid="encounter" data-boss-style={style} aria-label="ボスの エンカウント">
      <div className="bx-shaker">
        <span className="bx-dark" aria-hidden="true" />
        <span className={`bx-side bx-side--me cb-type-${playerTheme}`} aria-hidden="true" />
        <span className="bx-side bx-side--boss" aria-hidden="true" />
        <div className="bx-fx" aria-hidden="true" />
        <span className="bx-lines" aria-hidden="true" />
        <div className="bx-hero" aria-hidden="true">
          <span className="bx-rays" />
          <span className="bx-ring" />
          <span className="bx-ring bx-ring--2" />
          <div className="bx-frame">
            <img src={cpu.image} alt="" draggable={false} />
            <span className="bx-shade" />
          </div>
          <div className="bx-badge"><svg viewBox="0 0 120 90">{CROWN_PATHS}</svg><b>BOSS</b></div>
        </div>
        <div className="bx-front" aria-hidden="true" />
        <div className="bx-me" aria-hidden="true"><Fighter monster={player} side="player" /></div>
        <span className="bx-shock" aria-hidden="true" />
        <span className="bx-shock" aria-hidden="true" />
        <span className="bx-shock" aria-hidden="true" />
        <svg className="bx-bolt" viewBox="0 0 1920 1080" aria-hidden="true">
          <polyline points="1000,-20 930,170 1010,300 920,470 1005,620 925,790 990,930 950,1100" fill="none" stroke="#fffbe0" strokeWidth="16" strokeLinejoin="bevel" />
        </svg>
        <div className="bx-vs" aria-hidden="true"><b className="bx-vs__v">V</b><b className="bx-vs__s">S</b></div>
        <div className="bx-title" aria-hidden="true">
          <div className="bx-crownrow"><svg className="bx-crown" viewBox="0 0 120 90">{CROWN_PATHS}</svg><span className="bx-bossword">BOSS</span></div>
          <div className="bx-name" style={nameStyle}><b>{cpu.name}</b><i>{cpu.name}</i></div>
        </div>
        <div className="bx-parts" aria-hidden="true" />
        <div className="bx-head" aria-hidden="true"><span>さいしゅう けっせん</span></div>
        <div className="bx-copy-area">
          {/* key で出しなおして、1回ずつ はねて出る。警告と 名前の段は 大きな字で見せるので、読み上げ だけ */}
          <p key={copy} className={copyShown ? 'bx-copy' : 'bx-copy bx-copy--hidden'} role="status" aria-live="assertive" data-testid="encounter-copy">{copy}</p>
        </div>
        <div className="bx-warn" aria-hidden="true">
          <div className="bx-band bx-band--top"><span>{'WARNING ⚠ ボス せっきん ⚠ '.repeat(8)}</span></div>
          <div className="bx-band bx-band--bottom"><span>{'⚠ WARNING ⚠ ボス せっきん '.repeat(8)}</span></div>
          <div className="bx-sign"><b>!</b></div>
          <div className="bx-warntext">ボスが くるぞ！！</div>
        </div>
      </div>
      <span className="bx-vignette" aria-hidden="true" />
      <span className="bx-flash" aria-hidden="true" />
    </div>
  );
}
