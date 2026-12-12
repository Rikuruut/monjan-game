import { HAND_META } from '../components/HandIcon';
import { GUIDE_NAME, GuideMascot, plainText, TypedText, useTypewriter } from '../components/GuideMascot';
import { isJanken } from '../game/cards';
import { TUTORIAL_TURNS } from '../game/tutorial';
import type { CardBattleApi } from './useCardBattle';
import { TUTORIAL_CHAR_MS } from '../timings';

// 指南(1体目の はじめの2ターン。game/tutorial.ts)の 画面。2026年12月12日に 作り直した(依頼者と決めた):
// 文化祭で 子供が 指南の字を 読まずに スタッフの口の説明で 遊んでいた(字が 3か所に分かれ・ふだんの札と 同じ見た目・金が 多すぎた)。
// そこで 導入の 案内役 モンモンが 場の下で 吹き出しと いっしょに 短く話す(字は この吹き出し 1か所だけ)。押させる カードは 水色の ▼ で さす。
// 指南の色は 水色(--guide。カーソルの 金と 分ける):吹き出しの ふち・押させるカードの光・矢印・相手の手札の ふち・スキルの スポットライト。
// 見た目は cardbattle.css の .cb-monmon*

/** モンモンの セリフ(指南でないとき・話さない場面は null)。[ ] の語は 色を変える・\n で 改行・◀ ● ▶ は ボタンの しるし */
export function tutorialLine(battle: CardBattleApi): string | null {
  const { tutorial, view, cpuStep, items, guideIndex, cursor, armed, notice, clash } = battle;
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
      if (guideIndex >= 0 && cursor !== guideIndex) return `[${cpu}] には [${name}] で 勝てる！\n${guideIndex < cursor ? '◀' : '▶'} で [${name}] へ`;
      if (!armed) return `[${name}] で 勝とう！\n● を 押してね`;
      return 'カードが 浮かんだ！\nもう一度 ● で 出すよ';
    }
    case 'notice':
      return notice?.type === 'merge' ? '同じ カードが 2枚！\n[合体] して ★が 増えた！' : null;
    case 'reveal':
    case 'attack':
      return clash?.winner === 'player' ? `[${play}] は [${cpu}] に 勝つよ！` : null;
    case 'damage':
      return clash?.winner === 'player' ? '勝つと こうげき！\n相手の HP を 0 にしたら 勝ち！' : null;
    case 'draw':
      return '毎ターン 山札から\nカードを 1枚 引くよ';
    default:
      // じゃんけんの見せ場・カットインの あいだは 話さない(画面の まんなかを 見てほしい)
      return null;
  }
}

/** 相手の手札を 水色の ふちで 示すか(指南の 相手のターン・自分のターン) */
export function tutorialCpuFocus(battle: CardBattleApi): boolean {
  return battle.tutorial !== null && ['cpu-turn', 'player'].includes(battle.view);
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

/**
 * モンモンと 吹き出し(場の下。モンモンが 吹き出しの 左はしに 立つ)。モンモンは 指南のあいだ ずっと出し、吹き出しは 話す場面だけ。セリフは 1文字ずつ。
 * 違うところで 決定を押すと 吹き出しが ゆれる(key に nudge)。吹き出しの 上のふちに「れんしゅう 1/2」
 */
export function TutorialGuideSpeech({ battle }: { battle: CardBattleApi }) {
  const line = tutorialLine(battle);
  // 字送りは 導入と 同じ速さ(指南の場面は useCardBattle.ts の tutorialHold で 長めに 見せる)
  const typer = useTypewriter(line ?? '', TUTORIAL_CHAR_MS);
  if (!tutorialGuideShown(battle)) return null;
  const step = Math.min(TUTORIAL_TURNS, Math.max(1, battle.state.turn));
  return (
    <div className="cb-monmon" data-testid="tutorial-guide">
      <GuideMascot talking={Boolean(line) && typer.typing} className="cb-monmon__mascot" testId="tutorial-guide-mascot" />
      {line && <div
        key={battle.tutorialNudge}
        className={`cb-monmon__speech${battle.tutorialNudge > 0 ? ' cb-monmon__speech--nudge' : ''}`}
        role="status"
        aria-live="polite"
        aria-label={plainText(line).replace('\n', ' ')}
      >
        <span className="cb-monmon__name">{GUIDE_NAME}{battle.tutorial && <small>れんしゅう {step}/{TUTORIAL_TURNS}</small>}</span>
        <p className="cb-monmon__text" data-testid="tutorial-line">
          <TypedText text={line} shown={typer.shown} />
        </p>
      </div>}
    </div>
  );
}
