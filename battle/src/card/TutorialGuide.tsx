import { HAND_META } from '../components/HandIcon';
import type { CardBattleApi } from './useCardBattle';

// 指南(1体目の はじめの2ターン。game/tutorial.ts)の 吹き出しと 案内の1行。
// 吹き出しは 場の下の ひとこと の欄に出す(手札が浮く高さ・相手の手札と 重ならない)。見た目は cardbattle.css の .cb-tutorial
//   ターン1:あいては チョキ だけ → グー を えらんで だす
//   ターン2:パー★1 が2枚 → がったい → パー★2 を だす

export interface TutorialCopy {
  main: string;
  sub: string;
}

/** 吹き出しの文言(指南でないとき・手札をえらんでいないときは null) */
export function tutorialCopy(battle: CardBattleApi): TutorialCopy | null {
  const { tutorial, guideIndex, items, view } = battle;
  if (!tutorial || view !== 'player' || guideIndex < 0) return null;
  const play = HAND_META[tutorial.play].label;
  const cpu = HAND_META[tutorial.cpu].label;
  if (items[guideIndex]?.kind === 'merge') {
    return { main: 'おなじ カード 2まいで がったい！', sub: `${play}の ★が ふえて つよく なるよ` };
  }
  return { main: `${play} で ${cpu} に かとう！`, sub: `あいては ${cpu} しか もっていないよ` };
}

/** 案内の1行(手札のゾーンの上のふち)の 指南の文言(指南でないときは null。HandGuide.tsx の handGuide が先に見る) */
export function tutorialGuideLine(battle: CardBattleApi): string | null {
  const { tutorial, guideIndex, items, cursor, armed, view } = battle;
  if (!tutorial || view !== 'player' || guideIndex < 0) return null;
  const target = items[guideIndex];
  const name = target?.kind === 'merge' ? 'がったい' : HAND_META[tutorial.play].label;
  if (cursor !== guideIndex) return `${guideIndex < cursor ? '◀' : '▶'} で 「${name}」を えらぼう`;
  if (!armed) return '● を おしてね';
  return target?.kind === 'merge' ? '● もういちど で がったい！' : '● もういちど で だす！';
}

/** 吹き出し(違うところで 決定を押すと はずむ:key に nudge を入れて 出しなおす) */
export function TutorialBubble({ battle }: { battle: CardBattleApi }) {
  const copy = tutorialCopy(battle);
  if (!copy) return null;
  return (
    <div
      key={`${copy.main}-${battle.tutorialNudge}`}
      className={`cb-tutorial${battle.tutorialNudge > 0 ? ' cb-tutorial--nudge' : ''}`}
      role="status"
      aria-live="assertive"
      data-testid="tutorial-bubble"
    >
      <span className="cb-tutorial__badge" aria-hidden="true">ヒント</span>
      <strong className="cb-tutorial__main">{copy.main}</strong>
      <span className="cb-tutorial__sub">{copy.sub}</span>
    </div>
  );
}
