const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{randomBytes}=require('node:crypto');
const {createGateway}=require('../prototypes/listener-gateway/server.cjs');
const {createSettingsStore}=require('../prototypes/listener-gateway/settings.cjs');
(async()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'rcg-scene-'));let app;let checks=0;
 const check=(ok,name)=>{assert.ok(ok,name);checks++;console.log('PASS '+name)};
 const make=()=>createGateway({dataDirectory:directory,secret:randomBytes(32),persistSettings:true,adminPort:0,panelPort:0,renderPort:0});
 try{
  app=make();let urls=await app.start();let state=await(await fetch(urls.admin+'api/session')).json();
  check(!state.enabled&&state.settingsPersistent,'first launch is OFF with persistence');
  const scene={...state.scene,width:1200,size:72,animalStyle:'illustrated',fadeEnabled:false};
  const post=(route,body)=>fetch(urls.admin+route,{method:'POST',headers:{Origin:new URL(urls.admin).origin,'Content-Type':'application/json','X-CSRF-Token':state.csrf},body:JSON.stringify(body)});
  check((await post('api/scene',scene)).status===200,'validated scene is saved');
  await post('api/config',{enabled:true,effects:true});
  check(Object.keys(JSON.parse(fs.readFileSync(path.join(directory,'scene.json'),'utf8'))).join(',')==='version,scene','no participation or secret data in saved scene');
  await app.close();app=make();urls=await app.start();state=await(await fetch(urls.admin+'api/session')).json();
  check(state.scene.width===1200&&state.scene.size===72&&state.scene.animalStyle==='illustrated','restart restores scene');
  check(state.scene.fadeEnabled===false,'Restart preserves the choice to keep sleeping characters visible');
  check(!state.enabled&&state.effects&&state.count===0,'restart restores emoji permission only');
  await post('api/config',{enabled:false,effects:false});
  await app.close();app=make();urls=await app.start();state=await(await fetch(urls.admin+'api/session')).json();
  check(!state.enabled&&!state.effects,'restart also restores explicit emoji OFF');
  await app.close();fs.writeFileSync(path.join(directory,'scene.json'),'{broken');app=make();urls=await app.start();state=await(await fetch(urls.admin+'api/session')).json();
  check(!!state.settingsWarning&&!state.enabled,'corrupt settings fall back with visible warning');
  await app.close();fs.writeFileSync(path.join(directory,'scene.json'),JSON.stringify({version:1,scene:{width:999999}}));app=make();urls=await app.start();state=await(await fetch(urls.admin+'api/session')).json();
  check(!!state.settingsWarning&&state.scene.width!==999999,'invalid saved values are rejected');
  const store=createSettingsStore(path.join(directory,'missing'));check(store.load()===null,'missing configuration is normal');
  console.log(checks+' settings checks passed.');
 }finally{await app?.close();fs.rmSync(directory,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
