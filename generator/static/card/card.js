// モンスターカードのページ(/card?id=<photo_id か outputs のフォルダ名か demo>)。
//   ?print=1:絵とフォントを読み終えたら印刷する(撮影の画面の 開発者メニューの「いんさつ」が、見えない iframe で開く)
//   ?name=  :demo のときの名前
//   ?side=back:裏面だけ(スマホのカードの 裏向き)
//   ?sheet=hagaki:はがきに面付け(サーバーが刷る PDF。app/printing.py)。&side=back で うら。&dx= &dy= で 位置を直す(mm)
// 中身は /api/card-data/<id>(app/card.py の to_card)。載せる項目を変えるときは、そこと card.html を直す
"use strict";

const params = new URLSearchParams(location.search);
// ?embed=1:ほかの画面にはめこむ(バトルのありがとうの画面)。背景なしで、カードを窓いっぱいに
const embed = params.get("embed") === "1";
document.documentElement.classList.toggle("embed", embed);
// ?side=back:裏面だけを出す(スマホのカードの 裏向き。phone.js)
document.documentElement.classList.toggle("side-back", params.get("side") === "back");
const cardEl = document.getElementById("card");

// ?sheet=hagaki:はがき(100×148mm)に面付けして刷る(2026年12月7日。サーバーの app/printing.py が この形で PDF にする)。
//   表:カード(63×88mm)を 実寸(左右は 真ん中・上は 宛名面の 切手の枠を よけて 38mm)・まわりに 塗り足し 3mm とトンボ・上に No.・名前・大きさ。スタッフが トンボで 切る。
//   うら(&side=back):カードの うらを 表と同じ 塗り足し 3mm まで 敷き、トンボは 仕上がりの角の 0.5mm 手前まで のばす。
//   郵便はがき(通信面が光沢)を使う。表も うらも 郵便番号の枠の辺を 上にして刷る(左右に 裏返す。上下を 入れかえると ずれる)。
// ?dx= / ?dy=(mm。右・下が +)で 全体を ずらす(プリンターの 位置のずれを直す。.env の PRINT_OFFSET_X_MM / _Y_MM)
const SHEET = params.get("sheet") === "hagaki";
const CARD_SIZE_MM = [63, 88];   // カード1枚(切ったあと)の 大きさ。card.css の .card と そろえる(2026年12月15日に 66×92 から)
const SHEET_SIZE_MM = SHEET ? [100, 148] : CARD_SIZE_MM;   // 画面で見るときの 大きさの もと
if (SHEET) {
  document.documentElement.classList.add("sheet-hagaki");
  const mm = (key) => (Number.isFinite(Number(params.get(key))) ? Number(params.get(key)) : 0);
  document.documentElement.style.setProperty("--dx", mm("dx") + "mm");
  document.documentElement.style.setProperty("--dy", mm("dy") + "mm");
  // 紙の大きさ(card.css の @page は カード1枚の 63×88mm。あとに書いたほうが効く)
  const page = document.createElement("style");
  page.textContent = "@page { size: 100mm 148mm; margin: 0; }";
  document.head.appendChild(page);
}

// タイプのバッジ:アイコン(撮影の画面 static/common/core.js の ELEMENT_STYLES と同じ)と名前。
// タイプの漢字1字をそのまま出す(2026年11月16日 依頼者:もう少し漢字を使う。闇も漢字でよい)
const ELEMENT_LABELS = {
  "火": { icon: "🔥", label: "火" },
  "水": { icon: "💧", label: "水" },
  "草": { icon: "🌿", label: "草" },
  "光": { icon: "✨", label: "光" },
  "雷": { icon: "⚡", label: "雷" },
  "闇": { icon: "🌙", label: "闇" },
  "風": { icon: "🌪️", label: "風" },
  "土": { icon: "🪨", label: "土" },
  "無": { icon: "⚪", label: "ノーマル" },
};

// ⚔♥ の枠の数(いちばん多いときの数だけ並べ、数だけ「満」にする。攻撃は 1〜3、体力は 3〜5)。
// 文字と見た目は じゃんけんバトルと同じ(battle/src/App.tsx の Swords・Hearts、styles/base.css)
const ATTACK_SLOTS = 3;
const HP_SLOTS = 5;
const ATTACK_ICON_SRC = "/static/card/monjan_attack_crossed_swords.png";

// 名前の文字の大きさ(mm)。枠に収まるまで小さくする
const NAME_SIZE_MAX = 5;
const NAME_SIZE_MIN = 3;
const NAME_SIZE_STEP = 0.2;

function set(id, text) {
  document.getElementById(id).textContent = text;
}

// 攻撃画像 / ♥♥♥♥♥ を作り、数だけ「満」(.on)にする。見た目は card.css
function fillIcons(id, glyph, count, slots, imageSrc = "") {
  const box = document.getElementById(id);
  box.innerHTML = "";
  for (let i = 0; i < slots; i++) {
    const icon = document.createElement(imageSrc ? "img" : "span");
    icon.className = "icon" + (i < count ? " on" : "");
    if (imageSrc) {
      icon.src = imageSrc;
      icon.alt = "";
      icon.draggable = false;
    } else {
      icon.textContent = glyph;
    }
    box.appendChild(icon);
  }
  box.setAttribute("aria-label", count + " / " + slots);
}

// 名前が枠からはみ出さない大きさにする(フォントを読み終えてから呼ぶ。印刷・PDF も同じ大きさになる)。
// ※ 2026年11月9日:文字数で小さくしていたころ、「ワニタップ」の「プ」の右が切れた
function fitName() {
  const name = document.getElementById("card-name");
  let size = NAME_SIZE_MAX;
  name.style.fontSize = size + "mm";
  // 枠の幅は、名前の要素の幅(バッジの残り)。zoom の影響を受けないよう、要素の中の比で比べる
  while (size > NAME_SIZE_MIN && name.scrollWidth > name.clientWidth + 0.5) {
    size = Math.max(NAME_SIZE_MIN, +(size - NAME_SIZE_STEP).toFixed(2));
    name.style.fontSize = size + "mm";
  }
  return size;
}

// No.(その日に作った順)。4けた。番号のないもの(CPU 用など)は ----
function formatNo(no) {
  return "No." + (Number.isInteger(no) ? String(no).padStart(4, "0") : "----");
}

// 画面で見るときは、カードを窓いっぱいに大きく見せる(印刷は CSS の @media print で実寸)
function fitPreview() {
  const mm = 96 / 25.4;   // 1mm の CSS ピクセル
  const [w, h] = SHEET_SIZE_MM;
  const zoom = Math.min(window.innerWidth / (w * mm), window.innerHeight / (h * mm)) * (embed ? 1 : 0.9);
  // はめこみは 窓が実寸より小さいこともある(スマホの横向きの「みんなのカード」など)ので、窓に合わせて縮める
  document.documentElement.style.setProperty("--zoom", Math.max(zoom, embed ? 0.3 : 1).toFixed(3));
}
window.addEventListener("resize", fitPreview);
fitPreview();

// はめこまれた枠(iframe)の大きさが変わったら 合わせ直す(2026年12月1日)。
// スマホのカード(phone.js)は 隠れた画面(幅0)で読みこんでから見せるが、iPhone の Safari は そのとき resize を送らず、
// カードが 等倍(枠より小さい)のままになった。枠の大きさを見張って、変わったときだけ 大きさと名前の字を決め直す
let lastFrameSize = window.innerWidth + "x" + window.innerHeight;
function refitIfResized() {
  const size = window.innerWidth + "x" + window.innerHeight;
  if (size === lastFrameSize) return;
  lastFrameSize = size;
  fitPreview();
  if (cardEl.dataset.ready === "1") fitName();
}
if (window.ResizeObserver) new ResizeObserver(refitIfResized).observe(document.documentElement);

function fill(card) {
  cardEl.dataset.element = card.element;
  const name = document.getElementById("card-name");
  name.textContent = card.name;
  const el = ELEMENT_LABELS[card.element] || { icon: "", label: card.element };
  set("card-element-icon", el.icon);
  set("card-element-label", el.label);
  set("card-recipe", card.animal && card.object ? card.animal + " × " + card.object : "");
  fillIcons("card-attack", "", card.attack, ATTACK_SLOTS, ATTACK_ICON_SRC);
  fillIcons("card-hp", "♥", card.hp, HP_SLOTS);
  set("card-desc", card.description);
  set("card-no", formatNo(card.no));
  // はがきの下の余白:スタッフが 取り違えないよう No. と名前(切ると 捨てるところ)
  // はがきの 下の余白:No.・名前・カードの大きさ(切る大きさを スタッフが 見て分かるように。2026年12月8日)
  set("sheet-no", formatNo(card.no) + "  " + card.name + "  ・  " + CARD_SIZE_MM.join("×") + "mm");
}

// 絵が読み終わるのを待つ(読めなくても止めない)
function loadImage(src) {
  const img = document.getElementById("card-img");
  return new Promise((resolve) => {
    img.onload = () => resolve(true);
    img.onerror = () => resolve(false);
    img.src = src;
  });
}

async function main() {
  const id = params.get("id") || "demo";
  const query = params.get("name") ? "?name=" + encodeURIComponent(params.get("name")) : "";
  try {
    // data= があれば その中身で描く(バトルの見本・看板のモンスター。撮影していないので サーバーに データがない。2026年12月13日。
    // 形は /api/card-data と同じ。battle/src/integration.ts の cardDataOf)
    let card;
    if (params.has("data")) {
      card = JSON.parse(params.get("data"));
    } else {
      const res = await fetch("/api/card-data/" + encodeURIComponent(id) + query);
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail || res.status);
      card = await res.json();
    }
    fill(card);
    // 絵・ロゴ・フォントを読み終えてから印刷する(ロゴは読めなくても止めない)
    const logo = document.getElementById("card-logo");
    const mark = document.getElementById("card-mark");   // 裏面(2ページ目)のマーク
    const [hasImage] = await Promise.all([loadImage(card.image), document.fonts.ready, logo.decode().catch(() => {}), mark.decode().catch(() => {})]);
    fitName();
    cardEl.dataset.ready = "1";
    if (embed && window.parent !== window) {
      window.parent.postMessage(hasImage ? "monjan-card-ready" : "monjan-card-error", location.origin);
    }
    if (params.get("print") === "1") {
      window.print();   // 印刷のダイアログが閉じる(キオスクの印刷なら送り終える)まで、ここで止まる
      // 撮影の画面の見えない iframe で開いているときは、終わったことを知らせる(画面が iframe を片づける)
      if (window.parent !== window) window.parent.postMessage("monjan-card-printed", location.origin);
    }
  } catch (e) {
    if (embed && window.parent !== window) window.parent.postMessage("monjan-card-error", location.origin);
    const err = document.getElementById("card-error");
    err.hidden = false;
    err.textContent = "カードを つくれませんでした(" + e.message + ")";
  }
}

// 撮影の画面に重ねて見せているときは、カードの中でキーを押しても閉じられるように知らせる(static/common/core.js の showCardPreview)
if (window.parent !== window && params.get("print") !== "1" && !embed) {
  document.addEventListener("keydown", () => window.parent.postMessage("monjan-card-close", location.origin));
}

main();
