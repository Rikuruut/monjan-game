// すがた・名前の保存と、誕生後の「もう一回」「たたかう!」。
// 保存中や移動中は新しい写真や重複した操作を受け付けない。
function createResultScreen({ state, getRun, isFusionActive, birthScreen, cardOutput, renderControls, retryButtons, restart }) {
  const SAVE_TIMEOUT_MS = 6000;
  let battleLeaving = false;
  let saveStatus = "";
  let choiceSaves = [];

  function headline() {
    if (saveStatus === "error") return "カードを ほぞんできなかったよ";
    if (saveStatus === "saving") return "カードを じゅんびしているよ…";
    return "";
  }

  function buttons() {
    if (saveStatus === "error") return retryButtons(finishChoices);
    const waitingForName = !state.chosenName && state.nameChoices.length > 1;
    if (isFusionActive() || saveStatus || battleLeaving || waitingForName) {
      return { left: null, center: { label: "まってね", disabled: true }, right: null };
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
  }

  function cancel() {
    resetSaves();
    battleLeaving = false;
  }

  // 導入で渡された固定素材を、生成待ちの間だけ2本ずつ読む。読めなければ対戦側で取得する。
  async function warmBattle(run) {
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
    get busy() { return !!saveStatus || battleLeaving; },
    headline, buttons, saveChoice, finishChoices, resetSaves, cancel, warmBattle, goBattle,
  };
}
