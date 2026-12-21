// モンじゃん! 大画面の開発者メニュー(撮影ページの分)・見本の表示・テストプレイ・通しの自動プレイ
//
// core.js のあとに読む。開発者メニューの パネルは 共通(common/dev-menu/ の catalog.js・navigation.js・services.js・shell.js。
// 2026年12月14日。design/dev-menu.md。バトル・一覧と 同じ カテゴリー・同じ順)。このファイルは 撮影ページの 状態と 操作を そこへ渡す(genHost)。
// ここの操作は API を使わない(見本のデータ:ゴリラ × はさみ)。有料の「名前生成テスト」・印刷・公開は services.js が 確かめてから 送る。
// 前の メニュー(タブ式)は archive/20261214_before_dev_menu/

const devMenu = window.monjanDev;   // catalog・nav・services・shell

// ---- 共通パネルに のせる、撮影ページだけの 入れ物(ID は これまでと同じ。core.js・下の関数が 書きこむ)----
const DEV_SLOTS = {
  // 合体の進み具合(動かすと 合体中になり、その進み具合で止まる。パネルは 開いたまま)
  "gen-progress": (box) => {
    box.innerHTML = `
      <p class="mdm-row"><span class="mdm-choice__label">進み具合</span>
        <input id="demo-progress" type="range" min="0" max="1" step="0.05" value="0.55" aria-label="合体の進み具合">
        <span id="demo-progress-value" class="mdm-state">0.55</span>
        <span class="mdm-keep">このページのみ</span>
      </p>
      <p class="mdm-note">動かすと 見本で 合体中になり、その進み具合で 止まります(「画面移動」の「合体中」も この値で開きます)。</p>`;
  },
  // 誕生音・合体中の BGM(えらぶと 1回 鳴らす。このブラウザに残る)
  "gen-sound": (box) => {
    box.innerHTML = `
      <p class="mdm-row"><span class="mdm-choice__label">誕生音</span><span id="birth-se-choices" class="mdm-choice__list"></span><span class="mdm-keep">このブラウザに保存</span></p>
      <p class="mdm-note">押すと 選んで 1回 鳴らします。次の誕生から 使います。</p>
      <p class="mdm-row"><span class="mdm-choice__label">合体BGM</span><span id="fusion-bgm-choices" class="mdm-choice__list"></span><span class="mdm-keep">このブラウザに保存</span></p>
      <p class="mdm-note">合体中に 流れます。選んだものは 次の合体から 使います。</p>`;
  },
  "gen-theme": (box) => {
    box.innerHTML = `
      <label class="mdm-select"><span class="mdm-choice__label">テーマ</span><select id="theme-select"></select><span class="mdm-keep">このページのみ(URL)</span></label>
      <p class="mdm-note">変えると ページを 再読み込みします(進行中の表示は 消えます)。</p>`;
  },
  // 直近の生成(いちばん最近の「がったい!」の記録。このページを開いてから)
  "gen-result": (box) => {
    box.innerHTML = `
      <p class="mdm-note">いちばん最近の「がったい!」の記録です(このページを開いてから)。生成のエラーも ここに出ます。</p>
      <p id="error-msg" class="mdm-error"></p>
      <h5>かかった時間</h5><ul id="timings" class="mdm-info"></ul>
      <h5>使った設定</h5><ul id="settings" class="mdm-info"></ul>
      <h5>API の使用量と料金(試算)</h5><ul id="usage" class="mdm-info"></ul>
      <p id="output-dir" class="mdm-state"></p>
      <details class="mdm-text"><summary>判定結果(JSON)</summary><pre id="result-json"></pre></details>
      <div id="notes-area" hidden><h5>チェックで直したところ</h5><ul id="notes" class="mdm-info"></ul></div>`;
  },
};

const SCENE_LABELS = { s1: "撮影待ち", s2: "写真が届いた", s3: "合体中", s4: "誕生" };

// 目録(catalog.js)の えらぶ項目の、値の ラベル(手動テストの札に 出す)
function devOptionLabel(id, value) {
  const item = devMenu.catalog.find(id);
  const option = item && item.options ? item.options.find((o) => String(o.value) === String(value)) : null;
  return option ? option.label : "";
}

// 撮影ページが 共通パネルへ 渡すもの(shell.js の先頭に 形の説明)
const genHost = {
  // 撮影ページの部品(core.js・boot.js)は パネルの中の 要素を 読みこみ時から 使うので、はじめに ぜんぶ 作る
  eager: true,
  page: "gen",
  location: () => "撮影 › " + (SCENE_LABELS[state.scene] || state.scene),
  status: () => ({
    data: cardOutput.cardId() !== "demo" ? "実データ" : state.scene === "s1" && !stage.classList.contains("has-photo") ? "撮影待ち(データなし)" : "見本を使用中",
    manual: manualPlay ? "手動テスト中" : "",
  }),
  // 本物の写真が 届いたあと(合体中・誕生後)は、ページを移ると その表示を 失う
  leaveRisk: () => (cardOutput.cardId() !== "demo" && state.scene !== "s1"
    ? (state.generating ? "進行中の合体の表示" : "この写真・モンスターの表示") + "(できた絵は outputs/ に 残ります)"
    : null),
  cardTarget: () => {
    const id = cardOutput.cardId();
    return {
      id,
      label: id === "demo" ? "見本(" + cardOutput.shownDemoName() + ")" : "いまのモンスター(" + (state.chosenName || "名前を決める前") + ")",
      viewUrl: cardOutput.cardUrl(id, "&embed=1"),
    };
  },
  slots: DEV_SLOTS,
  run(id, args) {
    if (id.startsWith("scene-")) return void showDemo(id.slice(6), { progress: Number(el("demo-progress").value) });
    if (id.startsWith("sfx:")) return void sound(id.slice(4));
    switch (id) {
      case "test-auto": playTestRun(); return;
      case "test-manual":
        startManualPlay({
          judge: Number(args["manual-judge"]) || 3, cand: args["manual-cand"] || "late",
          element: args["manual-element"] || demoElement(),
          draw: args["manual-draw"] || "20", mood: args["manual-mood"] || "",
        });
        return;
      case "test-reset": stopManualPlay(); restart(); return;
      case "fx-birth": playBirthDemo(); return;
      case "fx-partial": demoPartial(); return;
      case "fx-name": demoNameChosen(); return;
      case "fx-retake": showDemo("s3"); endWithMessage("もういちど とってね", "ひとが うつっているよ"); return;
      case "fx-aura-s": demoAura("s"); return;
      case "fx-aura-b": demoAura("b"); return;
      case "sfx-storm": toggleDemoStorm(); return;
      default: throw new Error("この操作は 撮影ページに ありません(" + id + ")");
    }
  },
  can(id) {
    if ((id === "fx-aura-s" || id === "fx-aura-b" || id === "aura-on") && !(window.themeFx && window.themeFx.auraPreview)) return "このテーマには 属性演出が ありません";
    if (id.startsWith("sfx") && !window.sfx) return "音を 読みこめていません(?sound=0)";
    return null;
  },
  get(id) {
    if (id === "egg-type") return demoEggType === null ? undefined : demoEggType;
    if (id === "egg-press") return window.monjanEggPress ? window.monjanEggPress() : false;
    if (id === "aura-on") return window.themeFx && window.themeFx.auraEnabled ? window.themeFx.auraEnabled() : false;
    return undefined;
  },
  set(id, value) {
    if (id === "egg-type") selectDemoEgg(value);
    else if (id === "egg-press") { if (window.monjanEggPress) window.monjanEggPress(Boolean(value)); }
    else if (id === "aura-on") { if (window.themeFx && window.themeFx.setAuraOn) window.themeFx.setAuraOn(Boolean(value)); }
  },
  autoplay: {
    start() {
      writeAutoplay({ on: true, loops: 0, slow: readAutoplay().slow });
      devMenu.shell.close();
      runAutoplayStep();
    },
    stop() {
      writeAutoplay({ on: false, loops: 0, slow: readAutoplay().slow });
      stopTestPlay();
    },
    setSlow(slow) { writeAutoplay({ ...readAutoplay(), slow }); },
  },
};
devMenu.shell.attach(genHost);

// localStorage・sessionStorage は、使えないとき(プライベートモードなど)に例外になるので、まとめて受け止める
function safely(fn, fallback) {
  try { return fn(); } catch (e) { return fallback; }
}

// テーマの切りかえ(開発者メニューから)
async function loadThemes() {
  try {
    const data = await fetchJson("/api/themes");
    const select = el("theme-select");
    addOptions(select, data.themes.map((t) => ({
      value: t.id, text: t.name + "(" + t.id + ")", selected: t.id === document.documentElement.dataset.theme,
    })));
    select.addEventListener("change", () => {
      const p = new URLSearchParams(location.search);
      p.set("theme", select.value);
      location.search = p.toString();
    });
  } catch (e) { /* 一覧が読めなくても、画面は動く */ }
}

// 確認用(boot.js の ?dev=1):開発者メニューを 開く・閉じる
function toggleDev(force) {
  if (typeof force === "boolean") { if (force) devMenu.shell.open(); else devMenu.shell.close(); }
  else devMenu.shell.toggle();
}

// 重さの計器(common/perf-meter.js)は いつも読んでおく(オンのまま ページを移ってきたら すぐ測りはじめる)
devMenu.services.ensurePerf(() => devMenu.shell.refresh());

function showDevError(message) {
  el("error-msg").textContent = message || "";
  // エラーは「計測・記録」の「直近の生成」にある。ほかを見ていても気づけるよう、左列に 赤い点を付ける
  devMenu.shell.setAlert("logs", Boolean(message));
}

function showDevResult(data) {
  showDevError("");
  el("result-json").textContent = JSON.stringify(data.monster || {}, null, 2);

  const allNotes = (data.validator_notes || []).concat(data.generator_notes || []);
  fillList(el("notes"), allNotes);
  el("notes-area").hidden = allNotes.length === 0;

  showUsage(data.usage);
  el("output-dir").textContent = data.output_dir ? "保存先: outputs/" + data.output_dir : "";

  const t = data.timings || {};
  fillList(el("timings"), [["判定", t.recognize], ["判定(物の名前・撮り直し)", t.check], ["名前・説明", t.describe],
                          ["画像生成", t.generate], ["合計", t.total]]
    .filter(([, sec]) => sec !== undefined && sec !== null)
    .map(([label, sec]) => label + ": " + Number(sec).toFixed(1) + " 秒"));

  const s = data.settings || {};
  const dp = (data.monster || {}).design_plan || {};
  const st = dp.staging || {};
  fillList(el("settings"), [["動物", s.animal], ["判定モデル", s.text_model],
   ["画像生成モデル", s.image_model], ["画質", s.image_quality],
   ["画像サイズ", s.image_size],
   ["画像プロンプト", s.image_prompt_style === "simple" ? "短い(simple)" : s.image_prompt_style ? "詳しい(detailed)" : ""],
   ["取り込む場所", s.image_prompt_style === "simple" ? dp.fusion_part_label : ""],
   ["ポーズ", s.image_prompt_style === "simple" ? [st.pose, st.view, st.expression].filter(Boolean).join(" / ") : ""],
   ["背景", s.image_prompt_style === "simple" && dp.background_place ? [st.scene, dp.background_place].filter(Boolean).join("の") : ""],
  ].filter(([, v]) => v).map(([label, v]) => label + ": " + v));
}

function showUsage(usage) {
  const lines = [];
  const add = (text) => lines.push(text);
  const line = (label, u) => {
    if (!u || u.total_tokens === undefined) return;
    // 円の目安はサーバーが計算したもの(換算は app/pricing.py の YEN_PER_USD)
    const cost = u.estimated_cost_usd;
    const yen = cost === null || cost === undefined ? "" :
                "  →  $" + cost.toFixed(4) + "(およそ " + Number(u.estimated_cost_yen).toFixed(1) + "円)";
    // 途中の絵の分(1枚 100 画像出力トークン)は、API の使用量に入っていないので、サーバーが試算に足している
    const partial = u.partial_images ? "(途中の絵 " + u.partial_images + "枚の +" + u.partial_image_output_tokens + " トークンを含む)" : "";
    add(label + ": " + u.total_tokens + " トークン(入力 " + (u.input_tokens || 0) + " / 出力 " + (u.output_tokens || 0) + ")" + yen + partial);
  };
  if (!usage) {
    fillList(el("usage"), lines);
    return;
  }
  line("判定", usage.recognize);
  line("判定(物の名前・撮り直し)", usage.check);
  line("名前・説明", usage.describe);
  line("画像生成", usage.generate);
  if (usage.total_cost_usd !== null && usage.total_cost_usd !== undefined) {
    add("この1回の合計: $" + usage.total_cost_usd.toFixed(4) + "(およそ " + usage.total_cost_yen.toFixed(1) + "円)");
  }
  if (usage.cumulative_cost_usd !== undefined) {
    add("これまでの累計: $" + usage.cumulative_cost_usd.toFixed(4) + "(およそ " + usage.cumulative_cost_yen.toFixed(1) + "円)");
  }
  if (usage.note) add(usage.note);
  fillList(el("usage"), lines);
}

// 確認用:?demo=1&scene=s3&photo=…&img=…&animal=…&name=… で、APIを使わずにその場面を表示する
// photo・img を付けないときは、見本の写真と絵(static/demo/)を使う
// 開発者メニューの「確認用(APIなし)」のボタンも、同じ関数を使う
const DEMO_PHOTO = "/static/demo/photo.jpg";
const DEMO_IMG = "/static/demo/monster.jpg";
const DEMO_OTHER_NAMES = ["ガブリザミ", "ゴリシザー"];
const DEMO_PARTIAL_COUNT = 2;   // 途中の絵の枚数(サーバーの IMAGE_PARTIAL_IMAGES の既定と同じ)

function demoName() { return params.get("name") || "ゴリザミ"; }

// 開発者メニューの「たまごのタイプ」で選んだタイプ(null = まだ選んでいない。"" = 無地)
let demoEggType = null;
// 見本で使う タイプ:メニューで選んだもの → URL の &element= → 見本の 風
function demoElement() {
  return demoEggType ?? (params.get("element") || demoSample().monster.element);
}

function demoSample() {
  return {
    monster: { monster_name: demoName(), element: "風", object_name: "はさみ",
               description: "はさみの つのを ふりかざし、なんでも きりひらく ちからもち。",
               special_move: "シザーカット・ゲイル" },   // 必殺技の名前(app/battle.py の DEMO_SPECIAL_MOVE と同じ)
    settings: { animal: state.animal },
    monster_url: params.get("img") || DEMO_IMG,
    // ほかの すがた(2026年12月7日):見本の絵から 作った候補2枚(demoLooks)。URL は prepareDemoLooks が入れる
    candidates: 2,
    candidate_urls: [],
  };
}

// 見本の「ほかの すがた」:見本の絵を 左右反転・色変えした2枚を その場で作る(API なし。1回だけ作って 使い回す)
let demoLookCache = null;
function demoLooks() {
  if (!demoLookCache) {
    demoLookCache = new Promise((resolve) => {
      const base = params.get("img") || DEMO_IMG;
      const img = new Image();
      img.onload = () => {
        const make = (draw) => {
          const c = document.createElement("canvas");
          c.width = img.naturalWidth;
          c.height = img.naturalHeight;
          draw(c.getContext("2d"), c);
          return c.toDataURL("image/jpeg", 0.85);
        };
        resolve([
          base,
          make((g, c) => { g.translate(c.width, 0); g.scale(-1, 1); g.drawImage(img, 0, 0); }),
          make((g) => { g.filter = "hue-rotate(150deg) saturate(1.2)"; g.drawImage(img, 0, 0); }),
        ]);
      };
      img.onerror = () => resolve([base, base, base]);
      img.src = base;
    });
  }
  return demoLookCache;
}

// 見本の結果に 候補の URL を入れて返す。ready に入れた番号の候補は もう描けたことにする(ほかは あとで setLook)
async function prepareDemoLooks(ready = [1, 2]) {
  const urls = await demoLooks();
  const sample = demoSample();
  sample.candidate_urls = urls;
  ready.forEach((i) => choiceScreen.setLook(i, urls[i], "ready"));
  return sample;
}

// 見本の 誕生のあと:この すがたで いい?(→ すがたえらび)→ なまええらび
async function demoAfterBirth(ready) {
  const run = fusionRun;
  const sample = await prepareDemoLooks(ready);
  if (run !== fusionRun) return;
  const looked = await choiceScreen.runLooks(sample);
  if (run !== fusionRun) return;
  await choiceScreen.runNaming(sample.monster, { afterLook: looked });
}

// 見本のデータで、その場面を表示する。progress は s3 の進み具合(0〜1)
// eggType:がったい中の卵のタイプ(省くと メニューで選んだもの → URL の &element=。どちらもなければ 無地)
function showDemo(scene, { progress = 0.55, eggType = demoEggType ?? params.get("element") ?? "" } = {}) {
  cancelRunning();
  stopManualPlay();
  state.chosenName = "";
  state.mood = "";   // 見本は 系統なし(手動テストプレイは このあと 選んだ系統を 入れ直す)
  state.animal = params.get("animal") || "ゴリラ";
  captureScreen.showPhoto(params.get("photo") || DEMO_PHOTO, {
    visible: scene !== "s1", fallback: "🦍",
  });
  birthScreen.clearImage();
  fusionScreen.clearPartial();
  renderScene(scene);
  if (scene === "s3") {
    fusionProgress.showProgressAt(progress);
    choiceScreen.setNameChoices([demoName(), ...DEMO_OTHER_NAMES]);
    // そのタイプの卵(開発者メニューの「たまごのタイプ」か &element=火。なければ 無地の卵)
    if (eggType) fusionScreen.setEggType(eggType);
    el("demo-progress").value = progress;
    el("demo-progress-value").textContent = Number(progress).toFixed(2);
  }
  if (scene === "s4") {
    // たんじょうは「この すがたで いい?」→ なまええらびから(名前は 誕生のあとに選ぶ。2026年11月27日。すがたは 2026年12月7日)
    choiceScreen.setNameChoices([demoName(), ...DEMO_OTHER_NAMES]);
    birthScreen.showDemoCard(demoSample());
    demoAfterBirth();
  }
}

// 誕生の演出を、がったいの終わり(進み具合 1)から誕生後(カードと名前が出た所)まで流す。
// 終わったら s4 のまま止まる(「はじめに もどす」か場面のボタンで戻る)
const BIRTH_DEMO_DELAY_MS = 300;   // がったい中の画面が描かれるのを待つだけの短い間
function playBirthDemo() {
  showDemo("s3", { progress: 1 });
  setTimeout(() => birthScreen.show(demoSample()).then(() => demoAfterBirth()), BIRTH_DEMO_DELAY_MS);
}

function runDemo() {
  if (params.get("play") === "birth") {
    playBirthDemo();
    return;
  }
  const scene = SCENES.includes(params.get("scene")) ? params.get("scene") : "s1";
  showDemo(scene, { progress: parseFloat(params.get("progress") || "0.55") });
}

// ----------------------------------------------------------------------
// テストプレイ:見本のデータで、「がったい!」から誕生後までを通しで流す(API は呼ばない)
// ----------------------------------------------------------------------
// サーバーから届くメッセージ(progress)を、本番と同じ順・同じくらいの間で、このページの中で作って渡す。
// 見せ方の処理(onProgress・birth など)は本番と同じものを使うので、本番の見た目をそのまま確かめられる。
// 時間は「がったい!」から 約25秒(すぐ要る判定 3秒 + 画像生成 20秒 + 誕生の演出)。
const TEST_PLAY_DRAW_SECONDS = 20;   // 画像生成にかかる時間(drawing の expected_seconds に入れる)
let testPlayTimers = [];
let testPlayRun = 0;   // 何回目のテストプレイか(止めたあとに、途中の続きが動かないように見分ける)

function stopTestPlay() {
  testPlayRun += 1;
  testPlayTimers.forEach(clearTimeout);
  testPlayTimers = [];
}

function afterSeconds(seconds, fn) {
  testPlayTimers.push(setTimeout(fn, seconds * 1000));
}

// 通しの テスト(2026年12月21日):周ごとの プレイヤーの型(battle/src/devTools.ts の plan と 同じ形。外の 試験の道具が 入れる)。
// k = 押す 間かくの 倍率・look = 「ほかの すがた」を 開く 割合・mash = 合体中の 連打の しかた・hit = 言われた色を 押す 割合
const AUTO_GEN_PROFILES = {
  fast: { k: 1, look: 0.25, mash: "full", hit: 0.95 },
  normal: { k: 1.3, look: 0.5, mash: "mixed", hit: 0.9 },
  struggle: { k: 2.2, look: 0.6, mash: "weak", hit: 0.7 },
};

// いまの周の 決めごと({ profile, photo })。plan が なければ null(これまでの 自動プレイ)
function autoRun() {
  return safely(() => {
    const value = JSON.parse(sessionStorage.getItem(AUTOPLAY_KEY) || "null");
    if (!value || value.on !== true || !Array.isArray(value.plan)) return null;
    const run = value.plan[Number(value.loops) || 0];
    if (!run || !AUTO_GEN_PROFILES[run.profile]) return null;
    return { profile: run.profile, photo: typeof run.photo === "string" && run.photo ? run.photo : null };
  }, null);
}

// 通しの テストの 記録(battle/src/devTools.ts の autoLog と 同じ 形。自動プレイ中だけ)
function autoLog(ev, data) {
  const a = readAutoplay();
  if (!a.on) return;
  safely(() => console.info("[monjan-auto]", JSON.stringify({ t: Date.now(), page: "gen", loop: a.loops, ev, ...(data || {}) })));
}

// onDone:誕生の演出が終わったら呼ぶ(通しの自動プレイで、そのあと「たたかう!」へ進むため)
function playTestRun(onDone) {
  // s2(しゃしん × どうぶつ)から始める
  showDemo("s2");
  const auto = autoRun();
  const prof = auto ? AUTO_GEN_PROFILES[auto.profile] : null;
  if (auto) autoLog("gen-start", { profile: auto.profile, photo: auto.photo });
  const photoId = "testplay";
  const names = [demoName(), ...DEMO_OTHER_NAMES];
  const img = params.get("img") || DEMO_IMG;
  const draw = TEST_PLAY_DRAW_SECONDS;
  const run = testPlayRun;

  // 1.5秒後に「がったい!」を押したことにする
  // (press("center") は 本物の画像生成(有料の API)を呼ぶので、見た目だけ光らせて beginFusion を直接呼ぶ)
  afterSeconds(1.5, async () => {
    flashButton("center");
    await beginFusion();
    if (run !== testPlayRun) return;   // 場面の切りかえ中に止められた
    // 合体中(s3)の連打:子供が ボタンを たたいたのと同じ道(press → tapPower)を通る
    scheduleTestMash(draw, prof);
    // すぐ要る判定(3秒)→ 画像生成を始める
    afterSeconds(3, () => onProgress({ stage: "drawing", expected_seconds: draw, photo_id: photoId }));
    // 名前・説明は、画像生成と同時に作られて先に届く
    // タイプも いっしょに届く(卵が そのタイプの卵に変わる。開発者メニューの「たまごのタイプ」か &element=火 で ほかのタイプも見られる)
    const element = demoElement();
    afterSeconds(3 + 5, () => onProgress({ stage: "names", name_choices: names, monster_name: names[0], photo_id: photoId, element }));
    // 途中の絵(うずの中心に透けて見える)
    afterSeconds(3 + draw * 0.4, () => onProgress({ stage: "partial", image_url: img, index: 1, total: 2, photo_id: photoId }));
    afterSeconds(3 + draw * 0.75, () => onProgress({ stage: "partial", image_url: img, index: 2, total: 2, photo_id: photoId }));
    // できあがり → 誕生 → この すがたで いい?(→ すがたえらび)→ なまええらび
    afterSeconds(3 + draw, async () => {
      onProgress({ stage: "done", photo_id: photoId, image_url: img });
      // 絵の候補:1枚目は 1枚目と同時に届き、2枚目は あとから届く(すがたえらびで「かいているよ…」の枠も通す)
      const sample = await prepareDemoLooks([1]);
      if (run !== testPlayRun) return;
      birthScreen.show(sample).then(async () => {
        if (run !== testPlayRun) return;
        // 守りの時間(出るまで + 出てから)が明けてから押す。押さないと 誕生のあとで止まり、通しの自動プレイが進まない。
        // はじめの1回は 前に押してから NAME_QUIET_MS あける(連打の守り。そのあとは すぐ押せるが、見えるよう あいだを あける)
        // ゆっくり(通しの自動プレイの ✓)は 押す間かくを のばす
        const k = prof ? prof.k : (readAutoplay().slow ? 2 : 1);
        const { NAME_OPEN_DELAY_MS, NAME_ENTRY_MS, LOOK_DONE_MS } = choiceScreen.timing;
        const askOpen = (NAME_OPEN_DELAY_MS + NAME_ENTRY_MS) / 1000 + 0.6 * k;
        afterSeconds(askOpen + 0.5, () => choiceScreen.setLook(2, sample.candidate_urls[2], "ready"));
        let nameOpen;
        const openLooks = Math.random() < (prof ? prof.look : 0.5);
        if (auto) autoLog("look", { open: openLooks });
        if (openLooks) {
          // ▶ で「ほかの すがたを みる」→ ● で すがたえらび → ▶ を 0〜2回(1枚目のまま・候補1・候補2)→ ● ●
          afterSeconds(askOpen, () => press("right"));
          afterSeconds(askOpen + 0.9 * k, () => press("center"));
          const rights = Math.floor(Math.random() * 3);
          for (let i = 0; i < rights; i += 1) afterSeconds(askOpen + (1.7 + i * 0.4) * k, () => press("right"));
          afterSeconds(askOpen + 3.0 * k, () => press("center"));
          afterSeconds(askOpen + 4.0 * k, () => press("center"));
          nameOpen = askOpen + 4.0 * k + (LOOK_DONE_MS + NAME_ENTRY_MS) / 1000 + 0.6 * k;
        } else {
          // カーソルは はじめから「これにする」:● 1回で 決まる
          afterSeconds(askOpen, () => press("center"));
          nameOpen = askOpen + NAME_ENTRY_MS / 1000 + 0.8 * k;
        }
        // なまえ:子供が ▶ で2つ目の候補へ動かし、● ● で けってい したことにする(本物の操作の道 press を通る)
        afterSeconds(nameOpen, () => press("right"));
        afterSeconds(nameOpen + 1.0 * k, () => press("center"));
        afterSeconds(nameOpen + 2.0 * k, () => press("center"));
        // 通しの テスト:決めた 押し方で 進まなかったら(連打の守りで はじかれた など)、子供と 同じく ● を 押し直す。
        // 押し直した 回数を 記録する(多ければ 守りが きつすぎる 目安)
        let settled = false;
        if (auto) {
          const watch = (tries) => {
            if (settled || run !== testPlayRun || tries > 12) return;
            const stage = el("stage");
            const step = stage && (stage.classList.contains("asking") ? "ask" : stage.classList.contains("looking") ? "look"
              : stage.classList.contains("naming") && !stage.classList.contains("named") ? "name" : null);
            if (step) {
              autoLog("retry-press", { step, nameStep: stage.dataset.nameStep || "" });
              press("center");
            }
            afterSeconds(2.5 * k, () => watch(tries + 1));
          };
          afterSeconds(nameOpen + 4.0 * k, () => watch(1));
        }
        const looked = await choiceScreen.runLooks(sample);
        if (run !== testPlayRun) return;
        await choiceScreen.runNaming(sample.monster, { afterLook: looked });
        settled = true;
        if (auto) autoLog("named", { name: state.chosenName || "" });
        if (run === testPlayRun && onDone) onDone();
      });
    });
  });
}

// ----------------------------------------------------------------------
// 手動テストプレイ(2026年12月7日。依頼者の希望:自動で動く テストプレイとは別に、誕生までの手順を 自分のボタンで試したい)。
// 見本の写真で s2 から始め、「がったい!」(core.js の startFusion)を manualPlayHooks で ここへ差しかえる。
// サーバーからの知らせ(drawing・names・partial・done・candidate)は テストプレイと同じ順で 見本が作るが、ボタンは 押さない。
// 判定の時間・候補の届き方は メニューで選ぶ(本番で 遅かった回・候補が間に合わない回を 再現する)
// ----------------------------------------------------------------------
let manualPlay = null;   // { judge, draw, element, mood, cand }
const MANUAL_LATE_CANDIDATE_S = 8;

function startManualPlay(settings) {
  showDemo("s2");   // cancelRunning(テストプレイも止まる)。showDemo は 手動を終えるので、そのあとで入れ直す
  manualPlay = settings || {
    judge: Number(devMenu.shell.value("manual-judge")) || 3,
    cand: devMenu.shell.value("manual-cand") || "late",
    element: devMenu.shell.value("manual-element") || demoElement(),
    draw: devMenu.shell.value("manual-draw") || "20",
    mood: devMenu.shell.value("manual-mood") || "",
  };
  // 系統(2026年12月14日。②B):本番の 写真の知らせ(photo_received の mood)の代わり。「もう一回」「とりなおす」でも 同じ系統
  state.mood = manualPlay.mood || "";
  captureScreen.showAnimalName(state.mood ? devOptionLabel("manual-mood", state.mood) : "");
  manualPlayHooks = {
    capture: () => { startManualPlay(manualPlay); return true; },   // s1「スマホで とる」・s2「とりなおす」
    fusion: () => { runManualFusion(); return true; },              // s2「がったい!」
  };
  renderManualBadge();
}

function stopManualPlay() {
  if (manualPlay) state.mood = "";   // 手動を 終えたら 系統を 解く(次の 見本・本番に 残さない)
  manualPlay = null;
  manualPlayHooks = null;
  renderManualBadge();
}

function renderManualBadge() {
  let badge = el("dev-manual-badge");
  if (!manualPlay) { if (badge) badge.remove(); return; }
  if (!badge) {
    document.body.insertAdjacentHTML("beforeend", '<p id="dev-manual-badge" class="dev-autoplay-badge dev-manual-badge"></p>');
    badge = el("dev-manual-badge");
  }
  const draw = manualPlay.draw === "stall" ? "絵 95%で止まる" : "絵 " + (manualPlay.draw || 20) + "秒";
  badge.textContent = "合体テスト(手動・API なし)判定 " + manualPlay.judge + "秒・" + draw + "・属性 " + (manualPlay.element || "無地") + "・系統 " + (devOptionLabel("manual-mood", manualPlay.mood || "") || "未指定") + "・" + devOptionLabel("manual-cand", manualPlay.cand);
}

async function runManualFusion() {
  if (state.generating || !manualPlay) return;
  const { judge, cand, element } = manualPlay;
  // 絵の時間(2026年12月13日。たまごの色あそびを 長い待ちで 試す):draw = できあがりまで、expected = サーバーが伝える 見込み。
  // 95%で止まる は 見込みを 短く伝え、できあがりを 遅らせる。通常のテストプレイ・自動プレイは TEST_PLAY_DRAW_SECONDS のまま
  const stall = manualPlay.draw === "stall";
  const draw = stall ? 30 : Number(manualPlay.draw) || TEST_PLAY_DRAW_SECONDS;
  const expected = stall ? 10 : draw;
  const img = params.get("img") || DEMO_IMG;
  const photoId = "manual";
  const names = [demoName(), ...DEMO_OTHER_NAMES];
  stopTestPlay();
  const run = testPlayRun;
  await beginFusion();
  if (run !== testPlayRun) return;
  // 判定 → 絵を描き始める(タイプも ここで届く)→ 名前・説明 → 途中の絵 → できあがり(本番の pipeline と同じ順)
  afterSeconds(judge, () => onProgress({ stage: "drawing", expected_seconds: expected, photo_id: photoId, element }));
  afterSeconds(judge + 5, () => onProgress({ stage: "names", name_choices: names, monster_name: names[0], photo_id: photoId, element }));
  afterSeconds(judge + draw * 0.4, () => onProgress({ stage: "partial", image_url: img, index: 1, total: 2, photo_id: photoId }));
  afterSeconds(judge + draw * 0.75, () => onProgress({ stage: "partial", image_url: img, index: 2, total: 2, photo_id: photoId }));
  afterSeconds(judge + draw, async () => {
    onProgress({ stage: "done", photo_id: photoId, image_url: img });
    const sample = await prepareDemoLooks(cand === "now" ? [1, 2] : cand === "late" || cand === "never" ? [1] : []);
    if (run !== testPlayRun) return;
    sample.monster.element = element;
    if (cand === "off") { sample.candidates = 0; sample.candidate_urls = []; }
    if (cand === "fail") { choiceScreen.setLook(1, "", "failed"); choiceScreen.setLook(2, "", "failed"); }
    await birthScreen.show(sample);
    if (run !== testPlayRun) return;
    if (cand === "late") afterSeconds(MANUAL_LATE_CANDIDATE_S, () => choiceScreen.setLook(2, sample.candidate_urls[2], "ready"));
    const looked = await choiceScreen.runLooks(sample);
    if (run !== testPlayRun) return;
    await choiceScreen.runNaming(sample.monster, { afterLook: looked });
  });
}


// テストプレイの 合体中の連打(2026年11月30日。通しの自動プレイで パワー・魔法陣・区切りの演出を通すため)。
// 半分の回は 満タンまで たたきつづけ、のこりは 何回かに分けて たたいて 手を止める(減っていくところも通る)。
// 誕生の 3秒前には 止める(なまええらびの「連打の守り」に かからないように)
const TEST_MASH_START_S = 1;
const TEST_MASH_STOP_BEFORE_S = 3;
function scheduleTestMash(drawSeconds, prof) {
  const end = 3 + drawSeconds - TEST_MASH_STOP_BEFORE_S;
  const buttons = ["left", "center", "right"];
  const hit = prof ? prof.hit : 0.9;
  // 色連打(fusion.js の EGG_MASH):色が 出ていれば 9割は その色(のこりは まちがい・首かしげの 道)。出ていなければ でたらめ
  // (通しの テストの 型:速い子は 95%・苦手な子は 70%)
  const tapAt = (t) => afterSeconds(t, () => {
    if (state.scene !== "s3") return;
    const asked = fusionScreen.mashTarget && Math.random() < hit ? fusionScreen.mashTarget : null;
    press(asked || buttons[Math.floor(Math.random() * buttons.length)]);
  });
  // 通しの テストの 型:速い子は いつも 満タンまで・苦手な子は ゆっくり 少しずつ(1秒に 3〜6回・長く 休む)
  if (prof && prof.mash === "weak") {
    let t = TEST_MASH_START_S + 1;
    while (t < end) {
      const burstEnd = Math.min(end, t + 1.5 + Math.random() * 2);
      const rate = 3 + Math.random() * 3;
      for (; t < burstEnd; t += 1 / rate) tapAt(t);
      t += 2 + Math.random() * 3;
    }
    return;
  }
  if ((prof && prof.mash === "full") || (!prof && Math.random() < 0.5) || (prof && prof.mash === "mixed" && Math.random() < 0.5)) {
    // 満タンまで:1秒に 約12回(色連打は 5色の合計56回で MAX)
    for (let t = TEST_MASH_START_S; t < end; t += 1 / 12) tapAt(t);
    return;
  }
  // 何回かに分けて:2〜4秒 たたいて 1.5〜3秒 休む
  let t = TEST_MASH_START_S;
  while (t < end) {
    const burstEnd = Math.min(end, t + 2 + Math.random() * 2);
    const rate = 6 + Math.random() * 6;
    for (; t < burstEnd; t += 1 / rate) tapAt(t);
    t += 1.5 + Math.random() * 1.5;
  }
}

// 進み具合(共通パネルの「合体演出」。動かすと 合体中になり、その進み具合で止まる)
el("demo-progress").addEventListener("input", () => {
  const value = Number(el("demo-progress").value);
  el("demo-progress-value").textContent = value.toFixed(2);
  if (state.scene !== "s3") showDemo("s3", { progress: value });
  else fusionProgress.showProgressAt(value);
});
function demoNameChosen() {
  // 名前の候補を順番に「選ばれた」ことにする(下のボタンで選んだときと同じ動き。決めたあとでも選び直せる)
  const names = state.nameChoices.length ? state.nameChoices : [demoName(), ...DEMO_OTHER_NAMES];
  const current = state.chosenName || names[0];   // まだ選ばれていなければ、いまの名前(先頭)の次から
  const next = names[(names.indexOf(current) + 1) % names.length];
  choiceScreen.onNameChosen({ name: next });
}
function demoPartial() {
  // 途中の絵を、見本の絵で 1枚目 → 2枚目 → 1枚目… と進める(#partial-img のあるテーマだけ見える)
  if (state.scene !== "s3") showDemo("s3", { progress: 0.6 });
  if (!el("partial-img")) { toast("このテーマには 途中の絵が ないよ"); return; }
  const next = (Number(stage.dataset.partial || 0) % DEMO_PARTIAL_COUNT) + 1;
  fusionScreen.showPartial(params.get("img") || DEMO_IMG, next);
}
// たまごのタイプ(2026年11月27日):がったい中にして、卵を そのタイプに変身させる。
// 卵が まだ出ていなければ がったい中(0.6)を出し、卵が出終わってから(約2秒)変身させる(出ている途中だと 絵が変わるだけで 変身が見えない)
const EGG_APPEAR_WAIT_MS = 2200;
let demoEggTimer = null;
function selectDemoEgg(type) {
  demoEggType = type;
  clearTimeout(demoEggTimer);
  const eggShown = state.scene === "s3" && Number(stage.dataset.level || 0) >= 2;
  if (eggShown) { fusionScreen.setEggType(demoEggType); return; }
  showDemo("s3", { progress: 0.6, eggType: "" });   // 無地で出してから
  demoEggTimer = setTimeout(() => fusionScreen.setEggType(demoEggType), EGG_APPEAR_WAIT_MS);
}
// ③ 属性の力の 見くらべ(2026年12月14日。design/fusion-wait-03.md):卵が 出ていなければ 出してから(約3.6秒あと)
function demoAura(kind) {
  const fx = window.themeFx;
  if (!fx || !fx.auraPreview) return;
  const mood = devMenu.shell.value("manual-mood") || "";
  clearTimeout(demoEggTimer);
  const eggShown = state.scene === "s3" && Number(stage.dataset.level || 0) >= 2;
  if (eggShown && fx.auraPreview(kind, mood)) return;
  if (!eggShown) showDemo("s3", { progress: 0.6 });
  demoEggTimer = setTimeout(() => fx.auraPreview(kind, mood), eggShown ? 600 : 3600);
}
// 嵐の雨と風の音:押すたびに 流す(いちばん強い大きさ)・止める
let demoStormOn = false;
function toggleDemoStorm() {
  if (!window.sfx || !window.sfx.storm) return;
  demoStormOn = !demoStormOn;
  window.sfx.storm(demoStormOn ? 1 : 0);
}

// がったい中の BGM を選ぶ(1〜3・なし)。選んでいるものを太字にする
function renderFusionBgmChoices() {
  const box = el("fusion-bgm-choices");
  if (!window.sfx || !window.sfx.fusionBgmNumbers) return;
  box.replaceChildren();
  const current = window.sfx.getFusionBgm();
  [...window.sfx.fusionBgmNumbers, 0].forEach((number) => {
    const btn = document.createElement("button");
    btn.textContent = number ? "曲" + number : "なし";
    btn.title = number ? "sounds/fusion" + number + ".mp3" : "がったい中も いつもの BGM";
    btn.setAttribute("aria-pressed", String(number === current));
    btn.addEventListener("click", () => {
      window.sfx.setFusionBgm(number);
      renderFusionBgmChoices();
    });
    box.appendChild(btn);
  });
}
renderFusionBgmChoices();

// 誕生の音を選ぶ(いまの音・案1〜3。tools/make_birth_sounds.py)。選んでいるものを太字にする
function renderBirthSeChoices() {
  const box = el("birth-se-choices");
  if (!window.sfx || !window.sfx.birthSes) return;
  box.replaceChildren();
  const current = window.sfx.getBirthSe();
  window.sfx.birthSes.forEach(({ number, label, src }) => {
    const btn = document.createElement("button");
    btn.textContent = label;
    btn.title = src;
    btn.setAttribute("aria-pressed", String(number === current));
    btn.addEventListener("click", () => {
      window.sfx.setBirthSe(number);
      renderBirthSeChoices();
    });
    box.appendChild(btn);
  });
}
renderBirthSeChoices();

// 通しの自動プレイ。/ と /battle/ で sessionStorage を共有して受け渡す(battle/src/devTools.ts と同じ形)
const AUTOPLAY_KEY = "monjan-autoplay";
const AUTOPLAY_BATTLE_DELAY_MS = 3000;   // 誕生のあと、「たたかう!」を押すまで

function readAutoplay() {
  return safely(() => {
    const value = JSON.parse(sessionStorage.getItem(AUTOPLAY_KEY) || "null");
    const slow = !!(value && value.slow === true);   // ゆっくり(止めても 覚えておく。battle/src/devTools.ts と同じ)
    return value && value.on === true ? { on: true, loops: Number(value.loops) || 0, slow } : { on: false, loops: 0, slow };
  }, { on: false, loops: 0, slow: false });
}

function writeAutoplay(autoplay) {
  // 保存できなくても、このページの中では動く
  safely(() => {
    if (autoplay.on || autoplay.slow) sessionStorage.setItem(AUTOPLAY_KEY, JSON.stringify(autoplay));
    else sessionStorage.removeItem(AUTOPLAY_KEY);
  });
  showAutoplay();
}

function showAutoplay() {
  const a = readAutoplay();
  let badge = el("dev-autoplay-badge");
  if (a.on && !badge) {
    document.body.insertAdjacentHTML("beforeend", '<p id="dev-autoplay-badge" class="dev-autoplay-badge"></p>');
    badge = el("dev-autoplay-badge");
  }
  if (badge) {
    badge.hidden = !a.on;
    badge.textContent = "自動プレイ中 " + a.loops + "周(D でメニュー → 停止)";
  }
  devMenu.shell.refresh();
}

// テストプレイを流し// テストプレイを流し、誕生が終わったら少し待って「たたかう!」へ(止められていたら進まない)
function runAutoplayStep() {
  playTestRun(() => setTimeout(function next() {
    if (!readAutoplay().on) return;
    // 開発者メニューを 開いているあいだは ページを移らない(閉じたら 進む)
    if (devMenu.shell.isOpen()) { setTimeout(next, 500); return; }
    // 通しの テスト(plan):この周の モンスター(outputs/ の フォルダ)で 戦う。見本の 名前・絵の代わり(刷らない・公開しない)
    const auto = autoRun();
    if (auto && auto.photo) {
      const url = "/battle/?photo=" + encodeURIComponent(auto.photo);
      autoLog("go-battle", { url });
      if (window.monjanCurtain) window.monjanCurtain.leave(url);
      else location.href = url;
      return;
    }
    autoLog("go-battle", { url: "demo" });
    resultScreen.goBattle();
  }, AUTOPLAY_BATTLE_DELAY_MS));
}

// ほかのページの 開発者メニューから 引き継いだ 見本の表示・演出を 1回だけ 実行する(boot.js が 見本の準備のあとに呼ぶ)。
// 実行したら true(ページの 自動開始と 同時に 走らせない)
function runDevHandoff() {
  return devMenu.shell.receive();
}
