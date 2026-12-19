"use strict";
const $ = id => document.getElementById(id);
const esc = v => String(v ?? "").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
const clock = ms => new Date(ms).toLocaleTimeString("ja-JP",{timeZone:"Asia/Tokyo",hour12:false});
const duration = ms => ms == null ? "—" : Math.floor(ms/60000)+"分"+String(Math.floor(ms/1000)%60).padStart(2,"0")+"秒";
const num = n => "No."+(Number.isInteger(n) ? String(n).padStart(4,"0") : "----");
const thumb = target => '<img alt="" loading="lazy" src="/api/gallery-thumb/'+encodeURIComponent(target)+'">';
const row = (k,v) => '<div class="row"><span>'+esc(k)+'</span><b>'+esc(v)+'</b></div>';
const statuses = {queued:"順番待ち",waiting_no:"番号待ち",making:"PDF作成中",sending:"送信中",sent:"排紙確認待ち",failed:"失敗・要確認",saved:"PDF保存のみ"};
const printModes = {printer:"実機へ送信",pdf:"PDFのみ",off:"印刷オフ"};
let data, timer, online=false, busy=false, showAll=false, page="live", generation=0, lastJobs="", lastHistory="";
async function api(name, body) {
  const res = await fetch("/api/ops/"+name, {cache:"no-store", signal:AbortSignal.timeout(7000),
    ...(body ? {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)} : {})});
  if (!res.ok) throw res.status;
  return res.json();
}
function lock() {
  generation++;
  clearTimeout(timer);
  data=null;
  online=false;
  $("login").hidden=false;
  $("app").hidden=$("logout").hidden=true;
  $("network").textContent="未接続";
  $("code").value="";
  for (const id of ["jobs","history","current","settings","metrics","warnings","error","issued"]) $(id).replaceChildren();
  lastJobs=lastHistory="";
}
$("login").onsubmit=async e=>{
  e.preventDefault();
  try {
    await api("login",{code:$("code").value});
    $("msg").textContent=$("code").value="";
    poll();
  } catch(err) {
    $("msg").textContent=err===429?"1分後にお試しください":err===401?"コードが無効です。ゲームPCで再発行してください。":"接続できません。Wi-Fiを確認してください。";
  }
};
$("logout").onclick=async()=>{
  try {await api("logout",{});lock();}
  catch {$("error").textContent="ログアウトできません。通信復帰後にもう一度操作してください。";}
};
$("pairing").hidden=!["localhost","127.0.0.1","[::1]"].includes(location.hostname);
$("pair").onclick=async()=>{
  try { $("issued").textContent=(await api("pair",{})).code+"  （10分・1回）"; }
  catch { $("issued").textContent="発行できませんでした"; }
};
document.querySelectorAll("nav button").forEach(b=>b.onclick=()=>{
  page=b.dataset.page;
  for(const item of document.querySelectorAll("nav button")) {
    $(item.dataset.page).hidden=item!==b;
    item.classList.toggle("selected",item===b);
  }
  if(page==="records") loadHistory();
});
async function poll() {
  clearTimeout(timer);
  const token=++generation;
  try {
    const next=await api("live");
    if(token!==generation) return;
    data=next;
    if(!online)$("error").textContent="";
    online=true;
    $("login").hidden=true;
    $("app").hidden=$("logout").hidden=false;
    $("network").textContent="● 接続中　"+clock(data.now)+" 更新";
    if(!$("date").value) $("date").value=data.day;
    render();
    if(page==="records") await loadHistory();
  } catch(err) {
    if(token!==generation) return;
    if(err===401) return lock();
    online=false;
    $("network").textContent="更新停止　"+(data?"最終 "+clock(data.now):"");
    $("warnings").textContent="最新情報を取得できません。ゲームPCとWi-Fiを確認してください。";
    if(!data||err===503) $("error").textContent=err===503?"記録を取得できません。ゲームPCの保存先を確認してください。":"接続を再試行中です";
    document.querySelectorAll("#jobs button").forEach(b=>b.disabled=true);
    lastJobs="";
  } finally {
    if(token===generation) timer=setTimeout(poll,2000);
  }
}
function render() {
  const {active:a,jobs,summary:s}=data;
  const waiting=jobs.filter(j=>j.hand===0&&j.status==="sent").length;
  const ready=jobs.filter(j=>j.hand===1).length;
  const failed=jobs.filter(j=>j.hand===0&&j.status==="failed").length;
  const stale=a&&data.now-a.updated>15000;
  const warnings=[];
  if(data.fault) warnings.push("記録に失敗しました。ゲームPCのログを確認してください");
  if(data.printLocked) warnings.push("実機印刷は停止中です。ゲームPCの F2 → 実機印刷 で開始できます");
  else if(data.printing!=="printer") warnings.push(printModes[data.printing]+"・紙は出ません");
  if(data.dry) warnings.push("テスト生成中");
  if(failed) warnings.push("印刷失敗 "+failed+"件");
  if(data.printing==="printer"&&data.missing.length) warnings.push("印刷受付を確認できません "+data.missing.length+"件");
  if(stale) warnings.push("ゲーム画面の更新停止");
  if(a?.cardError) warnings.push("作品情報を確認できません");
  if(a?.stage==="retry"||a?.stage==="error") warnings.push("ゲーム画面を確認してください");
  if(data.publishError) warnings.push("公開エラー");
  $("warnings").textContent=warnings.join("　／　");
  $("metrics").innerHTML=[["本日の完了",s.total+"回"],["平均体験時間",duration(s.average)],["排紙確認待ち",waiting+"枚"],["手渡し待ち",ready+"枚"]]
    .map(([k,v])=>"<div>"+k+"<b>"+v+"</b></div>").join("");
  const c=a?.card;
  const t=stale?a.updated:data.now;
  $("current").innerHTML="<h2>現在の体験</h2>"+(!a?"<p>進行中の記録はありません</p>":
    "<p>"+(a.test?"テスト ・ ":"")+data.modes[a.mode]+"</p>"+
    (c?thumb(c.output_dir)+"<h1>"+num(c.no)+" "+esc(c.name)+"</h1>":"")+
    "<b>"+data.stages[a.stage]+"</b><strong>"+duration(t-a.started)+"</strong><small>この画面で "+duration(t-a.since)+"</small>");
  $("settings").innerHTML=row("AI生成設定",data.dry?"テスト":"実生成")+row("撮影スマホ",data.phone?"接続中":"未接続")+
    row("印刷設定",printModes[data.printing])+row("カード公開",data.publish==="off"?"オフ":data.publishError?"要確認":"待ち "+data.pending+"件")+
    row("記録",data.fault?"保存失敗あり":"稼働中")+row("最終更新",clock(data.now));
  renderJobs();
}
function renderJobs(){
  if(!data||busy)return;
  const query=$("search").value.normalize("NFKC").trim();
  const list=data.jobs.filter(j=>(showAll||query||(j.hand<2&&j.status!=="saved"))&&
    (num(j.no).includes(query)||String(j.name).normalize("NFKC").includes(query)));
  const button=(j,action,label,primary=true)=>'<button class="'+(primary?"primary":"")+'" data-id="'+j.id+'" data-version="'+j.version+'" data-action="'+action+'" '+(online?"":"disabled")+'>'+label+'</button>';
  const html=list.map(j=>{
    const state=["","手渡し待ち","手渡し済み","排紙なし"][j.hand]||statuses[j.status]||"状態不明";
    let buttons="";
    if(j.hand===0&&["sent","failed"].includes(j.status)) {
      buttons=button(j,1,"排紙を確認");
      if(j.status==="failed") buttons+=button(j,3,"排紙なし",false);
    }
    if(j.hand===1) buttons=button(j,2,"渡した");
    if(j.hand) buttons+=button(j,j.hand===2?1:0,"戻す",false);
    return '<div class="job">'+thumb(j.target)+'<div><b>'+num(j.no)+' '+esc(j.name)+'</b><small>'+
      (j.day!==data.day?esc(j.day)+" ・ ":"")+(j.attempt>1?j.attempt+"枚目 ・ ":"")+
      (j.missing?"番号なしの可能性 ・ ":"")+state+'</small></div>'+buttons+'</div>';
  }).join("")||"<p>該当するカードはありません</p>";
  if(html!==lastJobs && !$("jobs").matches(":active")) {
    $("jobs").innerHTML=html;
    lastJobs=html;
  }
}
$("search").oninput=renderJobs;
for(const id of ["all","todo"]) $(id).onclick=()=>{
  showAll=id==="all";
  $("all").classList.toggle("selected",showAll);
  $("todo").classList.toggle("selected",!showAll);
  renderJobs();
};
$("jobs").onclick=async e=>{
  const b=e.target.closest("button");
  if(!b||busy||!online)return;
  const id=Number(b.dataset.id),version=Number(b.dataset.version),action=Number(b.dataset.action);
  const job=data.jobs.find(j=>j.id===id);
  if(!job||job.version!==version)return;
  if(!confirm(num(job.no)+" "+job.name+" （"+job.attempt+"枚目）\n「"+b.textContent+"」を記録しますか？"))return;
  busy=true;
  b.disabled=true;
  try {await api("handoff",{id,version,action});$("error").textContent="";}
  catch(err){alert(err===409?"別の端末で更新されました。状態を確認してください。":"更新結果を確認できません。最新の状態を確認してください。");}
  finally{busy=false;lastJobs="";poll();}
};
$("date").onchange=loadHistory;
async function loadHistory(){
  const day=$("date").value;
  if(!day||!data)return;
  $("csv").href="/api/ops/export.csv?day="+day;
  try {
    const rows=await api("history?day="+day);
    if(day!==$("date").value||!data)return;
    const done=rows.filter(r=>r.result==="done"&&!r.test);
    const hours={};
    for(const r of done){const h=clock(r.started).split(":")[0];hours[h]=(hours[h]||0)+1;}
    const summary=Object.entries(data.modes).map(([k,v])=>{
      const group=done.filter(r=>r.mode===k);
      const avg=group.length?group.reduce((n,r)=>n+r.updated-r.started,0)/group.length:null;
      return row(v,group.length+"回 ・ 平均 "+duration(avg));
    }).join("");
    const html=summary+row("中断",rows.filter(r=>r.result==="abort"&&!r.test).length+"回")+
      "<h2>開始時刻別の完了回数</h2><div class='hours'>"+(Object.keys(hours).sort((a,b)=>a-b).map(h=>"<span>"+h+"時台　"+hours[h]+"回</span>").join("")||"記録なし")+
      "</div><h2>体験ごとの内訳</h2>"+rows.map(r=>'<details id="p'+r.id+'"><summary>'+clock(r.started)+"　"+data.modes[r.mode]+"　"+
        (r.test?"テスト ・ ":"")+data.results[r.result]+"　"+duration(r.updated-r.started)+"</summary>"+
        Object.entries(r.durations).map(([k,v])=>row(data.stages[k],duration(v))).join("")+"</details>").join("");
    if(html!==lastHistory){
      const opened=Array.from($("history").querySelectorAll("details[open]"),el=>el.id);
      $("history").innerHTML=lastHistory=html;
      for(const id of opened)if($(id))$(id).open=true;
    }
  }catch{lastHistory="";$("history").textContent="記録を取得できませんでした";}
}
poll();
