import { Fragment, useMemo } from 'react';
import { specialWord } from '../attributes';
import { CardView, FinisherArtContext } from '../card/CardView';
import { HandIcon, HAND_META } from '../components/HandIcon';
import { MonsterImage } from '../components/MonsterCard';
import { PadText } from '../components/PadMark';
import type { CardFace, SkillName } from '../game/cards';
import type { Hand, Monster } from '../types';

// カードは 本物の CardView で描く(カードの見た目を変えても スライドが 古くならない)。見た目は styles/howto.css

// 矢印は「かつ」の向き:グー → チョキ → パー → グー
const RULE: Hand[] = ['rock', 'scissors', 'paper', 'rock'];
const SKILLS: SkillName[] = ['heal', 'seal', 'draw3', 'reset'];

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

function CardsSlide({ player }: { player: Monster }) {
  const finisherArt = useMemo(() => ({ image: player.image, word: specialWord(player.attribute) }), [player.image, player.attribute]);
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
          {/* 2026年12月12日から 自動(おなじ 2まいが そろうと 自分のターンの前に がったい) */}
          <p>おなじ 2まいが そろうと<br />じどうで ★ アップ！</p>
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
            <FinisherArtContext.Provider value={finisherArt}>
              <CardView card={FINISHER} size="small" className="howto__finisher" />
            </FinisherArtContext.Provider>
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
      <p className="howto__note"><PadText text="◀ ▶ で えらんで、● を 2かい おすと カードを だすよ！" /></p>
    </>
  );
}

// この順番をページ送り・ページ番号・下の点で共用する。
export const HOW_TO_SLIDES = [RuleSlide, CardsSlide, ScreenSlide] as const;
