import { useLayoutEffect, useRef } from 'react';
import { FIRE_FINISHER_ART } from '../BattleEffects';
import { prefersReducedMotion } from '../fx/gsap';
import { CARD_DAMAGE_MS, ELEMENT_FINISHER_ATTACK_MS, FIRE_FINISHER_FLIGHT_MS, SPECIAL_SECOND_IMPACT_MS } from '../timings';
import './fireFinisher.css';

const clamp = (t: number) => Math.min(1, Math.max(0, t));
const easeOut = (t: number) => 1 - (1 - clamp(t)) ** 3;
const TAU = Math.PI * 2;
const LAUNCH_MS = ELEMENT_FINISHER_ATTACK_MS - FIRE_FINISHER_FLIGHT_MS;
const CELL = 512;
const WAKE_COLORS = ['#ef3008', '#ff7300', '#ffce21', '#fff9b6'];

// 3列×2行。端末のフレーム数には依存させず、音の時刻からコマを選ぶ。
export function fireFrame(ms: number, hit: boolean): number {
  if (!hit) return Math.floor(ms / 78) % 6;
  if (ms < 62) return 0;
  if (ms < 138) return 1;
  if (ms < SPECIAL_SECOND_IMPACT_MS + 74) return 2;
  if (ms < 415) return 3;
  if (ms < 610) return 4;
  return 5;
}

// 発射時だけ、火球の後ろから流れる炎を先細りの曲線で描く。
function drawWake(ctx: CanvasRenderingContext2D, x: number, y: number, flight: number, ms: number) {
  const length = Math.sqrt(flight) * 1140;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(0.08);
  ctx.globalAlpha = clamp(flight * 6);
  for (let i = 0; i < 12; i++) {
    if (i % 3 === 0) {
      const color = WAKE_COLORS[i / 3];
      const gradient = ctx.createLinearGradient(-length, 0, 0, 0);
      gradient.addColorStop(0, color + '00');
      gradient.addColorStop(.48, color + 'a0');
      gradient.addColorStop(1, color);
      ctx.fillStyle = gradient;
    }
    const t = ms * 0.026 + i * 3.9;
    const tail = -length * (0.76 + 0.18 * Math.sin(t));
    const offset = Math.sin(i * 2.4) * (195 - i * 10);
    const curl = offset + 78 * Math.sin(t * 0.65);
    ctx.beginPath();
    ctx.moveTo(0, offset - 72);
    ctx.bezierCurveTo(tail * .4, offset - 95, tail * .55, curl + 24, tail, curl);
    ctx.bezierCurveTo(tail * .64, curl + 44, tail * .3, offset + 45, 0, offset + 65);
    ctx.fill();
  }
  ctx.restore();
}

// 同じ粒が集まり、飛ぶ間は尾を引き、命中後は重力で降り注ぐ。ゲームの乱数は使わない。
const sparks = Array.from({ length: 96 }, (_, i) => ({
  angle: i * 2.39996,
  phase: (i * 0.41421) % 1,
  speed: 0.35 + (i * 0.371) % 1,
  size: 2 + i % 5,
  color: ['#fffcdc', '#ffb62c', '#ff530c', '#ffe75c'][i % 4],
}));

function drawSparks(ctx: CanvasRenderingContext2D, ms: number, hit: boolean, x: number, y: number, flight: number) {
  ctx.clearRect(0, 0, 1920, 1080);
  if (!hit && flight > 0) drawWake(ctx, x, y, flight, ms);
  if (hit && ms < 420) {
    const wave = ms / 420;
    ctx.globalAlpha = .65 * (1 - wave) ** 2;
    ctx.strokeStyle = '#fff6bc';
    ctx.lineWidth = 14 * (1 - wave) + 2;
    ctx.beginPath();
    ctx.ellipse(x, y, 180 + 1830 * wave, 130 + 1130 * wave, 0, 0, TAU);
    ctx.stroke();
  }
  ctx.lineCap = 'round';
  for (const spark of sparks) {
    const { angle, phase, speed, size, color } = spark;
    let px, py, dx, dy;
    if (hit) {
      const t = (ms - (phase > 0.6 ? SPECIAL_SECOND_IMPACT_MS : 0)) / 1000;
      if (t < 0) continue;
      const radius = 1350 * (1 - Math.exp(-3 * t));
      dx = Math.cos(angle) * speed;
      dy = Math.sin(angle) * speed;
      px = x + dx * radius - t * 480;
      py = y + dy * radius * .62 + t * t * 490;
      dx *= 68 * Math.exp(-4 * t);
      dy = dy * 68 * Math.exp(-4 * t) + t * 16;
      ctx.globalAlpha = clamp((CARD_DAMAGE_MS - ms) / 460) * (.8 + .2 * Math.sin(t * 18 + angle));
    } else if (flight > 0) {
      const distance = phase * flight * 1350;
      px = x - distance;
      py = y - distance * 0.08 + Math.sin(angle) * (65 + 145 * speed);
      dx = (40 + 200 * speed) * flight;
      dy = dx * 0.08;
      ctx.globalAlpha = (1 - phase) * clamp(flight * 20);
    } else {
      const t = (phase + ms * speed / 900) % 1;
      const a = angle + t * 1.7;
      const radius = 160 + (1 - t) * 880;
      px = x + Math.cos(a) * radius;
      py = y + Math.sin(a) * radius;
      dx = -Math.cos(a - 0.6) * size * 5;
      dy = -Math.sin(a - 0.6) * size * 5;
      ctx.globalAlpha = Math.sin(t * Math.PI);
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = size;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px - dx, py - dy);
    ctx.stroke();
  }
}

// 命中の切り替えは useCardBattle のタイマーだけが行う。描画が遅れてもHP・音と同期する。
export function FireFinisher({ hit }: { hit: boolean }) {
  const sprite = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLImageElement>(null);
  const glow = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const image = sprite.current!;
    const strip = sheet.current!;
    const light = glow.current!;
    const ctx = canvas.current?.getContext('2d');
    // 火の粉と尾だけを縮小描画。画像とカードの解像度は維持する。
    ctx?.setTransform(2 / 3, 0, 0, 2 / 3, 0, 0);
    const reduced = prefersReducedMotion();
    const start = performance.now();
    let frame = 0;
    let lastCell = -1;
    function draw(now: number) {
      const ms = Math.max(0, now - start);
      // 発射前の間も火の粉は動かす。火球の成長と飛行には元の速さを使う。
      const rise = reduced ? 1 : easeOut(ms / 868);
      const flight = reduced ? 0 : clamp((ms - LAUNCH_MS) / FIRE_FINISHER_FLIGHT_MS) ** 2;
      const x = hit ? 1590 : 330 + 435 * rise + 825 * flight;
      const y = hit ? 422 : 422 - 62 * rise + 62 * flight;
      const cell = reduced ? 2 : fireFrame(ms, hit);
      if (lastCell !== cell) {
        strip.style.transform = `translate(${-(cell % 3) * CELL}px,${-Math.floor(cell / 3) * CELL}px)`;
        lastCell = cell;
      }
      if (hit) {
        // 2音目から爆風が手前へ抜け、中心の開いた煙の向こうにダメージが見える。
        const wave = reduced ? 0 : easeOut((ms - SPECIAL_SECOND_IMPACT_MS) / 350);
        const scale = reduced ? 1.65 : cell === 0 ? 3.2 : 1.6 + 1.05 * easeOut(ms / 215) + 1.42 * wave;
        const drift = reduced ? 0 : clamp((ms - 365) / 560);
        image.style.transform = `translate(${x - 325 * wave - 92 * drift}px, ${y + 54 * wave - 154 * drift}px) scale(${scale * 1.24},${scale * .88})`;
        image.style.opacity = String(reduced ? clamp((470 - ms) / 200) : clamp((900 - ms) / 480));
        light.style.transform = `translate(${x}px,${y}px) scale(${reduced ? 1 : 1.2 + wave * 1.4})`;
        light.style.opacity = String(clamp((530 - ms) / 270) * (cell === 0 ? 1 : .86));
      } else {
        const pulse = reduced ? 0 : .022 * Math.sin(ms * .022);
        const size = reduced ? 1.18 : .12 + 1.26 * easeOut(ms / 1008) + pulse - .11 * flight;
        const turns = reduced ? 0 : .8 * easeOut(ms / 900) + ms * .00044 + .65 * flight;
        const move = `translate(${x}px,${y}px)`;
        image.style.transform = `${move} scale(${size}) rotate(${turns}rad)`;
        light.style.transform = `${move} scale(${size * (.78 + flight)},${size * .78})`;
        light.style.opacity = String(.66 + .24 * rise + pulse * 4);
      }
      if (ctx && !reduced) drawSparks(ctx, ms, hit, x, y, flight);
      if (ms < (hit ? CARD_DAMAGE_MS : ELEMENT_FINISHER_ATTACK_MS) && (!reduced || hit)) {
        frame = requestAnimationFrame(draw);
      }
    }
    draw(start);
    return () => cancelAnimationFrame(frame);
  }, [hit]);

  return (
    <div className="fire-finisher" aria-hidden="true">
      <div className="fire-finisher__glow" ref={glow} />
      <canvas ref={canvas} width="1280" height="720" />
      <div ref={sprite} className={hit ? 'fire-finisher__blast' : 'fire-finisher__sun'}>
        <img key={hit ? 'blast' : 'sun'} ref={sheet} width={CELL * 3} height={CELL * 2}
          src={hit ? FIRE_FINISHER_ART.blast : FIRE_FINISHER_ART.sun} alt="" draggable={false} />
      </div>
    </div>
  );
}
