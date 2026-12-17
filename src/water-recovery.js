// Derive from active records on each replay. A missing observation is not clear.
// A recovery sample can start a new pair, but cannot validate the preceding gap.
function waterRecovery(events,end,fill,start=end){
 if(!events.some(e=>e.water_appearance&&e.water_appearance!=='clear'))return null;
 const relevant=events.filter(e=>!e.historical&&(e.water_appearance||e.type==='chemistry'&&Number.isFinite(e.fc_ppm))&&
  modelTime(e)!=null&&modelTime(e)<=end&&effectiveModelFill(e,events)===fill).sort(timelineOrder);
 let active=null,overlap=null;
 for(const e of relevant){
  const at=modelTime(e),appearance=e.water_appearance;
  if(appearance&&appearance!=='clear'){
   if(!active||active.awaitingFc||appearance!==active.appearance&&appearance!=='foamy')active={appearance,since:at};
   active.awaitingFc=false;
  }else if(active&&at>active.since){
   if(appearance==='clear')active.awaitingFc=true;
   if(active.awaitingFc&&e.type==='chemistry'&&Number.isFinite(e.fc_ppm)){
    if(at>start&&(!overlap||active.appearance!=='foamy'))overlap=active;
    active=null;
   }
  }
 }
 return overlap&&overlap.appearance!=='foamy'?overlap:active||overlap;
}
function fcRecoveryBetween(events,a,b){
 return waterRecovery(events,modelTime(b),effectiveModelFill(a,events),modelTime(a));
}
// Temporary scenario, not a calibration row. Anchor recency to the measurement
// (not the display clock) so refreshing cannot make FC jump back up.
function recoveryDecayFit(events,latest,following,now,model){
 const fill=effectiveModelFill(latest,events),episode=waterRecovery(events,now,fill),at=modelTime(latest),hour=3600000;
 if(episode?.appearance!=='cloudy'||episode.awaitingFc||at<episode.since||
    !(latest.fc_ppm>0)||isStripParameter(latest,'fc_ppm')||latest.condition_conflicts?.length||
    tabletOverlap(events,at,now,fill).length)return null;
 const bleach=e=>e.type==='chemical_addition'&&!isTabletRecord(e)&&!isDichlor(e)&&!e.historical&&
  modelTime(e)!=null&&effectiveModelFill(e,events)===fill&&bleachDosePpm(e,events)?.ppm>0;
 if(following.some(e=>!isFcBalancingAddition(e)&&!bleach(e)))return null;
 const from=Math.max(episode.since,at-48*hour);
 const samples=events.filter(e=>e.type==='chemistry'&&Number.isFinite(e.fc_ppm)&&modelTime(e)>=from&&
  modelTime(e)<=at&&effectiveModelFill(e,events)===fill).sort(timelineOrder);
 const pairs=[];
 for(let i=1;i<samples.length;i++){
  const a=samples[i-1],b=samples[i],start=modelTime(a),end=modelTime(b),hours=(end-start)/hour;
  if(hours<2||hours>24||[a,b].some(e=>e.fc_ppm<FC_EXTRA.minResidual||['left_open','blown_open'].includes(e.cover_condition))||
     conditionTransition(events,a,latest)||tabletOverlap(events,start,at,fill).length)continue;
  if(events.some(e=>e.type==='soak'&&effectiveModelFill(e,events)===fill&&modelTime(e)<start&&
     modelTime(e)+e.duration_minutes*60000+3*hour>start))continue;
  const activity=events.filter(e=>fcDisturbance(e,start,end)&&
   (isExposure(e)||aerationSessionStart(e)||modelTime(e)==null||timelineOrder(e,a)>0&&timelineOrder(e,b)<0));
  const doses=activity.filter(e=>!isFcBalancingAddition(e));
  if(doses.some(e=>!bleach(e)))continue;
  const row=supplementalDecay(events,a,b,doses,activity);
  if(row)pairs.push({from:a.id,to:b.id,k:row.k,weight:row.weight*2**(-(at-end)/(24*hour))});
 }
 if(!pairs.length)return null;
 // Half an idle interval of shrinkage. Never infer slower loss from cloudiness
 // or extrapolate an extreme single observation without a cap.
 const rate=(.5*model.k+pairs.reduce((s,r)=>s+r.weight*r.k,0))/(.5+pairs.reduce((s,r)=>s+r.weight,0));
 return rate>model.k?{count:pairs.length,pairs,k:Math.min(4*model.k,rate),normalK:model.k}:null;
}
function withRecoveryDecay(model,fit){
 return fit&&model.k>0?{...model,k:Math.max(model.k,fit.k),maxK:Math.max(model.maxK,fit.k),recoveryFit:fit}:model;
}
function recoveryEvidence(r){
 return 'Water recovery · '+r.fit.count+' recent FC interval'+(r.fit.count===1?'':'s');
}
// Reporting only. Keep the complete ledger available to audit and learning.
// A clear retest closes the episode but still scores the preceding forecast.
function splitAccuracyChecks(events,key,checks){
 const ordinary=[],adjusted=[],otherRecovery=[];
 for(const r of checks){
  if(key!=='fc_ppm'){ordinary.push(r);continue;}
  const at=modelTime(r.event),marked=r.prediction_basis?.recovery_adjusted===true;
  const episode=waterRecovery(events,at,effectiveModelFill(r.event,events),r.anchor_time);
  if(!episode&&!marked){ordinary.push(r);continue;}
  if(episode&&r.review_origin==='frozen'&&(!r.extrapolated||r.prediction_basis?.version===1)&&Number.isFinite(r.error)&&
     Number.isFinite(r.anchor_time)&&at>r.anchor_time&&r.observed>0&&!isStripParameter(r.event,key)&&!r.event.historical)
   (marked?adjusted:otherRecovery).push(r);
 }
 return {ordinary,adjusted,otherRecovery};
}
// Use the same pre-test history, timed doses and ordinary training exclusions.
// Only turn off the temporary rate. Never replay old checks to fill this field.
function recoveryReviewBasis(prefix,now,p){
 const basis={recovery_adjusted:true};
 if(p.interruption||p.forecast_stop!=null||p.strip_anchor||!Number.isFinite(p.horizon))return basis;
 const normal=fcProjectionCore(prefix,now,{useRecovery:false});
 if(!normal.blocked&&!normal.interruption&&normal.forecast_stop==null&&
    normal.points?.[0]?.t===p.points[0].t&&Number.isFinite(normal.horizon)&&Number.isFinite(normal.current))
  basis.normal_fc_ppm=normal.current;
 return basis;
}
function pairedRecoveryMiss(recent){
 const matched=recent.filter(r=>Number.isFinite(r.prediction_basis?.normal_fc_ppm)&&r.prediction_basis.normal_fc_ppm>=0&&
  Number.isFinite(r.predicted)&&Number.isFinite(r.observed));
 const miss=select=>matched.reduce((sum,r)=>sum+Math.abs(select(r)-r.observed),0)/matched.length;
 return matched.length?{count:matched.length,adjusted:miss(r=>r.predicted),normal:miss(r=>r.prediction_basis.normal_fc_ppm)}:null;
}
function recoveryAccuracy(rows){
 const recent=rows.slice(-20),count=recent.length;
 return {count,mae:count?recent.reduce((sum,r)=>sum+Math.abs(r.error),0)/count:null,paired:pairedRecoveryMiss(recent),windows:accuracyWindows(rows,'fc_ppm',true)};
}
function recoveryComparison({paired:p,count}){
 if(!p)return '';
 if(p.count===count)return ' · Normal decay would miss by '+p.normal.toFixed(2)+' ppm on the same '+(count===1?'test':'tests')+' (lower is better)';
 return ' · '+p.count+' matched check'+(p.count===1?'':'s')+' · '+(p.count===1?'miss':'average miss')+
  ': recovery '+p.adjusted.toFixed(2)+' vs normal '+p.normal.toFixed(2)+' ppm (lower is better)';
}
function recoveryAccuracyDetail(n){
 return n===1?'1 check · absolute miss':'Average absolute miss · '+n+' checks';
}
function recoveryMessage(r){
 return r.awaitingFc?'Water reported clear. Test FC to re-establish the baseline.':
  (r.fit?recoveryEvidence(r)+' · ':'')+'FC forecast less reliable · '+(r.appearance==='other'?'unusual water appearance':r.appearance+' water')+'. Avoid soaking. Check FC, CC, pH and filtration; log Clear and retest FC once resolved.';
}
