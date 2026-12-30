// おわりの「作品ページへ戻る」の行き先。公開するのは1つだけで、リンクの最後の印で 行き先を変える。
//   …/monjan-demo/?from=a → a のページ / 印なし・知らない印 → ボタンを出さない(友だちに 遊んでもらうだけのとき)
// 行き先は ここに書いたものだけ。リンクに 行き先そのものは書けないようにして、関係のないサイトへ 飛ばされるのを防ぐ
(() => {
  const HOMES = {
    a: "https://rikuruut.github.io/website-portfolio/index.html",
    b: "https://k-kiryu.github.io/portfolio_site/skill.html",
  };
  const KEY = "monjan-demo-from";   // ページを移っても 読み直しても 忘れないように(このタブのあいだだけ)
  const known = (mark) => (Object.hasOwn(HOMES, mark ?? "") ? mark : "");
  const asked = new URLSearchParams(location.search).get("from");
  let from = known(asked);
  try {
    if (asked === null) from = known(sessionStorage.getItem(KEY));
    else sessionStorage.setItem(KEY, from);
  } catch { /* 残せないときは 印のある最初のページだけ */ }
  window.MONJAN_SITE = { portfolioUrl: HOMES[from] ?? "", from };
})();
