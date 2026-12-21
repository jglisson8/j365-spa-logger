// Synthetic current-fill/sample/dose fixtures only. Never access production data.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),engines=require('playwright');
const root=path.join(__dirname,'..'),html=fs.readFileSync(path.join(root,'index.html'),'utf8'),base=require('../tests/fixtures/forecast-journeys.cjs').find(j=>j.id==='steady-water');
const events=[...base.events,...[8,9].map(day=>({id:'recent-bleach-'+day,type:'chemical_addition',fill_cycle_id:'qa-fill',timestamp:'2026-11-0'+day+'T10:00',product:'7.5% liquid bleach',amount:1/3,unit:'cup'}))];
(async()=>{
 for(const engine of (process.env.QA_BROWSER||'chromium,webkit').split(',')){
  assert.ok(['chromium','webkit'].includes(engine));const browser=await engines[engine].launch();
  try{
   const context=await browser.newContext({viewport:{width:393,height:852},isMobile:true,hasTouch:true,serviceWorkers:'block'}),page=await context.newPage(),errors=[],writes=[];
   page.on('pageerror',e=>errors.push(e.message));page.on('dialog',async d=>{errors.push(d.message());await d.dismiss()});
   await page.clock.install({time:new Date(base.now)});
   await page.addInitScript(events=>{localStorage.setItem('j365_v1_migrated','1');localStorage.setItem('j365_spa_events_v2',JSON.stringify(events));},events);
   await context.route('**/*',route=>{const req=route.request(),u=new URL(req.url());assert.equal(u.origin,'https://spa.test');if(req.method()!=='GET')writes.push(u.pathname);if(u.pathname==='/')return route.fulfill({body:html,contentType:'text/html'});if(u.pathname.startsWith('/assets/'))return route.fulfill({path:path.join(root,u.pathname)});return route.fulfill({status:401,json:{error:'Synthetic local-only test'}});});
   await page.goto('https://spa.test/');await page.locator('[data-tab="chemistry"]').tap();
   assert.equal(await page.locator('.right-now-tile').count(),3);
   assert.match(await page.locator('[data-current-parameter="ph"] .sample-age').textContent(),/15 min ago/);
   assert.match(await page.locator('#nextActions').textContent(),/enjoy the tub/i);
   assert.equal(await page.locator('#waterOutlook').count(),1,'Water dashboard shows the upcoming outlook');
   const original=await page.evaluate(()=>localStorage.getItem('j365_spa_events_v2'));
   await page.evaluate(()=>{
    write([...activeEvents(),{id:'poor-clarity',type:'chemistry',fill_cycle_id:'qa-fill',timestamp:SpaTime.input(Date.now()-60000),ph:7.5,water_appearance:'cloudy'}]);render();
   });
   assert.match(await page.locator('#nextActions').innerText(),/FC forecast less reliable/);
   assert.doesNotMatch(await page.locator('#nextActions').innerText(),/enjoy the tub/i);
   assert.equal(await page.locator('#soakPlanner').count(),0);
   assert.equal(await page.locator('#waterOutlook').count(),1);
   await page.evaluate(()=>{
    const sample=(hours,fc_ppm)=>({id:'recovery-test-'+hours,type:'chemistry',fill_cycle_id:'qa-fill',timestamp:SpaTime.input(Date.now()-hours*3600000),fc_ppm,water_appearance:'cloudy'});
    write([...activeEvents().filter(e=>e.timestamp<"2026-11-10T13:00"),sample(3,8),{...sample(1,2),water_appearance:'clear',cc_ppm:.5}]);render();
   });
   assert.match(await page.locator('#nextActions').innerText(),/Water appearance: Clear · Chlorine demand: Elevated/);
   assert.doesNotMatch(await page.locator('#nextActions').innerText(),/cloudy/i);
   const demand=await page.evaluate(()=>excessDemandText(fcProjection(activeEvents(),Date.now())));
   assert.match(demand,/12 h/);
   assert.ok((await page.locator('#waterOutlook').innerText()).includes(demand));
   await page.locator('[data-tab="trends"]').tap();
   const recovery=page.locator('#trendCharts .water-recovery');
   await recovery.waitFor({timeout:5000});
   assert.match(await recovery.innerText(),/Recovery half-life ≈.*normal ≈/);
   assert.match(await recovery.innerText(),/Water appearance: Clear · Chlorine demand: Elevated/);
   await page.locator('#trendCharts [data-expand-chart="fc_ppm"]').tap({timeout:5000});
   assert.equal(await page.locator('#expandedChart .water-recovery').innerText(),await recovery.innerText());
   assert.match(await page.locator('#expandedChart .trend-stats-panel').textContent(),/1 recent FC interval/);
   assert.ok((await page.locator('#expandedChart .trend-stats-panel').textContent()).includes(demand));
   await page.screenshot({path:path.join(root,'artifacts',engine+'-recovery-detail.png')});
   await page.locator('#closeChart').tap();
   await page.locator('[data-tab="chemistry"]').tap();
   await page.evaluate(records=>{write(JSON.parse(records));render();},original);
   const planner=page.locator('#soakPlanner');
   for(const high of [true,false]){
    await page.evaluate(({original,high})=>{
     const records=JSON.parse(original);
     records.push({id:'planner-test',type:'chemistry',fill_cycle_id:'qa-fill',timestamp:SpaTime.input(Date.now()-60000),fc_ppm:high?10.5:0.5});
     write(records);render();
    },{original,high});
    assert.equal(await planner.count(),1,'Retain planner outside FC targets');
    assert.match(await planner.locator('summary').innerText(),high?/Soak outlook.*above 10 ppm/i:/Soak outlook.*below 1 ppm/i);
    await planner.locator('summary').tap();
    await planner.locator('[aria-live]').filter({hasText:/ppm/}).waitFor({timeout:3000});
    assert.equal(await planner.locator('[data-party]').count(),high?3:0);
    if(high){
     await page.screenshot({path:path.join(root,'artifacts/browser',engine+'-high-fc-planner.png')});
     await planner.locator('select').selectOption({index:2});
     assert.doesNotMatch(await planner.locator('[aria-live]').innerText(),/above 10 ppm/i);
     assert.match(await planner.innerText(),/retest/i);
    }
    await planner.locator('summary').tap();
    await page.locator('[data-tab="soak"]').tap();
    assert.match(await page.locator('#soakFcPreview').innerText(),high?/above 10 ppm/i:/below 1 ppm/i);
    await page.locator('[data-tab="chemistry"]').tap();
   }
   await page.evaluate(original=>{localStorage.setItem('j365_spa_events_v2',original);render();window.scrollTo(0,0);},original);
   assert.equal(await planner.count(),1,'Offer a read-only soak forecast');
   await planner.locator('summary').tap();
   await planner.locator('[data-party="1"]').waitFor({timeout:3000});
   const capacities=()=>planner.locator('[data-party]').allTextContents();
   const showered=await capacities();
   assert.equal(showered.length,3);
   await planner.locator('input[type=checkbox]').tap();
   assert.notDeepEqual(await capacities(),showered);
   await planner.locator('select').selectOption({index:1});
   assert.notDeepEqual(await capacities(),showered);
   await planner.locator('select').selectOption('custom');
   await planner.locator('[type=datetime-local]').fill('2026-11-10T17:35');
   await planner.locator('[type=datetime-local]').dispatchEvent('change');
   assert.equal((await capacities()).length,3);
   assert.ok(await planner.locator('.party-times').evaluate(n=>n.getBoundingClientRect().bottom<=document.querySelector('.tabs').getBoundingClientRect().top));
   await page.screenshot({path:path.join(root,'artifacts/browser',engine+'-soak-outlook.png')});
   await planner.locator('summary').tap();
   await page.locator('[data-tab="soak"]').tap();
   const preview=page.locator('#soakFcPreview');
   assert.match(await preview.innerText(),/FC.*≈/);
   const solo=await preview.innerText();
   await page.screenshot({path:path.join(root,'artifacts/browser',engine+'-soak-preview.png')});
   await page.locator('[aria-label="Bathers"] [data-choice="2"]').tap();
   assert.notEqual(await preview.innerText(),solo);
   await page.locator('[data-soak-mode="aerate"]').tap();
   assert.ok(await preview.isHidden());
   await page.locator('[data-soak-mode="soak"]').tap();
   await page.locator('[data-tab="chemistry"]').tap();
   assert.equal(await page.evaluate(()=>localStorage.getItem('j365_spa_events_v2')),original);
   assert.doesNotMatch(await page.locator('#waterOutlook').innerText(),/target in ≈/i);
   assert.equal(await page.locator('[data-outlook-chart]').count(),3);
   for(const key of ['fc_ppm','ph','ta_ppm']){
    const cell=page.locator('[data-outlook="'+key+'"] tr:first-child td').last();
    const label=await cell.innerText();
    if(label==='—')continue;
    await cell.tap();
    await page.waitForTimeout(250);
    const view=await page.evaluate(key=>{
     const id='expandedChart-'+key,meta=chartInspection.get(id);
     return {start:meta.start,end:meta.end,at:chartPins.get(id),expected:dashboardTimes(Date.now())[1][1],now:Date.now()};
    },key);
    assert.ok(Math.abs(view.start-view.now+24*3600000)<60000);
    assert.ok(Math.abs(view.end-view.now-48*3600000)<60000);
    assert.equal(view.at,view.expected);
    if(key==='fc_ppm'){
     assert.equal(await page.locator('#expandedChart [data-outlook-crossing]').count(),1);
     await page.screenshot({path:path.join(root,'artifacts/browser',engine+'-outlook-detail.png')});
    }
    assert.ok((await page.locator('#expandedChart [data-chart-readout]').innerText()).includes(label.replace('*','')));
    assert.equal(await page.locator('#expandedChart [data-inspection-marker]').count(),1);
    await page.locator('#closeChart').tap();
    await page.waitForFunction(()=>!history.state?.spaDialog);
   }
   await page.locator('[data-outlook-chart="fc_ppm"]').tap();
   assert.ok(await page.locator('#chartViewer').isVisible());
   assert.match(await page.locator('#expandedChart .chart-targets').textContent(),/Lower target in ≈/);
   await page.locator('#closeChart').tap();
   await page.waitForFunction(()=>!history.state?.spaDialog);
   assert.equal(await page.locator('#recentWaterActivity time').count(),2);
   assert.doesNotMatch(await page.locator('#recentWaterActivity').textContent(),/\.\d{5,}/);
   assert.deepEqual(await page.evaluate(()=>dashboardTimes(SpaTime.parse('2026-10-31T20:00')).map(([,at])=>SpaTime.input(at))),['2026-11-01T08:00','2026-11-01T20:00']);
   assert.deepEqual(await page.evaluate(()=>dashboardTimes(SpaTime.parse('2026-03-07T19:59')).map(([,at])=>SpaTime.input(at))),['2026-03-07T20:00','2026-03-08T08:00']);
   assert.ok(await page.evaluate(()=>{
    const now=Date.now(),p=balanceProjection(activeEvents(),'ph',now);
    return [{blocked:true},{ph_model_limit:{value:9}},{current:null},{forecast_stop:now}].every(change=>
     dashboardForecast({...p,...change},'ph',{id:'test'},dashboardTimes(now),now).cells.every(v=>v==='—'));
   }));
   for(const key of ['fc_ppm','ph','ta_ppm']){
    const expected=await page.evaluate(key=>{
     const e=activeEvents(),p=key==='fc_ppm'?fcProjection(e):balanceProjection(e,key);
     return [chartThresholdSummary(p,key),chartProjectionValue(p,SpaTime.parse('2026-11-10T20:00'))];
    },key);
    const row=page.locator('[data-outlook="'+key+'"]');
    if(expected[0].includes('target in')){
     assert.equal(await row.locator('.outlook-timing td').getAttribute('title'),expected[0]);
     const timing=(await row.innerText()).replace(/\s+/g,' ');
     assert.match(timing,key==='fc_ppm'?/Expected below target tomorrow around 1 PM\*/:/Expected above target tomorrow around 12 PM/);
    }
    assert.ok((await row.textContent()).includes('≈'+expected[1].toFixed(key==='ta_ppm'?0:key==='ph'?2:1)));
   }
   assert.deepEqual(await page.evaluate(()=>{
    const now=SpaTime.parse('2026-03-07T19:00');
    return ['2026-03-07T19:08','2026-03-07T23:57','2026-03-08T09:02','2026-03-09T12:31'].map(s=>forecastClock(SpaTime.parse(s),now).replace(/\s+/g,' '));
   }),['within 15 min','today near midnight','tomorrow around 9 AM','Mar 9 around 12:30 PM']);
   for(const width of [360,393]){
    await page.setViewportSize({width,height:740});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    for(const id of ['startWaterTest','quickLogDose'])assert.ok(await page.evaluate(id=>{
     const b=document.getElementById(id).getBoundingClientRect();
     return b.top>=0&&b.bottom<document.querySelector('.tabs').getBoundingClientRect().top;
    },id));
   }
   await page.setViewportSize({width:393,height:852});
   await page.clock.runFor(60000);assert.match(await page.locator('[data-current-parameter="ph"] .sample-age').textContent(),/16 min ago/,'Visible current values and test ages refresh without a manual reload');
   await page.locator('#nextActions').scrollIntoViewIfNeeded();await page.screenshot({path:path.join(root,'artifacts/browser',engine+'-quick-care-values.png')});
   await page.locator('[data-tab="trends"]').tap();
   await page.waitForFunction(()=>document.querySelector('#trendCharts .chart-targets'));
   const compact=(await page.locator('#trendCharts .chart-targets').allTextContents()).join(' ').replace(/\s+/g,' ');
   assert.match(compact,/Expected below target tomorrow around 1 PM \(extrapolated\)/);
   assert.match(compact,/Expected above target tomorrow around 12 PM/);
   await page.locator('[data-tab="chemistry"]').tap();
   await page.locator('#recentWaterActivity button').tap();
   assert.equal(await page.locator('#tab-history').isVisible(),true);
   await page.locator('[data-tab="chemistry"]').tap();
   const before=await page.evaluate(()=>localStorage.getItem('j365_spa_events_v2'));
   await page.locator('[data-current-parameter="ph"]').tap();assert.equal(await page.locator('#chartViewer').evaluate(el=>el.open),true);assert.ok(await page.locator('#expandedChart svg').count());await page.evaluate(()=>chartViewer.close());
   await page.locator('#quickLogDose').tap();const row=page.locator('#doses .dose-row');
   assert.ok(await page.evaluate(()=>document.activeElement.matches('[data-dose-shortcut]')),'A repeat dose opens without summoning the keyboard');
   await row.locator('[data-dose-shortcut]').first().tap();
   assert.equal(await row.locator('.fraction-label').innerText(),'⅓');
   assert.equal(await row.locator('[data-dose-shortcut]').first().getAttribute('aria-pressed'),'true');
   assert.equal(await row.locator('.amount').inputValue(),String(1/3));assert.equal(await row.locator('.unit').inputValue(),'cup');assert.equal(await page.evaluate(()=>localStorage.getItem('j365_spa_events_v2')),before);
   await row.scrollIntoViewIfNeeded();await page.screenshot({path:path.join(root,'artifacts/browser',engine+'-quick-care-shortcuts.png')});
   await row.locator('.product').selectOption('Leisure Time Spa Down');assert.equal(await row.locator('[data-dose-shortcut]').count(),0);
   assert.equal(await row.locator('.amount').inputValue(),'');
   await row.locator('[data-solid-portion]').nth(1).tap();
   assert.match(await row.locator('.dose-effect').textContent(),/TA ≈−.*pH ↓/);
   await row.locator('[data-dose-role="baking"]').tap();
   assert.equal(await row.locator('.amount').inputValue(),'');
   await row.locator('[data-solid-portion]').nth(2).tap();
   assert.equal(await row.locator('.unit').inputValue(),'tbsp');
   assert.match(await row.locator('.dose-effect').textContent(),/TA ≈\+/);
   await page.setViewportSize({width:852,height:393});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   assert.equal(await page.evaluate(()=>localStorage.getItem('j365_spa_events_v2')),before);assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
   // Isolated synthetic follow-up with the same review a real retest freezes.
   await page.setViewportSize({width:393,height:852});
   await page.locator('#closeWaterEntry').tap();
   const frozen=await page.evaluate(()=>{
    const prefix=[...activeEvents(),{id:'compare-bleach',type:'chemical_addition',fill_cycle_id:'qa-fill',timestamp:'2026-11-10T16:01',product:'7.5% liquid bleach',amount:1/3,unit:'cup'}];
    const test={id:'compare-fc',type:'chemistry',fill_cycle_id:'qa-fill',timestamp:'2026-11-10T16:15',fc_ppm:6.8};
    test.forecast_review=automaticForecastReview(test,prefix);
    write([...prefix,test]);render();
    return {expected:test.forecast_review.parameters.fc_ppm.predicted.toFixed(1),records:JSON.stringify(read())};
   });
   await page.locator('[data-tab="history"]').tap();
   await page.locator('[data-history-category="additions"]').tap();
   await page.locator('[data-history-id="compare-bleach"] summary').tap();
   const comparison=await page.locator('#historySheetBody .dose-results').innerText();
   assert.match(await page.locator('#historySheet h2').innerText(),/⅓ cup/);
   assert.ok(comparison.includes('≈'+frozen.expected+' ppm'));
   assert.match(comparison,/Measured 6.8 ppm/);assert.match(comparison,/Measured − forecast/);
   // Let the native modal settle before capture and exercise the phone tap.
   await page.locator('#historySheet').evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished)));
   await page.screenshot({path:path.join(root,'artifacts/browser',engine+'-history-comparison.png')});
   assert.equal(await page.evaluate(()=>JSON.stringify(read())),frozen.records);
   const close=page.locator('#historySheet .sheet-close');
   await page.waitForFunction(()=>{
    const button=document.querySelector('#historySheet .sheet-close'),r=button.getBoundingClientRect();
    return button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
   },null,{timeout:2000});
   await close.tap({timeout:2000});
   assert.ok(await page.locator('#historySheet').isHidden());
   await page.waitForFunction(()=>!history.state?.spaDialog);
   await page.evaluate(original=>{localStorage.setItem('j365_spa_events_v2',original);render();},original);
   await page.locator('[data-tab="soak"]').tap();
   await page.locator('#soakForm [type=submit]').tap();
   const outlook=page.locator('#savedSoakOutlook');
   await outlook.waitFor({timeout:3000});
   assert.match(await outlook.innerText(),/FC at finish.*≈/);
   assert.match(await outlook.innerText(),/Soak demand/);
   assert.ok(await preview.isHidden());
   assert.ok(await outlook.evaluate(n=>n.scrollWidth<=n.clientWidth+1&&n.getBoundingClientRect().bottom<document.querySelector('.tabs').getBoundingClientRect().top));
   await page.screenshot({path:path.join(root,'artifacts/browser',engine+'-saved-soak.png')});
   await page.locator('#undoLastSave').tap();
   assert.ok(await outlook.isHidden());
   assert.ok(await preview.isVisible());
   assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
   console.log('PASS '+engine+': current-value tiles, sample ages, all-clear guidance, direct pH trend, exact recent-dose shortcut, product isolation and no writes');await context.close();
  }finally{await browser.close();}
 }
})().catch(e=>{console.error(e);process.exitCode=1});
