const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');
const {createFixedTunnel}=require('../prototypes/listener-gateway/fixed-tunnel.cjs');
const {mock}=require('node:test');
(async()=>{
 const folder=path.resolve(__dirname,'../data/fixed-site-checks');fs.mkdirSync(folder,{recursive:true});const configPath=path.join(folder,'synthetic-config.json');fs.writeFileSync(configPath,JSON.stringify({site:'https://fixed-fixture.test.chatgpt.site',key:'1'.repeat(64)}));
 // The fake child never runs cloudflared. Do not require or touch the user's installation.
 const exists=fs.existsSync,write=fs.writeFileSync,read=fs.readFileSync;
 let installed=true;
 const gateway=path.resolve(__dirname,'../data/listener-gateway');
 mock.method(fs,'existsSync',file=>file===path.join(gateway,'tools','cloudflared.exe')?installed:exists(file));
 mock.method(fs,'writeFileSync',(file,...args)=>write(file===path.join(gateway,'fixed-tunnel-empty.yml')?path.join(folder,'fixture.yml'):file,...args));
 let publicUrl=null,calls=[],spawned=0,failed=false,stopped;const child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();child.kill=()=>{child.killed=true;child.emit('exit',0)};
 const fetchImpl=async(url,options={})=>{const body=options.body?JSON.parse(options.body):null;calls.push({url,body,headers:options.headers});if(url.endsWith('/api/session'))return Response.json({csrf:'fixture',publicAvailable:true,publicUrl});if(url.endsWith('/api/state'))return Response.json({publicAvailable:true,publicUrl});if(url.endsWith('/api/public')){publicUrl=body.origin;return Response.json({publicUrl})}if(url.endsWith('/bridge/pulse')&&failed)return new Response('',{status:503});return Response.json({status:'accepted'})};
 const diagnostics=[],logs=[];const app=createFixedTunnel({configPath,fetchImpl,spawnImpl:(exe,args)=>{spawned++;assert.ok(args.includes('http://127.0.0.1:17874'));return child;},diagnostic:(event,fields)=>diagnostics.push({event,...fields}),log:text=>logs.push(text),onStop:code=>stopped=code});
 const settle=()=>new Promise(resolve=>setTimeout(resolve,30));let checks=0;const check=(ok,label)=>{assert.ok(ok,label);checks++;console.log('PASS '+label)};
 const instances=[];
 function temporary(request=fetchImpl){
  const proc=new EventEmitter(),ready=[],closed=[];
  proc.stdout=new PassThrough();proc.stderr=new PassThrough();
  proc.kill=()=>{proc.killed=true;proc.emit('exit',0);};
  const tunnel=createFixedTunnel({quick:true,configPath,fetchImpl:request,spawnImpl:(exe,args,options)=>{
   assert.equal(args[args.indexOf('--url')+1],'http://127.0.0.1:17874');
   assert.ok(options.windowsHide);spawned++;return proc;
  },log:text=>logs.push(text),diagnostic:(event,fields)=>diagnostics.push({event,...fields}),
  onReady:url=>ready.push(url),onStop:code=>closed.push(code)});
  instances.push(tunnel);
  return {...tunnel,proc,ready,closed};
 }
 const flush=()=>new Promise(resolve=>setImmediate(resolve));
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
  // Keep the fixed config in place, but fail closed if temporary mode ever reads it.
  mock.method(fs,'readFileSync',(file,...args)=>{assert.notEqual(file,configPath);return read(file,...args)});
  calls=[];
  installed=false;
  await assert.rejects(temporary().start(),/portable_cloudflared_missing/);
  check(spawned===1&&calls.length===0,'Missing cloudflared is reported before starting a temporary connection');
  installed=true;
  const early=temporary(),starting=early.start();await early.stop();await starting;
  check(spawned===1&&!early.ready.length,'Cancelling before the initial status response prevents spawn');
  const origin='https://temporary-abc.trycloudflare.com',quick=temporary();
  await quick.start();
  quick.proc.stderr.write('https://api.trycloudflare.com/tunnel\nhttps://invalid.trycloudflare.com.test\n');
  quick.proc.stderr.write('https://temporary-ab');
  quick.proc.stdout.write('status\n');
  quick.proc.stderr.write('c.trycloudflare.com |\n');
  quick.proc.stderr.write('https://duplicate.trycloudflare.com\n');
  await flush();
  check(publicUrl===origin&&quick.ready.length===1&&quick.ready[0]===origin,'One temporary listener URL is registered across split child output');
  await quick.pulse();
  check(calls.some(c=>c.url.endsWith('/api/public-heartbeat')&&c.body.origin===origin),'Temporary connection renews the local lease');
  await Promise.all([quick.stop(),quick.stop()]);
  check(publicUrl===null&&quick.proc.killed&&quick.closed.length===1&&quick.closed[0]===0,'Repeated stop revokes the temporary URL and kills only its child once');
  const exited=temporary();await exited.start();exited.proc.stdout.write(origin+'\n');await flush();
  exited.proc.emit('exit',1);await exited.stop();
  check(publicUrl===null&&exited.closed[0]===1,'Unexpected process exit closes admission');
  const replaced=temporary();await replaced.start();replaced.proc.stdout.write(origin+'\n');await flush();
  publicUrl='https://someone-else.trycloudflare.com';await replaced.stop();
  check(publicUrl==='https://someone-else.trycloudflare.com','A different active URL survives stale helper shutdown');
  publicUrl=null;
  let release;
  const delayed=temporary((url,options)=>url.endsWith('/api/public')&&JSON.parse(options.body).origin?
   new Promise(resolve=>release=()=>resolve(fetchImpl(url,options))):fetchImpl(url,options));
  await delayed.start();delayed.proc.stdout.write(origin+'\n');await flush();
  const stopping=delayed.stop();
  check(delayed.proc.killed,'Stop terminates the public process without waiting for a pending registration');
  release();await stopping;
  check(!delayed.ready.length&&publicUrl===null,'Late registration is revoked before stop completes');
  const failedStart=temporary((url,options)=>url.endsWith('/api/public')?new Response('',{status:409}):fetchImpl(url,options));
  await failedStart.start();failedStart.proc.stdout.write(origin+'\n');await flush();
  check(!failedStart.ready.length&&failedStart.closed[0]===1&&failedStart.proc.killed,'Rejected registration never reports ready');
  let timeout;
  const timer=setTimeout;
  mock.method(global,'setTimeout',(callback,ms,...args)=>{if(ms===60000){timeout=callback;return;}return timer(callback,ms,...args);});
  const expired=temporary();await expired.start();timeout();await expired.stop();
  expired.proc.stderr.write(origin+'\n');await flush();
  check(expired.proc.killed&&expired.closed[0]===1&&!expired.ready.length&&publicUrl===null,'Timeout kills the child and ignores late output');
  check(calls.every(c=>c.url.startsWith('http://127.0.0.1:17871/')&&!c.headers?.Authorization),'Temporary startup, renewal and cleanup never contact Sites or send its key');
  check(!JSON.stringify([logs,diagnostics]).match(/https?:|trycloudflare|chatgpt\.site|1{64}/),'Neither mode logs URLs or credentials');
 }finally{await app.stop();for(const instance of instances)await instance.stop();mock.restoreAll();}
 console.log(checks+' tunnel helper checks passed.');
})().catch(e=>{console.error(e);process.exitCode=1});
