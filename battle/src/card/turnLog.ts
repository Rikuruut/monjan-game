// ターンの時間の計測(2026年12月13日。じゃんけんの テンポ改善の前に、どこに何秒かかっているかを 実際に測る)。
// useCardBattle.ts が view の変わるたびに recordView を呼ぶだけで、進み方は 変えない。
// 集計は localStorage の monjan-turn-log に残る(ページをまたいでも つづく)。開発者メニューの「データ」で 表を見る・消す。
// 1ターン = 相手のターン(cpu-turn)の はじめ → 次の 相手のターン か ラウンドの終わり。
// パック・エンカウント・ラウンドの終わりの帯は ボタン待ちなので ターンに入れない。
import type { CardBattleView } from './useCardBattle';

const STORAGE_KEY = 'monjan-turn-log';

/** 指南の2ターンは ゆっくりなので 分けて集計する */
export type TurnTag = 'normal' | 'tutorial';

interface Stat {
  count: number;
  totalMs: number;
  maxMs: number;
}

interface TagLog {
  views: Partial<Record<CardBattleView, Stat>>;
  /** 1ターンの長さ */
  turns: Stat;
  /** 1ターンのうち 子供が操作できた時間(player のあいだ) */
  playerMs: number;
}

type TurnLog = Record<TurnTag, TagLog>;

// ターンに入れない view(ボタン待ち・ラウンドの外)
const OUTSIDE: ReadonlySet<CardBattleView> = new Set<CardBattleView>(['pack', 'encounter', 'round-end']);

const emptyStat = (): Stat => ({ count: 0, totalMs: 0, maxMs: 0 });
const emptyTag = (): TagLog => ({ views: {}, turns: emptyStat(), playerMs: 0 });
const emptyLog = (): TurnLog => ({ normal: emptyTag(), tutorial: emptyTag() });

function load(): TurnLog {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyLog();
    const parsed = JSON.parse(raw) as Partial<TurnLog>;
    return { normal: { ...emptyTag(), ...parsed.normal }, tutorial: { ...emptyTag(), ...parsed.tutorial } };
  } catch {
    return emptyLog();
  }
}

function save(log: TurnLog) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(log));
  } catch {
    // 保存できなくても ゲームは止めない
  }
}

const add = (stat: Stat, ms: number) => {
  stat.count += 1;
  stat.totalMs += ms;
  stat.maxMs = Math.max(stat.maxMs, ms);
};

// いまの段階と いまのターン(メモリの中だけ)
let current: { view: CardBattleView; tag: TurnTag; at: number } | null = null;
let turn: { tag: TurnTag; at: number; playerMs: number } | null = null;

const now = () => performance.now();

/** view が変わったとき(useCardBattle.ts)。tag は そのときの ターンが 指南かどうか */
export function recordView(view: CardBattleView, tag: TurnTag) {
  const at = now();
  const log = load();
  let changed = false;
  // 1つ前の段階を 閉じる
  if (current && !OUTSIDE.has(current.view)) {
    const ms = at - current.at;
    const stats = log[current.tag].views;
    add((stats[current.view] ??= emptyStat()), ms);
    if (turn && current.view === 'player') turn.playerMs += ms;
    changed = true;
  }
  // ターンの区切り:相手のターンが始まる・ラウンドの外へ出る
  if (turn && (view === 'cpu-turn' || OUTSIDE.has(view))) {
    const tagLog = log[turn.tag];
    add(tagLog.turns, at - turn.at);
    tagLog.playerMs += turn.playerMs;
    turn = null;
    changed = true;
  }
  if (view === 'cpu-turn') turn = { tag, at, playerMs: 0 };
  current = { view, tag: turn?.tag ?? tag, at };
  if (changed) save(log);
}

/** 画面が消えたとき(ページを移る・バトルを作り直す):途中の段階は 数えない */
export function abandonTurnLog() {
  current = null;
  turn = null;
}

export function clearTurnLog() {
  abandonTurnLog();
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // 何もしない
  }
}

const sec = (ms: number) => `${(ms / 1000).toFixed(2)}秒`;

/** 開発者メニューに出す表 */
export function turnLogText(): string {
  const log = load();
  const lines: string[] = [];
  for (const tag of ['normal', 'tutorial'] as const) {
    const tagLog = log[tag];
    const { turns } = tagLog;
    lines.push(tag === 'normal' ? '■ ふつうの ターン' : '■ 指南の ターン');
    if (turns.count === 0) {
      lines.push('  (まだ ない)', '');
      continue;
    }
    const avgTurn = turns.totalMs / turns.count;
    const avgPlayer = tagLog.playerMs / turns.count;
    lines.push(
      `  ${turns.count}ターン・1ターン 平均 ${sec(avgTurn)}(最長 ${sec(turns.maxMs)})`,
      `  えらぶ(player)平均 ${sec(avgPlayer)}・操作できない 平均 ${sec(avgTurn - avgPlayer)}`,
      '  段階        回数   平均     最長',
    );
    const rows = Object.entries(tagLog.views) as [CardBattleView, Stat][];
    rows.sort((a, b) => b[1].totalMs - a[1].totalMs);
    for (const [view, stat] of rows) {
      lines.push(`  ${view.padEnd(14)}${String(stat.count).padStart(4)}  ${sec(stat.totalMs / stat.count).padStart(7)}  ${sec(stat.maxMs).padStart(7)}`);
    }
    lines.push('');
  }
  return lines.join('\n').trimEnd();
}
