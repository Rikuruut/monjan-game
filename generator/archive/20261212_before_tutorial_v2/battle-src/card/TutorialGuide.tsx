import { HAND_META } from '../components/HandIcon';
import { isJanken } from '../game/cards';
import { TUTORIAL_TURNS } from '../game/tutorial';
import type { CardBattleApi } from './useCardBattle';
import { PadText } from '../components/PadMark';

// 指南(1体目の はじめの2ターン。game/tutorial.ts)の 実況の札と 案内の1行。
// 実況の札:場の下の ひとこと の欄(高さ 66px)に収まる 1行。左に「れんしゅう 1/2」、右に いま何をしているか。
//   操作しない場面(相手のターン・こうげき・ドロー・合体)でも 何が起きているかを言う。じゃんけんの見せ場のあいだは 出さない。
//   見た目は cardbattle.css の .cb-tutorial
// 案内の1行:手札のゾーンの上のふちに、押すボタンだけを 大きく出す(指南のあいだは 説明パネルを出さない。HandGuide.tsx)
// 相手の手札の札:「▲ チョキ だけ!」(CardBattle.tsx の CpuHand の 右下の角。tutorialCpuTip)

/** 実況の札の文言(指南でないとき・出さない場面は null。そのときは これまでの 場の ひとこと) */
export function tutorialCaption(battle: CardBattleApi): string | null {
  const { tutorial, view, cpuStep, items, guideIndex, notice, clash, pairs, turnBanner } = battle;
  if (!tutorial) return null;
  const play = HAND_META[tutorial.play].label;
  const cpu = HAND_META[tutorial.cpu].label;
  switch (view) {
    case 'cpu-turn':
      return cpuStep === 'think' ? 'あいてが カードを えらんでいるよ' : 'あいては カードを ふせたよ';
    case 'player': {
      // 「あなたの ターン!」の あいだは これまでの ひとこと
      if (turnBanner || guideIndex < 0) return null;
      const target = items[guideIndex];
      if (target?.kind === 'merge') return `${play} 2まいを がったい しよう！`;
      // 合体したあとのターン:★の ついた名前で(つよく なったのが わかる)
      if (tutorial.merge && target?.kind === 'card' && isJanken(target.card)) return `${play}★${target.card.star} で ${cpu} に かとう！`;
      return `${play} で ${cpu} に かとう！`;
    }
    case 'notice':
      return notice?.type === 'merge' ? 'がったい！ つよく なった！' : null;
    case 'attack':
    case 'damage':
      return clash?.winner === 'player' ? 'かった！ あいてに こうげき！' : null;
    case 'draw':
      return pairs.length > 0 ? 'おなじ カードが 2まい に なった！' : 'カードを 1まい ひいたよ';
    default:
      return null;
  }
}

/** 相手の手札の よこの札(指南のあいだ:「チョキ だけ!」。出さないときは null) */
export function tutorialCpuTip(battle: CardBattleApi): string | null {
  const { tutorial, view } = battle;
  if (!tutorial || !['cpu-turn', 'player', 'notice'].includes(view)) return null;
  return `${HAND_META[tutorial.cpu].label} だけ！`;
}

/** 押し方の吹き出し(光るカードの真上)の文言。指南でないときは null */
export function tutorialGuideLine(battle: CardBattleApi): string | null {
  const { tutorial, guideIndex, items, cursor, armed, view } = battle;
  if (!tutorial || view !== 'player' || guideIndex < 0) return null;
  const target = items[guideIndex];
  // カーソルが ほかにあるとき:カーソルから見て どちらへ動かすか
  if (cursor !== guideIndex) return `${guideIndex < cursor ? '◀' : '▶'} で ここへ！`;
  if (!armed) return '● を おしてね';
  return target?.kind === 'merge' ? 'もういちど ● で がったい！' : 'もういちど ● で だす！';
}

/**
 * 押し方の吹き出し:指南で えらばせる カード・がったいの枠 の 真上に出す(しっぽが カードを指す)。
 * カードの中の要素なので、浮く・傾く ときも 一緒に動く。違うところで 決定を押すと ゆれる
 */
export function TutorialPressTip({ battle }: { battle: CardBattleApi }) {
  const text = tutorialGuideLine(battle);
  if (!text) return null;
  const armed = battle.armed && battle.cursor === battle.guideIndex;
  return (
    <span
      key={`${text}-${battle.tutorialNudge}`}
      className={`cb-press-tip${armed ? ' cb-press-tip--armed' : ''}${battle.tutorialNudge > 0 ? ' cb-press-tip--nudge' : ''}`}
      role="status"
      aria-live="polite"
      data-testid="tutorial-press-tip"
    >
      <PadText text={text} />
    </span>
  );
}

// 実況の字の大きさ:札が 場の列(幅 700px。札の左の「れんしゅう」と 余白で 約 200px)に1行で収まる大きさ(上限 30px)
function captionSize(text: string): number {
  return Math.min(30, Math.floor(480 / Math.max(1, [...text].length)));
}

/** 実況の札(違うところで 決定を押すと ゆれる:key に nudge を入れて 出しなおす) */
export function TutorialBubble({ battle, text }: { battle: CardBattleApi; text: string }) {
  const step = Math.min(TUTORIAL_TURNS, Math.max(1, battle.state.turn));
  return (
    <div
      key={`${text}-${battle.tutorialNudge}`}
      className={`cb-tutorial${battle.tutorialNudge > 0 ? ' cb-tutorial--nudge' : ''}`}
      role="status"
      aria-live="assertive"
      data-testid="tutorial-bubble"
    >
      <span className="cb-tutorial__badge">れんしゅう {step}/{TUTORIAL_TURNS}</span>
      <strong className="cb-tutorial__main" style={{ fontSize: `${captionSize(text)}px` }}>{text}</strong>
    </div>
  );
}
