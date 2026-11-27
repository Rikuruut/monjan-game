// 誕生のジングル(2026年11月26日)。外部の音素材を使わず、Web Audio で合成する。
// 構成は3パターンとも同じ:溜め(0〜0.8秒)→ ドン!(0.8秒)→ ファンファーレ(〜2.2秒)→ キラキラの余韻(〜3秒)。
// メロディ・和音の進行は すべてオリジナル(参考にしたのは 構成と雰囲気だけ)。
//
// 曲は OfflineAudioContext で一度に描き出し(renderJingle)、再生も WAV も その同じ AudioBuffer を使う。
// ノイズは種を固定した乱数で作るので、何度描き出しても同じ音になる。
// 直すときは 下の各パターンの 音の高さ(MIDI の番号)・時刻(秒)・音量を変える。

import { midi, seeded, noiseBuffer, impulse, envelope, osc, bell } from "./synth.js";

export { midi };

export const RATE = 44100;
export const LENGTH = 3.2;        // 描き出す長さ(秒)。2.8秒から 消えていく
export const HIT = 0.8;           // ドン! の時刻
export const FANFARE_END = 2.2;   // ファンファーレの終わり(ここから 余韻)
const PEAK = 0.89;                // 描き出したあと、いちばん大きい所を この大きさにそろえる(音割れしない)

// ----------------------------------------------------------------------
// 楽器(どれも (ctx, 出力先, 時刻, …) を受け取って その時刻に鳴らす)
// ----------------------------------------------------------------------
/** ラッパ:少しずらした のこぎり波3つ → 吹きはじめに明るく開く ローパス + 遅れてかかる ビブラート */
function brass(ctx, out, t, note, dur, vol, { dark = 1 } = {}) {
  const f = midi(note);
  const end = t + dur + 0.2;
  const gain = ctx.createGain();
  envelope(gain.gain, t, { attack: 0.02, peak: vol, decay: 0.12, sustain: 0.78, hold: dur, release: 0.14 });
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.Q.value = 1.2;
  filter.frequency.setValueAtTime(f * 1.5, t);
  filter.frequency.linearRampToValueAtTime(Math.min(12000, f * 9 / dark), t + 0.035);
  filter.frequency.exponentialRampToValueAtTime(Math.min(9000, f * 4.5 / dark), t + 0.3);
  const lfo = osc(ctx, "sine", 5.6, t, end);
  const depth = ctx.createGain();
  depth.gain.setValueAtTime(0, t);
  depth.gain.linearRampToValueAtTime(0, t + 0.18);
  depth.gain.linearRampToValueAtTime(f * 0.005, t + 0.45);
  lfo.connect(depth);
  for (const cents of [-7, 0, 7]) {
    const o = osc(ctx, "sawtooth", f, t, end);
    o.detune.value = cents;
    depth.connect(o.frequency);
    o.connect(filter);
  }
  filter.connect(gain).connect(out);
}

/** ハープ:はじいて消える(サイン波 + 少しの倍音) */
function harp(ctx, out, t, note, vol, decay = 0.5) {
  const f = midi(note);
  const end = t + decay * 5;
  const gain = ctx.createGain();
  envelope(gain.gain, t, { attack: 0.003, peak: vol, decay: decay * 4 });
  osc(ctx, "sine", f, t, end).connect(gain);
  const over = ctx.createGain();
  envelope(over.gain, t, { attack: 0.003, peak: 0.35, decay: 0.12 });
  osc(ctx, "triangle", f * 2, t, end).connect(over).connect(gain);
  gain.connect(out);
}

/** マリンバ:木の音(基音 + 木琴らしい 3.93倍の倍音が すぐ消える) */
function marimba(ctx, out, t, note, vol) {
  const f = midi(note);
  const gain = ctx.createGain();
  envelope(gain.gain, t, { attack: 0.002, peak: vol, decay: 0.9 });
  osc(ctx, "sine", f, t, t + 1.2).connect(gain);
  const over = ctx.createGain();
  envelope(over.gain, t, { attack: 0.001, peak: 0.4, decay: 0.12 });
  osc(ctx, "sine", f * 3.93, t, t + 0.3).connect(over).connect(gain);
  gain.connect(out);
}

/** 弦・やわらかいパッド:ずらした のこぎり波を やわらかく、ゆっくり立ち上がる */
function strings(ctx, out, t, note, dur, vol, attack = 0.08) {
  const f = midi(note);
  const end = t + dur + 0.8;
  const gain = ctx.createGain();
  envelope(gain.gain, t, { attack, peak: vol, decay: 0.2, sustain: 0.85, hold: dur, release: 0.6 });
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = Math.min(6000, f * 4);
  for (const cents of [-9, 0, 9]) {
    const o = osc(ctx, "sawtooth", f, t, end);
    o.detune.value = cents;
    o.connect(filter);
  }
  filter.connect(gain).connect(out);
}

/** オルガン風:サイン波を 1・2・3・4 倍で重ねる(パイプオルガンの ストップを引いたような音) */
function organ(ctx, out, t, note, dur, vol, attack = 0.06) {
  const f = midi(note);
  const end = t + dur + 1;
  const gain = ctx.createGain();
  envelope(gain.gain, t, { attack, peak: vol, decay: 0.1, sustain: 1, hold: dur, release: 0.5 });
  [[1, 1], [2, 0.5], [3, 0.25], [4, 0.18]].forEach(([mul, amp]) => {
    const g = ctx.createGain();
    g.gain.value = amp;
    osc(ctx, "sine", f * mul, t, end).connect(g).connect(gain);
  });
  gain.connect(out);
}

/** ティンパニ:少し下がる 低い音 + 皮をたたく ノイズ */
function timpani(ctx, out, t, note, vol, rand) {
  const f = midi(note);
  const o = osc(ctx, "sine", f * 1.25, t, t + 1.5);
  o.frequency.exponentialRampToValueAtTime(f, t + 0.06);
  const gain = ctx.createGain();
  envelope(gain.gain, t, { attack: 0.003, peak: vol, decay: 1.1 });
  o.connect(gain).connect(out);
  const n = ctx.createBufferSource();
  n.buffer = noiseBuffer(ctx, 0.1, rand);
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 900;
  const ng = ctx.createGain();
  envelope(ng.gain, t, { attack: 0.001, peak: vol * 0.6, decay: 0.05 });
  n.connect(lp).connect(ng).connect(out);
  n.start(t);
}

/** ドン:おなかに響く 低い音(高さが 一気に下がる) */
function boom(ctx, out, t, vol) {
  const o = osc(ctx, "sine", 130, t, t + 1);
  o.frequency.exponentialRampToValueAtTime(42, t + 0.25);
  const gain = ctx.createGain();
  envelope(gain.gain, t, { attack: 0.002, peak: vol, decay: 0.7 });
  o.connect(gain).connect(out);
}

/** シンバル:高い音のノイズが ゆっくり消える */
function crash(ctx, out, t, vol, decay, rand) {
  const n = ctx.createBufferSource();
  n.buffer = noiseBuffer(ctx, decay * 5, rand);
  const hp = ctx.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = 5500;
  const gain = ctx.createGain();
  envelope(gain.gain, t, { attack: 0.003, peak: vol, decay: decay * 4 });
  n.connect(hp).connect(gain).connect(out);
  n.start(t);
}

/** 銅鑼(ゴーン):高さの合わない サイン波を いくつも重ね、うなりながら 長く残る */
function gong(ctx, out, t, note, vol) {
  const f = midi(note);
  const gain = ctx.createGain();
  envelope(gain.gain, t, { attack: 0.01, peak: vol, decay: 3 });
  [[1, 1], [1.48, 0.6], [2.03, 0.45], [2.74, 0.3], [3.9, 0.2], [1.007, 0.6]].forEach(([mul, amp]) => {
    const g = ctx.createGain();
    g.gain.value = amp;
    osc(ctx, "sine", f * mul, t, t + 4).connect(g).connect(gain);
  });
  gain.connect(out);
}

/** 小太鼓のロール:だんだん速く・大きくなる ノイズの つぶ(start〜end 秒) */
function snareRoll(ctx, out, start, end, vol, rand) {
  const n = ctx.createBufferSource();
  n.buffer = noiseBuffer(ctx, end - start + 0.2, rand);
  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = 3200;
  bp.Q.value = 0.6;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  let t = start;
  while (t < end) {
    const u = (t - start) / (end - start);
    const step = 0.065 - 0.035 * u;       // だんだん速く
    const peak = vol * (0.12 + 0.88 * u * u);
    gain.gain.setValueAtTime(peak, t);
    gain.gain.exponentialRampToValueAtTime(peak * 0.15, t + step);
    t += step;
  }
  gain.gain.exponentialRampToValueAtTime(0.0001, end + 0.02);
  n.connect(bp).connect(gain).connect(out);
  n.start(start);
}

/** うなりが上がる(溜め):のこぎり波の高さと フィルタが 上がりながら 大きくなる */
function riser(ctx, out, start, end, fromNote, toNote, vol) {
  const o = osc(ctx, "sawtooth", midi(fromNote), start, end + 0.05);
  o.frequency.exponentialRampToValueAtTime(midi(toNote), end);
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.setValueAtTime(300, start);
  lp.frequency.exponentialRampToValueAtTime(5000, end);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(vol, end - 0.02);
  gain.gain.linearRampToValueAtTime(0, end + 0.03);
  o.connect(lp).connect(gain).connect(out);
}

/** 吸いこむような シャーッ(逆回しのシンバル風):高い音のノイズが だんだん大きく → ドンの直前で切れる */
function swell(ctx, out, start, end, vol, rand) {
  const n = ctx.createBufferSource();
  n.buffer = noiseBuffer(ctx, end - start + 0.1, rand);
  const hp = ctx.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = 4000;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(vol, end - 0.01);
  gain.gain.linearRampToValueAtTime(0, end + 0.01);
  n.connect(hp).connect(gain).connect(out);
  n.start(start);
}

/** 葉が 風に舞う サーッ:高さが上がる 風の音が peak 秒で いちばん強くなり、すっと消える */
function leafWind(ctx, out, start, peak, fade, vol, rand) {
  const n = ctx.createBufferSource();
  n.buffer = noiseBuffer(ctx, peak - start + fade + 0.2, rand);
  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.Q.value = 0.9;
  bp.frequency.setValueAtTime(700, start);
  bp.frequency.exponentialRampToValueAtTime(6500, peak);
  bp.frequency.exponentialRampToValueAtTime(3000, peak + fade);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(vol, peak);
  gain.gain.exponentialRampToValueAtTime(0.0001, peak + fade);
  n.connect(bp).connect(gain).connect(out);
  n.start(start);
}

/** キラキラ:高い鐘を ばらばらの時刻に(scale の音から えらぶ) */
function sparkle(ctx, out, start, spread, count, scale, vol, rand) {
  for (let i = 0; i < count; i++) {
    const t = start + rand() * spread;
    const note = scale[Math.floor(rand() * scale.length)];
    // あとの つぶほど 小さく(フェードアウト)
    const fade = 1 - (t - start) / (spread * 1.15);
    bell(ctx, out, t, note, 0.22, vol * Math.max(0.15, fade), { ratio: 2.0, index: 0.8 });
  }
}

// ----------------------------------------------------------------------
// 3つのパターン。(ctx, 出力先, 乱数) を受け取って 音を並べる
// ----------------------------------------------------------------------
/** A 明るい王道(ニ長調):小太鼓のロールで溜め → ドン! → ラッパ3声が かけ上がって 高らかに */
function patternBright(ctx, out, rand) {
  // 溜め
  snareRoll(ctx, out, 0.0, HIT - 0.02, 0.55, rand);
  riser(ctx, out, 0.05, HIT - 0.01, 45, 74, 0.12);
  swell(ctx, out, 0.2, HIT, 0.18, rand);
  [0.2, 0.38, 0.52, 0.62, 0.7].forEach((t, i) => timpani(ctx, out, t, 45, 0.15 + i * 0.07, rand));
  // ドン!:ニ長調の和音を ラッパで1発
  timpani(ctx, out, HIT, 38, 0.9, rand);
  boom(ctx, out, HIT, 0.8);
  crash(ctx, out, HIT, 0.32, 0.45, rand);
  [50, 62, 66, 69, 74].forEach((n) => brass(ctx, out, HIT, n, 0.16, 0.13));
  // ファンファーレ(オリジナル):かけ上がる → ひと呼吸 → IV → I で 高い ラ に着地
  const lead = [[1.05, 69, 0.09], [1.15, 74, 0.09], [1.25, 78, 0.12], [1.42, 76, 0.1], [1.54, 78, 0.1], [1.66, 79, 0.12], [1.82, 81, 0.5]];
  const second = [66, 69, 74, 73, 74, 76, 78];
  const third = [62, 66, 69, 69, 69, 71, 74];
  lead.forEach(([t, n, d], i) => {
    brass(ctx, out, t, n, d, 0.17);
    brass(ctx, out, t, second[i], d, 0.11);
    brass(ctx, out, t, third[i], d, 0.09, { dark: 1.4 });
  });
  [[1.05, 50], [1.42, 45], [1.66, 43], [1.82, 38]].forEach(([t, n]) => {
    brass(ctx, out, t, n, t === 1.82 ? 0.5 : 0.14, 0.12, { dark: 2 });
  });
  timpani(ctx, out, 1.66, 43, 0.4, rand);
  timpani(ctx, out, 1.82, 38, 0.8, rand);
  crash(ctx, out, 1.82, 0.22, 0.5, rand);
  [86, 90, 93].forEach((n) => bell(ctx, out, 1.82, n, 0.35, 0.07));
  // 余韻:ニ長調の ペンタトニックで キラキラ
  sparkle(ctx, out, FANFARE_END - 0.1, 0.85, 14, [86, 88, 90, 93, 95, 98, 100, 102], 0.09, rand);
}

/** B おごそか(ハ長調):オルガンが ふくらんで → 銅鑼の ゴーン → 低い金管と鐘が ゆっくり → IV → I(アーメン終止) */
function patternSolemn(ctx, out, rand) {
  // 溜め:ソの和音(V)のオルガンが ふくらむ + 吸いこむ シャーッ + 低い うなり
  [43, 55, 59, 62].forEach((n) => {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, 0);
    g.gain.exponentialRampToValueAtTime(1, HIT - 0.05);
    g.gain.linearRampToValueAtTime(0, HIT + 0.02);
    g.connect(out);
    organ(ctx, g, 0, n, HIT, 0.1, 0.02);
  });
  swell(ctx, out, 0.0, HIT, 0.22, rand);
  riser(ctx, out, 0.1, HIT - 0.01, 31, 55, 0.08);
  [0.3, 0.5, 0.64].forEach((t, i) => bell(ctx, out, t, 79 + i * 2, 0.2, 0.05 + i * 0.03));
  // ドン!:銅鑼 + ティンパニ + ハ長調の オルガンと鐘
  gong(ctx, out, HIT, 36, 0.45);
  timpani(ctx, out, HIT, 36, 0.8, rand);
  boom(ctx, out, HIT, 0.7);
  crash(ctx, out, HIT, 0.16, 0.8, rand);
  [36, 48, 55, 60, 64].forEach((n) => organ(ctx, out, HIT, n, 0.42, 0.07, 0.01));
  // ファンファーレ(オリジナル):C → F → F(高い ラ)→ C で着地。旋律は 鐘とラッパ
  const chords = [
    [HIT, 0.42, [48, 55, 60, 64]],
    [1.25, 0.27, [41, 53, 57, 60]],
    [1.55, 0.27, [41, 53, 57, 65]],
    [1.85, 0.55, [36, 48, 55, 64]],
  ];
  chords.forEach(([t, d, notes]) => {
    notes.forEach((n) => brass(ctx, out, t, n, d, 0.1, { dark: 1.8 }));
    notes.forEach((n) => organ(ctx, out, t, n + 12, d, 0.035, 0.03));
  });
  const melody = [[HIT, 76, 0.42], [1.25, 77, 0.27], [1.55, 81, 0.27], [1.85, 79, 0.55]];
  melody.forEach(([t, n, d]) => {
    bell(ctx, out, t, n, 0.6, 0.16);
    brass(ctx, out, t, n - 12, d, 0.11);
  });
  timpani(ctx, out, 1.25, 41, 0.35, rand);
  timpani(ctx, out, 1.85, 36, 0.7, rand);
  gong(ctx, out, 1.85, 48, 0.12);
  // 余韻:ゆっくり まばらに 鐘
  sparkle(ctx, out, FANFARE_END, 0.8, 8, [84, 88, 91, 96, 100], 0.08, rand);
}

/** C たんじょうのもり(ト長調):葉の風とハープで かけ上がる → やわらかいドン → ホルンと弦が 歌う */
function patternForest(ctx, out, rand) {
  // 溜め:葉が舞う風 + ハープが ソ・シ・レ で 3オクターブ かけ上がる(マリンバを まぜる)
  leafWind(ctx, out, 0.0, HIT, 0.5, 0.25, rand);
  const arp = [43, 47, 50, 55, 59, 62, 67, 71, 74, 79, 83, 86, 91];
  arp.forEach((n, i) => {
    const t = 0.05 + (HIT - 0.12) * (i / (arp.length - 1)) ** 0.8;
    harp(ctx, out, t, n, 0.13 + 0.06 * (i / arp.length), 0.35);
    if (i % 2 === 0) marimba(ctx, out, t, n, 0.12);
  });
  // ドン!:やわらかい ティンパニ + ト長調の ホルンと弦 + マリンバ
  timpani(ctx, out, HIT, 43, 0.75, rand);
  boom(ctx, out, HIT, 0.5);
  crash(ctx, out, HIT, 0.14, 0.45, rand);
  [55, 62, 67, 71].forEach((n) => brass(ctx, out, HIT, n, 0.16, 0.08, { dark: 2.2 }));
  [67, 71, 74, 79].forEach((n) => marimba(ctx, out, HIT, n, 0.12));
  // ファンファーレ(オリジナル):ホルンの旋律 + 弦の和音 G → C → D → G、ハープが 和音を つまびく
  const chords = [
    [HIT + 0.05, 0.55, [43, 55, 59, 62]],
    [1.42, 0.26, [48, 55, 60, 64]],
    [1.7, 0.26, [50, 54, 57, 62]],
    [1.98, 0.5, [43, 55, 59, 62, 67]],
  ];
  chords.forEach(([t, d, notes]) => {
    notes.forEach((n) => strings(ctx, out, t, n, d, 0.055));
    notes.slice(1).forEach((n, i) => harp(ctx, out, t + 0.07 * i, n + 12, 0.08, 0.3));
  });
  const horn = [[1.0, 76, 0.12], [1.14, 74, 0.12], [1.28, 79, 0.12], [1.42, 83, 0.26], [1.7, 81, 0.12], [1.84, 78, 0.12], [1.98, 79, 0.5]];
  horn.forEach(([t, n, d]) => {
    brass(ctx, out, t, n - 12, d, 0.16, { dark: 2 });
    brass(ctx, out, t, n - 24, d, 0.06, { dark: 2.5 });
    marimba(ctx, out, t, n, 0.07);
  });
  timpani(ctx, out, 1.98, 43, 0.55, rand);
  leafWind(ctx, out, 1.6, 2.0, 0.7, 0.12, rand);
  // 余韻:ウインドチャイム(ト長調の ペンタトニック)
  sparkle(ctx, out, FANFARE_END - 0.15, 0.9, 16, [86, 88, 91, 93, 95, 98, 100, 103], 0.08, rand);
}

export const PATTERNS = {
  A: {
    title: "A 明るい王道",
    desc: "小太鼓のロールで溜めて、ドン! のあと ラッパ3声が かけ上がって 高らかに。いちばん「おおっ!」となる音",
    seed: 20261126,
    play: patternBright,
    reverb: { seconds: 1.6, decayPow: 3, wet: 0.22 },
  },
  B: {
    title: "B おごそか",
    desc: "オルガンが ふくらんで、銅鑼の ゴーン。低い金管と鐘が ゆっくり歌い、アーメン終止で 荘厳に終わる",
    seed: 20261127,
    play: patternSolemn,
    reverb: { seconds: 2.8, decayPow: 2.2, wet: 0.4 },
  },
  C: {
    title: "C たんじょうのもり",
    desc: "葉が舞う風と ハープで かけ上がり、やわらかい ドン。ホルンと弦が歌い、ウインドチャイムで消える",
    seed: 20261128,
    play: patternForest,
    reverb: { seconds: 2.0, decayPow: 2.6, wet: 0.32 },
  },
};

/** パターンを AudioBuffer に描き出す(大きさは PEAK にそろえる)。{ buffer, rawPeak } を返す */
export async function renderJingle(key) {
  const pattern = PATTERNS[key];
  const ctx = new OfflineAudioContext(1, Math.ceil(RATE * LENGTH), RATE);
  const rand = seeded(pattern.seed);

  // 音 → (そのまま + 響き)→ コンプレッサー → 最後に 消えていく
  const bus = ctx.createGain();
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -10;
  comp.ratio.value = 4;
  comp.attack.value = 0.003;
  comp.release.value = 0.15;
  const master = ctx.createGain();
  master.gain.setValueAtTime(1, 0);
  master.gain.setValueAtTime(1, LENGTH - 0.45);
  master.gain.linearRampToValueAtTime(0, LENGTH - 0.02);
  const verb = ctx.createConvolver();
  verb.normalize = true;
  verb.buffer = impulse(ctx, pattern.reverb.seconds, pattern.reverb.decayPow, seeded(pattern.seed + 1));
  const wet = ctx.createGain();
  wet.gain.value = pattern.reverb.wet;
  bus.connect(comp);
  bus.connect(verb).connect(wet).connect(comp);
  comp.connect(master).connect(ctx.destination);

  pattern.play(ctx, bus, rand);
  const buffer = await ctx.startRendering();

  const data = buffer.getChannelData(0);
  let rawPeak = 0;
  for (let i = 0; i < data.length; i++) rawPeak = Math.max(rawPeak, Math.abs(data[i]));
  if (rawPeak > 0) {
    const scale = PEAK / rawPeak;
    for (let i = 0; i < data.length; i++) data[i] *= scale;
  }
  return { buffer, rawPeak };
}
