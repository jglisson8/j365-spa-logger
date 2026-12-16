// Synthetic timestamp correction only. Never request private production data.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),engines=require('playwright');
const root=path.join(__dirname,'..'),html=fs.readFileSync(path.join(root,'index.html'),'utf8'),fixture=require('../tests/fixtures/prediction-learning.cjs'),original=fixture.events.at(-1);
const corrected={...structuredClone(original),id:'qa-timestamp-corrected-test',timestamp:'2026-11-03T09:00',created_at:'2026-11-03T16:05:00Z',supersedes_event_id:original.id,correction_reason:'Correct actual test time'},events=[...fixture.events,corrected],stored=JSON.stringify(events),frozen=JSON.stringify(original.forecast_review);
(async()=>{for(const name of (process.env.QA_BROWSER||'chromium,webkit').split(',')){
 const browser=await engines[name].launch();try{
  const context=await browser.newContext({viewport:{width:393,height:852},isMobile:true,hasTouch:true,serviceWorkers:'block'}),page=await context.newPage(),errors=[],writes=[];
  page.on('pageerror',e=>errors.push(e.message));await page.clock.install({time:new Date('2026-11-03T16:15:00Z')});
  await page.addInitScript(stored=>{localStorage.setItem('j365_v1_migrated','1');localStorage.setItem('j365_spa_events_v2',stored)},stored);
  await context.route('**/*',route=>{const req=route.request(),u=new URL(req.url());assert.equal(u.origin,'https://spa.test');if(req.method()!=='GET')writes.push(u.pathname);if(u.pathname==='/')return route.fulfill({body:html,contentType:'text/html'});if(u.pathname.startsWith('/assets/'))return route.fulfill({path:path.join(root,u.pathname)});return route.fulfill({status:401,json:{error:'Synthetic isolated check'}});});
  await page.goto('https://spa.test/');
  const verify=()=>page.evaluate(()=>['fc_ppm','ph','ta_ppm'].map(key=>{const e=activeEvents(),r=validForecastReviews(e,key),p=key==='fc_ppm'?fcProjection(e):balanceProjection(e,key);return {key,rows:r.length,origin:r[0]?.review_origin,predicted:r[0]?.predicted,error:r[0]?.error,current:p.current,learning:predictionErrorLearning(p,e,key).checks};}));
  for(const r of await verify()){assert.equal(r.rows,1);assert.equal(r.origin,'timestamp_recalculated');assert.equal(r.learning,1);assert.ok(Number.isFinite(r.current));}
  await page.locator('[data-tab="trends"]').tap();
  for(const key of ['fc_ppm','ph','ta_ppm']){await page.locator('[data-expand-chart="'+key+'"]').tap();const svg=page.locator('#expandedChart svg');await svg.waitFor({state:'visible'});assert.doesNotMatch(await svg.evaluate(n=>n.outerHTML),/NaN|undefined|Infinity/);await svg.tap();await page.locator('#closeChart').tap();}
  await page.locator('#openSettings').tap();
  await page.locator('#advancedModelSettings > summary').tap();
  const note=page.locator('#correctedForecastChecks');await note.waitFor({state:'visible'});assert.match(await note.textContent(),/FC 1.*pH 1.*TA 1/);assert.match(await note.textContent(),/not the original forecasts/);
  await note.scrollIntoViewIfNeeded();await page.screenshot({path:path.join(root,'artifacts/browser',name+'-timestamp-corrected-forecast-checks.png')});
  await page.reload();for(const r of await verify())assert.equal(r.learning,1);
  const after=await page.evaluate(()=>({raw:localStorage.getItem('j365_spa_events_v2'),snapshots:read().filter(e=>e.forecast_review).map(e=>JSON.stringify(e.forecast_review))}));assert.equal(after.raw,stored);assert.ok(after.snapshots.every(s=>s===frozen));assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
  console.log('PASS '+name+': corrected FC/pH/TA checks + learning, compact/expanded touch charts, replay provenance, reload and immutable records');await context.close();
 }finally{await browser.close();}
}})().catch(e=>{console.error(e);process.exitCode=1});
