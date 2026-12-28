// 消音のボタン(#mute。えらぶ画面と スマホの版で 共通)。
// バトルの画面と 同じ値を 同じタブのあいだ使う(battle/src/audio/soundSettings.ts と 同じ キー・形)
(() => {
  const SOUND_KEY = "monjan-sound-v1";
  const settings = { enabled: true, bgm: 0.55, sfx: 0.9 };
  try { Object.assign(settings, JSON.parse(sessionStorage.getItem(SOUND_KEY))); } catch (e) { /* 読めなければ 音あり */ }
  const mute = document.getElementById("mute");

  function show() {
    mute.setAttribute("aria-pressed", String(!settings.enabled));
    mute.textContent = settings.enabled ? "音あり" : "音なし";
  }
  // タブを かくしているあいだは 鳴らさない
  function apply() {
    if (window.sfx) window.sfx.setUserMuted(document.hidden || !settings.enabled);
  }
  show();
  document.addEventListener("visibilitychange", apply);
  mute.addEventListener("click", (ev) => {
    settings.enabled = !settings.enabled;
    try { sessionStorage.setItem(SOUND_KEY, JSON.stringify(settings)); } catch (e) { /* 残せなくても 切りかわる */ }
    apply();
    show();
    if (ev.detail) mute.blur();   // マウスで押したあとの Enter を ゲームに返す
  });
  mute.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") ev.stopPropagation(); });
})();
