// Descriptive, owner-only summaries. No changes to learned coefficients or log.
function insightAccuracy(checks){
 const bands=new Map();
 for(const r of checks){
  const t=modelTime(r.event),h=(t-r.anchor_time)/3600000;
  if(r.review_origin!=='frozen'||r.extrapolated||r.prediction_basis?.conditional||
     !Number.isFinite(r.anchor_time)||!Number.isFinite(r.error)||!(h>0&&h<=48))continue;
  const band=h<=3?'≤3 h':h<=12?'3–12 h':h<=24?'12–24 h':'24–48 h';
  if(!bands.has(band))bands.set(band,new Map());
  const rows=bands.get(band);
  if(!rows.has(r.anchor_time))rows.set(r.anchor_time,{t,error:Math.abs(r.error)});
 }
 const best=[...bands].sort((a,b)=>b[1].size-a[1].size)[0];
 if(!best||best[1].size<4)return null;
 const rows=[...best[1].values()].sort((a,b)=>a.t-b.t);
 const n=rows.length>=8?Math.min(10,Math.floor(rows.length/2)):rows.length;
 const mean=list=>list.reduce((s,r)=>s+r.error,0)/list.length;
 return {band:best[0],count:n,recent:mean(rows.slice(-n)),previous:rows.length>=8?mean(rows.slice(-2*n,-n)):null};
}
function waterInsights(events,now){
 const at=new Date(now).toISOString(),fill=fillAtTime(events,at);
 const out={fc:null,ph:null,soak:null,accuracy:[]};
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
  const accuracy=insightAccuracy(checks);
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
