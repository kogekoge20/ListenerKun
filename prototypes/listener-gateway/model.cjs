// Command admission and shared display plans. A receipt is not clip completion.
const {randomUUID}=require('node:crypto');
const emoji=require('../listener-character/emoji-utils.js');
const {createWorld}=require('./world.cjs');
const appearance=require('../listener-character/appearance.js');
const kinds=appearance.kinds;
const colors=['#80c4a3','#edb568','#87b8d7','#c5a6d8','#e99e9c','#b9c777'];
const actions=['idle','walk','dash','jump','sit','sleep','cheer','laugh','surprise','clap','shrug','sad','move_left','move_center','move_right','emoji'];
function fail(status,code){throw Object.assign(new Error(code),{status,code})}
function exact(body,required,optional=[]){if(!body||typeof body!=='object'||Array.isArray(body)||required.some(k=>!Object.hasOwn(body,k))||Object.keys(body).some(k=>!required.includes(k)&&!optional.includes(k)))fail(400,'invalid_fields')}
function createModel({now=Date.now,limit=20}={}){
 let enabled=false,effects=false,epoch=randomUUID(),sequence=0,test=null;const members=new Map(),world=createWorld({now});world.reset(false,epoch);
 function stopTest(){if(test){world.shiftTime(Math.max(0,now()-test.started));test=null;}}
 function expireTest(){if(test&&now()>=test.until)stopTest();}
 function publicState(id){expireTest();return{enabled,effects,epoch,animalStyle:world.getScene().animalStyle,server_time:now(),count:members.size,limit,joined:members.has(id),test:test?{count:test.count,remaining:Math.ceil((test.until-now())/1000)}:null}}
 function config(body,saveEffects){exact(body,['enabled','effects']);if(typeof body.enabled!=='boolean'||typeof body.effects!=='boolean')fail(400,'invalid_config');if(effects!==body.effects)saveEffects?.(body.effects);if(enabled!==body.enabled||!body.enabled){test=null;epoch=randomUUID();members.clear();sequence=0;world.reset(body.enabled,epoch);}enabled=body.enabled;effects=body.effects;world.setEffects(effects);if(!effects)for(const p of members.values())if(p.latest?.delivery==='toss')p.latest=null;return adminState()}
 function admission(body){expireTest();if(!enabled)fail(409,'participation_off');if(test)fail(409,'test_in_progress');if(body.epoch!==epoch)fail(409,'stale_epoch')}
 function join(id,body){exact(body,['epoch','kind','color'],['variant']);admission(body);if(!kinds.includes(body.kind)||!colors.includes(body.color)||Object.hasOwn(body,'variant')&&!appearance.valid(body.kind,body.variant))fail(400,'invalid_appearance');if(!members.has(id)&&members.size>=limit)fail(429,'room_full');const p=members.get(id)||{number:++sequence,records:new Map(),tokens:2,tokenAt:now(),joinTokens:2,joinAt:now(),latest:null};p.joinTokens=Math.min(2,p.joinTokens+Math.max(0,now()-p.joinAt)/1000);p.joinAt=now();if(p.joinTokens<1)fail(429,'slow_down');p.joinTokens--;p.kind=body.kind;p.variant=appearance.normalize(body.kind,body.variant);p.color=body.color;members.set(id,p);world.upsert(id,p.number,p.kind,p.color,p.variant);return publicState(id)}
 function command(id,body){
  exact(body,['epoch','request_id','issued_at','action'],['emoji','delivery']);admission(body);
  const p=members.get(id);if(!p)fail(409,'not_joined');
  if(typeof body.request_id!=='string'||!/^[a-f0-9-]{36}$/i.test(body.request_id)||!Number.isFinite(body.issued_at)||!actions.includes(body.action))fail(400,'invalid_command');
  if(body.action==='emoji'){if(!emoji.isSingle(body.emoji)||!['bubble','toss'].includes(body.delivery))fail(400,'invalid_emoji');}
  else if(Object.hasOwn(body,'emoji')||Object.hasOwn(body,'delivery'))fail(400,'unexpected_emoji_fields');
  const signature=JSON.stringify([body.issued_at,body.action,body.emoji,body.delivery]);
  for(const [key,record] of p.records)if(now()-record.at>60000)p.records.delete(key);
  const existing=p.records.get(body.request_id);if(existing){if(existing.signature!==signature)fail(409,'request_conflict');return existing.result;}
  if(Math.abs(now()-body.issued_at)>5000)fail(409,'command_expired');
  if(body.delivery==='toss'&&!effects)fail(403,'effect_not_allowed');
  p.tokens=Math.min(2,p.tokens+Math.max(0,now()-p.tokenAt)/1000);p.tokenAt=now();if(p.tokens<1||p.records.size>=64)fail(429,'slow_down');p.tokens--;
  const result={status:'accepted',request_id:body.request_id,epoch};
  world.control(id,body.action,body.emoji,body.delivery);
  p.latest={action:body.action,...(body.action==='emoji'?{emoji:body.emoji.trim(),delivery:body.delivery}:{}),at:now()};
  p.records.set(body.request_id,{signature,result,at:now()});return result;
 }
 function sceneConfig(body){expireTest();if(test)fail(409,'test_in_progress');exact(body,['width','height','size','autonomy','autoAfter','sleepAfter','fadeAfter','fadeDuration'],['animalStyle','fadeEnabled']);if(body.fadeEnabled!==undefined&&typeof body.fadeEnabled!=='boolean')fail(400,'invalid_scene');if(body.animalStyle!==undefined&&!['classic','illustrated'].includes(body.animalStyle))fail(400,'invalid_scene');for(const [key,min,max]of [['width',320,1920],['height',210,600],['size',36,96],['autoAfter',0,600],['sleepAfter',1,3600],['fadeAfter',1,7200],['fadeDuration',.5,120]])if(!Number.isFinite(body[key])||body[key]<min||body[key]>max)fail(400,'invalid_scene');if(typeof body.autonomy!=='boolean'||body.autoAfter>body.sleepAfter||body.sleepAfter>body.fadeAfter)fail(400,'invalid_scene');world.configure({...body,fadeEnabled:body.fadeEnabled??true,animalStyle:body.animalStyle??world.getScene().animalStyle});return adminState()}
 function testConfig(body){
  exact(body,['count']);if(![0,10,20].includes(body.count))fail(400,'invalid_test_count');expireTest();
  if(!body.count){stopTest();return adminState()}if(!enabled)fail(409,'participation_off');
  const started=test?test.started:now(),demo=createWorld({now});demo.configure({...world.getScene(),autonomy:false});demo.reset(true,'test-'+randomUUID());
  for(let i=0;i<body.count;i++){demo.upsert('test-'+i,i+1,kinds[i%5],colors[i%6]);demo.control('test-'+i,'walk')}
  test={world:demo,count:body.count,started,until:now()+180000,lastMotion:now()};return adminState();
 }
 function tick(){expireTest();if(!test){world.tick();return}if(now()-test.lastMotion>=2500){for(let i=0;i<test.count;i++)test.world.control('test-'+i,'walk');test.lastMotion=now();}test.world.tick();}
 function renderSnapshot(){tick();const snapshot=(test?test.world:world).snapshot();if(test){snapshot.actors=snapshot.actors.map(a=>({...a,test:true}));snapshot.test={count:test.count};}return snapshot;}
 function renderRevision(){const target=test?test.world:world;return(test?'test:':'normal:')+target.getEpoch()+':'+target.getRevision();}
 function adminState(){return{...publicState(),scene:world.getScene(),participants:[...members.values()].map(p=>({number:p.number,kind:p.kind,variant:p.variant,color:p.color,latest:p.latest}))}}
 return{publicState,adminState,config,join,command,sceneConfig,testConfig,tick,renderSnapshot,renderRevision,world};
}
module.exports={createModel,fail};
