// Derived timestamp-correction replays only. Never rewrite a frozen review or
// persist new events. var is intentional: model helpers can run during startup
// before this generated block's position has been reached.
var forecastReviewReplayState;
function forecastCheckDetail(review,key,label,places,checks,events,fill){
 const start=review.anchor_time,end=modelTime(review.event);
 const minutes=Math.round((end-start)/60000);
 const elapsed=[minutes>=60&&Math.floor(minutes/60)+' h',minutes%60&&minutes%60+' min'].filter(Boolean).join(' ')||'&lt;1 min';
 const counts=new Map();
 for(const e of events){
  const t=modelTime(e);
  if(!Number.isFinite(t)||t<start||timelineOrder(e,review.event)>=0||e.record_removal||
     (e.fill_cycle_id&&e.fill_cycle_id!==fill))continue;
  const kind=isCondition(e)?'setting change':e.type==='maintenance'&&e.custom_activity==='Standalone jets'?'jet session':
   ({chemical_addition:'dose',soak:'soak',water_top_off:'top-off',water_change:'water change'})[e.type];
  if(kind&&!(t===start&&(isCondition(e)||e.type==='water_change'&&e.full)))counts.set(kind,(counts.get(kind)||0)+1);
 }
 const lines=[...counts].map(([k,n])=>n+' '+k+(n===1?'':'s'));
 const window=key==='fc_ppm'?review.uncertainty:key==='ph'?review.ph_interval:review.ta_interval;
 const band=window?.current_band;
 if(Array.isArray(band)&&band.length===2&&band.every(Number.isFinite)&&band[0]<=band[1]&&
    window.ready!==false&&window.lower_supported!==false&&window.upper_supported!==false){
  const position=review.observed<band[0]?'Below':review.observed>band[1]?'Above':'Inside';
  const digits=position==='Inside'?places:Math.max(places,2);
  lines.unshift(position+' forecast range '+band.map(n=>n.toFixed(digits)).join('–')+(key==='ph'?'':' ppm'));
 }
 // Descriptive streak only. Don't mix fills, horizon bands or recovery regimes.
 const bandName=accuracyGroups([review],key).keys().next().value;
 const candidates=bandName?checks.filter(r=>modelTime(r.event)<=end&&r.extrapolated===review.extrapolated&&
   accuracyGroups([r],key).has(bandName)&&effectiveModelFill(r.event,events)===fill&&
   fillAtTime(events,new Date(r.anchor_time).toISOString())===fill):[];
 if(candidates.length>=4){
  const groups=splitAccuracyChecks(events,key,candidates);
  const peers=review.prediction_basis?.recovery_adjusted?groups.adjusted:groups.ordinary;
  for(const [name,group] of accuracyGroups(peers,key)){
   const last=[...group.values()].sort((a,b)=>a.t-b.t).slice(-4);
   if(last.length!==4||last[3].r!==review)continue;
   const errors=last.map(x=>Number(x.r.error.toFixed(places)));
   const side=errors.every(n=>n>0)?'low':errors.every(n=>n<0)?'high':null;
   if(side)lines.push('Forecast '+side+' in the last 4 checks ('+name.split(' · ').pop()+')');
  }
 }
 return '<p><strong>'+label+' · '+elapsed+' since sample</strong>'+
  (lines.length?'<br>'+lines.join(' · '):'')+'</p>';
}
// Use the pre-reading score, not the curve reanchored by this measurement.
// Only the existing validator may authorize a corrected replay.
function testForecastComparison(id,events=activeEvents()){
 const test=events.find(e=>e.id===id);
 if(!test?.forecast_review||test.type!=='chemistry'||test.historical||test.record_removal||guestPage())return '';
 const at=modelTime(test),fill=effectiveModelFill(test,events);
 if(!Number.isFinite(at)||at>Date.now()||!fill||fillAtTime(events,test.timestamp)!==fill)return '';
 const rows=[],notes=[],details=[];
 for(const [key,label,places] of [['fc_ppm','FC',1],['ph','pH',2],['ta_ppm','TA',0]]){
  if(!Number.isFinite(test[key])||isStripParameter(test,key)||key==='ph'&&test.ph_bounds)continue;
  const checks=validForecastReviews(events,key),review=checks.find(r=>r.event.id===id);
  if(!Number.isFinite(review?.predicted)||review.observed!==test[key]||
     !Number.isFinite(review.anchor_time)||review.anchor_time>=at||
     fillAtTime(events,new Date(review.anchor_time).toISOString())!==fill)continue;
  const flags=[];
  details.push(forecastCheckDetail(review,key,label,places,checks,events,fill));
  if(review.review_origin!=='frozen')flags.push('Replayed');
  if(review.prediction_basis?.conditional)flags.push('conditional');
  if(review.extrapolated)flags.push('extended');
  if(flags.length)notes.push(label+': '+flags.join(', '));
  const delta=Number((test[key]-review.predicted).toFixed(places));
  const difference=(delta>0?'+':delta<0?'−':'')+Math.abs(delta).toFixed(places);
  rows.push('<tr><th scope="row">'+label+'</th><td>≈'+review.predicted.toFixed(places)+
   '</td><td>'+test[key].toFixed(places)+'</td><td>'+difference+'</td></tr>');
 }
 if(!rows.length)return '';
 return '<section class="forecast-check"><h3>Forecast vs. test</h3><table aria-label="Forecast at test time">'+
  '<thead><tr><th scope="col">Test</th><th scope="col">Forecast</th><th scope="col">Measured</th><th scope="col">Difference</th></tr></thead>'+
  '<tbody>'+rows.join('')+'</tbody></table><small>Measured − forecast · FC and TA in ppm</small>'+
  (notes.length?'<small>'+notes.join(' · ')+'</small>':'')+
  '<details><summary>Forecast details</summary>'+details.join('')+'</details></section>';
}
function correctedReviewPrefix(events,test){
 const ledger=events.acidAudit??events,byId=new Map(ledger.map(e=>[e.id,e])),excluded=new Set();
 let current=test;
 while(current&&!excluded.has(current.id)){excluded.add(current.id);const parent=current.supersedes_event_id;if(!parent)break;current=byId.get(parent);if(!current)excluded.add(parent);}
 const before=e=>!excluded.has(e.id)&&timelineOrder(e,test)<0;
 const prefix=events.filter(before);
 // The audit ledger must not leak the superseded test's answer, or a later
 // measurement, into an acid/aeration calibration used by the replay.
 Object.defineProperty(prefix,'acidAudit',{value:ledger.filter(before)});
 Object.defineProperty(prefix,'reviewExcludedIds',{value:excluded});
 return prefix;
}
function timestampCorrectedReview(test,events){
 const prefix=correctedReviewPrefix(events,test),at=modelTime(test);
 if(at==null||at>Date.now()||test.historical||!test.timestamp.includes('T'))return null;
 // A dose snapshot explicitly sourced from this held-out test cannot serve as
 // independent earlier evidence if the test has been moved to after the dose.
 if(prefix.some(e=>e.type==='chemical_addition'&&[e.test_before_dose_id,e.source_test_id,e.calculation?.acid_response_correction?.test_id].some(id=>id&&prefix.reviewExcludedIds.has(id))))return null;
 const boundary=prefix.filter(e=>e.type==='water_change'&&e.full&&modelTime(e)<=at).sort(timelineOrder).at(-1);
 if(boundary&&test.fill_cycle_id&&test.fill_cycle_id!==boundary.new_fill_cycle_id)return null;
 const cache=forecastReviewReplayState.replayed,key=JSON.stringify([test,forecastEvidenceDigest(prefix),forecastEvidenceDigest(prefix.acidAudit)]);
 if(cache.has(key))return cache.get(key);
 cache.set(key,null); // Fail closed on accidental recursion; normal prefixes shrink.
 const review=automaticForecastReview(test,prefix);cache.set(key,review);return review;
}
function setupCorrectedForecastReviewUi(){
 if(typeof window==='undefined'||typeof document.querySelector!=='function')return;
 const previous=renderForecastChecks;
 renderForecastChecks=function(events){
  previous(events);
  const panel=$('forecastChecks');if(!panel)return;
  const counts=['fc_ppm','ph','ta_ppm'].map(key=>({key,n:automaticQuality(events,key).rows.filter(r=>r.review_origin==='timestamp_recalculated').length})).filter(x=>x.n);
  if(!counts.length)return;
  const note=document.createElement('p');note.className='help';note.id='correctedForecastChecks';
  note.textContent='Timestamp-corrected replays: '+counts.map(x=>({fc_ppm:'FC',ph:'pH',ta_ppm:'TA'}[x.key])+' '+x.n).join(' · ')+'. Recalculated with the current model using only preceding events—not the original forecasts shown at the time. Original saved comparisons remain unchanged.';
  panel.prepend(note);
  for(const p of panel.querySelectorAll('p'))if(p.textContent.includes('their frozen provisional bands'))p.textContent=p.textContent.replace('their frozen provisional bands','their saved/recalculated bands');
 };
}
function collectForecastReviews(events,key){
 const outer=!forecastReviewReplayState;
 if(outer)forecastReviewReplayState={replayed:new Map()};
 try{
  const replaced=new Set(events.map(e=>e.supersedes_event_id).filter(Boolean));
  const active=events.filter(e=>!e.record_removal&&!replaced.has(e.id));
  Object.defineProperty(active,'acidAudit',{value:events.acidAudit??events});
  const rows=[];
  for(const e of active.filter(e=>e.type==='chemistry'&&e.forecast_review).sort(timelineOrder)){
   const saved=e.forecast_review,p=saved.parameters?.[key],at=modelTime(e);
   const moved=typeof saved.scored_at==='string'&&(saved.scored_at!==e.timestamp||Object.values(saved.parameters??{}).some(v=>Number.isFinite(v?.prediction_basis?.as_of)&&v.prediction_basis.as_of!==at));
   const prefix=active.filter(x=>timelineOrder(x,e)<0);
   const changed=!moved&&saved.scored_at===e.timestamp&&(!p||p.observed===e[key])&&
    (saved.observation_digest||prefix.some(isCondition))&&saved.evidence_digest!==forecastEvidenceDigest(prefix)&&
    (saved.observation_digest??saved.evidence_digest)===forecastEvidenceDigest(prefix.filter(x=>!isCondition(x)));
   if(!moved&&!changed){
    if(p&&saved.scored_at===e.timestamp&&p.observed===e[key]&&saved.evidence_digest===forecastEvidenceDigest(prefix))rows.push({event:e,...p,review_origin:'frozen'});
    continue;
   }
   const replay=timestampCorrectedReview(e,active),parameter=replay?.parameters?.[key];
   if(!parameter||!Number.isFinite(parameter.anchor_time)||parameter.anchor_time>=at)continue;
   const available=[at,...[e.created_at,e.updated_at].map(t=>t?parseSpaTime(t):null)].filter(Number.isFinite);
   rows.push({event:e,...parameter,review_origin:moved?'timestamp_recalculated':'conditions_recalculated',original_scored_at:saved.scored_at,original_app_version:saved.app_version,recalculated_app_version:replay.app_version,recalculation_evidence_digest:replay.evidence_digest,recalculation_available_at:Math.max(...available)});
  }
  return rows;
 }finally{if(outer)forecastReviewReplayState=null;}
}
