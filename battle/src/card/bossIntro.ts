import { CARD_BOSS_HOLD_MS } from '../timings';
import type { Monster } from '../types';

// ボスの登場(2026年12月13日。依頼者と決めた。試作は design/boss-intro.html。仕様は CLAUDE.md の「ボスの登場」)。
// 段の時刻を ここ1か所で決める:useCardBattle.ts(タイマーで 段と終わりを進める)と BossEncounter.tsx(見た目の GSAP)が 同じ表を読む。

/** ボスごとの 登場のしかた。ここに ない id のボスは common(これから増えるボス) */
export type BossIntroStyle = 'lion' | 'dolphin' | 'trex' | 'wolf' | 'bee' | 'common';

// 2026年12月16日に ボスを ブロロオン・ロウガライド(MON-0021)・ビーグライド(MON-0022)に 入れ替えた(依頼者)。
// ロウガライドは 同じ日に「まんげつの とおぼえ」(design/boss-intro-wolf.md)、ビーグライドは「ジェット とっかん」(design/boss-intro-bee.md)。
// イルカ・ティラノは ボスから 外したが、bosses.json に もどせば また この登場で 出る
const STYLE_BY_ID: Record<string, BossIntroStyle> = {
  'MON-0007': 'lion', // ブロロオン(ライオン × くるま):ヘッドライト → 爆走で 突入 → ドリフト
  'MON-0008': 'dolphin', // アンブレルカ(イルカ × かさ):雨 → 水柱で 浮かび上がる → 着水
  'MON-0009': 'trex', // ジョキザウルス(ティラノ × はさみ):X 斬り → 画面が 割れて 開く → 咆哮
  'MON-0021': 'wolf', // ロウガライド(オオカミ × じてんしゃ):満月 → 影の 遠吠え → 月が タイヤに → 影が 飛び乗って 転がりおりる
  'MON-0022': 'bee', // ビーグライド(ハチ × ひこうき):白い 影が 手前を 2回 横切る → 正面から 突っこんで ピタッと ホバリング
};

export function bossIntroStyle(monster: Pick<Monster, 'id'>): BossIntroStyle {
  return STYLE_BY_ID[monster.id] ?? 'common';
}

/** ロウガライドの 夜空が 出る 時刻(秒。間を のばす前)。ここから 着地までを WOLF_TEMPO 倍に のばす */
export const WOLF_SCENE_START = 1.25;
/** ロウガライドの 登場の ゆっくりさ(2026年12月16日。依頼者「全体の テンポが 速い」で 1 → 1.5)。夜空 〜 着地の 動きの 長さの 倍率 */
export const WOLF_TEMPO = 1.5;
/** ロウガライドの 動きの 時刻:はじめに 組んだ 速さの 時刻 → のばした 時刻(秒。間を のばす前) */
export function wolfTime(t: number): number {
  return t <= WOLF_SCENE_START ? t : WOLF_SCENE_START + (t - WOLF_SCENE_START) * WOLF_TEMPO;
}

// ボスごとの 固有の登場の 時刻(秒。間を のばす前):pre = ボスが 出る直前、land = 着地。
// hold = この ボスだけ 足す 間(秒。pre = ボスが 出る直前・land = 着地 → 名前・name = 名前 → ボスが 右へ。ふだんの 間 CARD_BOSS_HOLD_MS に 足す)
type ExtraHold = { pre?: number; land?: number; name?: number };
// ブロロオンの 急発進(= 間の 位置。INTRO より 先に 決める)
const LION_LAUNCH_AT_RAW = 3.0;
const INTRO: Record<BossIntroStyle, { pre: number; land: number; hold?: ExtraHold }> = {
  // ブロロオンの 間(pre)は 咆哮の あと・急発進の 直前(ブルブルと ためる)。着地は 急ブレーキの 音が 止まる 所。
  // 2026年12月16日に「エンジン ぜんかい」(design/boss-intro-lion.md)に 作り直した(前は { pre: 2.15, land: 2.35 })
  lion: { pre: LION_LAUNCH_AT_RAW, land: 4.1 },
  dolphin: { pre: 1.95, land: 2.65 },
  trex: { pre: 2.15, land: 2.45 },
  // ロウガライドの 間(pre)は ボスが 出る直前ではなく、月が タイヤに なった 直後(子供が タイヤに 気づく 時間)。
  // 2026年12月16日に「全体の テンポが 速い」と言われて、動きを 1.5倍・着地と 名前の あとに 0.3秒ずつ 間を 足した
  wolf: { pre: wolfTime(2.1), land: wolfTime(2.75), hold: { land: 0.3, name: 0.3 } },
  // ビーグライドの 間(pre)は 正面から 来て ピタッと 止まった 所(ホバリング)。ふだんの 0.3秒に 0.3秒 足して いちばん長く 見せる
  bee: { pre: 3.0, land: 3.35, hold: { pre: 0.3 } },
  common: { pre: 2.15, land: 2.2 },
};

/** ロウガライドの 遠吠えの 時刻(秒。間を のばす前)。見た目(影が 頭を 上げる)と 音(useCardBattle)が 同じものを読む */
export const WOLF_HOWL_AT = wolfTime(1.6);

/** ビーグライドの 白い 影が 画面の まんなかを 横切る 時刻(秒。間を のばす前。1回目・2回目)。見た目と 音の 目安 */
export const BEE_PASS_AT: readonly [number, number] = [1.79, 2.34];
/** ビーグライドの ジェットの 音を 鳴らしはじめる 時刻(秒。間を のばす前。左奥に 点が 出る 所) */
export const BEE_JET_AT = 1.35;
/** ビーグライドが ピタッと 止まる 時刻(秒。間を のばす前)。間(pre = 3.0)の 直前なので ずれない。羽音を 鳴らす */
export const BEE_HOVER_AT = 2.99;

/** 警報を 短く(1.7秒で)消しきる ボス:登場の 音(遠吠え・ジェット・エンジン)と 重ねない */
export function usesShortAlarm(style: BossIntroStyle): boolean {
  return style === 'wolf' || style === 'bee' || style === 'lion';
}

// ブロロオンの 時刻(秒。間を のばす前)。見た目(BossEncounter)と 音(useCardBattle)が 同じものを 読む。
// 音は 効果音ラボ「車のエンジンをかける1」(0〜0.6秒 セル → 0.65〜1.0秒 かかって ブォン)・「スーパーカー通過」・「車の急ブレーキ2」(gameAudio.ts)
/** エンジンの 音を 鳴らしはじめる(セルが 回る。絵は 暗いまま) */
export const LION_ENGINE_AT = 1.25;
/** エンジンが かかる(ブォン 1回目。音の 0.7秒め)。胸の ライトが 点く */
export const LION_IGNITE_AT = 1.95;
/** 空ぶかし 2回目(音の ブォンの 部分を もう一度。LION_REV_SOUND_AT から 鳴らすと この時刻に いちばん大きい) */
export const LION_REV_AT = 2.4;
export const LION_REV_SOUND_AT = LION_REV_AT - 0.19;
/** 3回目 = ライオンの 咆哮(合成) */
export const LION_ROAR_AT = 2.7;
/** 急発進(左へ 画面の 外へ。スーパーカー通過の 音) */
export const LION_LAUNCH_AT = LION_LAUNCH_AT_RAW;
/** 画面の 外へ 出きる(3.2秒)→ からっぽ → 右から もどって ドリフト(急ブレーキの 音。着地まで 0.7秒 すべる) */
export const LION_DRIFT_AT = 3.4;

/** 警告の 帯が はける 時刻(秒。間を のばす前) */
export const BOSS_WARNING_EXIT = 1.2;

export interface BossIntroTimes {
  /** 間を のばす前の 時刻(秒)。BossEncounter は この時刻で 組んでから 間を足す */
  raw: { pre: number; land: number; name: number; move: number; player: number; vs: number; out: number };
  /** 間:[この時刻(raw)より あとの 動きを, この秒 ずらす] */
  gaps: [number, number][];
  /** raw の 時刻 → 間を のばしたあとの 時刻(秒) */
  at: (t: number) => number;
  /** 間を のばしたあとの 段の始まり(ms。useCardBattle のタイマー用) */
  ms: { land: number; player: number; vs: number; out: number; end: number };
}

export function bossIntroTimes(style: BossIntroStyle): BossIntroTimes {
  const { pre, land, hold: extraHold } = INTRO[style];
  const extra = { pre: 0, land: 0, name: 0, ...extraHold };
  const name = land + 0.5;
  const move = name + 0.9;
  const player = move + 0.4;
  const vs = player + 1.0;
  const out = vs + 1.0;
  const hold = CARD_BOSS_HOLD_MS;
  const gaps: [number, number][] = [
    [BOSS_WARNING_EXIT, hold.warning / 1000],
    [pre, hold.pre / 1000 + extra.pre],
    [name, hold.land / 1000 + extra.land],
    [move, hold.name / 1000 + extra.name],
    [vs, hold.player / 1000],
    [out, hold.vs / 1000],
  ];
  const at = (t: number) => t + gaps.reduce((sum, [g, amount]) => sum + (t >= g ? amount : 0), 0);
  const ms = (t: number) => Math.round(t * 1000);
  return {
    raw: { pre, land, name, move, player, vs, out },
    gaps,
    at,
    ms: { land: ms(at(land)), player: ms(at(player)), vs: ms(at(vs)), out: ms(at(out)), end: ms(at(out) + 0.5) },
  };
}
