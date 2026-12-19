import { assetUrl, battleMonsterUrl } from '../integration';
import { isAttackStyle, type AttackStyle, type Monster } from '../types';

interface GameConfig {
  samplePlayerMonsterId: string;
  sampleCpuMonsterId: string;
  monsters: string[];
}

export interface GameData {
  player: Monster;
  cpu: Monster;
  /** 練習ラウンドの相手。本番の CPU とは別の見本(選べないときだけ本番の CPU と同じ) */
  practiceCpu: Monster;
}

type Fetcher = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export interface LoadOptions {
  /** 必要なデータの組ごとの進捗(0〜1)。 */
  onProgress?: (value: number) => void;
  /** 生成したモンスターの ID。あればプレイヤーをサーバーから読み、CPU は見本から選ぶ */
  photoId?: string | null;
  /** 見本(テストプレイ)のときの名前。サーバーに渡す */
  playerName?: string | null;
  /** CPU を見本から選ぶ方法(テスト用に差しかえられる) */
  pickIndex?: (length: number) => number;
  /** ボスを この id に 決める(開発者メニューの「ボス」。一覧に ない・絵が 読めないときは ふだんの ランダム) */
  bossId?: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function parseMonster(value: unknown): Monster {
  if (!isRecord(value) || !isRecord(value.source)) {
    throw new Error('モンスターデータの形が正しくありません。');
  }

  const validAttack = [1000, 2000, 3000].includes(value.attack as number);
  const validHp = [1000, 2000, 3000, 4000, 5000].includes(value.hp as number);
  const stringFields = ['id', 'name', 'attribute', 'description', 'image'] as const;
  const sourceIsValid = typeof value.source.animal === 'string' && typeof value.source.object === 'string';
  const stringsAreValid = stringFields.every(
    (field) => typeof value[field] === 'string' && value[field].length > 0,
  );

  if (!stringsAreValid || !sourceIsValid || !validAttack || !validHp || !(value.image as string).startsWith('/')) {
    throw new Error('モンスターデータに不足または不正な値があります。');
  }

  // 攻撃の型は なくてもよい。知らない値・空なら 外す(これまでの突進になる)
  const { attack_style: style, ...rest } = value;
  return (isAttackStyle(style) ? { ...rest, attack_style: style } : rest) as unknown as Monster;
}

// 一覧(bosses.json・round1.json)の「パス → 攻撃の型」(2026年12月12日)。モンスターの JSON は変えず、一覧の側に書く。
// 読めない・知らない型の行は 無視する
type StyleMap = Record<string, AttackStyle>;

function parseStyleMap(value: unknown): StyleMap {
  if (!isRecord(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([, style]) => isAttackStyle(style))) as StyleMap;
}

function parseConfig(value: unknown): GameConfig {
  if (
    !isRecord(value) ||
    typeof value.samplePlayerMonsterId !== 'string' ||
    typeof value.sampleCpuMonsterId !== 'string' ||
    !Array.isArray(value.monsters) ||
    !value.monsters.every((path) => typeof path === 'string' && path.startsWith('/'))
  ) {
    throw new Error('ゲーム設定データが正しくありません。');
  }
  return value as unknown as GameConfig;
}

async function fetchJson(fetcher: Fetcher, path: string): Promise<unknown> {
  const response = await fetcher(path);
  if (!response.ok) throw new Error(path.startsWith('/api/') ? 'きみの モンスターを 読み込めませんでした。' : `${path} を読み込めませんでした。`);
  return response.json();
}

// 見本のモンスターの JSON は `/monsters/…` のように書いてあるので、公開する場所(/battle/)を付ける。
// JSON そのものは変えない(AGENTS.md「画像素材・JSONは変更せず」)
function withAssetImage(monster: Monster): Monster {
  return { ...monster, image: assetUrl(monster.image) };
}

async function imageAvailable(fetcher: Fetcher, monster: Monster): Promise<boolean> {
  try {
    return (await fetcher(monster.image, { method: 'HEAD' })).ok;
  } catch {
    return false;
  }
}

// 1体目(練習)の相手は data/round1.json の opponents からランダム(2026年12月8日。依頼者と決めた。
// 絵は public/monsters/round1/、JSON は public/data/monsters/round1/。足すときは 2つを置いて 一覧に1行)。
// 絵が読めるものだけから選び、一覧が読めない・1体も読めないときは これまでどおり
// 本番の CPU と自分のモンスター以外の見本から選ぶ(本番の相手を、本番の召喚まで見せないため)。
// 絵が読めない見本だと、相手が「？」の枠になってしまうので、絵が読めるものだけから選ぶ
async function pickPracticeCpu(
  fetcher: Fetcher,
  round1: Monster[],
  monsters: Monster[],
  player: Monster,
  cpu: Monster,
  pickIndex: (length: number) => number,
): Promise<Monster> {
  const listed = round1.filter((monster) => monster.id !== cpu.id && monster.id !== player.id);
  if (listed.length > 0) return listed[pickIndex(listed.length)] ?? listed[0];
  const others = monsters.filter((monster) => monster.id !== cpu.id && monster.id !== player.id);
  const checked = await Promise.all(others.map(async (monster) => ((await imageAvailable(fetcher, monster)) ? monster : null)));
  const available = checked.filter((monster): monster is Monster => monster !== null);
  return available[pickIndex(available.length)] ?? cpu;
}

interface BossList {
  bosses: string[];
  fallback: string[];
  styles: StyleMap;
}

function parseBossList(value: unknown): BossList {
  const isPathList = (list: unknown): list is string[] =>
    Array.isArray(list) && list.every((path) => typeof path === 'string' && path.startsWith('/'));
  if (!isRecord(value) || !isPathList(value.bosses) || !isPathList(value.fallback)) {
    throw new Error('ボスの一覧が正しくありません。');
  }
  return { bosses: value.bosses, fallback: value.fallback, styles: parseStyleMap(value.attack_styles) };
}

// JSON と絵の両方が読めるモンスターだけを返す(読めないものは とばす)。一覧に型があれば 付ける
async function loadAvailableMonsters(fetcher: Fetcher, paths: string[], styles: StyleMap = {}): Promise<Monster[]> {
  const checked = await Promise.all(paths.map(async (path) => {
    try {
      const parsed = withAssetImage(parseMonster(await fetchJson(fetcher, assetUrl(path))));
      const style = styles[path];
      const monster = style ? { ...parsed, attack_style: style } : parsed;
      return (await imageAvailable(fetcher, monster)) ? monster : null;
    } catch {
      return null;
    }
  }));
  return checked.filter((monster): monster is Monster => monster !== null);
}

// 1体目の相手の一覧(data/round1.json)。読めなければ 空
async function loadRound1Opponents(fetcher: Fetcher): Promise<Monster[]> {
  let paths: unknown;
  let styles: StyleMap = {};
  try {
    const value = await fetchJson(fetcher, assetUrl('/data/round1.json'));
    paths = isRecord(value) ? value.opponents : undefined;
    styles = isRecord(value) ? parseStyleMap(value.attack_styles) : {};
  } catch {
    return [];
  }
  if (!Array.isArray(paths) || !paths.every((path) => typeof path === 'string' && path.startsWith('/'))) return [];
  return loadAvailableMonsters(fetcher, paths as string[], styles);
}

// ボス(本番の CPU)は 看板モンスター3体(data/bosses.json の bosses)からランダム(2026年12月3日)。
// 看板の絵は 依頼者が あとで public/monsters/ に置くので、絵が読めるものだけから選び、
// 1体も読めなければ fallback(パックの外装の3体)から選ぶ。bosses.json が読めなければ null(呼び出し側で これまでどおり)
// bossId(開発者メニューの「ボス」。2026年12月16日)が 読める ボスに あれば それに 決める
async function pickBoss(fetcher: Fetcher, pickIndex: (length: number) => number, bossId?: string | null): Promise<Monster | null> {
  let list: BossList;
  try {
    list = parseBossList(await fetchJson(fetcher, assetUrl('/data/bosses.json')));
  } catch {
    return null;
  }
  for (const paths of [list.bosses, list.fallback]) {
    const available = await loadAvailableMonsters(fetcher, paths, list.styles);
    const chosen = bossId ? available.find((monster) => monster.id === bossId) : undefined;
    if (chosen) return chosen;
    if (available.length > 0) return available[pickIndex(available.length)] ?? available[0];
  }
  return null;
}

/** ボスだけを 選び直す(開発者メニューで「ボス」を 変えたとき。bosses.json が 読めなければ null) */
export function loadBoss(fetcher: Fetcher = fetch, options: Pick<LoadOptions, 'bossId' | 'pickIndex'> = {}): Promise<Monster | null> {
  const pickIndex = options.pickIndex ?? ((length: number) => Math.floor(Math.random() * length));
  return pickBoss(fetcher, pickIndex, options.bossId);
}

async function loadSamples(fetcher: Fetcher) {
  const config = parseConfig(await fetchJson(fetcher, assetUrl('/data/game-config.json')));
  const monsters = await Promise.all(
    config.monsters.map(async (path) => withAssetImage(parseMonster(await fetchJson(fetcher, assetUrl(path))))),
  );
  return { config, monsters };
}

export async function loadGameData(fetcher: Fetcher = fetch, options: LoadOptions = {}): Promise<GameData> {
  const pickIndex = options.pickIndex ?? ((length: number) => Math.floor(Math.random() * length));
  // 4系統の通信を並行し、抽選はボス → 1体目の順を保つ。
  let completed = 0;
  const total = options.photoId ? 4 : 3;
  const done = <T>(value: T): T => {
    if (++completed < total) options.onProgress?.(completed / total);
    return value;
  };
  const [{ config, monsters }, boss, round1, generated] = await Promise.all([
    loadSamples(fetcher).then(done),
    pickBoss(fetcher, pickIndex, options.bossId).then(done),
    loadRound1Opponents(fetcher).then(done),
    options.photoId ? fetchJson(fetcher, battleMonsterUrl(options.photoId, options.playerName)).then(parseMonster).then(done) : null,
  ]);
  const player = generated ?? monsters.find((monster) => monster.id === config.samplePlayerMonsterId);
  const cpu = boss ?? (generated ? monsters[pickIndex(monsters.length)]
    : monsters.find((monster) => monster.id === config.sampleCpuMonsterId));

  if (!player || !cpu) throw new Error('対戦に使うモンスターが見つかりません。');
  const practiceCpu = await pickPracticeCpu(fetcher, round1, monsters, player, cpu, pickIndex);
  options.onProgress?.(1);
  return { player, cpu, practiceCpu };
}

/**
 * 自分の モンスター 1体だけ(スタッフ操作の「カード作成のみ」の カードゲット。2026年12月17日)。
 * 対戦相手・パック・ボスの 準備には 頼らない(それらが 読めなくても カードを 見せられるように)
 */
export async function loadPlayer(fetcher: Fetcher, photoId: string): Promise<Monster> {
  return parseMonster(await fetchJson(fetcher, battleMonsterUrl(photoId)));
}
