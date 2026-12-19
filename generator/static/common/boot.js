// モンじゃん! 大画面の起動(各画面のスクリプト・core.js・dev.js のあとに読む)

async function loadInfo() {
  try {
    const info = await fetchJson("/api/info");
    el("phone-url").textContent = info.phone_url;
    setPhoneStatus(info.phone_connected);
  } catch (e) {
    el("phone-url").textContent = "(読めませんでした)";
  }
}

// スタッフ操作の「カード作成のみ」(/?staff=make。staff-host.js)。目印と 引き継ぎが そろわなければ 通常の タイトルへ 移るので ここで 止める
if (typeof staffGen === "undefined" || staffGen.boot()) {
  loadThemes();
  showAutoplay();
  captureScreen.loadAnimals().then(() => {
    if (params.get("demo")) runDemo();
    // ほかのページの 開発者メニューから 引き継いだ 見本の表示・演出(1回だけ。自動開始と 同時には 走らせない)
    else if (runDevHandoff()) { /* 実行した */ }
    // 通しの自動プレイの途中(バトルのタイトルから来た)・ページの「テストプレイ」(?autotest=1)
    else if (readAutoplay().on) runAutoplayStep();
    else if (params.get("autotest")) playTestRun();
  });
  if (params.get("dev")) toggleDev(true);   // 確認用:?dev=1 で開発者メニューを開いた状態にする
  renderScene("s1");
  if (!params.get("demo")) {
    loadInfo();
    connectPc();
  }
}
