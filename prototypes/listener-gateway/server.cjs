// Only the optional dedicated public listener port may be tunneled. Admin/render stay local.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {createConnectionLog}=require('./connection-log.cjs');
const {createModel,fail}=require('./model.cjs');
const {createSettingsStore}=require('./settings.cjs');
const {createStampRoom}=require('./stamps.cjs');
const assets=path.resolve(__dirname,'../listener-character');
const illustratedVariantFiles=Object.fromEntries(['cat-black','cat-calico','dog-shiba-brown','dog-shiba-white','hamster-white','penguin-rockhopper','penguin-chick'].map(key=>['/assets/illustrated-'+key+'-v1.png',[path.join(assets,'assets/illustrated-'+key+'-v1.png'),'image/png']]));
function secretAt(directory){fs.mkdirSync(directory,{recursive:true});const file=path.join(directory,'browser-cookie.key');try{fs.writeFileSync(file,crypto.randomBytes(32),{flag:'wx',mode:0o600})}catch(e){if(e.code!=='EEXIST')throw e}const key=fs.readFileSync(file);if(key.length!==32)throw new Error('Invalid local cookie key');return key}
function createGateway(options={}){
 const publicNow=options.publicNow||Date.now;
 const secret=options.secret||secretAt(options.dataDirectory||path.resolve(__dirname,'../../data/listener-gateway'));
 const model=createModel(options),adminToken=crypto.randomBytes(32).toString('hex');let admin,panel,renderer,publicPanel,ticker;const viewers=new Set();
 let obsSeen=-Infinity;let lastRevision=-1,lastHeartbeat=0,publicOrigin=null,publicUntil=0,publicHeartbeat=0;
 const store=options.persistSettings?createSettingsStore(options.dataDirectory||path.resolve(__dirname,'../../data/listener-gateway')):null;
 const stamps=createStampRoom({directory:options.persistSettings?path.join(options.dataDirectory||path.resolve(__dirname,'../../data/listener-gateway'),'stamps'):null,now:options.now||Date.now});
 let stampEpoch=model.publicState().epoch;
 function syncStamps(){const epoch=model.publicState().epoch;if(epoch!==stampEpoch){stamps.clear();stampEpoch=epoch;}}
 function publicState(id){syncStamps();return {...model.publicState(id),stamps:stamps.public()};}
 function renderSnapshot(){syncStamps();return {...model.renderSnapshot(),stamps:stamps.snapshot()};}
 let settingsWarning=null;
 if(store)try{model.config({enabled:false,effects:store.loadEffects()});}catch{settingsWarning='絵文字ぽんの設定を読み込めませんでした。';}
 let fixedPublicUrl=null;
 const mode=options.connectionMode||'auto';
 if(mode==='fixed'||mode==='auto')try{const value=options.fixedPublicUrl||(options.persistSettings?JSON.parse(fs.readFileSync(path.join(options.dataDirectory||path.resolve(__dirname,'../../data/listener-gateway'),'fixed-public.json'),'utf8')).site:null);if(/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.chatgpt\.site$/.test(value||''))fixedPublicUrl=value;}catch{}
 if(store)try{const saved=store.load();if(saved)model.sceneConfig(saved);}catch{settingsWarning='保存済み表示設定を読み込めませんでした。初期値で起動しています。';}
 const renderOrigin=()=>renderer?.listening?'http://127.0.0.1:'+renderer.address().port:null;
 const diagnostic=options.diagnostic||(options.persistSettings?createConnectionLog(options.dataDirectory||path.resolve(__dirname,'../../data/listener-gateway')):()=>{});
 let publicStopReason=null;
 function activePublic(){if(publicOrigin&&(publicNow()>=publicUntil||publicNow()-publicHeartbeat>90000)){publicStopReason=publicNow()>=publicUntil?'publication-deadline':'heartbeat-expired';diagnostic('public-expired',{reason:publicStopReason,gap_ms:publicNow()-publicHeartbeat});publicOrigin=null;publicUntil=0;model.config({enabled:false,effects:model.publicState().effects});}return publicOrigin;}
 const adminState=()=>{const publicUrl=activePublic();return {...model.adminState(),stamps:stamps.admin(),renderOrigin:renderOrigin(),settingsPersistent:!!store,settingsWarning,connectionMode:mode,fixedPublicUrl,publicUrl,publicUntil,publicStopReason,publicAvailable:!!publicPanel?.listening};};
 function broadcast(force=false){model.tick();if(!viewers.size)return;const revision=model.renderRevision();if(!force&&revision===lastRevision&&Date.now()-lastHeartbeat<1000)return;const snapshot=renderSnapshot();lastRevision=revision;lastHeartbeat=Date.now();const payload='data: '+JSON.stringify(snapshot)+'\n\n';for(const res of viewers){if(res.destroyed||res.writableEnded){viewers.delete(res);continue}try{if(res.writableLength>65536||!res.write(payload)){viewers.delete(res);res.destroy();}}catch{viewers.delete(res);res.destroy();}}}
 const mac=value=>crypto.createHmac('sha256',secret).update(value).digest('hex');
 function equal(a,b){return typeof a==='string'&&typeof b==='string'&&/^[a-f0-9]{64}$/.test(a)&&a.length===b.length&&crypto.timingSafeEqual(Buffer.from(a),Buffer.from(b))}
 function browser(req,isPublic=false){const name=isPublic?'__Host-rcg_listener_v1':'rcg_listener_v1';const raw=String(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(name+'='))?.slice(name.length+1);if(!raw)return null;const [id,signature]=raw.split('.');return /^[a-f0-9]{32}$/.test(id||'')&&equal(signature,mac((isPublic?'public-cookie:':'cookie:')+id))?(isPublic?'public:':'')+id:null}
 function json(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data))}
 async function body(req,max=2048){
  if(req.headers['content-type']!=='application/json')fail(415,'json_required');let size=0;const chunks=[];
  for await(const chunk of req){size+=chunk.length;if(size>max)fail(413,'body_too_large');chunks.push(chunk)}
  try{return JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{fail(400,'bad_json')}
 }
 function server(role){
  const isPublic=role==='public',isPanel=role==='panel'||isPublic;
  let windowStart=Date.now(),requests=0,sessionWindow=Date.now(),sessions=0;
  const result=http.createServer({maxHeaderSize:8192},async(req,res)=>{
   res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');
   res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; media-src 'self' blob:; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
   try{
    if(Date.now()-windowStart>=1000){windowStart=Date.now();requests=0;}if(++requests>200)fail(429,'slow_down');
    const origin=isPublic?activePublic():'http://127.0.0.1:'+result.address().port;
    if(!origin)fail(503,'public_closed');
    if(req.headers.host!==new URL(origin).host)fail(421,'invalid_host');
    if(isPublic&&req.headers['x-forwarded-proto']!=='https')fail(403,'https_required');
    if(req.headers.origin&&req.headers.origin!==origin)fail(403,'invalid_origin');
    const url=new URL(req.url,origin);if(url.search)fail(400,'query_not_supported');
    if(role==='admin')res.setHeader('Content-Security-Policy',res.getHeader('Content-Security-Policy')+'; frame-src '+(renderOrigin()||"'none'"));
    const mediaMatch=/^\/api\/(stamp-media|stamp-review-media)\/([a-f0-9-]{36}|builtin-clap|builtin-pop)\/(image|sound)$/.exec(url.pathname);
    if(req.method==='GET'&&mediaMatch){if(mediaMatch[1]==='stamp-review-media'&&role!=='admin')fail(404,'not_found');const item=stamps.getMedia(mediaMatch[2],mediaMatch[3],mediaMatch[1]==='stamp-review-media');if(!item)fail(404,'not_found');res.writeHead(200,{'Content-Type':item.type,'Content-Length':item.bytes.length});res.end(item.bytes);return;}
    if(role==='renderer'){
     res.removeHeader('X-Frame-Options');res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; media-src 'self'; base-uri 'none'; frame-ancestors http://127.0.0.1:"+admin.address().port);
     if(req.method!=='GET')fail(405,'method_not_allowed');
     if(url.pathname==='/events'){
      if(viewers.size>=4)fail(429,'viewer_limit');res.writeHead(200,{'Content-Type':'text/event-stream','Connection':'keep-alive','X-Accel-Buffering':'no'});res.write('data: '+JSON.stringify(renderSnapshot())+'\n\n');viewers.add(res);req.once('close',()=>viewers.delete(res));return;
     }
     if(url.pathname==='/obs-pulse' && req.headers['x-obs-view']==='listener'){
      obsSeen=performance.now();res.writeHead(204);res.end();return;
     }
     if(url.pathname==='/state'){
      res.setHeader('X-Obs-View',performance.now()-obsSeen<13000?'connected':'waiting');
      return json(res,200,renderSnapshot());
     }
     const renderFiles={'/stamp-ui.css':['stamp-ui.css','text/css'],'/stamp-art.js':['stamp-art.js','text/javascript'],'/stamp-display.js':['stamp-display.js','text/javascript'],'/stamp-display.css':['stamp-display.css','text/css'],...illustratedVariantFiles,'/assets/capybara-awake-v1.png':[path.join(assets,'assets/capybara-awake-v1.png'),'image/png'],'/assets/illustrated-animals-side-step2-v1.png':[path.join(assets,'assets/illustrated-animals-side-step2-v1.png'),'image/png'],'/assets/illustrated-animals-front-v2.png':[path.join(assets,'assets/illustrated-animals-front-v2.png'),'image/png'],'/assets/illustrated-animals-side-v1.png':[path.join(assets,'assets/illustrated-animals-side-v1.png'),'image/png'],'/assets/illustrated-animals-sleep-v1.png':[path.join(assets,'assets/illustrated-animals-sleep-v1.png'),'image/png'],'/illustrated-animals.js':[path.join(assets,'illustrated-animals.js'),'text/javascript'],'/assets/illustrated-animals-v1.png':[path.join(assets,'assets/illustrated-animals-v1.png'),'image/png'],'/appearance.js':[path.join(assets,'appearance.js'),'text/javascript'],'/':['overlay.html','text/html'],'/preview':['overlay.html','text/html'],'/overlay.js':['overlay.js','text/javascript'],'/overlay.css':['overlay.css','text/css'],'/rig.js':['rig.js','text/javascript'],'/animals.js':[path.join(assets,'animals.js'),'text/javascript']};
     const item=renderFiles[url.pathname];if(!item)fail(404,'not_found');res.writeHead(200,{'Content-Type':item[1]+'; charset=utf-8'});fs.createReadStream(path.isAbsolute(item[0])?item[0]:path.join(__dirname,item[0])).on('error',()=>res.destroy()).pipe(res);return;
    }
    if(req.method==='GET'&&url.pathname==='/api/session'){
     if(role==='admin')return json(res,200,{csrf:adminToken,...adminState()});
     let id=browser(req,isPublic);if(!id){if(isPublic){if(Date.now()-sessionWindow>=60000){sessionWindow=Date.now();sessions=0;}if(++sessions>120)fail(429,'slow_down');}const raw=crypto.randomBytes(16).toString('hex');id=(isPublic?'public:':'')+raw;res.setHeader('Set-Cookie',`${isPublic?'__Host-rcg_listener_v1':'rcg_listener_v1'}=${raw}.${mac((isPublic?'public-cookie:':'cookie:')+raw)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=2592000${isPublic?'; Secure':''}`)}
     return json(res,200,{csrf:mac('csrf:'+id),...publicState(id)});
    }
    if(req.method==='GET'&&url.pathname==='/api/state')return json(res,200,role==='admin'?adminState():publicState(browser(req,isPublic)));
    if(req.method==='POST'){
     if(req.headers.origin!==origin)fail(403,'origin_required');
     const id=isPanel?browser(req,isPublic):null;
     if(!equal(req.headers['x-csrf-token'],role==='admin'?adminToken:id?mac('csrf:'+id):null))fail(403,'invalid_csrf');
     const data=await body(req,url.pathname==='/api/stamp-submit'?2200000:2048);
     if(role==='admin'&&url.pathname==='/api/public-heartbeat'){if(!data||Object.keys(data).length!==1||!activePublic()||data.origin!==publicOrigin)fail(409,'public_closed');publicHeartbeat=publicNow();publicUntil=publicNow()+4*3600000;return json(res,200,{status:'accepted'});}
     if(role==='admin'&&url.pathname==='/api/public'){
      if(!publicPanel?.listening||!data||Object.keys(data).length!==1||!Object.hasOwn(data,'origin'))fail(400,'invalid_public_config');
      if(data.origin!==null&&(typeof data.origin!=='string'||!/^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.trycloudflare\.com$/.test(data.origin)))fail(400,'invalid_public_origin');
      if(publicOrigin!==data.origin)model.config({enabled:false,effects:model.publicState().effects});publicStopReason=data.origin?null:'closed-by-helper-or-admin';diagnostic('publication-changed',{opened:!!data.origin});publicOrigin=data.origin;publicUntil=publicOrigin?publicNow()+4*3600000:0;publicHeartbeat=publicNow();broadcast(true);return json(res,200,adminState());
     }
     if(role==='admin'&&url.pathname==='/api/config'){model.config(data,value=>{try{store?.saveEffects(value);}catch{fail(500,'settings_save_failed');}});diagnostic('reception-config',{enabled:data.enabled});broadcast(true);return json(res,200,adminState());}
     if(role==='admin'&&url.pathname==='/api/scene'){const previous=model.adminState().scene;model.sceneConfig(data);try{if(store)store.save(model.adminState().scene);}catch{model.sceneConfig(previous);fail(500,'settings_save_failed');}settingsWarning=null;broadcast(true);return json(res,200,adminState());}
     if(role==='admin'&&url.pathname==='/api/test'){model.testConfig(data);broadcast(true);return json(res,200,adminState());}
     if(role==='admin'&&url.pathname==='/api/stamp-settings'){stamps.configure(data);broadcast(true);return json(res,200,adminState());}
     if(role==='admin'&&url.pathname==='/api/stamp-review'){stamps.review(data);broadcast(true);return json(res,200,adminState());}
     if(role==='admin'&&url.pathname==='/api/stamp-admin-send'){
      const state=model.publicState();if(!state.enabled)fail(409,'participation_off');if(state.test)fail(409,'test_in_progress');if(data.epoch!==state.epoch)fail(409,'stale_epoch');
      const accepted=stamps.send('local-admin',data);broadcast(true);return json(res,202,accepted);
     }
     if(isPanel&&['/api/stamp','/api/stamp-submit'].includes(url.pathname)){
      const state=publicState(id);if(!state.enabled)fail(409,'participation_off');if(state.test)fail(409,'test_in_progress');if(!state.joined)fail(409,'not_joined');
      if(url.pathname==='/api/stamp'&&data.epoch!==state.epoch)fail(409,'stale_epoch');
      const accepted=url.pathname==='/api/stamp'?stamps.send(mac('stamp:'+id),data):stamps.submit(mac('stamp:'+id),data);broadcast(true);return json(res,202,accepted);
     }
     if(isPanel&&url.pathname==='/api/join'){const joined=model.join(id,data);broadcast(true);return json(res,200,{...joined,stamps:stamps.public()});}
     if(isPanel&&url.pathname==='/api/command'){const accepted=model.command(id,data);broadcast(true);return json(res,202,accepted);}
     fail(404,'not_found');
    }
    if(req.method!=='GET')fail(405,'method_not_allowed');
    const files={'/stamp-art.js':['stamp-art.js','text/javascript'],'/stamp-panel.js':['stamp-panel.js','text/javascript'],'/stamp-ui.css':['stamp-ui.css','text/css'],...illustratedVariantFiles,'/illustrated-animals.js':[path.join(assets,'illustrated-animals.js'),'text/javascript'],'/assets/illustrated-animals-front-v2.png':[path.join(assets,'assets/illustrated-animals-front-v2.png'),'image/png'],'/assets/capybara-awake-v1.png':[path.join(assets,'assets/capybara-awake-v1.png'),'image/png'],'/appearance.js':[path.join(assets,'appearance.js'),'text/javascript'],'/':[(isPanel?'panel':role)+'.html','text/html'], '/gateway.js':['gateway.js','text/javascript'], '/panel.css':['panel.css','text/css'], '/style.css':[path.join(assets,'style.css'),'text/css'], '/animals.js':[path.join(assets,'animals.js'),'text/javascript'], '/emoji-utils.js':[path.join(assets,'emoji-utils.js'),'text/javascript'], '/preferences.js':[path.join(assets,'preferences.js'),'text/javascript']};
    if(role==='admin'){
     files['/appearance-preview']=[path.join(assets,'index.html'),'text/html'];
     for(const name of ['characters.js','listener-ui.js'])files['/'+name]=[path.join(assets,name),'text/javascript'];
    }
    const item=files[url.pathname];if(!item)fail(404,'not_found');res.writeHead(200,{'Content-Type':item[1]+'; charset=utf-8'});fs.createReadStream(path.isAbsolute(item[0])?item[0]:path.join(__dirname,item[0])).on('error',()=>res.destroy()).pipe(res);
   }catch(e){if(!res.headersSent)json(res,e.status||500,{error:e.code||'internal_error'});else res.end()}
  });result.requestTimeout=15000;result.headersTimeout=5000;result.keepAliveTimeout=1000;result.maxHeadersCount=30;result.maxConnections=32;return result;
 }
 async function listen(instance,port){await new Promise((resolve,reject)=>{instance.once('error',reject);instance.listen(port,'127.0.0.1',resolve)})}
 async function close(instance){if(instance?.listening)await new Promise(resolve=>{instance.close(resolve);instance.closeAllConnections()})}
 return{model,stamps,async start(){admin=server('admin');panel=server('panel');renderer=server('renderer');if(options.publicPort!==undefined)publicPanel=server('public');try{await listen(admin,options.adminPort??17871);await listen(panel,options.panelPort??17872);await listen(renderer,options.renderPort??17873);if(publicPanel)await listen(publicPanel,options.publicPort)}catch(e){await close(admin);await close(panel);await close(renderer);await close(publicPanel);throw e}ticker=setInterval(()=>{activePublic();broadcast()},100);ticker.unref();return{admin:'http://127.0.0.1:'+admin.address().port+'/',panel:'http://127.0.0.1:'+panel.address().port+'/',renderer:renderOrigin()+'/',preview:renderOrigin()+'/preview',publicIngress:publicPanel?'http://127.0.0.1:'+publicPanel.address().port+'/':null}},async close(){clearInterval(ticker);publicOrigin=null;model.config({enabled:false,effects:model.publicState().effects});broadcast(true);for(const res of viewers)res.end();viewers.clear();await close(admin);await close(panel);await close(renderer);await close(publicPanel)}};
}
module.exports={createGateway};
if(require.main===module){const app=createGateway({persistSettings:true,publicPort:17874});app.start().then(urls=>{console.log('Local reception prototype (OFF):');console.log('Admin '+urls.admin);console.log('Panel '+urls.panel);console.log('OBS '+urls.renderer);console.log('Stop: Ctrl+C. Broadcaster scene settings are saved; participation starts OFF.');}).catch(e=>{console.error('Start failed: '+e.code);process.exitCode=1});for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>app.close().then(()=>process.exit()));}
