import type { PadButton } from '../integration';
import type { AutoProfile } from '../devTools';
import { CEREMONY_LOCK_MS } from './ceremony';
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
  /** プレイヤーの型(通しの テストの plan。ないときは これまでの 自動プレイ) */
  profile?: AutoProfile;
  /** 指南の 読む時間を ● / ▶ で 飛ばせる(useCardBattle.ts の lessonSkippable) */
  lessonSkippable?: boolean;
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
  // ---- プレイヤーの型(profile)の ときだけ 使う ----
  /** 場面(view・ターン・パックの段・指南の待ち)が 変わったら 変わる。場面ごとに 1回だけ の 寄り道を 決める */
  sceneKey: string | null;
  /** この場面の 寄り道(飛ばす・関係ない ボタン)を もう 決めた */
  extraDone: boolean;
  /** このターンで 手が止まるまでに 押す 回数(-1 = 止まらない・0 = もう 押さない) */
  idleAfter: number;
  /** この目当てへの 寄り道の 回数 */
  wanders: number;
  /** このターンの 取り消しの 回数 */
  cancels: number;
  /** 指南の この手順で ←→ を 押してしまった */
  lockedDone: boolean;
  /** 押さなかった ことの 記録(何もしない ターン など)。useCardBattle.ts が 取り出して 記録する */
  events: string[];
}

export interface AutoKey {
  button: PadButton;
  delayMs: number;
  /** 型の ふるまいの 理由(寄り道・取り消し・飛ばす など。記録に使う) */
  why?: string;
}

export function newAutoMemo(): AutoMemo {
  return {
    turnKey: null, handKey: null, target: null, idle: false, packMoves: null, packDir: 'right', mashMs: null,
    sceneKey: null, extraDone: false, idleAfter: -1, wanders: 0, cancels: 0, lockedDone: false, events: [],
  };
}

// ---- プレイヤーの型(2026年12月21日。20回の 通しで、読むのが速い子・ふつうの子・苦手な子の 遊び方を 通す) ----
type Range = readonly [number, number];

export interface ProfilePace {
  /** カーソルを 動かす・決定の 1回目 までの 間かく */
  keyMs: Range;
  /** 浮いてから 出すまで */
  confirmMs: Range;
  /** その時の説明を 読む時間 */
  readMs: Range;
  /** パックの「● で バトル スタート!」 */
  packReadyMs: Range;
  /** 決着の演出が 完成してから ● まで(CEREMONY_LOCK_MS より 前だと 受けない → 押し直す) */
  roundEndMs: Range;
  /** 必殺技の「● で はなて!」 */
  finisherMs: Range;
  /** 手が止まって 時間切れに なる ターンの 割合 */
  idleRate: number;
  /** 目当てへ 寄せる前に 反対へ 寄り道する 割合(目当てごとに 2回まで) */
  wanderRate: number;
  /** 浮かせたあと ←→ で 取り消して 選び直す 割合(ターンごとに 2回まで) */
  cancelRate: number;
  /** 連打勝負の 1回の 間かく */
  mashMs: Range;
  /** エンカウント・決着の演出・指南の 読む時間を ● で 飛ばす 割合 */
  skipRate: number;
  skipMs: Range;
  /** 演出の あいだに 関係ない ボタンを 押してしまう 割合(場面ごとに 1回まで) */
  strayRate: number;
  /** 指南・その時の説明で ←→ を 押してしまう 割合(効かない。手順ごとに 1回まで) */
  lockedPressRate: number;
  /** パック選びで ←→ を 押す 回数の 上限 */
  packMovesMax: number;
}

export const AUTO_PROFILES: Record<AutoProfile, ProfilePace> = {
  // 読むのが 速い子:すぐ押す・演出を 飛ばす・連打が 速い・迷わない
  fast: {
    keyMs: [220, 380], confirmMs: [300, 550], readMs: [600, 1100], packReadyMs: [300, 700], roundEndMs: [250, 800], finisherMs: [200, 450],
    idleRate: 0, wanderRate: 0, cancelRate: 0, mashMs: [70, 120], skipRate: 0.85, skipMs: [500, 1500], strayRate: 0, lockedPressRate: 0, packMovesMax: 1,
  },
  // ふつうの子
  normal: {
    keyMs: [550, 900], confirmMs: [800, 1400], readMs: [2000, 3500], packReadyMs: [1200, 2500], roundEndMs: [1200, 2500], finisherMs: [600, 1500],
    idleRate: 0.07, wanderRate: 0.12, cancelRate: 0.06, mashMs: [110, 200], skipRate: 0.2, skipMs: [1500, 3500], strayRate: 0.05, lockedPressRate: 0.1, packMovesMax: 2,
  },
  // 苦手な子:ゆっくり・寄り道・取り消し・手が止まる・演出中にも 押す・連打が 遅い
  struggle: {
    keyMs: [1100, 2300], confirmMs: [1600, 3400], readMs: [4500, 8500], packReadyMs: [2500, 6000], roundEndMs: [2500, 6000], finisherMs: [1500, 3500],
    idleRate: 0.25, wanderRate: 0.35, cancelRate: 0.25, mashMs: [170, 330], skipRate: 0.05, skipMs: [2000, 5000], strayRate: 0.2, lockedPressRate: 0.45, packMovesMax: 3,
  },
};

const between = ([lo, hi]: Range, random: () => number) => Math.round(lo + random() * (hi - lo));
const sideOf = (random: () => number): 'left' | 'right' => (random() < 0.5 ? 'left' : 'right');
const anyButton = (random: () => number): PadButton => (['left', 'center', 'right'] as const)[Math.min(2, Math.floor(random() * 3))];

// 演出の あいだ(押しても 進まない・飛ぶものは 飛ぶ)
const SHOW_VIEWS: ReadonlySet<CardBattleView> = new Set<CardBattleView>([
  'cpu-turn', 'notice', 'place', 'janken', 'reveal', 'rendan-result', 'finisher', 'attack', 'damage', 'draw',
]);

/** プレイヤーの型ごとの 次の手(profile が あるときの nextAutoKey) */
function profileKey(snap: AutoSnapshot & { profile: AutoProfile }, memo: AutoMemo, random: () => number): AutoKey | null {
  const p = AUTO_PROFILES[snap.profile];
  if (snap.view !== 'pack' || snap.packStep !== 'choose') memo.packMoves = null;
  if (snap.view !== 'rendan') memo.mashMs = null;
  const sceneKey = `${snap.view}|${snap.turnKey}|${snap.packStep}|${snap.lessonSkippable ? 1 : 0}|${snap.ceremonyDone ? 1 : 0}`;
  if (memo.sceneKey !== sceneKey) {
    memo.sceneKey = sceneKey;
    memo.extraDone = false;
  }
  // 場面ごとに 1回だけ:飛ばす(速い子)か 関係ない ボタン(苦手な子)
  const extra = (canSkip: boolean, strayMs: Range): AutoKey | null => {
    if (memo.extraDone) return null;
    memo.extraDone = true;
    if (canSkip && random() < p.skipRate) return { button: 'center', delayMs: between(p.skipMs, random), why: 'skip' };
    if (random() < p.strayRate) return { button: anyButton(random), delayMs: between(strayMs, random), why: 'stray' };
    return null;
  };

  switch (snap.view) {
    case 'pack': {
      if (snap.packStep === 'ready') return { button: 'center', delayMs: between(p.packReadyMs, random) };
      if (snap.packStep !== 'choose') return extra(false, [300, 2000]);
      if (memo.packMoves === null) {
        memo.packMoves = Math.floor(random() * (p.packMovesMax + 1));
        memo.packDir = snap.packCursor >= snap.packChoices - 1 ? 'left' : snap.packCursor <= 0 ? 'right' : sideOf(random);
      }
      const atEdge = memo.packDir === 'left' ? snap.packCursor <= 0 : snap.packCursor >= snap.packChoices - 1;
      if (memo.packMoves > 0 && !atEdge) {
        memo.packMoves -= 1;
        return { button: memo.packDir, delayMs: between(p.keyMs, random) };
      }
      return { button: 'center', delayMs: between(p.keyMs, random) };
    }
    case 'encounter':
      // エンカウントは どのボタンでも 飛ぶ。速い子は 飛ばし、苦手な子は ときどき うっかり 押す
      return extra(true, [800, 4000]);
    case 'tutorial-tip':
      // ←→ は 効かない(押しまちがいで 飛ばさない)。苦手な子は まず ←→ を押してしまう
      if (!memo.extraDone) {
        memo.extraDone = true;
        if (random() < p.lockedPressRate) return { button: sideOf(random), delayMs: between(p.keyMs, random), why: 'locked' };
      }
      return { button: 'center', delayMs: between(p.readMs, random) };
    case 'finisher-ready':
      return { button: 'center', delayMs: between(p.finisherMs, random) };
    case 'round-end':
      // 完成する前の ● は 完成の形へ 飛ぶだけ(速い子は 飛ばす)。完成したら 少し待って ●(早すぎると 受けない → 押し直す)
      if (snap.ceremonyDone === false) return extra(true, [500, 2500]);
      return { button: 'center', delayMs: Math.max(between(p.roundEndMs, random), snap.profile === 'fast' ? 0 : CEREMONY_LOCK_MS + 100) };
    case 'rendan':
      if (memo.mashMs === null) memo.mashMs = between(p.mashMs, random);
      return { button: 'center', delayMs: memo.mashMs };
    case 'player':
      return profileHandKey(snap, memo, random, p);
    default:
      // 演出の あいだ:指南の 読む時間は 速い子が ● で 飛ばす。苦手な子は ときどき 関係ない ボタン
      if (SHOW_VIEWS.has(snap.view)) return extra(!!snap.lessonSkippable, [300, 1500]);
      return null;
  }
}

/** 手札えらび(プレイヤーの型ごと) */
function profileHandKey(snap: AutoSnapshot, memo: AutoMemo, random: () => number, p: ProfilePace): AutoKey | null {
  if (snap.turnKey !== memo.turnKey) {
    memo.turnKey = snap.turnKey;
    memo.handKey = null;
    memo.target = null;
    memo.cancels = 0;
    memo.lockedDone = false;
    // 手が止まる ターン:0 = はじめから 押さない・1〜2 = 少し 動かしてから(浮いたまま 時間切れ も通る)
    const idle = snap.guideIndex < 0 && snap.timeLimit && random() < p.idleRate;
    memo.idleAfter = idle ? Math.floor(random() * 3) : -1;
    if (idle) memo.events.push(`idle:${memo.idleAfter}`);
  }
  if (memo.idleAfter === 0) return null;
  const take = (key: AutoKey): AutoKey => {
    if (memo.idleAfter > 0) memo.idleAfter -= 1;
    return key;
  };
  const key = () => between(p.keyMs, random);
  const step = (target: number): AutoKey => {
    if (snap.cursor < target) return { button: 'right', delayMs: key() };
    if (snap.cursor > target) return { button: 'left', delayMs: key() };
    return { button: 'center', delayMs: snap.armed ? between(p.confirmMs, random) : key() };
  };

  // 指南:光っている カードに 固定(←→ は 効かない)。苦手な子は まず ←→ を 押してしまう
  if (snap.guideIndex >= 0) {
    if (!memo.lockedDone) {
      memo.lockedDone = true;
      if (random() < p.lockedPressRate) return take({ button: sideOf(random), delayMs: key(), why: 'locked' });
    }
    return take(step(snap.guideIndex));
  }

  if (snap.handKey !== memo.handKey || memo.target === null || !snap.usable[memo.target]) {
    memo.handKey = snap.handKey;
    memo.target = pickTarget(snap.usable, random);
    memo.wanders = 0;
  }
  if (memo.target === null) return null;
  const last = snap.usable.length - 1;
  // 浮かせてから 迷って 取り消す(←→ は 取り消しだけ。カーソルは 動かない)→ 目当てを 選び直す
  if (snap.armed && memo.cancels < 2 && random() < p.cancelRate) {
    memo.cancels += 1;
    memo.target = null;
    return take({ button: sideOf(random), delayMs: between(p.confirmMs, random), why: 'cancel' });
  }
  // 目当てへ 寄せる前に 反対へ 寄り道
  if (!snap.armed && memo.wanders < 2 && random() < p.wanderRate) {
    memo.wanders += 1;
    const away: 'left' | 'right' = snap.cursor > memo.target ? 'right' : snap.cursor < memo.target ? 'left' : sideOf(random);
    const can = away === 'left' ? snap.cursor > 0 : snap.cursor < last;
    if (can) return take({ button: away, delayMs: key(), why: 'wander' });
  }
  return take(step(memo.target));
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
  // 通しの テストの プレイヤーの型(plan)が あるときは その押し方
  if (snap.profile) return profileKey({ ...snap, profile: snap.profile }, memo, random);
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

// バトルの外の 画面(App.tsx の AppScreen のうち 自動プレイが 押す 画面)
type AutoScreen = 'title' | 'intro' | 'howto' | 'result' | 'card';
const SCREEN_MS: Record<AutoProfile, Record<AutoScreen, Range>> = {
  fast: { title: [600, 1200], intro: [450, 900], howto: [600, 1100], result: [400, 900], card: [800, 1500] },
  normal: { title: [1500, 3000], intro: [2000, 3500], howto: [2500, 4500], result: [1500, 3000], card: [2500, 4500] },
  struggle: { title: [3000, 6000], intro: [4500, 8000], howto: [5000, 9000], result: [3000, 6000], card: [4000, 8000] },
};
// 導入・あそびかたで ◀ で もどってしまう 割合
const BACK_RATE: Record<AutoProfile, number> = { fast: 0, normal: 0.03, struggle: 0.12 };

/**
 * バトルの外の 画面で 次に押すボタン(プレイヤーの型ごと)。押しても 画面が 変わらなければ(字の とちゅう・受けない 間・
 * 発表の とちゅうで 完成の形へ 飛んだだけ)App.tsx が また 呼ぶ
 */
export function screenAutoKey(profile: AutoProfile, screen: string, random: () => number): AutoKey {
  const name: AutoScreen = (['title', 'intro', 'howto', 'result', 'card'] as const).find((s) => s === screen) ?? 'result';
  const delayMs = between(SCREEN_MS[profile][name], random);
  if ((name === 'intro' || name === 'howto') && random() < BACK_RATE[profile]) return { button: 'left', delayMs, why: 'back' };
  return { button: 'center', delayMs };
}

const KEY_OF: Record<PadButton, string> ={ left: 'ArrowLeft', center: 'Enter', right: 'ArrowRight' };

/** 会場のボタンを押したのと同じキーを送る(usePadButtons が受け取る) */
export function sendAutoKey(button: PadButton) {
  const key = KEY_OF[button];
  window.dispatchEvent(new KeyboardEvent('keydown', { key }));
  window.dispatchEvent(new KeyboardEvent('keyup', { key }));
}
