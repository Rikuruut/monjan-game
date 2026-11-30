import { useEffect, useRef, type CSSProperties } from 'react';
import type { AttributeTheme } from '../attributes';
import { cx } from '../cx';
import { TIERS } from '../fx/feedback';
import { gsap, prefersReducedMotion, useGSAP } from '../fx/gsap';
import { hitStop } from '../fx/hitStop';
import { createShaker, type Shaker } from '../fx/shake';
import { MASH_MAX } from '../game/logic';
import { MASH_DUEL_MS } from '../timings';
import type { Winner } from '../types';

/** 勝った側の ひとこと */
export function winnerMessage(winner: Winner | null, tie: string): string {
  return winner === 'player' ? 'あなたの かち！' : winner === 'cpu' ? 'あいての かち！' : tie;
}

/** 回数が ここに来たら 玉のそばに ひとこと(はげまし) */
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

/**
 * つなひきの玉の位置(0 = 自分のはし 〜 100 = 相手のはし = MAX)。
 * 自分の回数 p が CPU の今の回数 c より多いと 相手へ、少ないと 自分へ 押される。
 * p が MAX に届くと かならず 100(ゴール)。CPU は MAX より少ないので 自分のはしまでは 行かない
 */
export function ropePosition(player: number, cpuNow: number): number {
  const p = Math.min(player, MASH_MAX);
  const c = Math.min(cpuNow, MASH_MAX - 1);
  if (p >= c) return 50 + (50 * (p - c)) / (MASH_MAX - c);
  return 50 - (50 * (c - p)) / MASH_MAX;
}

/** 勢い(0〜1):直近 0.5秒に 何回押したか(5回で いっぱい) */
const HEAT_WINDOW_MS = 500;
const HEAT_FULL = 5;

export interface MashFighter {
  image: string;
  name: string;
  theme: AttributeTheme;
}

// 同じ手・同じ★の連打勝負(つなひき)。会場の3つのボタンのどれでも1回(画面のバーを押しても数える)。
// 進行(いつ終わるか・MAX で すぐ終わる)は useCardBattle が決める。ここは見た目だけ:
// - CPU の回数は 連打の時間をかけて 0 から目標まで増えていく(数字は 終わるまで ？)
// - 玉の位置・勢いの光は requestAnimationFrame で毎フレーム 直接 CSS 変数へ(描き直さない)。玉は ばねで動くので 押すと少し行きすぎる
// - 押すたび:火花・自分の絵が つぶれて伸びる・ボタンが沈む・5回ごとに 小さく揺れる。MAX は ヒットストップ・大きく揺れる・相手が のけぞる
export function MashDuel({
  phase,
  playerCount,
  cpuCount,
  winner,
  byMax,
  player,
  cpu,
  onMash,
}: {
  phase: 'mash-duel' | 'mash-result';
  playerCount: number;
  cpuCount: number;
  winner: Winner | null;
  byMax: boolean;
  player: MashFighter;
  cpu: MashFighter;
  onMash: () => void;
}) {
  const done = phase === 'mash-result';
  const rootRef = useRef<HTMLDivElement>(null);
  const shakerRef = useRef<Shaker | null>(null);
  // 毎フレームの計算に使う値(ref で持って、effect を作り直さない)
  const live = useRef({ player: playerCount, cpuTarget: cpuCount, done, winner, presses: [] as number[] });
  live.current.player = playerCount;
  live.current.cpuTarget = cpuCount;
  live.current.done = done;
  live.current.winner = winner;

  // 玉の ばね・CPU の今の回数・勢い を 毎フレーム
  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof requestAnimationFrame !== 'function') return;
    const start = performance.now();
    let x = 50;
    let velocity = 0;
    let cpuNow = 0;
    let frame = 0;
    const tick = () => {
      const now = performance.now();
      const state = live.current;
      if (!state.done) cpuNow = Math.floor((state.cpuTarget * Math.min(1, (now - start) / MASH_DUEL_MS)));
      // 終わったら:MAX・勝った側のはしへ 押し切る
      const target = state.done
        ? state.winner === 'player' ? 100 : state.winner === 'cpu' ? 0 : 50
        : ropePosition(state.player, cpuNow);
      velocity = (velocity + (target - x) * 0.28) * 0.62;
      x = Math.max(0, Math.min(100, x + velocity));
      state.presses = state.presses.filter((time) => now - time < HEAT_WINDOW_MS);
      const heat = state.done ? 0 : Math.min(1, state.presses.length / HEAT_FULL);
      root.style.setProperty('--pos', x.toFixed(2));
      root.style.setProperty('--heat', heat.toFixed(2));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  // 揺らすのは つなひきの段だけ(見出しの字は ぶらさない)
  useGSAP(() => {
    const arena = rootRef.current?.querySelector('.mash-duel__arena');
    if (!arena) return;
    shakerRef.current = createShaker([arena], { maxX: 18, maxY: 10, maxRotation: 0.6 });
    return () => {
      shakerRef.current?.stop();
      shakerRef.current = null;
    };
  }, { scope: rootRef });

  // 押した:自分の絵が つぶれて伸びる・5回ごとに 小さく揺れる
  useGSAP(() => {
    if (playerCount === 0 || done) return;
    live.current.presses.push(performance.now());
    const avatar = rootRef.current?.querySelector('.mash-duel__side--player .mash-duel__avatar');
    if (avatar) {
      gsap.fromTo(avatar, { scaleX: 1.18, scaleY: 0.84 }, { scaleX: 1, scaleY: 1, duration: 0.28, ease: 'elastic.out(1, 0.4)', overwrite: true });
    }
    if (playerCount % 5 === 0) shakerRef.current?.add(TIERS.small.trauma[1]);
  }, { dependencies: [playerCount], scope: rootRef });

  // 終わった:MAX は 止めて → 大きく揺れて → 相手が のけぞる。時間切れは 負けた側が 小さく押される
  useGSAP(() => {
    const root = rootRef.current;
    if (!done || !root) return;
    if (byMax) {
      hitStop(root, TIERS.large.hitStop[0]);
      shakerRef.current?.add(TIERS.large.trauma[0]);
    } else {
      shakerRef.current?.add(TIERS.medium.trauma[0]);
    }
    // のけぞる側:負けた側。いたみわけ(none)は 両方が 弱く
    const recoil: Array<'player' | 'cpu'> = winner === 'player' ? ['cpu'] : winner === 'cpu' ? ['player'] : ['player', 'cpu'];
    const reduce = prefersReducedMotion();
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

  const cheer = !done ? cheerFor(playerCount) : null;
  const title = !done ? 'れんだ で おしかえせ！' : winnerMessage(winner, 'いたみわけ！');
  return (
    <div
      ref={rootRef}
      className={cx(
        'mash-duel',
        playerCount === 0 && !done && 'mash-duel--waiting',
        done && `mash-duel--done mash-duel--winner-${winner ?? 'none'}`,
        done && byMax && 'mash-duel--max',
      )}
      style={{ '--pos': 50, '--heat': 0 } as CSSProperties}
      role="status"
      aria-live="polite"
    >
      <span className="mash-duel__same">おなじ て！</span>
      <strong className="mash-duel__title" key={done ? 'done' : 'go'}>{title}</strong>
      {/* のこり時間:連打の時間をかけて 右から縮む(終わったら消す) */}
      {!done && (
        <span className="mash-duel__timer" aria-hidden="true">
          <span className="mash-duel__timer-fill" style={{ animationDuration: `${MASH_DUEL_MS}ms` }} />
        </span>
      )}

      <div className="mash-duel__arena">
        <div className={cx('mash-duel__side mash-duel__side--player', `cb-type-${player.theme}`)}>
          <span className="mash-duel__avatar"><img src={player.image} alt="" /></span>
          <span className="mash-duel__label">あなた</span>
        </div>
        <button type="button" className="mash-duel__rope" onClick={onMash} aria-label={`あなたの れんだ ${playerCount}かい`}>
          <span className={cx('mash-duel__half mash-duel__half--cpu', `cb-type-${cpu.theme}`)} />
          <span className={cx('mash-duel__half mash-duel__half--player', `cb-type-${player.theme}`)} />
          <span className="mash-duel__goal" aria-hidden="true">MAX</span>
          <span className="mash-duel__ball" aria-hidden="true">
            {/* 押すたびに 火花(key を変えて やり直す) */}
            {playerCount > 0 && !done && (
              <span className="mash-duel__sparks" key={playerCount}>
                <i /><i /><i /><i /><i />
              </span>
            )}
          </span>
          {cheer && <span className="mash-duel__cheer" key={cheer[0]} aria-hidden="true">{cheer[1]}</span>}
        </button>
        <div className={cx('mash-duel__side mash-duel__side--cpu', `cb-type-${cpu.theme}`)}>
          <span className="mash-duel__avatar"><img src={cpu.image} alt="" /></span>
          <span className="mash-duel__label">あいて</span>
        </div>
      </div>

      <div className="mash-duel__foot">
        {!done ? (
          <>
            {/* 会場の3つのボタンをかたどる。押すたびに3つとも沈む(key で やり直す)。押す前は 呼ぶように はずむ */}
            <span className="mash-duel__buttons" key={playerCount} aria-hidden="true">
              <i>◀</i><i>●</i><i>▶</i>
            </span>
            <span className="mash-duel__keys-text" aria-hidden="true">どれでも れんだ！</span>
            <b className="mash-duel__count" key={`n${playerCount}`}>
              {playerCount}<small> / {MASH_MAX}</small>
            </b>
          </>
        ) : (
          // MAX のときは 相手は まだ押している途中なので、自分の回数だけ
          <span className="mash-duel__score">
            {byMax ? (
              <span>あなた <b>{playerCount}</b> かい！ パーフェクト！</span>
            ) : winner === 'none' ? (
              // いたみわけ:同じ数。このあと 順番に 撃ち合う
              <span>おなじ <b>{playerCount}</b> かい！ おたがいに はんぶん ダメージ</span>
            ) : (
              <>
                <span>あなた <b>{playerCount}</b></span>
                <span className="mash-duel__score-vs">ー</span>
                <span><b aria-label={`あいての れんだ ${cpuCount}かい`}>{cpuCount}</b> あいて</span>
              </>
            )}
          </span>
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
