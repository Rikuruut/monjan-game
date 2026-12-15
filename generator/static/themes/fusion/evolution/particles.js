// Draw in the same 100 x 110 space as the shared egg preview.
const elementEffects = (() => {
  const tau = 2*Math.PI;
  const fade = p => Math.sin(Math.PI*p)**.6;
  const side = i => i%2 ? 1 : -1;

  function leaf(c,x,y,angle,size,alpha,petal=false) {
    c.save();
    c.translate(x,y);
    c.rotate(angle);
    c.scale(size,size);
    c.globalAlpha=alpha;
    c.beginPath();
    c.moveTo(-1,0);
    c.quadraticCurveTo(0,-1,1,0);
    c.quadraticCurveTo(0,1.1,-1,0);
    c.fillStyle=petal?'#ff9dbc':'#83d53c';
    c.fill();
    c.lineWidth=.08;
    c.strokeStyle=petal?'#fff2df':'#efffa5';
    c.stroke();
    c.beginPath();
    c.moveTo(-1,0);
    c.quadraticCurveTo(-.3,-.1,.72,0);
    c.stroke();
    c.restore();
  }

  function nature({ctx:c,level,bursts},t) {
    for(let i=0;i<3*level;i++){
      const p=(i*.618+level*.267+t/(3.7+i%4*.45))%1;
      const x=50+side(i)*(29+8*Math.sin(i*5+p*tau));
      leaf(c,x,14+79*p,Math.sin(i+p*8)+i,2+i%3,fade(p),level>3 && i%3===0);
    }
    for(const b of bursts){
      const p=(t-b.start/1000)/.9;
      for(let i=0;i<level*2;i++){
        const a=b.angle+tau*i/(level*2);
        const r=18+27*Math.sin(p*2);
        leaf(c,50+Math.cos(a)*r,62+Math.sin(a)*r-17*p+12*p*p,a+5*p,3.1,1-p,level>3 && i%2);
      }
    }
  }

  function bolt(c,x,y,angle,length,alpha,seed) {
    c.save();
    c.translate(x,y);
    c.rotate(angle);
    c.globalAlpha=alpha;
    c.beginPath();
    c.moveTo(0,0);
    for(let k=1;k<6;k++)c.lineTo(k*length/6,side(k)*(1.4+Math.sin(seed+k*3.7)));
    c.lineTo(length,0);
    c.lineJoin='round';
    c.lineWidth=1.4;
    c.strokeStyle='#ffcb22';
    c.shadowColor='#ffee28';
    c.shadowBlur=7;
    c.stroke();
    c.shadowBlur=0;
    c.strokeStyle='#fcffff';
    c.lineWidth=.59;
    c.stroke();
    c.restore();
  }

  function thunder({ctx:c,level,bursts},t) {
    for(let i=0;i<level*2;i++){
      const a=i*Math.PI/level+.24;
      const beat=.5+.5*Math.sin(t*5+i*2.4);
      bolt(c,50+21*Math.cos(a),59+28*Math.sin(a),a+.24*Math.sin(t*3+i),
        9+7*beat,.25+.74*beat**2,t*7+i);
    }
    const last=bursts.at(-1);
    if(!last)return;
    const p=(t-last.start/1000)/.45;
    if(p>=1)return;
    for(let i=0;i<level+2;i++){
      const a=last.angle+tau*i/(level+2);
      bolt(c,50+20*Math.cos(a),59+26*Math.sin(a),a,21+6*p,1-p*p,i+t*12);
    }
  }

  function wind({ctx:c,level,bursts},t) {
    // Lift short streaks along a widening helix. The egg hides the rear arcs.
    const boost=bursts.reduce((v,b)=>v+Math.sin((t-b.start/1000)*Math.PI/.9),0);
    const phase=t*2.5+level*1.3+Math.min(2,boost)*.72;
    for(let i=0;i<level*3;i++){
      const p=(t*.29+i*.618+level*.12)%1;
      const a=phase+i*2.4;
      const radius=27+14*p+Math.min(4,boost*2);
      const y=96-81*p;
      c.save();
      c.globalAlpha=fade(p)*.89;
      c.beginPath();
      c.ellipse(50,y,radius,7,-.18,a-1.32,a);
      c.strokeStyle=i%2?'#9efbe1':'#f4ffff';
      c.lineWidth=.73+Math.min(.5,boost*.28);
      c.lineCap='round';
      c.shadowColor='#4fead5';
      c.shadowBlur=5;
      c.stroke();
      c.restore();
      if(i%2===0)leaf(c,50+radius*Math.cos(a),y+7*Math.sin(a)-radius*.18*Math.cos(a),a*.5,2.4,fade(p));
    }
  }

  function rock(c,x,y,angle,size,alpha){
    c.save();
    c.translate(x,y);
    c.rotate(angle);
    c.scale(size,size);
    c.globalAlpha=alpha;
    c.beginPath();
    c.moveTo(-1,.1);
    c.lineTo(-.46,-.78);
    c.lineTo(.48,-.95);
    c.lineTo(.94,-.1);
    c.lineTo(.42,.68);
    c.lineTo(-.67,.84);
    c.closePath();
    c.fillStyle='#90532c';
    c.fill();
    c.lineWidth=.1;
    c.strokeStyle='#ffce81';
    c.stroke();
    c.beginPath();
    c.moveTo(-1,.1);
    c.lineTo(-.46,-.78);
    c.lineTo(.48,-.95);
    c.lineTo(.12,-.06);
    c.closePath();
    c.fillStyle='#e6a15f';
    c.fill();
    c.restore();
  }

  function earth({ctx:c,level,bursts},t) {
    for(let i=0;i<level*3;i++){
      const y=83-((i*.382+level*.16)%1)*58+3.4*Math.sin(2*t+i);
      rock(c,50+side(i)*(31+7*Math.cos(7*i)),y,i+t*.39,1.45+i%3*.94,.96);
    }
    for(const b of bursts){
      const dt=t-b.start/1000;
      for(let i=0;i<level*2;i++){
        const speed=106+level*10+Math.cos(i*9+b.angle)*37;
        const y=94-speed*dt+232*dt*dt;
        if(y>94)continue;
        rock(c,50+side(i)*(17+2*i+12*dt),y,i+dt*6,1.4+Math.sin(i*7)*.67,1);
      }
    }
  }

  function star(c,x,y,r,color,alpha){
    c.save();
    c.translate(x,y);
    c.scale(r,r);
    c.globalAlpha=alpha;
    c.fillStyle='#fff';
    c.shadowColor=color;
    c.shadowBlur=10;
    c.lineWidth=.16;
    c.strokeStyle=color;
    c.beginPath();
    c.moveTo(0,-1.4);
    for(let j=0;j<4;j++){
      c.quadraticCurveTo(.09,-.09,1.4,0);
      c.rotate(Math.PI/2);
    }
    c.fill();
    c.stroke();
    c.restore();
  }

  function light({ctx:c,level,bursts},t){
    for(let i=0;i<level*4;i++){
      const p=(i*.618+level*.29+t/(3+i%4*.52))%1;
      const x=50+side(i)*(24+Math.sin(i*17+3*p)*9+(i%5)*2);
      const strength=.5+.5*Math.sin(3.8*t+i*4.8+level*2);
      star(c,x,94-81*p,1+strength*1.9,'#ffe56a',fade(p)*(.54+.46*strength));
    }
    for(const b of bursts){
      const p=(t-b.start/1000)/.9;
      const r=21+25*(1-(1-p)**3);
      c.save();
      c.strokeStyle='#ffed99';
      c.globalAlpha=(1-p)**2;
      c.lineWidth=.8;
      c.beginPath();
      c.arc(50,58,r,0,tau);
      c.stroke();
      c.restore();
      for(let i=0;i<level*2;i++){
        const a=b.angle+Math.PI*i/level;
        star(c,50+r*Math.cos(a),58+r*Math.sin(a),2.5-p,'#ffd54d',1-p);
      }
    }
  }

  function dark({ctx:c,level,bursts},t){
    for(let i=0;i<level*5;i++){
      const p=(i*.618+level*.31+t/(3.3+i%5*.45))%1;
      const x=50+side(i)*(29+6*Math.sin(i+p*8)+Math.cos(i*11)*4);
      const y=93-77*p;
      const r=5+3*Math.sin(i+p*5);
      const smoke=c.createRadialGradient(x,y,0,x,y,r);
      smoke.addColorStop(0,'#200a48bf');
      smoke.addColorStop(.56,'#731bc180');
      smoke.addColorStop(1,'#922af000');
      c.save();
      c.globalAlpha=fade(p);
      c.fillStyle=smoke;
      c.fillRect(x-r,y-r,2*r,2*r);
      c.restore();
      if(i%3===0)star(c,x,y,1.5,'#ee88ff',fade(p));
    }
    for(const b of bursts){
      const p=(t-b.start/1000)/.9;
      const r=46-34*p*p;
      for(let i=0;i<level+2;i++){
        const a=b.angle+tau*i/(level+2)+2.2*p;
        c.save();
        c.beginPath();
        c.arc(50,59,r,a-.37,a);
        c.lineWidth=.68;
        c.strokeStyle='#c071ff';
        c.globalAlpha=fade(p);
        c.stroke();
        c.restore();
        star(c,50+r*Math.cos(a),59+r*Math.sin(a),1.55,'#ef9bff',fade(p));
      }
    }
  }

  function neutral({ctx:c,level,bursts},t){
    const palette=['#7efbff','#ffabe3','#bfa4ff','#ffe9a9'];
    const last=bursts.at(-1);
    const pulse=last?fade((t-last.start/1000)/.9):0;
    for(let i=0;i<level*3;i++){
      const a=i*2.4+t*.55+level*.87;
      const r=32+10*Math.sin(i*3.65);
      star(c,50+r*Math.cos(a),57+r*Math.sin(a),1.15+.68*Math.sin(i+3*t),palette[i%4],.85);
    }
    for(let j=0;j<2;j++){
      c.save();
      c.translate(50,60);
      c.rotate(j===0?-.42:.42);
      const rx=38+4*j;
      const ry=13+5*j;
      const a=t*(1.06+.3*j)+j*Math.PI+level*.67;
      c.beginPath();
      c.ellipse(0,0,rx,ry,0,0,tau);
      c.strokeStyle=j?'#ffa9f4a8':'#97f8ffc9';
      c.lineWidth=.42;
      c.stroke();
      for(let k=0;k<3;k++){
        const angle=a+tau*k/3;
        star(c,rx*Math.cos(angle),ry*Math.sin(angle),1.9+pulse,palette[k+j],1);
      }
      for(const b of bursts){
        const p=(t-b.start/1000)/.9;
        const head=b.angle+5*p;
        c.beginPath();
        c.ellipse(0,0,rx,ry,0,head-.76,head);
        c.globalAlpha=fade(p);
        c.strokeStyle=palette[j];
        c.lineWidth=1;
        c.stroke();
        star(c,rx*Math.cos(head),ry*Math.sin(head),2.6,palette[j],fade(p));
      }
      c.restore();
    }
  }

  return {
    light:{draw:light,duration:600,frames:[{scale:'1'},{scale:'1.07',offset:.3},{scale:'1'}]},
    dark:{draw:dark,duration:640,frames:[{scale:'1'},{scale:'.89 1.04',offset:.38},{scale:'1'}]},
    neutral:{draw:neutral,duration:720,frames:[{translate:'0 0'},{translate:'0 -4%',offset:.35},{translate:'0 0'}]},
    nature:{draw:nature,duration:620,frames:[{scale:'1'},{scale:'1.05 1.12',offset:.37},{scale:'1'}]},
    thunder:{draw:thunder,duration:315,frames:[{scale:'1'},{scale:'1.08',offset:.21},{scale:'1'}]},
    wind:{draw:wind,duration:650,frames:[{translate:'0 0'},{translate:'1% -5%',offset:.35},{translate:'0 0'}]},
    earth:{draw:earth,duration:520,frames:[{translate:'0 0'},{translate:'0 -7%',offset:.28},{translate:'0 1%',offset:.75},{translate:'0 0'}]}
  };
})();

const eggParticles = (() => {
  const tau = Math.PI * 2;
  function tap(state, aura, now) {
    if (now - state.lastHit < 110) return;
    state.lastHit = now;
    if (state.effect) {
      state.bursts.push({start:now,angle:Math.random()*tau});
      if(aura){
        state.flare?.cancel();
        state.flare=aura.animate(state.effect.frames,{duration:state.effect.duration,easing:'ease-out'});
      }
      return;
    }
    if (state.water) {
      state.bursts.push({start:now, angle:Math.random()*tau});
      if (aura) {
        state.flare?.cancel();
        state.flare=aura.animate([
          {scale:'1 1'}, {scale:'1.02 .94',offset:.12},
          {scale:state.level===4?'1 1.22':'1.025 1.095',offset:.4},
          {scale:'1 1'}
        ],{duration:570,easing:'ease-out'});
      }
      return;
    }
    if (aura) {
      state.flare?.cancel();
      if (state.level === 2) {
        state.flare = aura.animate([
          {filter:'brightness(1)'},
          {filter:'brightness(1.45)',offset:.25},
          {filter:'brightness(1)'}
        ],{duration:390,easing:'ease-out'});
        return;
      }
      const peak = state.level === 4 ? '1.06 1.35' : '1.09 1.09';
      state.flare = aura.animate([
        {scale:'1 1',filter:'brightness(1)'},
        {scale:peak,filter:'brightness(1.25)',offset:.24},
        {scale:'1 1',filter:'brightness(1)'}
      ],{duration:480,easing:'ease-out'});
    }
    if (state.level > 1) state.bursts.push({start:now, angle:Math.random()*tau});
  }

  function mote(c,x,y,size,alpha,gold,angle=0) {
    c.save();
    c.translate(x,y);
    c.rotate(angle);
    c.scale(size,size);
    c.globalAlpha=alpha;
    const halo=c.createRadialGradient(0,0,0,0,0,2.8);
    halo.addColorStop(0,gold?'#ffe27b':'#ff6c08');
    halo.addColorStop(1,gold?'#ffcf5500':'#ff410000');
    c.fillStyle=halo;
    c.fillRect(-3,-3,6,6);
    c.fillStyle=gold?'#fffdeb':'#ffed83';
    c.beginPath();
    if (gold) {
      c.moveTo(0,-2.1);
      for(let i=0;i<4;i++){
        c.quadraticCurveTo(0,0,2.1,0);
        c.rotate(Math.PI/2);
      }
    } else {
      c.ellipse(0,0,.5,1.4,0,0,tau);
    }
    c.fill();
    c.restore();
  }

  // Star positions on the stardust artwork, in stage coordinates.
  const stars = [[19.5,40],[32.5,28.5],[70,32.5],[77,51.5],
                 [22.5,59.5],[17,75],[76,74],[66,85.5],[29,88]];
  function awakening(c,t) {
    stars.forEach(([x,y],i)=>{
      const beat=(.5+.5*Math.cos(t*(2.4+.37*(i%5))+i*4.7))**3;
      mote(c,x,y,.48+1.08*beat,.19+.81*beat,true);
    });
    // Each point follows its own path from the outer glow to the shell.
    for(let i=0;i<16;i++){
      const cycle=i*.618+t/(1.55+.21*(i%5));
      const p=cycle%1;
      const angle=i*2.4+Math.floor(cycle)*1.73;
      const inward=.35*p+.65*p*p;
      const x=50+(47-29*inward)*Math.cos(angle);
      const y=61+(46-21*inward)*Math.sin(angle);
      c.save();
      c.translate(x,y);
      c.globalAlpha=Math.sin(Math.PI*p)**.7;
      c.fillStyle='#fffad3';
      c.shadowColor='#ffcb52';
      c.shadowBlur=7;
      c.beginPath();
      c.arc(0,0,.45+.4*p,0,tau);
      c.fill();
      c.restore();
    }
  }

  function bubble(c,x,y,r,alpha) {
    c.save();
    c.translate(x,y);
    c.scale(r,r);
    c.globalAlpha=alpha;
    const fill=c.createRadialGradient(-.23,-.28,.02,0,0,1);
    fill.addColorStop(0,'#c2faffac');
    fill.addColorStop(.56,'#1d9df697');
    fill.addColorStop(.85,'#30dbffdd');
    fill.addColorStop(1,'#ddffff');
    c.fillStyle=fill;
    c.beginPath();
    c.arc(0,0,1,0,tau);
    c.fill();
    c.fillStyle='#fff';
    c.beginPath();
    c.ellipse(-.35,-.43,.31,.17,-.65,0,tau);
    c.fill();
    c.restore();
  }

  function ripple(c,x,y,r,alpha) {
    c.save();
    c.beginPath();
    c.ellipse(x,y,r,r*.18,0,0,tau);
    c.strokeStyle='#9ef6ff';
    c.globalAlpha=alpha;
    c.lineWidth=.55;
    c.stroke();
    c.restore();
  }

  function waterEffects(state,now) {
    const {ctx:c,level}=state;
    const t=now/1000;
    const count=level===3?14:level===4?17:20;
    for(let i=0;i<count;i++){
      const p=(i*.618+level*.31+t/(2.4+i%5*.3))%1;
      const side=i%2?1:-1;
      const x=50+side*(30+Math.sin(i*13+p*6)*5+Math.cos(i*6+p*2)*4);
      const y=91-p*(73+4*(level-3));
      bubble(c,x,y,(.85+1.7*(i%4)/3)*(.7+.5*p),Math.sin(Math.PI*p)**.65);
    }
    if(level>=4){
      // Highlights flow along the shallow ellipse at the base of the wave.
      const y=level===4?92:94;
      for(let i=0;i<3;i++){
        const a=t*1.55+i*tau/3;
        c.beginPath();
        c.ellipse(50,y,31,4.8,0,a,a+.62);
        c.strokeStyle='#e3ffffc9';
        c.lineWidth=.57;
        c.stroke();
      }
      const p=(t/2.2)%1;
      ripple(c,50,y,20+26*p,.65*Math.sin(Math.PI*p));
    }
    state.bursts=state.bursts.filter(b=>now-b.start<950);
    for (const b of state.bursts) {
      const age=(now-b.start)/1000;
      const power=level-2;
      ripple(c,50,93,14+34*(1-(1-age)**3),.95*(1-age)**2);
      for(let i=0;i<4+2*power;i++){
        const side=i%2?1:-1;
        const seed=(1+Math.cos(i*5+b.angle))/2;
        const height=14+power*8+seed*20;
        const flight=2*Math.sqrt(2*height/800);
        const p=age/flight;
        const distance=10+14*seed;
        if(p<1){
          // The droplets leave the waterline and fall back under gravity.
          const x=50+side*(21+distance*p);
          const y=92-4*height*p*(1-p);
          bubble(c,x,y,.85+seed*.94,.95);
        } else if(age-flight<.18){
          const q=(age-flight)/.18;
          ripple(c,50+side*(21+distance),92,1+4*q,1-q);
        }
      }
    }
  }

  function paint(state,now) {
    const {ctx:c,level} = state;
    if (level===1) return;
    c.clearRect(0,0,100,110);
    if (state.effect) {
      state.bursts=state.bursts.filter(b=>now-b.start<900);
      state.effect.draw(state,Math.max(now,state.lastHit)/1000);
      return;
    }
    if (state.water) return waterEffects(state,now);
    const t=now/1000;
    if (level===2) {
      awakening(c,t);
    } else {
      // Stagger lifetimes so the ember stream has no visible restart.
      const count=[0,0,0,15,19,23][level];
      for(let i=0;i<count;i++){
        const side=i%2?1:-1;
        const p=(i*.618+t*(.36+level*.045+.11*Math.cos(i*7)))%1;
        const y=88-p*(62+level*4);
        const x=50+side*(25+level*1.5+6*Math.sin(i*8+p*4)-p*p*9);
        mote(c,x,y,.56+.53*Math.abs(Math.cos(i)),Math.sin(Math.PI*p),false,side*.5*Math.sin(p*6+i));
      }
    }
    state.bursts=state.bursts.filter(b=>now-b.start<600);
    for(const b of state.bursts){
      const p=Math.max(0,(now-b.start)/600);
      const radius=21+(1-(1-p)**3)*25;
      const count=level*3+2;
      const y=level===5?56:63;
      if(level===5){
        c.beginPath();
        c.arc(50,y,radius,0,tau);
        c.strokeStyle='rgba(255,220,120,'+(.7*(1-p)**2)+')';
        c.lineWidth=1.2-p;
        c.stroke();
      }
      for(let i=0;i<count;i++){
        const a=b.angle+tau*i/count;
        const r=radius*(.92+.08*Math.cos(i*9));
        mote(c,50+Math.cos(a)*r,y+Math.sin(a)*r-7*p,1.55-p,1-p,false,a+Math.PI/2);
      }
    }
  }

  return {paint, tap};
})();
