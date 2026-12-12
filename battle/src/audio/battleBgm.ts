import { assetUrl } from '../integration';

// 戦闘 BGM `battle-bgm.mp3`(2026年11月27日。依頼者が入れた 160 BPM の曲・約90秒。同じ日に 前の「Card Clash!」から差しかえた)。バトルの画面(パック選び → エンカウント → カードバトル)だけで流す。
// HTMLAudioElement の loop では つなぎ目で 一瞬切れる(MP3 の前後の 約40ms の無音と、巻き戻しの間)ので、
// Web Audio の AudioBufferSourceNode の loop で サンプル単位に つなぐ。読めないときは HTMLAudio の loop で鳴らす(少し切れる)。
// 効果音(gameAudio.ts)の masterGain・リミッターを通すと 効果音のたびに BGM が沈むので、AudioContext は 別にする。

export const BATTLE_BGM_PATH = assetUrl('/audio/battle-bgm.mp3');
// 音量。音量のつまみ(既定 0.55)を かけた値が 実際の大きさ。2026年11月27日に「小さい」と言われて 0.12 → 0.3 → 0.9(3倍)。
// 2026年11月30日に ほかの画面の BGM と そろえて、基準を すこし上げて 1.1(+1.7dB)。曲の大きさ(音のある部分の RMS)は
// -18.5dB・ピーク -4.2dB なので、つまみ最大で 1.1 倍にしても 割れない。そろえ方は gameBgm.ts の GAME_BGM_TRACKS。
// 同じ日に「戦闘中の BGM を少し小さく」と言われて 0.8(約 -2.8dB。ほかの画面の曲より 少し小さい)
export const BATTLE_BGM_VOLUME = 0.8;
// ループの位置の上書き(秒)。null は 自動(波形の頭と終わりの無音を切る)。
// つなぎ目の拍がずれて聞こえたら、小節の頭に合わせて ここを決める(開発者メニューの「BGM のつなぎ目」で聴ける)
export const BATTLE_BGM_LOOP_START_SEC: number | null = null;
export const BATTLE_BGM_LOOP_END_SEC: number | null = null;
// これより小さい振幅は 無音とみなす(エンコーダの詰め物)
const SILENCE_THRESHOLD = 1e-4;
// 始まり・止まりの フェード(秒)
const FADE_SEC = 0.4;
// 「つなぎ目を聴く」で ループの終わりの何秒前から鳴らすか
const SEAM_PREVIEW_LEAD_SEC = 4;
const LOG_PREFIX = '[モンじゃん！ BGM]';

export type LoopPoints = { head: number; loopStart: number; loopEnd: number };

type AudioContextConstructor = typeof AudioContext;

let context: AudioContext | null = null;
let gainNode: GainNode | null = null;
let buffer: AudioBuffer | null = null;
let loopPoints: LoopPoints | null = null;
let loading: Promise<AudioBuffer | null> | null = null;
let source: AudioBufferSourceNode | null = null;
let fallback: HTMLAudioElement | null = null;
let useFallback = false;
let warned = false;
let volume = 0.55;
let muted = false;
let finisherGain = 1;
// いちばん新しい 再生・停止の呼び出し(読みこみを待つあいだに 止められたら 鳴らさない)
let playToken = 0;

function targetGain() {
  return muted ? 0 : BATTLE_BGM_VOLUME * volume * finisherGain;
}

function warnOnce(message: string, error?: unknown) {
  if (warned) return;
  warned = true;
  console.warn(`${LOG_PREFIX} ${message}`, error ?? '');
}

/** 波形の頭と終わりの無音を切って、ループの位置を決める(上書きの定数があれば そちら) */
export function computeLoopPoints(
  audio: AudioBuffer,
  override: { start: number | null; end: number | null } = { start: BATTLE_BGM_LOOP_START_SEC, end: BATTLE_BGM_LOOP_END_SEC },
): LoopPoints {
  const channels = Array.from({ length: audio.numberOfChannels }, (_, index) => audio.getChannelData(index));
  const loud = (index: number) => channels.some((data) => Math.abs(data[index]) > SILENCE_THRESHOLD);
  let first = 0;
  while (first < audio.length && !loud(first)) first += 1;
  let last = audio.length - 1;
  while (last > first && !loud(last)) last -= 1;
  // 全部が無音のときは 全体をくり返す
  if (first >= audio.length) {
    first = 0;
    last = audio.length - 1;
  }
  const head = first / audio.sampleRate;
  const tail = (last + 1) / audio.sampleRate;
  const loopStart = override.start ?? head;
  const loopEnd = override.end ?? tail;
  // 上書きが おかしいとき(終わりが始まりより前・曲の外)は 自動の位置にもどす
  if (!(loopEnd > loopStart && loopStart >= 0 && loopEnd <= audio.duration)) {
    return { head, loopStart: head, loopEnd: tail };
  }
  return { head, loopStart, loopEnd };
}

function getContext(): AudioContext | null {
  if (context && context.state !== 'closed') return context;
  if (typeof window === 'undefined') return null;
  const AudioContextClass =
    window.AudioContext ??
    (window as typeof window & { webkitAudioContext?: AudioContextConstructor }).webkitAudioContext;
  if (!AudioContextClass) return null;
  try {
    context = new AudioContextClass();
    gainNode = context.createGain();
    gainNode.gain.value = 0;
    gainNode.connect(context.destination);
    buffer = null;
    loopPoints = null;
    loading = null;
    return context;
  } catch (error) {
    warnOnce('AudioContext を作れませんでした(ふつうの再生で鳴らします)。', error);
    context = null;
    return null;
  }
}

/** mp3 を読みこんで デコードする(1回だけ。失敗したら null) */
function load(ctx: AudioContext): Promise<AudioBuffer | null> {
  if (buffer) return Promise.resolve(buffer);
  if (loading) return loading;
  if (typeof fetch !== 'function' || typeof ctx.decodeAudioData !== 'function') return Promise.resolve(null);
  loading = fetch(BATTLE_BGM_PATH)
    .then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.arrayBuffer();
    })
    .then((data) => ctx.decodeAudioData(data))
    .then((decoded) => {
      if (context !== ctx) return null;
      buffer = decoded;
      loopPoints = computeLoopPoints(decoded);
      return decoded;
    })
    .catch((error: unknown) => {
      warnOnce(`戦闘 BGM を読みこめませんでした(ふつうの再生で鳴らします): ${BATTLE_BGM_PATH}`, error);
      return null;
    })
    .finally(() => {
      loading = null;
    });
  return loading;
}

/** 先に読みこんでおく(バトルが始まったとき すぐ鳴るように。待たない) */
export function preloadBattleBgm() {
  if (useFallback) return;
  const ctx = getContext();
  if (ctx) void load(ctx);
}

function getFallback(): HTMLAudioElement | null {
  if (typeof Audio === 'undefined') return null;
  if (!fallback) {
    fallback = new Audio(BATTLE_BGM_PATH);
    fallback.loop = true;
    fallback.preload = 'auto';
  }
  fallback.volume = Math.min(1, targetGain());
  fallback.muted = muted;
  return fallback;
}

async function playFallback(token: number) {
  useFallback = true;
  const audio = getFallback();
  if (!audio || token !== playToken || !audio.paused) return;
  try {
    await audio.play();
  } catch (error) {
    // 自動再生が止められたときは、次の操作(useGameSound の unlock)で もう一度呼ばれる
    console.warn(`${LOG_PREFIX} 戦闘 BGM の再生が保留されました。次の操作で再試行します。`, error);
  }
}

function stopSourceNow() {
  if (!source) return;
  try {
    source.stop();
  } catch {
    // まだ始まっていない・止まっている
  }
  source.disconnect();
  source = null;
}

async function play(offset: 'head' | 'seam', restart: boolean): Promise<void> {
  const token = ++playToken;
  if (useFallback) return playFallback(token);
  const ctx = getContext();
  if (!ctx || !gainNode) return playFallback(token);

  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch (error) {
      console.warn(`${LOG_PREFIX} AudioContext を再開できませんでした。次の操作で再試行します。`, error);
    }
  }
  // もう鳴っているなら そのまま(最初の操作の unlock から呼ばれても 頭にもどさない)
  if (source && !restart) return;

  const decoded = await load(ctx);
  if (token !== playToken) return;
  if (!decoded || !loopPoints) return playFallback(token);

  stopSourceNow();
  const node = ctx.createBufferSource();
  node.buffer = decoded;
  node.loop = true;
  node.loopStart = loopPoints.loopStart;
  node.loopEnd = loopPoints.loopEnd;
  node.connect(gainNode);
  const now = ctx.currentTime;
  gainNode.gain.cancelScheduledValues(now);
  gainNode.gain.setValueAtTime(0, now);
  gainNode.gain.linearRampToValueAtTime(targetGain(), now + FADE_SEC);
  const startAt = offset === 'seam' ? Math.max(loopPoints.loopStart, loopPoints.loopEnd - SEAM_PREVIEW_LEAD_SEC) : loopPoints.head;
  node.start(now, startAt);
  source = node;
}

/** 戦闘 BGM を 頭から(フェードイン)。鳴っているときは そのまま */
export function startBattleBgm(): Promise<void> {
  return play('head', false);
}

/** 開発用:ループの終わりの4秒前から鳴らして、つなぎ目を聴く */
export function previewBattleBgmSeam(): Promise<void> {
  return play('seam', true);
}

/** 止める(フェードアウト)。次の start は 頭から */
export function stopBattleBgm() {
  playToken += 1;
  if (fallback) {
    fallback.pause();
    fallback.currentTime = 0;
  }
  if (!source || !context || !gainNode) return;
  const now = context.currentTime;
  gainNode.gain.cancelScheduledValues(now);
  gainNode.gain.setValueAtTime(gainNode.gain.value, now);
  gainNode.gain.linearRampToValueAtTime(0, now + FADE_SEC);
  const ending = source;
  ending.stop(now + FADE_SEC);
  ending.onended = () => ending.disconnect();
  source = null;
}

function applyGain() {
  if (fallback) {
    fallback.volume = Math.min(1, targetGain());
    fallback.muted = muted;
  }
  if (!source || !context || !gainNode) return;
  const now = context.currentTime;
  gainNode.gain.cancelScheduledValues(now);
  gainNode.gain.setTargetAtTime(targetGain(), now, 0.05);
}

export function setBattleBgmVolume(value: number) {
  volume = Math.min(1, Math.max(0, value));
  applyGain();
}

/** 必殺技のあいだだけ、プレイヤーが選んだ音量に倍率をかける。 */
export function setBattleBgmFinisherGain(value: number) {
  finisherGain = value;
  applyGain();
}

/** 音を切っても 曲は進めたまま(音量を0にする) */
export function setBattleBgmMuted(value: boolean) {
  muted = value;
  applyGain();
}

/** 画面を閉じたとき。すべて捨てる(次の start で 作り直す) */
export function disposeBattleBgm() {
  playToken += 1;
  stopSourceNow();
  if (context) {
    void context.close().catch(() => undefined);
  }
  context = null;
  gainNode = null;
  buffer = null;
  loopPoints = null;
  loading = null;
  if (fallback) {
    fallback.pause();
    fallback.removeAttribute('src');
    fallback.load();
    fallback = null;
  }
  useFallback = false;
}
