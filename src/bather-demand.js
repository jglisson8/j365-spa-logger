// Invert the same entry jump + first-order delayed loss used by FC Trends.
// No fitted rate or analysis row is written to the event ledger.
function batherCalibration(events,now){
 const hour=3600000,rows=[],excluded=[],replaced=new Set(events.map(e=>e.supersedes_event_id).filter(Boolean));
 const active=events.filter(e=>!replaced.has(e.id)&&!e.record_removal);
 const ordered=active.filter(e=>modelTime(e)!=null&&modelTime(e)<=now).sort(timelineOrder);
 const settings=conditionTimeline(ordered);
 const tests=ordered.filter(e=>e.type==='chemistry'&&Number.isFinite(e.fc_ppm));
 const endOf=e=>modelTime(e)+e.duration_minutes*60000;
 for(let i=1;i<tests.length;i++){
  const a=tests[i-1],b=tests[i],start=modelTime(a),end=modelTime(b);
  const inside=ordered.filter(e=>timelineOrder(e,a)>0&&timelineOrder(e,b)<0);
  const baths=inside.filter(e=>e.type==='soak');
  if(!baths.length)continue;
  const reject=reason=>excluded.push({start,end,reason});
  const fill=effectiveModelFill(a,ordered);
  const hours=(end-start)/hour,extended=hours>48;
  if(hours>FC_EXTRA.maxHours){reject('Over '+FC_EXTRA.maxHours+' hours between FC tests');continue;}
  if(!fill||effectiveModelFill(b,ordered)!==fill||
     [a,b].some(x=>x.historical||isStripParameter(x,'fc_ppm')||x.fc_ppm>10||tests.some(y=>x!==y&&modelTime(x)===modelTime(y)))||
     active.some(e=>modelTime(e)==null&&['chemical_addition','soak','water_top_off','water_change','chemistry'].includes(e.type)&&overlapsModelInterval(e,a,b))){
   reject('Ambiguous readings, fill or timing');continue;
  }
  const floor=extended?FC_EXTRA.minResidual:0;
  if(a.fc_ppm<=floor||b.fc_ppm<=floor){reject('Depleted FC');continue;}
  if(fcRecoveryBetween(active,a,b)){reject('Water recovery');continue;}
  if(conditionTransition(ordered,a,b)||tabletOverlap(ordered,start,end,fill).length||
     ordered.some(e=>isExposure(e)&&fcDisturbance(e,start,end)||aerationSessionStart(e)&&modelTime(e)<end||
      e.type==='soak'&&modelTime(e)<start&&endOf(e)>start-6*hour)||
     [a,...inside,b].some(e=>['left_open','blown_open'].includes(e.cover_condition)||e.condition_conflicts?.length||conditionView(settings,e).conflicts.length)||
     inside.some(e=>e.historical||e.fill_cycle_id&&e.fill_cycle_id!==fill||['water_change','water_top_off'].includes(e.type)||e.type==='maintenance'&&e.activity!=='inspection')||
     baths.some((e,j)=>!(e.bathers>0&&e.duration_minutes>0)||typeof e.showered!=='boolean'||endOf(e)>end-15*60000||j&&modelTime(e)<endOf(baths[j-1]))){
   reject('Overlapping activity, settings or incomplete soak');continue;
  }
  // Only independent information available before this interval can fit it.
  const past=stripTrainingEvents(ordered.filter(e=>timelineOrder(e,a)<=0));
  const model=fcDecayForFill(past,a,start,'before',false);
  if(!(model.k>0)||model.intervals.length<2){reject('Need independent idle decay');continue;}
  const delayed=delayedSoakModel(past,model);
  const changes=inside.filter(e=>e.type==='chemical_addition'&&!isFcBalancingAddition(e));
  const groups=changes.length?bleachCalibration(past.filter(e=>isCondition(e)||effectiveModelFill(e,past)===fill),model):null;
  let k=model.k,clock=start,baseline=a.fc_ppm,scale=0,tailLoss=0,tailUsed=0,additions=0,batherHours=0,invalid=false;
  const tails=[],preDose=[];
  // Propagate the no-bather counterfactual and the response to a unit
  // ppm/bather-hour loss. This accounts for less idle loss at lower residuals.
  for(const e of [...inside.filter(x=>x.type==='soak'||changes.includes(x)),b]){
   const at=modelTime(e),survival=Math.exp(-k*(at-clock)/hour);
   baseline*=survival;scale*=survival;tailLoss*=survival;
   for(const tail of tails){
    const h=(at-Math.max(clock,tail.end))/hour;if(h<=0)continue;
    tailLoss+=delayedDemandLoss(tail.left,tail.tau,k,h);
    const used=tail.left*(1-Math.exp(-h/tail.tau));tailUsed+=used;tail.left-=used;
   }
   clock=at;
   if(e===b)break;
   if(e.type==='soak'){
    const load=e.bathers*e.duration_minutes;
    batherHours+=load/60;scale+=load/60;
    if(delayed.ready){
     const fit=selectDelayedFit(delayed,e.showered);
     tails.push({end:endOf(e),left:load*fit.rate,tau:fit.tau});
    }
   }else{
    preDose.push({available:baseline-tailLoss,scale});
    const dose=bleachDosePpm(e,ordered);
    if(e.product_profile&&!productDoseSupported(e)||!dose||!(dose.ppm>0)||!Number.isFinite(dose.ppm)||e.approximate||e.estimated||e.amount_estimated||isTabletRecord(e)||end-at<15*60000){invalid=true;break;}
    const pairs=groups.get(dose.group)||[],factor=pairs.length>=3?median(pairs.map(p=>p.ratio)):1;
    additions+=dose.ppm*factor;baseline+=dose.ppm*factor;
    if(isDichlor(e)){
     const next=buildDecayModel([...past,...changes.filter(x=>timelineOrder(x,e)<=0)],false,e.timestamp);
     if(!(next.k>0)){invalid=true;break;}k=next.k;
    }
   }
  }
  const immediate=(baseline-tailLoss-b.fc_ppm)/scale,total=a.fc_ppm+additions-b.fc_ppm;
  const demand=immediate*batherHours+tailUsed,background=total-demand;
  if(invalid||!Number.isFinite(immediate)||immediate<0||immediate>12||background<-.00001){reject('Unknown addition or inconsistent balance');continue;}
  if(preDose.some(p=>p.available-immediate*p.scale<=floor)){reject('Depleted FC');continue;}
  // Inverting a faint signal amplifies endpoint error. Limit the amplification
  // to 5x for extended gaps, based on timing, not the observed loss.
  if(extended&&scale/batherHours<.2){reject('Too little soak signal at retest');continue;}
  const env=environmentContext(ordered,baths[0].timestamp);
  const shared=fn=>baths.every(x=>fn(x)===fn(baths[0]))?fn(baths[0]):null;
  const observation={start,end,hours,weight:extended?FC_EXTRA.weight:1,before:a.fc_ppm,after:b.fc_ppm,batherHours,additions,total,background,demand,
   rate:demand/batherHours,immediate,tailUsed,delayed:delayed.ready,
   showered:shared(x=>x.showered),temperature:shared(x=>x.temperature_f??(env.temperature_source==='106°F working assumption'?null:env.temperature_f)),
   uv:env.uv_enabled,filtration:env.filtration,minutes:shared(x=>x.duration_minutes),air:shared(x=>x.jet_air_use)};
  const prior=rows.filter(r=>r.delayed===observation.delayed);
  if(batherWeight(prior)>=3){
   observation.predicted=baseline-tailLoss-scale*batherMedian(prior,'immediate');
   observation.error=observation.predicted-b.fc_ppm;
  }
  rows.push(observation);
 }
 const summary=batherStats(rows);
 return {...summary,rows,excluded,censored:excluded.filter(r=>r.reason==='Depleted FC').length,effects:batherEffects(rows.filter(r=>r.weight===1))};
}
const batherWeight=rows=>rows.reduce((s,r)=>s+(r.weight??1),0);
function batherMedian(rows,key){
 const half=batherWeight(rows)/2,sorted=[...rows].sort((a,b)=>a[key]-b[key]);
 let sum=0;
 for(const [i,r] of sorted.entries()){
  sum+=r.weight??1;
  if(sum===half)return (r[key]+sorted[i+1][key])/2;
  if(sum>half)return r[key];
 }
 return null;
}
function batherStats(rows){
 const n=rows.length,weight=batherWeight(rows),rate=batherMedian(rows,'rate');
 const mean=n?rows.reduce((s,r)=>s+(r.weight??1)*r.rate,0)/weight:null;
 const df=n?weight-rows.reduce((s,r)=>s+(r.weight??1)**2,0)/weight:0;
 const sd=df>0?Math.sqrt(rows.reduce((s,r)=>s+(r.weight??1)*(r.rate-mean)**2,0)/df):null;
 const errors=rows.filter(r=>Number.isFinite(r.error)),checks=errors.length;
 const mae=checks?errors.reduce((s,r)=>s+Math.abs(r.error),0)/checks:null;
 const ready=weight>=3&&rate>0&&sd<=rate*.5;
 return {n,weight,rate,immediate:batherMedian(rows,'immediate'),ounces:n?rate/BLEACH_PPM_PER_FLOZ:null,sd,checks,mae,ready,
  confidence:!ready?'Limited':batherWeight(errors)>=6&&mae<=.5&&sd<=rate*.25?'Stronger':'Developing'};
}
function batherEffects(rows){
 // Exploratory only: demand contrasts must improve chronological validation.
 const effects=[];
 for(const key of ['showered','temperature','uv','minutes','air','filtration']){
  const usable=rows.filter(r=>r[key]!=null);
  if(usable.length<12)continue;
  const split=['minutes','temperature'].includes(key)?median(usable.map(r=>r[key])):null;
  const group=r=>split==null?r[key]:r[key]>split;
  const levels=[...new Set(usable.map(group))];
  if(levels.length!==2)continue;
  const groups=levels.map(v=>usable.filter(r=>group(r)===v));
  if(groups.some(g=>g.length<5))continue;
  let pooled=0,separate=0,n=0;
  usable.forEach((r,i)=>{
   const prior=usable.slice(0,i),same=prior.filter(p=>group(p)===group(r));
   if(same.length<3||prior.length-same.length<3)return;
   pooled+=Math.abs(r.rate-median(prior.map(p=>p.rate)));
   separate+=Math.abs(r.rate-median(same.map(p=>p.rate)));n++;
  });
  if(n>=4&&separate<pooled*.8)effects.push({key,split,levels,rates:groups.map(g=>median(g.map(r=>r.rate)))});
 }
 return effects;
}
