// 神秘の誕生音「ふぁーーーん」(2026年11月26日)。モンスターが 光の中から生まれる瞬間の音。
// 外部の音素材を使わず、Web Audio で合成する(ステレオ・4.2秒)。
//   0〜0.5秒   ふわっと立ち上がる(コサインの形で 0 から なめらかに)
//   0.5〜2秒   合唱の「アー」の和音が 広がって伸びる。同時に 高いところで 鈴・ベルが キラッと鳴る
//   2〜4.2秒   声が消え、深い残響だけが残って 自然に消える(最後の0.8秒は コサインで 0 へ)
// 和音は C を主音にした Cmaj9♯11(9度と リディアンの ♯11 = F♯ を足した 明るい長和音)。KEY で 全体の高さを変えられる。
// 合唱の声は、少しずつ ずらした のこぎり波5本(コーラス)を 母音「ア」の フォルマント(帯域フィルター)に通して作る。
// 直すときは 下の PATTERNS の 音量・ベルの回数・リバーブを変える。

import { midi, seeded, noiseBuffer, bell } from "./synth.js";

export const RATE = 44100;
export const CHANNELS = 2;
export const LENGTH = 4.2;
export const RISE_END = 0.5;     // ここまでに ふわっと立ち上がる
export const BLOOM_END = 2.0;    // ここまで 和音が伸びる(ここから 残響)
const FADE = 0.8;                // 最後に コサインで消す長さ
const PEAK = 0.89;
const KEY = 0;                   // 半音いくつ ずらすか(+2 で D を主音に)

// 母音のフォルマント:[中心の周波数 Hz, 強さ dB, 帯域の幅 Hz]
const VOWELS = {
  aLow: [[600, 0, 60], [1040, -7, 70], [2250, -9, 110], [2450, -12, 120]],   // 低い声の「ア」(男声)
  aHigh: [[800, 0, 80], [1150, -4, 90], [2900, -18, 120], [3900, -30, 130]], // 高い声の「ア」(女声)
  u: [[350, 0, 50], [650, -14, 70], [2700, -28, 110]],                      // 「ウー」(やわらかい パッド)
};

// ----------------------------------------------------------------------
// 道具
// ----------------------------------------------------------------------
/** コサインの形で from → to へ なめらかに変わる 値の列(setValueCurveAtTime 用) */
function smooth(from, to, n = 64) {
  const a = new Float32Array(n);
  for (let i = 0; i < n; i++) a[i] = from + (to - from) * (1 - Math.cos((Math.PI * i) / (n - 1))) / 2;
  return a;
}

function panner(ctx, out, pan) {
  const p = ctx.createStereoPanner();
  p.pan.value = Math.max(-1, Math.min(1, pan));
  p.connect(out);
  return p;
}

/** ステレオの 残響のインパルス:左右で別のノイズ。だんだん小さく、あとほど 高い音が やわらぐ */
function stereoImpulse(ctx, seconds, rand) {
  const n = Math.ceil(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    let y = 0;
    for (let i = 0; i < n; i++) {
      const u = i / n;
      const amp = Math.exp(-6.9 * u) * (1 - u);           // 長さの終わりで ほぼ 0(-60dB)
      const cutoff = 9000 * (1 - u) ** 1.5 + 900;          // あとほど こもる
      const a = 1 - Math.exp((-2 * Math.PI * cutoff) / ctx.sampleRate);
      y += a * ((rand() * 2 - 1) - y);
      data[i] = y * amp;
    }
  }
  return buf;
}

// ----------------------------------------------------------------------
// 楽器
// ----------------------------------------------------------------------
/**
 * 合唱の声1つ:のこぎり波5本(少しずつ ずらし、それぞれ ゆっくり ゆらぐ)+ うすい息 → 母音のフォルマント → 明るさのフィルター。
 * start から attack 秒で ふわっと立ち上がり、hold のあいだ のばし、release 秒で 消える。
 * glide:{ at, to }(その時刻に 半音いくつへ 0.6秒かけて動く)
 */
function choir(ctx, out, rand, { note, start, attack = 0.55, hold, release = 1.6, vol, vowel, pan = 0, glide = null }) {
  const f = midi(note + KEY);
  const end = start + attack + hold + release + 0.05;
  const amp = ctx.createGain();
  amp.gain.value = 0;
  amp.gain.setValueCurveAtTime(smooth(0, vol), start, attack);
  amp.gain.setValueCurveAtTime(smooth(vol, 0), start + attack + hold, release);
  // 明るさ:立ち上がりは やわらかく、伸びるあいだに 開く
  const bright = ctx.createBiquadFilter();
  bright.type = "lowpass";
  bright.frequency.setValueAtTime(1400, start);
  bright.frequency.linearRampToValueAtTime(5500, start + attack + 0.9);
  bright.connect(amp).connect(panner(ctx, out, pan));

  // フォルマント(並べた 帯域フィルター)
  const source = ctx.createGain();
  for (const [freq, db, bw] of VOWELS[vowel]) {
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = freq;
    bp.Q.value = freq / bw;
    const g = ctx.createGain();
    g.gain.value = 10 ** (db / 20) * 4;   // 帯域フィルターで 小さくなる分を もどす
    source.connect(bp).connect(g).connect(bright);
  }
  // 声の からだ(フォルマントを通さない 低いところを 少し)
  const body = ctx.createBiquadFilter();
  body.type = "lowpass";
  body.frequency.value = Math.min(2000, f * 3);
  const bodyGain = ctx.createGain();
  bodyGain.gain.value = 0.18;
  source.connect(body).connect(bodyGain).connect(bright);

  // のこぎり波5本(コーラス)
  const voice = ctx.createGain();
  voice.gain.value = 0.2;
  voice.connect(source);
  for (const cents of [-14, -7, -2, 4, 11]) {
    const o = ctx.createOscillator();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(f, start);
    if (glide) {
      o.frequency.setValueAtTime(f, glide.at);
      o.frequency.exponentialRampToValueAtTime(midi(glide.to + KEY), glide.at + 0.6);
    }
    o.detune.value = cents;
    // ゆらぎ:4.5〜5.5Hz の ごく浅い ビブラート(1本ずつ 速さと深さが ちがう)
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 4.5 + rand();
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(0, start);
    depth.gain.linearRampToValueAtTime(5 + rand() * 6, start + attack + 0.3);   // セント
    lfo.connect(depth).connect(o.detune);
    o.connect(voice);
    o.start(start);
    lfo.start(start);
    o.stop(end);
    lfo.stop(end);
  }
  // 息:うすい ノイズを 同じ フォルマントへ
  const breath = ctx.createBufferSource();
  breath.buffer = noiseBuffer(ctx, end - start, rand);
  const breathGain = ctx.createGain();
  breathGain.gain.value = 0.05;
  breath.connect(breathGain).connect(source);
  breath.start(start);
}

/** セレスタ・グラス風:サイン波 + 2倍・3倍の倍音。キンと鳴って 長く残る */
function celesta(ctx, out, t, note, vol, pan, decay = 1.2) {
  const f = midi(note + KEY);
  const p = panner(ctx, out, pan);
  [[1, 1, decay], [2, 0.28, decay * 0.45], [3, 0.1, decay * 0.25]].forEach(([mul, amp, d]) => {
    const o = ctx.createOscillator();
    o.frequency.value = f * mul;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol * amp, t + 0.003);
    g.gain.setTargetAtTime(0, t + 0.003, d / 4);
    o.connect(g).connect(p);
    o.start(t);
    o.stop(t + d * 1.6);
  });
}

/** ベル(FM。synth.js の bell)を 左右に置く */
function bellAt(ctx, out, t, note, vol, pan, decay = 0.5) {
  bell(ctx, panner(ctx, out, pan), t, note + KEY, decay, vol, { ratio: 3.5, index: 1.6 });
}

/** 光の「サー」:高い音のノイズが ゆっくり ふくらんで 消える(start → peakAt → end) */
function light(ctx, out, rand, start, peakAt, end, vol) {
  for (const pan of [-0.6, 0.6]) {
    const n = ctx.createBufferSource();
    n.buffer = noiseBuffer(ctx, end - start + 0.1, rand);
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 6500;
    const g = ctx.createGain();
    g.gain.value = 0;
    g.gain.setValueCurveAtTime(smooth(0, vol), start, peakAt - start);
    g.gain.setValueCurveAtTime(smooth(vol, 0), peakAt + 0.001, end - peakAt - 0.001);
    n.connect(hp).connect(g).connect(panner(ctx, out, pan));
    n.start(start);
  }
}

/** きらめきの パッド:高い サイン波2本(少し ずらす)が ゆっくり あらわれて 消える */
function glowPad(ctx, out, notes, start, attack, hold, release, vol) {
  notes.forEach((note, i) => {
    for (const cents of [-6, 6]) {
      const o = ctx.createOscillator();
      o.frequency.value = midi(note + KEY);
      o.detune.value = cents;
      const g = ctx.createGain();
      g.gain.value = 0;
      g.gain.setValueCurveAtTime(smooth(0, vol), start, attack);
      g.gain.setValueCurveAtTime(smooth(vol, 0), start + attack + hold, release);
      o.connect(g).connect(panner(ctx, out, (i % 2 ? 0.4 : -0.4) * Math.sign(cents)));
      o.start(start);
      o.stop(start + attack + hold + release + 0.05);
    }
  });
}

// ----------------------------------------------------------------------
// 和音(Cmaj9♯11)。[MIDI の番号, 母音, 左右]
// ----------------------------------------------------------------------
const BASS = [[36, "aLow", 0], [43, "aLow", -0.15]];                  // C2・G2
const TENOR = [[48, "aLow", 0.2], [55, "aLow", -0.25]];               // C3・G3
const ALTO = [[64, "aHigh", 0.3], [71, "aHigh", -0.35]];              // E4・B4
const SOPRANO = [[74, "aHigh", -0.45], [78, "aHigh", 0.45], [79, "aHigh", 0.1]];   // D5・F♯5・G5
const SPARKLE = [84, 88, 91, 95, 98, 102, 103];                        // C6・E6・G6・B6・D7・F♯7・G7

/** 4パートを 低い声から 少しずつ遅らせて 入れる(音域が 上へ開いていく)。gains はパートごとの音量 */
function choirChord(ctx, out, rand, gains, { glide = null, holdEnd = 1.9, release = 1.6 } = {}) {
  const parts = [[BASS, 0.0, gains[0]], [TENOR, 0.05, gains[1]], [ALTO, 0.12, gains[2]], [SOPRANO, 0.2, gains[3]]];
  for (const [notes, start, vol] of parts) {
    if (!vol) continue;
    const attack = RISE_END + 0.1 - start * 0.5;
    for (const [note, vowel, pan] of notes) {
      choir(ctx, out, rand, {
        note, vowel, pan, start, attack, vol, release,
        hold: holdEnd - start - attack,
        glide: glide && glide[note] !== undefined ? { at: glide.at, to: glide[note] } : null,
      });
    }
  }
}

// ----------------------------------------------------------------------
// 3つのパターン
// ----------------------------------------------------------------------
/** A 合唱メイン:4パートの「アー」が主役。ベルは ひかえめに3回 */
function patternChoir(ctx, out, rand) {
  choirChord(ctx, out, rand, [0.5, 0.45, 0.42, 0.4], { holdEnd: 1.75, release: 1.6 });
  glowPad(ctx, out, [84, 91], 0.3, 0.6, 1.0, 1.4, 0.012);
  light(ctx, out, rand, 0.2, 1.3, 3.2, 0.012);
  [[0.62, 91, -0.5], [1.12, 95, 0.55], [1.62, 98, -0.2]].forEach(([t, n, pan]) => {
    bellAt(ctx, out, t, n, 0.05, pan, 0.6);
    celesta(ctx, out, t, n, 0.035, -pan, 1.4);
  });
}

/** B ベル・キラキラメイン:下に うすい「ウー」。上で セレスタとベルが こぼれるように鳴り、ウインドチャイムで きらめく */
function patternBells(ctx, out, rand) {
  for (const [note, , pan] of [...TENOR, ...ALTO, [74, "", -0.4], [79, "", 0.4]]) {
    choir(ctx, out, rand, { note, vowel: "u", pan, start: 0, attack: 0.6, hold: 1.4, release: 1.7, vol: 0.22 });
  }
  glowPad(ctx, out, [84, 88, 91], 0.1, 0.5, 1.3, 1.6, 0.016);
  light(ctx, out, rand, 0.1, 1.2, 3.4, 0.03);
  // こぼれる セレスタ:上がって → 少し下りる(11回)
  const run = [84, 88, 91, 95, 98, 102, 103, 98, 95, 91, 95];
  run.forEach((n, i) => {
    const t = 0.5 + i * 0.13 + (rand() - 0.5) * 0.03;
    const pan = Math.sin(i * 1.7) * 0.7;
    celesta(ctx, out, t, n, 0.07 - i * 0.002, pan, 1.6);
    if (i % 3 === 0) bellAt(ctx, out, t, n, 0.035, -pan, 0.5);
  });
  // ウインドチャイム:高い音が ばらばらに(だんだん まばらに・小さく)
  for (let i = 0; i < 16; i++) {
    const t = 1.0 + rand() ** 1.4 * 1.5;
    const n = SPARKLE[3 + Math.floor(rand() * 4)] + (rand() < 0.3 ? 12 : 0);
    celesta(ctx, out, t, n, 0.022 * (1 - (t - 1.0) / 2), rand() * 1.6 - 0.8, 0.9);
  }
}

/** C バランス型:合唱 + 上がっていく ベル。1.2秒で 上の声が D/C(II/I)へ動いて 光が開く */
function patternBalance(ctx, out, rand) {
  // 上の声だけ 1.2秒で D の和音へ(B4 → A4・G5 → A5)。D5・F♯5 は そのまま
  choirChord(ctx, out, rand, [0.45, 0.4, 0.34, 0.32], { glide: { at: 1.2, 71: 69, 79: 81 }, holdEnd: 1.95, release: 1.7 });
  glowPad(ctx, out, [84, 91], 0.3, 0.6, 1.0, 1.4, 0.012);
  light(ctx, out, rand, 0.3, 1.5, 3.4, 0.022);
  // 0.5秒から 上がっていく ベル(C の和音)
  [79, 84, 88, 91, 95].forEach((n, i) => {
    const t = 0.5 + i * 0.12;
    celesta(ctx, out, t, n, 0.05, -0.6 + i * 0.3, 1.3);
    if (i % 2 === 0) bellAt(ctx, out, t, n, 0.03, 0.6 - i * 0.3, 0.5);
  });
  // 1.25秒から D の和音の 高い音で 光が開く
  [86, 90, 93, 98].forEach((n, i) => {
    const t = 1.25 + i * 0.13;
    celesta(ctx, out, t, n, 0.055, i % 2 ? 0.55 : -0.55, 1.6);
    bellAt(ctx, out, t + 0.02, n + 12, 0.025, i % 2 ? -0.3 : 0.3, 0.45);
  });
}

export const PATTERNS = {
  A: {
    title: "A 合唱メイン",
    desc: "4パート(バス・テナー・アルト・ソプラノ)の「アー」が 主役。ベルは ひかえめに3回。残響が いちばん深い",
    seed: 20261201,
    play: patternChoir,
    reverb: { seconds: 4.6, wet: 0.6 },
  },
  B: {
    title: "B ベル・キラキラメイン",
    desc: "下に うすい「ウー」。上で セレスタとベルが こぼれるように鳴り、ウインドチャイムと 光の「サー」で きらめく",
    seed: 20261202,
    play: patternBells,
    reverb: { seconds: 4.2, wet: 0.5 },
  },
  C: {
    title: "C バランス型",
    desc: "合唱と 上がっていくベルを 半々に。1.2秒で 上の声が すっと動いて(II/I)、光が ひらく",
    seed: 20261203,
    play: patternBalance,
    reverb: { seconds: 4.5, wet: 0.55 },
  },
};

/** パターンを ステレオの AudioBuffer に描き出す(大きさは PEAK にそろえる)。{ buffer, rawPeak } を返す */
export async function renderMystic(key) {
  const pattern = PATTERNS[key];
  const ctx = new OfflineAudioContext(CHANNELS, Math.ceil(RATE * LENGTH), RATE);
  const rand = seeded(pattern.seed);

  // 音 → (そのまま + プリディレイ → 長い残響 → 高い音を やわらげる)→ コンプレッサー → 最後に コサインで消す
  const bus = ctx.createGain();
  bus.channelCount = 2;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.ratio.value = 3;
  comp.attack.value = 0.02;
  comp.release.value = 0.3;
  const master = ctx.createGain();
  master.gain.setValueAtTime(1, 0);
  master.gain.setValueCurveAtTime(smooth(1, 0), LENGTH - FADE, FADE - 0.01);
  const preDelay = ctx.createDelay(0.1);
  preDelay.delayTime.value = 0.03;
  const verb = ctx.createConvolver();
  verb.normalize = true;
  verb.buffer = stereoImpulse(ctx, pattern.reverb.seconds, seeded(pattern.seed + 1));
  const soften = ctx.createBiquadFilter();
  soften.type = "lowpass";
  soften.frequency.value = 7000;
  const wet = ctx.createGain();
  wet.gain.value = pattern.reverb.wet * 2.5;   // normalize したインパルスは 小さく出るので もどす
  bus.connect(comp);
  bus.connect(preDelay).connect(verb).connect(soften).connect(wet).connect(comp);
  comp.connect(master).connect(ctx.destination);

  pattern.play(ctx, bus, rand);
  const buffer = await ctx.startRendering();

  let rawPeak = 0;
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < data.length; i++) rawPeak = Math.max(rawPeak, Math.abs(data[i]));
  }
  if (rawPeak > 0) {
    const scale = PEAK / rawPeak;
    for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
      const data = buffer.getChannelData(ch);
      for (let i = 0; i < data.length; i++) data[i] *= scale;
    }
  }
  return { buffer, rawPeak };
}
