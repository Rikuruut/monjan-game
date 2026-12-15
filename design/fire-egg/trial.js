// Local preview only. Progress comes from taps and simulated events.
const $ = id => document.getElementById(id);
const egg=$('playEgg'), trial=$('trial'), type=$('type'), mode=$('mode');
const pads=[...$('pads').children];
const ends=stages.map((_,i)=>stages.slice(0,i+1).reduce((s,stage)=>s+stage[1],0));
const total=ends.at(-1);
const timings=[500,1200,600,1500];
const names=['黄色','緑','赤'];
const colors=['#ffe159','#9affac','#ff9792'];
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const sounds=['fusion_tap','mash_clear_1','mash_clear_2','mash_clear_3','mash_clear_4','mash_max']
  .map(file=>new Audio('../../generator/static/sounds/'+file+'.wav'));
let game, soundOn=false;
const timers=new Set();
const animations=new Set();
function later(ms,fn){
  const timer=setTimeout(()=>{timers.delete(timer);fn()},ms);
  timers.add(timer);
}
function sound(i){
  if(!soundOn)return;
  const clip=sounds[i];
  clip.volume=i===0?.32:.5;
  clip.currentTime=0;
  clip.play().catch(()=>{});
}
function animate(node,frames,duration){
  if(reduced.matches)return;
  const motion=node.animate(frames,{duration,easing:'ease-in-out'});
  animations.add(motion);
  motion.onfinish=()=>animations.delete(motion);
}
function pulse(ms,strong){
  animate($('flash'),[{opacity:0,scale:'.35'},{opacity:strong?.96:.46,scale:'1.1',offset:.36},{opacity:0,scale:'1.36'}],ms);
  animate($('wave'),[{opacity:0,scale:'.28'},{opacity:0,scale:'.32',offset:.31},{opacity:.77,scale:'.72',offset:.48},{opacity:0,scale:'1.37'}],ms);
}
function reset(){
  for(const timer of timers)clearTimeout(timer);
  timers.clear();
  for(const motion of animations)motion.cancel();
  animations.clear();
  for(const clip of sounds)clip.pause();
  const choices=Object.keys(variants);
  const chosen=type.value==='random'?choices[Math.floor(Math.random()*choices.length)]:type.value;
  const targets=[1];
  while(targets.length<stages.length)targets.push((targets.at(-1)+1+Math.floor(Math.random()*2))%3);
  game={type:chosen,mode:mode.value,targets,level:0,hits:0,progress:0,paused:false,
    waiting:false,ready:mode.value!=='slow',rush:false,full:false};
  $('back').href='index.html'+(type.value==='random'?'':'#'+chosen);
  $('again').hidden=true;
  $('pads').hidden=false;
  trial.classList.remove('waiting','full');
  setArt(egg,0,chosen);
  // Warm up only the selected set of local images.
  game.assets=['stardust-v2.png',root+'eggs/'+chosen+'.webp',...variants[chosen],root+'aura/'+chosen+'.webp']
    .map(src=>{const image=new Image();image.src=src;return image});
  render();
}
function render(){
  const {level:i,progress,hits,targets,full,waiting,rush}=game;
  const start=ends[i-1]||0;
  const fraction=Math.min(1,(progress-start)/stages[i][1]);
  const power=Math.round((i+fraction)*20);
  const attr=[...type.options].find(o=>o.value===game.type).text;
  const target=targets[i];
  const left=Math.max(0,ends[i]-progress);
  $('stageName').textContent=(i+1)+' / 5　'+stages[i][0]+(i>=2?'　'+attr:'');
  $('stageName').setAttribute('data-stage',i+1);
  const title=$('call');
  title.style.color='';
  if(full)title.textContent='パワー MAX！';
  else if(waiting)title.textContent='光をためているよ…';
  else if(rush)title.textContent='ラストスパート！';
  else if(left===0)title.textContent=i===4?'覚醒！':'進化するよ！';
  else {
    title.textContent=names[target]+'を あと'+left+'回！';
    title.style.color=colors[target];
  }
  $('arc').setAttribute('d',full?'M550 579 Q1086 637 1622 579':'M510 489 Q1086 551 1662 489');
  for(const [part,value] of [['partial',power],['banked',Math.floor(power/20)*20]]){
    const bar=$('power').querySelector('.'+part);
    bar.style.opacity=value?1:0;
    bar.setAttribute('stroke-dasharray',value+' 100');
  }
  $('power').setAttribute('aria-valuenow',power);
  $('percent').textContent=power+'%';
  $('hits').textContent=rush?'タップ '+hits+'回':'タップ '+hits+' / '+total+'回';
  pads.forEach((pad,j)=>{
    const lit=rush||j===target;
    pad.classList.toggle('lit',lit);
    pad.setAttribute('aria-pressed',String(lit));
  });
  $('help').textContent=full?'完全覚醒の卵をタップして遊べます':
    waiting?'属性判定を再現中。今押した分は次に引き継ぎます':
    rush?'どの色でも加速！　押さなくても進みます':
    '卵・光るボタン・スペースキーのどれでも連打できます';
}
function advance(){
  render();
  const i=game.level;
  if(game.paused || game.full || game.progress<ends[i])return;
  if(i===4){
    game.full=true;
    trial.classList.add('full');
    $('again').hidden=false;
    $('pads').hidden=true;
    sound(5);
    pulse(850,true);
    render();
    return;
  }
  if(i===1 && !game.ready){
    if(!game.waiting){
      game.waiting=true;
      trial.classList.add('waiting');
      later(3000,()=>{
        game.ready=true;
        game.waiting=false;
        trial.classList.remove('waiting');
        advance();
      });
      render();
    }
    return;
  }
  game.paused=true;
  const ms=game.rush?Math.min(timings[i],470):timings[i];
  const strong=i===1||i===3;
  sound(i+1);
  pulse(ms,strong);
  animate(egg,[{scale:'1'},{scale:strong?'.76':'.93',offset:.3},{scale:'1.08',offset:.58},{scale:'1'}],ms);
  later(ms*.36,()=>{
    game.level=i+1;
    setArt(egg,i+1,game.type);
    const aura=egg.querySelector('.aura');
    if(aura)animate(aura,[{opacity:0,scale:'.48'},{opacity:1,scale:'1.04',offset:.78},{opacity:1,scale:'1'}],ms*.6);
    render();
  });
  // Count incoming taps during the animation, but never skip a reveal.
  later(ms,()=>{game.paused=false;advance()});
}
function startRush(){
  game.rush=true;
  // Simulated early completion after nine hits. Ten more hits or four seconds
  // suffice, with the same reveal order even during a very fast run.
  let ticks=0;
  function tick(){
    if(game.full || game.progress===total)return;
    ticks++;
    game.progress=Math.max(game.progress,9+Math.floor((total-9)*ticks/40));
    advance();
    if(ticks<40)later(100,tick);
  }
  later(100,tick);
}
function hit(pos){
  if(game.full || game.progress===total){eggMotion.tap(egg);return}
  if(pos!==undefined && !game.rush && pos!==game.targets[game.level]){
    animate(egg,[{rotate:'0deg'},{rotate:'-5deg'},{rotate:'0deg'}],235);
    return;
  }
  eggMotion.tap(egg);
  sound(0);
  game.hits++;
  if(game.rush){
    game.progress=Math.min(total,game.progress+Math.ceil((total-game.progress)/(20-game.hits)));
  }else{
    game.progress++;
    if(game.mode==='fast' && game.hits===9)startRush();
  }
  advance();
}
function bindHit(node,pos){
  node.addEventListener('pointerdown',event=>{if(event.button===0)hit(pos)});
  node.addEventListener('click',event=>{if(event.detail===0)hit(pos)});
}
bindHit(egg);
pads.forEach(bindHit);
document.addEventListener('keydown',event=>{
  if(event.target.matches('select')||event.altKey||event.metaKey||event.ctrlKey)return;
  const pos=['ArrowLeft','ArrowDown','ArrowRight'].indexOf(event.code);
  if(pos===-1 && event.code!=='Space')return;
  if(event.code==='Space' && event.target.matches('.tools button,#again,a'))return;
  event.preventDefault();
  if(!event.repeat)hit(pos===-1?undefined:pos);
});
$('sound').onclick=()=>{
  soundOn=!soundOn;
  $('sound').textContent=soundOn?'♪ 音オン':'♪ 音オフ';
  $('sound').setAttribute('aria-pressed',soundOn);
  if(soundOn)sound(0);
  else sounds.forEach(clip=>clip.pause());
  egg.focus({preventScroll:true});
};
if(Object.hasOwn(variants,location.hash.slice(1)))type.value=location.hash.slice(1);
for(const node of [type,mode])node.onchange=()=>{reset();egg.focus({preventScroll:true})};
$('reset').onclick=$('again').onclick=()=>{reset();egg.focus({preventScroll:true})};
reset();
