"use strict";
const $ = id => document.getElementById(id);
const el = (tag, text) => {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  return node;
};
let tab = "summary", page = 0, data, request = 0, output, allData;
const statuses = {queued:"順番待ち",waiting_no:"番号待ち",making:"PDF作成中",sending:"送信中",
  sent:"送信済み",failed:"失敗",saved:"PDF保存"};
const hands = ["未確認","手渡し待ち","手渡し済み","排紙なし"];
const number = n => n == null ? "—" : String(n).padStart(4,"0");
const yen = usd => Math.round(usd * data.rate).toLocaleString("ja-JP") + " 円";
const time = s => Math.floor(s/60)+"分"+String(Math.floor(s%60)).padStart(2,"0")+"秒";
const total = rows => rows.reduce((n, r) => n + r.usd, 0);
const labels = {pending:"未確認",local:"非公開",allow:"友人のみ",exhibit:"友人＋会場",public:"一般公開",listed:"既存Web掲載",listed_friend:"既存Web＋友人"};
const destinations = {pending:"共有なし",local:"共有なし",allow:"友人PC",exhibit:"友人PC・会場ギャラリー",
  public:"友人PC・会場ギャラリー・一般公開サイト",listed:"Web掲載のみ（友人同期なし）",listed_friend:"既存Web掲載と友人PC（会場なし）"};
let scope="";
const sharingLabel = r => r.image ? "受信作品" : labels[r.sharing];
const tables = {
  monsters: {
    headings:["作成日時","No.","名前","動物","物","属性","攻撃","体力","公開範囲","確認事項"],
    values:r=>[r.at,number(r.no),r.name,r.animal,r.object,r.element,r.attack*1000,r.hp*1000,sharingLabel(r),r.reason],
    note:"一般公開は友人と会場を含みます。既存Web掲載に友人だけ追加するには「既存Web＋友人」を選択。Web更新停止中はサイトの掲載内容は変わりません。"
  },
  plays: {
    headings:["開始日時","体験","区分","結果","経過秒","No.","作品名"],
    values:r=>[r.at,r.mode,r.test?"テスト":"本番",r.result,r.seconds,number(r.no),r.name],
    note:"経過時間は最後に記録された時点まで。統計には本番の完了分のみを使用。"
  },
  prints: {
    headings:["日付・日時","No.","作品名","印刷回数","状態","受け渡し"],
    values:r=>[r.at,number(r.no),r.name,r.attempt,statuses[r.status]||r.status,hands[r.hand]||"記録なし"],
    note:"旧版の記録は作品ごとに最後の印刷のみ。送信済みは排紙の保証を含みません。"
  },
  costs: {
    headings:["日時","区分","推定料金（ドル）","推定料金（円）"],
    values:r=>[r.at,r.kind,r.usd.toFixed(6),(r.usd*data.rate).toFixed(2)]
  }
};
function group(rows, key) {
  const groups = new Map();
  for (const r of rows) {
    const label = key(r) || "未設定";
    groups.set(label, (groups.get(label)||0)+1);
  }
  return [...groups].sort((a,b)=>b[1]-a[1]);
}
function chart(title, rows) {
  const box = el("article");
  box.append(el("h2",title));
  if (!rows.length) box.append(el("p","この期間の記録はありません"));
  const max = Math.max(1,...rows.map(r=>r[1]));
  for (const [label,value] of rows) {
    const line = el("div");
    line.className = "line";
    const bar = el("progress");
    bar.max = max;
    bar.value = value;
    bar.setAttribute("aria-label",label);
    line.append(el("span",label),bar,el("b",value));
    box.append(line);
  }
  return box;
}
function overview() {
  const done = data.plays.filter(r=>!r.test && r.result==="完了");
  const avg = done.length ? done.reduce((s,r)=>s+r.seconds,0)/done.length : null;
  const usd = total(data.costs);
  const metrics = el("div");
  metrics.className="metrics";
  for (const [label,value,key] of [
    ["本番の完了回数",done.length+" 回","plays"],
    ["モンスター",data.monsters.length+" 体","monsters"],
    ["平均プレイ時間",avg==null?"—":time(avg),"plays"],
    ["推定API料金",yen(usd),"costs"]
  ]) {
    const button = el("button",label);
    button.append(el("strong",value));
    button.onclick = ()=>select(key);
    metrics.append(button);
  }
  const animals = group(data.monsters,r=>r.animal);
  const elements = group(data.monsters,r=>r.element);
  const days = group(done,r=>r.at.slice(0,10)).sort((a,b)=>b[0].localeCompare(a[0]));
  const charts = el("div");
  charts.className="charts";
  charts.append(chart("人気の動物　上位5種",animals.slice(0,5)),
    chart("属性別の作品数",elements),chart("本番の完了回数　直近5日",days.slice(0,5)));
  $("content").append(metrics,charts);
  $("note").textContent="プレイ統計はテスト・未完了を除外。料金は記録のある全処理を対象に、1ドル＝"+data.rate+"円で試算。";
  output = [["項目","対象","値"],["本番完了回数","期間内",done.length],["平均秒数","期間内",avg],
    ["モンスター数","期間内",data.monsters.length],["推定料金（ドル）","期間内",usd.toFixed(6)],
    ["推定料金（円）","期間内",(usd*data.rate).toFixed(2)],
    ...animals.map(r=>["動物",...r]),...elements.map(r=>["属性",...r]),...days.map(r=>["日別完了",...r])];
}
function sharingControls(info,r) {
  if (r.image) return;
  const box=el("div");
  box.className="sharing";
  const select=el("select");
  select.setAttribute("aria-label",r.name+" の公開範囲");
  select.title=destinations[r.sharing];
  for (const [key,label] of Object.entries(labels)) {
    if (key.startsWith("listed") && !r.sharing.startsWith("listed")) continue;
    const opt=el("option",label);
    opt.value=key;
    opt.disabled=!["pending","local"].includes(key) && !r.revision;
    select.append(opt);
  }
  select.value=r.sharing;
  select.dataset.state=r.sharing;
  select.onchange=async()=>{
    const state=select.value;
    const warning=["local","pending"].includes(state) ? "今後の共有を止めます。" :
      "権利と本人の同意を確認してください。会場は即時、友人・Webは各機能の稼働時に反映されます。";
    if (!confirm("No."+number(r.no)+" "+r.name+"\n"+destinations[r.sharing]+" → "+destinations[state]+
      "\n"+warning+"\n送信済みの記録は残ります。Webの掲載変更にはサイト更新が必要です。"+
      (r.sharing.startsWith("listed") && !state.startsWith("listed") ? "\n変更後は既存Web掲載の選択肢に戻せません。" : ""))) {
      select.value=r.sharing;
      return;
    }
    select.disabled=true;
    try {
      const resp=await fetch("/api/manage/sharing",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({target:r.target,state,revision:r.revision})});
      if (!resp.ok) throw Error(resp.status===409 ? (await resp.json()).detail : "設定を保存できませんでした。");
      r.sharing=state;
      render();
    } catch(err) {
      select.value=r.sharing;
      alert(err.message+" 最新に更新して設定を確認してください。");
    } finally { select.disabled=false; }
  };
  box.append(select);
  if (r.reason) box.append(el("small",r.reason));
  info.append(box);
}
function cards(rows) {
  const grid = el("div");
  grid.className="cards";
  for (const r of rows) {
    const item = el("article");
    item.className="card";
    const img = el("img");
    img.alt = r.name;
    img.src = r.image ? "/api/manage/art/"+encodeURIComponent(r.image) :
      "/api/manage/thumb/"+encodeURIComponent(r.target)+"?v="+encodeURIComponent(r.revision);
    const info = el("div");
    info.append(el("em",(r.device?"PC "+r.device+"　":"")+"No."+number(r.no)+"　"+(r.element||"")),el("b",r.name),
      el("span",r.animal+" × "+r.object),el("time",r.at.slice(0,10)));
    sharingControls(info,r);
    item.append(img,info);
    grid.append(item);
  }
  return grid;
}
function table(spec, rows) {
  const wrap = el("div");
  wrap.className="table";
  const t = el("table");
  const head = t.createTHead().insertRow();
  for (const title of spec.headings) head.append(el("th",title));
  const body = t.createTBody();
  for (const r of rows) {
    const row = body.insertRow();
    for (const value of spec.values(r)) row.append(el("td",value??"—"));
  }
  wrap.append(t);
  return wrap;
}
function render() {
  if (!data) return;
  $("content").replaceChildren();
  $("count").textContent="";
  $("prev").hidden=$("next").hidden=true;
  $("find").hidden=tab==="summary";
  $("csv").disabled=false;
  if (tab==="summary") return overview();
  const base=tables[tab];
  const spec=data.sync?.device ? {...base, headings:["端末",...base.headings],
    values:r=>["PC "+r.device,...base.values(r)]} : base;
  const q=$("find").value.trim().normalize("NFKC").toLowerCase();
  const matches=data[tab].filter(r=>!q || spec.values(r).join(" ").normalize("NFKC").toLowerCase().includes(q));
  const rows=tab==="monsters" && scope ? matches.filter(r=>sharingLabel(r)===scope) : matches;
  if (tab==="monsters") {
    page=Math.min(page,Math.max(0,Math.ceil(rows.length/8)-1));
    const summary=el("div");
    summary.className="share-filters";
    for (const label of ["",...Object.values(labels)]) {
      const count=matches.filter(r=>!label || sharingLabel(r)===label).length;
      const b=el("button",(label||"すべて")+" "+count);
      b.setAttribute("aria-pressed",String(scope===label));
      b.onclick=()=>{ scope=label; page=0; render(); };
      summary.append(b);
    }
    $("content").append(summary);
  }
  output = [spec.headings,...rows.map(spec.values)];
  const size=8, start=page*size, slice=rows.slice(start,start+size);
  if (slice.length) $("content").append(tab==="monsters"?cards(slice):table(spec,slice));
  else {
    const p=el("p","該当する記録はありません。期間や検索条件を変更してください。");
    p.className="empty";
    $("content").append(p);
  }
  $("note").textContent=spec.note || "該当分の合計　"+yen(total(rows))+"（1ドル＝"+data.rate+"円換算・請求額は未確認）";
  $("prev").hidden=$("next").hidden=rows.length<=size;
  $("prev").disabled=!page;
  $("next").disabled=start+size>=rows.length;
  $("count").textContent=(rows.length?(start+1)+"–"+(start+slice.length)+" / ":"")+rows.length+"件";
  $("csv").disabled=!rows.length;
}
function select(key) {
  scope="";
  tab=key;
  page=0;
  $("find").value="";
  for (const b of document.querySelectorAll("[data-tab]")) b.setAttribute("aria-pressed",String(b.dataset.tab===tab));
  render();
}
function filterDevice() {
  if (!allData) return;
  data={...allData};
  const device=$("device").value;
  if (device) {
    for (const key of Object.keys(tables)) data[key]=allData[key].filter(r=>r.device===device);
  }
  page=0;
  render();
}
$("device").onchange=filterDevice;
let webBusy=false, webState;
function webButtons() {
  const locked=webBusy || !webState;
  $("webAuto").disabled=locked || Boolean(webState?.blocked && !webState?.auto);
  $("webNow").disabled=locked || Boolean(webState?.blocked);
  $("webAuto").setAttribute("aria-checked",String(!!webState?.auto));
  $("webAuto").textContent="Web自動公開　"+(webState?.auto?"ON":"OFF");
  $("refresh").disabled=webBusy;
}
function webMessage(message,error=false) {
  $("webMessage").setAttribute("role",error?"alert":"status");
  $("webMessage").textContent=message;
}
let webPoll;
function displayUpdate(record) {
  clearTimeout(webPoll);
  if (!record) return;
  const running=record.state==="running";
  webMessage((running?"":"前回の手動更新　")+record.at+"　"+record.message+(running?"　ゲームを終了しないでください。":""),
    ["error","interrupted"].includes(record.state));
  if (running) watchUpdate();
}
function watchUpdate() {
  clearTimeout(webPoll);
  webPoll=setTimeout(async()=>{
    try {
      const response=await fetch("/api/manage/web-status",{cache:"no-store"});
      const record=await response.json();
      if (webPoll && record) displayUpdate(record);
      else if (webPoll && webBusy) watchUpdate();
    } catch {
      if (webPoll && webBusy) watchUpdate();
    }
  },1500);
}
async function webRequest(action,confirmation="") {
  const res=await fetch("/api/manage/web",{method:"POST",cache:"no-store",
    headers:{"Content-Type":"application/json"},body:JSON.stringify({action,confirmation})});
  const result=await res.json();
  if (!res.ok) throw Error(typeof result.detail==="string"?result.detail:"更新できませんでした。");
  return result;
}
async function changeWeb(action) {
  if (webBusy || !webState) return;
  webBusy=true;
  webButtons();
  try {
    let token="";
    if (action!=="off") {
      webMessage("公開中の図鑑と、全期間の掲載対象を照合しています…");
      const p=await webRequest("preview");
      const list=ids=>ids.slice(0,10).map(id=>"No."+id.split("-")[1]).join("、")+(ids.length>10?" ほか":"");
      const msg=[action==="on"?"Web自動公開をオンにしますか？":"今すぐ図鑑を更新しますか？",
        "公開中 "+p.before+"体 → 更新後 "+p.after+"体（全期間）",
        "追加 "+p.added.length+"体　"+list(p.added),"取り下げ "+p.removed.length+"体　"+list(p.removed),
        p.after===0?"注意　公開中のカードをすべて取り下げます。":"誰でも閲覧できるWebサイトに反映します。",
        action==="on"?"今後は公開範囲の変更も自動で反映されます。":"自動公開の設定は変わりません。"];
      if (!confirm(msg.join("\n"))) {webMessage("キャンセルしました。公開サイトは変更していません。");return;}
      token=p.confirmation;
    }
    webMessage(action==="now"?"Web図鑑を更新中です。「反映完了」までゲームを終了しないでください。":"設定を保存しています…");
    if (action==="now") watchUpdate();
    webState=await webRequest(action,token);
    if (data) {
      data.channels.web=webState.mode;
      showChannels(data.channels,data.sync);
    }
    webMessage(action==="now"?webState.lastUpdate.message:
      action==="on"?"自動公開をオンにしました。バックグラウンドで更新します。":"自動公開を停止しました。公開済みの図鑑は残ります。");
  } catch(err) {
    webMessage(err.message+" 「最新に更新」で設定を確認できます。",true);
  } finally {clearTimeout(webPoll);webPoll=null;webBusy=false;webButtons();}
}
$("webAuto").onclick=()=>changeWeb(webState.auto?"off":"on");
$("webNow").onclick=()=>changeWeb("now");
function showChannels(ch,sync) {
  const webMode=ch.role==="B" ? (sync.enabled?"共通図鑑へ送信（PC Aで公開）":"共通図鑑への送信停止中") :
    ch.relay && ch.web!=="off"?"親PCへ転送":{off:"停止中",local:"見本のみ",cloudflare:"自動公開"}[ch.web];
  $("channels").textContent="Web更新　"+webMode+
    "　｜　運営画面　"+(ch.ops?"オン":"オフ")+"　｜　カード番号　"+{off:"PC別",main:"親PC",sub:"子PC"}[ch.link];
}
async function load(refresh=false) {
  if (!webBusy) {webState=null;webButtons();}
  const id=++request;
  const start=$("start").value, end=$("end").value;
  data=allData=null;
  $("csv").disabled=true;
  $("prev").hidden=$("next").hidden=$("notice").hidden=true;
  $("note").textContent=$("count").textContent="";
  $("content").textContent="記録を読み込んでいます…";
  $("updated").textContent="読み込み中";
  try {
    if (start && end && start>end) throw Error("終了日を開始日以降にしてください。");
    const response=await fetch("/api/manage/records",{method:"POST",cache:"no-store",
      headers:{"Content-Type":"application/json"},signal:AbortSignal.timeout(30000),
      body:JSON.stringify({refresh,start:start||undefined,end:end||undefined})});
    if (!response.ok) throw Error("ゲームPCで「最新に更新」を押してください。");
    const result=await response.json();
    if (id!==request) return;
    data=allData=result;
    const sync=data.sync;
    showChannels(data.channels,sync);
    if (!webBusy) {
      webState=data.webControls;
      webButtons();
      webMessage(webState.blocked || (webState.auto?"公開対象の変更を自動で反映します。":"自動公開がオフでも、手動で1回だけ更新できます。"));
      if (!webState.blocked && webState.lastUpdate) displayUpdate(webState.lastUpdate);
    }
    $("sync").textContent=sync?.enabled ? (sync.device?"PC "+sync.device+"　":"")+sync.state+
      (sync.last?"　最終同期 "+sync.last:"") : "同期オフ・このPCのみ";
    $("device").hidden=!sync?.device;
    if (!sync?.device) $("device").value="";
    page=0;
    $("updated").textContent="最終更新　"+data.info.at;
    const warnings=[];
    if (data.info.skipped) warnings.push("読み取れない記録 "+data.info.skipped+" 件を除外しました。");
    if (data.info.ops_missing) warnings.push("運営DBが見つかりません。プレイ履歴は未取得です。");
    $("notice").textContent=warnings.join(" ");
    $("notice").hidden=!warnings.length;
    filterDevice();
  } catch (err) {
    if (id!==request) return;
    $("updated").textContent="未更新";
    $("content").textContent=err.message;
  }
}
for (const b of document.querySelectorAll("[data-tab]")) b.onclick=()=>select(b.dataset.tab);
$("prev").onclick=()=>{page--;render();};
$("next").onclick=()=>{page++;render();};
$("find").oninput=()=>{page=0;render();};
$("start").onchange=$("end").onchange=()=>load();
$("refresh").onclick=()=>load(true);
$("today").onclick=()=>{
  $("start").value=$("end").value=new Date(Date.now()+9*3600000).toISOString().slice(0,10);
  load();
};
$("all").onclick=()=>{
  scope="";
  $("start").value=$("end").value=$("find").value="";
  load();
};
$("csv").onclick=()=>{
  const cell=value=>{
    let s=String(value??"");
    if (/^\s*[=+\-@]/.test(s)) s="'"+s;
    return '"'+s.replaceAll('"','""')+'"';
  };
  const csv=output.map(row=>row.map(cell).join(",")).join("\r\n");
  const url=URL.createObjectURL(new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8"}));
  const link=el("a");
  link.href=url;
  link.download="monjan-"+tab+"-"+($("device").value||"all")+"-"+($("start").value||"all")+"-"+($("end").value||"all")+".csv";
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
};
load(true);
