// A fixed public Site relays only the listener API to one owned Quick Tunnel.
// Admin, OBS and desktop renderer ports are never published.
const {spawn}=require('node:child_process'),path=require('node:path'),fs=require('node:fs'),{randomUUID}=require('node:crypto');
const {createConnectionLog}=require('./connection-log.cjs');
function createFixedTunnel({fetchImpl=fetch,spawnImpl=spawn,configPath=path.resolve(__dirname,'../../data/listener-gateway/fixed-public.json'),log=console.log,onStop=()=>{},onReady=()=>{},diagnostic=createConnectionLog(path.resolve(__dirname,'../../data/listener-gateway')),now=()=>performance.now()}={}){
 const admin='http://127.0.0.1:17871',exe=path.resolve(__dirname,'../../data/listener-gateway/tools/cloudflared.exe');
 let child,origin=null,stopping=false,claiming=false,carry='',heartbeat,deadline,config,lease=randomUUID(),busy=false,failures=0,lastSuccess=0,expectedPulse=0;
 function error(code,status){return Object.assign(new Error(code),{status,code});}
 async function local(route,body){const response=await fetchImpl(admin+'/api/session',{signal:AbortSignal.timeout(5000)});if(!response.ok)throw error('local_session',response.status);const session=await response.json();if(!session.publicAvailable)throw error('public_ingress_unavailable',409);const result=await fetchImpl(admin+route,{method:'POST',headers:{Origin:admin,'Content-Type':'application/json','X-CSRF-Token':session.csrf},body:JSON.stringify(body),signal:AbortSignal.timeout(5000)});if(!result.ok)throw error('local_public',result.status);return result.json();}
 async function remote(action,data){const response=await fetchImpl(config.site+'/bridge/'+action,{method:'POST',headers:{Authorization:'Bearer '+config.key,'Content-Type':'application/json'},body:JSON.stringify({lease,...data}),redirect:'error',signal:AbortSignal.timeout(5000)});if(!response.ok)throw error('fixed_site',response.status);return response.json();}
 function schedule(ms){clearTimeout(heartbeat);expectedPulse=now()+ms;heartbeat=setTimeout(pulse,ms);}
 async function stop(code=0,reason='user-stop'){if(stopping)return;stopping=true;diagnostic('tunnel-stopped',{reason,exit_code:code});clearTimeout(deadline);clearTimeout(heartbeat);try{if(config)await remote('close',{})}catch{}try{if(origin){const state=await(await fetchImpl(admin+'/api/state',{signal:AbortSignal.timeout(3000)})).json();if(state.publicUrl===origin)await local('/api/public',{origin:null});}}catch{}if(child&&!child.killed)child.kill();onStop(code);return code;}
 async function pulse(){
  if(stopping||busy)return;clearTimeout(heartbeat);busy=true;const started=now();let next=20000;
  if(expectedPulse&&started-expectedPulse>1000)diagnostic('heartbeat-late',{delay_ms:Math.round(started-expectedPulse)});
  try{await local('/api/public-heartbeat',{origin});if(stopping)return;await remote('pulse',{});if(stopping)return;if(failures){log('固定ページとの接続が復帰しました。参加受付を維持しています。');diagnostic('heartbeat-recovered',{failures});}failures=0;lastSuccess=now();}
  catch(e){
   failures++;const elapsed=Math.max(0,now()-lastSuccess);diagnostic('heartbeat-failed',{failures,http_status:e.status||0,error:e.code||e.name,gap_ms:Math.round(elapsed),elapsed_ms:Math.round(now()-started)});
   if([400,401,403,409].includes(e.status)||failures>=3||elapsed>=45000){log('公開接続を継続できないため受付を停止します。接続ログに理由を保存しました。「まとめて準備」で再接続してください。');await stop(1,'heartbeat-failed');}
   else{next=5000;log('公開接続の一時的な応答待ちです。5秒後に再確認します（'+failures+'/3）。');}
  }finally{busy=false;if(!stopping)schedule(next);}
 }
 async function start(){
  config=JSON.parse(fs.readFileSync(configPath,'utf8'));
  if(!/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.chatgpt\.site$/.test(config.site||'')||!/^[a-f0-9]{64}$/.test(config.key||''))throw new Error('invalid_fixed_config');
  if(!fs.existsSync(exe))throw new Error('portable_cloudflared_missing');
  const session=await(await fetchImpl(admin+'/api/state',{signal:AbortSignal.timeout(5000)})).json();if(!session.publicAvailable||session.publicUrl)throw new Error('start_server_and_stop_old_tunnel_first');
  const empty=path.resolve(__dirname,'../../data/listener-gateway/fixed-tunnel-empty.yml');fs.writeFileSync(empty,'# Dedicated fixed-page listener relay\n');
  child=spawnImpl(exe,['tunnel','--config',empty,'--no-autoupdate','--url','http://127.0.0.1:17874','--protocol','http2'],{windowsHide:true,stdio:['ignore','pipe','pipe']});
  deadline=setTimeout(()=>{log('公開接続の開始が時間切れになりました。');stop(1)},60000);
  const output=chunk=>{carry=(carry+chunk.toString()).slice(-8192);const match=carry.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);if(match&&!origin&&!claiming){claiming=true;origin=match[0];(async()=>{await local('/api/public',{origin});await remote('claim',{origin});if(stopping){await remote('close',{});return;}clearTimeout(deadline);lastSuccess=now();schedule(20000);diagnostic('tunnel-ready');log('リスナー君の固定URL: '+config.site+'/');log('管理ページで参加受付をONにすると参加できます。接続中は継続します。終了はCtrl+C。');onReady(config.site);})().catch(()=>{log('固定ページへ接続できませんでした。公開参加を終了します。');stop(1);});}};
  child.stdout.on('data',output);child.stderr.on('data',output);child.on('error',()=>{log('公開接続を開始できませんでした。');stop(1)});child.on('exit',()=>{if(!stopping){log('公開接続が終了しました。');stop(1)}});
 }
 return{start,stop,pulse};
}
module.exports={createFixedTunnel};
if(require.main===module){const app=createFixedTunnel({onStop:code=>{process.exitCode=code;}});app.start().catch(()=>{console.error('固定ページへ接続できません。キャラ用サーバーと設定ファイルを確認してください。');app.stop(1);});for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>app.stop());}
