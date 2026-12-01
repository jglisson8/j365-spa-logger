const assert=require('node:assert/strict'),harness=require('./app-harness.cjs');
const start=Date.parse('2026-11-01T08:00Z'),now=start+8*3600000,rows=[{id:'demand-fill',type:'water_change',timestamp:new Date(start).toISOString(),full:true,gallons:395,new_fill_cycle_id:'demand-fill',starting_cya_ppm:30,starting_borates_ppm:40},...Array.from({length:6},(_,i)=>({id:'demand-'+i,type:'chemistry',fill_cycle_id:'demand-fill',timestamp:new Date(start+(i+1)*3600000).toISOString(),ph:7.3+i*.001,ta_ppm:100,fc_ppm:5*Math.exp(-.01*i)}))];
const h=harness();h.c.now=now;h.c.rows=rows;h.c.Date=class extends Date{constructor(...a){super(...(a.length?a:[now]))}static now(){return now}};
h.run('builds=0;const originalFramework=buildParameterFramework;buildParameterFramework=function(...args){builds++;return originalFramework(...args)};uiPerformanceRun(()=>actionContext(rows,now))');
assert.ok(h.c.builds<=2,'Six idle readings must not repeatedly build the full chemistry framework: '+h.c.builds);
console.log('PASS: idle action context uses '+h.c.builds+' full-framework build(s), not one for every historical pH/TA cutoff');
// A view is lazy, but every requested field must match the complete model.
h.run('builds=0;view=parameterFrameworkView(rows,now);expected=originalFramework(rows,now)');
assert.equal(h.c.builds,0);
for(const field of ['fill','parameters','automaticPairs','responses','borates'])assert.equal(h.run('JSON.stringify(view.'+field+')'),h.run('JSON.stringify(expected.'+field+')'),field);
assert.equal(h.c.builds,1,'All demanded fields share one exact-cutoff build');
// Compare eager and demand-driven execution across all release journeys and
// multiple future checkpoints, including partial acid, tablets and new fills.
const eager=harness();eager.run('parameterFrameworkView=(events,now)=>buildParameterFramework(events,now)');
const optimized=harness(),journeys=require('./fixtures/forecast-journeys.cjs');
for(const journey of journeys)for(const offset of [0,3600000,86400000]){
 const at=Date.parse(journey.now)+offset;
 for(const app of [eager,optimized]){app.c.rows=journey.events;app.c.at=at;app.c.Date=class extends Date{constructor(...a){super(...(a.length?a:[at]))}static now(){return at}};}
 for(const expression of ['fcProjection(rows,at)','balanceProjection(rows,"ph",at)','balanceProjection(rows,"ta_ppm",at)'])assert.equal(optimized.run('JSON.stringify('+expression+')'),eager.run('JSON.stringify('+expression+')'),journey.id+' '+offset+' '+expression);
}
// Each historical cutoff owns its own view; newer fill context cannot leak in.
h.c.later=[...rows,{id:'next-fill',type:'water_change',full:true,new_fill_cycle_id:'next-fill',timestamp:new Date(now+3600000).toISOString()}];
h.run('earlyView=parameterFrameworkView(later,now);lateView=parameterFrameworkView(later,now+7200000)');
assert.equal(h.run('earlyView.fill'),'demand-fill');assert.equal(h.run('lateView.fill'),'next-fill');
assert.equal(h.run('JSON.stringify(earlyView.parameters)'),h.run('JSON.stringify(originalFramework(later,now).parameters)'));
assert.equal(h.run('JSON.stringify(lateView.parameters)'),h.run('JSON.stringify(originalFramework(later,now+7200000).parameters)'));
console.log('PASS: lazy field demand, exact eager FC/pH/TA parity for all release journeys and future checkpoints, isolated historical/fill cutoffs');
