import { GUIDE_IMAGE_PATHS } from '../components/GuideMascot';
import { useEffect, useRef } from 'react';
import type { AttributeTheme } from '../attributes';
import { playLeadAccent, startEnergyHum, stopEnergyHum, updateEnergyHum } from '../audio/mashEnergyAudio';
import { cx } from '../cx';
import { TIERS } from '../fx/feedback';
import { gsap, prefersReducedMotion, useGSAP } from '../fx/gsap';
import { hitStop } from '../fx/hitStop';
import { createShaker, type Shaker } from '../fx/shake';
import { MASH_MAX } from '../game/logic';
import { CARD_TUTORIAL_PUSH_MS, MASH_DUEL_MS } from '../timings';
import type { Winner } from '../types';
import { EnergyRenderer, type EnergyIntensity } from './mashEnergyRenderer';
import './mashDuel.css';

/** 勝った側の ひとこと */
export function winnerMessage(winner: Winner | null, tie: string): string {
  return winner === 'player' ? 'あなたの かち！' : winner === 'cpu' ? 'あいての かち！' : tie;
}

/**
 * つなひきの玉(= ぶつかる所)の位置(0 = 自分のはし 〜 100 = 相手のはし = MAX)。
 * 自分の回数 p が CPU の今の回数 c より多いと 相手へ、少ないと 自分へ 押される。
 * p が MAX に届くと かならず 100(ゴール)。CPU は MAX より少ないので 自分のはしまでは 行かない
 */
export function ropePosition(player: number, cpuNow: number): number {
  const p = Math.min(player, MASH_MAX);
  const c = Math.min(cpuNow, MASH_MAX - 1);
  if (p >= c) return 50 + (50 * (p - c)) / (MASH_MAX - c);
  return 50 - (50 * (c - p)) / MASH_MAX;
}

export interface MashFighter {
  image: string;
  name: string;
  theme: AttributeTheme;
}

// 同じ手・同じ★の連打勝負「エネルギー対決」(2026年12月13日。それまでの つなひき版は generator/archive/20261213_before_mash_energy/)。
// 会場の3つのボタンのどれでも1回(画面の ビームの段を 押しても 数える)。進行(いつ終わるか・MAX で すぐ終わる)は useCardBattle が決める。
// 勝ち負け・回数・時間・MAX・いたみわけ・ropePosition は つなひき版と まったく同じ。ここは 見た目と 音だけ:
// - つなひきの バーの かわりに、自分と相手の絵から タイプの エネルギーが 出て、ぶつかる所(= 玉の位置 --pos)で せめぎ合う
// - 押すたびに 光の波が ぶつかる所へ走り、速く押すほど ビームが 太く・白く・粒が多くなる(--heat を なめらかにしたもの)
// - 押し合いが はじまってから 40〜60%(とくに 45〜55%)に いると 接戦の演出。優勢が 入れかわると 衝撃波と アクセント音
// 毎フレームの計算と描画は requestAnimationFrame の中だけ(React は 描き直さない)

const CHEERS: ReadonlyArray<readonly [number, string]> = [
  [10, 'いいぞ！'],
  [20, 'すごい！'],
  [26, 'あと すこし！'],
];
function cheerFor(count: number): readonly [number, string] | null {
  let found: readonly [number, string] | null = null;
  for (const cheer of CHEERS) if (count >= cheer[0]) found = cheer;
  return found;
}

const HEAT_WINDOW_MS = 500;
const HEAT_FULL = 5;

/** 接戦の調整(プレビューを見て 直す) */
export const CLASH_TUNING = {
  /** 中央から この はば(%)の内側は いちばん強い(45〜55%) */
  peak: 5,
  /** 中央から この はば(%)の外は 接戦なし(40〜60%) */
  edge: 10,
  /** 押し合いが はじまった と みなす:自分が この回数 押して、かつ この時間が たった */
  engagePresses: 4,
  engageMs: 900,
  /** 優勢の入れかわり:この位置を こえたら(行き来で ちらつかないように 幅をもたせる) */
  leadHigh: 56,
  leadLow: 44,
  /** 入れかわりの演出を 続けて出さない時間 */
  leadCooldownMs: 700,
};

export function MashDuel({
  phase,
  playerCount,
  assist = 0,
  cpuCount,
  winner,
  byMax,
  player,
  cpu,
  onMash,
  intensity = 'normal',
  reduceMotion,
  cpuCountAt,
  hum = true,
  showStats = false,
}: {
  phase: 'mash-duel' | 'mash-result';
  playerCount: number;
  assist?: number;
  cpuCount: number;
  winner: Winner | null;
  byMax: boolean;
  player: MashFighter;
  cpu: MashFighter;
  onMash: () => void;
  /** 演出の強さ(本編は normal。試作ページ battle/preview/mash-duel.html で くらべる) */
  intensity?: EnergyIntensity;
  /** 動きを減らす を ためす(ふだんは OS の設定) */
  reduceMotion?: boolean;
  /** CPU の今の回数を 外から決める(試作ページの 時間なしモード)。なければ 5秒で 目標まで */
  cpuCountAt?: (elapsedMs: number) => number;
  /** 持続音・アクセント音を 鳴らすか(消音・音量は 効果音の設定に 従う) */
  hum?: boolean;
  showStats?: boolean;
}) {
  const pushing = phase === 'mash-result' && assist > 0 && winner === null;
  const done = phase === 'mash-result' && !pushing;
  const reduce = reduceMotion ?? prefersReducedMotion();
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const leadRef = useRef<HTMLSpanElement>(null);
  const shakerRef = useRef<Shaker | null>(null);
  const rendererRef = useRef<EnergyRenderer | null>(null);
  const prevCount = useRef(playerCount);
  const live = useRef({
    player: playerCount, cpuTarget: cpuCount, done, winner, byMax, pushing,
    presses: [] as number[], cpuCountAt, hum, kick: 0,
  });
  live.current.player = playerCount;
  live.current.cpuTarget = cpuCount;
  live.current.done = done;
  live.current.pushing = pushing;
  live.current.winner = winner;
  live.current.byMax = byMax;
  live.current.cpuCountAt = cpuCountAt;
  live.current.hum = hum;

  // 描き手を作って、毎フレーム 動かす
  useEffect(() => {
    const root = rootRef.current;
    const canvas = canvasRef.current;
    if (!root || !canvas || typeof requestAnimationFrame !== 'function') return;
    const arena = canvas.parentElement as HTMLElement;
    const pAvatar = root.querySelector<HTMLElement>('.mash-duel__side--player .mash-duel__avatar');
    const cAvatar = root.querySelector<HTMLElement>('.mash-duel__side--cpu .mash-duel__avatar');
    const point = root.querySelector<HTMLElement>('.mash-energy__point');
    const glow = root.querySelector<HTMLElement>('.mash-energy__glow');
    const playerAura = root.querySelector<HTMLElement>('.mash-duel__side--player .mash-energy__aura');
    const cpuAura = root.querySelector<HTMLElement>('.mash-duel__side--cpu .mash-energy__aura');
    if (!pAvatar || !cAvatar || !point || !glow || !playerAura || !cpuAura) return;
    // 位置は offset で測る(舞台の縮小 transform の 影響を受けない)
    const offsetIn = (el: HTMLElement) => {
      let x = 0;
      let y = 0;
      let node: HTMLElement | null = el;
      while (node && node !== arena) { x += node.offsetLeft; y += node.offsetTop; node = node.offsetParent as HTMLElement | null; }
      return { x, y };
    };
    const p = offsetIn(pAvatar);
    const c = offsetIn(cAvatar);
    const layout = {
      width: arena.offsetWidth,
      height: arena.offsetHeight,
      xL: p.x + pAvatar.offsetWidth - 4,
      xR: c.x + 4,
      y: p.y + pAvatar.offsetHeight / 2,
    };
    let renderer: EnergyRenderer;
    try {
      renderer = new EnergyRenderer(canvas, layout, { player: player.theme, cpu: cpu.theme }, intensity, reduce);
    } catch {
      return; // canvas が使えない(テストの jsdom など):見た目だけなので 何もしない
    }
    rendererRef.current = renderer;
    if (live.current.hum) startEnergyHum();

    const start = performance.now();
    let last = start;
    let x = 50;
    let velocity = 0;
    let cpuNow = 0;
    const cpuPresses: number[] = [];
    let heatP = 0;
    let heatC = 0;
    let clash = 0;
    let engage = 0;
    let boostP = 0;
    let boostC = 0;
    let fade = 1;
    let lead: 'player' | 'cpu' | null = null;
    let leadAt = -Infinity;
    let tag = '';
    let tagUntil = 0;
    let finished = false;
    let pushStart: number | null = null;
    let pushFrom = 0;
    let pushBeat = -1;
    let frame = 0;
    let lastPos = '';
    let lastHeat = -1;

    const setTag = (text: string, kind: string) => {
      const el = leadRef.current;
      if (!el || tag === `${kind}:${text}`) return;
      tag = `${kind}:${text}`;
      el.textContent = text;
      el.className = cx('mash-energy__lead', text && `mash-energy__lead--${kind}`);
    };

    const tick = () => {
      const now = performance.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const state = live.current;
      const elapsed = now - start;

      // CPU の今の回数(本編と同じ式。時間なしモードだけ 外から)
      if (!state.done && !state.pushing) {
        const next = state.cpuCountAt
          ? state.cpuCountAt(elapsed)
          : Math.floor(state.cpuTarget * Math.min(1, elapsed / MASH_DUEL_MS));
        if (next > cpuNow) {
          for (let i = cpuNow; i < next; i++) cpuPresses.push(now);
          renderer.pulse('cpu');
        }
        cpuNow = next;
      }
      // 玉(ぶつかる所)の ばね:本編と同じ
      const target = state.done
        ? state.winner === 'player' ? 100 : state.winner === 'cpu' ? 0 : 50
        : ropePosition(state.player, cpuNow);
      if (state.pushing) {
        if (pushStart === null) {
          pushStart = now;
          pushFrom = x;
          velocity = 0;
        }
        // 登場後、接点を3回押し込む。マスコットとビームは同じ位置を参照する。
        const progress = Math.max(0, Math.min(1, (now - pushStart - 360) / (CARD_TUTORIAL_PUSH_MS - 440)));
        const beat = Math.min(2, Math.floor(progress * 3));
        const t = progress * 3 - beat;
        const pushed = (beat + t * t * (3 - 2 * t)) / 3;
        x = pushFrom + (100 - pushFrom) * (reduce ? progress : pushed);
        if (progress > 0 && beat !== pushBeat) {
          pushBeat = beat;
          boostP = 1;
          state.kick = 1;
          renderer.pulse('player', 1);
          if (!reduce) renderer.burst(14, 1, 1);
        }
      } else {
        velocity = (velocity + (target - x) * 0.28) * 0.62;
        x = Math.max(0, Math.min(100, x + velocity));
      }

      // 勢い:本編の式(直近 0.5秒に 何回)を、上がるときは すばやく・下がるときは ゆっくり なめらかに
      while (state.presses.length && now - state.presses[0] >= HEAT_WINDOW_MS) state.presses.shift();
      while (cpuPresses.length && now - cpuPresses[0] >= HEAT_WINDOW_MS) cpuPresses.shift();
      const rawP = state.done ? 0 : Math.min(1, state.presses.length / HEAT_FULL);
      const rawC = state.done ? 0 : Math.min(1, cpuPresses.length / HEAT_FULL);
      const follow = (cur: number, to: number) => cur + (to - cur) * (1 - Math.exp(-dt / (to > cur ? 0.07 : 0.45)));
      heatP = follow(heatP, Math.max(rawP, state.kick));
      heatC = follow(heatC, rawC);
      state.kick = Math.max(0, state.kick - dt * 3);

      // 接戦:押し合いが はじまってから(はじめは かならず 中央なので すぐには 出さない)
      const engaged = !state.done && !state.pushing && state.player >= CLASH_TUNING.engagePresses && elapsed >= CLASH_TUNING.engageMs;
      engage += ((engaged ? 1 : 0) - engage) * (1 - Math.exp(-dt / 0.35));
      const d = Math.abs(x - 50);
      const closeness = Math.max(0, Math.min(1, (CLASH_TUNING.edge - d) / (CLASH_TUNING.edge - CLASH_TUNING.peak)));
      const clashTarget = engage * closeness * (0.55 + 0.45 * Math.max(heatP, heatC));
      clash += (clashTarget - clash) * (1 - Math.exp(-dt / 0.25)); // なめらかに(境目で ちらつかない)

      // 優勢の 入れかわり(幅をもたせて 行き来で ちらつかないように)
      if (engaged) {
        const nextLead = x >= CLASH_TUNING.leadHigh ? 'player' : x <= CLASH_TUNING.leadLow ? 'cpu' : lead;
        if (nextLead && nextLead !== lead) {
          const prev = lead;
          lead = nextLead;
          if (prev && now - leadAt >= CLASH_TUNING.leadCooldownMs) {
            leadAt = now;
            const pushback = nextLead === 'player';
            renderer.shockwave(pushback ? 0.9 : 0.5);
            renderer.burst(pushback ? 26 : 12, pushback ? 1 : -1, 1.2);
            if (pushback) boostP = 1; else boostC = 0.8;
            if (state.hum) playLeadAccent(pushback);
            if (pushback) { setTag('おしかえした！', 'turn'); tagUntil = now + 900; }
            if (!reduce && pushback) shakerRef.current?.add(TIERS.small.trauma[1]);
          }
        }
      }
      // 接戦は 衝撃波を くり返す
      if (!state.done && clash > 0.55 && Math.random() < dt * (1.2 + clash * 1.6)) renderer.shockwave(0.25 + clash * 0.3);
      boostP = Math.max(0, boostP - dt * 2.4);
      boostC = Math.max(0, boostC - dt * 2.4);

      // 札:押し返した!(少しのあいだ)> 接戦 > 押されている
      if (state.done || state.pushing) setTag('', 'none');
      else if (now < tagUntil) { /* おしかえした！ を 出したまま */ }
      else if (clash > 0.6) setTag('ぎりぎり！', 'clash');
      else if (engaged && x < 40) setTag('おしかえせ！', 'cpu');
      else setTag('', 'none');

      // 終わったら:MAX は ぶつかる所が 相手へ 届いて はじける。ビームは だんだん 消える
      if (state.done && !finished) {
        finished = true;
        if (state.byMax) {
          renderer.shockwave(1.3);
          renderer.burst(60, 1, 1.5);
        } else {
          renderer.shockwave(0.7);
          renderer.burst(24, 0, 1);
        }
        stopEnergyHum();
      }
      if (state.done) fade = Math.max(0, fade - dt / 1.4);

      // 接点と背景の光はそれぞれの幅に対する割合で移動。毎フレームの更新は使う要素だけに絞る。
      const pos = x.toFixed(2);
      if (pos !== lastPos) {
        lastPos = pos;
        point.style.transform = 'translateX(' + pos + '%)';
        glow.style.transform = 'translateX(' + (x - 50).toFixed(2) + '%)';
      }
      if (rawP !== lastHeat) {
        lastHeat = rawP;
        glow.style.opacity = String(rawP);
      }
      playerAura.style.setProperty('--aura-heat', heatP.toFixed(3));
      cpuAura.style.setProperty('--aura-heat', heatC.toFixed(3));
      if (showStats) {
        // 試作ページの計器だけが読む値。通常の戦闘では子孫全体のスタイルを更新しない。
        root.style.setProperty('--pos', pos);
        root.style.setProperty('--heat-p', heatP.toFixed(3));
        root.style.setProperty('--clash', clash.toFixed(3));
      }

      renderer.render({ pos: x, heatP, heatC, clash, boostP, boostC, fade }, dt);
      if (!state.done && state.hum) updateEnergyHum(heatP, clash);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      stopEnergyHum();
      renderer.destroy();
      rendererRef.current = null;
    };
    // 描き手は 1回の勝負に 1つ(タイプ・強さを変えたら 作り直す)
  }, [player.theme, cpu.theme, intensity, reduce, showStats]);

  // 揺らすのは エネルギーの段だけ(見出しの字は ぶらさない)。本編と同じ
  useGSAP(() => {
    const arena = rootRef.current?.querySelector('.mash-duel__arena');
    if (!arena) return;
    shakerRef.current = createShaker([arena], { maxX: 18, maxY: 10, maxRotation: 0.6 });
    return () => {
      shakerRef.current?.stop();
      shakerRef.current = null;
    };
  }, { scope: rootRef });

  // 押した:光の波が走る・すぐ 少し 強くなる・自分の絵が つぶれて伸びる・5回ごとに 小さく揺れる(本編と同じ)
  useGSAP(() => {
    const prev = prevCount.current;
    prevCount.current = playerCount;
    if (playerCount <= prev || done) return; // 時間なしモードの 回数の まきもどし は 押したことに しない
    const now = performance.now();
    for (let i = prev; i < playerCount; i++) live.current.presses.push(now);
    live.current.kick = Math.max(live.current.kick, 0.3); // 1回 押しただけでも すぐ 分かる
    rendererRef.current?.pulse('player', 1);
    const avatar = rootRef.current?.querySelector('.mash-duel__side--player .mash-duel__avatar');
    if (avatar) {
      gsap.fromTo(avatar, { scaleX: 1.18, scaleY: 0.84 }, { scaleX: 1, scaleY: 1, duration: 0.28, ease: 'elastic.out(1, 0.4)', overwrite: true });
    }
    if (playerCount % 5 === 0) shakerRef.current?.add(TIERS.small.trauma[1]);
  }, { dependencies: [playerCount], scope: rootRef });

  // 終わった:本編と同じ(MAX は 止めて → 大きく揺れて → 相手が のけぞる)
  useGSAP(() => {
    const root = rootRef.current;
    if (!done || !root) return;
    if (byMax) {
      hitStop(root, TIERS.large.hitStop[0]);
      shakerRef.current?.add(TIERS.large.trauma[0]);
    } else {
      shakerRef.current?.add(TIERS.medium.trauma[0]);
    }
    const recoil: Array<'player' | 'cpu'> = winner === 'player' ? ['cpu'] : winner === 'cpu' ? ['player'] : ['player', 'cpu'];
    const push = reduce ? 10 : byMax ? 60 : winner === 'none' ? 20 : 30;
    for (const side of recoil) {
      const avatar = root.querySelector(`.mash-duel__side--${side} .mash-duel__avatar`);
      if (!avatar) continue;
      const dir = side === 'cpu' ? 1 : -1;
      gsap.timeline()
        .fromTo(avatar, { x: 0, rotation: 0 }, { x: dir * push, rotation: dir * (byMax ? 14 : winner === 'none' ? 5 : 7), duration: 0.12, ease: 'power2.out' })
        .to(avatar, { x: 0, rotation: 0, duration: 0.6, ease: 'elastic.out(1, 0.35)' });
    }
  }, { dependencies: [done], scope: rootRef });

  const cheer = !done && !pushing ? cheerFor(playerCount) : null;
  const title = pushing ? 'モンモンが おてつだい！' : done && assist ? 'いっしょに 勝った！' : !done ? 'れんだ で おしかえせ！' : winnerMessage(winner, 'いたみわけ！');
  return (
    <div
      ref={rootRef}
      className={cx(
        'mash-duel mash-duel--energy',
        `mash-energy--${intensity}`,
        reduce && 'mash-energy--reduce',
        pushing && 'mash-duel--pushing',
        playerCount === 0 && !done && !pushing && 'mash-duel--waiting',
        done && `mash-duel--done mash-duel--winner-${winner ?? 'none'}`,
        done && byMax && 'mash-duel--max',
      )}
      role="status"
      aria-live="polite"
    >
      <span className="mash-energy__backlight" aria-hidden="true"><span className="mash-energy__glow" /></span>
      <span className="mash-duel__same">おなじ て！</span>
      <strong className="mash-duel__title" key={pushing ? 'push' : done ? 'done' : 'go'}>{title}</strong>
      {!done && !pushing && (
        <span className="mash-duel__timer" aria-hidden="true">
          {/* 時間なしモード(試作ページ)は バーを 止めて いっぱいのまま */}
          <span className="mash-duel__timer-fill" style={cpuCountAt ? { animation: 'none' } : { animationDuration: `${MASH_DUEL_MS}ms` }} />
        </span>
      )}

      <div className="mash-duel__arena">
        <canvas ref={canvasRef} className="mash-energy__canvas" aria-hidden="true" />
        <div className={cx('mash-duel__side mash-duel__side--player', `cb-type-${player.theme}`)}>
          <span className="mash-energy__aura" aria-hidden="true"><i /></span>
          <span className="mash-duel__avatar"><img src={player.image} alt="" /></span>
          <span className="mash-duel__label">あなた</span>
        </div>
        <button type="button" className="mash-energy__lane" onClick={onMash} aria-label={`あなたの れんだ ${playerCount}かい`}>
          <span className="mash-energy__point" aria-hidden="true">
            {pushing && (
              <span className="mash-energy__helper" data-testid="monmon-push">
                <img src={GUIDE_IMAGE_PATHS.talk} alt="" />
              </span>
            )}
            {cheer && <span className="mash-duel__cheer" key={cheer[0]}>{cheer[1]}</span>}
            <span ref={leadRef} className="mash-energy__lead" />
          </span>
        </button>
        <div className={cx('mash-duel__side mash-duel__side--cpu', `cb-type-${cpu.theme}`)}>
          <span className="mash-energy__aura" aria-hidden="true"><i /></span>
          <span className="mash-duel__avatar"><img src={cpu.image} alt="" /></span>
          <span className="mash-duel__label">あいて</span>
          <span className="mash-energy__goal" aria-hidden="true">MAX</span>
        </div>
      </div>

      <div className="mash-duel__foot">
        {pushing ? (
          <span className="mash-duel__score">いっしょに おしかえすよ！</span>
        ) : !done ? (
          <>
            <span className="mash-duel__buttons" key={playerCount} aria-hidden="true">
              <i className="mash-duel__key--left">◀</i><i className="mash-duel__key--center">●</i><i className="mash-duel__key--right">▶</i>
            </span>
            <span className="mash-duel__keys-text" aria-hidden="true">どれでも れんだ！</span>
          </>
        ) : (
          assist > 0 ? (
            <span className="mash-duel__score">
              <img src={GUIDE_IMAGE_PATHS.idle} width={112} height={112} alt="" />
              モンモンの れんだ <b>＋{assist}回</b>
            </span>
          ) : (byMax || winner === 'none') && (
            <span className="mash-duel__score">
              {byMax ? 'パーフェクト！' : 'おたがいに はんぶん ダメージ'}
            </span>
          )
        )}
      </div>

      {done && byMax && (
        <>
          <div className="mash-duel__flash" aria-hidden="true" />
          <strong className="mash-duel__max" aria-label="MAX">MAX!!</strong>
        </>
      )}
    </div>
  );
}

