const assert=require('node:assert/strict'),harness=require('./app-harness.cjs');
const h=harness(),{c,run}=h;
const now=Date.parse('2026-10-04T00:00-06:00');c.Date=class extends Date{constructor(...a){super(...(a.length?a:[now]))}static now(){return now}};
c.history=[{id:'correction-fill',type:'water_change',timestamp:'2026-10-01T00:00',full:true,new_fill_cycle_id:'cycle',gallons:395,starting_cya_ppm:30,starting_borates_ppm:40},...[1,3,5].map(n=>({id:'correction-baseline-'+n,type:'chemistry',timestamp:'2026-10-01T'+String(n).padStart(2,'0')+':00',fc_ppm:4*Math.exp(-.1*(n-1)),ph:7.5,ta_ppm:110,fill_cycle_id:'cycle'}))];
c.test={id:'correction-original-test',type:'chemistry',timestamp:'2026-10-01T07:00',fc_ppm:2.2,ph:7.5,ta_ppm:110,fill_cycle_id:'cycle'};
c.test.forecast_review=run('automaticForecastReview(test,history)');
const frozen=JSON.stringify(c.test.forecast_review);
// Backdated history is not a reason to score the old prediction as if the
// dose were known. Prove the original ledger first, then hold the test out.
c.saved={...c.test,created_at:'2026-10-01T13:01:00Z'};
c.rinse={id:'late-rinse',type:'maintenance',activity:'filter_rinse',timestamp:'2026-10-01T06:30',created_at:'2026-10-01T13:02:00Z',fill_cycle_id:'cycle'};
c.late={id:'late-bleach',type:'chemical_addition',product:'7.5% liquid bleach',amount:.5,unit:'cup',timestamp:'2026-10-01T05:15',created_at:'2026-10-01T14:00:00Z',fill_cycle_id:'cycle'};
const auditRows=extra=>run('write([...history,saved,'+extra+']);validForecastReviews(activeEvents(),"fc_ppm")');
const rinsed=auditRows('rinse')[0];
assert.equal(rinsed?.review_origin,'history_recalculated');
assert.equal(rinsed.predicted,c.saved.forecast_review.parameters.fc_ppm.predicted);
const dosed=auditRows('rinse,late')[0];
assert.equal(dosed.predicted,run('automaticForecastReview(saved,[...history,rinse,late]).parameters.fc_ppm.predicted'));
assert.ok(dosed.predicted>rinsed.predicted);
assert.equal(dosed.recalculation_available_at,Date.parse(c.late.created_at));
assert.equal(run('predictionErrorLearning(fcProjection(activeEvents()),activeEvents(),"fc_ppm",Date.parse("2026-10-01T13:55Z")).checks'),0);
assert.equal(run('predictionErrorLearning(fcProjection(activeEvents()),activeEvents(),"fc_ppm").checks'),1);
assert.equal(auditRows('{...late,source_test_id:saved.id}').length,0);
assert.equal(auditRows('{...late,created_at:undefined}').length,0);
assert.equal(auditRows('{...late,product:"Unknown"}').length,0);
assert.equal(auditRows('{...late,timestamp:"2026-10-01T08:00"}')[0].review_origin,'frozen');
assert.equal(JSON.stringify(c.saved.forecast_review),frozen);
// Recovery of a deleted input must never use that input in the new forecast.
c.beforeDelete={...c.saved};
c.tomb={id:'late-delete',type:'note',timestamp:c.rinse.timestamp,record_removal:true,supersedes_event_id:c.rinse.id,created_at:c.late.created_at};
c.earlyRinse={...c.rinse,created_at:'2026-10-01T12:40:00Z'};
c.beforeDelete.forecast_review=run('automaticForecastReview(saved,[...history,earlyRinse])');
run('write([...history,earlyRinse,beforeDelete,tomb])');
assert.equal(run('validForecastReviews(activeEvents(),"fc_ppm")[0]?.review_origin'),'history_recalculated');
assert.equal(run('validForecastReviews(activeEvents(),"fc_ppm")[0].predicted'),rinsed.predicted);
// Legacy timestamp ordering is an identity check, not a change of time zone.
c.mixed=[...c.history,{id:'mixed-time',type:'note',timestamp:'2026-10-01T08:00Z'}];
c.legacy={...c.saved,forecast_review:{...c.saved.forecast_review,version:1,evidence_digest:run('forecastEvidenceDigest(mixed,legacyReviewOrder)')}};
assert.notEqual(c.legacy.forecast_review.evidence_digest,run('forecastEvidenceDigest(mixed)'));
assert.equal(run('validForecastReviews([...mixed,legacy],"fc_ppm")[0].review_origin'),'frozen');
assert.equal(run('validForecastReviews([...mixed,{...legacy,forecast_review:{...legacy.forecast_review,version:2}}],"fc_ppm").length'),0);
c.sameMinute={...c.late,timestamp:c.saved.timestamp,created_at:'2026-10-01T13:00:00Z',product:'Leisure Time Spa Down',unit:'tbsp'};
c.oldOrder={...c.saved,forecast_review:{...c.saved.forecast_review,version:1}};
assert.equal(run('validForecastReviews([...history,sameMinute,oldOrder],"ta_ppm")[0].review_origin'),'frozen');
assert.equal(run('(()=>{const prior=confirmedAcidRetestDoseId;try{confirmedAcidRetestDoseId=e=>e.id===oldOrder.id?sameMinute.id:null;return validForecastReviews([...history,sameMinute,oldOrder],"ta_ppm")[0]?.review_origin}finally{confirmedAcidRetestDoseId=prior}})()'),'history_recalculated');
assert.equal(auditRows('late')[0].predicted,dosed.predicted);
assert.equal(run('validForecastReviews(activeEvents(),"fc_ppm")[0].predicted'),dosed.predicted);
assert.ok(auditRows('{...late,amount:.25}')[0].predicted<dosed.predicted);
assert.equal(auditRows('{...late,created_at:"2026-10-06T00:00Z"}').length,0);
assert.equal(auditRows('late,{...saved,id:"competing-test",forecast_review:null}').length,0);
assert.equal(auditRows('late,{...history[0],id:"new-fill",timestamp:"2026-10-01T06:00",new_fill_cycle_id:"two",created_at:late.created_at}').length,0);
const check=run('testForecastComparison(test.id,[...history,test])');
assert.match(check,/Forecast.*Measured.*Difference/s);
assert.match(check,/Forecast details.*FC · 2 h/s);
c.samples=Array.from({length:4},(_,i)=>({
 event:{...c.test,id:'trend-'+i,timestamp:'2026-10-01T0'+(2*i+1)+':00'},
 anchor_time:Date.parse('2026-10-01T0'+2*i+':00-06:00'),error:-.4,predicted:2.6,observed:2.2,
 uncertainty:{current_band:[2,3]},review_origin:'frozen'
}));
const detail=(modify='samples')=>run('forecastCheckDetail(samples[3],"fc_ppm","FC",1,'+modify+',history,"cycle")');
assert.match(detail(),/Inside.*2.0–3.0 ppm.*high.*4/s);
assert.doesNotMatch(detail('samples.slice(1)'),/high/);
assert.doesNotMatch(detail('samples.map((r,i)=>i?r:{...r,error:.2})'),/high/);
c.samples[3].uncertainty.current_band=[2.3,3];
assert.match(detail(),/Below/);
c.samples[3].uncertainty.lower_supported=false;
assert.doesNotMatch(detail(),/Below|Inside/);
assert.match(run('forecastCheckDetail(samples[3],"fc_ppm","FC",1,samples,[...history,...["06:00","06:30","07:00"].map(t=>({type:"chemical_addition",timestamp:"2026-10-01T"+t,fill_cycle_id:"cycle"}))],"cycle")'),/2 doses/);
assert.match(check,/FC.*2\.2.*pH.*TA/s);
assert.equal(run('testForecastComparison(test.id,[...history,{...test,measurement_method:"test_strip"}])'),'');
assert.equal(run('testForecastComparison(test.id,[...history,{...test,fill_cycle_id:"other"}])'),'');
assert.equal(run('testForecastComparison(test.id,[...history,{...test,forecast_review:null}])'),'');
assert.equal(run('testForecastComparison(test.id,[...history,{...test,forecast_review:{...test.forecast_review,evidence_digest:"stale"}}])'),'');
c.corrected={...c.test,id:'correction-updated-test',timestamp:'2026-10-01T08:00',created_at:'2026-10-02T12:00:00Z',supersedes_event_id:c.test.id,correction_reason:'Correct actual test time'};
c.expected=run('automaticForecastReview(corrected,history)');
run('write([...history,test,corrected])');
assert.match(run('testForecastComparison(corrected.id,activeEvents())'),/Replayed/);
assert.equal(run('testForecastComparison(test.id,activeEvents())'),'');
for(const key of ['fc_ppm','ph','ta_ppm']){
 c.key=key;const rows=run('validForecastReviews(activeEvents(),key)');assert.equal(rows.length,1,key+' timestamp correction must be reevaluated, not permanently discarded');
 assert.equal(rows[0].event.id,c.corrected.id);assert.equal(rows[0].predicted,c.expected.parameters[key].predicted);assert.equal(rows[0].observed,c.corrected[key]);assert.equal(rows[0].error,c.corrected[key]-rows[0].predicted);assert.equal(rows[0].review_origin,'timestamp_recalculated');assert.equal(rows[0].original_scored_at,c.test.timestamp);
}
assert.notEqual(run('validForecastReviews(activeEvents(),"fc_ppm")[0].predicted'),c.test.forecast_review.parameters.fc_ppm.predicted,'Do not reuse the forecast for the old time');
assert.equal(JSON.stringify(c.test.forecast_review),frozen);assert.equal(JSON.stringify(c.corrected.forecast_review),frozen,'Never overwrite the copied frozen snapshot');
c.future={id:'correction-future-poison',type:'chemistry',timestamp:'2026-10-01T09:00',fc_ppm:40,ph:6,ta_ppm:500,fill_cycle_id:'cycle'};
const before=JSON.stringify(run('validForecastReviews(activeEvents(),"fc_ppm").map(r=>[r.predicted,r.error])'));
run('write([...history,test,corrected,future])');assert.equal(JSON.stringify(run('validForecastReviews(activeEvents(),"fc_ppm").map(r=>[r.predicted,r.error])')),before,'No subsequent reading or superseded target may leak into the prediction');
assert.equal(run('predictionErrorLearning(fcProjection(activeEvents()),activeEvents(),"fc_ppm").checks'),1,'Corrected comparisons can inform learning after the correction is available');
assert.equal(JSON.stringify(c.test.forecast_review),frozen);
// In-place historical time corrections qualify too, without requiring a new ID.
c.inPlace={...c.test,timestamp:c.corrected.timestamp};run('write([...history,inPlace])');assert.equal(run('validForecastReviews(activeEvents(),"fc_ppm").length'),1);
// A multi-step correction cannot use any superseded version as its own input.
c.final={...c.corrected,id:'correction-final-test',timestamp:'2026-10-01T08:30',supersedes_event_id:c.corrected.id};run('write([...history,test,corrected,final])');
assert.equal(run('validForecastReviews(activeEvents(),"fc_ppm").length'),1);
assert.equal(run('correctedReviewPrefix(activeEvents(),final).acidAudit.some(e=>[test.id,corrected.id,final.id].includes(e.id))'),false);
// A comparison must not influence a historical forecast before its correction
// was recorded. It becomes eligible for subsequent real forecasts afterward.
run('write([...history,test,corrected])');assert.equal(run('predictionErrorLearning(fcProjection(activeEvents()),activeEvents(),"fc_ppm",Date.parse("2026-10-01T12:00-06:00")).checks'),0);
// Recalculate on changed inputs; do not keep a stale cached answer.
c.dose={id:'correction-intervening-dose',type:'chemical_addition',timestamp:'2026-10-01T07:30',fill_cycle_id:'cycle',product:'7.5% liquid bleach',amount:.25,unit:'cup'};
run('write([...history,test,corrected,dose])');assert.ok(run('validForecastReviews(activeEvents(),"fc_ppm")[0].predicted')>c.expected.parameters.fc_ppm.predicted);
c.selfSourced={...c.dose,test_before_dose_id:c.test.id};run('write([...history,test,corrected,selfSourced])');assert.equal(run('validForecastReviews(activeEvents(),"fc_ppm").length'),0,'A dose sourced from the held-out test cannot leak that answer through its input snapshot');
c.unknown={...c.dose,id:'correction-unsupported-dose',product:'Unidentified treatment'};run('write([...history,test,corrected,unknown])');assert.equal(run('validForecastReviews(activeEvents(),"fc_ppm").length'),0,'Unsupported chemistry remains excluded');
c.strip={...c.corrected,measurement_method:'test_strip'};run('write([...history,test,strip])');for(const key of ['fc_ppm','ph','ta_ppm']){c.key=key;assert.equal(run('validForecastReviews(activeEvents(),key).length'),0,'Strip results do not become clean calibration checks');}
c.high={...c.corrected,fc_ppm:12};run('write([...history,test,high])');assert.equal(run('validForecastReviews(activeEvents(),"ph").length'),0);assert.equal(run('validForecastReviews(activeEvents(),"ta_ppm").length'),0,'High chlorine interference stays excluded');
c.bound={...c.corrected,ph:undefined,ph_bounds:{operator:'>=',value:8}};run('write([...history,test,bound])');assert.equal(run('validForecastReviews(activeEvents(),"ph").length'),0,'8+ is not an exact observation');
c.tablet={...c.dose,id:'correction-tablet',product:'GLB 1-inch trichlor tablets',amount:4,unit:'tablets',tablet_dispenser:{schema_version:1,action:'start',tablet_mass_g:null,available_chlorine_percent:90,purity_percent:99}};run('write([...history,test,corrected,tablet])');assert.equal(run('validForecastReviews(activeEvents(),"fc_ppm").length'),0,'Tablet release does not contaminate bleach/idle calibration');
// Cross-fill corrections use the new fill's samples, never the old fill anchor.
c.refill={id:'correction-new-fill',type:'water_change',timestamp:'2026-10-01T07:30',full:true,new_fill_cycle_id:'new-cycle',gallons:395,starting_cya_ppm:30,starting_borates_ppm:40};
c.initial={id:'correction-new-baseline',type:'chemistry',timestamp:'2026-10-01T07:30',fill_cycle_id:'new-cycle',fc_ppm:1,ph:7.4,ta_ppm:100};
run('write([...history,test,corrected,refill,initial])');assert.equal(run('validForecastReviews(activeEvents(),"fc_ppm").length'),0,'A stale fill assignment is not silently repaired');
c.newFillCorrected={...c.corrected,fill_cycle_id:'new-cycle'};run('write([...history,test,newFillCorrected,refill,initial])');const newRows=run('validForecastReviews(activeEvents(),"ph")');assert.equal(newRows.length,1);assert.ok(newRows[0].anchor_time>=Date.parse('2026-10-01T07:30-06:00'));
c.sameTime={...c.newFillCorrected,timestamp:c.initial.timestamp};run('write([...history,test,sameTime,refill,initial])');assert.equal(run('validForecastReviews(activeEvents(),"ph").length'),0,'A coincident initial baseline is not an elapsed forecast check');
// Removal and a future-dated correction cannot create observations for learning.
c.remove={id:'correction-removal',type:'note',timestamp:c.corrected.timestamp,supersedes_event_id:c.corrected.id,record_removal:true};run('write([...history,test,corrected,remove])');assert.equal(run('validForecastReviews(activeEvents(),"fc_ppm").length'),0);
c.futureCorrected={...c.corrected,timestamp:'2026-10-05T08:00'};run('write([...history,test,futureCorrected])');assert.equal(run('validForecastReviews(activeEvents(),"fc_ppm").length'),0);
assert.equal(JSON.stringify(c.test.forecast_review),frozen);
console.log('PASS: timestamp-corrected FC/pH/TA comparisons, no self/future leakage, learning eligibility and preserved original frozen snapshots');
// An intentional DST-fold correction may change the instant while preserving
// the displayed wall-clock time. Detect that from the original as-of snapshot.
const dst=harness();dst.c.Date=class extends Date{constructor(...a){super(...(a.length?a:['2026-11-03T12:00:00Z']))}static now(){return Date.parse('2026-11-03T12:00:00Z')}};
dst.c.history=[{...c.history[0],timestamp:'2026-10-31T16:00'},...[0,2,4].map((hours,i)=>({...c.history[i+1],timestamp:['2026-10-31T20:00','2026-10-31T22:00','2026-11-01T00:00'][i],fc_ppm:4*Math.exp(-.1*hours)}))];
dst.c.early={...c.test,id:'dst-original-test',timestamp:'2026-11-01T01:30',timestamp_instant:'2026-11-01T07:30:00Z',utc_offset_minutes:-360,time_zone:'America/Denver'};dst.c.early.forecast_review=dst.run('automaticForecastReview(early,history)');
dst.c.late={...dst.c.early,id:'dst-corrected-test',timestamp_instant:'2026-11-01T08:30:00Z',utc_offset_minutes:-420,supersedes_event_id:dst.c.early.id,created_at:'2026-11-02T12:00:00Z'};
dst.run('write([...history,early,late])');const dstRows=dst.run('validForecastReviews(activeEvents(),"fc_ppm")');assert.equal(dstRows.length,1);assert.equal(dstRows[0].review_origin,'timestamp_recalculated');assert.ok(dstRows[0].predicted<dst.c.early.forecast_review.parameters.fc_ppm.predicted,'The later repeated hour includes another hour of decay');
console.log('PASS: explicit-instant/DST correction with unchanged wall-clock text is reevaluated at the corrected instant');
