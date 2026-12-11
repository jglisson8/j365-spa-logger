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
   await page.clock.runFor(60000);assert.match(await page.locator('[data-current-parameter="ph"] .sample-age').textContent(),/16 min ago/,'Visible current values and test ages refresh without a manual reload');
   await page.locator('#nextActions').scrollIntoViewIfNeeded();await page.screenshot({path:path.join(root,'artifacts/browser',engine+'-quick-care-values.png')});
   const before=await page.evaluate(()=>localStorage.getItem('j365_spa_events_v2'));
   await page.locator('[data-current-parameter="ph"]').tap();assert.equal(await page.locator('#chartViewer').evaluate(el=>el.open),true);assert.ok(await page.locator('#expandedChart svg').count());await page.evaluate(()=>chartViewer.close());
   await page.locator('#quickLogDose').tap();const row=page.locator('#doses .dose-row');await row.locator('[data-dose-shortcut]').first().tap();
   assert.equal(await row.locator('.amount').inputValue(),String(1/3));assert.equal(await row.locator('.unit').inputValue(),'cup');assert.equal(await page.evaluate(()=>localStorage.getItem('j365_spa_events_v2')),before);
   await row.scrollIntoViewIfNeeded();await page.screenshot({path:path.join(root,'artifacts/browser',engine+'-quick-care-shortcuts.png')});
   await row.locator('.product').selectOption('Leisure Time Spa Down');assert.equal(await row.locator('[data-dose-shortcut]').count(),0);
   await page.setViewportSize({width:852,height:393});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   assert.equal(await page.evaluate(()=>localStorage.getItem('j365_spa_events_v2')),before);assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
   console.log('PASS '+engine+': current-value tiles, sample ages, all-clear guidance, direct pH trend, exact recent-dose shortcut, product isolation and no writes');await context.close();
  }finally{await browser.close();}
 }
})().catch(e=>{console.error(e);process.exitCode=1});
