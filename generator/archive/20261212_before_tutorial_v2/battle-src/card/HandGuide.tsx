import type { CSSProperties } from 'react';
import { HandInfo } from './HandInfo';
import { tutorialGuideLine } from './TutorialGuide';
import { isStar3, skillBlockedReason, type CardBattleApi } from './useCardBattle';
import { PadText } from '../components/PadMark';

// 案内の1行:手札のゾーンの上のふちに、いま やることを大きく1行で出す(見た目は cardbattle.css の .cb-guide)。
// くわしい効果は 説明パネル(HandInfo.tsx)、ここは「どのボタンを押せばいいか」だけ

/** 案内の1行の文言(出さないときは null) */
export function handGuide(battle: CardBattleApi): string | null {
  const { state, view, items, cursor, armed } = battle;
  switch (view) {
    case 'cpu-turn':
      return 'あいての ばん… まってね';
    case 'draw':
      if (battle.drawnCards.some(isStar3)) return '★3 を ひいたよ！';
      return `カードを ${Math.max(1, battle.drawnCards.length)}まい ひいたよ！`;
    case 'rendan':
    case 'rendan-result':
      return 'どの ボタンでも れんだ！';
    case 'round-end':
      return battle.destination === 'next-round' ? '● で つぎの あいてへ！' : '● で つぎへ';
    case 'notice':
    // その時の説明 のあいだは 出さない
    case 'tutorial-tip':
      return null;
    case 'player':
      break;
    default:
      return 'しょうぶ！';
  }
  // 指南で えらばせているあいだは 出さない(押し方は 光るカードの真上の吹き出し。TutorialGuide.tsx の TutorialPressTip)
  if (tutorialGuideLine(battle)) return null;
  const item = items[cursor];
  if (item?.kind === 'card' && skillBlockedReason(state, item.card)) return 'この カードは いま つかえないよ';
  // 新しくペアができたターンの はじめ:合体できることを 知らせる(少しのあいだ)
  if (!armed && battle.mergeHint && item?.kind !== 'merge') return '✨ がったい できるよ！ ひだりはしを みてね';
  if (!armed) return '◀ ▶ で えらんで ● で けってい';
  if (item?.kind === 'merge') return '● もういちど で がったい！ ターンは つづくよ';
  if (item?.kind === 'card' && item.card.kind === 'skill') return '● を もういちど おすと つかうよ！';
  return '● を もういちど おすと だすよ！';
}

/**
 * 手札えらびの のこり時間:案内の1行の横の 細いバー(パック選びの バーと同じ見た目)。子供が焦らないよう 数字・色の変化・点滅は 付けない。
 * 減り方は CSS の animation。止まる(合体・スキルの演出)たびに key が変わり、使った分だけ 進めた位置(負の delay)から 出しなおす
 */
function HandTimer({ battle }: { battle: CardBattleApi }) {
  const timer = battle.handTimer;
  if (!timer) return null;
  return (
    <span
      key={timer.key}
      className={`cb-hand-timer${timer.running ? '' : ' cb-hand-timer--paused'}`}
      aria-hidden="true"
      data-testid="hand-timer"
    >
      {/* 砂時計:動いているあいだ ゆっくり 傾く(点滅はしない) */}
      <span className="cb-hand-timer__icon">⏳</span>
      <span className="cb-hand-timer__track">
        <i
          style={{
            '--limit': `${timer.limitMs}ms`,
            animationDuration: `${timer.limitMs}ms`,
            animationDelay: `${-timer.elapsedMs}ms`,
            animationPlayState: timer.running ? 'running' : 'paused',
          } as CSSProperties}
        />
      </span>
    </span>
  );
}

/** 手札のゾーン(暗いトレイ)と、その上のふちの1行:左に 説明(HandInfo)、右に 案内。右はしに 山札 */
export function HandZone({ battle }: { battle: CardBattleApi }) {
  const guide = handGuide(battle);
  // 指南で えらばせているあいだは、説明パネルを出さず 押すボタンだけを 真ん中に大きく(読むところを1つにする)
  const tutorial = battle.guideIndex >= 0;
  return (
    <div className={`cb-hand-zone${battle.armed && battle.view === 'player' ? ' cb-hand-zone--armed' : ''}${tutorial ? ' cb-hand-zone--tutorial' : ''}`}>
      <div className="cb-hand-zone__bar">
        {!tutorial && <HandInfo battle={battle} />}
        {/* key で出しなおして、文言が変わるたびに はねて出る */}
        {guide && <p key={guide} className="cb-guide" role="status" aria-live="polite" data-testid="hand-guide"><PadText text={guide} /></p>}
        <HandTimer battle={battle} />
      </div>
      {/* 山札:裏向きのカードを3枚 少しずらして重ねる。ターンのはじめは ここから1枚 引く(動きは CardBattle.tsx の HandRow)。
          カードは 引くたびに作るので 数は出さない。「ふせたカード」の読み上げと まざらないよう CardView は使わない */}
      <div className="cb-deck" aria-hidden="true">
        <span className="cb-deck__label">やまふだ</span>
        <span className="cb-deck__pile">
          {[0, 1, 2].map((i) => (
            <span key={i} className="cb-deck__card cb-card cb-card--field cb-card--back" style={{ '--i': i } as CSSProperties}>
              <span className="cb-card__back" />
            </span>
          ))}
        </span>
      </div>
    </div>
  );
}
