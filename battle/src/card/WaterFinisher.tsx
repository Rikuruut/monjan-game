import { useLayoutEffect, useRef } from 'react';
import { WATER_FINISHER_ART } from '../BattleEffects';
import { prefersReducedMotion } from '../fx/gsap';
import { CARD_DAMAGE_MS, ELEMENT_FINISHER_ATTACK_MS, SPECIAL_SECOND_IMPACT_MS } from '../timings';
import './waterFinisher.css';

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const out = (v: number) => 1 - (1 - clamp(v)) ** 3;
const smooth = (v: number) => clamp(v) ** 2 * (3 - 2 * clamp(v));

// 波頭から飛ぶ泡と、命中したところから放射状に散る水滴。対戦の乱数は使わない。
const drops = Array.from({ length: 84 }, (_, i) => ({
  phase: i * .618 % 1,
  spread: i * .372 % 1,
  speed: .45 + i * .287 % 1,
  size: 2 + (i % 7),
}));

function spray(ctx: CanvasRenderingContext2D, ms: number, hit: boolean, x: number, y: number) {
  ctx.clearRect(0, 0, 1920, 1080);
  for (const { phase, spread, speed, size } of drops) {
    let dx, dy, alpha;
    if (hit) {
      const t = (ms - phase * SPECIAL_SECOND_IMPACT_MS) / 1000;
      if (t < 0) continue;
      dx = (spread * 2100 - 1850) * speed * t;
      dy = (1340 * t - 1180 * speed) * t;
      alpha = clamp((CARD_DAMAGE_MS - ms) / 550);
    } else {
      const t = (phase + ms * .0018) % 1;
      dx = (spread - .5) * 830 - 220 * t;
      dy = 120 + dx * dx * .00055 - 760 * speed * t * (1 - t);
      alpha = Math.sin(t * Math.PI);
    }
    ctx.globalAlpha = alpha * .84;
    ctx.beginPath();
    ctx.ellipse(x + dx, y + dy, size, size * 1.55, spread - .5, 0, Math.PI * 2);
    ctx.fillStyle = size > 5 ? '#6de5ff' : '#ffffff';
    ctx.fill();
    if (size > 5) {
      ctx.strokeStyle = '#ecffff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
}

export function splashFrame(ms: number) {
  if (ms < 65) return 0;
  if (ms < 155) return 1;
  if (ms < SPECIAL_SECOND_IMPACT_MS + 90) return 2;
  if (ms < 430) return 3;
  if (ms < 640) return 4;
  return 5;
}

export function WaterFinisher({ hit }: { hit: boolean }) {
  const wave = useRef<HTMLDivElement>(null);
  const impact = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLImageElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const water = wave.current!;
    const splash = impact.current!;
    const strip = sheet.current!;
    const reduced = prefersReducedMotion();
    const ctx = canvas.current?.getContext('2d');
    ctx?.setTransform(2 / 3, 0, 0, 2 / 3, 0, 0);
    const start = performance.now();
    let id = 0;
    let previous = -1;
    function draw(now: number) {
      const ms = Math.max(0, now - start);
      if (!hit) {
        // 潮が満ちてから波が立ち上がり、ひと呼吸おいて一気に右へ崩れる。
        const rise = reduced ? 1 : smooth(ms / 1080);
        const rush = reduced ? 0 : smooth((ms - 1170) / (ELEMENT_FINISHER_ATTACK_MS - 1170));
        const x = -1110 + 550 * rise + 560 * rush;
        const height = reduced ? 820 : 130 + 870 * rise + 36 * Math.sin(ms / 194) + 40 * Math.sin(rush * Math.PI);
        water.style.transform = `translateX(${x}px) scaleY(${height / 1080})`;
        if (ctx && !reduced) spray(ctx, ms, false, x + 1110, 1080 - height);
      } else {
        const breakTime = reduced ? 1 : out(ms / 580);
        water.style.transform = `scaleY(${1 - .88 * breakTime})`;
        water.style.opacity = String(1 - breakTime);
        const cell = reduced ? 2 : splashFrame(ms);
        if (cell !== previous) {
          strip.style.transform = `translate(${-(cell % 3) * 512}px, ${-Math.floor(cell / 3) * 512}px)`;
          previous = cell;
        }
        const swell = reduced ? 0 : out((ms - SPECIAL_SECOND_IMPACT_MS) / 420);
        const size = reduced ? 1.7 : 1.35 + 1.25 * out(ms / 200) + 1.35 * swell;
        const fall = reduced ? 0 : 360 * clamp((ms - 400) / 640) ** 2;
        splash.style.transform = `translate(${1590 - 380 * swell}px,${422 + fall}px) scale(${size * 1.27},${size * .85})`;
        splash.style.opacity = String(reduced ? clamp((470 - ms) / 210) : clamp((930 - ms) / 480));
        if (ctx && !reduced) spray(ctx, ms, true, 1590, 422);
      }
      if (ms < (hit ? CARD_DAMAGE_MS : ELEMENT_FINISHER_ATTACK_MS) && (!reduced || hit)) id = requestAnimationFrame(draw);
    }
    draw(start);
    return () => cancelAnimationFrame(id);
  }, [hit]);

  return (
    <div className="water-finisher" aria-hidden="true">
      <div ref={wave} className="water-finisher__wave">
        <img src={WATER_FINISHER_ART.wave} alt="" />
        <div className="water-finisher__sea"><img src={WATER_FINISHER_ART.wave} alt="" /></div>
      </div>
      <div ref={impact} className={hit ? 'water-finisher__splash' : undefined} hidden={!hit}>
        <img ref={sheet} src={WATER_FINISHER_ART.splash} width="1536" height="1024" alt="" />
      </div>
      <canvas ref={canvas} width="1280" height="720" />
    </div>
  );
}
