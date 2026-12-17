// 誕生後の「この すがたで いい?」から、すがた・名前の決定まで。
// 3つの場面でカーソルと連打を防ぐ時間を共有する。
function createChoiceScreen({ state, stage, getRun, sound, toast, setPadText, renderControls, cardId, saveChoice }) {
  const candidates = createLookCandidates({ state, onChange: afterLooksChanged });
  const { visibleLooks, lookReady } = candidates;

  // ----------------------------------------------------------------------
  // なまええらび(2026年11月27日。依頼者と決めた。それまでは がったい中に 3つのボタンが そのまま候補になり 1回で決まった。
  // 卵・天気で 画面の情報が多く、連打の勢いで うっかり決まったので、誕生のあとに 落ち着いて選ぶ形にした。元は archive/20261127_before_name_after_birth/)
  // ← → で カーソル(端で止まる)、● の1回目で「もういちど で けってい!」、2回目で けってい。←→ で 1回目を取り消す。
  // 連打の勢いで決まらないための守り(押しつづけていると、手を止めるまで のびる):
  //   ・出てから NAME_ENTRY_MS は どのボタンも効かない
  //   ・最初の1回は、前に押してから NAME_QUIET_MS あいていないと効かない(がったい中・誕生中の連打も数える)
  //   ・1回 受け付けたあと(naming.ready。手を止めた証拠)は、←→ は 続けて押せる。1回目の ●(もういちど で けってい! にする)は
  //     前に押してから NAME_ARM_GAP_MS だけ あければよい(●●● の速い連打だけ はじく)。はじいても「てを はなして」には せず、守りも のばさない
  //     (2026年12月7日。それまでは ready のあとも 1回目の ● に NAME_QUIET_MS を求め、はじくたびに のびたので、
  //      「▶ ●」と ふつうに押すと効かず、効かないので また押すと ずっと効かなかった)
  //   ・2回目の ●(けってい)は すぐ押せる(NAME_CONFIRM_GAP_MS だけ。1回目で 連打は いったん止まっているので。
  //     2026年12月2日。それまでは 2回目も 0.7秒あける必要があり、ふつうに ● ● と押すと 決まらなかった)
  //   ・けってい したあとも、NAME_DONE_MS たって 手を止めるまで s4 のボタン(たたかう! など)は効かない
  // ----------------------------------------------------------------------
  const NAME_MAX = 3;               // 候補の数(札の数)
  const NAME_ENTRY_MS = 1200;       // なまええらびが出てから この時間は 押せない
  const NAME_QUIET_MS = 700;        // 前に押してから この時間あいていないと 効かない(上の守り)
  const NAME_CONFIRM_GAP_MS = 120;  // 2回目の ●(けってい)は この時間だけ あければよい(ボタンの ばたつきを除くだけ)
  const NAME_ARM_GAP_MS = 250;      // 1回 受け付けたあとの 1回目の ● は この時間だけ あければよい(1秒に4回より速い連打だけ はじく)
  const NAME_OPEN_DELAY_MS = 800;   // 誕生の演出が終わってから なまええらびを出すまで
  const NAME_DONE_MS = 900;         // けってい してから s4 のボタンを出すまで(カードの名前が ポンと出るのを見せる)
  // mode:"name"(なまええらび)/ "ask"(この すがたで いい?)/ "look"(すがたえらび)。ask・look は 下の「ほかの すがた」。守りは同じ。
  // done:すがたを決めた直後(押せない)
  const naming = { active: false, ready: false, hold: false, cursor: 0, armed: false, openedAt: 0, mode: "name", done: false };
  let lastPress = 0;                // 最後に ボタン(キー)が押された時刻。連打も 押せないボタンも 数える
  let namingTimer = null;           // 守りの時間が明けたら 描き直す
  let namedHold = false;            // けってい した直後は s4 のボタンを押せない
  let namedTimer = null;
  let namedAt = 0;

  function headline() {
    if (!naming.active) return "";
    if (naming.mode === "ask") return "この すがたで いい?";
    if (naming.mode === "look") return "すがたを えらぼう!";
    return "なまえを きめよう!";
  }

  function buttons() {
    if (naming.active) return namingButtons();
    if (namedHold) return { left: null, center: { label: "けってい!", disabled: true }, right: null };
    return null;
  }

  // 合体中も含め、すべての押下を記録する。true のときはボタンの処理を行わない。
  function blockPress(pos, now) {
    const prev = lastPress;
    lastPress = now;
    if (namedHold) {   // けってい した直後:手を止めるまで のばす
      scheduleNamedRelease();
      return true;
    }
    if (naming.active) {
      if (!namingAccepts(pos, prev, now)) {
        if (naming.ready && now - naming.openedAt >= NAME_ENTRY_MS) return true;   // 1回 受け付けたあとの 速い連打:何もしない(守りも のばさない)
        naming.hold = true;   // 「てを はなしてね」を 守りが明けるまで出す
        renderNaming();
        scheduleNamingUnlock();
        return true;
      }
      naming.ready = true;
      naming.hold = false;
      renderControls();   // 守りが明けた直後(描き直す前)に押されても 効くように
    }
    return false;
  }

  // この1回(pos)を受け付けるか。prev は この1回の前に押した時刻
  function namingAccepts(pos, prev, now) {
    if (now - naming.openedAt < NAME_ENTRY_MS) return false;
    const gap = now - prev;
    // はじめの1回(がったい中・誕生中の連打の持ちこし):手を止めるまで 効かない
    if (!naming.ready) return gap >= NAME_QUIET_MS;
    if (pos !== "center") return true;
    return gap >= (naming.armed ? NAME_CONFIRM_GAP_MS : NAME_ARM_GAP_MS);
  }

  // 見せ方の「まってね」(札をうすく・ボタンを暗く・「てを はなしてね」)か
  function namingLocked() {
    const now = Date.now();
    if (now - naming.openedAt < NAME_ENTRY_MS) return true;
    // 1回 受け付けたあとは 押せる見た目のまま(速い連打を はじいても 暗くしない)
    return !naming.ready && now - lastPress < NAME_QUIET_MS;
  }

  // 守りの時間が明ける時刻に 描き直す(ボタンを押せるようにする)
  function scheduleNamingUnlock() {
    clearTimeout(namingTimer);
    if (!naming.active) return;
    const wait = Math.max(naming.openedAt + NAME_ENTRY_MS, lastPress + NAME_QUIET_MS) - Date.now();
    if (wait > 0) {
      namingTimer = setTimeout(() => { naming.hold = false; renderNaming(); }, wait + 20);
    } else {
      naming.hold = false;
    }
  }

  // けってい した直後の守りを、NAME_DONE_MS たって 手を止めてから 解く
  function scheduleNamedRelease() {
    clearTimeout(namedTimer);
    const wait = Math.max(namedAt + NAME_DONE_MS, lastPress + NAME_QUIET_MS) - Date.now();
    namedTimer = setTimeout(() => {
      namedHold = false;
      stage.classList.remove("named");
      if (state.scene === "s4") renderControls();
    }, Math.max(0, wait) + 20);
  }

  // いま えらんでいるものの数(なまえ / すがた)
  function pickCount() {
    return naming.mode === "look" ? visibleLooks().length : state.nameChoices.length;
  }

  function namingButtons() {
    if (naming.mode === "ask") return askButtons();
    const locked = namingLocked() || naming.done;
    const last = pickCount() - 1;
    // すがたは まだ描いている絵では 決められない
    const notReady = naming.mode === "look" && !lookReady(visibleLooks()[naming.cursor]);
    return {
      left: { label: "◀", action: () => moveNameCursor(-1), disabled: locked || naming.cursor <= 0 },
      center: { label: naming.armed ? "けってい!" : "きめる", action: pressNameCenter, disabled: locked || notReady },
      right: { label: "▶", action: () => moveNameCursor(1), disabled: locked || naming.cursor >= last },
    };
  }

  function moveNameCursor(delta) {
    const next = Math.max(0, Math.min(pickCount() - 1, naming.cursor + delta));
    naming.armed = false;   // ←→ で 1回目を取り消す
    naming.cursor = next;
    renderNaming();
  }

  function pressNameCenter() {
    const pickingLook = naming.mode === "look";
    const look = pickingLook ? visibleLooks()[naming.cursor] : null;
    if (pickingLook && !lookReady(look)) return;
    if (!naming.armed) {
      naming.armed = true;
      renderNaming();
      return;
    }
    if (pickingLook) chooseLook(look);
    else chooseName(state.nameChoices[naming.cursor]);
  }

  // 札・案内・カードの名前のプレビューを いまの状態に合わせる
  function renderNaming() {
    if (!naming.active) return;
    if (naming.mode === "look") { renderLooks(); return; }
    if (naming.mode === "ask") { renderAsk(); return; }
    const locked = namingLocked();
    stage.dataset.nameStep = locked ? "wait" : naming.armed ? "armed" : "pick";
    el("name-list").querySelectorAll("li").forEach((li, i) => {
      li.classList.toggle("cursor", i === naming.cursor);
      li.classList.toggle("armed", i === naming.cursor && naming.armed);
    });
    // 案内の帯(段ごとの色は テーマの CSS が data-name-step で決める)
    setPadText(el("name-help"), locked ? "✋ ボタンから てを はなしてね"
      : naming.armed ? "「" + state.nameChoices[naming.cursor] + "」で いい? もういちど ● で けってい!"
      : "◀ ▶ で えらんで ● を おしてね");
    // カードの名前の欄に カーソルの名前を うすく出す
    const card = el("card-name");
    card.textContent = state.nameChoices[naming.cursor] || "???";
    card.classList.add("preview");
    if (state.scene === "s4") renderControls();
  }

  function openNaming(mode = "name") {
    naming.active = true;
    naming.mode = mode;
    naming.done = false;
    naming.ready = false;
    naming.hold = false;
    naming.cursor = 0;
    naming.armed = false;
    naming.openedAt = Date.now();
    // naming:名前の板(カードを縮める)/ looking:すがたの板(カードを隠す)/ asking:たずねる(カードは そのまま)
    stage.classList.toggle("naming", mode === "name");
    stage.classList.toggle("looking", mode === "look");
    stage.classList.toggle("asking", mode === "ask");
    sound("tick");
    renderNaming();
    scheduleNamingUnlock();
  }

  function closeNaming() {
    naming.active = false;
    naming.armed = false;
    naming.done = false;
    naming.mode = "name";
    clearTimeout(namingTimer);
    stage.classList.remove("naming", "looking", "asking");
    delete stage.dataset.nameStep;
    el("card-name").classList.remove("preview");
  }

  // 誕生のあと:なまええらびをして、決まったら終わる。候補が1つ以下なら すぐ決める。
  // afterLook:たずねる段・すがたえらびの すぐあと(誕生の待ちは もう済んでいるので 待たずに 名前へ切りかえる)
  async function runNaming(monster, { afterLook = false } = {}) {
    if (state.chosenName) { if (naming.active) closeNaming(); return; }
    ensureNames(monster);
    if (state.nameChoices.length <= 1) {
      chooseName(state.nameChoices[0] || (monster && monster.monster_name) || "なぞのモンスター");
      return;
    }
    const run = getRun();
    if (!afterLook) await new Promise((r) => setTimeout(r, NAME_OPEN_DELAY_MS));
    if (run !== getRun() || state.chosenName || state.scene !== "s4") return;
    const done = waitForName();
    openNaming();
    await done;
  }

  // 名前の候補(3つまで)を受け取り、札を作っておく(見せるのは 誕生のあとの なまええらび)
  function setNameChoices(names) {
    state.nameChoices = (names || []).slice(0, NAME_MAX);
    const ul = el("name-list");
    ul.innerHTML = "";
    state.nameChoices.forEach((n) => {
      const li = document.createElement("li");
      li.textContent = n;
      li.classList.toggle("chosen", n === state.chosenName);
      ul.appendChild(li);
    });
    if (naming.active) {
      naming.cursor = Math.min(naming.cursor, Math.max(0, state.nameChoices.length - 1));
      renderNaming();
    }
  }

  // 生成の結果(monster)から名前の候補を作る(サーバーの session.remember_name_choices と同じ並び:採用した名前 → 合格した候補)
  function ensureNames(monster) {
    if (!state.nameChoices.length) setNameChoices(nameChoicesFromMonster(monster));
  }

  function nameChoicesFromMonster(monster) {
    const m = monster || {};
    const names = [m.monster_name];
    (m.name_candidates || []).forEach((c) => {
      if (c && c.ok && c.name && !names.includes(c.name)) names.push(c.name);
    });
    return names.filter(Boolean);
  }

  // 名前が決まった(PC のボタン・サーバーからの知らせ・開発者メニュー)
  function applyChosenName(name) {
    const fromNaming = naming.active;
    state.chosenName = name;
    closeNaming();
    setNameChoices(state.nameChoices.length ? state.nameChoices : [name]);
    const card = el("card-name");
    card.textContent = name;
    replayAnimation(card, "pop");
    if (fromNaming) {
      // なまええらびで決めた:決まった札が はじけて、カードの名前が ポンと出るのを 少し見せてから s4 のボタンを出す
      sound("tick", { rate: 1.5 });
      stage.classList.add("named");
      el("name-help").textContent = "「" + name + "」に けってい!";
      namedHold = true;
      namedAt = Date.now();
      scheduleNamedRelease();
    } else if (state.scene === "s4") {
      toast("なまえは「" + name + "」に けってい!");
    }
    renderControls();
    finishNameWait();
  }

  function clearNamed() {
    namedHold = false;
    clearTimeout(namedTimer);
    stage.classList.remove("named");
  }

  // 子供が なまええらびで名前を選んだ。サーバーに送って、保存する名前にする(バトル・カードもこの名前)。
  // テストプレイ・見本は送らない。保存は finishChoices で確認する。
  function chooseName(name) {
    if (state.chosenName || !name) return;
    applyChosenName(name);
    if (cardId() !== "demo") {
      saveChoice("/api/choose-name", { photo_id: state.photoId, name });
    }
  }

  // サーバーからの知らせ(自分で選んだ名前が返ってくる・開発者が別の画面から選んだ)
  function onNameChosen(msg) {
    if (msg.photo_id && state.photoId && msg.photo_id !== state.photoId) return;
    if (msg.name && msg.name !== state.chosenName) applyChosenName(msg.name);
  }

  // なまええらびで 名前が決まるまで待つ(決まるまで s4 のボタンは出さない)。押すまで 待つ
  // (2026年12月15日。依頼者と決めた。それまでは 押さなければ 60秒で カーソルの名前に決めていた)
  let nameWaiter = null;      // 名前を待っている Promise を終わらせる関数

  function waitForName() {
    if (state.chosenName || !state.nameChoices.length) return Promise.resolve();
    return new Promise((resolve) => { nameWaiter = resolve; });
  }

  function finishNameWait() {
    const resolve = nameWaiter;
    nameWaiter = null;
    if (resolve) resolve();
  }

  // 待つのをやめる(誕生には進まない)
  function stopNameWait() {
    nameWaiter = null;
  }

  // ----------------------------------------------------------------------
  // ほかの すがた(2026年12月7日。依頼者と決めた)。サーバーは 1枚目と同時に 絵の候補を作る(.env の IMAGE_CANDIDATES。既定 2)。
  // 誕生は 1枚目のまま・ふつうの大きさ。そのあと なまええらびの前に「この すがたで いい?」とたずねる(mode ask):
  //   中「これにする」→ なまええらび / 右「ほかの すがた」→ すがたえらび(mode look)。押すまで 待つ
  //   (2026年12月15日。依頼者と決めた。それまでは 押さなければ 20秒で「これにする」)。
  //   ※ はじめは 誕生のすぐあとに 3枚を並べていたが、本番で試した依頼者に「カードが小さい・いつも全部見えてしまう」と言われ、
  //     子供が ほかにしたいときだけ見せる形にした(同じ日)
  // すがたえらび:カードを隠し、1枚目と候補を大きく並べて ←→ で見くらべ、● 2回で決める(守りは なまええらびと同じ)。
  // 候補は 生成時間に差があり あとから届くので、まだの枠は「かいているよ…」で待つ。開いてから LOOK_WAIT_MS たっても届かない枠・
  // 失敗した枠は 消す(1枚目しか残らなければ 1枚目のまま なまええらびへ)。押すまで 待つ(2026年12月15日に 40秒の自動決定を外した)。
  // 候補が全部 失敗と分かっていれば「ほかの すがた」は出さない。
  // 選んだ絵は POST /api/choose-image で monster.png になる(カード・バトル・印刷も その絵。見本では 送らない)
  // ----------------------------------------------------------------------
  const LOOK_WAIT_MS = 20000;        // すがたえらびを開いてから、まだの候補を この時間まで待つ
  const LOOK_OPEN_LOCK_MS = 400;     // すがたえらびを開いた直後は 押せない(右ボタンの押しっぱなしで 動かないように)
  const LOOK_DONE_MS = 900;          // 決めてから なまええらびへ 切りかえるまで(選んだ絵が はじけるのを見せる)
  state.chosenLook = null;
  let lookWaiter = null;
  let lookWaitTimer = null;

  function hasOtherLooks() { return visibleLooks().length > 1; }

  function afterLooksChanged() {
    if (!naming.active) return;
    if (naming.mode === "ask") {
      if (!hasOtherLooks()) keepFirstLook();   // 候補が全部 描けなかった:たずねずに 1枚目のまま
      else renderNaming();
      return;
    }
    if (naming.mode !== "look" || naming.done) return;
    if (!hasOtherLooks()) {   // 1枚目だけに なった:1枚目のまま なまええらびへ
      toast("ほかの すがたは かけなかったよ");
      finishLook(state.looks[0]);
      return;
    }
    naming.cursor = Math.min(naming.cursor, visibleLooks().length - 1);
    renderNaming();
  }

  // たずねる段:画面の札2枚(#ask-choices。0 = これにする・1 = ほかの すがたを みる)を ←→ で えらび、● 1回で決める。
  // はじめの カーソルは「これにする」なので、そのまま ● 1回で 1枚目に決まる。
  // 2026年12月7日:はじめは 中ボタン =「これにする」・右ボタン =「ほかのにする」と ボタンごとに答えを割りつけていたが、
  // 「見づらい(左右対称でない)」と言われ、ほかのゲームの「はい / いいえ」(画面の選択肢を カーソルで選ぶ)・
  // このゲームの パック選び・なまええらびと同じ形にした(依頼者が選んだ)
  function askButtons() {
    const locked = namingLocked();
    return {
      left: { label: "◀", action: () => moveAskCursor(0), disabled: locked || naming.cursor <= 0 },
      center: { label: "けってい", action: pressAskCenter, disabled: locked },
      right: { label: "▶", action: () => moveAskCursor(1), disabled: locked || naming.cursor >= 1 },
    };
  }

  function moveAskCursor(index) {
    if (naming.cursor === index) return;
    naming.cursor = index;
    sound("tick");
    renderNaming();
  }

  function pressAskCenter() {
    if (naming.cursor === 1 && hasOtherLooks()) openLookPicker();
    else keepFirstLook();
  }

  function renderAsk() {
    const locked = namingLocked();
    stage.dataset.nameStep = locked ? "wait" : "pick";
    const box = el("ask-choices");
    if (box) {
      box.querySelectorAll(".ask-choice").forEach((c) => {
        const i = Number(c.dataset.i);
        c.classList.toggle("cursor", i === naming.cursor);
        const hint = c.querySelector(".ask-hint");
        if (hint) setPadText(hint, locked ? "✋ てを はなしてね" : i === 0 ? "● で けってい" : "● で みる");
      });
    }
    if (state.scene === "s4") renderControls();
  }

  function renderLooks() {
    const locked = namingLocked();
    const looks = visibleLooks();
    const cur = looks[naming.cursor];
    stage.dataset.nameStep = naming.done ? "done" : locked ? "wait" : naming.armed ? "armed" : "pick";
    candidates.renderList(looks, naming);
    setPadText(el("name-help"), naming.done ? "この すがたに けってい!"
      : locked ? "✋ ボタンから てを はなしてね"
      : !lookReady(cur) ? "まだ かいているよ… ◀ ▶ で ほかを みてね"
      : naming.armed ? "この すがたで いい? もういちど ● で けってい!"
      : "◀ ▶ で えらんで ● を おしてね");
    if (state.scene === "s4") renderControls();
  }

  // 誕生のあと:たずねる段(→ すがたえらび)。候補を作っていない(見本・IMAGE_CANDIDATES=0)・全部 描けなかったときは 何もしない。
  // 終わったら true(なまええらびを 待たずに出す)
  async function runLooks(data) {
    const count = candidates.prepareLooks(data);
    if (!count || state.chosenLook !== null) return false;
    const run = getRun();
    await new Promise((r) => setTimeout(r, NAME_OPEN_DELAY_MS));
    if (run !== getRun() || state.scene !== "s4" || state.chosenLook !== null) return false;
    if (!hasOtherLooks()) return false;
    const done = new Promise((resolve) => { lookWaiter = resolve; });
    openNaming("ask");
    await done;
    return run === getRun();
  }

  // 右「ほかの すがた」:すがたえらびを開く(カードを隠し、1枚目と候補を大きく並べる)
  function openLookPicker() {
    if (!naming.active || naming.mode !== "ask") return;
    naming.mode = "look";
    naming.cursor = 0;
    naming.armed = false;
    naming.ready = true;   // ←→ は 続けて押せる(● の1回目は NAME_ARM_GAP_MS あければ よい)
    naming.openedAt = Date.now() - NAME_ENTRY_MS + LOOK_OPEN_LOCK_MS;
    stage.classList.remove("asking");
    stage.classList.add("looking");
    clearTimeout(lookWaitTimer);
    lookWaitTimer = setTimeout(candidates.expirePending, LOOK_WAIT_MS);
    renderNaming();
    scheduleNamingUnlock();
  }

  // 中「これにする」(たずねる段)・候補が全部 描けなかった:1枚目のまま なまええらびへ
  function keepFirstLook() {
    if (!naming.active || naming.mode !== "ask") return;
    state.chosenLook = 0;
    finishLook(state.looks[0], { quiet: true });
  }

  // すがたを決めた(子供が ● 2回で)。選んだ絵を はじけさせて 少し見せてから なまええらびへ
  function chooseLook(look) {
    if (!naming.active || naming.mode !== "look" || naming.done || !lookReady(look)) return;
    sound("tick", { rate: 1.5 });
    state.chosenLook = look.index;
    naming.done = true;
    naming.armed = false;
    sendChosenLook(look.index);
    renderNaming();
    setTimeout(() => finishLook(look, { quiet: true }), LOOK_DONE_MS);
  }

  // すがたえらび・たずねる段を終える(1枚目しか残らなかったときは 演出なしで)
  function finishLook(look, { quiet = false } = {}) {
    clearTimeout(lookWaitTimer);
    const target = lookReady(look) ? look : state.looks[0];
    if (!quiet && state.chosenLook === null && target) {
      state.chosenLook = target.index;
      sendChosenLook(target.index);
    }
    // カードの絵を 選んだ絵にする(1枚目のままなら 変えない。見えている絵が ちらつかないように)
    if (target && target.index !== 0 && target.url) el("card-img").src = target.url;
    naming.done = false;
    const resolve = lookWaiter;
    lookWaiter = null;
    if (resolve) resolve();
  }

  // 選んだ絵をサーバーに知らせる(monster.png になる)。1枚目のままなら送らない。見本(写真の ID がない)も送らない
  function sendChosenLook(index) {
    if (!index || cardId() === "demo") return;
    saveChoice("/api/choose-image", { photo_id: state.photoId, index });
  }

  function stopLooks() {
    clearTimeout(lookWaitTimer);
    lookWaiter = null;
    candidates.clear();
  }

  function cancel() {
    stopNameWait();
    stopLooks();
    closeNaming();
    clearNamed();
  }

  function resetNames() {
    state.nameChoices = [];
    state.chosenName = "";
    el("name-list").innerHTML = "";
    el("name-help").textContent = "";
    closeNaming();
    clearNamed();
    el("card-name").textContent = "???";
  }

  return {
    get busy() { return naming.active || namedHold; },
    headline, buttons, blockPress, runLooks, runNaming,
    setLook: candidates.setLook, onCandidate: candidates.onCandidate,
    setNameChoices, ensureNames, onNameChosen,
    cancel, stopLooks, resetNames,
    // テストプレイの入力も実際のボタンが有効になるまで待つ。
    timing: { NAME_OPEN_DELAY_MS, NAME_ENTRY_MS, LOOK_DONE_MS },
  };
}
