import { useRef, useState } from 'react';
import { hit, pickIndex, type Card, type CardFace, type JankenFace, type PackKind } from '../game/cards';
import type { BattleConfig } from '../game/config';
import { roundConfig, type BattleState } from '../game/engine';
import type { RandomSource } from '../game/logic';
import type { useTimers } from '../hooks/useTimers';
import type { PadButton } from '../integration';
import {
  CARD_PACK_FLIP_MS,
  CARD_PACK_RARE_EXTRA_MS,
  CARD_PACK_OPEN_MS,
  CARD_PACK_READY_AUTO_MS,
  CARD_PACK_SPREAD_MS,
  CARD_PACK_TEAR_MS,
  CARD_PACK_TUG_MS,
} from '../timings';
import type { PlaySound } from './useCardBattle';

/** パック選びの段:えらぶ → あける(袋が破れる)→ めくる → バトル スタートを待つ */
export type PackStep = 'choose' | 'opening' | 'reveal' | 'ready';

/** ゴッドパック(仮)の外装:虹(本番)/ 金(開発者メニューで見くらべる用) */
export type GodPackLook = 'rainbow' | 'gold';

/** ★3 のじゃんけんカード(引いたときに はじけて「★3 だ!」。2026年12月11日) */
export function isStar3(card: CardFace): card is JankenFace {
  return card.kind === 'janken' && card.star === 3;
}

/** レアなカード(パックで めくる前から 裏のふちが光る):★3・スキル・必殺技 */
export function isRareCard(card: CardFace): boolean {
  return card.kind !== 'janken' || card.star === 3;
}

/** パックの i 枚目を めくる時刻(広がってから。★3 を めくったあとは 少し のばす) */
export function packFlipAt(cards: CardFace[], index: number): number {
  const rareBefore = cards.slice(0, index).filter(isStar3).length;
  return CARD_PACK_SPREAD_MS + CARD_PACK_FLIP_MS * index + CARD_PACK_RARE_EXTRA_MS * rareBefore;
}

type PackOptions = ReturnType<typeof useTimers> & {
  config: BattleConfig;
  initialBase: BattleState | null;
  demo: boolean;
  random: RandomSource;
  godPack: GodPackLook | null;
  playSound: PlaySound;
  openWith: (base: BattleState, kind: PackKind) => BattleState;
  onShow: () => void;
  onStart: (opened: BattleState) => void;
};

/** パック選びから開封まで。抽選済みの手札はバトル開始時に渡す。 */
export function usePackOpening({
  config, initialBase, demo, random, godPack, schedule, clearTimers, playSound, openWith, onShow, onStart,
}: PackOptions) {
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
  const [godPackIndex, setGodPackIndex] = useState<number | null>(() => (initialBase && !demo ? rollGodIndex(initialBase) : null));
  const godPackIndexRef = useRef<number | null>(godPackIndex);
  const [godOpened, setGodOpened] = useState(false);
  const godLook: GodPackLook = godPack ?? 'rainbow';
  // タイマーから読む いまの値(タイマーの中は 予約したときの描画の値になるので)
  const packStepRef = useRef<PackStep>('choose');
  const packCursorRef = useRef(middlePack);
  const packBaseRef = useRef(initialBase);
  const openedRef = useRef<BattleState | null>(null);

  const toPackStep = (step: PackStep) => {
    packStepRef.current = step;
    setPackStep(step);
  };

  // 次のラウンド・やり直しでは、相手の登場前にカーソルとパックの位置をリセットする。
  const preparePack = (base: BattleState) => {
    packBaseRef.current = base;
    openedRef.current = null;
    packCursorRef.current = middlePack;
    setPackCursor(middlePack);
    setPackCards([]);
    setFlipped(0);
    const god = rollGodIndex(base);
    godPackIndexRef.current = god;
    setGodPackIndex(god);
    setGodOpened(false);
    toPackStep('choose');
  };

  // バトル スタート:開けた5枚が手札になり、相手のターンから
  const startBattle = () => {
    const opened = openedRef.current;
    if (packStepRef.current !== 'ready' || !opened) return;
    clearTimers();
    openedRef.current = null;
    packBaseRef.current = null;
    onStart(opened);
  };

  // 左から順にめくり、最後のカードを見せてから決定を受け付ける。
  const revealCards = (cards: Card[]) => {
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
      schedule(startBattle, CARD_PACK_READY_AUTO_MS);
    }, packFlipAt(cards, cards.length));
  };

  // パックの中身を抽選するのは決定時の1回だけ。自動開封と手動決定は同じ処理を通る。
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
    schedule(() => revealCards(cards), CARD_PACK_OPEN_MS);
  };

  // パック選びを省略する場合は呼び出し元でそのまま最初のターンに進む。
  const showPack = () => {
    if (!packBaseRef.current || openedRef.current) return false;
    onShow();
    toPackStep('choose');
    schedule(openChosenPack, config.packAutoOpenMs);
    return true;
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

  return {
    packStep, packCursor, packCards, flipped, godPackIndex, godLook, godOpened,
    preparePack, showPack, pressPack,
  };
}
