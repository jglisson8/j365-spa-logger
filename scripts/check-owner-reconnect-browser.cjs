// Simulated OAuth endpoints and synthetic local records only. No real login.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),engines=require('playwright');
const root=path.join(__dirname,'..'),html=fs.readFileSync(path.join(root,'index.html'),'utf8'),KEY='j365_spa_events_v2',SEEN='j365_owner_signed_in_v1',records=JSON.stringify([{id:'reconnect-saved-note',type:'note',timestamp:'2026-12-10T12:00',notes:'Synthetic retained record'}]);
(async()=>{
 for(const engine of (process.env.QA_BROWSER||'chromium,webkit').split(',')){
  assert.ok(['chromium','webkit'].includes(engine));const browser=await engines[engine].launch();
  try{for(const scenario of ['first-visit','remembered','oauth-success','legacy','network','forbidden','draft','active-empty','signed-out-explicitly','authenticated']){
   const context=await browser.newContext({viewport:{width:393,height:852},isMobile:true,hasTouch:true,serviceWorkers:'block'}),page=await context.newPage(),errors=[],writes=[];let authStarts=0,authenticated=scenario==='authenticated',releaseProbe;
   page.on('pageerror',e=>errors.push(e.message));page.on('dialog',async d=>{errors.push(d.message());await d.dismiss()});await page.clock.install({time:new Date('2026-12-11T20:00:00Z')});
   await page.addInitScript(({KEY,SEEN,records,scenario})=>{
    if(localStorage.getItem('qa-reconnect-seeded'))return;localStorage.setItem('qa-reconnect-seeded','1');localStorage.setItem(KEY,records);localStorage.setItem('j365_v1_migrated','1');
    if(!['first-visit','legacy','authenticated'].includes(scenario))localStorage.setItem(SEEN,scenario==='signed-out-explicitly'?'0':'1');
    if(['legacy','signed-out-explicitly'].includes(scenario)){localStorage.setItem('j365_last_backup','2026-12-10T19:00:00Z');localStorage.setItem('j365_backed_up_ids','["reconnect-saved-note"]');}
   },{KEY,SEEN,records,scenario});
   await context.route('**/*',route=>{
    const req=route.request(),u=new URL(req.url());assert.equal(u.origin,'https://j365-spa-sync.jglisson8.workers.dev');if(req.method()!=='GET')writes.push(u.pathname);
    if(u.pathname==='/')return route.fulfill({body:html,contentType:'text/html'});
    if(u.pathname==='/auth/start'){authStarts++;return route.fulfill({body:'<!doctype html><title>Isolated OAuth landing</title><p>Simulated sign-in attempt</p>',contentType:'text/html'});}
    if(u.pathname==='/auth/logout'){authenticated=false;return route.fulfill({body:'<!doctype html><title>Isolated logout landing</title><p>Simulated logout</p>',contentType:'text/html'});}
    if(u.pathname.startsWith('/assets/'))return route.fulfill({path:path.join(root,u.pathname)});
    if(u.pathname==='/api/me'){
     if(authenticated)return route.fulfill({json:{user:'jglisson8',csrf:'isolated'}});
     if(scenario==='network')return route.abort('failed');
     if(['draft','active-empty'].includes(scenario)&&!releaseProbe){releaseProbe=()=>route.fulfill({status:401,json:{error:'Isolated expired session'}});return;}
     return route.fulfill({status:scenario==='forbidden'?403:401,json:{error:'Isolated signed-out session'}});
    }
    return route.fulfill({status:503,json:{error:'Isolated unavailable sync; no writes'}});
   });
   try{
    const app='https://j365-spa-sync.jglisson8.workers.dev/';await page.goto(app,{waitUntil:'domcontentloaded'});
    if(scenario==='oauth-success'){
     await page.waitForURL('**/auth/start');assert.equal(authStarts,1);authenticated=true;await page.goto(app);await page.waitForFunction(()=>localStorage.getItem('j365_owner_signed_in_v1')==='1'&&localStorage.getItem('j365_owner_auth_attempt_v1')===null);assert.equal(authStarts,1,'A successful OAuth return clears the guard and stays connected');authenticated=false;await page.reload();await page.waitForURL('**/auth/start');assert.equal(authStarts,2,'A later load with an expired session can reconnect once again');
    }else if(['remembered','legacy'].includes(scenario)){
     await page.waitForURL('**/auth/start');assert.equal(authStarts,1);
     await page.goto(app);await page.waitForFunction(()=>JSON.parse(localStorage.getItem('j365_owner_auth_attempt_v1')||'null')?.phase==='blocked');assert.equal(authStarts,1,'A failed OAuth return cannot immediately redirect again');
     await page.reload();await page.locator('#appSignInLabel').waitFor({state:'visible'});assert.equal(authStarts,1,'Reload cannot form an OAuth loop');
    }else if(['draft','active-empty'].includes(scenario)){
     await page.locator('#startWaterTest').tap();if(scenario==='draft')await page.locator('#fc').fill('2.7');assert.ok(releaseProbe);await releaseProbe();await page.waitForFunction(()=>eventSyncError?.status===401);
     assert.equal(authStarts,0,'A pending startup probe cannot interrupt an active entry');if(scenario==='draft')assert.equal(await page.locator('#fc').inputValue(),'2.7');await page.evaluate(()=>connect());assert.equal(authStarts,0,'Later background probes do not start OAuth');
    }else if(scenario==='authenticated'){
     await page.waitForFunction(()=>localStorage.getItem('j365_owner_signed_in_v1')==='1');assert.equal(authStarts,0,'A valid cookie needs no OAuth redirect');
     await page.evaluate(()=>{setTab('maintenance');document.getElementById('appConnectionSettings').open=true;});await page.locator('#ownerSignOut').tap();await page.waitForURL('**/auth/logout');await page.goto(app);await page.locator('#appSignInLabel').waitFor({state:'visible'});assert.equal(await page.evaluate(SEEN=>localStorage.getItem(SEEN),SEEN),'0');assert.equal(authStarts,0);await page.reload();assert.equal(authStarts,0,'Explicit sign-out must not be immediately undone');
    }else{await page.locator('#appSignInLabel').waitFor({state:'visible'});await page.waitForFunction(()=>!!eventSyncError);assert.equal(authStarts,0);}
    assert.equal(await page.evaluate(KEY=>window.localStorage.getItem(KEY),KEY),records);assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);
    console.log('PASS '+engine+': '+scenario+' startup reconnect, bounded navigation, entry/record protection and no remote writes');
   }finally{await context.close();}
  }}finally{await browser.close();}
 }
})().catch(e=>{console.error(e);process.exitCode=1});
