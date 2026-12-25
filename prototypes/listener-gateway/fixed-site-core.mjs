const upstreamPattern=/^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.trycloudflare\.com$/;
const leasePattern=/^[a-f0-9-]{36}$/;
const json=(data,status=200,extra={})=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',...extra}});
const closed=now=>({enabled:false,effects:false,epoch:'closed',server_time:now,count:0,limit:20,joined:false,test:null});
function authorized(header,token){if(!/^[a-f0-9]{64}$/.test(token||''))return false;const expected='Bearer '+token;const actual=header||'';if(actual.length!==expected.length)return false;let diff=0;for(let i=0;i<expected.length;i++)diff|=actual.charCodeAt(i)^expected.charCodeAt(i);return diff===0;}
async function readJson(request,max){if(request.headers.get('content-type')!=='application/json')throw new Error('invalid_content');const reader=request.body?.getReader();if(!reader)throw new Error('invalid_body');let size=0;const chunks=[];try{for(;;){const{value,done}=await reader.read();if(done)break;size+=value.length;if(size>max)throw new Error('body_too_large');chunks.push(value);}const bytes=new Uint8Array(size);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.length;}return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}finally{await reader.cancel().catch(()=>{});}}
async function boundedResponse(response,max){const reader=response.body?.getReader();if(!reader)return new Uint8Array();const chunks=[];let size=0;try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>max)throw new Error('upstream_too_large');chunks.push(value);}const bytes=new Uint8Array(size);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.length;}return bytes;}finally{await reader.cancel().catch(()=>{});}}
export function createListenerBridge({db,token,now=Date.now,fetchUpstream=fetch}){
 return async function handle(request){
  const url=new URL(request.url),owner=url.pathname.startsWith('/bridge/'),time=now();
  if(url.search)return json({error:'query_not_supported'},400);
  try{
   if(owner){
    if(request.method!=='POST')return json({error:'method_not_allowed'},405);
    if(!authorized(request.headers.get('authorization'),token))return json({error:'unauthorized'},401);
    const data=await readJson(request,1024),claim=url.pathname==='/bridge/claim',pulse=url.pathname==='/bridge/pulse',close=url.pathname==='/bridge/close';
    if(!claim&&!pulse&&!close)return json({error:'not_found'},404);
    if(!data||Array.isArray(data)||!leasePattern.test(data.lease||'')||Object.keys(data).some(k=>!['lease',...(claim?['origin']:[])].includes(k)))return json({error:'invalid_config'},400);
    if(claim){
     if(!upstreamPattern.test(data.origin||''))return json({error:'invalid_origin'},400);
     const previous=await db.prepare("SELECT * FROM listener_bridge WHERE slot='room'").first();
     if(previous&&previous.lease_until>time&&previous.lease===data.lease){if(previous.origin!==data.origin)return json({error:'lease_conflict'},409);return json({status:'accepted',until:previous.lease_until});}
     const result=await db.prepare("INSERT INTO listener_bridge(slot,origin,lease,lease_until,end_at) VALUES('room',?,?,?,?) ON CONFLICT(slot) DO UPDATE SET origin=excluded.origin,lease=excluded.lease,lease_until=excluded.lease_until,end_at=excluded.end_at WHERE listener_bridge.lease_until<=?").bind(data.origin,data.lease,time+60000,time+14400000,time).run();
     return result.meta.changes?json({status:'accepted',until:time+60000}):json({error:'already_published'},409);
    }
    if(pulse){const result=await db.prepare("UPDATE listener_bridge SET lease_until=?,end_at=? WHERE slot='room' AND lease=? AND lease_until>? AND end_at>?").bind(time+60000,time+14400000,data.lease,time,time).run();return result.meta.changes?json({status:'accepted'}):json({error:'lease_expired'},409);}
    await db.prepare("DELETE FROM listener_bridge WHERE slot='room' AND lease=?").bind(data.lease).run();return json({status:'closed'});
   }
   const media=/^\/api\/stamp-media\/([a-f0-9-]{36}|builtin-clap|builtin-pop)\/(image|sound)$/.test(url.pathname),getState=request.method==='GET'&&['/api/session','/api/state'].includes(url.pathname),get=request.method==='GET'&&(getState||media),post=request.method==='POST'&&['/api/join','/api/command','/api/stamp','/api/stamp-submit'].includes(url.pathname);
   if(!get&&!post)return json({error:'not_found'},404);
   if(request.headers.get('origin')&&request.headers.get('origin')!==url.origin||post&&request.headers.get('origin')!==url.origin)return json({error:'invalid_origin'},403);
   const row=await db.prepare("SELECT * FROM listener_bridge WHERE slot='room'").first();
   if(!row||row.lease_until<=time||row.end_at<=time||!upstreamPattern.test(row.origin))return get?json(closed(time)):json({error:'participation_off'},409);
   const cookie=String(request.headers.get('cookie')||'').split(';').map(v=>v.trim()).find(v=>/^__Host-rcg_listener_v1=[a-f0-9]{32}\.[a-f0-9]{64}$/.test(v));
   const route=getState&&!cookie?'/api/session':url.pathname;
   const headers=new Headers({'Origin':row.origin,'Accept':'application/json'});if(cookie)headers.set('Cookie',cookie);
   let body;
   if(post){const data=await readJson(request,url.pathname==='/api/stamp-submit'?2200000:2048);body=JSON.stringify(data);headers.set('Content-Type','application/json');headers.set('X-CSRF-Token',request.headers.get('x-csrf-token')||'');}
   const response=await fetchUpstream(row.origin+route,{method:request.method,headers,body,redirect:'manual',signal:AbortSignal.timeout(url.pathname==='/api/stamp-submit'?15000:4500)});
   if(response.status>=300&&response.status<400)return json({error:'upstream_unavailable'},503);
   const bytes=await boundedResponse(response,media?1048576:131072);if(bytes.byteLength>(media?1048576:131072))return json({error:'upstream_unavailable'},503);
   if(media&&response.ok){const type=response.headers.get('content-type')||'';if(!['image/png','image/gif','image/webp','audio/wav'].includes(type))return json({error:'upstream_unavailable'},503);return new Response(bytes,{headers:{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});}
   const result=JSON.parse(new TextDecoder().decode(bytes));const extra={};
   const setCookie=response.headers.get('set-cookie');if(setCookie&&/^__Host-rcg_listener_v1=[a-f0-9]{32}\.[a-f0-9]{64};/.test(setCookie))extra['Set-Cookie']=setCookie;
   return json(result,response.status,extra);
  }catch{return owner?json({error:'bridge_unavailable'},503):request.method==='GET'?json(closed(time)):json({error:'participation_off'},503);}
 };
}
