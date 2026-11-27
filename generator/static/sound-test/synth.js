// /sound-test の音の 共通の道具(2026年11月26日。jingles.js と mystic.js が使う)。
// jingles.js から そのまま移した(数値を変えると 前回のジングルの音も変わる)。

// ----------------------------------------------------------------------
// 道具
// ----------------------------------------------------------------------
/** MIDI の番号 → 周波数(60 = 真ん中の ド・69 = ラ 440Hz) */
export function midi(note) {
  return 440 * 2 ** ((note - 69) / 12);
}

/** 種を固定した乱数(mulberry32)。0〜1 を返す関数を作る */
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** ノイズの AudioBuffer(-1〜1 のばらばらな値) */
export function noiseBuffer(ctx, seconds, rand) {
  const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = rand() * 2 - 1;
  return buf;
}

/** 響き(リバーブ)のインパルス:だんだん小さくなるノイズ */
export function impulse(ctx, seconds, decayPow, rand) {
  const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) {
    data[i] = (rand() * 2 - 1) * (1 - i / data.length) ** decayPow;
  }
  return buf;
}

/** 0 から立ち上がって 消える 大きさの形(exponentialRamp は 0 にできないので 小さい値まで) */
export function envelope(param, t, { attack = 0.005, peak = 1, hold = 0, decay = 0.3, sustain = null, release = 0.1 }) {
  param.setValueAtTime(0.0001, t);
  param.linearRampToValueAtTime(peak, t + attack);
  if (sustain === null) {
    param.exponentialRampToValueAtTime(0.0001, t + attack + hold + decay);
  } else {
    param.exponentialRampToValueAtTime(Math.max(0.0001, peak * sustain), t + attack + decay);
    param.setValueAtTime(Math.max(0.0001, peak * sustain), t + attack + Math.max(decay, hold));
    param.exponentialRampToValueAtTime(0.0001, t + attack + Math.max(decay, hold) + release);
  }
}

export function osc(ctx, type, freq, t, stop) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.start(t);
  o.stop(stop);
  return o;
}

// ----------------------------------------------------------------------
// 共通の楽器
// ----------------------------------------------------------------------
/** 鐘・チャイム:FM(はじめは キンと金属っぽく、余韻は すんだ音) */
export function bell(ctx, out, t, note, decay, vol, { ratio = 3.5, index = 2.2 } = {}) {
  const f = midi(note);
  const end = t + decay * 5;
  const carrier = osc(ctx, "sine", f, t, end);
  const mod = osc(ctx, "sine", f * ratio, t, end);
  const modGain = ctx.createGain();
  modGain.gain.setValueAtTime(f * index, t);
  modGain.gain.exponentialRampToValueAtTime(f * index * 0.04, t + decay * 0.6);
  mod.connect(modGain).connect(carrier.frequency);
  const gain = ctx.createGain();
  envelope(gain.gain, t, { attack: 0.003, peak: vol, decay: decay * 4.5 });
  carrier.connect(gain).connect(out);
}
