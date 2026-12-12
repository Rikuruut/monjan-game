'use strict';
// 本編から独立した試作。ここで使う型と技名は見本。
const cases = [
  ['fire','tackle-fire','boss_lion_car','ブロロオン','エンジン','バースト！','#ff8035','magic-flame1'],
  ['thunder','slash-thunder','round1/round1_mantis_bust','マンティファー','イナズマ','クロス！','#ffdf49','magic-electron2'],
  ['dark','bite-dark','boss_trex_scissors','ジョキザウルス','シャドウ','ファング！','#bc83ff','magic-gravity1'],
];
const $ = id=>document.getElementById(id);
const g=document.querySelector('canvas').getContext('2d');
const tabs=[...document.querySelectorAll('nav button')];
const base='../battle/public/';
const images={};
const load=(name,path)=>new Promise(resolve=>{
  const img=new Image();
  img.onload=()=>{images[name]=img;resolve();};
  img.onerror=()=>resolve();
  img.src=base+path;
});
const loads=[load('target','monsters/boss_dolphin_umbrella.png'),load('land','backgrounds/fantasy-meadow-battle.png')];
for(const [type,style,actor] of cases){
  loads.push(load(type,'monsters/'+actor+'.png'),load(type+'Fx','assets/fx/impact-a/'+style+'.webp'),
    load(type+'Bg','assets/fx/impact-a/'+type+'-field.webp'),load(type+'Hit','assets/fx/'+type+'-impact.webp'));
}
const clamp=v=>Math.max(0,Math.min(1,v)), out=v=>1-(1-clamp(v))**3;
const reduced=()=>$('reduce').checked;
$('reduce').checked=matchMedia('(prefers-reduced-motion: reduce)').matches;
let choice=0, running=false, ready=false, startTime=0, fired=null, reason='', frame=0, prev=-1;
const gate=3000, deadline=4600, attack=1000, finish=1400;
function box(x,y,w,h,color,r=12){
  g.fillStyle=color;g.beginPath();g.roundRect(x,y,w,h,r);g.fill();
}
function text(s,x,y,size,color='white',align='center'){
  g.font='1000 '+size+'px "Yu Gothic UI",sans-serif';
  g.textAlign=align;g.textBaseline='middle';g.lineJoin='round';g.lineWidth=Math.max(3,size*.1);
  g.strokeStyle='#101026';g.strokeText(s,x,y);g.fillStyle=color;g.fillText(s,x,y);
}
function sprite(key,x,y,size,alpha=1,cell=null,flip=false){
  const img=images[key];
  if(!img||alpha<=0)return;
  g.save();g.translate(x,y);g.globalAlpha=clamp(alpha);if(flip)g.scale(-1,1);
  if(cell===null)g.drawImage(img,-size/2,-size/2,size,size);
  else {
    const s=img.width/2;
    g.drawImage(img,cell%2*s+4,Math.floor(cell/2)*s+4,s-8,s-8,-size/2,-size/2,size,size);
  }
  g.restore();
}
function card(key,x,y,width,border,rot=0){
  g.save();g.translate(x,y);g.rotate(reduced()?0:rot);
  const h=width*.75;
  box(-width/2-10,-h/2-10,width+20,h+20,'#fff8dc',26);
  box(-width/2-6,-h/2-6,width+12,h+12,border,24);
  g.beginPath();g.roundRect(-width/2,-h/2,width,h,18);g.clip();
  if(images[key])g.drawImage(images[key],-width/2,-h/2,width,h);
  else text(key==='target'?'あいて':cases[choice][3],0,0,32);
  g.restore();
}
function ring(x,y,r,color,width){
  g.strokeStyle=color;g.lineWidth=width;g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.stroke();
}
function backdrop(type,color,x,y,t){
  box(0,0,1280,720,'#100f27',0);
  const grad=g.createRadialGradient(x,y,0,x,y,800);
  grad.addColorStop(0,color+'bb');grad.addColorStop(1,'#0d122a00');
  box(0,0,1280,720,grad,0);
  sprite(type+'Bg',x,y,820,.77);
  if(reduced())return;
  g.save();g.translate(x,y);g.rotate(t*.00005);
  for(let i=0;i<42;i++){
    g.rotate(Math.PI/21);g.fillStyle=color+'37';
    g.beginPath();g.moveTo(210+(i%5)*23,0);g.lineTo(1300,14);g.lineTo(1300,52);g.fill();
  }g.restore();
}
function draw(t){
  const [type,, ,name,first,second,color]=cases[choice];
  const u=fired===null?-1:t-fired, d=u-attack;
  const still=reduced();
  if(t<600){
    if(images.land)g.drawImage(images.land,0,0,1280,720);
    else box(0,0,1280,720,'#233449',0);
    box(0,0,1280,720,'rgba(4,9,33,'+(.48+.35*clamp(t/600))+')',0);
    const p=still||!running?1:out(t/400);
    sprite(type+'Bg',640,350,800,.8);
    card(type,640,340+(1-p)*380,515*p+8,'#ffca49');
    text('ひっさつわざ！',640,120,56,'#ffdc66');
    text(name,640,580,48);
  } else if(u<0) {
    const p=still?1:out((t-600)/450), charge=clamp((t-2200)/600);
    backdrop(type,color,350,335,t);
    card(type,340-(1-p)*440,340,520+(still?0:35*charge),color,-.055);
    text(name,340,68,42);
    text('ひっさつわざ！',925,145,43,color);
    for(const [row,line] of [first,second].entries()){
      const n=still?line.length:Math.floor(clamp((t-840-row*255)/280)*line.length);
      text(line.slice(0,n),666,275+row*114,Math.min(94,550/line.length),row?color:'#fff','left');
    }
    if(t>=2200&&!still){
      for(let i=0;i<32;i++){
        const a=i*2.4, r=432-((i*.157+(t-2200)/680)%1)*352;
        box(340+r*Math.cos(a),340+r*Math.sin(a),6+i%7,6+i%7,color,6);
      }
    }
    if(t>=gate){
      box(0,460,1280,260,'#0b0f27bc',0);
      text('いまだ！',640,516,60,'#fff1a6');
      box(390,700,500*clamp((deadline-t)/(deadline-gate)),7,'#ffe38d',4);
    }
  } else {
    backdrop(type,color,945,350,t);
    const p=clamp(u/attack), fly=still?0:clamp((d-240)/610)**2;
    const rush=choice===0?350:140;
    const x=still?280:280+(rush*p**3-45*Math.sin(p*Math.PI))*(1-out(d/380));
    card(type,x,358,382,color,-.025);
    if(d<0||(!still&&fly<1))card('target',935+fly*720,350-fly*315,383-fly*100,'#ed6483',fly*3.8);
    if(d<0){
      text(first+second,640,94,53,color);
      if(choice===0){
        sprite(type+'Bg',x-48,358,480+p*175,.85);
        if(!still)for(let i=0;i<14;i++)box(x-420+i*21,212+(i*83)%300,235,5,color+'bc',3);
      }
      if(choice===1&&!still){
        for(const [idx,at] of [180,530].entries()){
          const f=(u-at)/300;
          if(f>=0&&f<1)sprite(type+'Fx',920,350,445,1-f*.6,Math.floor(f*4),idx===0);
        }
      }
      if(choice===2||p>.72)sprite(type+'Fx',932,354,still?530:420+p*245,1,p<(choice===2 ? .60 : .86)?0:1);
    }else{
      const q=clamp((d-120)/600);
      sprite(type+'Hit',926,358,still?440:540+q*365,.74*(1-q));
      sprite(type+'Fx',926,358,still?530:650+q*86,1-q,d<285?2:3);
      if(!still&&d<645){g.globalAlpha=1-q;ring(926,358,135+out(q)*358,color,14*(1-q)+1);g.globalAlpha=1;}
      if(d<750)text('HP  0',930,104,48,'#ffdd70');
      if(d>510){
        const appear=still?1:out((d-510)/185);
        box(0,260,1280,190,'#0d1027d9',0);
        text('けっちゃく！',640,355,96*appear+1,'#ffdd61');
      }
    }
  }
}
const voices=new Set();
function silence(){
  for(const audio of voices)audio.pause();
  voices.clear();
}
function sound(file,volume=.32){
  if(!$('sound').checked)return;
  const audio=new Audio(file ? '../generator/static/sfx/'+file+'.mp3' : base+'audio/battle-bgm.mp3');
  voices.add(audio);
  audio.volume=volume;
  audio.onended=()=>voices.delete(audio);
  audio.play().catch(()=>voices.delete(audio));
}
$('sound').onchange=silence;
function stop(){
  cancelAnimationFrame(frame);
  silence();
  running=false;
  $('fire').hidden=true;
  $('play').textContent='▶ もう一度';
}
function advance(t,manual=false){
  if(!running)return;
  const crossed=at=>prev<at&&t>=at;
  if(crossed(0)){sound(null,.1);sound('card-pick1');}
  if(crossed(600))sound('decision10');
  if(crossed(2200))sound('aura2');
  if(crossed(2800))silence();
  if(fired===null&&t>=gate){
    if($('auto').checked&&t>=gate+800){
      fired=gate+800;
      reason='自動操作';
    }else if(t>=deadline){
      fired=deadline;
      reason='時間切れで自動発動';
    }else if(manual&&!$('fire').hidden){
      fired=t;
      reason='手動発動';
    }
    if(fired!==null){
      $('fire').hidden=true;
      $('state').textContent=reason+'　受付から '+((fired-gate)/1000).toFixed(2)+' 秒';
      sound(cases[choice][7]);
    }else if($('fire').hidden){
      $('fire').hidden=false;
      $('state').textContent='発動受付中';
    }
  }
  if(fired!==null){
    if(crossed(fired+attack)){sound('blow2',.22);sound('super-arts-hit1');}
    if(crossed(fired+attack+510))sound('treasure-chest1',.22);
    const end=fired+attack+finish;
    if(t>=end){
      stop();
      $('state').textContent=reason+'　合計 '+(end/1000).toFixed(2)+' 秒';
      t=end;
    }
  }
  draw(t);
  prev=t;
}
function tick(){
  advance(performance.now()-startTime);
  if(running)frame=requestAnimationFrame(tick);
}
function reset(){
  stop();
  fired=null;
  prev=-1;
  reason='';
  tabs.forEach((tab,i)=>tab.setAttribute('aria-pressed',String(i===choice)));
  $('play').textContent='▶ 再生';
  $('state').textContent='準備OK';
  draw(0);
}
function play(){
  if(!ready)return;
  reset();
  running=true;
  startTime=performance.now();
  $('play').textContent='最初から';
  $('state').textContent='再生中';
  tick();
}
tabs.forEach((tab,i)=>tab.onclick=()=>{choice=i;if(ready)reset();});
$('play').onclick=play;
$('fire').onclick=()=>advance(performance.now()-startTime,true);
window.addEventListener('keydown',e=>{
  if(!ready)return;
  if(e.key==='Escape'){reset();return;}
  if(e.key!=='Enter'&&e.key!==' ')return;
  if(!running&&e.target.matches?.('input,button'))return;
  e.preventDefault();
  if(e.repeat)return;
  if(running)advance(performance.now()-startTime,true);
  else play();
});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&running)reset();});
Promise.all(loads).then(()=>{
  ready=true;
  $('play').disabled=false;
  reset();
});
