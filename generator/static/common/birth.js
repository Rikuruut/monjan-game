// 合体から誕生(s4)までの画像読み込み、再試行とカード表示。
// ゲームの進行は core.js、卵が割れてカードが現れる演出はテーマが担当する。
function createBirthScreen({ state, fusionScreen, getRun, sound, renderControls, renderScene, setScene, ELEMENT_STYLES }) {
  const IMAGE_TIMEOUT_MS = 5000;
  const CSS_BIRTH_MS = 1800;   // themeFx のないテーマで、CSS のカードの登場が終わるまで(テーマの card-born。いちばん長いガチャが 0.95秒待って 0.8秒)
  let cancelBirthLoad = null;
  let imageRetry = null;

  // 先行表示した絵はそのまま使い、確定した情報だけを書き直せるようにする。
  function updateDetails(data) {
    const m = data.monster || {};
    // 名前は 誕生のあとの なまええらびで決める。それまでは「???」(候補が1つ以下のときは runNaming が すぐ決める)
    el("card-name").textContent = state.chosenName || "???";
    const st = ELEMENT_STYLES[m.element] || { icon: "", cls: "" };
    el("card-element").className = "card-element " + st.cls;
    el("card-element").textContent = m.element ? st.icon + " " + m.element + "タイプ" : "";
    const animal = (data.settings || {}).animal || state.animal;
    el("card-recipe").textContent = animal && m.object_name ? animal + " × " + m.object_name : "";
    el("card-desc").textContent = m.description || "";
  }

  function showDemoCard(data) {
    updateDetails(data);
    if (data.monster_url) el("card-img").src = data.monster_url + "?t=" + Date.now();
  }

  function clearImage() {
    el("card-img").removeAttribute("src");
  }

  function loadBirthImage(url) {
    if (!url) return Promise.resolve(true);
    return new Promise((resolve) => {
      const img = el("card-img");
      const finish = (ok) => {
        if (cancelBirthLoad !== cancel) return;
        clearTimeout(timer);
        cancelBirthLoad = null;
        img.onload = img.onerror = null;
        resolve(ok);
      };
      const cancel = () => finish(false);
      cancelBirthLoad?.();
      cancelBirthLoad = cancel;
      const timer = setTimeout(cancel, IMAGE_TIMEOUT_MS);
      img.onload = () => finish(img.naturalWidth > 0);
      img.onerror = cancel;
      img.src = url + (url.includes("?") ? "&" : "?") + "t=" + Date.now();
      if (img.complete) finish(img.naturalWidth > 0);
    });
  }

  // 合体を取り消したら、画像の読み込み中でも再試行ボタンの入力待ちでも解除する。
  function cancel() {
    cancelBirthLoad?.();
    imageRetry?.();
    imageRetry = null;
  }

  // たんじょう:カードを用意し、画像を読みこんでから、誕生の演出で見せる
  async function show(data, { preview = false } = {}) {
    const run = getRun();
    // 卵の変身と並行して画像を読み込む。先に失敗しても変身が終わるまで待つ。
    updateDetails(data);
    const loaded = loadBirthImage(data.monster_url);
    if (!(await fusionScreen.finishForBirth(data.monster?.element)) || run !== getRun()) return;
    fusionScreen.stop();
    state.generating = false;
    if (state.scene === "s3") renderControls();   // 連打のボタンを「まってね」に戻す(誕生の演出中は ためない)
    // たまごが タイプの絵に変わるのを 見せてから 割る(タイプが 結果の直前・結果だけで 届いたとき。2026年12月2日)
    await fusionScreen.settleEggType(data.monster?.element);
    let ok = await loaded;
    if (run !== getRun()) return false;
    if (preview && !ok) return false; // 保存済みURLが届いたらそちらで再試行
    if (!ok) ok = await loadBirthImage(data.monster_url);
    while (!ok && run === getRun()) {
      await new Promise((resolve) => {
        imageRetry = resolve;
        renderControls();
      });
      if (run !== getRun()) return false;
      imageRetry = null;
      renderControls();
      ok = await loadBirthImage(data.monster_url);
    }
    if (run !== getRun()) return false;
    await playBirth(run);
    return run === getRun();
  }

  // 誕生の演出。テーマの演出(window.themeFx.birth)があればまかせ、なければすぐ s4 にする
  async function playBirth(run) {
    const fx = window.themeFx;
    if (!fx || typeof fx.birth !== "function") {
      sound("crack");
      // CSS のカードの登場(0.5秒あと)に合わせる。前奏のある誕生の音は その分 早く(0.5秒より長い前奏は すぐ鳴らす)
      const lead = window.sfx && window.sfx.birthLeadMs ? window.sfx.birthLeadMs() : 0;
      setTimeout(() => sound("fanfare"), Math.max(0, 500 - lead));
      await setScene("s4", { instant: true });
      // CSS のカードの登場が終わるまで待つ(終わってからスマホに絵を見せるため)
      return new Promise((resolve) => setTimeout(resolve, CSS_BIRTH_MS));
    }
    let shown = false;
    const showCard = () => {
      if (shown || run !== getRun()) return;
      shown = true;
      renderScene("s4");
    };
    try {
      await fx.birth(showCard, fusionScreen.limitLevel);
    } catch (e) {
      console.error("テーマの演出に失敗しました", e);
    }
    showCard();   // テーマが呼ばなかった・失敗したときも、かならずカードは見せる
  }

  return {
    show, updateDetails, showDemoCard, clearImage, cancel,
    get retry() { return imageRetry; },
  };
}
