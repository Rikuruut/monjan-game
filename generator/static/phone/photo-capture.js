import { renderAnimalSummary, selectedAnimal } from "./animal-picker.js";
import { moodLabel, selectedMood } from "./mood-picker.js";
import { toJpeg, uploadPhoto } from "./photo.js";

// 撮影時点の動物・系統と、確認に使ったJPEGをひとまとまりで送る。
// 大画面が 前の子の 体験の とちゅうで 受け取れないとき(2026年12月18日。design/staff-menu-review.md の 高1)は、
// 写真を 残したまま 確認の 画面へ もどし「おわったら もういちど おくってね」を 出す(撮り直さずに「おくる!」で 送り直せる)
export function initPhotoCapture({ showView, showError, onSent }) {
  const preview = el("confirm-img");
  const busyNote = el("confirm-busy");
  const waitingText = busyNote.cloneNode(true);
  let pendingPhoto = null;
  let sending = false;
  let lastSent = null;   // 最後に 送れた 写真(PC が あとから 受け取らなかったと 知らせたときに もどす)
  const earlyRejected = new Set();   // 送信の 返事より 先に 届いた「受け取らなかった」の 知らせ(送っている あいだだけ 覚える)

  function clearPreview() {
    if (pendingPhoto) URL.revokeObjectURL(pendingPhoto.url);
    pendingPhoto = null;
    preview.removeAttribute("src");
  }

  function showConfirm(blob, animal, mood, { busy = false, offline = false } = {}) {
    clearPreview();
    const url = URL.createObjectURL(blob);
    preview.src = url;
    renderAnimalSummary(animal, el("confirm-animal-art"), el("confirm-animal-name"));
    const label = moodLabel(mood);
    el("confirm-mood").textContent = label;
    el("confirm-mood").classList.toggle("hidden", !label);
    if (offline) busyNote.textContent = "おおきな がめんを たしかめてね。しゃしんが でていなければ もういちど おくってね";
    else busyNote.replaceChildren(...waitingText.cloneNode(true).childNodes);
    busyNote.classList.toggle("hidden", !busy && !offline);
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
      lastSent = null;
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
    earlyRejected.clear();
    try {
      const data = await uploadPhoto(photo);
      const photoId = data.photo_id || "";
      if (photoId && earlyRejected.has(photoId)) {
        // PC の 断りが 返事より 先に 届いていた
        earlyRejected.clear();
        showConfirm(photo.blob, photo.animal, photo.mood, { busy: true });
        return;
      }
      lastSent = { photoId, blob: photo.blob, animal: photo.animal, mood: photo.mood };
      onSent();
    } catch (e) {
      if (e.busy) showConfirm(photo.blob, photo.animal, photo.mood, { busy: true });
      else showConfirm(photo.blob, photo.animal, photo.mood, { offline: true });
    } finally {
      sending = false;
      earlyRejected.clear();
    }
  });

  /** PC が 届いた 写真を 受け取らなかった(サーバーの photo_rejected)。自分の 写真なら 確認の 画面へ もどして true */
  function onRejected(photoId) {
    if (!photoId) return false;
    if (sending && (!lastSent || lastSent.photoId !== photoId)) {
      earlyRejected.add(photoId);   // 送信の 返事を 待っている(返事が 来たら 照らす)
      return false;
    }
    if (!lastSent || lastSent.photoId !== photoId) return false;
    const photo = lastSent;
    lastSent = null;
    showConfirm(photo.blob, photo.animal, photo.mood, { busy: true });
    return true;
  }

  /** 撮影の 合図で 新しく 撮り始める(前の 写真は もう もどさない) */
  function forget() {
    lastSent = null;
  }

  return { clearPreview, onRejected, forget };
}
