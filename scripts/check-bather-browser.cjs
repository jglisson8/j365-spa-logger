// Post-soak calculator smoke check. No production data or requests.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),html=fs.readFileSync(path.join(root,'index.html'),'utf8');
(async()=>{
 for(const engine of process.env.QA_BROWSER?[process.env.QA_BROWSER]:['webkit','chromium']){
  const browser=await require('playwright')[engine].launch();
  try{
   const page=await browser.newPage({viewport:{width:393,height:852},isMobile:true,hasTouch:true});
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin!=='https://spa.test')return route.abort();
    if(url.pathname==='/')return route.fulfill({body:html,contentType:'text/html'});
    if(url.pathname.startsWith('/assets/'))return route.fulfill({path:path.join(root,url.pathname)});
    return route.fulfill({status:401,json:{error:'Offline check'}});
   });

   const {rows,now}=require('../tests/fixtures/bather-history.cjs')();
   const harness=require('../tests/app-harness.cjs')();
   harness.c.rows=rows;
   rows.at(-1).forecast_review=harness.run('automaticForecastReview(rows.at(-1),rows.slice(0,-1))');
   await page.clock.install({time:new Date(now)});
   await page.addInitScript(data=>localStorage.setItem('j365_spa_events_v2',JSON.stringify(data)),rows);
   await page.goto('https://spa.test/');
   const panel=page.locator('#batherDemand');
   await panel.locator('summary').first().tap({timeout:6000});
   await panel.locator('input').first().fill('2026-11-15T02:00');
   await panel.locator('input').last().fill('6');
   await panel.locator('button').tap();
   const message=await panel.locator('[role=status]').textContent();
   assert.match(message,/fl oz/,message);
   assert.match(message,/Without another dose: ≈[\d.]+ ppm (above|below) the lower target/,message);
   await panel.scrollIntoViewIfNeeded();
   await page.screenshot({path:path.join(root,'artifacts',engine+'-bather.png')});
   await page.locator('[data-tab="trends"]').tap();
   await page.locator('#waterInsights > summary').tap({timeout:6000});
   await page.locator('#waterInsights b').first().waitFor({timeout:5000});
   assert.match(await page.locator('#waterInsights').innerText(),/15-minute solo soak/);
   await page.locator('#waterInsights .accuracy-windows summary').first().tap({timeout:5000});
   assert.match(await page.locator('#waterInsights').innerText(),/Short-term.*0–6 h/);
   assert.match(await page.locator('#forecastPerformanceRows').textContent(),/Short-term.*0–6 h/);
   assert.ok(await page.locator('#waterInsights').evaluate(n=>n.scrollWidth<=n.clientWidth+1));
   await page.screenshot({path:path.join(root,'artifacts',engine+'-insights.png')});
   assert.equal(await page.evaluate(()=>localStorage.getItem('j365_spa_events_v2')),JSON.stringify(rows));
   assert.deepEqual(errors,[]);
   console.log('PASS '+engine+' calibrated post-soak calculator, no automatic dose');
  }finally{await browser.close();}
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
