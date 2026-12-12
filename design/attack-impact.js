'use strict';
// ローカルで開ける比較画面。時刻から描くので途中停止・巻き戻しも同じ絵になる。
const el = id => document.getElementById(id);
const ctx = document.querySelector('canvas').getContext('2d');
const assets = '../battle/public/', trial = '../generator/outputs/attack-impact-trial-01/';
const types = {
  fire: ['slash','trex_scissors','magic-flame1','#ff7540'],
  thunder: ['punch','lion_car','magic-electron2','#ffd750'],
  water: ['dive','dolphin_umbrella','sprinkle-water1','#41dfff']
};
const art = {}, loads = [];
function load(key, src) {
  const img = new Image();
  loads.push(new Promise(resolve => {
    img.onload = () => { art[key] = img; resolve(); };
    img.onerror = () => resolve();
    img.src = src;
  }));
}
load('bg',assets+'backgrounds/fantasy-meadow-battle.png');
for (const [k,[style,monster]] of Object.entries(types)) {
  load(k,assets+'monsters/boss_'+monster+'.png');
  load(k+'-style', assets+'assets/fx/style/'+style+'-'+k+'.webp');
  load(k+'-impact',assets+'assets/fx/'+k+'-impact.webp');
  for (const name of ['1','2','field']) load(k+name,trial+k+'-'+name+'.png');
}
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
el('camera').checked = !reduced;
const state = {stars:2,mode:1,side:0,sheet:0};
const clamp = v => Math.min(1,Math.max(0,v));
const out = gsap.parseEase('power2.out');
const smooth = gsap.parseEase('power1.inOut');
let pos=0, last=0, frame=0, started=0, count=0, ready=false;
const kind = () => el('kind').value;
const impact = () => state.mode ? (kind()==='water'?1400:850+state.stars*450) : (kind()==='water'?1000:700);
const end = () => impact()+920;
function hits() {
  const n = state.mode && kind()!=='water' ? state.stars+1 : 1;
  return Array.from({length:n},(_,i)=>impact()-(n-i-1)*450);
}
function rect(x,y,w,h,color,r=16) {
  ctx.fillStyle=color; ctx.beginPath(); ctx.roundRect(x,y,w,h,r); ctx.fill();
}
function text(str,x,y,size,color='white') {
  ctx.font='900 '+size+'px "Yu Gothic UI",sans-serif'; ctx.textAlign='center';
  ctx.fillStyle=color;ctx.fillText(str,x,y);
}
function sprite(key,x,y,w,alpha=1,cell=null,reverse=false) {
  const img=art[key];
  if (!img || alpha<=0 || w<=0) return;
  ctx.save();ctx.translate(x,y);ctx.scale(reverse?-1:1,1);ctx.globalAlpha=clamp(alpha);
  if (cell!==null || key.endsWith('field')) ctx.globalCompositeOperation='screen';
  if (cell!==null) {
    const s=img.width/2;
    ctx.drawImage(img,(cell%2)*s+3,Math.floor(cell/2)*s+3,s-6,s-6,-w/2,-w/2,w,w);
  } else ctx.drawImage(img,-w/2,-w/2,w,w);
  ctx.restore();
}
function card(id,x,y,angle,sx,sy,color) {
  if (!art[id]) return;
  ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.scale(sx,sy);
  ctx.shadowColor='#10223b88';ctx.shadowBlur=22;ctx.shadowOffsetY=14;
  rect(-178,-140,356,280,'#fffbea',27);ctx.shadowColor='transparent';
  rect(-173,-135,346,270,color,23);
  ctx.beginPath();ctx.roundRect(-165,-127,330,254,18);ctx.clip();
  ctx.drawImage(art[id],-165,-127,330,254);ctx.restore();
}
function draw() {
  if(!ready) return;
  const k=kind(), i=state.stars, modern=state.mode, wet=k==='water', dir=state.side?-1:1;
  const A=640-340*dir, B=640+340*dir, h=impact(), dt=pos-h;
  const other={fire:'water',water:'thunder',thunder:'fire'}[k];
  const tone=types[k][3], sheet=k+(state.sheet+1), combo=hits();
  const stop=reduced?0:modern?[45,75,110][i]:k==='fire'?80:wet?128:120;
  const t=dt<0?dt:Math.max(0,dt-stop);
  const power=modern?[.8,1,1.25][i]:1;
  const release=1-out(clamp(t/440)), hit=t>=0;
  const reach=modern?[28,45,65][i]:48;
  const camera=el('camera').checked && !reduced;
  const zoom=camera&&hit?1+(modern?[0,.015,.03][i]:.015)*release:1;
  const shake=camera&&hit?Math.sin(t*.058)*release*(modern?[2,5,9][i]:5):0;
  ctx.save();ctx.translate(640+(wet?0:shake*dir),360+(wet?shake:0));ctx.scale(zoom,zoom);ctx.translate(-640,-360);
  if(art.bg) ctx.drawImage(art.bg,-12,-12,1304,744);
  else rect(0,0,1280,720,'#354668',0);
  const charge=smooth(clamp((t+330)/300))*release;
  rect(-12,-12,1304,744,'rgba(8,18,44,'+(.25+(modern ? .09*i:0)*charge)+')',0);
  if(modern && el('field').checked) {
    const u=clamp((t+60)/250);
    sprite(k+'field',B,wet?400:372,(370+95*i)*(.45+.8*out(u)),(.45+.23*i)*u*clamp(1-t/920));
    if(wet && t<0) {
      ctx.strokeStyle='#b2faff';ctx.lineWidth=5;ctx.globalAlpha=charge;
      ctx.beginPath();ctx.ellipse(B,535,150*charge,32*charge,0,0,Math.PI*2);ctx.stroke();ctx.globalAlpha=1;
    }
  }
  const recoil=hit?out(clamp(t/95))*(1-smooth(clamp((t-95)/320))):0;
  const squash=hit?1-out(clamp(t/150)):0;
  const pre=combo.slice(0,-1).reduce((sum,v)=>sum+Math.sin(Math.PI*clamp((pos-v)/240)),0);
  card(other,B+dir*(recoil*reach*(wet ? .4:k==='fire' ? .8:1.4)+pre*12),380+(wet?38*recoil:0),
    dir*recoil*(k==='fire' ? .16:.08),1+squash*(wet ? .17:-.16),1+squash*(wet?-.28:.1),types[other][3]);
  if(wet) {
    const up=smooth(clamp((pos-h*.18)/(h*.27))), back=out(clamp(t/320));
    const fall=modern?540:340;
    card(k,A,380-620*up*(1-back),0,1,1,tone);
    if(t>-fall && t<55) sprite(k+'-style',B,285-620*(1-clamp((t+fall)/fall)**2),310*power,clamp(1-t/55));
  } else {
    const pull=k==='fire'?25:60, first=combo[0];
    const wind=clamp(pos/(first*(k==='fire' ? .35:.55)));
    const lunge=clamp((pos-first+200)/200)**2;
    const x=(-pull*wind+(pull+(k==='fire'?190:210))*lunge-42*pre)*(1-out(clamp(t/300)));
    card(k,A+dir*x,380,k==='fire'?dir*x*.0008:0,1,1,tone);
  }
  if(hit) sprite(k+'-impact',B,375,430*power*(.75+.4*out(clamp(t/280))),release*(modern ? .6:.82));
  for(const [idx,when] of combo.entries()) {
    const final=when===h, d=final?t:pos-when;
    const flip=!!(state.side ^ (k==='fire' && idx===1));
    if(modern && art[sheet]) {
      const u=final?(d+200)/800:(d+120)/360;
      if(u<0 || u>=1) continue;
      const cell=final?(d< -100?0:d<0?1:d<210?2:3):d< -60?0:d<0?1:d<114?2:3;
      const w=(final?450*power:305)*(.82+.32*out(u));
      sprite(sheet,B+(final?0:(idx?42:-42)*dir),368+(idx%2?20:-12),w,clamp((1-u)*3.5)*(final && d>210 ? .72:1),cell,flip);
    } else if(d>=0) sprite(k+'-style',B,360,420*power*(.8+.28*out(clamp(d/115))),1-d/(final?520:135),null,flip);
  }
  ctx.restore();
  // UI はカメラの外。比較用に攻撃力10、最大HP100とする。
  const damage=[20,35,60][i];
  for(const x of [300,980]) {
    const hp=100-(hit&&x===B?damage:0);
    rect(x-198,28,396,79,'#0d1937e8',20);
    text((x===300?'あなた':'あいて')+'     HP '+hp,x,64,25);
    rect(x-170,78,340,13,'#435475',7);rect(x-170,78,3.4*hp,13,'#69efb5',7);
  }
  if(hit && t<680) {
    const y=285-100*out(clamp(t/440));
    ctx.globalAlpha=clamp((680-t)/150);
    rect(B-73,y-52,146,70,'#25132be6');text('−'+damage,B,y,49,'#ffdf6e');ctx.globalAlpha=1;
  }
  rect(415,620,450,68,'#0d1937eb',24);
  text('★'.repeat(i+1)+'   '+el('kind').selectedOptions[0].text,640,664,30,'#ffdf80');
  el('seek').value=pos;el('time').textContent=Math.round(pos)+' / '+end()+' ms';
  el('info').textContent=modern?(art[sheet]?'4コマ':'既存素材で代用')+(el('field').checked&&!art[k+'field']?'・背景なし':'')+' ／ 最終命中 '+h+' ms':'現行の型と属性の画像を使用';
}
const voices=new Set();
function silence(){
  for(const a of voices) a.pause();
  voices.clear();
}
function playSound(name,volume){
  if(!el('sound').checked) return;
  const sound=new Audio('../generator/static/sfx/'+name+'.mp3');
  voices.add(sound); sound.volume=volume;
  sound.onended=()=>voices.delete(sound);
  sound.play().catch(()=>voices.delete(sound));
}
function stop(){
  cancelAnimationFrame(frame);frame=0;silence();el('play').textContent='▶ 再生';
}
function tick(now){
  const prev=pos;
  pos=Math.min(end(),pos+Math.max(0,now-last)*Number(el('speed').value));last=now;
  for (const at of hits()) if(prev<at && pos>=at) playSound(at===impact()?'blow2':'blow4',at===impact() ? .55:.2);
  draw();count++;
  if(now-started>=500){
    el('fps').textContent=Math.round(count*1000/(now-started))+' FPS';count=0;started=now;
  }
  if(pos>=end()){
    stop();if(el('loop').checked) start();return;
  }
  frame=requestAnimationFrame(tick);
}
function start(){
  if(!ready) return;
  if(pos>=end()) pos=0;
  if(!pos) playSound(types[kind()][2],.32);
  last=started=performance.now();count=0;
  el('play').textContent='Ⅱ 停止';frame=requestAnimationFrame(tick);
}
function update(reset=false){
  const resume=!!frame;stop();
  if(reset) pos=0;
  pos=Math.min(pos,end());
  el('seek').max=end();
  for(const [key,value] of Object.entries(state)){
    [...el(key).children].forEach((b,n)=>b.setAttribute('aria-pressed',n===value));
  }
  draw();if(resume) start();
}
for(const key of Object.keys(state)) [...el(key).children].forEach((b,n)=>{
  b.onclick=()=>{state[key]=n;update();};
});
el('kind').onchange=()=>update(true);
el('play').onclick=()=>frame?stop():start();
el('seek').oninput=()=>{stop();pos=Number(el('seek').value);draw();};
el('camera').onchange=el('field').onchange=draw;
el('sound').onchange=silence;
document.addEventListener('keydown',e=>{
  if(e.code==='Space'&&!e.repeat&&!e.target.matches('select,input,button')){
    e.preventDefault();el('play').click();
  }
});
document.addEventListener('visibilitychange',()=>{if(document.hidden) stop();});
Promise.all(loads).then(()=>{
  ready=true;el('play').disabled=false;el('fps').textContent='再生時に FPS を計測';
  update(true);
});
