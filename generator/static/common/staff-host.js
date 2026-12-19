// 撮影ページ(/)の スタッフ操作(F2。2026年12月17日。design/staff-menu.md)。
// パネルは 共通の common/staff-menu/staff.js。ここは このページの 状態と 操作を そこへ 渡す(dev.js の あと・boot.js の 前に 読む)。
//
// - 「カード作成のみ」は バトルの タイトル → 導入 → /?staff=make で 来る。URL の 目印と 引き継ぎ(sessionStorage。30秒)が
//   そろったときだけ state.experience = "cardOnly"。そろわない(期限切れ・再読み込み・履歴の 復元)ときは 通常の タイトル(/battle/)へ。
//   体験の 種類は このページの メモリだけ(撮り直し・生成エラーの やり直しでは 変わらない)
// - F2:プレイ中は「プレイを続ける / 中断してタイトルへ」。カード作成のみの 印刷受付エラーは 対象を 固定した 画面。
//   見本・テストプレイ・通しの 自動プレイ・ページ移動中は 開かない
// - 受付が できたら /battle/?staff=card(カードゲット)へ 履歴に 残さず 移る(印刷を 頼んだ 画面へ「戻る」で 帰らない)
const staffGen = (() => {
  const staff = window.monjanStaff;
  const SCENE_LABELS = { s1: "撮影待ち", s2: "撮影確認", s3: "合体中", s4: "誕生・名前選択" };
  let leaving = false;

  function navigate(url) {
    leaving = true;
    syncPhotoGate();   // 移っているあいだは 新しい 写真を 受け取らない(core.js)
    if (window.monjanCurtain) window.monjanCurtain.leave(url, { replace: true });
    else location.replace(url);
  }

  // 起動のとき(boot.js)。続けて この ページを 動かしてよければ true
  function boot() {
    const mark = params.get("staff");
    if (!mark) return true;
    const handoff = mark === "make" && staff ? staff.handoff.take("gen", "make") : null;
    if (!handoff) {
      // 特別な 操作は くり返さず 通常の タイトルへ
      leaving = true;
      location.replace("/battle/");
      return false;
    }
    state.experience = "cardOnly";
    return true;
  }
  // ブラウザの「戻る」などで 履歴から もどってきた 特別な ページは 使わない
  window.addEventListener("pageshow", (ev) => {
    if (ev.persisted && params.get("staff")) { leaving = true; location.replace("/battle/"); }
  });

  function sample() {
    if (params.get("demo") || params.get("autotest") || readAutoplay().on || manualPlay) return true;
    if (testPlayTimers.length) return true;
    return !!state.photoId && cardOutput.cardId() === "demo";   // テストプレイの 見本
  }

  function context() {
    if (leaving || resultScreen.leaving || sample()) return null;
    if (resultScreen.makeError) {
      return { kind: "makeError", id: resultScreen.makeTarget || cardOutput.cardId(), label: "カード作成のみ ・ 印刷受付エラー" };
    }
    if (resultScreen.makeRequesting) return null;   // 受付を 待っている(数秒)
    let note = "";
    if (state.generating || activeFusion) note = "合体(生成)が 進んでいます。中断しても 生成は 止まりません。";
    else if (resultScreen.saving) note = "カードを 保存しています。中断しても 保存は 止まりません。";
    let label = (state.experience === "cardOnly" ? "カード作成のみ ・ " : "") + (SCENE_LABELS[state.scene] || "プレイ中");
    if (resultScreen.saveFailed) label += "(保存エラー)";
    return { kind: "simple", label, note };
  }

  // 中断・タイトルへ:いまの 画面の 入力・タイマー・遅れて届く 結果を 切り離して 通常の タイトルへ(生成・印刷・ファイルは 止めない・消さない)
  function toTitle() {
    window.monjanOps?.end('abort');
    cancelRunning();
    navigate("/battle/");
  }

  /** 受付けた カードを バトルの カードゲットで 見せる。できなければ 理由の 文字 */
  function showCard(outputDir) {
    if (!staff || !outputDir) return "カードを 表示できません";
    if (!staff.handoff.save("battle", "card", outputDir)) return "このブラウザでは 引き継ぎを 保存できません";
    navigate("/battle/?staff=card");
    return "";
  }

  if (staff) {
    staff.attach({
      page: "gen",
      context,
      abort: toTitle,
      toTitle,
      showCard,
      startFull: () => "このページでは 使えません",
      startMake: () => "このページでは 使えません",
      startReplay: () => "このページでは 使えません",
      // F2 を 開いているあいだは いまの子の 写真を 固定する(core.js の photoGateOpen。サーバーへ すぐ 知らせる)
      onOpenChange: () => syncPhotoGate(),
    });
  }

  return {
    boot, showCard,
    get leaving() { return leaving; },
  };
})();
