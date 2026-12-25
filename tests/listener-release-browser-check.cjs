const {chromium}=require('playwright'),assert=require('node:assert/strict');
const {createGateway}=require('../prototypes/listener-gateway/server.cjs');
const {randomBytes}=require('node:crypto');
(async()=>{
 const service=createGateway({secret:randomBytes(32),adminPort:0,panelPort:0,renderPort:0});
 let browser;
 try{
  const urls=await service.start();
  browser=await chromium.launch({channel:'msedge',headless:true});
  const page=await browser.newPage({viewport:{width:970,height:590}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{window.chrome.webview={postMessage:value=>window.roster=JSON.parse(value)}});
  await page.goto(urls.admin);
  await page.waitForFunction(()=>window.roster?.count==='0 / 20');
  assert.ok(await page.locator('#participants').isHidden());
  assert.ok(await page.locator('#public-url').isHidden());
  await page.evaluate(()=>window.showControlTab(1));
  await page.locator('#stamp-options').waitFor();
  const summary=page.locator('#scene-preview summary');
  await summary.click();
  await page.waitForFunction(()=>localStorage.getItem('listener.scene.open')==='no');
  await page.reload();await page.waitForFunction(()=>window.roster);
  await page.evaluate(()=>window.showControlTab(1));
  assert.ok(await page.locator('#scene-form').isHidden());
  await summary.click();await page.frameLocator('#render-preview').locator('canvas').waitFor();
  await page.evaluate(()=>window.showControlTab(2));
  await page.locator('#stamp-grid button').first().waitFor();
  assert.ok(await page.locator('#scene-preview').isHidden());
  for(const tab of [0,1]){
   await page.evaluate(()=>window.showControlTab(2));
   await page.locator('#stamp-grid [data-stamp="builtin-clap"]').click();
   await page.locator('#stamp-manager[open]').waitFor();
   await page.locator('#stamp-manager-volume').fill('75');
   await page.evaluate(t=>window.showControlTab(t),tab);
   assert.equal(await page.locator('dialog[open]').count(),0,'leaving stamp management clears the modal');
   if(tab===1)await page.evaluate(()=>window.showControlTab(0));
   const response=page.waitForResponse(r=>r.url().endsWith('/api/config'));
   await page.locator('#toggle').click({timeout:2500});
   assert.equal((await (await response).json()).enabled,tab===0);
   assert.equal(await page.getAttribute('body','data-tab'),'0');
   assert.equal(service.stamps.catalog().find(s=>s.id==='builtin-clap').volume,100);
  }
  console.log('PASS stamp manager to reception, participation ON and OFF');
  await page.goto(urls.renderer);await page.waitForFunction(()=>window.listenerDisplay?.snapshot()?.stamps);
  await page.evaluate(()=>listenerDesktopPreview(true,false));
  await page.waitForSelector('.stamp-live',{timeout:3500});
  assert.equal(await page.locator('.range-guide').count(),2);
  assert.equal(await page.locator('.stamp-range').evaluate(el=>el.offsetHeight),590);
  assert.ok(await page.locator('.stamp-live').first().evaluate(el=>el.getBoundingClientRect().top<100));
  await page.waitForFunction(()=>listenerDisplay.snapshot().effects.length>0);
  await page.evaluate(()=>listenerDesktopPreview(true,true));
  assert.ok(await page.locator('.stamp-range').evaluate(el=>el.offsetHeight<300));
  await page.setViewportSize({width:800,height:500});
  await page.waitForFunction(()=>document.querySelector('.stamp-range').offsetWidth===800);
  await page.waitForFunction(()=>listenerDisplay.snapshot().actors.length===0);
  await page.waitForFunction(()=>listenerDisplay.snapshot().actors.length>0);
  await page.waitForFunction(()=>listenerStamps.visible()===0,null,{timeout:13000});
  await page.waitForFunction(()=>listenerStamps.visible()>0,null,{timeout:3000});
  assert.equal(service.model.adminState().enabled,false);
  assert.equal(service.stamps.snapshot().events.length,0);
  await page.evaluate(()=>listenerDesktopPreview(false,false));
  assert.equal(await page.locator('.stamp-live,.range-guide').count(),0);
  assert.equal(await page.evaluate(()=>listenerDisplay.snapshot().enabled),false);
  await page.goto(urls.admin+'appearance-preview');
  await page.waitForFunction(()=>window.listenerPreview?.snapshot().people.length);
  await page.goto(urls.panel);await page.waitForSelector('#stamp-grid button');
  assert.equal(await page.locator('#stamp-grid button').count(),4);
  await page.evaluate(()=>{
   document.body.replaceChildren();
   for(const builtin of ['clap','angry','happy','surprise']){
    const art=listenerStampArt.element({builtin},{faceless:true});
    art.style.width=art.style.height='190px';document.body.append(art);
   }
   for(const animation of document.getAnimations()){animation.pause();animation.currentTime=515;}
  });
  require('node:fs').mkdirSync('data',{recursive:true});
  await page.screenshot({path:'data/listener-new-stamps.png',clip:{x:0,y:0,width:800,height:210}});
  const pose=async ms=>page.evaluate(time=>{
   for(const a of document.getAnimations())a.currentTime=time;
   return [document.querySelector('.stamp-art-surprise .stamp-silhouette').getBBox().width,
    getComputedStyle(document.querySelector('.bang')).opacity,
    document.querySelector('.stamp-art-happy .pose').getBoundingClientRect().top];
  },ms);
  const start=await pose(0),up=await pose(500),leap=await pose(300);
  assert.ok(up[0]>start[0]+40&&start[1]==='0'&&up[1]==='1');
  assert.ok(start[2]>leap[2]+20);
  assert.deepEqual(errors,[]);
  console.log('PASS embedded roster, URLs, saved fold, appearance preview, four stamps, jump and surprise');
 }finally{await browser?.close();await service.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
