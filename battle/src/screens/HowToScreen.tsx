import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { specialWord } from '../attributes';
import type { GameSound } from '../audio/gameAudio';
import { CardView, FinisherArtContext } from '../card/CardView';
import { HandIcon, HAND_META } from '../components/HandIcon';
import { MonsterImage } from '../components/MonsterCard';
import { Backdrop } from '../components/Scenery';
import { Deck } from '../Deck';
import { popIn } from '../fx/entrance';
import { useGSAP } from '../fx/gsap';
import type { CardFace, SkillName } from '../game/cards';
import { useTimers } from '../hooks/useTimers';
import { usePadButtons, type PadButton } from '../integration';
import { CARD_HOWTO_AUTO_MS } from '../timings';
import type { Hand, Monster } from '../types';

// あそびかた(2026年11月30日 依頼者と決めた):「たたかう!」のあと、1体目の パック選びの前に、スライド3枚で 説明する。
//   1 ルール(三すくみ・かつと こうげき・HP を 0 で かち)
//   2 カードの しゅるい(じゃんけん★・がったい・スキル・ひっさつ。スキルの くわしい中身は 初めて手札に来たときに TUTORIAL_TIPS で)
//   3 画面の みかた(バトル画面を 縮めた見本に 札)
// ← → でページ、● で次へ、最後の ● で パック選びへ。押さなくても CARD_HOWTO_AUTO_MS で 次へ進む。
// カードは 本物の CardView で描く(カードの見た目を変えても スライドが 古くならない)。見た目は styles/howto.css

// 矢印は「かつ」の向き:グー → チョキ → パー → グー
const RULE: Hand[] = ['rock', 'scissors', 'paper', 'rock'];
const SKILLS: SkillName[] = ['heal', 'seal', 'draw3', 'reset'];
const PAGE_COUNT = 3;

const card = (hand: Hand, star: 1 | 2 | 3): CardFace => ({ kind: 'janken', hand, star });
const FINISHER: CardFace = { kind: 'finisher' };

function RuleSlide() {
  return (
    <>
      <h2 className="howto__title">カードで じゃんけん バトル！</h2>
      <div className="howto__rule" aria-label="グーは チョキに、チョキは パーに、パーは グーに かつ">
        {RULE.map((hand, index) => (
          <Fragment key={index}>
            {index > 0 && (
              <span className="howto__win howto__pop" aria-hidden="true">
                <i>▶</i>
                <small>かつ</small>
              </span>
            )}
            <span className="howto__hand howto__pop" aria-hidden="true">
              <HandIcon hand={hand} />
              <b>{HAND_META[hand].label}</b>
            </span>
          </Fragment>
        ))}
      </div>
      <ul className="howto__lines">
        <li>じゃんけんに かつと <em>こうげき！</em></li>
        <li>あいての HP を <em>0</em> に したら かち！</li>
      </ul>
    </>
  );
}

function CardsSlide() {
  return (
    <>
      <h2 className="howto__title">カードの しゅるい</h2>
      <div className="howto__kinds">
        <section className="howto__kind howto__pop">
          <h3>じゃんけん</h3>
          <div className="howto__row">
            <CardView card={card('rock', 1)} size="small" />
            <CardView card={card('scissors', 2)} size="small" />
            <CardView card={card('paper', 3)} size="small" />
          </div>
          <p>★ が おおいほど<br />つよい！</p>
        </section>
        <section className="howto__kind howto__pop">
          <h3>がったい</h3>
          <div className="howto__row howto__row--merge">
            <CardView card={card('paper', 1)} size="tiny" />
            <b aria-hidden="true">＋</b>
            <CardView card={card('paper', 1)} size="tiny" />
            <b aria-hidden="true">→</b>
            <CardView card={card('paper', 2)} size="small" />
          </div>
          <p>おなじ 2まいで<br />★ アップ！</p>
        </section>
        <section className="howto__kind howto__pop">
          <h3>スキル</h3>
          <div className="howto__row howto__row--skills">
            {SKILLS.map((skill) => <CardView key={skill} card={{ kind: 'skill', skill }} size="tiny" />)}
          </div>
          <p>つかうと<br />いいこと が おきる！</p>
        </section>
        <section className="howto__kind howto__kind--finisher howto__pop">
          <h3>ひっさつ</h3>
          <div className="howto__row">
            <CardView card={FINISHER} size="small" className="howto__finisher" />
          </div>
          <p>だせば<br />かならず たおせる！</p>
        </section>
      </div>
    </>
  );
}

function ScreenSlide({ player, cpu }: { player: Monster; cpu: Monster }) {
  return (
    <>
      <h2 className="howto__title">がめんの みかた</h2>
      <div className="howto__mock" aria-label="バトルの がめんの みほん">
        <div className="howto__mock-side howto__mock-side--player">
          <span className="howto__mock-image"><MonsterImage monster={player} /></span>
          <span className="howto__mock-hp" aria-hidden="true"><i /></span>
          <span className="howto__tag howto__tag--player howto__pop">きみ</span>
        </div>
        <div className="howto__mock-center" aria-hidden="true">
          <span className="howto__mock-field" />
          <span className="howto__mock-field howto__mock-field--cpu" />
        </div>
        <div className="howto__mock-side howto__mock-side--cpu">
          <span className="howto__mock-image"><MonsterImage monster={cpu} /></span>
          <span className="howto__mock-hp" aria-hidden="true"><i /></span>
          <span className="howto__tag howto__tag--cpu howto__pop">あいて</span>
        </div>
        <div className="howto__mock-hand">
          <div className="howto__mock-cards">
            <CardView card={card('rock', 1)} size="tiny" />
            <CardView card={card('scissors', 1)} size="tiny" />
            <CardView card={card('paper', 2)} size="tiny" />
            <CardView card={{ kind: 'skill', skill: 'heal' }} size="tiny" />
          </div>
          <span className="howto__mock-timer" aria-hidden="true">⏳<i /></span>
          <span className="howto__tag howto__tag--hand howto__pop">きみの カード ▶</span>
          <span className="howto__tag howto__tag--timer howto__pop">じかん</span>
        </div>
      </div>
      <p className="howto__note">◀ ▶ で えらんで、● を 2かい おすと カードを だすよ！</p>
    </>
  );
}

export function HowToScreen({
  player,
  cpu,
  onDone,
  playSound,
}: {
  player: Monster;
  /** 1体目の相手(見本の絵に使う) */
  cpu: Monster;
  /** 最後の ● で パック選びへ */
  onDone: () => void;
  playSound: (sound: GameSound) => void;
}) {
  const [page, setPage] = useState(0);
  const pageRef = useRef(0);
  const doneRef = useRef(false);
  const { schedule, clearTimers } = useTimers();
  const rootRef = useRef<HTMLElement>(null);

  const finish = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    clearTimers();
    playSound('start');
    onDone();
  };
  const move = (delta: 1 | -1) => {
    if (doneRef.current) return;
    const next = pageRef.current + delta;
    if (next < 0) return;
    if (next >= PAGE_COUNT) {
      finish();
      return;
    }
    playSound(delta > 0 ? 'select' : 'toggle');
    pageRef.current = next;
    setPage(next);
  };

  // ページが変わるたびに 自動送りを 数えなおす
  useEffect(() => {
    clearTimers();
    schedule(() => move(1), CARD_HOWTO_AUTO_MS);
  }, [page]);

  usePadButtons((button: PadButton) => move(button === 'left' ? -1 : 1));

  // ページが変わったら 板が ポンと出て、中の部品が 少しずつ 出る(見た目だけ)
  useGSAP(() => {
    const root = rootRef.current;
    if (!root) return;
    popIn(root.querySelector('.howto__board')!);
    popIn(root.querySelectorAll('.howto__pop'), 0.2);
  }, { scope: rootRef, dependencies: [page], revertOnUpdate: true });

  const finisherArt = useMemo(() => ({ image: player.image, word: specialWord(player.attribute) }), [player.image, player.attribute]);
  const last = page >= PAGE_COUNT - 1;

  return (
    <main ref={rootRef} className="screen howto" data-testid="howto" data-page={page}>
      <Backdrop />
      <FinisherArtContext.Provider value={finisherArt}>
        <section key={page} className={`howto__board howto__board--p${page + 1}`} role="dialog" aria-label="あそびかた">
          <span className="howto__badge">あそびかた {page + 1}/{PAGE_COUNT}</span>
          {page === 0 && <RuleSlide />}
          {page === 1 && <CardsSlide />}
          {page === 2 && <ScreenSlide player={player} cpu={cpu} />}
        </section>
      </FinisherArtContext.Provider>
      <ol className="howto__dots" aria-hidden="true">
        {Array.from({ length: PAGE_COUNT }, (_, index) => (
          <li key={index} className={index === page ? 'is-on' : undefined} />
        ))}
      </ol>
      <Deck
        knobs={{
          left: { label: 'もどる', onClick: () => move(-1), disabled: page === 0 },
          center: { label: last ? 'はじめる！' : 'つぎへ', onClick: () => move(1), call: true },
          right: { label: 'つぎへ', onClick: () => move(1) },
        }}
      />
    </main>
  );
}
