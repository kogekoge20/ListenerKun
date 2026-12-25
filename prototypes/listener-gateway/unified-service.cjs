// One GUI-owned Node process; creates no child or listener until "prepare" on stdin.
const fs=require('node:fs'),path=require('node:path'),readline=require('node:readline');
const {createGateway}=require('./server.cjs'),{createFixedTunnel}=require('./fixed-tunnel.cjs');
function createUnifiedService({makeGateway=createGateway,makeTunnel=createFixedTunnel,fetchImpl=fetch,readConfig=()=>JSON.parse(fs.readFileSync(path.resolve(__dirname,'../../data/listener-gateway/fixed-public.json'),'utf8')),emit=()=>{}}={}){
 let gateway=null,tunnel=null,busy=false,stopping=false;
 async function health(){try{const response=await fetchImpl('http://127.0.0.1:17871/api/state',{signal:AbortSignal.timeout(2000)});if(!response.ok)throw new Error('existing_service_unknown');const state=await response.json();if(typeof state.enabled!=='boolean'||!state.scene||state.publicAvailable!==true)throw new Error('existing_service_unknown');return state;}catch(e){if(e.message==='existing_service_unknown')throw e;return null;}}
 async function prepare(){
  if(busy||stopping)return;busy=true;
  try{
   let state=await health();
   if(!state){gateway=makeGateway({persistSettings:true,publicPort:17874});try{await gateway.start();}catch(e){gateway=null;throw e;}state=await health();if(!state)throw new Error('server_not_ready');}
   emit({type:'server-ready',message:(gateway?'キャラ用サーバーを起動しました。':'起動済みのキャラ用サーバーに接続しました。')+'管理画面・手元表示を準備します。外部公開の接続はこのあと確認します。'});
   let config;try{config=readConfig();if(!/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.chatgpt\.site$/.test(config.site||''))throw new Error();}catch{emit({type:'ready',publicReady:false,message:'固定URLが未設定です。このPCでの操作やOBS表示は確認できます。外部からの参加には「接続設定」が必要です。'});return;}
   if(state.publicUrl){
    const remote=await(await fetchImpl(config.site+'/api/session',{signal:AbortSignal.timeout(5000)})).json();
    if(remote.csrf&&remote.epoch===state.epoch){emit({type:'ready',publicReady:true,message:'起動済みの固定URLに接続しました。参加ON/OFFは下の管理画面で操作できます。'});return;}
    throw new Error('old_public_process');
   }
   if(!tunnel){
    emit({type:'status',message:'管理画面・手元表示は利用できます。固定URLへの接続を準備中です（数秒〜約1分）。完了してから参加受付をONにしてください。'});
    await new Promise((resolve,reject)=>{
     const instance=makeTunnel({onReady:()=>resolve(),onStop:code=>{if(tunnel===instance)tunnel=null;if(code&&!stopping)emit({type:'status',message:'公開接続が停止しました。もう一度「まとめて準備」を押してください。'});reject(new Error('public_start_failed'));},log:message=>emit({type:'status',message})});
     tunnel=instance;instance.start().catch(reject);
    });
   }
   if(!stopping)emit({type:'ready',publicReady:true,message:'準備できました。下の管理画面で「参加をONにする」を押してください。'});
  }catch(e){if(tunnel){const failed=tunnel;tunnel=null;await failed.stop(1).catch(()=>{});}emit({type:'error',message:e.message==='old_public_process'?'以前の公開用cmdが起動中です。それを閉じてから、もう一度「まとめて準備」を押してください。':'準備を完了できませんでした。Node.js・ポートの使用状況・ネット接続を確認してください。'});}
  finally{busy=false;}
 }
 async function stop(){if(stopping)return;stopping=true;try{await tunnel?.stop();}finally{tunnel=null;await gateway?.close();gateway=null;emit({type:'stopped',message:'この窓から起動した接続とサーバーを終了しました。'});}}
 async function pauseReception(){if(!await health())return;const admin='http://127.0.0.1:17871';const session=await(await fetchImpl(admin+'/api/session',{signal:AbortSignal.timeout(2000)})).json();if(!/^[a-f0-9]{64}$/.test(session.csrf||''))throw new Error('admin_unavailable');const response=await fetchImpl(admin+'/api/config',{method:'POST',headers:{Origin:admin,'Content-Type':'application/json','X-CSRF-Token':session.csrf},body:JSON.stringify({enabled:false,effects:session.effects===true}),signal:AbortSignal.timeout(3000)});if(!response.ok)throw new Error('pause_failed');}
 return{prepare,stop,pauseReception};
}
module.exports={createUnifiedService};
if(require.main===module){
 const service=createUnifiedService({emit:event=>process.stdout.write(JSON.stringify(event)+'\n')});
 const input=readline.createInterface({input:process.stdin,crlfDelay:Infinity});let ending=false;
 async function end(pause=false){if(ending)return;ending=true;const limit=setTimeout(()=>process.exit(2),12000);let code=0;try{if(pause)try{await service.pauseReception();}catch{code=1;}await service.stop();}finally{clearTimeout(limit);process.exitCode=code;input.close();process.stdin.destroy();}}
 input.on('line',line=>{if(line.length>256)return;try{const data=JSON.parse(line);if(data.op==='prepare')service.prepare();else if(data.op==='stop')end();else if(data.op==='stop_all')end(true);}catch{}});
 input.on('close',()=>end());for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>end());
}
