import { useEffect, useMemo, useRef, useState } from 'react';
import { canSeal, isJanken, mergeablePairs, pickIndex, type Card } from '../game/cards';
import { canUseSkill, tutorialStep, type BattleState } from '../game/engine';
import type { RandomSource } from '../game/logic';
import { tutorialCardMatches } from '../game/tutorial';
import type { useTimers } from '../hooks/useTimers';
import type { PadButton } from '../integration';
import type { CardBattleView, PlaySound } from './useCardBattle';

/** 手札の並びの1つ(2026年12月12日までは「がったい!」の枠も あった。合体は 自動になった) */
export type HandItem = { kind: 'card'; card: Card };

/** 手札の並び */
export function handItems(hand: Card[]): HandItem[] {
  return hand.map((card): HandItem => ({ kind: 'card', card }));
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

type HandOptions = {
  state: BattleState;
  view: CardBattleView;
  timeLimitMs: number;
  schedule: ReturnType<typeof useTimers>['schedule'];
  random: RandomSource;
  playSound: PlaySound;
  onTimeout: (card: Card) => void;
};

/** 手札の選択と制限時間。カードの効果は呼び出し元で処理する。 */
export function useHandSelection({ state, view, timeLimitMs, schedule, random, playSound, onTimeout }: HandOptions) {
  const [freeCursor, setCursor] = useState(() => itemCursor(handItems(state.player.hand)));
  // 決定の1回目で カードが浮いている(2回目で使う。←→で取り消し)
  const [armed, setArmed] = useState(false);
  const items = useMemo(() => handItems(state.player.hand), [state.player.hand]);
  const pairs = useMemo(() => mergeablePairs(state.player.hand), [state.player.hand]);
  // 指南:いまのターンの手順と、えらばせる位置(手札をえらんでいるときだけ)
  const tutorial = state.phase === 'round_end' ? null : tutorialStep(state);
  const guideIndex = view === 'player' && tutorial
    ? items.findIndex(item => tutorialCardMatches(item.card, tutorial, state.cpu.sealedHand)) : -1;
  const cursor = guideIndex >= 0 ? guideIndex : freeCursor;

  // 手札が変わったあと:カーソルを id のカードに(なければ じゃんけんカードの先頭に)
  const placeCursor = (next: BattleState, cardId?: string) => {
    const nextItems = handItems(next.player.hand);
    const index = cardId ? nextItems.findIndex((item) => item.kind === 'card' && item.card.id === cardId) : -1;
    setCursor(index >= 0 ? index : itemCursor(nextItems));
  };

  const cancelSelection = () => setArmed(false);

  // 2回目の決定でだけ、使うカードを返す。
  const pressHand = (button: PadButton): Card | undefined => {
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
    return item.card;
  };

  // 手札えらびの 時間制限(config.handTimeLimitMs):数えるのは player のあいだだけ。合体・スキルの notice のあいだは止めて、もどったら つづきから。
  // 指南のターン・演出を見る(demo)では なし。useTimers に 取り消しが無いので、世代(token)がちがう予約は 何もしない
  const handLimitMs = tutorial ? 0 : timeLimitMs;
  // このターンで 使った ms(player から出るたびに足す)と、player に入った時刻
  const handElapsedRef = useRef(0);
  const handTokenRef = useRef(0);
  // バーに渡す 使った ms(player に入ったとき・出たときに入れる)と、手札えらびの ターンの途中か(カードを出すまで)
  const [handElapsed, setHandElapsed] = useState(0);
  const [handOpen, setHandOpen] = useState(false);

  const openHand = () => {
    handElapsedRef.current = 0;
    setHandElapsed(0);
    setHandOpen(true);
  };
  const closeHand = () => {
    cancelSelection();
    setHandOpen(false);
  };

  // 手札えらびの 時間切れ:手札の じゃんけんカードから ランダムに1枚を出す(なければ 必殺技)。スキル・合体は 自動では使わない。
  // カーソル移動や手札の変更でタイマーを張り直さず、時間切れの時点の手札から選ぶ。
  const latest = useRef({ state, onTimeout });
  latest.current = { state, onTimeout };
  const autoPlayHand = () => {
    const { state: current, onTimeout: play } = latest.current;
    const janken = current.player.hand.filter(isJanken);
    const pool: Card[] = janken.length > 0 ? janken : current.player.hand.filter((card) => card.kind === 'finisher');
    if (pool.length === 0) return;
    const card = pool[pickIndex(random, pool.length)];
    placeCursor(current, card.id);
    play(card);
  };

  useEffect(() => {
    if (view !== 'player' || handLimitMs <= 0) return;
    handTokenRef.current += 1;
    const token = handTokenRef.current;
    const startedAt = Date.now();
    setHandElapsed(handElapsedRef.current);
    schedule(() => {
      if (handTokenRef.current === token) autoPlayHand();
    }, Math.max(0, handLimitMs - handElapsedRef.current));
    return () => {
      // player から出た(合体・スキル・カードを出した):使った分を足して、予約を無効にする
      handTokenRef.current += 1;
      handElapsedRef.current += Date.now() - startedAt;
      setHandElapsed(handElapsedRef.current);
    };
  }, [view, handLimitMs]);
  // バーに出す:手札えらびの ターンの途中(notice のあいだは 止めて見せる)
  const handTimer =
    handLimitMs > 0 && handOpen && (view === 'player' || view === 'notice')
      ? { limitMs: handLimitMs, elapsedMs: handElapsed, running: view === 'player', key: `${state.round}-${state.turn}-${handElapsed}` }
      : null;

  return {
    items, pairs, cursor, armed, guideIndex, tutorial, handTimer, handLimitMs,
    pressHand, placeCursor, cancelSelection, openHand, closeHand,
  };
}
