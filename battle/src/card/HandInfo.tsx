import { cx } from '../cx';
import type { CardFace, JankenCard, JankenFace } from '../game/cards';
import { cardDamage, healAmount, skillDrawCount } from '../game/engine';
import { cardLabel, CardView } from './CardView';
import { isStar3, skillBlockedReason, type CardBattleApi } from './useCardBattle';

// 説明(手札のゾーンの上のふちの1行の左。箱で囲まない。見た目は cardbattle.css の .cb-info)。
// カーソルのあるものの 名前(見出しの字)・効果(説明の字)を いつも出す。決定の1回目は色を変える。
// どのボタンを押せばいいか(action)は 手札の上の 案内の1行(HandGuide.tsx)が出すので、ここには出さない

type Tone = 'normal' | 'armed' | 'blocked' | 'special' | 'rare';

export interface CardInfo {
  /** 左に出す見本のカード */
  card?: CardFace;
  title: string;
  /** 効果(1〜2行) */
  lines: string[];
  /** 操作の案内 */
  action: string;
  tone: Tone;
  /** 合体の式([カード] ＋ [カード] → [できあがり])。自動の合体を 見せているときだけ */
  equation?: { from: JankenCard; result: JankenFace };
}

const ACTION_PICK = '● で えらぶ';
const ACTION_ARMED = '● もういちど で けってい ◀▶ やめる';

// 見出しの字の大きさ:1行の中で 長すぎない大きさ(上限 30px)
function titleSize(text: string): number {
  return Math.min(30, Math.floor(360 / Math.max(1, [...text].length)));
}

/** 説明パネルの中身(出さないときは null) */
export function cardInfo(battle: CardBattleApi): CardInfo | null {
  const { state, view, items, cursor, armed, drawn } = battle;
  if (view === 'draw') {
    if (drawn?.kind === 'finisher') {
      return { card: drawn, title: '必殺技が 来た！', lines: ['どんな 手にも 勝って', '相手を 必ず たおす！'], action: '', tone: 'special' };
    }
    // 何枚か引いた(手札が少ないときの 補充)ときは 枚数を出す
    const count = battle.drawnCards.length;
    // ★3 が来た(赤金の調子。2026年12月11日)
    if (drawn && isStar3(drawn)) {
      const lines = count > 1
        ? [`カードを ${count}まい ひいたよ`, 'いちばん つよい ★3 も！']
        : ['いちばん つよい カード！', `勝つと ${cardDamage(state.config, drawn, state.player.attack)} ダメージ！`];
      return { card: drawn, title: '★3 が きた！', lines, action: '', tone: 'rare' };
    }
    if (drawn && count > 1) {
      return { card: drawn, title: `カードを ${count}まい ひいた！`, lines: ['てふだが すくないので', `${battle.state.config.handRefillTo}まい まで ほじゅう！`], action: '', tone: 'normal' };
    }
    return drawn ? { card: drawn, title: `${cardLabel(drawn)} を ひいた！`, lines: [], action: '', tone: 'normal' } : null;
  }
  // 自動の合体(2026年12月12日):何と何で 何になったかを 式で見せ、ダメージが どれだけ上がったかを くらべる
  if (view === 'notice' && battle.notice?.type === 'merge') {
    const made = battle.notice.cards[0];
    const from = { ...made, star: Math.max(1, made.star - 1) as JankenCard['star'] };
    const before = cardDamage(state.config, from, state.player.attack);
    const after = cardDamage(state.config, made, state.player.attack);
    const many = battle.notice.cards.length > 1;
    return {
      card: made,
      title: many ? 'まとめて がったい！' : 'がったい！',
      lines: [many ? `${battle.notice.cards.length}くみ が いっきに ★アップ！` : `おなじ 2まいで ★アップ！ ${before} → ${after} ダメージ`],
      action: '',
      tone: 'rare',
      equation: { from, result: made },
    };
  }
  if (view !== 'player') return null;
  const item = items[cursor];
  if (!item) return null;
  const action = armed ? ACTION_ARMED : ACTION_PICK;
  const tone: Tone = armed ? 'armed' : 'normal';
  const { card } = item;
  const blocked = skillBlockedReason(state, card);
  if (blocked) return { card, title: cardLabel(card), lines: [blocked], action: 'いまは つかえない', tone: 'blocked' };
  if (card.kind === 'janken') {
    const lines = [`勝つと ${cardDamage(state.config, card, state.player.attack)} ダメージ！`];
    return { card, title: cardLabel(card), lines, action, tone };
  }
  if (card.kind === 'skill' && card.skill === 'heal') {
    return { card, title: '回復', lines: [`HPが ${healAmount(state)} 回復`, '(満タンに なる)'], action, tone };
  }
  if (card.kind === 'skill' && card.skill === 'draw3') {
    const count = skillDrawCount(state);
    return { card, title: '3まい ひく', lines: [`カードを ${count}まい ひく`, 'ターンは つづくよ'], action, tone };
  }
  if (card.kind === 'skill' && card.skill === 'reset') {
    // 必殺技を持っているときは すててしまうことを 決定の前に知らせる
    const losesFinisher = state.player.hand.some((other) => other.kind === 'finisher');
    const lines = [`てふだを ぜんぶ すてて`, `${state.config.resetCount}まい ひきなおす`];
    if (losesFinisher) lines.push('⚠ ひっさつわざ も すてるよ');
    return { card, title: 'いれかえ', lines, action, tone };
  }
  if (card.kind === 'skill') {
    return { card, title: 'ふうじて', lines: ['相手の 手を 1つ ふうじる', '相手は カードを 出しなおす'], action, tone };
  }
  return { card, title: '必殺技', lines: ['どんな 手にも 勝って', '相手を 必ず たおす！'], action, tone: armed ? 'armed' : 'special' };
}

export function HandInfo({ battle }: { battle: CardBattleApi }) {
  const info = cardInfo(battle);
  if (!info) return <div className="cb-info cb-info--empty" aria-hidden="true" />;
  // 合体:上に 式([カード] ＋ [カード] → [できあがり])、下に 1行(見出しは 式で わかるので 小さく 右上)
  if (info.equation) {
    const { equation } = info;
    return (
      <aside className={cx('cb-info', 'cb-info--merge', `cb-info--${info.tone}`)} data-testid="hand-info" aria-live="polite">
        {/* 見出しは 読み上げ用(見た目は 式で わかる) */}
        <span className="cb-info__merge-title">{info.title}</span>
        <span className="cb-info__equation-row">
          <span className="cb-info__equation" role="img" aria-label={`${cardLabel(equation.from)} 2まいで ${cardLabel(equation.result)}`}>
            <CardView card={equation.from} size="tiny" />
            <b aria-hidden="true">＋</b>
            <CardView card={equation.from} size="tiny" />
            <b aria-hidden="true">→</b>
            <CardView card={equation.result} size="tiny" className="cb-info__result" />
          </span>
        </span>
        <span className="cb-info__line">{info.lines[0]}</span>
      </aside>
    );
  }
  return (
    <aside className={cx('cb-info', `cb-info--${info.tone}`)} data-testid="hand-info" aria-live="polite">
      {info.card && (
        <span className="cb-info__card" aria-hidden="true">
          <CardView card={info.card} size="tiny" />
        </span>
      )}
      <div className="cb-info__text">
        <strong className="cb-info__title" style={{ fontSize: `${titleSize(info.title)}px` }}>{info.title}</strong>
        {info.lines.map((line) => <span key={line} className="cb-info__line">{line}</span>)}
      </div>
    </aside>
  );
}
