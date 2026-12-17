// History only: theoretical dose change and a separately validated forecast
// at the next test. Never rerun today's model and call it a saved prediction.
function historyDoseKeys(dose){
 if(dose.type!=='chemical_addition'||dose.historical||dose.tablet_dispenser||!Number.isFinite(modelTime(dose)))return [];
 const kind=historyAdditionKind(dose);
 return kind==='chlorine'?['fc_ppm']:kind==='acid'?['ph','ta_ppm']:kind==='bicarbonate'?['ta_ppm','ph']:[];
}
function historyElapsed(ms){
 const m=Math.floor(ms/60000);
 if(m<1)return '<1 min';
 return [m>=1440?Math.floor(m/1440)+' d':'',m%1440>=60?Math.floor(m%1440/60)+' h':'',m%60?m%60+' min':''].filter(Boolean).join(' ');
}
function historyDoseFollowups(records){
 // Index the full active log once, independent of History filters/pagination.
 const next=new Map(),labels=new Map(),now=Date.now();
 const replaced=new Set(records.map(e=>e.supersedes_event_id));
 const active=records.filter(e=>!replaced.has(e.id)&&!e.record_removal&&Number.isFinite(modelTime(e))&&modelTime(e)<=now);
 for(const e of active.sort(timelineOrder).reverse()){
  if(e.type==='water_change'&&e.full){next.clear();continue;}
  if(e.historical||!e.fill_cycle_id)continue;
  if(e.type==='chemistry'){
   for(const key of ['fc_ppm','ph','ta_ppm'])if(Number.isFinite(e[key])||key==='ph'&&e.ph_bounds)next.set(key,e);
  }else for(const key of historyDoseKeys(e)){
   const test=next.get(key);
   if(!test||test.fill_cycle_id!==e.fill_cycle_id||modelTime(test)<=modelTime(e))continue;
   const name={fc_ppm:'FC',ph:'pH',ta_ppm:'TA'}[key];
   labels.set(e.id,'Next '+name+' test · '+historyElapsed(modelTime(test)-modelTime(e))+' later');break;
  }
 }
 return labels;
}
function historyDoseDetails(id,records=read()){
 const dose=records.find(e=>e.id===id);
 if(!dose||!historyDoseKeys(dose).length)return '';
 const replaced=new Set(records.map(e=>e.supersedes_event_id).filter(Boolean));
 if(replaced.has(id)||dose.record_removal)return '';
 const events=uniqueAerationFinishes(records.filter(e=>!replaced.has(e.id)&&!e.record_removal),records);
 Object.defineProperty(events,'acidAudit',{value:records});
 const now=Date.now(),at=modelTime(dose),fill=effectiveModelFill(dose,events);
 if(!fill||at>now)return '';
 const ordered=events.filter(e=>Number.isFinite(modelTime(e))&&modelTime(e)<=now).sort(timelineOrder);
 const pos=ordered.indexOf(dose);
 if(pos<0)return '';
 // A refill is a hard stop even when a later entry retained a stale fill ID.
 const boundary=e=>e.type==='water_change'&&e.full;
 const past=ordered.slice(0,pos),future=ordered.slice(pos+1);
 const start=past.findLastIndex(boundary),end=future.findIndex(boundary);
 if(start>=0&&past[start].new_fill_cycle_id!==fill)return '';
 const before=past.slice(start+1),after=end<0?future:future.slice(0,end);
 const activity=e=>['chemical_addition','soak','water_change','water_top_off'].includes(e.type)||isExposure(e);
 const panels=historyDoseKeys(dose).map(key=>{
  const name={fc_ppm:'FC',ph:'pH',ta_ppm:'TA'}[key],unit=key==='ph'?'':' ppm';
  const fmt=n=>n.toFixed(key==='ph'?2:1);
  const signed=n=>(n>0?'+':'')+fmt(n)+unit;
  const test=e=>e.type==='chemistry'&&!e.historical&&effectiveModelFill(e,events)===fill&&
   (Number.isFinite(e[key])||key==='ph'&&e.ph_bounds);
  const reading=e=>{
   const b=e.ph_bounds;
   if(key==='ph'&&b)return b.operator?(b.operator==='>='?'≥':'>')+b.value:b.minimum+'–'+b.maximum;
   return (isStripParameter(e,key)?'Strip ≈':'')+fmt(e[key])+unit;
  };
  const prev=before.findLast(test),next=after.find(test);
  const change=key==='fc_ppm'?bleachDosePpm(dose,events)?.ppm:key==='ta_ppm'?theoreticalTaChange(dose,events):null;
  const immediate=prev&&at-modelTime(prev)<=3600000&&!before.slice(before.indexOf(prev)+1).some(activity)
   &&!isStripParameter(prev,key)&&Number.isFinite(prev[key])&&Number.isFinite(change)&&prev[key]+change>=0;
  let effect=immediate?reading(prev)+' → ≈'+fmt(prev[key]+change)+unit:
   Number.isFinite(change)?'≈'+signed(change):'';
  if(!effect&&prev)effect='Before: '+reading(prev)+(at===modelTime(prev)?'':' · '+historyElapsed(at-modelTime(prev))+' earlier');
  if(!effect&&!next)return '';
  const lines=[];
  if(effect)lines.push('<div>'+esc(effect)+(Number.isFinite(change)?' <small>theoretical</small>':'')+'</div>');
  if(immediate&&at>modelTime(prev))lines.push('<small>Based on test '+esc(historyElapsed(at-modelTime(prev)))+' before dose</small>');
  if(next){
   const elapsed=modelTime(next)-at,strip=isStripParameter(next,key);
   const intervening=after.slice(0,after.indexOf(next)).some(activity);
   const review=elapsed>0&&!strip&&Number.isFinite(next[key])&&next.forecast_review?
    validForecastReviews(events,key).find(r=>r.event.id===next.id):null;
   const valid=Number.isFinite(review?.predicted)&&review.observed===next[key];
   lines.push('<small>Next test · '+esc(elapsed?historyElapsed(elapsed)+' later':'same time')+'</small>');
   if(valid){
    const label=[review.review_origin==='timestamp_recalculated'?'Replayed forecast':'Forecast',
     review.prediction_basis?.conditional?'conditional':'',review.extrapolated?'extrapolated':''].filter(Boolean).join(' · ');
    lines.push('<div>'+label+' ≈'+fmt(review.predicted)+unit+'</div>');
   }
   lines.push('<div>'+(strip?'':'Measured ')+esc(reading(next))+'</div>');
   if(valid)lines.push('<div>Measured − forecast: '+signed(next[key]-review.predicted)+'</div>');
   else if(!strip&&Number.isFinite(next[key]))lines.push('<small>No matching forecast saved</small>');
   if(intervening)lines.push('<small>Other activity occurred before this test. It doesn’t isolate this dose.</small>');
  }else lines.push('<small>No later '+name+' test in this fill</small>');
  return '<section><strong>'+name+'</strong>'+lines.join('')+'</section>';
 }).join('');
 return panels?'<div class="dose-results"><h3>Dose & follow-up</h3>'+panels+'</div>':'';
}
