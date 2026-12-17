import { getAttributeTheme } from '../attributes';
import { inBatches } from '../boot/queue';
import { assetUrl } from '../integration';

export type GameSound =
  | 'start'
  | 'select'
  // 決定の1回目で カードが浮いた(「もういちど ● で だす」を 音でも知らせる。上がる2音。2026年12月12日)
  | 'arm'
  | 'summon'
  | 'enemy-drop'
  | 'enemy-land'
  | 'enemy-name'
  | 'janken-jan'
  | 'janken-ken'
  | 'janken-pon'
  // じゃんけんぽんの 録音の声(jankenpon_01.wav。1回で じゃん・けん・ぽん の3つ)。
  // 鳴っているあいだは 合成音の janken-jan/ken/pon を止める。読めていないときは 鳴らない(合成音だけになる)
  | 'janken-voice'
  | 'reveal'
  | 'star-showdown'
  // 必殺技のカットインで モンスターと技名が出る(録音 finisher-reveal.mp3。2026年12月15日に 依頼者が入れた「ステータス治療2」)。読めないときは reveal の合成音
  | 'finisher-reveal'
  | 'attack'
  | 'impact'
  | 'combo-tap' // 最後の命中より短く軽い連撃音
  | 'hp-loss'
  | 'victory'
  | 'defeat'
  | 'draw'
  | 'tie'
  | 'card-get'
  // 回復:下から上へ すべり上がる音 + キラキラ(カードバトルの回復カード・相手の回復)
  | 'heal'
  // パック開封:袋が ビリッと破れる / カードを1枚めくる(step で音程が上がる。rare は 高い音を重ねる)
  | 'pack-split'   // 袋が裂ける直前から鳴らす
  | 'pack-tear'    // 開封後の宝箱
  | 'pack-rip'     // パックを 引っぱって 少し さける(step 0 = 1回目・1 = 2回目。2回目は 長く)
  | 'card-flip'
  | 'rare-draw'    // ★3 を引いた(キラキラと上がる和音)
  | 'toggle'
  | 'mash'         // 連打勝負の1回(回数で 音程が上がる)
  // 2026年11月18日に足した場面(効果音ラボの音。読めないときは SYNTH_FALLBACK の合成音)
  | 'merge'        // 合体
  | 'shuffle'      // 3まい ひく・いれかえ
  | 'cpu-put'      // 相手が カードを ふせる
  | 'seal'         // 封じ手の鎖
  | 'impact-big'  // とどめ・必殺技の命中
  // 決着の演出(2026年12月13日。card/ceremony.ts が 時刻ごとに鳴らす。録音は 王冠だけ)
  | 'ceremony-jingle' // 1体目に かった:小さな ファンファーレ
  | 'hop'             // モンスターが はねる
  | 'confetti'        // 紙ふぶき
  | 'title-slam'      // 大きな字が ドンと出る
  | 'boss-omen'       // つぎは ボス:太鼓2つ + 上がる音
  | 'ceremony-boom'   // ボスを たおした:どーん
  | 'firework'        // 花火
  | 'crown'           // 王冠が のる(録音 metal1.mp3 + 鈴)
  | 'shimmer'         // キラキラ
  | 'chime'           // 上がる 鈴の和音
  | 'defeat-soft'     // まけ:短く やわらかい 3音
  | 'rise'            // 元気が もどる
  | 'pop'             // ポンと出る
  | 'cheer'           // はげましの 上がる4音
  // リザルト(称号の発表)
  | 'drumroll'
  | 'whoosh'
  | 'medal'           // メダルが 着地
  | 'stamp'           // 戦績の はんこ
  // ボスの登場の 警告(録音 boss-alarm.mp3。2026年12月14日に 依頼者が入れた「警報が鳴る」)。読めないときは start の合成音
  | 'boss-alarm'
  // ボスの着地の 衝撃音(録音 boss-impact.mp3。2026年12月14日に 依頼者が入れた「文字表示の衝撃音3」)。読めないときは summon の合成音
  | 'boss-impact'
  // 警報の 短い版(ロウガライドの 登場だけ。遠吠えの前に 消しきる。2026年12月16日。design/boss-intro-wolf.md)
  | 'boss-alarm-short'
  // ロウガライドの 遠吠え(録音 boss-howl.mp3。2026年12月16日に 依頼者が入れた「オオカミの遠吠え」)。読めないときは 合成の 遠吠え
  | 'boss-howl'
  // ビーグライドの 登場(2026年12月16日。design/boss-intro-bee.md):ジェットが 近づいて 通り過ぎる(録音)・ピタッと 止まった 羽音(合成だけ)
  | 'boss-jet'
  | 'boss-buzz'
  // ブロロオン(2026年12月16日):エンジンが かかる・空ぶかし・通過・急ブレーキ(録音。読めないときは 合成)と ライオンの 咆哮(合成だけ)
  | 'boss-engine'
  | 'boss-rev'
  | 'boss-pass'
  | 'boss-brake'
  | 'boss-roar';

export type GameSoundOptions = {
  attribute?: string;
  /** 画面を閉じたら再生中の音と再生待ちを取り消す。 */
  signal?: AbortSignal;
  /** card-flip:何枚目か(0 から。1枚ごとに 全音ずつ上がる)/ mash:何回目か(1回ごとに 半音ずつ上がる) */
  step?: number;
  /** card-flip:レアなカード(★3・スキル・必殺技) */
  rare?: boolean;
};

type AudioContextConstructor = typeof AudioContext;

const SFX_MASTER_VOLUME = 0.84;
const SFX_OUTPUT_MULTIPLIER = 5;
const SFX_TONE_BOOST = 2.4;
const MAX_TONE_VOLUME = 0.28;
const AUDIO_LOG_PREFIX = '[モンじゃん！ SE]';

let audioContext: AudioContext | null = null;
let masterGain: GainNode | null = null;
let outputLimiter: DynamicsCompressorNode | null = null;
let sfxVolume = 0.9;
let muted = false;
let resumePromise: Promise<boolean> | null = null;
let warnedUnsupported = false;

// ---- じゃんけんぽんの声(録音) ----
export const JANKEN_VOICE_PATH = assetUrl('/audio/jankenpon_01.wav');
// 掛け声は通常の効果音より少し前に出す。
const JANKEN_VOICE_VOLUME = 0.12;
// 出力の遅れ(スピーカーに届くまで)を 声の頭を飛ばして取りかえす上限。wav の頭は 約60ms 無音
const JANKEN_VOICE_MAX_SKIP_SEC = 0.06;
let jankenVoice: AudioBuffer | null = null;
let jankenVoiceLoading: Promise<void> | null = null;
let jankenVoiceContext: AudioContext | null = null;
// 声が鳴り終わる時刻(context.currentTime)。それまでは 合成音の じゃん・けん・ぽん を重ねない
let jankenVoiceUntil = 0;
let warnedVoice = false;

/** 声の wav を前もって読みこむ(AudioContext ごとに1回。失敗したら 合成音のまま) */
function preloadJankenVoice(context: AudioContext) {
  if (jankenVoiceContext === context && (jankenVoice || jankenVoiceLoading)) return;
  if (typeof fetch !== 'function' || typeof context.decodeAudioData !== 'function') return;
  jankenVoiceContext = context;
  jankenVoice = null;
  jankenVoiceLoading = fetch(JANKEN_VOICE_PATH)
    .then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.arrayBuffer();
    })
    .then((data) => context.decodeAudioData(data))
    .then((buffer) => {
      if (jankenVoiceContext === context) jankenVoice = buffer;
    })
    .catch((error: unknown) => {
      if (!warnedVoice) {
        warnedVoice = true;
        console.warn(`${AUDIO_LOG_PREFIX} じゃんけんの声を読みこめませんでした(合成音で鳴らします): ${JANKEN_VOICE_PATH}`, error);
      }
    })
    .finally(() => {
      if (jankenVoiceContext === context) jankenVoiceLoading = null;
    });
}

/** 声を鳴らす。スピーカーまでの遅れの分だけ 頭(無音)を飛ばして、画面の拍と そろえる */
function playJankenVoice(context: AudioContext): boolean {
  if (!jankenVoice || !masterGain || jankenVoiceContext !== context) return false;
  const latency = (context.baseLatency ?? 0) + (context.outputLatency ?? 0);
  const skip = Math.min(JANKEN_VOICE_MAX_SKIP_SEC, Math.max(0, Number.isFinite(latency) ? latency : 0));
  const source = context.createBufferSource();
  const gain = context.createGain();
  source.buffer = jankenVoice;
  gain.gain.setValueAtTime(JANKEN_VOICE_VOLUME, context.currentTime);
  source.connect(gain);
  gain.connect(masterGain);
  source.start(context.currentTime, skip);
  jankenVoiceUntil = context.currentTime + jankenVoice.duration - skip;
  return true;
}

// ---- 録音の効果音(効果音ラボ。2026年11月18日に依頼者が聴いて選んだ) ----
// ファイルは generator/static/sfx/ に置く(再配布禁止なので Git に入れない。会場の PC にだけ置く。どれが どの音かは generator/static/sounds/README.md)。
// サーバーが /static/sfx/ で配る。読めないとき(npm run dev・テスト・ファイルがない)は これまでの合成音で鳴らす。
// 既定のマスター倍率 3.78 で、K特性の120ms最大値を通常 -17、操作 -19、強打 -15 dB 付近に合わせる。
// offsetSec:録音の 途中(この秒)から 鳴らす(はじめは 0.08秒で ふくらませて ぷつっと 鳴らないように)
type SampleSpec = { file: string; gain?: number; maxSec?: number; fadeSec?: number; offsetSec?: number };
const SAMPLE_BASE = '/static/sfx/';
const SAMPLE_GAIN = 0.22;
const SAMPLE_FADE_SEC = 0.25;
type SampleKey = GameSound | 'pack-rip-second' | `attack-${string}`;
export const SAMPLES: Partial<Record<SampleKey, SampleSpec>> = {
  // 1体目の落下・着地・名前。効果音ラボの原音を自分の登場までにフェードアウト。
  'enemy-drop': { file: 'highspeed-movement1.mp3', gain: 0.118, maxSec: 0.32, fadeSec: 0.13 },
  'enemy-land': { file: 'drum-japanese1.mp3', gain: 0.274, maxSec: 1.1, fadeSec: 0.45 },
  'enemy-name': { file: 'match-card1.mp3', gain: 0.243, maxSec: 0.66, fadeSec: 0.24 },
  // generator/tools/mix_game_cues.py で作る。未配置なら下の合成音を使う。
  'select': { file: 'cue-select.wav', gain: 0.17 },
  'arm': { file: 'cue-arm.wav', gain: 0.128 },
  'toggle': { file: 'cue-toggle.wav', gain: 0.178 },
  'reveal': { file: 'cue-reveal.wav', gain: 0.126 },
  'card-get': { file: 'cue-card-get.wav', gain: 0.087 },
  'rare-draw': { file: 'cue-rare-draw.wav', gain: 0.107 },
  'hp-loss': { file: 'cue-hp-loss.wav', gain: 0.191 },
  'whoosh': { file: 'cue-whoosh.wav', gain: 0.117 },
  'stamp': { file: 'cue-stamp.wav', gain: 0.15 },
  'title-slam': { file: 'cue-title-slam.wav', gain: 0.213 },
  start: { file: 'decision10.mp3', gain: 0.143, maxSec: 1.2 },
  // Kenney Casino Audio (CC0) の cards-pack-open-2、1、1 から切り出した開封音。
  'pack-rip': { file: 'pack-tug1.wav', gain: 0.765 },
  'pack-rip-second': { file: 'pack-tug2.wav', gain: 0.968 },
  'pack-split': { file: 'pack-split.wav', gain: 0.19 },
  'pack-tear': { file: 'treasure-chest1.mp3', gain: 0.217, maxSec: 1.04, fadeSec: 0.07 },
  merge: { file: 'magic-statusup2.mp3', gain: 0.225 },
  shuffle: { file: 'card-shuffle1.mp3', gain: 0.475, maxSec: 1.6 },
  'cpu-put': { file: 'card-pick1.mp3', gain: 0.303 },
  // 攻撃(タイプは attributes.ts の getAttributeTheme。無 = default は合成音のまま)
  'attack-fire': { file: 'magic-flame1.mp3', gain: 0.099 },
  'attack-water': { file: 'sprinkle-water1.mp3', gain: 0.27 },
  'attack-nature': { file: 'dash-fallen-leaves1.mp3', gain: 0.247, maxSec: 1.2 },
  'attack-light': { file: 'magic-attack-holy1.mp3', gain: 0.153, maxSec: 1.5 },
  'attack-thunder': { file: 'magic-electron2.mp3', gain: 0.107 },
  'attack-dark': { file: 'magic-gravity1.mp3', gain: 0.153, maxSec: 1.4 },
  'attack-wind': { file: 'magic-wind1.mp3', gain: 0.159 },
  'attack-earth': { file: 'blow4.mp3', gain: 0.153 },
  impact: { file: 'blow2.mp3', gain: 0.222 },
  'impact-big': { file: 'super-arts-hit1.mp3', gain: 0.177 },
  'star-showdown': { file: 'aura2.mp3', gain: 0.158, maxSec: 2.5 },
  // 約2.3秒(0.7秒が いちばん大きく 1.6秒で ほぼ消える)。強さは K特性 -16dB 付近。
  // 2026年12月15日:1.6秒後に 鳴らしていた ため の音(finisher-charge・オーラ2)が 余韻に 重なって 聞こえたので、ため の音は なくした
  'finisher-reveal': { file: 'finisher-reveal.mp3', gain: 0.166 },
  seal: { file: 'metal1.mp3', gain: 0.11 },
  crown: { file: 'metal1.mp3', gain: 0.078 },
  heal: { file: 'gauge-recovery1.mp3', gain: 0.177 },
  // 約4秒 鳴り続ける 警報。警告の帯が はけて ボスが出る直前(bossIntro.ts の pre。約2.5秒)までに 消えるよう、
  'boss-alarm': { file: 'boss-alarm.mp3', gain: 0.223, maxSec: 2.2, fadeSec: 0.5 },
  // 約3.3秒(0.5秒で ふくらみ → 0.5〜1.35秒が いちばん大きい → 3.1秒まで 消えていく)。そのまま 最後まで。
  'boss-impact': { file: 'boss-impact.mp3', gain: 0.195 },
  // ロウガライドの 登場だけ:警報を 1.7秒で 消しきる(1.2秒から 0.5秒で フェード)。遠吠え(約1.95秒)と 重ねない
  'boss-alarm-short': { file: 'boss-alarm.mp3', gain: 0.223, maxSec: 1.7, fadeSec: 0.5 },
  // 約2.4秒(はじめの 0.6秒が いちばん大きく、1.7秒で ほぼ 消える)。K特性の 120ms の最大は 警報より 2.4dB 大きいので、
  // 警報と 同じ強さ(通常)に なるよう gain を下げた(headless Edge の decodeAudioData で 測った)。最長 1.5秒・0.4秒で フェード
  'boss-howl': { file: 'boss-howl.mp3', gain: 0.17, maxSec: 1.5, fadeSec: 0.4 },
  // 効果音ラボ「飛行機上空通過1」。約8.5秒(ゆっくり 近づき 3.3〜4.6秒が いちばん大きい。K特性の 120ms の最大 -16.0dB = 遠吠えと ほぼ同じ)。
  // ビーグライドの 点が 出る 時刻(BEE_JET_AT)に 2.33秒の 所から 鳴らし、2回目の 横切り(BEE_PASS_AT[1])で いちばん大きく なるように。
  // ピタッと 止まる 所(登場から 約3.35秒)で 0.6秒かけて 消す(1.9秒まで)
  'boss-jet': { file: 'boss-jet.mp3', gain: 0.17, offsetSec: 2.33, maxSec: 1.9, fadeSec: 0.6 },
  // ブロロオン(2026年12月16日。依頼者が入れた 効果音ラボの 3つ。bossIntro.ts の LION_*)。強さは K特性の 120ms の最大で そろえた
  // 「車のエンジンをかける1」約11秒:0〜0.6秒 セル → 0.65〜1.0秒 かかって ブォン(-20.2dB)→ アイドリング(約 -27dB)。急発進の 前まで(2.3秒・0.3秒で 消す)
  'boss-engine': { file: 'boss-engine.mp3', gain: 0.28, maxSec: 2.3, fadeSec: 0.3 },
  // 空ぶかし 2回目:同じ 音の ブォンの 所(0.62秒〜)だけ もう一度
  'boss-rev': { file: 'boss-engine.mp3', gain: 0.32, offsetSec: 0.62, maxSec: 0.6, fadeSec: 0.3 },
  // 「スーパーカー通過」約4.4秒:1.98秒が いちばん大きい(-18.4dB)。急発進の 0.2秒後(画面の 外へ 出きる 所)に 山が 来るよう 1.78秒から。
  // 画面が からっぽの あいだに 遠ざかる
  'boss-pass': { file: 'boss-pass.mp3', gain: 0.24, offsetSec: 1.78, maxSec: 0.8, fadeSec: 0.4 },
  // 「車の急ブレーキ2」約3.3秒:0.3〜2.3秒 キーッ(-16.3dB)→ 2.9秒で 止まる。2.2秒から 鳴らして(ドリフトの 0.7秒)止まる 所を 着地に 合わせる
  'boss-brake': { file: 'boss-brake.mp3', gain: 0.2, offsetSec: 2.2, maxSec: 0.85, fadeSec: 0.15 },
};
// 録音が読めないときに鳴らす合成音(新しく足した場面)
const SYNTH_FALLBACK: Partial<Record<GameSound, GameSound>> = {
  'enemy-drop': 'whoosh',
  'enemy-land': 'summon',
  'enemy-name': 'chime',
  merge: 'card-get',
  shuffle: 'card-get',
  'cpu-put': 'select',
  seal: 'reveal',
  'impact-big': 'impact',
  'finisher-reveal': 'reveal',
  'boss-alarm': 'start',
  'boss-impact': 'summon',
  'boss-alarm-short': 'start',
  'boss-pass': 'boss-jet',
};
const sampleBuffers = new Map<string, AudioBuffer>();
let samplesContext: AudioContext | null = null;
const sampleRequests = new Map<string, Promise<void>>();
let warnedSamples = false;

export const TITLE_SOUNDS = [SAMPLES.start!.file, SAMPLES.select!.file, SAMPLES.toggle!.file];

export function prepareSample(file: string): Promise<void> {
  const context = getAudioContext();
  if (!context || typeof context.decodeAudioData !== 'function') return Promise.reject(new Error('Web Audio'));
  if (samplesContext !== context) {
    samplesContext = context;
    sampleBuffers.clear();
    sampleRequests.clear();
  }
  const existing = sampleRequests.get(file);
  if (existing) return existing;
  const loading = fetch(SAMPLE_BASE + file, { signal: AbortSignal.timeout(4000) })
    .then(response => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.arrayBuffer();
    })
    .then(data => context.decodeAudioData(data))
    .then(buffer => { if (samplesContext === context) sampleBuffers.set(file, buffer); })
    .catch(error => {
      if (samplesContext === context) sampleRequests.delete(file);
      throw error;
    });
  sampleRequests.set(file, loading);
  return loading;
}

/** 対戦用の録音は遊び方に入ってから展開する。表示と操作は待たせない。 */
export async function warmGameAudio(): Promise<void> {
  const context = getAudioContext();
  if (!context || typeof context.decodeAudioData !== 'function') return;
  preloadJankenVoice(context);
  const files = [...new Set(Object.values(SAMPLES).map(spec => spec!.file))];
  await Promise.all([jankenVoiceLoading, inBatches(files, 3, async file => {
    try {
      if (context === audioContext) await prepareSample(file);
    } catch (error) {
      if (!warnedSamples) console.warn(`${AUDIO_LOG_PREFIX} 合成音で鳴らします: ${file}`, error);
      warnedSamples = true;
    }
  })]);
}

/** 録音の効果音を鳴らす。読めていなければ false(合成音にまかせる) */
function playSample(context: AudioContext, output: AudioNode, key: SampleKey, now: number): boolean {
  const spec = SAMPLES[key];
  const buffer = spec && samplesContext === context ? sampleBuffers.get(spec.file) : undefined;
  if (!spec || !buffer) return false;
  const source = context.createBufferSource();
  const gain = context.createGain();
  const level = spec.gain ?? SAMPLE_GAIN;
  const offset = Math.min(spec.offsetSec ?? 0, buffer.duration);
  source.buffer = buffer;
  if (offset > 0) {
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(level, now + 0.08);
  } else {
    gain.gain.setValueAtTime(level, now);
  }
  source.connect(gain);
  gain.connect(output);
  source.start(now, offset);
  if (spec.maxSec !== undefined && buffer.duration - offset > spec.maxSec) {
    const fadeAt = Math.max(0, spec.maxSec - (spec.fadeSec ?? SAMPLE_FADE_SEC));
    gain.gain.setValueAtTime(level, now + fadeAt);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + spec.maxSec);
    source.stop(now + spec.maxSec + 0.02);
  }
  return true;
}

function clamp(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function applyMasterVolume() {
  if (!masterGain || !audioContext) return;
  const value = muted
    ? 0.0001
    : Math.max(0.0001, SFX_MASTER_VOLUME * sfxVolume * SFX_OUTPUT_MULTIPLIER);
  masterGain.gain.setValueAtTime(value, audioContext.currentTime);
}

function configureOutputLimiter(context: AudioContext, limiter: DynamicsCompressorNode) {
  const now = context.currentTime;
  // BGM は別の出力なので、SE が重なったときにも合流用の余裕を残す。
  limiter.threshold.setValueAtTime(-4, now);
  limiter.knee.setValueAtTime(0, now);
  limiter.ratio.setValueAtTime(20, now);
  limiter.attack.setValueAtTime(0.001, now);
  limiter.release.setValueAtTime(0.08, now);
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioContextClass =
    window.AudioContext ??
    (window as typeof window & { webkitAudioContext?: AudioContextConstructor }).webkitAudioContext;
  if (!AudioContextClass) {
    if (!warnedUnsupported) {
      warnedUnsupported = true;
      console.warn(`${AUDIO_LOG_PREFIX} このブラウザはWeb Audio APIに対応していません。`);
    }
    return null;
  }

  if (!audioContext || audioContext.state === 'closed') {
    try {
      audioContext = new AudioContextClass();
      masterGain = audioContext.createGain();
      outputLimiter = audioContext.createDynamicsCompressor();
      configureOutputLimiter(audioContext, outputLimiter);
      masterGain.connect(outputLimiter);
      outputLimiter.connect(audioContext.destination);
      applyMasterVolume();
    } catch (error) {
      audioContext = null;
      masterGain = null;
      outputLimiter = null;
      console.error(`${AUDIO_LOG_PREFIX} AudioContextを作成できませんでした。`, error);
      return null;
    }
  }
  return audioContext;
}

function ensureAudioRunning(context: AudioContext): Promise<boolean> {
  if (context.state === 'running') return Promise.resolve(true);
  if (context.state === 'closed') {
    console.error(`${AUDIO_LOG_PREFIX} AudioContextが閉じているため再生できません。`);
    return Promise.resolve(false);
  }

  if (!resumePromise) {
    resumePromise = context.resume()
      .then(() => {
        if (context.state !== 'running') {
          console.warn(`${AUDIO_LOG_PREFIX} AudioContextを再開できませんでした（state: ${context.state}）。`);
          return false;
        }
        return true;
      })
      .catch((error: unknown) => {
        console.error(`${AUDIO_LOG_PREFIX} AudioContextのresumeに失敗しました。`, error);
        return false;
      })
      .finally(() => {
        resumePromise = null;
      });
  }

  return resumePromise;
}

function scheduleTone(
  context: AudioContext,
  output: AudioNode,
  startTime: number,
  frequency: number,
  duration: number,
  volume: number,
  type: OscillatorType = 'sine',
  endFrequency?: number,
) {
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  const audibleVolume = Math.min(MAX_TONE_VOLUME, volume * SFX_TONE_BOOST);
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, startTime);
  if (endFrequency) {
    oscillator.frequency.exponentialRampToValueAtTime(endFrequency, startTime + duration);
  }
  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.exponentialRampToValueAtTime(audibleVolume, startTime + Math.min(0.018, duration / 3));
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
  oscillator.connect(gain);
  gain.connect(output);
  oscillator.start(startTime);
  oscillator.stop(startTime + duration + 0.02);
}

// ざらついた音(紙ふぶき・花火・太鼓の皮)。白い雑音を 1秒ぶん作って フィルターで しぼる
let noiseBuffer: AudioBuffer | null = null;
let noiseContext: AudioContext | null = null;
// 雑音の 出だしの位置・花火の粒の時刻を ばらつかせる(バトルの乱数・Math.random は 使わない)
let noiseSeed = 0x2f6b;
function noiseJitter() {
  noiseSeed = (noiseSeed * 1103515245 + 12345) & 0x7fffffff;
  return noiseSeed / 0x7fffffff;
}
function scheduleNoise(
  context: AudioContext,
  output: AudioNode,
  startTime: number,
  duration: number,
  volume: number,
  frequency: number,
  q = 1,
  type: BiquadFilterType = 'bandpass',
  endFrequency?: number,
) {
  if (typeof context.createBuffer !== 'function' || typeof context.createBiquadFilter !== 'function') return;
  if (!noiseBuffer || noiseContext !== context) {
    const length = context.sampleRate;
    noiseBuffer = context.createBuffer(1, length, length);
    const data = noiseBuffer.getChannelData(0);
    for (let index = 0; index < length; index += 1) data[index] = noiseJitter() * 2 - 1;
    noiseContext = context;
  }
  const source = context.createBufferSource();
  source.buffer = noiseBuffer;
  source.loop = true;
  const filter = context.createBiquadFilter();
  filter.type = type;
  filter.frequency.setValueAtTime(frequency, startTime);
  if (endFrequency) filter.frequency.exponentialRampToValueAtTime(endFrequency, startTime + duration);
  filter.Q.value = q;
  const gain = context.createGain();
  const audibleVolume = Math.min(MAX_TONE_VOLUME, volume * SFX_TONE_BOOST);
  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.exponentialRampToValueAtTime(audibleVolume, startTime + Math.min(0.01, duration / 3));
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(output);
  source.start(startTime, noiseJitter() * 0.5);
  source.stop(startTime + duration + 0.05);
}

export function unlockGameAudio(): Promise<boolean> {
  const context = getAudioContext();
  if (!context) return Promise.resolve(false);
  return ensureAudioRunning(context);
}

export function setSfxVolume(value: number) {
  sfxVolume = clamp(value);
  applyMasterVolume();
}

export function setSfxMuted(value: boolean) {
  muted = value;
  applyMasterVolume();
}

/** いまの 効果音の 大きさ(消音なら 0)。別の AudioContext で鳴らす音(連打勝負の 持続音 mashEnergyAudio.ts)が 合わせる */
export function sfxLevel(): number {
  return muted ? 0 : sfxVolume;
}

function playAttributeAttack(context: AudioContext, output: AudioNode, now: number, attribute?: string) {
  const tone = scheduleTone.bind(null, context, output);
  switch (getAttributeTheme(attribute)) {
    case 'fire':
      tone(now, 170, 0.3, 0.07, 'sawtooth', 520);
      tone(now + 0.08, 680, 0.16, 0.04, 'square', 260);
      break;
    case 'water':
      tone(now, 260, 0.32, 0.065, 'sine', 620);
      tone(now + 0.09, 520, 0.22, 0.035, 'sine', 840);
      break;
    case 'nature':
      tone(now, 330, 0.26, 0.055, 'triangle', 660);
      tone(now + 0.07, 440, 0.24, 0.038, 'triangle', 760);
      break;
    case 'light':
      [784, 988, 1318].forEach((frequency, index) =>
        tone(now + index * 0.055, frequency, 0.2, 0.045, 'sine'));
      break;
    case 'thunder':
      // ジジッと鋭く下がる電気の音 + 低い ドン(録音 magic-electron2.mp3 が読めないときの音)
      tone(now, 1480, 0.14, 0.04, 'square', 220);
      tone(now + 0.03, 96, 0.36, 0.07, 'sawtooth', 44);
      break;
    case 'dark':
      tone(now, 190, 0.38, 0.065, 'sawtooth', 64);
      tone(now + 0.04, 130, 0.3, 0.035, 'triangle', 52);
      break;
    case 'wind':
      tone(now, 210, 0.34, 0.06, 'triangle', 920);
      tone(now + 0.045, 360, 0.24, 0.035, 'sine', 1180);
      break;
    case 'earth':
      tone(now, 120, 0.32, 0.08, 'triangle', 52);
      tone(now + 0.08, 86, 0.24, 0.04, 'square', 48);
      break;
    default:
      tone(now, 250, 0.34, 0.075, 'sawtooth', 72);
      tone(now + 0.04, 420, 0.22, 0.035, 'triangle', 110);
  }
}

// 和音や雑音は同時発音数で強さが変わるため、合成後の音ごとに補正する。
const SYNTH_LEVELS: Partial<Record<GameSound, number>> = {
  summon: 0.8, tie: 0.75, attack: 0.72, victory: 0.5, 'card-flip': 1.2,
  'ceremony-jingle': 0.34, hop: 0.45, confetti: 0.48, 'boss-omen': 0.35,
  'ceremony-boom': 0.23, firework: 1.4, shimmer: 0.58, chime: 0.28,
  rise: 0.48, cheer: 0.56, drumroll: 0.8, medal: 0.2, crown: 0.18, pop: 0.66,
};

function scheduleGameSound(context: AudioContext, output: AudioNode, kind: GameSound, options: GameSoundOptions, synthOnly = false): boolean {
  let synthOutput = output;
  const level = SYNTH_LEVELS[kind];
  if (level !== undefined) {
    const trim = context.createGain();
    trim.gain.setValueAtTime(level, context.currentTime);
    trim.connect(output);
    synthOutput = trim;
  }
  const tone = scheduleTone.bind(null, context, synthOutput);
  const noise = scheduleNoise.bind(null, context, synthOutput);
  const now = context.currentTime + 0.008;
  // 声が鳴っているあいだは 合成音の かけ声を重ねない
  if ((kind === 'janken-jan' || kind === 'janken-ken' || kind === 'janken-pon') && context.currentTime < jankenVoiceUntil) {
    return false;
  }
  // 録音があれば それを鳴らす(攻撃は タイプごと)。なければ 下の合成音
  // (代わりの合成音を鳴らすときは synthOnly。代わりの音が 録音にならないように)
  if (kind === 'crown') {
    // 王冠:録音の 金属音(なければ 鈴)に 高い鈴と 低い ドン を いつも重ねる
    if (synthOnly || !playSample(context, output, 'crown', now)) {
      tone(now, 1318.51, 0.9, 0.08);
      tone(now, 1975.5, 0.7, 0.04);
    }
    tone(now + 0.02, 1046.5, 1.1, 0.06);
    tone(now + 0.02, 1567.98, 0.9, 0.04);
    tone(now, 140, 0.2, 0.25, 'sine', 70);
    return true;
  }
  const sampleKey: SampleKey = kind === 'attack' ? `attack-${getAttributeTheme(options.attribute)}` : kind;
  const key = kind === 'pack-rip' && (options.step ?? 0) >= 1 ? 'pack-rip-second' : sampleKey;
  // 裂けた音が先に聞こえるよう、宝箱だけを150ms遅らせる。
  if (!synthOnly && playSample(context, output, key, kind === 'pack-tear' ? now + 0.15 : now)) return true;
  if (kind === 'pack-split') return false; // 未配置なら従来の開封音だけを鳴らす
  const fallback = SYNTH_FALLBACK[kind];
  if (fallback) return scheduleGameSound(context, output, fallback, options, true);

  switch (kind) {
    case 'start':
      [523.25, 659.25, 783.99].forEach((frequency, index) =>
        tone(now + index * 0.11, frequency, 0.2, 0.075, 'sine'));
      break;
    case 'select':
      tone(now, 720, 0.09, 0.05, 'sine', 920);
      break;
    case 'arm':
      // ポン・ポン↑:浮いた(まだ 出していない)。2回目の だす音(じゃんけん)と 聞き分けられるように
      tone(now, 659.25, 0.1, 0.05, 'triangle', 700);
      tone(now + 0.09, 987.77, 0.16, 0.05, 'triangle', 1046.5);
      break;
    case 'summon':
      tone(now, 196, 0.48, 0.06, 'triangle', 392);
      tone(now + 0.24, 523.25, 0.3, 0.045, 'sine', 783.99);
      tone(now + 0.42, 1046.5, 0.2, 0.035, 'sine');
      break;
    case 'janken-voice':
      return playJankenVoice(context);
    case 'janken-jan':
      tone(now, 220, 0.18, 0.06, 'triangle', 180);
      break;
    case 'janken-ken':
      tone(now, 294, 0.18, 0.06, 'triangle', 220);
      break;
    case 'janken-pon':
      tone(now, 147, 0.24, 0.08, 'triangle', 73);
      tone(now + 0.03, 588, 0.14, 0.045, 'sine');
      break;
    case 'reveal':
      tone(now, 740, 0.19, 0.05, 'sine', 1240);
      tone(now + 0.08, 988, 0.2, 0.04, 'sine');
      break;
    case 'star-showdown':
      [880, 1046.5, 1318.51].forEach((frequency, index) =>
        tone(now + index * 0.08, frequency, 0.18, 0.045, 'sine'));
      break;
    case 'attack':
      playAttributeAttack(context, synthOutput, now, options.attribute);
      break;
    case 'combo-tap':
      if (getAttributeTheme(options.attribute) === 'fire') {
        tone(now, 1040, 0.075, 0.024, 'triangle', 230);
      } else {
        tone(now, 190, 0.09, 0.05, 'triangle', 65);
      }
      break;
    case 'impact':
      tone(now, 115, 0.19, 0.1, 'triangle', 42);
      tone(now, 180, 0.1, 0.06, 'square', 70);
      break;
    case 'hp-loss':
      tone(now, 390, 0.28, 0.055, 'sine', 210);
      break;
    case 'victory':
      [523.25, 659.25, 783.99, 1046.5].forEach((frequency, index) =>
        tone(now + [0, 0.13, 0.26, 0.43][index], frequency, index === 3 ? 0.42 : 0.2, 0.075));
      break;
    case 'defeat':
      [392, 329.63, 261.63, 196].forEach((frequency, index) =>
        tone(now + index * 0.16, frequency, 0.23, 0.055, 'triangle'));
      break;
    case 'draw':
      tone(now, 392, 0.24, 0.055, 'sine');
      tone(now + 0.2, 440, 0.3, 0.055, 'sine');
      break;
    case 'tie':
      tone(now, 523.25, 0.2, 0.065, 'triangle', 392);
      tone(now + 0.17, 392, 0.25, 0.06, 'sine', 329.63);
      break;
    case 'card-get':
      [523.25, 659.25, 783.99, 987.77, 1046.5].forEach((frequency, index) =>
        tone(now + index * 0.1, frequency, index === 4 ? 0.5 : 0.2, 0.065, 'sine'));
      break;
    case 'heal':
      tone(now, 392, 0.5, 0.06, 'sine', 1046.5);
      [1318.51, 1567.98, 2093].forEach((frequency, index) =>
        tone(now + 0.28 + index * 0.09, frequency, 0.22, 0.035, 'sine'));
      break;
    case 'pack-tear':
      // 高いところから 一気に すべり落ちる音を 少しずらして重ねる(紙が裂ける感じ)
      tone(now, 1800, 0.16, 0.05, 'sawtooth', 260);
      tone(now + 0.04, 1400, 0.18, 0.045, 'square', 200);
      tone(now + 0.2, 523.25, 0.3, 0.05, 'triangle', 1046.5);
      break;
    case 'pack-rip': {
      // 紙が じりっと さける:高い所から 短く すべり落ちる ざらついた音を 小きざみに重ねる(2回目は 数を増やして 長く)
      const count = (options.step ?? 0) >= 1 ? 4 : 2;
      for (let at = 0; at < count; at += 1) {
        tone(now + at * 0.05, 2200 - at * 180, 0.07, 0.04, 'sawtooth', 700 - at * 60);
      }
      break;
    }
    case 'card-flip': {
      const step = Math.max(0, options.step ?? 0);
      const base = 440 * 2 ** ((step * 2) / 12);
      tone(now, base, 0.1, 0.05, 'triangle', base * 1.5);
      if (options.rare) {
        tone(now + 0.06, base * 2, 0.32, 0.05, 'sine');
        tone(now + 0.12, base * 2.5, 0.36, 0.04, 'sine');
      }
      break;
    }
    case 'boss-howl': {
      // 合成の 遠吠え(録音が ないとき):三角波 1つを ローパスに通し、380 → 620Hz(0.4秒)→ 420Hz(0.8秒)、6Hz の ゆれ。約1.2秒
      const howl = context.createOscillator();
      const vibrato = context.createOscillator();
      const depth = context.createGain();
      const gain = context.createGain();
      howl.type = 'triangle';
      howl.frequency.setValueAtTime(380, now);
      howl.frequency.exponentialRampToValueAtTime(620, now + 0.4);
      howl.frequency.exponentialRampToValueAtTime(420, now + 1.2);
      vibrato.frequency.setValueAtTime(6, now);
      depth.gain.setValueAtTime(0.0001, now);
      depth.gain.exponentialRampToValueAtTime(14, now + 0.5);
      const level = Math.min(MAX_TONE_VOLUME, 0.09 * SFX_TONE_BOOST);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(level, now + 0.25);
      gain.gain.setValueAtTime(level, now + 0.75);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.2);
      vibrato.connect(depth);
      depth.connect(howl.frequency);
      // フィルターが ない 環境(古い ブラウザ・テスト)は そのまま
      if (typeof context.createBiquadFilter === 'function') {
        const filter = context.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1400, now);
        howl.connect(filter);
        filter.connect(gain);
      } else {
        howl.connect(gain);
      }
      gain.connect(synthOutput);
      howl.start(now);
      vibrato.start(now);
      howl.stop(now + 1.25);
      vibrato.stop(now + 1.25);
      break;
    }
    case 'boss-jet':
      // 合成の ジェット(録音が ないとき):低い 雑音の かたまりを 0.17秒ごとに 重ね、1.07秒で いちばん 大きく 高く(2回目の 横切り)→ 下がって 消える。約1.9秒
      for (let index = 0; index < 11; index += 1) {
        const away = Math.abs(index * 0.17 - 1.07);
        const loud = Math.max(0.15, 1 - away / 1.1);
        const frequency = 2400 * loud + 350;
        noise(now + index * 0.17, 0.36, 0.13 * loud, frequency, 0.7, 'lowpass', frequency * 0.75);
      }
      // エンジンの 低い うなり(通り過ぎて 下がる)
      tone(now + 0.6, 180, 1.2, 0.03, 'triangle', 95);
      break;
    case 'boss-buzz':
      // ピタッと 止まった 羽音「ブゥゥン」:のこぎり波 約220Hz を 1秒に 約30回 ふるわせる(短い 音を 並べる)。約0.9秒
      for (let index = 0; index < 27; index += 1) {
        const fade = index < 4 ? (index + 1) / 4 : Math.max(0.2, 1 - (index - 4) / 26);
        tone(now + index * 0.033, 218 + (index % 2) * 6, 0.03, 0.05 * fade, 'sawtooth');
      }
      break;
    case 'boss-engine':
      // 合成の エンジン(録音が ないとき):セルの 小刻みな 音 6回 → かかって ブォン(のこぎり波 60 → 140 → 75Hz)→ 低い アイドリング
      for (let index = 0; index < 6; index += 1) tone(now + index * 0.1, 70, 0.06, 0.05, 'square', 55);
      tone(now + 0.65, 60, 0.35, 0.09, 'sawtooth', 140);
      tone(now + 1.0, 140, 0.4, 0.07, 'sawtooth', 75);
      tone(now + 1.4, 75, 0.9, 0.04, 'sawtooth', 70);
      break;
    case 'boss-rev':
      // 空ぶかし:ブォン(のこぎり波 70 → 170 → 80Hz)
      tone(now, 70, 0.22, 0.1, 'sawtooth', 170);
      tone(now + 0.22, 170, 0.35, 0.07, 'sawtooth', 80);
      break;
    case 'boss-brake':
      // 急ブレーキ:高い 雑音の キーッ(2600Hz 付近を 細く)を 0.9秒 → すっと 止まる
      noise(now, 0.9, 0.12, 2600, 8, 'bandpass', 2300);
      tone(now, 2400, 0.85, 0.02, 'triangle', 2100);
      break;
    case 'boss-roar': {
      // ライオンの 咆哮(合成だけ):低い のこぎり波 120 → 160 → 70Hz に 雑音の かすれを 重ねる。約1秒
      tone(now, 120, 0.3, 0.1, 'sawtooth', 160);
      tone(now + 0.3, 160, 0.7, 0.09, 'sawtooth', 70);
      tone(now, 240, 0.9, 0.03, 'square', 120);
      noise(now, 1.0, 0.12, 700, 0.8, 'lowpass', 300);
      break;
    }
    case 'rare-draw':
      // ★3 を引いた:下から 光が上がる(スライド)→ キラキラと上がる和音 → 高い鈴の余韻
      tone(now, 523.25, 0.22, 0.05, 'triangle', 1046.5);
      [1046.5, 1318.51, 1567.98, 2093].forEach((frequency, index) =>
        tone(now + 0.12 + index * 0.06, frequency, index === 3 ? 0.5 : 0.24, 0.045, 'sine'));
      tone(now + 0.38, 2637.02, 0.42, 0.025, 'sine');
      tone(now + 0.44, 3135.96, 0.4, 0.02, 'sine');
      break;
    case 'mash': {
      // 連打勝負の1回:短い はじく音。回数(step)ごとに 半音ずつ上がって、MAX へ近づくほど 高く・明るく
      const step = Math.max(0, options.step ?? 0);
      const base = 330 * 2 ** (Math.min(step, 24) / 12);
      tone(now, base, 0.07, 0.05, 'square', base * 1.25);
      break;
    }
    case 'toggle':
      tone(now, 660, 0.12, 0.045, 'sine', 820);
      break;
    case 'ceremony-jingle':
      [392, 523.25, 659.25, 783.99].forEach((frequency, index) =>
        tone(now + index * 0.09, frequency, 0.18, 0.08, 'triangle'));
      tone(now + 0.36, 1046.5, 0.5, 0.09, 'triangle');
      tone(now + 0.36, 659.25, 0.5, 0.05, 'square');
      break;
    case 'hop':
      tone(now, 280, 0.14, 0.12, 'sine', 640);
      break;
    case 'pop':
      tone(now, 520, 0.09, 0.09, 'sine', 980);
      break;
    case 'confetti':
      noise(now, 0.18, 0.08, 6000, 0.7, 'highpass');
      noise(now + 0.07, 0.2, 0.05, 7000, 0.7, 'highpass');
      break;
    case 'title-slam':
      tone(now, 160, 0.25, 0.3, 'sine', 60);
      noise(now, 0.12, 0.2, 1500, 0.8, 'lowpass');
      break;
    case 'boss-omen':
      [0, 0.18].forEach((at) => {
        tone(now + at, 95, 0.45, 0.32, 'sine', 45);
        noise(now + at, 0.2, 0.12, 300, 1, 'lowpass');
      });
      tone(now + 0.34, 196, 0.6, 0.05, 'sawtooth', 392);
      tone(now + 0.34, 233, 0.6, 0.035, 'square', 466);
      break;
    case 'ceremony-boom':
      tone(now, 130, 0.7, 0.42, 'sine', 38);
      noise(now, 0.6, 0.28, 900, 0.6, 'lowpass', 200);
      noise(now + 0.02, 0.5, 0.1, 5000, 0.8, 'highpass');
      break;
    case 'firework':
      noise(now, 0.12, 0.18, 700, 1, 'lowpass');
      for (let index = 0; index < 10; index += 1) {
        noise(now + 0.12 + noiseJitter() * 0.6, 0.03, 0.06 + noiseJitter() * 0.05, 3000 + noiseJitter() * 4000, 2);
      }
      break;
    case 'shimmer':
      for (let index = 0; index < 9; index += 1) tone(now + index * 0.045, 1600 + noiseJitter() * 2600, 0.25, 0.025);
      break;
    case 'chime':
      [1046.5, 1318.51, 1567.98, 2093].forEach((frequency, index) => tone(now + index * 0.07, frequency, 0.6, 0.06));
      break;
    case 'defeat-soft':
      // これまでの defeat より 短く やわらかく(3音で 下がりきらない)
      [659.25, 587.33, 523.25].forEach((frequency, index) => tone(now + index * 0.17, frequency, 0.3, 0.05, 'triangle'));
      break;
    case 'rise':
      tone(now, 262, 0.5, 0.07, 'sine', 523);
      [523.25, 659.25, 783.99].forEach((frequency) => tone(now + 0.42, frequency, 0.55, 0.035, 'triangle'));
      break;
    case 'cheer':
      [523.25, 659.25, 783.99, 1046.5].forEach((frequency, index) => tone(now + index * 0.08, frequency, 0.3, 0.06, 'triangle'));
      break;
    case 'drumroll': {
      const count = 13;
      for (let index = 0; index < count; index += 1) noise(now + index * 0.035, 0.03, 0.03 + (0.1 * index) / count, 1100, 0.9);
      tone(now, 330, 0.45, 0.04, 'sine', 990);
      break;
    }
    case 'whoosh':
      noise(now, 0.4, 0.14, 400, 1.2, 'bandpass', 3200);
      break;
    case 'medal':
      tone(now, 1318.51, 0.9, 0.08);
      tone(now, 1975.5, 0.7, 0.04);
      tone(now, 160, 0.15, 0.2, 'sine', 80);
      [1046.5, 1318.51, 1567.98, 2093].forEach((frequency, index) => tone(now + index * 0.07, frequency, 0.6, 0.06));
      break;
    case 'stamp':
      tone(now, 150, 0.12, 0.3, 'sine', 60);
      noise(now, 0.05, 0.18, 1800, 0.8, 'lowpass');
      break;
  }
  return true;
}

function safelyScheduleGameSound(context: AudioContext, kind: GameSound, options: GameSoundOptions): boolean {
  if (!masterGain || options.signal?.aborted) return false;
  try {
    let output = masterGain;
    if (options.signal) {
      const scopedGain = context.createGain();
      scopedGain.connect(masterGain);
      options.signal.addEventListener('abort', () => scopedGain.disconnect(), { once: true });
      output = scopedGain;
    }
    return scheduleGameSound(context, output, kind, options);
  } catch (error) {
    console.error(`${AUDIO_LOG_PREFIX} 「${kind}」の再生準備に失敗しました。`, error);
    return false;
  }
}

export function playGameSound(kind: GameSound, options: GameSoundOptions = {}): Promise<boolean> {
  if (muted || sfxVolume <= 0) return Promise.resolve(false);
  const context = getAudioContext();
  if (!context) return Promise.resolve(false);

  if (context.state === 'running') {
    return Promise.resolve(safelyScheduleGameSound(context, kind, options));
  }

  return ensureAudioRunning(context).then((running) => {
    if (!running || context !== audioContext || muted || sfxVolume <= 0) return false;
    return safelyScheduleGameSound(context, kind, options);
  });
}

export function closeGameAudio() {
  if (audioContext) {
    void audioContext.close().catch((error: unknown) => {
      console.warn(`${AUDIO_LOG_PREFIX} AudioContextの終了処理に失敗しました。`, error);
    });
  }
  audioContext = null;
  masterGain = null;
  outputLimiter = null;
  resumePromise = null;
  warnedUnsupported = false;
  jankenVoice = null;
  jankenVoiceLoading = null;
  jankenVoiceContext = null;
  jankenVoiceUntil = 0;
  warnedVoice = false;
  noiseBuffer = null;
  noiseContext = null;
  sampleBuffers.clear();
  samplesContext = null;
  sampleRequests.clear();
  warnedSamples = false;
}
