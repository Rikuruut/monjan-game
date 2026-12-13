// モンじゃん! 大画面の開発者メニュー・見本の表示・テストプレイ・通しの自動プレイ
//
// core.js のあとに読む。開発者メニューの HTML は、どのテーマでも同じものをこのファイルが画面に足す。
// ここの操作は「名前のテスト」のほか API を使わない(見本のデータ:ゴリラ × はさみ)。

document.body.insertAdjacentHTML("beforeend", `
<button id="dev-toggle" class="dev-toggle" title="開発者メニュー(D キー)" aria-label="開発者メニュー">⚙</button>
<aside id="dev" class="dev" aria-label="開発者メニュー" hidden>
  <div class="dev-top">
    <header class="dev-head">
      <strong>開発者メニュー <small>撮影・合体</small></strong>
      <button id="dev-close" class="dev-close" aria-label="とじる" title="とじる(D キー)">×</button>
    </header>
    <nav class="dev-tabs" role="tablist" aria-label="開発者メニューのタブ">
      <button role="tab" data-dev-tab="common">よく使う</button>
      <button role="tab" data-dev-tab="fx">演出を見る</button>
      <button role="tab" data-dev-tab="result" id="dev-tab-result">前回の結果</button>
      <button role="tab" data-dev-tab="phone">スマホ</button>
      <button role="tab" data-dev-tab="print">印刷</button>
      <button role="tab" data-dev-tab="publish">公開</button>
      <button role="tab" data-dev-tab="names">名前のテスト</button>
    </nav>
  </div>

  <div class="dev-panel" role="tabpanel" data-dev-panel="common">
    <section>
      <h4>ページを開く <span class="dev-badge dev-free">無料</span></h4>
      <p class="dev-desc">そのページへ移ります。</p>
      <p class="dev-row">
        <button class="dev-link" data-dev-page="/battle/" title="バトルのタイトル画面(会場で最初に出る画面)">タイトル</button>
        <button class="dev-link" data-dev-page="/" title="撮影・合体の画面を最初から">撮影</button>
        <button class="dev-link" data-dev-page="/?autotest=1" title="見本のゴリラ × はさみで、がったいから誕生まで自動で流す">テストプレイ</button>
        <button class="dev-link" data-dev-page="/battle/?play=demo" title="見本のゴリラ × はさみで、バトルのパック選びから">見本でバトル</button>
        <button class="dev-link" data-dev-page="/gallery" title="作ったモンスターのカードの一覧(スマホでも 同じ URL で見られる)">みんなのカード</button>
        <button class="dev-link" data-dev-page="/gallery?dev=1" title="みんなのカードに、画像のプロンプトなど 作り方の記録も出す">カード + 記録</button>
      </p>
    </section>
    <section>
      <h4>通しの自動プレイ <span class="dev-badge dev-free">無料</span></h4>
      <p class="dev-desc">タイトル → テストプレイ → バトル(手はランダム)→ 結果 → タイトル を、止めるまでくり返します。展示前の耐久テスト用。メニューを開いているあいだは止まります。</p>
      <p class="dev-row">
        <button id="dev-autoplay" class="dev-primary"></button>
        <span id="dev-autoplay-state" class="dev-state"></span>
      </p>
      <p class="dev-row"><label><input type="checkbox" id="dev-autoplay-slow"> ゆっくり(子供の速さで決定・時間切れなし。全体の時間を測るとき)</label></p>
    </section>
    <section>
      <h4>重さを測る <span class="dev-badge dev-free">無料</span></h4>
      <p class="dev-desc">左上に FPS と「長いコマ」(50ms 以上)の数を出し、場面ごとに集計します。ページをまたいでも つづきます(バトルのメニューと共通)。通しの自動プレイと いっしょに使うと、どの場面が重いか分かります。</p>
      <p class="dev-row">
        <button id="dev-perf" class="dev-primary"></button>
        <button id="dev-perf-clear">集計を消す</button>
      </p>
      <pre id="dev-perf-log" class="dev-perf-log"></pre>
    </section>
    <section>
      <h4>作ったモンスターで戦う</h4>
      <p class="dev-desc">outputs/ の新しい順に30件。行を押すとそのモンスターでバトルへ。「カード」はカードを重ねて見る、「PDF」は outputs/ に card.pdf を残します(約8秒)。</p>
      <ul id="dev-monsters" class="dev-monsters"></ul>
      <p id="dev-monsters-msg" class="dev-muted"></p>
    </section>
  </div>

  <div class="dev-panel" role="tabpanel" data-dev-panel="fx" hidden>
    <p class="dev-note">ここの操作はすべて <b>API を使いません(無料)</b>。見本のデータ(ゴリラ × はさみ)で場面や演出を動かします。</p>
    <section>
      <h4>テストプレイ</h4>
      <p class="dev-desc">「がったい!」から誕生後まで通しで流します(がったい中 約25秒)。メニューは閉じます。</p>
      <p class="dev-row">
        <button id="demo-testplay" class="dev-primary">▶ テストプレイ</button>
        <button id="demo-reset" title="撮影まちの最初の状態に戻す">はじめに もどす</button>
      </p>
    </section>
    <section>
      <h4>手動テストプレイ</h4>
      <p class="dev-desc">見本のデータで「写真がとどいた」から始め、<b>ボタンは 自分で押します</b>(がったい! → 連打 → 誕生 → この すがたで いい? → 名前 → たたかう!)。サーバーからの知らせは 本番と同じ順で 見本が作ります(API・スマホは使いません)。「もう一回」「とりなおす」でも 手動のまま。「はじめに もどす」で 終わります。</p>
      <p class="dev-row dev-field">
        <label>判定の時間 <select id="manual-judge" title="がったい! から 絵を描き始めるまで(最初の判定の時間)">
          <option value="3">3秒(ふつう)</option>
          <option value="12">12秒(キャラの物)</option>
          <option value="20">20秒(遅い回)</option>
        </select></label>
        <label>絵の時間 <select id="manual-draw" title="絵を描き始めてから できあがりまで(たまごの色あそびを 長い待ちで 試す)">
          <option value="20">20秒(ふつう)</option>
          <option value="30">30秒(判定20秒と あわせて 約50秒)</option>
          <option value="stall">95%で止まる(見込み10秒・できあがりは 30秒)</option>
        </select></label>
        <label>系統 <select id="manual-mood" title="スマホで選ぶ「どんな モンスターに する?」(たまごの しぐさ・よろこび方が 変わる。②B)">
          <option value="">未指定(① の動き)</option>
          <option value="cool">かっこいい</option>
          <option value="cute">かわいい</option>
          <option value="scary">こわい</option>
        </select></label>
        <label>ほかの すがた <select id="manual-cand" title="絵の候補2枚の届き方">
          <option value="late">2枚目が 誕生の8秒後</option>
          <option value="now">2枚とも すぐ</option>
          <option value="never">2枚目が 届かない(20秒で消える)</option>
          <option value="fail">2枚とも 失敗(たずねない)</option>
          <option value="off">作らない(IMAGE_CANDIDATES=0)</option>
        </select></label>
      </p>
      <p class="dev-row">
        <button id="demo-manual" class="dev-primary">▶ 手動テストプレイ</button>
        <label title="切ると ④の前(ボタンは 6px・往復 80ms、卵は 0.35秒の elastic で 0.08秒に1回、音は zap)。?eggpress=0 と 同じ。連打だけを くらべるなら ?eggcall=0 も"><input type="checkbox" id="demo-press-on" checked> ④ 押し心地</label>
      </p>
    </section>
    <section>
      <h4>場面へとぶ</h4>
      <p class="dev-row">
        <button data-demo-scene="s1" title="しゃしんを とろう">s1 撮影まち</button>
        <button data-demo-scene="s2" title="しゃしん × どうぶつ = ?">s2 写真がとどいた</button>
        <button data-demo-scene="s3" title="うずの中で合体中(下の「進み具合」で止める位置を決める)">s3 がったい中</button>
        <button data-demo-scene="s4" title="モンスターのカードが出たところ">s4 たんじょう</button>
      </p>
      <p class="dev-row dev-field"><span class="dev-label">s3 の進み具合</span>
        <input id="demo-progress" type="range" min="0" max="1" step="0.05" value="0.55" title="動かすと s3 になり、その進み具合で止まる">
        <span id="demo-progress-value" class="dev-state">0.55</span>
      </p>
    </section>
    <section>
      <h4>演出を流す</h4>
      <p class="dev-row">
        <button id="demo-birth" title="割れる直前から、誕生の演出を最後まで">誕生の演出</button>
        <button id="demo-partial" title="がったい中のうずの中心に出る、途中の絵(押すたびに 1枚目 → 2枚目)">途中の絵(がったい中)</button>
        <button id="demo-name" title="下のボタンで名前が選ばれたときの動き(押すたびに次の候補)">名前が選ばれた</button>
        <button id="demo-retake" title="人が写っていたときの「もういちど とってね」">撮り直しの表示</button>
      </p>
    </section>
    <section>
      <h4>たまごのタイプ</h4>
      <p class="dev-desc">押すと がったい中(進み具合 0.6)にして、卵を そのタイプの卵に変身させます(メニューは開いたまま。続けて押せます)。「無地」は タイプが分かる前の卵。選んだタイプは テストプレイと 誕生の演出にも使います(このページを開き直すまで)。</p>
      <p class="dev-row" id="demo-egg-types">
        <button data-demo-egg="" title="タイプが分かる前の 無地の卵">無地</button>
        <button data-demo-egg="火">🔥 火</button>
        <button data-demo-egg="水">💧 水</button>
        <button data-demo-egg="草">🌿 草</button>
        <button data-demo-egg="光">✨ 光</button>
        <button data-demo-egg="雷">⚡ 雷</button>
        <button data-demo-egg="闇">🌙 闇</button>
        <button data-demo-egg="風">🌪️ 風</button>
        <button data-demo-egg="土">🪨 土</button>
        <button data-demo-egg="無">⚪ 無</button>
      </p>
      <p class="dev-desc">③ 属性の力(API なし):上で タイプを えらんでから 押すと、そのタイプで 正解の着地(小)・はじめての 満タン(大)を すぐ見せます。跳び方は「手動テストプレイ」の 系統。無地では 出ません(①② のまま)。</p>
      <p class="dev-row">
        <button id="demo-aura-s" title="色に 正解したときの よろこび方 + 着地で 左右に 属性の力(約0.24秒)">③ 小(正解の着地)</button>
        <button id="demo-aura-b" title="「パワー MAX!」と 卵の うしろの 属性の形(約0.9秒)">③ 大(満タン)</button>
        <label title="切ると ①② の 成功と MAX(衝撃波・粒)にもどる。?eggpart3=0 と 同じ"><input type="checkbox" id="demo-aura-on" checked> ③ を使う</label>
      </p>
    </section>
    <section>
      <h4>カード</h4>
      <p class="dev-desc">いまのモンスターのカード(テストプレイ・見本なら ゴリラ × はさみ)。</p>
      <p class="dev-row">
        <button id="dev-card-open" title="カードを画面に重ねて見る">カードを見る</button>
        <button id="dev-card-print" title="いまのモンスターのカードを プリンターに送る(確認用)">いんさつ</button>
      </p>
    </section>
    <section>
      <h4>音</h4>
      <p class="dev-row dev-field"><span class="dev-label">効果音</span>
        <button data-demo-sfx="press" title="press">ボタン</button>
        <button data-demo-sfx="tick" title="tick">段が上がる</button>
        <button data-demo-sfx="crack" title="crack">割れる</button>
        <button data-demo-sfx="fanfare" title="fanfare">誕生</button>
        <button data-demo-sfx="tap" title="tap(④ の 連打の打音。約90ms)">連打 ④</button>
        <button data-demo-sfx="zap" title="zap(④ の前の 連打の音)">連打 前</button>
      </p>
      <p class="dev-row dev-field"><span class="dev-label">誕生の音</span>
        <span id="birth-se-choices" class="dev-row"></span>
      </p>
      <p class="dev-desc">押すと選んで1回鳴らします(上の「誕生」ボタンも同じ音)。選んだものは このブラウザに残り、次の誕生から使います。</p>
      <p class="dev-row dev-field"><span class="dev-label">嵐(fusion)</span>
        <button data-demo-sfx="thunder" title="thunder">落雷</button>
        <button data-demo-sfx="rumble" title="rumble">遠雷</button>
        <button data-demo-sfx="gust" title="gust">突風</button>
        <button id="demo-storm" title="雨と風の音(storm.wav)を 流す・止める">雨と風</button>
      </p>
      <p class="dev-row dev-field"><span class="dev-label">がったい中の BGM</span>
        <span id="fusion-bgm-choices" class="dev-row"></span>
      </p>
      <p class="dev-desc">BGM は s3(がったい中)で流れます。選んだものは次のがったいから使います。</p>
    </section>
    <section>
      <h4>テーマ</h4>
      <p class="dev-desc">画面の見た目。変えるとページを読み直します。</p>
      <p><select id="theme-select"></select></p>
    </section>
  </div>

  <div class="dev-panel" role="tabpanel" data-dev-panel="result" hidden>
    <p class="dev-note">いちばん最近の「がったい!」の記録です(このページを開いてから)。</p>
    <p id="error-msg" class="dev-error"></p>
    <section>
      <h4>かかった時間</h4>
      <ul id="timings"></ul>
    </section>
    <section>
      <h4>使った設定</h4>
      <ul id="settings"></ul>
    </section>
    <section>
      <h4>API の使用量と料金(試算)</h4>
      <ul id="usage"></ul>
      <p id="output-dir" class="dev-muted"></p>
    </section>
    <section>
      <h4>判定結果(JSON)</h4>
      <pre id="result-json"></pre>
      <div id="notes-area" hidden>
        <h4>チェックで直したところ</h4>
        <ul id="notes"></ul>
      </div>
    </section>
  </div>

  <div class="dev-panel" role="tabpanel" data-dev-panel="phone" hidden>
    <section>
      <h4>スマホとの接続</h4>
      <p class="dev-desc">スマホで下の URL を開くか、QR コードを読みます(同じ Wi-Fi)。</p>
      <p>接続:<span id="phone-status" class="status status-off">未接続</span></p>
      <p><code id="phone-url">読み込み中...</code></p>
      <img id="qr" src="/api/qr" alt="QRコード" width="160" height="160">
    </section>
  </div>

  <div class="dev-panel" role="tabpanel" data-dev-panel="print" hidden>
    <section>
      <h4>カードの印刷 <span class="dev-badge dev-free">無料</span></h4>
      <p class="dev-desc">「たたかう!」を押すと、サーバーが はがき(100×148mm)の 表の PDF を作って プリンターへ送ります(見本・通しの自動プレイでは 刷りません)。同じモンスターは1回だけ。送り先は .env の PRINT_MODE(off / pdf / printer)。はがき(通信面が光沢)の 宛名面に 前の日に うらを刷っておき、表は 光沢の面へ。刷ったら トンボで 66×92mm に切ります。</p>
      <ul id="dev-print-info" class="dev-print-info"></ul>
      <p class="dev-row">
        <button id="dev-print-test" class="dev-primary" title="outputs/ の いちばん新しいモンスターを もう一度 刷る(位置合わせ用)">ためし刷り(いちばん新しいモンスター)</button>
        <button id="dev-print-front-pdf" title="刷らずに、いちばん新しいモンスターの 表の PDF を作って 見る(約8秒)">表の PDF を見る</button>
        <button id="dev-print-reload">読み直す</button>
      </p>
      <p id="dev-print-msg" class="dev-muted"></p>
    </section>
    <section>
      <h4>カードの うら(前の日に まとめて刷る) <span class="dev-badge dev-free">無料</span></h4>
      <p class="dev-desc">うらは 全員同じです。はがきを 宛名面に刷られる向きで 後ろのトレイに入れて、まとめて刷ります。乾いたら 向きを変えて 入れ直します(当日は 光沢の面に 表を刷る)。用紙の種類は 下の「用紙の設定」で 表用・うら用を 覚えておけば 切りかえ不要です。</p>
      <p class="dev-row">
        <label>枚数 <input id="dev-back-copies" type="number" min="1" max="20" value="10" style="width:4em"></label>
        <button id="dev-back-print" class="dev-primary" title="うらを 刷る列に積む(.env の PRINT_MODE)">うらを 刷る</button>
        <button id="dev-back-pdf" title="うらの PDF を作って 見る(約8秒)">うらの PDF を見る</button>
      </p>
      <p id="dev-back-msg" class="dev-muted"></p>
    </section>
    <section>
      <h4>用紙の設定(表用・うら用を 覚える) <span class="dev-badge dev-free">無料</span></h4>
      <p class="dev-desc">PRINT_ENGINE=gdi(既定)のとき。紙の左上の角を基準に 実寸で 刷ります。Windows の「印刷設定」の既定を 表用(用紙の種類 = 光沢・フチあり)にして「表用に 覚える」、うら用(郵便はがき)にして「うら用に 覚える」。以後は 既定を 切りかえなくても 表は表用・うらはうら用で 刷ります。覚えていない面は その時の既定(用紙サイズだけ はがき)。プリンターを替えたら 覚え直す。</p>
      <ul id="dev-devmode-info" class="dev-print-info"></ul>
      <p class="dev-row">
        <button id="dev-devmode-front" title="いまの「印刷設定」の既定を 表用に 覚える">いまの既定を 表用に 覚える</button>
        <button id="dev-devmode-back" title="いまの「印刷設定」の既定を うら用に 覚える">いまの既定を うら用に 覚える</button>
        <button id="dev-devmode-forget" title="覚えた設定を 両方 消す(その時の既定で 刷る)">覚えた設定を 消す</button>
      </p>
      <p id="dev-devmode-msg" class="dev-muted"></p>
    </section>
    <section>
      <h4>直近の印刷(新しい順・このサーバーを起動してから)</h4>
      <table id="dev-print-table" class="dev-print-table">
        <thead><tr><th>No.</th><th>名前</th><th>状態</th><th>時刻</th><th></th></tr></thead>
        <tbody></tbody>
      </table>
    </section>
  </div>

  <div class="dev-panel" role="tabpanel" data-dev-panel="publish" hidden>
    <section>
      <h4>みんなのカードを インターネットに 公開 <span class="dev-badge dev-free">無料</span></h4>
      <p class="dev-desc">「たたかう!」を押したモンスターの カードの表だけを、Cloudflare Pages の ページ(URL を知っている人だけ・検索に出ない)へ 自動で上げます(約1分で 反映)。写真・プロンプトは 上げません。.env の PUBLISH_MODE(off / local = 手元で作るだけ / cloudflare)・PUBLISH_PROJECT。1枚 隠すときは outputs/public-hidden.txt に No. を1行 書くと、次に上げたときに 消えます。</p>
      <ul id="dev-publish-info" class="dev-print-info"></ul>
      <p class="dev-row">
        <button id="dev-publish-now" class="dev-primary" title="いま 見に行って、変わっていれば すぐ上げる(10〜20秒)">いま 上げる</button>
        <button id="dev-publish-preview" title="上げる中身を 手元で見る(/public-preview/)">手元で見る</button>
        <button id="dev-publish-reload">読み直す</button>
      </p>
      <p id="dev-publish-msg" class="dev-muted"></p>
    </section>
    <section>
      <h4>会場に貼る QR</h4>
      <p class="dev-desc">スマホのカメラで読むと 公開のページが開きます(モバイル回線で 見られます)。この画面を写すか、右クリックで 画像を保存して 刷ってください。</p>
      <p><code id="dev-publish-url"></code></p>
      <img id="dev-publish-qr" alt="公開ページの QR コード" width="240" height="240" hidden>
      <p><a href="/flyer?design=all" target="_blank" rel="noopener">フライヤー(A4)の 4案を 見くらべる</a>(QR と 看板3体。えらんだ案を 開いて Ctrl + P で 刷る)</p>
      <p><a href="/flyer?design=guide" target="_blank" rel="noopener">あそびかたの紙(A4)</a>・<a href="/flyer?design=guide&amp;size=a3" target="_blank" rel="noopener">A3</a>(保護者向けに 遊びの流れ 5段。机に置いて 説明の代わりに)</p>
      <p><a href="/flyer?size=a3" target="_blank" rel="noopener">フライヤー 案A を A3 で</a>(どの案も URL に &amp;size=a3 を付けると A3。A4 を そのまま 1.41倍)</p>
    </section>
  </div>

  <div class="dev-panel" role="tabpanel" data-dev-panel="names" hidden>
    <section>
      <h4>名前のテスト <span class="dev-badge dev-paid">API 有料・1回 0.1円以下</span></h4>
      <p class="dev-desc">動物と物の名前だけから、モンスター名を何回か作ります(写真・画像生成なし)。結果は outputs/name_tests.jsonl にも残ります。</p>
      <p class="nt-form">
        <label>動物 <select id="nt-animal"></select></label>
        <label>物 <input id="nt-object" type="text" value="はさみ" maxlength="30"></label>
        <label>回数 <input id="nt-count" type="number" value="5" min="1" max="10"></label>
        <button id="btn-name-test" class="dev-primary">名前を作る</button>
      </p>
      <p id="nt-msg" class="dev-muted"></p>
      <table id="nt-table" hidden>
        <thead><tr><th>回</th><th>採用</th><th>候補(× は使わなかったもの)</th><th>場所</th></tr></thead>
        <tbody></tbody>
      </table>
    </section>
  </div>
</aside>`);

// localStorage・sessionStorage は、使えないとき(プライベートモードなど)に例外になるので、まとめて受け止める
function safely(fn, fallback) {
  try { return fn(); } catch (e) { return fallback; }
}

// 開発者メニューのタブ。最後に開いたタブを覚えておく(読めなければ「よく使う」)
const DEV_TAB_KEY = "monjan-dev-tab-generator";
function showDevTab(name) {
  const tabs = [...document.querySelectorAll("[data-dev-tab]")];
  if (!tabs.some((t) => t.dataset.devTab === name)) name = "common";
  tabs.forEach((t) => t.setAttribute("aria-selected", String(t.dataset.devTab === name)));
  document.querySelectorAll("[data-dev-panel]").forEach((p) => { p.hidden = p.dataset.devPanel !== name; });
  if (name === "result") el("dev-tab-result").classList.remove("dev-tab-alert");
  if (name === "print") loadPrintJobs();
  if (name === "publish") loadPublishStatus();
  safely(() => localStorage.setItem(DEV_TAB_KEY, name));   // 覚えられなくても動く
}
document.querySelectorAll("[data-dev-tab]").forEach((t) => t.addEventListener("click", () => showDevTab(t.dataset.devTab)));
showDevTab(safely(() => localStorage.getItem(DEV_TAB_KEY), null));

// テーマの切りかえ(開発者メニューから)
async function loadThemes() {
  try {
    const data = await fetchJson("/api/themes");
    const select = el("theme-select");
    addOptions(select, data.themes.map((t) => ({
      value: t.id, text: t.name + "(" + t.id + ")", selected: t.id === document.documentElement.dataset.theme,
    })));
    select.addEventListener("change", () => {
      const p = new URLSearchParams(location.search);
      p.set("theme", select.value);
      location.search = p.toString();
    });
  } catch (e) { /* 一覧が読めなくても、画面は動く */ }
}

function toggleDev(force) {
  const dev = el("dev");
  dev.hidden = typeof force === "boolean" ? !force : !dev.hidden;
  if (!dev.hidden) {
    loadRecentMonsters();   // 作ったモンスターの一覧は、開くたびに読み直す
    loadPrintJobs();
    showPerf();
  }
}

// ---- 重さを測る(common/perf-meter.js。バトルのページは battle/src/main.tsx が読む) ----
// 計器は いつも読んでおく(オンのまま ページを移ってきたら すぐ測りはじめる)
if (!window.monjanPerf) {
  const script = document.createElement("script");
  script.src = "/static/common/perf-meter.js";
  script.addEventListener("load", () => showPerf());
  document.head.appendChild(script);
}
function showPerf() {
  const perf = window.monjanPerf;
  el("dev-perf").innerHTML = perf && perf.isOn() ? "■ 止める" : "<strong>▶ 測る</strong>";
  el("dev-perf-log").textContent = perf ? perf.summaryText() : "(計器を読みこめませんでした)";
}
el("dev-perf").addEventListener("click", () => {
  if (window.monjanPerf) window.monjanPerf.toggle();
  showPerf();
});
el("dev-perf-clear").addEventListener("click", () => {
  if (window.monjanPerf) window.monjanPerf.clear();
  showPerf();
});
el("dev-toggle").addEventListener("click", () => toggleDev());
el("dev-close").addEventListener("click", () => toggleDev(false));

function showDevError(message) {
  el("error-msg").textContent = message || "";
  // エラーは「前回の結果」タブにある。ほかのタブを見ていても気づけるよう、タブに赤い点を付ける
  const tab = el("dev-tab-result");
  const showing = tab.getAttribute("aria-selected") === "true" && !el("dev").hidden;
  tab.classList.toggle("dev-tab-alert", Boolean(message) && !showing);
}

function showDevResult(data) {
  showDevError("");
  el("result-json").textContent = JSON.stringify(data.monster || {}, null, 2);

  const allNotes = (data.validator_notes || []).concat(data.generator_notes || []);
  fillList(el("notes"), allNotes);
  el("notes-area").hidden = allNotes.length === 0;

  showUsage(data.usage);
  el("output-dir").textContent = data.output_dir ? "保存先: outputs/" + data.output_dir : "";

  const t = data.timings || {};
  fillList(el("timings"), [["判定", t.recognize], ["判定(物の名前・撮り直し)", t.check], ["名前・説明", t.describe],
                          ["画像生成", t.generate], ["合計", t.total]]
    .filter(([, sec]) => sec !== undefined && sec !== null)
    .map(([label, sec]) => label + ": " + Number(sec).toFixed(1) + " 秒"));

  const s = data.settings || {};
  const dp = (data.monster || {}).design_plan || {};
  const st = dp.staging || {};
  fillList(el("settings"), [["動物", s.animal], ["判定モデル", s.text_model],
   ["画像生成モデル", s.image_model], ["画質", s.image_quality],
   ["画像サイズ", s.image_size],
   ["画像プロンプト", s.image_prompt_style === "simple" ? "短い(simple)" : s.image_prompt_style ? "詳しい(detailed)" : ""],
   ["取り込む場所", s.image_prompt_style === "simple" ? dp.fusion_part_label : ""],
   ["ポーズ", s.image_prompt_style === "simple" ? [st.pose, st.view, st.expression].filter(Boolean).join(" / ") : ""],
   ["背景", s.image_prompt_style === "simple" && dp.background_place ? [st.scene, dp.background_place].filter(Boolean).join("の") : ""],
  ].filter(([, v]) => v).map(([label, v]) => label + ": " + v));
}

function showUsage(usage) {
  const lines = [];
  const add = (text) => lines.push(text);
  const line = (label, u) => {
    if (!u || u.total_tokens === undefined) return;
    // 円の目安はサーバーが計算したもの(換算は app/pricing.py の YEN_PER_USD)
    const cost = u.estimated_cost_usd;
    const yen = cost === null || cost === undefined ? "" :
                "  →  $" + cost.toFixed(4) + "(およそ " + Number(u.estimated_cost_yen).toFixed(1) + "円)";
    // 途中の絵の分(1枚 100 画像出力トークン)は、API の使用量に入っていないので、サーバーが試算に足している
    const partial = u.partial_images ? "(途中の絵 " + u.partial_images + "枚の +" + u.partial_image_output_tokens + " トークンを含む)" : "";
    add(label + ": " + u.total_tokens + " トークン(入力 " + (u.input_tokens || 0) + " / 出力 " + (u.output_tokens || 0) + ")" + yen + partial);
  };
  if (!usage) {
    fillList(el("usage"), lines);
    return;
  }
  line("判定", usage.recognize);
  line("判定(物の名前・撮り直し)", usage.check);
  line("名前・説明", usage.describe);
  line("画像生成", usage.generate);
  if (usage.total_cost_usd !== null && usage.total_cost_usd !== undefined) {
    add("この1回の合計: $" + usage.total_cost_usd.toFixed(4) + "(およそ " + usage.total_cost_yen.toFixed(1) + "円)");
  }
  if (usage.cumulative_cost_usd !== undefined) {
    add("これまでの累計: $" + usage.cumulative_cost_usd.toFixed(4) + "(およそ " + usage.cumulative_cost_yen.toFixed(1) + "円)");
  }
  if (usage.note) add(usage.note);
  fillList(el("usage"), lines);
}

// 名前のテスト(写真も画像生成も使わず、モンスター名だけを何回か作る)
el("btn-name-test").addEventListener("click", async () => {
  el("btn-name-test").disabled = true;
  el("nt-msg").textContent = "名前を作っています…";
  const tbody = el("nt-table").querySelector("tbody");
  tbody.innerHTML = "";
  try {
    const res = await postForm("/api/name-test", {
      animal: el("nt-animal").value, object_name: el("nt-object").value, count: el("nt-count").value,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || res.statusText);
    data.runs.forEach((run, i) => {
      const tr = document.createElement("tr");
      const cells = [String(i + 1)];
      if (run.error) cells.push("(失敗)", run.error, "");
      else cells.push(
        run.name,
        (run.candidates || []).map((c) => (c.ok ? c.name : "× " + c.name + "(" + c.reason + ")")).join(" / "),
        run.fusion_place || ""
      );
      cells.forEach((text, j) => {
        const td = document.createElement("td");
        td.textContent = text;
        if (j === 1) td.style.fontWeight = "bold";
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
    el("nt-table").hidden = false;
    let msg = data.animal + " × " + data.object_name + " を " + data.runs.length + " 回作りました。料金(試算):約 " + data.total_cost_yen + " 円";
    if (data.cumulative_cost_yen != null) msg += "(これまでの累計 約 " + data.cumulative_cost_yen + " 円)";
    el("nt-msg").textContent = msg;
  } catch (e) {
    el("nt-msg").textContent = "名前のテストに失敗しました: " + e.message;
  } finally {
    el("btn-name-test").disabled = false;
  }
});

// 確認用:?demo=1&scene=s3&photo=…&img=…&animal=…&name=… で、APIを使わずにその場面を表示する
// photo・img を付けないときは、見本の写真と絵(static/demo/)を使う
// 開発者メニューの「確認用(APIなし)」のボタンも、同じ関数を使う
const DEMO_PHOTO = "/static/demo/photo.jpg";
const DEMO_IMG = "/static/demo/monster.jpg";
const DEMO_OTHER_NAMES = ["ガブリザミ", "ゴリシザー"];
const DEMO_PARTIAL_COUNT = 2;   // 途中の絵の枚数(サーバーの IMAGE_PARTIAL_IMAGES の既定と同じ)

function demoName() { return params.get("name") || "ゴリザミ"; }

// 開発者メニューの「たまごのタイプ」で選んだタイプ(null = まだ選んでいない。"" = 無地)
let demoEggType = null;
// 見本で使う タイプ:メニューで選んだもの → URL の &element= → 見本の 風
function demoElement() {
  return demoEggType ?? (params.get("element") || demoSample().monster.element);
}

function demoSample() {
  return {
    monster: { monster_name: demoName(), element: "風", object_name: "はさみ",
               description: "はさみの つのを ふりかざし、なんでも きりひらく ちからもち。",
               special_move: "シザーカット・ゲイル" },   // 必殺技の名前(app/battle.py の DEMO_SPECIAL_MOVE と同じ)
    settings: { animal: state.animal },
    monster_url: params.get("img") || DEMO_IMG,
    // ほかの すがた(2026年12月7日):見本の絵から 作った候補2枚(demoLooks)。URL は prepareDemoLooks が入れる
    candidates: 2,
    candidate_urls: [],
  };
}

// 見本の「ほかの すがた」:見本の絵を 左右反転・色変えした2枚を その場で作る(API なし。1回だけ作って 使い回す)
let demoLookCache = null;
function demoLooks() {
  if (!demoLookCache) {
    demoLookCache = new Promise((resolve) => {
      const base = params.get("img") || DEMO_IMG;
      const img = new Image();
      img.onload = () => {
        const make = (draw) => {
          const c = document.createElement("canvas");
          c.width = img.naturalWidth;
          c.height = img.naturalHeight;
          draw(c.getContext("2d"), c);
          return c.toDataURL("image/jpeg", 0.85);
        };
        resolve([
          base,
          make((g, c) => { g.translate(c.width, 0); g.scale(-1, 1); g.drawImage(img, 0, 0); }),
          make((g) => { g.filter = "hue-rotate(150deg) saturate(1.2)"; g.drawImage(img, 0, 0); }),
        ]);
      };
      img.onerror = () => resolve([base, base, base]);
      img.src = base;
    });
  }
  return demoLookCache;
}

// 見本の結果に 候補の URL を入れて返す。ready に入れた番号の候補は もう描けたことにする(ほかは あとで setLook)
async function prepareDemoLooks(ready = [1, 2]) {
  const urls = await demoLooks();
  const sample = demoSample();
  sample.candidate_urls = urls;
  ready.forEach((i) => setLook(i, urls[i], "ready"));
  return sample;
}

// 見本の 誕生のあと:この すがたで いい?(→ すがたえらび)→ なまええらび
async function demoAfterBirth(ready) {
  const run = fusionRun;
  const sample = await prepareDemoLooks(ready);
  if (run !== fusionRun) return;
  const looked = await runLooks(sample);
  if (run !== fusionRun) return;
  await runNaming(sample.monster, { afterLook: looked });
}

// 見本のデータで、その場面を表示する。progress は s3 の進み具合(0〜1)
// eggType:がったい中の卵のタイプ(省くと メニューで選んだもの → URL の &element=。どちらもなければ 無地)
function showDemo(scene, { progress = 0.55, eggType = demoEggType ?? params.get("element") ?? "" } = {}) {
  cancelRunning();
  stopManualPlay();
  state.chosenName = "";
  state.mood = "";   // 見本は 系統なし(手動テストプレイは このあと 選んだ系統を 入れ直す)
  state.animal = params.get("animal") || "ゴリラ";
  el("animal-name").textContent = state.animal;
  showAnimalIcon(state.animal, "🦍");
  el("photo").src = params.get("photo") || DEMO_PHOTO;
  stage.classList.toggle("has-photo", scene !== "s1");
  stage.classList.toggle("has-animal", scene !== "s1");
  el("card-img").removeAttribute("src");
  clearPartial();
  renderScene(scene);
  if (scene === "s3") {
    startTips();
    showProgressAt(progress);
    setNameChoices([demoName(), ...DEMO_OTHER_NAMES]);
    // そのタイプの卵(開発者メニューの「たまごのタイプ」か &element=火。なければ 無地の卵)
    if (eggType) setEggType(eggType);
    el("demo-progress").value = progress;
    el("demo-progress-value").textContent = Number(progress).toFixed(2);
  }
  if (scene === "s4") {
    // たんじょうは「この すがたで いい?」→ なまええらびから(名前は 誕生のあとに選ぶ。2026年11月27日。すがたは 2026年12月7日)
    setNameChoices([demoName(), ...DEMO_OTHER_NAMES]);
    fillCard(demoSample());
    demoAfterBirth();
  }
}

// 誕生の演出を、がったいの終わり(進み具合 1)から誕生後(カードと名前が出た所)まで流す。
// 終わったら s4 のまま止まる(「はじめに もどす」か場面のボタンで戻る)
const BIRTH_DEMO_DELAY_MS = 300;   // がったい中の画面が描かれるのを待つだけの短い間
function playBirthDemo() {
  showDemo("s3", { progress: 1 });
  setTimeout(() => birth(demoSample()).then(() => demoAfterBirth()), BIRTH_DEMO_DELAY_MS);
}

function runDemo() {
  if (params.get("play") === "birth") {
    playBirthDemo();
    return;
  }
  const scene = SCENES.includes(params.get("scene")) ? params.get("scene") : "s1";
  showDemo(scene, { progress: parseFloat(params.get("progress") || "0.55") });
}

// ----------------------------------------------------------------------
// テストプレイ:見本のデータで、「がったい!」から誕生後までを通しで流す(API は呼ばない)
// ----------------------------------------------------------------------
// サーバーから届くメッセージ(progress)を、本番と同じ順・同じくらいの間で、このページの中で作って渡す。
// 見せ方の処理(onProgress・birth など)は本番と同じものを使うので、本番の見た目をそのまま確かめられる。
// 時間は「がったい!」から 約25秒(すぐ要る判定 3秒 + 画像生成 20秒 + 誕生の演出)。
const TEST_PLAY_DRAW_SECONDS = 20;   // 画像生成にかかる時間(drawing の expected_seconds に入れる)
let testPlayTimers = [];
let testPlayRun = 0;   // 何回目のテストプレイか(止めたあとに、途中の続きが動かないように見分ける)

function stopTestPlay() {
  testPlayRun += 1;
  testPlayTimers.forEach(clearTimeout);
  testPlayTimers = [];
}

function afterSeconds(seconds, fn) {
  testPlayTimers.push(setTimeout(fn, seconds * 1000));
}

// onDone:誕生の演出が終わったら呼ぶ(通しの自動プレイで、そのあと「たたかう!」へ進むため)
function playTestRun(onDone) {
  // s2(しゃしん × どうぶつ)から始める
  showDemo("s2");
  const photoId = "testplay";
  const names = [demoName(), ...DEMO_OTHER_NAMES];
  const img = params.get("img") || DEMO_IMG;
  const draw = TEST_PLAY_DRAW_SECONDS;
  const run = testPlayRun;

  // 1.5秒後に「がったい!」を押したことにする
  // (press("center") は 本物の画像生成(有料の API)を呼ぶので、見た目だけ光らせて beginFusion を直接呼ぶ)
  afterSeconds(1.5, async () => {
    flashButton("center");
    await beginFusion();
    if (run !== testPlayRun) return;   // 場面の切りかえ中に止められた
    // 合体中(s3)の連打:子供が ボタンを たたいたのと同じ道(press → tapPower)を通る
    scheduleTestMash(draw);
    // すぐ要る判定(3秒)→ 画像生成を始める
    afterSeconds(3, () => onProgress({ stage: "drawing", expected_seconds: draw, photo_id: photoId }));
    // 名前・説明は、画像生成と同時に作られて先に届く
    // タイプも いっしょに届く(卵が そのタイプの卵に変わる。開発者メニューの「たまごのタイプ」か &element=火 で ほかのタイプも見られる)
    const element = demoElement();
    afterSeconds(3 + 5, () => onProgress({ stage: "names", name_choices: names, monster_name: names[0], photo_id: photoId, element }));
    // 途中の絵(うずの中心に透けて見える)
    afterSeconds(3 + draw * 0.4, () => onProgress({ stage: "partial", image_url: img, index: 1, total: 2, photo_id: photoId }));
    afterSeconds(3 + draw * 0.75, () => onProgress({ stage: "partial", image_url: img, index: 2, total: 2, photo_id: photoId }));
    // できあがり → 誕生 → この すがたで いい?(→ すがたえらび)→ なまええらび
    afterSeconds(3 + draw, async () => {
      onProgress({ stage: "done", photo_id: photoId, image_url: img });
      // 絵の候補:1枚目は 1枚目と同時に届き、2枚目は あとから届く(すがたえらびで「かいているよ…」の枠も通す)
      const sample = await prepareDemoLooks([1]);
      if (run !== testPlayRun) return;
      birth(sample).then(async () => {
        if (run !== testPlayRun) return;
        // 守りの時間(出るまで + 出てから)が明けてから押す。押さないと 誕生のあとで止まり、通しの自動プレイが進まない。
        // はじめの1回は 前に押してから NAME_QUIET_MS あける(連打の守り。そのあとは すぐ押せるが、見えるよう あいだを あける)
        // ゆっくり(通しの自動プレイの ✓)は 押す間かくを のばす
        const k = readAutoplay().slow ? 2 : 1;
        const askOpen = (NAME_OPEN_DELAY_MS + NAME_ENTRY_MS) / 1000 + 0.6 * k;
        afterSeconds(askOpen + 0.5, () => setLook(2, sample.candidate_urls[2], "ready"));
        let nameOpen;
        if (Math.random() < 0.5) {
          // ▶ で「ほかの すがたを みる」→ ● で すがたえらび → ▶ を 0〜2回(1枚目のまま・候補1・候補2)→ ● ●
          afterSeconds(askOpen, () => press("right"));
          afterSeconds(askOpen + 0.9 * k, () => press("center"));
          const rights = Math.floor(Math.random() * 3);
          for (let i = 0; i < rights; i += 1) afterSeconds(askOpen + (1.7 + i * 0.4) * k, () => press("right"));
          afterSeconds(askOpen + 3.0 * k, () => press("center"));
          afterSeconds(askOpen + 4.0 * k, () => press("center"));
          nameOpen = askOpen + 4.0 * k + (LOOK_DONE_MS + NAME_ENTRY_MS) / 1000 + 0.6 * k;
        } else {
          // カーソルは はじめから「これにする」:● 1回で 決まる
          afterSeconds(askOpen, () => press("center"));
          nameOpen = askOpen + NAME_ENTRY_MS / 1000 + 0.8 * k;
        }
        // なまえ:子供が ▶ で2つ目の候補へ動かし、● ● で けってい したことにする(本物の操作の道 press を通る)
        afterSeconds(nameOpen, () => press("right"));
        afterSeconds(nameOpen + 1.0 * k, () => press("center"));
        afterSeconds(nameOpen + 2.0 * k, () => press("center"));
        const looked = await runLooks(sample);
        if (run !== testPlayRun) return;
        await runNaming(sample.monster, { afterLook: looked });
        if (run === testPlayRun && onDone) onDone();
      });
    });
  });
}

// ----------------------------------------------------------------------
// 手動テストプレイ(2026年12月7日。依頼者の希望:自動で動く テストプレイとは別に、誕生までの手順を 自分のボタンで試したい)。
// 見本の写真で s2 から始め、「がったい!」(core.js の startFusion)を manualPlayHooks で ここへ差しかえる。
// サーバーからの知らせ(drawing・names・partial・done・candidate)は テストプレイと同じ順で 見本が作るが、ボタンは 押さない。
// 判定の時間・候補の届き方は メニューで選ぶ(本番で 遅かった回・候補が間に合わない回を 再現する)
// ----------------------------------------------------------------------
let manualPlay = null;   // { judge: 秒, cand: "late" | "now" | "never" | "fail" | "off" }
const MANUAL_LATE_CANDIDATE_S = 8;

function startManualPlay(settings) {
  showDemo("s2");   // cancelRunning(テストプレイも止まる)。showDemo は 手動を終えるので、そのあとで入れ直す
  manualPlay = settings || {
    judge: Number(el("manual-judge").value) || 3,
    cand: el("manual-cand").value || "late",
    draw: el("manual-draw").value || "20",
    mood: el("manual-mood").value || "",
  };
  // 系統(2026年12月14日。②B):本番の 写真の知らせ(photo_received の mood)の代わり。「もう一回」「とりなおす」でも 同じ系統
  state.mood = manualPlay.mood || "";
  const moodLabel = el("manual-mood").querySelector(`option[value="${state.mood}"]`);
  el("animal-name").textContent = [state.mood && moodLabel ? moodLabel.textContent : "", state.animal].filter(Boolean).join(" ");
  manualPlayHooks = {
    capture: () => { startManualPlay(manualPlay); return true; },   // s1「スマホで とる」・s2「とりなおす」
    fusion: () => { runManualFusion(); return true; },              // s2「がったい!」
  };
  renderManualBadge();
}

function stopManualPlay() {
  if (manualPlay) state.mood = "";   // 手動を 終えたら 系統を 解く(次の 見本・本番に 残さない)
  manualPlay = null;
  manualPlayHooks = null;
  renderManualBadge();
}

function renderManualBadge() {
  let badge = el("dev-manual-badge");
  if (!manualPlay) { if (badge) badge.remove(); return; }
  if (!badge) {
    document.body.insertAdjacentHTML("beforeend", '<p id="dev-manual-badge" class="dev-autoplay-badge dev-manual-badge"></p>');
    badge = el("dev-manual-badge");
  }
  const cand = el("manual-cand").querySelector(`option[value="${manualPlay.cand}"]`);
  const draw = manualPlay.draw === "stall" ? "絵 95%で止まる" : "絵 " + (manualPlay.draw || 20) + "秒";
  const mood = el("manual-mood").querySelector(`option[value="${manualPlay.mood || ""}"]`);
  badge.textContent = "手動テストプレイ(API なし)判定 " + manualPlay.judge + "秒・" + draw + "・系統 " + (manualPlay.mood && mood ? mood.textContent : "未指定") + "・" + (cand ? cand.textContent : "");
}

async function runManualFusion() {
  if (state.generating || !manualPlay) return;
  const { judge, cand } = manualPlay;
  // 絵の時間(2026年12月13日。たまごの色あそびを 長い待ちで 試す):draw = できあがりまで、expected = サーバーが伝える 見込み。
  // 95%で止まる は 見込みを 短く伝え、できあがりを 遅らせる。通常のテストプレイ・自動プレイは TEST_PLAY_DRAW_SECONDS のまま
  const stall = manualPlay.draw === "stall";
  const draw = stall ? 30 : Number(manualPlay.draw) || TEST_PLAY_DRAW_SECONDS;
  const expected = stall ? 10 : draw;
  const img = params.get("img") || DEMO_IMG;
  const photoId = "manual";
  const names = [demoName(), ...DEMO_OTHER_NAMES];
  stopTestPlay();
  const run = testPlayRun;
  await beginFusion();
  if (run !== testPlayRun) return;
  // 判定 → 絵を描き始める(タイプも ここで届く)→ 名前・説明 → 途中の絵 → できあがり(本番の pipeline と同じ順)
  afterSeconds(judge, () => onProgress({ stage: "drawing", expected_seconds: expected, photo_id: photoId, element: demoElement() }));
  afterSeconds(judge + 5, () => onProgress({ stage: "names", name_choices: names, monster_name: names[0], photo_id: photoId, element: demoElement() }));
  afterSeconds(judge + draw * 0.4, () => onProgress({ stage: "partial", image_url: img, index: 1, total: 2, photo_id: photoId }));
  afterSeconds(judge + draw * 0.75, () => onProgress({ stage: "partial", image_url: img, index: 2, total: 2, photo_id: photoId }));
  afterSeconds(judge + draw, async () => {
    onProgress({ stage: "done", photo_id: photoId, image_url: img });
    const sample = await prepareDemoLooks(cand === "now" ? [1, 2] : cand === "late" || cand === "never" ? [1] : []);
    if (run !== testPlayRun) return;
    if (cand === "off") { sample.candidates = 0; sample.candidate_urls = []; }
    if (cand === "fail") { setLook(1, "", "failed"); setLook(2, "", "failed"); }
    await birth(sample);
    if (run !== testPlayRun) return;
    if (cand === "late") afterSeconds(MANUAL_LATE_CANDIDATE_S, () => setLook(2, sample.candidate_urls[2], "ready"));
    const looked = await runLooks(sample);
    if (run !== testPlayRun) return;
    await runNaming(sample.monster, { afterLook: looked });
  });
}

el("demo-manual").addEventListener("click", () => {
  toggleDev(false);   // メニューを閉じて、画面全体で見る
  startManualPlay();
});

// テストプレイの 合体中の連打(2026年11月30日。通しの自動プレイで パワー・魔法陣・区切りの演出を通すため)。
// 半分の回は 満タンまで たたきつづけ、のこりは 何回かに分けて たたいて 手を止める(減っていくところも通る)。
// 誕生の 3秒前には 止める(なまええらびの「連打の守り」に かからないように)
const TEST_MASH_START_S = 1;
const TEST_MASH_STOP_BEFORE_S = 3;
function scheduleTestMash(drawSeconds) {
  const end = 3 + drawSeconds - TEST_MASH_STOP_BEFORE_S;
  const buttons = ["left", "center", "right"];
  const tapAt = (t) => afterSeconds(t, () => {
    if (state.scene === "s3") press(buttons[Math.floor(Math.random() * buttons.length)]);
  });
  if (Math.random() < 0.5) {
    // 満タンまで:1秒に 約12回(100回で 満タン。減る前に 届く)
    for (let t = TEST_MASH_START_S; t < Math.min(end, TEST_MASH_START_S + 11); t += 1 / 12) tapAt(t);
    return;
  }
  // 何回かに分けて:2〜4秒 たたいて 1.5〜3秒 休む
  let t = TEST_MASH_START_S;
  while (t < end) {
    const burstEnd = Math.min(end, t + 2 + Math.random() * 2);
    const rate = 6 + Math.random() * 6;
    for (; t < burstEnd; t += 1 / rate) tapAt(t);
    t += 1.5 + Math.random() * 1.5;
  }
}

// 開発者メニューの「演出を見る」
el("demo-testplay").addEventListener("click", () => {
  toggleDev(false);   // メニューを閉じて、画面全体で見る
  playTestRun();
});
document.querySelectorAll("[data-demo-scene]").forEach((btn) => {
  btn.addEventListener("click", () => showDemo(btn.dataset.demoScene, { progress: Number(el("demo-progress").value) }));
});
el("demo-progress").addEventListener("input", () => {
  const value = Number(el("demo-progress").value);
  el("demo-progress-value").textContent = value.toFixed(2);
  if (state.scene !== "s3") showDemo("s3", { progress: value });
  else showProgressAt(value);
});
el("demo-birth").addEventListener("click", playBirthDemo);
el("demo-name").addEventListener("click", () => {
  // 名前の候補を順番に「選ばれた」ことにする(下のボタンで選んだときと同じ動き。決めたあとでも選び直せる)
  const names = state.nameChoices.length ? state.nameChoices : [demoName(), ...DEMO_OTHER_NAMES];
  const current = state.chosenName || names[0];   // まだ選ばれていなければ、いまの名前(先頭)の次から
  const next = names[(names.indexOf(current) + 1) % names.length];
  onNameChosen({ name: next });
});
el("demo-partial").addEventListener("click", () => {
  // 途中の絵を、見本の絵で 1枚目 → 2枚目 → 1枚目… と進める(#partial-img のあるテーマだけ見える)
  if (state.scene !== "s3") showDemo("s3", { progress: 0.6 });
  if (!el("partial-img")) { toast("このテーマには 途中の絵が ないよ"); return; }
  const next = (Number(stage.dataset.partial || 0) % DEMO_PARTIAL_COUNT) + 1;
  showPartial(params.get("img") || DEMO_IMG, next);
});
// たまごのタイプ(2026年11月27日):がったい中にして、卵を そのタイプに変身させる。
// 卵が まだ出ていなければ がったい中(0.6)を出し、卵が出終わってから(約2秒)変身させる(出ている途中だと 絵が変わるだけで 変身が見えない)
const EGG_APPEAR_WAIT_MS = 2200;
let demoEggTimer = null;
document.querySelectorAll("[data-demo-egg]").forEach((btn) => {
  btn.addEventListener("click", () => {
    demoEggType = btn.dataset.demoEgg;
    document.querySelectorAll("[data-demo-egg]").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
    clearTimeout(demoEggTimer);
    const eggShown = state.scene === "s3" && Number(stage.dataset.level || 0) >= 2;
    if (eggShown) { setEggType(demoEggType); return; }
    showDemo("s3", { progress: 0.6, eggType: "" });   // 無地で出してから
    demoEggTimer = setTimeout(() => setEggType(demoEggType), EGG_APPEAR_WAIT_MS);
  });
});
// ③ 属性の力の 見くらべ(2026年12月14日。design/fusion-wait-03.md):卵が 出ていなければ 出してから(約3.6秒あと)
function demoAura(kind) {
  const fx = window.themeFx;
  if (!fx || !fx.auraPreview) { toast("このテーマには ③ が ないよ"); return; }
  const mood = el("manual-mood").value || "";
  clearTimeout(demoEggTimer);
  const eggShown = state.scene === "s3" && Number(stage.dataset.level || 0) >= 2;
  if (eggShown && fx.auraPreview(kind, mood)) return;
  if (!eggShown) showDemo("s3", { progress: 0.6 });
  demoEggTimer = setTimeout(() => fx.auraPreview(kind, mood), eggShown ? 600 : 3600);
}
el("demo-aura-s").addEventListener("click", () => demoAura("s"));
el("demo-aura-b").addEventListener("click", () => demoAura("b"));
if (window.themeFx && window.themeFx.auraEnabled) el("demo-aura-on").checked = window.themeFx.auraEnabled();
el("demo-aura-on").addEventListener("change", (ev) => {
  if (window.themeFx && window.themeFx.setAuraOn) window.themeFx.setAuraOn(ev.target.checked);
});
if (window.monjanEggPress) el("demo-press-on").checked = window.monjanEggPress();
el("demo-press-on").addEventListener("change", (ev) => {
  if (window.monjanEggPress) window.monjanEggPress(ev.target.checked);
});
el("demo-retake").addEventListener("click", () => {
  showDemo("s3");
  endWithMessage("もういちど とってね", "ひとが うつっているよ");
});
el("demo-reset").addEventListener("click", () => { stopManualPlay(); restart(); });
el("dev-card-open").addEventListener("click", () => showCardPreview(cardId()));
el("dev-card-print").addEventListener("click", printCard);
document.querySelectorAll("[data-demo-sfx]").forEach((btn) => {
  btn.addEventListener("click", () => sound(btn.dataset.demoSfx));
});
// 嵐の雨と風の音:押すたびに 流す(いちばん強い大きさ)・止める
let demoStormOn = false;
el("demo-storm").addEventListener("click", () => {
  if (!window.sfx || !window.sfx.storm) return;
  demoStormOn = !demoStormOn;
  window.sfx.storm(demoStormOn ? 1 : 0);
});

// がったい中の BGM を選ぶ(1〜3・なし)。選んでいるものを太字にする
function renderFusionBgmChoices() {
  const box = el("fusion-bgm-choices");
  if (!window.sfx || !window.sfx.fusionBgmNumbers) return;
  box.replaceChildren();
  const current = window.sfx.getFusionBgm();
  [...window.sfx.fusionBgmNumbers, 0].forEach((number) => {
    const btn = document.createElement("button");
    btn.textContent = number ? "曲" + number : "なし";
    btn.title = number ? "sounds/fusion" + number + ".mp3" : "がったい中も いつもの BGM";
    btn.setAttribute("aria-pressed", String(number === current));
    btn.addEventListener("click", () => {
      window.sfx.setFusionBgm(number);
      renderFusionBgmChoices();
    });
    box.appendChild(btn);
  });
}
renderFusionBgmChoices();

// 誕生の音を選ぶ(いまの音・案1〜3。tools/make_birth_sounds.py)。選んでいるものを太字にする
function renderBirthSeChoices() {
  const box = el("birth-se-choices");
  if (!window.sfx || !window.sfx.birthSes) return;
  box.replaceChildren();
  const current = window.sfx.getBirthSe();
  window.sfx.birthSes.forEach(({ number, label, src }) => {
    const btn = document.createElement("button");
    btn.textContent = label;
    btn.title = src;
    btn.setAttribute("aria-pressed", String(number === current));
    btn.addEventListener("click", () => {
      window.sfx.setBirthSe(number);
      renderBirthSeChoices();
    });
    box.appendChild(btn);
  });
}
renderBirthSeChoices();

// ----------------------------------------------------------------------
// 開発者メニューの共通の項目(バトルの開発者メニュー battle/src/DevMenu.tsx と同じ中身)
// ----------------------------------------------------------------------
document.querySelectorAll("[data-dev-page]").forEach((btn) => {
  btn.addEventListener("click", () => { location.href = btn.dataset.devPage; });
});

// 通しの自動プレイ。/ と /battle/ で sessionStorage を共有して受け渡す(battle/src/devTools.ts と同じ形)
const AUTOPLAY_KEY = "monjan-autoplay";
const AUTOPLAY_BATTLE_DELAY_MS = 3000;   // 誕生のあと、「たたかう!」を押すまで

function readAutoplay() {
  return safely(() => {
    const value = JSON.parse(sessionStorage.getItem(AUTOPLAY_KEY) || "null");
    const slow = !!(value && value.slow === true);   // ゆっくり(止めても 覚えておく。battle/src/devTools.ts と同じ)
    return value && value.on === true ? { on: true, loops: Number(value.loops) || 0, slow } : { on: false, loops: 0, slow };
  }, { on: false, loops: 0, slow: false });
}

function writeAutoplay(autoplay) {
  // 保存できなくても、このページの中では動く
  safely(() => {
    if (autoplay.on || autoplay.slow) sessionStorage.setItem(AUTOPLAY_KEY, JSON.stringify(autoplay));
    else sessionStorage.removeItem(AUTOPLAY_KEY);
  });
  showAutoplay();
}

function showAutoplay() {
  const a = readAutoplay();
  el("dev-autoplay").innerHTML = a.on ? "■ 停止" : "<strong>▶ 開始</strong>";
  el("dev-autoplay-state").textContent = a.on ? "動いています(" + a.loops + "周)" : "止まっています";
  el("dev-autoplay-slow").checked = a.slow;
  let badge = el("dev-autoplay-badge");
  if (a.on && !badge) {
    document.body.insertAdjacentHTML("beforeend", '<p id="dev-autoplay-badge" class="dev-autoplay-badge"></p>');
    badge = el("dev-autoplay-badge");
  }
  if (badge) {
    badge.hidden = !a.on;
    badge.textContent = "自動プレイ中 " + a.loops + "周(D でメニュー → 停止)";
  }
}

// テストプレイを流し、誕生が終わったら少し待って「たたかう!」へ(止められていたら進まない)
function runAutoplayStep() {
  playTestRun(() => setTimeout(() => { if (readAutoplay().on) goBattle(); }, AUTOPLAY_BATTLE_DELAY_MS));
}

el("dev-autoplay").addEventListener("click", () => {
  const on = !readAutoplay().on;
  writeAutoplay({ on, loops: 0, slow: readAutoplay().slow });
  if (on) {
    toggleDev(false);
    runAutoplayStep();
  } else {
    stopTestPlay();
  }
});

el("dev-autoplay-slow").addEventListener("change", (event) => {
  writeAutoplay({ ...readAutoplay(), slow: event.target.checked });
});

// 作ったモンスターで戦う(outputs/ に残っている絵から選ぶ)。メニューを開くたびに読み直す
async function loadRecentMonsters() {
  const list = el("dev-monsters");
  const msg = el("dev-monsters-msg");
  try {
    const data = await fetchJson("/api/recent-monsters");
    list.innerHTML = "";
    data.monsters.forEach((m) => {
      const li = document.createElement("li");
      const btn = document.createElement("button");
      const img = document.createElement("img");
      img.src = m.image;
      img.width = img.height = 56;
      img.loading = "lazy";
      img.alt = "";
      const text = document.createElement("span");
      const name = document.createElement("strong");
      name.textContent = m.name;
      const sub = document.createElement("small");
      sub.textContent = m.animal + " × " + m.object + "・" + String(m.created_at).replace("T", " ");
      text.append(name, sub);
      btn.append(img, text);
      btn.title = "このモンスターでバトルへ";
      btn.addEventListener("click", () => { location.href = "/battle/?photo=" + encodeURIComponent(m.id); });
      li.appendChild(btn);
      // カード(撮影側だけ。バトルの開発者メニューにはない)
      const cardBtn = document.createElement("button");
      cardBtn.className = "dev-monster-sub";
      cardBtn.textContent = "カード";
      cardBtn.title = "このモンスターのカードを重ねて見る";
      cardBtn.addEventListener("click", () => showCardPreview(m.id));
      const pdfBtn = document.createElement("button");
      pdfBtn.className = "dev-monster-sub";
      pdfBtn.textContent = "PDF を作る";
      pdfBtn.title = "outputs/ のフォルダに card.pdf を残す(約8秒)";
      pdfBtn.addEventListener("click", async () => {
        pdfBtn.disabled = true;
        pdfBtn.textContent = "作っています…";
        const res = await saveCardPdf(m.id);
        pdfBtn.disabled = false;
        pdfBtn.textContent = res && res.ok ? "PDF ✓" : "PDF を作る";
        msg.textContent = res && res.ok
          ? "outputs/" + res.output_dir + "/" + res.file + " に保存しました"
          : "PDF を作れませんでした(" + ((res && res.error) || "?") + ")";
      });
      const printBtn = document.createElement("button");
      printBtn.className = "dev-monster-sub";
      printBtn.textContent = "刷る";
      printBtn.title = "はがきで プリンターへ送る(刷ったことがあっても もう一度。.env の PRINT_MODE)";
      printBtn.addEventListener("click", () => requestCardPrint(m.id, msg));
      li.append(cardBtn, pdfBtn, printBtn);
      list.appendChild(li);
    });
    msg.textContent = data.monsters.length ? "" : "まだ ありません(outputs/ が空)。";
  } catch (e) {
    msg.textContent = "一覧を読めませんでした。";
  }
}

// ---- 印刷(2026年12月3日。サーバーの app/printing.py)----
const PRINT_STATUS_LABELS = {
  queued: "待っている", making: "PDF を作っている", sending: "プリンターへ送っている",
  sent: "✓ 送った", saved: "✓ PDF だけ(pdf)", failed: "× 失敗",
};
const PRINT_MODE_LABELS = { off: "off(刷らない)", pdf: "pdf(PDF を作るだけ)", printer: "printer(プリンターへ送る)" };
const PRINT_POLL_MS = 2000;
let printPollTimer = 0;

// 刷る列に積む(force:刷ったことがあっても もう一度)。msgBox に結果を出す
async function requestCardPrint(id, msgBox) {
  try {
    const res = await fetchJson("/api/card-print/" + encodeURIComponent(id) + "?force=true", { method: "POST" });
    msgBox.textContent = res.queued ? "刷る列に積みました(" + res.mode + ")" : res.reason || res.error || res.detail || "積みませんでした";
  } catch (e) {
    msgBox.textContent = "積めませんでした(" + e.message + ")";
  }
  loadPrintJobs();
}

function printTime(iso) { return iso ? String(iso).slice(11, 19) : ""; }

async function loadPrintJobs() {
  clearTimeout(printPollTimer);
  const panel = document.querySelector('[data-dev-panel="print"]');
  if (el("dev").hidden || panel.hidden) return;   // 見ていないときは 読まない
  try {
    const data = await fetchJson("/api/print-jobs");
    const info = el("dev-print-info");
    info.innerHTML = "";
    [
      "送り先:" + (PRINT_MODE_LABELS[data.mode] || data.mode),
      "プリンター:" + data.printer + "(" + data.settings + ")",
      data.engine === "sumatra"
        ? "送り方:SumatraPDF(" + (data.sumatra_found ? "✓ " : "× 見つかりません ") + data.sumatra + ")"
        : "送り方:gdi(紙の左上の角を基準に 実寸で置く)",
      "位置のずれ:右 " + data.offset_mm[0] + "mm・下 " + data.offset_mm[1] + "mm",
    ].forEach((text) => {
      const li = document.createElement("li");
      li.textContent = text;
      info.appendChild(li);
    });
    renderDevmodeInfo(data);
    const tbody = el("dev-print-table").querySelector("tbody");
    tbody.innerHTML = "";
    data.jobs.forEach((job) => {
      const tr = document.createElement("tr");
      const cells = [
        Number.isInteger(job.no) ? String(job.no).padStart(4, "0") : "----",
        job.name + (job.count > 1 ? "(" + job.count + "回目)" : ""),
        (PRINT_STATUS_LABELS[job.status] || job.status) + (job.error ? ":" + job.error : ""),
        printTime(job.queued_at) + (job.finished_at ? " → " + printTime(job.finished_at) : ""),
      ];
      cells.forEach((text, i) => {
        const td = document.createElement("td");
        td.textContent = text;
        if (i === 2 && job.status === "failed") td.className = "dev-error";
        tr.appendChild(td);
      });
      const actions = document.createElement("td");
      const back = job.kind === "back";   // カードの うら(モンスターの フォルダが ない)
      const again = document.createElement("button");
      again.textContent = "刷りなおす";
      again.hidden = back;
      again.addEventListener("click", () => requestCardPrint(job.output_dir, el("dev-print-msg")));
      const pdf = document.createElement("button");
      pdf.textContent = "PDF を見る";
      pdf.disabled = !["sent", "saved", "sending"].includes(job.status);
      pdf.addEventListener("click", () => window.open(
        back ? "/api/card-back-pdf" : "/api/card-sheet-pdf/" + encodeURIComponent(job.output_dir), "_blank"));
      actions.append(again, pdf);
      tr.appendChild(actions);
      tbody.appendChild(tr);
    });
    if (!data.jobs.length) tbody.innerHTML = '<tr><td colspan="5" class="dev-muted">まだ ありません</td></tr>';
  } catch (e) {
    el("dev-print-msg").textContent = "印刷の状態を読めませんでした。";
  }
  printPollTimer = setTimeout(loadPrintJobs, PRINT_POLL_MS);   // 開いているあいだは 2秒ごとに
}

// 用紙の設定(gdi):表用・うら用に 覚えた設定・プリンターの 刷れないふち
function renderDevmodeInfo(data) {
  const list = el("dev-devmode-info");
  list.innerHTML = "";
  const lines = [];
  const gdi = data.gdi;
  if (data.engine !== "gdi") lines.push("PRINT_ENGINE=sumatra なので 使いません(印刷設定の既定で 刷ります)");
  else if (!gdi) lines.push("PRINT_MODE=printer のときに プリンターへ 問い合わせます");
  else if (!gdi.ok) lines.push("× プリンターを 読めません:" + gdi.error);
  else {
    const m = gdi.margins_mm;
    lines.push("プリンター:" + gdi.printer + "(" + gdi.dpi[0] + "dpi・紙 " + gdi.paper_mm.join("×") + "mm)");
    lines.push("刷れないふち:左 " + m.left + "・上 " + m.top + "・右 " + m.right + "・下 " + m.bottom + "mm");
    [["front", "表"], ["back", "うら"]].forEach(([side, label]) => {
      const s = gdi.sides[side] || {};
      const media = (s.media_name || "?") + "(番号 " + s.media_type + ")";
      const from = s.source === "remembered" ? "覚えた設定(" + String(s.saved_at).replace("T", " ") + ")" : "いまの既定";
      lines.push(label + ":" + from + "・用紙の種類 " + media + "・用紙サイズ " + s.paper_size + (s.paper_size === 43 ? "(はがき)" : "") + "・" + s.orientation + (s.warning ? "・⚠ " + s.warning : ""));
    });
  }
  lines.forEach((text) => {
    const li = document.createElement("li");
    li.textContent = text;
    list.appendChild(li);
  });
}

async function rememberDevmode(side, forget) {
  const msgBox = el("dev-devmode-msg");
  try {
    const res = await fetch("/api/print-devmode/" + side + (forget ? "?forget=true" : ""), { method: "POST" });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || res.status);
    msgBox.textContent = forget ? "覚えた設定を 消しました。"
      : (side === "front" ? "表" : "うら") + "用に 覚えました:用紙の種類 " + (data.media_name || "?") + "(番号 " + data.media_type + ")";
  } catch (e) {
    msgBox.textContent = "覚えられませんでした(" + e.message + ")";
  }
  loadPrintJobs();
}
el("dev-devmode-front").addEventListener("click", () => rememberDevmode("front"));
el("dev-devmode-back").addEventListener("click", () => rememberDevmode("back"));
el("dev-devmode-forget").addEventListener("click", async () => {
  await rememberDevmode("front", true);
  await rememberDevmode("back", true);
});

el("dev-print-reload").addEventListener("click", loadPrintJobs);
// 刷らずに 表の PDF を見る(いちばん新しいモンスター。PDF は outputs/<フォルダ>/card-hagaki.pdf に残る)
el("dev-print-front-pdf").addEventListener("click", async () => {
  const msgBox = el("dev-print-msg");
  try {
    const data = await fetchJson("/api/recent-monsters");
    if (!data.monsters.length) { msgBox.textContent = "outputs/ に モンスターが ありません。"; return; }
    msgBox.textContent = "表の PDF を作っています(約8秒)…";
    window.open("/api/card-sheet-pdf/" + encodeURIComponent(data.monsters[0].id) + "?make=true", "_blank");
  } catch (e) {
    msgBox.textContent = "一覧を読めませんでした。";
  }
});
// カードの うら(前の日に まとめて刷る)
el("dev-back-pdf").addEventListener("click", () => {
  el("dev-back-msg").textContent = "うらの PDF を作っています(約8秒)…";
  window.open("/api/card-back-pdf", "_blank");
});
el("dev-back-print").addEventListener("click", async () => {
  const msgBox = el("dev-back-msg");
  const copies = Number(el("dev-back-copies").value) || 0;
  try {
    const res = await fetch("/api/card-back-print?copies=" + copies, { method: "POST" }).then((r) => r.json());
    msgBox.textContent = res.queued ? "うらを " + copies + "枚 刷る列に積みました(" + res.mode + ")" : res.reason || res.error || "積みませんでした";
  } catch (e) {
    msgBox.textContent = "積めませんでした(" + e.message + ")";
  }
  loadPrintJobs();
});
el("dev-print-test").addEventListener("click", async () => {
  const msgBox = el("dev-print-msg");
  try {
    const data = await fetchJson("/api/recent-monsters");
    if (!data.monsters.length) { msgBox.textContent = "outputs/ に モンスターが ありません。"; return; }
    requestCardPrint(data.monsters[0].id, msgBox);
  } catch (e) {
    msgBox.textContent = "一覧を読めませんでした。";
  }
});


// ---- 公開版の みんなのカード(2026年12月10日。サーバーの app/publish.py)----
const PUBLISH_MODE_LABELS = { off: "off(公開しない)", local: "local(手元に作るだけ)", cloudflare: "cloudflare(上げる)" };
const PUBLISH_POLL_MS = 3000;
let publishPollTimer = 0;

async function loadPublishStatus() {
  clearTimeout(publishPollTimer);
  const panel = document.querySelector('[data-dev-panel="publish"]');
  if (!panel || panel.hidden || el("dev").hidden) return;
  try {
    const s = await fetchJson("/api/publish-status");
    const lines = [
      "PUBLISH_MODE:" + (PUBLISH_MODE_LABELS[s.mode] || s.mode) + (s.running ? "" : "(作業は 止まっています。.env を変えたら サーバーを 起動し直す)"),
      "プロジェクト:" + (s.project || "(PUBLISH_PROJECT が ありません)"),
      "載せている カード:" + s.count + " まい" + (s.pending ? "(絵を まだ 作れていない:" + s.pending + " まい)" : ""),
      "最後に作った:" + (s.last_build ? printTime(s.last_build) : "まだ") + "・最後に上げた:" + (s.deploying ? "いま 上げています…" : (s.last_deploy ? printTime(s.last_deploy) : "まだ")),
    ];
    if (s.last_error) lines.push("⚠ " + s.last_error);
    const info = el("dev-publish-info");
    info.textContent = "";
    lines.forEach((t) => { const li = document.createElement("li"); li.textContent = t; info.append(li); });
    el("dev-publish-url").textContent = s.url || "(PUBLISH_PROJECT か PUBLISH_URL を .env に)";
    const qr = el("dev-publish-qr");
    if (s.url && qr.dataset.url !== s.url) { qr.src = "/api/publish-qr?u=" + encodeURIComponent(s.url); qr.dataset.url = s.url; }
    qr.hidden = !s.url;
  } catch (e) {
    el("dev-publish-msg").textContent = "公開の状態を 読めませんでした。";
  }
  publishPollTimer = setTimeout(loadPublishStatus, PUBLISH_POLL_MS);
}

el("dev-publish-reload").addEventListener("click", loadPublishStatus);
el("dev-publish-preview").addEventListener("click", () => window.open("/public-preview/", "_blank"));
el("dev-publish-now").addEventListener("click", async () => {
  const msgBox = el("dev-publish-msg");
  msgBox.textContent = "見に行っています…(上げると 10〜20秒。はじめの1回は wrangler の取りこみで 1分ほど)";
  try {
    const res = await fetch("/api/publish-now", { method: "POST" });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || res.status);
    msgBox.textContent = data.last_error ? "⚠ " + data.last_error : "できました(" + data.count + " まい)";
  } catch (e) {
    msgBox.textContent = "⚠ " + e.message;
  }
  loadPublishStatus();
});
