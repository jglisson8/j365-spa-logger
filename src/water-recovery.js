// Atypical use is a retest prompt, not an appearance observation or a rate.
// Compare each session with earlier habits only. Prior fills can inform
// typical use, but only a session on this fill can trigger the prompt.
function heavySoakWatch(events,now,fill){
 const hour=3600000;
 if(!fill)return null;
 const sessions=events.filter(e=>e.type==='soak'&&!e.historical&&Number.isInteger(e.bathers)&&e.bathers>0&&
  Number.isFinite(e.duration_minutes)&&e.duration_minutes>0&&Number.isFinite(modelTime(e))&&modelTime(e)<=now).sort(timelineOrder);
 const load=e=>e.bathers*e.duration_minutes;
 for(let i=sessions.length-1;i>=0;i--){
  const e=sessions[i],start=modelTime(e),end=start+e.duration_minutes*60000;
  if(now-end>48*hour||effectiveModelFill(e,events)!==fill)continue;
  // Heuristic guardrails, not a statistical significance test. A median
  // and median absolute deviation resist a single extreme weekend.
  function baseline(before){
   const prior=sessions.slice(Math.max(0,before-30),before).filter(x=>modelTime(x)<start).map(load);
   const typical=prior.length?median(prior):null,weight=Math.min(1,prior.length/20);
   const personal=typical==null?60:Math.max(60,3*typical,typical+3*1.4826*median(prior.map(v=>Math.abs(v-typical))));
   return {typical,threshold:Math.min(180,60+weight*(personal-60))};
  }
  const {typical,threshold}=baseline(i);
  let rolling=load(e);
  let j=i-1;
  for(;j>=0&&modelTime(sessions[j])>start-24*hour;j--){
   if(effectiveModelFill(sessions[j],events)===fill)rolling+=load(sessions[j]);
  }
  const rollingLimit=Math.min(240,2*baseline(j+1).threshold);
  // A routine session at the ceiling isn't an anomaly by itself.
  const single=load(e)>=threshold&&load(e)>(typical??0);
  if(!single&&rolling<rollingLimit)continue;
  // An immediate mixing check cannot observe the whole delayed-demand window.
  if(events.some(x=>x.type==='chemistry'&&!x.historical&&Number.isFinite(x.fc_ppm)&&
    modelTime(x)>=end+3*hour&&modelTime(x)<=now&&effectiveModelFill(x,events)===fill))continue;
  return {id:e.id,minutes:load(e),typical,threshold,end,rolling,rollingLimit,single};
 }
 return null;
}
// Undiscounted demand released in a window. Unlike delayedProjectionLoss,
// unmet demand has not been chlorine in the water and cannot decay as FC.
function releasedSoakDemand(p,from,to){
 if(!p.delayed?.ready||to<=from)return 0;
 return p.delayedSoaks.reduce((sum,s)=>{
  const start=Math.max(from,s.end);
  if(start>=to)return sum;
  const f=selectDelayedFit(p.delayed,s.showered),tau=f.tau*3600000;
  return sum+s.load*f.rate*Math.exp(-(start-s.end)/tau)*(-Math.expm1(-(to-start)/tau));
 },0);
}
function fcReserveAt(p,time,lower){
 if(!Number.isFinite(time)||!Number.isFinite(lower)||!Number.isFinite(p?.current)||p.blocked||p.loadWatch||
    p.demandBalance||p.tablet_context||p.recovery||p.strip_scenarios||time>(p.supported_until??p.horizon))return null;
 const fc=chartProjectionValue(p,time);
 return Number.isFinite(fc)?fc-lower:null;
}
// Replay only the interval since the latest measured anchor. Carry forward
// unpaid demand once, not the full soak, and never turn it into a dose.
function reconcileSoakDemand(p,events,fill,now){
 if(!fill||!p.points?.length||p.tablet_context||p.strip_scenarios||p.interruption||p.blocked)return;
 const first=p.points[0];
 if(first.v===0){
  const prior=events.filter(e=>!e.historical&&(e.type==='soak'||e.type==='chemistry'&&e.fc_ppm>0)&&
   Number.isFinite(modelTime(e))&&modelTime(e)<first.t&&effectiveModelFill(e,events)===fill).sort(timelineOrder).at(-1);
  if(prior?.type==='soak')p.demandBalance={censored:true,outstanding:null,id:prior.id};
 }
 if(!Number.isFinite(p.current)||!p.model||!p.soakFit||(!p.points.some(x=>x.jump_kind==='soak')&&!p.delayed?.ready))return;
 const replay=[first];
 let outstanding=0,paid=0,id=null;
 for(let i=1;i<=p.points.length;i++){
  const a=replay.at(-1),b=p.points[i],end=b?.t??now;
  let v=fcChartValue(p,a,end);
  if(v===0&&releasedSoakDemand(p,a.t,end)>0){
   // Find the instant sanitizer runs out. Only later release goes unpaid.
   let lo=a.t,hi=end;
   for(let j=0;j<42;j++){
    const mid=(lo+hi)/2;
    if(fcChartValue(p,a,mid)>0)lo=mid;else hi=mid;
   }
   const missing=releasedSoakDemand(p,hi,end);
   if(missing>1e-8){outstanding+=missing;id??=a.event_id??first.event_id;}
  }
  if(!b)break;
  if(b.jump_kind==='soak'){
   const e=events.find(e=>e.id===b.event_id);
   if(!e)return;
   const demand=soakDemand(p.soakFit,e.bathers,e.duration_minutes,e.showered);
   if(demand>v){outstanding+=demand-v;id=e.id;}
   v=Math.max(0,v-demand);
  }else if(b.jump_kind==='dose'){
   const used=Math.min(outstanding,Math.max(0,b.jump_delta));
   paid+=used;outstanding-=used;v+=b.jump_delta-used;
  }else if(b.jump_kind){
   if(id){p.demandBalance={censored:true,outstanding:null,id};return;}
   v=b.v;
  }
  replay.push(id?{...b,v}:b);
 }
 if(!id)return;
 // A fitted recovery curve already includes excess loss. Do not stack
 // an unverified shortfall onto that measured response.
 if(p.model.recoveryFit){
  p.demandBalance={id,censored:true,outstanding:null,recoveryModeled:true};
  return;
 }
 if(!p.demandBalance)p.demandBalance={id,outstanding,paid,censored:false};
 p.points=replay;p.value=replay.at(-1).v;
 p.current=fcChartValue(p,replay.at(-1),now);
}
// Reporting only: partition the existing curve. The deficit is already
// booked and is not added to future consumption or converted into bleach.
function projectedExcessDemand(p,now){
 const fit=p.model?.recoveryFit;
 if(fit&&now>=fit.expires)return null;
 if(!p.demandBalance&&!p.loadWatch&&!p.recovery?.loadWatch&&!fit)return null;
 if(p.tablet_context||p.blocked||p.interruption||p.strip_scenarios||p.strip_anchor||!Number.isFinite(p.current))return null;
 const result={outstanding:p.demandBalance?.outstanding??null,ppm:null,hours:12};
 if(p.demandBalance||p.current<=FC_EXTRA.minResidual)return result;
 const end=now+result.hours*3600000;
 if(end>=(p.forecast_stop??Infinity)||!Number.isFinite(p.horizon))return result;
 result.extended=end>(p.supported_until??p.horizon);
 if(!fit&&!p.delayed?.ready)return result;
 const split=partitionFcLoss(p,now,end,p.current,t=>chartProjectionValue(p,t));
 return split?{...result,...split,priorEpisodes:fit?.priorEpisodes??0}:{...result,limited:true};
}
function partitionFcLoss(p,now,end,startFc,valueAt){
 const ordinary=p.model?.recoveryFit?.normalK??p.points.at(-1).k;
 if(!(ordinary>0)||!(end>now))return null;
 // Integrate background k * FC(t) on the actual curve. Subtracting two
 // endpoints alone would miss background avoided as the residual falls.
 const steps=Math.ceil((end-now)/900000),dt=(end-now)/steps;
 let prev=startFc,background=0;
 for(let i=1;i<=steps;i++){
  const v=valueAt(now+i*dt);
  if(!Number.isFinite(v)||v<FC_EXTRA.minResidual)return null;
  background+=ordinary*(prev+v)*dt/7200000;
  prev=v;
 }
 const ppm=Math.max(0,startFc-prev-background);
 return {ppm,background:startFc-prev-ppm,atEnd:prev};
}
function excessDemandText(p){
 const d=p?.excessDemand;
 if(!d)return '';
 if(d.outstanding>0)return 'Unmet soak demand ≈'+d.outstanding.toFixed(1)+' ppm FC · Test before dosing.';
 if(d.ppm!=null)return 'Extra FC loss over '+d.hours+' h ≈'+d.ppm.toFixed(1)+' ppm'+(d.priorEpisodes?' · Based on earlier recovery':'')+(d.extended?' · Extrapolated':'')+' · Already included in forecast.';
 if(d.limited)return 'FC may run out within 12 h. Test to check remaining demand.';
 return 'Extra demand unknown · Check FC after mixing.';
}
function heavySoakMessage(w){
 if(w.depletion)return 'FC may be depleted. Remaining soak demand is uncertain. Check FC after mixing before adding more.';
 return 'Heavy use: '+(w.single===false?w.rolling+' bather-min in 24 h':w.minutes+' bather-min'+(w.typical==null?'':' vs '+w.typical+' usual'))+'. FC may drop faster than forecast. Check FC again before use.';
}
// Replay only information available at the requested endpoint. The last
// confirming gap still belongs to recovery, not to idle-rate calibration.
function recoveryPair(events,a,b,fill,maxHours){
 const start=modelTime(a),end=modelTime(b),hours=(end-start)/3600000;
 if(hours<2||hours>maxHours||[a,b].some(e=>e.estimated||e.approximate||e.fc_ppm<FC_EXTRA.minResidual||
    ['left_open','blown_open'].includes(e.cover_condition))||conditionTransition(events,a,b)||
    tabletOverlap(events,start,end,fill).length)return null;
 if(events.some(e=>e.type==='soak'&&effectiveModelFill(e,events)===fill&&modelTime(e)<start&&
    modelTime(e)+e.duration_minutes*60000+3*3600000>start))return null;
 const activity=events.filter(e=>fcDisturbance(e,start,end)&&
  (isExposure(e)||aerationSessionStart(e)||modelTime(e)==null||timelineOrder(e,a)>0&&timelineOrder(e,b)<0));
 const doses=activity.filter(e=>!isFcBalancingAddition(e));
 if(doses.some(e=>e.type!=='chemical_addition'||isDichlor(e)||isTabletRecord(e)||e.estimated||e.approximate||e.amount_estimated||
    [e.source_test_id,e.test_before_dose_id,e.calculation?.acid_response_correction?.test_id].includes(b.id)))return null;
 const row=supplementalDecay(events,a,b,doses,activity);
 return row&&{...row,from:a.id,to:b.id,mid:(start+end)/2,end,hours};
}
// Freeze the comparison pool before the episode. A recovering interval must
// never teach the reference against which its own recovery is judged.
function recoveryReference(events,first,anchor){
 const prefix=events.filter(e=>chartTime(e)<first||isCondition(e)&&modelTime(e)<=modelTime(anchor));
 return fcDecayForFill(prefix,anchor,modelTime(anchor),'before',true).k;
}
function recoveryCheck(pair,a,b,k){
 if(!(k>0))return null;
 const survival=Math.exp(-k*pair.hours);
 const added=pair.doses.reduce((sum,d)=>sum+d.ppm*Math.exp(-k*(pair.end-d.t)/3600000),0);
 const expected=a.fc_ppm*survival+added;
 const tolerance=Math.hypot(FC_UNCERTAINTY.measurement_ppm,FC_UNCERTAINTY.measurement_ppm*survival,
  FC_EXTRA.doseTolerance*added);
 const loss=a.fc_ppm+pair.doses.reduce((s,d)=>s+d.ppm,0)-expected;
 const gap=expected-b.fc_ppm;
 // recoveryPair already checked dose-adjusted mass balance. More FC than
 // predicted argues against excess demand, not for an accurate idle rate.
 // Require a resolvable expected loss even for this one-sided comparison.
 const informative=loss>tolerance;
 return {expected,tolerance,gap,noExcess:informative&&gap<=tolerance,
  matchesBackground:informative&&Math.abs(gap)<=tolerance};
}
function recoveryState(events,end,fill,start=end){
 if(!events.some(e=>e.water_appearance&&e.water_appearance!=='clear'))return null;
 const relevant=events.filter(e=>!e.historical&&modelTime(e)!=null&&modelTime(e)<=end&&
  (isCondition(e)||effectiveModelFill(e,events)===fill)).sort(timelineOrder);
 let state=null,overlap=null,a=null,lastSupport=null;
 const hour=3600000;
 for(const e of relevant){
  const t=modelTime(e),appearance=e.water_appearance;
  // A new visual label alone never discards chemical evidence. A new
  // cloudy episode after intervening use can start a fresh comparison.
  const newLoad=appearance==='cloudy'&&state?.appearance==='clear'&&
   relevant.some(x=>x.type==='soak'&&modelTime(x)>state.clearAt&&modelTime(x)<=t);
  if(appearance&&appearance!=='clear'&&state?.tracksDemand&&!state.completedAt&&!newLoad){
   state.appearance=appearance;state.awaitingFc=false;
  }else if(appearance&&appearance!=='clear'&&(!state||state.appearance==='clear'||
     appearance!==state.appearance&&appearance!=='foamy')){
   if(state&&t>start&&!(state.completedAt<=start)&&(state.tracksDemand||state.appearance!=='foamy'))overlap={...state};
   state={since:t,appearance,tracksDemand:appearance==='cloudy',demand:'uncertain',matches:0,awaitingFc:false};
   a=null;lastSupport=null;
  }
  if(!state||state.completedAt&&state.appearance==='clear')continue;
  if(appearance==='clear'&&t>state.since&&state.appearance!=='clear'){
   state.appearance='clear';state.clearAt=t;state.awaitingFc=!state.completedAt;
  }
  if(e.type==='chemistry'&&Number.isFinite(e.fc_ppm)&&!isStripParameter(e,'fc_ppm')){
   state.awaitingFc=false;
   if(!state.tracksDemand&&state.appearance==='clear'&&!state.completedAt)state.completedAt=t;
  }
  if(!state.tracksDemand||state.completedAt)continue;
  if(e.type==='water_change'||e.type==='water_top_off'||isCondition(e)||e.type==='soak'||
     e.type==='chemistry'&&(e.fc_ppm<FC_EXTRA.minResidual||e.cc_ppm>.5||isStripParameter(e,'fc_ppm')||
       Number.isFinite(e.fc_ppm)&&(e.estimated||e.approximate))){
   state.matches=0;state.demand='uncertain';state.check=null;
   if(e.type!=='chemistry'||!Number.isFinite(e.fc_ppm))a=null;
  }
  if(e.type!=='chemistry'||!Number.isFinite(e.fc_ppm))continue;
  const pair=a&&recoveryPair(events,a,e,fill,FC_EXTRA.maxHours);
  if(pair){
   const check=recoveryCheck(pair,a,e,recoveryReference(events,state.since,a));
   state.check=check;
   if(check&&check.gap>check.tolerance){
    state.matches=0;state.demand='elevated';lastSupport=t;
   }else if(check?.noExcess&&!(e.cc_ppm>.5)&&!(a.cc_ppm>.5)){
    state.matches++;state.demand='recovering';lastSupport=t;
    if(state.matches>=2){state.demand='normal';state.completedAt=t;}
   }else{state.matches=0;state.demand='uncertain';}
  }else if(a&&(t-modelTime(a)>=2*hour||e.fc_ppm>a.fc_ppm+FC_UNCERTAINTY.measurement_ppm||
    t===modelTime(a)||e.condition_conflicts?.length)){
   state.matches=0;state.demand='uncertain';state.check=null;
  }
  a=e;
 }
 if(state&&!state.completedAt&&end-(lastSupport??state.since)>FC_EXTRA.maxHours*hour)state.demand='uncertain';
 return overlap??state;
}
function waterRecovery(events,end,fill,start=end){
 const state=recoveryState(events,end,fill,start);
 if(!state)return null;
 if(state.appearance==='clear'&&state.completedAt<=start)return null;
 return state;
}
function fcRecoveryBetween(events,a,b){
 return waterRecovery(events,modelTime(b),effectiveModelFill(a,events),modelTime(a));
}
// Temporary scenario, not a calibration row. Anchor recency to the measurement
// (not the display clock) so refreshing cannot make FC jump back up.
function recoveryDecayFit(events,latest,following,now,model,collectOnly=false,learn=true){
 const fill=effectiveModelFill(latest,events),episode=waterRecovery(events,now,fill),at=modelTime(latest),hour=3600000;
 if(!episode?.tracksDemand||episode.completedAt||at<episode.since||
    isStripParameter(latest,'fc_ppm')||latest.condition_conflicts?.length||
    tabletOverlap(events,at,now,fill).length)return null;
 const bleach=e=>e.type==='chemical_addition'&&!isTabletRecord(e)&&!isDichlor(e)&&!e.historical&&
  modelTime(e)!=null&&effectiveModelFill(e,events)===fill&&bleachDosePpm(e,events)?.ppm>0;
 const knownSoak=e=>e.type==='soak'&&!e.historical&&modelTime(e)!=null&&effectiveModelFill(e,events)===fill&&
  e.bathers>0&&e.duration_minutes>0&&typeof e.showered==='boolean';
 if(latest.fc_ppm===0&&!following.some(bleach))return null;
 if(following.some(e=>!isFcBalancingAddition(e)&&!bleach(e)&&!knownSoak(e)))return null;
 // Do not revive stale evidence after a dilution or a change of sanitizer.
 // Look back far enough to retain both endpoints of a long gap even
 // after a quick retest. Expiration is tied to the last fitted endpoint.
 let from=Math.max(episode.since,at-2*FC_EXTRA.maxHours*hour);
 for(const e of events){
  const t=modelTime(e);
  if(t==null||t<from||timelineOrder(e,latest)>=0||effectiveModelFill(e,events)!==fill)continue;
  if(e.type==='water_change'||e.type==='water_top_off'||e.type==='chemical_addition'&&!isFcBalancingAddition(e)&&!bleach(e))
   from=t;
 }
 const samples=events.filter(e=>e.type==='chemistry'&&Number.isFinite(e.fc_ppm)&&modelTime(e)>=from&&
  modelTime(e)<=at&&effectiveModelFill(e,events)===fill).sort(timelineOrder);
 const candidates=[];
 for(let i=1;i<samples.length;i++){
  const a=samples[i-1],b=samples[i];
  if(conditionTransition(events,a,latest)||tabletOverlap(events,modelTime(a),at,fill).length)continue;
  const pair=recoveryPair(events,a,b,fill,FC_EXTRA.maxHours);
  if(pair)candidates.push(pair);
 }
 // Prefer the original short-window evidence. Longer gaps inform recovery
 // checks immediately; use them at half weight to bridge shorter fits or
 // when no recent short pair remains. Appearance never selects the rate.
 const availablePairs=candidates.filter(r=>r.end>at-FC_EXTRA.maxHours*hour);
 const recent=availablePairs.filter(r=>r.hours<=24&&r.end-r.hours*hour>=at-48*hour);
 const pairs=availablePairs.filter(r=>!recent.length||recent.includes(r)||
  r.hours>24&&(r.end>recent.at(-1).end||r.end-r.hours*hour>=at-FC_EXTRA.maxHours*hour));
 for(const r of pairs)if(r.hours>24&&r.hours<=48)r.weight*=FC_EXTRA.weight;
 if(collectOnly)return pairs;
 if(!pairs.length)return from===episode.since&&latest.fc_ppm>=FC_EXTRA.minResidual&&
  !following.some(knownSoak)?earlyRecoveryFit(events,latest,episode,model,fill):null;
 const last=pairs.at(-1).end;
 for(const pair of pairs)pair.weight*=2**(-(last-pair.end)/(24*hour));
 // Half an idle interval of shrinkage. Never infer slower loss from cloudiness
 // or extrapolate an extreme single observation without a cap.
 let rate=(.5*model.k+pairs.reduce((s,r)=>s+r.weight*r.k,0))/(.5+pairs.reduce((s,r)=>s+r.weight,0));
 const newest=pairs.at(-1),a=samples.find(e=>e.id===newest.from),b=samples.find(e=>e.id===newest.to);
 const check=recoveryCheck(newest,a,b,model.k);
 // After depletion, only a new, fully positive interval can support
 // stronger onset. Discount the unresolved part of its signal and retain
 // the existing cap. Do not fit the depleted gap or infer a dose from CC.
 if(candidates.length===1&&newest.hours<=24&&b.cc_ppm>.5&&check?.gap>check?.tolerance&&
    samples.some(e=>modelTime(e)<modelTime(a)&&modelTime(e)>=last-24*hour&&e.fc_ppm===0&&
      !uncertainFcInput(e)&&!isStripParameter(e,'fc_ppm'))){
  rate=Math.max(rate,model.k+(newest.k-model.k)*(1-check.tolerance/check.gap));
 }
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
 const feedback=learn?recoveryFeedback(events,pairs,samples):null;
 // Forecast weighting only. A first confirmation halves the excess;
 // before that, soften a falling signal only with consecutive low CC
 // and contiguous evidence. Appearance never selects the rate.
 const prior=pairs.at(-2);
 let remainingFraction=1;
 if(episode.matches===1&&episode.demand==='recovering')remainingFraction=.5;
 else if(episode.demand==='elevated'&&prior?.to===newest.from&&prior.k>newest.k&&
   [a,b].every(e=>Number.isFinite(e.cc_ppm)&&e.cc_ppm<=.5)&&check?.gap>check?.tolerance)
  remainingFraction=Math.max(.5,1-check.tolerance/check.gap);
 const excess=remainingFraction*Math.min(3*model.k,(rate-model.k)*(feedback?.factor??1));
 const k=model.k+excess*Math.exp(-taper.lambda*active);
 return {count:pairs.length,pairs,k,normalK:model.k,...taper,feedback,remainingFraction,expires:last+FC_EXTRA.maxHours*hour};
}
// Compare the uncorrected taper and ordinary decay on the same prefix.
// Keep this independent of saved reviews (not available to guests) and
// of earlier feedback so repeated renders cannot compound a correction.
function recoveryFeedback(events,pairs,samples){
 const rows=[];
 let weighted=0,total=0,absolute=0;
 for(const pair of pairs.slice(1)){
  const b=samples.find(e=>e.id===pair.to);
  const prefix=correctedReviewPrefix(events,b);
  const projected=fcProjectionCore(prefix,pair.end,{learnRecovery:false});
  const fit=projected.model?.recoveryFit;
  if(!fit||fit.priorEpisodes||projected.points?.[0]?.event_id!==pair.from||
     projected.blocked||projected.interruption||projected.forecast_stop!=null||
     !Number.isFinite(projected.current)||projected.current<FC_EXTRA.minResidual||
     projected.points.some(x=>x.v<FC_EXTRA.minResidual))continue;
  const normal=fcProjectionCore(prefix,pair.end,{useRecovery:false});
  const predicted=projected.current,signal=normal.current-predicted;
  if(normal.points?.[0]?.event_id!==pair.from||normal.blocked||normal.interruption||
     !Number.isFinite(normal.current)||!(signal>=FC_UNCERTAINTY.measurement_ppm))continue;
  const error=predicted-b.fc_ppm;
  // Positive FC error means loss was underestimated. Limit each vote to
  // ±20% of excess only; four neutral interval weights stabilize sparse data.
  weighted+=pair.weight*Math.max(-.2,Math.min(.2,error/signal));
  total+=pair.weight;
  absolute+=Math.abs(error);
  rows.push({from:pair.from,to:pair.to,predicted,observed:b.fc_ppm,normal:normal.current});
 }
 return {rows,count:rows.length,mae:rows.length?absolute/rows.length:null,factor:1+weighted/(4+total)};
}
// A load flag alone never changes decay. Borrow only the first eligible
// interval of each previous cloudy episode, including slow responses.
function earlyRecoveryFit(events,latest,episode,model,fill){
 const hour=3600000,at=modelTime(latest);
 if(!(model.k>0)||at-episode.since>48*hour||latest.historical||['blown_open','left_open'].includes(latest.cover_condition))return null;
 const history=events.filter(e=>!e.historical&&Number.isFinite(modelTime(e))&&modelTime(e)<=at).sort(timelineOrder);
 const context=e=>environmentContext(history,e.timestamp);
 const band=e=>calculatedCya(history,e.timestamp,'before').band;
 function load(since,owner){
  const reset=history.findLast(e=>modelTime(e)<since&&e.water_appearance==='clear'&&effectiveModelFill(e,history)===owner);
  const from=Math.max(since-48*hour,reset?modelTime(reset):-Infinity);
  const soaks=history.filter(e=>e.type==='soak'&&modelTime(e)<=since&&modelTime(e)>from&&
   effectiveModelFill(e,history)===owner&&typeof e.showered==='boolean'&&!e.condition_conflicts?.length&&
   e.bathers>0&&e.duration_minutes>0);
  const minutes=soaks.reduce((n,e)=>n+e.bathers*e.duration_minutes,0);
  return minutes>=60?{minutes,showered:soaks.every(e=>e.showered)}:null;
 }
 const current=load(episode.since,fill);
 if(!current||history.some(e=>e.type==='soak'&&modelTime(e)>episode.since&&effectiveModelFill(e,history)===fill))return null;
 const env=context(latest),cya=band(latest);
 if(cya==null)return null;
 const seen=new Set(),matches=[];
 for(const e of history){
  if(modelTime(e)>=episode.since)break;
  if(e.type!=='chemistry'||!(e.fc_ppm>=FC_EXTRA.minResidual))continue;
  const owner=effectiveModelFill(e,history),t=modelTime(e),past=waterRecovery(history,t,owner);
  if(!owner||past?.appearance!=='cloudy'||past.awaitingFc||t-past.since>48*hour||seen.has(past.since))continue;
  const prior=load(past.since,owner);
  if(!prior||prior.showered!==current.showered||Math.max(prior.minutes/current.minutes,current.minutes/prior.minutes)>2||
     band(e)!==cya||!contextMatches(context(e),env))continue;
  const prefix=events.filter(x=>modelTime(x)==null||modelTime(x)<=t);
  const pair=recoveryDecayFit(prefix,e,[],t,model,true)?.[0];
  if(!pair||pair.to!==e.id)continue;
  seen.add(past.since);
  matches.push(pair);
 }
 if(!matches.length)return null;
 // Two ordinary intervals of shrinkage. Cap transferred excess at the
 // normal rate, and taper from the first positive sample, not each reload.
 const weight=matches.reduce((n,r)=>n+r.weight,0);
 const extra=matches.reduce((n,r)=>n+r.weight*(r.k-model.k),0)/(2+weight);
 if(!(extra>0))return null;
 const samples=history.filter(e=>modelTime(e)>=episode.since&&e.type==='chemistry'&&
  Number.isFinite(e.fc_ppm)&&effectiveModelFill(e,history)===fill);
 const first=samples.slice(samples.findLastIndex(e=>e.fc_ppm<FC_EXTRA.minResidual)+1)[0];
 if(!first||at-modelTime(first)>=24*hour||isStripParameter(first,'fc_ppm'))return null;
 const taper=recoveryTaper([],model.k,events,fill);
 const k=model.k+Math.min(model.k,extra)*Math.exp(-taper.lambda*(at-modelTime(first))/hour);
 return {count:0,priorEpisodes:matches.length,pairs:[],normalK:model.k,k,...taper,expires:modelTime(first)+24*hour};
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
  if(t>=fit.expires)excess=0;
  const until=t<fit.expires?Math.min(to,fit.expires):to;
  const h=Math.min((until-t)/3600000,delayed ? .25 : Infinity);
  const integral=hours=>-excess*Math.expm1(-lambda*hours)/lambda;
  const end=Math.min(until,t+h*3600000);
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
 return {v,excess:to>=fit.expires?0:excess};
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
function recoveryFeedbackText(f){
 if(!f?.count)return '';
 const change=(f.factor-1)*100;
 return f.count+' replay check'+(f.count===1?'':'s')+' · '+f.mae.toFixed(2)+' ppm average miss before adjustment. '+
  'Extra loss rate adjustment: '+(change>0?'+':'')+change.toFixed(1)+'%. Normal decay is unchanged.';
}
function recoveryEvidence(r){
 if(r.fit.priorEpisodes)return 'Early recovery · '+r.fit.priorEpisodes+' similar earlier episode'+(r.fit.priorEpisodes===1?'':'s');
 return 'Water recovery · '+r.fit.count+' recent FC interval'+(r.fit.count===1?'':'s');
}
// Reporting only. Keep the complete ledger available to audit and learning.
// Score the confirming retest against the preceding recovery forecast.
function splitAccuracyChecks(events,key,checks){
 const ordinary=[],adjusted=[],otherRecovery=[];
 for(const r of checks){
  if(key!=='fc_ppm'){ordinary.push(r);continue;}
  const at=modelTime(r.event),marked=r.prediction_basis?.recovery_adjusted===true;
  const episode=waterRecovery(events,at,effectiveModelFill(r.event,events),r.anchor_time);
  if(!episode&&!marked){ordinary.push(r);continue;}
  if(episode&&['frozen','history_recalculated'].includes(r.review_origin)&&(!r.extrapolated||r.prediction_basis?.version===1)&&Number.isFinite(r.error)&&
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
 return {count,replays:recent.filter(r=>r.review_origin==='history_recalculated').length,mae:count?recent.reduce((sum,r)=>sum+Math.abs(r.error),0)/count:null,paired:pairedRecoveryMiss(recent),windows:accuracyWindows(rows,'fc_ppm',true)};
}
function recoveryComparison({paired:p,count}){
 if(!p)return '';
 if(p.count===count)return ' · Normal decay would miss by '+p.normal.toFixed(2)+' ppm on the same '+(count===1?'test':'tests')+' (lower is better)';
 return ' · '+p.count+' matched check'+(p.count===1?'':'s')+' · '+(p.count===1?'miss':'average miss')+
  ': recovery '+p.adjusted.toFixed(2)+' vs normal '+p.normal.toFixed(2)+' ppm (lower is better)';
}
function recoveryAccuracyDetail(n,replays=0){
 return (n===1?'1 check · absolute miss':'Average absolute miss · '+n+' checks')+(replays?' · '+replays+' replayed':'');
}
function recoveryLabels(r){
 const title=s=>s[0].toUpperCase()+s.slice(1);
 const slower=r.matches>0&&r.check?.noExcess&&!r.check.matchesBackground;
 return 'Water appearance: '+title(r.appearance)+' · Chlorine demand: '+title(r.demand??'uncertain')+
  (slower?' · Less chlorine used than expected':'');
}
function recoveryMessage(r){
 const load=r.loadWatch?'Heavy use · '+(r.loadWatch.single===false?r.loadWatch.rolling+' bather-min in 24 h':r.loadWatch.minutes+' bather-min')+'. ':'';
 const text=load+recoveryLabels(r)+'. ';
 if(r.appearance==='clear')return text+(r.fit?'FC forecast includes extra loss · Less certain.':
  'Extra loss uncertain. Check FC to confirm.');
 return text+(r.demand==='normal'?'':r.fit?'FC forecast less reliable. ':'FC forecast less reliable · Chlorine may drop faster than forecast. ')+
  'Avoid soaking. Check FC, CC, pH and filtration; log Clear once resolved.';
}
