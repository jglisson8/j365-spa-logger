// Prediction-error learning only. Never changes central chemistry forecasts.
const PREDICTION_LEARNING={prior_weight:6,age_days:90,max_checks:100,minimum_scale:.25};
const predictionInputs=new WeakMap(),predictionDistributions=new WeakMap();
// Very wide sensitivity scenarios can overflow the rate multiplier. Zero
// elapsed time still means no decay, including an infinite-rate scenario.
function predictionSurvival(k,hours){return hours===0?1:Math.exp(-k*hours);}
function predictionContext(p,events,key,now){
 if(key==='ph')return phContext(p,events,now);
 if(key==='ta_ppm')return taContext(p,events,now);
 return {cya_band:p.model?.currentCya?.band??null,environment:environmentContext(events,SpaTime.input(now)),dose_based:!!p.doseBased,soak_based:!!p.soakBased};
}
function predictionReferenceSd(p,key,time){
 const hours=Math.max(.25,(time-(p.t??p.points?.[0]?.t??time))/3600000);
 if(key==='ph'){
  if(p.gasFit?.ready&&p.points?.[0]?.chemistry){
   const values=[Math.max(0,1-p.gasFit.spread),1+p.gasFit.spread].flatMap(f=>[-PH_GAS.measurement_ph,PH_GAS.measurement_ph].map(d=>phGasScenarioValue(p,time,f,f,d))).filter(Number.isFinite),center=chartProjectionValue(p,time);
   if(values.length&&Number.isFinite(center))return Math.max(PH_GAS.measurement_ph,...values.map(v=>Math.abs(v-center)/1.96));
  }
  return Math.hypot(PH_UNCERTAINTY.prior_base_ph,PH_UNCERTAINTY.prior_rate_ph_sqrt_hour*Math.sqrt(hours));
 }
 const deltas=(p.points??[]).slice(1).map((b,i)=>{const a=p.points[i];return Math.abs(b.jump_delta??(b.v-a.v*(key==='fc_ppm'?Math.exp(-(a.k??p.model?.k??0)*(b.t-a.t)/3600000):1)));}),dose=deltas.reduce((a,b)=>a+b,0);
 return key==='ta_ppm'?Math.hypot(TA_UNCERTAINTY.measurement_sd_ppm,dose*TA_UNCERTAINTY.dose_response_sd_fraction):Math.hypot(FC_UNCERTAINTY.measurement_ppm,Math.abs(p.current??p.value??0)*(p.model?.k??0)*hours*FC_UNCERTAINTY.sparse_rate_log_sd,dose*FC_UNCERTAINTY.dose_fraction);
}
function predictionContextWeight(a,b,key){
 if(!a)return .25;
 if(key==='ph')return a.environment&&b.environment?phContextWeight(a,b):.25;
 const distance=Number.isFinite(a.cya_band)&&Number.isFinite(b.cya_band)?1/(1+Math.abs(a.cya_band-b.cya_band)/10):(a.cya_band===b.cya_band?1:.5);
 let w=distance;
 if(!a.environment||!b.environment||!contextMatches(a.environment,b.environment))w*=.6;
 for(const k of key==='ta_ppm'?['borate_band','dose_based','adjustment_band']:['dose_based','soak_based'])if(a[k]!==b[k])w*=.5;
 return w;
}
function predictionErrorLearning(p,events,key,now=Date.now()){
 const cutoff=Math.min(now,p.prediction_as_of??predictionInputs.get(p)?.now??now),context=predictionContext(p,events,key,cutoff),fill=fillAtTime(events,new Date(cutoff).toISOString()),seen=new Set(),groups=new Map(),eligible=[];
 for(const r of validForecastReviews(events,key)){
  const at=modelTime(r.event),basis=r.prediction_basis;
  if(!Number.isFinite(r.error)||!Number.isFinite(r.anchor_time)||at==null||at>cutoff||r.anchor_time>=at||r.recalculation_available_at>cutoff||r.event.created_at&&parseSpaTime(r.event.created_at)>cutoff||isStripParameter(r.event,key)||r.event.historical||r.extrapolated&&basis?.version!==1)continue;
  if(key==='fc_ppm'&&waterRecovery(events,at,effectiveModelFill(r.event,events),r.anchor_time))continue;
  if(tabletOverlap(events,r.anchor_time,at,effectiveModelFill(r.event,events)).length)continue;
  if(key!=='fc_ppm'&&highChlorineTest(events,effectiveModelFill(r.event,events),at))continue;
  const id=r.event.id??r.event.timestamp;if(seen.has(id))continue;seen.add(id);
  const previous=r[key==='ph'?'ph_context':key==='ta_ppm'?'ta_context':'uncertainty_context'];
  let weight=predictionContextWeight(previous,context,key)*Math.exp(-Math.max(0,cutoff-at)/86400000/PREDICTION_LEARNING.age_days);
  if((effectiveModelFill(r.event,events)??null)!==(fill??null))weight*=.35;
  if(basis?.version===1){
   if(!!basis.historical_prior!==!!p.historical_prior)weight*=.5;
   if(!!basis.conditional!==!!(p.workingBound||p.partialAcid?.scenario))weight*=.5;
   if(!!basis.estimated_inventory!==!!(p.chemistry?.estimated_cya||p.model?.currentCya?.inventory_allowance))weight*=.5;
   if(!!r.extrapolated!==(p.forecast_kind==='extrapolated'||cutoff>(p.supported_until??p.horizon??Infinity)))weight*=.35;
  }
  const window=r[key==='ph'?'ph_interval':key==='ta_ppm'?'ta_interval':'uncertainty'],band=window?.current_band;
  const frozen=Number.isFinite(basis?.reference_sd)&&basis.reference_sd>0?basis.reference_sd:Array.isArray(band)&&band.every(Number.isFinite)&&Number.isFinite(r.predicted)?Math.max(Math.abs(band[0]-r.predicted),Math.abs(band[1]-r.predicted))/1.96:null;
  const fallback=key==='ph'?Math.hypot(.25,.08*Math.sqrt((at-r.anchor_time)/3600000)):key==='ta_ppm'?5:Math.max(.2,.1*Math.abs(r.predicted??1)*Math.sqrt((at-r.anchor_time)/3600000));
  const reference=Math.max(key==='ph'?.1:key==='ta_ppm'?5:.2,frozen??fallback),group=String(effectiveModelFill(r.event,events))+'|'+r.anchor_time;
  if(weight<.005)continue;
  eligible.push({id,weight,group,standardized:r.error/reference});
 }
 const rows=eligible.slice(-PREDICTION_LEARNING.max_checks);for(const r of rows)groups.set(r.group,(groups.get(r.group)??0)+r.weight);
 let weight=0,sum=0;for(const r of rows){r.weight/=Math.max(1,groups.get(r.group));weight+=r.weight;sum+=r.weight*r.standardized**2;}
 const prior=PREDICTION_LEARNING.prior_weight,variance=(prior+sum)/(prior+weight),scale=Math.max(PREDICTION_LEARNING.minimum_scale,Math.sqrt(variance*(1+1/(prior+weight))/(1+1/prior)));
 const result={version:1,checks:rows.length,evidence_weight:weight,scale,coefficient_scale:Math.sqrt(variance/(prior+weight)),prior_weight:prior,calibrated:false,evidence_ids:rows.map(r=>r.id),context};
 Object.defineProperty(result,'weights',{value:Object.fromEntries(rows.map(r=>[r.id,r.weight]))});return result;
}
function frozenPredictionWindow(window){if(!window)return window;const {learning,...rest}=window;return {...rest,...(learning?{learning:{version:learning.version,checks:learning.checks,evidence_weight:learning.evidence_weight,scale:learning.scale,prior_weight:learning.prior_weight}}:{})};}
function adaptiveHistoricalBand(p,t){
 const input=predictionInputs.get(p);if(!input||!p.historical_prior)return null;
 if(p.key==='ph'){
  if(!p.gasFit?.ready)return null;
  const fit=predictionErrorLearning(p,input.events,'ph',input.now),spread=p.gasFit.spread*fit.scale,postDose=p.points.some(a=>input.events.some(e=>e.id===a.event_id&&e.type==='chemical_addition')),values=[];
  for(const c of [Math.max(0,1-spread),1+spread])for(const a of [Math.max(0,1-spread),1+spread])for(const d of [-PH_GAS.measurement_ph,PH_GAS.measurement_ph])for(const dose of postDose?[1-PH_GAS.dose_fraction*fit.scale,1+PH_GAS.dose_fraction*fit.scale]:[1])values.push(phGasScenarioValue(p,t,c,a,d,Math.max(0,dose)));
  const finite=values.filter(Number.isFinite);return finite.length?[values.includes(-Infinity)?6:Math.min(...finite),values.includes(Infinity)?9:Math.max(...finite)]:null;
 }
 if(!predictionDistributions.has(p))fcUncertainty(p,input.events,input.now);
 const band=predictionDistributions.get(p)?.(t),strip=stripProjectionRange(p,t);
 return band&&strip?[Math.min(band[0],strip[0]),Math.max(band[1],strip[1])]:band??null;
}
function predictionLearningText(window){const q=window?.learning;return q?' Range learning: '+q.checks+' qualifying check(s), '+q.evidence_weight.toFixed(1)+' weighted. Measurement variability is retained.':'';}
function setupPredictionLearning(){
 const fc=fcProjection,balance=balanceProjection;
 fcProjection=function(events,now=Date.now()){const p=fc(events,now);p.prediction_as_of=now;predictionInputs.set(p,{events,now});return p;};
 balanceProjection=function(events,key,now=Date.now()){const p=balance(events,key,now);p.prediction_as_of=now;predictionInputs.set(p,{events,now});return p;};
}
setupPredictionLearning();
