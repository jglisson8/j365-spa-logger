const assert=require('node:assert/strict'),{c,run,element}=require('./app-harness.cjs')();
const hr=3600000,t=Date.parse('2026-11-12T15:00Z'),k=.04,stamp=h=>new Date(t+h*hr).toISOString();
let id=0;
const event=(h,type,fields)=>({id:'fixture-'+(++id),timestamp:stamp(h),fill_cycle_id:'f',type,...fields});
const fc=(h,v)=>event(h,'chemistry',{fc_ppm:v}),bath=(h,n)=>event(h,'soak',{bathers:n,duration_minutes:15,showered:true,temperature_f:104}),
 bleach=h=>event(h,'chemical_addition',{amount:1,unit:'fl oz',product:'7.5% bleach'});
const rows=[event(-5,'water_change',{full:true,new_fill_cycle_id:'f',gallons:395,starting_cya_ppm:30}),fc(-4,7),fc(-2,7*Math.exp(-2*k)),fc(0,7*Math.exp(-4*k))];
let v=rows.at(-1).fc_ppm;
for(let i=0;i<5;i++){
 const start=i*8;
 rows.push(bath(start+.5,2),bleach(start+1),bath(start+1.5,1),bleach(start+3));
 const decay=h=>Math.exp(-k*h);
 v=v*decay(8)-1*decay(7.5)+1.49*decay(7)-.5*decay(6.5)+1.49*decay(5);
 rows.push(fc(start+8,v));
}
c.rows=rows;c.now=t+40*hr;
const original=JSON.stringify(rows),fit=run('batherCalibration(rows,now)');
assert.equal(fit.rows.length,5);
assert.ok(Math.abs(fit.rate-2)<1e-6);
assert.ok(Math.abs(fit.rows[0].batherHours-.75)<1e-8);
assert.ok(Math.abs(fit.rows[0].additions-2.98)<1e-6);
assert.ok(Math.abs(fit.rows[0].total-fit.rows[0].background-1.5)<1e-6);
assert.ok(Math.abs(fit.ounces-2/1.49)<1e-6);
assert.ok(fit.checks>0&&fit.mae<1e-6);
assert.equal(JSON.stringify(rows),original);
// At 60 hours the previous hard cutoff discarded even a well-timed late soak.
function spaced(hours,at=hours-4,extra=[],lead=6){
 const end=rows[3].fc_ppm*Math.exp(-k*hours)-.5*Math.exp(-k*(hours-at))+1.49*Math.exp(-k*lead);
 c.spacedRows=[...rows.slice(0,4),bath(at,1),bleach(hours-lead),...extra,fc(hours,end)];
 return run('batherCalibration(spacedRows,Infinity)');
}
assert.equal(spaced(60).n,1);
assert.equal(spaced(60,56,[],3).censored,1);
assert.ok(Math.abs(spaced(72).rate-2)<1e-6);
assert.equal(spaced(72.01).n,0);
assert.equal(spaced(60,1).n,0);
assert.equal(spaced(60,56,[event(30,'water_top_off',{gallons:3})]).n,0);
assert.equal(spaced(60,56,[event(30,'note',{operating_condition:{key:'uv_enabled',value:false}})]).n,0);
const longRow=spaced(60).rows[0];
assert.equal(longRow.weight,.5);
assert.equal(spaced(48).rows[0].weight,1);
c.mixedEvidence=[fit.rows[0],longRow,longRow];
assert.equal(run('batherStats(mixedEvidence)').ready,false);
assert.equal(run('batherStats([...mixedEvidence,...mixedEvidence.slice(1)])').ready,true);
for(const extra of [event(1.7,'water_top_off',{gallons:1}),event(2,'note',{operating_condition:{key:'uv_enabled',value:true}}),event(2,'chemical_addition',{product:'unknown',amount:1,unit:'cup'}),fc(8,0)]){
 c.extra=extra;assert.ok(!run('batherCalibration([...rows,extra],now)').rows.some(r=>r.start===t));
}
c.zero=[...rows.slice(0,-1),fc(40,0)];
assert.equal(run('batherCalibration(zero,now)').censored,1);
assert.equal(run('batherCalibration(rows,now-8*3600000)').rows.length,4);
element('fcMinimum').value='3';
const projected=run('fcProjection(rows,now)');
assert.ok(Math.abs(projected.soakFit.rate*60-2)<1e-6);
const finalBath=bath(40.1,1),retest=fc(40.6,4);
c.recent=[...rows,finalBath,retest];
c.at=t+40.6*hr;c.next=t+42*hr;
c.p={points:[{t:c.at,event_id:retest.id,v:4,k}],current:4,model:{k,intervals:[]},horizon:c.at+5*hr,
 delayed:{ready:true,tau:1,rate:.02},delayedSoaks:[{end:t+40.35*hr,load:15,showered:true}],
 soakFit:{adaptive:{ready:true,checks:5,mae:.2}}};
const plan=()=>run("postSoakPlan(recent,p,at,next,5,{lower:3,upper:10},productForRole('bleach'))");
const result=plan();
assert.ok(result.oz>0&&result.expected>=5&&result.expected<5.02,JSON.stringify(result));
assert.ok(Math.abs(result.remaining-.3*Math.exp(-.25)*(1-Math.exp(-1.4)))<1e-7);
assert.ok(Math.abs(result.peak-result.remaining-result.background-result.expected)<1e-8);
c.p.soakFit.rate=.19;assert.equal(plan().oz,result.oz,'Do not charge entry demand after retest');
c.recent.push(bleach(40.5));assert.ok(plan().reason);c.recent.pop();
c.p.delayed.ready=false;assert.ok(plan().reason);c.p.delayed.ready=true;
c.p.model.k=c.p.points[0].k=1;assert.match(plan().reason,/limit/);
c.next+=48*hr;assert.match(plan().reason,/future/);
// Representative Mountain-time evening soak, then a measured retest and
// subsequent bleach. No private records or assumed production coefficients.
const evening={...bath(1,1),timestamp:'2026-11-12T18:00',duration_minutes:30};
const eveningDose={...bleach(1),timestamp:'2026-11-12T18:45',amount:.25,unit:'cup'};
const morning={...fc(1,2.3),timestamp:'2026-11-13T08:00'};
c.evening=[...rows.slice(0,4),evening,eveningDose,morning];
const night=run("batherCalibration(evening,Date.parse('2026-11-13T16:00Z'))");
assert.equal(night.rows.length,1);assert.equal(night.rows[0].batherHours,.5);
assert.ok(night.rows[0].background>0);
c.evening.push({...eveningDose,id:'corrected-bleach',supersedes_event_id:eveningDose.id,amount:.2});
assert.ok(run('batherCalibration(evening,now)').rate<night.rate);
c.hiddenZero=[...rows.slice(0,4),bath(.5,4),{...bleach(2),amount:2},fc(4,1)];
assert.equal(run('batherCalibration(hiddenZero,now)').censored,1);
const history=require('./fixtures/bather-history.cjs')();
c.timeline=history.rows;c.clock=history.now;
const live=run('fcProjection(timeline,clock)');
assert.ok(live.delayed.ready);
assert.ok(live.soakFit.adaptive.ready,JSON.stringify(live.soakFit.adaptive));
assert.ok(Math.abs(live.soakFit.rate*60-2)<.01);
c.live=live;
const integrated=run("postSoakPlan(timeline,live,clock,clock+3600000,6,{lower:3,upper:10},productForRole('bleach'))");
assert.ok(integrated.oz>0,JSON.stringify(integrated));
assert.ok(Math.abs(integrated.remaining-.3*Math.exp(-.25)*(1-Math.exp(-1)))<.001);
c.groups=Array.from({length:16},(_,i)=>({showered:i%2===0,uv:i===1,minutes:15,rate:i%2?4:2}));
assert.equal(run('batherEffects(groups).length'),1);
assert.equal(run('batherEffects(groups)[0].key'),'showered');
assert.equal(run('batherEffects(groups.slice(0,7)).length'),0);
c.badTime=[...rows,{...bath(10,1),timestamp:'2026-11-12',date_precision:'date_only'}];
assert.ok(run('batherCalibration(badTime,now)').rows.length<fit.n);
c.strip=[...rows.slice(0,-1),{...rows.at(-1),measurement_method:'test_strip'}];
assert.equal(run('batherCalibration(strip,now)').rows.length,4);
c.sparse={...live,soakFit:{adaptive:{ready:false}}};
assert.match(run("postSoakPlan(timeline,sparse,clock,clock+3600000,6,{lower:3,upper:10},productForRole('bleach'))").reason,/comparable/);
console.log('PASS: timed multi-soak and multi-dose mass balance, censoring, confounders and forward checks');
