// Synthetic local corruption only. No production history or external writes.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),engines=require('playwright'),journey=require('../tests/fixtures/forecast-journeys.cjs').find(j=>j.id==='steady-water');
const root=path.join(__dirname,'..'),html=fs.readFileSync(path.join(root,'index.html'),'utf8'),KEY='j365_spa_events_v2',bad='[{broken';
(async()=>{
 for(const engine of (process.env.QA_BROWSER||'chromium,webkit').split(',')){
  assert.ok(['chromium','webkit'].includes(engine));const browser=await engines[engine].launch();
  try{for(const remote of [false,true]){
   const context=await browser.newContext({viewport:{width:393,height:852},isMobile:true,hasTouch:true,serviceWorkers:'block'}),page=await context.newPage(),errors=[],writes=[];
   page.on('pageerror',e=>errors.push(e.message));page.on('dialog',async d=>{errors.push(d.message());await d.dismiss()});await page.clock.install({time:new Date(journey.now)});
   await page.addInitScript(({KEY,bad,events,remote})=>{if(!localStorage.getItem('qa-history-seeded')){localStorage.setItem(KEY,remote?bad:JSON.stringify(events));localStorage.setItem('j365_v1_migrated','1');localStorage.setItem('qa-history-seeded','1');}},{KEY,bad,events:journey.events,remote});
   await context.route('**/*',route=>{
    const req=route.request(),u=new URL(req.url());assert.equal(u.origin,'https://spa.test');if(req.method()!=='GET')writes.push(u.pathname);
    if(u.pathname==='/')return route.fulfill({body:html,contentType:'text/html'});
    if(u.pathname.startsWith('/assets/'))return route.fulfill({path:path.join(root,u.pathname)});
    if(remote&&u.pathname==='/api/me')return route.fulfill({json:{user:'jglisson8',csrf:'isolated'}});
    if(remote&&u.pathname==='/api/months')return route.fulfill({json:{months:['2026-11']}});
    if(remote&&u.pathname==='/api/events')return route.fulfill({json:{sha:'isolated',document:{schema_version:2,year_month:'2026-11',events:journey.events}}});
    return route.fulfill({status:401,json:{error:'Isolated recovery test'}});
   });
   try{
    await page.goto('https://spa.test/');
    if(!remote){await page.waitForFunction(KEY=>localStorage.getItem(KEY+'_last_good_v1')!==null,KEY);await page.evaluate(({KEY,bad})=>localStorage.setItem(KEY,bad),{KEY,bad});await page.reload();}
    await page.locator('#historyRecovery').waitFor({state:'visible'});assert.equal(await page.locator('#syncState').textContent(),'Recovery needed');assert.equal(await page.evaluate(KEY=>localStorage.getItem(KEY),KEY),bad);
    await page.locator('#startWaterTest').tap();await page.locator('#fc').fill('6.7');await page.locator('#chemistryForm button[type="submit"]').tap();assert.equal(await page.locator('#fc').inputValue(),'6.7');assert.equal(await page.evaluate(KEY=>localStorage.getItem(KEY),KEY),bad);
    assert.ok(await page.evaluate(()=>document.body.classList.contains('history-recovery')));assert.deepEqual(writes,[]);
    await page.screenshot({path:path.join(root,'artifacts/browser',engine+'-history-protected-'+(remote?'github':'device')+'.png')});
    if(remote){await page.waitForFunction(()=>!!historyRecoveryCandidate);await page.evaluate(()=>{session=null;});}
    await page.locator(remote?'#recoverHistoryGithub':'#recoverHistoryLocal').tap();await page.waitForFunction(()=>!SpaHistoryStorage.status().blocked);
    assert.equal(await page.locator('#fc').inputValue(),'6.7','Recovery preserves an unsaved form draft');assert.equal(await page.evaluate(()=>read().length),journey.events.length);
    assert.ok(await page.evaluate(({KEY,bad})=>Object.keys(localStorage).some(k=>k.startsWith(KEY+'_damaged_')&&localStorage.getItem(k)===bad),{KEY,bad}));
    assert.deepEqual(writes,[],'Preparing/restoring the saved snapshot does not itself write remote history');
    await page.screenshot({path:path.join(root,'artifacts/browser',engine+'-history-recovered-'+(remote?'github':'device')+'.png')});
    assert.deepEqual(errors,[]);
    console.log('PASS '+engine+': '+(remote?'GitHub':'device')+' recovery, reload protection, draft retained, exact damaged copy, no premature sync or remote writes');
   }finally{await context.close();}
  }}finally{await browser.close();}
 }
})().catch(e=>{console.error(e);process.exitCode=1});
