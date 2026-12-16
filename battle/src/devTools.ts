// 開発者メニュー(D キー・⚙)で使う決まりごと。
// メニューの パネル・ページの一覧・モンスターの一覧は 共通(generator/static/common/dev-menu/。2026年12月14日)。
// ここは React の側が 読み書きする 通しの自動プレイの 状態だけ(撮影側 dev.js・共通パネル services.js と 同じ形)。

import { BASE_URL } from './integration';

// 通しの自動プレイ。/ と /battle/ は同じサーバーなので、sessionStorage で受け渡せる
export const AUTOPLAY_KEY = 'monjan-autoplay';

export interface Autoplay {
  on: boolean;
  /** 何周したか(ありがとう → タイトルで1増える) */
  loops: number;
  /** ゆっくり(子供の速さに近づける。timings.ts の AUTOPLAY_SLOW)。止めても 覚えておく */
  slow: boolean;
}

const AUTOPLAY_OFF: Autoplay = { on: false, loops: 0, slow: false };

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
    return { on: true, loops: Number.isInteger(value.loops) ? Number(value.loops) : 0, slow };
  } catch {
    return AUTOPLAY_OFF;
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
