(() => {
 'use strict';
 function raw(motion,age,time,id){
  const phase=time/1000*(motion==='dash'?15:8)+id,walk=['walk','dash'].includes(motion),stride=walk?Math.sin(phase):0;
  const q={leftArm:.15,rightArm:-.15,leftThigh:.05,rightThigh:-.05,leftShin:0,rightShin:0,drop:Math.sin(time/500+id)*.65,lean:0,head:0,squash:1,sleep:0,sit:0,jump:0};
  if(walk){q.leftThigh=stride*.58;q.rightThigh=-stride*.58;q.leftShin=Math.max(0,-stride)*.65;q.rightShin=Math.max(0,stride)*.65;q.leftArm=-stride*.65;q.rightArm=stride*.65;q.drop=-Math.abs(stride)*1.9;q.lean=motion==='dash'?.15:.04;}
  if(motion==='sit')Object.assign(q,{sit:1,drop:22,leftThigh:-1.48,rightThigh:-1.55,leftShin:-.09,rightShin:.01,leftArm:.25,rightArm:.3,lean:-.06});
  if(motion==='sleep')Object.assign(q,{sleep:1,drop:22,leftThigh:-.25,rightThigh:.16,leftArm:-.5,rightArm:-.3});
  if(motion==='jump'||motion==='surprise'){const u=Math.max(0,Math.min(age/.95,1));q.jump=Math.sin(u*Math.PI)*(motion==='jump'?30:19);q.leftArm=-Math.sin(u*Math.PI)*2.2;q.rightArm=-q.leftArm;}
  if(motion==='cheer'){q.leftArm=-2.6+Math.sin(time/90)*.18;q.rightArm=2.6-Math.sin(time/90)*.18;q.drop=-Math.abs(Math.sin(time/170))*3;}
  if(motion==='clap'){q.leftArm=-1.15+Math.sin(time/60)*.18;q.rightArm=-1.3-Math.sin(time/60)*.18;}
  if(motion==='laugh'){q.lean=Math.sin(time/85)*.1;q.leftArm=-.55;q.rightArm=-.55;}
  if(motion==='shrug')Object.assign(q,{leftArm:-1.3,rightArm:1.3,head:.14,drop:2});
  if(motion==='sad')Object.assign(q,{head:.25,lean:.16,drop:5,leftArm:-.1,rightArm:-.1});
  return q;
 }
 function pose(p,time){const q=raw(p.motion,Math.max(0,(time-p.start)/1000),time,p.id),u=Math.max(0,Math.min(1,(time-p.start)/150));if(p.previous&&u<1){const before=raw(p.previous.motion,(p.previous.at-p.previous.start)/1000,p.previous.at,p.id),blend=u*u*(3-2*u);for(const key of Object.keys(q))q[key]=before[key]+(q[key]-before[key])*blend;}return q;}
 function human(c,p){
  const q=p.pose,ink='#263d36',color=p.color,shade='#'+color.slice(1).match(/../g).map(v=>Math.round(parseInt(v,16)*.84).toString(16).padStart(2,'0')).join('');
  function line(x,y,xx,yy,width,fill){c.lineCap='round';for(const [w,f]of [[width+3.6,ink],[width,fill]]){c.strokeStyle=f;c.lineWidth=w;c.beginPath();c.moveTo(x,y);c.lineTo(xx,yy);c.stroke()}}
  function leg(x,a,k,width,fill){const xx=x-Math.sin(a)*14,y=Math.cos(a)*14;line(x,0,xx,y,width,fill);line(xx,y,xx-Math.sin(a+k)*14,y+Math.cos(a+k)*14,width*.92,fill)}
  c.save();c.translate(0,-29+q.drop-q.jump);c.scale(1/q.squash,q.squash);c.rotate(-q.sleep*Math.PI/2);c.scale(p.face,1);c.rotate(q.lean);
  leg(6,q.rightThigh,q.rightShin,10,shade);line(10,-23,10-Math.sin(q.rightArm)*22,-23+Math.cos(q.rightArm)*22,9,shade);leg(-6,q.leftThigh,q.leftShin,11,color);
  c.beginPath();c.moveTo(-12,-24);c.bezierCurveTo(-11,-32,11,-32,12,-24);c.lineTo(14,-3);c.quadraticCurveTo(14,6,0,6);c.quadraticCurveTo(-14,6,-14,-3);c.closePath();c.fillStyle=color;c.fill();c.strokeStyle=ink;c.lineWidth=3.6;c.stroke();line(-10,-23,-10-Math.sin(q.leftArm)*22,-23+Math.cos(q.leftArm)*22,10,color);
  c.translate(0,-44);c.rotate(q.head);c.beginPath();c.ellipse(0,0,12,12.8,0,0,Math.PI*2);c.fillStyle=color;c.fill();c.strokeStyle=ink;c.lineWidth=3.4;c.stroke();c.fillStyle=ink;c.strokeStyle=ink;c.lineWidth=1.5;c.beginPath();if(q.sleep>.5){c.moveTo(2,1);c.lineTo(5,1);c.stroke()}else{c.arc(3,-.5,1.3,0,Math.PI*2);c.arc(8,-.5,1.3,0,Math.PI*2);c.fill()}c.restore();
 }
 const api={pose,human};if(typeof module==='object'&&module.exports)module.exports=api;else window.listenerRig=api;
})();
