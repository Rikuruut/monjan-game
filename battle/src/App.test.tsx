import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { CEREMONY_LOCK_MS } from './card/ceremony';
import { INTRO_LINES } from './screens/IntroScreen';
import { saveTitleBgmHandoff, startGameBgm } from './audio/gameBgm';
import { preloadBattleBgm, previewBattleBgmSeam, startBattleBgm, stopBattleBgm } from './audio/battleBgm';
import { playGameSound } from './audio/gameAudio';
import { bootOnce } from './boot/bootLoader';
import { prepareGuideArt } from './components/guideArt';
import { navigateTo, readLaunch } from './integration';
import {
  AUTOPLAY_HOWTO_MS,
  AUTOPLAY_INTRO_MS,
  AUTOPLAY_KEY_MS,
  AUTOPLAY_TITLE_MS,
  CARD_CLASH_IN_MS,
  CARD_CPU_TURN_MS,
  CARD_TUTORIAL_PLACE_MS,
  CARD_TUTORIAL_THINK_MS,
  CARD_DEV_DEMO_LEAD_MS,
  CARD_ENCOUNTER_MS,
  CARD_JANKEN_TOTAL_MS,
  CARD_PLAYER_PLACE_MS,
  CARD_REVEAL_MS,
  SPLASH_FADE_MS,
  SPLASH_MAX_MS,
  SPLASH_MIN_MS,
  SPLASH_STUDIO_MS,
} from './timings';

// 画面の切りかえ(タイトル → カードバトル → リザルト → カードゲット → タイトル)と、会場の3つのボタン・開発者メニュー。
// 開発者メニューの パネルは 共通(generator/static/common/dev-menu/。DevMenu.tsx が つなぐ)。左列の カテゴリーが role=tab
// カードバトルの中の進み方は card/CardBattle.test.tsx。これまでのじゃんけんバトルのテストは generator/archive/20261116_before_card_swap/

vi.mock('./audio/gameBgm', () => ({
  startGameBgm: vi.fn(async () => undefined),
  pauseGameBgm: vi.fn(),
  stopGameBgm: vi.fn(),
  setGameBgmMuted: vi.fn(),
  setGameBgmVolume: vi.fn(),
  disposeGameBgm: vi.fn(),
  saveTitleBgmHandoff: vi.fn(),
}));

vi.mock('./audio/battleBgm', () => ({
  preloadBattleBgm: vi.fn(),
  startBattleBgm: vi.fn(async () => undefined),
  previewBattleBgmSeam: vi.fn(async () => undefined),
  stopBattleBgm: vi.fn(),
  setBattleBgmMuted: vi.fn(),
  setBattleBgmVolume: vi.fn(),
  setBattleBgmFinisherGain: vi.fn(),
  disposeBattleBgm: vi.fn(),
}));

vi.mock('./integration', async (importOriginal) => ({
  ...await importOriginal<typeof import('./integration')>(),
  navigateTo: vi.fn(),
}));

vi.mock('./components/guideArt', async (importOriginal) => ({
  ...await importOriginal<typeof import('./components/guideArt')>(),
  prepareGuideArt: vi.fn(async () => ({ idle: new Image(), talk: new Image() })),
}));

// 起動のスプラッシュの読みこみ(中身は boot/bootLoader.test.ts)。既定は すぐ終わる
const BOOT_REPORT = { totalMs: 10, timedOut: false, entries: [] };
vi.mock('./boot/bootLoader', () => ({
  bootOnce: vi.fn(async () => BOOT_REPORT),
  prepareIntro: vi.fn(),
  prepareBattleAudio: vi.fn(),
  prepareGenerator: vi.fn(),
  lastBootReport: vi.fn(() => null),
}));

vi.mock('./audio/gameAudio', () => ({
  unlockGameAudio: vi.fn(async () => true),
  playGameSound: vi.fn(),
  setSfxMuted: vi.fn(),
  setSfxVolume: vi.fn(),
  closeGameAudio: vi.fn(),
}));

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

const cpu = {
  id: 'MON-0002',
  name: 'パンチイーグル',
  source: { animal: 'ワシ', object: 'パンチ' },
  attribute: '風',
  attack: 3000,
  hp: 5000,
  description: 'テスト',
  image: '/monsters/cpu.png',
};

// fetch を差しかえ、パスごとに決まった JSON を返す(battle-config.json などは 既定の値になる)
function mockDataFetch() {
  const byPath: Record<string, unknown> = {
    '/data/game-config.json': {
      samplePlayerMonsterId: 'MON-0001',
      sampleCpuMonsterId: 'MON-0002',
      monsters: ['/player.json', '/cpu.json'],
    },
    '/player.json': player,
    '/cpu.json': cpu,
    '/api/battle-monster/abc': player,
    '/api/battle-monster/demo': player,
    '/api/storage-usage': {
      monsters: 1234, outputs_bytes: 1048576, uploads_bytes: 524288, free_bytes: 2147483648,
      candidate_bytes: 2048, photo_bytes: 512, keep_candidates: false, keep_photos: false,
    },
  };
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const body = byPath[String(input)];
    return { ok: body !== undefined, json: async () => body };
  }));
}

async function advance(milliseconds: number) {
  await act(async () => {
    vi.advanceTimersByTime(milliseconds);
  });
}

/** 読みこみ(fetch)を終わらせる(偽のタイマーのときは 待たずに 約束だけ進める) */
async function flush() {
  for (let i = 0; i < 5; i += 1) await act(async () => { await Promise.resolve(); });
}

const press = (key: 'ArrowLeft' | 'ArrowRight' | 'Enter') => {
  fireEvent.keyDown(window, { key });
  fireEvent.keyUp(window, { key });
};
const openMenu = () => fireEvent.keyDown(window, { key: 'd' });
const openTab = (name: string) => fireEvent.click(screen.getByRole('tab', { name }));
const menu = () => screen.getByRole('complementary', { name: '開発者メニュー' });

/** タイトルまで読みこんでから 偽のタイマーにする */
async function renderTitle(search = '', integrated = false) {
  // データ取得後の描画と、タイトルがキー入力を登録する effect まで待つ。
  await act(async () => {
    render(<App launch={readLaunch(search, integrated)} />);
  });
  await screen.findByRole('button', { name: /スタート！/ });
  vi.useFakeTimers();
}

beforeEach(() => {
  vi.clearAllMocks();
  mockDataFetch();
  vi.spyOn(Math, 'random').mockReturnValue(0);
  window.sessionStorage.clear();
  window.localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.sessionStorage.clear();
  window.localStorage.clear();
});

/** あそびかた の いまの ページ(0 から。出ていなければ null) */
const howtoPage = () => {
  const page = screen.queryByTestId('howto')?.getAttribute('data-page');
  return page == null ? null : Number(page);
};
/** ラウンドのはじめの エンカウント(相手と出会う)を 見終えて パック選びへ */
async function passEncounter() {
  expect(screen.getByTestId('encounter')).toBeInTheDocument();
  await advance(CARD_ENCOUNTER_MS);
  await flush();
}
/** あそびかた を ● 3回で 終えて パック選びへ */
async function skipHowTo() {
  for (let i = 0; i < 3; i += 1) press('Enter');
  await flush();
}

describe('画面の切りかえと 会場の3つのボタン', () => {
  it('対戦データの応答がないときは中ボタンで読み直し、遊び方から設定を引き継ぐ', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    render(<App launch={readLaunch('?photo=abc', true)} />);
    await advance(8000);
    expect(screen.getByRole('alert')).toHaveTextContent('もういちど');
    mockDataFetch();
    press('Enter');
    await flush();
    expect(howtoPage()).toBe(0);
    const configRequests = () => vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith('/battle-config.json'));
    expect(configRequests()).toHaveLength(1);
    await skipHowTo();
    expect(configRequests()).toHaveLength(1);
  });

  it('単体ではスタートで あそびかた → カードバトル(パック選び)から。BGM は タイトルから流す', async () => {
    await renderTitle();
    await flush();
    expect(startGameBgm).toHaveBeenCalled();
    press('Enter');
    await flush();
    expect(howtoPage()).toBe(0);
    expect(startGameBgm).toHaveBeenLastCalledWith('tutorial');
    await skipHowTo();
    await passEncounter();
    expect(screen.getByText('パックを えらぼう！')).toBeInTheDocument();
  });

  it('あそびかた:● と → で つぎへ、← で もどる(1枚目では もどらない)。最後の ● で パック選び', async () => {
    await renderTitle();
    press('Enter');
    await flush();
    expect(screen.getByText('カードで じゃんけん バトル！')).toBeInTheDocument();
    press('ArrowLeft');
    expect(howtoPage()).toBe(0);
    press('ArrowRight');
    expect(howtoPage()).toBe(1);
    expect(screen.getByText('カードの しゅるい')).toBeInTheDocument();
    press('ArrowLeft');
    expect(howtoPage()).toBe(0);
    press('Enter');
    press('Enter');
    expect(howtoPage()).toBe(2);
    expect(screen.getByText('がめんの みかた')).toBeInTheDocument();
    press('Enter');
    await flush();
    expect(howtoPage()).toBeNull();
    await passEncounter();
    expect(screen.getByText('パックを えらぼう！')).toBeInTheDocument();
  });

  it('あそびかた は 押さないと 進まない(自動送りは なし)', async () => {
    await renderTitle();
    press('Enter');
    await flush();
    expect(howtoPage()).toBe(0);
    await advance(60000);
    expect(howtoPage()).toBe(0);
  });

  it('ボスから(?round=2)・パックなし(?pack=0)では あそびかた を出さない', async () => {
    await renderTitle('?round=2');
    press('Enter');
    await flush();
    expect(howtoPage()).toBeNull();
    cleanup();
    vi.useRealTimers();
    await renderTitle('?pack=0');
    press('Enter');
    await flush();
    expect(howtoPage()).toBeNull();
  });

  it('BGM は 画面ごと:リザルト かち = 勝利・まけ = 敗北・カードゲット = リザルト・タイトル = タイトル', async () => {
    await renderTitle();
    await flush();
    expect(startGameBgm).toHaveBeenLastCalledWith('title');
    const jump = async (name: RegExp) => {
      openMenu();
      openTab('画面移動');
      fireEvent.click(within(menu()).getByRole('button', { name }));
      await flush();
    };
    await jump(/結果\(勝ち\)/);
    expect(startGameBgm).toHaveBeenLastCalledWith('win');
    await jump(/結果\(負け\)/);
    expect(startGameBgm).toHaveBeenLastCalledWith('lose');
    // 発表の途中の ● は 完成へ飛ぶだけ。少し たってからの ● で カードゲット
    press('Enter');
    await flush();
    expect(startGameBgm).toHaveBeenLastCalledWith('lose');
    await advance(CEREMONY_LOCK_MS);
    press('Enter');
    await flush();
    expect(startGameBgm).toHaveBeenLastCalledWith('result');
    press('Enter');
    await flush();
    expect(startGameBgm).toHaveBeenLastCalledWith('title');
  });

  it('戦闘 BGM はバトルの画面だけ。タイトルへ もどると 止めて タイトルの曲を流す', async () => {
    await renderTitle();
    await flush();
    expect(startBattleBgm).not.toHaveBeenCalled();
    press('Enter');
    await flush();
    // あそびかた は 戦闘 BGM ではない
    expect(startBattleBgm).not.toHaveBeenCalled();
    await skipHowTo();
    expect(startBattleBgm).toHaveBeenCalled();
    vi.mocked(startGameBgm).mockClear();
    vi.mocked(stopBattleBgm).mockClear();
    openMenu();
    openTab('画面移動');
    fireEvent.click(within(menu()).getByRole('button', { name: /タイトル/ }));
    await flush();
    expect(stopBattleBgm).toHaveBeenCalled();
    expect(startGameBgm).toHaveBeenCalled();
  });

  it('開発者メニューの「BGM のつなぎ目」:バトルを開いて つなぎ目の前から鳴らす', async () => {
    await renderTitle();
    openMenu();
    openTab('サウンド');
    fireEvent.click(within(menu()).getByRole('button', { name: /BGM のつなぎ目/ }));
    await flush();
    expect(screen.queryByRole('button', { name: /スタート！/ })).not.toBeInTheDocument();
    expect(previewBattleBgmSeam).toHaveBeenCalled();
    expect(startBattleBgm).not.toHaveBeenCalled();
  });

  it('スプラッシュを省いてすぐスタートしても、モンモンの準備が終わるまで導入を始めない', async () => {
    let finish!: () => void;
    vi.mocked(prepareGuideArt).mockImplementationOnce(() => new Promise(resolve => {
      finish = () => resolve({ idle: new Image(), talk: null });
    }));
    await renderTitle('', true);
    press('Enter');
    expect(screen.queryByTestId('intro')).toBeNull();
    await act(async () => { finish(); });
    expect(screen.getByTestId('intro')).toBeInTheDocument();
  });

  it('展示では対戦サーバーが無応答でも8秒経過後にスタートと導入を操作できる', async () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    vi.useFakeTimers();
    render(<App launch={readLaunch('', true)} splash />);
    await flush();
    await advance(SPLASH_MIN_MS);
    await advance(9000);
    expect(screen.getByRole('button', { name: /スタート！/ })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(startGameBgm).toHaveBeenCalledWith('title');
    expect(preloadBattleBgm).not.toHaveBeenCalled();
    press('Enter');
    expect(screen.getByTestId('intro')).toBeInTheDocument();
    expect(vi.mocked(fetch).mock.calls.some(([url, init]) => String(url).includes('/data/') || init?.method === 'HEAD')).toBe(false);
  });

  it('展示ではタイトルのスタートで 導入(4枚)→ 撮影・合体の画面へ移る', async () => {
    await renderTitle('', true);
    press('Enter');
    expect(screen.getByTestId('intro')).toBeInTheDocument();
    expect(navigateTo).not.toHaveBeenCalled();
    // 1枚ごとに ● 2回(字の途中なら 1回目は 全文を出すだけ)
    for (let index = 0; index < INTRO_LINES.length; index += 1) {
      press('Enter');
      press('Enter');
    }
    expect(navigateTo).toHaveBeenCalledWith('/');
  });

  it('展示ではタイトルの → で みんなのカードへ移る(中ボタンは スタートのまま)', async () => {
    await renderTitle('', true);
    expect(screen.getByRole('button', { name: /みんなの カード/ })).toBeInTheDocument();
    press('ArrowRight');
    expect(saveTitleBgmHandoff).toHaveBeenCalledTimes(1);
    expect(navigateTo).toHaveBeenCalledWith('/gallery?from=title');
  });

  it('単体の開発では タイトルに みんなのカードを出さず、→ でも移らない', async () => {
    await renderTitle();
    expect(screen.queryByRole('button', { name: /みんなの カード/ })).not.toBeInTheDocument();
    press('ArrowRight');
    expect(navigateTo).not.toHaveBeenCalled();
  });

  it('「たたかう!」から来たら、タイトルを飛ばして あそびかた → パック選びから', async () => {
    render(<App launch={readLaunch('?photo=abc', true)} />);
    expect(await screen.findByTestId('howto')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /スタート！/ })).not.toBeInTheDocument();
    await skipHowTo();
    // エンカウント(どのボタンでも 飛ばせる)→ パック選び
    expect(screen.getByTestId('encounter')).toBeInTheDocument();
    press('ArrowLeft');
    expect(screen.getByText('パックを えらぼう！')).toBeInTheDocument();
  });

  it('リザルト → 中ボタン → カードゲット(刷るカード)→ 中ボタン → タイトル', async () => {
    render(<App launch={readLaunch('?photo=abc', true)} />);
    await screen.findByTestId('howto');
    vi.useFakeTimers();
    openMenu();
    openTab('画面移動');
    fireEvent.click(within(menu()).getByRole('button', { name: /結果\(勝ち\)/ }));
    // 押すと メニューは閉じる
    expect(screen.queryByRole('complementary', { name: '開発者メニュー' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'しょうり！' })).toBeInTheDocument();
    // 見本の 称号:モンじゃん王
    expect(screen.getByText('モンじゃん王')).toBeInTheDocument();
    const preview = screen.getByTitle('もらえるカード');
    expect(preview).not.toBeVisible();

    // 発表の途中の ● は 完成へ飛ぶだけ(カードゲットへは 進まない)
    press('Enter');
    expect(playGameSound).not.toHaveBeenCalledWith('card-get');
    await advance(CEREMONY_LOCK_MS);
    press('Enter');
    expect(playGameSound).toHaveBeenCalledWith('card-get');
    expect(screen.getByRole('heading').textContent).toBe('せかいに 1まいだけのきみの カードをゲット！');
    expect(screen.getByTitle('もらえるカード')).toHaveAttribute('src', '/card?id=abc&embed=1');
    expect(screen.getByTitle('もらえるカード')).toBe(preview);

    press('Enter');
    expect(screen.getByRole('button', { name: /スタート！/ })).toBeInTheDocument();
  });

  it('タイトルへ もどって URL が消えたあとも、開発者メニューから始めたバトルの カードゲットは 刷るカード', async () => {
    vi.stubEnv('PROD', true);
    window.history.replaceState(null, '', '/battle/?play=demo');
    try {
      render(<App />);
      await screen.findByTestId('howto');
      openMenu();
      openTab('画面移動');
      fireEvent.click(within(menu()).getByRole('button', { name: /カードゲット/ }));
      press('Enter');
      expect(screen.getByRole('button', { name: /スタート！/ })).toBeInTheDocument();
      expect(window.location.search).toBe('');

      vi.useFakeTimers();
      openMenu();
      openTab('バトル演出');
      fireEvent.click(within(menu()).getByRole('button', { name: /火タイプの攻撃/ }));
      await flush();
      openMenu();
      openTab('画面移動');
      fireEvent.click(within(menu()).getByRole('button', { name: /カードゲット/ }));
      expect(screen.getByTitle('もらえるカード')).toHaveAttribute('src', '/card?id=demo&embed=1');
    } finally {
      vi.unstubAllEnvs();
      window.history.replaceState(null, '', '/');
    }
  });

  it('バトルが終わると「● つぎへ」で リザルトへ(最後の相手 = ボス に勝ったとき。1体目なら「ボスへ すすむ」)', async () => {
    await renderTitle();
    openMenu();
    openTab('バトル演出');
    fireEvent.click(within(menu()).getByRole('radio', { name: 'ボス' }));
    fireEvent.click(within(menu()).getByRole('button', { name: /必殺技/ }));
    await flush();
    await advance(CARD_DEV_DEMO_LEAD_MS);
    expect(screen.getByText('ひっさつわざ！')).toBeInTheDocument();
    await advance(10_000);
    expect(screen.getByText('かんぜんしょうり！')).toBeInTheDocument();
    press('Enter');
    await advance(CEREMONY_LOCK_MS);
    press('Enter');
    expect(screen.getByRole('heading', { name: 'しょうり！' })).toBeInTheDocument();
    // ボスを たおした + 必殺技:モンじゃん王 と ほかにも ひっさつマスター
    expect(screen.getByText('モンじゃん王')).toBeInTheDocument();
    expect(screen.getByText('ひっさつマスター')).toBeInTheDocument();
  });
});

describe('開発者メニュー(D キー)', () => {
  it('計測・記録で保存容量と空き容量を表示し、手動更新できる', async () => {
    await renderTitle();
    openMenu();
    expect(fetch).not.toHaveBeenCalledWith('/api/storage-usage', expect.anything());
    openTab('計測・記録');
    await flush();
    expect(menu()).toHaveTextContent('1,234体');
    expect(menu()).toHaveTextContent('1.5 MiB');
    expect(menu()).toHaveTextContent('2 GiB');
    expect(menu()).toHaveTextContent('候補画像 2 KiB');
    expect(menu()).toHaveTextContent('撮影写真 512 B');
    vi.mocked(fetch).mockRejectedValueOnce(new Error('offline'));
    const update = within(menu()).getByRole('button', { name: '容量を更新' });
    fireEvent.click(update);
    await flush();
    expect(menu()).toHaveTextContent('容量を取得できません');
    fireEvent.click(update);
    await flush();
    expect(menu()).toHaveTextContent('1.5 MiB');
  });

  it('D で開き・閉じる。最後に開いたタブを覚えていて、モンスターの中身が見える', async () => {
    await renderTitle();
    openMenu();
    expect(screen.getByRole('tab', { name: 'よく使う' })).toHaveAttribute('aria-selected', 'true');
    openTab('計測・記録');
    expect(menu()).toHaveTextContent('ボトルマンタ');
    expect(menu()).toHaveTextContent('パンチイーグル');
    openMenu();
    expect(screen.queryByRole('complementary', { name: '開発者メニュー' })).not.toBeInTheDocument();
    openMenu();
    expect(screen.getByRole('tab', { name: '計測・記録' })).toHaveAttribute('aria-selected', 'true');
  });

  it('演出を見る:合体を押すと メニューが閉じ、用意した手札で 合体が 最初から流れる。「▶ もう一度」で くり返せる', async () => {
    await renderTitle();
    openMenu();
    openTab('バトル演出');
    fireEvent.click(within(menu()).getByRole('button', { name: /合体/ }));
    await flush();
    expect(screen.queryByRole('complementary', { name: '開発者メニュー' })).not.toBeInTheDocument();
    // 相手のターンを飛ばして 自分のターンから。少し置いて 2組を まとめて合体(そのあと れんさで もう1段)
    await advance(CARD_DEV_DEMO_LEAD_MS);
    expect(screen.getByText(/2まい つよく なった/)).toBeInTheDocument();

    const replay = screen.getByRole('button', { name: /もう一度:合体/ });
    fireEvent.click(replay);
    await flush();
    expect(screen.queryByText(/つよく なった/)).not.toBeInTheDocument();
    await advance(CARD_DEV_DEMO_LEAD_MS);
    expect(screen.getByText(/2まい つよく なった/)).toBeInTheDocument();
  });

  it('攻撃のタイプ:えらんだタイプで じゃんけんを飛ばして すぐ 攻撃 を流す', async () => {
    await renderTitle();
    openMenu();
    openTab('バトル演出');
    fireEvent.click(within(menu()).getByRole('button', { name: /火タイプの攻撃/ }));
    await flush();
    await advance(CARD_DEV_DEMO_LEAD_MS);
    expect(document.querySelector('.battle-screen--attack-fire')).not.toBeNull();
    expect(document.querySelector('.cb-clash')).toBeNull();
  });

  it('勝ち負けを決める:「まける」にすると、出したカードが かならず負ける', async () => {
    await renderTitle('?pack=0');
    openMenu();
    openTab('バトル操作');
    expect(menu()).toHaveTextContent('対戦中のみ 変更できます');
    fireEvent.click(within(menu()).getByRole('radio', { name: '負ける' }));
    openMenu();
    press('Enter');
    await flush();
    // ?pack=0 は 1体目(指南)から:相手のターンは 指南の ゆっくりの長さ
    await advance(CARD_TUTORIAL_THINK_MS + CARD_TUTORIAL_PLACE_MS);
    press('Enter');
    press('Enter');
    await advance(CARD_PLAYER_PLACE_MS + CARD_CLASH_IN_MS + CARD_JANKEN_TOTAL_MS + 10);
    expect(screen.getAllByText('あいての かち…').length).toBeGreaterThan(0);
  });

  it('チュートリアルを 飛ばす:✓ で 次の対戦から 1体目も 指南なし(このタブの あいだ・画面の上に 札)', async () => {
    await renderTitle('?pack=0');
    openMenu();
    openTab('バトル操作');
    fireEvent.click(within(menu()).getByRole('checkbox', { name: /チュートリアルを 飛ばす/ }));
    expect(window.sessionStorage.getItem('monjan-skip-tutorial')).toBe('1');
    fireEvent.click(screen.getByRole('button', { name: 'とじる' }));
    expect(screen.getByText(/チュートリアル なし/)).toBeInTheDocument();
    press('Enter');
    await flush();
    // 相手のターンは ふだんの長さで 終わり(指南の ゆっくりではない)・モンモンは 出ない
    expect(screen.queryByTestId('tutorial-guide')).toBeNull();
    await advance(CARD_CPU_TURN_MS);
    expect(document.querySelector('.cb-screen--cpu-turn')).toBeNull();
    expect(screen.queryByTestId('tutorial-guide')).toBeNull();
    // ✓ を はずすと 札も 消える
    openMenu();
    openTab('バトル操作');
    fireEvent.click(within(menu()).getByRole('checkbox', { name: /チュートリアルを 飛ばす/ }));
    expect(window.sessionStorage.getItem('monjan-skip-tutorial')).toBeNull();
    expect(screen.queryByText(/チュートリアル なし/)).not.toBeInTheDocument();
  });

  it('手札に足す:相手のターンに押しても、次の自分のターンで手札に入る', async () => {
    await renderTitle('?pack=0');
    press('Enter');
    await flush();
    expect(screen.queryByRole('img', { name: /必殺技/ })).not.toBeInTheDocument();
    const before = screen.getAllByTestId(/^hand-item-/).length;
    openMenu();
    openTab('バトル操作');
    fireEvent.click(within(menu()).getByRole('button', { name: /必殺技/ }));
    expect(screen.queryByRole('complementary', { name: '開発者メニュー' })).not.toBeInTheDocument();
    expect(screen.getAllByTestId(/^hand-item-/)).toHaveLength(before);
    await advance(CARD_TUTORIAL_THINK_MS + CARD_TUTORIAL_PLACE_MS);
    expect(screen.getAllByTestId(/^hand-item-/)).toHaveLength(before + 1);
  });

  it('通しの自動プレイ(単体):タイトルで少し待ってスタート → バトルは ボタンを送って進む', async () => {
    await renderTitle();
    openMenu();
    fireEvent.click(screen.getByRole('button', { name: /開始/ }));
    expect(JSON.parse(window.sessionStorage.getItem('monjan-autoplay') ?? '{}')).toEqual({ on: true, loops: 0, slow: false });
    // メニューを開いているあいだは止まっている
    await advance(AUTOPLAY_TITLE_MS);
    expect(screen.getByRole('button', { name: /スタート！/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'とじる' }));
    expect(screen.getByText(/自動プレイ中 0周/)).toBeInTheDocument();
    await advance(AUTOPLAY_TITLE_MS);
    await flush();
    // あそびかた は ● を送って 3枚を 1枚ずつ めくる(飛ばさない)
    expect(howtoPage()).toBe(0);
    await advance(AUTOPLAY_HOWTO_MS);
    expect(howtoPage()).toBe(1);
    await advance(AUTOPLAY_HOWTO_MS);
    expect(howtoPage()).toBe(2);
    await advance(AUTOPLAY_HOWTO_MS);
    await flush();
    await passEncounter();
    expect(screen.getByText('パックを えらぼう！')).toBeInTheDocument();
    // Math.random が 0 なので ←→ は 押さずに 決定(Enter)→ パックが開く
    await advance(AUTOPLAY_KEY_MS);
    expect(screen.getByText('あけるよ…！')).toBeInTheDocument();
  });

  it('通しの自動プレイ(展示):タイトルで少し待ってから 導入を めくって 撮影の画面へ進む', async () => {
    await renderTitle('', true);
    openMenu();
    fireEvent.click(screen.getByRole('button', { name: /開始/ }));
    fireEvent.click(screen.getByRole('button', { name: 'とじる' }));
    await advance(AUTOPLAY_TITLE_MS);
    await flush();
    expect(screen.getByTestId('intro')).toBeInTheDocument();
    expect(navigateTo).not.toHaveBeenCalled();
    // 字は 間かくのうちに出きるので、● 1回で 1枚ずつ めくる
    for (let index = 0; index < INTRO_LINES.length; index += 1) await advance(AUTOPLAY_INTRO_MS);
    expect(navigateTo).toHaveBeenCalledWith('/');
  });
});

describe('起動のスプラッシュ', () => {
  it('ロゴを最短の時間 見せて、読みこみが終わっていれば 黒へ消えて タイトルへ。BGM は タイトルから', async () => {
    vi.useFakeTimers();
    render(<App launch={readLaunch('', false)} splash />);
    expect(screen.getByTestId('splash')).toBeInTheDocument();
    expect(bootOnce).toHaveBeenCalledWith(true, SPLASH_MAX_MS, 0, expect.any(Function));
    await flush();
    // 3つのボタンは 効かない
    press('Enter');
    await advance(SPLASH_MIN_MS - 1);
    expect(screen.getByTestId('splash')).not.toHaveClass('splash--leaving');
    expect(startGameBgm).not.toHaveBeenCalled();
    await advance(1);
    expect(screen.getByTestId('splash')).toHaveClass('splash--leaving');
    await advance(SPLASH_FADE_MS);
    expect(screen.queryByTestId('splash')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /スタート！/ })).toBeInTheDocument();
    expect(startGameBgm).toHaveBeenCalledWith('title');
    expect(window.sessionStorage.getItem('monjan-booted')).toBe('1');
  });

  it('はじめに 学校のロゴ「MIYAJYO presents」を出し、その時間は 最短の時間に ふくまれる', async () => {
    vi.useFakeTimers();
    render(<App launch={readLaunch('', false)} splash />);
    const studio = screen.getByTestId('splash-studio');
    expect(within(studio).getByAltText('MIYAJYO')).toBeInTheDocument();
    expect(within(studio).getByText('presents')).toBeInTheDocument();
    expect(SPLASH_MIN_MS).toBeGreaterThan(SPLASH_STUDIO_MS);
    // 上限 + 消える時間 で 7秒を こえない
    expect(SPLASH_MAX_MS + SPLASH_FADE_MS).toBeLessThanOrEqual(7000);
    expect(SPLASH_MAX_MS).toBeGreaterThanOrEqual(SPLASH_MIN_MS);
  });

  it('読みこみが長いときは 待つが、上限で 打ち切って タイトルへ', async () => {
    vi.mocked(bootOnce).mockImplementationOnce((_local, _limit, _run, report) => {
      report?.(0.6);
      return new Promise(() => {});
    });
    vi.useFakeTimers();
    render(<App launch={readLaunch('', false)} splash />);
    await flush();
    await advance(SPLASH_MIN_MS);
    expect(screen.getByTestId('splash')).not.toHaveClass('splash--leaving');
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '60');
    await advance(SPLASH_MAX_MS - SPLASH_MIN_MS);
    expect(screen.getByTestId('splash')).toHaveClass('splash--leaving');
    await advance(SPLASH_FADE_MS);
    expect(screen.getByRole('button', { name: /スタート！/ })).toBeInTheDocument();
  });

  it('本番の起動(launch なし)では 1回だけ。同じキオスクで 2回目は すぐ タイトル', async () => {
    window.history.replaceState(null, '', '/battle/');
    render(<App />);
    expect(screen.getByTestId('splash')).toBeInTheDocument();
    cleanup();
    window.sessionStorage.setItem('monjan-booted', '1');
    render(<App />);
    expect(screen.queryByTestId('splash')).not.toBeInTheDocument();
    await screen.findByRole('button', { name: /スタート！/ });
  });

  it('撮影の画面から もどってきたとき(?photo=)は 出ない', async () => {
    window.history.replaceState(null, '', '/battle/?photo=abc');
    render(<App />);
    expect(screen.queryByTestId('splash')).not.toBeInTheDocument();
    await screen.findByTestId('howto');
    window.history.replaceState(null, '', '/battle/');
  });
});
