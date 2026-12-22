// Descriptive, owner-only summaries. No changes to learned coefficients or log.
// Elapsed time from the measured anchor, independent of the model's horizon.
// One observation per anchor per window; avoid overweighting rapid retests.
function accuracyGroups(checks,key){
 const bands=new Map();
 for(const r of checks){
  const t=modelTime(r.event),h=(t-r.anchor_time)/3600000;
  if(!Number.isFinite(t)||!Number.isFinite(r.anchor_time)||!Number.isFinite(r.error)||!(h>0)||
     r.event.historical||r.prediction_basis?.conditional||(r.extrapolated&&r.prediction_basis?.version!==1)||
     key&&(isStripParameter(r.event,key)||key==='fc_ppm'&&r.observed<=0))continue;
  const band=h<=6?'Short-term · 0–6 h':h<=24?'Overnight · 6–24 h':h<=48?'Routine · 24–48 h':h<=72?'Extended · 48–72 h':'Long-range · >72 h';
  if(!bands.has(band))bands.set(band,new Map());
  const rows=bands.get(band);
  if(!rows.has(r.anchor_time)||t<rows.get(r.anchor_time).t)rows.set(r.anchor_time,{t,h,r,error:Math.abs(r.error)});
 }
 return bands;
}
function accuracyWindows(checks,key,recovery=false){
 return [...accuracyGroups(checks,key)].map(([band,group])=>{
  const pairs=[...group.values()],rows=pairs.map(x=>x.r),count=rows.length;
  return {band,count,h:pairs[0].h,mae:pairs.reduce((s,x)=>s+x.error,0)/count,
   bias:rows.reduce((s,r)=>s+r.error,0)/count,extrapolated:rows.filter(r=>r.extrapolated).length,
   replays:rows.filter(r=>r.review_origin!=='frozen').length,paired:recovery?pairedRecoveryMiss(rows):null};
 }).sort((a,b)=>a.h-b.h);
}
function accuracyWindowsHtml(windows,key,title='By time since test'){
 if(!windows?.length)return '';
 const digits=key==='ta_ppm'?1:2,fmt=v=>v.toFixed(digits)+(key==='ph'?'':' ppm');
 return '<details class="accuracy-windows"><summary>'+title+'</summary>'+windows.map(w=>{
  const bias=Number(Math.abs(w.bias).toFixed(digits))===0?(w.count===1?'Matched at displayed precision':'No net bias'):
   'Forecast '+fmt(Math.abs(w.bias))+(w.bias>0?' low':' high')+(w.count>1?' on average':'');
  const context=[w.extrapolated&&w.extrapolated+' beyond model range',w.replays&&w.replays+' corrected'].filter(Boolean);
  return '<p><strong>'+esc(w.band)+'</strong> · '+w.count+' check'+(w.count===1?'':'s')+
   '<br>'+(w.count>1?'Mean miss '+fmt(w.mae)+' · ':'')+bias+esc(recoveryComparison(w))+
   (context.length?'<br><small>'+context.join(' · ')+'</small>':'')+'</p>';
 }).join('')+'</details>';
}
function insightAccuracy(checks){
 const bands=accuracyGroups(checks.filter(r=>r.review_origin==='frozen'));
 const best=[...bands].sort((a,b)=>b[1].size-a[1].size)[0];
 if(!best||best[1].size<4)return null;
 const rows=[...best[1].values()].sort((a,b)=>a.t-b.t);
 const n=rows.length>=8?Math.min(10,Math.floor(rows.length/2)):rows.length;
 const mean=list=>list.reduce((s,r)=>s+r.error,0)/list.length;
 return {band:best[0],count:n,recent:mean(rows.slice(-n)),previous:rows.length>=8?mean(rows.slice(-2*n,-n)):null};
}
// Describe logged combinations, not causal effects. Use the same retest and
// horizon rules as the time summary, then split each window by activity.
function activityAccuracy(checks,key,events,fill){
 const result=[];
 for(const [band,group] of accuracyGroups(checks,key)){
  if(group.size<4)continue;
  const buckets=new Map();
  for(const {r,error} of group.values()){
   const label=activityInterval(r,key,events,fill);
   if(!label)continue;
   const row=buckets.get(label)||{key,band,label,count:0,total:0,replays:0};
   row.count++;row.total+=error;
   if(r.review_origin!=='frozen')row.replays++;
   buckets.set(label,row);
  }
  for(const row of buckets.values())if(row.count>=4)result.push({...row,mae:row.total/row.count});
 }
 return result;
}
function activityInterval(r,key,events,fill){
 const start=r.anchor_time,end=modelTime(r.event);
 const readings=events.filter(e=>e.type==='chemistry'&&(Number.isFinite(e[key])||key==='ph'&&e.ph_bounds));
 const anchors=readings.filter(e=>modelTime(e)===start);
 const anchor=anchors[0];
 if(anchors.length!==1||readings.filter(e=>modelTime(e)===end).length!==1||
    !Number.isFinite(anchor[key])||anchor.historical||isStripParameter(anchor,key)||effectiveModelFill(anchor,events)!==fill||
    conditionTransition(events,anchor,r.event)||tabletOverlap(events,start,end,fill).length)return null;
 const tags=new Set();
 for(const e of events){
  const exposure=isExposure(e)||aerationSessionStart(e);
  if(!exposure&&!['soak','chemical_addition','water_change','water_top_off'].includes(e.type))continue;
  const time=modelTime(e);
  if(time==null){if(overlapsModelInterval(e,anchor,r.event))return null;continue;}
  const overlaps=exposure?fcDisturbance(e,start,end):timelineOrder(e,anchor)>0&&timelineOrder(e,r.event)<0;
  if(!overlaps){
   if(e.type==='soak'&&time<start&&time+e.duration_minutes*60000>start)return null;
   continue;
  }
  if(e.historical||e.fill_cycle_id&&e.fill_cycle_id!==fill)return null;
  if(exposure){
   if(e.exposure?.kind!=='jets'||!Number.isFinite(e.exposure.duration_minutes))return null;
   tags.add(aerationMetrics(e)?.seatMinutes>0?'aeration':'water jets');
  }else if(e.type==='soak'){
   if(!(e.duration_minutes>0&&e.bathers>0))return null;
   if(key==='fc_ppm'){
    const watch=heavySoakWatch(events,time,fill);
    tags.add(watch?.id===e.id?'heavy soak':'normal soak');
   }else tags.add(key==='ph'&&aerationMetrics(e)?.seatMinutes>0?'soak with air':'soak');
  }else if(e.type==='chemical_addition'){
   if(!(e.amount>0&&e.unit))return null;
   const kind=historyAdditionKind(e);
   if(doseProduct(e)?.family==='dichlor'||isDichlor(e))tags.add('dichlor');
   else if(kind==='chlorine'&&(doseProduct(e)?.family==='hypochlorite'||/bleach|hypochlorite|liquid chlorine/i.test(chemicalName(e))))tags.add('bleach');
   else if(kind==='acid'||kind==='bicarbonate')tags.add(kind==='acid'?'acid':'baking soda');
   else return null;
  }else return null;
 }
 if([anchor,r.event].some(e=>['left_open','blown_open'].includes(e.cover_condition)))return null;
 if(tags.has('heavy soak'))tags.delete('normal soak');
 const order=['heavy soak','normal soak','soak with air','soak','bleach','dichlor','acid','baking soda','aeration','water jets'];
 return order.filter(tag=>tags.has(tag)).join(' + ').replace(/^./,c=>c.toUpperCase())||'No logged activity';
}
function waterInsights(events,now){
 const at=new Date(now).toISOString(),fill=fillAtTime(events,at);
 const out={fc:null,ph:null,soak:null,accuracy:[],windows:[],activity:[]};
 if(!fill)return out;
 const timeline=events.filter(e=>chartTime(e)<=now).sort(timelineOrder);
 const boundary=timeline.filter(e=>e.type==='water_change'&&e.full).at(-1);
 const current=e=>effectiveModelFill(e,timeline)===fill&&(!boundary||chartTime(e)>=chartTime(boundary));
 const records=timeline.filter(e=>current(e)||isCondition(e));
 const exact=(e,key)=>!e.historical&&Number.isFinite(e[key])&&modelTime(e)!=null&&!isStripParameter(e,key);
 const decay=buildDecayModel(records,false,at);
 const uniqueTime=(sample,key)=>!records.some(e=>e!==sample&&e.type==='chemistry'&&modelTime(e)===modelTime(sample)&&(Number.isFinite(e[key])||key==='ph'&&e.ph_bounds));
 const idle=decay.intervals.filter(r=>exact(r.a,'fc_ppm')&&exact(r.b,'fc_ppm')&&
  uniqueTime(r.a,'fc_ppm')&&uniqueTime(r.b,'fc_ppm')&&r.cyaBand===decay.currentCya.band&&r.estimatedCyaBand===(decay.currentCya.estimated_decay_band??undefined)&&!r.overlapping.length&&r.k>0);
 if(idle.length>=3)out.fc={halfLife:Math.LN2/median(idle.map(r=>r.k)),count:idle.length};
 // Use signed differences: the gas-loss fitter intentionally screens drops,
 // so its training rows alone would bias a descriptive drift summary upward.
 const ph=records.filter(e=>e.type==='chemistry'&&(e.ph_bounds||Number.isFinite(e.ph)));
 const rates=[];
 for(let i=1;i<ph.length;i++){
  const a=ph[i-1],b=ph[i],start=modelTime(a),end=modelTime(b),h=(end-start)/3600000;
  if(!exact(a,'ph')||!exact(b,'ph')||!uniqueTime(a,'ph')||!uniqueTime(b,'ph')||h<4||h>48||conditionTransition(records,a,b)||
     tabletOverlap(records,start,end,fill).length||[a,b].some(e=>['left_open','blown_open'].includes(e.cover_condition)))continue;
  if(records.some(e=>isExposure(e)||aerationSessionStart(e)?fcDisturbance(e,start,end):
   ['chemical_addition','soak','water_top_off','water_change'].includes(e.type)&&
    (modelTime(e)==null?overlapsModelInterval(e,a,b):timelineOrder(e,a)>0&&timelineOrder(e,b)<0||
     e.type==='soak'&&modelTime(e)<=start&&modelTime(e)+e.duration_minutes*60000>start)))continue;
  rates.push((b.ph-a.ph)*24/h);
 }
 if(rates.length>=3)out.ph={count:rates.length,daily:median(rates)};
 if(records.some(e=>e.type==='soak')){
  const fit=batherCalibration(records,now);
  if(fit.ready)out.soak={count:fit.n,rate:fit.rate};
 }
 for(const key of ['fc_ppm','ph','ta_ppm']){
  if(!records.some(e=>e.forecast_review?.parameters?.[key]))continue;
  const checks=validForecastReviews(events,key).filter(r=>current(r.event)&&exact(r.event,key)&&modelTime(r.event)<=now&&
   (!boundary||r.anchor_time>=chartTime(boundary))&&!(key==='fc_ppm'&&r.event.fc_ppm<=0));
  const {ordinary,adjusted,otherRecovery}=splitAccuracyChecks(events,key,checks);
  out.activity.push(...activityAccuracy(ordinary,key,timeline,fill));
  if(otherRecovery.length)out.otherRecovery=accuracyWindows(otherRecovery,key);
  const windows=accuracyWindows(ordinary,key);
  if(windows.length)out.windows.push({key,windows});
  if(adjusted.length)out.recovery=recoveryAccuracy(adjusted);
  const accuracy=insightAccuracy(ordinary);
  if(accuracy)out.accuracy.push({key,...accuracy});
 }
 return out;
}
function waterInsightHtml(data){
 const {fc,ph,soak,accuracy}=data,lines=[];
 function row(title,value,detail){
  lines.push('<div><strong>'+title+'</strong><b>'+value+'</b><small>'+detail+'</small></div>');
 }
 if(fc)row('Idle FC half-life','≈'+fc.halfLife.toFixed(1)+' h','Median across '+fc.count+' idle intervals in the current CYA band.');
 if(ph)row('Idle pH drift',(ph.daily>=.005?'+':'')+(Math.abs(ph.daily)<.005?0:ph.daily).toFixed(2)+'/day','Median across '+ph.count+' intervals of 4–48 hours without logged activity.');
 if(soak)row('15-minute solo soak','≈'+(soak.rate/4).toFixed(2)+' ppm','Estimated FC use from '+soak.count+' intervals. Not a dose.');
 for(const a of accuracy){
  const name={fc_ppm:'FC',ph:'pH',ta_ppm:'TA'}[a.key],format=x=>x.toFixed(a.key==='ph'?2:1)+(a.key==='ph'?'':' ppm');
  row(name+' forecast error',format(a.recent),'Average absolute miss · '+a.band+' ahead · last '+a.count+' checks'+(a.previous==null?'.':'. Previous '+a.count+': '+format(a.previous)+'.'));
 }
 if(data.recovery)row('Recovery FC error',data.recovery.mae.toFixed(2)+' ppm',recoveryAccuracyDetail(data.recovery.count,data.recovery.replays)+recoveryComparison(data.recovery));
 if(data.activity?.length){
  let heading='',body='';
  for(const row of data.activity){
   const title=({fc_ppm:'FC',ph:'pH',ta_ppm:'TA'}[row.key])+' · '+row.band;
   if(heading!==title){heading=title;body+='<p><strong>'+esc(title)+'</strong></p>';}
   const miss=row.mae.toFixed(row.key==='ta_ppm'?1:2)+(row.key==='ph'?'':' ppm');
   body+='<div><strong>'+esc(row.label)+'</strong><b>'+miss+'</b><small>'+row.count+' checks'+(row.replays?' · '+row.replays+' replayed':'')+'</small></div>';
  }
  lines.push('<details class="activity-accuracy"><summary>Forecast accuracy by activity</summary><p class="help">Average absolute miss · smaller is better. At least 4 checks per time window and activity. Recovery FC excluded.</p>'+body+'</details>');
 }
 for(const {key,windows} of data.windows||[])lines.push(accuracyWindowsHtml(windows,key,({fc_ppm:'FC',ph:'pH',ta_ppm:'TA'}[key])+' error by time since test'));
 if(data.recovery)lines.push(accuracyWindowsHtml(data.recovery.windows,'fc_ppm','Recovery FC error by time since test'));
 if(data.otherRecovery)lines.push(accuracyWindowsHtml(data.otherRecovery,'fc_ppm','Recovery FC · no confirmed adjustment'));
 return lines.join('')||'<p>Keep logging timed tests and soaks. Patterns appear after three qualifying intervals or four comparable forecast checks.</p>';
}
function setupWaterInsights(charts){
 if(guestPage())return;
 const box=document.createElement('details');
 box.id='waterInsights';box.innerHTML='<summary>Your water patterns · current fill</summary><div></div>';
 charts.before(box);
 const show=()=>{if(box.open)box.lastElementChild.innerHTML=uiPerformanceRun(()=>waterInsightHtml(waterInsights(activeEvents(),Date.now())));};
 box.addEventListener('toggle',show);
 const previous=renderCharts;
 renderCharts=function(events,options={}){
  const result=previous(events,options);
  if(!options.target||options.target==='trendCharts')show();
  return result;
 };
}
