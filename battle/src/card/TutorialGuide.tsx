import { HAND_META } from '../components/HandIcon';
import { PadText } from '../components/PadMark';
import { cx } from '../cx';
import { GUIDE_NAME, GuideMascot, plainText, TypedText, useTypewriter } from '../components/GuideMascot';
import { isJanken } from '../game/cards';
import { CardView } from './CardView';
import { TUTORIAL_DRAW, TUTORIAL_TURNS } from '../game/tutorial';
import type { CardBattleApi } from './useCardBattle';
import { TUTORIAL_CHAR_MS } from '../timings';
import { FuriganaText } from '../components/Furigana';

/** モンモンの セリフ(指南でないとき・話さない場面は null)。[ ] の語は 色を変える・\n で 改行・◀ ● ▶ は ボタンの しるし */
export function tutorialLine(battle: CardBattleApi): string | null {
  const { tutorial, view, cpuStep, items, guideIndex, armed, notice, clash } = battle;
  if (!tutorial) return null;
  const seal = tutorial.seal && HAND_META[tutorial.seal].label;
  const play = HAND_META[tutorial.play].label;
  const cpu = HAND_META[tutorial.cpu].label;
  switch (view) {
    case 'cpu-turn':
      if (tutorial.merge) return '相手の 手札を 見てみよう！\n何を 出すかな？';
      if (seal) return '相手は [グー] と [パー] を\n持っているよ！';
      return cpuStep === 'think' ? '相手が カードを\n選んでいるよ…' : `相手の 手札は\n[${cpu}] だけ！`;
    case 'player': {
      if (seal && !battle.state.cpu.sealedHand) {
        if (armed) return 'どの手が 止まるかは お楽しみ！\nもう一度 ● で [ふうじて]！';
        return '[ふうじて] は このターンだけ\n相手の 手を 1種類 止めるよ！\n● で えらぼう！';
      }
      if (armed) return 'カードが 浮かんだ！\nもう一度 ● で 出すよ';
      const target = items[guideIndex]?.card;
      if (seal) return `相手が 出せるのは [${cpu}] だけ！\n[${play}] で 勝てるよ！\n● で えらぼう！`;
      if (tutorial.merge && target && isJanken(target)) return `[${play}★${target.star}] を 出してみよう！\n● を 押してね`;
      return `[${play}] で 勝とう！\n● を 押してね`;
    }
    case 'notice':
      if (notice?.type === 'seal') return `[${HAND_META[notice.hand].label}] を ふうじた！\nくさりの 手は 今は 出せないよ！`;
      return notice?.type === 'merge' ? '同じ手で ★の数も 同じなら\n2枚が 自動で [合体]！' : null;
    case 'reveal':
    case 'attack':
      if (seal) return null;
      if (clash?.winner === 'rendan') {
        if (view === 'reveal') return '同じ手なら ★が 多い方の 勝ち！\n今回は ★も 同じ！ [れんだ] で 勝負！\nどのボタンでも たくさん 押そう！';
        return battle.mashAssist ? 'いっしょに 勝ったよ！' : 'れんだの 勝ち！';
      }
      return clash?.winner === 'player' ? `[${play}] は [${cpu}] に 勝つよ！` : null;
    case 'damage':
      if (clash?.winner === 'rendan') return '[パー★2] で 大ダメージ！\nつぎは とどめだ！';
      return clash?.winner === 'player' ? '勝つと 相手の HP が へるよ！\n相手の HP を 0 にしたら 勝ち！' : null;
    case 'draw':
      if (seal) return 'スキル [ふうじて] を 引いたよ！';
      return '山札から [パー★1] を 引いたよ！\n手札の パー★1 と 同じだね';
    default:
      // じゃんけんの見せ場・カットインの あいだは 話さない(画面の まんなかを 見てほしい)
      return null;
  }
}

/** 相手の手札を 水色の ふちで 示すか(指南の 相手のターン) */
export function tutorialCpuFocus(battle: CardBattleApi): boolean {
  return battle.tutorial !== null && (battle.view === 'cpu-turn' ||
    (battle.view === 'notice' && battle.notice?.type === 'seal'));
}

/** 押させる カードの 水色の ▼(決定の1回目のあとは モンモンが 次の操作を案内する) */
export function TutorialPointer({ battle }: { battle: CardBattleApi }) {
  const { guideIndex, cursor, armed, view } = battle;
  if (view !== 'player' || guideIndex < 0 || (armed && cursor === guideIndex)) return null;
  return <span className="cb-monmon-pointer" aria-hidden="true" data-testid="tutorial-pointer">▼</span>;
}

export function TutorialGuideSpeech({ battle }: { battle: CardBattleApi }) {
  const line = tutorialLine(battle);
  // 字送りは 導入と 同じ速さ(指南の場面は useCardBattle.ts の tutorialHold で 長めに 見せる)
  const typer = useTypewriter(line ?? '', TUTORIAL_CHAR_MS);
  if (!battle.tutorial) return null;
  const tie = battle.view === 'reveal' && battle.clash?.winner === 'rendan';
  const merged = battle.view === 'notice' && battle.notice?.type === 'merge' ? battle.notice.cards[0] : null;
  const focus = tie || battle.view === 'player' || Boolean(merged) ||
    (battle.view === 'cpu-turn' && battle.state.turn === 1);
  const step = Math.min(TUTORIAL_TURNS, Math.max(1, battle.state.turn));
  return (
    <div className={focus ? 'cb-monmon cb-monmon--focus' : 'cb-monmon'} data-testid="tutorial-guide">
      <div className="cb-monmon__heading">
        <FuriganaText text="チュートリアル中" /> <span>れんしゅう {step}/{TUTORIAL_TURNS}</span>
      </div>
      {tie && <strong className="cb-monmon__tie">あいこ！</strong>}
      {!(battle.tutorial.seal && !line) && <GuideMascot talking={Boolean(line) && typer.typing} className="cb-monmon__mascot" testId="tutorial-guide-mascot" />}
      {line && <div
        className={cx('cb-monmon__speech', merged && 'cb-monmon__speech--merge', battle.tutorialSkippable && 'cb-monmon__speech--next')}
        role="status"
        aria-live="polite"
        aria-label={plainText(line).replace('\n', ' ')}
        // 会場の ボタン(● / ▶)のほか、吹き出しを 押しても つぎへ(useCardBattle.ts の scheduleLesson)
        onClick={battle.tutorialSkippable ? () => battle.skipTutorialWait() : undefined}
      >
        <span className="cb-monmon__name">{GUIDE_NAME}</span>
        <p className="cb-monmon__text" data-testid="tutorial-line">
          <TypedText text={line} shown={focus || battle.notice?.type === 'seal' ? line.length : typer.shown} furigana />
        </p>
        {merged && <div className="cb-monmon__merge">
          <div className="cb-monmon__equation" data-testid="tutorial-merge">
            <CardView card={TUTORIAL_DRAW} size="field" /> ＋ <CardView card={TUTORIAL_DRAW} size="field" />
            → <CardView card={merged} size="field" />
          </div>
          <strong><FuriganaText text="★が 増えて、こうげきが 強くなるよ！" /></strong>
        </div>}
        {battle.tutorialSkippable && <span className="cb-monmon__next" data-testid="tutorial-next"><PadText text="● つぎへ" /></span>}
      </div>}
    </div>
  );
}
