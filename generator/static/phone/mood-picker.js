// 同じ動物で戻ったときは選んだ系統を残し、動物が変わったらおすすめを選び直す。
import { renderAnimalSummary } from "./animal-picker.js";

let moodList = [];
export let selectedMood = "";
let moodAnimal = "";

export function resetMood() {
  moodAnimal = "";
}

export function setMoods(moods) {
  moodList = moods;
  const list = el("mood-list");
  list.innerHTML = "";
  moodList.forEach((mood) => {
    const tile = document.createElement("button");
    tile.type = "button";
    tile.className = "mood-tile";
    tile.dataset.mood = mood.key;

    const icon = document.createElement("span");
    icon.className = "mood-icon";
    icon.textContent = mood.icon;

    const text = document.createElement("span");
    text.className = "mood-text";
    const label = document.createElement("span");
    label.className = "mood-label";
    label.textContent = mood.label;
    const note = document.createElement("span");
    note.className = "mood-note";
    note.textContent = mood.note;
    text.append(label, note);

    const badge = document.createElement("span");
    badge.className = "mood-badge";
    badge.textContent = "おすすめ";

    const check = document.createElement("span");
    check.className = "pick-check";
    check.setAttribute("aria-hidden", "true");

    tile.append(icon, text, badge, check);
    tile.addEventListener("click", () => selectMood(mood.key, true));
    list.appendChild(tile);
  });
}

export function prepareMood(animal) {
  const label = el("mood-animal-name");
  renderAnimalSummary(animal.name, el("mood-animal-art"), label);
  label.style.setProperty("--len", Math.max(6, [...label.textContent].length));

  const recommended = moodList.some(m => m.key === animal.mood) ? animal.mood : (moodList[0]?.key ?? "");
  document.querySelectorAll(".mood-tile").forEach((tile) => {
    tile.classList.toggle("is-recommended", tile.dataset.mood === recommended);
  });
  if (moodAnimal !== animal.name || !selectedMood) {
    moodAnimal = animal.name;
    selectMood(recommended, false);
  }
}

// pop:選んだ瞬間の はずみを出すか
function selectMood(key, pop) {
  selectedMood = key;
  document.querySelectorAll(".mood-tile").forEach((tile) => {
    const on = tile.dataset.mood === key;
    tile.classList.toggle("is-selected", on);
    tile.setAttribute("aria-pressed", String(on));
    if (on && pop) replayAnimation(tile, "is-popping");
  });
}

export function moodLabel(key) {
  const mood = moodList.find((m) => m.key === key);
  return mood ? mood.label : "";
}
