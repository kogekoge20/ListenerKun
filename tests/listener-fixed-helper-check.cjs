const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');
const {createFixedTunnel}=require('../prototypes/listener-gateway/fixed-tunnel.cjs');
const {mock}=require('node:test');
(async()=>{
 const folder=path.resolve(__dirname,'../data/fixed-site-checks');fs.mkdirSync(folder,{recursive:true});const configPath=path.join(folder,'synthetic-config.json');fs.writeFileSync(configPath,JSON.stringify({site:'https://fixed-fixture.test.chatgpt.site',key:'1'.repeat(64)}));
 // The fake child never runs cloudflared. Do not require or touch the user's installation.
 const exists=fs.existsSync,write=fs.writeFileSync;
 const gateway=path.resolve(__dirname,'../data/listener-gateway');
 mock.method(fs,'existsSync',file=>file===path.join(gateway,'tools','cloudflared.exe')||exists(file));
 mock.method(fs,'writeFileSync',(file,...args)=>write(file===path.join(gateway,'fixed-tunnel-empty.yml')?path.join(folder,'fixture.yml'):file,...args));
 let publicUrl=null,calls=[],spawned=0,failed=false,stopped;const child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();child.kill=()=>{child.killed=true;child.emit('exit',0)};
 const fetchImpl=async(url,options={})=>{const body=options.body?JSON.parse(options.body):null;calls.push({url,body,headers:options.headers});if(url.endsWith('/api/session'))return Response.json({csrf:'fixture',publicAvailable:true,publicUrl});if(url.endsWith('/api/state'))return Response.json({publicAvailable:true,publicUrl});if(url.endsWith('/api/public')){publicUrl=body.origin;return Response.json({publicUrl})}if(url.endsWith('/bridge/pulse')&&failed)return new Response('',{status:503});return Response.json({status:'accepted'})};
 const diagnostics=[];const app=createFixedTunnel({configPath,fetchImpl,spawnImpl:(exe,args)=>{spawned++;assert.ok(args.includes('http://127.0.0.1:17874'));return child;},diagnostic:(event,fields)=>diagnostics.push({event,...fields}),log:()=>{},onStop:code=>stopped=code});
 const settle=()=>new Promise(resolve=>setTimeout(resolve,30));let checks=0;const check=(ok,label)=>{assert.ok(ok,label);checks++;console.log('PASS '+label)};
 try{
  await app.start();child.stderr.write('https://fixed-fixture.trycloudflare.com\n');await settle();
  check(spawned===1&&publicUrl==='https://fixed-fixture.trycloudflare.com','One owned tunnel publishes only the listener ingress');
  const claim=calls.find(c=>c.url.endsWith('/bridge/claim'));check(claim&&claim.body.origin===publicUrl&&claim.body.lease,'Fixed site receives the generated origin with a separate lease');
  await app.pulse();check(calls.some(c=>c.url.endsWith('/api/public-heartbeat'))&&calls.some(c=>c.url.endsWith('/bridge/pulse')),'Heartbeat renews both local and hosted boundaries');
  failed=true;await app.pulse();check(!child.killed&&publicUrl!==null&&stopped===undefined,'A single transient heartbeat failure preserves reception and its tunnel');
  failed=false;await app.pulse();check(diagnostics.some(x=>x.event==='heartbeat-recovered')&&!child.killed,'A recovered heartbeat clears the failure streak without resetting participants');
  failed=true;await app.pulse();await app.pulse();check(!child.killed,'Two transient failures still allow bounded recovery');await app.pulse();check(child.killed&&publicUrl===null&&stopped===1,'Three consecutive heartbeat failures close reception and the owned tunnel');
  check(diagnostics.some(x=>x.event==='heartbeat-failed'&&x.http_status===503),'Failure diagnostics retain HTTP status without request contents');
  check(calls.some(c=>c.url.endsWith('/bridge/close')&&c.body.lease===claim.body.lease),'Shutdown closes only its matching hosted lease');
  check(!JSON.stringify(calls).includes('17873')&&!JSON.stringify(calls).includes('/api/config'),'Helper never turns participation on or publishes the OBS renderer');
 }finally{await app.stop();mock.restoreAll();}
 console.log(checks+' fixed helper checks passed.');
})().catch(e=>{console.error(e);process.exitCode=1});
