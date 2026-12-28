// 体験版のバトルを ビルドする(demo/build.py から呼ばれる)。
//
//   node demo/battle/build.mjs <出力フォルダ>
//
// 画面とルールは 展示版のソース(battle/src/)を そのまま使い、battle/ のファイルは変えない。
// swap/ に 同じ名前で置いた部品だけを、ビルドのときに 体験版のものへ 差しかえる。文は ../kanji.json の表で 漢字に かえる。
// 画像・曲は ここでは写さない(使う分だけを demo/build.py が写す)
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const battle = resolve(here, '../../battle');
const modules = join(battle, 'node_modules');
const outDir = resolve(process.argv[2] ?? join(here, 'out'));
const { build } = await import(pathToFileURL(join(modules, 'vite/dist/node/index.js')).href);
const { default: react } = await import(pathToFileURL(join(modules, '@vitejs/plugin-react/dist/index.js')).href);

const slash = (path) => path.replaceAll('\\', '/');
const SRC = slash(join(battle, 'src')) + '/';
const SWAP = slash(join(here, 'swap')) + '/';
const used = new Set();

/** battle/src/ の部品と 同じ名前が swap/ にあれば そちらにする。swap/ の中から 元の部品を読むときは 元のまま */
const swapParts = {
  name: 'demo-swap',
  enforce: 'pre',
  async resolveId(source, importer) {
    const from = slash(importer ?? '');
    const target = source.startsWith('@battle/') ? SRC + source.slice('@battle/'.length) : source;
    if (target === source && !(source.startsWith('.') && from.startsWith(SRC))) return null;
    const found = await this.resolve(target, importer, { skipSelf: true });
    if (!found || from.startsWith(SWAP)) return found;
    const id = slash(found.id);
    if (!id.startsWith(SRC)) return found;
    const part = SWAP + id.slice(SRC.length);
    if (!existsSync(part)) return found;
    used.add(part.slice(SWAP.length));
    return part;
  },
};

// 展示版の ひらがなの文を 漢字の文に(build.py の kanji と同じ当て方)
const kanji = JSON.parse(readFileSync(join(here, '../kanji.json'), 'utf8')).battle;
const changed = new Set();
const useKanji = {
  name: 'demo-kanji',
  enforce: 'pre',
  transform(code, id) {
    const rel = slash(id.split('?')[0]).replace(SRC, '');
    if (!kanji[rel]) return null;
    changed.add(rel);
    const words = new Map(kanji[rel]);
    const left = new Set(words.keys());
    const longFirst = [...words.keys()].sort((a, b) => b.length - a.length).map((word) => word.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&'));
    const text = code.replace(new RegExp(longFirst.join('|'), 'g'), (word) => { left.delete(word); return words.get(word); });
    if (left.size) this.error(`展示版の文が変わったようです。kanji.json の ${rel} を 直してください: ${[...left].join(' / ')}`);
    return { code: text, map: null };
  },
};

// 録音の効果音と じゃんけんの声を、1つずつのファイルではなく まとめ(../src/sounds.js)から読む
const SOUND_SWAPS = [
  ["assetUrl('/audio/jankenpon_01.wav')", "'voice'"],
  ['fetch(JANKEN_VOICE_PATH)', 'window.monjanSounds.fetch(JANKEN_VOICE_PATH)'],
  ["const SAMPLE_BASE = '/static/sfx/';", ''],
  ['fetch(SAMPLE_BASE + file, { signal: AbortSignal.timeout(4000) })', 'window.monjanSounds.fetch(file)'],
  ['const files = [...new Set(Object.values(SAMPLES).map(spec => spec!.file))];', 'const files = await window.monjanSounds.names();'],
];
const useSoundPack = {
  name: 'demo-sounds',
  enforce: 'pre',
  transform(code, id) {
    if (slash(id.split('?')[0]) !== SRC + 'audio/gameAudio.ts') return null;
    let text = code;
    for (const [from, to] of SOUND_SWAPS) {
      if (text.split(from).length !== 2) this.error(`展示版の音の読み方が変わったようです。build.mjs の SOUND_SWAPS を 直してください: ${from}`);
      text = text.replace(from, () => to);
    }
    return { code: text, map: null };
  },
};

await build({
  root: here,
  configFile: false,
  logLevel: 'error',   // ページの外から読むファイル(../static/ など)の 知らせは 出さない
  base: './',
  publicDir: join(battle, 'public'),
  plugins: [swapParts, useKanji, useSoundPack, react()],
  resolve: { alias: { react: join(modules, 'react'), 'react-dom': join(modules, 'react-dom') } },
  build: { outDir, emptyOutDir: true, copyPublicDir: false, chunkSizeWarningLimit: 2000 },
});

const parts = ['integration.ts', 'Deck.tsx', 'components/PadMark.tsx', 'components/GuideMascot.tsx', 'card/RoundEndCeremony.tsx'];
const missed = [...parts.filter((part) => !used.has(part)), ...Object.keys(kanji).filter((part) => !changed.has(part))];
if (missed.length) {
  console.error('差しかえ・漢字の表が 使われなかった部品があります(展示版の置き場所が変わった?): ' + missed.join('、'));
  process.exit(1);
}
