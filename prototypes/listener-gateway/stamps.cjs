// Local approval store. Submitted bytes are inert raster images / bounded PCM WAV only.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const defaults=Object.freeze({enabled:true,submissions:true,animation:true,faceless:true,sound:false,volume:30,size:110,duration:4000,cooldown:4000});
const builtin=Object.freeze([['clap','拍手'],['angry','おこ'],['happy','うれしー'],['surprise','びっくり']].map(([key,name])=>({id:'builtin-'+key,name,builtin:key,status:'approved',soundApproved:key==='clap'})));
function bad(code='invalid_stamp',status=400){throw Object.assign(new Error(code),{status,code});}
function decode(value,max){if(typeof value!=='string'||value.length>Math.ceil(max/3)*4||!value.length||! /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value))bad('invalid_media');const b=Buffer.from(value,'base64');if(b.length>max)bad('media_too_large',413);return b;}
function raster(b){
 let width=0,height=0,frameCount=1,type='';
 if(b.length>=33&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))){
  type='image/png';width=b.readUInt32BE(16);height=b.readUInt32BE(20);let data=false,end=false;
  for(let p=8;p+12<=b.length;){const n=b.readUInt32BE(p),tag=b.toString('ascii',p+4,p+8);if(n>b.length-p-12)bad('invalid_media');if(tag==='acTL')bad('use_gif_or_webp');if(tag==='IDAT')data=true;p+=n+12;if(tag==='IEND'){end=p===b.length;break;}}
  if(!data||!end)bad('invalid_media');
 }else if(b.length>=14&&['GIF87a','GIF89a'].includes(b.toString('ascii',0,6))){
  type='image/gif';width=b.readUInt16LE(6);height=b.readUInt16LE(8);let p=13+((b[10]&128)?3*(1<<((b[10]&7)+1)):0),frames=0,total=0,delay=100,end=false;
  const blocks=()=>{while(p<b.length){const n=b[p++];if(!n)return;if(p+n>b.length)bad('invalid_media');p+=n;}bad('invalid_media');};
  while(p<b.length){const tag=b[p++];if(tag===0x3b){end=p===b.length;break;}if(tag===0x21){const label=b[p++];if(label===0xf9){if(b[p]!==4||p+6>b.length)bad('invalid_media');delay=Math.max(20,b.readUInt16LE(p+2)*10);}blocks();}else if(tag===0x2c){if(p+9>b.length)bad('invalid_media');const packed=b[p+8];p+=9;if(packed&128)p+=3*(1<<((packed&7)+1));p++;blocks();frames++;total+=delay;if(frames>200||total>8000)bad('animation_too_long');}else bad('invalid_media');}
  if(!frames||!end)bad('invalid_media');frameCount=frames;
 }else if(b.length>=30&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP'&&b.readUInt32LE(4)+8===b.length){
  type='image/webp';let frames=0,total=0;
  for(let p=12;p+8<=b.length;){const tag=b.toString('ascii',p,p+4),n=b.readUInt32LE(p+4),start=p+8;if(n>b.length-start)bad('invalid_media');
   if(tag==='VP8X'&&n>=10){width=1+b.readUIntLE(start+4,3);height=1+b.readUIntLE(start+7,3);}else if(tag==='VP8 '&&!width&&n>=10){width=b.readUInt16LE(start+6)&0x3fff;height=b.readUInt16LE(start+8)&0x3fff;}else if(tag==='VP8L'&&!width&&n>=5&&b[start]===0x2f){const bits=b.readUInt32LE(start+1);width=(bits&0x3fff)+1;height=((bits>>>14)&0x3fff)+1;}
   if(tag==='ANMF'){if(n<16)bad('invalid_media');frames++;total+=Math.max(20,b.readUIntLE(start+12,3));if(frames>200||total>8000)bad('animation_too_long');}p=start+n+(n%2);
  }
  frameCount=Math.max(1,frames);
 }else bad('raster_required');
 if(width*height*frameCount>16777216)bad('animation_too_long');
 if(width<1||height<1||width>1024||height>1024||width*height>1048576)bad('image_dimensions');return {type,width,height};
}
function wav(b){
 if(b.length<44||b.toString('ascii',0,4)!=='RIFF'||b.toString('ascii',8,12)!=='WAVE'||b.readUInt32LE(4)+8!==b.length)bad('pcm_wav_required');let fmt=null,length=0;
 for(let p=12;p+8<=b.length;){const tag=b.toString('ascii',p,p+4),n=b.readUInt32LE(p+4),s=p+8;if(n>b.length-s)bad('invalid_media');if(tag==='fmt '&&n>=16)fmt={format:b.readUInt16LE(s),channels:b.readUInt16LE(s+2),rate:b.readUInt32LE(s+4),bytes:b.readUInt32LE(s+8),align:b.readUInt16LE(s+12),bits:b.readUInt16LE(s+14)};if(tag==='data')length+=n;p=s+n+(n%2);}
 if(!fmt||fmt.format!==1||![1,2].includes(fmt.channels)||fmt.bits!==16||fmt.rate<8000||fmt.rate>48000||fmt.align!==fmt.channels*2||fmt.bytes!==fmt.rate*fmt.align||!length||length%fmt.align||length/fmt.bytes>5)bad('pcm_wav_required');return {type:'audio/wav',duration:length/fmt.bytes};
}
// Three palm contacts at the closed pose, with short finger transients and room reflections.
function clapSound(){
 const rate=44100,n=Math.floor(rate*.98),mix=new Float32Array(n);
 let seed=74619;
 const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 for(const beat of [.21,.51,.81]){
  const pitch=.92+random()*.16;
  for(const [delay,gain] of [[0,1],[.004,.68],[.009,.45],[.016,.28],[.031,.18],[.057,.1]]){
   const start=Math.round((beat+delay)*rate);
   let low=0,mid=0;
   for(let i=0;i<rate*.145;i++){
    const t=i/rate,noise=random()*2-1;
    low+=.13*(noise-low);mid+=.65*(noise-mid);
    const palm=Math.sin(2*Math.PI*860*pitch*t)*.38*Math.exp(-t*138);
    const snap=(mid-low)*Math.exp(-t*78)+low*.85*Math.exp(-t*44);
    mix[start+i]+=gain*(snap+palm)*Math.min(1,i/10);
   }
  }
 }
 const b=Buffer.alloc(44+n*2);
 b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);
 b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*2,28);
 b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*2,40);
 for(let i=0;i<n;i++)b.writeInt16LE(Math.round(Math.tanh(mix[i]*1.95)*30200),44+i*2);
 return b;
}
function popSound(){
 const rate=22050,n=Math.floor(rate*.18),b=Buffer.alloc(44+n*2);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*2,40);
 let phase=0;for(let i=0;i<n;i++){const t=i/rate,frequency=180+650*Math.exp(-t*32);phase+=Math.PI*2*frequency/rate;const envelope=Math.min(1,t/.004)*Math.exp(-t*18)*Math.max(0,1-t/.18);const value=(Math.sin(phase)+.15*Math.sin(phase*2))*envelope*1.15;b.writeInt16LE(Math.round(Math.max(-.95,Math.min(.95,value))*32767),44+i*2);}return b;
}
function validAssetName(id,part,filename){
 if(filename===id+'-'+part+'.bin')return true;
 const prefix=id+'-sound-';
 return part==='sound'&&typeof filename==='string'&&filename.startsWith(prefix)&&/^[a-f0-9-]{36}\.bin$/.test(filename.slice(prefix.length));
}
function createStampRoom({directory=null,now=Date.now}={}){
 let records=[],builtinVolumes={},settings={...defaults},revision=0;const memory=new Map(),requests=new Map(),sent=new Map();let events=[],lastGlobal=-Infinity;const file=directory?path.join(directory,'catalog.json'):null;
 const validVolume=value=>Number.isInteger(value)&&value>=0&&value<=200;
 function save(){if(!file)return;fs.mkdirSync(directory,{recursive:true});const temp=file+'.tmp';fs.writeFileSync(temp,JSON.stringify({version:1,settings,records,builtinVolumes}),{mode:0o600});fs.renameSync(temp,file);}
 function configure(data){if(!data||Object.keys(data).sort().join()!==Object.keys(defaults).sort().join()||['enabled','submissions','animation','faceless','sound'].some(k=>typeof data[k]!=='boolean')||[['volume',0,100],['size',60,200],['duration',1000,6000],['cooldown',2000,30000]].some(([k,a,b])=>!Number.isInteger(data[k])||data[k]<a||data[k]>b))bad('invalid_stamp_settings');const previous=settings;settings={...data};try{save();}catch(e){settings=previous;throw e;}if(!settings.enabled)events=[];revision++;}
 if(file&&fs.existsSync(file)){if(fs.statSync(file).size>1048576)bad('stamp_store_invalid');const value=JSON.parse(fs.readFileSync(file,'utf8'));if(value.version!==1||!Array.isArray(value.records)||value.records.length>150)bad('stamp_store_invalid');
  for(const r of value.records){if(!/^[a-f0-9-]{36}$/.test(r.id||'')||r.builtin||!['pending','approved','hidden'].includes(r.status)||typeof r.name!=='string'||r.name.length>40||typeof r.source!=='string'||r.source.length>300||typeof r.owner!=='string'||!/^[a-f0-9]{64}$/.test(r.owner)||r.declaration!==true||!Number.isFinite(r.created))bad('stamp_store_invalid');for(const part of ['image','sound']){const a=r[part];if(!a&&part==='sound')continue;if(!a||!validAssetName(r.id,part,a.file)||!(part==='image'?['image/png','image/gif','image/webp']:['audio/wav']).includes(a.type)||!Number.isInteger(a.size)||a.size<1||a.size>(part==='image'?1048576:524288))bad('stamp_store_invalid');}}
  if(value.records.some(r=>r.volume!==undefined&&!validVolume(r.volume)))bad('stamp_store_invalid');
  if(value.builtinVolumes!==undefined){
   if(!value.builtinVolumes||Array.isArray(value.builtinVolumes)||typeof value.builtinVolumes!=='object'||Object.entries(value.builtinVolumes).some(([id,volume])=>!builtin.some(r=>r.id===id)||!validVolume(volume)))bad('stamp_store_invalid');
   builtinVolumes=value.builtinVolumes;
  }
  records=value.records;settings={...defaults,...value.settings};configure(settings);}
 function media(record,part){const info=record[part];if(!info)return null;const bytes=directory?fs.readFileSync(path.join(directory,info.file)):memory.get(info.file);return {bytes,type:info.type};}
 function view(r){return {id:r.id,name:r.name,builtin:r.builtin||null,volume:(r.builtin?builtinVolumes[r.id]:r.volume)??100,soundApproved:r.soundApproved,image:r.image?'/api/stamp-media/'+r.id+'/image':null,sound:r.soundApproved&&(r.sound||r.builtin==='clap')?'/api/stamp-media/'+r.id+'/sound':null};}
 function catalog(){return [...builtin,...records].filter(r=>r.status==='approved').map(view);}
 function admin(){return {settings:{...settings},catalog:catalog(),records:records.map(r=>({...view(r),status:r.status,source:r.source,declaration:r.declaration,created:r.created,image:'/api/stamp-review-media/'+r.id+'/image',sound:r.sound?'/api/stamp-review-media/'+r.id+'/sound':null})),revision};}
 function submit(owner,data){
  if(!settings.submissions)bad('submissions_closed',403);if(!data||Object.keys(data).some(k=>!['name','image','sound','source','declaration'].includes(k))||typeof data.name!=='string'||!data.name.trim()||data.name.length>40||typeof data.source!=='string'||!data.source.trim()||data.source.length>300||data.declaration!==true)bad('stamp_declaration_required');
  if(records.filter(r=>r.status==='pending').length>=50||records.length>=150)bad('stamp_storage_full',429);
  if(records.filter(r=>r.owner===owner&&now()-r.created<86400000).length>=3)bad('stamp_submission_limit',429);
  const image=decode(data.image,1048576),imageInfo=raster(image),sound=data.sound?decode(data.sound,524288):null,soundInfo=sound?wav(sound):null;
  if(records.reduce((n,r)=>n+(r.image?.size||0)+(r.sound?.size||0),0)+image.length+(sound?.length||0)>33554432)bad('stamp_storage_full',429);
  const id=crypto.randomUUID(),assets=[];function put(bytes,info,part){const filename=id+'-'+part+'.bin';if(directory){fs.mkdirSync(directory,{recursive:true});fs.writeFileSync(path.join(directory,filename),bytes,{flag:'wx',mode:0o600});}else memory.set(filename,bytes);assets.push(filename);return {...info,file:filename,size:bytes.length};}
  try{const record={id,owner,name:data.name.trim(),source:data.source.trim(),declaration:true,created:now(),status:'pending',soundApproved:false,image:put(image,imageInfo,'image'),sound:sound?put(sound,soundInfo,'sound'):null};records.push(record);try{save();}catch(e){records.pop();throw e;}revision++;return {status:'pending',id};}catch(e){for(const f of assets){if(directory)try{fs.unlinkSync(path.join(directory,f));}catch{}else memory.delete(f);}throw e;}
 }
 function removeAsset(asset){
  if(!asset)return;
  if(directory){try{fs.unlinkSync(path.join(directory,asset.file));}catch{}}else memory.delete(asset.file);
 }
 function review(data){
  if(data?.action==='update'&&builtin.some(r=>r.id===data.id)){
   if(Object.keys(data).sort().join()!=='action,id,volume'||!validVolume(data.volume))bad('invalid_stamp_review');
   const previous=builtinVolumes;builtinVolumes={...builtinVolumes,[data.id]:data.volume};
   try{save();}catch(e){builtinVolumes=previous;throw e;}
   revision++;return;
  }
  const r=records.find(r=>r.id===data?.id);
  if(!r||Object.keys(data).some(k=>!['id','action','sound','name','volume'].includes(k))||!['approve','hide','delete','update'].includes(data.action)||typeof data.sound!=='boolean'
   ||data.name!==undefined&&(typeof data.name!=='string'||!data.name.trim()||data.name.length>40)
   ||data.volume!==undefined&&!validVolume(data.volume))bad('invalid_stamp_review');
  const previous={...r};
  if(data.action==='delete'){
   const oldRecords=records;records=records.filter(x=>x!==r);
   try{save();}catch(e){records=oldRecords;throw e;}
   removeAsset(r.image);removeAsset(r.sound);
  }else{
   if(data.action!=='update')r.status=data.action==='approve'?'approved':'hidden';
   if(data.name!==undefined)r.name=data.name.trim();
   if(data.volume!==undefined)r.volume=data.volume;
   r.soundApproved=!!r.sound&&data.sound;
   try{save();}catch(e){if(!Object.hasOwn(previous,'volume'))delete r.volume;Object.assign(r,previous);throw e;}
  }
  events=events.filter(e=>e.stampId!==r.id);revision++;
 }
 function getMedia(id,part,reviewing=false){if(!['image','sound'].includes(part))return null;if(part==='sound'&&['builtin-clap','builtin-pop'].includes(id))return {bytes:id==='builtin-clap'?clapSound():popSound(),type:'audio/wav'};const r=records.find(r=>r.id===id);if(!r||!reviewing&&(r.status!=='approved'||part==='sound'&&!r.soundApproved))return null;return media(r,part);}
 function clear(){events=[];sent.clear();requests.clear();}
 function send(owner,data){if(!settings.enabled)bad('stamps_disabled',403);if(!data||Object.keys(data).some(k=>!['stampId','request_id','epoch'].includes(k))||typeof data.request_id!=='string'||! /^[a-f0-9-]{36}$/.test(data.request_id))bad();
  const key=owner+':'+data.request_id;for(const [k,v]of requests)if(now()-v.at>60000)requests.delete(k);const prior=requests.get(key);if(prior){if(prior.stampId!==data.stampId)bad('request_conflict',409);return prior.result;}
  const stamp=catalog().find(s=>s.id===data.stampId);if(!stamp)bad('stamp_not_available',404);events=events.filter(e=>e.end>now());if(now()-(sent.get(owner)??-Infinity)<settings.cooldown||now()-lastGlobal<800||events.length>=3||requests.size>=128)bad('stamp_cooldown',429);
  const event={id:crypto.randomUUID(),stampId:stamp.id,start:now(),end:now()+settings.duration,x:crypto.randomInt(0,10001)/10000,y:crypto.randomInt(0,10001)/10000};events.push(event);sent.set(owner,now());lastGlobal=now();const result={status:'accepted',id:event.id};requests.set(key,{at:now(),stampId:stamp.id,result});return result;
 }
 function snapshot(){events=events.filter(e=>e.end>now());const approved=catalog();return {settings:{...settings},catalog:approved,events:events.filter(e=>approved.some(s=>s.id===e.stampId)),revision};}
 return {configure,submit,review,getMedia,catalog,admin,send,snapshot,clear,public:()=>({settings:{...settings},catalog:catalog(),revision})};
}
module.exports={createStampRoom,raster,wav,defaults,builtin,clapSound,popSound};
