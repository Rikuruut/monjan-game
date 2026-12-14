import { HAND_META } from '../components/HandIcon';
import { GUIDE_NAME, GuideMascot, plainText, TypedText, useTypewriter } from '../components/GuideMascot';
import { isJanken } from '../game/cards';
import { CardView } from './CardView';
import { TUTORIAL_DRAW, TUTORIAL_TURNS } from '../game/tutorial';
import type { CardBattleApi } from './useCardBattle';
import { TUTORIAL_CHAR_MS } from '../timings';

/** モンモンの セリフ(指南でないとき・話さない場面は null)。[ ] の語は 色を変える・\n で 改行・◀ ● ▶ は ボタンの しるし */
export function tutorialLine(battle: CardBattleApi): string | null {
  const { tutorial, view, cpuStep, items, guideIndex, armed, notice, clash } = battle;
  // 指南が終わった ターンの はじめ(state は もう 指南の外)
  if (view === 'notice' && notice?.type === 'tutorial-end') return 'ここからは 自分で\nやってみよう！';
  if (!tutorial) return null;
  const play = HAND_META[tutorial.play].label;
  const cpu = HAND_META[tutorial.cpu].label;
  switch (view) {
    case 'cpu-turn':
      return cpuStep === 'think' ? '相手が カードを\n選んでいるよ…' : `相手の 手札は\n[${cpu}] だけ！`;
    case 'player': {
      const target = guideIndex >= 0 ? items[guideIndex]?.card : undefined;
      // 合体したあとのターン:★の ついた名前で(つよく なったのが わかる)
      const name = tutorial.merge && target && isJanken(target) ? `${play}★${target.star}` : play;
      if (!armed) return `[${name}] で 勝とう！\n● を 押してね`;
      return 'カードが 浮かんだ！\nもう一度 ● で 出すよ';
    }
    case 'notice':
      return notice?.type === 'merge' ? '同じ手で ★の数も 同じなら\n2枚が 自動で [合体]！' : null;
    case 'reveal':
    case 'attack':
      return clash?.winner === 'player' ? `[${play}] は [${cpu}] に 勝つよ！` : null;
    case 'damage':
      return clash?.winner === 'player' ? '勝つと 相手の HP が へるよ！\n相手の HP を 0 にしたら 勝ち！' : null;
    case 'draw':
      return '山札から [パー★1] を 引いたよ！\n手札の パー★1 と 同じだね';
    default:
      // じゃんけんの見せ場・カットインの あいだは 話さない(画面の まんなかを 見てほしい)
      return null;
  }
}

/** 相手の手札を 水色の ふちで 示すか(指南の 相手のターン) */
export function tutorialCpuFocus(battle: CardBattleApi): boolean {
  return battle.tutorial !== null && battle.view === 'cpu-turn';
}

/** 押させる カードの 水色の ▼(決定の1回目のあとは モンモンが 次の操作を案内する) */
export function TutorialPointer({ battle }: { battle: CardBattleApi }) {
  const { guideIndex, cursor, armed, view } = battle;
  if (view !== 'player' || guideIndex < 0 || (armed && cursor === guideIndex)) return null;
  return <span className="cb-monmon-pointer" aria-hidden="true" data-testid="tutorial-pointer">▼</span>;
}

/** モンモンを出すか(指南の ターン と、指南が終わった ひとこと) */
export function tutorialGuideShown(battle: CardBattleApi): boolean {
  return battle.tutorial !== null || (battle.view === 'notice' && battle.notice?.type === 'tutorial-end');
}

export function TutorialGuideSpeech({ battle }: { battle: CardBattleApi }) {
  const line = tutorialLine(battle);
  // 字送りは 導入と 同じ速さ(指南の場面は useCardBattle.ts の tutorialHold で 長めに 見せる)
  const typer = useTypewriter(line ?? '', TUTORIAL_CHAR_MS);
  if (!tutorialGuideShown(battle)) return null;
  const merged = battle.view === 'notice' && battle.notice?.type === 'merge' ? battle.notice.cards[0] : null;
  const focus = !battle.tutorial || battle.view === 'player' || Boolean(merged) ||
    (battle.view === 'cpu-turn' && battle.state.turn === 1);
  const step = Math.min(TUTORIAL_TURNS, Math.max(1, battle.state.turn));
  return (
    <div className={focus ? 'cb-monmon cb-monmon--focus' : 'cb-monmon'} data-testid="tutorial-guide">
      <div className="cb-monmon__heading">
        {battle.tutorial ? <>チュートリアル中 <span>れんしゅう {step}/{TUTORIAL_TURNS}</span></> : 'チュートリアル クリア！'}
      </div>
      <GuideMascot talking={Boolean(line) && typer.typing} className="cb-monmon__mascot" testId="tutorial-guide-mascot" />
      {line && <div
        className={merged ? 'cb-monmon__speech cb-monmon__speech--merge' : 'cb-monmon__speech'}
        role="status"
        aria-live="polite"
        aria-label={plainText(line).replace('\n', ' ')}
      >
        <span className="cb-monmon__name">{GUIDE_NAME}</span>
        <p className="cb-monmon__text" data-testid="tutorial-line">
          <TypedText text={line} shown={focus ? line.length : typer.shown} />
        </p>
        {merged && <div className="cb-monmon__merge">
          <div className="cb-monmon__equation" data-testid="tutorial-merge">
            <CardView card={TUTORIAL_DRAW} size="field" /> ＋ <CardView card={TUTORIAL_DRAW} size="field" />
            → <CardView card={merged} size="field" />
          </div>
          <strong>★が 増えて、こうげきが 強くなるよ！</strong>
        </div>}
      </div>}
    </div>
  );
}
