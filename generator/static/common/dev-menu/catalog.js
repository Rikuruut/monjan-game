// モンじゃん! 開発者メニューの 目録(2026年12月14日。設計書は design/dev-menu.md)。
//
// カテゴリー・順番・操作の ID・ラベル・どのページの操作か・押したあと 閉じるか を ここ1か所で決める。
// 撮影(/)・バトル(/battle/)・一覧(/gallery)の どのページでも 同じ目録を 同じ順で出す(shell.js が描く)。
// 使えない操作も 同じ場所に残し、理由と 行き先を出す。
//
// 項目の形:
//   { t: "act",    id, label, note, page, close, remote, test, args }   ボタン。page のページの host.actions[id](args) を呼ぶ
//   { t: "choice", id, label, options, page, keep, close, remote }      えらぶ(ボタンの列)。page: "shell" は パネルが 値を持ち、args で 操作へ渡す
//   { t: "select", id, label, options, page: "shell", keep }            えらぶ(プルダウン)
//   { t: "check",  id, label, page, keep }                               ✓(host.get / host.set)
//   { t: "text",   id, label, page, open, away }                         折りたたむ 文字(host.text(id))
//   { t: "slot",   id, page, away }                                      そのページ・services.js が 中身を作る 入れ物
//   { t: "goto",   cat, label }                                          ほかの カテゴリーへ
//   nav:   ページを 開き直す URL(どのページからでも同じ)
//   remote: true = ほかのページからは 移動してから 1回だけ 実行する(見本の表示・演出だけ)。{ url } = 引き継ぎなしで その URL へ
//   test:  true = 通しの自動プレイ中は 実行しない(二重に 走らせない)
//   close: true = 結果を ゲームの画面で見るので パネルを閉じる
//   keep:  設定の 残り方("page" このページのみ / "tab" このタブ内 / "browser" このブラウザに保存)
(function () {
  "use strict";
  const root = (window.monjanDev = window.monjanDev || {});

  const PAGES = {
    gen: { label: "撮影", url: "/" },
    battle: { label: "バトル", url: "/battle/" },
    gallery: { label: "一覧", url: "/gallery?from=dev" },
  };
  const KEEP = { page: "このページのみ", tab: "このタブ内", browser: "このブラウザに保存" };
  const BADGES = {
    sample: "見本・無料", setting: "設定", pdf: "PDF保存", paid: "有料API", print: "実印刷", publish: "外部公開", view: "閲覧・無料",
  };

  // タイプ(バトルの属性と同じ9つ)
  const TYPES = [["火", "🔥"], ["水", "💧"], ["草", "🌿"], ["光", "✨"], ["雷", "⚡"], ["闇", "🌙"], ["風", "🌪️"], ["土", "🪨"], ["無", "⚪"]];

  const TYPE_OPTIONS = TYPES.map(([type, icon]) => ({ value: type, label: icon + " " + type + (type === "無" ? "(無属性)" : "") }));

  // ---- くり返し使う項目 ----
  const round = {
    t: "choice", id: "round", label: "相手", page: "shell", keep: "page", def: 1,
    options: [{ value: 1, label: "1体目" }, { value: 2, label: "ボス" }],
  };
  const navTitle = { t: "act", id: "nav-title", label: "タイトル", note: "バトルのタイトル画面を 開き直す", nav: "/battle/" };
  const navShoot = { t: "act", id: "nav-shoot", label: "撮影", note: "通常の撮影ページを 最初から", nav: "/" };
  const testAuto = {
    t: "act", id: "test-auto", label: "合体テスト(自動)", note: "見本で 合体 → 誕生 → 名前 まで 1回(約25秒)",
    page: "gen", close: true, test: true, remote: { url: "/?autotest=1" }, primary: true,
  };
  const navSampleBattle = {
    t: "act", id: "nav-sample-battle", label: "見本でバトル", note: "見本(ゴリラ × はさみ)で パック選びから",
    nav: "/battle/?play=demo", navStandalone: "/battle/?play=sample",
  };
  const navGallery = { t: "act", id: "nav-gallery", label: "みんなのカード", note: "作ったカードの一覧", nav: "/gallery?from=dev" };
  const navGalleryDev = { t: "act", id: "nav-gallery-dev", label: "カード + 記録", note: "一覧に 生成記録(プロンプトなど)も出す", nav: "/gallery?dev=1" };
  const autoplaySlot = { t: "slot", id: "svc-autoplay", page: "any" };
  const jumpBattle = {
    t: "act", id: "jump-battle", label: "バトル開始", note: "今の対戦データで、パックを飛ばして すぐ戦う",
    page: "battle", close: true, remote: true, test: true, args: ["round"],
  };

  const battleAct = (id, label, note, extra) => Object.assign(
    { t: "act", id, label, note, page: "battle", close: true, remote: true, test: true, args: ["round"] }, extra || {});
  const genAct = (id, label, note, extra) => Object.assign({ t: "act", id, label, note, page: "gen" }, extra || {});

  const categories = [
    {
      id: "fav", label: "よく使う",
      help: "ほかの カテゴリーにある操作の うち、よく使うものを 並べ直したものです(動きは 同じ)。",
      groups: [
        { title: "ページを開く", note: "そのページを 最初から開きます。", items: [navTitle, navShoot, testAuto, navSampleBattle, navGallery, navGalleryDev] },
        { title: "通し自動プレイ", badge: "sample", items: [autoplaySlot] },
        { title: "負荷計測", badge: "view", items: [{ t: "slot", id: "svc-perf", page: "any", compact: true }] },
        { title: "生成済みのモンスター", items: [{ t: "goto", cat: "monsters", label: "生成済み一覧を開く(えらんで戦う・カード・印刷)" }] },
      ],
    },
    {
      id: "move", label: "画面移動",
      help: "「撮影待ち」などは 見本(ゴリラ × はさみ)で その場面を 表示します(API なし)。通常の撮影を 最初から始めるのは「よく使う」の「撮影」。" +
        "「バトル開始」は 今の対戦データで すぐ戦い、「見本でバトル」は 見本の パック選びから 始めます。ほかのページの画面は、移動してから 表示します。",
      groups: [
        {
          title: "撮影・合体", badge: "sample", note: "見本を使用(API・スマホなし)。",
          items: [
            genAct("scene-s1", "撮影待ち", "しゃしんを とろう", { close: true, remote: true, test: true }),
            genAct("scene-s2", "写真が届いた", "しゃしん × どうぶつ = ?", { close: true, remote: true, test: true }),
            genAct("scene-s3", "合体中", "進み具合は「合体演出」で 調整", { close: true, remote: true, test: true }),
            genAct("scene-s4", "誕生", "カードが出たところ(すがた → 名前えらび)", { close: true, remote: true, test: true }),
          ],
        },
        {
          title: "バトル", badge: "sample",
          items: [
            round,
            battleAct("jump-splash", "起動", "起動のスプラッシュ(先読みも 測りなおす)", { args: [] }),
            battleAct("jump-title", "タイトル", "スタート! の画面", { args: [], remote: { url: "/battle/" } }),
            battleAct("jump-intro", "導入", "モンモンの説明4枚", { args: [] }),
            battleAct("jump-howto", "遊び方", "スライド3枚 → 1体目の パック選び", { args: [] }),
            battleAct("jump-pack", "パック選び", "今の対戦データで、パックを開けてから戦う"),
            jumpBattle,
          ],
        },
        {
          title: "結果", badge: "sample",
          items: [
            battleAct("jump-result-win", "結果(勝ち)", "見本の数字で 表彰式", { args: [] }),
            battleAct("jump-result-lose", "結果(負け)", "見本の数字で 表彰式", { args: [] }),
            battleAct("jump-card", "カードゲット", "刷るカードと「ゲット!」", { args: [] }),
          ],
        },
        { title: "カードの一覧", items: [navGallery, navGalleryDev] },
      ],
    },
    {
      id: "test", label: "テストプレイ",
      help: "「合体テスト(自動)」= 合体から誕生まで 1回だけ 自動で流す。「手動」= 写真が届いた所から 自分でボタンを押す(サーバーの知らせは 見本が 本番と同じ順で作る)。" +
        "「通し自動プレイ」= タイトルから カードゲットまでを 止めるまで くり返す(止めるのは 同じ場所の ■ 停止)。どれも API・印刷・公開は 使いません。",
      groups: [
        { title: "通し自動プレイ", badge: "sample", items: [autoplaySlot] },
        {
          title: "合体テスト(自動)", badge: "sample",
          items: [testAuto, genAct("test-reset", "撮影の最初に戻す", "手動テストも 終わる", { remote: { url: "/" } })],
        },
        {
          title: "合体テスト(手動)", badge: "sample",
          note: "見本で「写真が届いた」から。ボタンは 自分で押します。「もう一回」「とりなおす」でも 手動のまま。「撮影の最初に戻す」で 終わります。",
          items: [
            { t: "select", id: "manual-judge", label: "判定の時間", page: "shell", keep: "page", def: "3",
              options: [{ value: "3", label: "3秒(ふつう)" }, { value: "12", label: "12秒(キャラの物)" }, { value: "20", label: "20秒(遅い回)" }] },
            { t: "select", id: "manual-draw", label: "画像生成の時間", page: "shell", keep: "page", def: "20",
              options: [{ value: "20", label: "20秒(ふつう)" }, { value: "30", label: "30秒(判定20秒と あわせて 約50秒)" },
                { value: "stall", label: "95%で止まる(見込み10秒・できあがり30秒)" }] },
            { t: "select", id: "manual-element", label: "属性", page: "shell", keep: "page", def: "",
              options: [{ value: "", label: "見本に合わせる（通常は風）" }, ...TYPE_OPTIONS] },
            { t: "select", id: "manual-mood", label: "系統", page: "shell", keep: "page", def: "",
              options: [{ value: "", label: "未指定" }, { value: "cool", label: "かっこいい" }, { value: "cute", label: "かわいい" }, { value: "scary", label: "こわい" }] },
            { t: "select", id: "manual-cand", label: "ほかの姿の到着", page: "shell", keep: "page", def: "late",
              options: [{ value: "late", label: "2枚目が 誕生の8秒後" }, { value: "now", label: "2枚とも すぐ" },
                { value: "never", label: "2枚目が 届かない(20秒で消える)" }, { value: "fail", label: "2枚とも 失敗(たずねない)" },
                { value: "off", label: "作らない(IMAGE_CANDIDATES=0)" }] },
            genAct("test-manual", "合体テスト(手動)を始める", "上の条件で「写真が届いた」から", {
              close: true, remote: true, test: true, primary: true, args: ["manual-judge", "manual-draw", "manual-element", "manual-mood", "manual-cand"],
            }),
          ],
        },
        {
          title: "バトル", badge: "sample",
          items: [navSampleBattle, { t: "goto", cat: "monsters", label: "生成済みを選んで戦う(モンスターへ)" }],
        },
        { title: "名前生成テスト", badge: "paid", items: [{ t: "slot", id: "svc-nametest", page: "any" }] },
      ],
    },
    {
      id: "fusion", label: "合体演出", gap: true,
      help: "どれも 見本で動かします(API なし)。卵のタイプ・進み具合・属性演出は パネルを開いたまま 続けて くらべられます。" +
        "「無地」は タイプが分かる前の卵、「無」は 無属性タイプの卵です。えらんだタイプは 合体テスト・誕生にも使います(このページを開き直すまで)。",
      groups: [
        {
          title: "合体の進み具合", badge: "sample",
          items: [{ t: "slot", id: "gen-progress", page: "gen", away: "進み具合の調整は 撮影ページで できます。" }],
        },
        {
          title: "場面の演出", badge: "sample",
          items: [
            genAct("fx-partial", "途中の絵", "合体中の うずの中心(押すたびに 1枚目 → 2枚目)"),
            genAct("fx-retake", "撮り直し", "人が写っていたときの「もういちど とってね」", { close: true, test: true }),
            genAct("fx-birth", "誕生", "割れる直前から 誕生の演出を 最後まで", { close: true, remote: true, test: true }),
            genAct("fx-name", "名前選択済みの表示", "名前が選ばれたときの動き(押すたびに 次の候補)"),
          ],
        },
        {
          title: "卵のタイプ", badge: "sample", note: "押すと 合体中にして、卵を そのタイプに変身させます。",
          items: [{
            t: "choice", id: "egg-type", label: "タイプ", page: "gen", keep: "page", remote: true, test: true,
            options: [{ value: "", label: "無地(タイプ判明前)" }].concat(
              TYPE_OPTIONS),
          }],
        },
        {
          title: "属性演出", badge: "sample", note: "上で タイプを えらんでから(無地では 出ません)。跳び方は「テストプレイ」の 系統。",
          items: [
            genAct("fx-aura-s", "小(正解の着地)", "着地で 左右に 属性の力(約0.24秒)"),
            genAct("fx-aura-b", "大(満タン)", "「パワー MAX!」と 卵の うしろの 属性の形(約0.9秒)"),
          ],
        },
      ],
    },
    {
      id: "battlefx", label: "バトル演出",
      help: "押すと パネルが閉じ、その演出が 最初から最後まで 流れます(手札と 相手のカードは 演出に合わせて用意)。画面の左下の「▶ もう一度」で くり返せます。" +
        "撮影ページ・一覧からは、見本でバトルへ移動してから 1回 流します。",
      groups: [
        { title: "相手", items: [round] },
        {
          title: "カード効果", badge: "sample",
          items: [
            battleAct("demo:merge", "✨ 合体", "2組が同時に → れんさで ★3 まで"),
            battleAct("demo:heal", "💚 回復", "HP 4割 → まんたん"),
            battleAct("demo:seal", "⛓ 封じ手", "相手の手に鎖"),
            battleAct("demo:draw3", "🃏 3まい ひく", "山札から 3枚 つづけて"),
            battleAct("demo:reset", "🔄 いれかえ", "手札を すてて 5枚 引きなおす"),
            battleAct("demo:finisher", "⚡ 必殺技", "カットイン → ● で発動"),
            battleAct("fire-finisher", "🔥 火のひっさつ", "火タイプで 巨大な火球を放つ"),
            battleAct("water-finisher", "🌊 水のひっさつ", "水タイプで 大波を起こす"),
            battleAct("nature-finisher", "🌸 草のひっさつ", "草タイプで 大きな花をさかせる"),
            battleAct("light-finisher", "✨ 光のひっさつ", "光タイプで 空から光の柱を落とす"),
            battleAct("thunder-finisher", "⚡ 雷のひっさつ", "雷タイプで 大きなかみなりを落とす"),
            battleAct("dark-finisher", "🌑 闇のひっさつ", "闇タイプで 黒いうずにすいこむ"),
            battleAct("wind-finisher", "🌪️ 風のひっさつ", "風タイプで 大きなたつまきを起こす"),
            battleAct("earth-finisher", "🪨 土のひっさつ", "土タイプで 地面から大きな岩を出す"),
            battleAct("demo:star3", "🌟 ★3 を ひく", "山札から ★3 が 1枚"),
            battleAct("demo:star3-many", "🌟 ★3 を 3まい", "つづけて ★3 が 3枚"),
          ],
        },
        {
          title: "勝ち・負け・連打", badge: "sample",
          items: [
            battleAct("demo:win", "✊ 勝ち", "じゃんけん → 自分の攻撃"),
            battleAct("demo:lose", "✋ 負け", "じゃんけん → 相手の攻撃"),
            battleAct("demo:rendan", "👊 連打勝負", "同じ手・同じ★"),
          ],
        },
        {
          title: "属性攻撃", badge: "sample", note: "えらんだタイプで すぐ 攻撃 → 命中(じゃんけんは 飛ばす。両方のモンスターを そのタイプにする)。",
          items: [
            { t: "choice", id: "fx-from", label: "向き", page: "shell", keep: "page", def: "win",
              options: [{ value: "win", label: "自分 → 相手" }, { value: "lose", label: "相手 → 自分" }] },
            { t: "choice", id: "fx-star", label: "カード", page: "shell", keep: "page", def: 2,
              options: [{ value: 1, label: "★1" }, { value: 2, label: "★2" }, { value: 3, label: "★3" }] },
            { t: "choice", id: "fx-art", label: "攻撃の絵", page: "battle", keep: "browser",
              options: [{ value: "on", label: "AI の絵 あり" }, { value: "off", label: "なし(前の CSS)" }] },
            { t: "choice", id: "attack-style", label: "攻撃の型", page: "battle", keep: "browser", options: null },
          ].concat(TYPES.map(([type, icon]) => battleAct("attack:" + type, icon + " " + type, type + "タイプの攻撃", { args: ["round", "fx-from", "fx-star"] }))),
        },
        {
          title: "パック・登場", badge: "sample",
          items: [
            battleAct("demo-pack", "🎁 パック開封", "えらぶ → 破れる → めくる"),
            battleAct("demo-tutorial", "🧭 チュートリアル", "1体目の はじめの2ターン(パックなし)", { args: [] }),
            battleAct("demo-encounter", "⚔️ エンカウント", "相手が「ボス」なら ボスの登場"),
            battleAct("godpack:rainbow", "🌈 ゴッドパック(にじ)", "本番の外装。どこかに1つ 出る"),
            battleAct("godpack:gold", "👑 ゴッドパック(きん)", "見くらべ用の 金の外装"),
          ],
        },
      ],
    },
    {
      id: "control", label: "バトル操作",
      help: "いまの対戦を 書きかえます。ほかのページから 引き継いで 実行することは ありません(対戦を始めてから、もう一度 ここで 押してください)。",
      groups: [
        {
          title: "チュートリアル", badge: "setting",
          note: "✓ の あいだ、1体目は 指南(はじめの3ターン)なしで ふつうの 相手・パックから 戦います(スキルの その時の説明も 出ません)。" +
            "次に はじめる 対戦から 効きます。このタブを 閉じると もとに もどります(✓ の あいだは 画面の上に 札)。",
          items: [
            { t: "check", id: "skip-tutorial", label: "1体目の チュートリアルを 飛ばす", page: "battle", keep: "tab" },
            { t: "act", id: "skip-tutorial-now", label: "チュートリアルなしで 1体目から", note: "いまの 対戦を やめて、1体目の パック選びから(この1回だけ)",
              page: "battle", close: true, test: true },
          ],
        },
        {
          // 2026年12月16日:ボスごとの 登場を 作り込むあいだ、同じ ボスを くり返し 見るため(design/boss-intro-wolf.md)
          title: "ボス", badge: "setting",
          note: "ボス戦の 相手を 決めます(ふだんは 3体から ランダム)。次に はじめる 対戦から 効き、撮影へ 行って もどっても つづきます。" +
            "このタブを 閉じると ランダムに もどります(ランダム 以外の あいだは 画面の上に 札)。「演出を見る」の エンカウントも この ボスで 出ます。",
          items: [{
            t: "choice", id: "boss-pick", label: "ボス", page: "battle", keep: "tab",
            options: [
              { value: "", label: "ランダム" }, { value: "MON-0007", label: "ブロロオン" },
              { value: "MON-0021", label: "ロウガライド" }, { value: "MON-0022", label: "ビーグライド" },
            ],
          }],
        },
        {
          title: "勝敗指定", badge: "setting", note: "これから出す じゃんけんカードの結果を決めます(相手の ふせたカードを 差しかえる)。「通常」に もどすまで 続きます。",
          items: [{
            t: "choice", id: "forced", label: "これからの勝負", page: "battle", keep: "page",
            options: [{ value: "normal", label: "通常" }, { value: "win", label: "勝つ" }, { value: "lose", label: "負ける" }, { value: "tie", label: "あいこ(連打)" }],
          }],
        },
        {
          title: "手札への追加", badge: "sample", fix: "jump-battle", note: "押すと パネルが閉じて 手札に入ります(自分のターンで。ほかの場面なら 次の自分のターンに)。",
          items: [
            ["add-finisher", "⚡ 必殺技"], ["add-heal", "💚 回復"], ["add-seal", "⛓ 封じ手"],
            ["add-draw3", "🃏 3まい ひく"], ["add-reset", "🔄 いれかえ"], ["add-pair", "✨ 合体ペア"],
          ].map(([id, label]) => ({ t: "act", id, label, page: "battle", close: true })),
        },
        {
          title: "HP変更", badge: "sample", fix: "jump-battle", note: "相手の HP を3分の1にすると、ボスは 次のドローで 必殺技が来ます。",
          items: [
            ["player-pinch", "自分の HP を3割に"], ["cpu-third", "相手の HP を3分の1に"], ["cpu-one", "相手の HP を1に"],
          ].map(([id, label]) => ({ t: "act", id, label, page: "battle", close: true })),
        },
      ],
    },
    {
      id: "sound", label: "サウンド",
      help: "試聴は パネルを開いたまま 続けて 押せます。撮影・合体の音は 撮影ページで、バトルの BGM は バトルページで 鳴らします。",
      groups: [
        {
          title: "撮影・合体の効果音", badge: "view",
          items: [
            genAct("sfx:press", "ボタン"), genAct("sfx:tick", "段が上がる"), genAct("sfx:crack", "割れる"), genAct("sfx:fanfare", "誕生"),
            genAct("sfx:thunder", "落雷"), genAct("sfx:rumble", "遠雷"), genAct("sfx:gust", "突風"),
            genAct("sfx-storm", "雨と風(流す・止める)"),
          ],
        },
        {
          title: "連打音の新旧比較", badge: "view",
          items: [genAct("sfx:tap", "新(打音 約90ms)"), genAct("sfx:zap", "旧(zap)")],
        },
        {
          title: "誕生音・合体BGM", badge: "setting",
          items: [{ t: "slot", id: "gen-sound", page: "gen", away: "誕生音・合体中の BGM は 撮影ページで えらべます。" }],
        },
        {
          title: "バトルBGM", badge: "view",
          items: [battleAct("bgm-seam", "🎵 BGM のつなぎ目", "戦闘 BGM を ループの4秒前から(切れずに つながるか)")],
        },
      ],
    },
    {
      id: "monsters", label: "モンスター", gap: true,
      help: "outputs/ の 新しい順に 30件。「印刷へ」は その モンスターを 対象にして「カード・印刷」を開きます(別の最新データには 置きかえません)。",
      groups: [{ title: "生成済みのモンスター", items: [{ t: "slot", id: "svc-monsters", page: "any" }] }],
    },
    {
      id: "print", label: "カード・印刷",
      help: "「カードを見る」= 画面に重ねて見るだけ。「PDFを保存」= outputs/ に card.pdf を残す(約8秒)。「ブラウザで印刷」= このブラウザの印刷(PDF も保存)。" +
        "「はがきを印刷」= サーバーが はがきの表を プリンターへ送る(.env の PRINT_MODE)。" +
        "用紙:はがき(通信面が光沢)の 宛名面に 前の日に うらを刷り、表は 光沢の面へ。刷ったら トンボで 63×88mm に切ります。" +
        "用紙設定:Windows の「印刷設定」の既定を 表用(光沢・フチあり)にして「表用に覚える」、うら用(宛名面)にして「うら用に覚える」。プリンターを替えたら 覚え直します。" +
        "大きさと位置の補正:面ごとに ものさしを 刷って 紙の ふちから 4本の線まで 測って 入れると、カードが 63×88mm ぴったり・表と うらが 重なるように 直します。",
      groups: [
        { title: "カードの確認", items: [{ t: "slot", id: "svc-card", page: "any" }] },
        { title: "はがき印刷(サーバー経由)", items: [{ t: "slot", id: "svc-print", page: "any" }] },
        { title: "PC 2台の つなぎ(No. の 番号係)", badge: "view", items: [{ t: "slot", id: "svc-pclink", page: "any" }] },
      ],
    },
    {
      id: "phone", label: "スマホ接続",
      help: "スマホは 会場の PC と 同じ Wi-Fi に つなぎます(公共の Wi-Fi は 端末どうしが 見えないことが あります)。",
      groups: [{ title: "スマホとの接続", items: [{ t: "slot", id: "svc-phone", page: "any" }] }],
    },
    {
      id: "publish", label: "公開",
      help: "「たたかう!」を押したモンスターの カードの表だけを Cloudflare Pages へ 自動で上げます(約1分で 反映。写真・プロンプトは 上げません)。" +
        ".env の PUBLISH_MODE(off / local = 手元で作るだけ / cloudflare)。1枚 隠すときは outputs/public-hidden.txt に No. を1行。",
      groups: [{ title: "みんなのカードの公開", items: [{ t: "slot", id: "svc-publish", page: "any" }] }],
    },
    {
      id: "logs", label: "計測・記録", gap: true,
      help: "負荷計測は ページをまたいで つづきます。直近の生成・起動の読み込み・対戦中のデータは そのページの中だけに あるので、ほかのページからは 見られません(新しい結果で 代用しません)。",
      groups: [
        { title: "保存容量", badge: "view", items: [{ t: "slot", id: "svc-storage", page: "any" }] },
        { title: "負荷計測", badge: "view", items: [{ t: "slot", id: "svc-perf", page: "any" }] },
        {
          title: "直近の生成", badge: "view",
          items: [{ t: "slot", id: "gen-result", page: "gen",
            away: "直近の生成の記録は 撮影ページの中だけに あります(このページからは 取得不能)。撮影ページで「がったい!」を行うと 記録されます。" }],
        },
        {
          title: "ターン時間", badge: "view", note: "カードバトルの 1ターンで、段階ごとに 何秒かかったか(このブラウザに保存)。",
          items: [
            { t: "act", id: "turn-log-refresh", label: "更新", page: "battle" },
            { t: "act", id: "turn-log-clear", label: "集計を消す", page: "battle", danger: true },
            { t: "text", id: "turn-log", label: "ターン時間の集計", page: "battle", open: true, away: "ターン時間の表は バトルページで 見られます。" },
          ],
        },
        {
          title: "起動の読み込み", badge: "view",
          items: [{ t: "text", id: "boot-report", label: "先読みの 件ごとの時間", page: "battle",
            away: "起動のレポートは バトルページの中だけに あります(取得不能)。測りなおすには「画面移動」→「起動」。" }],
        },
        {
          title: "対戦中のモンスターデータ", badge: "view",
          items: [
            { t: "text", id: "data-player", label: "自分", page: "battle", away: "対戦中のデータは バトルページで 見られます。" },
            { t: "text", id: "data-cpu", label: "相手(ボス)", page: "battle" },
            { t: "text", id: "data-practice", label: "1体目の相手", page: "battle" },
          ],
        },
      ],
    },
    {
      id: "settings", label: "設定",
      help: "「このページのみ」は ページを開き直すと 元にもどります。テーマを変えると ページを 再読み込みします(進行中の表示は 消えます)。",
      groups: [
        {
          title: "テーマ", badge: "setting", note: "撮影ページの 見た目。変えると ページを 再読み込みします。",
          items: [{ t: "slot", id: "gen-theme", page: "gen", away: "テーマは 撮影ページで 変えられます。" }],
        },
        {
          title: "卵の演出", badge: "setting",
          items: [
            { t: "check", id: "egg-press", label: "卵の押し心地を強める", note: "切ると 前の 押し心地(ボタン 6px・音は zap)", page: "gen", keep: "page" },
            { t: "check", id: "aura-on", label: "属性演出を使う", note: "切ると 前の 成功・MAX の演出(衝撃波・粒)", page: "gen", keep: "page" },
          ],
        },
      ],
    },
  ];

  // ID から 項目を引く(同じ項目を 2か所に置いても 1つ)
  const byId = new Map();
  categories.forEach((cat) => cat.groups.forEach((group) => group.items.forEach((item) => {
    if (item.id && !byId.has(item.id)) byId.set(item.id, item);
  })));

  root.catalog = {
    PAGES, KEEP, BADGES, TYPES, categories,
    find: (id) => byId.get(id) || null,
    category: (id) => categories.find((cat) => cat.id === id) || null,
  };
})();
