// The only owner of movement, autonomous choices, inactivity and active effects.
// Renderers interpolate these plans; they never choose or advance actions.
const {randomUUID}=require('node:crypto');
function createWorld({now=Date.now,random=Math.random}={}){
 const actors=new Map();let enabled=false,allowEffects=false,revision=0,epoch='',effects=[];
 let scene={width:1000,height:240,size:64,autonomy:true,autoAfter:8,sleepAfter:45,fadeEnabled:true,fadeAfter:75,fadeDuration:10,animalStyle:'illustrated'};
 const duration={idle:2500,walk:3000,dash:2000,jump:950,sit:5000,sleep:7000,cheer:2700,laugh:2500,surprise:2000,clap:2800,shrug:2500,sad:3000};
 function xAt(p,t=now()){const m=p.move;if(!m)return p.x;const u=Math.max(0,Math.min(1,(t-m.start)/(m.end-m.start)));return m.from+(m.to-m.from)*u}
 function bounds(p){const margin=scene.size*(p.kind==='human'?.7:p.kind==='capybara'?.5:.44)+8;return[margin,scene.width-margin]}
 function motion(p,name,manual=false,target=null){
  const t=now();p.x=xAt(p,t);p.previous={motion:p.motion,start:p.start,at:t};p.motion=name;p.start=t;p.end=t+(duration[name]||2500);p.move=null;
  if(manual){p.lastInput=t;p.bubble=null;p.forcedSleep=false;}
  if(name==='walk'||name==='dash'){
   const [min,max]=bounds(p);let to=target??Math.max(min,Math.min(max,p.x+p.direction*(name==='dash'?220:110)));
   if(!manual){
    for(const other of actors.values())if(other!==p&&opacity(other,t)>0){const ox=xAt(other,t),spacing=scene.size*.58;if((ox-p.x)*p.direction>0&&Math.abs(ox-p.x)<Math.abs(to-p.x)+spacing)to=p.direction>0?Math.min(to,Math.max(p.x,ox-spacing)):Math.max(to,Math.min(p.x,ox+spacing));}
   }
   if(Math.abs(to-p.x)<8){p.motion='idle';p.end=t+2500;p.direction*=-1;}
   else{p.direction=Math.sign(to-p.x);p.end=t+Math.max(250,Math.abs(to-p.x)/(name==='dash'?110:42)*1000);p.move={from:p.x,to,start:t,end:p.end};}
  }
  revision++;
 }
 function opacity(p,t=now()){if(scene.fadeEnabled===false)return 1;const age=(t-p.lastInput)/1000;return Math.max(0,Math.min(1,1-(age-scene.fadeAfter)/scene.fadeDuration))}
 function reset(on,nextEpoch){enabled=on;epoch=nextEpoch;actors.clear();effects=[];revision++;}
 function upsert(id,number,kind,color,variant){let p=actors.get(id);if(!p){const fraction=.15+(number*.61803398875%1)*.7;p={id:number,kind,color,x:fraction*scene.width,direction:number%2?1:-1,motion:'idle',start:now(),end:now()+2500,lastInput:now(),previous:null,move:null,bubble:null,forcedSleep:false};actors.set(id,p)}p.kind=kind;p.variant=variant;p.color=color;const[min,max]=bounds(p);p.x=Math.max(min,Math.min(max,xAt(p)));p.move=null;motion(p,'idle',true);return p;}
 function control(id,action,emoji,delivery){
  const p=actors.get(id);if(!enabled||!p)throw Object.assign(new Error('not_joined'),{status:409,code:'not_joined'});
  const t=now();effects=effects.filter(e=>e.end>t);
  if(action==='emoji'&&delivery==='toss'&&(!allowEffects||effects.length>=8))throw Object.assign(new Error('effect_not_allowed'),{status:403,code:'effect_not_allowed'});
  if(action.startsWith('move_')){const[min,max]=bounds(p);motion(p,'walk',true,action==='move_left'?min:action==='move_right'?max:scene.width/2);}
  else if(action==='emoji'){
   motion(p,'idle',true);
   if(delivery==='toss')effects.push({id:randomUUID(),owner:p.id,emoji,x:p.x,start:t,end:t+1500,height:Math.min(90,scene.height-90)});
   else p.bubble={emoji,start:t,end:t+2500};
  }else{motion(p,action,true);const bubble={cheer:'📣',laugh:'😆',surprise:'❗',clap:'👏',shrug:'💧',sad:'💧'}[action];if(bubble)p.bubble={emoji:bubble,start:t,end:t+2500};}
  revision++;
 }
 function setEffects(value){allowEffects=value;if(!value)effects=[];revision++;}
 function configure(next){scene={...next};for(const p of actors.values()){p.x=xAt(p);p.move=null;p.forcedSleep=false;const[min,max]=bounds(p);p.x=Math.max(min,Math.min(max,p.x));motion(p,'idle');}revision++;}
 function tick(){
  if(!enabled)return;const t=now();const remaining=effects.filter(e=>e.end>t);if(remaining.length!==effects.length){effects=remaining;revision++;}
  for(const p of actors.values()){
   const age=(t-p.lastInput)/1000;if(opacity(p,t)===0)continue;
   if(age>=scene.sleepAfter){if(!p.forcedSleep){motion(p,'sleep');p.forcedSleep=true;}continue}
   if(p.move&&t>=p.end){p.x=xAt(p,t);p.move=null;motion(p,'idle');continue}
   if(t>=p.end){if(scene.autonomy&&age>=scene.autoAfter){const choices=['idle','walk','walk','sit'];const next=choices[Math.floor(random()*choices.length)];if(random()<.35)p.direction*=-1;motion(p,next)}else if(!['idle','sit','sleep'].includes(p.motion))motion(p,'idle');else p.end=t+1000;}
  }
 }
 function snapshot(){tick();const t=now();return{enabled,epoch,revision,time:t,scene:{...scene},actors:enabled?[...actors.values()].filter(p=>opacity(p,t)>0).map(p=>({id:p.id,kind:p.kind,variant:p.variant,color:p.color,x:p.x,direction:p.direction,motion:p.motion,start:p.start,end:p.end,previous:p.previous,move:p.move,lastInput:p.lastInput,bubble:p.bubble})):[],effects:enabled&&allowEffects?effects.map(e=>({...e})):[]};}
 function shiftTime(delta){for(const p of actors.values()){p.start+=delta;p.end+=delta;p.lastInput+=delta;p.bubble=null;if(p.previous){p.previous.start+=delta;p.previous.at+=delta}if(p.move){p.move.start+=delta;p.move.end+=delta}}effects=[];revision++;}
 return{reset,upsert,control,setEffects,configure,tick,snapshot,shiftTime,getRevision:()=>revision,getEpoch:()=>epoch,getScene:()=>({...scene})};
}
module.exports={createWorld};
