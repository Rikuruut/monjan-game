import { describe, expect, it, vi } from 'vitest';
import { loadBoss, loadGameData, parseMonster } from './loadGameData';

const player = {
  id: 'MON-0001',
  name: 'ボトルマンタ',
  source: { animal: 'エイ', object: '水筒' },
  attribute: '水',
  attack: 2000,
  hp: 4000,
  description: 'テスト',
  image: '/monsters/player.png',
};

const cpu = { ...player, id: 'MON-0002', name: 'パンチイーグル', image: '/monsters/cpu.png' };

describe('モンスターデータ検証', () => {
  it('正しいJSONを読み込める', () => {
    expect(parseMonster(player).id).toBe('MON-0001');
  });

  it('欠損や範囲外の値をエラーにする', () => {
    expect(() => parseMonster({ ...player, hp: 6000 })).toThrow('不正な値');
    expect(() => parseMonster({ ...player, image: 'relative.png' })).toThrow('不正な値');
    expect(() => parseMonster({ name: 'たりない' })).toThrow('形が正しくありません');
  });

  it('設定JSONのIDからプレイヤーとCPUを選ぶ', async () => {
    const values: Record<string, unknown> = {
      '/data/game-config.json': {
        samplePlayerMonsterId: 'MON-0001',
        sampleCpuMonsterId: 'MON-0002',
        monsters: ['/player.json', '/cpu.json'],
      },
      '/player.json': player,
      '/cpu.json': cpu,
    };
    const fetcher = vi.fn(async (input: RequestInfo | URL) => ({
      ok: String(input) in values,
      json: async () => values[String(input)],
    })) as unknown as typeof fetch;

    await expect(loadGameData(fetcher)).resolves.toMatchObject({
      player: { id: 'MON-0001' },
      cpu: { id: 'MON-0002' },
    });
  });

  it('設定を待つ間にボス・1体目・生成結果も取りに行く', async () => {
    const fetcher = vi.fn(async () => ({ ok: false })) as unknown as typeof fetch;
    const loading = loadGameData(fetcher, { photoId: 'abc' });
    for (const url of ['/data/game-config.json', '/data/bosses.json', '/data/round1.json', '/api/battle-monster/abc']) {
      expect(fetcher).toHaveBeenCalledWith(url);
    }
    await expect(loading).rejects.toThrow();
  });

  it('生成したモンスターの ID があれば、プレイヤーはサーバーから読み、CPU は見本から選ぶ', async () => {
    const generated = { ...player, id: 'abc', name: 'ゴリシザー', attribute: 'とがってる', image: '/api/monster-image/abc' };
    const byPath: Record<string, unknown> = {
      '/data/game-config.json': {
        samplePlayerMonsterId: 'MON-0001',
        sampleCpuMonsterId: 'MON-0002',
        monsters: ['/player.json', '/cpu.json'],
      },
      '/player.json': player,
      '/cpu.json': cpu,
      '/api/battle-monster/abc': generated,
    };
    const fetcher = vi.fn(async (input: RequestInfo | URL) => ({
      ok: true,
      json: async () => byPath[String(input)],
    })) as unknown as typeof fetch;

    const data = await loadGameData(fetcher, { photoId: 'abc', pickIndex: () => 0 });
    expect(data.player).toMatchObject({ id: 'abc', name: 'ゴリシザー', image: '/api/monster-image/abc' });
    // 見本のモンスターが CPU になる(プレイヤー役だった見本も相手に選ばれる)
    expect(data.cpu.id).toBe('MON-0001');
  });

  describe('練習の相手', () => {
    const third = { ...player, id: 'MON-0003', name: 'バッタ', image: '/monsters/third.png' };
    // missing:絵が読めない(404)見本の画像
    const fetcherFor = (monsters: Record<string, unknown>, missing: string[] = []) => {
      const byPath: Record<string, unknown> = {
        '/data/game-config.json': {
          samplePlayerMonsterId: 'MON-0001',
          sampleCpuMonsterId: 'MON-0002',
          monsters: Object.keys(monsters),
        },
        ...monsters,
        '/api/battle-monster/abc': { ...player, id: 'abc', image: '/api/monster-image/abc' },
      };
      // ボスの一覧(bosses.json)は ない(404)。CPU は これまでどおり 見本から
      return vi.fn(async (input: RequestInfo | URL) => ({
        ok: !missing.includes(String(input)) && String(input) !== '/data/bosses.json',
        json: async () => byPath[String(input)],
      })) as unknown as typeof fetch;
    };

    it('絵が読めない見本は、練習の相手に選ばない(選べなければ本番の CPU と同じ)', async () => {
      const monsters = { '/player.json': player, '/cpu.json': cpu, '/third.json': third };
      const data = await loadGameData(fetcherFor(monsters, [third.image]));
      expect(data.practiceCpu.id).toBe(data.cpu.id);
    });

    it('見本が3つあるときは、本番の CPU と自分のモンスター以外から選ぶ', async () => {
      const data = await loadGameData(fetcherFor({ '/player.json': player, '/cpu.json': cpu, '/third.json': third }));
      expect(data.cpu.id).toBe('MON-0002');
      expect(data.practiceCpu.id).toBe('MON-0003');
    });

    it('生成したモンスターのときは、本番の CPU 以外の見本から選ぶ', async () => {
      const data = await loadGameData(
        fetcherFor({ '/player.json': player, '/cpu.json': cpu, '/third.json': third }),
        { photoId: 'abc', pickIndex: () => 0 },
      );
      expect(data.cpu.id).toBe('MON-0001');
      expect(data.practiceCpu.id).toBe('MON-0002');
      expect(data.practiceCpu.id).not.toBe(data.cpu.id);
    });

    it('見本が足りないときだけ、本番の CPU と同じにする', async () => {
      const data = await loadGameData(fetcherFor({ '/player.json': player, '/cpu.json': cpu }));
      expect(data.practiceCpu.id).toBe(data.cpu.id);
    });
  });

  describe('ボス(看板モンスター)', () => {
    const bossA = { ...player, id: 'MON-0007', name: 'ボスA', image: '/monsters/boss_a.png' };
    const bossB = { ...player, id: 'MON-0008', name: 'ボスB', image: '/monsters/boss_b.png' };
    const packA = { ...player, id: 'MON-0004', name: 'パックA', image: '/monsters/pack_a.png' };
    const packB = { ...player, id: 'MON-0005', name: 'パックB', image: '/monsters/pack_b.png' };
    // missing:読めない(404)パス。bosses.json を入れると 一覧なし
    const fetcherFor = (missing: string[] = []) => {
      const byPath: Record<string, unknown> = {
        '/data/game-config.json': {
          samplePlayerMonsterId: 'MON-0001',
          sampleCpuMonsterId: 'MON-0002',
          monsters: ['/player.json', '/cpu.json'],
        },
        '/player.json': player,
        '/cpu.json': cpu,
        '/data/bosses.json': {
          bosses: ['/boss_a.json', '/boss_b.json'],
          fallback: ['/pack_a.json', '/pack_b.json'],
          // 攻撃の型は 一覧の側に書く(モンスターの JSON は変えない)。知らない型は 無視
          attack_styles: { '/boss_a.json': 'bite', '/boss_b.json': 'kick' },
        },
        '/boss_a.json': bossA,
        '/boss_b.json': bossB,
        '/pack_a.json': packA,
        '/pack_b.json': packB,
        '/api/battle-monster/abc': { ...player, id: 'abc', image: '/api/monster-image/abc' },
      };
      return vi.fn(async (input: RequestInfo | URL) => {
        const path = String(input);
        const known = byPath[path] !== undefined || path.startsWith('/monsters/');
        return { ok: known && !missing.includes(path), json: async () => byPath[path] };
      }) as unknown as typeof fetch;
    };

    it('看板の中から 絵が読めるものを選ぶ(見本の道も 撮影の道も)', async () => {
      const sample = await loadGameData(fetcherFor([bossA.image]), { pickIndex: () => 0 });
      expect(sample.cpu.id).toBe('MON-0008');
      const photo = await loadGameData(fetcherFor([bossA.image]), { photoId: 'abc', pickIndex: () => 0 });
      expect(photo.cpu.id).toBe('MON-0008');
      // 練習の相手は これまでどおり 見本から(ボスと自分以外)
      expect(photo.practiceCpu.id).toBe('MON-0001');
    });

    // 開発者メニューの「ボス」(2026年12月16日)
    it('bossId の ボスに 決める(見本の道も 撮影の道も)。loadBoss も 同じ', async () => {
      const sample = await loadGameData(fetcherFor(), { pickIndex: () => 0, bossId: 'MON-0008' });
      expect(sample.cpu.id).toBe('MON-0008');
      const photo = await loadGameData(fetcherFor(), { photoId: 'abc', pickIndex: () => 0, bossId: 'MON-0008' });
      expect(photo.cpu.id).toBe('MON-0008');
      expect((await loadBoss(fetcherFor(), { pickIndex: () => 0, bossId: 'MON-0008' }))?.id).toBe('MON-0008');
      expect((await loadBoss(fetcherFor(), { pickIndex: () => 0 }))?.id).toBe('MON-0007');
    });

    it('bossId の ボスが 一覧に ない・絵が 読めないときは ふだんの ランダム', async () => {
      expect((await loadGameData(fetcherFor(), { pickIndex: () => 0, bossId: 'MON-9999' })).cpu.id).toBe('MON-0007');
      expect((await loadGameData(fetcherFor([bossB.image]), { pickIndex: () => 0, bossId: 'MON-0008' })).cpu.id).toBe('MON-0007');
    });

    it('看板が ぜんぶ読めるときは その中からランダム', async () => {
      const data = await loadGameData(fetcherFor(), { pickIndex: (length) => length - 1 });
      expect(data.cpu.id).toBe('MON-0008');
    });

    it('一覧の attack_styles の型を付ける(知らない型・書いていないものは 型なし)', async () => {
      const a = await loadGameData(fetcherFor(), { pickIndex: () => 0 });
      expect(a.cpu.attack_style).toBe('bite');
      const b = await loadGameData(fetcherFor(), { pickIndex: (length) => length - 1 });
      expect(b.cpu.attack_style).toBeUndefined();
      const fallback = await loadGameData(fetcherFor([bossA.image, bossB.image]), { pickIndex: () => 0 });
      expect(fallback.cpu.attack_style).toBeUndefined();
    });

    it('モンスターの JSON の attack_style は 知っている型だけ残す', async () => {
      expect(parseMonster({ ...player, attack_style: 'dive' }).attack_style).toBe('dive');
      expect('attack_style' in parseMonster({ ...player, attack_style: '' })).toBe(false);
      expect('attack_style' in parseMonster({ ...player, attack_style: 'kick' })).toBe(false);
    });

    it('看板の絵が1つもなければ fallback(パックの3体)から選ぶ', async () => {
      const data = await loadGameData(fetcherFor([bossA.image, bossB.image, packA.image]), { pickIndex: () => 0 });
      expect(data.cpu.id).toBe('MON-0005');
    });

    describe('1体目の相手の一覧(round1.json)', () => {
      const r1a = { ...player, id: 'MON-0010', name: 'イチA', image: '/monsters/round1/a.png' };
      const r1b = { ...player, id: 'MON-0011', name: 'イチB', image: '/monsters/round1/b.png' };
      // round1.json を足した fetcher(missing:読めないパス)
      const withRound1 = (missing: string[] = []) => {
        const base = fetcherFor(missing);
        const extra: Record<string, unknown> = {
          '/data/round1.json': { opponents: ['/r1a.json', '/r1b.json'] },
          '/r1a.json': r1a,
          '/r1b.json': r1b,
        };
        return vi.fn(async (input: RequestInfo | URL) => {
          const path = String(input);
          if (extra[path] === undefined) return base(input);
          return { ok: !missing.includes(path), json: async () => extra[path] };
        }) as unknown as typeof fetch;
      };

      it('一覧の中から選ぶ(見本の道も 撮影の道も)', async () => {
        const sample = await loadGameData(withRound1(), { pickIndex: (length) => length - 1 });
        expect(sample.practiceCpu.id).toBe('MON-0011');
        const photo = await loadGameData(withRound1(), { photoId: 'abc', pickIndex: () => 0 });
        expect(photo.practiceCpu.id).toBe('MON-0010');
      });

      it('絵が読めないものは選ばない', async () => {
        const data = await loadGameData(withRound1([r1a.image]), { pickIndex: () => 0 });
        expect(data.practiceCpu.id).toBe('MON-0011');
      });

      it('一覧が1体も読めなければ これまでどおり 見本から', async () => {
        const data = await loadGameData(withRound1([r1a.image, r1b.image]), { photoId: 'abc', pickIndex: () => 0 });
        expect(data.practiceCpu.id).toBe('MON-0001');
        const none = await loadGameData(withRound1(['/data/round1.json']), { photoId: 'abc', pickIndex: () => 0 });
        expect(none.practiceCpu.id).toBe('MON-0001');
      });
    });

    it('bosses.json が読めなければ これまでどおり', async () => {
      const sample = await loadGameData(fetcherFor(['/data/bosses.json']));
      expect(sample.cpu.id).toBe('MON-0002');
      const photo = await loadGameData(fetcherFor(['/data/bosses.json']), { photoId: 'abc', pickIndex: () => 0 });
      expect(photo.cpu.id).toBe('MON-0001');
    });
  });

  it('生成したモンスターを読めなければエラーにする', async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => (
      String(input).startsWith('/api/')
        ? { ok: false, json: async () => ({}) }
        : {
          ok: true,
          json: async () => (String(input).endsWith('game-config.json')
            ? { samplePlayerMonsterId: 'MON-0001', sampleCpuMonsterId: 'MON-0002', monsters: ['/player.json'] }
            : player),
        }
    )) as unknown as typeof fetch;

    await expect(loadGameData(fetcher, { photoId: 'abc' })).rejects.toThrow('読み込めませんでした');
  });
});
