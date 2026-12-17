// Real mobile browser release checks. Every request is intercepted; no live data.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),engines=require('playwright'),journeys=require('../tests/fixtures/forecast-journeys.cjs');
const root=path.join(__dirname,'..'),html=fs.readFileSync(path.join(root,'index.html'),'utf8'),names=(process.env.QA_BROWSER||'chromium,webkit').split(','),out=path.join(root,'artifacts','browser');
fs.mkdirSync(out,{recursive:true});
(async()=>{
 for(const name of names){
  assert.ok(['chromium','webkit'].includes(name),'Supported release browser');
  const browser=await engines[name].launch();
  try{for(const journey of journeys){
   const context=await browser.newContext({viewport:{width:393,height:852},isMobile:true,hasTouch:true,serviceWorkers:'block'}),page=await context.newPage(),errors=[],writes=[],unexpected=[];
   page.on('pageerror',e=>errors.push(e.message));page.on('dialog',async d=>{errors.push(d.message());await d.dismiss()});
   await page.clock.install({time:new Date(journey.now)});
   await page.addInitScript(events=>{localStorage.setItem('j365_spa_events_v2',JSON.stringify(events));localStorage.setItem('j365_v1_migrated','1');},journey.events);
   await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());if(req.method()!=='GET')writes.push(url.pathname);
    if(url.origin!=='https://spa.test'){unexpected.push(url.origin);return route.abort();}
    if(url.pathname==='/')return route.fulfill({body:html,contentType:'text/html'});
    if(['/assets/icon-192.png','/assets/icon-512.png','/assets/spa-mountain-logo.png'].includes(url.pathname))return route.fulfill({path:path.join(root,url.pathname)});
    return route.fulfill({status:401,json:{error:'Isolated QA environment'}});
   });
   try{
    await page.goto('https://spa.test/');
    const stored=await page.evaluate(()=>JSON.stringify(read()));
    if(journey.actionAlerts){for(const key of journey.actionAlerts){const alert=page.locator('[data-action-alert="'+key+'"]');await alert.waitFor({state:'visible'});assert.equal(await alert.evaluate(n=>!!n.closest('details')),false,name+' review alert cannot be hidden by another parameter');}await page.screenshot({path:path.join(out,name+'-low-ta-next-steps.png')});}
    if(journey.id==='low-ta-with-bounded-ph-and-low-fc'){
     const review=page.locator('[data-review-fc]');
     assert.equal(await review.count(),1);
     assert.ok(await review.evaluate(b=>b.getBoundingClientRect().bottom<document.querySelector('.tabs').getBoundingClientRect().top));
     assert.doesNotMatch(await page.locator('#nextActions').innerText(),/Measure FC now|Go to field/);
     await review.tap();
     assert.equal(await page.locator('#fc').inputValue(),'');
     assert.equal(await page.locator('#actualDoseAdded').isChecked(),false);
     assert.match(await page.locator('.dose-origin').innerText(),/Saved FC 0.5/);
     await page.locator('#cancelActualDose').tap();
     await page.locator('#closeWaterEntry').tap();
     assert.equal(await page.evaluate(()=>JSON.stringify(read())),stored,'Review and cancel writes nothing');
    }
    for(const key of ['fc_ppm','ph','ta_ppm']){
     const expected=journey.expected[key],model=await page.evaluate(key=>{const p=key==='fc_ppm'?fcProjection(activeEvents()):balanceProjection(activeEvents(),key),f=actionContext(activeEvents()).facts[key],name={fc_ppm:'FC',ph:'pH',ta_ppm:'TA'}[key],text=[...document.querySelectorAll('.current-estimates .estimate-value')].find(n=>n.textContent.startsWith(name+':'))?.textContent??'';return {value:p.current,blocked:p.blocked,display:Number.isFinite(f.display_estimate)?f.display_estimate:f.kind!=='unknown'?f.value:null,home:text};},key);
     assert.equal(Number.isFinite(model.value),expected.numeric,name+' '+journey.id+' '+key+' forecast availability');
     if(expected.range)assert.ok(model.value>=expected.range[0]&&model.value<=expected.range[1],name+' '+journey.id+' '+key+' expected range');
     if(Number.isFinite(model.value))assert.ok(Number.isFinite(model.display)&&model.home.includes(model.display.toFixed(key==='ta_ppm'?0:1)),name+' '+journey.id+' '+key+' actual Home readout');
     if(journey.learningChecks!=null){const learning=await page.evaluate(key=>{const e=activeEvents(),p=key==='fc_ppm'?fcProjection(e):balanceProjection(e,key),u=key==='fc_ppm'?fcUncertainty(p,e):key==='ph'?phUncertainty(p,e):taUncertainty(p,e);return u.learning;},key);assert.equal(learning.checks,journey.learningChecks);assert.ok(learning.scale<1,name+' first-check range learning');}
    }
    // This is a touch/mobile journey. WebKit's emulated mouse hit-test can
    // reject the fixed navigation even on the published baseline; a real tap
    // still checks visibility, stability and hit-targets (no forced action).
    await page.locator('[data-tab="trends"]').tap();
    if(journey===journeys[0]){
     const cards=page.locator('#trendCharts .trend-card').first();
     await cards.waitFor();
     await page.screenshot({path:path.join(out,name+'-overview.png')});
     const stats=cards.locator('.trend-stats-panel');
     await stats.locator('summary').tap();
     assert.match(await stats.innerText(),/timed sample/);
     assert.ok(await stats.evaluate(n=>n.scrollWidth<=n.clientWidth+1));
     await page.screenshot({path:path.join(out,name+'-statistics.png')});
     await stats.locator('summary').tap();
     assert.ok(await cards.evaluate(c=>{
      const svg=c.querySelector('svg'),h=svg.getBoundingClientRect().height;
      const visible=s=>[...svg.querySelectorAll(s)].some(n=>n.getBoundingClientRect().width+n.getBoundingClientRect().height>0&&getComputedStyle(n).display!=='none');
      return h>=180&&h<=200&&visible('[data-axis-tick="major"] + text')&&visible('[data-axis-tick="minor"]')&&visible('[data-time-tick="major"] + text')&&visible('[data-now-line]')&&visible('[data-target-band]');
     }),name+' readable overview axes, grid, now and targets');
     assert.equal(await page.locator('#trendWindow').inputValue(),'auto');
     await page.locator('#trendWindow').selectOption('7');
     assert.equal(await page.evaluate(()=>localStorage.getItem('j365_trend_window')),'7');
     await page.locator('#trendWindow').selectOption('auto');
     assert.ok(await cards.evaluate(c=>{
      const labels=c.querySelectorAll('[data-time-tick="major"] + text');
      return labels.length>=3&&+labels[0].getAttribute('x')<=+c.querySelector('[data-now-line]').getAttribute('x1');
     }),name+' date labels include history');
    }
    if(journey.id==='ended-tablets-ph-retains-rise'){
     const plot=page.locator('#trendCharts svg[data-chart-inspect="trendCharts-fc_ppm"]');
     for(const kind of ['soak','chemical_addition'])assert.ok(await plot.locator('[data-trend-marker="'+kind+'"]').first().isVisible(),name+' visible '+kind);
     await page.screenshot({path:path.join(out,name+'-trend-activity.png')});
    }
    for(const key of ['fc_ppm','ph','ta_ppm']){
     const button=page.locator('[data-expand-chart="'+key+'"]');if(!await button.count())continue;
     await button.tap();await page.locator('#chartViewer').waitFor({state:'visible'});
     await page.waitForFunction(()=>history.state?.spaDialog==='chartViewer');
     const svg=page.locator('#expandedChart svg').first();await svg.waitFor({state:'visible'});
     assert.equal(await svg.locator('[data-now-line]').count(),1);
     if(journey===journeys[0]&&key==='fc_ppm'){
      await page.locator('#chartCustom').tap();
      await page.locator('#chartScaleMode').waitFor({state:'visible',timeout:3000});
      await page.screenshot({path:path.join(out,name+'-chart-options.png')});
      await page.locator('#chartCustom').tap();
      await page.locator('[data-chart-preset="24h"]').tap();
      await page.locator('#expandedChart .chart-key > summary').tap();
      await page.locator('#expandedChart .key-items').waitFor({state:'visible',timeout:3000});
      const statsToggle=page.locator('#expandedChart .trend-stats-panel summary');
      await statsToggle.tap();
      await page.locator('#expandedChart .key-items .trend-stats').waitFor({state:'visible',timeout:3000});
      await statsToggle.tap();
      await page.screenshot({path:path.join(out,name+'-chart-key.png')});
      await page.locator('#expandedChart .chart-key > summary').tap();
     }
     assert.ok(await page.locator('.chart-quick-controls').evaluate(n=>n.scrollWidth<=n.clientWidth+1),name+' range controls fit');
     assert.doesNotMatch(await svg.evaluate(n=>n.outerHTML),/NaN|Infinity|undefined/,name+' '+journey.id+' finite chart');
     if(!journey.expected[key].numeric){
      const state=await page.evaluate(key=>{const p=key==='fc_ppm'?fcProjection(activeEvents()):balanceProjection(activeEvents(),key);return {kind:p.forecast_kind,reason:p.interruption?.message||p.status};},key);
      assert.notEqual(state.kind,'conditional',name+' unavailable forecast retains its unsupported classification');
      assert.ok((await page.locator('#expandedChart .chart-warning').textContent()).includes(state.reason),name+' expanded chart retains the specific unavailable reason');
     }
     await svg.tap();
     await page.waitForFunction(()=>{const text=document.querySelector('#expandedChart .chart-readout')?.textContent??'';return text.trim()&&!text.includes('Drag to inspect');});
     await page.setViewportSize({width:852,height:393});
     assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' landscape overflow');
     await page.waitForFunction(()=>document.querySelector('#expandedChart svg')?.getBoundingClientRect().height>=100);
     await page.waitForFunction(()=>{const svg=document.querySelector('#expandedChart svg');if(!svg)return false;const r=svg.getBoundingClientRect(),v=svg.viewBox.baseVal;return v.height>0&&r.height>0&&Math.abs((v.width/v.height)/(r.width/r.height)-1)<.2;});
     if(journey.id==='tablet-rounded-acid-and-earlier-ta-anchor')await page.screenshot({path:path.join(out,name+'-'+key+'-landscape.png')});
     if(journey.id==='ended-tablets-ph-retains-rise'&&key==='ph')await page.screenshot({path:path.join(out,name+'-tablet-ph-drift-landscape.png')});
     await page.locator('#closeChart').tap();await page.locator('#chartViewer').waitFor({state:'hidden'});await page.waitForFunction(()=>history.state?.spaDialog!=='chartViewer');await page.setViewportSize({width:393,height:852});
    }
    if(journey.id==='post-dose-measurements-reset-all-parameters'){
     await page.locator('[data-tab="history"]').tap();
     await page.locator('[data-history-category="additions"]').tap();
     const summary=page.locator('[data-history-id="qa-rounded-bleach"] summary');
     assert.match(await summary.innerText(),/Next FC test · 14 min later/);
     await summary.tap();
     const panel=page.locator('#historySheetBody .dose-results');
     assert.match(await panel.innerText(),/Measured 8.8 ppm/);
     assert.ok(await panel.evaluate(n=>n.scrollWidth<=n.clientWidth+1));
     await page.screenshot({path:path.join(out,name+'-dose-results.png'),animations:'disabled'});
     await page.locator('#historySheet .sheet-close').tap();
     await page.locator('#clearHistoryFilters').tap();
    }
    if(journey.id==='tablet-rounded-acid-and-earlier-ta-anchor'){
     await page.locator('[data-tab="history"]').tap();
     await page.locator('#history .entry summary').first().scrollIntoViewIfNeeded();
     await page.screenshot({path:path.join(out,name+'-history.png')});
     await page.locator('[data-history-category="additions"]').tap();
     assert.equal(await page.locator('#historyCategory').inputValue(),'additions');
     assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
     await page.locator('#history .entry summary').first().tap();
     await page.locator('#historySheetBody [data-edit]').waitFor({state:'visible'});
     await page.locator('#historySheetBody [data-remove-record]').waitFor({state:'visible'});
     await page.locator('#historySheet .sheet-close').tap();
     await page.locator('#clearHistoryFilters').tap();
    }
    await page.reload();assert.equal(await page.evaluate(()=>JSON.stringify(read())),stored,name+' '+journey.id+' reload preserves records');
    assert.deepEqual(errors,[],name+' '+journey.id+' browser errors');assert.deepEqual(writes,[],name+' no writes');assert.deepEqual(unexpected,[],name+' no external requests');
    console.log('PASS '+name+' mobile: '+journey.id+' · all forecasts, expansion, touch, landscape, reload');
   }catch(e){await page.screenshot({path:path.join(out,name+'-'+journey.id+'-failure.png')}).catch(()=>{});throw e;}
   finally{await context.close();}
  }}finally{await browser.close();}
 }
})().catch(e=>{console.error(e);process.exitCode=1});
