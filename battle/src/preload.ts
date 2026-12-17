import { HAND_META } from './components/HandIcon';
import { TITLE_LOGO_PATH } from './components/Scenery';
import { getAttributeTheme } from './attributes';
import { preloadStyleArt } from './BattleEffects';
import { attackStyleOf } from './card/attackStyle';
import { prepareMashSprites } from './card/mashEnergyRenderer';
import type { Monster } from './types';
import type { GameData } from './data/loadGameData';
import { assetUrl } from './integration';

// バトルで使う大きな絵を、先に読んで展開しておく(召喚・じゃんけん・背景が出た瞬間に、読みこみで止まらないように)。
// ゲームの進み方は待たない(読めなくても、出たときに読むだけ)
const BATTLE_BACKGROUND = assetUrl('/backgrounds/card-table-battle.png');

// 同じページで複数の場面が使う画像の取得と展開を共有。失敗時は次の要求で取り直す。
const decoded = new Map<string, Promise<void>>();
export function preloadImage(url: string): Promise<void> {
  if (typeof Image === 'undefined') return Promise.resolve();
  const cached = decoded.get(url);
  if (cached) return cached;
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  if (typeof img.decode !== 'function') return Promise.resolve();
  const loading = img.decode().catch(error => {
    decoded.delete(url);
    throw error;
  });
  decoded.set(url, loading);
  return loading;
}

export function preloadImages(urls: string[]): Promise<void> {
  return Promise.allSettled(urls.map(preloadImage)).then(() => undefined);
}

/** 最初の遊び方で使う手だけを待ち、残りは説明中に展開する。 */
export function preloadBattleImages(data: GameData) {
  const hands = preloadImages(Object.values(HAND_META).map((meta) => meta.image));
  const monsters = [data.player.image, data.cpu.image, data.practiceCpu.image];
  void preloadImages([...new Set([...monsters, BATTLE_BACKGROUND, TITLE_LOGO_PATH,
    assetUrl('/assets/packs/pack-mascot.webp'), assetUrl('/assets/card-mark.png')])]);
  return hands;
}

/** 説明中に自分と1体目、対戦中にボスの分だけを用意する。 */
export function prepareFighter(monster: Monster, player = false) {
  const theme = getAttributeTheme(monster.attribute);
  preloadStyleArt(attackStyleOf(monster), theme, player);
  prepareMashSprites(theme);
}
