'use strict';
// ⑪ 勝利・敗北演出 + 表彰式(称号)の試作(2026年12月13日。本編から独立)
// - 場面ごとに 1本の GSAP タイムライン(tl)。完成したら idle(余韻のループ)へ
// - ● = 演出中は 完成の形へ飛ぶ(スキップ)/ 完成から 0.5秒たってから つぎへ(通しのとき)。押しまちがいで 画面を飛ばさない
// - 速さ・一時停止は gsap.globalTimeline をまとめて動かす。粒(canvas)も 同じ速さ
// - 称号の判定(judgeTitles)と 励ましの ことば(cheerLine)は 画面から独立した関数。本編では TypeScript の純粋関数にする
// - 素材は 今あるものだけ(モンスターの絵・モンモン・背景・字体・BGM・効果音)。王冠・メダルは SVG で描く

const BASE = '../battle/public';
const SFX_BASE = '../generator/static/sfx/';
const TYPE_KEY = { 火: 'fire', 水: 'water', 草: 'nature', 光: 'light', 雷: 'thunder', 闇: 'dark', 風: 'wind', 土: 'earth', 無: 'neutral' };
const TYPE_COLOR = { fire: '#ff6a00', water: '#1a8fe8', nature: '#5cc23a', light: '#ffd23f', thunder: '#eef23a', dark: '#7b4fd8', wind: '#7ad9b8', earth: '#b0844f', neutral: '#ff9f1c' };

// 自分のモンスターの見本(本編では 子供が作ったモンスター。ミツキングは 人の顔立ちが残るので 入れない)
const MONSTERS = [
  { name: 'ビーセルガ', attr: '雷', img: '/monsters/round1/round1_bee_battery.png' },
  { name: 'マンティファー', attr: '草', img: '/monsters/round1/round1_mantis_bust.png' },
  { name: 'トリクライド', attr: '土', img: '/monsters/round1/round1_triceratops_bicycle.png' },
  { name: 'スパイダイク', attr: '草', img: '/monsters/round1/round1_spider_pinecone.png' },
  { name: 'ドライオン', attr: '光', img: '/monsters/cpu_lion_dryer.png' },
  { name: 'サメラソル', attr: '水', img: '/monsters/cpu_shark_umbrella.png' },
  { name: 'ペンケトル', attr: '土', img: '/monsters/cpu_penguin_kettle.png' },
  { name: 'チョキチョキザウルス', attr: '無', img: '/monsters/monster_saurus.png' },
];
const R1_CPU = [
  { name: 'キランプ', attr: '水', img: '/monsters/round1/round1_orca_speaker.png' },
  { name: 'スパイダイク', attr: '草', img: '/monsters/round1/round1_spider_pinecone.png' },
];
const BOSS = { name: 'ブロロオン', attr: '火', img: '/monsters/boss_lion_car.png' };
const LONG_NAME = 'ギガントサンダーレオパルドン';

/* ==================================================================
   称号(本編では game/titles.ts の 純粋関数にする)
   ------------------------------------------------------------------
   stats(1ゲームの 自分の実績):
     cleared      … 全ラウンドに勝った(= ボスを たおした)
     maxedMash    … 連打勝負で MAX に届いた回数
     finisherUsed … 必殺技を出した
     mergedStar3  … 合体で ★3 を作った回数(パック・ドローで来た ★3 は 数えない)
     comebackWin  … あるラウンドで のこり HP が 最大の 20% 以下(0 は のぞく)になってから そのラウンドに勝った
     turns        … 全ラウンドの合計ターン
   ================================================================== */
const TOUGH_TURNS = 10;      // ねばりづよいせんし(仮。シミュレーションの 平均 6.1〜7.2 ターンより 長い試合)
const COMEBACK_RATIO = 0.2;  // ぎゃくてんヒーロー
// 優先の順(はじめが メイン)。色は どれも 金の台に 面の色・リボンだけ変える(勝ち負けで 品質に差をつけない)
const TITLE_DEFS = [
  { key: 'king', name: 'モンじゃん王', msg: 'ボスを たおした チャンピオン！', icon: 'crown', face: ['#fff3c4', '#ffc93a', '#b8700f'], rib: ['#e2354a', '#8e1020'], monmon: 'チャンピオン おめでとう！', when: (s) => s.cleared },
  { key: 'comeback', name: 'ぎゃくてんヒーロー', msg: 'ピンチから かちあがったぞ！', icon: 'comeback', face: ['#ffe0e6', '#ff6d86', '#a8193a'], rib: ['#ff5a7a', '#a0123a'], monmon: 'ピンチでも あきらめなかったね！', when: (s) => s.comebackWin },
  { key: 'rendan', name: 'れんだマスター', msg: 'ものすごい れんだだったね！', icon: 'rendan', face: ['#ffe9c8', '#ff9a3a', '#b44a08'], rib: ['#ff8a1e', '#a83a06'], monmon: 'ゆびが すごく はやかったよ！', when: (s) => s.maxedMash > 0 },
  { key: 'finisher', name: 'ひっさつマスター', msg: 'ひっさつわざが きまったね！', icon: 'finisher', face: ['#efe2ff', '#9a6cf2', '#4a2196'], rib: ['#8e5cf0', '#3e1a86'], monmon: 'ひっさつわざ かっこよかった！', when: (s) => s.finisherUsed },
  { key: 'merge', name: 'がったいめいじん', msg: 'つよい カードを つくったね！', icon: 'merge', face: ['#e2ffd6', '#6ccf4a', '#236b1a'], rib: ['#4cb43a', '#1f6a17'], monmon: '★3 の カード できたね！', when: (s) => s.mergedStar3 > 0 },
  { key: 'tough', name: 'ねばりづよいせんし', msg: 'さいごまで あきらめなかったね！', icon: 'tough', face: ['#dcefff', '#4a9cf0', '#164f86'], rib: ['#3a8fe8', '#163f7a'], monmon: 'ながい たたかい おつかれさま！', when: (s) => s.turns >= TOUGH_TURNS },
  { key: 'buddy', name: 'モンスターのあいぼう', msg: 'キミと モンスターは さいこうの コンビ！', icon: 'buddy', face: ['#ffe6f2', '#ff86bd', '#ad3a72'], rib: ['#ff7ab8', '#a8336c'], monmon: 'また モンスターに あいに きてね！', when: () => false },
];
/** 取れた称号を 優先の順で(かならず1つ以上。何もなければ「モンスターのあいぼう」) */
function judgeTitles(stats) {
  const got = TITLE_DEFS.filter((t) => t.key !== 'buddy' && t.when(stats));
  return got.length ? got : [TITLE_DEFS.find((t) => t.key === 'buddy')];
}
/** 逆転の境い目:0 より大きく、最大の 20% 以下(本編では ラウンドごとの いちばん低い HP で見る) */
function isPinch(hp, maxHp) { return hp > 0 && hp <= maxHp * COMEBACK_RATIO; }

/** 負けたときの モンモンの ことば(戦績と 矛盾しない ものだけ) */
function cheerLine(o) {
  const close = o.cpuHpRatio <= 0.3;
  if (o.boss) {
    if (close) return ['あと すこしで ボスに かてたね！', 'つよい ボスに いどんだね！'];
    return ['ボスまで きたね！ すごい！', o.defeated >= 1 ? `${o.defeated}たいも たおしたね！` : 'つよい ボスに いどんだね！'];
  }
  if (close) return ['あと すこしだったね！', 'さいごまで がんばったね！'];
  return ['さいごまで がんばったね！', 'キミの モンスター かっこよかったよ！'];
}

/* ==================================================================
   土台
   ================================================================== */
const $ = (id) => document.getElementById(id);
const ST = $('st');
const opt = { power: 'std', reduce: false, sound: false };
let paused = false;
let speed = 1;
let skipping = false;
let R = Math.random;
const rand = (a, b) => a + R() * (b - a);
const pick = (arr) => arr[Math.floor(R() * arr.length)];
function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const MULT = () => ({ low: 0.55, std: 1, high: 1.6 }[opt.power]) * (opt.reduce ? 0.4 : 1);
const SHAKE = () => ({ low: 0.5, std: 1, high: 1.3 }[opt.power]) * (opt.reduce ? 0.3 : 1);
const FLASH = () => (opt.reduce ? 0.25 : 1);

function el(tag, cls, parent, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  if (parent) parent.appendChild(e);
  return e;
}
function fit() { ST.style.transform = `scale(${$('screen').clientWidth / 1920})`; }
addEventListener('resize', fit);

/** 字が はみ出すときだけ 小さくする(長い名前) */
function fitText(node, maxW, minRatio = 0.5) {
  const base = parseFloat(getComputedStyle(node).fontSize);
  let size = base;
  // 箱の幅ではなく 字の幅で測る(いったん 中身の幅にして 測り、もどす)
  const w0 = node.style.width;
  const m0 = node.style.maxWidth;
  const f0 = node.style.flex;
  node.style.width = 'max-content';
  node.style.maxWidth = 'none';
  node.style.flex = 'none';
  while (node.offsetWidth > maxW && size > base * minRatio) {
    size -= 2;
    node.style.fontSize = size + 'px';
  }
  node.style.width = w0;
  node.style.maxWidth = m0;
  node.style.flex = f0;
}

/* ==================================================================
   音(合成音 + 今ある録音・BGM。読めなければ 合成音)
   ================================================================== */
const Snd = {
  ac: null, out: null, bgm: null, noiseBuf: null,
  ctx() {
    if (!this.ac) {
      this.ac = new AudioContext();
      const comp = this.ac.createDynamicsCompressor();
      this.out = this.ac.createGain();
      this.out.gain.value = 0.6;
      this.out.connect(comp).connect(this.ac.destination);
      const len = this.ac.sampleRate;
      this.noiseBuf = this.ac.createBuffer(1, len, len);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ac.state === 'suspended') this.ac.resume();
    return this.ac;
  },
  tone(at, f, dur, vol, type = 'sine', f2) {
    const ac = this.ctx();
    const t = ac.currentTime + at;
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + dur + 0.05);
  },
  noise(at, dur, vol, freq, q = 1, type = 'bandpass', f2) {
    const ac = this.ctx();
    const t = ac.currentTime + at;
    const src = ac.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const fl = ac.createBiquadFilter();
    fl.type = type;
    fl.frequency.setValueAtTime(freq, t);
    if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur);
    fl.Q.value = q;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(fl).connect(g).connect(this.out);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.05);
  },
  sample(file, vol, fallback) {
    const a = new Audio(SFX_BASE + file);
    a.volume = vol;
    a.playbackRate = speed;
    a.play().catch(() => fallback && fallback());
    a.onerror = () => fallback && fallback();
  },
  playBgm(file, vol = 0.5, { loop = false, from = 0 } = {}) {
    this.stopBgm();
    const a = new Audio(BASE + '/audio/' + file);
    a.volume = vol;
    a.loop = loop;
    a.currentTime = from;
    a.playbackRate = speed;
    a.play().catch(() => {});
    this.bgm = a;
  },
  fadeBgm(to, sec) {
    const a = this.bgm;
    if (!a) return;
    const from = a.volume;
    const t0 = performance.now();
    const step = () => {
      if (this.bgm !== a) return;
      const k = Math.min(1, (performance.now() - t0) / (sec * 1000));
      a.volume = Math.max(0, from + (to - from) * k);
      if (k < 1) requestAnimationFrame(step);
      else if (to <= 0) this.stopBgm();
    };
    step();
  },
  stopBgm() { if (this.bgm) { this.bgm.pause(); this.bgm = null; } },
};
const C = { c4: 261.63, e4: 329.63, g4: 392, c5: 523.25, d5: 587.33, e5: 659.25, g5: 783.99, a5: 880, c6: 1046.5, e6: 1318.5, g6: 1568, c7: 2093 };
const SFX = {
  impact() { Snd.tone(0, 115, 0.19, 0.18, 'triangle', 42); Snd.noise(0, 0.12, 0.25, 900, 0.8); },
  impactBig() { Snd.tone(0, 90, 0.5, 0.35, 'sine', 35); Snd.noise(0, 0.35, 0.35, 600, 0.7, 'lowpass'); },
  hpLoss() { Snd.tone(0, 390, 0.28, 0.06, 'sine', 210); },
  whoosh() { Snd.noise(0, 0.4, 0.14, 400, 1.2, 'bandpass', 3200); },
  // いまの victory / defeat(gameAudio.ts と同じ)
  oldVictory() { [C.c5, C.e5, C.g5, C.c6].forEach((f, i) => Snd.tone([0, 0.13, 0.26, 0.43][i], f, i === 3 ? 0.42 : 0.2, 0.075)); },
  oldDefeat() { [392, 329.63, 261.63, 196].forEach((f, i) => Snd.tone(i * 0.16, f, 0.23, 0.055, 'triangle')); },
  // 1戦目の 小さな勝利の音
  jingle() {
    [C.g4, C.c5, C.e5, C.g5].forEach((f, i) => Snd.tone(i * 0.09, f, 0.18, 0.08, 'triangle'));
    Snd.tone(0.36, C.c6, 0.5, 0.09, 'triangle');
    Snd.tone(0.36, C.e5, 0.5, 0.05, 'square');
  },
  hop() { Snd.tone(0, 280, 0.14, 0.12, 'sine', 640); },
  pop() { Snd.tone(0, 520, 0.09, 0.09, 'sine', 980); },
  confetti() { Snd.noise(0, 0.18, 0.08, 6000, 0.7, 'highpass'); Snd.noise(0.07, 0.2, 0.05, 7000, 0.7, 'highpass'); },
  // ボスへの期待:太鼓2つ + 上がる音
  bossOmen() {
    Snd.tone(0, 95, 0.45, 0.32, 'sine', 45); Snd.noise(0, 0.2, 0.12, 300, 1, 'lowpass');
    Snd.tone(0.18, 95, 0.45, 0.32, 'sine', 45); Snd.noise(0.18, 0.2, 0.12, 300, 1, 'lowpass');
    Snd.tone(0.34, 196, 0.6, 0.05, 'sawtooth', 392);
    Snd.tone(0.34, 233, 0.6, 0.035, 'square', 466);
  },
  boom() { Snd.tone(0, 130, 0.7, 0.42, 'sine', 38); Snd.noise(0, 0.6, 0.28, 900, 0.6, 'lowpass', 200); Snd.noise(0.02, 0.5, 0.1, 5000, 0.8, 'highpass'); },
  firework() {
    Snd.noise(0, 0.12, 0.18, 700, 1, 'lowpass');
    for (let i = 0; i < 10; i++) Snd.noise(0.12 + Math.random() * 0.6, 0.03, 0.06 + Math.random() * 0.05, 3000 + Math.random() * 4000, 2);
  },
  fanfare() {
    const seq = [[0, C.g4, 0.12], [0.14, C.g4, 0.12], [0.28, C.g4, 0.12], [0.42, C.c5, 0.55], [0.98, C.e5, 0.2], [1.18, C.g5, 0.2], [1.38, C.c6, 0.8]];
    for (const [t, f, d] of seq) { Snd.tone(t, f, d, 0.08, 'square'); Snd.tone(t, f / 2, d, 0.06, 'triangle'); }
  },
  slam() { Snd.tone(0, 160, 0.25, 0.3, 'sine', 60); Snd.noise(0, 0.12, 0.2, 1500, 0.8, 'lowpass'); },
  bell() { Snd.tone(0, C.e6, 0.9, 0.08); Snd.tone(0, C.g6 * 1.26, 0.7, 0.04); Snd.tone(0, 160, 0.15, 0.2, 'sine', 80); },
  crown() { Snd.sample('metal1.mp3', 0.55, () => SFX.bell()); Snd.tone(0.02, C.c6, 1.1, 0.06); Snd.tone(0.02, C.g6, 0.9, 0.04); Snd.tone(0, 140, 0.2, 0.25, 'sine', 70); },
  shimmer() { for (let i = 0; i < 9; i++) Snd.tone(i * 0.045, 1600 + Math.random() * 2600, 0.25, 0.025); },
  chime() { [C.c6, C.e6, C.g6, C.c7].forEach((f, i) => Snd.tone(i * 0.07, f, 0.6, 0.06)); },
  // 敗北:いまより 短く やわらかく(3音で 下がりきらない)
  defeatSoft() { [C.e5, C.d5, C.c5].forEach((f, i) => Snd.tone(i * 0.17, f, 0.3, 0.05, 'triangle')); },
  rise() { Snd.tone(0, 262, 0.5, 0.07, 'sine', 523); [C.c5, C.e5, C.g5].forEach((f) => Snd.tone(0.42, f, 0.55, 0.035, 'triangle')); },
  cheer() { [C.c5, C.e5, C.g5, C.c6].forEach((f, i) => Snd.tone(i * 0.08, f, 0.3, 0.06, 'triangle')); },
  drumroll(sec = 0.45) { const n = Math.round(sec / 0.035); for (let i = 0; i < n; i++) Snd.noise(i * 0.035, 0.03, 0.03 + (0.1 * i) / n, 1100, 0.9); Snd.tone(0, 330, sec, 0.04, 'sine', 990); },
  medalLand() { SFX.bell(); SFX.chime(); },
  stamp() { Snd.tone(0, 150, 0.12, 0.3, 'sine', 60); Snd.noise(0, 0.05, 0.18, 1800, 0.8, 'lowpass'); },
  tick() { Snd.tone(0, 1200, 0.03, 0.015); },
};
/** タイムラインから鳴らす(スキップで 一気に進めるときは 鳴らさない) */
function sfx(name, ...args) { if (opt.sound && !skipping) try { SFX[name](...args); } catch (e) { /* 音が出せない */ } }

/* ==================================================================
   粒(canvas 2枚:back = カードの うしろ / front = カードの 前。顔に かぶせない粒は back)
   ================================================================== */
const Px = { layers: {}, list: [] };
const CAP = () => ({ low: 200, std: 360, high: 560 }[opt.power]);
function pxCanvas(parent, name) {
  const cv = el('canvas', 'cv', parent);
  cv.width = 1920;
  cv.height = 1080;
  Px.layers[name] = cv.getContext('2d');
  return cv;
}
function addP(p) {
  if (Px.list.length >= CAP() || !Px.layers[p.L]) return;
  Px.list.push(Object.assign({ age: 0, rot: rand(0, 6.28), vr: rand(-6, 6), flip: rand(0, 6.28), vflip: rand(4, 10), drag: 0, g: 0, size: 10, sway: 0 }, p));
}
function starPath(ctx, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (Math.PI / 5) * i - Math.PI / 2;
    const rr = i % 2 ? r * 0.45 : r;
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
}
gsap.ticker.add((time, dtMs) => {
  if (paused) return;
  const dt = (Math.min(dtMs, 50) / 1000) * speed;
  for (const ctx of Object.values(Px.layers)) ctx.clearRect(0, 0, 1920, 1080);
  const keep = [];
  for (const p of Px.list) {
    p.age += dt;
    if (p.age >= p.life) continue;
    if (p.delay && p.age < p.delay) { keep.push(p); continue; }
    if (p.tx != null) {
      // 集まる粒:メダルの位置へ 吸いこまれる
      const k = Math.min(1, dt * (4 + p.age * 10));
      p.x += (p.tx - p.x) * k;
      p.y += (p.ty - p.y) * k;
    } else {
      p.vy += p.g * dt;
      if (p.drag) { const f = Math.max(0, 1 - p.drag * dt); p.vx *= f; p.vy *= f; }
      if (p.maxVy && p.vy > p.maxVy) p.vy = p.maxVy;
      p.x += (p.vx + (p.sway ? Math.sin(p.age * 3 + p.flip) * p.sway : 0)) * dt;
      p.y += p.vy * dt;
    }
    p.rot += p.vr * dt;
    p.flip += p.vflip * dt;
    const ctx = Px.layers[p.L];
    const t = p.age / p.life;
    let a = p.twinkle ? Math.sin(Math.PI * t) : t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
    ctx.globalAlpha = Math.max(0, a);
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
    keep.push(p);
  }
  for (const ctx of Object.values(Px.layers)) { ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; }
  Px.list = keep;
});
const GOLDS = ['#ffd75a', '#ffe9a8', '#ffb02e', '#fff6c2'];
const RAINBOW = ['#ff5a5a', '#ffb02e', '#ffe14a', '#6ccf4a', '#3ab0ff', '#8e6cf2', '#ff7ab8', '#ffd75a', '#ffffff'];
const LIGHT = ['#ffe9a8', '#ffffff', '#a6ec7c', '#f7a8c4', '#ffd75a'];
function confettiRain(n, colors, L = 'back') {
  n = Math.round(n * MULT());
  for (let i = 0; i < n; i++) addP({ L, shape: 'rect', x: rand(0, 1920), y: rand(-420, -20), vx: rand(-40, 40), vy: rand(120, 260), g: 220, maxVy: 300, sway: rand(30, 70), size: rand(14, 24), color: pick(colors), life: rand(4.5, 6.5) });
}
function confettiCannon(x, y, angle, n, colors, L = 'back') {
  n = Math.round(n * MULT());
  for (let i = 0; i < n; i++) {
    const a = ((angle + rand(-16, 16)) * Math.PI) / 180;
    const v = rand(900, 1700);
    addP({ L, shape: 'rect', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 900, drag: 1.7, maxVy: 320, sway: rand(20, 60), size: rand(14, 26), color: pick(colors), life: rand(3.2, 4.8) });
  }
}
function firework(x, y, colors, n = 70, L = 'back') {
  n = Math.round(n * MULT());
  const base = pick(colors);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rand(-0.05, 0.05);
    const v = rand(260, 520);
    addP({ L, shape: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 160, drag: 1.4, size: rand(4, 7), color: R() < 0.7 ? base : pick(colors), life: rand(1.1, 1.7) });
  }
  for (let i = 0; i < n / 6; i++) {
    const a = rand(0, 6.28);
    const v = rand(100, 300);
    addP({ L, shape: 'star', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 120, drag: 1.2, size: rand(7, 12), color: '#ffe680', life: rand(1, 1.6), twinkle: true });
  }
}
function starBurst(x, y, n, colors = GOLDS, L = 'front', speed = [300, 700]) {
  n = Math.round(n * MULT());
  for (let i = 0; i < n; i++) {
    const a = rand(0, 6.28);
    const v = rand(speed[0], speed[1]);
    addP({ L, shape: 'star', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120, g: 500, drag: 1.6, size: rand(12, 22), color: pick(colors), life: rand(0.7, 1.2) });
  }
}
function sparkleAround(cx, cy, rx, ry, n, colors = GOLDS, L = 'back') {
  n = Math.round(n * MULT());
  for (let i = 0; i < n; i++) {
    const a = rand(0, 6.28);
    const r = rand(0.75, 1.1);
    addP({ L, shape: 'star', x: cx + Math.cos(a) * rx * r, y: cy + Math.sin(a) * ry * r, vx: rand(-10, 10), vy: rand(-60, -20), size: rand(8, 16), color: pick(colors), life: rand(1.2, 2.2), twinkle: true, delay: rand(0, 0.6) });
  }
}
function converge(tx, ty, n, L = 'front') {
  n = Math.round(n * MULT());
  for (let i = 0; i < n; i++) {
    const a = rand(0, 6.28);
    const r = rand(260, 520);
    addP({ L, shape: 'star', x: tx + Math.cos(a) * r, y: ty + Math.sin(a) * r, tx, ty, size: rand(6, 11), color: pick(GOLDS), life: rand(0.42, 0.55), twinkle: true, delay: rand(0, 0.12) });
  }
}

/** 揺れ(本編の shake.ts と同じ考え:揺れ = 最大 × trauma²、だんだん弱まる)。.shaker を 動かす */
function shake(tl, target, at, trauma) {
  const max = 34 * SHAKE();
  if (max <= 0.5) return;
  const step = 0.04;
  const n = Math.max(3, Math.round(trauma / 1.6 / step));
  for (let i = 0; i < n; i++) {
    const tr = trauma * (1 - i / n);
    const a = max * tr * tr;
    tl.to(target, { x: rand(-1, 1) * a, y: rand(-1, 1) * a * 0.65, rotation: rand(-1, 1) * a * 0.03, duration: step, ease: 'sine.inOut' }, at + i * step);
  }
  tl.to(target, { x: 0, y: 0, rotation: 0, duration: step }, at + n * step);
}

/* ==================================================================
   SVG:メダル・王冠(絵文字は 使わない。本編では そのまま コンポーネントにできる)
   ================================================================== */
let uidN = 0;
const uid = () => 'u' + ++uidN;
function starD(cx, cy, R1, r1, n = 5) {
  let d = '';
  for (let i = 0; i < n * 2; i++) {
    const a = (Math.PI / n) * i - Math.PI / 2;
    const rr = i % 2 ? r1 : R1;
    d += (i ? 'L' : 'M') + (cx + Math.cos(a) * rr).toFixed(1) + ' ' + (cy + Math.sin(a) * rr).toFixed(1);
  }
  return d + 'Z';
}
const INK = '#173A2E';
const HEART = 'M100 152 C62 126 46 106 50 84 C54 62 82 56 100 80 C118 56 146 62 150 84 C154 106 138 126 100 152Z';
const BOLT = 'M112 44 L80 104 L99 104 L86 160 L126 92 L106 92 L120 44Z';
const goldStops = '<stop offset="0" stop-color="#fff6c2"/><stop offset=".28" stop-color="#ffd65a"/><stop offset=".55" stop-color="#e0921c"/><stop offset=".78" stop-color="#ffe680"/><stop offset="1" stop-color="#b0640e"/>';
const ICONS = {
  crown: (g) => `
    <path d="M56 130 L48 76 L74 100 L100 62 L126 100 L152 76 L144 130Z" fill="url(#${g}gold)" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>
    <rect x="52" y="124" width="96" height="18" rx="5" fill="url(#${g}gold2)" stroke="${INK}" stroke-width="5"/>
    <circle cx="48" cy="74" r="7" fill="#fff" stroke="${INK}" stroke-width="3"/><circle cx="100" cy="59" r="8" fill="#fff" stroke="${INK}" stroke-width="3"/><circle cx="152" cy="74" r="7" fill="#fff" stroke="${INK}" stroke-width="3"/>
    <path d="M100 92 L110 106 L100 120 L90 106Z" fill="#e8304a" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
    <circle cx="100" cy="133" r="5" fill="#e8304a" stroke="${INK}" stroke-width="2"/><circle cx="76" cy="133" r="4" fill="#3aa0ff" stroke="${INK}" stroke-width="2"/><circle cx="124" cy="133" r="4" fill="#4cd06a" stroke="${INK}" stroke-width="2"/>`,
  rendan: () => `
    <path d="M100 36 C112 56 134 64 132 92 C142 88 144 78 143 70 C160 94 162 126 138 138 L62 138 C38 126 40 94 57 70 C56 78 58 88 68 92 C66 64 88 56 100 36Z" fill="#ff6a1e" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
    <path d="M100 64 C108 78 122 86 120 104 C118 118 82 118 80 104 C78 88 92 78 100 64Z" fill="#ffd23f"/>
    <path d="M56 120 L56 136 A44 15 0 0 0 144 136 L144 120Z" fill="#a8141c" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
    <ellipse cx="100" cy="120" rx="44" ry="15" fill="#ff3b3b" stroke="${INK}" stroke-width="4"/>
    <ellipse cx="86" cy="116" rx="16" ry="5" fill="#fff" opacity=".65"/>`,
  finisher: () => `
    <path d="${starD(100, 104, 54, 23)}" fill="#fff4c0" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
    <path d="${BOLT}" fill="#ffb02e" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
    <path d="M108 52 L88 96" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".7"/>`,
  merge: (g) => `
    <g transform="rotate(-14 82 94)"><rect x="56" y="58" width="52" height="70" rx="8" fill="#fff8e6" stroke="${INK}" stroke-width="4"/><rect x="63" y="66" width="38" height="30" rx="4" fill="#6cc04a"/><rect x="63" y="102" width="38" height="6" rx="3" fill="#cfd8c0"/></g>
    <g transform="rotate(12 118 92)"><rect x="92" y="56" width="52" height="70" rx="8" fill="#fff8e6" stroke="${INK}" stroke-width="4"/><rect x="99" y="64" width="38" height="30" rx="4" fill="#f7a8c4"/><rect x="99" y="100" width="38" height="6" rx="3" fill="#cfd8c0"/></g>
    <path d="${starD(70, 146, 14, 6)}" fill="url(#${g}gold)" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
    <path d="${starD(100, 152, 16, 7)}" fill="url(#${g}gold)" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
    <path d="${starD(130, 146, 14, 6)}" fill="url(#${g}gold)" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>`,
  comeback: () => `
    <path d="${HEART}" fill="#ff3b5c" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>
    <ellipse cx="76" cy="82" rx="12" ry="7" fill="#fff" opacity=".6" transform="rotate(-30 76 82)"/>
    <path d="${BOLT}" fill="#ffe14a" stroke="${INK}" stroke-width="4" stroke-linejoin="round" transform="translate(4 -2) scale(.95)" transform-origin="100 100"/>`,
  tough: (g) => `
    <path d="M100 40 L148 58 C148 110 132 136 100 158 C68 136 52 110 52 58Z" fill="#2f7fd8" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>
    <path d="M100 52 L136 66 C136 106 124 126 100 144 C76 126 64 106 64 66Z" fill="#7cc0ff" opacity=".55"/>
    <path d="${starD(100, 98, 30, 13)}" fill="url(#${g}gold)" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`,
  buddy: (g) => `
    <path d="${HEART}" fill="#ff6fae" stroke="${INK}" stroke-width="5" stroke-linejoin="round" transform="translate(-6 6)"/>
    <ellipse cx="70" cy="88" rx="12" ry="7" fill="#fff" opacity=".6" transform="rotate(-30 70 88)"/>
    <path d="${starD(136, 66, 22, 9)}" fill="url(#${g}gold)" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
    <path d="${starD(60, 140, 9, 4)}" fill="#fff" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>`,
};
function medalSVG(t) {
  const g = uid();
  let beads = '';
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    beads += `<circle cx="${(100 + Math.cos(a) * 85).toFixed(1)}" cy="${(100 + Math.sin(a) * 85).toFixed(1)}" r="4.2" fill="#fff3b0" stroke="#a8600e" stroke-width="1.2"/>`;
  }
  return `<svg viewBox="0 0 200 250" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <linearGradient id="${g}gold" x1="0" y1="0" x2="1" y2="1">${goldStops}</linearGradient>
    <linearGradient id="${g}gold2" x1="1" y1="1" x2="0" y2="0">${goldStops}</linearGradient>
    <radialGradient id="${g}face" cx=".38" cy=".3" r=".85"><stop offset="0" stop-color="${t.face[0]}"/><stop offset=".55" stop-color="${t.face[1]}"/><stop offset="1" stop-color="${t.face[2]}"/></radialGradient>
    <linearGradient id="${g}rib" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${t.rib[0]}"/><stop offset="1" stop-color="${t.rib[1]}"/></linearGradient>
    <linearGradient id="${g}shine" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".9"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
    <clipPath id="${g}clip"><circle cx="100" cy="100" r="93"/></clipPath>
  </defs>
  <g stroke="${INK}" stroke-width="5" stroke-linejoin="round">
    <path d="M68 150 L44 242 L64 230 L80 248 L100 166Z" fill="url(#${g}rib)"/>
    <path d="M132 150 L156 242 L136 230 L120 248 L100 166Z" fill="url(#${g}rib)"/>
  </g>
  <path d="M74 160 L58 226 M126 160 L142 226" stroke="#fff" stroke-width="5" opacity=".35"/>
  <circle cx="100" cy="100" r="94" fill="url(#${g}gold)" stroke="${INK}" stroke-width="6"/>
  ${beads}
  <circle cx="100" cy="100" r="76" fill="url(#${g}gold2)" stroke="#8a520f" stroke-width="2"/>
  <circle cx="100" cy="100" r="68" fill="url(#${g}face)" stroke="${INK}" stroke-width="4"/>
  <circle cx="100" cy="100" r="61" fill="none" stroke="#fff" stroke-width="2" stroke-dasharray="2 7" opacity=".5"/>
  ${ICONS[t.icon](g)}
  <ellipse cx="74" cy="52" rx="36" ry="14" fill="#fff" opacity=".35" transform="rotate(-28 74 52)"/>
  <g clip-path="url(#${g}clip)"><g transform="rotate(22 100 100)"><rect class="gloss-band" x="-120" y="-40" width="56" height="290" fill="url(#${g}shine)"/></g></g>
</svg>`;
}
function crownSVG() {
  const g = uid();
  return `<svg viewBox="0 0 300 200" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <linearGradient id="${g}c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff6c2"/><stop offset=".3" stop-color="#ffd65a"/><stop offset=".62" stop-color="#e0921c"/><stop offset=".82" stop-color="#ffe680"/><stop offset="1" stop-color="#b0640e"/></linearGradient>
    <linearGradient id="${g}b" x1="0" y1="0" x2="1" y2="1">${goldStops}</linearGradient>
    <radialGradient id="${g}r" cx=".35" cy=".3"><stop offset="0" stop-color="#ffb3be"/><stop offset=".5" stop-color="#e8304a"/><stop offset="1" stop-color="#7a0a1c"/></radialGradient>
    <radialGradient id="${g}p" cx=".35" cy=".3"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#e8dcc0"/></radialGradient>
    <linearGradient id="${g}s" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".95"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
    <clipPath id="${g}k"><path d="M40 160 L24 58 L88 110 L150 26 L212 110 L276 58 L260 160Z"/><rect x="32" y="146" width="236" height="38" rx="10"/></clipPath>
  </defs>
  <path d="M40 160 L24 58 L88 110 L150 26 L212 110 L276 58 L260 160Z" fill="url(#${g}c)" stroke="${INK}" stroke-width="8" stroke-linejoin="round"/>
  <path d="M46 148 L36 80 L88 124 L150 48" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" opacity=".55"/>
  <path d="M150 90 L168 116 L150 142 L132 116Z" fill="url(#${g}r)" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>
  <circle cx="92" cy="134" r="9" fill="#3aa0ff" stroke="${INK}" stroke-width="4"/><circle cx="208" cy="134" r="9" fill="#4cd06a" stroke="${INK}" stroke-width="4"/>
  <rect x="32" y="146" width="236" height="38" rx="10" fill="url(#${g}b)" stroke="${INK}" stroke-width="8"/>
  <circle cx="150" cy="165" r="12" fill="url(#${g}r)" stroke="${INK}" stroke-width="4"/>
  <circle cx="96" cy="165" r="8" fill="#3aa0ff" stroke="${INK}" stroke-width="3.5"/><circle cx="204" cy="165" r="8" fill="#4cd06a" stroke="${INK}" stroke-width="3.5"/>
  <circle cx="58" cy="165" r="5" fill="url(#${g}p)" stroke="${INK}" stroke-width="2.5"/><circle cx="123" cy="165" r="5" fill="url(#${g}p)" stroke="${INK}" stroke-width="2.5"/><circle cx="177" cy="165" r="5" fill="url(#${g}p)" stroke="${INK}" stroke-width="2.5"/><circle cx="242" cy="165" r="5" fill="url(#${g}p)" stroke="${INK}" stroke-width="2.5"/>
  <circle cx="24" cy="58" r="13" fill="url(#${g}p)" stroke="${INK}" stroke-width="6"/><circle cx="150" cy="24" r="15" fill="url(#${g}p)" stroke="${INK}" stroke-width="6"/><circle cx="276" cy="58" r="13" fill="url(#${g}p)" stroke="${INK}" stroke-width="6"/>
  <g clip-path="url(#${g}k)"><g transform="rotate(20 150 100)"><rect class="gloss-band" x="-160" y="-60" width="60" height="320" fill="url(#${g}s)"/></g></g>
</svg>`;
}

/* ==================================================================
   部品
   ================================================================== */
function monCard(parent, m, { stats = false, cpu = false, hp = 1, hpNum = '' } = {}) {
  const type = TYPE_KEY[m.attr] || 'neutral';
  const c = el('div', 'mc', parent);
  const head = el('header', 'mc__head', c);
  const h2 = el('h2', '', head);
  h2.textContent = m.name;
  el('span', `badge el-${type}`, head, `${m.attr}タイプ`);
  const frame = el('div', 'mc__frame', c);
  const im = el('img', '', frame);
  im.src = BASE + m.img;
  im.alt = '';
  let fill = null;
  let num = null;
  if (stats) {
    const s = el('div', 'mc__stats', c);
    el('small', '', s, 'HP');
    const bar = el('div', 'hp', s);
    fill = el('i', '', bar);
    gsap.set(fill, { scaleX: hp, transformOrigin: '0 50%' });
    num = el('span', 'hp-num', s, hpNum);
  }
  return { c, h2, frame, fill, num };
}
/** 名前が長いときは カードの名前の字を 小さくする(本編の … で切るのを 表彰の場では やめる案) */
function fitCardName(card) { fitText(card.h2, card.h2.parentElement.clientWidth - card.h2.nextElementSibling.offsetWidth - 44, 0.55); }

function battleLayer(parent, d, { boss, plHp, cpuHp }) {
  const bt = el('div', 'bt', parent);
  el('div', 'bt-glow', bt).style.left = '-30px';
  el('div', 'bt-glow bt-glow--cpu', bt);
  const top = el('div', 'bt-top', bt, `<span>${boss ? 'ボス' : '1たいめ'}</span><span>ターン ${boss ? 4 : 5}</span>`);
  const field = el('div', 'bt-field', bt, `<img src="${BASE}/assets/janken/janken_gu_256.png" style="left:70px" alt=""><img src="${BASE}/assets/janken/janken_choki_256.png" style="left:260px" alt="">`);
  const mk = (side, m, hp, max) => {
    const f = el('div', `fighter fighter--${side}${side === 'cpu' ? ' cpu' : ''}`, bt);
    el('div', 'tag', f, side === 'cpu' ? (boss ? 'ボス' : 'あいて') : 'あなた');
    const card = monCard(f, m, { stats: true, hp, hpNum: `${Math.round(hp * max)}` });
    const flash = el('div', 'hitflash', f);
    return { f, card, flash, max };
  };
  const pl = mk('player', d.player, plHp, 100);
  const cpu = mk('cpu', d.cpu, cpuHp, boss ? 60 : 44);
  const hand = el('div', 'bt-hand', bt);
  [0, 1, 2, 3].forEach((i) => { const b = el('i', '', hand); b.style.left = 560 + i * 190 + 'px'; });
  const dmg = el('div', 'dmg', bt);
  return { bt, top, field, pl, cpu, hand, dmg };
}
const PL_CENTER = { x: 330, y: 400 };

/** 決着の 最後の一撃(0 から。決着の時刻を返す) */
function preroll(tl, B, { winner, fling = false, finisher = false }) {
  const att = winner === 'player' ? B.pl : B.cpu;
  const def = winner === 'player' ? B.cpu : B.pl;
  const dir = winner === 'player' ? 1 : -1;
  if (finisher) {
    // 必殺技のカットインと とどめの吹き飛ばしは 本編の SpecialCutin 側。ここは そのあとの 静かな場から
    gsap.set(def.f, { opacity: 0 });
    gsap.set(def.card.fill, { scaleX: 0 });
    def.card.num.textContent = '0';
    return 0.35;
  }
  tl.to(att.f, { x: 90 * dir, duration: 0.14, ease: 'power2.in' }, 0).to(att.f, { x: 0, duration: 0.3, ease: 'power2.out' }, 0.16);
  tl.call(() => { sfx(fling ? 'impactBig' : 'impact'); sfx('hpLoss'); }, null, 0.15);
  tl.fromTo(def.flash, { opacity: 0.9 }, { opacity: 0, immediateRender: false, duration: 0.3 }, 0.15);
  tl.to(def.f, { keyframes: { x: [-26 * dir, 18 * dir, -10 * dir, 5 * dir, 0] }, duration: 0.35 }, 0.15);
  const dx = winner === 'player' ? 1590 : 330;
  gsap.set(B.dmg, { left: dx - 90, top: 300 });
  B.dmg.textContent = winner === 'player' ? '-14' : '-12';
  tl.fromTo(B.dmg, { opacity: 0, scale: 0.4, y: 20 }, { opacity: 1, scale: 1, y: -30, duration: 0.25, ease: 'back.out(3)' }, 0.16).to(B.dmg, { opacity: 0, y: -70, duration: 0.3 }, 0.6);
  tl.to(def.card.fill, { scaleX: 0, duration: 0.4, ease: 'power2.out' }, 0.2);
  const o = { v: parseInt(def.card.num.textContent, 10) };
  tl.to(o, { v: 0, duration: 0.4, onUpdate: () => { def.card.num.textContent = Math.round(o.v); } }, 0.2);
  tl.to(def.card.c, { filter: 'grayscale(1) brightness(0.6)', duration: 0.35 }, 0.55);
  if (fling) {
    // ボス:ふつうの攻撃で たおしたときは 回りながら 画面の外へ
    tl.to(def.f, { x: 900 * dir, y: -520, rotation: 560 * dir, scale: 0.5, duration: 0.55, ease: 'power2.in' }, 0.62);
    tl.call(() => sfx('whoosh'), null, 0.62);
    return 1.2;
  }
  if (winner === 'cpu') tl.to(def.f, { rotation: -6, y: 24, duration: 0.4, ease: 'power2.out' }, 0.55);
  return 0.95;
}

/** 主役のカード(自分のモンスター)。中は .hero-body(はねる・ゆれる)と うしろの光 */
function heroCard(parent, m, { gold = false, crown = false } = {}) {
  const type = TYPE_KEY[m.attr] || 'neutral';
  const root = el('div', 'hero' + (gold ? ' hero--gold' : ''), parent);
  root.style.setProperty('--tc', TYPE_COLOR[type]);
  const ring = el('div', 'hero-ring', root);
  const aura = el('div', 'hero-aura', root);
  const halo = el('div', 'hero-halo', root);
  const body = el('div', 'hero-body', root);
  body.style.position = 'relative';
  body.style.zIndex = 2;
  const card = monCard(body, m);
  const holo = el('div', 'holo', card.frame);
  const gloss = el('div', 'gloss', card.frame);
  let crownEl = null;
  if (crown) {
    crownEl = el('div', 'crown-slot', body, crownSVG());
    crownEl.style.top = '-136px';
  }
  gsap.set(root, { yPercent: -50 });
  fitCardName(card);
  return { root, ring, aura, halo, body, card, holo, gloss, crown: crownEl };
}
function goldText(parent, text, { size, top, cls = '' }) {
  const w = el('div', 'gold ' + cls, parent);
  w.style.fontSize = size + 'px';
  w.style.top = top + 'px';
  for (const c of text) {
    const ch = el('span', 'ch', w);
    ch.dataset.c = c;
    el('span', 'f', ch).textContent = c;
  }
  return w;
}
function slam(tl, w, at, { from = 2.4, stagger = 0.05 } = {}) {
  const chars = w.querySelectorAll('.ch');
  tl.fromTo(chars, { opacity: 0, scale: from, y: -70, rotation: () => rand(-14, 14) }, { opacity: 1, scale: 1, y: 0, rotation: 0, duration: 0.32, ease: 'back.out(2.2)', stagger }, at);
  return at + 0.32 + stagger * (chars.length - 1);
}
function nextButton(parent, label, top, cls = '') {
  const b = el('div', 'next-btn ' + cls, parent, `<span class="pill-btn"><i class="pad"></i>${label}</span>`);
  b.style.top = top + 'px';
  return b;
}
function monmon(parent, cls, { left, top, size }) {
  const m = el('div', 'monmon ' + cls, parent, `<img src="${BASE}/assets/guide/mascot.webp" alt=""><img class="talk" src="${BASE}/assets/guide/mascot-talk.webp" alt="">`);
  if (left != null) Object.assign(m.style, { left: left + 'px', top: top + 'px', width: size + 'px', height: size + 'px' });
  return m;
}
/** 吹き出しの 字送り(1字 45ms。モンモンの口が かわりばんこ) */
function typeText(tl, node, text, at, mon) {
  const o = { n: 0 };
  const talk = mon && mon.querySelector('.talk');
  node.textContent = '';
  node.classList.add('cur');
  tl.to(o, {
    n: text.length, duration: text.length * 0.045, ease: 'none',
    onUpdate() {
      const n = Math.round(o.n);
      if (node.textContent.length !== n) { node.textContent = text.slice(0, n); if (n % 3 === 0) sfx('tick'); }
      if (talk) talk.style.opacity = n < text.length && Math.floor(n / 2) % 2 ? 1 : 0;
    },
    onComplete() { node.classList.remove('cur'); if (talk) talk.style.opacity = 0; },
  }, at);
  return at + text.length * 0.045;
}
function popIn(tl, target, at, extra = {}) {
  tl.fromTo(target, { opacity: 0, scale: 0.4 }, { opacity: 1, scale: 1, duration: 0.36, ease: 'back.out(2.4)', ...extra }, at);
}
function shakerLayer(root) { return el('div', 'shaker', root); }

/* ==================================================================
   場面:いま(比較用)
   ================================================================== */
function sceneCurBand(root, d, win) {
  const S = shakerLayer(root);
  const B = battleLayer(S, d, { boss: false, plHp: win ? 0.46 : 0.09, cpuHp: win ? 0.27 : d.cpuLeft });
  const tl = gsap.timeline();
  const T0 = preroll(tl, B, { winner: win ? 'player' : 'cpu' });
  const band = el('div', 'cur-band' + (win ? '' : ' cur-band--lose'), S, `<strong>${win ? 'かった！' : 'まけちゃった…'}</strong><span class="pill-btn"><i class="pad"></i>${win ? 'ボスへ すすむ' : 'つぎへ'}</span>`);
  // 本編:命中の CARD_DAMAGE_MS のあとに 帯(0.3秒で 出る)と victory / defeat の音
  tl.to(band, { opacity: 1, duration: 0.3, ease: 'power1.out' }, T0 + 0.3);
  tl.call(() => sfx(win ? 'oldVictory' : 'oldDefeat'), null, T0 + 0.3);
  return { tl, note: 'いま:決着のあと 帯が出るだけ(本編の .cb-round-end)。モンスターは 主役にならない' };
}
function sceneCurResult(root, d, win) {
  const S = shakerLayer(root);
  el('div', 'meadow', S);
  el('div', 'vignette', S);
  const rays = el('div', 'rays' + (win ? '' : ' rays--blue'), S);
  rays.style.left = '570px';
  const wrap = el('div', 'old' + (win ? '' : ' old--lose'), S);
  wrap.style.position = 'absolute';
  wrap.style.inset = 0;
  const head = el('div', 'old-head', wrap);
  const eb = el('p', 'old-eyebrow', head, win ? 'やったね！' : 'ナイスバトル！');
  const h1 = el('h1', '', head, [...(win ? 'しょうり！' : 'おしかった！')].map((c) => `<span>${c}</span>`).join(''));
  const msg = el('p', 'old-msg', head, win ? 'キミとモンスターの ちからで かったよ！' : 'さいごまで かっこよく たたかったね！');
  const vis = el('div', 'old-visual', wrap);
  monCard(vis, d.player);
  const o = d.outcome;
  const rows = [
    `<li class="old-row"><span>あいて</span><span class="cpuname"><span class="thumb"><img src="${BASE + o.cpu.img}" alt=""></span><strong>${o.cpu.name}</strong></span></li>`,
    `<li class="old-row"><span>たおした あいて</span><strong><b>${o.defeated}</b> / ${o.rounds}</strong></li>`,
    `<li class="old-row"><span>ターン</span><strong><b>${o.turns}</b> ターン</strong></li>`,
    `<li class="old-row"><span>のこり HP</span><strong><b>${o.playerHp}</b> / ${o.playerMaxHp}</strong></li>`,
    o.stats.finisherUsed ? '<li class="old-row old-row--sp"><strong>✨ ひっさつわざ を きめた！</strong></li>' : '',
  ];
  const ul = el('ul', 'old-stats', wrap, rows.join(''));
  const deck = el('div', 'deck', S, '<div class="knob knob--l"><i></i></div><div class="knob knob--c knob--call"><i></i><span>つぎへ</span></div><div class="knob knob--r"><i></i></div>');
  const tl = gsap.timeline();
  gsap.to(rays, { rotation: 360, duration: 40, repeat: -1, ease: 'none' });
  tl.fromTo(h1.children, { opacity: 0, scale: 2.4, y: -60 }, { opacity: 1, scale: 1, y: 0, duration: 0.3, ease: 'back.out(2)', stagger: 0.05 }, 0.05);
  popIn(tl, [eb, msg], 0.45);
  tl.fromTo(vis, { y: -700 }, { y: 0, duration: 0.7, ease: 'bounce.out' }, 0.3);
  if (!win) tl.to(vis, { rotation: -3, duration: 0.3 }, 1);
  popIn(tl, ul.children, 0.9, { stagger: 0.08 });
  tl.call(() => opt.sound && Snd.playBgm(win ? 'win-bgm.mp3' : 'lose-bgm.mp3', win ? 0.6 : 0.47), null, 0);
  void deck;
  return { tl, note: 'いま:CardResultScreen。負けは いつも「おしかった！」・必殺技は 札だけ' };
}

/* ==================================================================
   場面:1戦目 勝利(★3)
   ================================================================== */
function sceneR1Win(root, d) {
  const S = shakerLayer(root);
  const B = battleLayer(S, d, { boss: false, plHp: d.outcome.playerHp / 100, cpuHp: 0.27 });
  const bright = el('div', 'dim dim--bright', S);
  pxCanvas(S, 'back');
  const H = heroCard(S, d.player);
  const title = goldText(S, 'かった！', { size: 170, top: 36 });
  const rib = el('div', 'ribbon ribbon--boss', S, 'つぎは <em>ボス</em>だ！！');
  rib.style.top = '800px';
  const btn = nextButton(S, 'ボスへ すすむ！', 912, 'next-btn--call');
  pxCanvas(S, 'front');
  const tl = gsap.timeline();
  const T0 = preroll(tl, B, { winner: 'player' });
  // 0.0 相手が消え、場が明るくなる・勝利の音
  tl.to(B.cpu.f, { y: 90, rotation: 10, scale: 0.8, opacity: 0, duration: 0.45, ease: 'power2.in' }, T0);
  tl.to(bright, { opacity: 1, duration: 0.5 }, T0);
  tl.to([B.hand, B.top, B.field], { opacity: 0, duration: 0.3 }, T0);
  tl.call(() => sfx('jingle'), null, T0);
  // 0.2 自分のカードが まんなかへ
  tl.set(B.pl.f, { opacity: 0 }, T0 + 0.2);
  tl.fromTo(H.root, { opacity: 1, x: PL_CENTER.x - 960, y: PL_CENTER.y - 540, scale: 0.97 }, { x: 0, y: -12, scale: 1, immediateRender: false, duration: 0.45, ease: 'power3.out' }, T0 + 0.2);
  // 0.5 2回 はねる・紙吹雪・オーラが強くなる
  for (const [at, h] of [[T0 + 0.5, 54], [T0 + 0.82, 34]]) {
    tl.to(H.body, { y: -h, scaleY: 1.05, scaleX: 0.96, duration: 0.15, ease: 'power2.out' }, at)
      .to(H.body, { y: 0, scaleY: 1, scaleX: 1, duration: 0.13, ease: 'power2.in' }, at + 0.15)
      .to(H.body, { scaleY: 0.93, scaleX: 1.05, duration: 0.05 }, at + 0.28)
      .to(H.body, { scaleY: 1, scaleX: 1, duration: 0.14, ease: 'back.out(3)' }, at + 0.33);
    tl.call(() => sfx('hop'), null, at);
  }
  tl.call(() => { confettiRain(60, LIGHT); confettiCannon(80, 1000, -62, 26, LIGHT); confettiCannon(1840, 1000, -118, 26, LIGHT); sfx('confetti'); }, null, T0 + 0.5);
  tl.fromTo(H.aura, { opacity: 0, scale: 0.5 }, { opacity: 0.9, scale: 1, duration: 0.6, ease: 'power2.out' }, T0 + 0.5);
  tl.fromTo(H.ring, { opacity: 0 }, { opacity: 0.55, duration: 0.6 }, T0 + 0.5);
  // 0.8 かった!
  const landed = slam(tl, title, T0 + 0.8, { from: 2.6, stagger: 0.06 });
  shake(tl, S, landed - 0.05, 0.35);
  tl.call(() => sfx('slam'), null, landed - 0.08);
  // 1.3 つぎは ボスだ!!
  tl.fromTo(rib, { opacity: 0, scaleX: 0.1 }, { opacity: 1, scaleX: 1, duration: 0.35, ease: 'back.out(2)' }, T0 + 1.3);
  tl.call(() => sfx('bossOmen'), null, T0 + 1.3);
  // 1.8 ボタンの案内
  tl.fromTo(btn, { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: 0.3, ease: 'back.out(2)' }, T0 + 1.8);
  const cy = 528;
  return {
    tl, T0,
    idle() {
      gsap.to(H.body, { y: -10, duration: 1.6, yoyo: true, repeat: -1, ease: 'sine.inOut' });
      gsap.to(H.aura, { scale: 1.08, opacity: 0.75, duration: 1.4, yoyo: true, repeat: -1, ease: 'sine.inOut' });
      gsap.to(H.ring, { rotation: 360, duration: 30, repeat: -1, ease: 'none' });
      gsap.to(btn, { scale: 1.06, duration: 0.6, yoyo: true, repeat: -1, ease: 'sine.inOut' });
      gsap.to(rib, { scale: 1.03, duration: 0.9, yoyo: true, repeat: -1, ease: 'sine.inOut' });
      gsap.to(H.gloss, { x: '66%', duration: 1.4, repeat: -1, repeatDelay: 2.2, ease: 'power1.inOut' });
      let n = 0;
      gsap.delayedCall(0.6, function tick() { if (n++ < 6) { confettiRain(8, LIGHT); gsap.delayedCall(0.7, tick); } });
      sparkleAround(960, cy, 300, 260, 10, LIGHT);
    },
  };
}

/* ==================================================================
   場面:ボス撃破(★5)
   ================================================================== */
function sceneBossWin(root, d) {
  const S = shakerLayer(root);
  const B = battleLayer(S, d, { boss: true, plHp: d.outcome.playerHp / 100, cpuHp: 0.2 });
  const dark = el('div', 'dim dim--dark', S);
  const gala = el('div', 'dim dim--gala', S);
  const rays = el('div', 'gala-rays', S);
  const spotL = el('div', 'spot spot--l', S);
  const spotR = el('div', 'spot spot--r', S);
  pxCanvas(S, 'back');
  const burst = el('div', 'burst', S);
  const H = heroCard(S, d.player, { gold: true, crown: true });
  const title = goldText(S, 'かんぜんしょうり！', { size: 118, top: 22, cls: 'gold--rainbow' });
  const plate = el('div', 'nameplate', S);
  plate.textContent = d.player.name;
  plate.style.top = '792px';
  fitText(plate, 880, 0.55);
  const rib = el('div', 'ribbon', S, '<em>ボス</em>を たおしたぞ！');
  Object.assign(rib.style, { top: '886px', fontSize: '42px', padding: '6px 48px 10px' });
  const btn = nextButton(S, 'つぎへ', 972, 'next-btn--call');
  btn.querySelector('.pill-btn').style.cssText = 'font-size:36px;padding:6px 44px 10px';
  const flash = el('div', 'flash', S);
  pxCanvas(S, 'front');
  const shock = el('div', 'shock', H.body);
  Object.assign(shock.style, { left: '260px', top: '0px' });
  const tl = gsap.timeline();
  const T0 = preroll(tl, B, { winner: 'player', fling: !d.finisherKill, finisher: d.finisherKill });
  const CY = 572; // 主役のカードの中心(高さ 約470・王冠と 見出しが 重ならない位置)
  // 0.0 余韻:暗くなり 止まる(BGM を下げる)
  tl.to(dark, { opacity: 1, duration: 0.18 }, T0);
  tl.to([B.hand, B.top, B.field], { opacity: 0, duration: 0.2 }, T0);
  tl.call(() => opt.sound && Snd.fadeBgm(0, 0.35), null, T0);
  // 0.4 金の光が はじける(光るのは この1回だけ)
  tl.call(() => sfx('boom'), null, T0 + 0.4);
  tl.fromTo(burst, { opacity: 1, scale: 0.08 }, { opacity: 0, scale: 3.4, immediateRender: false, duration: 1.0, ease: 'power2.out' }, T0 + 0.4);
  tl.fromTo(flash, { opacity: 0.6 * FLASH() }, { opacity: 0, immediateRender: false, duration: 0.5, ease: 'power1.out' }, T0 + 0.4);
  tl.to(gala, { opacity: 1, duration: 0.35 }, T0 + 0.4);
  tl.set([dark, B.bt], { opacity: 0 }, T0 + 0.75);
  tl.fromTo(rays, { opacity: 0, scale: 0.5 }, { opacity: 1, scale: 1, duration: 0.8, ease: 'power2.out' }, T0 + 0.4);
  // 0.6 ファンファーレ・花火・紙吹雪
  tl.call(() => {
    if (opt.sound) Snd.playBgm('win-bgm.mp3', 0.6);
    firework(300, 260, RAINBOW, 80); firework(1620, 240, RAINBOW, 80); sfx('firework');
    confettiCannon(60, 1060, -60, 70, RAINBOW); confettiCannon(1860, 1060, -120, 70, RAINBOW);
  }, null, T0 + 0.6);
  const fw = opt.power === 'low' ? [[1.1, 220, 430], [1.25, 1700, 420]] : [[1.0, 220, 430], [1.15, 1700, 420], [1.6, 420, 150], [1.75, 1500, 140], [2.3, 260, 520], [2.45, 1660, 500], [3.1, 380, 220], [3.25, 1540, 240]];
  if (opt.power === 'high') fw.push([3.7, 200, 330], [3.85, 1720, 330], [4.4, 960, 120]);
  for (const [t, x, y] of fw) tl.call(() => { firework(x, y, RAINBOW, 64); sfx('firework'); }, null, T0 + t);
  tl.call(() => confettiRain(110, RAINBOW.concat(GOLDS)), null, T0 + 1.3);
  // 0.8 自分のモンスターが 大きく(行きすぎて もどる)
  tl.set(B.pl.f, { opacity: 0 }, T0 + 0.8);
  tl.fromTo(H.root, { opacity: 1, x: PL_CENTER.x - 960, y: PL_CENTER.y - 540, scale: 0.97 }, { x: 0, y: CY - 540, scale: 1.28, immediateRender: false, duration: 0.45, ease: 'power3.out' }, T0 + 0.8)
    .to(H.root, { scale: 1, duration: 0.4, ease: 'back.out(2.2)' }, T0 + 1.25);
  tl.fromTo(H.halo, { opacity: 0, scale: 0.4 }, { opacity: 1, scale: 1, duration: 0.6 }, T0 + 0.8);
  tl.fromTo(H.aura, { opacity: 0, scale: 0.5 }, { opacity: 0.95, scale: 1.1, duration: 0.7 }, T0 + 0.85);
  tl.fromTo(H.ring, { opacity: 0 }, { opacity: 0.7, duration: 0.7 }, T0 + 0.85);
  tl.fromTo([spotL, spotR], { opacity: 0 }, { opacity: 1, duration: 0.5 }, T0 + 0.95);
  gsap.set(spotL, { rotation: -30 });
  gsap.set(spotR, { rotation: 30 });
  // 1.2 かんぜんしょうり!
  const landed = slam(tl, title, T0 + 1.2, { from: 2.8, stagger: 0.045 });
  tl.call(() => sfx('slam'), null, landed - 0.08);
  shake(tl, S, landed - 0.06, 0.55);
  // 1.8 王冠が ゆっくり降りて 2.4 に着地
  tl.fromTo(H.crown, { opacity: 1, y: -620, rotation: -8 }, { y: -26, rotation: 5, immediateRender: false, duration: 0.5, ease: 'sine.inOut' }, T0 + 1.8)
    .to(H.crown, { y: 0, rotation: 0, duration: 0.1, ease: 'power2.in' }, T0 + 2.3)
    .to(H.crown, { scaleY: 0.82, scaleX: 1.1, duration: 0.06 }, T0 + 2.4)
    .to(H.crown, { scaleY: 1, scaleX: 1, duration: 0.3, ease: 'back.out(3)' }, T0 + 2.46);
  tl.fromTo(shock, { opacity: 1, scale: 0.2 }, { opacity: 0, scale: 2.4, immediateRender: false, duration: 0.6, ease: 'power2.out' }, T0 + 2.4);
  tl.call(() => { sfx('crown'); starBurst(960, CY - 235, 28); }, null, T0 + 2.4);
  shake(tl, S, T0 + 2.4, 0.3);
  // 2.8 名前の札・ホログラムが1回 走る
  popIn(tl, plate, T0 + 2.8);
  tl.fromTo(H.holo, { opacity: 1, x: '-34%' }, { x: '34%', immediateRender: false, duration: 0.9, ease: 'power1.inOut' }, T0 + 2.8).to(H.holo, { opacity: 0, duration: 0.2 }, T0 + 3.6);
  tl.call(() => sfx('shimmer'), null, T0 + 2.8);
  // 3.3 ボスを たおしたぞ!
  tl.fromTo(rib, { opacity: 0, scaleX: 0.1 }, { opacity: 1, scaleX: 1, duration: 0.35, ease: 'back.out(2)' }, T0 + 3.3);
  tl.call(() => sfx('chime'), null, T0 + 3.3);
  // 3.8 完成
  tl.fromTo(btn, { opacity: 0, y: 26 }, { opacity: 1, y: 0, duration: 0.3, ease: 'back.out(2)' }, T0 + 3.8);
  return {
    tl, T0,
    idle() {
      gsap.to(H.body, { y: -10, duration: 1.8, yoyo: true, repeat: -1, ease: 'sine.inOut' });
      gsap.to(rays, { rotation: 360, duration: 60, repeat: -1, ease: 'none' });
      gsap.to(H.ring, { rotation: -360, duration: 40, repeat: -1, ease: 'none' });
      gsap.to(H.halo, { scale: 1.06, opacity: 0.85, duration: 1.6, yoyo: true, repeat: -1, ease: 'sine.inOut' });
      gsap.to(spotL, { rotation: -22, duration: 3.2, yoyo: true, repeat: -1, ease: 'sine.inOut' });
      gsap.to(spotR, { rotation: 22, duration: 3.6, yoyo: true, repeat: -1, ease: 'sine.inOut' });
      gsap.to(btn, { scale: 1.06, duration: 0.6, yoyo: true, repeat: -1, ease: 'sine.inOut' });
      const cg = H.crown.querySelector('.gloss-band');
      gsap.fromTo(cg, { x: 0 }, { x: 420, duration: 0.9, repeat: -1, repeatDelay: 2, ease: 'power1.inOut' });
      gsap.to(H.gloss, { x: '66%', duration: 1.4, repeat: -1, repeatDelay: 2.6, delay: 1, ease: 'power1.inOut' });
      // 紙吹雪は へらし、王冠のきらめき と ゆっくりの粒を のこす
      gsap.delayedCall(0.2, function tick() { confettiRain(5, RAINBOW.concat(GOLDS)); sparkleAround(960, CY, 330, 280, 3, GOLDS); starBurst(960, CY - 250, 2, GOLDS, 'front', [60, 160]); gsap.delayedCall(0.8, tick); });
    },
  };
}

/* ==================================================================
   場面:敗北(★3)。1戦目 / ボス戦 で ことばが 変わる
   ================================================================== */
function sceneLose(root, d) {
  const S = shakerLayer(root);
  const boss = d.boss;
  const B = battleLayer(S, d, { boss, plHp: 0.09, cpuHp: d.cpuLeft });
  const blue = el('div', 'dim dim--blue', S);
  const warm = el('div', 'dim dim--warm', S);
  const rays = el('div', 'rays rays--soft', S);
  Object.assign(rays.style, { top: '470px', opacity: 0 });
  pxCanvas(S, 'back');
  const H = heroCard(S, d.player);
  const t1 = goldText(S, 'まけちゃった…', { size: 120, top: 46, cls: 'gold--blue' });
  const t2 = goldText(S, 'ナイスバトル！', { size: 132, top: 36, cls: 'gold--warm' });
  const mon = monmon(S, '', { left: 300, top: 742, size: 240 });
  const bubble = el('div', 'bubble', S, '<small>モンモン</small><span class="tx"></span>');
  Object.assign(bubble.style, { left: '570px', top: '770px', minWidth: '760px' });
  const btn = nextButton(S, 'つぎへ', 960, 'next-btn--call');
  btn.querySelector('.pill-btn').style.cssText = 'font-size:38px;padding:6px 44px 10px';
  Object.assign(btn.style, { left: '1640px' });
  pxCanvas(S, 'front');
  const tl = gsap.timeline();
  const T0 = preroll(tl, B, { winner: 'cpu' });
  const CY = 470;
  // 0.0 青く落ち着く・短い やわらかい音
  tl.to(blue, { opacity: 1, duration: 0.45 }, T0);
  tl.to([B.hand, B.top, B.field], { opacity: 0, duration: 0.3 }, T0);
  tl.to(B.cpu.f, { opacity: 0, x: 120, duration: 0.6, ease: 'power1.in' }, T0 + 0.2);
  tl.call(() => sfx('defeatSoft'), null, T0);
  // 0.3 まけちゃった…(ふわっと 下りる。たたきつけない)
  tl.fromTo(t1.children, { opacity: 0, y: -40 }, { opacity: 1, y: 0, duration: 0.5, ease: 'power2.out', stagger: 0.04 }, T0 + 0.3);
  // 1.0 自分のカードが まんなかへ(傾いたまま・色が うすい)
  tl.set(B.pl.f, { opacity: 0 }, T0 + 1.0);
  tl.set(H.body, { rotation: -14, filter: 'grayscale(0.85) brightness(0.72)' }, T0 + 1.0);
  tl.fromTo(H.root, { opacity: 1, x: PL_CENTER.x - 960, y: PL_CENTER.y + 30 - 540, scale: 0.95 }, { x: 0, y: CY - 540 + 26, immediateRender: false, duration: 0.5, ease: 'power2.out' }, T0 + 1.0);
  // 1.5 起き上がる
  tl.to(H.body, { rotation: 0, duration: 0.55, ease: 'back.out(1.8)' }, T0 + 1.5);
  tl.to(H.root, { y: CY - 540 - 16, duration: 0.25, ease: 'power2.out' }, T0 + 1.5).to(H.root, { y: CY - 540, duration: 0.3, ease: 'power2.in' }, T0 + 1.75);
  tl.call(() => sfx('rise'), null, T0 + 1.5);
  tl.call(() => opt.sound && Snd.playBgm('lose-bgm.mp3', 0.45), null, T0 + 1.5);
  // 1.8 属性の光が もどる
  tl.to(H.body, { filter: 'grayscale(0) brightness(1)', duration: 0.45 }, T0 + 1.8);
  tl.fromTo(H.aura, { opacity: 0, scale: 0.4 }, { opacity: 0.85, scale: 1, duration: 0.6, ease: 'power2.out' }, T0 + 1.8);
  tl.call(() => { sfx('shimmer'); sparkleAround(960, CY, 320, 270, 30, LIGHT); }, null, T0 + 1.8);
  // 2.1 背景が あたたかく・モンモン
  tl.to(warm, { opacity: 1, duration: 0.6 }, T0 + 2.1);
  tl.to(rays, { opacity: 1, duration: 0.6 }, T0 + 2.1);
  tl.fromTo(mon, { opacity: 0, y: 160, scale: 0.6 }, { opacity: 1, y: 0, scale: 1, duration: 0.45, ease: 'back.out(2)' }, T0 + 2.1);
  tl.call(() => sfx('pop'), null, T0 + 2.1);
  // 2.5 ナイスバトル!
  tl.to(t1, { opacity: 0, y: -30, duration: 0.25 }, T0 + 2.5);
  slam(tl, t2, T0 + 2.55, { from: 1.8, stagger: 0.04 });
  tl.call(() => sfx('cheer'), null, T0 + 2.55);
  // 3.0 励ましの ことば・完成
  popIn(tl, bubble, T0 + 3.0);
  const [l1, l2] = d.cheer;
  typeText(tl, bubble.querySelector('.tx'), `${l1}\n${l2}`, T0 + 3.1, mon);
  bubble.querySelector('.tx').style.whiteSpace = 'pre-line';
  tl.fromTo(btn, { opacity: 0, y: 26 }, { opacity: 1, y: 0, duration: 0.3, ease: 'back.out(2)' }, T0 + 3.0);
  return {
    tl, T0,
    idle() {
      gsap.to(H.body, { y: -8, duration: 1.8, yoyo: true, repeat: -1, ease: 'sine.inOut' });
      gsap.to(H.aura, { scale: 1.06, opacity: 0.7, duration: 1.6, yoyo: true, repeat: -1, ease: 'sine.inOut' });
      gsap.to(rays, { rotation: 360, duration: 50, repeat: -1, ease: 'none' });
      gsap.to(mon, { y: -10, duration: 0.9, yoyo: true, repeat: -1, ease: 'sine.inOut' });
      gsap.to(btn, { scale: 1.06, duration: 0.6, yoyo: true, repeat: -1, ease: 'sine.inOut' });
      gsap.delayedCall(0.3, function tick() { sparkleAround(960, CY, 320, 270, 3, LIGHT); gsap.delayedCall(0.9, tick); });
    },
  };
}

/* ==================================================================
   場面:リザルト(表彰式)。勝ち・負けで 同じ流れ(メダルの喜びに 差を つけない)
   ================================================================== */
function sceneResult(root, d) {
  const win = d.outcome.result === 'win';
  const o = d.outcome;
  const [main, ...subs] = d.titles;
  const S = shakerLayer(root);
  el('div', 'meadow', S);
  el('div', 'vignette', S);
  const rays = el('div', 'rays' + (win ? '' : ' rays--soft'), S);
  Object.assign(rays.style, { left: '990px', top: '420px' });
  const spotL = el('div', 'spot spot--l', S);
  const spotR = el('div', 'spot spot--r', S);
  Object.assign(spotL.style, { left: '40px' });
  Object.assign(spotR.style, { left: '700px' });
  pxCanvas(S, 'back');
  // 見出し
  const eb = el('div', 'rs-eyebrow', S, win ? 'けっか はっぴょう' : 'けっか はっぴょう');
  eb.style.top = '14px';
  const head = goldText(S, win ? 'しょうり！' : 'ナイスバトル！', { size: 100, top: 60, cls: win ? 'gold--rainbow' : 'gold--warm' });
  // 左:自分のモンスター(勝ちは 王冠を のせた まま。降りてくる動きは 決着の場面で 見せたので くり返さない)
  const H = heroCard(S, d.player, { gold: win, crown: win });
  Object.assign(H.root.style, { left: '400px', top: '476px' });
  // まんなか:称号
  const kicker = el('div', 'rs-kicker', S, 'キミの <em>しょうごう</em>は…');
  const ms = el('div', 'medal-stage', S);
  const mrays = el('div', 'medal-rays', ms);
  const mglow = el('div', 'medal-glow', ms);
  const medal = el('div', 'medal', ms, medalSVG(main));
  const shock = el('div', 'shock', ms);
  Object.assign(shock.style, { left: '150px', top: '150px' });
  const tbox = el('div', 'rs-title', S);
  const tname = goldText(tbox, main.name, { size: 66, top: 0, cls: main.key === 'king' ? 'gold--rainbow' : '' });
  fitText(tname, 620, 0.6); // 文字を 動かす前に 幅を測る(拡大中の字は 幅が 大きく出る)
  const msg = el('div', 'rs-msg', S, main.msg);
  // 右:戦績(負けは のこり HP を 出さない)
  const rows = [
    { label: 'さいごの あいて', html: `<span class="cpuname"><span class="thumb"><img src="${BASE + o.cpu.img}" alt=""></span><strong>${o.cpu.name}</strong></span>` },
    { label: 'たおした あいて', num: o.defeated, tail: ` / ${o.rounds}` },
    { label: 'ターン', num: o.turns, tail: ' ターン' },
  ];
  if (win) rows.push({ label: 'のこり HP', num: o.playerHp, tail: ` / ${o.playerMaxHp}` });
  const ul = el('ul', 'rs-stats', S);
  const nums = [];
  rows.forEach((r, row) => {
    const li = el('li', 'rs-row', ul, `<span>${r.label}</span>`);
    if (r.html) li.insertAdjacentHTML('beforeend', r.html);
    else {
      const st = el('strong', '', li, `<b>0</b>${r.tail}`);
      nums.push({ row, b: st.querySelector('b'), v: r.num });
    }
  });
  let subBox = null;
  if (subs.length) {
    subBox = el('div', 'rs-subs' + (subs.length > 3 ? ' rs-subs--many' : ''), S, '<h3>ほかにも ゲット！</h3><ul></ul>');
    subBox.style.top = 196 + rows.length * 98 + 6 + 'px';
    for (const t of subs) el('li', '', subBox.querySelector('ul'), `${medalSVG(t)}<span>${t.name}</span>`);
  }
  // 左下:モンモン(称号に ふれる ひとこと。決着の場面の 励ましは くり返さない)
  const mon = monmon(S, 'rs-monmon', {});
  const bubble = el('div', 'bubble rs-bubble', S, '<small>モンモン</small><span class="tx"></span>');
  el('div', 'deck', S, '<div class="knob knob--l"><i></i></div><div class="knob knob--c"><i></i><span>つぎへ</span></div><div class="knob knob--r"><i></i></div>');
  const knob = S.querySelector('.knob--c');
  pxCanvas(S, 'front');

  const tl = gsap.timeline();
  const MX = 990;
  const MY = 412;
  tl.call(() => { if (opt.sound && !d.keepBgm) Snd.playBgm(win ? 'win-bgm.mp3' : 'lose-bgm.mp3', win ? 0.6 : 0.45); }, null, 0);
  tl.fromTo(rays, { opacity: 0 }, { opacity: 1, duration: 0.6 }, 0);
  // 0.0〜0.3 見出しと モンスター
  popIn(tl, eb, 0.05);
  slam(tl, head, 0.1, { from: 1.9, stagger: 0.04 });
  tl.fromTo(H.root, { opacity: 1, y: -760 }, { y: 0, immediateRender: false, duration: 0.6, ease: 'bounce.out' }, 0.3);
  if (win) tl.set(H.crown, { opacity: 1 }, 0.3);
  tl.fromTo(H.aura, { opacity: 0 }, { opacity: 0.7, duration: 0.5 }, 0.6);
  if (win) tl.fromTo(H.halo, { opacity: 0 }, { opacity: 0.8, duration: 0.5 }, 0.6);
  tl.call(() => sfx('stamp'), null, 0.62);
  gsap.set(spotL, { rotation: -14 });
  gsap.set(spotR, { rotation: 22 });
  tl.fromTo([spotL, spotR], { opacity: 0 }, { opacity: 0.8, duration: 0.5 }, 0.3);
  // 0.6 キミの しょうごうは…(光が メダルの位置に 集まる・期待の音)
  popIn(tl, kicker, 0.6);
  tl.call(() => { converge(MX, MY, 46); sfx('drumroll', 0.42); }, null, 0.6);
  // 1.0 メダルが 回りながら 登場 → 1.5 正面で 着地
  tl.set(ms, { opacity: 1 }, 1.0);
  tl.fromTo(medal, { rotationY: 1080, scale: 0.25, y: -60, opacity: 0 }, { rotationY: 0, scale: 1.16, y: 0, opacity: 1, duration: 0.5, ease: 'power2.out' }, 1.0);
  tl.call(() => sfx('whoosh'), null, 1.0);
  tl.to(medal, { scale: 1, duration: 0.2, ease: 'back.out(3)' }, 1.5);
  tl.fromTo(shock, { opacity: 1, scale: 0.3 }, { opacity: 0, scale: 1.8, immediateRender: false, duration: 0.55, ease: 'power2.out' }, 1.5);
  tl.fromTo(mglow, { opacity: 0, scale: 0.5 }, { opacity: 1, scale: 1, duration: 0.4 }, 1.5);
  tl.fromTo(mrays, { opacity: 0, scale: 0.6 }, { opacity: 1, scale: 1, duration: 0.6 }, 1.5);
  tl.call(() => { starBurst(MX, MY, 30); sfx('medalLand'); }, null, 1.5);
  shake(tl, S, 1.5, 0.28);
  tl.set(tbox, { opacity: 1 }, 1.5);
  slam(tl, tname, 1.52, { from: 2.2, stagger: 0.035 });
  // 1.9 メッセージ
  popIn(tl, msg, 1.9);
  // 2.2 サブ称号・戦績(数え上げ → スタンプ)
  if (subBox) {
    popIn(tl, subBox, 2.2);
    popIn(tl, subBox.querySelectorAll('li'), 2.28, { stagger: 0.08 });
    tl.call(() => sfx('pop'), null, 2.28);
  }
  tl.fromTo(ul.children, { opacity: 0, x: 80 }, { opacity: 1, x: 0, duration: 0.28, ease: 'power2.out', stagger: 0.14 }, 2.2);
  nums.forEach((n) => {
    const at = 2.2 + n.row * 0.14 + 0.12;
    const c = { v: 0 };
    tl.to(c, { v: n.v, duration: 0.3, ease: 'power1.out', onUpdate: () => { n.b.textContent = Math.round(c.v); } }, at);
    tl.fromTo(n.b, { scale: 1.7 }, { scale: 1, duration: 0.2, ease: 'back.out(3)' }, at + 0.3);
    tl.call(() => sfx('stamp'), null, at + 0.3);
  });
  // 3.0 モンモン・ボタンの案内(完成)
  tl.fromTo(mon, { opacity: 0, y: 120, scale: 0.6 }, { opacity: 1, y: 0, scale: 1, duration: 0.4, ease: 'back.out(2)' }, 2.95);
  popIn(tl, bubble, 3.0);
  typeText(tl, bubble.querySelector('.tx'), main.monmon, 3.05, mon);
  tl.call(() => knob.classList.add('knob--call'), null, 3.0);
  return {
    tl, T0: 0,
    idle() {
      gsap.to(rays, { rotation: 360, duration: 50, repeat: -1, ease: 'none' });
      gsap.to(mrays, { rotation: 360, duration: 24, repeat: -1, ease: 'none' });
      gsap.to(medal, { y: -8, rotation: 1.5, duration: 1.7, yoyo: true, repeat: -1, ease: 'sine.inOut' });
      gsap.to(H.body, { y: -8, duration: 1.9, yoyo: true, repeat: -1, ease: 'sine.inOut' });
      gsap.to(spotL, { rotation: -8, duration: 3.4, yoyo: true, repeat: -1, ease: 'sine.inOut' });
      gsap.to(spotR, { rotation: 16, duration: 3, yoyo: true, repeat: -1, ease: 'sine.inOut' });
      const mg = medal.querySelector('.gloss-band');
      gsap.fromTo(mg, { x: 0 }, { x: 300, duration: 0.8, repeat: -1, repeatDelay: 2.2, ease: 'power1.inOut' });
      if (H.crown) gsap.fromTo(H.crown.querySelector('.gloss-band'), { x: 0 }, { x: 420, duration: 0.9, repeat: -1, repeatDelay: 2.4, delay: 1.2, ease: 'power1.inOut' });
      if (subBox) subBox.querySelectorAll('.gloss-band').forEach((g, i) => gsap.fromTo(g, { x: 0 }, { x: 300, duration: 0.7, repeat: -1, repeatDelay: 3, delay: 0.5 + i * 0.25, ease: 'power1.inOut' }));
      gsap.delayedCall(0.3, function tick() { sparkleAround(MX, MY, 190, 190, 2, GOLDS); sparkleAround(400, 476, 300, 260, 2, win ? GOLDS : LIGHT); gsap.delayedCall(0.8, tick); });
    },
  };
}

function sceneEnd(root) {
  const e = el('div', 'endcard', root, 'カードゲット へ<small>(ここから先は いまの カードゲット画面。⑫で 改善の予定)</small>');
  const tl = gsap.timeline();
  tl.to(e, { opacity: 1, duration: 0.3 });
  return { tl, T0: 0 };
}

/* ==================================================================
   データ(コントロールから)
   ================================================================== */
const SCENES = {
  'cur-win': { kind: 'r1-win', build: (r, d) => sceneCurBand(r, d, true) },
  'cur-lose': { kind: 'r1-lose', build: (r, d) => sceneCurBand(r, d, false) },
  'cur-res-win': { kind: 'win', build: (r, d) => sceneCurResult(r, d, true) },
  'cur-res-lose': { kind: 'boss-lose', build: (r, d) => sceneCurResult(r, d, false) },
  'r1-win': { kind: 'r1-win', build: sceneR1Win },
  'r1-lose': { kind: 'r1-lose', build: sceneLose },
  'boss-win': { kind: 'win', build: sceneBossWin },
  'boss-lose': { kind: 'boss-lose', build: sceneLose },
  'res-win': { kind: 'win', build: sceneResult },
  'res-lose-r1': { kind: 'r1-lose', build: sceneResult },
  'res-lose-boss': { kind: 'boss-lose', build: sceneResult },
  end: { kind: 'win', build: sceneEnd },
};
const THRU = {
  'thru-boss-win': ['boss-win', 'res-win', 'end'],
  'thru-r1-lose': ['r1-lose', 'res-lose-r1', 'end'],
  'thru-boss-lose': ['boss-lose', 'res-lose-boss', 'end'],
};

/** 見本の 実績(称号の えらび方から)。本編では 戦いの中で 数える */
function statsFor(preset, kind, finisherKill) {
  const win = kind === 'win';
  const baseTurns = { win: 8, 'r1-win': 4, 'r1-lose': 5, 'boss-lose': 9 }[kind];
  const s = { cleared: win, maxedMash: 0, finisherUsed: win && finisherKill, mergedStar3: 0, comebackWin: false, turns: baseTurns };
  const roundWon = kind !== 'r1-lose'; // 1つでも ラウンドに 勝ったか(逆転は 勝ったラウンドでしか 取れない)
  const all = preset === 'multi';
  if (preset === 'auto' && win) s.mergedStar3 = 1;
  if (preset === 'rendan' || all) s.maxedMash = 1;
  if (preset === 'finisher' || all) s.finisherUsed = true;
  if (preset === 'merge' || all) s.mergedStar3 = 1;
  if ((preset === 'comeback' || all) && roundWon) s.comebackWin = true;
  if (preset === 'tough' || all) s.turns = Math.max(s.turns, TOUGH_TURNS + 1);
  return s;
}
function readData(key) {
  const kind = SCENES[key].kind;
  const mi = +$('mon').value;
  const base = MONSTERS[mi];
  const player = { ...base, name: $('name').value.trim() || base.name, attr: $('attr').value };
  const boss = kind === 'win' || kind === 'boss-lose';
  const cpu = boss ? BOSS : R1_CPU.find((m) => m.name !== player.name) || R1_CPU[0];
  const preset = $('title').value;
  const finisherKill = $('finisherKill').checked;
  const stats = statsFor(preset, kind, finisherKill);
  const titles = judgeTitles(stats);
  const comebackHp = stats.comebackWin && kind === 'win';
  const outcome = {
    result: kind === 'win' ? 'win' : 'lose',
    turns: stats.turns,
    defeated: { win: 2, 'r1-win': 1, 'r1-lose': 0, 'boss-lose': 1 }[kind],
    rounds: 2,
    playerHp: kind === 'win' || kind === 'r1-win' ? (comebackHp ? 14 : 46) : 0,
    playerMaxHp: 100,
    cpu,
    stats,
  };
  const cpuLeft = +$('cpuLeft').value;
  const notes = [];
  if (preset === 'king' && kind !== 'win') notes.push('モンじゃん王は ボスを たおしたときだけ。負けでは 出ません');
  if (preset === 'comeback' && !stats.comebackWin) notes.push('ぎゃくてんヒーローは ラウンドに 勝ったときだけ(1戦目の負けでは 出ない)');
  if (kind === 'win' && preset !== 'auto' && preset !== 'king' && preset !== 'multi') notes.push('勝ちでは かならず モンじゃん王が メイン。えらんだ 称号は「ほかにも ゲット!」に 並びます');
  if (preset === 'buddy' && kind === 'win') notes.push('勝ちでは モンじゃん王が 取れるので「あいぼう」は 出ません(ほかに 何もないときの 保証)');
  return { kind, player, cpu, boss, outcome, titles, finisherKill, cpuLeft, cheer: cheerLine({ boss, defeated: outcome.defeated, cpuHpRatio: cpuLeft }), notes };
}

/* ==================================================================
   再生の しくみ
   ================================================================== */
let run = null;
function clearStage() {
  gsap.globalTimeline.clear();
  Px.list = [];
  Px.layers = {};
  ST.innerHTML = '';
}
function start(key) {
  document.querySelectorAll('[data-scene]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.scene === key));
  Snd.stopBgm();
  const chain = THRU[key] ? THRU[key].slice() : [key];
  run = { key, chain, idx: 0 };
  setPaused(false);
  build(chain[0], false);
}
function build(sceneKey, keepBgm) {
  clearStage();
  R = seeded(20261213);
  const d = readData(sceneKey);
  d.keepBgm = keepBgm;
  $('note').textContent = d.notes.join(' / ');
  if (opt.sound && (sceneKey === 'boss-win' || sceneKey === 'r1-win' || sceneKey === 'r1-lose' || sceneKey === 'boss-lose' || sceneKey.startsWith('cur-') && !sceneKey.startsWith('cur-res'))) {
    // 決着の前は 戦闘の BGM(ボス撃破では 余韻で 下げる)
    Snd.playBgm('battle-bgm.mp3', 0.32, { loop: true, from: 30 });
  }
  const scene = SCENES[sceneKey].build(ST, d);
  if (scene.note) $('note').textContent = scene.note;
  const hint = el('div', 'hint', ST, '');
  const fade = el('div', 'fadeblack', ST);
  run.scene = scene;
  run.sceneKey = sceneKey;
  run.hint = hint;
  run.fade = fade;
  run.done = false;
  run.doneAt = 0;
  run.busy = false;
  scene.tl.eventCallback('onComplete', () => {
    if (run.done) return;
    run.done = true;
    run.doneAt = performance.now();
    if (scene.idle) scene.idle();
    if (run.idx < run.chain.length - 1) { hint.textContent = '● で つぎへ'; gsap.to(hint, { opacity: 1, duration: 0.3 }); }
  });
}
function press() {
  if (!run || run.busy) return;
  if (!run.done) {
    // 演出中:完成の形へ(粒と音は 出さない)。つぎへ は 進まない
    skipping = true;
    run.scene.tl.progress(1);
    skipping = false;
    return;
  }
  // 完成から 0.5秒は 受けない(押しっぱなし・連打で 次の画面を 飛ばさない)
  if (performance.now() - run.doneAt < 500) return;
  if (run.idx >= run.chain.length - 1) return;
  run.busy = true;
  sfx('pop');
  run.idx += 1;
  const next = run.chain[run.idx];
  // 決着 → リザルトは 本編では 画面の切りかえ(App.tsx)。BGM は 決着の場面で 始めた 勝ち / 負けの曲を そのまま つづける案
  const keep = next.startsWith('res-');
  gsap.to(run.fade, { opacity: 1, duration: 0.25, onComplete: () => { if (!keep && next !== 'end') Snd.stopBgm(); build(next, keep); gsap.fromTo(run.fade, { opacity: 1 }, { opacity: 0, duration: 0.3 }); } });
}
function setPaused(p) {
  paused = p;
  if (p) { gsap.globalTimeline.pause(); Snd.bgm && Snd.bgm.pause(); } else { gsap.globalTimeline.resume(); Snd.bgm && Snd.bgm.play().catch(() => {}); }
  $('pause').textContent = p ? '▶ つづける' : '⏸ 一時停止';
}

/* ==================================================================
   コントロール
   ================================================================== */
MONSTERS.forEach((m, i) => el('option', '', $('mon'), `${m.name}(${m.attr})`).value = i);
Object.keys(TYPE_KEY).forEach((a) => el('option', '', $('attr'), `${a}`).value = a);
function syncMonster() { const m = MONSTERS[+$('mon').value]; $('name').value = m.name; $('attr').value = m.attr; }
syncMonster();
$('mon').onchange = () => { syncMonster(); start(run.key); };
$('longName').onclick = () => { $('name').value = LONG_NAME; start(run.key); };
$('name').onchange = () => start(run.key);
['attr', 'title', 'cpuLeft', 'finisherKill'].forEach((id) => { $(id).onchange = () => start(run.key); });
$('power').onchange = () => { opt.power = $('power').value; start(run.key); };
$('reduce').onchange = () => { opt.reduce = $('reduce').checked; start(run.key); };
$('sound').onchange = () => { opt.sound = $('sound').checked; if (opt.sound) Snd.ctx(); else Snd.stopBgm(); };
$('speed').onchange = () => { speed = +$('speed').value; gsap.globalTimeline.timeScale(speed); if (Snd.bgm) Snd.bgm.playbackRate = speed; };
$('replay').onclick = () => start(run.key);
$('pause').onclick = () => setPaused(!paused);
document.querySelectorAll('[data-scene]').forEach((b) => { b.onclick = () => start(b.dataset.scene); });
$('screen').addEventListener('click', press);
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); press(); }
  if (e.key === 'p') setPaused(!paused);
});
setInterval(() => {
  if (!run || !run.scene) return;
  const tl = run.scene.tl;
  const t = tl.time() - (run.scene.T0 || 0);
  $('state').textContent = `${run.sceneKey}  決着から ${t.toFixed(2)}秒 / 完成 ${(tl.duration() - (run.scene.T0 || 0)).toFixed(2)}秒${run.done ? '  ✓ 完成' : ''}${paused ? '  ⏸' : ''}`;
}, 100);

fit();
const q = new URLSearchParams(location.search);
if (q.get('title')) $('title').value = q.get('title');
if (q.get('long')) $('name').value = LONG_NAME;
document.fonts.ready.then(() => {
  start(q.get('scene') || 'boss-win');
  // ?at=秒:決着から その時刻へ飛んで 止める(画面を撮って 確かめる用)
  const at = q.get('at');
  if (at != null) { run.scene.tl.seek((run.scene.T0 || 0) + +at, false); if (q.get('hold')) setPaused(true); }
});
