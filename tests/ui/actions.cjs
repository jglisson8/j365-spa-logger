const {JSDOM}=require('jsdom'),fs=require('fs'),assert=require('assert/strict');
const html=fs.readFileSync(require('node:path').join(__dirname,'../../index.html'),'utf8').replace('render();calculate();connect();','render();calculate();');
const dom=new JSDOM(html,{url:'https://spa.test/',runScripts:'dangerously',beforeParse(w){w.scrollTo=()=>{};w.alert=m=>{throw Error(m)}}}),w=dom.window,d=w.document,$=id=>d.getElementById(id),run=s=>w.eval(s);
const fact=value=>({kind:'sample',value,lo:value,hi:value,id:'sample-'+value,changed:[]});
const base=()=>({fill:'f',now:Date.now(),facts:{fc_ppm:fact(3),ph:fact(7.5),ta_ppm:fact(120),ch_ppm:fact(180),cc_ppm:fact(0)},limits:{fc_ppm:{lower:1,upper:10},ph:{lower:7.2,upper:7.8},ta_ppm:{lower:100,upper:150},ch_ppm:{lower:150,upper:250}},pendingBalance:false,pendingSanitizer:false,acidTaAfter:null,cya:30,cyaTarget:30,evidence:['a']});
function plan(c){w.ctx=c;return run('buildActionPlan(ctx)')}
let combinations=0;
for(const ph of [7,7.5,8])for(const ta of [40,120,170])for(const fc of [0,3,11])for(const kind of ['sample','estimate']){const c=base();c.facts.ph=fact(ph);c.facts.ta_ppm=fact(ta);c.facts.fc_ppm={...fact(fc),kind};const p=plan(c);assert.equal(p.scenario,(ph<7.2?'low':ph>7.8?'high':'in')+'-'+(ta<100?'low':ta>150?'high':'in'));assert.equal(p.interference,fc>10);assert.equal(p.cards.some(x=>x.id.startsWith('balance-')),fc<=10&&(ph!==7.5||ta!==120));assert.ok(p.cards.every(x=>x.steps.length>=2&&x.steps.every(s=>typeof s==='string')));combinations++}
for(const [after,phrase] of [[49,'Restore some TA first'],[60,'Address high pH first'],[75,'Address high pH first'],[null,'Repeat the acid-demand test']]){const c=base();c.facts.ph=fact(8);c.facts.ta_ppm=fact(60);c.acidTaAfter=after;assert.ok(plan(c).cards.find(x=>x.id==='balance-high-low').steps[1].includes(phrase))}
const absent=base();absent.fill=null;assert.equal(plan(absent).cards.length,1);assert.equal(plan(absent).cards[0].id,'fill');
const bound=base();bound.facts.ph={...fact(8),hi:Infinity};assert.equal(plan(bound).scenario,'high-in');bound.facts.ph={...fact(7.5),hi:8.2};assert.equal(plan(bound).scenario,'unknown-in');
const custom=base();custom.limits.ta_ppm={lower:60,upper:90};custom.facts.ta_ppm=fact(60);assert.ok(!plan(custom).cards.some(x=>x.id.startsWith('balance-')));
const pending=base();pending.pendingBalance=true;assert.equal(plan(pending).cards.length,0);pending.pendingBalance=false;pending.pendingSanitizer=true;assert.equal(plan(pending).cards.length,0);pending.facts.fc_ppm=fact(.5);assert.ok(plan(pending).cards[0].title.includes('last dose'));
const highOld=base();highOld.facts.fc_ppm={kind:'unknown',value:null};highOld.fcTestHigh=true;assert.equal(plan(highOld).cards[0].id,'fc-high');assert.ok(!plan(highOld).cards.some(c=>c.id.startsWith('balance')));
const water=base();water.appearance='cloudy';assert.equal(plan(water).cards[0].id,'water-quality');water.appearance=null;water.facts.cc_ppm=fact(.6);assert.ok(plan(water).cards.some(c=>c.id==='water-quality'));
const cya=base();cya.lastSanitizer={product:'Dichlor'};assert.ok(plan(cya).cards.some(c=>c.id==='cya-switch'));cya.lastSanitizer={product:'7.5% liquid bleach'};assert.ok(!plan(cya).cards.some(c=>c.id==='cya-switch'));
// Current-fill evidence, TA carry-forward, partial retests and changed chemistry.
const now=Date.now(),ts=hours=>new Date(now-hours*3600000).toISOString();
w.guidanceEvents=[{id:'old-fill',type:'water_change',full:true,new_fill_cycle_id:'old',timestamp:ts(500)},{id:'old-test',type:'chemistry',ph:6,ta_ppm:0,fc_ppm:0,timestamp:ts(400),fill_cycle_id:'old'},{id:'current-fill',type:'water_change',full:true,new_fill_cycle_id:'f',gallons:395,starting_cya_ppm:30,starting_borates_ppm:40,timestamp:ts(100)},{id:'ta-test',type:'chemistry',ta_ppm:60,timestamp:ts(72),fill_cycle_id:'f'},{id:'current-ph',type:'chemistry',ph:8,acid_demand_drops:3,acid_demand_target_ph:7.4,timestamp:ts(2),fill_cycle_id:'f'},{id:'current-fc',type:'chemistry',fc_ppm:3,timestamp:ts(.1),fill_cycle_id:'f'}];w.actionNow=now;
const context=run('actionContext(guidanceEvents,actionNow)');assert.equal(context.fill,'f');assert.equal(context.facts.ta_ppm.value,60);assert.equal(context.facts.ta_ppm.kind,'carried');assert.ok(context.acidTaAfter>48&&context.acidTaAfter<50);assert.equal(context.facts.ph.value,8);
w.guidanceAcid={id:'new-acid',type:'chemical_addition',product:'Leisure Time Spa Down',amount:3,unit:'tbsp',timestamp:ts(1),fill_cycle_id:'f'};
const changed=run('actionContext([...guidanceEvents,guidanceAcid],actionNow)');assert.equal(changed.pendingBalance,true);assert.equal(changed.acidTaAfter,null);assert.equal(changed.facts.ta_ppm.kind,'estimate');assert.ok(changed.facts.ta_ppm.value<60);
const partial=run("actionContext([...guidanceEvents,guidanceAcid,{id:'ph-only-retest',type:'chemistry',ph:7.5,timestamp:new Date(actionNow-600000).toISOString(),fill_cycle_id:'f'}],actionNow)");assert.equal(partial.pendingBalance,true);assert.equal(partial.facts.ph.kind,'sample');assert.equal(partial.facts.ta_ppm.kind,'estimate');assert.equal(plan(partial).scenario,'in-low');
const freshFill=run("actionContext([...guidanceEvents,{id:'another-fill',type:'water_change',full:true,new_fill_cycle_id:'new',timestamp:new Date(actionNow-60000).toISOString()}],actionNow)");assert.equal(freshFill.facts.ta_ppm.kind,'unknown');assert.equal(freshFill.facts.ph.kind,'unknown');
// UI deferral and shortcuts are preferences/navigation only, never records.
run('write(guidanceEvents);render()');assert.ok($('nextActions'));assert.ok($('tab-chemistry').contains($('nextActions')));const before=w.localStorage.getItem('j365_spa_events_v2'),signature=$('nextActions').dataset.signature,id=$('nextActions').querySelector('[data-action-defer]').dataset.actionDefer;
assert.deepEqual([...$('nextActions').querySelectorAll(':scope > h2')].map(e=>e.textContent),['Current estimates','Next steps']);
assert.match($('nextActions').querySelector('.current-estimates').textContent,/TA: ≈60 ppm/);
assert.doesNotMatch($('nextActions').querySelector('.current-estimates').textContent,/carried forward|TA:.*sample/);
assert.ok($('nextActions').querySelector('.action-card > p'),'First actionable instruction stays visible rather than moving under Why');
$('nextActions').querySelector('[data-action-defer]').click();assert.equal(w.localStorage.getItem('j365_spa_events_v2'),before);assert.ok(!$('nextActions').querySelector('[data-action-defer="'+id+'"]'));assert.ok($('nextActions').querySelector('[data-action-reset]'));
run("write([...guidanceEvents,{id:'unrelated-fc-check',type:'chemistry',fc_ppm:3.2,timestamp:new Date(actionNow-300000).toISOString(),fill_cycle_id:'f'}]);render()");assert.ok(!$('nextActions').querySelector('[data-action-defer="'+id+'"]'),'An unrelated FC sample must not revive deferred TA/pH advice');
run("write([...guidanceEvents,{id:'new-partial-test',type:'chemistry',ph:8,timestamp:new Date(actionNow-300000).toISOString(),fill_cycle_id:'f'}]);render()");assert.notEqual($('nextActions').dataset.signature,signature);assert.ok($('nextActions').querySelector('[data-action-defer="'+id+'"]'));
const recordsAfter=w.localStorage.getItem('j365_spa_events_v2');$('nextActions').querySelector('[data-action-focus]').click();assert.equal(w.localStorage.getItem('j365_spa_events_v2'),recordsAfter);assert.equal($('doses').children.length,0);
assert.equal(d.activeElement.id,'acidDrops');for(let p=$('acidDrops').parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')assert.equal(p.open,true);
// A corrected/removed measurement must immediately revise the advice.
run("write([...guidanceEvents,{id:'ph-correction',type:'chemistry',ph:7.5,timestamp:guidanceEvents[4].timestamp,fill_cycle_id:'f',supersedes_event_id:'current-ph'}]);render()");assert.equal(run("buildActionPlan(actionContext(activeEvents(),actionNow)).scenario"),'in-low');
const futureFill=run("actionContext([...guidanceEvents,{id:'future-fill',type:'water_change',full:true,new_fill_cycle_id:'future',timestamp:new Date(actionNow+86400000).toISOString()}],actionNow)");assert.equal(futureFill.fill,'f');
// Custom chart alerts re-evaluate guidance without mutating chemistry records.
run('write(guidanceEvents);render()');const signatureBeforeLimits=$('nextActions').dataset.signature;$('chartBoundsParameter').value='ta_ppm';$('chartBoundsParameter').dispatchEvent(new w.Event('change'));$('chartBoundLower').value='60';$('chartBoundUpper').value='90';$('saveChartBounds').click();assert.notEqual($('nextActions').dataset.signature,signatureBeforeLimits);
// The saved FC test must never be copied into a new measurement.
const fresh=[{id:'p8-fill',type:'water_change',full:true,new_fill_cycle_id:'p8',timestamp:ts(24),gallons:395},{id:'p8-test',type:'chemistry',timestamp:ts(1/60),fill_cycle_id:'p8',fc_ppm:.5,ph:7.5,ta_ppm:50}];
w.recent=fresh;run('write(recent);render()');
const review=()=>d.querySelector('[data-review-fc]');
assert.ok(review(),'Fresh low FC should offer review, not another test');
assert.doesNotMatch($('nextActions').textContent,/Measure FC now|Go to field/);
assert.ok(d.querySelector('[data-action-alert="ta_ppm"]'));
const oldRecords=run('JSON.stringify(read())');
const stale=review();
run("write([...recent,{id:'newer',type:'chemistry',timestamp:new Date(Date.now()-1000).toISOString(),fill_cycle_id:'p8',fc_ppm:4}])");
stale.click();assert.equal($('calculatedActualAmount'),null,'Recheck after sync before opening a calculator');
run('write(recent);render()');
$('fc').value='3';review().click();assert.equal($('fc').value,'3');assert.equal($('calculatedActualAmount'),null,'Never replace an existing draft');$('fc').value='';
const part=base();part.facts.ph=fact(7.5);part.facts.ta_ppm={...fact(55),kind:'estimate'};part.pendingBalance=true;
assert.equal(plan(part).cards[0].focus,'ta');assert.doesNotMatch(plan(part).cards[0].steps[0],/test pH/i);
const strip={...fresh[1],measurement_method:'test_strip'};w.stripSample=strip;
assert.equal(run('savedFcReview(actionContext(recent),[recent[0],stripSample])'),null);
run('render()');
review().click();
assert.equal($('fc').value,'');assert.ok($('calculatedActualAmount'));assert.equal($('actualDoseAdded').checked,false);
assert.equal(run('JSON.stringify(read())'),oldRecords);
$('actualDoseAdded').click();$('chemistryForm').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
const saved=run('read()');assert.equal(saved.filter(e=>e.type==='chemistry').length,1);
const added=saved.find(e=>e.type==='chemical_addition');assert.equal(added.test_before_dose_id,'p8-test');assert.equal(added.calculation.measurement_timestamp,fresh[1].timestamp);
assert.equal(added.calculation.source_measurements.fc_ppm,.5);assert.equal(review(),null);
for(const ev of [{type:'soak',bathers:1,duration_minutes:15},{type:'water_top_off',gallons:5},{type:'chemical_addition',product:'7.5% liquid bleach',amount:1,unit:'fl oz'},{type:'water_change',full:true,new_fill_cycle_id:'other'}]){
 w.extra={...ev,id:'later',timestamp:ts(.005),fill_cycle_id:'p8'};run('write([...recent,extra]);render()');assert.equal(review(),null,ev.type);
}
w.recent[1].timestamp=ts(2);run('write(recent);render()');assert.equal(review(),null);
console.log('Action guidance: '+combinations+' chemistry combinations, sequencing, estimates, partial retests, fill isolation and non-blocking deferral passed');dom.window.close();
