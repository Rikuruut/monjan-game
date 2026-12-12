// 連打勝負「エネルギー対決」の 音(2026年12月13日)。Web Audio の合成だけ(録音・有料の音は 使わない)。
// - 低い持続音:勢いで 少し大きく・明るく(連打の音が主役なので 小さめ)
// - 接戦:低い うなり と パチパチ(電撃)
// - 優勢が入れかわった:短い アクセント
// 消音・音量は 効果音(gameAudio.ts の setSfxMuted / setSfxVolume)に 合わせる。
// 効果音とは 別の AudioContext(効果音の リミッターに 持続音が かからないように)
import { sfxLevel } from './gameAudio';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;

interface Hum {
  oscA: OscillatorNode;
  oscB: OscillatorNode;
  filter: BiquadFilterNode;
  gain: GainNode;
  rumble: AudioBufferSourceNode;
  rumbleGain: GainNode;
  nextCrackle: number;
}
let hum: Hum | null = null;

function context(): AudioContext | null {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return null;
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = sfxLevel();
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

let noise: AudioBuffer | null = null;
function noiseBuffer(c: AudioContext): AudioBuffer {
  if (noise) return noise;
  noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return noise;
}

/** 効果音の 消音・音量に 合わせる(鳴らすたび・毎フレーム) */
function followSfxLevel() {
  if (master && ctx) master.gain.setTargetAtTime(sfxLevel(), ctx.currentTime, 0.03);
}

/** 連打勝負が はじまった:持続音を 鳴らしはじめる(とても小さく) */
export function startEnergyHum() {
  if (sfxLevel() <= 0) return;
  const c = context();
  if (!c || !master || hum) return;
  followSfxLevel();
  const gain = c.createGain();
  gain.gain.value = 0;
  const filter = c.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 260;
  filter.Q.value = 4;
  const oscA = c.createOscillator();
  oscA.type = 'sawtooth';
  oscA.frequency.value = 55;
  const oscB = c.createOscillator();
  oscB.type = 'sawtooth';
  oscB.frequency.value = 82.6;
  oscA.connect(filter);
  oscB.connect(filter);
  filter.connect(gain);
  gain.connect(master);
  // 接戦の うなり(帯域を しぼった ノイズ)
  const rumble = c.createBufferSource();
  rumble.buffer = noiseBuffer(c);
  rumble.loop = true;
  const band = c.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = 110;
  band.Q.value = 1.2;
  const rumbleGain = c.createGain();
  rumbleGain.gain.value = 0;
  rumble.connect(band);
  band.connect(rumbleGain);
  rumbleGain.connect(master);
  const now = c.currentTime;
  oscA.start(now);
  oscB.start(now);
  rumble.start(now);
  gain.gain.setTargetAtTime(0.02, now, 0.2);
  hum = { oscA, oscB, filter, gain, rumble, rumbleGain, nextCrackle: now + 0.3 };
}

/** 毎フレーム:勢い(0〜1)と 接戦(0〜1)で 持続音を 変える */
export function updateEnergyHum(heat: number, clash: number) {
  if (!ctx || !hum) return;
  followSfxLevel();
  const now = ctx.currentTime;
  hum.gain.gain.setTargetAtTime(0.018 + 0.04 * heat, now, 0.08);
  hum.filter.frequency.setTargetAtTime(240 + 1300 * heat, now, 0.08);
  hum.oscB.frequency.setTargetAtTime(82.6 + 30 * heat, now, 0.1);
  hum.rumbleGain.gain.setTargetAtTime(0.09 * clash, now, 0.12);
  // 接戦の パチパチ(電撃):0.12〜0.3秒に 1回
  if (clash > 0.35 && now >= hum.nextCrackle) {
    hum.nextCrackle = now + 0.12 + Math.random() * 0.18 / clash;
    zap(0.012 + 0.03 * clash);
  }
}

/** 終わり:持続音を すっと消す */
export function stopEnergyHum() {
  if (!ctx || !hum) return;
  const h = hum;
  hum = null;
  const now = ctx.currentTime;
  h.gain.gain.setTargetAtTime(0, now, 0.08);
  h.rumbleGain.gain.setTargetAtTime(0, now, 0.08);
  const end = now + 0.5;
  h.oscA.stop(end);
  h.oscB.stop(end);
  h.rumble.stop(end);
}

function zap(level: number) {
  const c = ctx;
  if (!c || !master) return;
  const now = c.currentTime;
  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c);
  const hp = c.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 2500 + Math.random() * 2500;
  const g = c.createGain();
  g.gain.setValueAtTime(level, now);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
  src.connect(hp);
  hp.connect(g);
  g.connect(master);
  src.start(now, Math.random() * 0.5, 0.07);
}

/** 優勢が入れかわった:自分が押し返した(pushback)は 明るく上がる音、押された は 低く */
export function playLeadAccent(pushback: boolean) {
  if (sfxLevel() <= 0) return;
  const c = context();
  if (!c || !master) return;
  followSfxLevel();
  const now = c.currentTime;
  const notes = pushback ? [523.25, 783.99, 1046.5] : [392, 311.13];
  notes.forEach((freq, i) => {
    const osc = c.createOscillator();
    osc.type = pushback ? 'triangle' : 'sawtooth';
    const g = c.createGain();
    const t0 = now + i * 0.05;
    osc.frequency.setValueAtTime(freq, t0);
    osc.frequency.exponentialRampToValueAtTime(freq * (pushback ? 1.06 : 0.94), t0 + 0.14);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(pushback ? 0.07 : 0.035, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.18);
    osc.connect(g);
    g.connect(master!);
    osc.start(t0);
    osc.stop(t0 + 0.2);
  });
  // ぶつかる 風の音
  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c);
  const bp = c.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(400, now);
  bp.frequency.exponentialRampToValueAtTime(pushback ? 3000 : 900, now + 0.22);
  const g = c.createGain();
  g.gain.setValueAtTime(0.06, now);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);
  src.connect(bp);
  bp.connect(g);
  g.connect(master);
  src.start(now, 0, 0.26);
}
