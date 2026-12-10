import { describe, expect, it } from 'vitest';
import { assetUrl, BASE_URL, battleMonsterUrl, cardPreviewUrl, padButtonOf, publicLinkUrl, readLaunch } from './integration';

describe('撮影・合体の画面とのつなぎ', () => {
  it('?photo= があれば、そのモンスターですぐバトルから始める', () => {
    expect(readLaunch('?photo=abc', true)).toEqual({ photoId: 'abc', playerName: null, skipTitle: true, toGenerator: true });
  });

  it('テストプレイ(?play=demo)は見本のゴリラ × はさみを、選んだ名前ですぐバトルから始める', () => {
    expect(readLaunch('?play=demo&name=%E3%82%B4%E3%83%AA%E3%82%B7%E3%82%B6%E3%83%BC', true))
      .toEqual({ photoId: 'demo', playerName: 'ゴリシザー', skipTitle: true, toGenerator: true });
  });

  it('?play=sample はバトルの見本のモンスターですぐバトルから始める', () => {
    expect(readLaunch('?play=sample', true)).toEqual({ photoId: null, playerName: null, skipTitle: true, toGenerator: true });
  });

  it('何もなければタイトルから。ビルドしたものだけスタートで撮影の画面へ行く', () => {
    expect(readLaunch('', true)).toEqual({ photoId: null, playerName: null, skipTitle: false, toGenerator: true });
    expect(readLaunch('', false).toGenerator).toBe(false);
    expect(readLaunch('?standalone=1', true).toGenerator).toBe(false);
  });

  it('?card=1 は 見本で タイトルを飛ばす。?round= で相手、?pack=0 で パック選びを飛ばす', () => {
    expect(readLaunch('?card=1', true)).toMatchObject({ photoId: null, skipTitle: true });
    expect(readLaunch('?photo=abc&round=3', true)).toMatchObject({ cardRound: 3 });
    expect(readLaunch('?photo=abc&pack=0', true)).toMatchObject({ cardSkipPack: true });
  });

  it('ありがとうの画面のカードは、撮影のモンスターだけ実際に刷ったカードのページ', () => {
    expect(cardPreviewUrl(readLaunch('?photo=abc', true))).toBe('/card?id=abc&embed=1');
    expect(cardPreviewUrl(readLaunch('?photo=20261109_103949', true))).toBe('/card?id=20261109_103949&embed=1');
    expect(cardPreviewUrl(readLaunch('?play=demo&name=%E3%82%B4%E3%83%AA', true))).toBe('/card?id=demo&embed=1&name=%E3%82%B4%E3%83%AA');
    expect(cardPreviewUrl(readLaunch('?play=sample', true))).toBeNull();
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
