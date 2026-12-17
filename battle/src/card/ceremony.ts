import type { GameSound } from '../audio/gameAudio';

// 決着の演出(⑪。2026年12月13日。依頼者と決めた。試作は design/result-ceremony.html・仕様は design/result-ceremony.md)。
// 時刻は round-end に入った瞬間(命中を見せ終わったとき)を 0 とした ms。
// 進み方(完成・音・BGM)は useCeremonyPlayback.ts が この表で タイマーを積み、見た目の GSAP(RoundEndCeremony.tsx)も 同じ表を読む

/** next:次のラウンド(ボス)へ / clear:全ラウンドに 勝った(ボス撃破)/ lose:負け */
export type CeremonyKind = 'next' | 'clear' | 'lose';

/** 決着から 流す 勝ち・負けの曲(リザルトでも 頭から かけ直さずに つづける) */
export type CeremonyBgm = 'win' | 'lose';

/** 演出が 完成するまで(これより前に ● を押すと 完成の形へ飛ぶ) */
export const CEREMONY_MS: Record<CeremonyKind, number> = { next: 2100, clear: 4100, lose: 3300 };

/** 完成してから これだけ たつまでは ● を受けない(押しっぱなし・連打で 次の画面を 飛ばさない) */
export const CEREMONY_LOCK_MS = 500;

/** リザルト(表彰式)の 発表が 完成するまで(CardResultScreen。これより前の ● は 完成へ飛ぶだけ) */
export const RESULT_MS = 3000;

/** 効果音の 合図 */
export const CEREMONY_SOUNDS: Record<CeremonyKind, readonly { at: number; sound: GameSound }[]> = {
  next: [
    { at: 0, sound: 'ceremony-jingle' },
    { at: 500, sound: 'hop' },
    { at: 500, sound: 'confetti' },
    { at: 820, sound: 'hop' },
    { at: 1150, sound: 'title-slam' },
    { at: 1300, sound: 'boss-omen' },
  ],
  clear: [
    { at: 400, sound: 'ceremony-boom' },
    { at: 600, sound: 'firework' },
    { at: 1000, sound: 'firework' },
    { at: 1600, sound: 'firework' },
    { at: 1750, sound: 'title-slam' },
    { at: 2300, sound: 'firework' },
    { at: 2400, sound: 'crown' },
    { at: 2800, sound: 'shimmer' },
    { at: 3300, sound: 'chime' },
  ],
  lose: [
    { at: 0, sound: 'defeat-soft' },
    { at: 1500, sound: 'rise' },
    { at: 1800, sound: 'shimmer' },
    { at: 2100, sound: 'pop' },
    { at: 2550, sound: 'cheer' },
  ],
};

/** 曲の 合図(勝ちは ファンファーレ = win-bgm.mp3、負けは 起き上がるところから lose-bgm.mp3)。1戦目の勝ちは 戦闘の曲の まま */
export const CEREMONY_BGM: Record<CeremonyKind, { at: number; track: CeremonyBgm } | null> = {
  next: null,
  clear: { at: 600, track: 'win' },
  lose: { at: 1500, track: 'lose' },
};

/** ラウンドの終わりの 種類(行き先と 勝ち負けから。ラウンド番号は 決め打ちしない) */
export function ceremonyKind(result: 'win' | 'lose', destination: 'next-round' | 'clear' | 'defeat' | null): CeremonyKind {
  if (result === 'lose') return 'lose';
  return destination === 'next-round' ? 'next' : 'clear';
}
