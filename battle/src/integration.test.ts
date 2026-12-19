import { describe, expect, it } from 'vitest';
import { assetUrl, BASE_URL, battleMonsterUrl, cardPreviewUrl, padButtonOf, publicLinkUrl, readLaunch } from './integration';

describe('撮影・合体の画面とのつなぎ', () => {
  it('?photo= があれば、そのモンスターですぐバトルから始める', () => {
    expect(readLaunch('?photo=abc', true)).toEqual({ photoId: 'abc', playerName: null, skipTitle: true, toGenerator: true });
  });

  it('テストプレイ(?play=demo)は見本のゴリラ × はさみを、選んだ名前ですぐバトルから始める', () => {
    expect(readLaunch('?play=demo&name=%E3%82%B4%E3%83%AA%E3%82%B7%E3%82%B6%E3%83%BC', true))
      .toEqual({ photoId: 'demo', playerName: 'ゴリシザー', skipTitle: true, toGenerator: true, sample: true });
  });

  it('?play=sample はバトルの見本のモンスターですぐバトルから始める', () => {
    expect(readLaunch('?play=sample', true)).toEqual({ photoId: null, playerName: null, skipTitle: true, toGenerator: true, sample: true });
  });

  it('何もなければタイトルから。ビルドしたものだけスタートで撮影の画面へ行く', () => {
    expect(readLaunch('', true)).toEqual({ photoId: null, playerName: null, skipTitle: false, toGenerator: true });
    expect(readLaunch('', false).toGenerator).toBe(false);
    expect(readLaunch('?standalone=1', true).toGenerator).toBe(false);
  });

  it('?card=1 は 見本で タイトルを飛ばす。?round= で相手、?pack=0 で パック選びを飛ばす', () => {
    expect(readLaunch('?card=1', true)).toMatchObject({ photoId: null, skipTitle: true, sample: true });
    // 撮影の モンスター・ふつうの タイトルは 見本ではない(スタッフ画面を 開ける)
    expect(readLaunch('?photo=abc', true).sample).toBeUndefined();
    expect(readLaunch('', true).sample).toBeUndefined();
    expect(readLaunch('?photo=abc&round=3', true)).toMatchObject({ cardRound: 3 });
    expect(readLaunch('?photo=abc&pack=0', true)).toMatchObject({ cardSkipPack: true });
  });

  it('ありがとうの画面のカードは、撮影のモンスターだけ実際に刷ったカードのページ', () => {
    expect(cardPreviewUrl(readLaunch('?photo=abc', true))).toBe('/card?id=abc&embed=1');
    expect(cardPreviewUrl(readLaunch('?photo=20261109_103949', true))).toBe('/card?id=20261109_103949&embed=1');
    expect(cardPreviewUrl(readLaunch('?play=demo&name=%E3%82%B4%E3%83%AA', true))).toBe('/card?id=demo&embed=1&name=%E3%82%B4%E3%83%AA');
    expect(cardPreviewUrl(readLaunch('?play=sample', true))).toBeNull();
    // 見本のモンスターは 中身を data= で渡す(刷るカードと同じ見た目)
    const sample = { id: 'MON-0001', name: 'ドライオン', source: { animal: 'ゴリラ', object: 'はさみ' }, attribute: '土',
      attack: 2000, hp: 4000, description: 'せつめい', image: '/battle/monsters/a.png' } as const;
    const url = cardPreviewUrl(readLaunch('?play=sample', true), sample)!;
    expect(url.startsWith('/card?embed=1&data=')).toBe(true);
    expect(JSON.parse(new URLSearchParams(url.split('?')[1]).get('data')!)).toEqual({
      id: 'MON-0001', name: 'ドライオン', element: '土', attack: 2, hp: 4, animal: 'ゴリラ', object: 'はさみ',
      description: 'せつめい', image: '/battle/monsters/a.png', no: null,
    });
    expect(cardPreviewUrl(readLaunch('?play=sample', false), sample)).toBeNull();   // 単体の開発用(サーバーなし)
    expect(cardPreviewUrl(readLaunch('?photo=abc', false))).toBeNull();          // 単体の開発用(サーバーなし)
    expect(cardPreviewUrl(readLaunch('?photo=abc&standalone=1', true))).toBeNull();
  });

  it('「おうちで みる」QR の もとは 撮影のモンスターだけ(見本・単体は なし)', () => {
    expect(publicLinkUrl(readLaunch('?photo=abc', true))).toBe('/api/public-link/abc');
    expect(publicLinkUrl(readLaunch('?photo=20261109_103949', true))).toBe('/api/public-link/20261109_103949');
    expect(publicLinkUrl(readLaunch('?play=demo&name=%E3%82%B4%E3%83%AA', true))).toBeNull();
    expect(publicLinkUrl(readLaunch('?play=sample', true))).toBeNull();
    expect(publicLinkUrl(readLaunch('?photo=abc', false))).toBeNull();
  });

  it('public/ のファイルには公開する場所を付け、サーバーの API はそのまま', () => {
    expect(assetUrl('/monsters/a.png')).toBe(`${BASE_URL}monsters/a.png`);
    expect(assetUrl('relative.png')).toBe('relative.png');
    expect(battleMonsterUrl('abc')).toBe('/api/battle-monster/abc');
    expect(battleMonsterUrl('demo', 'ゴリ ザミ')).toBe('/api/battle-monster/demo?name=%E3%82%B4%E3%83%AA%20%E3%82%B6%E3%83%9F');
  });

  it('会場の3つのボタンは ← / Enter・Space / →', () => {
    expect(padButtonOf('ArrowLeft')).toBe('left');
    expect(padButtonOf('Enter')).toBe('center');
    expect(padButtonOf(' ')).toBe('center');
    expect(padButtonOf('ArrowRight')).toBe('right');
    expect(padButtonOf('a')).toBeNull();
  });
});
