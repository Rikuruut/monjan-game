import { HAND_META } from '../components/HandIcon';
import { GUIDE_NAME, GuideMascot, plainText, TypedText, useTypewriter } from '../components/GuideMascot';
import { isJanken } from '../game/cards';
import { TUTORIAL_TURNS } from '../game/tutorial';
import type { CardBattleApi } from './useCardBattle';
import { TUTORIAL_CHAR_MS } from '../timings';

// 指南(1体目の はじめの2ターン。game/tutorial.ts)の 画面。2026年12月12日に 作り直した(依頼者と決めた):
// 文化祭で 子供が 指南の字を 読まずに スタッフの口の説明で 遊んでいた(字が 3か所に分かれ・ふだんの札と 同じ見た目・金が 多すぎた)。
// そこで 導入の 案内役 モンモンが 左下から 短く話す(字は この吹き出し 1か所だけ)。押させる カードは 水色の ▼ で さす。
// 指南の色は 水色(--guide。カーソルの 金と 分ける):吹き出しの ふち・押させるカードの光・矢印・相手の手札の ふち・スキルの スポットライト。
// 見た目は cardbattle.css の .cb-monmon*

/** モンモンの セリフ(指南でないとき・話さない場面は null)。[ ] の語は 色を変える・\n で 改行・◀ ● ▶ は ボタンの しるし */
export function tutorialLine(battle: CardBattleApi): string | null {
  const { tutorial, view, cpuStep, items, guideIndex, cursor, armed, notice, clash } = battle;
  // 指南が終わった ターンの はじめ(state は もう 指南の外)
  if (view === 'notice' && notice?.type === 'tutorial-end') return 'ここからは じぶんで\nやってみよう！';
  if (!tutorial) return null;
  const play = HAND_META[tutorial.play].label;
  const cpu = HAND_META[tutorial.cpu].label;
  switch (view) {
    case 'cpu-turn':
      return cpuStep === 'think' ? 'あいてが カードを\nえらんでいるよ…' : `あいての てふだは\n[${cpu}] だけ！`;
    case 'player': {
      const target = guideIndex >= 0 ? items[guideIndex]?.card : undefined;
      // 合体したあとのターン:★の ついた名前で(つよく なったのが わかる)
      const name = tutorial.merge && target && isJanken(target) ? `${play}★${target.star}` : play;
      if (guideIndex >= 0 && cursor !== guideIndex) return `[${cpu}] には [${name}] で かてる！\n${guideIndex < cursor ? '◀' : '▶'} で [${name}] へ`;
      if (!armed) return `[${name}] で かとう！\n● を おしてね`;
      return 'カードが うかんだ！\nもういちど ● で だすよ';
    }
    case 'notice':
      return notice?.type === 'merge' ? 'おなじ カードが 2まい！\n[がったい] して ★が ふえた！' : null;
    case 'attack':
      return clash?.winner === 'player' ? 'かった！\n⚔ の かずだけ つよい こうげき！' : null;
    case 'damage':
      return clash?.winner === 'player' ? 'あいての HP が へった！\n0 に したら かち！' : null;
    case 'draw':
      return 'まいターン やまふだから\nカードを ひくよ';
    default:
      // じゃんけんの見せ場・カットインの あいだは 話さない(画面の まんなかを 見てほしい)
      return null;
  }
}

/** 相手の手札を 水色の ふちで 示すか(指南の 相手のターン・自分のターン) */
export function tutorialCpuFocus(battle: CardBattleApi): boolean {
  return battle.tutorial !== null && ['cpu-turn', 'player'].includes(battle.view);
}

/** 押させる カードの真上の 水色の ▼(決定の1回目のあとは「● もういちど!」の札に かわるので 出さない) */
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
 * モンモンと 吹き出し(左下)。モンモンは 指南のあいだ ずっと出し、吹き出しは 話す場面だけ。セリフは 1文字ずつ。
 * 違うところで 決定を押すと 吹き出しが ゆれる(key に nudge)。吹き出しの 上のふちに「れんしゅう 1/2」
 */
export function TutorialGuideSpeech({ battle }: { battle: CardBattleApi }) {
  const line = tutorialLine(battle);
  // 戦闘の場面は 短い(命中 約1秒・合体 1.5秒)ので、導入より 速く 出す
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
