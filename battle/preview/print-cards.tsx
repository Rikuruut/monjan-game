import { createRoot } from 'react-dom/client';
import { CardView, cardLabel } from '../src/card/CardView';
import type { CardFace } from '../src/game/cards';
import '../src/styles/base.css';
import '../src/styles/battle.css';
import '../src/styles/cardbattle.css';
import './print-cards.css';

// 展示用に バトルの カードを はがきに 刷る ページ(2026年12月21日。依頼者と決めた)。
// はがき(100×148mm)1枚に カード1枚(63×88mm)。位置・塗り足し・トンボ・上の 余白の 名前は 印刷の モンスターカードの 表
// (generator/static/card/card.css の .sheet-hagaki・card.html の トンボ)と 同じ。うらも モンスターカードと 同じ
// (/card?sheet=hagaki&side=back。ゲームの 裏向きの カードと 同じ デザイン)なので、この ページには 入れない。
// 表は 光沢の 面(通信面)に、郵便番号の 枠の 辺を 上(先に 入る側)にして 刷る。

const fonts = document.createElement('link');
fonts.rel = 'stylesheet';
fonts.href = '/static/vendor/fonts/gacha.css';
document.head.appendChild(fonts);

// 刷る カード(依頼者が えらんだ 7枚)
const CARDS: CardFace[] = [
  { kind: 'janken', hand: 'rock', star: 1 },
  { kind: 'janken', hand: 'scissors', star: 1 },
  { kind: 'janken', hand: 'paper', star: 1 },
  { kind: 'skill', skill: 'reset' },
  { kind: 'skill', skill: 'heal' },
  { kind: 'skill', skill: 'seal' },
  { kind: 'skill', skill: 'draw3' },
];

/** カードの 色の class(塗り足しを カードの 外の枠と 同じ色に するため、入れ物にも 付ける。色の変数だけを 使う) */
function colorClass(face: CardFace): string {
  if (face.kind === 'janken') return `cb-card--star${face.star}`;
  if (face.kind === 'skill') return `cb-card--skill cb-card--${face.skill}`;
  return 'cb-card--finisher';
}

/** トンボ(はがきの mm の座標)。card.html の .crop-front と 同じ:仕上がりの すぐ外の うすい 裁断線と、紙の ふちまでの 線 */
function CropMarks() {
  return (
    <svg className="pc-crop" viewBox="0 0 100 148" aria-hidden="true">
      <rect x="18.425" y="37.925" width="63.15" height="88.15" stroke="#a9c6b5" />
      <path d="M18.5 34V-10M81.5 34V-10M18.5 130V158M81.5 130V158M14.5 38H-10M85.5 38H110M14.5 126H-10M85.5 126H110" />
    </svg>
  );
}

function Sheet({ face }: { face: CardFace }) {
  return (
    <section className="pc-sheet">
      <div className={`pc-cell ${colorClass(face)}`}>
        <div className="pc-trim">
          <CardView card={face} />
        </div>
      </div>
      <CropMarks />
      {/* 切ると 捨てる ところ。どの カードか・切る 大きさ(モンスターカードの No. と 名前の 行と 同じ 位置) */}
      <p className="pc-label">バトルカード  {cardLabel(face)}  ・  63×88mm</p>
    </section>
  );
}

function PrintCards() {
  return (
    <div className="pc-sheets">
      {CARDS.map((face, i) => <Sheet key={i} face={face} />)}
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<PrintCards />);
