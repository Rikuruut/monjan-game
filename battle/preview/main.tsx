import { StrictMode, useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { createRoot } from 'react-dom/client';
import { ELEMENTS, type AttributeTheme } from '../src/attributes';
import { playGameSound, setSfxMuted, unlockGameAudio } from '../src/audio/gameAudio';
import { MashDuel } from '../src/card/MashDuel';
import type { EnergyIntensity } from '../src/card/mashEnergyRenderer';
import { decideMashDuel, MASH_MAX, pickCpuMash } from '../src/game/logic';
import { MASH_DUEL_MS } from '../src/timings';
import type { Winner } from '../src/types';
import { MashDuelOld } from './MashDuelOld';
import '../src/styles/base.css';
import '../src/styles/effects.css';
import '../src/styles/cardbattle.css';
import './preview.css';

// 連打勝負「エネルギー対決」の 試作ページ(2026年12月13日に 本編へ入れた。演出の確かめ・調整に 使う)。
// - 「改善版」は 本編の src/card/MashDuel.tsx そのもの。「まえの つなひき」は 前の版の写し(MashDuelOld.tsx)
// - 進め方(5秒・MAX で その場で勝ち・回数で 勝ち負け・いたみわけ)は useCardBattle の startRendan と同じ
// - 「シナリオ」は 自動で 連打する役(ボットで 優勢・劣勢・接戦・逆転 などを 作る)。手でも いっしょに 押せる

const fonts = document.createElement('link');
fonts.rel = 'stylesheet';
fonts.href = '/static/vendor/fonts/gacha.css';
document.head.appendChild(fonts);

const BASE = import.meta.env.BASE_URL;
const PLAYER_IMAGE = `${BASE}monsters/round1/round1_bee_battery.png`;
const CPU_IMAGE = `${BASE}monsters/boss_lion_car.png`;

type Version = 'old' | 'new';
type Mode = 'real' | 'endless';
type Scenario = 'manual' | 'lead' | 'behind' | 'close' | 'fast' | 'comeback' | 'max';
type Phase = 'idle' | 'mash-duel' | 'mash-result';

const SCENARIOS: { id: Scenario; label: string; note: string }[] = [
  { id: 'manual', label: '手で 連打', note: '自動の連打なし。キー(← Enter Space →)・クリックで' },
  { id: 'lead', label: '自分が 優勢', note: '1秒に 8回' },
  { id: 'behind', label: '相手が 優勢', note: '1秒に 2回・CPU は 強い(22回)' },
  { id: 'close', label: '接戦', note: 'CPU と ほぼ同じ回数を 追いかける' },
  { id: 'fast', label: '高速 連打', note: '1秒に 12回(勢い レベル3)' },
  { id: 'comeback', label: '押されて → 逆転', note: 'はじめ ゆっくり → 2.3秒から 1秒に 11回' },
  { id: 'max', label: 'MAX 到達', note: '1秒に 10回で 30回へ' },
];
const INTENSITIES: { id: EnergyIntensity; label: string }[] = [
  { id: 'low', label: '控えめ' },
  { id: 'normal', label: '標準' },
  { id: 'high', label: '派手' },
];

/** シナリオの 自動連打の速さ(1秒に 何回) */
function botRate(scenario: Scenario, elapsed: number, mode: Mode): number {
  switch (scenario) {
    case 'lead': return 8;
    case 'behind': return 2;
    case 'fast': return 12;
    case 'max': return 10;
    case 'comeback': {
      const t = mode === 'endless' ? elapsed % 6000 : elapsed;
      return t < 2300 ? 1.5 : 11;
    }
    default: return 0;
  }
}
function cpuTargetFor(scenario: Scenario): number {
  if (scenario === 'behind' || scenario === 'comeback') return 22;
  if (scenario === 'close') return 18;
  return pickCpuMash();
}

// URL の引数で はじめの設定(例 ?v=new&p=fire&c=water&mode=endless&auto=close&fx=high)。auto を付けると すぐ はじまる
const query = new URLSearchParams(location.search);
const THEMES = ELEMENTS.map((e) => e.theme);
const pick = <T extends string>(key: string, list: readonly T[], fallback: T): T => {
  const value = query.get(key) as T | null;
  return value && list.includes(value) ? value : fallback;
};

function Preview() {
  const [version, setVersion] = useState<Version>(pick<Version>('v', ['old', 'new'], 'new'));
  const [pTheme, setPTheme] = useState<AttributeTheme>(pick('p', THEMES, 'fire'));
  const [cTheme, setCTheme] = useState<AttributeTheme>(pick('c', THEMES, 'water'));
  const [mode, setMode] = useState<Mode>(pick<Mode>('mode', ['real', 'endless'], 'real'));
  const [scenario, setScenario] = useState<Scenario>(pick<Scenario>('auto', SCENARIOS.map((x) => x.id), 'manual'));
  const [intensity, setIntensity] = useState<EnergyIntensity>(pick<EnergyIntensity>('fx', ['low', 'normal', 'high'], 'normal'));
  const [sound, setSound] = useState(true);
  const [reduce, setReduce] = useState(false);

  const [phase, setPhase] = useState<Phase>('idle');
  const [playerCount, setPlayerCount] = useState(0);
  const [cpuTarget, setCpuTarget] = useState(16);
  const [winner, setWinner] = useState<Winner | null>(null);
  const [byMax, setByMax] = useState(false);
  const [runKey, setRunKey] = useState(0);

  const phaseRef = useRef<Phase>('idle');
  const countRef = useRef(0);
  const startRef = useRef(0);
  const cpuOffsetRef = useRef(0);
  const cpuTargetRef = useRef(16);
  const modeRef = useRef<Mode>('real');
  const scenarioRef = useRef<Scenario>(scenario);
  const timersRef = useRef<number[]>([]);
  const soundRef = useRef(true);
  soundRef.current = sound;

  // 時間なしモードは 改善版だけ(本編の MashDuel は CPU の回数を 中で 5秒に 決めているので)
  const effectiveMode: Mode = version === 'old' ? 'real' : mode;

  const clearTimers = () => {
    timersRef.current.forEach((id) => { clearTimeout(id); clearInterval(id); });
    timersRef.current = [];
  };

  /** 時間なしモードの CPU の今の回数(1秒に 目標/5 回。まきもどし分を 引く) */
  const endlessCpu = useCallback((elapsed: number) => {
    const raw = Math.floor((cpuTargetRef.current / (MASH_DUEL_MS / 1000)) * (elapsed / 1000));
    return Math.max(0, raw - cpuOffsetRef.current);
  }, []);
  const cpuNowAt = (elapsed: number) => (modeRef.current === 'endless'
    ? endlessCpu(elapsed)
    : Math.floor(cpuTargetRef.current * Math.min(1, elapsed / MASH_DUEL_MS)));

  const finish = useCallback((max: boolean) => {
    if (phaseRef.current !== 'mash-duel') return;
    clearTimers();
    const elapsed = performance.now() - startRef.current;
    const cpu = modeRef.current === 'endless' ? endlessCpu(elapsed) : cpuTargetRef.current;
    const result = max ? 'player' : decideMashDuel(countRef.current, cpu);
    phaseRef.current = 'mash-result';
    setWinner(result);
    setByMax(max);
    setPhase('mash-result');
    if (soundRef.current) {
      void playGameSound(max ? 'impact-big' : result === 'player' ? 'victory' : 'reveal');
      if (max) timersRef.current.push(window.setTimeout(() => void playGameSound('victory'), 250));
    }
  }, [endlessCpu]);

  const mash = useCallback(() => {
    if (phaseRef.current !== 'mash-duel') return;
    if (countRef.current >= MASH_MAX) return;
    countRef.current += 1;
    setPlayerCount(countRef.current);
    if (countRef.current >= MASH_MAX) finish(true);
    else if (soundRef.current) void playGameSound('mash', { step: countRef.current });
  }, [finish]);

  const start = useCallback((nextScenario?: Scenario) => {
    clearTimers();
    const sc = nextScenario ?? scenarioRef.current;
    scenarioRef.current = sc;
    if (nextScenario) setScenario(nextScenario);
    modeRef.current = effectiveMode;
    countRef.current = 0;
    cpuOffsetRef.current = 0;
    cpuTargetRef.current = cpuTargetFor(sc);
    setCpuTarget(cpuTargetRef.current);
    setPlayerCount(0);
    setWinner(null);
    setByMax(false);
    setRunKey((k) => k + 1);
    phaseRef.current = 'mash-duel';
    setPhase('mash-duel');
    startRef.current = performance.now();
    if (soundRef.current) void playGameSound('tie');
    if (effectiveMode === 'real') timersRef.current.push(window.setTimeout(() => finish(false), MASH_DUEL_MS));

    // 自動の連打(と 時間なしモードの まきもどし)
    let debt = 0;
    let last = performance.now();
    let lastPress = 0;
    timersRef.current.push(window.setInterval(() => {
      if (phaseRef.current !== 'mash-duel') return;
      const now = performance.now();
      const dt = (now - last) / 1000;
      last = now;
      const elapsed = now - startRef.current;
      const scen = scenarioRef.current;
      if (scen === 'close') {
        // CPU の今の回数を 少しの ずれで 追いかける
        const cpuNow = cpuNowAt(elapsed);
        if (now - lastPress > 85 && countRef.current < cpuNow + (Math.random() - 0.45) * 1.6) { lastPress = now; mash(); }
      } else {
        debt += botRate(scen, elapsed, modeRef.current) * dt * (0.75 + Math.random() * 0.5);
        while (debt >= 1) { debt -= 1; mash(); }
      }
      if (modeRef.current === 'endless') {
        const cpuNow = endlessCpu(elapsed);
        // 両方が 大きくなったら 10ずつ まきもどす(MAX は 差が 大きいときだけ 届く)
        if (countRef.current >= 22 && cpuNow >= 12) {
          countRef.current -= 10;
          cpuOffsetRef.current += 10;
          setPlayerCount(countRef.current);
        }
        // 押さないとき CPU が はるか先へ 行かないように
        if (cpuNow - countRef.current > 27) cpuOffsetRef.current += cpuNow - countRef.current - 27;
      }
    }, 25));
    // シナリオは 手の 入力を 待たないので、音を 起こしておく
    void unlockGameAudio();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveMode, finish, mash, endlessCpu]);

  // 設定を 変えたら いったん 止める(次の スタートから 効く)
  useEffect(() => {
    clearTimers();
    phaseRef.current = 'idle';
    setPhase('idle');
  }, [version, pTheme, cTheme, mode, intensity, reduce]);

  useEffect(() => {
    setSfxMuted(!sound); // 連打勝負の 持続音も これに 従う
  }, [sound]);

  // キー:← Enter Space → で 連打(会場の 3つの ボタンと 同じ)。終わったら Enter / Space / R で もう一度
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && target.closest('select, input')) return;
      // パネルの ボタンに 残った フォーカスで Space / Enter が そのボタンを 押さないように
      if (target instanceof HTMLButtonElement) target.blur();
      const key = event.key;
      const isPad = key === 'ArrowLeft' || key === 'ArrowRight' || key === 'Enter' || key === ' ';
      if (isPad || key === 'r' || key === 'R') event.preventDefault();
      if (event.repeat) return;
      void unlockGameAudio();
      if (phaseRef.current === 'mash-duel') { if (isPad) mash(); return; }
      if (key === 'Enter' || key === ' ' || key === 'r' || key === 'R') start();
    };
    const onKeyUp = (event: KeyboardEvent) => { if (event.key === ' ') event.preventDefault(); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [mash, start]);

  useEffect(() => () => clearTimers(), []);

  // ?auto=<シナリオ> なら 開いたら すぐ はじめる(設定を 入れた あとに)
  const autoStarted = useRef(false);
  useEffect(() => {
    if (autoStarted.current || !query.get('auto')) return;
    // StrictMode の 2回目でも 動くように、印は 実際に はじめたときに 付ける
    const id = window.setTimeout(() => { autoStarted.current = true; start(scenarioRef.current); }, 300);
    return () => clearTimeout(id);
  }, [start]);

  // 舞台(1920×1080)を 枠の はばに 合わせて 縮める
  const frameRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const fit = () => setScale(frame.getBoundingClientRect().width / 1920);
    const ro = new ResizeObserver(fit);
    ro.observe(frame);
    window.addEventListener('resize', fit);
    fit();
    return () => { ro.disconnect(); window.removeEventListener('resize', fit); };
  }, []);

  // 見える 数値(確かめ用。画面の外に 出す)
  const readoutRef = useRef<HTMLOutputElement>(null);
  useEffect(() => {
    const id = window.setInterval(() => {
      const el = readoutRef.current;
      const duel = frameRef.current?.querySelector<HTMLElement>('.mash-duel');
      if (!el) return;
      if (!duel || phaseRef.current === 'idle') { el.textContent = '—'; return; }
      const v = (name: string) => duel.style.getPropertyValue(name) || '0';
      const elapsed = performance.now() - startRef.current;
      const cpu = phaseRef.current === 'mash-duel' ? cpuNowAt(elapsed) : modeRef.current === 'endless' ? endlessCpu(elapsed) : cpuTargetRef.current;
      el.textContent = `あなた ${countRef.current} / あいて ${cpu}(目標 ${cpuTargetRef.current})・位置 ${Number(v('--pos')).toFixed(0)}%・勢い ${Number(v('--heat-p') || v('--heat')).toFixed(2)}・接戦 ${Number(v('--clash')).toFixed(2)}`;
    }, 120);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fighter = (theme: AttributeTheme, image: string, name: string) => ({ image, name, theme });
  const player = fighter(pTheme, PLAYER_IMAGE, 'あなた');
  const cpu = fighter(cTheme, CPU_IMAGE, 'あいて');
  const duelPhase = phase === 'mash-result' ? 'mash-result' : 'mash-duel';

  const onStageClick = (event: React.MouseEvent) => {
    void unlockGameAudio();
    // ビームの段(ボタン)を 押したときは 中で 数えるので ここでは 数えない
    if ((event.target as HTMLElement).closest('.mash-energy__lane, .mash-duel__rope')) return;
    if (phaseRef.current === 'mash-duel') mash();
    else start();
  };

  return (
    <main className="pv">
      <header className="pv__head">
        <h1>連打勝負「エネルギー対決」の確かめ</h1>
        <small>「いまの 本編」は 本物の src/card/MashDuel.tsx。「まえの つなひき」は 2026年12月13日までの版の写し</small>
      </header>

      <div className="pv__frame" ref={frameRef} onClick={onStageClick}>
        <div className="pv__stage" style={{ transform: `scale(${scale})` } as CSSProperties}>
          <div className="pv__bg" />
          {phase !== 'idle' && (version === 'old' ? (
            <MashDuelOld key={runKey} phase={duelPhase} playerCount={playerCount} cpuCount={cpuTarget}
              winner={winner} byMax={byMax} player={player} cpu={cpu} onMash={mash} />
          ) : (
            <MashDuel key={runKey} phase={duelPhase} playerCount={playerCount} cpuCount={cpuTarget}
              winner={winner} byMax={byMax} player={player} cpu={cpu} onMash={mash}
              intensity={intensity} reduceMotion={reduce} hum={sound} showStats
              cpuCountAt={effectiveMode === 'endless' ? endlessCpu : undefined} />
          ))}
          {phase !== 'mash-duel' && (
            <div className="pv__overlay">
              <strong>{phase === 'idle' ? 'クリック か Enter で スタート' : 'クリック・Enter・R で もう一度'}</strong>
              <small>{version === 'old' ? 'まえの つなひき' : 'いまの 本編(エネルギー対決)'}・{effectiveMode === 'real' ? '本番 5秒' : '時間なし'}・{SCENARIOS.find((s) => s.id === scenario)?.label}</small>
            </div>
          )}
        </div>
      </div>

      <output className="pv__readout" ref={readoutRef}>—</output>

      <section className="pv__panel">
        <div className="pv__row">
          <b>くらべる</b>
          <Seg value={version} onChange={setVersion} items={[{ id: 'old', label: 'まえの つなひき' }, { id: 'new', label: 'いまの 本編(エネルギー対決)' }]} />
          <button type="button" className="pv__go" onClick={() => start()}>▶ スタート / もう一度(R)</button>
          <label><input type="checkbox" checked={sound} onChange={(e) => setSound(e.target.checked)} /> 音</label>
        </div>
        <div className="pv__row">
          <b>モード</b>
          <Seg value={mode} onChange={setMode} items={[{ id: 'real', label: '本番の 5秒' }, { id: 'endless', label: '時間なし(演出の確認)' }]} />
          {version === 'old' && mode === 'endless' && <small>まえの つなひきは 本番の 5秒だけ</small>}
        </div>
        <div className="pv__row">
          <b>シナリオ</b>
          {SCENARIOS.map((s) => (
            <button key={s.id} type="button" aria-pressed={scenario === s.id} title={s.note} onClick={() => start(s.id)}>{s.label}</button>
          ))}
        </div>
        <small className="pv__note">{SCENARIOS.find((s) => s.id === scenario)?.note}。押すと すぐ はじまります(手でも いっしょに 押せます)</small>
        <div className="pv__row">
          <b>あなたの タイプ</b>
          <Seg value={pTheme} onChange={setPTheme} items={ELEMENTS.map((e) => ({ id: e.theme, label: e.attribute }))} />
        </div>
        <div className="pv__row">
          <b>あいての タイプ</b>
          <Seg value={cTheme} onChange={setCTheme} items={ELEMENTS.map((e) => ({ id: e.theme, label: e.attribute }))} />
        </div>
        <div className="pv__row">
          <b>演出の 強さ</b>
          <Seg value={intensity} onChange={setIntensity} items={INTENSITIES} />
          <label><input type="checkbox" checked={reduce} onChange={(e) => setReduce(e.target.checked)} /> 動きを減らす を ためす</label>
          <small>(エネルギー対決だけ)</small>
        </div>
      </section>
    </main>
  );
}

function Seg<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { id: T; label: string }[] }) {
  return (
    <span className="pv__seg">
      {items.map((item) => (
        <button key={item.id} type="button" aria-pressed={value === item.id} onClick={() => onChange(item.id)}>{item.label}</button>
      ))}
    </span>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Preview />
  </StrictMode>,
);
