// Owner timeline smoke check. No production data or requests.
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
   await page.goto('https://spa.test/');
   await page.locator('#openSettings').tap();
   await page.locator('#operatingSettings summary').tap();
   await page.locator('#conditionKey').selectOption('temperature_f');
   await page.locator('#conditionValue').fill('102');
   await page.locator('#conditionAt').fill('2026-10-11T10:30');
   await page.locator('#conditionSubmit').tap();
   await page.locator('#conditionRows button').waitFor({timeout:3000});
   await page.reload();
   await page.locator('#openSettings').tap();
   await page.locator('#operatingSettings summary').tap();
   await page.locator('#conditionRows button').tap();
   await page.locator('#conditionValue').fill('101');
   await page.locator('#conditionSubmit').tap();
   assert.match(await page.locator('#operatingCurrent').textContent(),/101°F/);
   assert.equal(await page.locator('#conditionRows button').count(),1);
   await page.locator('#operatingSettings').scrollIntoViewIfNeeded();
   await page.screenshot({path:path.join(root,'artifacts',engine+'-operating.png')});
   assert.deepEqual(errors,[]);
   console.log('PASS '+engine+' settings, chronological save, reload and correction');
  }finally{await browser.close();}
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
