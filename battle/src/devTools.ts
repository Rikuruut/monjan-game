// 開発者メニュー(D キー)で使う決まりごと。
// メニューの パネル・ページの一覧・モンスターの一覧は 共通(generator/static/common/dev-menu/。2026年12月14日)。
// ここは React の側が 読み書きする 通しの自動プレイの 状態だけ(撮影側 dev.js・共通パネル services.js と 同じ形)。

import { BASE_URL } from './integration';

// 通しの自動プレイ。/ と /battle/ は同じサーバーなので、sessionStorage で受け渡せる
export const AUTOPLAY_KEY = 'monjan-autoplay';

/** 通しの テストの プレイヤーの型(2026年12月21日。card/autoplay.ts の AUTO_PROFILES) */
export type AutoProfile = 'fast' | 'normal' | 'struggle';
const AUTO_PROFILE_NAMES: readonly AutoProfile[] = ['fast', 'normal', 'struggle'];

/** 1周ぶんの 決めごと:プレイヤーの型と、戦う モンスター(outputs/ の フォルダ名。null = これまでの 見本) */
export interface AutoplayRun {
  profile: AutoProfile;
  photo: string | null;
}

export interface Autoplay {
  on: boolean;
  /** 何周したか(ありがとう → タイトルで1増える) */
  loops: number;
  /** ゆっくり(子供の速さに近づける。timings.ts の AUTOPLAY_SLOW)。止めても 覚えておく */
  slow: boolean;
  /**
   * 周ごとの 型と モンスター(2026年12月21日。外の 試験の道具が sessionStorage に 入れる。開発者メニューからは 入らない)。
   * plan[loops] が いまの周。周の数だけ 回したら タイトルで 止まる
   */
  plan?: AutoplayRun[];
}

const AUTOPLAY_OFF: Autoplay = { on: false, loops: 0, slow: false };

function readPlan(value: unknown): AutoplayRun[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const plan = value.flatMap((item): AutoplayRun[] => {
    const run = item as Partial<AutoplayRun> | null;
    if (!run || !AUTO_PROFILE_NAMES.includes(run.profile as AutoProfile)) return [];
    return [{ profile: run.profile as AutoProfile, photo: typeof run.photo === 'string' && run.photo ? run.photo : null }];
  });
  return plan.length > 0 ? plan : undefined;
}

function session(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;   // 使えないブラウザでも、メニューの他の機能は動く
  }
}

export function readAutoplay(storage: Storage | null = session()): Autoplay {
  try {
    const value = JSON.parse(storage?.getItem(AUTOPLAY_KEY) ?? 'null') as Partial<Autoplay> | null;
    if (!value) return AUTOPLAY_OFF;
    const slow = value.slow === true;
    if (value.on !== true) return { ...AUTOPLAY_OFF, slow };
    const plan = readPlan(value.plan);
    return { on: true, loops: Number.isInteger(value.loops) ? Number(value.loops) : 0, slow, ...(plan ? { plan } : {}) };
  } catch {
    return AUTOPLAY_OFF;
  }
}

/** いまの周の 決めごと(plan が ない・周を こえたら null = これまでの 自動プレイ) */
export function autoplayRun(autoplay: Autoplay = readAutoplay()): AutoplayRun | null {
  if (!autoplay.on || !autoplay.plan) return null;
  return autoplay.plan[autoplay.loops] ?? null;
}

/** plan の 周を ぜんぶ 回しおえた(タイトルで 止める) */
export function autoplayPlanDone(autoplay: Autoplay): boolean {
  return autoplay.on && !!autoplay.plan && autoplay.loops >= autoplay.plan.length;
}

/**
 * 通しの テストの 記録(2026年12月21日)。自動プレイ中だけ、外の 試験の道具が 読む 1行を コンソールへ出す
 * (CDP の Runtime.consoleAPICalled で 集める。ゲームの 進み方は 変えない)
 */
export function autoLog(ev: string, data: Record<string, unknown> = {}) {
  const autoplay = readAutoplay();
  if (!autoplay.on) return;
  try {
    console.info('[monjan-auto]', JSON.stringify({ t: Date.now(), page: 'battle', loop: autoplay.loops, ev, ...data }));
  } catch {
    // 記録できなくても ゲームは 止めない
  }
}

export function writeAutoplay(autoplay: Autoplay, storage: Storage | null = session()) {
  try {
    if (autoplay.on || autoplay.slow) storage?.setItem(AUTOPLAY_KEY, JSON.stringify(autoplay));
    else storage?.removeItem(AUTOPLAY_KEY);
  } catch {
    // 保存できなくても、このページの中では動く
  }
}

/** 作ったモンスターで戦うページ */
export function battleUrlFor(monsterId: string): string {
  return `${BASE_URL}?photo=${encodeURIComponent(monsterId)}`;
}

// 1体目の チュートリアル(指南の3ターン)を 飛ばす(開発者メニューの「バトル操作」。2026年12月15日)。
// このタブの あいだだけ(sessionStorage)。撮影の画面へ行って「たたかう!」で もどっても つづき、キオスクを閉じると もとに もどる
export const SKIP_TUTORIAL_KEY = 'monjan-skip-tutorial';

export function readSkipTutorial(storage: Storage | null = session()): boolean {
  try {
    return storage?.getItem(SKIP_TUTORIAL_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeSkipTutorial(skip: boolean, storage: Storage | null = session()) {
  try {
    if (skip) storage?.setItem(SKIP_TUTORIAL_KEY, '1');
    else storage?.removeItem(SKIP_TUTORIAL_KEY);
  } catch {
    // 保存できなくても、このページの中では動く
  }
}

// ボス戦の 相手を 決める(開発者メニューの「バトル操作」→「ボス」。2026年12月16日。design/boss-intro-wolf.md)。
// '' = ふだんの ランダム。値は モンスターの id(MON-0021 など)。このタブの あいだだけ(チュートリアルを 飛ばす と 同じ)
export const BOSS_PICK_KEY = 'monjan-boss-pick';

export function readBossPick(storage: Storage | null = session()): string {
  try {
    return storage?.getItem(BOSS_PICK_KEY) ?? '';
  } catch {
    return '';
  }
}

export function writeBossPick(id: string, storage: Storage | null = session()) {
  try {
    if (id) storage?.setItem(BOSS_PICK_KEY, id);
    else storage?.removeItem(BOSS_PICK_KEY);
  } catch {
    // 保存できなくても、このページの中では動く
  }
}
