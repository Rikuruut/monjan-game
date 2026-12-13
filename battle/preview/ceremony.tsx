import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createRoot } from 'react-dom/client';
import { playGameSound, setSfxMuted, unlockGameAudio, type GameSound } from '../src/audio/gameAudio';
import { CardBattle, type CardBattleOutcome } from '../src/card/CardBattle';
import type { Card, JankenCard } from '../src/game/cards';
import { DEFAULT_BATTLE_CONFIG, type BattleConfig } from '../src/game/config';
import type { BattleState } from '../src/game/engine';
import { seededRandom } from '../src/game/simulate';
import { NO_ACHIEVEMENTS, type BattleAchievements } from '../src/game/titles';
import { CardResultScreen } from '../src/screens/CardResultScreen';
import { SPECIAL_INPUT_MS, SPECIAL_READY_MS, CARD_CPU_TURN_MS } from '../src/timings';
import type { Monster } from '../src/types';
import '../src/styles/base.css';
import '../src/styles/battle.css';
import '../src/styles/effects.css';
import '../src/styles/result.css';
import '../src/styles/cardbattle.css';
import '../src/styles/intro.css';
import './preview.css';

// 決着の演出(⑪ 表彰式)と リザルトの 確かめ(2026年12月13日)。本物の CardBattle・CardResultScreen を そのまま出す。
//   ?scene=next|clear|clear-sp|lose|lose-boss|result-win|result-lose … 場面(はじめから 自動で 進める)
//   ?titles=king,rendan,… … リザルトの 実績(maxedMash・mergedStar3・comebackWin。king は かち・finisher は 必殺技)
//   ?long=1 … 長い名前 / ?turns=12 … ターン数
// バトルの場面は 手札・相手を 決めて、キーを 自動で 送って 決着まで 進める(そのあとの ● は 手で)

const fonts = document.createElement('link');
fonts.rel = 'stylesheet';
fonts.href = '/static/vendor/fonts/gacha.css';
document.head.appendChild(fonts);

const BASE = import.meta.env.BASE_URL;
const query = new URLSearchParams(window.location.search);
type Scene = 'next' | 'clear' | 'clear-sp' | 'lose' | 'lose-boss' | 'result-win' | 'result-lose';
const SCENES: { id: Scene; label: string }[] = [
  { id: 'next', label: '1体目に かった' },
  { id: 'clear', label: 'ボスを たおした(ふつうの攻撃)' },
  { id: 'clear-sp', label: 'ボスを たおした(必殺技)' },
  { id: 'lose', label: '1体目で まけ' },
  { id: 'lose-boss', label: 'ボスで まけ(あと すこし)' },
  { id: 'result-win', label: 'リザルト かち' },
  { id: 'result-lose', label: 'リザルト まけ' },
];

const monster = (id: string, name: string, attribute: string, image: string): Monster => ({
  id, name, attribute, image: `${BASE}${image}`, attack: 2000, hp: 4000, description: '', source: { animal: 'ハチ', object: 'でんち' },
});
const player = monster('p', query.get('long') ? 'ギガントサンダーレオパルドン' : 'ビーセルガ', '雷', 'monsters/round1/round1_bee_battery.png');
const practice = monster('r1', 'キランプ', '水', 'monsters/round1/round1_orca_speaker.png');
const boss = monster('boss', 'ブロロオン', '火', 'monsters/boss_lion_car.png');

const janken = (id: string, hand: JankenCard['hand'], star: 1 | 2 | 3): JankenCard => ({ id, kind: 'janken', hand, star });
const finisher: Card = { id: 'fin', kind: 'finisher' };

// 指南なしの 2ラウンド(1体目 → ボス)
const config: BattleConfig = {
  ...DEFAULT_BATTLE_CONFIG,
  handTimeLimitMs: 0,
  rounds: [{ ...DEFAULT_BATTLE_CONFIG.rounds[0], tutorial: false }, DEFAULT_BATTLE_CONFIG.rounds[1]],
};

/** 場面ごとの 手札と 送るキー(ms と キー) */
function sceneSetup(scene: Scene): { round: number; setup: (state: BattleState) => BattleState; keys: [number, string][] } {
  const lead = CARD_CPU_TURN_MS + 400;
  if (scene === 'lose' || scene === 'lose-boss') {
    return {
      round: scene === 'lose' ? 1 : 2,
      setup: (state) => ({
        ...state,
        player: { ...state.player, hp: 1, hand: [janken('a', 'scissors', 1)] },
        cpu: { ...state.cpu, hp: scene === 'lose-boss' ? 9 : state.cpu.hp, hand: [janken('x', 'rock', 3)], placedId: 'x' },
      }),
      keys: [[lead, 'Enter'], [lead + 400, 'Enter']],
    };
  }
  if (scene === 'clear-sp') {
    return {
      round: 2,
      setup: (state) => ({ ...state, player: { ...state.player, hand: [janken('a', 'scissors', 1), finisher] }, cpu: { ...state.cpu, hand: [janken('x', 'rock', 3)], placedId: 'x' } }),
      keys: [[lead, 'ArrowRight'], [lead + 300, 'Enter'], [lead + 700, 'Enter'], [lead + 700 + SPECIAL_READY_MS + SPECIAL_INPUT_MS + 200, 'Enter']],
    };
  }
  return {
    round: scene === 'next' ? 1 : 2,
    setup: (state) => ({
      ...state,
      player: { ...state.player, hp: 46, hand: [janken('a', 'rock', 3)] },
      cpu: { ...state.cpu, hp: 1, hand: [janken('x', 'scissors', 1)], placedId: 'x' },
    }),
    keys: [[lead, 'Enter'], [lead + 400, 'Enter']],
  };
}

function sampleOutcome(win: boolean): CardBattleOutcome {
  const titles = (query.get('titles') ?? (win ? 'rendan,finisher,merge' : 'merge')).split(',');
  const achievements: BattleAchievements = {
    ...NO_ACHIEVEMENTS,
    maxedMash: titles.includes('rendan') ? 1 : 0,
    mergedStar3: titles.includes('merge') ? 1 : 0,
    comebackWin: titles.includes('comeback'),
  };
  return {
    result: win ? 'win' : 'lose', turns: Number(query.get('turns') ?? 7), defeated: win ? 2 : 1, rounds: 2,
    playerHp: win ? 46 : 0, playerMaxHp: 100, cpu: boss, finisherUsed: titles.includes('finisher'), achievements,
  };
}

function Preview() {
  const [scene, setScene] = useState<Scene>((query.get('scene') as Scene) ?? 'next');
  const [run, setRun] = useState(0);
  const [sound, setSound] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const frameRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const fit = () => setScale(frame.getBoundingClientRect().width / 1920);
    const ro = new ResizeObserver(fit);
    ro.observe(frame);
    fit();
    return () => ro.disconnect();
  }, []);
  useEffect(() => setSfxMuted(!sound), [sound]);

  const battle = !scene.startsWith('result');
  const plan = useMemo(() => (battle ? sceneSetup(scene) : null), [scene, battle]);
  // 決着まで キーを 自動で 送る
  useEffect(() => {
    if (!plan) return;
    const timers = plan.keys.map(([at, key]) => window.setTimeout(() => window.dispatchEvent(new KeyboardEvent('keydown', { key })), at));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [plan, run]);

  const playSound = (kind: GameSound) => {
    setLog((list) => [...list.slice(-5), kind]);
    if (sound) void playGameSound(kind);
  };

  return (
    <main className="pv">
      <header className="pv__head">
        <h1>決着の演出と リザルト(表彰式)の確かめ</h1>
        <small>本物の CardBattle・CardResultScreen。バトルは 決着まで 自動で 進む。そのあとは Enter(● の かわり)で</small>
      </header>
      <div className="pv__frame" ref={frameRef} onClick={() => void unlockGameAudio()}>
        <div className="pv__stage" style={{ transform: `scale(${scale})` } as CSSProperties}>
          {battle && plan ? (
            <CardBattle key={`${scene}-${run}`} player={player} cpu={boss} opponents={[practice, boss]} config={config}
              round={plan.round} playSound={playSound} random={seededRandom(3)} setup={plan.setup}
              onFinish={(outcome) => setLog((list) => [...list.slice(-5), `onFinish: ${JSON.stringify(outcome.achievements)}`])}
              onCeremonyBgm={(track) => setLog((list) => [...list.slice(-5), `曲: ${track}`])} />
          ) : (
            <CardResultScreen key={`${scene}-${run}`} monster={player} outcome={sampleOutcome(scene === 'result-win')}
              playSound={playSound} onContinue={() => setLog((list) => [...list.slice(-5), 'カードゲットへ'])} />
          )}
        </div>
      </div>
      <output className="pv__readout">{log.join(' / ') || '—'}</output>
      <section className="pv__panel">
        <div className="pv__row">
          <b>場面</b>
          <span className="pv__seg">
            {SCENES.map((item) => (
              <button key={item.id} type="button" aria-pressed={scene === item.id} onClick={() => { setScene(item.id); setRun((n) => n + 1); setLog([]); }}>{item.label}</button>
            ))}
          </span>
          <button type="button" className="pv__go" onClick={() => { setRun((n) => n + 1); setLog([]); }}>▶ もう一度</button>
          <label><input type="checkbox" checked={sound} onChange={(event) => setSound(event.target.checked)} /> 音</label>
        </div>
      </section>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<Preview />);
