# このプロジェクトで使うエージェントのスキル

AI エージェント(Claude Code など)が、作業の内容に合わせて自動で読む知識です(2026年11月14日に入れた)。
gsap と game-feel は 中身を そのままコピーしてあり、変えていない。新しくするときは 出どころから入れ直す。
brainstorm と design-review は 元の考え方(進め方・チェック項目)を使って この作品用に作り直したもの(2026年12月8日)。元は Studio 全体の仕組み(フック・スクリプト・`design/gdd/`・49体のエージェント)が前提で、SKILL.md だけでは動かないため。依存を外し、日本語で、この作品の前提(合成が主役・小学生・ボタン3つ・5分・費用・著作権)を書きこんだ。元を新しくしても 自動では そろわない。

| フォルダ | 中身 | 出どころ(コミット) | ライセンス |
|---|---|---|---|
| `gsap-core` `gsap-timeline` `gsap-react` `gsap-performance` `gsap-utils` `gsap-plugins` | GSAP(アニメーションのライブラリ)の正しい書き方。公式 | [greensock/gsap-skills](https://github.com/greensock/gsap-skills)(`aed9cfd`) | MIT(`LICENSE-gsap-skills`) |
| `game-feel` | ゲームの手ざわり(juice):揺れ・ヒットストップ・イージング・スカッシュ&ストレッチ・点滅の上限。例のコードは Godot / Unity だが、考え方はエンジンに依らない | [gamedev-skills/awesome-gamedev-agent-skills](https://github.com/gamedev-skills/awesome-gamedev-agent-skills) の `skills/disciplines/game-feel`(`c6ca6c4`) | Apache-2.0(`LICENSE-awesome-gamedev-agent-skills`・`NOTICE-awesome-gamedev-agent-skills`) |
| `brainstorm` | ゲーム要素の案を ねらう気持ちから逆算して3方向で出し、選んだものを 仕様の下書き `design/<テーマ>.md` にする(`/brainstorm <テーマ>`)。**作り直したもの** | [Donchitos/Claude-Code-Game-Studios](https://github.com/Donchitos/Claude-Code-Game-Studios) の `.claude/skills/brainstorm`(と `references/full-concept.md`)(`abc0de7`) | MIT(`LICENSE-claude-code-game-studios`) |
| `design-review` | 仕様の下書きを 完成度・矛盾・作れるか・この作品の前提で見て 判定する。読むだけ(`/design-review <パス>`)。**作り直したもの** | 同じ所の `.claude/skills/design-review`(`abc0de7`) | MIT(同じ) |

入れなかったもの:gsap-skills の `gsap-scrolltrigger`(スクロールに合わせた動き)と `gsap-frameworks`(Vue・Svelte など)。このゲームでは使わないため。

自作のもの:`nippou`(作業日報を書く。`/nippou` か「今日の日報を書いて」。その日の会話ログと Git の履歴から、直下の `monjan-日報.md` に1日分を足す)。
