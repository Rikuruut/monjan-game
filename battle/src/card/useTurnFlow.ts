import { useRef, useState } from 'react';
import { isJanken, mergeablePairs, type Card, type JankenCard } from '../game/cards';
import { beginNextTurn, mergeAllPairs, tutorialStep, useSkill, type BattleEvent, type BattleState } from '../game/engine';
import type { RandomSource } from '../game/logic';
import { TUTORIAL_TURNS, nextSkillTip, type TutorialTipId } from '../game/tutorial';
import type { useTimers } from '../hooks/useTimers';
import {
  CARD_CPU_PLACE_MS,
  CARD_CPU_THINK_MS,
  CARD_DRAW_MS,
  CARD_FINISHER_DRAW_MS,
  CARD_HEAL_MS,
  CARD_MERGE_MS,
  CARD_PLAYER_TURN_BANNER_MS,
  CARD_RARE_DRAW_EXTRA_MS,
  CARD_RARE_DRAW_PEAK_MS,
  CARD_SKILL_MS,
  CARD_SKILL_DRAW_MS,
  CARD_SKILL_DRAW_STAGGER_S,
  CARD_RESET_MS,
  CARD_RESET_DISCARD_S,
  CARD_RESET_STAGGER_S,
  CARD_TUTORIAL_SEAL_DRAW_EXTRA_MS,
  CARD_TUTORIAL_HOLD_MS,
  CARD_TUTORIAL_MERGE_MS,
  CARD_TUTORIAL_SEAL_MS,
  CARD_TUTORIAL_PLACE_MS,
  CARD_TUTORIAL_THINK_MS,
} from '../timings';
import type { Hand } from '../types';
import type { CardBattleView, PlaySound } from './useCardBattle';
import type { useHandSelection } from './useHandSelection';
import { isStar3 } from './usePackOpening';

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

/** 引いたカードに ★3 があれば、せり上がった所で はじける分 長く見せる */
export function rareDrawExtra(cards: Card[]): number {
  return cards.some(isStar3) ? CARD_RARE_DRAW_EXTRA_MS : 0;
}

/** ドローの説明パネルに出す1枚:必殺技 → ★3 → 1枚目 */
export function shownDrawCard(cards: Card[]): Card | null {
  return cards.find((one) => one.kind === 'finisher') ?? cards.find(isStar3) ?? cards[0] ?? null;
}

type TurnOptions = ReturnType<typeof useTimers> & {
  state: BattleState;
  setState: (state: BattleState) => void;
  setView: (view: CardBattleView) => void;
  hand: Pick<ReturnType<typeof useHandSelection>, 'openHand' | 'cancelSelection' | 'placeCursor'>;
  scheduleLesson: (fn: () => void, ms: number, lesson: boolean, minMs: number) => void;
  playSound: PlaySound;
  random: RandomSource;
  onMerge: (cards: JankenCard[]) => void;
};

/** ドロー、相手の行動、手札選択への移行と、スキル・自動合体の後の再開を管理する。 */
export function useTurnFlow({
  state, setState, setView, hand, schedule, clearTimers, scheduleLesson, playSound, random, onMerge,
}: TurnOptions) {
  // 相手のターンの段:考える(手札がゆれる)→ ふせる(裏向きのカードが場へ)
  const [cpuStep, setCpuStep] = useState<'think' | 'place'>('think');
  // 自分のターンに入ったところ(「あなたの ターン!」を少し出す)
  const [turnBanner, setTurnBanner] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  // いま合体したペアの id(ペアごとに2枚。notice.cards と同じ順。合体の演出で、手札から できたカードへ寄せる)。次の合体まで残す
  const [mergedFrom, setMergedFrom] = useState<[string, string][] | null>(null);
  // ターンのはじめに引いたカード ぜんぶ(手札が少ないと handRefillTo まで 何枚か引く。引いた順)
  const [drawnCards, setDrawnCards] = useState<Card[]>([]);

  const hideTurnBanner = () => setTurnBanner(false);
  const clearTurn = () => {
    setNotice(null);
    setDrawnCards([]);
    hideTurnBanner();
    setMergedFrom(null);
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

  // ★3 を引いたら、そのカードが せり上がって はじける時刻に キラキラの音(CardBattle.tsx の drawFromDeck と同じ 時間差)
  const playRareDraws = (cards: Card[], startMs: number, staggerMs: number) => {
    cards.forEach((card, index) => {
      if (isStar3(card)) schedule(() => playSound('rare-draw'), Math.round(startMs + index * staggerMs) + CARD_RARE_DRAW_PEAK_MS);
    });
  };

  // 合成・スキルの結果を少し見せて、手札えらびにもどる(focusId のカードにカーソルを置く)
  // 回復は 粒・✚・「+○○」・HP の数え上がりを見せるので 長め(CARD_HEAL_MS)
  // after:見せ終わったときの続き(ないときは 手札えらびへ)
  const showNotice = (next: BattleState, shown: Notice, focusId?: string, after?: () => void) => {
    setState(next);
    hand.cancelSelection();
    setNotice(shown);
    const lesson = tutorialStep(next);
    let duration = noticeMs(shown);
    if (lesson && shown.type === 'merge') duration = CARD_TUTORIAL_MERGE_MS;
    if (lesson?.seal && shown.type === 'seal') {
      duration = CARD_TUTORIAL_SEAL_MS;
      seenTipsRef.current.add('skill-seal');
    }
    hand.placeCursor(next, focusId);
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
    const cards = events.map((event) => event.card);
    onMerge(cards);
    playSound('merge');
    // 合体の演出(ペアの2枚が できたカードへ寄って重なる)が どの2枚かを知るため
    setMergedFrom(events.map((event) => event.from.map((card) => card.id) as [string, string]));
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

  const toPlayer = () => {
    hand.openHand();
    setView('player');
    playSound('reveal');
    setTurnBanner(true);
    schedule(hideTurnBanner, CARD_PLAYER_TURN_BANNER_MS);
  };

  // 合体と初回の説明が終わるまで手札の制限時間は開始しない。
  const finishCpuTurn = (base: BattleState) => {
    mergeThen(base, (merged) => {
      // 指南のあと:はじめて手札にある スキルの説明(1回に1つ。種類ごとに 1回だけ。ボス戦でも)
      const skillTip = tutorialStep(merged) ? null : nextSkillTip(merged.player.hand, seenTipsRef.current);
      if (skillTip) pauseForTip(skillTip, toPlayer);
      else toPlayer();
    });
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
      scheduleLesson(() => finishCpuTurn(base), placeMs, Boolean(lesson), CARD_CPU_PLACE_MS);
    }, thinkMs, Boolean(lesson), CARD_CPU_THINK_MS);
  };

  // ラウンドの 最初の相手のターンへ(エンカウント・パック選びのあと)
  const enterFirstTurn = (base: BattleState) => {
    // 本番の道(エンカウント → 指南のラウンドの ターン1)だけ、その時の説明(TUTORIAL_TIPS)を出す。
    // ルール・カードの種類・画面の見方は バトルの前の あそびかた(screens/HowToScreen.tsx)で 説明ずみ
    if (tutorialStep(base) && base.turn === 1) tipsOnRef.current = true;
    startCpuTurn(base);
  };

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

  const drawNextTurn = (after: BattleState) => {
    const step = beginNextTurn(after, random);
    const next = step.state;
    const cards = step.events.flatMap((event) => (event.type === 'draw' ? [event.card] : []));
    // 説明パネルに出す1枚:必殺技が来たら それ、★3 が来たら それ、なければ 1枚目
    const card = shownDrawCard(cards);
    setState(next);
    hand.placeCursor(next);
    setDrawnCards(cards);
    setView('draw');
    // 必殺技のカードは 金色に光って来る(専用の音)
    playSound(card?.kind === 'finisher' ? 'star-showdown' : 'select');
    playRareDraws(cards, 0, CARD_SKILL_DRAW_STAGGER_S * 1000);
    const notices = cpuNotices(step.events);
    const lesson = tutorialStep(next);
    const drawExtra = lesson?.seal ? CARD_TUTORIAL_SEAL_DRAW_EXTRA_MS : lesson?.merge ? CARD_TUTORIAL_HOLD_MS : 0;
    const duration = drawDuration(cards);
    scheduleLesson(() => {
      setDrawnCards([]);
      showCpuNotices(next, notices);
    }, duration + drawExtra, drawExtra > 0, duration);
  };

  return {
    cpuStep, turnBanner, notice, mergedFrom, drawn: shownDrawCard(drawnCards), drawnCards, tipId,
    startCpuTurn, enterFirstTurn, drawNextTurn, castSkill, mergeThenPlayer, resumeTip, hideTurnBanner, clearTurn,
  };
}
