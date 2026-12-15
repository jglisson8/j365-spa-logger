// Isolated startup/auth display checks only; no real OAuth or private requests.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),engines=require('playwright');
const root=path.join(__dirname,'..'),html=fs.readFileSync(path.join(root,'index.html'),'utf8'),KEY='j365_spa_events_v2',records=JSON.stringify([{id:'signin-retained-note',type:'note',timestamp:'2026-12-10T12:00',notes:'Synthetic saved record'}]);
(async()=>{
 for(const engine of (process.env.QA_BROWSER||'chromium,webkit').split(',')){
  assert.ok(['chromium','webkit'].includes(engine));const browser=await engines[engine].launch();
  try{for(const scenario of ['signed-out','pending','pages','guest','startup-error','script-error','bound-label']){
   const origin=scenario==='pages'?'https://jglisson8.github.io':'https://j365-spa-sync.jglisson8.workers.dev',url=origin+(scenario==='guest'?'/guest':'/');
   const context=await browser.newContext({viewport:{width:393,height:852},isMobile:true,hasTouch:true,serviceWorkers:'block'}),page=await context.newPage(),errors=[],alerts=[],writes=[];
   page.on('pageerror',e=>errors.push(e.message));page.on('dialog',async d=>{alerts.push(d.message());await d.dismiss()});await page.clock.install({time:new Date('2026-12-11T20:00:00Z')});
   await page.addInitScript(({KEY,records,scenario})=>{localStorage.setItem('j365_v1_migrated','1');localStorage.setItem(KEY,records);if(['pages','guest'].includes(scenario))localStorage.setItem('j365_owner_signed_in_v1','1');},{KEY,records,scenario});
   const interrupted=['startup-error','script-error'].includes(scenario);
   const shell=scenario==='startup-error'?html.replace('setupUiPerformance();','throw Error("Synthetic startup interruption");'):scenario==='script-error'?html.replace("const APP_VERSION=","const ="):scenario==='bound-label'?html.replace('setupUiPerformance();',`const originalBoundContext=actionContext;actionContext=function(...args){const c=originalBoundContext(...args);c.fill='synthetic-guidance-fill';c.limits.ph={lower:7.2,upper:7.8};c.limits.ta_ppm={lower:100,upper:150};c.facts.fc_ppm={kind:'unknown',value:null};c.facts.ph={kind:'unknown',value:null,ph_model_limit:{value:9,last_measured_bound:true}};c.facts.ta_ppm={kind:'estimate',value:79,lo:79,hi:79};return c};phModelLimitText=()=> '≈9+ · Last measured: 8+';setupUiPerformance();`):html;
   await context.route('**/*',route=>{const req=route.request(),u=new URL(req.url());assert.equal(u.origin,origin);if(req.method()!=='GET')writes.push(u.pathname);if(u.pathname==='/'||u.pathname==='/guest')return route.fulfill({body:shell,contentType:'text/html'});if(u.pathname.startsWith('/assets/'))return route.fulfill({path:path.join(root,u.pathname)});if(scenario==='pending'&&u.pathname==='/api/me')return;return route.fulfill({status:401,json:{error:'Isolated signed-out session'}});});
   try{
    await page.goto(url);const label=page.locator('#appSignInLabel'),link=page.locator('#appSyncLink');
    if(interrupted){
     const fallback=page.locator('#startupSignIn');await fallback.waitFor({state:'visible'});assert.equal(await fallback.textContent(),'Sign in with GitHub');assert.equal(await fallback.getAttribute('href'),'/auth/start');assert.ok((await fallback.boundingBox()).height>=44);
     assert.equal(await page.locator('#appSyncLink').count(),0);assert.match(await page.locator('#startupConnectionNotice').textContent(),/setup did not finish/);assert.equal(await page.locator('#identity').textContent(),'Connection not established');
     await page.screenshot({path:path.join(root,'artifacts/browser',engine+'-connection-'+scenario+'.png')});
     // With a parse failure no tab controller exists, so raw form panels remain
     // hidden. Exercise the fallback's native input listener directly in that
     // case; runtime-interrupted startup still uses real touch/field interaction.
     if(scenario==='script-error')await page.evaluate(()=>{const f=document.getElementById('fc');f.value='2.7';f.dispatchEvent(new Event('input',{bubbles:true}));});else await page.locator('#fc').fill('2.7');
     const blocked=await page.evaluate(()=>{let blocked;const a=document.getElementById('startupSignIn');a.addEventListener('click',e=>{blocked=e.defaultPrevented;e.preventDefault()},{once:true});a.click();return blocked;});assert.equal(blocked,true);assert.match(alerts.at(-1),/Save or finish/);assert.equal(await page.locator('#fc').inputValue(),'2.7');assert.equal(errors.length,1,'Only the injected interruption is expected');
    }
    else if(scenario==='guest'){assert.equal(await label.isVisible(),false,'Guests must not be offered owner OAuth');assert.equal(await page.locator('#startupSignIn').isVisible(),false);}
    else{
     await label.waitFor({state:'visible'});assert.equal(await label.textContent(),scenario==='pages'?'Open secure app':'Sign in with GitHub');assert.equal(await link.getAttribute('href'),scenario==='pages'?'https://j365-spa-sync.jglisson8.workers.dev/':'/auth/start');assert.ok((await link.boundingBox()).height>=44);
     if(scenario==='pending')assert.match(await page.locator('#identity').textContent(),/Checking secure connection/);
     if(scenario==='bound-label'){
      assert.equal(await page.locator('#waterOutlook').count(),0,'No fabricated outlook for unavailable projections');
      assert.ok(await page.evaluate(()=>document.getElementById('quickLogDose').getBoundingClientRect().bottom<document.querySelector('.tabs').getBoundingClientRect().top),'Multiple alerts cannot bury logging controls');
      assert.equal(await page.locator('.right-now-tile').count(),3);assert.equal(await page.locator('[data-current-parameter="ph"] .estimate-value').textContent(),'pH: ≈9+ · Last measured: 8+');assert.ok(await page.locator('#pwaStatus').count(),'Startup reaches update controls');
      const cards=page.locator('#nextActions > .action-card');assert.equal(await cards.count(),2);assert.match(await cards.nth(0).textContent(),/Test FC/);assert.match(await cards.nth(1).textContent(),/Test pH/);
      for(const key of ['ph','ta_ppm']){const alert=page.locator('[data-action-alert="'+key+'"]');assert.equal(await alert.isVisible(),true);assert.equal(await alert.locator('xpath=ancestor::details').count(),0);}
      await cards.nth(1).scrollIntoViewIfNeeded();await page.screenshot({path:path.join(root,'artifacts/browser',engine+'-upfront-fc-ph-ta.png')});
     }
     const clickResult=()=>page.evaluate(()=>{let blocked;const link=document.getElementById('appSyncLink');link.addEventListener('click',e=>{blocked=e.defaultPrevented;e.preventDefault()},{once:true});link.click();return blocked;});
     assert.equal(await clickResult(),false,'An untouched entry can sign in');
     await page.screenshot({path:path.join(root,'artifacts/browser',engine+'-connection-'+scenario+'.png')});
     await page.locator('#startWaterTest').tap();await page.locator('#fc').fill('2.7');await page.locator('#closeWaterEntry').tap();assert.equal(await clickResult(),true);assert.match(alerts.at(-1),/Save or finish/);assert.equal(await page.locator('#fc').inputValue(),'2.7');
    }
    assert.equal(await page.evaluate(KEY=>window.localStorage.getItem(KEY),KEY),records,'Persistent owner records remain untouched, including while guest mode uses isolated memory');assert.deepEqual(writes,[]);if(!interrupted)assert.deepEqual(errors,[]);
    console.log('PASS '+engine+': '+scenario+' connection action, safe origin/guest behavior, draft guard and saved-data preservation');
   }finally{await context.close();}
  }}finally{await browser.close();}
 }
})().catch(e=>{console.error(e);process.exitCode=1});
