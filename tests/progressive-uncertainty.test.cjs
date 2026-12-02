const assert=require('node:assert/strict'),h=require('./app-harness.cjs')();
assert.ok(h.run('learnedFcSpread([{ratio:1}],.1,.03).sd')<.1,'A first qualifying component check must influence uncertainty, not wait for eight');
const now=Date.parse('2026-11-25T18:00:00-07:00'),start=now-8*3600000;
h.c.Date=class extends Date{constructor(...a){super(...(a.length?a:[now]))}static now(){return now}};
h.element('fcMinimum').value='1';h.element('taLowerThreshold').value='60';h.element('taUpperThreshold').value='90';
h.c.events=[{id:'learn-fill',type:'water_change',full:true,new_fill_cycle_id:'learn-fill',timestamp:new Date(start-86400000).toISOString(),gallons:395,starting_cya_ppm:30,starting_borates_ppm:40}];
h.c.now=now;h.c.fc={current:4,t:start,prediction_as_of:now,historical_prior:{local_pairs:0},model:{k:Math.log(2)/12,minK:.03,maxK:.09,intervals:[],currentCya:{band:30}},points:[{t:start,v:4*Math.exp(Math.log(2)/12*8),k:Math.log(2)/12}],cross:now+24*3600000};
h.c.ta={kind:'balance',key:'ta_ppm',current:80,t:start,prediction_as_of:now,points:[{t:start,v:90,rate:0},{t:start+3600000,v:80,rate:0}],horizon:now+72*3600000,effects:{},assumptions:[]};
const originalReviews=h.run('validForecastReviews');h.c.testRows=[];h.run('validForecastReviews=()=>testRows');
function checks(key,error,count=1,sameAnchor=false){
 h.c.key=key;const context=h.run('predictionContext(key==="fc_ppm"?fc:ta,events,key,now)');
 return Array.from({length:count},(_,i)=>({event:{id:'check-'+i,type:'chemistry',timestamp:new Date(now-(i+1)*60000).toISOString(),fill_cycle_id:'learn-fill'},anchor_time:now-(sameAnchor?6:i+2)*3600000,predicted:key==='fc_ppm'?4:80,observed:(key==='fc_ppm'?4:80)+error,error,extrapolated:false,prediction_basis:{version:1,reference_sd:1},[key==='fc_ppm'?'uncertainty_context':'ta_context']:context}));
}
function window(key,rows){h.c.testRows=rows;h.c.key=key;return h.run('key==="fc_ppm"?fcUncertainty(fc,events,now):taUncertainty(ta,events,now)');}
const width=w=>w.current_band[1]-w.current_band[0];
for(const key of ['fc_ppm','ta_ppm']){
 const empty=window(key,[]),one=window(key,checks(key,0)),few=window(key,checks(key,0,3)),many=window(key,checks(key,0,40)),surprise=window(key,checks(key,key==='ta_ppm'?25:5));
 assert.equal(empty.learning.scale,1);assert.equal(one.checks,1);assert.ok(one.learning.scale<1&&one.learning.scale>.8,'One observation has limited but nonzero influence');
 assert.ok(few.learning.scale<one.learning.scale&&many.learning.scale<few.learning.scale);
 assert.ok(width(one)<width(empty),'First consistent '+key+' check narrows the modeled component');
 assert.ok(width(surprise)>width(empty),'A surprising '+key+' result widens instead of shrinking with sample count');
 assert.ok(width(many)>0);assert.equal(one.calibrated,false);assert.equal(one.current_band.includes(Infinity),false);
 const duplicate=window(key,checks(key,0,30,true));assert.ok(duplicate.learning.evidence_weight<=1+1e-12,'Repeated tests of one anchor cannot masquerade as independent intervals');
 const future={...checks(key,0)[0],event:{...checks(key,0)[0].event,timestamp:new Date(now+3600000).toISOString()}};
 const backdatedFuture={...checks(key,0)[0],event:{...checks(key,0)[0].event,created_at:new Date(now+3600000).toISOString()}};
 assert.equal(window(key,[future,backdatedFuture]).checks,0);
 const strip={...checks(key,0)[0],event:{...checks(key,0)[0].event,measurement_method:'test_strip'}};assert.equal(window(key,[strip]).checks,0);
 const uncertain=checks(key,0).map(r=>({...r,prediction_basis:{...r.prediction_basis,historical_prior:true,conditional:true,estimated_inventory:true}}));assert.ok(window(key,uncertain).learning.evidence_weight<one.learning.evidence_weight);
 const extended=checks(key,0).map(r=>({...r,extrapolated:true}));assert.ok(window(key,extended).learning.evidence_weight>0,'Identified extended predictions can be checked at reduced weight');
 assert.equal(window(key,extended.map(r=>({...r,prediction_basis:undefined}))).checks,0,'Legacy extended records with no provenance are not silently promoted');
}
const cleanTA=window('ta_ppm',checks('ta_ppm',0,100));assert.ok(width(cleanTA)>15,'TA measurement variability remains, even with highly consistent evidence');assert.equal(cleanTA.drift_supported,false);assert.equal(cleanTA.earliest,null);
h.c.testRows=checks('fc_ppm',0).map(r=>({...r,extrapolated:true,prediction_basis:{...r.prediction_basis,historical_prior:true}}));h.c.matching={...h.c.fc,forecast_kind:'extrapolated'};
assert.ok(h.run('predictionErrorLearning(matching,events,"fc_ppm",now).evidence_weight')>.99,'Matching prior-based extended forecasts are not permanently downweighted just for being estimates');
// A cloned fixed-as-of projection cannot learn from later measurements when
// the chart queries its range at a future time.
h.c.testRows=checks('fc_ppm',0);h.c.later=now+86400000;const atStart=h.run('predictionErrorLearning(fc,events,"fc_ppm",now).scale');
h.c.testRows.push({...h.c.testRows[0],event:{...h.c.testRows[0].event,id:'future-check',timestamp:new Date(now+3600000).toISOString()},error:20});assert.equal(h.run('predictionErrorLearning({...fc},events,"fc_ppm",later).scale'),atStart);
h.c.validOriginal=originalReviews;h.run('validForecastReviews=validOriginal');
console.log('PASS: first-check FC/TA updates, gradual shrinkage, surprising-error widening, variability floors, duplicate/strip/future exclusions, prior/context weights and fixed-as-of clones');
// Gas-equilibrium pH ranges use the same progressive evidence, rather than
// bypassing validation whenever a CO2 fit is available.
const phApp=require('./app-harness.cjs')(),journey=require('./fixtures/forecast-journeys.cjs').find(j=>j.id==='steady-water'),phNow=Date.parse(journey.now);
phApp.c.Date=class extends Date{constructor(...a){super(...(a.length?a:[phNow]))}static now(){return phNow}};phApp.c.rows=journey.events;phApp.c.now=phNow;
phApp.run('p=balanceProjection(rows,"ph",now);ctx=phContext(p,rows,now);savedReviews=validForecastReviews;testRows=[];validForecastReviews=()=>testRows');
const phBase=phApp.run('phUncertainty(p,rows,now)');assert.equal(phBase.gas_scenarios,true);
const phContext=phApp.c.ctx;
phApp.c.testRows=[{event:{id:'gas-review',type:'chemistry',timestamp:new Date(phNow-60000).toISOString(),fill_cycle_id:'qa-fill'},anchor_time:phNow-3600000,error:0,predicted:7.4,observed:7.4,ph_context:phContext,prediction_basis:{version:1,reference_sd:.1}}];
const phOne=phApp.run('phUncertainty(p,rows,now)');assert.equal(phOne.checks,1);assert.ok(phOne.learning.scale<1);assert.ok(width(phOne)<=width(phBase));
phApp.c.testRows[0].error=.5;const phBad=phApp.run('phUncertainty(p,rows,now)');assert.ok(phBad.learning.scale>1);assert.ok(width(phBad)>width(phBase));assert.equal(phBad.calibrated,false);
phApp.run('validForecastReviews=savedReviews');
// A newly scored prior-based prediction is additive and immutable. Invalid
// evidence, strip-only outcomes, bounds and tablet release stay excluded.
const audit=require('./app-harness.cjs')(),fill=(id,timestamp,cya,borates)=>({id,type:'water_change',full:true,new_fill_cycle_id:id,timestamp,gallons:395,starting_cya_ppm:cya,starting_borates_ppm:borates}),test=(id,cycle,timestamp,extra)=>({id,type:'chemistry',fill_cycle_id:cycle,timestamp,...extra});
audit.c.rows=[fill('old','2026-10-01T08:00',30,40),test('old-a','old','2026-10-02T08:00',{fc_ppm:6,ph:7.3,ta_ppm:110}),test('old-b','old','2026-10-02T12:00',{fc_ppm:5,ph:7.35,ta_ppm:110}),test('old-c','old','2026-10-02T16:00',{fc_ppm:4,ph:7.4,ta_ppm:110}),fill('new','2026-11-20T08:00',5,0),test('new-start','new','2026-11-21T08:00',{fc_ppm:5,ph:7.4,ta_ppm:150})];
audit.c.next=test('new-test','new','2026-11-21T12:00',{fc_ppm:4.5,ph:7.45,ta_ppm:150});const auditNow=Date.parse('2026-11-21T13:00:00-07:00');audit.c.Date=class extends Date{constructor(...a){super(...(a.length?a:[auditNow]))}static now(){return auditNow}};
const review=audit.run('automaticForecastReview(next,rows)');assert.equal(review.version,2);
for(const key of ['fc_ppm','ph']){assert.ok(review.parameters[key]);assert.equal(review.parameters[key].prediction_basis.historical_prior,true);assert.ok(review.parameters[key].prediction_basis.reference_sd>0);}
audit.c.next.forecast_review=review;audit.c.rows.push(audit.c.next);const frozen=JSON.stringify(review);
assert.equal(audit.run('validForecastReviews(rows,"fc_ppm").length'),1);assert.equal(audit.run('predictionErrorLearning(fcProjection(rows),rows,"fc_ppm").checks'),1);
audit.run('fcProjection(rows);balanceProjection(rows,"ph");taUncertainty(balanceProjection(rows,"ta_ppm"),rows)');assert.equal(JSON.stringify(review),frozen);
audit.c.changed=audit.c.rows.map(e=>e.id==='old-a'?{...e,fc_ppm:6.1}:e);assert.equal(audit.run('validForecastReviews(changed,"fc_ppm").length'),0);assert.equal(audit.run('predictionErrorLearning(fcProjection(changed),changed,"fc_ppm").checks'),0);
audit.c.bounded={...audit.c.next,id:'bounded-new',forecast_review:undefined,ph:undefined,ph_bounds:{operator:'>=',value:8}};assert.equal(audit.run('automaticForecastReview(bounded,rows.slice(0,-1))?.parameters.ph'),undefined);
audit.c.strip={...audit.c.next,id:'strip-new',forecast_review:undefined,measurement_method:'test_strip'};assert.equal(audit.run('automaticForecastReview(strip,rows.slice(0,-1))'),null);
audit.c.high={...audit.c.next,id:'high-chlorine-outcome',forecast_review:undefined,fc_ppm:14};const unreliable=audit.run('automaticForecastReview(high,rows.slice(0,-1))');assert.ok(unreliable.parameters.fc_ppm);assert.equal(unreliable.parameters.ph,undefined);assert.equal(unreliable.parameters.ta_ppm,undefined,'High chlorine must not certify potentially interfered pH/TA observations');
audit.c.tablet={id:'tablet-overlap',type:'chemical_addition',fill_cycle_id:'new',timestamp:'2026-11-21T09:00',product:'GLB 1-inch trichlor tablets',amount:4,unit:'tablets',tablet_dispenser:{schema_version:1,action:'start'}};assert.equal(audit.run('automaticForecastReview({...next,forecast_review:undefined},[...rows.slice(0,-1),tablet])'),null);
console.log('PASS: progressive gas-pH sensitivity, numeric prior-based scoring, invalidated evidence exclusion, immutable frozen checks, and bounds/strips/tablet safeguards');
// Extreme error evidence may legitimately create very wide rate scenarios,
// but instantaneous evaluation at the anchor must never compute Infinity*0.
h.c.testRows=checks('fc_ppm',96).map(r=>({...r,prediction_basis:{version:1,reference_sd:.2}}));h.c.extreme={...h.c.fc,current:4,points:[{t:now,v:4,k:.05}],model:{...h.c.fc.model,k:.05,minK:1e-7,maxK:10}};
h.run('validForecastReviews=()=>testRows');assert.ok(h.run('fcUncertainty(extreme,events,now).current_band.every(Number.isFinite)'));
assert.equal(h.run('predictionContextWeight({cya_band:30},{cya_band:30},"ph")'),.25,'Incomplete legacy context is downweighted, not a runtime error');
h.c.testRows=checks('fc_ppm',0,100);h.c.precise={...h.c.fc,model:{...h.c.fc.model,intervals:Array.from({length:12},()=>({k:.05,hours:20,a:{fc_ppm:100},b:{fc_ppm:100}}))}};
assert.ok(h.run('fcUncertainty(precise,events,now).assumptions.decay_log_sd')>=.05,'Further error learning must preserve the existing minimum decay variability');
