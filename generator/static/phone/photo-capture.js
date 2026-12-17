import { renderAnimalSummary, selectedAnimal } from "./animal-picker.js";
import { moodLabel, selectedMood } from "./mood-picker.js";
import { toJpeg, uploadPhoto } from "./photo.js";

// 撮影時点の動物・系統と、確認に使ったJPEGをひとまとまりで送る。
export function initPhotoCapture({ showView, showError, onSent }) {
  const preview = el("confirm-img");
  let pendingPhoto = null;
  let sending = false;

  function clearPreview() {
    if (pendingPhoto) URL.revokeObjectURL(pendingPhoto.url);
    pendingPhoto = null;
    preview.removeAttribute("src");
  }

  function showConfirm(blob, animal, mood) {
    clearPreview();
    const url = URL.createObjectURL(blob);
    preview.src = url;
    renderAnimalSummary(animal, el("confirm-animal-art"), el("confirm-animal-name"));
    const label = moodLabel(mood);
    el("confirm-mood").textContent = label;
    el("confirm-mood").classList.toggle("hidden", !label);
    showView("view-confirm", { curtain: true });
    pendingPhoto = { blob, animal, mood, url };
    sending = false;
  }

  el("camera").addEventListener("change", async (ev) => {
    const file = ev.target.files?.[0];
    ev.target.value = "";   // 同じ写真でも選び直せるようにする
    if (!file) return;

    const animal = selectedAnimal;
    const mood = selectedMood;
    try {
      const blob = await toJpeg(file);
      showConfirm(blob, animal, mood);
    } catch (e) {
      showError(e.message);
    }
  });

  el("btn-send").addEventListener("click", async () => {
    if (!pendingPhoto || sending) return;
    sending = true;
    // 切り替え時にプレビューが片づいても、送信する写真は保持する。
    const photo = pendingPhoto;
    showView("view-sending", { curtain: true });
    try {
      await uploadPhoto(photo);
      onSent();
    } catch (e) {
      showError(e.message);
    } finally {
      sending = false;
    }
  });

  return { clearPreview };
}
