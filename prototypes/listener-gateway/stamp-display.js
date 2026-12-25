(() => {
 'use strict';const layer=document.createElement('div');layer.id='stamp-display';document.body.append(layer);
 const seen=new Set(),shown=new Map();let state=null,received=0,first=true,audio=null,soundQueue=[],soundGeneration=0;
 const soundUrl=stamp=>stamp.sound||'/api/stamp-media/builtin-pop/sound';
 const soundVolume=stamp=>Math.min(1,(state.stamps.settings.volume/100)*((stamp.volume??100)/100));
 const desktop=!!window.chrome?.webview,muted=location.pathname==='/preview'||desktop;
 if(desktop)document.documentElement.classList.add('desktop-fullwindow');
 function stopSound(){soundGeneration++;soundQueue=[];if(audio){audio.pause();audio.src='';audio=null;}}
 function nextSound(){
  if(audio||muted||!state?.enabled||!state.stamps?.settings.sound||!soundQueue.length)return;
  const job=soundQueue.shift(),stamp=state.stamps.catalog.find(r=>r.id===job.stampId&&soundUrl(r)===job.url);
  if(!stamp||Date.now()>job.expire||!soundVolume(stamp)){nextSound();return;}
  const generation=soundGeneration,clip=new Audio(job.url);audio=clip;
  clip.dataset.stampId=job.stampId;clip.dataset.soundUrl=job.url;clip.volume=soundVolume(stamp);
  const finish=()=>{if(generation!==soundGeneration||audio!==clip)return;audio=null;nextSound();};
  clip.onended=finish;clip.onerror=finish;clip.play().catch(finish);
 }
 function clear(){layer.replaceChildren();shown.clear();stopSound();}
 function placement(event,bounds,size){
  const width=bounds.width,height=bounds.height,min=Math.min(width,height),hop=Math.min(16,min*.08),scaled=Math.min(size,Math.max(0,(min-hop*2-8)/1.12));if(scaled<8)return null;
  const padding=scaled*.56+hop+4,unit=value=>Math.max(0,Math.min(1,Number.isFinite(value)?value:.5));
  let hash=2166136261;for(const c of event.id||'stamp')hash=Math.imul(hash^c.charCodeAt(0),16777619)>>>0;
  return {x:bounds.left+padding+unit(event.x)*Math.max(0,width-padding*2),y:bounds.top+padding+unit(event.y??(hash/0xffffffff))*Math.max(0,height-padding*2),size:scaled,hop};
 }
 function bounds(){
  const canvas=document.getElementById('canvas'),rect=canvas.getBoundingClientRect(),left=Math.max(0,rect.left),top=Math.max(0,rect.top);
  const actors={left,top,width:Math.max(0,Math.min(innerWidth,rect.right)-left),height:Math.max(0,Math.min(innerHeight,rect.bottom)-top)};
  const stamps=desktop&&!document.documentElement.classList.contains('stamp-in-scene')?{left:0,top:0,width:innerWidth,height:innerHeight}:actors;
  return {actors,stamps,scale:rect.width};
 }
 function positionBox(box,event){
  const {stamps:area,scale}=bounds();
  const p=placement(event,area,state.stamps.settings.size*scale/state.scene.width);box.hidden=!p;if(!p)return;
  box.style.left=p.x+'px';box.style.top=p.y+'px';box.style.width=p.size+'px';box.style.height=p.size+'px';box.style.setProperty('--stamp-hop',p.hop+'px');box.classList.toggle('stamp-motion-off',!state.stamps.settings.animation);
 }
 function accept(data){if(state?.epoch!==data.epoch){clear();seen.clear();first=true;}state=data;received=performance.now();const s=data.stamps;
  if(!data.enabled||!s?.settings.enabled){clear();first=false;return;}
  const playing=audio&&s.catalog.find(r=>r.id===audio.dataset.stampId&&soundUrl(r)===audio.dataset.soundUrl);
  if(!s.settings.sound||audio&&!playing)stopSound();else if(playing)audio.volume=soundVolume(playing);
  soundQueue=soundQueue.filter(job=>s.catalog.some(r=>r.id===job.stampId&&soundUrl(r)===job.url));
  const alive=new Set();for(const event of s.events){if(event.end<=data.time)continue;const stamp=s.catalog.find(x=>x.id===event.stampId);if(!stamp)continue;alive.add(event.id);
   if(!shown.has(event.id)){const box=document.createElement('div');box.className='stamp-live';positionBox(box,event);box.dataset.animated=String(s.settings.animation);box.dataset.faceless=String(!!s.settings.faceless);box.append(listenerStampArt.element(stamp,{animate:s.settings.animation,faceless:!!s.settings.faceless}));layer.append(box);shown.set(event.id,{box,event,end:performance.now()+Math.max(0,event.end-data.time)});}
   const shownBox=shown.get(event.id).box;if(shownBox.dataset.animated!==String(s.settings.animation)||shownBox.dataset.faceless!==String(!!s.settings.faceless)){shownBox.dataset.animated=String(s.settings.animation);shownBox.dataset.faceless=String(!!s.settings.faceless);shownBox.replaceChildren(listenerStampArt.element(stamp,{animate:s.settings.animation,faceless:!!s.settings.faceless}));}positionBox(shownBox,event);
   if(!seen.has(event.id)){seen.add(event.id);if(!first&&!muted&&s.settings.sound&&soundQueue.length<3)soundQueue.push({stampId:stamp.id,url:soundUrl(stamp),expire:Date.now()+3000});}
  }
  for(const [id,item]of shown)if(!alive.has(id)){item.box.remove();shown.delete(id);}if(seen.size>128){seen.clear();for(const id of alive)seen.add(id);}first=false;nextSound();
 }
 window.addEventListener('listener-render-state',e=>accept(e.detail));
 setInterval(()=>{if(performance.now()-received>3000||document.hidden){clear();return;}for(const [id,item]of shown)if(performance.now()>item.end){item.box.remove();shown.delete(id);}},250);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)clear();});
 function reposition(){if(state?.stamps)for(const item of shown.values())positionBox(item.box,item.event);}
 window.addEventListener('resize',reposition);
 window.listenerStamps={bounds,reposition,placement,desktop,snapshot:()=>state?.stamps,muted,visible:()=>shown.size};
})();
