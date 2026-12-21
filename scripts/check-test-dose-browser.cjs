// Owner phone interactions on synthetic data only; all network calls intercepted.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),engines=require('playwright');
const root=path.join(__dirname,'..'),html=fs.readFileSync(path.join(root,'index.html'),'utf8');
(async()=>{
 for(const engine of (process.env.QA_BROWSER||'chromium,webkit').split(',')){
  assert.ok(['chromium','webkit'].includes(engine));const browser=await engines[engine].launch();
  try{
   const context=await browser.newContext({viewport:{width:393,height:852},isMobile:true,hasTouch:true,serviceWorkers:'block'}),page=await context.newPage(),errors=[],writes=[];
   page.on('pageerror',e=>errors.push(e.message));page.on('dialog',async d=>{errors.push(d.message());await d.dismiss()});
   await page.clock.install({time:new Date('2026-11-20T20:00:00Z')});
   await page.addInitScript(()=>{localStorage.setItem('j365_v1_migrated','1');localStorage.setItem('j365_spa_events_v2','[]');});
   await context.route('**/*',route=>{
    const req=route.request(),u=new URL(req.url());assert.equal(u.origin,'https://spa.test');if(req.method()!=='GET')writes.push(u.pathname);
    if(u.pathname==='/')return route.fulfill({body:html,contentType:'text/html'});
    if(u.pathname.startsWith('/assets/'))return route.fulfill({path:path.join(root,u.pathname)});
    return route.fulfill({status:401,json:{error:'Synthetic local-only test'}});
   });
   await page.goto('https://spa.test/');await page.locator('[data-tab="chemistry"]').tap();
   assert.equal(await page.evaluate(()=>appHasUnsavedWork()),false);
   assert.equal(await page.locator('#chemistryForm').isVisible(),false,'Overview has no empty form or Save bar');
   await page.locator('#quickLogDose').tap();await page.evaluate(()=>document.getElementById('quickLogDose').click());assert.equal(await page.locator('#doses .dose-row').count(),1);assert.equal(await page.locator('#doses [data-dose-role="bleach"]').evaluate(el=>el===document.activeElement),true,'First-time dose opens on product buttons without a keypad');
   assert.equal(await page.locator('#entryMeasurements').isVisible(),false,'Dose only opens directly to actual addition controls');
   const clock=async(date,time)=>{
    const d=await date.boundingBox(),t=await time.boundingBox();
    assert.ok(d&&t&&d.x+d.width<=t.x&&t.x+t.width<=393&&Math.abs(d.y-t.y)<2,'Date and time visible side by side');
   };
   await clock(page.locator('#doses .doseDate'),page.locator('#doses .doseTime'));
   await page.locator('#doses .doseDate').fill('2026-11-19');
   await page.locator('#doses .doseTime').fill('22:15');
   for(const field of ['.product','.unit'])assert.ok((await page.locator('#doses '+field).boundingBox()).height>=44,'Native dose selectors retain phone-sized touch targets');
   await page.locator('#doses .amount').fill('.333');await page.locator('#doses .unit').selectOption('cup');
   if(await page.locator('#mobileInputDone').isVisible())await page.locator('#mobileInputDone').tap();
   await page.locator('#doses .dose-row').scrollIntoViewIfNeeded();await page.screenshot({path:path.join(root,'artifacts/browser',engine+'-entry-dose-only.png')});
   const save=page.locator('#chemistryForm button[type="submit"]');assert.equal(await save.textContent(),'Save dose');await save.tap();
   assert.equal(await page.evaluate(()=>read().filter(e=>e.type==='chemical_addition').length),1);assert.equal(await page.evaluate(()=>read().filter(e=>e.type==='chemistry').length),0);
   assert.equal(await page.evaluate(()=>read()[0].timestamp),'2026-11-19T22:15');
   assert.equal(await page.locator('#chemistryForm').isVisible(),false);
   await page.locator('#startWaterTest').tap();const firstField=await page.locator('#fc').boundingBox();assert.ok(firstField.y>0&&firstField.y+firstField.height<600,'Test fields are immediately visible on a phone');
   await clock(page.locator('#measurement-date'),page.locator('#measurement-time'));
   assert.equal(await page.locator('#measurement-date').inputValue(),'2026-11-20');
   await page.screenshot({path:path.join(root,'artifacts/browser',engine+'-measurement-date.png')});
   await page.locator('#fc').fill('1.8');await page.locator('#closeWaterEntry').tap();assert.equal(await page.locator('#fc').inputValue(),'1.8');assert.equal(await page.locator('#waterEntryResume').isVisible(),true);
   await page.locator('#waterEntryResume').tap();await page.goBack();await page.waitForFunction(()=>document.getElementById('chemistryForm').hidden);assert.equal(await page.locator('#fc').inputValue(),'1.8','Native Back retains unsaved readings');await page.locator('#waterEntryResume').tap();
   await page.locator('#useBleach').scrollIntoViewIfNeeded();
   assert.match(await page.locator('.dose-goal').first().textContent(),/FC 1.8 →/);
   await page.screenshot({path:path.join(root,'artifacts/browser',engine+'-entry-goal.png')});
   await page.locator('#useBleach').tap();
   assert.equal(await page.locator('#actualDoseAdded').isChecked(),false);
   assert.ok(await page.locator('.dose-origin').isVisible());
   await page.locator('#calculatedDoseConfirm [data-common-dose]').nth(1).tap();
   assert.equal(await page.locator('#calculatedActualAmount').inputValue(),String(1/3));
   assert.equal(await page.locator('#actualDoseAdded').isChecked(),false);
   await page.locator('#calculatedActualAmount').fill('.5');await page.locator('#calculatedActualUnit').selectOption('cup');
   try{await page.locator('#actualDoseAdded').tap();assert.equal(await page.locator('#actualDoseAdded').isChecked(),true);}catch(error){console.error('Checkbox hit-test state',await page.evaluate(()=>{const e=document.getElementById('actualDoseAdded'),r=e.getBoundingClientRect();return {rect:{x:r.x,y:r.y,width:r.width,height:r.height},scroll:scrollY,viewport:{w:innerWidth,h:innerHeight,offset:visualViewport?.offsetTop},active:document.activeElement?.id,hit:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.tagName,body:document.body.className}}));await page.screenshot({path:path.join(root,'artifacts/browser',engine+'-entry-checkbox-failure.png')});throw error;}if(await page.locator('#mobileInputDone').isVisible())await page.locator('#mobileInputDone').tap();
   assert.equal(await save.textContent(),'Save test + dose');assert.equal(await page.evaluate(()=>read().length),1,'Calculation/confirmation alone cannot record');
   await page.locator('#calculatedDoseConfirm').scrollIntoViewIfNeeded();await page.screenshot({path:path.join(root,'artifacts/browser',engine+'-entry-test-dose.png')});
   await save.tap();const saved=await page.evaluate(()=>read());assert.equal(saved.filter(e=>e.type==='chemical_addition').length,2);assert.equal(saved.filter(e=>e.type==='chemistry').length,1);
   const dose=saved.filter(e=>e.type==='chemical_addition').at(-1);assert.equal(dose.amount,.5);assert.equal(dose.unit,'cup');assert.ok(dose.calculation.suggested_amount>0);assert.equal(await page.locator('#calculatedActualAmount').count(),0);
   assert.match(await page.locator('#appSaveNotice').textContent(),/Saved 1 test \+ 1 dose/);
   assert.match(await page.locator('#appSaveNotice').textContent(),/½ cup 7.5% liquid bleach/);
   await page.locator('#undoLastSave').tap();assert.equal(await page.evaluate(()=>activeEvents().length),1,'Undo reverses the whole test+dose batch');
   await page.locator('#quickLogDose').tap();
   await page.locator('#doses [data-common-dose]').nth(1).tap();
   await save.tap();
   const actual=await page.evaluate(()=>activeEvents().at(-1));
   assert.equal(actual.amount,1/3);assert.equal(actual.unit,'cup');assert.equal(actual.type,'chemical_addition');
   assert.match(await page.locator('#appSaveNotice').textContent(),/⅓ cup/);
   await page.locator('#quickLogDose').tap();
   await page.locator('[data-dose-role="acid"]').tap();
   await page.locator('[data-solid-portion]').nth(1).tap();
   assert.equal(await page.evaluate(()=>activeEvents().length),2);
   await save.tap();
   const acid=await page.evaluate(()=>activeEvents().at(-1));
   assert.deepEqual([acid.product_profile.id,acid.amount,acid.unit],['legacy-acid',2,'tbsp']);
   assert.equal(await page.evaluate(()=>activeEvents().length),3);
   await page.setViewportSize({width:852,height:393});await page.locator('#quickLogDose').tap();
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'No horizontal overflow in landscape');
   await page.screenshot({path:path.join(root,'artifacts/browser',engine+'-entry-landscape.png')});
   assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
   console.log('PASS '+engine+': phone dose-only/test+dose, actual checkbox, units, single Save, atomic Undo, portrait/landscape and no remote writes');
   await context.close();
  }finally{await browser.close();}
 }
})().catch(e=>{console.error(e);process.exitCode=1});
