// すがた・名前の保存と、誕生後の「もう一回」「たたかう!」。
// 保存中や移動中は新しい写真や重複した操作を受け付けない。
// カード作成のみ(スタッフ操作。2026年12月17日。design/staff-menu.md の 3.B):保存が できたら 中央だけ「カードを もらう！」。
// 押した時だけ 1回、対象を 固定して 表 1枚の 受付を 待ち(排紙は 待たない)、受付けたら バトルの カードゲットへ。
// 受付に 失敗・応答が 分からないときは「スタッフを よんでね」で 止まる(絵・名前・番号は 出したまま。F2 で 確かめる)
function createResultScreen({ state, getRun, isFusionActive, birthScreen, cardOutput, renderControls, retryButtons, restart }) {
  const SAVE_TIMEOUT_MS = 6000;
  let battleLeaving = false;
  let saveStatus = "";
  let choiceSaves = [];
  let makeStatus = "";     // カード作成のみ:"" / requesting(受付を 待っている)/ error(受付に 失敗・不明)
  let makeTarget = "";     // 受付の 対象(フォルダ名。分からなければ photo_id)

  function headline() {
    if (saveStatus === "error") return "カードを ほぞんできなかったよ";
    if (saveStatus === "saving") return "カードを じゅんびしているよ…";
    if (makeStatus === "requesting") return "カードを じゅんびしているよ…";
    if (makeStatus === "error") return "スタッフを よんでね";
    return "";
  }

  function buttons() {
    if (saveStatus === "error") return retryButtons(finishChoices);
    if (makeStatus === "error") return { left: null, center: null, right: null };
    const waitingForName = !state.chosenName && state.nameChoices.length > 1;
    if (isFusionActive() || saveStatus || battleLeaving || waitingForName || makeStatus) {
      return { left: null, center: { label: "まってね", disabled: true }, right: null };
    }
    if (state.experience === "cardOnly") {
      return { left: null, center: { label: "カードを もらう！", action: requestCard }, right: null };
    }
    return {
      left: { label: "もう一回", action: restart },
      center: { label: "たたかう!", action: goBattle },
      right: null,
    };
  }

  // 選んだ瞬間から保存。確定演出中に結果を確認し、失敗した項目だけを再送する。
  function saveChoice(url, fields) {
    const save = async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), SAVE_TIMEOUT_MS);
      try {
        const res = await postForm(url, fields, controller.signal);
        if (!res.ok || !(await res.json()).ok) throw new Error(String(res.status));
        return true;
      } catch (error) {
        if (state.photoId === fields.photo_id) showDevError("カードの保存に失敗しました: " + error.message);
        return false;
      } finally {
        clearTimeout(timer);
      }
    };
    choiceSaves.push({ save, pending: save() });
  }

  async function finishChoices() {
    const run = getRun();
    if (saveStatus === "error") {
      for (const entry of choiceSaves) entry.pending = entry.save();
    }
    saveStatus = "saving";
    renderControls();
    const saved = await Promise.all(choiceSaves.map(entry => entry.pending));
    if (run !== getRun()) return;
    choiceSaves = choiceSaves.filter((_, i) => !saved[i]);
    saveStatus = choiceSaves.length ? "error" : "";
    window.monjanOps?.stage(saveStatus ? "error" : "s4", state.photoId);
    renderControls();
    if (!saveStatus) void reportRevealed(state.photoId);
  }

  // PC で誕生の演出が終わったことをサーバーに知らせる(サーバーがスマホに revealed を送り、スマホが絵を見せる)
  async function reportRevealed(photoId) {
    if (!photoId) return;
    const chosen = state.chosenLook ?? 0;
    try {
      // 絵と名前の確定を知らせる。保存された絵と選択が一致したときだけ候補が片付く。
      await postForm("/api/revealed", { photo_id: photoId, chosen_image: chosen });
    } catch (e) {
      // 送れなくても、スマホは少し待てば絵を見せる(phone.js の REVEAL_FALLBACK_SECONDS)
    }
  }

  function resetSaves() {
    choiceSaves = [];
    saveStatus = "";
    makeStatus = "";
    makeTarget = "";
  }

  function cancel() {
    resetSaves();
    battleLeaving = false;
  }

  // カード作成のみの「カードを もらう！」:1回だけ 受付を 頼む(連打は 無効。見本・自動プレイでは 送らない)
  async function requestCard() {
    if (state.experience !== "cardOnly" || makeStatus || battleLeaving || isFusionActive() || saveStatus || birthScreen.retry) return;
    const id = cardOutput.cardId();
    if (id === "demo") return;
    const run = getRun();
    makeStatus = "requesting";
    makeTarget = id;
    renderControls();
    window.monjanOps?.requestPrint(id);
    const answer = await cardOutput.requestMakePrint(id);
    if (run !== getRun() || makeStatus !== "requesting") return;   // 中断された
    if (answer.card && answer.card.output_dir) makeTarget = answer.card.output_dir;
    if (answer.ok) {
      battleLeaving = true;
      makeStatus = "";
      renderControls();
      const failed = typeof staffGen === "undefined" ? "つなぎが ありません" : staffGen.showCard(makeTarget);
      if (failed) {   // 引き継ぎを 置けない(このブラウザ):スタッフを よぶ
        battleLeaving = false;
        makeStatus = "error";
        renderControls();
      }
      return;
    }
    makeStatus = "error";
    window.monjanOps?.stage("error", id);
    renderControls();
  }

  // 導入で渡された固定素材を、生成待ちの間だけ2本ずつ読む。読めなければ対戦側で取得する。
  async function warmBattle(run) {
    if (state.experience === "cardOnly") return;   // カード作成のみは 対戦しないので 先読みしない
    let paths;
    try { paths = JSON.parse(sessionStorage.getItem("monjan-battle-assets")); } catch { return; }
    if (!Array.isArray(paths)) return;
    const files = paths.filter(path => typeof path === "string" &&
      /^\/battle\/(assets|backgrounds|monsters|audio)\/[a-zA-Z0-9_/-]+\.(png|webp|mp3|wav)$/.test(path));
    async function worker() {
      while (run === getRun() && state.generating && files.length) {
        try {
          const res = await fetch(files.shift(), { priority: "low" });
          if (res.ok) await res.arrayBuffer();
        } catch { /* 通信が切れても対戦を止めない */ }
      }
    }
    await Promise.all([worker(), worker()]);
  }

  // じゃんけんバトル(友人の担当。/battle/)へ。できたモンスターは、バトルが /api/battle-monster/<photo_id> から読む。
  // テストプレイ・確認用の見本(写真の ID がない)では、見本のゴリラ × はさみで戦う(名前は選んだことにしたもの)
  function goBattle() {
    if (battleLeaving || isFusionActive() || saveStatus || birthScreen.retry) return;
    battleLeaving = true;
    renderControls();
    const id = cardOutput.cardId();
    cardOutput.startCardPrint(id);
    const url = id !== "demo"
      ? "/battle/?photo=" + id
      : "/battle/?play=demo&name=" + encodeURIComponent(cardOutput.shownDemoName());
    // 葉のカーテン(common/curtain.js)を閉じてから移る。読めていなければ すぐ移る
    if (window.monjanCurtain) window.monjanCurtain.leave(url);
    else location.href = url;
  }

  return {
    get busy() { return !!saveStatus || battleLeaving || !!makeStatus; },
    get saving() { return saveStatus === "saving"; },
    get saveFailed() { return saveStatus === "error"; },
    get leaving() { return battleLeaving; },
    get makeRequesting() { return makeStatus === "requesting"; },
    get makeError() { return makeStatus === "error"; },
    get makeTarget() { return makeTarget; },
    headline, buttons, saveChoice, finishChoices, resetSaves, cancel, warmBattle, goBattle, requestCard,
  };
}
