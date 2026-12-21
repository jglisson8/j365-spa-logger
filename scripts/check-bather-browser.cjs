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
   harness.run('rows.forEach((e,i)=>{if(e.type==="chemistry"&&rows[i-1]?.type==="soak")e.forecast_review=automaticForecastReview(e,rows.slice(0,i))})');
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
   assert.match(message,/At test: ≈[\d.]+ ppm without · ≈[\d.]+ ppm with dose/);
   assert.ok(await panel.getByRole('button',{name:'Review dose'}).isVisible());
   assert.match(message,/Without another dose: ≈[\d.]+ ppm (above|below) the lower target/,message);
   await panel.scrollIntoViewIfNeeded();
   await page.screenshot({path:path.join(root,'artifacts',engine+'-bather.png')});
   await page.locator('[data-tab="trends"]').tap();
   await page.locator('#waterInsights > summary').tap({timeout:6000});
   await page.locator('#waterInsights b').first().waitFor({timeout:5000});
   assert.match(await page.locator('#waterInsights').innerText(),/15-minute solo soak/);
   await page.locator('#waterInsights .activity-accuracy summary').tap({timeout:5000});
   assert.match(await page.locator('#waterInsights .activity-accuracy').innerText(),/Normal soak.*checks/s);
   assert.ok(await page.locator('.activity-accuracy > div').first().evaluate(el=>{
    const [name,miss,count]=Array.from(el.children,n=>n.getBoundingClientRect());
    return name.right+4<=miss.left&&count.top>=miss.bottom;
   }));
   await page.locator('#waterInsights .activity-accuracy').scrollIntoViewIfNeeded();
   await page.screenshot({path:path.join(root,'artifacts',engine+'-activity.png')});
   await page.locator('#waterInsights .accuracy-windows summary').first().tap({timeout:5000});
   assert.match(await page.locator('#waterInsights').innerText(),/Short-term.*0–6 h/);
   assert.match(await page.locator('#forecastPerformanceRows').textContent(),/Short-term.*0–6 h/);
   assert.ok(await page.locator('#waterInsights').evaluate(n=>n.scrollWidth<=n.clientWidth+1));
   await page.screenshot({path:path.join(root,'artifacts',engine+'-insights.png')});
   assert.equal(await page.evaluate(()=>localStorage.getItem('j365_spa_events_v2')),JSON.stringify(rows));
   await page.locator('[data-tab="chemistry"]').tap();
   const clock=await page.evaluate(()=>{
    const time=Date.now(),hour=3600000;
    const entry=(hours,type,data)=>({id:'recovery-browser-'+hours,fill_cycle_id:'f',timestamp:SpaTime.input(time-hours*hour),type,...data});
    const sample=(hours,fc_ppm,water_appearance)=>entry(hours,'chemistry',{fc_ppm,water_appearance});
    write([entry(39,'water_change',{full:true,new_fill_cycle_id:'f',gallons:395,starting_cya_ppm:30}),
     sample(38,8),sample(26,4),sample(14,2),entry(13,'soak',{duration_minutes:60,bathers:3,showered:false}),
     sample(8,8,'cloudy'),sample(4,5),sample(0,3)]);
    render();return SpaTime.input(time+3*hour);
   });
   const saved=await page.evaluate(()=>localStorage.getItem('j365_spa_events_v2'));
   if(!await panel.evaluate(n=>n.open))await panel.locator('summary').first().tap();
   await panel.locator('input').first().fill(clock);
   await panel.locator('input').last().fill('5');
   await panel.locator('button').tap();
   const recovery=await panel.locator('[role=status]').innerText();
   assert.match(await panel.innerText(),/2 recent FC intervals/);
   assert.match(await panel.textContent(),/1 replay check.*extra loss rate/i);
   assert.match(recovery,/Avoid soaking/);
   assert.match(recovery,/Extra loss ≈/);
   assert.match(recovery,/fl oz/);
   assert.ok(await panel.evaluate(n=>n.scrollWidth<=n.clientWidth+1));
   await panel.locator('[role=status]').scrollIntoViewIfNeeded();
   await page.screenshot({path:path.join(root,'artifacts',engine+'-recovery-plan.png')});
   await panel.locator('input').last().fill('9');
   assert.ok(await panel.getByRole('button',{name:'Review dose'}).isHidden());
   assert.equal(await panel.locator('[role=status]').textContent(),'');
   await panel.locator('button').tap();
   assert.match(await panel.locator('[role=status]').innerText(),/limit/);
   assert.equal(await page.evaluate(()=>localStorage.getItem('j365_spa_events_v2')),saved);
   await page.reload();
   await page.locator('[data-tab="soak"]').tap();
   await page.evaluate(data=>{
    write(data);
    $('soakForm').dispatchEvent(new CustomEvent('soak-saved',{detail:data.at(-2).id}));
   },rows);
   const card=page.locator('#savedSoakOutlook');
   await card.waitFor({timeout:3000});
   assert.match(await card.innerText(),/Next FC test/);
   const review=card.getByRole('button',{name:'Review dose'});
   await card.locator('summary').tap();
   await card.locator('input').last().fill('11');
   assert.ok(await review.isHidden());
   await card.locator('input').last().fill('6');
   assert.match(await card.innerText(),/At test: ≈[\d.]+ ppm without · ≈[\d.]+ ppm with dose/);
   const ounces=Number((await card.innerText()).match(/≈([\d.]+) fl oz/)[1]);
   assert.ok(ounces>0);
   await page.screenshot({path:path.join(root,'artifacts',engine+'-soak-plan.png')});
   await page.evaluate(()=>{ $('fc').value='4'; });
   await review.tap();
   assert.match(await card.innerText(),/existing water entry/);
   assert.equal(await page.locator('#doses .amount').count(),0);
   await page.evaluate(()=>{ $('fc').value=''; });
   await review.tap();
   assert.equal(await page.locator('#doses .amount').count(),1);
   assert.equal(Number(await page.locator('#doses .amount').inputValue()),ounces);
   assert.equal(await page.locator('#doses .unit').inputValue(),'fl oz');
   assert.equal(await page.evaluate(()=>localStorage.getItem('j365_spa_events_v2')),JSON.stringify(rows));
   assert.deepEqual(errors,[]);
   console.log('PASS '+engine+' calibrated post-soak calculator, no automatic dose');
  }finally{await browser.close();}
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
