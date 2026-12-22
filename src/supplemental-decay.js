// Supplemental evidence for the forecast prior only. Never use a theoretical
// dose to validate its own yield, or count these as undisturbed observations.
// Provisional screening policy, not new chemical constants.
const FC_EXTRA={maxHours:72,minDoseHours:4,doseTolerance:.15,weight:.5,minResidual:.2};
function uncertainFcInput(e){
 return e.historical||e.approximate||e.estimated||e.amount_estimated||e.estimated_amount||e.condition_conflicts?.length||modelTime(e)==null;
}
// Maximum compatible background k: give every dose its high-side yield,
// allow for test noise, and assign ZERO loss to bathers. Positive demand
// can only reduce k. Never feed this ceiling back as an idle measurement.
function soakDecayBound(events,a,b,disruptive,overlapping,cya){
 const start=modelTime(a),end=modelTime(b),fill=effectiveModelFill(a,events);
 const baths=disruptive.filter(e=>e.type==='soak');
 if(!baths.length||cya.band==null||end-start<FC_EXTRA.minDoseHours*3600000||
    [a,b,...overlapping].some(uncertainFcInput)||[a,b].some(e=>e.cc_ppm>.5||e.fc_ppm<=FC_EXTRA.minResidual)||
    events.some(e=>e.type==='maintenance'&&e.activity!=='inspection'&&modelTime(e)>start&&modelTime(e)<end))return null;
 let last=start;
 for(const s of baths.slice().sort(timelineOrder)){
  const t=modelTime(s),finish=t+s.duration_minutes*60000;
  if(!Number.isInteger(s.bathers)||s.bathers<1||!(s.duration_minutes>0)||typeof s.showered!=='boolean'||
     t<last||finish>end-3*3600000||heavySoakWatch(events,t,fill)||
     overlapping.some(d=>d.type==='chemical_addition'&&modelTime(d)>=t&&modelTime(d)<finish))return null;
  last=finish;
 }
 const changes=disruptive.filter(e=>e.type!=='soak');
 if(changes.some(isDichlor))return null;
 const fit=supplementalDecay(events,a,b,changes,overlapping);
 if(!fit)return null;
 const noise=FC_UNCERTAINTY.measurement_ppm;
 const upper=k=>(a.fc_ppm+noise)*Math.exp(-k*(end-start)/3600000)+fit.doses.reduce((v,d)=>
  v+d.ppm*(1+FC_EXTRA.doseTolerance)*Math.exp(-k*(end-d.t)/3600000),0);
 let lo=0,hi=1;
 if(upper(hi)>=b.fc_ppm-noise)return null;
 for(let i=0;i<48;i++){
  const mid=(lo+hi)/2;
  if(upper(mid)>b.fc_ppm-noise)lo=mid;else hi=mid;
 }
 return {a,b,maxK:hi,cyaBand:cya.band,fill,weight:fit.weight*FC_EXTRA.weight**baths.length};
}
// A single slower interval is not enough. Apply only the weaker of the two
// most recent limits to the forecast prior, never to the independent fit.
function boundedSoakPrior(events,anchor,model,k){
 const bounds=model.soakBounds??[];
 if(bounds.length<2||!(k>0)||!model.intervals.length)return k;
 const fill=effectiveModelFill(anchor,events);
 const pair=bounds.filter(r=>r.fill===fill&&r.cyaBand===model.currentCya.band&&modelTime(r.b)<=modelTime(anchor)&&
   !conditionTransition(events,r.a,anchor)&&contextMatches(environmentContext(events,r.a.timestamp),environmentContext(events,anchor.timestamp))).slice(-2);
 if(pair.length!==2||modelTime(pair[0].b)>modelTime(pair[1].a))return k;
 const ceiling=Math.max(...pair.map(r=>r.maxK));
 // Direct idle evidence supersedes older indirect constraints.
 if(model.intervals.some(r=>modelTime(r.b)>modelTime(pair[0].b)&&r.k>ceiling))return k;
 return k-Math.max(0,k-ceiling)*Math.min(...pair.map(r=>r.weight))/(1+model.intervals.length);
}
function conflictsWithBleachCheck(e,dose,before,after,events){
 if(e.id===dose.id||!fcDisturbance(e,modelTime(before),modelTime(after)))return false;
 return !isFcBalancingAddition(e)||uncertainFcInput(e)||!(e.amount>0&&e.unit)||
  effectiveModelFill(e,events)!==effectiveModelFill(dose,events)||!Number.isFinite(theoreticalTaChange(e,events));
}
function supplementalDecay(events,a,b,disruptive,overlapping){
 const start=modelTime(a),end=modelTime(b),hours=(end-start)/3600000,fill=effectiveModelFill(a,events);
 if(hours>FC_EXTRA.maxHours||[a,b,...overlapping].some(e=>e.historical||e.condition_conflicts?.length||
     effectiveModelFill(e,events)!==fill||modelTime(e)==null)||
    [a,b].some(e=>isStripParameter(e,'fc_ppm')||e.fc_ppm>10||events.some(x=>x!==e&&x.type==='chemistry'&&Number.isFinite(x.fc_ppm)&&modelTime(x)===modelTime(e))))return null;
 if(events.some(e=>modelTime(e)!=null&&modelTime(e)<start&&effectiveModelFill(e,events)===fill&&
   (e.type==='soak'&&modelTime(e)+e.duration_minutes*60000>start||
    e.type==='chemical_addition'&&!isFcBalancingAddition(e)&&start-modelTime(e)<30*60000)))return null;
 const doses=[];
 for(const e of disruptive){
  if(e.type!=='chemical_addition'||isTabletRecord(e)||!Number.isFinite(e.amount)||e.amount<=0||
     (end-modelTime(e))/3600000<FC_EXTRA.minDoseHours)return null;
  const profile=doseProduct(e);
  if(e.product_profile?!['hypochlorite','dichlor'].includes(profile?.family):
     !isDichlor(e)&&!/bleach|liquid.*chlorine|hypochlorite/i.test(chemicalName(e)))return null;
  const ppm=bleachDosePpm(e,events)?.ppm;
  if(!Number.isFinite(ppm)||ppm<=0)return null;
  doses.push({id:e.id,t:modelTime(e),ppm});
 }
 doses.sort((x,y)=>x.t-y.t);
 const total=doses.reduce((s,d)=>s+d.ppm,0);
 if(a.fc_ppm+total*(1-FC_EXTRA.doseTolerance)<=b.fc_ppm)return null;
 // End FC decreases monotonically with k. Each addition has a different age.
 const residual=k=>a.fc_ppm*Math.exp(-k*hours)+doses.reduce((s,d)=>s+d.ppm*Math.exp(-k*(end-d.t)/3600000),0);
 let lo=0,hi=1;
 if(residual(hi)>=b.fc_ppm)return null;
 for(let i=0;i<48;i++){
  const mid=(lo+hi)/2;
  if(residual(mid)>b.fc_ppm)lo=mid;else hi=mid;
 }
 const k=(lo+hi)/2;
 // A late dose cannot resolve a potentially depleted earlier gap.
 let at=start,fc=a.fc_ppm;
 for(const d of doses){
  fc*=Math.exp(-k*(d.t-at)/3600000);
  if(fc<FC_EXTRA.minResidual)return null;
  fc+=d.ppm;at=d.t;
 }
 return {k,doses,weight:FC_EXTRA.weight**(doses.length+Number(hours>48))};
}
