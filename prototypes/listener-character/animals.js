// Small illustrated mascots: one-piece bodies, tiny feet, no visible joints.
(() => {
 'use strict';
 const TAU=Math.PI*2,ink='#665044';
 const coats={cat:'#f1d4ab',dog:'#e8c69b',capybara:'#bd9057',penguin:'#45535b',hamster:'#dfba88'};
 const catColors={cream:coats.cat,white:'#fff9ee',black:'#47434b',tabby:'#e9ad64',calico:'#fff8e9'};
 function shape(c,color,path,edge=true){c.beginPath();path();c.fillStyle=color;c.fill();if(edge){c.strokeStyle=ink;c.lineWidth=1.7;c.lineJoin='round';c.lineCap='round';c.stroke()}}
 function oval(c,x,y,rx,ry,color,edge=true,angle=0){shape(c,color,()=>c.ellipse(x,y,rx,ry,angle,0,TAU),edge)}
 function line(c,points,color=ink,width=1.2){c.beginPath();points();c.strokeStyle=color;c.lineWidth=width;c.lineCap='round';c.stroke()}
 function eyes(c,xs,y,sleep,color='#4d403a'){for(const x of xs){if(sleep>.5)line(c,()=>{c.moveTo(x-2,y);c.quadraticCurveTo(x,y+1.4,x+2,y)},color);else oval(c,x,y,1.65,2.1,color,false)}}
 function blush(c,x,y){oval(c,x,y,4,2.4,'#e7a18b',false)}
 function feet(c,locations,color,walk,phase,sleep){locations.forEach((x,i)=>{const beat=Math.sin(phase+(i%2)*Math.PI),lift=walk?Math.max(0,beat)*2:0;oval(c,x+(walk?beat*1.5:0),-3-lift,4.8,Math.max(2,5*(1-sleep*.6)),color,false)})}
 function draw(c,p,time){
  const q=p.pose,sleep=q.sleep,sit=q.sit||0,walk=['walk','dash'].includes(p.action),variant=listenerAppearance.normalize(p.kind,p.variant),color=p.kind==='cat'?catColors[variant]:coats[p.kind];
  const emotion=['cheer','clap','laugh','shrug'].includes(p.action),step=walk?Math.sin(p.phase):0;
  c.save();c.translate(0,-q.jump*.6-Math.abs(step)*.8+sit*1.5);c.scale(Math.abs(p.face)<.15?.15:p.face,1);c.scale(1+sleep*.1,1-sleep*.32-sit*.05);c.rotate((walk?step*.018:emotion?Math.sin(time*5)*.025:0)*(1-sleep));
  if(p.kind==='penguin')penguin(c,p,walk,sleep);
  else if(p.kind==='capybara')capybara(c,p,walk,sleep);
  else if(p.kind==='hamster')hamster(c,p,walk,sleep,variant);
  else if(p.kind==='dog'&&variant!=='original')dogBreed(c,p,walk,sleep,variant,time);
  else {
   const cat=p.kind==='cat';
   c.save();c.translate(-19,-15);c.rotate(Math.sin(time*(cat?2:6))*(cat?.08:.2)*(1-sleep));shape(c,cat?color:'#c49770',()=>{c.moveTo(0,4);c.bezierCurveTo(-20,5,-27,-16,-20,-19);c.bezierCurveTo(-15,-20,-20,-6,-7,-4);c.lineTo(3,-1);c.closePath()});c.restore();
   feet(c,[-15,-5,5,13],cat?variant==='black'?'#3b373f':color:'#ceaa80',walk,p.phase,sleep);oval(c,-5,-17,19,16,color);
   if(cat&&variant==='calico'){c.save();c.beginPath();c.ellipse(-5,-17,19,16,0,0,TAU);c.clip();oval(c,-15,-19,10,12,'#d99355',false);oval(c,7,-13,8,11,'#49404a',false);c.restore();}
   if(cat&&variant==='tabby')for(const x of [-17,-9,0])line(c,()=>{c.moveTo(x,-28);c.lineTo(x+3,-20)},'#b7783e',2.8);
   // Oversized head overlaps the small body; no visible neck or limb segments.
   if(cat){
    shape(c,color,()=>{c.moveTo(-19,-43);c.lineTo(-19,-67);c.quadraticCurveTo(-18,-72,-14,-68);c.lineTo(-1,-57);c.quadraticCurveTo(8,-59,16,-56);c.lineTo(30,-68);c.quadraticCurveTo(34,-71,33,-64);c.lineTo(33,-43);c.bezierCurveTo(43,-16,22,-12,7,-13);c.bezierCurveTo(-14,-12,-28,-22,-19,-43)});
    if(variant==='calico'){c.save();c.beginPath();c.moveTo(-19,-43);c.lineTo(-19,-67);c.lineTo(-1,-57);c.quadraticCurveTo(8,-59,16,-56);c.lineTo(33,-68);c.lineTo(33,-43);c.bezierCurveTo(43,-16,22,-12,7,-13);c.bezierCurveTo(-14,-12,-28,-22,-19,-43);c.clip();oval(c,-15,-51,17,22,'#d99355',false);oval(c,29,-47,15,23,'#49404a',false);c.restore();}
    if(variant==='tabby'){for(const x of [-2,7,16])line(c,()=>{c.moveTo(x,-55);c.lineTo(x-2,-46)},'#ad713a',3);for(const side of [-1,1])line(c,()=>{c.moveTo(7+side*24,-40);c.lineTo(7+side*17,-37)},'#ad713a',2.5);}
    shape(c,'#eab4a5',()=>{c.moveTo(-15,-63);c.lineTo(-6,-55);c.lineTo(-15,-52);c.closePath()},false);shape(c,'#eab4a5',()=>{c.moveTo(29,-63);c.lineTo(29,-51);c.lineTo(20,-54);c.closePath()},false);
    oval(c,6,-27,17,10,variant==='black'?'#615760':'#fff0d8',false);eyes(c,[-3,17],-36,sleep,variant==='black'?'#f8d580':'#4d403a');blush(c,-11,-29);blush(c,25,-29);
    shape(c,'#a57565',()=>{c.moveTo(5,-30);c.quadraticCurveTo(8,-32,11,-30);c.lineTo(8,-27);c.closePath()},false);line(c,()=>{c.moveTo(8,-27);c.quadraticCurveTo(4,-23,1,-26);c.moveTo(8,-27);c.quadraticCurveTo(12,-23,15,-26)});
   }else{
    oval(c,5,-39,28,25,color);oval(c,-19,-40,9,19,'#ad7e5d',true,-.18);oval(c,30,-39,8,18,'#ad7e5d',true,.18);oval(c,6,-27,17,11,'#fff0d8',false);eyes(c,[-3,16],-40,sleep);blush(c,-9,-31);blush(c,23,-31);oval(c,8,-30,4,3,'#695044',false);line(c,()=>{c.moveTo(8,-27);c.quadraticCurveTo(5,-23,2,-26);c.moveTo(8,-27);c.quadraticCurveTo(11,-23,14,-26)});
   }
  }
  c.restore();
 }
 function capybara(c,p,walk,sleep){
  const color=coats.capybara;feet(c,[-23,-13,15,25],'#a27747',walk,p.phase,sleep);
  // Continuous potato silhouette, fixed warm-brown coat and broad muzzle.
  shape(c,color,()=>{c.moveTo(-36,-7);c.bezierCurveTo(-46,-33,-28,-43,-6,-41);c.bezierCurveTo(8,-43,25,-39,33,-30);c.bezierCurveTo(41,-21,42,-5,31,-3);c.quadraticCurveTo(1,1,-29,-3);c.quadraticCurveTo(-34,-3,-36,-7)});
  oval(c,-2,-40,4.6,5,'#b88a52');oval(c,16,-37,4.4,4.5,'#b88a52');oval(c,0,-40,2,2.5,'#9b713f',false);
  // Long, upright muzzle rather than a round button nose.
  oval(c,29,-22,8.5,15,'#9f7645',false);eyes(c,[13],-30,sleep);blush(c,12,-19);
  oval(c,31,-31,1.5,1.8,'#624a33',false);line(c,()=>{c.moveTo(30,-24);c.quadraticCurveTo(32,-18,31,-12);c.moveTo(27,-9);c.quadraticCurveTo(31,-7,34,-10)},'#725334',1);
  for(const [x,y] of [[-29,-24],[-21,-32],[-19,-19],[-8,-31],[-27,-12]])line(c,()=>{c.moveTo(x,y);c.lineTo(x-1,y+3)},'#a77c46',1);
 }
 function penguin(c,p,walk,sleep){
  const variant=listenerAppearance.normalize('penguin',p.variant),chick=variant==='chick',rockhopper=variant==='rockhopper',dark=chick?'#b9bec7':coats.penguin,orange=chick?'#64636a':rockhopper?'#d47b4e':'#e5ad61';feet(c,[-10,10],orange,walk,p.phase,sleep);
  // Outspread flippers behind straight sides and a distinctly smaller head.
  shape(c,dark,()=>{c.moveTo(-16,-39);c.quadraticCurveTo(-28,-37,-39,-29);c.quadraticCurveTo(-44,-23,-34,-25);c.lineTo(-16,-30);c.closePath()});
  shape(c,dark,()=>{c.moveTo(16,-39);c.quadraticCurveTo(28,-37,39,-29);c.quadraticCurveTo(44,-23,34,-25);c.lineTo(16,-30);c.closePath()});
  shape(c,dark,()=>{c.moveTo(-19,-8);c.lineTo(-19,-39);c.quadraticCurveTo(-19,-45,-11,-46);c.lineTo(-11,-55);c.bezierCurveTo(-12,-72,12,-72,11,-55);c.lineTo(11,-46);c.quadraticCurveTo(19,-45,19,-39);c.lineTo(19,-8);c.quadraticCurveTo(19,0,0,-1);c.quadraticCurveTo(-19,0,-19,-8)});
  shape(c,'#fff4dd',()=>c.roundRect(-13,-43,26,38,11),false);
  if(chick)oval(c,0,-57,12,13,'#454650');
  if(rockhopper)for(const side of [-1,1]){line(c,()=>{c.moveTo(side*3,-64);c.quadraticCurveTo(side*14,-70,side*25,-65)},'#e8c24e',3);line(c,()=>{c.moveTo(side*6,-65);c.quadraticCurveTo(side*18,-75,side*22,-72)},'#f4d565',2);}
  oval(c,-4.5,-56,6.5,8,'#fff4dd',false);oval(c,4.5,-56,6.5,8,'#fff4dd',false);eyes(c,[-4.5,4.5],-58,sleep);blush(c,-8,-52);blush(c,8,-52);shape(c,orange,()=>{c.moveTo(-3.5,-52);c.quadraticCurveTo(0,-55,3.5,-52);c.lineTo(0,-48);c.closePath()},false);
 }
 function dogBreed(c,p,walk,sleep,variant,time){
  const corgi=variant==='corgi',pom=variant==='pomeranian',black=variant==='shiba-black',white=variant==='shiba-white';
  const color=black?'#484148':white?'#fff7e5':pom?'#efd7a2':'#dba25d',cream='#fff3db';
  if(pom){
   feet(c,[-12,10],color,walk,p.phase,sleep);oval(c,-5,-15,20,14,color);
   // A soft scalloped ruff, with a small muzzle and tiny ears.
   shape(c,color,()=>{for(let i=0;i<=64;i++){const a=i/64*TAU,r=27+Math.cos(a*12)*2.1;const x=5+Math.cos(a)*r,y=-36+Math.sin(a)*r;if(i)c.lineTo(x,y);else c.moveTo(x,y);}c.closePath()});
   for(const side of [-1,1])shape(c,color,()=>{c.moveTo(5+side*13,-52);c.lineTo(5+side*18,-68);c.lineTo(5+side*25,-52);c.closePath()});
   oval(c,6,-27,16,11,cream,false);eyes(c,[-4,15],-39,sleep);oval(c,6,-30,3.4,2.8,ink,false);blush(c,-10,-29);blush(c,23,-29);line(c,()=>{c.moveTo(6,-27);c.quadraticCurveTo(2,-22,-1,-26);c.moveTo(6,-27);c.quadraticCurveTo(10,-22,13,-26)});return;
  }
  c.save();c.translate(corgi?-28:-23,-17);c.rotate(Math.sin(time*4)*.08);if(corgi)oval(c,0,0,5,5,color);else{oval(c,-1,-2,10,10,color);oval(c,-1,-2,4.5,4.5,cream,false);}c.restore();
  feet(c,corgi?[-24,-13,7,18]:[-16,-6,7,16],color,walk,p.phase,sleep);oval(c,corgi?-8:-5,-16,corgi?26:20,corgi?12:15,color);oval(c,-4,-11,corgi?18:13,7,cream,false);
  oval(c,6,-37,27,corgi?24:25,color);
  for(const side of [-1,1]){const outer=6+side*22;shape(c,color,()=>{c.moveTo(outer-side*8,-53);c.lineTo(outer+side*2,corgi?-78:-69);c.quadraticCurveTo(outer+side*10,-68,outer+side*9,-46);c.closePath()});shape(c,'#dca995',()=>{c.moveTo(outer-side*1,-54);c.lineTo(outer+side*3,corgi?-70:-63);c.lineTo(outer+side*5,-50);c.closePath()},false);}
  oval(c,6,-26,18,11,cream,false);if(black)for(const x of [-4,16])oval(c,x,-46,4,2.1,'#d6a269',false);
  if(corgi)shape(c,cream,()=>{c.moveTo(1,-58);c.lineTo(11,-58);c.lineTo(12,-34);c.lineTo(-1,-34);c.closePath()},false);
  eyes(c,[-4,16],-38,sleep,black?'#f9d792':ink);blush(c,-12,-28);blush(c,25,-28);oval(c,7,-29,4,3,ink,false);line(c,()=>{c.moveTo(7,-26);c.quadraticCurveTo(3,-22,0,-25);c.moveTo(7,-26);c.quadraticCurveTo(11,-22,14,-25)});
 }
 function hamster(c,p,walk,sleep,variant){
  const color=variant==='white'?'#fff8eb':variant==='gray'?'#b0adb4':'#d6aa74',cream='#fff2da';
  feet(c,[-10,9],'#e7b4a2',walk,p.phase,sleep);oval(c,-3,-13,17,12,color);
  oval(c,-15,-50,8,9,color);oval(c,20,-50,8,9,color);oval(c,-15,-50,4.5,5,'#e9b1ac',false);oval(c,20,-50,4.5,5,'#e9b1ac',false);
  oval(c,3,-29,28,25,color);oval(c,-8,-20,13,10,cream,false);oval(c,15,-20,13,10,cream,false);eyes(c,[-7,14],-32,sleep);blush(c,-17,-23);blush(c,24,-23);
  oval(c,4,-24,2.9,2.3,'#bf8c8b',false);line(c,()=>{c.moveTo(4,-22);c.quadraticCurveTo(1,-18,-2,-20);c.moveTo(4,-22);c.quadraticCurveTo(7,-18,10,-20)},'#8e6b61',1);oval(c,-13,-10,4.2,3.2,color,false);oval(c,15,-10,4.2,3.2,color,false);
 }
 const iconCache=new Map();
 function icon(kind,variant){
  variant=listenerAppearance.normalize(kind,variant);const key=kind+':'+variant;if(iconCache.has(key))return iconCache.get(key);
  const canvas=document.createElement('canvas');canvas.width=160;canvas.height=160;const ctx=canvas.getContext('2d');ctx.translate(77,145);ctx.scale(1.6,1.6);
  draw(ctx,{kind,variant,face:1,action:'idle',phase:0,pose:{sleep:0,sit:0,jump:0}},0);
  const svg=`<svg viewBox="0 0 160 160" aria-hidden="true"><image href="${canvas.toDataURL()}" width="160" height="160"/></svg>`;iconCache.set(key,svg);return svg;
 }
 window.listenerAnimals={draw,icon};
})();
