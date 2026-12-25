(() => {
 'use strict';const canvas=document.getElementById('canvas'),c=canvas.getContext('2d'),status=document.getElementById('status');
 if(location.pathname==='/preview')document.body.classList.add('preview');
 let state=null,received=0,anchor=0,raf=0,last=0,events;
 // Opt-in private desktop rendering; never changes the shared actor state.
 const avoidance=new Map();let cursor=null,avoidTime=0;
 window.listenerDesktopCursor={update(value){
  const box=canvas.getBoundingClientRect(),sx=canvas.width/box.width,sy=canvas.height/box.height;
  if(!value||![value.x,value.y,value.width,value.height,value.radius].every(Number.isFinite)||value.width<=0||value.height<=0||box.width<=0||box.height<=0){cursor=null;return;}
  cursor={active:!!value.enabled&&!!value.visible,x:(value.x*innerWidth/value.width-box.left)*sx,y:(value.y*innerHeight/value.height-box.top)*sy,rx:Math.max(0,Math.min(300,value.radius))*innerWidth/value.width*sx,ry:Math.max(0,Math.min(300,value.radius))*innerHeight/value.height*sy,until:performance.now()+250};
 },snapshot:()=>[...avoidance].map(([id,v])=>({id,...v}))};
 function avoid(id,x,top,bottom,half,now,dt){
  if(!cursor&&!avoidance.size)return {offset:0,alpha:1};
  let v=avoidance.get(id);if(!v){v={offset:0,alpha:1,target:0,targetAlpha:1,hold:0,seen:now};avoidance.set(id,v);}v.seen=now;
  const p=cursor,active=p?.active&&now<p.until;
  if(active&&p.y>=top-p.ry&&p.y<=bottom+p.ry&&Math.abs(x-p.x)<half+p.rx){
   const choices=[p.x-p.rx-half-8,p.x+p.rx+half+8].filter(t=>t>=half&&t<=state.scene.width-half);
   choices.sort((a,b)=>Math.abs(a-x-v.offset)-Math.abs(b-x-v.offset));
   v.target=choices.length?choices[0]-x:0;v.targetAlpha=choices.length?1:.12;v.hold=now+600;
  }else if(!active||now>=v.hold){v.target=0;v.targetAlpha=1;}
  const mix=1-Math.exp(-dt/110);v.offset+=(v.target-v.offset)*mix;v.alpha+=(v.targetAlpha-v.alpha)*mix;return v;
 }
 function clear(){c.clearRect(0,0,canvas.width,canvas.height)}
 function bubble(text,x,y,alpha){c.save();c.globalAlpha=alpha;c.translate(x,y);c.fillStyle='#fffdf4';c.strokeStyle='#53654e';c.lineWidth=1.4;c.beginPath();c.roundRect(-18,-15,36,30,8);c.fill();c.stroke();c.font='20px "Segoe UI Emoji",sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillStyle='#53654e';c.fillText(text,0,0);c.restore()}
 function draw(time){
  clear();const scene=state.scene,floor=scene.height-26,now=performance.now(),dt=Math.min(100,Math.max(1,now-avoidTime||32));avoidTime=now;
  for(const [id,v] of avoidance)if(now-v.seen>1000)avoidance.delete(id);
  for(const a of state.actors){
   const age=(time-a.lastInput)/1000,opacity=scene.fadeEnabled===false?1:Math.max(0,Math.min(1,1-(age-scene.fadeAfter)/scene.fadeDuration));if(!opacity)continue;
   const p={...a,action:a.motion,face:a.direction,phase:time/1000*(a.motion==='dash'?15:8)+a.id,pose:listenerRig.pose(a,time)},m=a.move;
   const baseX=m?m.from+(m.to-m.from)*Math.max(0,Math.min(1,(time-m.start)/(m.end-m.start))):a.x;
   const scale=scene.size/(a.kind==='human'?86:78)*(a.kind==='human'?1:a.kind==='capybara'?.82:.68);
   const av=avoid('actor:'+a.id,baseX,floor-scene.size-60-p.pose.jump*scale,scene.height,Math.max(32,scene.size*.65),now,dt),x=baseX+av.offset;
   c.save();c.globalAlpha=opacity*av.alpha;c.translate(x,floor);c.scale(scale,scale);if(a.kind==='human')listenerRig.human(c,p);else if(scene.animalStyle!=='illustrated'||!window.listenerIllustratedAnimals?.draw(c,p,time/1000))listenerAnimals.draw(c,p,time/1000);c.restore();
   c.save();c.globalAlpha=opacity*av.alpha;c.font='10px "Yu Gothic UI",sans-serif';c.textAlign='center';c.fillStyle='#e7f1e4';c.strokeStyle='#304136';c.lineWidth=2;c.strokeText((a.test?'試験':'リスナー')+a.id,x,scene.height-6);c.fillText((a.test?'試験':'リスナー')+a.id,x,scene.height-6);c.restore();
   const b=a.bubble;if(b&&time<b.end){const alpha=Math.max(0,Math.min(1,(time-b.start)/150,(b.end-time)/200))*opacity*av.alpha;const height=scene.size*(a.kind==='human'?1:a.kind==='capybara'?.5:.64);bubble(b.emoji,Math.max(20,Math.min(scene.width-20,x+15)),Math.max(18,floor-height-24-p.pose.jump*scale),alpha);}
  }
  for(const e of state.effects){const u=(time-e.start)/(e.end-e.start);if(u<0||u>=1)continue;const y=floor-40,peak=Math.min(e.height,y-18),ex=Math.max(18,Math.min(scene.width-18,e.x+Math.sin(u*Math.PI)*10)),ey=y-4*peak*u*(1-u),av=avoid('effect:'+e.id+':'+e.start,ex,ey-16,ey+16,18,now,dt);c.save();c.globalAlpha=Math.min(1,(1-u)*2)*av.alpha;c.font='26px "Segoe UI Emoji",sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText(e.emoji,ex+av.offset,ey);c.restore();}
 }
 function frame(t){raf=0;if(document.hidden)return;if(!state?.enabled||performance.now()-received>3000){clear();status.textContent=state?.enabled?'接続待ち・表示を停止しました':'参加OFF';return}if(!state.actors.length&&!state.effects.length){clear();return}if(t-last>=32){last=t;draw(state.time+Math.max(0,performance.now()-anchor));}raf=requestAnimationFrame(frame)}
 function accept(data){if(state?.epoch!==data.epoch||!data.enabled){avoidance.clear();avoidTime=0;}state=data;received=performance.now();anchor=received;if(canvas.width!==data.scene.width||canvas.height!==data.scene.height){canvas.width=data.scene.width;canvas.height=data.scene.height;}window.dispatchEvent(new CustomEvent('listener-render-state',{detail:data}));status.textContent=data.enabled?'参加 '+data.actors.length+'体':'参加OFF';if(!data.enabled){clear();return}if(!raf&&!document.hidden)raf=requestAnimationFrame(frame);}
 // Only this WebView substitutes samples. Keep receiving the real scene and catalog.
 let live=null,liveAt=0,previewTimer=null,started=0,frames=[];
 function receive(data){
  live=data;liveAt=performance.now();
  if(!previewTimer)accept(data);
 }
 function guide(name){
  const el=document.createElement('div');
  el.className='range-guide '+name;el.append(document.createElement('span'));
  document.body.append(el);return el;
 }
 function updateGuides(){
  if(!frames.length||!window.listenerStamps)return;
  const {stamps,actors}=listenerStamps.bounds();
  [stamps,actors].forEach((r,i)=>{
   const el=frames[i],px=n=>Math.round(n*devicePixelRatio);
   Object.assign(el.style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px'});
   el.firstChild.textContent=(i?'キャラクター':'スタンプ')+'  '+px(r.width)+' × '+px(r.height)+' px';
  });
 }
 function sample(){
  if(!live?.stamps)return;
  const elapsed=performance.now()-started,time=Date.now(),scene=live.scene;
  const actors=[],effects=[],events=[],kinds=listenerAppearance.kinds;
  const slots=Math.min(kinds.length,Math.max(2,Math.floor(scene.width/Math.max(75,scene.size))));
  const motions=['walk','jump','cheer','clap','sit','sleep','surprise','dash','laugh','shrug','sad','idle'];
  const emojis=['👏','❤️','😆','❗','🍔','✨'];
  const round=Math.floor(elapsed/6000),phase=elapsed%6000;
  for(let i=0;i<slots;i++){
   const age=phase-i*220;
   if(age<0||age>=4300)continue;
   const index=round*slots+i,kind=kinds[index%kinds.length];
   const variants=listenerAppearance.forStyle(kind,scene.animalStyle);
   const variant=variants[Math.floor(index/kinds.length)%variants.length][0];
   const x=(i+.5)*scene.width/slots,emoji=emojis[(index+round)%emojis.length];
   const start=time-age,motion=motions[(index+round+Math.floor(age/1700))%motions.length];
   const offset=Math.min(25,scene.width/slots*.18),dir=i%2?-1:1;
   actors.push({id:i+1,test:true,kind,variant,color:['#80c4a3','#edb568','#87b8d7'][i%3],
    x,direction:dir,motion,start:start+Math.floor(age/1700)*1700,lastInput:time,end:start+4300,
    move:{from:x-dir*offset,to:x+dir*offset,start,end:start+4300},
    bubble:age<1550?{emoji,start,end:start+1550}:null});
   if(age>=1950&&age<3350)effects.push({id:i,x,emoji,start:start+1950,end:start+3350,height:scene.height*.74});
  }
  const {settings,catalog}=live.stamps;
  const spots=[[0,0],[1,0],[.5,.5],[0,1],[1,1],[.5,0],[.5,1]];
  // Leave a clear interval between passes, even at the maximum stamp duration.
  const passLength=(spots.length-1)*1550+settings.duration+950;
  const pass=Math.floor(elapsed/passLength),within=elapsed%passLength;
  const step=Math.min(spots.length-1,Math.floor(within/1550));
  for(let k=step;k>=0&&k>=step-4&&catalog.length;k--){
   const remaining=settings.duration-(within-k*1550);
   if(remaining<=0)continue;
   const [x,y]=spots[k%spots.length];
   const index=pass*spots.length+k;
   events.push({id:'sample-'+index,stampId:catalog[index%catalog.length].id,x,y,end:time+remaining});
  }
  accept({enabled:true,epoch:'desktop-sample',scene,time,actors,effects,
   stamps:{catalog,events,settings:{...settings,enabled:true,sound:false}}});
  updateGuides();
 }
 if(window.chrome?.webview){
  window.listenerDesktopPreview=(running,limit)=>{
   document.documentElement.classList.toggle('stamp-in-scene',limit);
   if(running){
    if(!previewTimer){
     started=performance.now();frames=[guide('stamp-range'),guide('actor-range')];
     previewTimer=setInterval(sample,125);
    }
    sample();
   }else if(previewTimer){
    clearInterval(previewTimer);previewTimer=null;frames.forEach(el=>el.remove());frames=[];
    if(live)accept(performance.now()-liveAt<3000?live:{...live,enabled:false});
   }
   window.listenerStamps?.reposition();
  };
  window.addEventListener('resize',updateGuides);
 }
 let lastData=0,lastPulse=-Infinity;
 function connect(){
  events?.close();events=null;
  if(document.hidden)return;
  lastData=performance.now();
  const stream=events=new EventSource('/events');
  stream.onmessage=e=>{
   if(stream!==events)return;
   try{receive(JSON.parse(e.data));}catch{clear();state=null;return;}
   lastData=performance.now();
   if(window.obsstudio&&location.pathname==='/'&&lastData-lastPulse>=4000){
    lastPulse=lastData;
    fetch('/obs-pulse',{headers:{'X-Obs-View':'listener'},cache:'no-store',signal:AbortSignal.timeout(3500)}).catch(()=>{});
   }
  };
  stream.onerror=()=>{status.textContent='接続を確認中';};
 }
 setInterval(()=>{if(!document.hidden&&performance.now()-lastData>6000)connect();},2000);
 document.addEventListener('visibilitychange',()=>{
  if(document.hidden){cancelAnimationFrame(raf);raf=0;clear();}
  connect();
 });
 window.addEventListener('online',connect);
 window.addEventListener('pageshow',e=>{if(e.persisted)connect();});
 window.listenerDisplay={snapshot:()=>state,visiblePixels:()=>{const bytes=c.getImageData(0,0,canvas.width,canvas.height).data;for(let i=3;i<bytes.length;i+=4)if(bytes[i])return true;return false}};
 connect();
})();
