import { warmGameAudio } from '../audio/gameAudio';
import { preloadGameBgm } from '../audio/gameBgm';
import { preloadImage } from '../preload';
import { GUIDE_IMAGE_PATHS, prepareGuideArt } from '../components/guideArt';
import { BATTLE_AUDIO, BATTLE_IMAGES, FONT_CSS, FONT_FACES, FONT_SAMPLE, GENERATOR_FILES, TITLE_IMAGES } from './assetManifest';

// 起動のスプラッシュで 先に読む(2026年11月30日)。一覧は assetManifest.ts。
// ぜんぶ並行で読み、上限の時間で打ち切る(読み終わらなかったものは そのまま読みつづけ、出たときに使われる)。
// 件ごとの時間を残し、開発者メニューの「データ」に出す

export type BootKind = 'image' | 'font' | 'audio' | 'cache';

export interface BootTask {
  label: string;
  kind: BootKind;
  run: () => Promise<unknown>;
}

export interface BootEntry {
  label: string;
  kind: BootKind;
  /** 終わるまでの時間(ミリ秒)。まだなら null */
  ms: number | null;
  ok: boolean;
}

export interface BootReport {
  /** 待った時間(上限で打ち切ったら その時間) */
  totalMs: number;
  /** 上限で打ち切ったか */
  timedOut: boolean;
  entries: BootEntry[];
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** ファイルを読んで捨てる(ブラウザの HTTP キャッシュに入れる) */
function warmCache(url: string): Promise<void> {
  if (typeof fetch !== 'function') return Promise.resolve();
  return fetch(url).then((response) => {
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.arrayBuffer();
  }).then(() => undefined);
}

/** 字体の CSS(main.tsx で足す)が読み終わるのを待つ */
function waitFontCss(): Promise<void> {
  if (typeof document === 'undefined') return Promise.resolve();
  const link = document.querySelector<HTMLLinkElement>(`link[href="${FONT_CSS}"]`);
  if (!link || link.sheet) return Promise.resolve();
  return new Promise((resolve) => {
    link.addEventListener('load', () => resolve(), { once: true });
    link.addEventListener('error', () => resolve(), { once: true });
  });
}

/** 使う字の入った 字体の小分けファイルを読む(字体ごと・太さごと) */
async function loadFonts(): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts?.load) return;
  await waitFontCss();
  const loaded = await Promise.all(FONT_FACES.map((font) => document.fonts.load(font, FONT_SAMPLE)));
  if (loaded.some((faces) => faces.length === 0)) throw new Error('字体が見つかりません');
}

/**
 * 先に読むものの一覧。早く要るもの(タイトル)を先に並べる(同じサーバーへの読みこみは 6本ずつなので、並べた順に始まる)。
 * 展示では導入までの絵を先に読み、撮影・対戦の分はそれぞれ直前の画面で準備する。
 */
export function bootTasks(inThisPage: boolean): BootTask[] {
  const fileName = (url: string) => url.slice(url.lastIndexOf('/') + 1);
  return [
    ...TITLE_IMAGES.map((url): BootTask => ({
      label: fileName(url), kind: 'image',
      run: async () => {
        if (url !== GUIDE_IMAGE_PATHS.idle && url !== GUIDE_IMAGE_PATHS.talk) return preloadImage(url);
        const art = await prepareGuideArt();
        if (!(url === GUIDE_IMAGE_PATHS.idle ? art.idle : art.talk)) throw new Error(fileName(url));
      },
    })),
    { label: '字体', kind: 'font', run: loadFonts },
    { label: 'タイトル BGM', kind: 'audio', run: () => preloadGameBgm('title') },
    { label: '効果音・じゃんけんの声', kind: 'audio', run: warmGameAudio },
    ...(inThisPage ? BATTLE_IMAGES : INTRO_IMAGES).filter(url => !TITLE_IMAGES.includes(url))
      .map((url): BootTask => ({ label: fileName(url), kind: 'image', run: () => preloadImage(url) })),
    ...(inThisPage ? BATTLE_AUDIO : []).map((url): BootTask => ({ label: fileName(url), kind: 'cache', run: () => warmCache(url) })),
  ];
}

const INTRO_IMAGES = [
  '/static/phone/animals/lion.webp', '/static/phone/camera-icon-192.png',
  ...BATTLE_IMAGES.filter(url => /\/(boss_lion_car|round1_(spider_pinecone|gorilla_scissors|triceratops_pineapple))\.png$/.test(url)),
];

// 同じタブの次の画面へ、固定素材のパスだけを渡す。撮影画像や個別の結果は含めない。
export function prepareGenerator() {
  const next = [...BATTLE_IMAGES, ...BATTLE_AUDIO].filter(url =>
    !url.startsWith('/static/') && !TITLE_IMAGES.includes(url) && !INTRO_IMAGES.includes(url));
  try { sessionStorage.setItem('monjan-battle-assets', JSON.stringify(next)); } catch { /* 読めなくても遊べる */ }
  void Promise.allSettled(GENERATOR_FILES.map(warmCache));
}

/** ぜんぶ並行で始め、終わるか limitMs で 解決する。エラーは その件の ok を false にするだけ */
export function runBoot(tasks: BootTask[], limitMs: number): Promise<BootReport> {
  const started = now();
  const entries: BootEntry[] = tasks.map((task) => ({ label: task.label, kind: task.kind, ms: null, ok: false }));
  const all = Promise.all(tasks.map((task, index) =>
    Promise.resolve()
      .then(task.run)
      .then(() => { entries[index].ok = true; }, () => { entries[index].ok = false; })
      .finally(() => { entries[index].ms = Math.round(now() - started); }),
  ));
  return new Promise((resolve) => {
    let settled = false;
    const finish = (timedOut: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      // entries は 打ち切ったあとも 終わったものから 書きこまれる(開発者メニューで 最後まで見られる)
      resolve({ totalMs: Math.round(now() - started), timedOut, entries });
    };
    const timer = setTimeout(() => finish(true), limitMs);
    void all.then(() => finish(false));
  });
}

// いちばん新しい結果(開発者メニューで見る)
let lastReport: BootReport | null = null;
let booting: Promise<BootReport> | null = null;
let bootingRun = -1;

/**
 * 起動の読みこみ(同じ run なら1回だけ。React の StrictMode で2回呼ばれても 1回だけ読む)。
 * run:開発者メニューの「スプラッシュ」で もう一度 見るたびに 増やす(読みこみも 測りなおす)
 */
export function bootOnce(inThisPage: boolean, limitMs: number, run = 0): Promise<BootReport> {
  if (!booting || run !== bootingRun) {
    bootingRun = run;
    booting = runBoot(bootTasks(inThisPage), limitMs).then((report) => {
      lastReport = report;
      console.info(`[モンじゃん！] 起動の読みこみ ${report.totalMs}ms${report.timedOut ? '(上限で打ち切り)' : ''}`);
      return report;
    });
  }
  return booting;
}

export function lastBootReport(): BootReport | null {
  return lastReport;
}
