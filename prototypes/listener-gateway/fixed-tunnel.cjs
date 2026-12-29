// Both modes expose only the dedicated listener ingress via one owned Quick Tunnel.
// Fixed mode additionally registers that tunnel with a ChatGPT Site.
const {spawn}=require('node:child_process'),path=require('node:path'),fs=require('node:fs'),{randomUUID}=require('node:crypto');
const {createConnectionLog}=require('./connection-log.cjs');
const directory=path.resolve(__dirname,'../../data/listener-gateway');
const admin='http://127.0.0.1:17871',exe=path.join(directory,'tools/cloudflared.exe');
function createFixedTunnel({quick=false,fetchImpl=fetch,spawnImpl=spawn,configPath=path.join(directory,'fixed-public.json'),log=console.log,onStop=()=>{},onReady=()=>{},diagnostic=createConnectionLog(directory),now=()=>performance.now()}={}){
 let child,origin=null,stopping=false,started=false,shutdown,registration,heartbeat,deadline,config,claimed=false;
 let busy=false,failures=0,lastSuccess=0,expectedPulse=0;
 const lease=randomUUID();
 function error(code,status){return Object.assign(new Error(code),{status,code});}
 async function local(route,body){
  const closing=body.origin===null;
  const response=await fetchImpl(admin+'/api/session',{redirect:'error',signal:AbortSignal.timeout(closing?2000:5000)});
  if(!response.ok)throw error('local_session',response.status);
  const session=await response.json();
  if(!session.publicAvailable)throw error('public_ingress_unavailable',409);
  if(closing){
   if(session.publicUrl!==origin)return;
  }else{
   if(stopping)return;
   if(route==='/api/public'&&session.publicUrl)throw error('already_published',409);
  }
  const result=await fetchImpl(admin+route,{method:'POST',headers:{Origin:admin,'Content-Type':'application/json','X-CSRF-Token':session.csrf},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(closing?2000:5000)});
  if(!result.ok)throw error('local_public',result.status);
  return result.json();
 }
 async function remote(action,data){
  const response=await fetchImpl(config.site+'/bridge/'+action,{method:'POST',headers:{Authorization:'Bearer '+config.key,'Content-Type':'application/json'},body:JSON.stringify({lease,...data}),redirect:'error',signal:AbortSignal.timeout(5000)});
  if(!response.ok)throw error('fixed_site',response.status);
  return response.json();
 }
 function schedule(ms){clearTimeout(heartbeat);expectedPulse=now()+ms;heartbeat=setTimeout(pulse,ms);}
 function stop(code=0,reason='user-stop'){
  if(stopping)return shutdown;
  stopping=true;
  diagnostic('tunnel-stopped',{reason,exit_code:code});
  clearTimeout(deadline);clearTimeout(heartbeat);
  // Terminate the public path immediately, even if a registration is still in flight.
  if(child&&!child.killed&&child.exitCode==null)child.kill();
  shutdown=(async()=>{
   // A late claim must not recreate the registration after we release it.
   try{await registration;}catch{}
   await Promise.allSettled([
    origin&&local('/api/public',{origin:null}),
    claimed&&remote('close',{})
   ]);
   onStop(code);
   return code;
  })();
  return shutdown;
 }
 async function pulse(){
  if(stopping||busy||!origin)return;clearTimeout(heartbeat);busy=true;const startedAt=now();let next=20000;
  if(expectedPulse&&startedAt-expectedPulse>1000)diagnostic('heartbeat-late',{delay_ms:Math.round(startedAt-expectedPulse)});
  try{
   await local('/api/public-heartbeat',{origin});if(stopping)return;
   if(!quick)await remote('pulse',{});if(stopping)return;
   if(failures){log('公開接続が復帰しました。参加受付を維持しています。');diagnostic('heartbeat-recovered',{failures});}
   failures=0;lastSuccess=now();
  }
  catch(e){
   if(stopping)return;
   failures++;const elapsed=Math.max(0,now()-lastSuccess);diagnostic('heartbeat-failed',{failures,http_status:e.status||0,error:e.code||e.name,gap_ms:Math.round(elapsed),elapsed_ms:Math.round(now()-startedAt)});
   if([400,401,403,409].includes(e.status)||failures>=3||elapsed>=45000){log('公開接続を継続できないため受付を停止します。接続ログに理由を保存しました。「まとめて準備」で再接続してください。');await stop(1,'heartbeat-failed');}
   else{next=5000;log('公開接続の一時的な応答待ちです。5秒後に再確認します（'+failures+'/3）。');}
  }finally{busy=false;if(!stopping)schedule(next);}
 }
 async function register(){
  await local('/api/public',{origin});if(stopping)return;
  if(!quick){
   claimed=true;
   await remote('claim',{origin});if(stopping)return;
  }
  clearTimeout(deadline);lastSuccess=now();schedule(20000);diagnostic('tunnel-ready');
  log('公開接続の準備ができました。管理画面で参加受付をONにすると参加できます。');
  onReady(quick?origin:config.site);
 }
 function readOutput(){
  // Keep stdout/stderr chunk boundaries independent. Never copy raw child logs or URLs to the log.
  let carry='';
  return chunk=>{
   if(stopping||origin)return;
   carry=(carry+chunk.toString()).slice(-8192);
   const match=carry.match(/https:\/\/(?!api\.)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)\.trycloudflare\.com(?=[\s/|]|$)/);
   if(!match)return;
   origin=match[0];
   registration=register();
   registration.catch(()=>{
    if(stopping)return;
    log(quick?'一時URLを登録できませんでした。':'固定ページへ接続できませんでした。');
    stop(1,'registration-failed');
   });
  };
 }
 async function start(){
  if(started||stopping)throw new Error('tunnel_not_idle');
  started=true;
  if(!quick){
   const value=JSON.parse(fs.readFileSync(configPath,'utf8'));
   if(!/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.chatgpt\.site$/.test(value.site||'')||!/^[a-f0-9]{64}$/.test(value.key||''))throw new Error('invalid_fixed_config');
   config=value;
  }
  if(!fs.existsSync(exe))throw new Error('portable_cloudflared_missing');
  const session=await(await fetchImpl(admin+'/api/state',{redirect:'error',signal:AbortSignal.timeout(5000)})).json();
  if(stopping)return;
  if(!session.publicAvailable||session.publicUrl)throw new Error('start_server_and_stop_old_tunnel_first');
  const empty=path.join(directory,'fixed-tunnel-empty.yml');fs.writeFileSync(empty,'# Dedicated listener relay\n');
  child=spawnImpl(exe,['tunnel','--config',empty,'--no-autoupdate','--url','http://127.0.0.1:17874','--protocol','http2'],{windowsHide:true,stdio:['ignore','pipe','pipe']});
  deadline=setTimeout(()=>{log('公開接続の開始が時間切れになりました。');stop(1,'startup-timeout')},60000);
  child.stdout.on('data',readOutput());child.stderr.on('data',readOutput());
  child.on('error',()=>{if(!stopping){log('公開接続を開始できませんでした。');stop(1,'child-error');}});
  child.on('exit',()=>{if(!stopping){log('公開接続が終了しました。');stop(1,'child-exit');}});
 }
 return{start,stop,pulse};
}
module.exports={createFixedTunnel};
if(require.main===module){const app=createFixedTunnel({onStop:code=>{process.exitCode=code;}});app.start().catch(()=>{console.error('固定ページへ接続できません。キャラ用サーバーと設定ファイルを確認してください。');app.stop(1);});for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>app.stop());}
