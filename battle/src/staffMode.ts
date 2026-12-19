// 展示スタッフの操作(F2。2026年12月17日。design/staff-menu.md)で 選ぶ「今回の体験」と、ページを またぐ 引き継ぎ。
//
// - full(ふつう)/ cardOnly(カード作成のみ)/ battleOnly(バトルのみ・この子で もう一度)。今回の 体験の あいだだけ(メモリ)。
//   全体の 設定・サーバー・localStorage には 書かない。タイトルへ もどると full
// - 別の ページへ 移る 直前だけ、sessionStorage の 専用の キーに 行き先・用途・作品の ID・時刻を 置く(30秒)。
//   着いた ページは 1回だけ 取り出して 消す(React の 再描画・StrictMode で 2回 消費しない)。
//   形は 共通パネル(generator/static/common/staff-menu/staff.js の handoff)と 同じ。バトルの ページでは ここだけが 取り出す
// - URL の 目印(/battle/?staff=card・?staff=replay)と 引き継ぎが そろったときだけ 受け付ける(integration.ts の readLaunch)。
//   そろわない(期限切れ・再読み込み・履歴の 復元)ときは 特別な 操作を くり返さず 通常の タイトルへ

export type Experience = 'full' | 'cardOnly' | 'battleOnly';

/** 引き継ぎの 用途:make = 撮影ページで カード作成のみを 始める / card = カードゲットを 見せる / replay = 再戦を 始める */
export type StaffPurpose = 'make' | 'card' | 'replay';

export interface StaffHandoff {
  to: 'gen' | 'battle';
  purpose: StaffPurpose;
  id: string;
  at: number;
}

export const STAFF_HANDOFF_KEY = 'monjan-staff-handoff-v1';
export const STAFF_HANDOFF_TTL_MS = 30000;

/** 撮影ページ(カード作成のみ)・カードゲット・再戦の 目印つきの URL */
export const STAFF_MAKE_URL = '/?staff=make';
export function staffBattleUrl(base: string, purpose: 'card' | 'replay') {
  return `${base}?staff=${purpose}`;
}

function session(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/** 引き継ぎを 置く。置けなければ false(このブラウザでは 使えない) */
export function saveStaffHandoff(to: StaffHandoff['to'], purpose: StaffPurpose, id = '', storage: Storage | null = session()): boolean {
  if (!storage) return false;
  try {
    storage.setItem(STAFF_HANDOFF_KEY, JSON.stringify({ to, purpose, id, at: Date.now() }));
    return true;
  } catch {
    return false;
  }
}

/** 引き継ぎを 置けるか(体験を 選ぶ前に 確かめる) */
export function canSaveStaffHandoff(storage: Storage | null = session()): boolean {
  if (!storage) return false;
  try {
    storage.setItem(`${STAFF_HANDOFF_KEY}-probe`, '1');
    storage.removeItem(`${STAFF_HANDOFF_KEY}-probe`);
    return true;
  } catch {
    return false;
  }
}

// この ページで 1回だけ 取り出す(undefined = まだ)。2回目からは 同じ答え
let taken: StaffHandoff | null | undefined;

function parse(raw: string | null, now: number): StaffHandoff | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<StaffHandoff> | null;
    if (!value || typeof value !== 'object') return null;
    const age = now - Number(value.at);
    if (!(age >= 0 && age <= STAFF_HANDOFF_TTL_MS)) return null;
    if (value.to !== 'gen' && value.to !== 'battle') return null;
    if (value.purpose !== 'make' && value.purpose !== 'card' && value.purpose !== 'replay') return null;
    return { to: value.to, purpose: value.purpose, id: typeof value.id === 'string' ? value.id : '', at: Number(value.at) };
  } catch {
    return null;
  }
}

/**
 * この ページ宛ての 引き継ぎを 取り出して 消す。宛先・用途・期限(30秒)が 合わない・ID が いるのに ない ときは null。
 * 読んだら かならず 消す(合わなくても。古い 引き継ぎを 残さない)
 */
export function takeStaffHandoff(purpose: StaffPurpose, storage: Storage | null = session(), now = Date.now()): StaffHandoff | null {
  if (taken === undefined) {
    let raw: string | null = null;
    try {
      raw = storage?.getItem(STAFF_HANDOFF_KEY) ?? null;
      if (raw !== null) storage?.removeItem(STAFF_HANDOFF_KEY);
    } catch {
      raw = null;
    }
    taken = parse(raw, now);
  }
  const handoff = taken;
  if (!handoff || handoff.to !== 'battle' || handoff.purpose !== purpose) return null;
  if (purpose !== 'make' && !handoff.id) return null;
  return handoff;
}

/** テスト用:ページを 読み直したことにする */
export function resetStaffHandoffForTest() {
  taken = undefined;
}

/** 導入の 台詞を 体験に 合わせる(カード作成のみは バトルを 案内する 1枚を はぶく) */
export function introLinesFor<T extends { scene: string }>(lines: readonly T[], experience: Experience): readonly T[] {
  return experience === 'cardOnly' ? lines.filter((line) => line.scene !== 'battle') : lines;
}
