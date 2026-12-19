// 効果音(Howler.js)。どのテーマでも使う。core.js より前に読む
//
//   window.sfx.play("press") のように鳴らす。音の名前とファイルは下の SOUNDS。
//   音のファイルは static/sounds/ にある(今は仮の音。素材が決まったら、同じ名前のファイルを置きかえる)。
//   ?sound=0 を付けると鳴らさない。Howler が読めないときも、何もしないだけで画面は動く。
//   消音・BGM と 効果音の 大きさは バトルの 音の操作・F2 の ゲーム設定と 同じ 値を 同じタブの あいだ 使う
//   (sessionStorage の monjan-sound-v1。battle/src/audio/soundSettings.ts。2026年12月18日。ページを 移っても もどらない)。
//   この ページの 音量は バトルの 既定(BGM 55%・効果音 90%)を 1倍として かける
//
// ※ ブラウザは、画面を一度も押していないうちは音を鳴らさない(自動再生の制限)。
//   展示ではボタン(キー)を押してから音が出る流れなので、ふつうは困らない。
//   キオスク(--autoplay-policy=no-user-gesture-required)では、ページを開いたらすぐ鳴る。
//
// BGM(BGM の定数)は、ページを開いたらくり返し流す。止められたときは、最初の操作のあとに鳴らす。
//
// がったい中の BGM(FUSION_BGMS)は、window.sfx.fusionBgm(true) から false までくり返し流す(core.js が場面 s3 で呼ぶ)。
//   そのあいだ、いつもの BGM は BGM_DUCK_VOLUME まで小さくする。
//   どれを流すかは開発者メニューで選ぶ(window.sfx.setFusionBgm(番号)。0 は流さない)。選んだ番号はこのブラウザに残す。

(() => {
  // lab:効果音ラボの音(2026年11月18日に依頼者が聴いて選んだ)。static/sfx/ に置き、再配布禁止なので Git に入れない(会場の PC にだけ置く)。
  //   読めたら lab を labVolume で鳴らし、読めなければ src の仮の音。どれが どの音かは static/sounds/README.md
  // maxMs:長い音は 頭から この長さだけ鳴らし、終わりの LAB_FADE_MS で消す
  // 通常のSEはK特性の120ms最大値で -16 dB 前後、連打・操作・環境音は控えめにする。
  const SOUNDS = {
    press:   { src: "/static/sounds/press.wav",   volume: 0.357, lab: "/static/sfx/decision34.mp3", labVolume: 0.563 },   // ボタンを押した
    tick:    { src: "/static/sounds/tick.wav", lab: "/static/sfx/cue-tick.wav", labVolume: 0.7, volume: 0.685 },   // ひびが増えた・進み具合が上がった
    crack:   { src: "/static/sounds/crack.wav", lab: "/static/sfx/cue-crack.wav", labVolume: 0.549, volume: 0.299 },   // 割れる・ひらく(誕生の瞬間)
    fanfare: { src: "/static/sounds/fanfare.wav", volume: 0.385 },   // モンスターが生まれた
    // がったい中の嵐(fusion のテーマ。2026年11月16日。仮の音は tools/make_storm_sounds.py で合成)
    thunder: { src: "/static/sounds/thunder.wav", volume: 0.426 },   // 落雷
    rumble:  { src: "/static/sounds/rumble.wav",  volume: 0.478 },   // 遠くの稲光(ゴロゴロ)
    gust:    { src: "/static/sounds/gust.wav",    volume: 0.161, lab: "/static/sfx/wind2.mp3", labVolume: 0.488, maxMs: 2500 },   // 突風(wind2 は83秒あるので頭だけ)
    zap:     { src: "/static/sounds/zap.wav",     volume: 0.334, lab: "/static/sfx/decision15.mp3", labVolume: 0.707 },  // 連打で 雷パワーを ためる(たまるほど 高く鳴らす)
    // がったい中の 連打の 短い打音(2026年12月14日。design/fusion-wait-04.md の ④B。tools/make_tap_sound.py で 合成した 約90ms の「カッ・ポッ」)。
    // zap(decision15)は 約450ms 残り、毎秒6〜8回の 連打で 余韻が 重なっていた。core.js の tapPower が 読めていれば こちら・
    // まだ / 読めなければ zap(?eggpress=0 でも zap)。maxMs は 付けない(LAB_FADE_MS の 700ms で 頭から 消えてしまう)
    tap:     { src: "/static/sounds/fusion_tap.wav", volume: 0.562 },
    // 効果音ラボの素材を重ねたゲーム用SE。素材がない環境では合成音を使用。
    mashClear1: { src: "/static/sounds/mash_clear_1.wav", lab: "/static/sfx/mash_clear_1.wav", labVolume: 0.312, volume: 0.274 },
    mashClear2: { src: "/static/sounds/mash_clear_2.wav", lab: "/static/sfx/mash_clear_2.wav", labVolume: 0.297, volume: 0.258 },
    mashClear3: { src: "/static/sounds/mash_clear_3.wav", lab: "/static/sfx/mash_clear_3.wav", labVolume: 0.294, volume: 0.274 },
    mashClear4: { src: "/static/sounds/mash_clear_4.wav", lab: "/static/sfx/mash_clear_4.wav", labVolume: 0.275, volume: 0.27 },
    limitBreak: { src: "/static/sounds/mash_clear_4.wav", lab: "/static/sfx/limit_break.wav", labVolume: 0.321, volume: 0.303 },
    mashMax:    { src: "/static/sounds/mash_max.wav", lab: "/static/sfx/mash_max.wav", labVolume: 0.394, volume: 0.251 },
  };
  const LAB_FADE_MS = 700;
  // 嵐の環境音(雨と風。くり返し)。window.sfx.storm(大きさ) で流す・0 で止める。
  // がったい中の BGM(FUSION_BGM_VOLUMES)の上に重ねるので、大きさは stormMaxVolume を上限に その割合
  const STORM = { src: "/static/sounds/storm.wav", lab: "/static/sfx/thunderstorm1.mp3" };
  let stormMaxVolume = 0.39; // 雨風は -31 LUFS。予備の storm.wav は録音より約12dB大きい。
  // 通常の撮影曲・合体曲ともバトルの既定音量と同じ -21.5 LUFS。
  const BGM = { src: "/static/sounds/generator-bgm.mp3", volume: 0.47 };
  const BGM_DUCK_VOLUME = 0.035;

  // がったい中の BGM(番号 → ファイル)。2026年11月2日に依頼者が足した3曲
  const FUSION_BGMS = {
    1: "/static/sounds/fusion1.mp3",
    2: "/static/sounds/fusion2.mp3",
    3: "/static/sounds/fusion3.mp3",
  };
  const FUSION_BGM_VOLUMES = { 1: 0.391, 2: 0.543, 3: 0.286 };
  const DEFAULT_FUSION_BGM = 1;
  const FUSION_BGM_KEY = "monjan-fusion-bgm";   // localStorage。開発者メニューで選んだ番号
  const FADE_MS = 600;   // BGM の切りかえのフェード

  // 誕生の音(play("fanfare") で鳴る音。番号 → ファイル)。0 は いままでの仮の音。
  // 1〜3 は tools/make_birth_sounds.py で合成した案(2026年11月26日)。開発者メニューで選び、localStorage に残す
  const BIRTH_SES = {
    0: { src: "/static/sounds/fanfare.wav", volume: 0.385, label: "いまの音" },
    1: { src: "/static/sounds/birth_fanfare.wav", volume: 0.518, label: "案1 ファンファーレ" },
    2: { src: "/static/sounds/birth_chiptune.wav", volume: 0.385, label: "案2 ピコピコ" },
    3: { src: "/static/sounds/birth_mystic.wav", volume: 0.421, label: "案3 ふしぎ" },
    // 4・5 は 案2 の流れを たんじょうのもり の音色にしたもの(2026年11月26日)
    4: { src: "/static/sounds/birth_forest.wav", volume: 0.399, label: "案4 もりのマリンバ" },
    5: { src: "/static/sounds/birth_harp.wav", volume: 0.411, label: "案5 まほうのハープ" },
    // 6 は 依頼者が Suno で作った「光が立ちのぼって 明るい和音で終わる」音(2026年11月27日)。約5秒。
    // 前奏(上がっていく ヒュー)が 約1.25秒あり、そこで メインの和音が鳴る(波形を測った。1.22〜1.25秒で立ち上がり、1.35秒で いちばん大きい)。
    // leadMs:前奏の長さ。鳴らす側(effects.js の birth)は 卵が割れる瞬間より これだけ前に鳴らし、割れる瞬間に メインの音を合わせる
    6: { src: "/static/sounds/birth_light.mp3", volume: 0.476, label: "光の誕生", leadMs: 1250 },
  };
  const DEFAULT_BIRTH_SE = 6;
  // 既定を 6 にしたので、前に選んだ番号(monjan-birth-se)は読まない(2026年11月27日)
  const BIRTH_SE_KEY = "monjan-birth-se-v2";

  function readBirthNumber() {
    try {
      const value = localStorage.getItem(BIRTH_SE_KEY);
      if (value !== null && BIRTH_SES[value]) return Number(value);
    } catch (e) { /* 読めなければ既定の音 */ }
    return DEFAULT_BIRTH_SE;
  }

  function readFusionNumber() {
    try {
      const value = localStorage.getItem(FUSION_BGM_KEY);
      if (value === "0" || FUSION_BGMS[value]) return Number(value);
    } catch (e) { /* 読めなければ既定の曲 */ }
    return DEFAULT_FUSION_BGM;
  }

  const muted = new URLSearchParams(location.search).get("sound") === "0";

  // 同じタブの 音の設定(battle/src/audio/soundSettings.ts と 同じ キー・形)。最初の 音より 前に 読む
  const SOUND_SETTINGS_KEY = "monjan-sound-v1";
  const DEFAULT_LEVELS = { bgm: 0.55, sfx: 0.9 };
  function readLevel(value, fallback) {
    return typeof value === "number" && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback;
  }
  function readSoundSettings() {
    try {
      const value = JSON.parse(sessionStorage.getItem(SOUND_SETTINGS_KEY) || "null");
      if (value && typeof value === "object") {
        return {
          enabled: value.enabled !== false,
          bgm: readLevel(value.bgm, DEFAULT_LEVELS.bgm),
          sfx: readLevel(value.sfx, DEFAULT_LEVELS.sfx),
        };
      }
    } catch (e) { /* 読めなければ 既定 */ }
    return { enabled: true, ...DEFAULT_LEVELS };
  }
  const soundSettings = readSoundSettings();
  const userMuted = !soundSettings.enabled;                     // バトル・F2 で 消音にした
  const bgmScale = soundSettings.bgm / DEFAULT_LEVELS.bgm;      // くり返す音(BGM・がったい中の曲・雨風)に かける
  const sfxScale = soundSettings.sfx / DEFAULT_LEVELS.sfx;      // 効果音に かける
  const bgmVol = (v) => Math.min(1, v * bgmScale);
  const sfxVol = (v) => Math.min(1, v * sfxScale);
  const howls = {};
  const usingLab = {};   // 名前 → lab の音で鳴らしているか(maxMs で切るのは lab だけ)

  // lab の音を読み、読めなければ src の仮の音に差しかえる(options は Howl にそのまま渡す)
  function loadWithFallback(conf, options, onReplace) {
    if (!conf.lab) return { howl: new Howl({ src: [conf.src], ...options }), lab: false };
    const howl = new Howl({ src: [conf.lab], ...options, volume: conf.labVolume ?? options.volume });
    howl.once("loaderror", () => {
      console.warn("[モンじゃん！ SE] 効果音を読みこめませんでした(仮の音で鳴らします):", conf.lab);
      onReplace(new Howl({ src: [conf.src], ...options }));
    });
    return { howl, lab: true };
  }

  let bgm = null;
  if (window.Howl && !muted) {
    for (const [name, conf] of Object.entries(SOUNDS)) {
      const loaded = loadWithFallback(conf, { volume: conf.volume, preload: true }, (howl) => {
        howls[name] = howl;
        usingLab[name] = false;
      });
      howls[name] = loaded.howl;
      usingLab[name] = loaded.lab;
    }
    // html5:ファイルを全部読んで変換し終わるのを待たず、読みながら鳴らす(ページを移ってから鳴るまでが遅かった)
    bgm = new Howl({ src: [BGM.src], volume: bgmVol(BGM.volume), loop: true, html5: true, autoplay: true });
    // 自動再生を止められたら、最初の操作のあとに鳴らす(Howler の README の書き方)
    bgm.once("playerror", () => bgm.once("unlock", () => bgm.play()));
  }
  // 消音(バトル・F2 で 切った):Howler の 全体を 消す(合成の 連打音 chargeHit も Howler の 出口を 通るので 消える)
  if (window.Howler && userMuted) Howler.mute(true);

  // 誕生の音:選んでいる案で fanfare を差しかえる(呼び出す側は play("fanfare") のまま)
  let birthNumber = readBirthNumber();
  function loadBirthSe() {
    if (!window.Howl || muted) return;
    const conf = BIRTH_SES[birthNumber];
    howls.fanfare = new Howl({ src: [conf.src], volume: conf.volume, preload: true });
    usingLab.fanfare = false;
  }
  loadBirthSe();

  let fusionNumber = readFusionNumber();
  let fusionOn = false;
  let fusionHowl = null;

  // 音量を変える。鳴っていればフェード、まだ鳴っていなければ次に鳴るときの音量にする
  function fadeTo(howl, volume) {
    if (howl.playing()) howl.fade(howl.volume(), volume, FADE_MS);
    else howl.volume(volume);
  }

  function startFusionBgm() {
    const src = FUSION_BGMS[fusionNumber];
    if (!bgm || !src) return;
    fusionHowl = new Howl({ src: [src], volume: 0, loop: true, html5: true });
    fusionHowl.play();
    fusionHowl.fade(0, bgmVol(FUSION_BGM_VOLUMES[fusionNumber] ?? FUSION_BGM_VOLUMES[DEFAULT_FUSION_BGM]), FADE_MS);
  }

  function stopFusionBgm() {
    const howl = fusionHowl;
    fusionHowl = null;
    if (!howl) return;
    duckedLoops = duckedLoops.filter(({ h }) => h !== howl);
    howl.fade(howl.volume(), 0, FADE_MS);
    howl.once("fade", () => howl.unload());
  }

  // がったい中の BGM が流れているあいだだけ、いつもの BGM を小さくする(「なし」のときは下げない)
  function duckBgm() {
    fadeTo(bgm, bgmVol(fusionHowl ? BGM_DUCK_VOLUME : BGM.volume));
  }

  // 嵐の環境音。最初に使うときに作る(嵐のないテーマでは 読みこまない)
  let stormHowl = null;
  let stormVolume = 0;
  function setStorm(level) {
    if (!bgm) return;
    const target = bgmVol(Math.max(0, Math.min(1, level)) * stormMaxVolume);
    if (target === stormVolume) return;
    if (target > 0 && !stormHowl) {
      // 読めなかったら 仮の音に差しかえ、そのときの大きさで流しなおす
      stormHowl = loadWithFallback(STORM, { volume: 0, loop: true }, (howl) => {
        stormHowl = howl;
        stormVolume *= 0.095 / stormMaxVolume;
        stormMaxVolume = 0.095;
        if (stormVolume > 0) {
          howl.play();
          howl.fade(0, stormVolume, FADE_MS);
        }
      }).howl;
    }
    if (!stormHowl) return;
    if (target > 0 && !stormHowl.playing()) stormHowl.play();
    stormHowl.fade(stormHowl.volume(), target, target > stormVolume ? 1200 : FADE_MS);
    if (target === 0) {
      stormHowl.once("fade", () => { if (stormVolume === 0) stormHowl.stop(); });
    }
    stormVolume = target;
  }

  // 誕生の「静寂」(2026年12月13日。themes/fusion/effects.js の birth):くり返し流れている音(BGM・がったい中の曲・雨風)だけを
  // 一時的に DUCK_RATIO まで小さくする。効果音・誕生の音(fanfare)は そのまま。
  // 戻すときは、まだ絞った音量のままの音だけ 元へ(割れる瞬間に core.js が BGM を戻し・がったい中の曲を消していれば 何もしない)
  const DUCK_RATIO = 0.015;
  let duckedLoops = [];
  function duckLoops(on) {
    if (on) {
      if (duckedLoops.length) return;
      // 雨風は stopShows ですでに停止に向けてフェード中。その音量は上書きしない。
      duckedLoops = [bgm, fusionHowl]
        .filter((h) => h && h.playing())
        .map((h) => ({ h, vol: h.volume(), low: h.volume() * DUCK_RATIO }));
      duckedLoops.forEach(({ h, vol, low }) => h.fade(vol, low, 420));
      return;
    }
    duckedLoops.forEach(({ h, vol, low }) => {
      if (h.state() === "loaded" && h.playing() && Math.abs(h.volume() - low) < 0.01) h.fade(h.volume(), vol, 600);
    });
    duckedLoops = [];
  }

  // 連打の上音は既存の短い打音と重ねる。Howlerの出力を通して消音と音量を共有。
  const chargeVoices = new Set();
  function chargeHit(ratio, releaseMs) {
    const ctx = window.Howler?.ctx;
    if (muted || userMuted || sfxScale <= 0 || ctx?.state !== "running" || !Howler.masterGain) return;
    const now = ctx.currentTime;
    function tone(hz, end, length, level, delay = 0) {
      if (chargeVoices.size >= 24) return;
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      const t = now + delay;
      osc.frequency.setValueAtTime(hz, t);
      osc.frequency.exponentialRampToValueAtTime(end, t + length);
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(level * sfxScale, t + .006);
      env.gain.exponentialRampToValueAtTime(.0001, t + length);
      osc.connect(env).connect(Howler.masterGain);
      chargeVoices.add(osc);
      osc.onended = () => { chargeVoices.delete(osc); osc.disconnect(); env.disconnect(); };
      osc.start(t);
      osc.stop(t + length);
    }
    if (ratio === 1) {
      const at = releaseMs / 1000;
      tone(225, 53, .44, .23, at);
      [523, 659, 784, 1047, 1319].forEach((hz, i) => {
        tone(hz, hz, .66, .093, at + i * .045);
        tone(hz * 2, hz * 2, .32, .025, at + i * .045);
      });
      return;
    }
    const step = Math.ceil(ratio * 5) - 1;
    const note = [392, 494, 587, 784, 880][step];
    tone(note * (step < 2 ? 1.4 : 1), note, .115, .105);
    if (step >= 1) tone(note * 2, note * 2, .125, .035);
    if (step >= 2) tone(note * 1.5, note * 1.5, .19, .045, .012);
    if (step >= 3) tone(note * 3, note * 2.5, .09, .022);
    if (step === 4) {
      const rising = 620 * 2 ** ((ratio - .8) * 5);
      tone(rising, rising * 1.26, .25, .078);
    }
  }

  let clearTimer;
  let clearSound;
  function stopClearSound() {
    clearTimeout(clearTimer);
    clearSound?.stop();
    clearSound = null;
  }

  window.sfx = {
    chargeHit,
    // 読み込みが遅れた場合に、あとからまとめて鳴らさない。
    mashClear(round, releaseMs) {
      const h = howls[round === "max" ? "mashMax" : "mashClear" + round];
      if (h?.state() !== "loaded") return false;
      stopClearSound();
      clearSound = h;
      const playScaled = () => { const id = h.play(); if (sfxScale !== 1) h.volume(sfxVol(h.volume()), id); };
      if (releaseMs) clearTimer = setTimeout(playScaled, releaseMs);
      else playScaled();
      return true;
    },
    stopCharge() {
      stopClearSound();
      for (const voice of chargeVoices) voice.stop();
    },
    // くり返し流れている音を 一時的に小さくする(true)・戻す(false)
    duck(on) { duckLoops(on); },
    // rate:再生の速さ(= 音の高さ。1 がそのまま)。同じ音の くり返しに聞こえないよう、少し変えて鳴らすときに使う
    play(name, { rate = 1, volume, offset = 0 } = {}) {
      const h = howls[name];
      if (!h) return;
      const id = h.play();
      if (rate !== 1) h.rate(rate, id);
      // 演出側の強弱を、音源ごとに補正済みの基準音量へ反映する(効果音の 大きさの 設定も ここで かける)。
      if (volume !== undefined || sfxScale !== 1) {
        const base = h.volume();
        h.volume(sfxVol(base * (volume ?? 1)), id);
      }
      if (offset > 0) h.seek(offset, id);
      // 前奏を絞るときも、この再生だけを操作する(試聴や次の誕生には影響させない)。
      if (name === "fanfare") {
        const level = h.volume(id);
        return (ratio, ms) => {
          if (h.playing(id)) h.fade(h.volume(id), level * ratio, ms, id);
        };
      }
      // 長い lab の音は 頭だけ鳴らして、終わりを消して止める
      const maxMs = usingLab[name] ? SOUNDS[name].maxMs : undefined;
      if (maxMs) {
        setTimeout(() => h.fade(h.volume(id), 0, LAB_FADE_MS, id), Math.max(0, maxMs - LAB_FADE_MS));
        setTimeout(() => h.stop(id), maxMs + 50);
      }
    },
    // その音を すぐ 鳴らせるか(読みこみ済み)。まだ・失敗のときは false(Howler は 読みこみ中に play すると あとで まとめて 鳴らすので、
    // 押した瞬間の音は これで 確かめてから 鳴らす)
    ready(name) { const h = howls[name]; return !!h && h.state() === "loaded"; },
    // 嵐の環境音(雨と風)の大きさ(0〜1)。0 で フェードして止める。同じ値で何度呼んでもよい
    storm(level) { setStorm(level); },
    // がったい中の BGM を流す(true)・止める(false)。同じ値で何度呼んでもよい
    fusionBgm(on) {
      if (on === fusionOn) return;
      fusionOn = on;
      if (!bgm) return;
      if (on) startFusionBgm();
      else stopFusionBgm();
      duckBgm();
    },
    // 同じタブの 音の設定(バトル・F2 で 消音にしたか・効果音の 大きさ)。themes/fusion/effects.js の 合成の音が 合わせる
    userMuted() { return userMuted; },
    synthLevel() { return userMuted ? 0 : sfxScale; },
    birthSes: Object.entries(BIRTH_SES).map(([number, conf]) => ({ number: Number(number), label: conf.label, src: conf.src })),
    getBirthSe() { return birthNumber; },
    // いまの誕生の音の 前奏の長さ(ミリ秒。メインの音が鳴るまで。前奏のない音は 0)。?sound=0 でも同じ値を返す
    birthLeadMs() { return BIRTH_SES[birthNumber].leadMs || 0; },
    // 誕生の音を選ぶ。選んだら その場で1回 鳴らす(聴きくらべ用)
    setBirthSe(number) {
      if (!BIRTH_SES[number]) return;
      birthNumber = number;
      try { localStorage.setItem(BIRTH_SE_KEY, String(number)); } catch (e) { /* 残せなくても、このページでは切りかわる */ }
      loadBirthSe();
      const h = howls.fanfare;
      if (h) {
        if (h.state() === "loaded") h.play();
        else h.once("load", () => h.play());
      }
    },
    fusionBgmNumbers: Object.keys(FUSION_BGMS).map(Number),
    getFusionBgm() { return fusionNumber; },
    // がったい中の BGM を選ぶ(0 は流さない)。流している最中なら、その場で切りかえる
    setFusionBgm(number) {
      if (number !== 0 && !FUSION_BGMS[number]) return;
      fusionNumber = number;
      try { localStorage.setItem(FUSION_BGM_KEY, String(number)); } catch (e) { /* 残せなくても、このページでは切りかわる */ }
      if (fusionOn && bgm) {
        stopFusionBgm();
        startFusionBgm();
        duckBgm();
      }
    },
  };
})();
