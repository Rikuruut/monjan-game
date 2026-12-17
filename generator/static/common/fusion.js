// 合体中(s3)のボタン、卵の進化、限界突破と誕生前のラストスパート。
// 生成完了の通知と結果のどちらが先でも、同じ finishPower の完了を待つ。
function createFusionScreen({ state, stage, params, progress, sound, renderControls, flashButton, ELEMENT_STYLES }) {
  function headline() {
    if (!state.generating) return "なにが うまれるかな...?";
    if (limitBreak.active) {
      if (limitBreak.level === 5) return "ちょうかくせい！ さらに れんだ！";
      return limitBreak.level ? "げんかい とっぱ！ Lv." + limitBreak.level : "まだまだ パワーが たまるぞ！";
    }
    if (stage.classList.contains("egg-waiting")) return "ひかりを ためているよ…";
    if (eggCall.phase === "rush") return "あとすこし！ どのいろでも れんだ！";
    // 色連打の あいだ(下の EGG_MASH):色が 出ている・色の あいだは「おなじ いろを れんだ!」、卵を 待つ・変身の あいだは 問いだけ
    if (mashActive()) return eggCallShowing() ? "おなじ いろを れんだ!" : "なにが うまれるかな...?";
    // たまごの色あそびの あいだ(下の「たまごの色あそび」)。最初の成功までだけ 問いを出し、あとは 吹き出しと「おして!」だけ。
    // 空でも 見出しの高さは保つ( )
    if (eggCallShowing()) return eggCall.phase === "ask" && !eggCall.solved ? "おなじ いろを おして!" : " ";
    if (state.power >= POWER_MAX) return "なにが うまれるかな...?";   // 満タンのあとは「パワーを ためよう」を おわる
    return "ボタンを れんだ! パワーを ためよう";
  }

  // がったい中の「雷パワーを ためる」連打(2026年11月16日。待ち時間に 退屈しないように。依頼者が選んだ)。
  // がったい中の3つのボタンは ずっと「⚡ れんだ!」(名前えらびは 誕生のあと)。押すたびに パワー +1。
  // たまり具合は #stage の --power(0〜1)・data-power-step(0〜3)・data-power-full、#power-percent(あれば「45%」)、
  // 押すたびに powertap イベント(テーマが見せ方を決める)。
  // できる絵・名前・バトルの数値は 変えない(テーマの誕生の演出が強くなるだけ)
  // 2026年11月16日の調整:30回では 4〜6秒で満タンになり 速すぎたので 100回にし、手を止めると 少しずつ減るようにした
  // (1秒に6回の連打で 約17秒。満タンになったら 減らさない)
  const POWER_MAX = 100;
  const POWER_DECAY_DELAY_MS = 600;   // 最後に押してから この時間たつと 減りはじめる
  const POWER_DECAY_PER_SEC = 4;
  const POWER_DECAY_TICK_MS = 100;
  let lastPowerTap = 0;
  let powerDecayTimer = null;

  function powerButtons() {
    // 色あそびの あいだは 対象だけ「おして!」・ほかは 字なし(押したら ボタンの面だけ 反応する。press が 分ける)。
    // 満タンのあとは ふつうの しるし(◀ ● ▶)。押せば これまでの 連打の反応。
    // ⑤:面に 同じ記号が あるので 満タンのあとの 字は 空(次の 呼びかけで「おして!」は もどる)
    // 色連打(下の EGG_MASH):対象だけ「れんだ!」。色が 出ていない あいだ(卵を 待つ・変身・色の あいだ)は 字なし(⑤)か しるし
    const full = state.power >= POWER_MAX;
    const MARKS = { left: "◀", center: "●", right: "▶" };
    const label = (pos) => {
      if (limitBreak.active || eggCall.phase === "rush") return "れんだ!";
      if (eggCallShowing()) {
        const asked = (eggCall.phase === "ask" || eggCall.phase === "mash") && eggCall.target === pos;
        return asked ? (eggCall.phase === "mash" ? "れんだ!" : "おして!") : "";
      }
      if (full || mashActive()) return pad5Active() ? "" : MARKS[pos];
      return "⚡ れんだ!";
    };
    // 色連打の あいだの 色の外の 押下(卵を 待つ・変身の あいだ):反応だけ(パワーは 増えない)
    const tap = (pos) => ({
      label: label(pos), quiet: true,
      action: () => {
        if (eggCall.phase === "rush") rushHit(pos);
        else if (limitBreak.active || limitBreak.pending) limitHit(pos);
        else tapPower(pos, mashActive() ? 0 : undefined);
      },
    });
    return { left: tap("left"), center: tap("center"), right: tap("right") };
  }

  // ※ 軽くするため(2026年11月16日):--power は ゲージ(#power-meter)に書く。#stage に書くと 連打のたび・減るたびに
  //   舞台ぜんたいのスタイルを計算し直して重かった。#stage の data-power-step・data-power-full と「45%」は 変わったときだけ書く
  let shownPower = { ratio: null, step: null, full: null, percent: null };
  let earnedCount = 0;
  function showPower() {
    const ratio = state.power / POWER_MAX;
    if (ratio !== shownPower.ratio) {
      const meter = el("power-meter") || stage;
      meter.classList.toggle("has-charge", ratio > 0);
      meter.style.setProperty("--power", ratio);
      const count = Math.floor(ratio * EGG_MASH.TAPS.length);
      if (count !== earnedCount) {
        meter.classList.toggle("banking", count > earnedCount);
        meter.style.setProperty("--banked", (100 * count / EGG_MASH.TAPS.length) + "%");
        // 画面のふちの影は区画が埋まったときだけ進める。
        stage.dataset.powerSections = count;
        earnedCount = count;
      }
      shownPower.ratio = ratio;
    }
    // 段:0 〜1/3 / 1 〜2/3 / 2 〜満タン前 / 3 満タン(テーマが ゲージの色・目盛りを変える)
    const step = ratio >= 1 ? 3 : ratio >= 2 / 3 ? 2 : ratio >= 1 / 3 ? 1 : 0;
    if (step !== shownPower.step) { stage.dataset.powerStep = step; shownPower.step = step; }
    const full = ratio >= 1;
    if (full !== shownPower.full) {
      if (full) stage.dataset.powerFull = "";
      else delete stage.dataset.powerFull;
      shownPower.full = full;
    }
    const percent = Math.floor(ratio * 100);
    const percentEl = el("power-percent");
    if (percentEl && percent !== shownPower.percent) { percentEl.textContent = percent + "%"; shownPower.percent = percent; }
  }

  // add:増やす量(省くと これまでの +1。色連打は 1色 = ゲージの20%・色の外は 0)。
  // onlyMax:区切りの ひとことは MAX だけ(色連打。1色ごとに卵が進化する)
  function tapPower(pos, add, onlyMax = eggCall.mashOn) {
    lastPowerTap = Date.now();
    const previousPower = state.power;
    const wasFull = state.power >= POWER_MAX;
    state.power = Math.min(POWER_MAX, add === undefined ? Math.floor(state.power) + 1 : state.power + add);
    if (POWER_MAX - state.power < 1e-6) state.power = POWER_MAX;   // 2.5 ずつの 足し算の はしたを 満タンに
    state.powerPeak = Math.max(state.powerPeak, state.power);
    showPower();
    // 満タンになった瞬間:見出しと ボタンを 満タンのあとの形にする(1回だけ)
    if (!wasFull && state.power >= POWER_MAX && state.scene === "s3") renderControls();
    // ビリッ:たまるほど 高く。④B は 短い打音 tap(読めていなければ これまでの zap。遅れて まとめて 鳴らさない)
    if (pos) sound(eggPressOn && window.sfx && window.sfx.ready && window.sfx.ready("tap") ? "tap" : "zap",
      { rate: 0.85 + 0.5 * (state.power / POWER_MAX) });
    // 演出のための間だけを共有。入力や満タン判定は待たせない。
    const gained = state.power > previousPower;
    const releaseMs = gained && state.power === POWER_MAX && pos && !matchMedia("(prefers-reduced-motion: reduce)").matches ? 100 : 0;
    // 各色の最後は通常の上音を休み、区切り専用のSEを鳴らす。MAXは翼が開く瞬間に合わせる。
    const full = state.power === POWER_MAX;
    const colorClear = eggCall.mashOn && eggCall.mashCount === EGG_MASH.TAPS[eggCall.mashDone];
    const jingle = gained && (full || colorClear) &&
      window.sfx?.mashClear?.(full ? "max" : eggCall.mashDone + 1, releaseMs);
    if (pos && gained && !jingle && eggPressOn) window.sfx?.chargeHit?.(state.power / POWER_MAX, releaseMs);
    if (gained && colorClear && !full && !jingle) sound("press", { rate: 1 + .08 * (eggCall.mashDone + 1) });
    // peak:この回で いちばん たまった値(テーマは 区切りを こえた「はじめての1回」だけ ほめる)
    stage.dispatchEvent(new CustomEvent("powertap", { detail: { power: state.power, peak: state.powerPeak, max: POWER_MAX, pos, gained, releaseMs, onlyMax: !!onlyMax } }));
    if (!eggCall.mashOn) startPowerDecay();   // 色連打は 減らさない(がんばった分を 消さない)
  }

  // 手を止めると 少しずつ減る(満タンは減らない)。0 になったら タイマーを止める
  function startPowerDecay() {
    if (powerDecayTimer) return;
    powerDecayTimer = setInterval(() => {
      if (state.scene !== "s3" || !state.generating || state.power <= 0) { stopPowerDecay(); return; }
      if (state.power >= POWER_MAX || Date.now() - lastPowerTap < POWER_DECAY_DELAY_MS) return;
      if (eggCallShowing()) return;   // 色あそびの 予告から 自由連打に もどるまでは 減らさない
      state.power = Math.max(0, state.power - POWER_DECAY_PER_SEC * POWER_DECAY_TICK_MS / 1000);
      showPower();
    }, POWER_DECAY_TICK_MS);
  }

  function stopPowerDecay() {
    clearInterval(powerDecayTimer);
    powerDecayTimer = null;
  }

  function resetPower() {
    resetLimit();
    window.sfx?.stopCharge?.();
    state.power = 0;
    state.powerPeak = 0;
    lastPowerTap = 0;
    stopPowerDecay();
    showPower();
  }

  // ----------------------------------------------------------------------
  // たまごの色あそび(2026年12月13日。design/fusion-wait-01.md の ①。文化祭で 生成が長い回に 満タンのあと 退屈する子がいたため)
  // たまごが 1色を おねがいする(たまごの上の 吹き出しに 色の丸 + ◀ ● ▶)→ 子供が 同じ色のボタン → たまごが すぐ 跳ねて よろこぶ。
  //   free(自由連打)→ notice(予告。卵が 小さく2回 はずむ。色は まだ出さない)→ ask(返事待ち。吹き出しと 対象のボタンを 同じ瞬間に)
  //   → joy(正解。すぐ よろこぶ)/ skip(時間切れ。合図だけ 静かに消す。失敗の表示・音・減点なし)→ free
  // ・予約は 取り消せる setTimeout 1本だけ(毎フレームの監視は しない。遅れた回を まとめて出さない)
  // ・呼びかけ専用の押下は 連打(tapPower)に 数えない。予告から free に もどるまで パワーは 減らない。加点も ペナルティも なし
  // ・完了の知らせ・誕生・撮り直し・エラー・リセット・場面の移動で すぐ止める(stopEggCall。見出しは 書かない = 次の画面を 上書きしない)
  // ・タイプの変身が 始まったら 中断して free(問題は 再開しない)。次は 変身が おわって 2秒以上あと
  // ・見た目は テーマ(window.themeFx の callNotice・callJoy・callTilt・callEnd・callCancel・callBlockMs)。なければ 吹き出しと ボタンだけ。
  //   テーマに 吹き出し(#egg-call)が なければ 何もしない(これまでどおり)
  // ・?eggcall=0 で 止める(負荷の比較・切り分け用)
  // ② たまごの性格と もう一度の呼びかけ(2026年12月14日。design/fusion-wait-02.md。足した表示は なし):
  // ・②A しぐさ:自由連打で 手を止めて 見ている子に、卵が 無音の 小さな動き(takeEggGesture が 時間の条件を見て、テーマの 跳ねるループが 1回分を 置きかえる)
  // ・②B 性格:スマホで選んだ 系統(state.mood。cool / cute / scary)で しぐさと 最後の よろこび方が 変わる(属性・数値・生成には 関係しない)
  // ・②C 2色:1色に 答えられたら 次の回は 1色ずつ 続けて 2回(hop = 1色目の 小ジャンプ。着地で 2色目)。時間切れで 1色に もどる
  // ・?eggpart2=0 で ② を ぜんぶ、?eggchain=0 で ②C だけ 切る(①と 比べる 開発用)。?eggcall=0 は ①② とも 止める
  // ----------------------------------------------------------------------
  const EGG_CALL = {
    FIRST_MS: 8000,              // がったい開始から 最初の予告まで(卵の登場・大きな演出が 済んでいなければ 待つ)
    NOTICE_MS: 400,              // 予告(卵が 2回 はずむ)
    ANSWER_MS: 5000,             // 返事を待つ いちばん長い時間
    JOY_MS: 650,                 // よろこぶ(この あいだの 押下は ボタンの面だけ 反応)
    SKIP_MS: 200,                // 時間切れで 合図を 消す
    NEXT_MS: [7000, 10000],      // free に もどってから 次の予告まで(満タン前)
    NEXT_FULL_MS: [5000, 8000],  // 同じ(満タンのあと)
    AFTER_TRANSFORM_MS: 2000,    // 変身で 中断したあと、少なくとも これだけ あける(テーマの callBlockMs も 同じ考え)
    RECENT_PRESS_MS: 600,        // 色を出す前の この時間に 押した色は、ほかに 候補があれば 出さない
    WRONG_GAP_MS: 350,           // ちがう色での 首かしげは この間隔に 1回まで
    RETRY_MS: 300,               // 予告できなかった(卵の登場中など)ときの 見直しの いちばん短い間隔
    // ② 2色の呼びかけ(2026年12月14日。design/fusion-wait-02.md の ②C)
    HOP_MS: 280,                 // 1色目の正解の 小ジャンプ(着地と 同時に 2色目を出す)
    CHAIN_MAX: 2,                // 1回に呼ぶ 色の数の 上限
    LAST_PRESS_RATE: 1.12,       // 2色の回の 最後の正解の press の 速さ(音程)
    // ② しぐさ(②A)
    GESTURE_IDLE_MS: 2500,       // 最後の操作(まだ押していなければ 自由連打に入った時)から これだけ たったら
    GESTURE_LEAD_MS: 1500,       // 次の予告まで これだけ 残っていなければ 見送る
    GESTURE_GAP_MS: 8000,        // 前の しぐさから 少なくとも これだけ あける(自由連打の 一区間に 1回まで)
  };
  // ④ 一打ずつ 手応えが返る ボタン・卵・打音(2026年12月14日。design/fusion-wait-04.md)。?eggpress=0 で ④の前(①〜③の スイッチとは 別)。
  // 開発者メニューの「④ 押し心地」は window.monjanEggPress(on) で その場で 切りかえる
  let eggPressOn = params.get("eggpress") !== "0";
  function setEggPress(on) {
    eggPressOn = !!on;
    stage.classList.toggle("press4", eggPressOn);
    if (window.themeFx && window.themeFx.setPressOn) window.themeFx.setPressOn(eggPressOn);
  }
  window.monjanEggPress = (on) => { if (on === undefined) return eggPressOn; setEggPress(on); return eggPressOn; };
  stage.classList.toggle("press4", eggPressOn);
  // ⑤ ひと目で分かる 3色の ボタン(2026年12月14日。design/fusion-wait-05.md)。見た目は テーマの CSS(#stage の pad5 × がったい中)。
  // ?eggpad=0 で ⑤だけ 切る(ラベル・吹き出しも ④までに もどる)。④の スイッチとは 別(?eggpress=0 でも 大きさ・記号は ⑤のまま)
  const EGG_PAD_ON = params.get("eggpad") !== "0";
  stage.classList.toggle("pad5", EGG_PAD_ON);
  const pad5Active = () => EGG_PAD_ON && state.scene === "s3";
  // ⑤の あいだの ボタンの 読み上げ名(記号・ラベルが 空でも 残す)。s3 を 離れたら 外して 字のとおりに もどす
  const PAD_NAMES = { left: "左・きいろ", center: "まんなか・みどり", right: "右・あか" };
  const EGG_CALL_ON = params.get("eggcall") !== "0";                       // ?eggcall=0:①②とも 止める(いちばん強い)
  const EGG_PART2_ON = EGG_CALL_ON && params.get("eggpart2") !== "0";      // ?eggpart2=0:②を ぜんぶ 切る(①だけ)
  const EGG_CHAIN_ON = EGG_PART2_ON && params.get("eggchain") !== "0";     // ?eggchain=0:②C(2色)だけ 切る
  // 色をそろえて5段階で進化。1色目は緑、以降は前と違う色。各区間はゲージの20%。
  // ?eggmash=0 で自由連打 + 色あそび、?eggcall=0 で呼びかけも止める。
  const EGG_MASH = {
    TAPS: [9, 10, 11, 12, 14],
    CHANGE_MS: [500, 1200, 600, 1500],
    FIRST: "center",
    NOTICE_MS: 400,
    RUSH_MS: 4000,
    MAX_BEAT_MS: 1100,
    AWAKE_MS: 2000,
  };
  const MASH_TOTAL = EGG_MASH.TAPS.reduce((sum, count) => sum + count, 0);
  const EGG_MASH_ON = EGG_CALL_ON && params.get("eggmash") !== "0";
  const EGG_CALL_MARKS = { left: "◀", center: "●", right: "▶" };
  const EGG_MOODS = ["cool", "cute", "scary"];
  // phase:off / free / notice / ask / hop(2色の回の 1色目と 2色目の あいだの 小ジャンプ)/ joy / skip。
  // solved:この回で 1回でも 正解したか(最初の問いの見出しを 出すのは それまで)。
  // len:いまの回の 色の数・step:いま 何色目か(0 から)・nextLen:次の回の 色の数(回を 終えたときだけ 決める。中断では 変えない)。
  // 時刻:lastAt は Date.now(① の 色えらび)、freeSince・lastPerf・dueAt・gestureAt は performance.now(しぐさ。同じ時計で くらべる)
  // 色連打:mashOn = この回は 色連打か(がったいの はじめに 決める)・mashCount = いまの色の 回数・mashDone = おわった色の数・
  const eggCall = {
    phase: "off", target: null, prev: null, solved: false, timer: null, lastPos: null, lastAt: 0, wrongAt: 0,
    len: 1, step: 0, nextLen: 1,
    freeSince: 0, lastPerf: 0, dueAt: 0, gestured: false, gestureAt: -Infinity,
    mashOn: false, mashCount: 0, mashDone: 0,
  };

  // 呼びかけの あいだか(予告・返事待ち・色連打・小ジャンプ・よろこぶ・見送り)
  function eggCallShowing() {
    return eggCall.phase === "notice" || eggCall.phase === "ask" || eggCall.phase === "mash" || eggCall.phase === "hop" || eggCall.phase === "joy" || eggCall.phase === "skip";
  }
  // 色連打の とちゅうか(MAX の あとは これまでの 色あそび)
  function mashActive() { return eggCall.mashOn && state.power < POWER_MAX; }
  function eggCallLive() { return eggCall.phase !== "off" && state.scene === "s3" && state.generating; }

  // たまごの性格(②B):スマホで選んだ 系統。未指定・知らない値・?eggpart2=0 は ""(① の ふつうの動き)
  function eggMood() {
    return EGG_PART2_ON && EGG_MOODS.includes(state.mood) ? state.mood : "";
  }

  // テーマの 見せ方を呼ぶ(なければ 何もしない。失敗しても 進行は 止めない)。arg は そのまま 渡す
  function eggCallFx(name, arg) {
    const fx = window.themeFx;
    if (!fx || typeof fx[name] !== "function") return undefined;
    try { return fx[name](arg); } catch (e) { console.error("たまごの色あそびの演出に失敗しました", e); return undefined; }
  }

  function eggCallAfter(ms, fn) {
    clearTimeout(eggCall.timer);
    eggCall.dueAt = performance.now() + ms;   // しぐさが「次の予告まで」を 見る(予約は この 1本だけ)
    eggCall.timer = setTimeout(() => { eggCall.timer = null; fn(); }, ms);
  }

  // 自由連打に 入った(しぐさの 余白と 一区間の 数えを 取り直す)
  function enterEggFree() {
    eggCall.phase = "free";
    eggCall.target = null;
    eggCall.freeSince = performance.now();
    eggCall.gestured = false;
  }

  // しぐさ(②A)を してよいか。よければ 系統を返して「した」と 記録する(テーマの 跳ねるループが 次のジャンプの前に 1回だけ 聞く)。
  // 卵の側の 事情(登場・変身・節目の文字・ヒビの 強い ゆれ)は テーマが 先に 見る。だめなら ""(ふつうの ジャンプ)
  function takeEggGesture() {
    const mood = eggMood();
    // 色連打の MAX の あとは 呼びかけが ないので、予約が なくても よい(一区間に 1回では なく GESTURE_GAP_MS ごと)
    const afterMax = eggCall.mashOn && !mashActive();
    if (!mood || !eggCallLive() || eggCall.phase !== "free") return "";
    if (!afterMax && (eggCall.gestured || !eggCall.timer)) return "";
    const now = performance.now();
    if (now - Math.max(eggCall.freeSince, eggCall.lastPerf) < EGG_CALL.GESTURE_IDLE_MS) return "";
    if (!afterMax && eggCall.dueAt - now < EGG_CALL.GESTURE_LEAD_MS) return "";   // 呼びかけを 遅らせない
    if (now - eggCall.gestureAt < EGG_CALL.GESTURE_GAP_MS) return "";
    eggCall.gestured = true;
    eggCall.gestureAt = now;
    return mood;
  }
  window.eggCallTakeGesture = takeEggGesture;

  // がったいの はじめ(beginFusion)。再プレイでは 最初の問いの見出しも 1色からも もどる
  function startEggCall() {
    stopEggCall();
    eggCall.prev = null;
    eggCall.solved = false;
    eggCall.lastPos = null;
    eggCall.lastAt = 0;
    eggCall.lastPerf = 0;
    eggCall.nextLen = 1;
    eggCall.gestureAt = -Infinity;
    eggCall.mashCount = 0;
    eggCall.mashDone = 0;
    cancelFinish();
    if (!EGG_CALL_ON || !el("egg-call")) return;
    eggCall.mashOn = EGG_MASH_ON;
    enterEggFree();
    // 色連打は 卵が 出おわったら すぐ 1色目(tryEggNotice が 卵を 待つ)。それまでの 見出し・ボタンも 色連打の形に
    if (eggCall.mashOn) {
      evolution.hits = evolution.used = evolution.awakeAt = 0;
      evolution.element = "";
      // 先読みから孵化まで同じ系統を使う。未指定の見本は従来の絵。
      stage.dataset.eggMood = eggMood() || "cool";
      showEvolution(1);
      if (state.scene === "s3" && state.generating) renderControls();
      tryEggNotice();
    }
    else eggCallAfter(EGG_CALL.FIRST_MS, tryEggNotice);
  }

  // 予告を はじめられるなら はじめる。卵が まだ・登場中・変身中・節目の文字の表示中なら 見直しを 1本だけ 予約する
  function tryEggNotice() {
    if (!eggCallLive() || eggCall.phase !== "free") return;
    if (Number(stage.dataset.level || 0) < 2) { eggCallAfter(EGG_CALL.RETRY_MS * 2, tryEggNotice); return; }
    const mash = mashActive();
    const block = Number(eggCallFx("callBlockMs", { mash })) || 0;
    if (block > 0) {
      eggCallAfter(Math.max(EGG_CALL.RETRY_MS, Number.isFinite(block) ? block : 1000), tryEggNotice);
      return;
    }
    eggCall.phase = "notice";
    eggCall.len = mash ? 1 : eggCall.nextLen;   // 前の回の 結果で 決まった 色の数(合体の はじめ・時間切れの あとは 1)
    eggCall.step = 0;
    eggCallFx("callNotice", { direct: false });
    renderEggCall();
    eggCallAfter(mash ? EGG_MASH.NOTICE_MS : EGG_CALL.NOTICE_MS, startEggAsk);
  }

  // 返事待ち:色を決めて、吹き出しと 対象のボタンを 同じ瞬間に出す(予告のあと・2色の回の 小ジャンプの 着地から)
  function startEggAsk() {
    if (!eggCallLive() || (eggCall.phase !== "notice" && eggCall.phase !== "hop")) return;
    // 色連打の1色目は緑。時間切れはなし。
    if (mashActive() && eggCall.mashDone === 0) {
      eggCall.target = EGG_MASH.FIRST;
      eggCall.mashCount = 0;
      eggCall.prev = eggCall.target;
      startMashColor();
      return;
    }
    // 前回と 同じ色は 続けない。直前に押していた色も、ほかに 候補が残れば 出さない(押しっぱなし・連打の 持ちこしで 当たらないように)
    let picks = ["left", "center", "right"].filter((p) => p !== eggCall.prev);
    if (eggCall.lastPos && Date.now() - eggCall.lastAt <= EGG_CALL.RECENT_PRESS_MS) {
      const fewer = picks.filter((p) => p !== eggCall.lastPos);
      if (fewer.length) picks = fewer;
    }
    eggCall.target = picks[Math.floor(Math.random() * picks.length)];
    eggCall.prev = eggCall.target;
    if (mashActive()) {
      eggCall.mashCount = 0;
      startMashColor();
      return;
    }
    eggCall.phase = "ask";
    renderEggCall();
    eggCallAfter(EGG_CALL.ANSWER_MS, () => endEggAsk(false));
  }

  // 返事待ちを おえる(ok:正解 / 時間切れ)。正解は 押した処理の中で すぐ 音と 変形を はじめる
  // 2色の回(②C):1色目の正解は 小ジャンプ → 着地と 同時に 2色目。最後の正解で 系統ごとに よろこぶ。
  // 回の 成功は 最後の色で 決まる(次は 2色。上限 CHAIN_MAX)・時間切れは 次を 1色に(1色目の 反応は 取り消さない)
  function endEggAsk(ok) {
    if (eggCall.phase !== "ask") return;
    if (ok) eggCall.solved = true;
    if (ok && eggCall.step < eggCall.len - 1) {
      eggCall.phase = "hop";   // ここで 受付を閉じる(小ジャンプ中の 押下は 面だけ・予約しない)
      eggCall.step += 1;
      sound("press");
      eggCallFx("callHop", { ms: EGG_CALL.HOP_MS });
      renderEggCall();
      eggCallAfter(EGG_CALL.HOP_MS, startEggAsk);   // 着地と 同時に 次の色を出し 受付も はじめる(追加の 入力禁止は なし)
      return;
    }
    eggCall.phase = ok ? "joy" : "skip";   // ここで 受付を閉じる(同時押し・連打でも 成功は 1回だけ)
    if (ok) {
      eggCall.nextLen = EGG_CHAIN_ON ? Math.min(EGG_CALL.CHAIN_MAX, eggCall.len + 1) : 1;
      sound("press", eggCall.len > 1 ? { rate: EGG_CALL.LAST_PRESS_RATE } : undefined);
      eggCallFx("callJoy", { mood: eggMood() });   // 1色の回も 2色の回も 同じ よろこび方(2色の回は 音程で ちがいを出す)
    } else {
      eggCall.nextLen = 1;
    }
    renderEggCall();
    eggCallAfter(ok ? EGG_CALL.JOY_MS : EGG_CALL.SKIP_MS, backToFreePlay);
  }

  function backToFreePlay() {
    if (!eggCallLive()) return;
    enterEggFree();
    lastPowerTap = Date.now();   // 減りはじめるまでの 猶予(POWER_DECAY_DELAY_MS)を 取り直す
    eggCallFx("callEnd");
    renderEggCall();
    const [a, b] = state.power >= POWER_MAX ? EGG_CALL.NEXT_FULL_MS : EGG_CALL.NEXT_MS;
    eggCallAfter(a + Math.random() * (b - a), tryEggNotice);
  }

  // ----- 色連打(上の EGG_MASH)-----
  // 色を 出す:吹き出しと 対象の ボタンを 同じ瞬間に(返事の 時間切れは なし。予約も しない)
  function startMashColor() {
    clearTimeout(eggCall.timer);
    eggCall.timer = null;
    eggCall.phase = "mash";
    renderEggCall();
    renderMashProgress();
  }

  // 生成進捗の level と卵の進化は別。演出中・属性待ちの正解も hits に残す。
  // used は表示に反映済みの打数。次の区切りをまたいで一気には反映しない。
  const evolution = { hits: 0, used: 0, element: "", awakeAt: 0, timer: null };

  function showEvolution(level, duration = 0) {
    stage.dataset.evolution = level;
    if (level === 3) revealEggType(evolution.element);
    if (level === 5) evolution.awakeAt = performance.now();
    stage.dispatchEvent(new CustomEvent("eggevolution", { detail: { level, duration } }));
  }

  function mashHit(pos) {
    evolution.hits = Math.min(MASH_TOTAL, evolution.hits + 1);
    advanceMash(pos);
  }

  function advanceMash(pos) {
    const rush = eggCall.phase === "rush";
    if (!rush && eggCall.phase !== "mash") return;
    const index = eggCall.mashDone;
    const needed = EGG_MASH.TAPS[index];
    const add = Math.min(evolution.hits - evolution.used, needed - eggCall.mashCount);
    if (add > 0) {
      evolution.used += add;
      eggCall.mashCount += add;
      const goal = POWER_MAX * (index + eggCall.mashCount / needed) / EGG_MASH.TAPS.length;
      tapPower(pos, goal - state.power);
      renderMashProgress();
    } else if (pos) tapPower(pos, 0);

    if (eggCall.mashCount < needed || evolution.timer !== null) return;
    if (index === 1 && !evolution.element) {
      if (!stage.classList.contains("egg-waiting")) {
        stage.classList.add("egg-waiting");
        renderControls();
      }
      return;
    }
    stage.classList.remove("egg-waiting");
    if (index === EGG_MASH.TAPS.length - 1) {
      if (rush) finishAwake(true);
      else endMashColor();
      return;
    }
    const duration = Math.min(EGG_MASH.CHANGE_MS[index], rush ? 470 : Infinity);
    stage.dispatchEvent(new CustomEvent("eggchanging", { detail: { level: index + 2, duration } }));
    // 光が最も強い瞬間に絵と次のボタンを切り替える。途中でスパートに入る場合も同じ順。
    const swap = Math.round(duration * .36);
    evolution.timer = setTimeout(() => {
      eggCall.mashDone++;
      eggCall.mashCount = 0;
      showEvolution(index + 2, duration - swap);
      if (eggCall.phase === "mash") {
        eggCall.solved = true;
        eggCall.phase = "notice";
        startEggAsk();
      } else renderControls();
      evolution.timer = setTimeout(() => {
        evolution.timer = null;
        advanceMash();
      }, duration - swap);
      advanceMash();
    }, swap);
  }

  // 限界突破は表示専用。通常のパワーと生成結果には触れず、完成したら即終了する。
  const LIMIT_HITS = 20;
  const limitBreak = { pending: false, active: false, level: 0, hits: 0 };

  function resetLimit() {
    limitBreak.active = limitBreak.pending = false;
    limitBreak.level = limitBreak.hits = 0;
    delete stage.dataset.limit;
    stage.classList.remove("limit-playing");
    el("power-meter")?.style.removeProperty("--bonus");
    el("power-meter")?.classList.remove("limit-flow", "has-bonus");
  }

  function showLimitGauge(newRound = false) {
    const ratio = limitBreak.hits / LIMIT_HITS;
    const meter = el("power-meter");
    meter?.classList.toggle("has-bonus", ratio > 0);
    // 満タン直後の連打では、前の周から逆向きに波が戻らないようにする。
    meter?.classList.toggle("limit-flow", !newRound && limitBreak.hits > 0 && limitBreak.hits < LIMIT_HITS);
    meter?.style.setProperty("--bonus", ratio);
  }

  function startLimit() {
    if (!limitBreak.pending || finishGate || !eggCallLive()) return;
    limitBreak.pending = false;
    limitBreak.active = true;
    stage.classList.add("limit-playing");
    stage.dataset.limit = "0";
    showLimitGauge();
    renderControls();
  }

  function limitHit(pos) {
    if (limitBreak.pending) startLimit();
    if (!limitBreak.active || finishGate) return;
    const newRound = limitBreak.hits === LIMIT_HITS;
    if (newRound) {
      clearTimeout(eggCall.timer);
      limitBreak.hits = 0;
    }
    limitBreak.hits++;
    // 通常MAXのまま、押し心地と粒だけを共用する。
    tapPower(pos, 0, true);
    showLimitGauge(newRound);
    if (limitBreak.hits !== LIMIT_HITS) return;
    const repeat = limitBreak.level === 5;
    limitBreak.level = Math.min(5, limitBreak.level + 1);
    stage.dataset.limit = String(limitBreak.level);
    renderControls();
    const rate = [1, .96, 1, 1.05, 1.1, 1.16][limitBreak.level];
    if (window.sfx?.ready("limitBreak")) sound("limitBreak", { rate });
    else sound("tick", { rate });
    eggCallFx("limitBurst", { level: limitBreak.level, repeat });
    // 次の一打はすぐ受け付け、休んだ場合だけ満タンの余韻を残して次の周へ。
    eggCallAfter(650, () => {
      if (!limitBreak.active) return;
      limitBreak.hits = 0;
      showLimitGauge();
    });
  }

  // MAXの見せ場を残す。連打を続けた場合は次の一打から限界突破を数える。
  function endMashColor() {
    eggCall.mashDone++;
    eggCall.solved = true;
    enterEggFree();
    eggCallFx("callEnd");
    limitBreak.pending = true;
    eggCallAfter(1350, startLimit);
    renderEggCall();
  }

  // いまの色の すすみ具合(吹き出しの まわりの 輪。--mash 0〜1)。吹き出しだけに 書く
  function renderMashProgress() {
    const box = el("egg-call");
    if (box) box.style.setProperty("--mash", eggCall.phase === "mash" ? eggCall.mashCount / EGG_MASH.TAPS[eggCall.mashDone] : 0);
  }

  // 完了通知と生成結果はどちらが先でも同じ待ち時間を共有する。
  let finishGate = null;
  function cancelFinish() {
    if (!finishGate) return;
    clearTimeout(finishGate.timer);
    finishGate.resolve(false);
    finishGate = null;
    stage.classList.remove("last-spurt");
  }

  function finishPower() {
    if (finishGate) return finishGate.ready;
    progress.stopDrawing();
    const gate = { timer: null };
    gate.ready = new Promise(resolve => { gate.resolve = resolve; });
    finishGate = gate;
    if (!eggCall.mashOn || !state.generating) {
      finishProgress();
      return gate.ready;
    }

    if (state.power >= POWER_MAX) {
      finishAwake(false);
      return gate.ready;
    }
    // 登場中の卵に対していきなり連打を求めない。登場後に4秒を計り始める。
    clearTimeout(eggCall.timer);
    if (Number(stage.dataset.level || 0) < 2) progress.setProgress(.3);
    progress.setSteps("soon");
    function startRush() {
      if (gate !== finishGate) return;
      if (eggCallFx("rushBlocked")) {
        gate.timer = setTimeout(startRush, 80);
        return;
      }
      eggCallFx("callCancel");
      eggCall.phase = "rush";
      eggCall.target = null;
      gate.start = evolution.hits;
      const ratio = state.power / POWER_MAX;
      gate.tapsLeft = Math.min(MASH_TOTAL - gate.start, ratio < .4 ? 10 : ratio < .8 ? 7 : 5);
      stage.classList.add("last-spurt");
      renderEggCall();
      renderMashProgress();
      const start = performance.now();
      // 操作がなくても4秒で残りを加算。タップで先行した分はそのまま。
      function tick() {
        const fraction = Math.min(1, (performance.now() - start) / EGG_MASH.RUSH_MS);
        const auto = gate.start + Math.floor((MASH_TOTAL - gate.start) * fraction);
        evolution.hits = Math.max(evolution.hits, auto);
        advanceMash();
        if (evolution.hits < MASH_TOTAL) gate.timer = setTimeout(tick, 100);
      }
      tick();
    }
    startRush();
    return gate.ready;
  }

  function rushHit(pos) {
    const gate = finishGate;
    if (!gate || eggCall.phase !== "rush") return;
    if (gate.tapsLeft > 0) {
      evolution.hits += Math.ceil((MASH_TOTAL - evolution.hits) / gate.tapsLeft);
      gate.tapsLeft--;
    }
    advanceMash(pos);
  }

  function finishAwake(rushed) {
    clearTimeout(finishGate.timer);
    stage.classList.remove("last-spurt");
    stopEggCall();
    renderControls();
    const remaining = evolution.awakeAt + EGG_MASH.AWAKE_MS - performance.now();
    finishGate.timer = setTimeout(finishProgress, Math.max(remaining, rushed ? EGG_MASH.MAX_BEAT_MS : 0));
  }

  function finishProgress() {
    if (!finishGate) return;
    if (eggCall.phase !== "off") { stopEggCall(); renderControls(); }
    progress.setProgress(1);
    finishGate.resolve(true);
  }

  // 呼びかけの あいだの 押下(press から)。ボタンは どれも すぐ 反応する
  function pressDuringEggCall(pos) {
    if (eggCall.phase === "mash") {
      flashButton(pos, { quiet: true });
      if (pos === eggCall.target) { mashHit(pos); return; }
      const now = Date.now();
      if (now - eggCall.wrongAt < EGG_CALL.WRONG_GAP_MS) return;
      eggCall.wrongAt = now;
      eggCallFx("callTilt");   // ちがう色:首を かしげる(進まないだけ)
      return;
    }
    if (eggCall.phase === "ask" && pos === eggCall.target) {
      endEggAsk(true);
      flashButton(pos, { quiet: true });
      return;
    }
    flashButton(pos, { quiet: true });
    if (eggCall.phase !== "ask") return;   // 予告・よろこぶ・見送りの あいだは 面だけ(予約もしない)
    const now = Date.now();
    if (now - eggCall.wrongAt < EGG_CALL.WRONG_GAP_MS) return;
    eggCall.wrongAt = now;
    eggCallFx("callTilt");   // ちがう色:卵が 小さく 首を かしげる(合図は そのまま・受付時間は のばさない)
  }

  // タイプの変身が はじまる(setEggType から):呼びかけ中なら 静かに 中断して free へ
  function interruptEggCall() {
    if (!eggCallLive() || !eggCallShowing()) return;   // しぐさ(free)は テーマの 変身が 自分で 止める
    enterEggFree();   // 途中の色・順番は すてる(次の 色の数 nextLen は 中断前に 終えた回の まま)
    lastPowerTap = Date.now();
    eggCallFx("callEnd");
    renderEggCall();
    renderMashProgress();
    eggCallAfter(EGG_CALL.AFTER_TRANSFORM_MS, tryEggNotice);
  }

  // すぐ止める(何度 呼んでも よい)。合図・予約・専用の動き・遅れて鳴る音を 解く。見出しは 書かない
  function stopEggCall() {
    clearTimeout(evolution.timer);
    evolution.timer = null;
    stage.classList.remove("egg-waiting");
    limitBreak.active = limitBreak.pending = false;
    stage.classList.remove("limit-playing", "show-mash-guide");
    clearTimeout(eggCall.timer);
    eggCall.timer = null;
    const was = eggCall.phase;
    eggCall.phase = "off";
    eggCall.target = null;
    eggCall.mashOn = false;   // 色連打も おわり(次の がったいで startEggCall が 決め直す)
    renderEggCall();
    renderMashProgress();
    if (was !== "off") eggCallFx("callCancel");
  }

  // 吹き出し・操作盤・ひとことを いまの段に合わせる(段が変わるときだけ 呼ぶ。#stage には 書かない)
  function renderEggCall() {
    const box = el("egg-call");
    if (!box) return;
    const asking = eggCall.phase === "ask" || eggCall.phase === "mash";
    box.classList.toggle("mash", eggCall.phase === "mash");   // 色連打は 吹き出しの まわりに すすみ具合の 輪
    if (asking) {
      const mark = box.querySelector(".pad-mark");
      mark.className = "pad-mark pad-mark--" + eggCall.target;
      mark.querySelector(".pad-mark__glyph").textContent = EGG_CALL_MARKS[eggCall.target];
      // ⑤:下の ボタンの面と 同じ 記号(要素は 作らない。href だけ 差しかえる。?eggpad=0 では CSS が 隠す)
      const use = mark.querySelector(".knob-mark use");
      if (use) use.setAttribute("href", "#knob-glyph-" + eggCall.target);
    }
    box.dataset.out = eggCall.phase === "joy" || eggCall.phase === "hop" ? "fast" : "";   // 正解は すぐ消す・時間切れは 静かに
    box.classList.toggle("show", asking);
    const deck = document.querySelector(".deck");
    if (deck) {
      if (eggCallShowing()) deck.dataset.call = eggCall.phase === "mash" ? "ask" : eggCall.phase;   // 色連打も ほかの ボタンを 弱める
      else delete deck.dataset.call;
    }
    ["left", "center", "right"].forEach((p) => el("btn-" + p).classList.toggle("call-target", asking && p === eggCall.target));
    const caption = stage.querySelector(".peek-caption");
    if (caption) caption.classList.toggle("call-hide", eggCallShowing());
    if (eggCall.phase !== "off" && state.scene === "s3" && state.generating) renderControls();
  }

  // 画像生成の途中の絵。テーマに #partial-img があるときだけ見せる(fusion はうずの中心に透かす)。
  // 見せ方はテーマの CSS が決める(#stage の data-partial = 何枚目か。1 から)。
  // 読みこめたら partialchange イベントも送る(テーマが1回きりの演出を足せるように)
  function showPartial(url, index) {
    const img = el("partial-img");
    if (!img) return;
    img.onload = () => {   // 読みこめてから見せる(読みこみ中に空の枠が出ないように)
      stage.dataset.partial = index;
      stage.dispatchEvent(new CustomEvent("partialchange", { detail: { index } }));
    };
    img.src = url;
  }

  // がったい中に分かった タイプ(火 など)。#stage に data-egg-type(fire など。ELEMENT_STYLES の el-◯◯ の英字)を付け、
  // eggtypechange イベント(detail: { element, key })を送る。見せ方は テーマが決める(fusion:卵が そのタイプの卵に変わる)
  // element が空なら タイプなし(無地。key は base)に戻す(開発者メニューの「無地」)
  let eggTypeAt = 0;   // タイプを付けた時刻(誕生を 変身のあとまで待つため。settleEggType)
  const EGG_TYPE_SHOW_MS = 1800;   // タイプを付けてから 誕生まで 最低これだけ見せる(変身 約1秒 +「火タイプの たまご!」が読める)

  // 誕生の前に:たまごが出ていて、タイプが まだ付いていなければ 付けて(変身が始まる)、変身が見えるまで待つ。
  // タイプは ふつう 絵ができる前の names で届くが、名前・説明が 絵より遅いと 結果の直前・結果だけで届き、変身の前に 割れていた
  function settleEggType(element) {
    if (state.scene !== "s3" || Number(stage.dataset.level || 0) < 2) return Promise.resolve();
    if (!stage.dataset.eggType && element) setEggType(element);
    if (!stage.dataset.eggType || !eggTypeAt) return Promise.resolve();
    const wait = eggTypeAt + EGG_TYPE_SHOW_MS - Date.now();
    return wait > 0 ? new Promise((r) => setTimeout(r, wait)) : Promise.resolve();
  }

  function setEggType(element) {
    if (!element) {
      if (!stage.dataset.eggType) return;
      eggTypeAt = 0;
      delete stage.dataset.eggType;
      stage.dispatchEvent(new CustomEvent("eggtypechange", { detail: { element: "", key: "base" } }));
      return;
    }
    if (!ELEMENT_STYLES[element]) return;
    if (eggCall.mashOn && !stage.dataset.eggType) {
      if (evolution.element === element) return;
      evolution.element = element;
      const key = ELEMENT_STYLES[element].cls.replace(/^el-/, "");
      stage.dispatchEvent(new CustomEvent("eggprepare", { detail: { key } }));
      advanceMash();
      return;
    }
    revealEggType(element);
  }

  function revealEggType(element) {
    const st = ELEMENT_STYLES[element];
    const key = st.cls.replace(/^el-/, "");
    if (stage.dataset.eggType === key) return;
    if (!eggCall.mashOn) interruptEggCall();
    stage.dataset.eggType = key;
    eggTypeAt = Date.now();
    stage.dispatchEvent(new CustomEvent("eggtypechange", { detail: { element, key } }));
  }

  function clearPartial() {
    delete stage.dataset.evolution;
    delete stage.dataset.eggMood;
    delete stage.dataset.partial;
    delete stage.dataset.eggType;   // タイプも 新しい がったいで 消す
    eggTypeAt = 0;
    const img = el("partial-img");
    if (img) { img.onload = null; img.removeAttribute("src"); }
  }

  function useMashGuide() {
    return EGG_MASH_ON && !!el("egg-call") && !!stage.querySelector(".mash-guide");
  }

  function start() {
    progress.startTips();
    startEggCall();
    progress.start(useMashGuide());
  }

  // 呼びかけ中は通常の連打に数えない。自由連打中も次の色選びに直前の操作を使う。
  function handlePress(pos, now) {
    if (!eggCallLive()) return false;
    eggCall.lastPos = pos;
    eggCall.lastAt = now;
    eggCall.lastPerf = performance.now();   // しぐさの「最後の操作から」
    if (!eggCallShowing()) return false;
    pressDuringEggCall(pos);
    return true;
  }

  function padLabel(pos, label) {
    return pad5Active() ? PAD_NAMES[pos] + (label ? " " + label : "") : "";
  }

  function animatePress(pos) {
    return eggPressOn && state.scene === "s3" && state.generating && window.themeFx?.knobPress?.(pos);
  }

  function finishForBirth(element) {
    // 途中通知が欠けても、結果だけで進化を最後まで進められるようにする。
    if (eggCall.mashOn && !stage.dataset.eggType) {
      setEggType(ELEMENT_STYLES[element] ? element : evolution.element || "無");
    }
    return finishPower();
  }

  // 誕生演出がレベルを使うので、場面を離れるまで限界突破の記録は残す。
  function stop() {
    cancelFinish();
    progress.stop();
    stopEggCall();
  }

  function leave() {
    cancelFinish();
    stopEggCall();
    resetLimit();
  }

  return {
    headline, powerButtons, padLabel, animatePress, handlePress,
    start, useMashGuide, setEggType, showPartial, finishPower, finishForBirth, settleEggType,
    stop, leave, clearPartial, resetPower,
    get limitLevel() { return limitBreak.level; },
    get mashTarget() { return eggCall.phase === "mash" ? eggCall.target : null; },
  };
}
