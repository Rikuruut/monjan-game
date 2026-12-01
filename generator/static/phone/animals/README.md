# スマホの動物の絵

スマホの「いきものを えらんでね!」のタイル・えらんだ札・確認の画面の絵(384×384 の WebP)。

**元の絵は リポジトリ直下の `animals/<フォルダ>/<key>.png`**(依頼者の 1024px の PNG。重いので Git に入れない)。絵を足した・差しかえたら、generator/ で

```powershell
.\.venv\Scripts\python.exe -m tools.make_phone_animals ..\animals
```

を動かすと ここに WebP を書き、一覧と絵の差(絵がない動物・一覧にない絵)を出す。サーバーの再起動はいらない(スマホのページを読みこみ直す)。
ここに絵がない動物は 絵文字の仮の絵になる。動物の一覧と key は `app/animals.py` の `CATEGORIES`(key = 元の絵のファイル名)。

## 陸の生き物(`land`)

| 名前 | key |
|---|---|
| ライオン | `lion` |
| ゾウ | `elephant` |
| ネコ | `cat` |
| ウサギ | `rabbit` |
| ゴリラ | `gorilla` |
| ホッキョクグマ | `polar_bear` |
| キリン | `giraffe` |
| ハムスター | `hamster` |
| ブタ | `pig` |
| キツネ | `fox` |
| オオカミ | `wolf` |
| カンガルー | `kangaroo` |
| カピバラ | `capybara` |
| パンダ | `panda` |
| ハリネズミ | `hedgehog` |

## 水の生き物(`water`)

| 名前 | key |
|---|---|
| ワニ | `crocodile` |
| サメ | `shark` |
| イルカ | `dolphin` |
| クジラ | `whale` |
| シャチ | `orca` |
| イカ | `squid` |
| タコ | `octopus` |
| クラゲ | `jellyfish` |
| リュウグウノツカイ | `oarfish` |
| アザラシ | `seal` |
| ウミガメ | `sea_turtle` |
| ペンギン | `penguin` |

## 空の生き物(`sky`)

| 名前 | key |
|---|---|
| タカ | `hawk` |
| クジャク | `peacock` |
| フクロウ | `owl` |
| フラミンゴ | `flamingo` |
| オウム | `parrot` |

## 昆虫(`bug`)

| 名前 | key |
|---|---|
| カブトムシ | `rhinoceros_beetle` |
| クワガタ | `stag_beetle` |
| ハチ | `bee` |
| カマキリ | `praying_mantis` |
| アゲハチョウ | `swallowtail_butterfly` |
| トノサマバッタ | `locust` |
| トンボ | `dragonfly` |
| サソリ | `scorpion` |
| クモ | `jumping_spider` |
| カイコ | `silkworm` |

## 恐竜(`dino`)

| 名前 | key |
|---|---|
| ティラノサウルス | `tyrannosaurus` |
| プテラノドン | `pteranodon` |
| トリケラトプス | `triceratops` |
| ブラキオサウルス | `brachiosaurus` |
| モササウルス | `mosasaurus` |
