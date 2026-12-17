// 動物えらび。撮影の合図ごとにカテゴリを閉じ、先頭の動物を選び直す。
let animalCategories = [];
const animalsByName = new Map();
export let selectedAnimal = "";

export function setAnimals(categories) {
  animalCategories = categories;
  animalsByName.clear();
  for (const category of categories) {
    for (const animal of category.animals) {
      animalsByName.set(animal.name, { ...animal, category: category.id });
    }
  }
  buildPicker();
}

// 「おまかせ」が止まるまで系統えらびに進ませない。
export function animalForMood() {
  return rollTimer ? null : animalsByName.get(selectedAnimal);
}

// 系統えらびと写真確認は、同じ動物の絵・カテゴリ色・表示名を使う。
export function renderAnimalSummary(name, art, label) {
  const animal = animalsByName.get(name);
  art.replaceChildren();
  if (animal) art.appendChild(buildArt(animal));
  art.dataset.cat = animal?.category ?? "";
  label.textContent = animal ? animal.label : name;
}

function buildPicker() {
  const list = el("pick-list");
  list.innerHTML = "";
  list.appendChild(buildRandomBand());
  animalCategories.forEach((cat) => {
    const section = document.createElement("section");
    section.className = "pick-cat";
    section.dataset.cat = cat.id;

    const head = document.createElement("button");
    head.type = "button";
    head.className = "pick-cat-head";
    head.innerHTML = '<span class="pick-cat-icon" aria-hidden="true"></span><span class="pick-cat-label"></span><span class="pick-chevron" aria-hidden="true"></span>';
    head.querySelector(".pick-cat-icon").textContent = cat.icon || "🐾";
    head.querySelector(".pick-cat-label").textContent = cat.label;
    head.addEventListener("click", () => toggleCategory(cat.id));

    const grid = document.createElement("div");
    grid.className = "pick-grid";
    cat.animals.forEach((animal) => grid.appendChild(buildTile(animal)));

    section.append(head, grid);
    list.appendChild(section);
  });
}

function buildTile(animal) {
  const tile = document.createElement("button");
  tile.type = "button";
  tile.className = "pick-tile";
  tile.dataset.name = animal.name;

  const art = document.createElement("span");
  art.className = "pick-art";
  art.appendChild(buildArt(animal));

  // 名前。字の大きさは 枠の幅と字数から CSS が決める(1行に かならず収まる。phone.css の .pick-name)
  // ※ 2026年12月1日:それまでは JS で測って横に縮めていたが、測るタイミング(画面が隠れている・字体の読みこみ前)で
  //   効かないことがあり、実機で はみ出た
  const name = document.createElement("span");
  name.className = "pick-name";
  name.textContent = animal.label;
  name.style.setProperty("--len", Math.max(3, [...animal.label].length));

  const check = document.createElement("span");
  check.className = "pick-check";
  check.setAttribute("aria-hidden", "true");

  tile.append(art, name, check);
  tile.addEventListener("click", () => {
    stopRoll();   // ルーレット中に じかに押したら そのタイルを優先
    selectAnimal(animal.name, true);
  });
  return tile;
}

// ----------------------------------------------------------------------
// おまかせ(2026年12月7日。依頼者が選んだ:47種類あると 決められない子がいるので、一覧の先頭に帯を置く)
// 押すと 下の えらんだ札が 動物を くるくる切りかえ、だんだん遅くなって 約1.5秒で止まる →
// その動物のカテゴリを開き、タイルを選んで 見える位置へ送る。API は使わない
// ----------------------------------------------------------------------
const ROLL_STEPS = 14;          // 切りかわる回数
const ROLL_FIRST_MS = 50;       // はじめの間隔
const ROLL_LAST_MS = 230;       // 最後の間隔(この間で だんだん遅くする)
let rollTimer = 0;

function buildRandomBand() {
  const section = document.createElement("section");
  section.className = "pick-cat pick-random-wrap";
  section.dataset.cat = "random";
  const head = document.createElement("button");
  head.type = "button";
  head.id = "pick-random";
  head.className = "pick-cat-head pick-random";
  head.innerHTML = '<span class="pick-cat-icon pick-dice" aria-hidden="true">🎲</span>'
    + '<span class="pick-cat-label">おまかせ!</span><span class="pick-random-spark" aria-hidden="true">✦</span>';
  head.addEventListener("click", rollRandom);
  section.appendChild(head);
  return section;
}

// 直前と ちがう動物を1つ
function pickOther(list, notName) {
  const pool = list.length > 1 ? list.filter((a) => a.name !== notName) : list;
  return pool[Math.floor(Math.random() * pool.length)];
}

function rollRandom() {
  const list = Array.from(animalsByName.values());
  if (!list.length || rollTimer) return;
  el("view-ready").classList.add("is-rolling");
  // 当たりは はじめに決める(いまの動物とは ちがうもの)
  const winner = pickOther(list, selectedAnimal);
  let shown = selectedAnimal;
  let step = 0;
  const tick = () => {
    step += 1;
    if (step >= ROLL_STEPS) {
      rollTimer = 0;
      el("view-ready").classList.remove("is-rolling");
      selectAnimal(winner.name, true);
      revealTile(winner.name);
      return;
    }
    const a = pickOther(list, shown);
    shown = a.name;
    showChosen(a);
    // 0 → 1 を 2乗で のばして、終わりほど 遅くする
    const t = step / ROLL_STEPS;
    rollTimer = setTimeout(tick, ROLL_FIRST_MS + (ROLL_LAST_MS - ROLL_FIRST_MS) * t * t);
  };
  rollTimer = setTimeout(tick, ROLL_FIRST_MS);
}

function stopRoll() {
  if (!rollTimer) return;
  clearTimeout(rollTimer);
  rollTimer = 0;
  el("view-ready").classList.remove("is-rolling");
}

// 当たった動物のカテゴリを開いて、そのタイルを 一覧の まんなかへ
function revealTile(name) {
  openCategory(animalsByName.get(name)?.category ?? "");
  const tile = document.querySelector('.pick-tile[data-name="' + CSS.escape(name) + '"]');
  if (tile) tile.scrollIntoView({ block: "center", behavior: "smooth" });
}

// 動物の絵(画像があれば画像。ないか読めないときは 絵文字の仮の絵)
function buildArt(animal) {
  if (!animal.image) return emojiArt(animal.icon);
  const img = document.createElement("img");
  img.src = animal.image;
  img.alt = "";
  img.loading = "lazy";
  img.addEventListener("error", () => img.replaceWith(emojiArt(animal.icon)));
  return img;
}

function emojiArt(icon) {
  const span = document.createElement("span");
  span.className = "pick-emoji";
  span.textContent = icon || "🐾";
  return span;
}

function toggleCategory(id) {
  const section = document.querySelector('.pick-cat[data-cat="' + id + '"]');
  const opening = !(section && section.classList.contains("is-open"));
  openCategory(opening ? id : "");
  // 開いた帯を 一覧の いちばん上へ送る(タイルが すぐ全部見えるように)
  if (opening && section) {
    const list = el("pick-list");
    list.scrollTo({ top: section.offsetTop - list.offsetTop - 2, behavior: "smooth" });
  }
}

function openCategory(id) {
  document.querySelectorAll(".pick-cat:not(.pick-random-wrap)").forEach((section) => {
    const open = section.dataset.cat === id;
    section.classList.toggle("is-open", open);
    section.querySelector(".pick-cat-head").setAttribute("aria-expanded", String(open));
  });
}

// pop:選んだ瞬間の はずみを出すか(撮影の合図で もどすときは出さない)
function selectAnimal(name, pop) {
  selectedAnimal = name;
  document.querySelectorAll(".pick-tile").forEach((tile) => {
    const on = tile.dataset.name === name;
    tile.classList.toggle("is-selected", on);
    tile.setAttribute("aria-pressed", String(on));
    if (on && pop) replayAnimation(tile, "is-popping");
  });

  // えらんだ札
  const animal = animalsByName.get(name);
  if (!animal) return;
  showChosen(animal);
  if (pop) replayAnimation(el("pick-chosen"), "is-popping");
}

// えらんだ札に 動物を出す(おまかせの ルーレットでも使う)
function showChosen(animal) {
  const art = el("pick-chosen-art");
  art.innerHTML = "";
  art.appendChild(buildArt(animal));
  el("pick-chosen-name").textContent = animal.label;
  el("pick-chosen-name").style.setProperty("--len", Math.max(6, [...animal.label].length));
  el("pick-chosen").dataset.cat = animal.category;
}

// 次の子のために、はじめの状態へもどす
// ※ 2026年12月15日:カテゴリは ぜんぶ閉じた状態で出す(依頼者:陸が開いていると その下の帯が見にくい)。
//   選んでおく動物(陸の先頭 = ライオン)は これまでどおりで、下の えらんだ札に出る
export function resetAnimals() {
  stopRoll();
  const first = animalCategories[0];
  if (!first) return;
  openCategory("");
  if (first.animals[0]) selectAnimal(first.animals[0].name, false);
  el("pick-list").scrollTop = 0;
}
