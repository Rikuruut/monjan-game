// 大画面の撮影待ち(s1)と合体確認(s2)。場面の切りかえと合体開始は core.js が担当する。
const captureScreen = (() => {
  function headlineFor(scene) {
    if (scene === "s1") return "スマホで しゃしんを とってね";
    return "しゃしん × " + (state.animal || "どうぶつ") + " = ?";
  }

  function buttonsFor(scene) {
    if (scene === "s1") return { left: null, center: { label: "スマホで とる", action: requestCapture }, right: null };
    return {
      left: { label: "とりなおす", action: requestCapture },
      center: { label: "がったい!", action: startFusion },
      right: null,
    };
  }

  async function requestCapture() {
    if (manualPlayHooks && manualPlayHooks.capture()) return;
    try {
      const data = await fetchJson("/api/capture-request", { method: "POST" });
      if (data.ok) {
        toast("スマホを みてね!");
        if (state.scene !== "s1") setScene("s1");
      } else {
        toast("スマホが つながっていないよ");
        showDevError(data.error || "合図を送れませんでした");
      }
    } catch (e) {
      toast("つうしんに しっぱいしたよ");
      showDevError("通信に失敗しました: " + e.message);
    }
  }

  let animalIcons = {};
  let defaultAnimalIcon = "🐾";
  let animalImages = {};

  async function loadAnimals() {
    try {
      const data = await fetchJson("/api/animals");
      animalIcons = data.icons || {};
      defaultAnimalIcon = data.default_icon || defaultAnimalIcon;
      animalImages = {};
      for (const category of data.categories || []) {
        for (const animal of category.animals || []) if (animal.image) animalImages[animal.name] = animal.image;
      }
      // 一覧より写真が先に届いたときも、動物の絵に切りかえる。
      if (state.animal) showAnimalIcon(state.animal);
    } catch (e) { /* アイコンがなくても動くので無視 */ }
  }

  function iconFor(animal) {
    return animalIcons[animal] || (animal ? defaultAnimalIcon : "");
  }

  // スマホの動物えらびと同じ絵を使う。読み込めなければ絵文字に戻す。
  function showAnimalIcon(animal, fallback = "") {
    const box = el("animal-icon");
    const emoji = () => { box.textContent = iconFor(animal) || fallback; };
    const src = animal ? animalImages[animal] : "";
    if (!src) { emoji(); return; }
    const img = document.createElement("img");
    img.className = "orb-animal-img";
    img.alt = "";
    img.draggable = false;
    img.addEventListener("error", () => { if (img.parentNode === box) emoji(); });
    img.src = src;
    box.replaceChildren(img);
  }

  function showAnimalName(moodLabel) {
    el("animal-name").textContent = [moodLabel, state.animal].filter(Boolean).join(" ") || "どうぶつ";
  }

  function showPhoto(url, { moodLabel, visible = true, fallback = "" } = {}) {
    el("photo").src = url;
    showAnimalIcon(state.animal, fallback);
    showAnimalName(moodLabel);
    stage.classList.toggle("has-photo", visible);
    stage.classList.toggle("has-animal", visible);
  }

  function receivePhoto(msg) {
    state.photoId = msg.photo_id;
    state.animal = msg.animal || "";
    state.mood = msg.mood || "";   // 英字のまま(表示の mood_label・動物から 推しはからない。前の子の値を 残さない)
    showPhoto(msg.photo_url + "?t=" + Date.now(), { moodLabel: msg.mood_label });
  }

  // 撮り直しでは写真を残し、ゲームを最初からやり直すときだけ消す。
  function clearPhoto() {
    el("photo").removeAttribute("src");
    showAnimalIcon("");
    el("animal-name").textContent = "どうぶつ";
    stage.classList.remove("has-photo", "has-animal");
  }

  return { headlineFor, buttonsFor, loadAnimals, receivePhoto, showPhoto, showAnimalName, clearPhoto };
})();
