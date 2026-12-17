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
   if(!active||appearance!=='foamy'||active.appearance==='foamy')active={appearance,since:at};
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
function recoveryMessage(r){
 return r.awaitingFc?'Water reported clear. Test FC to re-establish the baseline.':
  'FC forecast less reliable · '+(r.appearance==='other'?'unusual water appearance':r.appearance+' water')+'. Avoid soaking. Check FC, CC, pH and filtration; log Clear and retest FC once resolved.';
}
