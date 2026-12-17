import { GAME_BGM_TRACKS } from '../audio/gameBgm';
import { BATTLE_BGM_PATH, BOSS_BGM_PATH } from '../audio/battleBgm';
import { FX_ART_PATHS } from '../BattleEffects';
import { JANKEN_VOICE_PATH, SAMPLES } from '../audio/gameAudio';
import { HAND_META } from '../components/HandIcon';
import { SCHOOL_LOGO_PATH, TITLE_LOGO_PATH } from '../components/Scenery';
import { assetUrl } from '../integration';
import { GUIDE_IMAGE_PATHS } from '../components/guideArt';

// 起動のスプラッシュ(screens/SplashScreen.tsx)で 先に読むものの一覧(2026年11月30日)。
// ページが変わると(タイトル → 撮影 → バトル)、展開した絵・音・字体は捨てられ、のこるのは ブラウザの HTTP キャッシュだけ。
// なので「このページ(タイトル)で使うもの」は展開まで、「ほかのページで使うもの」はキャッシュに入れるだけにする。
// 素材を足したら ここにも足す(足し忘れても 動きは変わらない。出たときに読むだけ)

/** タイトル画面で使う絵(展開まで。導入のマスコット・ボスの絵も このページで出す) */
export const TITLE_IMAGES = [
  SCHOOL_LOGO_PATH,
  TITLE_LOGO_PATH,
  assetUrl('/backgrounds/fantasy-title-soft.webp'),
  // 導入のモンモンは展開した画像を保持し、初登場から2枚を切り替える。
  GUIDE_IMAGE_PATHS.idle,
  GUIDE_IMAGE_PATHS.talk,
];

/** バトルで使う絵(standalone では このページで戦うので展開まで。展示では キャッシュだけ) */
export const BATTLE_IMAGES = [
  assetUrl('/backgrounds/fantasy-meadow-battle.png'),
  assetUrl('/backgrounds/card-table-battle.png'),
  assetUrl('/assets/card-mark.png'),
  assetUrl('/assets/packs/pack-mascot.webp'),
  // 指南の 案内役(1体目の はじめの2ターン・スキルの説明で モンモンが話す。2026年12月12日)
  GUIDE_IMAGE_PATHS.idle,
  GUIDE_IMAGE_PATHS.talk,
  ...FX_ART_PATHS,
  ...Object.values(HAND_META).map((meta) => meta.image),
  // バトルの見本のモンスター(battle/public/data/monsters/ の image。CPU は ここから選ぶ)
  ...['cpu_lion_dryer', 'cpu_penguin_kettle', 'cpu_shark_umbrella', 'monster_saurus']
    .map((name) => assetUrl(`/monsters/${name}.png`)),
  // ボスの看板モンスター(data/bosses.json。絵は 依頼者が あとで置く。ないあいだは 読みこみ失敗で終わるだけ)
  ...['boss_lion_car', 'boss_wolf_bicycle', 'boss_bee_airplane'].map((name) => assetUrl(`/monsters/${name}.png`)),
  // 1体目の相手(data/round1.json。足したら ここにも)
  ...['round1_rabbit_pinecone', 'round1_scorpion_pliers', 'round1_gorilla_scissors', 'round1_triceratops_pineapple', 'round1_jellyfish_photo']
    .map((name) => assetUrl(`/monsters/round1/${name}.png`)),
  // 導入の「カードで バトル」の場面だけで使う(1体目の一覧には いない スパイダイク)
  assetUrl('/monsters/round1/round1_spider_pinecone.png'),
];

/** バトルの音(キャッシュだけ。タイトル BGM と 効果音は 別に 展開まで読む) */
export const BATTLE_AUDIO = [
  BATTLE_BGM_PATH,
  BOSS_BGM_PATH,
  JANKEN_VOICE_PATH,
  ...Object.entries(GAME_BGM_TRACKS).filter(([track]) => track !== 'title').map(([, spec]) => spec.path),
  ...[...new Set(Object.values(SAMPLES).map((spec) => spec!.file))].map((file) => `/static/sfx/${file}`),
];

// 撮影・合体の画面(generator/static/themes/fusion/index.html)が読むもの(キャッシュだけ)。
// 元は index.html・common/sound.js・themes/fusion/effects.js。そちらで素材を足したら ここにも
const EGG_KEYS = ['base', 'fire', 'water', 'nature', 'light', 'thunder', 'dark', 'wind', 'earth', 'neutral'];
export const GENERATOR_FILES = [
  // 画面と部品
  '/static/common/common.css',
  '/static/common/monmon.css',
  '/static/common/dev-menu/menu.css',
  ...['catalog', 'navigation', 'services', 'shell'].map(name => `/static/common/dev-menu/${name}.js`),
  '/static/themes/fusion/evolution/view.css',
  '/static/themes/fusion/evolution/particles.js',
  '/static/themes/fusion/evolution/view.js',
  '/static/themes/fusion/style.css',
  '/static/vendor/howler/howler.core.min.js',
  '/static/vendor/gsap/gsap.min.js',
  '/static/vendor/gsap/SplitText.min.js',
  '/static/vendor/tsparticles/tsparticles.bundle.min.js',
  '/static/common/sound.js',
  '/static/common/shared.js',
  '/static/common/capture.js',
  '/static/common/fusion-progress.js',
  '/static/common/fusion.js',
  '/static/common/birth.js',
  '/static/common/look-candidates.js',
  '/static/common/choices.js',
  '/static/common/card-output.js',
  '/static/common/result.js',
  '/static/common/core.js',
  '/static/common/dev.js',
  '/static/common/boot.js',
  '/static/themes/fusion/effects.js',
  // 絵
  '/static/themes/fusion/bg.webp',
  ...EGG_KEYS.map((key) => `/static/themes/fusion/eggs/${key}.webp`),
  // 音(BGM・がったい中の BGM・誕生の音・効果音ラボの音と その代わりの音)
  '/static/sounds/generator-bgm.mp3',
  '/static/sounds/fusion1.mp3',
  '/static/sounds/fusion2.mp3',
  '/static/sounds/fusion3.mp3',
  '/static/sounds/birth_light.mp3',
  '/static/sfx/decision34.mp3',
  '/static/sfx/wind2.mp3',
  '/static/sfx/decision15.mp3',
  '/static/sfx/thunderstorm1.mp3',
  ...['press', 'tick', 'crack', 'thunder', 'rumble', 'gust', 'zap', 'storm'].map((name) => `/static/sounds/${name}.wav`),
];

// ---- 字体 ----
// 字体は 小分けのファイル(unicode-range)で、画面に はじめて出た字の分だけ あとから読む。
// そのままだと 初めて出る字で 字体が遅れて切りかわるので、ゲームで使う字を 先に読んでおく
// (6.4MB を全部は読まない。使う字の入った 小分けファイルだけ)
export const FONT_CSS = '/static/vendor/fonts/gacha.css';
export const TITLE_LETTERS = 'スタート！みどりのボタンをおしてねみんなのカード●▶じゅんびちゅう…0123456789%';
/** 字体と太さ(gacha.css にある組み合わせ。CSS の font の書き方) */
export const FONT_FACES = [
  '400 1em "Dela Gothic One"',
  '500 1em "M PLUS Rounded 1c"',
  '800 1em "M PLUS Rounded 1c"',
  '900 1em "M PLUS Rounded 1c"',
];

function charRange(from: number, to: number) {
  let text = '';
  for (let code = from; code <= to; code += 1) text += String.fromCharCode(code);
  return text;
}

// 画面の文字から集めた漢字(battle/src と 撮影側の画面の文字列。コメントは除く。2026年11月30日)。
// 子供が選ぶ名前は ひらがな・カタカナなので 下の範囲で入る
const GAME_KANJI =
  '一不中了体作使保信値備元光全再処出切刻力効勝南合同味回図土声大失定対小岩左強形影復必応意成戦手打技持指接揮撮操敗数整書最木未本札来果次正歩殺気水氷海満準演火炎無物率理生用留発目相確空章終組続聖花草葉行見覧計設試誕読調負足込送通連部量録閉開闇闘雷電音項順風鳴' +
  // 導入のセリフ(screens/IntroScreen.tsx。2026年12月12日)
  '僕世界身選写真' +
  // 戦闘の指南の モンモンの セリフ・スキルの説明(card/TutorialGuide.tsx・game/tutorial.ts。2026年12月12日)
  '分増山度引押撃攻枚毎浮直自' +
  // 称号(game/titles.ts の モンじゃん王。2026年12月13日)
  '王';

/** 先に読む字の見本:英数字・記号・ひらがな・カタカナ・全角の記号・使う漢字 */
export const FONT_SAMPLE = [
  charRange(0x20, 0x7e),
  charRange(0x3000, 0x303f), // 全角の句読点・かっこ
  charRange(0x3041, 0x309f), // ひらがな
  charRange(0x30a0, 0x30ff), // カタカナ
  charRange(0xff01, 0xff5e), // 全角の英数字・記号(！ ？ など)
  '★☆♥♡⚔▲▼◀▶●○✨✦→←…・〜ー',
  GAME_KANJI,
].join('');
