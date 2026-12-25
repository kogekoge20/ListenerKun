const assert=require('node:assert/strict'),{randomUUID,randomBytes}=require('node:crypto');
const {createModel}=require('../prototypes/listener-gateway/model.cjs');
const {createGateway}=require('../prototypes/listener-gateway/server.cjs');
let checks=0;function check(ok,name){assert.ok(ok,name);checks++;console.log('PASS '+name)}
function rejects(fn,code){assert.throws(fn,e=>e.code===code);checks++;console.log('PASS rejects '+code)}
(async()=>{
 let time=100000;const model=createModel({now:()=>time,limit:2});
 const initial=model.publicState('a');check(!initial.enabled&&!initial.joined,'startup is OFF with no automatic participation');
 rejects(()=>model.join('a',{epoch:initial.epoch,kind:'human',color:'#80c4a3'}),'participation_off');
 const on=model.config({enabled:true,effects:false});
 const join=id=>model.join(id,{epoch:on.epoch,kind:'human',color:'#80c4a3'});
 join('a');join('a');check(model.adminState().count===1,'same browser joins only once');join('b');rejects(()=>join('c'),'room_full');
 const action={epoch:on.epoch,request_id:randomUUID(),issued_at:time,action:'cheer'};
 const result=model.command('a',action);check(result.status==='accepted','command is accepted separately from execution');
 check(model.command('a',action)===result,'same request reuses the original receipt');rejects(()=>model.command('a',{...action,action:'idle'}),'request_conflict');
 rejects(()=>model.command('a',{...action,request_id:randomUUID(),action:'emoji',emoji:'❤️',delivery:'toss'}),'effect_not_allowed');
 rejects(()=>model.command('a',{...action,request_id:randomUUID(),issued_at:time-6000}),'command_expired');
 rejects(()=>model.command('a',{...action,request_id:randomUUID(),action:'emoji',emoji:'hello',delivery:'bubble'}),'invalid_emoji');
 model.command('a',{...action,request_id:randomUUID(),action:'idle'});rejects(()=>model.command('a',{...action,request_id:randomUUID()}),'slow_down');
 time+=1100;check(model.command('a',{...action,request_id:randomUUID(),issued_at:time}).status==='accepted','rate limit recovers with time');
 model.config({enabled:false,effects:false});check(model.adminState().count===0,'OFF clears participants and latest receipts');rejects(()=>model.command('a',action),'participation_off');
 const next=model.config({enabled:true,effects:true});rejects(()=>model.command('a',action),'stale_epoch');rejects(()=>model.command('a',{...action,epoch:next.epoch}),'not_joined');
 model.join('a',{epoch:next.epoch,kind:'capybara',color:'#80c4a3'});model.command('a',{epoch:next.epoch,request_id:randomUUID(),issued_at:time,action:'emoji',emoji:'👨‍👩‍👧‍👦',delivery:'toss'});check(model.adminState().participants[0].latest.delivery==='toss','allowed composite emoji can be received');
 model.config({enabled:true,effects:false});check(model.adminState().participants[0].latest===null,'effect revocation clears toss receipt markers');
 const app=createGateway({secret:randomBytes(32),adminPort:0,panelPort:0,renderPort:0});const urls=await app.start();
 try{
  const session=await fetch(urls.panel+'api/session'),cookie=session.headers.get('set-cookie').split(';')[0],client=await session.json();
  check(session.headers.get('set-cookie').includes('HttpOnly')&&session.headers.get('set-cookie').includes('SameSite=Strict'),'browser identity cookie has local-only session protections');
  const again=await fetch(urls.panel+'api/session',{headers:{Cookie:cookie}});check(again.headers.get('set-cookie')===null,'valid browser cookie is reused');
  const admin=await (await fetch(urls.admin+'api/session')).json();
  async function post(base,route,body,token,extra={}){return fetch(base+route,{method:'POST',headers:{Origin:new URL(base).origin,'Content-Type':'application/json','X-CSRF-Token':token,Cookie:cookie,...extra},body:JSON.stringify(body)})}
  check((await post(urls.panel,'api/join',{epoch:client.epoch,kind:'cat',color:'#80c4a3'},client.csrf)).status===409,'HTTP handler enforces OFF');
  check((await post(urls.admin,'api/config',{enabled:true,effects:false},admin.csrf,{Origin:'https://example.invalid'})).status===403,'cross-origin management rejected');
  check((await post(urls.admin,'api/config',{enabled:true,effects:false},client.csrf)).status===403,'listener token cannot control the admin origin');
  check((await post(urls.panel,'api/config',{enabled:true,effects:false},client.csrf)).status===404,'admin route is absent on listener port');
  const enabled=await (await post(urls.admin,'api/config',{enabled:true,effects:false},admin.csrf)).json();
  check((await post(urls.panel,'api/join',{epoch:enabled.epoch,kind:'dog',color:'#87b8d7'},client.csrf)).status===200,'joined browser is accepted after explicit ON');
  const cmd={epoch:enabled.epoch,request_id:randomUUID(),issued_at:Date.now(),action:'jump'};
  check((await post(urls.panel,'api/command',cmd,client.csrf)).status===202,'HTTP command returns a receipt');
  check((await fetch(urls.panel+'api/state',{headers:{Cookie:cookie}})).status===200,'listener can read its own participation state');
  check((await fetch(urls.panel+'admin.html')).status===404&&(await fetch(urls.panel+'server.cjs')).status===404,'server source and admin page are not public assets');
  await post(urls.admin,'api/config',{enabled:false,effects:false},admin.csrf);
  check((await post(urls.panel,'api/command',{...cmd,request_id:randomUUID()},client.csrf)).status===409,'already-open client is rejected immediately after OFF');
  check(!(await (await fetch(urls.panel+'api/state',{headers:{Cookie:cookie}})).json()).joined,'OFF removes existing membership');
 }finally{await app.close()}
 console.log(`${checks} gateway checks passed.`);
})().catch(e=>{console.error(e);process.exitCode=1});
