// 合体中の進み具合・説明。生成が終わったら進捗のタイマーだけを先に止める。
// ※ 立て札「あそびかた」に 6秒ごとに出していた ヒント(TIPS・startTips)は、テーマが 立て札を出さず 画面に出ていなかったので
//   2026年12月18日に 外した(依頼者と決めた。前の 中身は Git の 履歴)
function createFusionProgress({ state, stage, sound, fusionBgm }) {
  const MASH_GUIDE_MS = 5000;
  let guideUntil = 0;
  const SOON_RATIO = 0.7;
  let drawTimer = null;

  // 進み具合(0〜1)を画面に渡す。見せ方はテーマの CSS が決める(--progress と data-level)。
  // 同じ値のときは書かない(#stage に書くと、舞台全体のスタイルを計算し直すため。目安の時間を過ぎると 0.95 のまま続く)
  let shownProgress = null;
  const PROGRESS_STEP = 0.02;
  function setProgress(ratio) {
    const r = Math.max(0, Math.min(1, ratio));
    // 0.02 きざみに丸めて、変わったときだけ書く(2026年11月16日。軽くするため。絵を描いているあいだ 0.4秒ごとに書いていた。
    // 書くたびに うずの大きさ・玉の輪(幅と高さ)を計算し直すので、約1秒に1回に減らした。段(data-level)は 丸める前の値で決める)
    const shown = Math.round(r / PROGRESS_STEP) / Math.round(1 / PROGRESS_STEP);
    if (shown !== shownProgress) {
      stage.style.setProperty("--progress", shown);
      shownProgress = shown;
    }
    const prev = Number(stage.dataset.level || 0);
    const level = r <= 0 ? 0 : r < 0.3 ? 1 : r < 0.5 ? 2 : r < 0.7 ? 3 : r < 1 ? 4 : 5;
    if (level !== 1 && stage.classList.contains("show-mash-guide")) {
      stage.classList.remove("show-mash-guide");
      if (level >= 2 && state.generating && state.scene === "s3") fusionBgm(true);
    }
    if (stage.dataset.level !== String(level)) stage.dataset.level = level;
    if (level !== prev) stage.dispatchEvent(new CustomEvent("levelchange", { detail: { level, prev } }));
    if (state.scene === "s3" && level > prev && level < 5) sound("tick");
  }

  function setSteps(now) {
    const order = ["naming", "drawing", "soon"];
    const index = order.indexOf(now);
    order.forEach((name, i) => {
      const li = el("st-" + name);
      li.classList.toggle("done", i < index);
      li.classList.toggle("now", i === index);
    });
  }

  // がったいを始めてから 卵が出る(段2 = 進み具合 0.3)までの時間(2026年12月7日)。
  // それまでは 判定が終わって drawing が届くまで 卵が出ず、判定が 12〜20秒かかった回(キャラの物)は 長く待たせた。
  // 判定を待たず この時間で 卵を出す(タイプの変身は 判定が終わって drawing の element が届いてから)
  const EGG_EARLY_MS = 3000;

  function startNaming() {
    setSteps("naming");
    setProgress(0.12);
    const started = Date.now();
    const duration = stage.classList.contains("show-mash-guide") ? MASH_GUIDE_MS : EGG_EARLY_MS;
    stopDrawing();
    drawTimer = setInterval(() => {
      const r = (Date.now() - started) / duration;
      if (r >= 1) { setProgress(0.3); stopDrawing(); return; }
      setProgress(0.12 + r * 0.18);
    }, 200);
  }

  // 決まった進み具合で止めて見せる(見本・開発者メニュー)
  function showProgressAt(ratio) {
    setSteps(ratio >= SOON_RATIO ? "soon" : "drawing");
    setProgress(ratio);
  }

  function start(showGuide) {
    if (showGuide) {
      stage.style.setProperty("--guide-time", MASH_GUIDE_MS + "ms");
      stage.classList.add("show-mash-guide");
      guideUntil = performance.now() + MASH_GUIDE_MS;
    }
    startNaming();
  }

  function startDrawing(expectedSeconds) {
    // 画像生成の目安の時間にあわせて、30% → 95% まで進める(目安を過ぎても 95% で止める)
    const expected = Math.max(5, expectedSeconds || 30);
    const started = Date.now();
    stopDrawing();
    drawTimer = setInterval(() => {
      // 判定が早くても説明を途中で切らない。生成完了時の finishPower はそのまま優先。
      if (stage.classList.contains("show-mash-guide") && performance.now() < guideUntil) return;
      const r = (Date.now() - started) / 1000 / expected;
      setProgress(0.3 + Math.min(r, 1) * 0.65);
      if (r >= SOON_RATIO) setSteps("soon");
    }, 400);
  }

  function stopDrawing() {
    clearInterval(drawTimer);
  }

  function stop() {
    stopDrawing();
  }

  function reset() {
    setProgress(0);
    setSteps("");
  }

  return { start, startDrawing, setProgress, setSteps, showProgressAt, stopDrawing, stop, reset };
}
