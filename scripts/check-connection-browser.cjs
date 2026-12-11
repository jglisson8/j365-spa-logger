// Isolated startup/auth display checks only; no real OAuth or private requests.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),engines=require('playwright');
const root=path.join(__dirname,'..'),html=fs.readFileSync(path.join(root,'index.html'),'utf8'),KEY='j365_spa_events_v2',records=JSON.stringify([{id:'signin-retained-note',type:'note',timestamp:'2026-12-10T12:00',notes:'Synthetic saved record'}]);
(async()=>{
 for(const engine of (process.env.QA_BROWSER||'chromium,webkit').split(',')){
  assert.ok(['chromium','webkit'].includes(engine));const browser=await engines[engine].launch();
  try{for(const scenario of ['signed-out','pending','pages','guest']){
   const origin=scenario==='pages'?'https://jglisson8.github.io':'https://j365-spa-sync.jglisson8.workers.dev',url=origin+(scenario==='guest'?'/guest':'/');
   const context=await browser.newContext({viewport:{width:393,height:852},isMobile:true,hasTouch:true,serviceWorkers:'block'}),page=await context.newPage(),errors=[],alerts=[],writes=[];
   page.on('pageerror',e=>errors.push(e.message));page.on('dialog',async d=>{alerts.push(d.message());await d.dismiss()});await page.clock.install({time:new Date('2026-12-11T20:00:00Z')});
   await page.addInitScript(({KEY,records,scenario})=>{localStorage.setItem('j365_v1_migrated','1');localStorage.setItem(KEY,records);if(['pages','guest'].includes(scenario))localStorage.setItem('j365_owner_signed_in_v1','1');},{KEY,records,scenario});
   await context.route('**/*',route=>{const req=route.request(),u=new URL(req.url());assert.equal(u.origin,origin);if(req.method()!=='GET')writes.push(u.pathname);if(u.pathname==='/'||u.pathname==='/guest')return route.fulfill({body:html,contentType:'text/html'});if(u.pathname.startsWith('/assets/'))return route.fulfill({path:path.join(root,u.pathname)});if(scenario==='pending'&&u.pathname==='/api/me')return;return route.fulfill({status:401,json:{error:'Isolated signed-out session'}});});
   try{
    await page.goto(url);const label=page.locator('#appSignInLabel'),link=page.locator('#appSyncLink');
    if(scenario==='guest'){assert.equal(await label.isVisible(),false,'Guests must not be offered owner OAuth');}
    else{
     await label.waitFor({state:'visible'});assert.equal(await label.textContent(),scenario==='pages'?'Open secure app':'Sign in with GitHub');assert.equal(await link.getAttribute('href'),scenario==='pages'?'https://j365-spa-sync.jglisson8.workers.dev/':'/auth/start');assert.ok((await link.boundingBox()).height>=44);
     if(scenario==='pending')assert.match(await page.locator('#identity').textContent(),/Checking secure connection/);
     const clickResult=()=>page.evaluate(()=>{let blocked;const link=document.getElementById('appSyncLink');link.addEventListener('click',e=>{blocked=e.defaultPrevented;e.preventDefault()},{once:true});link.click();return blocked;});
     assert.equal(await clickResult(),false,'An untouched entry can sign in');
     await page.screenshot({path:path.join(root,'artifacts/browser',engine+'-connection-'+scenario+'.png')});
     await page.locator('#startWaterTest').tap();await page.locator('#fc').fill('2.7');await page.locator('#closeWaterEntry').tap();assert.equal(await clickResult(),true);assert.match(alerts.at(-1),/Save or finish/);assert.equal(await page.locator('#fc').inputValue(),'2.7');
    }
    assert.equal(await page.evaluate(KEY=>window.localStorage.getItem(KEY),KEY),records,'Persistent owner records remain untouched, including while guest mode uses isolated memory');assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);
    console.log('PASS '+engine+': '+scenario+' connection action, safe origin/guest behavior, draft guard and saved-data preservation');
   }finally{await context.close();}
  }}finally{await browser.close();}
 }
})().catch(e=>{console.error(e);process.exitCode=1});
