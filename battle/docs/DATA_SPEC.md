# JSONデータ仕様

## ファイル配置
- `public/data/game-config.json` … 読み込むモンスターと初期の対戦相手を指定。
- `public/data/monsters/*.json` … 1体につき1ファイル。
- `public/monsters/*.png` … JSONの `image` と一致する画像ファイル。

## Monster定義（TypeScript例）
```ts
export type Hand = 'rock' | 'scissors' | 'paper';
export type Star = 1 | 2 | 3;
export interface Monster {
  id: string;
  name: string;
  source: { animal: string; object: string };
  attribute: string;
  attack: 1000 | 2000 | 3000;
  hp: 1000 | 2000 | 3000 | 4000 | 5000;
  description: string;
  image: string;
  special_move?: string;   // なくてもよい(2026年12月8日)
  attack_style?: 'bite' | 'slash' | 'punch' | 'thrust' | 'sweep' | 'headbutt' | 'dive' | 'tackle';   // なくてもよい(2026年12月12日)
}
```
- `attack_style`:攻撃の型(かみつき・きりさき・なぐり・つき・なぎはらい・ずつき・きゅうこうか・たいあたり)。撮影側(`generator/app/battle.py` の `attack_style_of`)が 物を合体させた場所から決める。ない・空・知らない値のときは これまでの突進と飛び道具。仕様は `design/attack-style.md`。
  ボス・1体目は モンスターの JSON に書かず、一覧(`bosses.json`・`round1.json`)の `attack_styles`(パス → 型)に書く。`fallback`・見本は 型なし
- `special_move`:必殺技の名前。撮影側(`generator/app/move_parts.py`)が AI で作る カタカナ2語を「・」でつないだもの(例の形「ピーコック・スマッシュ」)。カットインで2行に分けて出し、最後に「!」を付ける。ない・空・1語だけのときは これまでどおり「撮った物 + タイプの言葉」(`attributes.ts` の `specialMoveParts`)。見本の JSON には入れていない

## 数値とUIの変換
- 表示ATK = '⚔' × (`attack / 1000`)
- 初期表示HP = '♡' × (`hp / 1000`)
- 現在HP = バトル状態で管理（ハート個数）。JSONの初期HPは上書きしない。
- レア度（★）の制度は2026年11月4日にやめた。JSONに含めない。
- ATKは攻撃が当たったときのダメージ数を表す。属性で倍率をかけない。

## サンプル
一覧は `public/data/game-config.json` の `monsters`。本番では CPU の相手がここからランダムに選ばれる。
- `MON-0001`: ミツキング（ゴリラ＋みつき、⚔1 / ♡1）→ `/monsters/monster_mitsuki.png`（JSON は `monster_bottle_ray.json`）
- `MON-0002`: チョキチョキザウルス（ティラノサウルス＋ハサミ、⚔2 / ♡3）→ `/monsters/monster_saurus.png`（JSON は `monster_punch_eagle.json`）
- `MON-0004`: ドライオン（ライオン＋ドライヤー、⚔1 / ♡2）→ `/monsters/cpu_lion_dryer.png`
- `MON-0005`: サメラソル（サメ＋かさ、⚔3 / ♡2）→ `/monsters/cpu_shark_umbrella.png`
- `MON-0006`: ペンケトル（ペンギン＋やかん、⚔2 / ♡2）→ `/monsters/cpu_penguin_kettle.png`

※ MON-0004〜0006 は 2026年11月5日に API で作った（`generator/tools/make_cpu_monsters.py`）。
## ボス(2026年12月3日)
- `public/data/bosses.json` … `bosses`(看板モンスター3体の JSON のパス)と `fallback`(看板の絵が1つもないときの代わり)。ボスは `bosses` のうち 絵が読めるものから ランダム。
- いまの3体(2026年12月16日に 依頼者が 入れ替えた):
  - `MON-0007`: ブロロオン(ライオン+くるま。火・tackle)→ `/monsters/boss_lion_car.png`(JSON は `boss_lion_car.json`)
  - `MON-0021`: ロウガライド(オオカミ+じてんしゃ。闇・slash)→ `/monsters/boss_wolf_bicycle.png`(JSON は `boss_wolf_bicycle.json`)
  - `MON-0022`: ビーグライド(ハチ+ひこうき。風・dive)→ `/monsters/boss_bee_airplane.png`(JSON は `boss_bee_airplane.json`)
- ロウガライド・ビーグライドの 絵は パックの外装の 元の絵 `battle/source-art/mascots/wolf_bicycle.png`・`bee_airplane.png`(1024×768)を写した。名前は 依頼者、タイプ・説明・攻撃の型は 絵を見て決めた 仮。
- 外した2体(JSON と絵は 残してある。`bosses.json` に もどせば また出る):`MON-0008` アンブレルカ(イルカ+かさ。`boss_dolphin_umbrella`)・`MON-0009` ジョキザウルス(ティラノサウルス+はさみ。`boss_trex_scissors`)
- 名前・タイプ・説明・⚔♡ は 仮。絵は ライオン・イルカが `generator/outputs/mascot_20261202_141852/` の 元の 1024×768、ティラノが 直下の `もんジャン看板モンスター/` から写した。

※ `MON-0003` ボトルキリギリスは絵がなかったので、2026年11月5日に削除した（依頼者の指示）。

## データ読み込みと安全性
- 起動時にJSONを検証する。欠損や数値範囲外の場合は画面上のエラー表示で停止し、白画面や無限ローディングを避ける。
- 画像が読めない場合はフォールバック表示。
- 将来APIから受け取る場合も同じJSON形式に変換してからゲームへ渡す。
