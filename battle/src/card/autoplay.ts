import type { PadButton } from '../integration';
import {
  AUTOPLAY_KEY_MS,
  AUTOPLAY_PACK_READY_MS,
  AUTOPLAY_READ_MS,
  AUTOPLAY_ROUND_END_MS,
  AUTOPLAY_SLOW,
  SPECIAL_AUTO_PRESS_MS,
} from '../timings';
import type { CardBattleView, PackStep } from './useCardBattle';

// 通しの自動プレイ(開発者メニュー)の カードバトルの手(2026年11月30日に作り直した)。
// それまでは App.tsx が 0.7秒ごとに でたらめなキーを送るだけで、エンカウントを すぐ飛ばす・指南で ほかのカードを押して はじかれる・
// 連打勝負で いつも負ける など、あとから足した画面・操作を 通っていなかった。
// いまは 画面の状態(view・カーソル・指南の目当て など)を見て 次に押すボタンを決め、会場のボタンと同じキーを送る(本物の操作の道を通る)。
// 連打勝負は同じ間隔で押し、それ以外は1回押すごとに決め直す(useCardBattle.ts の autoplay の effect)

/** 次の手を決めるのに使う 画面の状態 */
export interface AutoSnapshot {
  view: CardBattleView;
  packStep: PackStep;
  packCursor: number;
  packChoices: number;
  cursor: number;
  /** 決定の1回目で カードが浮いているか */
  armed: boolean;
  /** 手札の並びごとに、押して使えるか(使えないスキルは false。合体は 2026年12月12日から 自動) */
  usable: boolean[];
  /** 指南で えらばせる位置(指南でなければ -1) */
  guideIndex: number;
  /** ターンが変わったら 変わる(何もしない回を ターンごとに決める) */
  turnKey: string;
  /** 手札が変わったら 変わる(合体・スキルのあと 目当てを決め直す) */
  handKey: string;
  /** 手札えらびに 時間制限があるか(何もしない回は 時間切れで 自動で出す道を通す) */
  timeLimit: boolean;
  /** ゆっくり(開発者メニューの ✓。AUTOPLAY_SLOW の間かく・時間切れの ターンなし) */
  slow?: boolean;
  /** 決着の演出(round-end)が 完成したか。完成する前は 押さない(押すと 演出を飛ばしてしまう) */
  ceremonyDone?: boolean;
}

/** 自動プレイが 覚えておくこと(1試合のあいだ) */
export interface AutoMemo {
  turnKey: string | null;
  handKey: string | null;
  target: number | null;
  idle: boolean;
  /** パック選びで あと何回 ←→ を押すか(null = まだ決めていない) */
  packMoves: number | null;
  packDir: 'left' | 'right';
  /** 連打勝負の 1回の間かく(連打勝負ごとに決める) */
  mashMs: number | null;
}

export interface AutoKey {
  button: PadButton;
  delayMs: number;
}

export function newAutoMemo(): AutoMemo {
  return { turnKey: null, handKey: null, target: null, idle: false, packMoves: null, packDir: 'right', mashMs: null };
}

// 何もしないで 時間切れにする ターンの割合(時間切れの道も 通す)
export const AUTO_IDLE_RATE = 1 / 6;
// 連打勝負の 1回の間かく(速いと MAX で勝つ・遅いと 負ける。そのあいだで いたみわけも起きる)
export const AUTO_MASH_MIN_MS = 90;
export const AUTO_MASH_MAX_MS = 250;
// 決定の1回目(浮いて 説明が出る)から 2回目までは すこし長く見せる
const AUTO_CONFIRM_MS = 1000;

// 間かく(ふつう / ゆっくり)
function pace(slow: boolean | undefined) {
  return slow
    ? { key: AUTOPLAY_SLOW.keyMs, confirm: AUTOPLAY_SLOW.confirmMs, read: AUTOPLAY_SLOW.readMs, packReady: AUTOPLAY_SLOW.packReadyMs, roundEnd: AUTOPLAY_SLOW.roundEndMs }
    : { key: AUTOPLAY_KEY_MS, confirm: AUTO_CONFIRM_MS, read: AUTOPLAY_READ_MS, packReady: AUTOPLAY_PACK_READY_MS, roundEnd: AUTOPLAY_ROUND_END_MS };
}

function pickTarget(usable: boolean[], random: () => number): number | null {
  const choices = usable.flatMap((ok, index) => (ok ? [index] : []));
  if (choices.length === 0) return null;
  return choices[Math.min(choices.length - 1, Math.floor(random() * choices.length))];
}

/** カーソルを target へ寄せて、決定を2回(1回目で浮く・2回目で出す) */
function toward(cursor: number, target: number, armed: boolean, ms: ReturnType<typeof pace>): AutoKey {
  if (cursor < target) return { button: 'right', delayMs: ms.key };
  if (cursor > target) return { button: 'left', delayMs: ms.key };
  return { button: 'center', delayMs: armed ? ms.confirm : ms.key };
}

/** 次に押すボタン(null は 押さずに待つ:演出のあいだ・エンカウント・何もしないターン) */
export function nextAutoKey(snap: AutoSnapshot, memo: AutoMemo, random: () => number): AutoKey | null {
  if (snap.view !== 'pack' || snap.packStep !== 'choose') memo.packMoves = null;
  if (snap.view !== 'rendan') memo.mashMs = null;
  const ms = pace(snap.slow);

  switch (snap.view) {
    case 'pack': {
      if (snap.packStep === 'ready') return { button: 'center', delayMs: ms.packReady };
      if (snap.packStep !== 'choose') return null;
      if (memo.packMoves === null) {
        // 0〜2回 ←→ で えらんでから 開ける(はしにいたら 内がわへ)
        memo.packMoves = Math.floor(random() * 3);
        memo.packDir = snap.packCursor >= snap.packChoices - 1 ? 'left' : snap.packCursor <= 0 ? 'right' : random() < 0.5 ? 'left' : 'right';
      }
      const atEdge = memo.packDir === 'left' ? snap.packCursor <= 0 : snap.packCursor >= snap.packChoices - 1;
      if (memo.packMoves > 0 && !atEdge) {
        memo.packMoves -= 1;
        return { button: memo.packDir, delayMs: ms.key };
      }
      return { button: 'center', delayMs: ms.key };
    }
    case 'tutorial-tip':
      return { button: 'center', delayMs: ms.read };
    case 'finisher-ready':
      return { button: 'center', delayMs: SPECIAL_AUTO_PRESS_MS };
    case 'round-end':
      // 決着の演出を 見終わってから(完成のあとの ● を受けない間 CEREMONY_LOCK_MS より 長く待つ)
      if (snap.ceremonyDone === false) return null;
      return { button: 'center', delayMs: ms.roundEnd };
    case 'rendan':
      if (memo.mashMs === null) memo.mashMs = Math.round(AUTO_MASH_MIN_MS + random() * (AUTO_MASH_MAX_MS - AUTO_MASH_MIN_MS));
      return { button: 'center', delayMs: memo.mashMs };
    case 'player': {
      if (snap.turnKey !== memo.turnKey) {
        memo.turnKey = snap.turnKey;
        memo.handKey = null;
        // 指南のターンは かならず 手を出す
        memo.idle = !snap.slow && snap.guideIndex < 0 && snap.timeLimit && random() >= 1 - AUTO_IDLE_RATE;
      }
      if (memo.idle) return null;
      // 指南:光っている カード だけ
      if (snap.guideIndex >= 0) return toward(snap.cursor, snap.guideIndex, snap.armed, ms);
      if (snap.handKey !== memo.handKey || memo.target === null || !snap.usable[memo.target]) {
        memo.handKey = snap.handKey;
        memo.target = pickTarget(snap.usable, random);
      }
      if (memo.target === null) return null;
      return toward(snap.cursor, memo.target, snap.armed, ms);
    }
    default:
      // エンカウント・相手のターン・じゃんけん・攻撃・合体やスキルの演出 などは 押さずに待つ
      return null;
  }
}

const KEY_OF: Record<PadButton, string> = { left: 'ArrowLeft', center: 'Enter', right: 'ArrowRight' };

/** 会場のボタンを押したのと同じキーを送る(usePadButtons が受け取る) */
export function sendAutoKey(button: PadButton) {
  const key = KEY_OF[button];
  window.dispatchEvent(new KeyboardEvent('keydown', { key }));
  window.dispatchEvent(new KeyboardEvent('keyup', { key }));
}
