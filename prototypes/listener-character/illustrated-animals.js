// Optional front / side / sleep atlases. Server plans remain authoritative.
(() => {
 'use strict';
 const kinds=['cat','dog','capybara','penguin','hamster'];
 const base=document.currentScript.src;
 const sheets=new Map(),iconCache=new Map();
 const files={front:'illustrated-animals-front-v2.png',side:'illustrated-animals-side-v1.png','side-alt':'illustrated-animals-side-step2-v1.png',sleep:'illustrated-animals-sleep-v1.png','capy-awake':'capybara-awake-v1.png'};
 const variantAtlases={"cat:black":{"file":"illustrated-cat-black-v1.png","frames":[[90,144,398,449],[590,144,422,445],[1134,144,421,445],[1654,287,464,314]],"unit":0.1810344827586207},"cat:calico":{"file":"illustrated-cat-calico-v1.png","frames":[[114,165,377,430],[603,165,412,428],[1148,165,412,428],[1669,271,444,327]],"unit":0.1891891891891892},"dog:shiba-brown":{"file":"illustrated-dog-shiba-brown-v1.png","frames":[[113,168,324,388],[622,172,390,382],[1165,172,390,384],[1686,275,415,282]],"unit":0.20240963855421687},"dog:shiba-white":{"file":"illustrated-dog-shiba-white-v1.png","frames":[[112,169,326,387],[621,173,390,381],[1164,172,391,384],[1686,276,417,281]],"unit":0.2014388489208633},"hamster:white":{"file":"illustrated-hamster-white-v1.png","frames":[[104,188,352,399],[608,188,408,396],[1152,188,408,396],[1663,287,442,300]],"unit":0.19004524886877827},"penguin:rockhopper":{"file":"illustrated-penguin-rockhopper-v1.png","frames":[[86,175,396,414],[636,152,349,435],[1180,152,343,435],[1667,289,463,299]],"unit":0.18142548596112312},"penguin:chick":{"file":"illustrated-penguin-chick-v1.png","frames":[[100,187,347,388],[637,190,339,386],[1181,190,338,385],[1702,313,413,261]],"unit":0.2033898305084746}};
 for(const [key,atlas]of Object.entries(variantAtlases))files[key]=atlas.file;
 const atlasFor=(kind,variant)=>kind+':'+listenerAppearance.illustratedVariant(kind,variant);
 const edges={front:[0,.2,.4,.6,.8,1],side:[0,.2,.4,.612,.8,1],'side-alt':[0,.2,.4,.612,.8,1],sleep:[0,.2,.4,.6,.8,1]};
 function load(pose){
  if(sheets.has(pose))return sheets.get(pose);
  const sheet={image:new Image(),ready:false};sheets.set(pose,sheet);
  sheet.image.onload=()=>{sheet.ready=sheet.image.naturalWidth>0&&sheet.image.naturalHeight>0;iconCache.clear();window.dispatchEvent(new Event('listener-illustrations-ready'));};
  sheet.image.src=new URL('assets/'+files[pose],base).href;return sheet;
 }
 function poseFor(action){return action==='sleep'?'sleep':['walk','dash'].includes(action)?'side':'front';}
 function frameFor(action,phase){
  const pose=poseFor(action);if(pose!=='side')return pose;
  const halfStep=Math.floor((Number.isFinite(phase)?phase:0)/Math.PI);
  return (halfStep%2+2)%2?'side-alt':'side';
 }
 function draw(ctx,p,time){
  const index=kinds.indexOf(p.kind);if(index<0)return false;
  const variantKey=atlasFor(p.kind,p.variant);if(variantAtlases[variantKey])return drawVariant(ctx,p,time,variantKey);
  const selected=frameFor(p.action,p.phase),awake=p.kind==='capybara'&&selected!=='sleep';
  const wanted=load(awake?'capy-awake':selected);
  // Prefetch both step frames once; do not flash a front pose between steps while loading.
  const other=!awake&&poseFor(p.action)==='side'?load(selected==='side'?'side-alt':'side'):null;
  const fallback=other?.ready?other:sheets.get('front');
  const sheet=wanted.ready?wanted:fallback?.ready?fallback:null;if(!sheet){load('front');return false;}
  const pose=sheet===wanted?selected:sheet===other?'side':'front',image=sheet.image;
  const q=p.pose,walk=['walk','dash'].includes(p.action),step=walk?Math.sin(p.phase):0;
  ctx.save();ctx.translate(0,-q.jump*.6-Math.abs(step)*1.8);
  ctx.scale(Math.abs(p.face)<.15?.15:p.face,1);ctx.rotate(step*.025);
  const breath=pose==='sleep'?Math.sin(time*2)*.008:0;
  ctx.scale(1+breath,1-breath-(pose==='sleep'?0:(q.sit||0)*.05));
  const custom=awake&&sheet===wanted,cell=custom?(selected==='front'?0:selected==='side'?1:2):index;
  const bounds=custom?[0,1/3,2/3,1]:edges[pose],sx=image.naturalWidth*bounds[cell],sw=image.naturalWidth*(bounds[cell+1]-bounds[cell]);
  const sy=image.naturalHeight*.18,sh=image.naturalHeight*(custom?.70:.65);
  const w=84,h=w*sh/sw;
  ctx.drawImage(image,sx,sy,sw,sh,-w/2,-h+3,w,h);
  ctx.restore();return true;
 }
 function drawVariant(ctx,p,time,key){
  const atlas=variantAtlases[key],sheet=load(key);if(!sheet.ready)return false;
  const pose=frameFor(p.action,p.phase),frame=pose==='front'?0:pose==='side'?1:pose==='side-alt'?2:3;
  const [sx,sy,sw,sh]=atlas.frames[frame],w=sw*atlas.unit,h=sh*atlas.unit,q=p.pose;
  const step=['walk','dash'].includes(p.action)?Math.sin(p.phase):0;
  ctx.save();ctx.translate(0,-q.jump*.6-Math.abs(step)*1.8);ctx.scale(Math.abs(p.face)<.15?.15:p.face,1);ctx.rotate(step*.025);
  const breath=pose==='sleep'?Math.sin(time*2)*.008:0;
  ctx.scale(1+breath,1-breath-(pose==='sleep'?0:(q.sit||0)*.05));
  ctx.drawImage(sheet.image,sx,sy,sw,sh,-w/2,-h+3,w,h);ctx.restore();return true;
 }
 function icon(kind,variant){
  if(!kinds.includes(kind))return null;
  const key=atlasFor(kind,variant),pose=variantAtlases[key]?key:kind==='capybara'?'capy-awake':'front';
  if(!load(pose).ready)return null;if(iconCache.has(key))return iconCache.get(key);
  const canvas=document.createElement('canvas');canvas.width=160;canvas.height=160;
  const ctx=canvas.getContext('2d');ctx.translate(80,145);ctx.scale(1.6,1.6);
  if(!draw(ctx,{kind,variant,face:1,action:'idle',phase:0,pose:{sleep:0,sit:0,jump:0}},0))return null;
  const svg=`<svg viewBox="0 0 160 160" aria-hidden="true"><image href="${canvas.toDataURL()}" width="160" height="160"/></svg>`;
  iconCache.set(key,svg);return svg;
 }
 window.listenerIllustratedAnimals={draw,icon,poseFor,frameFor,ready:(pose='front')=>sheets.get(pose)?.ready===true};
})();
