import { afterEach, describe, expect, it, vi } from 'vitest';
import { burstAt, stopParticleFire, type ParticleFire } from './attackParticles';

// テスト(jsdom)には canvas がないので、絵文字の粒の形を作るところだけ差しかえる
vi.mock('canvas-confetti', () => ({
  default: { shapeFromText: () => ({}), create: vi.fn() },
}));

// canvas-confetti の発射台のかわり(呼ばれた回数だけ数える)
function fakeFire() {
  const shoot = vi.fn(async (_shot: { particleCount: number; startVelocity: number }) => undefined);
  const reset = vi.fn();
  return { fire: Object.assign(shoot, { reset }) as unknown as ParticleFire, shoot, reset };
}

describe('タイプの粒', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('最後の一撃は、少しおいて もう1回はじける', () => {
    vi.useFakeTimers();
    const { fire, shoot } = fakeFire();
    burstAt(fire, 'cpu', 'fire', { final: true });
    const first = shoot.mock.calls.length;
    expect(first).toBeGreaterThan(0);
    vi.advanceTimersByTime(300);
    expect(shoot.mock.calls.length).toBe(first * 2);
  });

  it('必殺技も命中と220ms後の2波。重なる絵文字を増やさず色の粒だけを増やす', () => {
    vi.useFakeTimers();
    const normal = fakeFire();
    const special = fakeFire();
    burstAt(normal.fire, 'cpu', 'earth', { power: 3, final: true });
    burstAt(special.fire, 'cpu', 'earth', { power: 3, final: true, finisher: true });
    const shots = (target: ReturnType<typeof fakeFire>) =>
      target.shoot.mock.calls.map(([shot]) => shot);
    vi.advanceTimersByTime(219);
    expect(shots(special)).toHaveLength(2);
    expect(shots(special)[0].particleCount).toBeGreaterThan(shots(normal)[0].particleCount);
    expect(shots(special)[1]).toEqual(shots(normal)[1]);
    vi.advanceTimersByTime(1);
    expect(shots(special)).toHaveLength(4);
    expect(shots(special)[2].startVelocity).toBeCloseTo(shots(special)[0].startVelocity * 1.3);
  });

  it('止めたあとは、予約していた粒も出さない', () => {
    vi.useFakeTimers();
    const { fire, shoot, reset } = fakeFire();
    burstAt(fire, 'cpu', 'fire', { final: true });
    const first = shoot.mock.calls.length;
    stopParticleFire(fire);
    vi.advanceTimersByTime(300);
    expect(shoot.mock.calls.length).toBe(first);
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it('発射台がないときは何もしない', () => {
    expect(() => stopParticleFire(null)).not.toThrow();
  });
});
