import { useEffect, useMemo, useRef, useState } from 'react';
import { setBattleBgmMuted, type BattleBgmSong } from '@battle/audio/battleBgm';
import { setSfxMuted, warmGameAudio } from '@battle/audio/gameAudio';
import { setGameBgmMuted } from '@battle/audio/gameBgm';
import { CardBattleEntry, type CardBattleOutcome } from '@battle/card/CardBattle';
import type { CeremonyBgm } from '@battle/card/ceremony';
import { prepareGuideArt } from '@battle/components/guideArt';
import { DEFAULT_BATTLE_CONFIG } from '@battle/game/config';
import { useGameSound, type BgmTrack } from '@battle/hooks/useGameSound';
import { prepareFighter, preloadBattleImages, preloadImage } from '@battle/preload';
import { CardResultScreen } from '@battle/screens/CardResultScreen';
import { HowToScreen } from '@battle/screens/HowToScreen';
import { Stage } from '@battle/stage';
import { Choice } from './Choice';
import { DemoContext } from './demoContext';
import { Ending, type EndingKind } from './Ending';
import { BOSS, FIRST_OPPONENT, toMonster, type Egg } from './monsters';

// 体験版の 進み方:あそびかた → 1体目(はじめに指南)→「ボスに いどむ / ここで おわる」→ ボス → けっか → おわりの画面。
// 対戦そのものは 展示版の部品のまま(design/portfolio-demo.md の 流れ5・6)

type Scene = 'loading' | 'howto' | 'battle' | 'result' | 'ending';

// 同じタブで 2つめの たまごを わったとき・もういちどの ときは、あそびかたと 指南を 出さない
const PLAYED_KEY = 'monjan-demo-played';
const readPlayed = () => { try { return sessionStorage.getItem(PLAYED_KEY) === '1'; } catch { return false; } };
const savePlayed = () => { try { sessionStorage.setItem(PLAYED_KEY, '1'); } catch { /* 残せなくても 遊べる */ } };

export function App({ egg, onFailed }: { egg: Egg; onFailed: () => void }) {
  const player = useMemo(() => toMonster(egg), [egg]);
  const [scene, setScene] = useState<Scene>('loading');
  const [run, setRun] = useState({ id: 0, round: 1, tutorial: true });
  const [outcome, setOutcome] = useState<CardBattleOutcome | null>(null);
  const [settled, setSettled] = useState(false);
  const [ending, setEnding] = useState<EndingKind>('first');
  const [endingBgm, setEndingBgm] = useState<CeremonyBgm | null>(null);
  const [battleSong, setBattleSong] = useState<BattleBgmSong | 'silent'>('battle');
  const config = useMemo(() => Promise.resolve(DEFAULT_BATTLE_CONFIG), []);

  // 対戦に欠かせない絵がそろってから はじめる。1つでも読めなければ「もういちど よみこむ」
  useEffect(() => {
    let alive = true;
    void prepareGuideArt();
    Promise.all([
      preloadBattleImages({ player, cpu: BOSS, practiceCpu: FIRST_OPPONENT }),
      ...[player, FIRST_OPPONENT, BOSS].map((monster) => preloadImage(monster.image)),
      window.monjanFonts?.('battle'),   // 遅くても 4秒で 先へ進む
    ]).then(() => {
      if (!alive) return;
      if (readPlayed()) startBattle(1, false);
      else setScene('howto');
      window.dispatchEvent(new Event('monjan-battle-ready'));   // 葉のカーテンを あける
      void warmGameAudio();   // 録音の音と じゃんけんの声(画面は 待たせない。読めるまでは 合成音)
    }, () => { if (alive) onFailed(); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (scene === 'howto') {
      prepareFighter(player, true);
      prepareFighter(FIRST_OPPONENT);
    } else if (scene === 'battle') {
      prepareFighter(player, true);
      prepareFighter(FIRST_OPPONENT);
      prepareFighter(BOSS);
    }
  }, [scene]);

  const track: BgmTrack = scene === 'battle' ? endingBgm ?? battleSong
    : scene === 'result' ? (outcome?.result === 'win' ? 'win' : 'lose')
      : scene === 'ending' ? 'result' : 'tutorial';
  const sound = useGameSound(scene !== 'loading', track);
  const { playSound } = sound;

  // タブを かくしているあいだは 鳴らさない
  const enabled = useRef(sound.soundEnabled);
  enabled.current = sound.soundEnabled;
  useEffect(() => {
    const hush = () => {
      const muted = document.hidden || !enabled.current;
      setSfxMuted(muted);
      setGameBgmMuted(muted);
      setBattleBgmMuted(muted);
    };
    document.addEventListener('visibilitychange', hush);
    return () => document.removeEventListener('visibilitychange', hush);
  }, []);

  const startBattle = (round: number, tutorial: boolean) => {
    setRun((now) => ({ id: now.id + 1, round, tutorial }));
    setOutcome(null);
    setSettled(false);
    setEndingBgm(null);
    setBattleSong('battle');
    setScene('battle');
  };
  const finish = (kind: EndingKind) => {
    playSound('card-get');   // 展示版の リザルト → カードゲットと 同じ音
    setEnding(kind);
    setScene('ending');
  };
  const flow = useMemo(() => ({ onRoundEnd: savePlayed, onStop: () => finish('first'), playSound }), []);

  return (
    <DemoContext value={flow}>
      <Stage>
        {scene === 'loading' && (
          <main className="screen loading-screen"><div className="loader" /><p>バトルの準備をしているよ…</p></main>
        )}
        {scene === 'howto' && (
          <HowToScreen player={player} cpu={FIRST_OPPONENT} onDone={() => startBattle(1, true)} playSound={playSound} />
        )}
        {scene === 'battle' && (
          <CardBattleEntry key={run.id} preparedConfig={config} player={player} cpu={BOSS} practiceCpu={FIRST_OPPONENT}
            round={run.round} skipTutorial={!run.tutorial} playSound={playSound}
            onFinish={(ended) => { setOutcome(ended); setScene('result'); }}
            onCeremonyBgm={setEndingBgm} onBattleBgm={setBattleSong} />
        )}
        {scene === 'result' && outcome && (
          <>
            <CardResultScreen monster={player} outcome={outcome} playSound={playSound} onSettled={() => setSettled(true)}
              onContinue={() => { if (outcome.result === 'win') finish('boss'); }} />
            {settled && outcome.result !== 'win' && (
              <Choice options={[
                // まけた相手から もういちど(1体目に かっていれば ボスから)
                { label: 'もう一度', onPick: () => startBattle(outcome.defeated > 0 || run.round > 1 ? 2 : 1, false) },
                { label: '終わる', onPick: () => finish('lose'), sound: null },
              ]} />
            )}
          </>
        )}
        {scene === 'ending' && <Ending kind={ending} egg={egg} monster={player} />}
        <button type="button" className="mute" data-own-keys aria-pressed={!sound.soundEnabled}
          onClick={(event) => {
            sound.toggleSound();
            if (event.detail) event.currentTarget.blur();   // マウスで押したあとの Enter を ゲームに返す
          }}>
          {sound.soundEnabled ? '音あり' : '音なし'}
        </button>
      </Stage>
    </DemoContext>
  );
}
