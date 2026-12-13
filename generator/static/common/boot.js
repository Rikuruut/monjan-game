// モンじゃん! 大画面の起動(shared.js・core.js・dev.js のあとに読む)

async function loadInfo() {
  try {
    const info = await fetchJson("/api/info");
    el("phone-url").textContent = info.phone_url;
    setPhoneStatus(info.phone_connected);
  } catch (e) {
    el("phone-url").textContent = "(読めませんでした)";
  }
}

// 動物のアイコン(写真が届いたときの「とどいたもの」)。名前生成テストの 動物の一覧は 共通パネル(dev-menu/services.js)が 自分で読む
async function loadAnimals() {
  try {
    const data = await fetchJson("/api/animals");
    animalIcons = data.icons || {};
    defaultAnimalIcon = data.default_icon || defaultAnimalIcon;
    animalImages = {};
    for (const category of data.categories || []) {
      for (const animal of category.animals || []) if (animal.image) animalImages[animal.name] = animal.image;
    }
    if (state.animal) showAnimalIcon(state.animal);
  } catch (e) { /* アイコンがなくても動くので無視 */ }
}

loadThemes();
showAutoplay();
loadAnimals().then(() => {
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
