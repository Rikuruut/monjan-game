import { useEffect, useRef, useState } from 'react';
import type { GameSound, GameSoundOptions } from '../audio/gameAudio';
import { mergeablePairs, type Card, type PackKind } from '../game/cards';
import type { BattleConfig } from '../game/config';
import {
  openPack,
  playCard,
  roundDestination,
  startMatch,
  startNextRound,
  tutorialStep,
  type BattleState,
  type RoundDestination,
  type Side,
} from '../game/engine';
import type { RandomSource } from '../game/logic';
import { useTimers } from '../hooks/useTimers';
import { AUTOPLAY_RETRY_MS, CARD_DEV_DEMO_LEAD_MS } from '../timings';
import type { PadButton } from '../integration';
import type { AttackStyle } from '../types';
import { abandonTurnLog, recordView } from './turnLog';
import { useCardAttack } from './useCardAttack';
import { useCardClash } from './useCardClash';
import { newAutoMemo, nextAutoKey, sendAutoKey } from './autoplay';
import type { BossIntroStyle } from './bossIntro';
import { useEncounter } from './useEncounter';
import { skillBlockedReason, useHandSelection } from './useHandSelection';
import { usePackOpening, type GodPackLook } from './usePackOpening';
import { useTurnFlow } from './useTurnFlow';
import { autoLog, autoplayRun, readAutoplay } from '../devTools';
import { isPinch, NO_ACHIEVEMENTS, type BattleAchievements } from '../game/titles';
import { CEREMONY_BGM, CEREMONY_MS, CEREMONY_SOUNDS, ceremonyKind, type CeremonyBgm } from './ceremony';
import { useCeremonyPlayback } from './useCeremonyPlayback';
import { applyCardDev, DEMO_CARD_ID, forceCpuCard, isDirectAttackDemo, isStar3Demo, STAR3_RANDOM, useCardDev, type CardDemoKind, type CardDevCommand, type ForcedResult } from './cardDev';

// カードバトルの画面の進み方(戦闘システム設計書 6章・7章)。
// 勝ち負けの計算は game/engine.ts。ここは「いつ・何を見せるか」と、3つのボタン(← ・決定・→)の受け方を持つ。
//
// 見せる段階(view):
//   encounter(相手と出会う。ラウンドのはじめに 1回)→ pack(パック選び・開封)→
//   cpu-turn(相手のターン:カードを えらんで 裏向きで置く)→(合体:ペアがあれば 自動で。notice)→ player(手札をえらぶ。スキルは ここで使い、notice で結果を少し見せて player にもどる)
//   合体は 2026年12月12日に 自動にした(依頼者と決めた。損がなく 迷う理由のない操作だったため。文化祭で 遊んだ人が あまり 使わなかった):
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

export type { EncounterStep } from './useEncounter';
export { isRareCard, isStar3, packFlipAt, type GodPackLook, type PackStep } from './usePackOpening';

export { handItems, itemCursor, skillBlockedReason, type HandItem } from './useHandSelection';
export { drawDuration, noticeMs, rareDrawExtra, shownDrawCard, type Notice } from './useTurnFlow';

export type { Clash } from './useCardClash';
export type { DamageShown } from './useCardAttack';

export type PlaySound = (sound: GameSound, options?: GameSoundOptions) => void;

/** じゃんけんから命中まで、同じタイマーと指南のスキップ処理を使う。 */
export type CombatOptions = Pick<ReturnType<typeof useTimers>, 'schedule'> & {
  scheduleLesson: (fn: () => void, ms: number, lesson: boolean, minMs: number) => void;
  setView: (view: CardBattleView) => void;
  playSound: PlaySound;
};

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
  const [endByFinisher, setEndByFinisher] = useState(false);
  // ラウンドのはじめは エンカウント → パック選び(packIntro)か 相手のターンから(はじめの予約は 下の useEffect)
  const [view, setView] = useState<CardBattleView>(demo ? 'player' : packIntro || encounter ? 'encounter' : 'cpu-turn');
  // ターンの時間の計測(開発者メニューの「データ」。turnLog.ts。進み方は 変えない)。演出を見る は 数えない
  useEffect(() => {
    if (demo) return;
    recordView(view, tutorialStep(stateRef.current) ? 'tutorial' : 'normal');
  }, [view, demo]);
  useEffect(() => () => abandonTurnLog(), []);

  const {
    packStep, packCursor, packCards, flipped, godPackIndex, godLook, godOpened,
    preparePack, showPack, pressPack,
  } = usePackOpening({
    config, initialBase: packIntro ? state : null, demo: !!demo, random, godPack,
    schedule, clearTimers, playSound, openWith,
    onShow: () => setView('pack'),
    onStart: (opened) => {
      setState(opened);
      placeCursor(opened);
      enterFirstTurn(opened);
    },
  });

  const { encounterStep, beginEncounter, endEncounter } = useEncounter({
    schedule, clearTimers, playSound, roundBossStyles,
    onBegin: () => setView('encounter'),
    onEnd: () => {
      if (!showPack()) enterFirstTurn(stateRef.current);
    },
  });

  const hand = useHandSelection({
    state, view, schedule, random, playSound,
    timeLimitMs: demo ? 0 : config.handTimeLimitMs,
    onTimeout: (card) => {
      // 通しの テストの 記録:手札えらびの 時間切れ(自動で 出した)
      if (autoplay) autoLog('timeout', { card: card.kind === 'janken' ? `${card.hand}${card.star}` : card.kind });
      play(card);
    },
  });
  const { items, pairs, cursor, armed, guideIndex, tutorial, handTimer, handLimitMs, placeCursor } = hand;
  const {
    cpuStep, turnBanner, notice, mergedFrom, drawn, drawnCards, tipId,
    startCpuTurn, enterFirstTurn, drawNextTurn, castSkill, mergeThenPlayer, resumeTip, hideTurnBanner, clearTurn,
  } = useTurnFlow({
    state, setState, setView, hand, schedule, clearTimers, scheduleLesson, playSound, random,
    onMerge: (cards) => {
      if (!demo) achievementsRef.current.mergedStar3 += cards.filter((card) => card.star === 3).length;
    },
  });

  const combat = { schedule, scheduleLesson, setView, playSound };
  const {
    damage, finisherHit, finisherDecision,
    strike, startFinisher, fireFinisher, finisherActive, clearAttack,
  } = useCardAttack({
    ...combat, attributes, opponentAttributes, attackStyles, opponentAttackStyles,
    onImpact: (after) => {
      setState(after);
      roundMinHpRef.current = Math.min(roundMinHpRef.current, after.player.hp);
    },
    onComplete: (after, finisher) => {
      endClash();
      if (after.phase === 'round_end') beginCeremony(after, finisher);
      else drawNextTurn(after);
    },
  });

  const {
    clash, beat, mash, mashAssist, cpuMash, rendanWinner, rendanByMax,
    startClash, pressRendan, endClash, resetClash,
  } = useCardClash({
    ...combat, random,
    onMax: () => { achievementsRef.current.maxedMash += 1; },
    onStrike: strike,
  });

  // ラウンドのはじめ(base は phase 'pack' の状態):エンカウントで 相手と出会ってから パック選びへ
  // (2026年12月9日 依頼者と決めた。それまでは パックを開けたあとに エンカウント)
  const beginPack = (base: BattleState) => {
    setState(base);
    preparePack(base);
    beginEncounter(base.round);
  };

  // はじめ:エンカウント(→ packIntro なら パック選び)か 相手のターンから(StrictMode で2回呼ばれても、片づけで予約は消える)
  // 演出を見る(demo)ときは 自分のターンから、少し置いて その演出を流す
  useEffect(() => {
    if (demo) schedule(() => runDemo(demo), CARD_DEV_DEMO_LEAD_MS);
    else if (packIntro || encounter) beginEncounter(state.round);
    else startCpuTurn(stateRef.current);
  }, []);

  // カードを出す:じゃん・けん・ぽん → めくる →(連打勝負)→ ダメージ
  const play = (card: Card) => {
    if (finisherActive()) return;
    // 開発者メニューで勝ち負けを決めているときは、相手の ふせたカードを その結果になる手に差しかえてから出す
    const base = card.kind === 'janken' ? forceCpuCard(state, card, forced) : state;
    const step = playCard(base, card.id);
    const janken = step.events.find((event) => event.type === 'janken');
    hand.closeHand();
    if (!janken) {
      startFinisher(step);
      return;
    }
    hideTurnBanner();
    startClash(step, janken);
  };

  /** ラウンドの終わりの行き先(次のラウンド・全クリア・負け。ラウンドの途中は null) */
  const destination: RoundDestination | null = state.roundResult ? roundDestination(state, state.roundResult) : null;

  /** ラウンドの終わりの帯の ボタン:次のラウンドへ / リザルトへ(onFinish がなければ やり直す) */
  const finish = () => {
    if (destination === 'next-round') nextRound();
    else if (onFinish) onFinish(state, pastTurnsRef.current + state.turn, { ...achievementsRef.current });
    else restart();
  };

  const ceremony = state.roundResult ? ceremonyKind(state.roundResult === 'win' ? 'win' : 'lose', destination) : null;
  const { done: ceremonyDone, start: startCeremony, press: advanceCeremony, reset: resetCeremony } = useCeremonyPlayback({
    playSound, onCeremonyBgm, onContinue: finish,
  });

  // 決着の演出(⑪。card/ceremony.ts の表で 音・曲・完成を 予約する。見た目は RoundEndCeremony.tsx)
  const beginCeremony = (after: BattleState, finisher: boolean) => {
    const result = after.roundResult === 'win' ? 'win' : 'lose';
    const kind = ceremonyKind(result, roundDestination(after, result));
    if (result === 'win' && isPinch(roundMinHpRef.current, after.player.maxHp)) achievementsRef.current.comebackWin = true;
    setEndByFinisher(finisher);
    setView('round-end');
    startCeremony({ duration: CEREMONY_MS[kind], sounds: CEREMONY_SOUNDS[kind], bgm: CEREMONY_BGM[kind] });
  };
  const pressRoundEnd = () => {
    if (ceremony) advanceCeremony();
  };

  // ラウンドが かわるときに 見せていたものを 消す
  const clearShown = () => {
    clearAttack();
    hand.closeHand();
    clearTurn();
    resetClash();
  };

  /** 次のラウンド(ボス)へ:HP は全回復・手札は すてて、パック選びから(パック選びなしなら すぐ 相手のターン) */
  const nextRound = () => {
    clearTimers();
    pastTurnsRef.current += state.turn;
    roundMinHpRef.current = Number.POSITIVE_INFINITY;
    resetCeremony();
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
    resetCeremony();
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

  /** 会場の3つのボタン */
  const press = (button: PadButton) => {
    if (view === 'finisher-ready') {
      if (button === 'center') fireFinisher();
      return;
    }
    if (view === 'rendan') {
      pressRendan();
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
    const card = hand.pressHand(button);
    if (!card) return;
    if (card.kind === 'skill') castSkill(card);
    else play(card);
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
    hand.cancelSelection();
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
    hand.cancelSelection();
    hideTurnBanner();
    endClash();
    strike(step);
  };

  // 通しの自動プレイ:状態が変わるたびに 次に押すボタンを決め、会場のボタンと同じキーを送る(card/autoplay.ts)。
  // 押しても 何も変わらなかったら(受け付けない瞬間だった など)、AUTOPLAY_RETRY_MS で 決め直す
  const autoMemoRef = useRef(newAutoMemo());
  const [autoRetry, setAutoRetry] = useState(0);
  const handKey = items.map((item) => item.card.id).join(',');
  // 通しの テストの 記録:段階が 変わるたび(2026年12月21日。devTools.ts の autoLog。自動プレイ中だけ)
  useEffect(() => {
    if (!autoplay) return;
    // 連打勝負の 結果(自分・相手の 回数・勝ち・MAX)
    const extra = view === 'rendan-result' ? { mash: mash.read(), cpuMash, winner: rendanWinner, byMax: rendanByMax } : {};
    autoLog('view', { view, round: state.round, turn: state.turn, playerHp: state.player.hp, cpuHp: state.cpu.hp, ...extra });
  }, [autoplay, view]);
  useEffect(() => {
    if (!autoplay) return;
    const run = autoplayRun();
    const memo = autoMemoRef.current;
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
      profile: run?.profile,
      lessonSkippable,
    }, memo, Math.random);
    // 押さなかった ことの 記録(手が止まる ターン など)
    for (const event of memo.events.splice(0)) autoLog('auto', { view, note: event });
    if (!next) return;
    // 連打中は親の再描画がない。勝負ごとに決めた間隔で、結果に移るまで押す。
    if (view === 'rendan') {
      autoLog('mash', { intervalMs: next.delayMs });
      const interval = window.setInterval(() => sendAutoKey(next.button), next.delayMs);
      return () => window.clearInterval(interval);
    }
    let retry = 0;
    const timer = window.setTimeout(() => {
      if (run) autoLog('key', { view, button: next.button, why: next.why, cursor, armed });
      sendAutoKey(next.button);
      retry = window.setTimeout(() => setAutoRetry((count) => count + 1), AUTOPLAY_RETRY_MS);
    }, next.delayMs);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(retry);
    };
  }, [autoplay, view, packStep, packCursor, cursor, armed, handKey, guideIndex, autoRetry, ceremonyDone, lessonSkippable]);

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
    ceremony,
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
