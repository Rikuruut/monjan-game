'use strict';
// ボスの登場演出の試作(2026年12月13日。本編から独立)。
// - どの見本も 1本の GSAP タイムライン(master)で組む。速さ・一時停止・途中から再生は master を動かすだけ
// - 粒や揺れの乱れは 種(seed)つきの乱数で決めるので、何回 組み直しても 同じ動きになる(途中から再生 = 組み直して その時刻へ)
// - ボスの見分けは 本編と同じく モンスターの id(MON-0007 など)。知らない id のボスは 共通の演出
// - 音は まだ入れない(依頼者:あとで)

const BASE = '../battle/public';
const TYPE_COLOR = { fire: '#ff6a00', water: '#1a8fe8', nature: '#5cc23a', light: '#ffd23f', thunder: '#eef23a', dark: '#7b4fd8', wind: '#7ad9b8', earth: '#b0844f', neutral: '#ff9f1c' };
// 自分のモンスター(見本。本編では 子供が作ったモンスター)
const PLAYER = { name: 'ビーセルガ', attr: '雷', type: 'thunder', img: BASE + '/monsters/round1/round1_bee_battery.png' };
// 名前・タイプは battle/public/data/monsters/ の JSON と同じ(本編では monster.name を使う)
const CASES = [
  { key: 'normal', label: 'いまの 通常戦', cpu: { id: 'MON-0011', name: 'キランプ', attr: '水', type: 'water', img: BASE + '/monsters/round1/round1_orca_speaker.png' } },
  { key: 'boss', label: 'ライオン × 車', cpu: { id: 'MON-0007', name: 'ブロロオン', attr: '火', type: 'fire', img: BASE + '/monsters/boss_lion_car.png' } },
  { key: 'boss', label: 'イルカ × 傘', cpu: { id: 'MON-0008', name: 'アンブレルカ', attr: '水', type: 'water', img: BASE + '/monsters/boss_dolphin_umbrella.png' } },
  { key: 'boss', label: 'ティラノ × はさみ', cpu: { id: 'MON-0009', name: 'ジョキザウルス', attr: '無', type: 'neutral', img: BASE + '/monsters/boss_trex_scissors.png' } },
  { key: 'boss', label: '共通(オオカミ × 人形)', cpu: { id: 'MON-0013', name: 'ガルルモフガ', attr: '闇', type: 'dark', img: BASE + '/monsters/boss_wolf_doll.png' } },
];
// ボスごとの登場のしかた(id で決める。ここに ないボスは common)
const BOSS_STYLE = { 'MON-0007': 'lion', 'MON-0008': 'dolphin', 'MON-0009': 'trex' };

const $ = (id) => document.getElementById(id);
const scene = $('scene');
const S = { shake: 1, count: 1, flash: true }; // 強さ・動きを減らす で 変わる
let choice = 1;
let master = null;
let markers = [];
let R = Math.random;

// 種つきの乱数(mulberry32)
function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = (a, b) => a + R() * (b - a);

function el(cls, parent, html) {
  const e = document.createElement('div');
  e.className = cls;
  if (html != null) e.innerHTML = html;
  parent.appendChild(e);
  return e;
}

// 揺れ:本編の shake.ts(揺れ = maxX × trauma²、trauma は 1秒に 1.6 減る)を 時刻つきの小さな tween に ならべたもの
function shake(tl, target, t, trauma, opts = {}) {
  const max = (opts.max || 34) * S.shake;
  if (max <= 0) return;
  const step = 0.045;
  const dur = opts.dur || trauma / 1.6;
  const n = Math.max(2, Math.round(dur / step));
  for (let i = 0; i < n; i++) {
    const tr = opts.flat ? trauma : trauma * (1 - i / n);
    const a = max * tr * tr;
    tl.to(target, { x: rand(-1, 1) * a, y: rand(-1, 1) * a * 0.65, rotation: rand(-1, 1) * a * 0.035, duration: step, ease: 'sine.inOut' }, t + i * step);
  }
  tl.to(target, { x: 0, y: 0, rotation: 0, duration: step }, t + n * step);
}

// 粒:x, y から 四方(または angle の はんい)へ はじける。gravity で 落ちる
function burst(tl, t, parent, o) {
  const n = Math.round(o.n * S.count);
  for (let i = 0; i < n; i++) {
    const p = el('p ' + o.cls, parent, o.html || null);
    const ang = o.angle ? rand(o.angle[0], o.angle[1]) : rand(0, Math.PI * 2);
    const far = rand(o.dist[0], o.dist[1]);
    const d = o.dur * rand(0.7, 1);
    // rim:[横, 縦] の だ円の ふちから 出す(顔に かぶらないように)
    const x = o.x + (o.spread ? rand(-o.spread, o.spread) : 0) + (o.rim ? Math.cos(ang) * o.rim[0] : 0);
    const y0 = o.y + (o.rim ? Math.sin(ang) * o.rim[1] : 0);
    const delay = o.stagger ? rand(0, o.stagger) : 0;
    gsap.set(p, { left: x, top: y0 });
    const s0 = (o.scale || 1) * rand(0.6, 1.3);
    tl.fromTo(p, { x: 0, y: 0, scale: s0, opacity: 1, rotation: o.spin ? rand(-90, 90) : 0 },
      { x: Math.cos(ang) * far, duration: d, ease: 'power3.out', immediateRender: false,
        rotation: o.spin ? rand(-540, 540) : 0 }, t + delay);
    if (o.gravity) {
      const peak = Math.sin(ang) * far;
      tl.to(p, { y: peak, duration: d * 0.45, ease: 'power2.out' }, t + delay)
        .to(p, { y: peak + o.gravity, duration: d * 0.55, ease: 'power2.in' }, t + delay + d * 0.45);
    } else {
      tl.to(p, { y: Math.sin(ang) * far + (o.fall || 0), duration: d, ease: 'power3.out' }, t + delay);
    }
    tl.to(p, { opacity: 0, scale: s0 * (o.endScale ?? 0.2), duration: d * 0.45, ease: 'power1.in' }, t + delay + d * 0.55);
  }
}

// 本編の burst(すでにある ✦ を まんなかから はじく)
function burstEls(tl, t, els, dist, duration) {
  els.forEach((spark) => {
    const angle = rand(0, Math.PI * 2);
    const far = rand(dist[0], dist[1]);
    tl.fromTo(spark, { x: 0, y: 0, scale: rand(0.6, 1.4), rotation: 0, opacity: 1 },
      { x: Math.cos(angle) * far, y: Math.sin(angle) * far, rotation: rand(-180, 180), scale: 0, opacity: 0, duration: duration * rand(0.7, 1), ease: 'power3.out', immediateRender: false }, t);
  });
}

const fighterHTML = (m, side) => `
  <div class="cb-encounter__fighter cb-encounter__fighter--${side}" style="--type-color:${TYPE_COLOR[m.type]}">
    <span class="cb-encounter__rays"></span><span class="cb-encounter__ring"></span><span class="cb-encounter__ring cb-encounter__ring--2"></span>
    <img class="cb-encounter__image" src="${m.img}" alt="">
    <span class="cb-encounter__sparks">${'<i class="cb-encounter__spark">✦</i>'.repeat(14)}</span>
    <span class="cb-encounter__plate"><b>${m.name}</b><small>${m.attr}タイプ</small></span>
  </div>`;

// ==================================================================
// いまの 通常戦(EncounterIntro.tsx の 段ごとの timeline を 1本に つないだもの。時刻は timings.ts の CARD_ENCOUNTER_*)
// ==================================================================
function buildNormal(cpu) {
  scene.innerHTML = `
  <div class="cb-encounter">
    <div class="cb-encounter__stage">
      <span class="cb-encounter__dim"></span><span class="cb-encounter__lines"></span>
      <span class="cb-encounter__bar cb-encounter__bar--top"><i class="cb-encounter__shine"></i></span>
      <span class="cb-encounter__bar cb-encounter__bar--bottom"><i class="cb-encounter__shine"></i></span>
      <div class="cb-encounter__band">
        <span class="cb-encounter__trail"></span>
        ${fighterHTML(PLAYER, 'player')}
        <span class="cb-encounter__vs"><span class="cb-encounter__shock"></span><span class="cb-encounter__shock"></span>
          <b class="cb-encounter__vs-v">V</b><b class="cb-encounter__vs-s">S</b>
          <span class="cb-encounter__vs-sparks">${'<i class="cb-encounter__vs-spark">✦</i>'.repeat(20)}</span></span>
        ${fighterHTML(cpu, 'cpu')}
      </div>
      <div class="cb-encounter__copy-area">
        <p class="cb-encounter__copy" data-c="cpu">あいての ${cpu.name} が あらわれた！</p>
        <p class="cb-encounter__copy" data-c="player">いけっ！ ${PLAYER.name}！</p>
        <p class="cb-encounter__copy" data-c="vs">バトル スタート！</p>
      </div>
    </div>
    <span class="cb-encounter__flash"></span>
  </div>`;
  const q = (s) => [...scene.querySelectorAll(s)];
  const one = (s) => scene.querySelector(s);
  const stage = one('.cb-encounter__stage');
  const flash = one('.cb-encounter__flash');
  const tl = gsap.timeline({ paused: true });
  const T = { wipe: 0.5, cpu: 1.3, player: 2.9, vs: 4.1, out: 5.1, end: 5.6 };
  const copy = (key, t, hideAt) => {
    tl.fromTo(one(`[data-c="${key}"]`), { opacity: 0, scale: 0.4, y: 40 }, { opacity: 1, scale: 1, y: 0, duration: 0.45, ease: 'back.out(2.2)', immediateRender: false }, t);
    if (hideAt) tl.set(one(`[data-c="${key}"]`), { opacity: 0 }, hideAt);
  };

  // flash
  if (S.flash) {
    tl.fromTo(flash, { opacity: 0 }, { opacity: 1, duration: 0.07, ease: 'none', immediateRender: false }, 0)
      .to(flash, { opacity: 0, duration: 0.12, ease: 'power1.in' })
      .to(flash, { opacity: 0.9, duration: 0.07, ease: 'none' })
      .to(flash, { opacity: 0, duration: 0.14, ease: 'power1.in' });
  } else {
    tl.fromTo(flash, { opacity: 0.25 }, { opacity: 0, duration: 0.4, immediateRender: false }, 0);
  }
  // wipe
  let t = T.wipe;
  tl.to(one('.cb-encounter__dim'), { opacity: 1, duration: 0.3, ease: 'power1.out' }, t)
    .fromTo(one('.cb-encounter__bar--top'), { x: 0, xPercent: -110, skewY: -6 }, { xPercent: 0, duration: 0.45, ease: 'power4.out', immediateRender: false }, t)
    .fromTo(one('.cb-encounter__bar--bottom'), { x: 0, xPercent: 110, skewY: -6 }, { xPercent: 0, duration: 0.45, ease: 'power4.out', immediateRender: false }, t)
    .fromTo(q('.cb-encounter__shine'), { xPercent: -100, opacity: 1 }, { xPercent: 100, duration: 0.7, ease: 'power2.inOut', stagger: 0.12, immediateRender: false }, t + 0.35)
    .fromTo(one('.cb-encounter__lines'), { opacity: 0, scale: 1.4 }, { opacity: 1, scale: 1, duration: 0.6, ease: 'power2.out', immediateRender: false }, t + 0.3)
    .to(one('.cb-encounter__lines'), { rotation: 360 * (T.end - t) / 24, duration: T.end - t, ease: 'none' }, t);
  shake(tl, stage, t + 0.3, 0.2);
  // cpu
  t = T.cpu;
  const cf = one('.cb-encounter__fighter--cpu');
  tl.fromTo(cf, { opacity: 1, y: -620, scale: 1.25, rotation: 6 }, { y: 0, scale: 1, rotation: 0, duration: 0.38, ease: 'power4.in', immediateRender: false }, t)
    .to(cf, { scaleX: 1.14, scaleY: 0.86, duration: 0.08, ease: 'power1.out' }, t + 0.38)
    .to(cf, { scaleX: 1, scaleY: 1, duration: 0.55, ease: 'elastic.out(1, 0.35)' }, t + 0.46)
    .fromTo(q('.cb-encounter__fighter--cpu .cb-encounter__ring'), { scale: 0.3, opacity: 1 }, { scale: 2, opacity: 0, duration: 0.8, ease: 'power2.out', stagger: 0.18, immediateRender: false }, t + 0.38)
    .fromTo(one('.cb-encounter__fighter--cpu .cb-encounter__image'), { filter: 'brightness(0)' }, { filter: 'brightness(2.4)', duration: 0.25, ease: 'power1.in', immediateRender: false }, t + 0.7)
    .to(one('.cb-encounter__fighter--cpu .cb-encounter__image'), { filter: 'brightness(1)', duration: 0.45, ease: 'power1.out' }, t + 0.95)
    .fromTo(one('.cb-encounter__fighter--cpu .cb-encounter__rays'), { opacity: 0, scale: 0.4 }, { opacity: 1, scale: 1, duration: 0.5, ease: 'back.out(1.6)', immediateRender: false }, t + 0.75)
    .to(one('.cb-encounter__fighter--cpu .cb-encounter__rays'), { rotation: 360 * (T.end - t) / 10, duration: T.end - t, ease: 'none' }, t)
    .fromTo(one('.cb-encounter__fighter--cpu .cb-encounter__plate'), { opacity: 0, y: 40, scale: 0.6 }, { opacity: 1, y: 0, scale: 1, duration: 0.4, ease: 'back.out(2)', immediateRender: false }, t + 0.95);
  shake(tl, stage, t + 0.38, 0.4);
  burstEls(tl, t + 0.38, q('.cb-encounter__fighter--cpu .cb-encounter__spark'), [220, 420], 0.9);
  copy('cpu', t, T.player);
  // player
  t = T.player;
  const pf = one('.cb-encounter__fighter--player');
  tl.fromTo(pf, { opacity: 1, x: -1100, skewX: -18, rotation: -6 }, { x: 0, skewX: 0, rotation: 0, duration: 0.5, ease: 'power4.out', immediateRender: false }, t)
    .fromTo(one('.cb-encounter__trail'), { opacity: 0.8, x: -900, scaleX: 1.6 }, { opacity: 0, x: 0, scaleX: 1, duration: 0.55, ease: 'power3.out', immediateRender: false }, t)
    .to(pf, { scaleX: 0.88, scaleY: 1.12, duration: 0.08 }, t + 0.5)
    .to(pf, { scaleX: 1, scaleY: 1, duration: 0.5, ease: 'elastic.out(1, 0.4)' }, t + 0.58)
    .fromTo(q('.cb-encounter__fighter--player .cb-encounter__ring'), { scale: 0.3, opacity: 1 }, { scale: 1.9, opacity: 0, duration: 0.7, ease: 'power2.out', stagger: 0.15, immediateRender: false }, t + 0.5)
    .fromTo(one('.cb-encounter__fighter--player .cb-encounter__rays'), { opacity: 0, scale: 0.4 }, { opacity: 1, scale: 1, duration: 0.5, ease: 'back.out(1.6)', immediateRender: false }, t + 0.55)
    .to(one('.cb-encounter__fighter--player .cb-encounter__rays'), { rotation: -360 * (T.end - t) / 10, duration: T.end - t, ease: 'none' }, t)
    .fromTo(one('.cb-encounter__fighter--player .cb-encounter__plate'), { opacity: 0, y: 40, scale: 0.6 }, { opacity: 1, y: 0, scale: 1, duration: 0.4, ease: 'back.out(2)', immediateRender: false }, t + 0.65);
  shake(tl, stage, t + 0.5, 0.2);
  burstEls(tl, t + 0.5, q('.cb-encounter__fighter--player .cb-encounter__spark'), [200, 380], 0.8);
  copy('player', t, T.vs);
  // vs
  t = T.vs;
  tl.set(one('.cb-encounter__vs'), { opacity: 1 }, t)
    .fromTo(one('.cb-encounter__vs-v'), { x: -900, rotation: -30, scale: 2 }, { x: 0, rotation: 0, scale: 1, duration: 0.3, ease: 'power4.in', immediateRender: false }, t)
    .fromTo(one('.cb-encounter__vs-s'), { x: 900, rotation: 30, scale: 2 }, { x: 0, rotation: 0, scale: 1, duration: 0.3, ease: 'power4.in', immediateRender: false }, t)
    .fromTo(one('.cb-encounter__vs'), { scale: 1.5 }, { scale: 1, duration: 0.5, ease: 'elastic.out(1, 0.35)', immediateRender: false }, t + 0.3)
    .fromTo(q('.cb-encounter__shock'), { scale: 0.2, opacity: 1 }, { scale: 3.2, opacity: 0, duration: 0.8, ease: 'power2.out', stagger: 0.12, immediateRender: false }, t + 0.3)
    .to(pf, { x: 50, rotation: 4, duration: 0.15, ease: 'power2.out', yoyo: true, repeat: 1 }, t + 0.3)
    .to(cf, { x: -50, rotation: -4, duration: 0.15, ease: 'power2.out', yoyo: true, repeat: 1 }, t + 0.3)
    .to(one('.cb-encounter__vs'), { scale: 1.08, duration: 0.35, ease: 'sine.inOut', yoyo: true, repeat: 1 }, t + 0.8);
  if (S.flash) tl.fromTo(flash, { opacity: 0.85 }, { opacity: 0, duration: 0.3, ease: 'power1.in', immediateRender: false }, t + 0.3);
  shake(tl, stage, t + 0.3, 0.8);
  burstEls(tl, t + 0.3, q('.cb-encounter__vs-spark'), [300, 640], 1.1);
  copy('vs', t);
  // out
  t = T.out;
  tl.to(pf, { x: -1200, rotation: -10, duration: 0.4, ease: 'power3.in' }, t)
    .to(cf, { x: 1200, rotation: 10, duration: 0.4, ease: 'power3.in' }, t)
    .to(one('.cb-encounter__vs'), { scale: 2.6, opacity: 0, duration: 0.4, ease: 'power2.in' }, t)
    .to(one('.cb-encounter__bar--top'), { yPercent: -120, duration: 0.45, ease: 'power3.in' }, t + 0.05)
    .to(one('.cb-encounter__bar--bottom'), { yPercent: 120, duration: 0.45, ease: 'power3.in' }, t + 0.05)
    .to(q('.cb-encounter__dim, .cb-encounter__lines, .cb-encounter__copy-area'), { opacity: 0, duration: 0.4, ease: 'power1.in' }, t + 0.1);
  return { tl, end: T.end, marks: [['白い光', 0], ['帯', T.wipe], ['相手', T.cpu], ['自分', T.player], ['VS', T.vs], ['はける', T.out]] };
}

// ==================================================================
// ボス
// ==================================================================
const CROWN = `<svg viewBox="0 0 120 90" aria-hidden="true"><path d="M10 80 L5 24 L34 50 L60 8 L86 50 L115 24 L110 80 Z" fill="#ffd34d" stroke="#3a0a00" stroke-width="6" stroke-linejoin="round"/><path d="M14 66 H106" stroke="#ff9f1c" stroke-width="7"/><circle cx="60" cy="8" r="7" fill="#ff3a5a" stroke="#3a0a00" stroke-width="4"/><circle cx="5" cy="24" r="6" fill="#3ad0ff" stroke="#3a0a00" stroke-width="4"/><circle cx="115" cy="24" r="6" fill="#3ad0ff" stroke="#3a0a00" stroke-width="4"/><circle cx="60" cy="52" r="8" fill="#ff3a5a" stroke="#3a0a00" stroke-width="4"/></svg>`;

// 中央の大きな絵(840×630。中心 960,465)→ 右の場所(600×450。中心 1450,510)
const HERO = { cx: 960, cy: 465, toX: 490, toY: 45, toScale: 600 / 840 };

function buildBoss(cpu) {
  const style = BOSS_STYLE[cpu.id] || 'common';
  scene.innerHTML = `
  <div class="bx" style="--boss:${TYPE_COLOR[cpu.type]};--me:${TYPE_COLOR[PLAYER.type]}">
    <div class="bx-shaker">
      <div class="bx-dark"></div>
      <div class="bx-side bx-side--me"></div><div class="bx-side bx-side--boss"></div>
      <div class="bx-fx"></div>
      <div class="bx-lines"></div>
      <div class="bx-hero">
        <div class="bx-rays"></div><div class="bx-ring"></div><div class="bx-ring bx-ring--2"></div>
        <div class="bx-frame"><img src="${cpu.img}" alt=""><div class="bx-shade"></div></div>
        <div class="bx-badge">${CROWN}<b>BOSS</b></div>
      </div>
      <div class="bx-front"></div>
      <div class="bx-me">${fighterHTML(PLAYER, 'player').replace('cb-encounter__fighter ', 'cb-encounter__fighter bx-me-inner ')}</div>
      <div class="bx-shock"></div><div class="bx-shock"></div><div class="bx-shock"></div>
      <svg class="bx-bolt" viewBox="0 0 1920 1080"><polyline points="1000,-20 930,170 1010,300 920,470 1005,620 925,790 990,930 950,1100" fill="none" stroke="#fffbe0" stroke-width="16" stroke-linejoin="bevel"/></svg>
      <div class="bx-vs"><b class="v">V</b><b class="s">S</b></div>
      <div class="bx-title">
        <div class="bx-crownrow"><svg class="bx-crown" viewBox="0 0 120 90">${CROWN.replace(/^<svg[^>]*>|<\/svg>$/g, '')}</svg><span class="bx-bossword">BOSS</span></div>
        <div class="bx-name"><b>${cpu.name}</b><i>${cpu.name}</i></div>
      </div>
      <div class="bx-parts"></div>
      <div class="bx-head"><span>さいしゅう けっせん</span></div>
      <div class="bx-copy"><p data-c="player">いけっ！ ${PLAYER.name}！</p><p data-c="vs">ボスに いどもう！</p></div>
      <div class="bx-warn">
        <div class="bx-band bx-band--top"><span>${'WARNING ⚠ ボス せっきん ⚠ '.repeat(8)}</span></div>
        <div class="bx-band bx-band--bottom"><span>${'⚠ WARNING ⚠ ボス せっきん '.repeat(8)}</span></div>
        <div class="bx-sign"><b>!</b></div>
        <div class="bx-warntext">ボスが くるぞ！！</div>
      </div>
    </div>
    <div class="bx-vignette"></div><div class="bx-flash"></div>
  </div>`;
  const one = (s) => scene.querySelector(s);
  const q = (s) => [...scene.querySelectorAll(s)];
  const shaker = one('.bx-shaker');
  const hero = one('.bx-hero');
  const fx = one('.bx-fx');
  const front = one('.bx-front');
  const parts = one('.bx-parts');
  const flash = one('.bx-flash');
  const tl = gsap.timeline({ paused: true });

  // ---- ① 警告(0.0〜1.4秒)。通常BGMを弱めて 暗転 → 警告帯・!・「ボスが くるぞ！！」→ 地鳴り
  tl.to(one('.bx-dark'), { opacity: 0.92, duration: 0.25, ease: 'power1.out' }, 0);
  // 赤い ふちが 2回 ゆっくり 脈打つ(1.2秒で 2回。点滅にしない)
  tl.fromTo(one('.bx-vignette'), { opacity: 0 }, { opacity: 0.95, duration: 0.25, ease: 'sine.out', immediateRender: false }, 0.2)
    .to(one('.bx-vignette'), { opacity: 0.35, duration: 0.3, ease: 'sine.inOut' }, 0.45)
    .to(one('.bx-vignette'), { opacity: 0.95, duration: 0.25, ease: 'sine.inOut' }, 0.75)
    .to(one('.bx-vignette'), { opacity: 0, duration: 0.35, ease: 'sine.in' }, 1.15);
  tl.fromTo(one('.bx-band--top'), { xPercent: -105 }, { xPercent: 0, duration: 0.3, ease: 'power4.out', immediateRender: false }, 0.2)
    .fromTo(one('.bx-band--bottom'), { xPercent: 105 }, { xPercent: 0, duration: 0.3, ease: 'power4.out', immediateRender: false }, 0.2)
    .fromTo(one('.bx-sign'), { scale: 0, rotation: -25 }, { scale: 1, rotation: 0, duration: 0.4, ease: 'back.out(2.4)', immediateRender: false }, 0.32)
    .to(one('.bx-sign'), { scale: 1.1, duration: 0.25, ease: 'sine.inOut', yoyo: true, repeat: 1 }, 0.8)
    .fromTo(one('.bx-warntext'), { scale: 2.8, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.2, ease: 'power4.in', immediateRender: false }, 0.45)
    .to(one('.bx-warntext'), { scaleX: 1.08, scaleY: 0.86, duration: 0.07 }, 0.65)
    .to(one('.bx-warntext'), { scaleX: 1, scaleY: 1, duration: 0.45, ease: 'elastic.out(1, 0.4)' }, 0.72);
  shake(tl, shaker, 0.65, 0.45);
  // 警告が はける
  tl.to(one('.bx-band--top'), { xPercent: 105, duration: 0.25, ease: 'power3.in' }, 1.2)
    .to(one('.bx-band--bottom'), { xPercent: -105, duration: 0.25, ease: 'power3.in' }, 1.2)
    .to(q('.bx-sign, .bx-warntext'), { scale: 0.5, opacity: 0, duration: 0.2, ease: 'power2.in' }, 1.2);

  // ---- ③ ボスごとの登場(1.3秒〜)。land = 着地の時刻
  // later:間を のばしたあとで 組む ずっと続く動き(回る後光・雨 など)。at(t) で のばしたあとの 時刻に なおす
  const later = [];
  const { land, pre } = ({ lion: lionIntro, dolphin: dolphinIntro, trex: trexIntro, common: commonIntro })[style]({ tl, one, q, fx, front, hero, parts, shaker, flash, cpu, later });

  // ---- ② 着地の共通(衝撃・後光・集中線・金の粒)
  const L = land;
  tl.fromTo(one('.bx-rays'), { opacity: 0, scale: 0.3 }, { opacity: 1, scale: 1, duration: 0.5, ease: 'back.out(1.5)', immediateRender: false }, L)
    .fromTo(one('.bx-lines'), { opacity: 0, scale: 1.5 }, { opacity: 1, scale: 1, duration: 0.4, ease: 'power2.out', immediateRender: false }, L)
    .fromTo(q('.bx-ring'), { scale: 0.3, opacity: 1 }, { scale: 2.4, opacity: 0, duration: 0.8, ease: 'power2.out', stagger: 0.15, immediateRender: false }, L);
  if (S.flash) tl.fromTo(flash, { opacity: 0.55 }, { opacity: 0, duration: 0.35, ease: 'power1.in', immediateRender: false }, L);
  burst(tl, L, parts, { n: 30, cls: 'p-star', html: '✦', x: HERO.cx, y: HERO.cy, rim: [440, 340], dist: [120, 480], dur: 1.1, spin: true });

  // ---- ④ 名前の発表(王冠・BOSS・名前)
  const N = L + 0.5;
  tl.fromTo(one('.bx-crown'), { y: -260, rotation: -25, opacity: 1 }, { y: 0, rotation: 0, duration: 0.3, ease: 'back.out(2)', immediateRender: false }, N)
    .fromTo(one('.bx-bossword'), { scale: 3, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.18, ease: 'power4.in', immediateRender: false }, N + 0.08)
    .fromTo(one('.bx-crownrow'), { opacity: 0 }, { opacity: 1, duration: 0.01, immediateRender: false }, N)
    .set(one('.bx-name i'), { opacity: 1 }, N + 0.5)
    .fromTo(one('.bx-name b'), { scale: 2.8, opacity: 0, y: -60 }, { scale: 1, opacity: 1, y: 0, duration: 0.24, ease: 'power4.in', immediateRender: false }, N + 0.2)
    .to(one('.bx-name b'), { scaleX: 1.1, scaleY: 0.84, duration: 0.07 }, N + 0.44)
    .to(one('.bx-name b'), { scaleX: 1, scaleY: 1, duration: 0.5, ease: 'elastic.out(1, 0.4)' }, N + 0.51)
    // 光沢が 文字を 横切る
    .fromTo(one('.bx-name i'), { backgroundPosition: '120% 0' }, { backgroundPosition: '-20% 0', duration: 0.6, ease: 'power2.inOut', immediateRender: false }, N + 0.55);
  shake(tl, shaker, N + 0.44, 0.42);
  burst(tl, N + 0.44, parts, { n: 18, cls: 'p-star', html: '✦', x: 960, y: 870, spread: 380, dist: [80, 260], dur: 0.8, angle: [-Math.PI, 0] });

  // ---- ⑤ ボスが 右へ → 自分が 左から → VS
  const M = N + 0.9;
  tl.to(one('.bx-title'), { opacity: 0, scale: 1.15, duration: 0.25, ease: 'power2.in' }, M)
    .to(hero, { x: HERO.toX, y: HERO.toY, scale: HERO.toScale, duration: 0.45, ease: 'power3.inOut' }, M)
    .to(one('.bx-rays'), { scale: 0.8, duration: 0.45 }, M)
    .fromTo(one('.bx-side--boss'), { opacity: 0, xPercent: 40 }, { opacity: 1, xPercent: 0, duration: 0.4, ease: 'power3.out', immediateRender: false }, M + 0.1)
    .fromTo(one('.bx-badge'), { opacity: 0, scale: 0.3, y: 40 }, { opacity: 1, scale: 1, y: 0, duration: 0.35, ease: 'back.out(2.2)', immediateRender: false }, M + 0.35)
    .fromTo(one('.bx-head'), { opacity: 0, y: -120 }, { opacity: 1, y: 0, duration: 0.35, ease: 'back.out(1.8)', immediateRender: false }, M + 0.3);
  const P = M + 0.4;
  const meBox = one('.bx-me');
  const me = one('.bx-me-inner');
  tl.set(meBox, { opacity: 1 }, P)
    .fromTo(one('.bx-side--me'), { opacity: 0, xPercent: -40 }, { opacity: 1, xPercent: 0, duration: 0.4, ease: 'power3.out', immediateRender: false }, P)
    .fromTo(me, { opacity: 1, x: -1100, skewX: -18, rotation: -6 }, { x: 0, skewX: 0, rotation: 0, duration: 0.45, ease: 'power4.out', immediateRender: false }, P)
    .to(me, { scaleX: 0.88, scaleY: 1.12, duration: 0.08 }, P + 0.45)
    .to(me, { scaleX: 1, scaleY: 1, duration: 0.5, ease: 'elastic.out(1, 0.4)' }, P + 0.53)
    .fromTo(q('.bx-me .cb-encounter__ring'), { scale: 0.3, opacity: 1 }, { scale: 1.9, opacity: 0, duration: 0.7, ease: 'power2.out', stagger: 0.15, immediateRender: false }, P + 0.45)
    .fromTo(one('.bx-me .cb-encounter__rays'), { opacity: 0, scale: 0.4 }, { opacity: 1, scale: 1, duration: 0.5, ease: 'back.out(1.6)', immediateRender: false }, P + 0.5)
    .fromTo(one('.bx-me .cb-encounter__plate'), { opacity: 0, y: 40, scale: 0.6 }, { opacity: 1, y: 0, scale: 1, duration: 0.4, ease: 'back.out(2)', immediateRender: false }, P + 0.6)
    .fromTo(one('[data-c="player"]'), { opacity: 0, scale: 0.4, y: 40 }, { opacity: 1, scale: 1, y: 0, duration: 0.4, ease: 'back.out(2.2)', immediateRender: false }, P + 0.15);
  shake(tl, shaker, P + 0.45, 0.25);
  burstEls(tl, P + 0.45, q('.bx-me .cb-encounter__spark'), [200, 380], 0.8);

  const V = P + 1.0;
  const vs = one('.bx-vs');
  const bolt = one('.bx-bolt polyline');
  const boltLen = 1300;
  tl.set(vs, { opacity: 1 }, V)
    .set(one('[data-c="player"]'), { opacity: 0 }, V + 0.26)
    .fromTo(one('.bx-vs .v'), { x: -1000, rotation: -35, scale: 2.4 }, { x: 0, rotation: 0, scale: 1, duration: 0.26, ease: 'power4.in', immediateRender: false }, V)
    .fromTo(one('.bx-vs .s'), { x: 1000, rotation: 35, scale: 2.4 }, { x: 0, rotation: 0, scale: 1, duration: 0.26, ease: 'power4.in', immediateRender: false }, V)
    .fromTo(vs, { scale: 1.6 }, { scale: 1, duration: 0.55, ease: 'elastic.out(1, 0.3)', immediateRender: false }, V + 0.26)
    // 稲妻が まんなかを 上から下へ 走る(1回だけ。点滅させない)
    .set(one('.bx-bolt'), { opacity: 1 }, V + 0.22)
    .fromTo(bolt, { strokeDasharray: boltLen, strokeDashoffset: boltLen }, { strokeDashoffset: 0, duration: 0.12, ease: 'power1.in', immediateRender: false }, V + 0.18)
    .to(one('.bx-bolt'), { opacity: 0, duration: 0.5, ease: 'power2.in' }, V + 0.45)
    .fromTo(q('.bx-shock'), { scale: 0.2, opacity: 1 }, { scale: 3.6, opacity: 0, duration: 0.85, ease: 'power2.out', stagger: 0.1, immediateRender: false }, V + 0.26)
    .to(meBox, { x: 60, rotation: 4, duration: 0.15, ease: 'power2.out', yoyo: true, repeat: 1 }, V + 0.26)
    .to(hero, { x: HERO.toX - 60, rotation: -4, duration: 0.15, ease: 'power2.out', yoyo: true, repeat: 1 }, V + 0.26)
    .to(vs, { scale: 1.08, duration: 0.3, ease: 'sine.inOut', yoyo: true, repeat: 1 }, V + 0.8)
    .fromTo(one('[data-c="vs"]'), { opacity: 0, scale: 0.4, y: 40 }, { opacity: 1, scale: 1, y: 0, duration: 0.45, ease: 'back.out(2.4)', immediateRender: false }, V + 0.3);
  if (S.flash) tl.fromTo(flash, { opacity: 0.75 }, { opacity: 0, duration: 0.3, ease: 'power1.in', immediateRender: false }, V + 0.26);
  shake(tl, shaker, V + 0.26, 0.95);
  burst(tl, V + 0.26, parts, { n: 34, cls: 'p-star', html: '✦', x: 960, y: 515, dist: [320, 760], dur: 1.1, spin: true });

  // ---- はける → パック選び
  const O = V + 1.0;
  tl.to(meBox, { x: -1300, rotation: -10, duration: 0.4, ease: 'power3.in' }, O)
    .to(hero, { x: HERO.toX + 1300, rotation: 10, duration: 0.4, ease: 'power3.in' }, O)
    .to(vs, { scale: 2.6, opacity: 0, duration: 0.4, ease: 'power2.in' }, O)
    .to(q('.bx-side, .bx-head, .bx-copy, .bx-lines, .bx-fx, .bx-front'), { opacity: 0, duration: 0.35, ease: 'power1.in' }, O + 0.05)
    .to(one('.bx-dark'), { opacity: 0, duration: 0.4, ease: 'power1.in' }, O + 0.1);

  // ---- 間(ため)を のばす(2026年12月13日。依頼者:ふつうの速さだと 早くて 分かりづらい)。
  // 動きそのものの 速さ(ドン!の 切れ)は 変えず、場面の 切れめで 止まって 見せる時間だけを 足す。
  // shiftChildren は at より あとに 始まる 動きを ずらす(あとの 切れめから 順に)
  const gaps = S.slow ? [
    [1.2, 0.35], // 警告を 読む
    [pre, 0.3],  // 登場の ため(ライト・水柱・X・光の球 を 見せてから 出す)
    [N, 0.25],   // 着地の 余韻
    [M, 0.5],    // 名前を 読む
    [V, 0.3],    // 自分の 名前を 見せてから VS
    [O, 0.4],    // VS の 余韻
  ] : [];
  [...gaps].sort((a, b) => b[0] - a[0]).forEach(([t, amount]) => tl.shiftChildren(amount, false, t));
  const at = (t) => t + gaps.reduce((sum, [g, amount]) => sum + (t >= g ? amount : 0), 0);
  const end = at(O) + 0.5;
  // ずっと続く動き
  tl.fromTo(one('.bx-band--top span'), { x: 0 }, { x: -700 * (at(1.2) + 0.3 - 0.2) / 1.3, duration: at(1.2) + 0.3 - 0.2, ease: 'none', immediateRender: false }, 0.2)
    .fromTo(one('.bx-band--bottom span'), { x: -1400 }, { x: -1400 + 700 * (at(1.2) + 0.3 - 0.2) / 1.3, duration: at(1.2) + 0.3 - 0.2, ease: 'none', immediateRender: false }, 0.2)
    .to(one('.bx-rays'), { rotation: 360 * (end - at(L)) / 14, duration: end - at(L), ease: 'none' }, at(L))
    .to(one('.bx-lines'), { rotation: -360 * (end - at(L)) / 30, duration: end - at(L), ease: 'none' }, at(L))
    .to(one('.bx-me .cb-encounter__rays'), { rotation: -360 * (end - at(P)) / 10, duration: end - at(P), ease: 'none' }, at(P));
  shake(tl, shaker, 0.75, 0.32, { flat: true, dur: at(1.2) - 0.75 + 0.1, max: 26 }); // 地鳴り
  later.forEach((fn) => fn(at, at(M)));
  const marks = [['警告', 0], ['固有の登場', 1.3], ['着地', L], ['名前', N], ['右へ', M], ['自分', P], ['VS', V], ['はける', O]].map(([k, t]) => [k, at(t)]);
  return { tl, end, marks };
}

// ---------- A. ライオン × 車:ヘッドライト → スピード線 → 右から 爆走で 突入 → ドリフトで 止まる → 火花と炎
function lionIntro({ tl, fx, hero, parts, shaker }) {
  const glow = el('lx-glow', fx);
  const lights = [el('lx-light', fx), el('lx-light', fx)];
  gsap.set(lights[0], { left: 870 }); gsap.set(lights[1], { left: 1050 });
  // 遠くに 2つの光 → エンジンを ふかすように 2回 ふくらむ → 手前へ せまって 広がる
  tl.fromTo(lights, { opacity: 0, scale: 0.12 }, { opacity: 1, scale: 0.4, duration: 0.25, ease: 'power2.out', immediateRender: false }, 1.3)
    .to(lights, { scale: 0.58, duration: 0.1, ease: 'power2.out', yoyo: true, repeat: 3 }, 1.55)
    .to(lights[0], { x: -700, scale: 3.4, opacity: 0, duration: 0.28, ease: 'power3.in' }, 1.95)
    .to(lights[1], { x: 700, scale: 3.4, opacity: 0, duration: 0.28, ease: 'power3.in' }, 1.95)
    .fromTo(glow, { opacity: 0 }, { opacity: 1, duration: 0.4, immediateRender: false }, 2.0);
  shake(tl, shaker, 1.55, 0.3, { flat: true, dur: 0.4, max: 18 }); // エンジンの ふるえ
  // 横に 走る 赤・橙の スピード線
  const n = Math.round(26 * S.count);
  for (let i = 0; i < n; i++) {
    const s = el('lx-speed', fx);
    const w = rand(400, 1000);
    gsap.set(s, { top: rand(80, 1000), width: w, height: rand(4, 12), left: 0 });
    const t = rand(1.75, 3.0);
    tl.fromTo(s, { x: 1950, opacity: 1 }, { x: -w - 50, duration: rand(0.22, 0.38), ease: 'none', immediateRender: false }, t)
      .set(s, { opacity: 0 }, '>');
  }
  // 右の画面外から 爆走で 突入 → 行きすぎて ドリフト → 止まる
  const T = 2.15;
  tl.set(hero, { opacity: 1 }, T)
    .fromTo(hero, { x: 1500, skewX: -28, rotation: 0 }, { x: -90, skewX: 6, duration: 0.2, ease: 'power3.out', immediateRender: false }, T)
    .to(hero, { x: 40, rotation: -7, skewX: -4, duration: 0.14, ease: 'power2.out' }, T + 0.2)
    .to(hero, { x: 0, rotation: 0, skewX: 0, duration: 0.5, ease: 'elastic.out(1, 0.45)' }, T + 0.34);
  // ドリフトの 火花(下から 左へ)と 炎の粒
  burst(tl, T + 0.18, parts, { n: 34, cls: 'p-spark', x: 960, y: 760, spread: 320, angle: [Math.PI * 0.85, Math.PI * 1.25], dist: [250, 700], dur: 0.6, gravity: 220 });
  burst(tl, T + 0.2, parts, { n: 22, cls: 'p-ember', x: 960, y: 740, spread: 380, angle: [-Math.PI * 0.85, -Math.PI * 0.15], dist: [140, 420], dur: 1.0, scale: 1.4, endScale: 0.5 });
  shake(tl, shaker, T + 0.2, 0.85);
  return { land: T + 0.2, pre: T };
}

// ---------- B. イルカ × 傘:青く暗く → 雨 → 波紋 → 水柱と いっしょに 浮かび上がる → 着水の しぶき・水の輪・泡
function dolphinIntro({ tl, fx, front, hero, parts, shaker, later }) {
  const tint = el('dx-tint', fx);
  tl.fromTo(tint, { opacity: 0 }, { opacity: 1, duration: 0.3, immediateRender: false }, 1.25);
  // 雨(はじめ 1.3秒〜 ボスが 右へ 移るまで)
  const n = Math.round(60 * S.count);
  const drops = Array.from({ length: n }, () => {
    const d = el('dx-rain', fx);
    gsap.set(d, { left: rand(-100, 1950), top: -140 });
    return { d, dur: rand(0.32, 0.48), lag: R() };
  });
  later.push((at, moveAt) => drops.forEach(({ d, dur, lag }) => {
    const start = 1.3 + lag * dur;
    const reps = Math.max(0, Math.ceil((moveAt - 0.3 - start) / dur));
    tl.set(d, { opacity: 1 }, start)
      .fromTo(d, { y: 0, x: 0 }, { y: 1300, x: -270, duration: dur, ease: 'none', repeat: reps, immediateRender: false }, start)
      .set(d, { opacity: 0 }, start + dur * (reps + 1));
  }));
  // 水面の 波紋
  for (let i = 0; i < 6; i++) {
    const r = el('dx-ripple', fx);
    gsap.set(r, { left: rand(260, 1660), top: rand(880, 1010) });
    tl.fromTo(r, { scale: 0.2, opacity: 1 }, { scale: 2.2, opacity: 0, duration: 0.9, ease: 'power2.out', immediateRender: false }, 1.45 + i * 0.1);
  }
  // 巨大な 水柱が 下から 噴き上がる
  const pillar = el('dx-pillar', fx);
  tl.fromTo(pillar, { scaleY: 0, scaleX: 0.6, opacity: 1 }, { scaleY: 1, scaleX: 1, duration: 0.32, ease: 'power3.out', immediateRender: false }, 1.85)
    .to(pillar, { scaleX: 1.08, duration: 0.12, ease: 'sine.inOut', yoyo: true, repeat: 3 }, 2.15)
    .to(pillar, { scaleY: 0, opacity: 0, duration: 0.35, ease: 'power2.in' }, 2.5);
  shake(tl, shaker, 1.85, 0.4, { flat: true, dur: 0.5, max: 18 });
  burst(tl, 2.05, fx, { n: 26, cls: 'p-drop', x: 960, y: 120, spread: 200, angle: [-Math.PI * 0.95, -Math.PI * 0.05], dist: [200, 520], dur: 1.0, gravity: 700 });
  // ボスが 水柱と いっしょに 上がる → 少し 浮かぶ → 着水
  const T = 2.65;
  tl.set(hero, { opacity: 1 }, 1.95)
    .fromTo(hero, { y: 820, scale: 0.85 }, { y: -70, scale: 1, duration: 0.45, ease: 'power3.out', immediateRender: false }, 1.95)
    .to(hero, { y: -40, duration: 0.25, ease: 'sine.inOut' }, 2.4)
    .to(hero, { y: 0, duration: 0.14, ease: 'power2.in' }, T - 0.14)
    .to(hero, { scaleX: 1.06, scaleY: 0.94, duration: 0.08 }, T)
    .to(hero, { scaleX: 1, scaleY: 1, duration: 0.5, ease: 'elastic.out(1, 0.4)' }, T + 0.08);
  // 着水:大量の しぶき・水の輪・泡
  burst(tl, T, fx, { n: 40, cls: 'p-drop', x: 960, y: 790, spread: 360, angle: [-Math.PI * 0.95, -Math.PI * 0.05], dist: [250, 620], dur: 1.0, gravity: 650 });
  for (let i = 0; i < 2; i++) {
    const w = el('dx-wring', fx);
    tl.fromTo(w, { scale: 0.3, opacity: 1 }, { scale: 2.8, opacity: 0, duration: 0.9, ease: 'power2.out', immediateRender: false }, T + i * 0.15);
  }
  burst(tl, T + 0.1, fx, { n: 16, cls: 'p-bubble', x: 960, y: 900, spread: 600, angle: [-Math.PI * 0.6, -Math.PI * 0.4], dist: [300, 700], dur: 1.6, endScale: 0.9, stagger: 0.4 });
  shake(tl, shaker, T, 0.7);
  return { land: T, pre: 1.95 };
}

// ---------- C. ティラノ × はさみ:地鳴り → 斜めに 切り傷 → 反対からも → X → 画面が 4つに 割れて 開く → 奥から ボス → 咆哮・破片
function trexIntro({ tl, fx, front, hero, parts, shaker, one }) {
  // 画面(暗い板)を 4枚の三角で 置く。X の線は 角から角なので まんなかで 交わる
  const pieces = ['t', 'r', 'b', 'l'].map((k) => el('tx-piece tx-piece--' + k, front));
  tl.set(pieces, { opacity: 1 }, 1.25);
  shake(tl, shaker, 1.25, 0.38, { flat: true, dur: 0.9, max: 22 }); // 地鳴り
  // 上から ぱらぱら 落ちる 土
  burst(tl, 1.3, parts, { n: 14, cls: 'p-dust', x: 960, y: -20, spread: 900, angle: [Math.PI * 0.45, Math.PI * 0.55], dist: [200, 500], dur: 0.9, gravity: 500, stagger: 0.5, spin: true });
  const angle = Math.atan2(1080, 1920) * 180 / Math.PI; // 29.4°
  // 外の箱を まんなかで 傾け、中の線を 端から のばす
  const w1 = el('tx-slash', front, '<i></i>');
  const w2 = el('tx-slash', front, '<i></i>');
  gsap.set(w1, { rotation: angle });
  gsap.set(w2, { rotation: -angle });
  const s1 = w1.firstChild;
  const s2 = w2.firstChild;
  gsap.set(s1, { transformOrigin: '0% 50%' });
  gsap.set(s2, { transformOrigin: '100% 50%' });
  // 1つめ:左上 → 右下
  tl.fromTo(s1, { scaleX: 0, opacity: 1 }, { scaleX: 1, duration: 0.11, ease: 'power4.in', immediateRender: false }, 1.5)
    .to(s1, { scaleY: 0.35, duration: 0.25, ease: 'power2.out' }, 1.61);
  shake(tl, shaker, 1.61, 0.5);
  burst(tl, 1.61, parts, { n: 12, cls: 'p-spark', x: 960, y: 540, spread: 500, dist: [80, 260], dur: 0.5 });
  // 2つめ:右上 → 左下
  tl.fromTo(s2, { scaleX: 0, opacity: 1 }, { scaleX: 1, duration: 0.11, ease: 'power4.in', immediateRender: false }, 1.8)
    .to(s2, { scaleY: 0.35, duration: 0.25, ease: 'power2.out' }, 1.91);
  shake(tl, shaker, 1.91, 0.55);
  // X の まんなかが 光る
  const flare = el('tx-xflare', front);
  tl.fromTo(flare, { scale: 0, opacity: 1 }, { scale: 1.4, duration: 0.18, ease: 'back.out(2)', immediateRender: false }, 1.95)
    .to(flare, { scale: 0.6, opacity: 0, duration: 0.25, ease: 'power2.in' }, 2.13);
  // 4枚が 開く。うしろで ボスが 奥から せまる
  const O = 2.15;
  const open = { t: { y: -760, rotation: -6 }, r: { x: 1150, rotation: 8 }, b: { y: 760, rotation: 6 }, l: { x: -1150, rotation: -8 } };
  ['t', 'r', 'b', 'l'].forEach((k, i) => tl.to(pieces[i], { ...open[k], duration: 0.35, ease: 'power3.in' }, O));
  tl.to([s1, s2], { opacity: 0, duration: 0.15 }, O);
  const shade = one('.bx-shade');
  tl.set(hero, { opacity: 1 }, O)
    .fromTo(hero, { scale: 0.5 }, { scale: 1, duration: 0.3, ease: 'power3.out', immediateRender: false }, O)
    .fromTo(shade, { opacity: 0.85 }, { opacity: 0, duration: 0.4, ease: 'power1.out', immediateRender: false }, O + 0.05);
  // 咆哮:音の輪・破片・強い揺れ
  const T = O + 0.3;
  for (let i = 0; i < 3; i++) {
    const r = el('tx-roar', front);
    tl.fromTo(r, { scale: 0.4, opacity: 1 }, { scale: 3.4, opacity: 0, duration: 0.7, ease: 'power2.out', immediateRender: false }, T + i * 0.14);
  }
  tl.to(hero, { scale: 1.07, duration: 0.1, ease: 'power2.out' }, T)
    .to(hero, { scale: 1, duration: 0.6, ease: 'elastic.out(1, 0.35)' }, T + 0.1);
  burst(tl, T, parts, { n: 28, cls: 'p-shard', x: 960, y: 465, rim: [430, 330], dist: [300, 800], dur: 1.0, spin: true, endScale: 0.6 });
  shake(tl, shaker, T, 1.0, { dur: 0.75 });
  return { land: T, pre: O };
}

// ---------- 共通(これから増えるボス。いまは オオカミ × 人形):金の光が まんなかへ 集まる → 光の球 → 丸く 開いて 姿が出る
function commonIntro({ tl, fx, hero, one, shaker }) {
  const tint = el('cx-tint', fx);
  tl.fromTo(tint, { opacity: 0 }, { opacity: 1, duration: 0.3, immediateRender: false }, 1.25);
  const n = 20;
  for (let i = 0; i < n; i++) {
    const r = el('cx-ray', fx, '<i></i>');
    gsap.set(r, { rotation: (360 / n) * i + rand(-6, 6) });
    tl.fromTo(r.firstChild, { x: 1300, opacity: 1, scaleX: 0.4 }, { x: 60, scaleX: 1, duration: 0.45, ease: 'power3.in', immediateRender: false }, 1.35 + rand(0, 0.3))
      .to(r.firstChild, { opacity: 0, duration: 0.1 }, '>');
  }
  const orb = el('cx-orb', fx);
  tl.fromTo(orb, { scale: 0, opacity: 1 }, { scale: 1.3, duration: 0.4, ease: 'power2.in', immediateRender: false }, 1.75)
    .to(orb, { scale: 3, opacity: 0, duration: 0.3, ease: 'power2.out' }, 2.15);
  shake(tl, shaker, 1.6, 0.3, { flat: true, dur: 0.5, max: 18 });
  const T = 2.15;
  const frame = one('.bx-frame');
  tl.set(hero, { opacity: 1 }, T)
    .fromTo(frame, { clipPath: 'circle(0% at 50% 50%)' }, { clipPath: 'circle(75% at 50% 50%)', duration: 0.35, ease: 'power3.out', immediateRender: false }, T)
    .fromTo(hero, { scale: 1.2 }, { scale: 1, duration: 0.5, ease: 'elastic.out(1, 0.4)', immediateRender: false }, T)
    .set(frame, { clipPath: 'none' }, T + 0.36);
  shake(tl, shaker, T + 0.05, 0.8);
  return { land: T + 0.05, pre: T };
}

// ==================================================================
// 操作
// ==================================================================
function fit() {
  const k = $('screen').clientWidth / 1920;
  $('st').style.transform = `scale(${k})`;
}

function clear() {
  if (master) { master.kill(); master = null; }
  gsap.killTweensOf(scene.querySelectorAll('*'));
  scene.innerHTML = '';
}

function build() {
  clear();
  R = seeded(1213 + choice * 101);
  const reduce = $('reduce').checked;
  const power = Number($('power').value);
  S.shake = power * (reduce ? 0.3 : 1);
  S.count = power * (reduce ? 0.5 : 1);
  S.flash = !reduce;
  S.slow = $('tempo').value === 'slow';
  const c = CASES[choice];
  const built = c.key === 'normal' ? buildNormal(c.cpu) : buildBoss(c.cpu);
  master = built.tl;
  master.set($('end'), { opacity: 0 }, 0).set($('end'), { opacity: 1 }, built.end);
  master.timeScale(Number($('speed').value));
  markers = built.marks;
  $('seek').max = built.end;
  $('endnote').textContent = `${c.label}:${built.end.toFixed(1)}秒`;
  const ph = $('phases');
  ph.innerHTML = '<small>ここから:</small>';
  markers.forEach(([name, t]) => {
    const b = document.createElement('button');
    b.textContent = `${name} ${t.toFixed(1)}`;
    b.onclick = () => { b.blur(); playFrom(t); };
    ph.appendChild(b);
  });
}

function playFrom(t) {
  build();
  master.seek(t, false);
  master.play();
}

function skip() {
  // 本編の スキップと同じく:タイマー・動き・粒を ぜんぶ消して パック えらびへ
  clear();
  gsap.set($('end'), { opacity: 1 });
  $('endnote').textContent = 'スキップ(演出の部品は のこっていない)';
}

function status() {
  const n = scene.querySelectorAll('*').length;
  const t = master ? master.time() : 0;
  const phase = markers.filter(([, m]) => m <= t + 1e-6).pop();
  $('state').textContent = master
    ? `${t.toFixed(2)} / ${Number($('seek').max).toFixed(2)} 秒 ${phase ? '・' + phase[0] : ''}・部品 ${n}個${master.paused() ? '・停止中' : ''}`
    : `部品 ${n}個`;
  if (master && !seeking) $('seek').value = t;
}
let seeking = false;

CASES.forEach((c, i) => {
  const b = document.createElement('button');
  b.textContent = c.label;
  b.onclick = () => { b.blur(); choice = i; render(); playFrom(0); };
  $('cases').appendChild(b);
});
function render() {
  [...$('cases').children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === choice)));
  $('pause').textContent = '⏸ 一時停止';
}

$('play').onclick = (e) => { e.target.blur(); render(); playFrom(0); };
$('pause').onclick = (e) => {
  e.target.blur();
  if (!master) return;
  master.paused(!master.paused());
  e.target.textContent = master.paused() ? '▶ つづき' : '⏸ 一時停止';
};
$('skip').onclick = (e) => { e.target.blur(); skip(); };
$('speed').onchange = () => master && master.timeScale(Number($('speed').value));
$('tempo').onchange = (e) => { e.target.blur(); playFrom(0); };
$('power').onchange = $('reduce').onchange = () => playFrom(master ? master.time() : 0);
$('seek').addEventListener('input', () => {
  seeking = true;
  const t = Number($('seek').value);
  build();
  master.seek(t, false);
  master.pause();
  $('pause').textContent = '▶ つづき';
});
$('seek').addEventListener('change', () => { seeking = false; });
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'SELECT' || e.target.tagName === 'INPUT') return;
  if (['ArrowLeft', 'ArrowRight', 'Enter', ' ', 's', 'S'].includes(e.key)) {
    e.preventDefault();
    if (master && master.isActive()) skip();
  }
});
addEventListener('resize', fit);
$('reduce').checked = matchMedia('(prefers-reduced-motion: reduce)').matches;
fit();
gsap.ticker.add(status);
render();
// 絵を先に読んでから 1回目を流す(?case=番号&t=秒 で その時刻に止める。見た目の確かめ用)
const params = new URLSearchParams(location.search);
if (params.has('case')) { choice = Number(params.get('case')); render(); }
Promise.all([PLAYER, ...CASES.map((c) => c.cpu)].map((m) => new Promise((ok) => { const i = new Image(); i.onload = i.onerror = ok; i.src = m.img; })))
  .then(() => document.fonts.ready)
  .then(() => {
    if (params.has('t')) { build(); master.seek(Number(params.get('t')), false); master.pause(); status(); document.title = 'ready'; }
    else playFrom(0);
  });
