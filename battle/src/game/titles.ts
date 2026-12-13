// 称号(⑪ 表彰式。2026年12月13日。依頼者と決めた。試作は design/result-ceremony.html・仕様は design/result-ceremony.md)。
// 戦い方に合わせて 勝っても 負けても かならず1つ以上 わたす。画面から独立した 純粋関数(テストは titles.test.ts)。
// 1試合だけの 表彰で、残さない(ランキング・印刷カードには 出さない)

/** 1試合の 自分の実績(戦いの中で useCardBattle.ts が 数える。相手の分は 数えない) */
export interface BattleAchievements {
  /** 連打勝負で MAX(logic.ts の MASH_MAX)に 届いた回数 */
  maxedMash: number;
  /** 合体で ★3 を 作った枚数(パック・ドローで 来た ★3 は 入らない) */
  mergedStar3: number;
  /** あるラウンドで のこり HP が 最大の 20% 以下(0 は のぞく)に なってから、そのラウンドに 勝った */
  comebackWin: boolean;
}

export const NO_ACHIEVEMENTS: BattleAchievements = { maxedMash: 0, mergedStar3: 0, comebackWin: false };

/** 称号を決めるのに 使うもの(実績 + 試合の結果) */
export interface TitleInput extends BattleAchievements {
  /** 全ラウンドに 勝った(ボスを たおした) */
  cleared: boolean;
  /** 必殺技を 出した(engine の finisherUsed。ラウンドを またいで 残る) */
  finisherUsed: boolean;
  /** 全ラウンドの 合計ターン */
  turns: number;
}

export type TitleKey = 'king' | 'comeback' | 'rendan' | 'finisher' | 'merge' | 'tough' | 'buddy';

/** メダルの まんなかの絵(card/ceremonyFx.tsx の Medal) */
export type TitleIcon = 'crown' | 'comeback' | 'rendan' | 'finisher' | 'merge' | 'tough' | 'buddy';

export interface TitleDef {
  key: TitleKey;
  name: string;
  message: string;
  icon: TitleIcon;
  /** メダルの面の色(明るい・まんなか・暗い)。台は どれも 金(勝ち負けで 品質に 差を つけない) */
  face: readonly [string, string, string];
  /** リボンの色(上・下) */
  ribbon: readonly [string, string];
}

/** ねばりづよいせんし の ターン数(仮。シミュレーションの 平均は 6.1〜7.2 ターン。長い試合だけ) */
export const TOUGH_TURNS = 10;
/** ぎゃくてんヒーロー の ピンチ(最大 HP の この割合 以下) */
export const COMEBACK_RATIO = 0.2;

/** 優先の順(はじめが メイン。ほかは「ほかにも ゲット!」に 小さく並べる) */
export const TITLE_DEFS: readonly TitleDef[] = [
  { key: 'king', name: 'モンじゃん王', message: 'ボスを たおした チャンピオン！', icon: 'crown', face: ['#fff3c4', '#ffc93a', '#b8700f'], ribbon: ['#e2354a', '#8e1020'] },
  { key: 'comeback', name: 'ぎゃくてんヒーロー', message: 'ピンチから かちあがったぞ！', icon: 'comeback', face: ['#ffe0e6', '#ff6d86', '#a8193a'], ribbon: ['#ff5a7a', '#a0123a'] },
  { key: 'rendan', name: 'れんだマスター', message: 'ものすごい れんだだったね！', icon: 'rendan', face: ['#ffe9c8', '#ff9a3a', '#b44a08'], ribbon: ['#ff8a1e', '#a83a06'] },
  { key: 'finisher', name: 'ひっさつマスター', message: 'ひっさつわざが きまったね！', icon: 'finisher', face: ['#efe2ff', '#9a6cf2', '#4a2196'], ribbon: ['#8e5cf0', '#3e1a86'] },
  { key: 'merge', name: 'がったいめいじん', message: 'つよい カードを つくったね！', icon: 'merge', face: ['#e2ffd6', '#6ccf4a', '#236b1a'], ribbon: ['#4cb43a', '#1f6a17'] },
  { key: 'tough', name: 'ねばりづよいせんし', message: 'さいごまで あきらめなかったね！', icon: 'tough', face: ['#dcefff', '#4a9cf0', '#164f86'], ribbon: ['#3a8fe8', '#163f7a'] },
  { key: 'buddy', name: 'モンスターのあいぼう', message: 'キミと モンスターは さいこうの コンビ！', icon: 'buddy', face: ['#ffe6f2', '#ff86bd', '#ad3a72'], ribbon: ['#ff7ab8', '#a8336c'] },
];

const EARNED: Record<Exclude<TitleKey, 'buddy'>, (input: TitleInput) => boolean> = {
  king: (input) => input.cleared,
  comeback: (input) => input.comebackWin,
  rendan: (input) => input.maxedMash > 0,
  finisher: (input) => input.finisherUsed,
  merge: (input) => input.mergedStar3 > 0,
  tough: (input) => input.turns >= TOUGH_TURNS,
};

/** 取れた称号を 優先の順で(かならず 1つ以上。何もなければ「モンスターのあいぼう」) */
export function judgeTitles(input: TitleInput): TitleDef[] {
  const earned = TITLE_DEFS.filter((title) => title.key !== 'buddy' && EARNED[title.key](input));
  return earned.length > 0 ? earned : TITLE_DEFS.filter((title) => title.key === 'buddy');
}

/** 逆転の ピンチ:0 より大きく、最大の 20% 以下(0 は 負けなので 入らない) */
export function isPinch(hp: number, maxHp: number): boolean {
  return hp > 0 && hp <= maxHp * COMEBACK_RATIO;
}

/**
 * 負けたときの モンモンの ことば(2行。戦績と 矛盾しない ものだけ)。
 * boss:最後のラウンド(ボス)で 負けた / defeated:たおした相手の数 / cpuHpRatio:相手の のこり HP の割合
 */
export function cheerLines({ boss, defeated, cpuHpRatio }: { boss: boolean; defeated: number; cpuHpRatio: number }): [string, string] {
  const close = cpuHpRatio <= 0.3;
  if (boss) {
    if (close) return ['あと すこしで ボスに かてたね！', 'つよい ボスに いどんだね！'];
    return ['ボスまで きたね！ すごい！', defeated >= 1 ? `${defeated}たいも たおしたね！` : 'つよい ボスに いどんだね！'];
  }
  if (close) return ['あと すこしだったね！', 'さいごまで がんばったね！'];
  return ['さいごまで がんばったね！', 'キミの モンスター かっこよかったよ！'];
}
