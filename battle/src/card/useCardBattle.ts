import { useEffect, useMemo, useRef, useState } from 'react';
import type { GameSound, GameSoundOptions } from '../audio/gameAudio';
import { canSeal, hit, isJanken, mergeablePairs, pickIndex, sortHand, type Card, type CardFace, type JankenCard, type JankenFace, type PackKind } from '../game/cards';
import type { BattleConfig } from '../game/config';
import {
  beginNextTurn,
  canUseSkill,
  mergeAllPairs,
  openPack,
  playCard,
  resolveRendan,
  roundConfig,
  roundDestination,
  startMatch,
  startNextRound,
  tutorialStep,
  useSkill,
  type BattleEvent,
  type BattleState,
  type RoundDestination,
  type Side,
} from '../game/engine';
import { TUTORIAL_TURNS, nextSkillTip, tutorialCardMatches, type TutorialTipId } from '../game/tutorial';
import { MASH_MAX, pickCpuMash, type RandomSource } from '../game/logic';
import { useTimers } from '../hooks/useTimers';
import { AUTOPLAY_RETRY_MS } from '../timings';
import type { PadButton } from '../integration';
import type { AttackStyle, Hand } from '../types';
import { finisherReady, impactArt, type FinisherTheme } from '../BattleEffects';
import { getAttributeTheme } from '../attributes';
import { abandonTurnLog, recordView } from './turnLog';
import { attackDurationMs, leadHits } from './attackStyle';
import { newAutoMemo, nextAutoKey, sendAutoKey } from './autoplay';
import {
  BEE_HOVER_AT, BEE_JET_AT, LION_DRIFT_AT, LION_ENGINE_AT, LION_LAUNCH_AT, LION_REV_SOUND_AT, LION_ROAR_AT, WOLF_HOWL_AT,
  bossIntroTimes, usesShortAlarm, type BossIntroStyle,
} from './bossIntro';
import { readAutoplay } from '../devTools';
import { isPinch, NO_ACHIEVEMENTS, type BattleAchievements } from '../game/titles';
import { CEREMONY_BGM, CEREMONY_LOCK_MS, CEREMONY_MS, CEREMONY_SOUNDS, ceremonyKind, type CeremonyBgm, type CeremonyKind } from './ceremony';
import { applyCardDev, DEMO_CARD_ID, forceCpuCard, isDirectAttackDemo, isStar3Demo, STAR3_RANDOM, useCardDev, type CardDemoKind, type CardDevCommand, type ForcedResult } from './cardDev';
import {
  CARD_DAMAGE_MS,
  ELEMENT_FINISHER_END_HOLD_MS,
  CARD_CLASH_IN_MS,
  CARD_CPU_PLACE_MS,
  CARD_CPU_THINK_MS,
  CARD_DEV_DEMO_LEAD_MS,
  CARD_DRAW_MS,
  CARD_ENCOUNTER_CPU_MS,
  CARD_ENCOUNTER_MS,
  CARD_ENCOUNTER_OUT_MS,
  CARD_ENCOUNTER_PLAYER_MS,
  CARD_ENCOUNTER_VS_MS,
  CARD_ENCOUNTER_WIPE_MS,
  CARD_FINISHER_DRAW_MS,
  CARD_HEAL_MS,
  CARD_JANKEN_BEATS_MS,
  CARD_JANKEN_TOTAL_MS,
  CARD_MERGE_MS,
  CARD_PACK_FLIP_MS,
  CARD_PACK_RARE_EXTRA_MS,
  CARD_PACK_OPEN_MS,
  CARD_PACK_READY_AUTO_MS,
  CARD_PACK_SPREAD_MS,
  CARD_PACK_TEAR_MS,
  CARD_PACK_TUG_MS,
  CARD_PLAYER_PLACE_MS,
  CARD_PLAYER_TURN_BANNER_MS,
  CARD_RARE_DRAW_EXTRA_MS,
  CARD_RARE_DRAW_PEAK_MS,
  JANKEN_VOICE_LEAD_MS,
  CARD_REVEAL_MS,
  CARD_SKILL_MS,
  CARD_SKILL_DRAW_MS,
  CARD_SKILL_DRAW_STAGGER_S,
  CARD_RESET_MS,
  CARD_RESET_DISCARD_S,
  CARD_RESET_STAGGER_S,
  CARD_TUTORIAL_MASH_MS,
  CARD_TUTORIAL_ASSIST_MS,
  CARD_TUTORIAL_PUSH_MS,
  CARD_TUTORIAL_SEAL_DRAW_EXTRA_MS,
  CARD_TUTORIAL_HOLD_MS,
  CARD_TUTORIAL_MERGE_MS,
  CARD_TUTORIAL_SEAL_MS,
  CARD_TUTORIAL_REVEAL_EXTRA_MS,
  CARD_TUTORIAL_PLACE_MS,
  CARD_TUTORIAL_THINK_MS,
  MASH_DUEL_MS,
  MASH_RESULT_MS,
  MASH_TIE_RESULT_MS,
  SPECIAL_CARD_MS,
  SPECIAL_DECISION_MS,
  SPECIAL_INPUT_MS,
  SPECIAL_READY_MS,
  SPECIAL_SECOND_IMPACT_MS,
  BOSS_IMPACT_LEAD_MS,
} from '../timings';

// カードバトルの画面の進み方(戦闘システム設計書 6章・7章)。
// 勝ち負けの計算は game/engine.ts。ここは「いつ・何を見せるか」と、3つのボタン(← ・決定・→)の受け方を持つ。
//
// 見せる段階(view):
//   encounter(相手と出会う。ラウンドのはじめに 1回)→ pack(パック選び・開封)→
//   cpu-turn(相手のターン:カードを えらんで 裏向きで置く)→(合体:ペアがあれば 自動で。notice)→ player(手札をえらぶ。スキルは ここで使い、notice で結果を少し見せて player にもどる)
//   合体は 2026年12月12日に 自動にした(依頼者と決めた。損がなく 迷う理由のない操作だったため。文化祭で 子供が 使わなかった):
//   自分のターンに入る直前・3まい ひく / いれかえ のあと に、ペアを ぜんぶ(れんさ こみ)合体する(mergeThen)
//   → place(出したカードが 裏向きで 場へ飛ぶ)→ janken(じゃん・けん・ぽん)→ reveal(めくる)→(rendan → rendan-result)→ attack(勝った側が前へ出て 飛び道具)→ damage(命中)
//   → draw →(相手のスキルは notice)→ cpu-turn → player …
//   必殺技は player → finisher(カットイン)→ finisher-ready(決定受付)→ attack → damage。
//   どちらかの HP が 0 になったら round-end。次のラウンドがあれば「つぎへ」で encounter → pack(パック選びなしなら cpu-turn)から
//   1体目は3ターンの指南。合体・連打のあと封じ手とチョキで決着。

export type CardBattleView =
  | 'pack'
  | 'encounter'
  // スキルが はじめて手札に来た瞬間:1つだけ スポットライトで説明する(TUTORIAL_TIPS。TutorialSpotlight.tsx)。
  // ルールと画面の見方は バトルの前の あそびかた(screens/HowToScreen.tsx。2026年11月30日に はじめの説明・部品の説明から移した)
  | 'tutorial-tip'
  | 'cpu-turn'
  | 'player'
  | 'notice'
  | 'place'
  | 'janken'
  | 'reveal'
  | 'rendan'
  | 'rendan-result'
  | 'finisher'
  | 'finisher-ready'
  | 'attack'
  | 'damage'
  | 'draw'
  | 'round-end';

/** パック選びの段:えらぶ → あける(袋が破れる)→ めくる → バトル スタートを待つ */
export type PackStep = 'choose' | 'opening' | 'reveal' | 'ready';

/** エンカウントの段:白く光る → 画面が割れる → 相手が あらわれる → 自分が出る → VS */
export type EncounterStep = 'flash' | 'wipe' | 'cpu' | 'player' | 'vs' | 'out';

/** ゴッドパック(仮)の外装:虹(本番)/ 金(開発者メニューで見くらべる用) */
export type GodPackLook = 'rainbow' | 'gold';

/** 手札の並びの1つ(2026年12月12日までは「がったい!」の枠も あった。合体は 自動になった) */
export type HandItem = { kind: 'card'; card: Card };

/** 場に出た2枚と、じゃんけんの結果(winner が rendan なら連打勝負へ) */
export interface Clash {
  playerCard: JankenCard;
  cpuCard: JankenCard;
  winner: Side | 'rendan';
  by: 'hand' | 'star';
}

export interface DamageShown {
  target: Side;
  amount: number;
  /** 当たりの強さ(揺れ・粒の大きさ):勝ったカードの★の数。必殺技は 3 */
  power: 1 | 2 | 3;
  /** 必殺技の一撃 */
  finisher: boolean;
  finisherTheme?: FinisherTheme;
  /** とどめ(この一撃で HP が0になる) */
  final: boolean;
  /** 攻撃した側の 攻撃の型(当たった側の のけぞり方が かわる。card/useCardFx.ts)。なければ null */
  style?: AttackStyle | null;
  /** 再生の途中で素材が読み終わっても音・絵・HPの時刻がずれないようにする */
  art?: ReturnType<typeof impactArt>;
}

/** 合成・スキルを使ったあとに少し見せる ひとこと */
export type Notice =
  // 合体(1段。同時に合成したペアの できたカード。れんさがあれば 段ごとに出しなおす)
  | { type: 'merge'; cards: JankenCard[] }
  | { type: 'heal'; amount: number }
  | { type: 'seal'; hand: Hand }
  // スキルの ドロー(引いたカード)/ リセット(すてたカード・引きなおしたカード)
  | { type: 'skill-draw'; cards: Card[] }
  | { type: 'reset'; discarded: Card[]; cards: Card[] }
  // 相手のスキル(ターンのはじめ):回復
  | { type: 'cpu-heal'; amount: number };

// 次のターンのはじめに起きた 相手のスキルを、順に見せる ひとことにする
function cpuNotices(events: BattleEvent[]): Notice[] {
  return events.flatMap((event): Notice[] => {
    if (event.type === 'cpu-heal') return [{ type: 'cpu-heal', amount: event.amount }];
    return [];
  });
}

/** 指南の序盤は 命中・ドローを 長く見せる(モンモンの セリフを 読む時間。2026年12月12日) */
function tutorialHold(state: BattleState): number {
  return tutorialStep(state) ? CARD_TUTORIAL_HOLD_MS : 0;
}

/** ひとことを見せる長さ(回復は 数え上がり、合体・ドロー・リセットは 手札の動きの分 長め) */
export function noticeMs(notice: Notice): number {
  if (notice.type === 'heal' || notice.type === 'cpu-heal') return CARD_HEAL_MS;
  if (notice.type === 'merge') return CARD_MERGE_MS;
  if (notice.type === 'skill-draw') return CARD_SKILL_DRAW_MS + rareDrawExtra(notice.cards);
  if (notice.type === 'reset') return CARD_RESET_MS + rareDrawExtra(notice.cards);
  return CARD_SKILL_MS;
}

/** ターンのはじめの ドローを見せる長さ:1枚は これまでどおり、何枚か引くときは 1枚ごとに CARD_SKILL_DRAW_STAGGER_S ずつ のばす(山札から時間差で引く) */
export function drawDuration(cards: Card[]): number {
  const base = cards.some((card) => card.kind === 'finisher') ? CARD_FINISHER_DRAW_MS : CARD_DRAW_MS;
  return base + Math.max(0, cards.length - 1) * Math.round(CARD_SKILL_DRAW_STAGGER_S * 1000) + rareDrawExtra(cards);
}

/** ★3 のじゃんけんカード(引いたときに はじけて「★3 だ!」。2026年12月11日) */
export function isStar3(card: CardFace): card is JankenFace {
  return card.kind === 'janken' && card.star === 3;
}

/** 引いたカードに ★3 があれば、せり上がった所で はじける分 長く見せる */
export function rareDrawExtra(cards: Card[]): number {
  return cards.some(isStar3) ? CARD_RARE_DRAW_EXTRA_MS : 0;
}

/** ドローの説明パネルに出す1枚:必殺技 → ★3 → 1枚目 */
export function shownDrawCard(cards: Card[]): Card | null {
  return cards.find((one) => one.kind === 'finisher') ?? cards.find(isStar3) ?? cards[0] ?? null;
}

/** パックの i 枚目を めくる時刻(広がってから。★3 を めくったあとは 少し のばす) */
export function packFlipAt(cards: CardFace[], index: number): number {
  const rareBefore = cards.slice(0, index).filter(isStar3).length;
  return CARD_PACK_SPREAD_MS + CARD_PACK_FLIP_MS * index + CARD_PACK_RARE_EXTRA_MS * rareBefore;
}

type PlaySound =(sound: GameSound, options?: GameSoundOptions) => void;

/** 手札の並び */
export function handItems(hand: Card[]): HandItem[] {
  return hand.map((card): HandItem => ({ kind: 'card', card }));
}

/** レアなカード(パックで めくる前から 裏のふちが光る):★3・スキル・必殺技 */
export function isRareCard(card: CardFace): boolean {
  return card.kind !== 'janken' || card.star === 3;
}

/** カーソルの最初の位置:じゃんけんカードの先頭(なければ 必殺技、それもなければ 0) */
export function itemCursor(items: HandItem[]): number {
  const janken = items.findIndex((item) => item.kind === 'card' && isJanken(item.card));
  if (janken >= 0) return janken;
  return Math.max(0, items.findIndex((item) => item.kind === 'card' && item.card.kind === 'finisher'));
}

/** そのスキルを いま使えない理由(使えるなら null) */
export function skillBlockedReason(state: BattleState, card: Card): string | null {
  if (card.kind !== 'skill' || canUseSkill(state, card)) return null;
  if (state.player.skillsUsed >= state.config.skillPerTurn) return 'スキルは 1ターンに 1まいまで！';
  if (card.skill === 'seal' && !canSeal(state.cpu.hand)) return '相手の 手が 全部 同じなので 使えない';
  if (card.skill === 'draw3') return 'てふだが いっぱい';
  return 'いまは つかえない';
}

// 入力と勝敗判定は同じ値を同期的に読む。1打ごとの描き直しは連打の表示だけにする。
function createMashCounter() {
  let count = 0;
  const listeners = new Set<() => void>();
  return {
    read: () => count,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    set(value: number) {
      count = value;
      listeners.forEach((listener) => listener());
    },
  };
}

export function useCardBattle({
  config,
  playerAttack,
  playerHp,
  random = Math.random,
  playSound,
  attributes = { player: '', cpu: '' },
  opponentAttributes,
  attackStyles = { player: null, cpu: null },
  opponentAttackStyles,
  startRound = 1,
  setup,
  packIntro = false,
  onFinish,
  demo = null,
  forced = 'normal',
  godPack = null,
  encounter = false,
  autoplay = false,
  roundBossStyles,
  onCeremonyBgm,
}: {
  config: BattleConfig;
  playerAttack: number;
  /** ユーザーの最大 HP(カードの ♥ から。省くと 設定の はばから) */
  playerHp?: number;
  random?: RandomSource;
  playSound: PlaySound;
  /** 自分と相手のタイプ(攻撃の音を タイプで変える) */
  attributes?: Record<Side, string>;
  /** ラウンドごとの相手のタイプ(1体目・ボス。ないときは attributes.cpu) */
  opponentAttributes?: string[];
  /** 自分と相手の 攻撃の型(攻撃の段の長さが変わる。card/attackStyle.ts。null は これまでの突進) */
  attackStyles?: Record<Side, AttackStyle | null>;
  /** ラウンドごとの相手の 攻撃の型(ないときは attackStyles.cpu) */
  opponentAttackStyles?: (AttackStyle | null)[];
  /** はじめるラウンド(1から。開発者メニューの 相手の切りかえ・`?round=`) */
  startRound?: number;
  /** パックを開けたあとの状態を差しかえる(テスト・開発者メニュー用) */
  setup?: (state: BattleState) => BattleState;
  /** ラウンドのはじめに パック選び・開封の画面を出す(false なら パックを そのまま開けて 相手のターンから。テスト用) */
  packIntro?: boolean;
  /** 試合の終わり(全クリア・負け)の帯で 中ボタンを押したとき(リザルトへ。turns は 全ラウンドの合計)。ないときは「もういちど」で やり直す(テスト・開発用) */
  onFinish?: (state: BattleState, turns: number, achievements: BattleAchievements) => void;
  /** 開発者メニューの「演出を見る」:自分のターンから始めて、その演出を すぐ流す(手札は setup で用意しておく) */
  demo?: CardDemoKind | null;
  /** 開発者メニューの「勝ち負けを決める」:カードを出すと その結果になる */
  forced?: ForcedResult;
  /** 開発者メニューの「ゴッドパック」:パック選びで かならず ゴッドパックを出す(はじめのカーソルの位置に)。外装は これ */
  godPack?: GodPackLook | null;
  /** パック選びなしでも はじめに エンカウントを出す(開発者メニューの「演出を見る」。パック選びのあとは いつも出る) */
  encounter?: boolean;
  /** 開発者メニューの「通しの自動プレイ」:画面の状態を見て ボタンを押す(card/autoplay.ts) */
  autoplay?: boolean;
  /** ラウンドごとの ボスの登場のしかた(card/bossIntro.ts。null・ないときは 通常戦の エンカウント) */
  roundBossStyles?: (BossIntroStyle | null)[];
  /** 決着の演出で 勝ち・負けの曲に かえる(card/ceremony.ts の CEREMONY_BGM。App が 曲を かえる) */
  onCeremonyBgm?: (track: CeremonyBgm) => void;
}) {
  const { schedule, clearTimers: clearScheduled } = useTimers();

  // 指南の 待ちを ボタンで 進める(2026年12月15日。依頼者:時間だけで 進むので ボタンでも 進めたい)。
  // 指南の場面は モンモンの セリフを 読むために ふだんより 長く 待つ(CARD_TUTORIAL_*)。その 足した分だけを ● / ▶ で 飛ばせる:
  // ふだんの長さ(minMs。カードが飛ぶ・めくる・合体の 動き)が 終わるまでは 押しても 進まない(動きを 途中で 切らない・連打で 飛ばしすぎない)。
  // 押さなければ これまでどおり 時間で 進む
  const lessonWaitRef = useRef<{ run: () => void; ready: boolean } | null>(null);
  const [lessonSkippable, setLessonSkippable] = useState(false);
  const clearTimers = () => {
    clearScheduled();
    lessonWaitRef.current = null;
    setLessonSkippable(false);
  };
  /** fn を ms 後に。lesson(指南の 待ち)なら minMs を すぎたあと ボタンでも すぐ進める */
  const scheduleLesson = (fn: () => void, ms: number, lesson: boolean, minMs: number) => {
    if (!lesson || minMs >= ms) {
      schedule(fn, ms);
      return;
    }
    let done = false;
    const wait = {
      ready: false,
      run: () => {
        if (done) return;
        done = true;
        if (lessonWaitRef.current === wait) {
          lessonWaitRef.current = null;
          setLessonSkippable(false);
        }
        fn();
      },
    };
    lessonWaitRef.current = wait;
    setLessonSkippable(false);
    schedule(() => {
      if (done || lessonWaitRef.current !== wait) return;
      wait.ready = true;
      setLessonSkippable(true);
    }, minMs);
    // 時間で 進むとき(押さなかったとき)。先に 押して 進んでいたら 何もしない
    schedule(wait.run, ms);
  };
  /** 指南の 待ちを ボタンで 進める(進めたら true) */
  const skipLessonWait = () => {
    const wait = lessonWaitRef.current;
    if (!wait?.ready) return false;
    playSound('select');
    wait.run();
    return true;
  };
  // パックを開ける(setup があれば そのあとの状態を差しかえる)
  const openWith = (base: BattleState, kind: PackKind = 'normal') => {
    const opened = openPack(base, random, kind).state;
    return setup ? setup(opened) : opened;
  };
  const fresh = () => startMatch(config, playerAttack, random, playerHp, startRound);
  const deal = () => openWith(fresh());

  // 画面に見せている状態。じゃんけんの あいだは「出す前」のままにして、ダメージのところで「出したあと」に入れかえる
  const [state, setState] = useState<BattleState>(() => (packIntro ? fresh() : deal()));
  // タイマーから読む いまの状態(エンカウントの終わりで 指南のラウンドかを見る)
  const stateRef = useRef(state);
  stateRef.current = state;
  // 前のラウンドまでの ターン数の合計(リザルトに 全ラウンドの合計を出す)
  const pastTurnsRef = useRef(0);
  // 称号のための 実績(game/titles.ts。バトルの乱数・turnLog とは 別に 数える)
  const achievementsRef = useRef<BattleAchievements>({ ...NO_ACHIEVEMENTS });
  // このラウンドで いちばん 低かった 自分の HP(ピンチから かったか を見る)
  const roundMinHpRef = useRef(Number.POSITIVE_INFINITY);
  // 決着の演出(round-end):完成したか・飛ばしたあとに 残りの合図を 鳴らさない しるし・● を受けはじめる時刻
  const [ceremonyDone, setCeremonyDone] = useState(false);
  const [endByFinisher, setEndByFinisher] = useState(false);
  const ceremonyTokenRef = useRef(0);
  const ceremonyBgmDoneRef = useRef(true);
  const ceremonyReadyAtRef = useRef(0);
  // ラウンドのはじめは エンカウント → パック選び(packIntro)か 相手のターンから(はじめの予約は 下の useEffect)
  const [view, setView] = useState<CardBattleView>(demo ? 'player' : packIntro || encounter ? 'encounter' : 'cpu-turn');
  // ターンの時間の計測(開発者メニューの「データ」。turnLog.ts。進み方は 変えない)。演出を見る は 数えない
  useEffect(() => {
    if (demo) return;
    recordView(view, tutorialStep(stateRef.current) ? 'tutorial' : 'normal');
  }, [view, demo]);
  useEffect(() => () => abandonTurnLog(), []);
  const [encounterStep, setEncounterStep] = useState<EncounterStep>('flash');
  // エンカウントの最中か(飛ばしたあとに 予約の残りで 二重に進まないように)
  const encounteringRef = useRef(false);

  // ---- パック選び・開封(設計書4-1・8章):えらぶ → あける → めくる → バトル スタート ----
  // はじめのカーソル:上の段(3つ。cardbattle.css の .cb-pack-row)の まんなか
  const middlePack = Math.floor((Math.min(3, config.packChoices) - 1) / 2);
  const [packStep, setPackStep] = useState<PackStep>('choose');
  const [packCursor, setPackCursor] = useState(middlePack);
  // 開けた5枚(めくる順 = 手札の並び)と、めくった枚数
  const [packCards, setPackCards] = useState<Card[]>([]);
  const [flipped, setFlipped] = useState(0);
  // ゴッドパック(仮):並んだパックの何番目か(出ないときは null)と、それを開けたか
  const rollGodIndex = (base: BattleState): number | null => {
    // 指南のあるラウンド(1体目)の パックには 出さない(2026年11月19日 依頼者と決めた。中身が 指南の5枚に決まっているので)。
    // 位置は 本番も開発者メニューも ランダム(開発者メニューは 出ることだけ 決める)
    if (roundConfig(base).tutorial) return null;
    if (!godPack && !hit(random, config.godPackRate)) return null;
    return pickIndex(random, config.packChoices);
  };
  const [godPackIndex, setGodPackIndex] = useState<number | null>(() => (packIntro && !demo ? rollGodIndex(state) : null));
  const godPackIndexRef = useRef<number | null>(godPackIndex);
  const [godOpened, setGodOpened] = useState(false);
  const godLook: GodPackLook = godPack ?? 'rainbow';
  // タイマーから読む いまの値(タイマーの中は 予約したときの描画の値になるので)
  const packStepRef = useRef<PackStep>('choose');
  const packCursorRef = useRef(middlePack);
  const packBaseRef = useRef<BattleState | null>(packIntro ? state : null);
  const openedRef = useRef<BattleState | null>(null);
  // 相手のターンの段:考える(手札がゆれる)→ ふせる(裏向きのカードが場へ)
  const [cpuStep, setCpuStep] = useState<'think' | 'place'>('think');
  // 自分のターンに入ったところ(「あなたの ターン!」を少し出す)
  const [turnBanner, setTurnBanner] = useState(false);
  const [freeCursor, setCursor] = useState(() => itemCursor(handItems(state.player.hand)));
  // 決定の1回目で カードが浮いている(2回目で使う。←→で取り消し)
  const [armed, setArmed] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  // いま合体したペアの id(ペアごとに2枚。notice.cards と同じ順。合体の演出で、手札から できたカードへ寄せる)。次の合体まで残す
  const [mergedFrom, setMergedFrom] = useState<[string, string][] | null>(null);
  const [clash, setClash] = useState<Clash | null>(null);
  // じゃん(1)・けん(2)・ぽん(3)
  const [beat, setBeat] = useState(0);
  const [damage, setDamage] = useState<DamageShown | null>(null);
  // 連打勝負:自分の回数・CPU の回数・勝った側
  const [mashAssist, setMashAssist] = useState(0);
  const [mash] = useState(createMashCounter);
  const [cpuMash, setCpuMash] = useState(0);
  // none:同じ数(いたみわけ)
  const [rendanWinner, setRendanWinner] = useState<Side | 'none' | null>(null);
  // MAX まで押して 時間より先に勝った(画面で「MAX!!」を出す)
  const [rendanByMax, setRendanByMax] = useState(false);
  // いまの連打勝負を終わらせる処理(時間切れ・MAX の どちらか先の1回だけ動く。終わったら null)
  const finishRendanRef = useRef<(() => void) | null>(null);
  // ドローで引いたカード(必殺技なら 長めに知らせる)
  const [drawn, setDrawn] = useState<Card | null>(null);
  // ターンのはじめに引いたカード ぜんぶ(手札が少ないと handRefillTo まで 何枚か引く。引いた順)
  const [drawnCards, setDrawnCards] = useState<Card[]>([]);
  // 必殺技の一撃(ダメージを特大で見せる)
  const [finisherHit, setFinisherHit] = useState(false);
  const [finisherDecision, setFinisherDecision] = useState(false);
  const fireFinisherRef = useRef<(() => void) | null>(null);
  const finisherAudioRef = useRef<AbortController | null>(null);
  useEffect(() => () => finisherAudioRef.current?.abort(), []);
  // 敵の登場音はスキップ時に止める
  const encounterAudioRef = useRef<AbortController | null>(null);
  useEffect(() => () => encounterAudioRef.current?.abort(), []);

  const items = useMemo(() => handItems(state.player.hand), [state.player.hand]);
  const pairs = useMemo(() => mergeablePairs(state.player.hand), [state.player.hand]);
  // 指南:いまのターンの手順と、えらばせる位置(手札をえらんでいるときだけ)
  const tutorial = state.phase === 'round_end' ? null : tutorialStep(state);
  const guideIndex = view === 'player' && tutorial
    ? items.findIndex(item => tutorialCardMatches(item.card, tutorial, state.cpu.sealedHand)) : -1;
  const cursor = guideIndex >= 0 ? guideIndex : freeCursor;

  // 手札えらびの 時間制限(config.handTimeLimitMs):数えるのは player のあいだだけ。合体・スキルの notice のあいだは止めて、もどったら つづきから。
  // 指南のターン・演出を見る(demo)では なし。useTimers に 取り消しが無いので、世代(token)がちがう予約は 何もしない
  const handLimitMs = demo || tutorial ? 0 : config.handTimeLimitMs;
  // このターンで 使った ms(player から出るたびに足す)と、player に入った時刻
  const handElapsedRef = useRef(0);
  const handStartedRef = useRef(0);
  const handTokenRef = useRef(0);
  // バーに渡す 使った ms(player に入ったとき・出たときに入れる)と、手札えらびの ターンの途中か(カードを出すまで)
  const [handElapsed, setHandElapsed] = useState(0);
  const [handOpen, setHandOpen] = useState(false);

  // 手札が変わったあと:カーソルを id のカードに(なければ じゃんけんカードの先頭に)
  const placeCursor = (next: BattleState, cardId?: string) => {
    const nextItems = handItems(next.player.hand);
    const index = cardId ? nextItems.findIndex((item) => item.kind === 'card' && item.card.id === cardId) : -1;
    setCursor(index >= 0 ? index : itemCursor(nextItems));
  };

  // 相手のターン:考える(「カードを えらんでいる…」)→ ふせる(裏向きのカードが場へ飛んで置かれる)→ 自分のターンへ
  const startCpuTurn = (base: BattleState) => {
    const lesson = tutorialStep(base);
    // 2ターン目は同じ説明を出したまま、相手の思考だけ通常の長さに戻す。
    const thinkMs = lesson && base.turn === 1 ? CARD_TUTORIAL_THINK_MS : CARD_CPU_THINK_MS;
    const placeMs = lesson && base.turn < TUTORIAL_TURNS ? CARD_TUTORIAL_PLACE_MS : CARD_CPU_PLACE_MS;
    setView('cpu-turn');
    setCpuStep('think');
    // 指南の あいだは 考える・ふせる の それぞれで ボタンでも 進める(scheduleLesson)
    scheduleLesson(() => {
      setCpuStep('place');
      playSound('cpu-put');
      scheduleLesson(() => placeDone(), placeMs, Boolean(lesson), CARD_CPU_PLACE_MS);
    }, thinkMs, Boolean(lesson), CARD_CPU_THINK_MS);
    const placeDone = () => {
      const toPlayer = () => {
        // 手札えらびの 時間制限は ここから 0 で数えはじめる
        handElapsedRef.current = 0;
        setHandElapsed(0);
        setHandOpen(true);
        setView('player');
        playSound('reveal');
        setTurnBanner(true);
        schedule(() => setTurnBanner(false), CARD_PLAYER_TURN_BANNER_MS);
      };
      // ペアがあれば 先に 自動で合体(れんさ こみ)→ はじめて手札にある スキルの説明 → 自分のターン
      mergeThen(base, (merged) => {
        // 指南のあと:はじめて手札にある スキルの説明(1回に1つ。種類ごとに 1回だけ。ボス戦でも)
        const skillTip = tutorialStep(merged) ? null : nextSkillTip(merged.player.hand, seenTipsRef.current);
        if (skillTip) pauseForTip(skillTip, toPlayer);
        else toPlayer();
      });
    };
  };

  const toPackStep = (step: PackStep) => {
    packStepRef.current = step;
    setPackStep(step);
  };

  // ラウンドのはじめ(base は phase 'pack' の状態):エンカウントで 相手と出会ってから パック選びへ
  // (2026年12月9日 依頼者と決めた。それまでは パックを開けたあとに エンカウント)
  const beginPack = (base: BattleState) => {
    packBaseRef.current = base;
    openedRef.current = null;
    packCursorRef.current = middlePack;
    setState(base);
    setPackCursor(middlePack);
    setPackCards([]);
    setFlipped(0);
    const god = rollGodIndex(base);
    godPackIndexRef.current = god;
    setGodPackIndex(god);
    setGodOpened(false);
    toPackStep('choose');
    beginEncounter(base.round);
  };

  // パック選びを見せる(エンカウントのあと)。packAutoOpenMs で 今えらんでいるパックが自動で開く
  const showPack = () => {
    setView('pack');
    toPackStep('choose');
    schedule(() => openChosenPack(), config.packAutoOpenMs);
  };

  // えらんだパックを開ける:中身は ここで抽選(3つの中身に違いはない)→ 袋が破れる → 5枚を 左から1枚ずつ めくる → 待つ
  const openChosenPack = () => {
    const base = packBaseRef.current;
    if (packStepRef.current !== 'choose' || !base) return;
    const god = packCursorRef.current === godPackIndexRef.current;
    const opened = openWith(base, god ? 'god' : 'normal');
    openedRef.current = opened;
    const cards = opened.player.hand;
    setPackCards(cards);
    setGodOpened(god);
    toPackStep('opening');
    playSound('select');
    // 2回 引っぱって じりっと さける(PackOpening.tsx の 引っぱりと 同じ時刻)→ ビリッ!
    CARD_PACK_TUG_MS.forEach((at, step) => schedule(() => playSound('pack-rip', { step }), at));
    // 破れる瞬間に録音の強い部分を合わせる。
    schedule(() => playSound('pack-split'), CARD_PACK_TEAR_MS - 90);
    schedule(() => {
      playSound('pack-tear');
      // ゴッドパックは 破れたところで 登場の音を重ねる
      if (god) playSound('summon');
    }, CARD_PACK_TEAR_MS);
    schedule(() => {
      toPackStep('reveal');
      cards.forEach((card, index) => {
        schedule(() => {
          setFlipped(index + 1);
          // めくるたびに 音程が上がる(レアは キラッと高く。★3 は キラキラの和音も重ねる)
          playSound('card-flip', { step: index, rare: isRareCard(card) });
          if (isStar3(card)) playSound('rare-draw');
        }, packFlipAt(cards, index));
      });
      schedule(() => {
        toPackStep('ready');
        schedule(() => startBattle(), CARD_PACK_READY_AUTO_MS);
      }, packFlipAt(cards, cards.length));
    }, CARD_PACK_OPEN_MS);
  };

  // バトル スタート:開けた5枚が手札になり、相手のターンから
  const startBattle = () => {
    const opened = openedRef.current;
    if (packStepRef.current !== 'ready' || !opened) return;
    clearTimers();
    openedRef.current = null;
    packBaseRef.current = null;
    setState(opened);
    placeCursor(opened);
    enterFirstTurn(opened);
  };

  // エンカウント:白く2回光る → 斜めの帯で 画面が割れる → 相手が あらわれる → 自分が出る → VS → 相手のターン。
  // 段を進めるのは ここ(タイマー)。動きは EncounterIntro.tsx の GSAP(見た目だけ)。
  // ボスのラウンドは BossEncounter.tsx(警告 → ボスごとの登場 → 名前 → VS。段の時刻は card/bossIntro.ts。2026年12月13日)
  const beginEncounter = (round: number) => {
    encounteringRef.current = true;
    setView('encounter');
    setEncounterStep('flash');
    const bossStyle = roundBossStyles?.[round - 1] ?? null;
    encounterAudioRef.current?.abort();
    const encounterAudio = new AbortController();
    encounterAudioRef.current = encounterAudio;
    if (bossStyle) {
      // flash の段 = 警告(wipe の段は ない)。警報(boss-alarm。2026年12月14日)は 約2秒で 消える。
      // 着地(land)に 衝撃音(boss-impact。同じ日。いちばん大きい所が 頭から 約0.5秒 なので BOSS_IMPACT_LEAD_MS 先に 鳴らす)。
      // 飛ばしたら 止める(endEncounter)。ほかの音は まだ 通常戦と同じもの
      // ロウガライド(wolf。2026年12月16日):警報を 1.7秒で 消しきり、影が 頭を上げる 時刻に 遠吠え(boss-howl)
      const intro = bossIntroTimes(bossStyle);
      const times = intro.ms;
      // ビーグライド(bee。2026年12月16日):警報を 1.7秒で 消しきり、ジェット(boss-jet)を 1回 → ピタッと 止まって 羽音(boss-buzz)
      playSound(usesShortAlarm(bossStyle) ? 'boss-alarm-short' : 'boss-alarm', { signal: encounterAudio.signal });
      if (bossStyle === 'wolf') schedule(() => playSound('boss-howl', { signal: encounterAudio.signal }), Math.round(intro.at(WOLF_HOWL_AT) * 1000));
      if (bossStyle === 'bee') {
        schedule(() => playSound('boss-jet', { signal: encounterAudio.signal }), Math.round(intro.at(BEE_JET_AT) * 1000));
        schedule(() => playSound('boss-buzz', { signal: encounterAudio.signal }), Math.round(intro.at(BEE_HOVER_AT) * 1000));
      }
      // ブロロオン(lion。2026年12月16日):エンジンが かかる → 空ぶかし → 咆哮 → 急発進(通過)→ ドリフト(急ブレーキ)
      if (bossStyle === 'lion') {
        const lionSounds: [GameSound, number][] = [
          ['boss-engine', LION_ENGINE_AT], ['boss-rev', LION_REV_SOUND_AT], ['boss-roar', LION_ROAR_AT],
          ['boss-pass', LION_LAUNCH_AT], ['boss-brake', LION_DRIFT_AT],
        ];
        lionSounds.forEach(([sound, t]) => schedule(() => playSound(sound, { signal: encounterAudio.signal }), Math.round(intro.at(t) * 1000)));
      }
      schedule(() => playSound('boss-impact', { signal: encounterAudio.signal }), Math.max(0, times.land - BOSS_IMPACT_LEAD_MS));
      schedule(() => setEncounterStep('cpu'), times.land);
      schedule(() => {
        setEncounterStep('player');
        playSound('select');
      }, times.player);
      schedule(() => {
        setEncounterStep('vs');
        playSound('impact-big');
      }, times.vs);
      schedule(() => setEncounterStep('out'), times.out);
      schedule(() => endEncounter(), times.end);
      return;
    }
    playSound('start');
    schedule(() => setEncounterStep('wipe'), CARD_ENCOUNTER_WIPE_MS);
    if (round === 1) {
      const options = { signal: encounterAudio.signal };
      schedule(() => setEncounterStep('cpu'), CARD_ENCOUNTER_CPU_MS);
      // EncounterIntro の落下後半で風が強まり、380msで着地。名前の音は強拍の90ms前から。
      schedule(() => playSound('enemy-drop', options), CARD_ENCOUNTER_CPU_MS + 150);
      schedule(() => playSound('enemy-land', options), CARD_ENCOUNTER_CPU_MS + 380);
      schedule(() => playSound('enemy-name', options), CARD_ENCOUNTER_CPU_MS + 950 - 90);
    } else {
      schedule(() => {
        setEncounterStep('cpu');
        playSound('summon');
      }, CARD_ENCOUNTER_CPU_MS);
    }
    schedule(() => {
      setEncounterStep('player');
      playSound('select');
    }, CARD_ENCOUNTER_PLAYER_MS);
    schedule(() => {
      setEncounterStep('vs');
      playSound('impact-big');
    }, CARD_ENCOUNTER_VS_MS);
    schedule(() => setEncounterStep('out'), CARD_ENCOUNTER_OUT_MS);
    schedule(() => endEncounter(), CARD_ENCOUNTER_MS);
  };

  // エンカウントを終えて パック選びへ(パックなしなら 最初の相手のターンへ)。どのボタンでも 飛ばせる
  const endEncounter = () => {
    if (!encounteringRef.current) return;
    encounteringRef.current = false;
    encounterAudioRef.current?.abort();
    encounterAudioRef.current = null;
    clearTimers();
    if (packBaseRef.current && !openedRef.current) {
      showPack();
      return;
    }
    enterFirstTurn(stateRef.current);
  };

  // ラウンドの 最初の相手のターンへ(エンカウント・パック選びのあと)
  const enterFirstTurn = (base: BattleState) => {
    // 本番の道(エンカウント → 指南のラウンドの ターン1)だけ、その時の説明(TUTORIAL_TIPS)を出す。
    // ルール・カードの種類・画面の見方は バトルの前の あそびかた(screens/HowToScreen.tsx)で 説明ずみ
    if (tutorialStep(base) && base.turn === 1) tipsOnRef.current = true;
    startCpuTurn(base);
  };

  // その時の説明(game/tutorial.ts の TUTORIAL_TIPS):スキルが はじめて手札に来たときに 試合を止めて 1回だけ 見せる。
  // (⚔・HP・山札・合体の説明は 2026年12月12日に やめ、指南の モンモンの セリフで 止めずに 流す)
  // ● で つづき(next)へ。押すまで 待つ(自動送りは 2026年12月11日に なくした)。出さないときは すぐ next
  const [tipId, setTipId] = useState<TutorialTipId | null>(null);
  const tipsOnRef = useRef(false);
  const seenTipsRef = useRef<Set<TutorialTipId>>(new Set());
  const tipNextRef = useRef<(() => void) | null>(null);
  const pauseForTip = (id: TutorialTipId, next: () => void) => {
    if (!tipsOnRef.current || seenTipsRef.current.has(id)) {
      next();
      return;
    }
    seenTipsRef.current.add(id);
    tipNextRef.current = next;
    setTipId(id);
    setView('tutorial-tip');
    playSound('select');
  };
  const resumeTip = () => {
    const next = tipNextRef.current;
    if (!next) return;
    tipNextRef.current = null;
    clearTimers();
    setTipId(null);
    next();
  };

  // はじめ:エンカウント(→ packIntro なら パック選び)か 相手のターンから(StrictMode で2回呼ばれても、片づけで予約は消える)
  // 演出を見る(demo)ときは 自分のターンから、少し置いて その演出を流す
  useEffect(() => {
    if (demo) schedule(() => runDemo(demo), CARD_DEV_DEMO_LEAD_MS);
    else if (packIntro || encounter) beginEncounter(state.round);
    else startCpuTurn(stateRef.current);
  }, []);

  // 相手のスキル(回復)を1つずつ見せてから、相手のターンへ
  const showCpuNotices = (base: BattleState, list: Notice[]) => {
    const [first, ...rest] = list;
    if (!first) {
      setNotice(null);
      startCpuTurn(base);
      return;
    }
    setNotice(first);
    setView('notice');
    playSound(first.type === 'cpu-heal' ? 'heal' : 'start');
    schedule(() => showCpuNotices(base, rest), noticeMs(first));
  };

  // 攻撃する側の タイプ(相手は ラウンドごとに かわる)
  const attributeOf = (side: Side, round: number) =>
    side === 'cpu' ? opponentAttributes?.[round - 1] ?? attributes.cpu : attributes.player;
  // 攻撃する側の 攻撃の型(相手は ラウンドごとに かわる)
  const attackStyleFor = (side: Side, round: number) =>
    side === 'cpu' ? (opponentAttackStyles?.[round - 1] ?? attackStyles.cpu) : attackStyles.player;

  // 勝負がついたあと:攻撃(勝った側が前へ出て 飛び道具)→ 命中(showImpact)。
  // いたみわけ(連打が同じ数。damage が2つ)は 2回に分けて見せる:自分の一撃(自分の HP は まだ減っていない state)→ 相手の一撃。
  // before は 連打勝負の前の state(自分の HP を もどすのに使う)
  const strike = (after: BattleState, events: BattleEvent[], before?: BattleState) => {
    // 連打のあとは イベントに じゃんけんが ないので、命中の強さ(★)は 連打の前の 両方のカードから取る
    const cards = before?.pending ? { player: before.pending.playerCard, cpu: before.pending.cpuCard } : undefined;
    const hits = events.filter((event) => event.type === 'damage');
    if (hits.length > 1 && before) {
      const second = hits[1];
      const middle: BattleState = { ...after, phase: 'turn_end', player: { ...after.player, hp: before.player.hp } };
      strikeOne(middle, events.filter((event) => event !== second), cards, () => strikeOne(after, [second], cards));
      return;
    }
    strikeOne(after, events, cards);
  };

  // 1回の 攻撃 → 命中。then があれば 命中のあと ドローへ進まず then を呼ぶ(いたみわけの 2回目へ)
  // cards:じゃんけんの イベントが ないとき(連打のあと)の 両方のカード
  const strikeOne = (after: BattleState, events: BattleEvent[], cards?: Record<Side, JankenCard>, then?: () => void) => {
    const hit = events.find((event) => event.type === 'damage');
    const finisher = events.some((event) => event.type === 'finisher');
    const janken = events.find((event) => event.type === 'janken');
    let shown: DamageShown | null = null;
    if (hit && hit.type === 'damage') {
      const winner: Side = hit.target === 'cpu' ? 'player' : 'cpu';
      const card = janken && janken.type === 'janken' ? (winner === 'player' ? janken.playerCard : janken.cpuCard) : cards?.[winner] ?? null;
      const theme = getAttributeTheme(attributeOf(winner, after.round));
      const finisherTheme = finisher && winner === 'player' && finisherReady(theme) ? theme : undefined;
      const style = finisherTheme ? null : attackStyleFor(winner, after.round);
      shown = {
        target: hit.target,
        amount: hit.amount,
        power: finisher ? 3 : card?.star ?? 1,
        finisher,
        finisherTheme,
        final: after.phase === 'round_end',
        style,
        art: impactArt(style, theme),
      };
    }
    setDamage(shown);
    setFinisherHit(finisher);
    if (!shown) {
      showImpact(after, null);
      return;
    }
    const target = shown.target;
    const attack = () => {
      setView('attack');
      const attacker: Side = target === 'cpu' ? 'player' : 'cpu';
      const attribute = attributeOf(attacker, after.round);
      playSound('attack', { attribute, ...(finisher && { signal: finisherAudioRef.current?.signal }) });
      const style = shown.style ?? null;
      const duration = attackDurationMs(style, finisher, shown.power, shown.finisherTheme);
      if (!finisher && style) {
        for (const before of leadHits(style, shown.power)) {
          schedule(() => playSound('combo-tap', { attribute }), duration - before);
        }
      }
      // 攻撃の段の長さ = 命中まで(型ごと。必殺技は どの型でも同じ)
      schedule(() => showImpact(after, shown, then), duration);
    };
    attack();
  };

  // 命中:HP が減る → ラウンドが終わりなら round-end、続くなら 次のターン(お互い1枚引く)
  const showImpact = (after: BattleState, shown: DamageShown | null, then?: () => void) => {
    const finisher = shown?.finisher ?? false;
    const damageMs = CARD_DAMAGE_MS + (shown?.finisherTheme && shown.final ? ELEMENT_FINISHER_END_HOLD_MS : 0);
    setState(after);
    roundMinHpRef.current = Math.min(roundMinHpRef.current, after.player.hp);
    setView('damage');
    // とどめ(相手の HP が 0)と 必殺技は 重い命中の音
    // 必殺技は、命中の音を重ねる
    if (finisher) {
      const options = { signal: finisherAudioRef.current?.signal };
      playSound('impact-big', options);
      playSound('hp-loss', options);
      schedule(() => playSound('impact-big', options), SPECIAL_SECOND_IMPACT_MS);
      schedule(() => setFinisherDecision(true), SPECIAL_DECISION_MS);
    } else {
      playSound(after.cpu.hp <= 0 ? 'impact-big' : 'impact');
      playSound('hp-loss');
    }

    const hold = finisher || after.phase === 'round_end' ? 0 : tutorialHold(after);
    scheduleLesson(() => {
      if (then) {
        // いたみわけの 1回目のあと:見せ場(clash)は 残したまま 2回目の攻撃へ
        setDamage(null);
        then();
        return;
      }
      setDamage(null);
      setClash(null);
      setFinisherHit(false);
      setFinisherDecision(false);
      if (finisher) {
        finisherAudioRef.current?.abort();
        finisherAudioRef.current = null;
      }
      if (after.phase === 'round_end') {
        beginCeremony(after, finisher);
        return;
      }
      // 次のターン:お互い 引く(手札が すくなければ 補充)
      const step = beginNextTurn(after, random);
      const next = step.state;
      const cards = step.events.flatMap((event) => (event.type === 'draw' ? [event.card] : []));
      // 説明パネルに出す1枚:必殺技が来たら それ、★3 が来たら それ、なければ 1枚目
      const card = shownDrawCard(cards);
      setState(next);
      placeCursor(next);
      setDrawn(card);
      setDrawnCards(cards);
      setView('draw');
      // 必殺技のカードは 金色に光って来る(専用の音)
      playSound(card?.kind === 'finisher' ? 'star-showdown' : 'select');
      playRareDraws(cards, 0, CARD_SKILL_DRAW_STAGGER_S * 1000);
      const notices = cpuNotices(step.events);
      const lesson = tutorialStep(next);
      const drawExtra = lesson?.seal ? CARD_TUTORIAL_SEAL_DRAW_EXTRA_MS : lesson?.merge ? CARD_TUTORIAL_HOLD_MS : 0;
      scheduleLesson(() => {
        setDrawn(null);
        setDrawnCards([]);
        showCpuNotices(next, notices);
      }, drawDuration(cards) + drawExtra, drawExtra > 0, drawDuration(cards));
    }, damageMs + hold, hold > 0, damageMs);
  };

  // 連打勝負(同じ手・同じ★):時間が来たら回数をくらべる。MAX まで押したら 時間を待たずに その場で勝ち
  const startRendan = (pending: BattleState) => {
    const cpuPresses = pickCpuMash(random);
    mash.set(0);
    setMashAssist(0);
    setCpuMash(cpuPresses);
    setRendanWinner(null);
    setRendanByMax(false);
    setView('rendan');
    playSound('tie');

    // 時間切れの予約と MAX の どちらが先でも 1回だけ動く(あとから来たほうは 何もしない)
    const finish = (byMax: boolean) => {
      if (finishRendanRef.current === null) return;
      finishRendanRef.current = null;
      const step = resolveRendan(pending, mash.read(), cpuPresses);
      const result = step.events.find((event) => event.type === 'rendan');
      const winner: Side | 'none' = result && result.type === 'rendan' ? result.winner : 'player';
      const assist = result?.assist ?? 0;
      setMashAssist(assist);
      // 助けが入るときは、モンモンが押し切るまで勝利表示と音を待つ。
      setRendanWinner(assist ? null : winner);
      setRendanByMax(byMax);
      if (mash.read() >= MASH_MAX) achievementsRef.current.maxedMash += 1;
      setView('rendan-result');
      // いたみわけ(none)は 負けの音を使わない
      if (assist) {
        playSound('start');
        schedule(() => {
          setRendanWinner(winner);
          playSound('victory');
        }, CARD_TUTORIAL_PUSH_MS);
      } else playSound(byMax ? 'impact-big' : winner === 'player' ? 'victory' : 'reveal');
      if (byMax) schedule(() => playSound('victory'), 250);
      // いたみわけは ワンテンポ長く 結果を見せてから 撃ち合いへ
      const resultMs = assist ? CARD_TUTORIAL_ASSIST_MS : winner === 'none' ? MASH_TIE_RESULT_MS : MASH_RESULT_MS;
      schedule(() => strike(step.state, step.events, pending), resultMs);
    };
    finishRendanRef.current = () => finish(true);
    schedule(() => finish(false), MASH_DUEL_MS);
  };

  // カードを出す:じゃん・けん・ぽん → めくる →(連打勝負)→ ダメージ
  const play = (card: Card) => {
    if (finisherAudioRef.current) return;
    // 開発者メニューで勝ち負けを決めているときは、相手の ふせたカードを その結果になる手に差しかえてから出す
    const base = card.kind === 'janken' ? forceCpuCard(state, card, forced) : state;
    const step = playCard(base, card.id);
    const janken = step.events.find((event) => event.type === 'janken');
    setArmed(false);
    setHandOpen(false);
    if (!janken || janken.type !== 'janken') {
      // 必殺技:判定結果は命中まで画面に反映しない。決定と時間切れは同じ発動処理を使う。
      setView('finisher');
      const audio = new AbortController();
      finisherAudioRef.current = audio;
      const options = { signal: audio.signal };
      playSound('select', options);
      // モンスターと技名が出る(SpecialCutin の --card-ms)。ため(--charge-ms)の音は 鳴らさない
      // (2026年12月15日:この音の 余韻に ため の音(オーラ2)が 重なって 聞こえた)
      schedule(() => playSound('finisher-reveal', options), SPECIAL_CARD_MS);
      schedule(() => {
        setView('finisher-ready');
        fireFinisherRef.current = () => {
          fireFinisherRef.current = null;
          strike(step.state, step.events);
        };
      }, SPECIAL_READY_MS);
      schedule(() => fireFinisherRef.current?.(), SPECIAL_READY_MS + SPECIAL_INPUT_MS);
      return;
    }
    setClash({ playerCard: janken.playerCard, cpuCard: janken.cpuCard, winner: janken.winner, by: janken.by });
    setTurnBanner(false);
    // 置く:出したカードが 裏向きで 手札から場へ飛んで置かれる(useCardFx)。そのあと 見せ場
    setView('place');
    playSound('select');
    // 見せ場:大きなカード2枚が すべりこむ(beat 0)→ じゃん・けん・ぽん(1〜3)→ めくる
    schedule(() => {
      setView('janken');
      setBeat(0);
    }, CARD_PLAYER_PLACE_MS);
    // 拍の時刻は 録音の声に合わせる(timings.ts)。4 = めくる
    const jankenStart = CARD_PLAYER_PLACE_MS + CARD_CLASH_IN_MS;
    const beatAt = (beat: number) => jankenStart + (beat >= 4 ? CARD_JANKEN_TOTAL_MS : CARD_JANKEN_BEATS_MS[beat - 1]);
    // 声は 頭の無音の分だけ 先に鳴らしはじめる(読めていないときは 鳴らず、拍ごとの合成音になる)
    schedule(() => playSound('janken-voice'), jankenStart - JANKEN_VOICE_LEAD_MS);
    schedule(() => {
      setBeat(1);
      playSound('janken-jan');
    }, beatAt(1));
    schedule(() => {
      setBeat(2);
      playSound('janken-ken');
    }, beatAt(2));
    schedule(() => {
      setBeat(3);
      playSound('janken-pon');
    }, beatAt(3));
    schedule(() => {
      setView('reveal');
      playSound('reveal');
      const lesson = tutorialStep(step.state);
      const revealExtra = !lesson || lesson.seal ? 0
        : step.state.phase === 'rendan' ? CARD_TUTORIAL_MASH_MS : CARD_TUTORIAL_REVEAL_EXTRA_MS;
      scheduleLesson(() => {
        if (step.state.phase === 'rendan') startRendan(step.state);
        else strike(step.state, step.events);
      }, CARD_REVEAL_MS + revealExtra, revealExtra > 0, CARD_REVEAL_MS);
    }, beatAt(4));
  };

  // 合成・スキルの結果を少し見せて、手札えらびにもどる(focusId のカードにカーソルを置く)
  // 回復は 粒・✚・「+○○」・HP の数え上がりを見せるので 長め(CARD_HEAL_MS)
  // after:見せ終わったときの続き(ないときは 手札えらびへ)
  // ★3 を引いたら、そのカードが せり上がって はじける時刻に キラキラの音(CardBattle.tsx の drawFromDeck と同じ 時間差)
  const playRareDraws = (cards: Card[], startMs: number, staggerMs: number) => {
    cards.forEach((card, index) => {
      if (isStar3(card)) schedule(() => playSound('rare-draw'), Math.round(startMs + index * staggerMs) + CARD_RARE_DRAW_PEAK_MS);
    });
  };

  const showNotice = (next: BattleState, shown: Notice, focusId?: string, after?: () => void) => {
    setState(next);
    setArmed(false);
    setNotice(shown);
    const lesson = tutorialStep(next);
    let duration = noticeMs(shown);
    if (lesson && shown.type === 'merge') duration = CARD_TUTORIAL_MERGE_MS;
    if (lesson?.seal && shown.type === 'seal') {
      duration = CARD_TUTORIAL_SEAL_MS;
      seenTipsRef.current.add('skill-seal');
    }
    placeCursor(next, focusId);
    setView('notice');
    // 指南の 合体・ふうじての 説明は、ふだんの長さ(noticeMs)の 動きが 終わったら ボタンでも 進める
    scheduleLesson(() => {
      setNotice(null);
      if (after) after();
      else setView('player');
    }, duration, Boolean(lesson), noticeMs(shown));
  };

  // 自動の合体(2026年12月12日):ペアがあれば ぜんぶ同時に合体して notice で見せ、
  // できたカードで また ペアができたら(★1×2 + ★2 → ★2×2 など)、見せ終わってから 次の段も 続けて合体する。
  // ペアが なくなったら then(合体した あとの state)。はじめから ペアが なければ すぐ then
  const mergeThen = (from: BattleState, then: (merged: BattleState) => void) => {
    if (from.phase !== 'player' || mergeablePairs(from.player.hand).length === 0) {
      then(from);
      return;
    }
    const step = mergeAllPairs(from);
    const events = step.events.flatMap((item) => (item.type === 'merge' ? [item] : []));
    // 合体で ★3 を作った(パック・ドローで来た ★3 は 数えない)。演出を見る は 数えない
    if (!demo) achievementsRef.current.mergedStar3 += events.filter((event) => event.card.kind === 'janken' && event.card.star === 3).length;
    playSound('merge');
    // 合体の演出(ペアの2枚が できたカードへ寄って重なる)が どの2枚かを知るため
    setMergedFrom(events.map((event) => event.from.map((card) => card.id) as [string, string]));
    const cards = events.map((event) => event.card);
    showNotice(step.state, { type: 'merge', cards }, cards[0].id, () => mergeThen(step.state, then));
  };
  // 自分のターンの途中(スキル・開発者メニューで 手札が変わった)の 合体:終わったら 手札えらびへ もどる
  const mergeThenPlayer = (from: BattleState) => mergeThen(from, () => setView('player'));

  // スキルを使う(回復:HP が満タンに / 封じ手:相手の手を1つ封じ、相手は出し直す /
  // ドロー:山札から 何枚か引く / リセット:手札を全部すてて 引きなおす)
  // rng:演出を見る の ★3 を ひく だけ 決まった乱数(cardDev.ts の STAR3_RANDOM)
  const castSkill = (card: Card, rng: RandomSource = random) => {
    const step = useSkill(state, card.id, rng);
    const event = step.events[0];
    if (event?.type === 'heal') {
      playSound('heal');
      showNotice(step.state, { type: 'heal', amount: event.amount });
    } else if (event?.type === 'seal') {
      playSound('seal');
      showNotice(step.state, { type: 'seal', hand: event.hand });
    } else if (event?.type === 'skill-draw') {
      playSound('shuffle');
      playRareDraws(event.cards, 0, CARD_SKILL_DRAW_STAGGER_S * 1000);
      // カーソルは 引いた じゃんけんカードの1枚目に(スキルは このターン もう使えないので。なければ いつもの位置)。
      // 引いたカードで ペアが できたら 合体してから もどる
      showNotice(step.state, { type: 'skill-draw', cards: event.cards }, event.cards.find(isJanken)?.id, () => mergeThenPlayer(step.state));
    } else if (event?.type === 'reset') {
      playSound('shuffle');
      playRareDraws(event.cards, CARD_RESET_DISCARD_S * 1000, CARD_RESET_STAGGER_S * 1000);
      showNotice(step.state, { type: 'reset', discarded: event.discarded, cards: event.cards }, undefined, () => mergeThenPlayer(step.state));
    }
  };

  /** ラウンドの終わりの行き先(次のラウンド・全クリア・負け。ラウンドの途中は null) */
  const destination: RoundDestination | null = state.roundResult ? roundDestination(state, state.roundResult) : null;

  /** ラウンドの終わりの帯の ボタン:次のラウンドへ / リザルトへ(onFinish がなければ やり直す) */
  const finish = () => {
    if (destination === 'next-round') nextRound();
    else if (onFinish) onFinish(state, pastTurnsRef.current + state.turn, { ...achievementsRef.current });
    else restart();
  };

  // 決着の演出(⑪。card/ceremony.ts の表で 音・曲・完成を 予約する。見た目は RoundEndCeremony.tsx)
  const beginCeremony = (after: BattleState, finisher: boolean) => {
    const result = after.roundResult === 'win' ? 'win' : 'lose';
    const kind = ceremonyKind(result, roundDestination(after, result));
    if (result === 'win' && isPinch(roundMinHpRef.current, after.player.maxHp)) achievementsRef.current.comebackWin = true;
    ceremonyTokenRef.current += 1;
    const token = ceremonyTokenRef.current;
    ceremonyBgmDoneRef.current = CEREMONY_BGM[kind] === null;
    ceremonyReadyAtRef.current = Number.POSITIVE_INFINITY;
    setCeremonyDone(false);
    setEndByFinisher(finisher);
    setView('round-end');
    for (const cue of CEREMONY_SOUNDS[kind]) {
      if (cue.at <= 0) playSound(cue.sound);
      else schedule(() => {
        if (ceremonyTokenRef.current === token) playSound(cue.sound);
      }, cue.at);
    }
    const bgm = CEREMONY_BGM[kind];
    if (bgm) schedule(() => {
      if (ceremonyTokenRef.current === token) applyCeremonyBgm(kind);
    }, bgm.at);
    schedule(() => {
      if (ceremonyTokenRef.current === token) completeCeremony(kind);
    }, CEREMONY_MS[kind]);
  };
  const applyCeremonyBgm = (kind: CeremonyKind) => {
    const bgm = CEREMONY_BGM[kind];
    if (ceremonyBgmDoneRef.current || !bgm) return;
    ceremonyBgmDoneRef.current = true;
    onCeremonyBgm?.(bgm.track);
  };
  // 完成の形にする(時間が来た・● で飛ばした)。そのあと CEREMONY_LOCK_MS は ● を受けない
  const completeCeremony = (kind: CeremonyKind) => {
    ceremonyTokenRef.current += 1;
    applyCeremonyBgm(kind);
    ceremonyReadyAtRef.current = Date.now() + CEREMONY_LOCK_MS;
    setCeremonyDone(true);
  };
  const currentCeremony = (): CeremonyKind | null =>
    state.roundResult ? ceremonyKind(state.roundResult === 'win' ? 'win' : 'lose', destination) : null;
  /** 決着の帯で ●(ボタン・クリック):演出の途中なら 完成へ飛ぶ、完成して 少したったら 次へ */
  const pressRoundEnd = () => {
    const kind = currentCeremony();
    if (!kind) return;
    if (!ceremonyDone) {
      completeCeremony(kind);
      return;
    }
    if (Date.now() < ceremonyReadyAtRef.current) return;
    finish();
  };

  // ラウンドが かわるときに 見せていたものを 消す
  const clearShown = () => {
    fireFinisherRef.current = null;
    finisherAudioRef.current?.abort();
    finisherAudioRef.current = null;
    setArmed(false);
    setNotice(null);
    setClash(null);
    setDamage(null);
    setDrawn(null);
    setDrawnCards([]);
    setFinisherHit(false);
    setFinisherDecision(false);
    setBeat(0);
    setTurnBanner(false);
    setMergedFrom(null);
    setHandOpen(false);
  };

  /** 次のラウンド(ボス)へ:HP は全回復・手札は すてて、パック選びから(パック選びなしなら すぐ 相手のターン) */
  const nextRound = () => {
    clearTimers();
    pastTurnsRef.current += state.turn;
    roundMinHpRef.current = Number.POSITIVE_INFINITY;
    ceremonyTokenRef.current += 1;
    setCeremonyDone(false);
    const base = startNextRound(state, random);
    clearShown();
    if (packIntro) {
      playSound('toggle');
      beginPack(base);
      return;
    }
    const opened = openWith(base);
    setState(opened);
    placeCursor(opened);
    if (encounter) {
      beginEncounter(opened.round);
      return;
    }
    playSound('start');
    startCpuTurn(opened);
  };

  /** はじめから(パックを開けたところから)やり直す */
  const restart = () => {
    clearTimers();
    pastTurnsRef.current = 0;
    achievementsRef.current = { ...NO_ACHIEVEMENTS };
    roundMinHpRef.current = Number.POSITIVE_INFINITY;
    ceremonyTokenRef.current += 1;
    setCeremonyDone(false);
    const started = packIntro ? fresh() : deal();
    setState(started);
    if (!packIntro) placeCursor(started);
    clearShown();
    if (packIntro) {
      playSound('toggle');
      beginPack(started);
      return;
    }
    if (encounter) {
      beginEncounter(started.round);
      return;
    }
    playSound('start');
    startCpuTurn(started);
  };

  // パック選び:←→ で えらぶ(端で止まる)、決定1回で 開ける。めくり終わったら 決定で バトル スタート
  const pressPack = (button: PadButton) => {
    if (packStepRef.current === 'choose') {
      if (button === 'center') {
        openChosenPack();
        return;
      }
      const next = Math.min(config.packChoices - 1, Math.max(0, packCursorRef.current + (button === 'left' ? -1 : 1)));
      if (next === packCursorRef.current) return;
      packCursorRef.current = next;
      setPackCursor(next);
      playSound('select');
      return;
    }
    if (packStepRef.current === 'ready' && button === 'center') startBattle();
  };

  /** 会場の3つのボタン */
  const press = (button: PadButton) => {
    if (view === 'finisher-ready') {
      if (button === 'center') fireFinisherRef.current?.();
      return;
    }
    if (view === 'rendan') {
      // 連打勝負は どのボタンでも1回。押すたびに 音程が上がる。MAX に届いたら その場で終わる
      if (!finishRendanRef.current || mash.read() >= MASH_MAX) return;
      const count = mash.read() + 1;
      mash.set(count);
      if (count >= MASH_MAX) finishRendanRef.current();
      else playSound('mash', { step: count });
      return;
    }
    if (view === 'round-end') {
      if (button === 'center') pressRoundEnd();
      return;
    }
    if (view === 'pack') {
      pressPack(button);
      return;
    }
    if (view === 'encounter') {
      // エンカウントは どのボタンでも 飛ばす
      endEncounter();
      return;
    }
    if (view === 'tutorial-tip') {
      // その時の説明は ● で つづきへ(←→ は 押しまちがいで 飛ばさないよう 何もしない)
      if (button === 'center') resumeTip();
      return;
    }
    if (view !== 'player') {
      // 指南の モンモンの 説明は ● / ▶ で つぎへ(時間でも 進む。scheduleLesson)
      if (button !== 'left') skipLessonWait();
      return;
    }
    // 練習中は指定カードに固定。決定の1回目の後も左右では動かさない。
    if (guideIndex >= 0 && button !== 'center') return;

    if (button !== 'center') {
      // ←→:カードが浮いていれば取り消し。そうでなければカーソルを動かす(端で止まる)
      if (armed) {
        setArmed(false);
        playSound('toggle');
        return;
      }
      const next = Math.min(items.length - 1, Math.max(0, cursor + (button === 'left' ? -1 : 1)));
      if (next !== cursor) {
        setCursor(next);
        playSound('select');
      }
      return;
    }

    const item = items[cursor];
    if (!item) return;
    // 使えないスキルは 浮かない(理由は 手札の上に出ている)
    if (skillBlockedReason(state, item.card)) {
      playSound('toggle');
      return;
    }
    // 決定:1回目で浮いて説明が出る(「● もういちど!」の札と 専用の音 arm)、2回目で使う
    if (!armed) {
      setArmed(true);
      playSound('arm');
      return;
    }
    if (item.card.kind === 'skill') castSkill(item.card);
    else play(item.card);
  };

  // 開発者メニューの命令。自分のターン(手札えらび)で効く。ほかの場面で押したときは ためておいて、次の自分のターンで当てる
  const pendingDevRef = useRef<CardDevCommand[]>([]);
  const applyDev = (commands: CardDevCommand[]) => {
    let next = state;
    let focusId: string | undefined;
    for (const command of commands) {
      const applied = applyCardDev(next, command);
      next = applied.state;
      focusId = applied.focusId ?? focusId;
    }
    setState(next);
    setArmed(false);
    placeCursor(next, focusId);
    playSound('toggle');
    // 合体ペアを足したときなど:ペアが できたら その場で 自動の合体
    if (mergeablePairs(next.player.hand).length > 0) mergeThenPlayer(next);
  };
  useCardDev((command: CardDevCommand) => {
    if (view === 'player') applyDev([command]);
    else pendingDevRef.current.push(command);
  });
  useEffect(() => {
    if (view !== 'player' || pendingDevRef.current.length === 0) return;
    const commands = pendingDevRef.current;
    pendingDevRef.current = [];
    applyDev(commands);
  }, [view]);

  // 演出を見る:用意した手札(cardDev.ts の demoSetup)で、その演出を起こす
  const runDemo = (kind: CardDemoKind) => {
    const card = state.player.hand.find((item) => item.id === DEMO_CARD_ID);
    if (kind === 'merge') {
      mergeThenPlayer(state);
      return;
    }
    if (!card) return;
    if (card.kind === 'skill') castSkill(card, isStar3Demo(kind) ? STAR3_RANDOM : random);
    else if (isDirectAttackDemo(kind)) attackNow(card);
    else play(card);
  };

  // 攻撃のタイプを見る:じゃんけんの見せ場を飛ばして、勝負の結果から すぐ 攻撃 → 命中
  const attackNow = (card: Card) => {
    const step = playCard(state, card.id);
    setArmed(false);
    setTurnBanner(false);
    setClash(null);
    strike(step.state, step.events);
  };

  // 手札えらびの 時間切れ:手札の じゃんけんカードから ランダムに1枚を出す(なければ 必殺技)。スキル・合体は 自動では使わない。
  // タイマーの中は 予約したときの描画の値になるので、いまの state と play は ref から読む
  const playRef = useRef(play);
  playRef.current = play;
  const autoPlayHand = () => {
    const current = stateRef.current;
    const janken = current.player.hand.filter(isJanken);
    const pool: Card[] = janken.length > 0 ? janken : current.player.hand.filter((card) => card.kind === 'finisher');
    if (pool.length === 0) return;
    const card = pool[pickIndex(random, pool.length)];
    placeCursor(current, card.id);
    playRef.current(card);
  };
  useEffect(() => {
    if (view !== 'player' || handLimitMs <= 0) return;
    handTokenRef.current += 1;
    const token = handTokenRef.current;
    handStartedRef.current = Date.now();
    setHandElapsed(handElapsedRef.current);
    schedule(() => {
      if (handTokenRef.current === token) autoPlayHand();
    }, Math.max(0, handLimitMs - handElapsedRef.current));
    return () => {
      // player から出た(合体・スキル・カードを出した):使った分を足して、予約を無効にする
      handTokenRef.current += 1;
      handElapsedRef.current += Date.now() - handStartedRef.current;
      setHandElapsed(handElapsedRef.current);
    };
  }, [view, handLimitMs]);
  // バーに出す:手札えらびの ターンの途中(notice のあいだは 止めて見せる)
  const handTimer =
    handLimitMs > 0 && handOpen && (view === 'player' || view === 'notice')
      ? { limitMs: handLimitMs, elapsedMs: handElapsed, running: view === 'player', key: `${state.round}-${state.turn}-${handElapsed}` }
      : null;

  // 通しの自動プレイ:状態が変わるたびに 次に押すボタンを決め、会場のボタンと同じキーを送る(card/autoplay.ts)。
  // 押しても 何も変わらなかったら(受け付けない瞬間だった など)、AUTOPLAY_RETRY_MS で 決め直す
  const autoMemoRef = useRef(newAutoMemo());
  const [autoRetry, setAutoRetry] = useState(0);
  const handKey = items.map((item) => item.card.id).join(',');
  useEffect(() => {
    if (!autoplay) return;
    const next = nextAutoKey({
      view,
      packStep,
      packCursor,
      packChoices: config.packChoices,
      cursor,
      armed,
      usable: items.map((item) => !skillBlockedReason(state, item.card)),
      guideIndex,
      turnKey: `${state.round}-${state.turn}`,
      handKey,
      timeLimit: handLimitMs > 0,
      slow: readAutoplay().slow,
      ceremonyDone,
    }, autoMemoRef.current, Math.random);
    if (!next) return;
    // 連打中は親の再描画がない。勝負ごとに決めた間隔で、結果に移るまで押す。
    if (view === 'rendan') {
      const interval = window.setInterval(() => sendAutoKey(next.button), next.delayMs);
      return () => window.clearInterval(interval);
    }
    let retry = 0;
    const timer = window.setTimeout(() => {
      sendAutoKey(next.button);
      retry = window.setTimeout(() => setAutoRetry((count) => count + 1), AUTOPLAY_RETRY_MS);
    }, next.delayMs);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(retry);
    };
  }, [autoplay, view, packStep, packCursor, cursor, armed, handKey, guideIndex, autoRetry, ceremonyDone]);

  /** 連打勝負の画面のゲージを押した(マウス) */
  const pressMash = () => {
    if (view === 'rendan') press('center');
  };

  return {
    state,
    view,
    packStep,
    encounterStep,
    packCursor,
    packCards,
    flipped,
    godPackIndex,
    godLook,
    godOpened,
    items,
    pairs,
    cursor,
    armed,
    notice,
    clash,
    beat,
    damage,
    mash,
    mashAssist,
    cpuMash,
    rendanWinner,
    rendanByMax,
    drawn,
    drawnCards,
    turnBanner,
    mergedFrom,
    cpuStep,
    finisherHit,
    finisherDecision,
    handTimer,
    tutorial,
    guideIndex,
    /** 指南の 説明を いま ボタンで 進められるか(モンモンの 吹き出しに「● つぎへ」) */
    tutorialSkippable: lessonSkippable && tutorial !== null,
    skipTutorialWait: skipLessonWait,
    tipId,
    destination,
    ceremony: currentCeremony(),
    ceremonyDone,
    endByFinisher,
    press,
    pressMash,
    pressRoundEnd,
    restart,
    finish,
  };
}

/** useCardBattle の返すもの(画面の部品に まとめて渡す) */
export type CardBattleApi = ReturnType<typeof useCardBattle>;
