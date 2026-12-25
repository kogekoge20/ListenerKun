(() => {
 'use strict';
 const $=id=>document.getElementById(id),canvas=$('stage'),ctx=canvas.getContext('2d'),TAU=Math.PI*2;
 const colors=['#80c4a3','#edb568','#87b8d7','#c5a6d8','#e99e9c','#b9c777'],names=['ミント','きなこ','ソラ','すみれ','モモ','ワカバ'];
 const kinds=listenerAppearance.kinds;
 const variantRow=document.createElement('label');variantRow.className='species';variantRow.innerHTML='<span>柄・犬種・色</span><select id="animal-variant" aria-label="柄・犬種・色"></select>';$('species').parentElement.after(variantRow);
 $('animal-variant').onchange=()=>{people[selected].variant=$('animal-variant').value;setAction(people[selected],'idle',true);updatePeople()};
 const labels={idle:'直立',walk:'歩く',dash:'ダッシュ',jump:'小ジャンプ',sit:'座る',sleep:'寝る',cheer:'応援',laugh:'笑う',surprise:'びっくり',clap:'拍手',shrug:'あきれる',sad:'しょんぼり'};
 const reactions={cheer:'📣',laugh:'😆',surprise:'❗',clap:'👏',shrug:'💧',sad:'💧'};
 let W=1000,H=330,clock=0,last=0,paused=false,selected=0,people=[],size=64,background='stream',draws=0;
 let spaceKey='',field={left:12,top:10,width:976,height:300},bgCanvas=null,bgKey='',effects=[];
 let timing={auto:8,sleep:45,fade:75,duration:10,sleepEnabled:true,fadeEnabled:true};
 $('autonomy').checked=!matchMedia('(prefers-reduced-motion: reduce)').matches;
 const random=(a,b)=>a+Math.random()*(b-a);
 function makePerson(i,count){return{id:i,kind:kinds[i%5],name:names[i%6]+(i>=6?Math.floor(i/6)+1:''),color:colors[i%6],x:(i+.5)/count,dir:i%2?-1:1,face:i%2?-1:1,action:'idle',lastInput:clock,opacity:1,lifecycle:'waiting',forcedSleep:false,start:clock,end:clock+random(1,5),phase:random(0,TAU),pose:{leftArm:.16,rightArm:-.16,leftThigh:.06,rightThigh:-.06,leftShin:0,rightShin:0,drop:0,lean:0,head:0,squash:1,sleep:0,sit:0,jump:0}}}
 function setAction(p,action,manual=false){
  p.action=action;p.start=clock;p.end=clock+({jump:.95,cheer:2.7,laugh:2.5,surprise:2,clap:2.8,shrug:2.5,sad:3,walk:3.4,dash:2,sit:5,sleep:7,idle:3}[action]||3);
  p.manualAction=manual;p.destination=null;
  if(manual)p.customBubble=null;
  if(manual){p.lastInput=clock;p.opacity=1;p.lifecycle='waiting';p.forcedSleep=false;$('status').textContent=p.name+'：'+labels[action]+'を受け付けました。';}
 }
 function updatePeople(){
  for(const b of $('species').querySelectorAll('[data-kind]'))b.setAttribute('aria-pressed',String(b.dataset.kind===people[selected].kind));
  $('people').replaceChildren(...people.map(p=>{
   const b=document.createElement('button');b.className='person';b.type='button';b.setAttribute('aria-pressed',String(p.id===selected));
   b.innerHTML=p.kind==='human'?`<svg viewBox="0 0 24 32" aria-hidden="true"><g fill="${p.color}" stroke="#30453f" stroke-width="1.8" stroke-linejoin="round"><circle cx="12" cy="6" r="4.5"/><path d="M7 13 Q12 10 17 13 L20 22 Q19 25 16 23 L16 29 Q12 32 12 26 Q12 32 8 29 L8 23 Q5 25 4 22Z"/></g></svg>`:window.listenerAnimals.icon(p.kind,p.variant);
   b.append(document.createTextNode(p.name));b.onclick=()=>{selected=p.id;updatePeople();$('status').textContent=p.name+'を操作できます。'};return b;
  }));
  $('human-colors').hidden=people[selected].kind!=='human';
  const person=people[selected],variants=listenerAppearance.variants[person.kind];person.variant=listenerAppearance.normalize(person.kind,person.variant);variantRow.hidden=variants.length<2;
  $('animal-variant').replaceChildren(...variants.map(([value,label])=>new Option(label,value)));$('animal-variant').value=person.variant;
  $('human-colors').replaceChildren(...colors.map((color,i)=>{const b=document.createElement('button');b.type='button';b.style.backgroundColor=color;b.setAttribute('aria-label',['ミント','きなこ','空色','すみれ','桃色','若葉'][i]);b.setAttribute('aria-pressed',String(people[selected].color===color));b.onclick=()=>{people[selected].color=color;setAction(people[selected],'idle',true);updatePeople()};return b}));
 }
 function resetPopulation(){spaceKey='';effects=[];const count=Number($('population').value);people=Array.from({length:count},(_,i)=>makePerson(i,count));if(count>1)for(const p of people)setAction(p,['idle','walk','sit','cheer','sit'][p.id%5]);selected=Math.min(selected,count-1);updatePeople();}
 function readTiming(){
  const fields=['auto-delay','sleep-delay','fade-delay','fade-duration'];
  if(fields.some(id=>!$(id).checkValidity()||$(id).value==='')){$('timing-error').textContent='各時間を入力欄の範囲内で指定してください。変更はまだ反映していません。';return}
  const next={auto:+$('auto-delay').value,sleep:+$('sleep-delay').value,fade:+$('fade-delay').value,duration:+$('fade-duration').value,sleepEnabled:$('sleep-enabled').checked,fadeEnabled:$('fade-enabled').checked};
  if((next.sleepEnabled&&next.sleep<next.auto)||(next.fadeEnabled&&next.fade<Math.max(next.auto,next.sleepEnabled?next.sleep:0))){$('timing-error').textContent='自律再開 → 寝る → 消えるの順になる時間を指定してください。変更はまだ反映していません。';return}
  timing=next;$('timing-error').textContent='';$('sleep-delay').disabled=!timing.sleepEnabled;$('fade-delay').disabled=!timing.fadeEnabled;$('fade-duration').disabled=!timing.fadeEnabled;
 }
 function lifecycle(p){
  const elapsed=clock-p.lastInput,sleeping=timing.sleepEnabled&&elapsed>=timing.sleep;
  p.opacity=timing.fadeEnabled?Math.max(0,1-Math.max(0,elapsed-timing.fade)/timing.duration):1;
  p.lifecycle=p.opacity===0?'hidden':p.opacity<1?'fading':sleeping?'sleeping':elapsed>=timing.auto&&$('autonomy').checked?'autonomous':'waiting';
  if(sleeping){if(!p.forcedSleep){setAction(p,'sleep');p.forcedSleep=true;}return}
  if(p.forcedSleep){p.forcedSleep=false;setAction(p,'idle');}
  if(p.destination&&p.manualAction)return;
  if(clock>p.end){if(elapsed>=timing.auto&&$('autonomy').checked){const list=['idle','idle','walk','walk','sit'];setAction(p,list[Math.floor(random(0,list.length))]);if(p.action==='walk'&&Math.random()<.4)p.dir*=-1}else if(!['idle','sit','sleep'].includes(p.action))setAction(p,'idle');else p.end=clock+1;}
 }
 function footprint(p){let width=size*(p.kind==='human'?1.4:p.kind==='capybara'?.98:.84);if($('names').checked){ctx.save();ctx.font='10px "Yu Gothic UI",sans-serif';width=Math.max(width,ctx.measureText(p.name).width+12);ctx.restore()}return Math.max(30,width)}
 function layoutPeople(){
  const available=Math.max(0,W-24),width=available*Number($('area-width').value)/100,align=$('area-align').value,left=12+(align==='left'?0:align==='right'?available-width:(available-width)/2),height=Math.min(Number($('area-height').value),H-12);
  field={left,top:H-4-height,width,height};
  const key=[W,H,size,width,left,$('names').checked,$('spacing-mode').value,...people.map(p=>[p.kind,p.opacity>0,p.lastInput].join(':'))].join('/');if(key===spaceKey)return;spaceKey=key;
  const active=people.filter(p=>p.opacity>0).sort((a,b)=>b.lastInput-a.lastInput||a.id-b.id),admitted=[];let used=0;
  for(const p of people){p.waitingSpace=false;p.footprint=footprint(p);}
  if($('spacing-mode').value==='free'){
   for(const p of active){const half=Math.min(p.footprint/2,Math.max(0,(width-8)/2));p.minX=left+4+half;p.maxX=left+width-4-half;p.x=Math.max(p.minX,Math.min(p.maxX,p.x*W))/W;}
   $('count-label').textContent='表示 '+active.length+'／参加 '+people.length;return;
  }
  for(const p of active){const required=p.footprint+(admitted.length?10:0);if(used+required<=width-8){admitted.push(p);used+=required}else p.waitingSpace=true;}
  // Each stable neighbour gets a safe walking interval including its sleeping silhouette.
  admitted.sort((a,b)=>a.x-b.x||a.id-b.id);
  const extra=admitted.length?Math.max(0,width-8-used)/admitted.length:0;let cursor=left+4;
  for(const p of admitted){p.minX=cursor+p.footprint/2;p.maxX=p.minX+extra;cursor+=p.footprint+extra+10;p.x=Math.max(p.minX,Math.min(p.maxX,p.x*W))/W;}
  const waiting=active.length-admitted.length;$('count-label').textContent='表示 '+admitted.length+'／参加 '+people.length+(waiting?'（場所待ち '+waiting+'）':'');
 }
 function pose(p,dt){
  const age=clock-p.start,action=p.action,walk=action==='walk'||action==='dash',stride=walk?Math.sin(p.phase):0;p.phase+=dt*(action==='dash'?15:walk?8:2);
  const v={leftArm:.15,rightArm:-.15,leftThigh:.05,rightThigh:-.05,leftShin:0,rightShin:0,drop:Math.sin(clock*2+p.id)*.65,lean:0,head:0,squash:1,sleep:0,sit:0,jump:0};
  if(walk){v.leftThigh=stride*.58;v.rightThigh=-stride*.58;v.leftShin=Math.max(0,-stride)*.65;v.rightShin=Math.max(0,stride)*.65;v.leftArm=-stride*.65;v.rightArm=stride*.65;v.drop=-Math.abs(stride)*1.9;v.lean=action==='dash'?.15:.04;}
  if(action==='sit'){v.sit=1;v.drop=22;v.leftThigh=-1.48;v.rightThigh=-1.55;v.leftShin=-.09;v.rightShin=.01;v.leftArm=.25;v.rightArm=.3;v.lean=-.06;}
  if(action==='sleep'){v.sleep=1;v.drop=22;v.leftThigh=-.25;v.rightThigh=.16;v.leftArm=-.5;v.rightArm=-.3;}
  if(action==='jump'||action==='surprise'){const u=Math.min(age/.95,1);v.jump=Math.sin(u*Math.PI)*(action==='jump'?30:19);v.leftArm=-Math.sin(u*Math.PI)*2.2;v.rightArm=Math.sin(u*Math.PI)*2.2;v.squash=1-(u<.13?.14*(1-u/.13):u>.85&&u<1?.12*Math.sin((u-.85)/.15*Math.PI):0);}
  if(action==='cheer'){v.leftArm=-2.6+Math.sin(clock*11)*.18;v.rightArm=2.6-Math.sin(clock*11)*.18;v.drop=-Math.abs(Math.sin(clock*6))*3;}
  if(action==='clap'){v.leftArm=-1.15+Math.sin(clock*17)*.18;v.rightArm=-1.3-Math.sin(clock*17)*.18;v.drop=-Math.abs(Math.sin(clock*8));}
  if(action==='laugh'){v.lean=Math.sin(clock*12)*.1;v.leftArm=-.55;v.rightArm=-.55;v.drop=Math.sin(clock*14)*1.3;}
  if(action==='shrug'){v.leftArm=-1.3;v.rightArm=1.3;v.head=.14;v.drop=2;}
  if(action==='sad'){v.head=.25;v.lean=.16;v.drop=5;v.leftArm=-.1;v.rightArm=-.1;}
  const ease=1-Math.exp(-dt*13);for(const key of Object.keys(v))p.pose[key]+=(v[key]-p.pose[key])*ease;p.face+=(p.dir-p.face)*(1-Math.exp(-dt*12));
  if(walk&&p.minX!==undefined){
   const destination=p.destination?(p.destination==='left'?p.minX:p.destination==='right'?p.maxX:(p.minX+p.maxX)/2):null;
   if(destination!==null)p.dir=Math.sign(destination-p.x*W)||p.dir;
   let advance=true;
   if($('spacing-mode').value==='free'&&!p.manualAction&&p.lifecycle==='autonomous'){
    const blocked=people.some(other=>other!==p&&other.opacity>0&&!other.waitingSpace&&(other.x-p.x)*W*p.dir>=0&&Math.abs(other.x-p.x)*W<(p.footprint+other.footprint)*.33);
    if(blocked){advance=false;if(clock>=(p.nextTurn||0)){p.dir*=-1;p.nextTurn=clock+.8;}}
   }
   const distance=(action==='dash'?110:42)*dt;
   if(destination!==null&&Math.abs(destination-p.x*W)<=distance){p.x=destination/W;setAction(p,'idle');}
   else if(advance)p.x+=p.dir*distance/W;
   if(p.x*W<p.minX){p.x=p.minX/W;p.dir=1}if(p.x*W>p.maxX){p.x=p.maxX/W;p.dir=-1}
   if(p.maxX-p.minX<Math.max(12,size*.3))setAction(p,'idle');
  }
 }
 const outline='#263d36';
 function line(x1,y1,x2,y2,width,color){ctx.lineCap='round';ctx.strokeStyle=outline;ctx.lineWidth=width+3.6;ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke()}
 function limb(x,y,thigh,knee,len1,len2,width,color){const kx=x-Math.sin(thigh)*len1,ky=y+Math.cos(thigh)*len1,fx=kx-Math.sin(thigh+knee)*len2,fy=ky+Math.cos(thigh+knee)*len2;line(x,y,kx,ky,width,color);line(kx,ky,fx,fy,width*.92,color)}
 function shade(hex,f){return '#'+hex.slice(1).match(/../g).map(n=>Math.round(parseInt(n,16)*f).toString(16).padStart(2,'0')).join('')}
 function drawPerson(p){
  if(p.opacity<=0||p.waitingSpace)return;ctx.save();ctx.globalAlpha=p.opacity;
  const q=p.pose,s=size/(p.kind==='human'?86:78)*(p.kind==='human'?1:p.kind==='capybara'?.82:.68),x=p.x*W,floor=H-32;
  ctx.save();ctx.translate(x,floor);ctx.scale(s,s);
  if(p.id===selected){ctx.strokeStyle='#dfd09d88';ctx.lineWidth=1.6;ctx.beginPath();ctx.ellipse(0,3,24,6,0,0,TAU);ctx.stroke();}
  ctx.fillStyle='#0c201e22';ctx.beginPath();ctx.ellipse(0,3,21-q.jump*.1,4,0,0,TAU);ctx.fill();
  if(p.kind!=='human')window.listenerAnimals.draw(ctx,p,clock);
  else{
   ctx.translate(0,-29+q.drop-q.jump);ctx.scale(1/q.squash,q.squash);ctx.rotate(q.sleep*-Math.PI/2);ctx.scale(Math.abs(p.face)<.15?.15:p.face,1);ctx.rotate(q.lean);
   const shaded=shade(p.color,.84);limb(6,0,q.rightThigh,q.rightShin,14,14,10,shaded);line(10,-23,10-Math.sin(q.rightArm)*22,-23+Math.cos(q.rightArm)*22,9,shaded);limb(-6,0,q.leftThigh,q.leftShin,14,14,11,p.color);
   ctx.fillStyle=p.color;ctx.strokeStyle=outline;ctx.lineWidth=3.6;ctx.beginPath();ctx.moveTo(-12,-24);ctx.bezierCurveTo(-11,-32,11,-32,12,-24);ctx.lineTo(14,-3);ctx.quadraticCurveTo(14,6,0,6);ctx.quadraticCurveTo(-14,6,-14,-3);ctx.closePath();ctx.fill();ctx.stroke();line(-10,-23,-10-Math.sin(q.leftArm)*22,-23+Math.cos(q.leftArm)*22,10,p.color);
   ctx.save();ctx.translate(0,-44);ctx.rotate(q.head);ctx.fillStyle=p.color;ctx.beginPath();ctx.ellipse(0,0,12,12.8,0,0,TAU);ctx.fill();ctx.strokeStyle=outline;ctx.lineWidth=3.4;ctx.stroke();ctx.fillStyle='#ffffff35';ctx.beginPath();ctx.ellipse(-4,-4,3,5,.7,0,TAU);ctx.fill();
   if(q.sleep>.5){ctx.strokeStyle=outline;ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(2,1);ctx.lineTo(5,1);ctx.stroke()}else{ctx.fillStyle=outline;ctx.beginPath();ctx.arc(3,-.5,1.3,0,TAU);ctx.arc(8,-.5,1.3,0,TAU);ctx.fill()}ctx.restore();
  }
  ctx.restore();
  if($('names').checked){ctx.font='10px "Yu Gothic UI",sans-serif';ctx.textAlign='center';ctx.fillStyle=background==='light'||background==='transparent'?'#425b4e':'#d3e1d4';ctx.fillText(p.name,x,H-10)}
  const custom=p.customBubble&&clock<p.customBubble.end?p.customBubble:null;
  const emoji=custom?.emoji||reactions[p.action]||(p.action==='sleep'?'Zz':null);
  if(emoji){const elapsed=clock-(custom?custom.start:p.start),fade=Math.min(1,elapsed/.15,((custom?custom.end:p.end)-clock)/.2),r=14,by=floor-size*(p.kind==='human'?1:p.kind==='capybara'?.5:.64)-24-q.jump*s,bx=Math.min(field.left+field.width-r-4,Math.max(field.left+r+4,x+18));ctx.save();ctx.globalAlpha=Math.max(0,fade)*p.opacity;ctx.translate(bx,Math.max(field.top+16,by));ctx.fillStyle='#fffdf4';ctx.strokeStyle='#3d5547';ctx.lineWidth=1.5;ctx.beginPath();ctx.roundRect(-r-5,-r,r*2+10,r*2,9);ctx.fill();ctx.stroke();ctx.beginPath();ctx.moveTo(-8,r-1);ctx.lineTo(-12,r+6);ctx.lineTo(0,r);ctx.fill();ctx.font=p.action==='sleep'?'bold 13px sans-serif':'20px "Segoe UI Emoji",sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#536b60';ctx.fillText(emoji,0,1);ctx.restore();}
  ctx.restore();
 }
 function backgroundLayer(){
  const key=[W,H,background].join('/');if(key!==bgKey){bgKey=key;bgCanvas=document.createElement('canvas');bgCanvas.width=Math.ceil(W);bgCanvas.height=Math.ceil(H);const b=bgCanvas.getContext('2d');
   if(background==='transparent'){b.fillStyle='#f4f5f1';b.fillRect(0,0,W,H);b.fillStyle='#e0e3db';for(let y=0;y<H;y+=16)for(let x=0;x<W;x+=16)if((x/16+y/16)%2)b.fillRect(x,y,16,16)}
   else if(background==='stream'){const g=b.createLinearGradient(0,0,0,H);g.addColorStop(0,'#1b343b');g.addColorStop(1,'#52736a');b.fillStyle=g;b.fillRect(0,0,W,H);b.fillStyle='#b7c6a61a';b.beginPath();b.arc(W*.73,H*.27,34,0,TAU);b.fill();for(let layer=0;layer<3;layer++){b.fillStyle=['#395451','#2e4c46','#254139'][layer];b.beginPath();b.moveTo(0,H);for(let x=0;x<=W+20;x+=20)b.lineTo(x,H*(.56+layer*.1)-Math.sin(x/W*9+layer*2)*H*.1-Math.cos(x/W*18)*12);b.lineTo(W,H);b.fill()}b.fillStyle='#233e35';b.fillRect(0,H-31,W,31);b.strokeStyle='#acc29d22';b.beginPath();b.moveTo(0,H-31);b.lineTo(W,H-31);b.stroke()}
   else{b.fillStyle=background==='light'?'#e7ecdb':'#182624';b.fillRect(0,0,W,H);b.fillStyle=background==='light'?'#d4debf':'#20342b';b.fillRect(0,H-31,W,31)}
  }ctx.drawImage(bgCanvas,0,0,W,H);
 }
 function drawArea(){if(!$('area-guide').checked)return;ctx.save();ctx.strokeStyle=background==='light'||background==='transparent'?'#6c887b77':'#c9dfbf55';ctx.lineWidth=1;ctx.setLineDash([5,6]);ctx.strokeRect(field.left+.5,field.top+.5,field.width-1,field.height-1);ctx.restore()}
 function drawEffects(){
  effects=effects.filter(e=>clock-e.start<1.5&&e.owner.opacity>0&&!e.owner.waitingSpace);
  for(const e of effects){const u=(clock-e.start)/1.5,peak=Math.min(e.height,Math.max(0,e.y-field.top-18)),x=Math.max(field.left+18,Math.min(field.left+field.width-18,e.x+Math.sin(u*Math.PI)*10)),y=e.y-4*peak*u*(1-u);ctx.save();ctx.globalAlpha=Math.min(1,(1-u)*2)*e.owner.opacity;ctx.translate(x,y);ctx.rotate(Math.sin(u*Math.PI)*.15);ctx.font='26px "Segoe UI Emoji",sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(e.emoji,0,0);ctx.restore();}
 }
 function resize(){const r=canvas.getBoundingClientRect();W=r.width;H=r.height;const dpr=Math.min(devicePixelRatio||1,1.5);canvas.width=Math.round(W*dpr);canvas.height=Math.round(H*dpr);ctx.setTransform(dpr,0,0,dpr,0,0)}
 function frame(now){
  requestAnimationFrame(frame);const interval=$('sixty').checked?1000/60:1000/30;if(now-last<interval-1)return;const dt=Math.min(.1,(now-last)/1000||0);last=now;if(document.hidden)return;
  if(!paused){clock+=dt;for(const p of people)lifecycle(p)}layoutPeople();if(!paused)for(const p of people)if(p.opacity>0&&!p.waitingSpace)pose(p,dt);
  ctx.clearRect(0,0,W,H);backgroundLayer();drawArea();ctx.save();ctx.beginPath();ctx.rect(field.left,field.top,field.width,field.height);ctx.clip();for(const p of people)drawPerson(p);drawEffects();ctx.restore();
  const p=people[selected],text=p.name+'：'+(p.waitingSpace?'場所待ち・操作で優先表示':({waiting:'操作待ち',autonomous:'自律行動',sleeping:'おやすみ',fading:'フェード中',hidden:'非表示・操作で復帰'}[p.lifecycle]));if($('life-label').textContent!==text)$('life-label').textContent=text;draws++;
 }
 for(const id of ['auto-delay','sleep-delay','fade-delay','fade-duration','sleep-enabled','fade-enabled'])$(id).addEventListener('change',readTiming);
 $('species').onclick=e=>{const b=e.target.closest('[data-kind]');if(!b)return;people[selected].kind=b.dataset.kind;setAction(people[selected],'idle',true);updatePeople()};
 for(const container of ['reactions','motions'])$(container).addEventListener('click',e=>{const b=e.target.closest('[data-action]');if(b){if(paused){$('status').textContent='再開すると操作できます。';return}setAction(people[selected],b.dataset.action,true)}});
 $('destinations').onclick=e=>{
  const b=e.target.closest('[data-destination]');if(!b||paused)return;
  const p=people[selected];setAction(p,'walk',true);layoutPeople();p.destination=b.dataset.destination;
  const target=p.destination==='left'?p.minX:p.destination==='right'?p.maxX:(p.minX+p.maxX)/2;
  p.end=clock+Math.abs(target-p.x*W)/42+2;
  $('status').textContent=p.name+'：'+({left:'左',center:'中央',right:'右'}[p.destination])+'へ寄ります。';
 };
 $('allow-effects').onchange=()=>{const allowed=$('allow-effects').checked;for(const id of ['emoji-toss','toss-emoji','toss-height'])$(id).disabled=!allowed;if(!allowed)effects=[];};
 $('toss-height').oninput=()=>{$('toss-height-label').value=$('toss-height').value+'px'};
 $('emoji-toss').onclick=()=>{
  if(!$('allow-effects').checked||paused)return;
  const p=people[selected];if(effects.length>=8||clock-(p.lastToss??-Infinity)<1.5){$('status').textContent='少し待ってから、もう一度どうぞ。';return;}
  setAction(p,'idle',true);layoutPeople();if(p.waitingSpace)return;p.lastToss=clock;
  effects.push({owner:p,x:p.x*W,y:H-32-size*(p.kind==='human'?.75:p.kind==='capybara'?.38:.48),start:clock,height:Number($('toss-height').value),emoji:$('toss-emoji').value});
  $('status').textContent=p.name+'：絵文字をぽんと投げました。';
 };
 $('population').onchange=resetPopulation;$('size').oninput=()=>{size=Number($('size').value);$('size-label').value=size+'px'};
 $('background').onchange=()=>{background=$('background').value;canvas.parentElement.dataset.bg=background};
 $('pause').onclick=()=>{paused=!paused;$('pause').textContent=paused?'再開':'一時停止';$('pause').setAttribute('aria-pressed',String(paused));$('status').textContent=paused?'動きを一時停止しています。':'プレビューを再開しました。'};
 $('reset-idle').onclick=()=>{for(const p of people)setAction(p,'idle',true);$('status').textContent='全員の放置タイマーを最初からやり直します。'};
 for(const id of ['area-width','area-height'])$(id).oninput=()=>{$(id+'-label').value=$(id).value+(id==='area-width'?'%':'px')};
 $('sixty').onchange=()=>{$('fps').textContent=$('sixty').checked?'60 fps設定':'30 fps設定'};
 document.addEventListener('visibilitychange',()=>{last=performance.now()});new ResizeObserver(resize).observe(canvas.parentElement);
 window.listenerPreview={snapshot:()=>({count:people.length,selected,paused,clock,draws,width:W,height:H,field:{...field},spacing:$('spacing-mode').value,effects:effects.length,effectsAllowed:$('allow-effects').checked,people:people.map(p=>({id:p.id,kind:p.kind,variant:p.variant,color:p.color,bubble:p.customBubble&&clock<p.customBubble.end?p.customBubble.emoji:null,manualAction:p.manualAction,waitingSpace:p.waitingSpace,footprint:p.footprint,minX:p.minX,maxX:p.maxX,action:p.action,x:p.x,opacity:p.opacity,lifecycle:p.lifecycle,lastInput:p.lastInput,pose:{...p.pose}}))})};
 window.listenerPreview.showEmoji=value=>{
  if(paused||!window.listenerEmoji.isSingle(value))return false;
  const p=people[selected];setAction(p,'idle',true);layoutPeople();
  p.customBubble={emoji:value.trim(),start:clock,end:clock+2.5};
  $('status').textContent=p.name+'：'+value.trim()+' でリアクション。';return true;
 };
 resetPopulation();resize();requestAnimationFrame(frame);
})();
