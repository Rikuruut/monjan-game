// テストで public/ の 本物の ファイル(一覧・モンスターの JSON・絵)を 読むための 部品(2026年12月16日)。
// node の fs は 型(@types/node)を 入れていないので ビルドの 型チェックで 落ちる。Vite の import.meta.glob で 読む

// public/data/ の JSON(キーは '/public/data/…')
const jsonFiles = import.meta.glob('/public/data/**/*.json', { eager: true, import: 'default' }) as Record<string, unknown>;
// public/monsters/ の 絵(あるかだけ 見る。中身は 読まない)
const monsterImages = new Set(Object.keys(import.meta.glob('/public/monsters/**/*.{png,webp}')));

const BASE = import.meta.env.BASE_URL;

/** '/data/round1.json' のような public/ の パス → 中身(ないときは undefined) */
export function publicJson<T>(path: string): T | undefined {
  return jsonFiles[`/public${path}`] as T | undefined;
}

/** public/ の パス(/data/… の JSON か /monsters/… の 絵)が あるか */
export function publicFileExists(path: string): boolean {
  return `/public${path}` in jsonFiles || monsterImages.has(`/public${path}`);
}

/** 撮影の道の 自分のモンスター(サーバーの /api/battle-monster の かわり。id は 撮影の photo_id と同じ形) */
export const PHOTO_ID = '20261216_120000';
const photoPlayer = {
  id: PHOTO_ID,
  name: 'テストモン',
  source: { animal: 'ゴリラ', object: 'はさみ' },
  attribute: '土',
  attack: 2000,
  hp: 4000,
  description: 'テスト用',
  image: `/api/monster-image/${PHOTO_ID}`,
};

/** public/ の ファイルを そのまま返す fetcher(HEAD は ファイルが あるかだけ) */
export const publicFetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  if (url.startsWith('/api/battle-monster/')) return { ok: true, json: async () => photoPlayer };
  if (url.startsWith('/api/')) return { ok: true, json: async () => ({}) };
  const path = url.startsWith(BASE) ? `/${url.slice(BASE.length)}` : url;
  if (!publicFileExists(path)) return { ok: false, json: async () => ({}) };
  if (init?.method === 'HEAD') return { ok: true, json: async () => ({}) };
  return { ok: true, json: async () => publicJson(path) };
}) as unknown as typeof fetch;
