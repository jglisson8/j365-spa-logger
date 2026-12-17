// Touch targets and narrow-screen layout, synthetic history only.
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
   await page.clock.install({time:new Date(now)});
   await page.addInitScript(data=>localStorage.setItem('j365_spa_events_v2',JSON.stringify(data)),rows);
   await page.goto('https://spa.test/');

   const shots=path.join(root,'artifacts','mobile');
   fs.mkdirSync(shots,{recursive:true});
   const failures=[];
   for(const width of [393,360,320]){
    await page.setViewportSize({width,height:812});
    for(const tab of ['chemistry','soak','maintenance','history','trends']){
     await page.locator('.tabs button[data-tab="'+tab+'"]').tap({timeout:5000});
     await page.waitForTimeout(180);
     await page.screenshot({path:path.join(shots,engine+'-'+tab+'-'+width+'.png')});
     const issues=await page.evaluate(()=>{
      const bad=[];
      const brand=document.querySelector('.brand h1').getBoundingClientRect();
      const status=document.querySelector('#syncState').getBoundingClientRect();
      if(brand.right>status.left&&brand.bottom>status.top&&status.bottom>brand.top)bad.push('Header collision');
      if(document.documentElement.scrollWidth>innerWidth)bad.push('horizontal overflow');
      for(const el of document.querySelectorAll('.tabs button, #trendCharts .chart-key>summary, #trendCharts .trend-stats-panel>summary, #headerMaintenance>summary')){
       const rect=el.getBoundingClientRect();
       if(rect.width&&rect.height<44)bad.push(el.textContent.trim()+' '+rect.height);
      }
      return [...new Set(bad)];
     });
     if(issues.length)failures.push({width,tab,issues});
    }
    for(const selector of ['.trend-stats-panel','.chart-key']){
     const item=page.locator('#trendCharts '+selector).first();
     for(const open of [true,false]){
      await item.locator('summary').first().tap({timeout:4000});
      assert.equal(await item.evaluate(el=>el.open),open);
     }
    }
   }
   assert.deepEqual(errors,[]);
   assert.deepEqual(failures,[]);
   console.log(engine+' mobile layout and touch controls passed');
  }finally{await browser.close()}
 }
})().catch(e=>{console.error(e);process.exitCode=1});
