// Synthetic owner/real guest/owner-preview equivalence, no production traffic.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),engines=require('playwright');
const root=path.join(__dirname,'..'),html=fs.readFileSync(path.join(root,'index.html'),'utf8'),base=require('../tests/fixtures/forecast-journeys.cjs').find(j=>j.id==='steady-water'),now=Date.parse(base.now),fill=base.events.find(e=>e.full).id;
const events=[...base.events,{id:'browser-tablets',type:'chemical_addition',timestamp:'2026-11-10T15:00',fill_cycle_id:fill,product:'GLB 1-inch trichlor tablets',amount:4,unit:'tablets',tablet_dispenser:{schema_version:1,action:'start',tablet_mass_g:14.1747615625,purity_percent:99,available_chlorine_percent:90}},
 {id:'browser-removal',type:'note',timestamp:'2026-11-10T16:06',fill_cycle_id:fill,tablet_dispenser:{schema_version:1,action:'removed',session_id:'browser-tablets',dissolved_mass_g:15},notes:'PRIVATE'},
 {id:'browser-active-jets',type:'maintenance',activity:'custom',timestamp:'2026-11-10T16:05',fill_cycle_id:fill,aeration_session:{state:'started',air_on:true,aerating_seats:1,aeration_seat_capacity:4,intended_minutes:20},notes:'PRIVATE'}];
const config={schema_version:2,spa:{model:'Jacuzzi J-365',volume_gallons:395},current_fill_cycle_id:fill,targets:{fc_target_ppm:5,guest_ph_target:7.4},refill_settings:{seats:4,standalone_seats:3,acid_max_minutes:90},notes:'PRIVATE'};
const sharedConfig=JSON.parse(require('node:vm').runInNewContext(fs.readFileSync(path.join(root,'src/guest-model-context.js'),'utf8')+';JSON.stringify(GuestModelContext.config(input))',{input:config}));
(async()=>{
 const {guestPublicEvent}=await import('../worker/j365-worker-v4.mjs');
 for(const engine of (process.env.QA_BROWSER||'chromium,webkit').split(',')){
  assert.ok(['chromium','webkit'].includes(engine));const browser=await engines[engine].launch(),results={};
  try{for(const role of ['owner','guest','preview']){
   const context=await browser.newContext({viewport:{width:393,height:852},isMobile:true,hasTouch:true,serviceWorkers:'block'}),page=await context.newPage(),errors=[],writes=[];
   page.on('pageerror',e=>errors.push(e.message));await page.clock.install({time:new Date(now)});
   await page.addInitScript(({events,config,role})=>{localStorage.setItem('j365_v1_migrated','1');localStorage.setItem('j365_spa_events_v2',role==='owner'?JSON.stringify(events):'OWNER-SENTINEL');if(role==='owner')localStorage.setItem('j365_spa_config_v2',JSON.stringify({config,pending:false}));},{events,config,role});
   await context.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url());if(req.method()!=='GET')writes.push(u.pathname);assert.equal(u.origin,'https://spa.test');
    if(u.pathname==='/'||u.pathname==='/guest')return route.fulfill({body:html,contentType:'text/html'});
    if(u.pathname.startsWith('/assets/'))return route.fulfill({path:path.join(root,u.pathname)});
    const session={user:'Test guest',user_id:17,role:'guest',csrf:'isolated',expires_at:new Date(now+86400000).toISOString()};
    const values={'/api/guest/me':session,'/api/guest/context':{...session,products:[],instructions:'',config:sharedConfig,events:events.map(guestPublicEvent)},'/api/me':{user:'jglisson8'},'/api/config':{config},'/api/months':{months:['2026-11']},'/api/guests':{policy:{grants:[]}},'/api/events':{document:{schema_version:2,year_month:'2026-11',events}}};
    if(role==='owner')return route.fulfill({status:401,json:{error:'Owner fixture remains local'}});
    return route.fulfill({status:values[u.pathname]?200:401,json:values[u.pathname]||{error:'Isolated test'}});
   });
   try{
    await page.goto('https://spa.test/'+(role==='owner'?'':role==='guest'?'guest':'guest?practice=1'));
    if(role!=='owner')await page.locator('#guestForm').waitFor({state:'visible'});
    await page.screenshot({path:path.join(root,'artifacts/browser',engine+'-'+role+'-log.png')});
    const tabs=page.locator('.tabs [data-tab]:visible');
    assert.equal(await tabs.count(),role==='owner'?5:3);
    if(role!=='owner'){
     assert.equal(await page.locator('#guestActivities button svg').count(),2);
     for(const id of ['guest-fc_ppm','guest-ph'])assert.ok(await page.locator('#'+id).evaluate(el=>el.getBoundingClientRect().height>=44),engine+' strip target: '+id);
     await page.locator('#guestChooseSoak').tap();
     await page.locator('#guestSoak').waitFor({state:'visible'});
     assert.equal(await page.locator('#guestChooseSoak').getAttribute('aria-pressed'),'true');
     for(const id of ['guestBathers','guestMinutesPicker','guestAir']){
      assert.ok(await page.locator('#'+id).evaluate(el=>el.getBoundingClientRect().height>=44),engine+' touch target: '+id);
     }
     assert.equal(await page.locator('#guestChooseTest').getAttribute('aria-pressed'),'false');
     await page.screenshot({path:path.join(root,'artifacts/browser',engine+'-'+role+'-soak.png')});
     await page.locator('#guestChooseTest').tap();
     await page.locator('[data-tab="guest-guide"]').tap();
     await page.locator('#tab-guest-guide').waitFor({state:'visible'});
     await page.screenshot({path:path.join(root,'artifacts/browser',engine+'-'+role+'-guide.png')});
     await page.locator('#guestGuideTest').tap();
     await page.locator('#guestTest').waitFor({state:'visible'});
    }
    assert.ok(await tabs.evaluateAll(nodes=>nodes.every(b=>b.querySelector('svg[aria-hidden=true]')&&b.getBoundingClientRect().height>=44)));
    for(const width of [320,393,1024]){
     await page.setViewportSize({width,height:852});
     assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),role+' fits '+width);
    }
    await page.setViewportSize({width:393,height:852});
    results[role]=await page.evaluate(()=>{
     const rows=activeEvents(),now=Date.now(),out={cya:calculatedCya(rows,localNow()).value,tabletEnd:tabletWindows(rows).at(-1)?.end,active:rows.some(aerationSessionStart),seats:elapsedAerationView(rows,now).find(e=>e.id==='browser-active-jets')?.exposure.aerating_seats};
     for(const key of ['fc_ppm','ph','ta_ppm']){const p=key==='fc_ppm'?fcProjection(rows,now):balanceProjection(rows,key,now);out[key]={current:p.current??null,curve:[0,1,6,24].map(h=>chartProjectionValue(p,now+h*3600000)??null)};}return out;
    });
    assert.equal(results[role].active,true);assert.equal(results[role].seats,1);assert.ok(Number.isFinite(results[role].tabletEnd));
    await page.locator('[data-tab="trends"]').tap();assert.ok(await page.locator('#trendCharts svg').count());
    const expand=page.locator('[data-expand-chart="ph"]');await expand.tap();await page.locator('#expandedChart svg').waitFor();await page.locator('#expandedChart svg').first().tap();await page.setViewportSize({width:852,height:393});await page.waitForFunction(()=>document.querySelector('#expandedChart svg')?.getBoundingClientRect().height>=100);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await page.screenshot({path:path.join(root,'artifacts/browser',engine+'-'+role+'-context.png')});
    if(role!=='owner'){assert.equal(await page.evaluate(()=>globalThis.localStorage.getItem('j365_spa_events_v2')),'OWNER-SENTINEL');assert.doesNotMatch(await page.evaluate(()=>JSON.stringify(read())),/PRIVATE/);}
    assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
   }finally{await context.close();}
  }
  assert.deepEqual(results.guest,results.owner,engine+' real guest forecast parity');assert.deepEqual(results.preview,results.owner,engine+' preview forecast parity');
  console.log('PASS '+engine+': owner/guest/preview live aeration, tablet removal, FC/pH/TA/CYA + future curves, touch/expanded Trends, privacy and no writes');
  }finally{await browser.close();}
 }
})().catch(e=>{console.error(e);process.exitCode=1});
