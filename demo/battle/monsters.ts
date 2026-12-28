import shark from '../../battle/public/data/monsters/cpu_shark_umbrella.json';
import lion from '../../battle/public/data/monsters/boss_lion_car.json';
import type { AttackStyle, Monster } from '@battle/types';
import { assetUrl } from './swap/integration';

// えらんだ たまごの中身は、えらぶ画面と同じ eggs.js から読む(もとの場所は 1つ上の階層から見たもの)
export interface Egg {
  id: string;
  animal: string; animalImage: string;
  object: string; objectImage: string;
  name: string; element: string; image: string; description: string;
  attack: number; hp: number; specialMove: string; attackStyle: AttackStyle;
}

declare global {
  interface Window {
    MONJAN_EGGS: Egg[];
    MONJAN_SITE: { portfolioUrl: string; from: string };
    monjanFonts?: (page: 'battle', limit?: number) => Promise<unknown>;   // ../src/fonts.js
  }
}

/** eggs.js に書いてある場所を、このページから見た場所にする */
export const upper = (path: string) => new URL('../' + path, document.baseURI).href;

export function findEgg(id: string | null): Egg | undefined {
  return window.MONJAN_EGGS?.find((egg) => egg.id === id);
}

export function toMonster(egg: Egg): Monster {
  return {
    id: egg.id,
    name: egg.name,
    source: { animal: egg.animal, object: egg.object },
    attribute: egg.element,
    attack: egg.attack * 1000 as Monster['attack'],
    hp: egg.hp * 1000 as Monster['hp'],
    description: egg.description,
    image: upper(egg.image),
    special_move: egg.specialMove,
    attack_style: egg.attackStyle,
  };
}

// 相手(仮。design/portfolio-demo.md の 6.)。攻撃の型は 絵に合わせて付ける(サメは かみつき・ブロロオンは 展示版と同じ)
const withStyle = (data: unknown, style: AttackStyle): Monster => {
  const monster = data as Monster;
  return { ...monster, image: assetUrl(monster.image), attack_style: style };
};
export const FIRST_OPPONENT = withStyle(shark, 'bite');
export const BOSS = withStyle({ ...lion, source: { ...lion.source, object: '車' } }, 'tackle');
