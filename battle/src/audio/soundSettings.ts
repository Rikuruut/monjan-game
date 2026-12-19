/**
 * 同じタブの 音の設定(消音・BGM の大きさ・効果音の大きさ。2026年12月18日。design/staff-menu-review.md の 中3)。
 *
 * それまでは ページを 移るたびに(タイトル → 撮影 → バトル → タイトル)既定の 音オン・55%・90% に もどっていた。
 * sessionStorage に 残し、バトル(useGameSound)と 撮影ページ(generator/static/common/sound.js)が はじめに 読む。
 * キーと 形は 2つの ページで 同じ:{ enabled, bgm, sfx }(bgm・sfx は 0〜1。既定は 0.55・0.9)。
 * 体験の 種類(スタッフ操作)とは 別に 残す(体験は 毎回 フル体験に もどるが、音の設定は タブを 閉じるまで 続く)。
 */
export const SOUND_SETTINGS_KEY = 'monjan-sound-v1';

export interface SoundSettings {
  enabled: boolean;
  /** BGM の大きさ(0〜1。曲ごとの 係数に かける) */
  bgm: number;
  /** 効果音の大きさ(0〜1) */
  sfx: number;
}

export const DEFAULT_SOUND_SETTINGS: SoundSettings = { enabled: true, bgm: 0.55, sfx: 0.9 };

function storage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try { return window.sessionStorage; } catch { return null; }
}

function level(value: unknown, fallback: number): number {
  const n = Number(value);
  return typeof value === 'number' && Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : fallback;
}

/** 残っている 設定(なければ・読めなければ 既定) */
export function readSoundSettings(): SoundSettings {
  const s = storage();
  if (!s) return { ...DEFAULT_SOUND_SETTINGS };
  try {
    const raw = s.getItem(SOUND_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SOUND_SETTINGS };
    const value = JSON.parse(raw) as Partial<SoundSettings> | null;
    if (!value || typeof value !== 'object') return { ...DEFAULT_SOUND_SETTINGS };
    return {
      enabled: value.enabled !== false,
      bgm: level(value.bgm, DEFAULT_SOUND_SETTINGS.bgm),
      sfx: level(value.sfx, DEFAULT_SOUND_SETTINGS.sfx),
    };
  } catch {
    return { ...DEFAULT_SOUND_SETTINGS };
  }
}

/** 設定を 残す(残せなくても 音の 操作は 続ける) */
export function saveSoundSettings(settings: SoundSettings) {
  const s = storage();
  if (!s) return;
  const value: SoundSettings = {
    enabled: settings.enabled,
    bgm: level(settings.bgm, DEFAULT_SOUND_SETTINGS.bgm),
    sfx: level(settings.sfx, DEFAULT_SOUND_SETTINGS.sfx),
  };
  try { s.setItem(SOUND_SETTINGS_KEY, JSON.stringify(value)); } catch { /* 残せなくても よい */ }
}
