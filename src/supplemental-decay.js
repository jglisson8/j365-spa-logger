// Supplemental evidence for the forecast prior only. Never use a theoretical
// dose to validate its own yield, or count these as undisturbed observations.
// Provisional screening policy, not new chemical constants.
const FC_EXTRA={maxHours:72,minDoseHours:4,doseTolerance:.15,weight:.5,minResidual:.2};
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
