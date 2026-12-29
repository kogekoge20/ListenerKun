const assert=require('node:assert/strict');const {createUnifiedService}=require('../prototypes/listener-gateway/unified-service.cjs');
(async()=>{
 let count=0;const check=(ok,label)=>{assert.ok(ok,label);count++;console.log('PASS '+label)};
 const healthy={enabled:false,publicAvailable:true,scene:{width:1000,height:240},epoch:'fixture',publicUrl:null};
 let state=null,events=[],created=0,closed=0,tunnelStarts=0,tunnelStops=0;
 const service=createUnifiedService({emit:e=>events.push(e),fetchImpl:async()=>{if(!state)throw new Error('offline');return Response.json(state)},readConfig:()=>({site:'https://fixed-fixture.test.chatgpt.site'}),makeGateway:()=>({async start(){created++;state={...healthy}},async close(){closed++;state=null}}),makeTunnel:options=>({async start(){tunnelStarts++;options.onReady()},async stop(){tunnelStops++}})});
 await service.prepare();check(created===1&&tunnelStarts===1&&events.at(-1).type==='ready','One prepare starts the missing server and fixed connection');
 check(state.enabled===false,'Preparing never switches participation ON');
 await service.prepare();check(created===1&&tunnelStarts===1,'Repeated prepare never creates duplicate owned services');
 await service.stop();check(closed===1&&tunnelStops===1,'Stop closes services started by this controller');
 state={...healthy,publicUrl:'https://existing.trycloudflare.com'};events=[];
 const reused=createUnifiedService({emit:e=>events.push(e),fetchImpl:async url=>Response.json(url.startsWith('http:')?state:{epoch:'fixture',csrf:'public-fixture'}),readConfig:()=>({site:'https://fixed-fixture.test.chatgpt.site'}),makeGateway:()=>{throw new Error('must not start')},makeTunnel:()=>{throw new Error('must not start')}});
 await reused.prepare();check(events.at(-1).type==='ready','Existing server and matching fixed connection are reused');await reused.stop();check(state.publicUrl!=null&&state.enabled===false,'Stopping a reusing controller does not terminate an external server or connection');
 events=[];const old=createUnifiedService({emit:e=>events.push(e),fetchImpl:async url=>Response.json(url.startsWith('http:')?state:{epoch:'closed'}),readConfig:()=>({site:'https://fixed-fixture.test.chatgpt.site'})});await old.prepare();check(events.at(-1).type==='error'&&events.at(-1).message.includes('以前の公開用cmd'),'An old temporary tunnel is reported instead of silently replacing it');await old.stop();
 let waiting;state=null;let starts=0;const delayed=createUnifiedService({emit:()=>{},fetchImpl:async()=>{if(!state)throw new Error('offline');return Response.json(state)},makeGateway:()=>({async start(){starts++;await new Promise(r=>waiting=r);state={...healthy}},async close(){}}),makeTunnel:o=>({async start(){o.onReady()},async stop(){}}),readConfig:()=>({site:'https://fixed-fixture.test.chatgpt.site'})});
 const first=delayed.prepare();await new Promise(r=>setImmediate(r));await delayed.prepare();waiting();await first;check(starts===1,'Overlapping prepare requests are serialized');await delayed.stop();
 let attempts=0,failedClosed=0;state={...healthy};events=[];
 const retry=createUnifiedService({emit:e=>events.push(e),fetchImpl:async()=>Response.json(state),readConfig:()=>({site:'https://fixed-fixture.test.chatgpt.site'}),makeTunnel:o=>({async start(){if(++attempts===1)throw new Error('offline');o.onReady()},async stop(){failedClosed++}})});
 await retry.prepare();check(events.at(-1).type==='error'&&failedClosed===1,'A failed connection is disposed before retry');await retry.prepare();check(attempts===2&&events.at(-1).type==='ready','Retry creates a fresh connection instead of reporting a stale helper as ready');await retry.stop();
 let paused=false;const pause=createUnifiedService({fetchImpl:async(url,options)=>{if(url.endsWith('/api/session'))return Response.json({csrf:'1'.repeat(64)});if(url.endsWith('/api/config')){const data=JSON.parse(options.body);paused=data.enabled===false&&data.effects===false;return Response.json({})}return Response.json({...healthy,enabled:true});}});
 await pause.pauseReception();check(paused,'Explicit stop can switch an existing gateway reception OFF without killing its process');await pause.stop();
 let completeTunnel;const progress=[];const slowPublic=createUnifiedService({emit:e=>progress.push(e),fetchImpl:async()=>Response.json({...healthy}),readConfig:()=>({site:'https://fixed-fixture.test.chatgpt.site'}),makeTunnel:o=>({async start(){completeTunnel=o.onReady},async stop(){}})});
 const preparing=slowPublic.prepare();await new Promise(r=>setImmediate(r));
 check(progress.some(e=>e.type==='server-ready')&&!progress.some(e=>e.type==='ready'),'Local server readiness is emitted while public connection is still pending');
 completeTunnel();await preparing;check(progress.at(-1).type==='ready','Public ready is reported only after the tunnel confirms readiness');await slowPublic.stop();
 // Exercise both new modes with a real random-port server. The only fake is the tunnel process.
 const {createGateway}=require('../prototypes/listener-gateway/server.cjs');
 const {createFixedTunnel}=require('../prototypes/listener-gateway/fixed-tunnel.cjs');
 const {mock}=require('node:test'),fs=require('node:fs'),path=require('node:path'),{PassThrough}=require('node:stream'),{EventEmitter}=require('node:events');
 const location=path.resolve(__dirname,'../data/listener-gateway'),exists=fs.existsSync,write=fs.writeFileSync;
 mock.method(fs,'existsSync',p=>p===path.join(location,'tools/cloudflared.exe')||exists(p));
 mock.method(fs,'writeFileSync',(p,...a)=>p===path.join(location,'fixed-tunnel-empty.yml')?undefined:write(p,...a));
 try {
  for(const mode of ['local','quick']){
   let urls,child,settingsReads=0;
   const signals=[];
   const localFetch=async(url,init={})=>{
    if(!urls)throw new Error('offline');
    assert.equal(new URL(url).origin,'http://127.0.0.1:17871');
    return fetch(new URL(new URL(url).pathname,urls.admin),init.headers?{...init,headers:{...init.headers,Origin:new URL(urls.admin).origin}}:init);
   };
   const instance=createUnifiedService({
    fetchImpl:localFetch,emit:e=>signals.push(e),readConfig:()=>{settingsReads++;throw new Error('Unexpected Site read');},
    makeGateway:options=>{
     const app=createGateway({...options,publicPort:options.publicPort===17874?0:undefined,adminPort:0,panelPort:0,renderPort:0,
      fixedPublicUrl:'https://saved.fixture.chatgpt.site',persistSettings:false,secret:require('node:crypto').randomBytes(32)});
     return {start:async()=>{urls=await app.start();},close:app.close};
    },
    makeTunnel:options=>createFixedTunnel({...options,diagnostic:()=>{},fetchImpl:localFetch,spawnImpl:()=>{
     child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();
     child.kill=()=>{child.killed=true;child.emit('exit',0);};
     setImmediate(()=>child.stderr.write('https://only-listener.trycloudflare.com\n'));
     return child;
    }})
   });
   try{
    await instance.prepare(mode);
    const live=await(await fetch(urls.admin+'api/state')).json();
    check(signals.at(-1).type==='ready'&&live.connectionMode===mode&&!live.enabled,mode+' prepare succeeds with participation OFF');
    check(settingsReads===0&&!live.fixedPublicUrl,mode+' never loads or suggests saved fixed URL');
    if(mode==='quick'){
     check(signals.at(-1).publicReady&&live.publicUrl==='https://only-listener.trycloudflare.com','Temporary URL returned by admin for copy');
     check(!JSON.stringify(signals).includes('trycloudflare.com'),'No private invitation in process output');
     const session=await(await fetch(urls.admin+'api/session')).json();
     const toggle=enabled=>fetch(urls.admin+'api/config',{method:'POST',headers:{Origin:new URL(urls.admin).origin,'Content-Type':'application/json','X-CSRF-Token':session.csrf},body:JSON.stringify({enabled,effects:false})}).then(r=>r.json());
     check((await toggle(true)).enabled&&(await toggle(false)).publicUrl===live.publicUrl,'Pause keeps the same temporary URL');
    }else check(!child&&!urls.publicIngress&&!signals.at(-1).publicReady,'Local mode does not bind the internet ingress or launch a helper');
   } finally {await instance.stop();}
   check(!urls.publicIngress||child.killed,mode+' stop leaves no owned tunnel');
  }
 } finally {mock.restoreAll();}
 const conflict=[];
 const other=createUnifiedService({emit:e=>conflict.push(e),fetchImpl:async()=>Response.json(healthy),makeTunnel:()=>{throw new Error('unexpected')}});
 await other.prepare('quick');
 check(conflict.at(-1).type==='error'&&conflict.at(-1).message.includes('以前の公開用cmd'),'Explicit mode refuses to publish another running installation');
 await other.stop();
 console.log(count+' unified service checks passed.');
})().catch(e=>{console.error(e);process.exitCode=1});
