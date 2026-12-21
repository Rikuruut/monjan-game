import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { playGameSound } from './audio/gameAudio';
import { CEREMONY_LOCK_MS } from './card/ceremony';
import { CARD_CPU_TURN_MS } from './timings';
import { BASE_URL, navigateTo, readLaunch, type Launch } from './integration';
import { THANKS_SETTLE_MS } from './screens/ThanksScreen';
import { resetStaffHandoffForTest, STAFF_HANDOFF_KEY } from './staffMode';

// 展示スタッフの 操作画面(F2。design/staff-menu.md)を バトルの ページで:開ける場所・体験の 分岐・入力の 抑止。
// パネルは 共通の generator/static/common/staff-menu/staff.js(StaffMenu.tsx が 取りこむ)。サーバーは fetch の 差しかえ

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
vi.mock('./boot/bootLoader', () => ({
  bootOnce: vi.fn(async () => ({ totalMs: 10, timedOut: false, entries: [] })),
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

const WORK = '20261217_100000';
const player = {
  id: 'MON-0001', name: 'ボトルマンタ', source: { animal: 'エイ', object: '水筒' }, attribute: '水',
  attack: 2000, hp: 4000, description: 'テスト', image: '/monsters/player.png',
};
const cpu = {
  id: 'MON-0002', name: 'パンチイーグル', source: { animal: 'ワシ', object: 'パンチ' }, attribute: '風',
  attack: 3000, hp: 5000, description: 'テスト', image: '/monsters/cpu.png',
};
const SETUP_OK = {
  ok: true, mode: 'printer', label: '印刷あり', destination: 'はがき・Canon TS3700 series',
  make_ready: true, make_reason: '', counts: { waiting: 2, attention: 1 },
};
const CARD_VIEW = {
  output_dir: WORK, no: '0042', pending: false, name: 'ボトルマンタ', animal: 'エイ', object: '水筒', element: '水',
  day: '12/17', time: '10:00', thumb: `/api/gallery-thumb/${WORK}`,
  print: { readable: true, status: 'sent', count: 1, error: '', active: false }, mode: 'printer',
};
// 再戦の 確かめ(印刷の 記録を 読まない。design/staff-menu-review.md の 中5)
const { print: _print, mode: _mode, ...CARD_SUMMARY } = CARD_VIEW;

let byPath: Record<string, unknown>;
const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
  const body = byPath[String(input).split('?')[0]];
  return { ok: body !== undefined, status: body !== undefined ? 200 : 404, json: async () => body };
});
const fetched = () => fetchMock.mock.calls.map(([input]) => String(input));

async function flush() {
  for (let i = 0; i < 6; i += 1) await act(async () => { await Promise.resolve(); });
}
async function advance(milliseconds: number) {
  await act(async () => { vi.advanceTimersByTime(milliseconds); });
}
const press = (key: 'ArrowLeft' | 'ArrowRight' | 'Enter' | 'Escape' | 'F2' | 'd') => {
  fireEvent.keyDown(window, { key });
  fireEvent.keyUp(window, { key });
};
const staff = () => screen.queryByRole('dialog', { name: 'スタッフ操作' });
const devMenu = () => screen.queryByRole('complementary', { name: '開発者メニュー' });

async function openStaff() {
  press('F2');
  await flush();
  const dialog = staff();
  expect(dialog).not.toBeNull();
  return dialog!;
}

async function renderTitle(integrated = true) {
  await act(async () => {
    render(<App launch={readLaunch('', integrated)} />);
  });
  await screen.findByRole('button', { name: /スタート！/ });
  vi.useFakeTimers();
}

function introDots() {
  return screen.getByTestId('intro').querySelectorAll('.intro__dots li').length;
}

beforeEach(() => {
  vi.clearAllMocks();
  byPath = {
    '/data/game-config.json': { samplePlayerMonsterId: 'MON-0001', sampleCpuMonsterId: 'MON-0002', monsters: ['/player.json', '/cpu.json'] },
    '/player.json': player,
    '/cpu.json': cpu,
    [`/api/battle-monster/${WORK}`]: player,
    '/api/staff/setup': SETUP_OK,
    [`/api/staff/print/${WORK}`]: CARD_VIEW,
    [`/api/staff/card/${WORK}`]: CARD_SUMMARY,
  };
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(Math, 'random').mockReturnValue(0);
  window.sessionStorage.clear();
  window.localStorage.clear();
  resetStaffHandoffForTest();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.sessionStorage.clear();
  window.localStorage.clear();
});

describe('タイトルで F2', () => {
  it('データ管理を開いて同じスタッフ画面に戻れる', async () => {
    await renderTitle();
    const dialog = await openStaff();
    fireEvent.click(within(dialog).getByRole('button', {name:'データ管理'}));
    expect(within(dialog).getByTitle('データ管理')).toHaveAttribute('src', '/manage/');
    fireEvent.click(within(dialog).getByRole('button', {name:'スタッフ操作に戻る'}));
    expect(within(dialog).queryByTitle('データ管理')).toBeNull();
    expect(dialog).toHaveTextContent('今回の体験を選ぶ');
  });
  it('展示前チェックは選択時にだけ実行し、一部失敗しても再チェックできる', async () => {
    const prefix = '/api/staff/preflight/';
    for (const key of ['image', 'printer', 'operations', 'storage', 'game']) {
      byPath[prefix + key] = { status: 'ok', detail: '確認済み' };
    }
    byPath[prefix + 'printer'] = { status: 'warn', detail: '印刷停止中' };
    await renderTitle();
    const dialog = await openStaff();
    const click = (name: string) => fireEvent.click(within(dialog).getByRole('button', { name }));
    expect(fetched().some(path => path.startsWith(prefix))).toBe(false);
    click('展示前チェック');
    await flush();
    expect(fetched().filter(path => path.startsWith(prefix))).toHaveLength(6);
    expect(dialog).toHaveTextContent('異常 1 件 要確認 1 件');
    expect(dialog).toHaveTextContent('印刷停止中');
    byPath[prefix + 'network'] = byPath[prefix + 'printer'] = { status: 'ok', detail: '確認済み' };
    click('再チェック');
    await flush();
    expect(dialog).toHaveTextContent('全項目 正常');
    expect(fetched()).not.toContain('/api/staff/print-switch');
    click('戻る');
    expect(dialog).toHaveTextContent('今回の体験を選ぶ');
  });
  it('実機印刷は画面を開いただけでは始まらず、ゲームPCの確認で開始・停止する', async () => {
    const endpoint = '/api/staff/print-switch';
    const initial = { enabled: false, configured: 'printer', destination: 'Canon', generation: 1 };
    byPath[endpoint] = initial;
    await renderTitle();
    const dialog = await openStaff();
    const click = (name: string) => fireEvent.click(within(dialog).getByRole('button', { name }));
    click('実機印刷');
    await flush();
    expect(dialog).toHaveTextContent('実機印刷は停止中');
    const changes = () => fetchMock.mock.calls.filter(([url, init]) => url === endpoint && init?.method === 'POST');
    expect(changes()).toHaveLength(0);
    byPath[endpoint] = { ...initial, generation: 2, enabled: true };
    click('接続と用紙を確認して印刷を開始');
    await flush();
    expect(JSON.parse(String(changes()[0][1]?.body))).toEqual({enabled:true, destination:'Canon', generation:1});
    expect(dialog).toHaveTextContent('実機印刷中');
    byPath[endpoint] = initial;
    click('印刷を停止する');
    await flush();
    expect(dialog).toHaveTextContent('実機印刷は停止中');
  });
  it('運営端末の接続はコードを隠して開き、表示後30秒で隠す。再発行は確認付き', async () => {
    const endpoint = '/api/ops/connection';
    const info = { active: 1, url: 'http://192.168.1.2:8000/ops/', qr: 'abc', seconds: 540, code: '12345678' };
    byPath[endpoint] = info;
    await renderTitle();
    const dialog = await openStaff();
    const click = (name: string) => fireEvent.click(within(dialog).getByRole('button', { name }));
    click('運営端末の接続');
    await flush();
    expect(dialog).toHaveTextContent(info.url);
    expect(dialog).not.toHaveTextContent('1234 5678');
    click('コードを表示');
    expect(dialog).toHaveTextContent('1234 5678');
    await advance(30000);
    await flush();
    expect(dialog).not.toHaveTextContent('1234 5678');
    click('再発行');
    click('やめる');
    expect(fetched()).not.toContain('/api/ops/pair');
    byPath['/api/ops/pair'] = { code: '33445566' };
    byPath[endpoint] = { ...info, code: '33445566' };
    click('再発行');
    click('再発行する');
    await flush();
    expect(dialog).toHaveTextContent('3344 5566');
    byPath[endpoint] = { ...info, active: 2, code: '', state: 'used' };
    await advance(2000);
    await flush();
    expect(dialog).toHaveTextContent('接続中 2台');
    expect(dialog).not.toHaveTextContent('3344 5566');
    expect(dialog).toHaveTextContent('使用済み');
    press('Escape');
    expect(dialog).toHaveTextContent('今回の体験を選ぶ');
  });
  it('3つの体験と 印刷の件数。Enter / Space では 実行しない。Esc で 閉じたら 元の タイトルで ふつうに スタート', async () => {
    await renderTitle();
    const dialog = await openStaff();
    expect(within(dialog).getByRole('button', { name: /フル体験/ })).toHaveTextContent('生成あり・印刷あり');
    expect(within(dialog).getByRole('button', { name: /カード作成のみ/ })).toHaveTextContent('生成あり・印刷あり');
    expect(within(dialog).getByRole('button', { name: /バトルのみ/ })).toHaveTextContent('生成なし・印刷なし');
    expect(dialog).toHaveTextContent('印刷待ち 2件');
    expect(dialog).toHaveTextContent('要確認 1件');
    expect(dialog).toHaveTextContent('はがき・Canon TS3700 series');

    // 会場の 決定ボタン(Enter・Space)・左右では パネルの ボタンも うしろの ゲームも 動かない
    within(dialog).getByRole('button', { name: /カード作成のみ/ }).focus();
    press('Enter');
    fireEvent.keyDown(window, { key: ' ' });
    press('ArrowRight');
    await flush();
    expect(staff()).not.toBeNull();
    expect(screen.queryByTestId('intro')).not.toBeInTheDocument();
    expect(navigateTo).not.toHaveBeenCalled();

    press('Escape');
    expect(staff()).toBeNull();
    // 開いていたあいだに 押した Space の 離しは 閉じたあとも 渡さない
    fireEvent.keyUp(window, { key: ' ' });
    expect(screen.queryByTestId('intro')).not.toBeInTheDocument();
    press('Enter');
    expect(screen.getByTestId('intro')).toBeInTheDocument();
    expect(introDots()).toBe(4);
  });

  it('最上位で もう一度 F2 でも 閉じる。D の 開発者メニューとは 同時に 開かない', async () => {
    await renderTitle();
    await openStaff();
    press('d');
    expect(devMenu()).toBeNull();
    press('F2');
    expect(staff()).toBeNull();

    press('d');
    expect(devMenu()).not.toBeNull();
    press('F2');
    await flush();
    expect(staff()).toBeNull();
  });

  it('単体版では 開かない', async () => {
    await renderTitle(false);
    press('F2');
    await flush();
    expect(staff()).toBeNull();
  });

  it('自動プレイ中は 開かない', async () => {
    window.sessionStorage.setItem('monjan-autoplay', JSON.stringify({ on: true, loops: 0 }));
    await renderTitle();
    press('F2');
    await flush();
    expect(staff()).toBeNull();
  });

  it('ゲーム設定:消音・BGM・効果音は 画面の 音の操作と 同じ 値を すぐ 変える', async () => {
    await renderTitle();
    const dialog = await openStaff();
    fireEvent.click(within(dialog).getByRole('button', { name: 'ゲーム設定' }));
    await flush();
    const mute = within(dialog).getByRole('button', { name: /音:オン/ });
    fireEvent.click(mute);
    expect(screen.getByRole('button', { name: /サウンドをオンにする/ })).toHaveAttribute('aria-pressed', 'false');
    expect(within(dialog).getByRole('button', { name: /音:消音中/ })).toBeInTheDocument();
    const [bgm] = within(dialog).getAllByRole('slider');
    fireEvent.input(bgm, { target: { value: '30' } });
    expect(screen.getByRole('slider', { name: 'BGM音量' })).toHaveValue('30');
  });
});

describe('カード作成のみ', () => {
  it('導入は バトルの 1枚を はぶいた 3枚 → 撮影ページへ 引き継ぎと 目印つき(履歴に 残さない)', async () => {
    await renderTitle();
    const dialog = await openStaff();
    fireEvent.click(within(dialog).getByRole('button', { name: /カード作成のみ/ }));
    await flush();
    expect(staff()).toBeNull();
    expect(screen.getByTestId('intro')).toBeInTheDocument();
    expect(introDots()).toBe(3);
    expect(screen.getByTestId('intro')).not.toHaveTextContent('カードでバトルしよう');
    for (let index = 0; index < 3; index += 1) {
      press('Enter');
      press('Enter');
    }
    expect(navigateTo).toHaveBeenCalledWith('/?staff=make', { replace: true });
    const handoff = JSON.parse(window.sessionStorage.getItem(STAFF_HANDOFF_KEY) ?? 'null');
    expect(handoff).toMatchObject({ to: 'gen', purpose: 'make' });
  });

  it('印刷が 実機でない・確かめられないときは 生成の前に 理由を 出して 始めない', async () => {
    byPath['/api/staff/setup'] = { ...SETUP_OK, mode: 'off', label: '印刷なし', make_ready: false, make_reason: '印刷モードが off です(.env の PRINT_MODE)' };
    await renderTitle();
    const dialog = await openStaff();
    expect(within(dialog).getByRole('button', { name: /カード作成のみ/ })).toHaveTextContent('生成あり・印刷なし');
    // バトルのみは 印刷に かかわらず 選べる
    expect(within(dialog).getByRole('button', { name: /バトルのみ/ })).toBeEnabled();
    fireEvent.click(within(dialog).getByRole('button', { name: /カード作成のみ/ }));
    await flush();
    expect(within(dialog).getByRole('heading', { name: 'カード作成のみは 始められません' })).toBeInTheDocument();
    expect(dialog).toHaveTextContent('印刷モードが off です');
    expect(screen.queryByTestId('intro')).not.toBeInTheDocument();

    delete byPath['/api/staff/setup'];   // 取得に 失敗
    fireEvent.click(within(dialog).getByRole('button', { name: '再確認' }));
    await flush();
    expect(dialog).toHaveTextContent('確認できません');
    expect(screen.queryByTestId('intro')).not.toBeInTheDocument();
  });

  it('導入で F2 → 中断して タイトルへ(確認の 初期は 続ける)。次の人は ふつうの 4枚', async () => {
    await renderTitle();
    let dialog = await openStaff();
    fireEvent.click(within(dialog).getByRole('button', { name: /カード作成のみ/ }));
    await flush();
    expect(introDots()).toBe(3);

    dialog = await openStaff();
    expect(dialog).toHaveTextContent('カード作成のみ ・ 導入');
    fireEvent.click(within(dialog).getByRole('button', { name: '中断してタイトルへ' }));
    await advance(0);
    expect(within(dialog).getByRole('heading', { name: 'いまの体験を終了しますか？' })).toBeInTheDocument();
    expect(dialog).toHaveTextContent('すでに始まった生成や印刷は止まりません');
    expect(document.activeElement).toHaveTextContent('続ける');
    // Esc は 確認を 取り消す → 前の 画面
    press('Escape');
    expect(within(dialog).getByRole('heading', { name: 'プレイ中です' })).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: '中断してタイトルへ' }));
    fireEvent.click(within(dialog).getByRole('button', { name: '終了する' }));
    expect(staff()).toBeNull();
    expect(screen.getByRole('button', { name: /スタート！/ })).toBeInTheDocument();
    expect(navigateTo).not.toHaveBeenCalled();

    press('Enter');
    expect(introDots()).toBe(4);
  });
});

describe('カードゲットだけ(/battle/?staff=card)', () => {
  const launch: Launch = { photoId: WORK, skipTitle: true, toGenerator: true, staff: 'card' };

  it('自分の 1体だけ 読み、「スタッフに この カードを みせてね！」。QR・対戦の 準備・公開は しない', async () => {
    const ready = vi.fn();
    window.addEventListener('monjan-battle-ready', ready);
    try {
      render(<App launch={launch} />);
      expect(await screen.findByText('スタッフに この カードを みせてね！')).toBeInTheDocument();
      expect(screen.queryByText('スタッフから カードを うけとってね！')).not.toBeInTheDocument();
      expect(screen.getByTitle('もらえるカード')).toHaveAttribute('src', `/card?id=${WORK}&embed=1`);
      await flush();
      expect(fetched()).toEqual([`/api/battle-monster/${WORK}`]);
      expect(ready).toHaveBeenCalled();
    } finally {
      window.removeEventListener('monjan-battle-ready', ready);
    }
  });

  it('カードが 出てから F2:いまの カード・この子で もう一度・印刷状況。● で タイトルへ', async () => {
    vi.useFakeTimers();
    await act(async () => { render(<App launch={launch} />); });
    await flush();
    expect(screen.getByText('スタッフに この カードを みせてね！')).toBeInTheDocument();
    // カードの 準備が 済む前は 開かない
    press('F2');
    await flush();
    expect(staff()).toBeNull();
    await advance(1800);   // 刷るカードの 準備(jsdom では 届かないので 時間切れ)
    await advance(THANKS_SETTLE_MS);
    const dialog = await openStaff();
    expect(dialog).toHaveTextContent('カード作成のみ ・ カードゲット');
    expect(dialog).toHaveTextContent('ボトルマンタ');
    expect(within(dialog).getByRole('button', { name: 'この子でもう一度' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: '印刷状況・再印刷' })).toBeInTheDocument();
    expect(dialog.querySelector('iframe')).toHaveAttribute('src', `/card?id=${WORK}&embed=1`);
    press('Escape');
    expect(staff()).toBeNull();
    press('Enter');
    expect(screen.getByRole('button', { name: /スタート！/ })).toBeInTheDocument();
  });

  it('読めなければ エラー画面。F2 で 中断して タイトルへ', async () => {
    delete byPath[`/api/battle-monster/${WORK}`];
    render(<App launch={launch} />);
    expect(await screen.findByText('よみこめませんでした')).toBeInTheDocument();
    const dialog = await openStaff();
    expect(dialog).toHaveTextContent('読み込みエラー');
    fireEvent.click(within(dialog).getByRole('button', { name: '中断してタイトルへ' }));
    fireEvent.click(within(dialog).getByRole('button', { name: '終了する' }));
    expect(await screen.findByRole('button', { name: /スタート！/ })).toBeInTheDocument();
  });
});

describe('バトルのみ(/battle/?staff=replay)', () => {
  const launch: Launch = { photoId: WORK, skipTitle: true, toGenerator: true, staff: 'replay' };
  // あそびかた を はさまず、対戦の データを 読んだら すぐ エンカウント(→ パック選び)
  const waitForBattle = () => screen.findByTestId('encounter');

  it('あそびかた も 1体目の 指南も 出さず すぐ バトル(遊んだことの ある子 向け)', async () => {
    render(<App launch={launch} />);
    await waitForBattle();
    expect(screen.queryByTestId('howto')).toBeNull();
    expect(fetched()).toContain(`/api/battle-monster/${WORK}`);
    vi.useFakeTimers();
    // 対戦中は F2 を 開かない(ふつうの 対戦と 同じ)
    press('F2');
    await flush();
    expect(staff()).toBeNull();
    // エンカウント → パック選び → 開封 → 「バトル スタート」まで ● で 進め、最初の 相手の ターンへ
    for (let i = 0; i < 40 && !document.querySelector('.cb-screen--cpu-turn'); i += 1) {
      expect(screen.queryByTestId('tutorial-guide')).toBeNull();
      press('Enter');
      await advance(1000);
    }
    expect(document.querySelector('.cb-screen--cpu-turn')).not.toBeNull();
    // 指南なら モンモンが 話し、相手の ターンも ゆっくり(CARD_TUTORIAL_THINK_MS + _PLACE_MS)
    expect(screen.queryByTestId('tutorial-guide')).toBeNull();
    await advance(CARD_CPU_TURN_MS);
    expect(document.querySelector('.cb-screen--cpu-turn')).toBeNull();
    expect(screen.queryByTestId('tutorial-guide')).toBeNull();
    // 開発者メニューの「チュートリアル なし」の 札は 出さない(開発用の 印は 変えていない)
    expect(screen.queryByText(/チュートリアル なし/)).toBeNull();
    expect(window.sessionStorage.getItem('monjan-skip-tutorial')).toBeNull();
  });

  it('リザルトの 最後は「タイトルへ もどる」で カードゲットは 先読みも 出しも しない', async () => {
    render(<App launch={launch} />);
    await waitForBattle();
    vi.useFakeTimers();
    let dialog: HTMLElement;

    press('d');
    fireEvent.click(screen.getByRole('tab', { name: '画面移動' }));
    fireEvent.click(within(devMenu()!).getByRole('button', { name: /結果\(勝ち\)/ }));
    expect(screen.getByRole('heading', { name: 'しょうり！' })).toBeInTheDocument();
    expect(screen.queryByTitle('もらえるカード')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /タイトルへ もどる/ })).toBeInTheDocument();

    // 発表の あいだは 開かない
    press('F2');
    await flush();
    expect(staff()).toBeNull();
    press('Enter');   // 完成へ 飛ぶ
    await advance(CEREMONY_LOCK_MS);
    dialog = await openStaff();
    expect(dialog).toHaveTextContent('バトルのみ ・ 再戦の結果');
    expect(within(dialog).getByRole('button', { name: 'この子でもう一度' })).toBeInTheDocument();
    press('Escape');

    press('Enter');
    expect(screen.getByRole('button', { name: /スタート！/ })).toBeInTheDocument();
    expect(playGameSound).not.toHaveBeenCalledWith('card-get');
    // 印刷・公開の API は 呼ばない
    expect(fetched().filter((url) => /card-print|public-link/.test(url))).toEqual([]);
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
  });

  it('「この子でもう一度」は 同じ 作品を 引き継いで /battle/?staff=replay へ(履歴に 残さない)', async () => {
    render(<App launch={launch} />);
    await waitForBattle();
    vi.useFakeTimers();
    press('d');
    fireEvent.click(screen.getByRole('tab', { name: '画面移動' }));
    fireEvent.click(within(devMenu()!).getByRole('button', { name: /結果\(勝ち\)/ }));
    press('Enter');
    await advance(CEREMONY_LOCK_MS);
    const dialog = await openStaff();
    fireEvent.click(within(dialog).getByRole('button', { name: 'この子でもう一度' }));
    await flush();
    expect(within(dialog).getByRole('heading', { name: '選んだカード' })).toBeInTheDocument();
    expect(dialog).toHaveTextContent(/新規生成なし\s*／\s*印刷なし/);
    // 印刷の 記録が 壊れていても(状態不明でも)再戦は できる:確かめるのは 作品だけ
    delete byPath[`/api/staff/print/${WORK}`];
    fireEvent.click(within(dialog).getByRole('button', { name: 'このモンスターでたたかう' }));
    await flush();   // 対象が まだ あるか 確かめてから 始める
    expect(fetched()).toContain(`/api/staff/card/${WORK}`);
    expect(navigateTo).toHaveBeenCalledWith(`${BASE_URL}?staff=replay`, { replace: true });
    expect(staff()).toBeNull();
    expect(JSON.parse(window.sessionStorage.getItem(STAFF_HANDOFF_KEY) ?? 'null')).toMatchObject({ to: 'battle', purpose: 'replay', id: WORK });
  });
});

describe('F2 を 開かない 場所', () => {
  it('ふつうの 対戦中・ふつうの リザルトの 演出中・見本の カードゲット', async () => {
    await renderTitle();
    press('d');
    fireEvent.click(screen.getByRole('tab', { name: '画面移動' }));
    fireEvent.click(within(devMenu()!).getByRole('button', { name: /バトル開始/ }));
    await flush();
    press('F2');
    await flush();
    expect(staff()).toBeNull();

    press('d');
    fireEvent.click(screen.getByRole('tab', { name: '画面移動' }));
    fireEvent.click(within(devMenu()!).getByRole('button', { name: /結果\(勝ち\)/ }));
    press('Enter');
    await advance(CEREMONY_LOCK_MS);
    press('F2');
    await flush();
    expect(staff()).toBeNull();
    press('Enter');
    await advance(1800);
    await advance(THANKS_SETTLE_MS);
    press('F2');
    await flush();
    expect(staff()).toBeNull();
  });

  it('見本の バトル(?play=demo)は あそびかたでも 開かない', async () => {
    byPath['/api/battle-monster/demo'] = player;
    await act(async () => {
      render(<App launch={readLaunch('?play=demo', true)} />);
    });
    await screen.findByTestId('howto');
    vi.useFakeTimers();
    press('F2');
    await flush();
    expect(staff()).toBeNull();
  });
});
