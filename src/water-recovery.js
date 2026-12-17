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
    isStripParameter(latest,'fc_ppm')||latest.condition_conflicts?.length||
    tabletOverlap(events,at,now,fill).length)return null;
 const bleach=e=>e.type==='chemical_addition'&&!isTabletRecord(e)&&!isDichlor(e)&&!e.historical&&
  modelTime(e)!=null&&effectiveModelFill(e,events)===fill&&bleachDosePpm(e,events)?.ppm>0;
 const knownSoak=e=>e.type==='soak'&&!e.historical&&modelTime(e)!=null&&effectiveModelFill(e,events)===fill&&
  e.bathers>0&&e.duration_minutes>0&&typeof e.showered==='boolean';
 if(latest.fc_ppm===0&&!following.some(bleach))return null;
 if(following.some(e=>!isFcBalancingAddition(e)&&!bleach(e)&&!knownSoak(e)))return null;
 // Do not revive stale evidence after a dilution or a change of sanitizer.
 let from=Math.max(episode.since,at-48*hour);
 for(const e of events){
  const t=modelTime(e);
  if(t==null||t<from||timelineOrder(e,latest)>=0||effectiveModelFill(e,events)!==fill)continue;
  if(e.type==='water_change'||e.type==='water_top_off'||e.type==='chemical_addition'&&!isFcBalancingAddition(e)&&!bleach(e))
   from=t;
 }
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
  if(row)pairs.push({from:a.id,to:b.id,k:row.k,mid:(start+end)/2,end,weight:row.weight});
 }
 if(!pairs.length)return null;
 const last=pairs.at(-1).end;
 for(const pair of pairs)pair.weight*=2**(-(last-pair.end)/(24*hour));
 // Half an idle interval of shrinkage. Never infer slower loss from cloudiness
 // or extrapolate an extreme single observation without a cap.
 const rate=(.5*model.k+pairs.reduce((s,r)=>s+r.weight*r.k,0))/(.5+pairs.reduce((s,r)=>s+r.weight,0));
 if(!(rate>model.k))return null;
 const taper=recoveryTaper(pairs,model.k,events,fill);
 // A quick retest updates the concentration, not the age of the demand.
 // Credit only time between non-depleted tests since the last fitted pair.
 let active=0,previous=last,available=true;
 for(const sample of samples){
  const t=modelTime(sample);
  if(t<=last)continue;
  const positive=sample.fc_ppm>=FC_EXTRA.minResidual;
  if(available&&positive)active+=(t-previous)/hour;
  previous=t;available=positive;
 }
 const k=model.k+(Math.min(4*model.k,rate)-model.k)*Math.exp(-taper.lambda*active);
 return {count:pairs.length,pairs,k,normalK:model.k,...taper};
}
// Provisional excess-demand half-life (not FC half-life). Shrink the log
// slope of consecutive excess rates toward 24 h; constrain to 6–96 h.
function recoveryTaper(pairs,normal,events,fill){
 const prior=Math.LN2/24,slow=Math.LN2/96,fast=Math.LN2/6;
 let total=prior,weight=1,comparisons=0;
 for(let i=1;i<pairs.length;i++){
  const a=pairs[i-1],b=pairs[i],h=(b.mid-a.mid)/3600000;
  if(!(a.k>normal&&b.k>normal&&h>0)||a.to!==b.from&&events.some(e=>{
   const t=modelTime(e);
   return t>a.mid&&t<b.mid&&effectiveModelFill(e,events)===fill&&
    (e.type==='soak'||e.type==='water_top_off'||e.type==='water_change'||isExposure(e)||
     e.type==='chemistry'&&(e.fc_ppm<FC_EXTRA.minResidual||isStripParameter(e,'fc_ppm')));
  }))continue;
  const slope=Math.log((a.k-normal)/(b.k-normal))/h,w=Math.min(a.weight,b.weight);
  total+=w*Math.max(slow,Math.min(fast,slope));weight+=w;comparisons++;
 }
 return {lambda:total/weight,comparisons};
}
// Integrate k0 + excess * exp(-lambda * hours) from a fixed event anchor.
// Below the existing residual floor, hold the remaining demand until a dose.
// Delayed bather loss uses the ordinary kernel in short, mean-rate steps.
function recoverySegment(p,anchor,to){
 const fit=p.model.recoveryFit,base=fit.normalK,lambda=fit.lambda;
 let excess=anchor.excessK,v=anchor.v,t=anchor.t;
 const delayed=p.delayed?.ready&&p.delayedSoaks.length;
 while(t<to&&v>0){
  const h=Math.min((to-t)/3600000,delayed ? .25 : Infinity);
  const integral=hours=>-excess*Math.expm1(-lambda*hours)/lambda;
  const end=Math.min(to,t+h*3600000);
  const value=(dt,active)=>{
   const loss=base*dt+integral(active)+excess*Math.exp(-lambda*active)*(dt-active);
   return Math.max(0,v*Math.exp(-loss)-(delayed?delayedProjectionLoss(p,t,t+dt*3600000,loss/dt):0));
  };
  let active=v>FC_EXTRA.minResidual?h:0;
  if(active&&value(h,h)<FC_EXTRA.minResidual){
   let lo=0,hi=h;
   for(let i=0;i<36;i++){
    const mid=(lo+hi)/2;
    if(value(mid,mid)>FC_EXTRA.minResidual)lo=mid;else hi=mid;
   }
   active=hi;
  }
  v=value(h,active);excess*=Math.exp(-lambda*active);t=end;
 }
 return {v,excess};
}
function applyRecoveryCurve(p,fit,now,minimum){
 // Preserve ordinary bleach calibration and delayed-demand coefficients.
 // Replay the original jumps, not the constant-rate residuals between them.
 const points=p.points,base=fit.normalK;
 p.model={...p.model,recoveryFit:fit};
 points[0].excessK=fit.k-base;points[0].k=fit.k;
 for(let i=1;i<points.length;i++){
  const point=points[i],state=recoverySegment(p,points[i-1],point.t);
  point.excessK=state.excess;point.k=base+state.excess;
  point.v=Math.max(0,state.v+point.jump_delta);
 }
 const last=points.at(-1),current=recoverySegment(p,last,now);
 p.current=current.v;p.value=last.v;p.model.k=base+current.excess;
 p.model.maxK=Math.max(p.model.maxK,fit.k);
 p.range=null;p.cross=now;
 if(minimum>0&&p.current>minimum){
  // Ordinary decay alone bounds time to crossing from above.
  let lo=now,hi=now+3600000*Math.log(p.current/minimum)/base+1;
  for(let i=0;i<45;i++){
   const mid=(lo+hi)/2;
   if(recoverySegment(p,last,mid).v>minimum)lo=mid;else hi=mid;
  }
  p.cross=hi;
 }
 p.status='Water recovery: excess FC loss tapers toward normal. Test FC to confirm.';
 return p;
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
