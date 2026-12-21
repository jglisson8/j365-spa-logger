const assert=require('node:assert/strict'),{c,run,element}=require('./app-harness.cjs')();
element('fcMinimum').value='3';
const hour=3600000,t=Date.parse('2026-12-01T08:00Z');
let id=0;
const event=(h,type,fields)=>({id:'plan-'+(++id),type,timestamp:new Date(t+h*hour).toISOString(),fill_cycle_id:'f',...fields});
const test=(h,fc_ppm,water_appearance)=>event(h,'chemistry',{fc_ppm,water_appearance});
const rows=[event(-1,'water_change',{full:true,new_fill_cycle_id:'f',gallons:395,starting_cya_ppm:30}),
 test(0,8),test(12,4),test(24,2),event(25,'soak',{duration_minutes:60,bathers:3,showered:false}),
 test(30,8,'cloudy'),test(34,5),test(38,3)];
const original=JSON.stringify(rows);
function prepare(events=rows,at=38){
 c.ev=events;c.at=t+at*hour;c.p=run('fcProjection(ev,at)');
}
function plan(hours=3,target=5){
 c.next=c.at+hours*hour;c.target=target;
 return run("postSoakPlan(ev,p,at,next,target,{lower:3,upper:10},productForRole('bleach'))");
}
prepare();
assert.equal(c.p.recovery.fit.count,2);
const r=plan();
assert.ok(r.oz>0,JSON.stringify(r));
assert.ok(r.excess>0&&r.expected>=5&&r.expected<5.02);
prepare([...rows.slice(0,-1),test(38,3,'clear')]);
assert.equal(plan().oz,r.oz);
assert.equal(plan().excess,r.excess);
assert.doesNotMatch(run('recoveryMessage(p.recovery)'),/cloudy/i);
prepare();
assert.ok(Math.abs(r.peak-r.background-r.excess-r.expected)<1e-7);
const fit=c.p.recovery.fit;
const survival=h=>Math.exp(-fit.normalK*h-(fit.k-fit.normalK)*(1-Math.exp(-fit.lambda*h))/fit.lambda);
assert.ok(Math.abs(r.peak*survival(3)-r.expected)<1e-7);
assert.ok(Math.abs(r.withoutDose-r.current*survival(3))<1e-7,'Compare at the same test time, including the recovery taper');
assert.ok(Math.abs(r.withoutDose-run('chartProjectionValue(p,next)'))<1e-7);
assert.ok(plan(1).oz<r.oz);
c.p.excessDemand.ppm=99;
assert.equal(plan().oz,r.oz,'Never add the displayed 12-hour figure on top of the curve');
assert.ok(plan(4,9).reason);
assert.ok(plan(25).reason);
assert.equal(JSON.stringify(rows),original);
prepare(rows,38.5);assert.ok(plan().reason);
prepare(rows.slice(0,-1),34);assert.ok(plan().reason);
prepare([...rows,event(38,'chemical_addition',{product:'7.5% bleach',amount:1,unit:'fl oz'})]);assert.ok(plan().reason);
prepare([...rows,test(39,0)],39);assert.ok(plan().reason);
prepare([...rows,test(39,4,'clear')],39);assert.ok(plan().reason);
prepare();c.p.recovery.fit.priorEpisodes=1;assert.ok(plan().reason);
prepare();c.p.demandBalance={outstanding:3};assert.ok(plan().reason);
prepare();c.p=JSON.parse(JSON.stringify(c.p));assert.ok(plan().oz>0);
prepare([...rows.slice(0,-1),test(38,3),test(38.05,3)],38.05);assert.ok(plan().reason);
prepare([...rows.slice(0,-1),{...test(38,3),cc_ppm:1}]);assert.ok(plan().reason);
prepare([...rows.slice(0,-1),{...test(38,3),measurement_method:'test_strip'}]);assert.ok(plan().reason);
prepare();assert.ok(plan(1,2).reason);
prepare();assert.ok(plan(1,10).reason);
// A heavy session needs independent comparable soaks, not three tests
// from the same one. A later retest clears the alert, not this requirement.
const heavy=[...rows.slice(0,5),test(26.1,4)];
function simulateHeavy(at){
 prepare(at===26.1?heavy:[...heavy,test(at,4)],at);
 c.p.soakFit.adaptive={ready:true,checks:4,mae:.3};
 c.p.delayed={ready:true,tau:1,rate:.002,pairs:[1,2,3].map(i=>({
  soak_id:'old-'+i,soak_end:t-i*hour,showered:false,load:180}))};
}
simulateHeavy(26.1);
assert.ok(plan(1).oz>0);
assert.equal(plan(1).heavy,true);
c.p.delayed.pairs.forEach(x=>x.soak_id='same');
assert.ok(plan(1).reason);
simulateHeavy(29.2);
c.p.delayed.pairs=[];
assert.ok(plan(1).reason);
console.log('PASS: measured recovery plan, nonlinear retention, one-dose bounds, stale, prior, zero and repeat blocks');
