// Summarize the chart's existing retrospective polyline, not forecast samples.
// A sample just outside the window can anchor a clipped segment, not the mean.
function trendStatistics(meta,now,bounds){
 const {key,plotted,events,history}=meta,start=meta.statsStart??meta.start,end=Math.min(now,meta.end);
 const exact=plotted.filter(({e})=>!e.chart_context_only&&!e.historical?.exclude_from_training&&
  !isStripParameter(e,key)&&Number.isFinite(e[key])&&modelTime(e)!=null&&modelTime(e)<=end);
 const samples=exact.filter(p=>modelTime(p.e)>=start).sort((a,b)=>timelineOrder(a.e,b.e));
 const values=samples.map(p=>p.e[key]),count=values.length;
 const anchors=new Map();
 for(const p of exact){
  const t=modelTime(p.e);
  anchors.set(t,anchors.has(t)?null:effectiveModelFill(p.e,events));
 }
 let covered=0,inside=0,daily=null;
 for(const bridge of history.bridges){
  const fill=anchors.get(bridge.start);
  if(!fill||fill!==anchors.get(bridge.end)||bridge.conditional||bridge.interpolated||
    events.some(e=>e.type==='water_change'&&e.full&&chartTime(e)>bridge.start&&chartTime(e)<=bridge.end))continue;
  for(let i=1;i<bridge.points.length;i++){
   const a=bridge.points[i-1],b=bridge.points[i],lo=Math.max(start,a.t),hi=Math.min(end,b.t);
   if(hi<=lo||!Number.isFinite(a.v)||!Number.isFinite(b.v))continue;
   const duration=hi-lo,slope=(b.v-a.v)/(b.t-a.t);
   covered+=duration;
   if(!slope){if(a.v>=bounds.lower&&a.v<=bounds.upper)inside+=duration;continue;}
   const first=a.t+(bounds.lower-a.v)/slope,last=a.t+(bounds.upper-a.v)/slope;
   inside+=Math.max(0,Math.min(hi,Math.max(first,last))-Math.max(lo,Math.min(first,last)));
  }
 }
 if(count>1){
  const first=modelTime(samples[0].e),last=modelTime(samples.at(-1).e),fill=anchors.get(first);
  if(last>first&&fill&&samples.every(p=>anchors.get(modelTime(p.e))===fill)&&
    !events.some(e=>e.type==='water_change'&&e.full&&chartTime(e)>first&&chartTime(e)<=last))
   daily=(values.at(-1)-values[0])*86400000/(last-first);
 }
 return {count,min:count?Math.min(...values):null,max:count?Math.max(...values):null,
  mean:count?values.reduce((a,b)=>a+b,0)/count:null,daily,covered,inside};
}
// Compare the active chart curve to its own unadjusted forecast, not to the
// descriptive median of idle intervals in Water insights.
function recoveryTrendLabel(p){
 const fit=p?.recovery?.fit,k=p?.model?.k;
 if(!fit||!Number.isFinite(p.current)||p.blocked||p.interruption||p.tablet_context||
    p.soak_scenarios||p.forecast_stop!=null||!(k>fit.normalK&&fit.normalK>0)||!Number.isFinite(k))return '';
 const hours=rate=>'≈'+(Math.LN2/rate).toFixed(1)+' h';
 return 'Recovery half-life '+hours(k)+' · normal '+hours(fit.normalK);
}
function trendStatsHtml(meta,now){
 const s=trendStatistics(meta,now,chartBounds(meta.key));
 const demand=meta.key==='fc_ppm'&&meta.start<=now&&now<=meta.end?excessDemandText(meta.projection):'';
 const recovery=(demand?'<div class="trend-stats">'+esc(demand)+'</div>':'')+(meta.key==='fc_ppm'&&meta.start<=now&&now<=meta.end&&recoveryTrendLabel(meta.projection)
  ?'<div class="trend-stats"><b>'+esc(recoveryEvidence(meta.projection.recovery))+'</b><small>Half-life reflects the current loss rate. Excess demand tapers toward normal while FC is available. Its own half-life is '+
   (meta.projection.recovery.fit.comparisons?'≈'+(Math.LN2/meta.projection.recovery.fit.lambda).toFixed(1)+' h from recent tests and the starting assumption':'assumed to be 24 h')+'. '+esc(recoveryFeedbackText(meta.projection.recovery.fit.feedback))+' Retest to confirm.</small></div>':'');
 if(!s.count&&!s.covered)return recovery+'<div class="trend-stats">No timed numeric samples in this window.</div>';
 const digits=meta.key==='ph'?2:1,unit=meta.key==='ph'?'':' ppm';
 const fmt=n=>n==null?'—':n.toFixed(digits);
 const duration=ms=>ms<3600000?Math.round(ms/60000)+' min':(ms/3600000).toFixed(1)+' h';
 const items=[['Low',fmt(s.min)],['Average',fmt(s.mean)],['High',fmt(s.max)]];
 return recovery+'<div class="trend-stats"><div>'+s.count+' timed sample'+(s.count===1?'':'s')+unit.replace(' ppm',' · ppm')+'</div><div class="stats-row">'+
  items.map(([title,n])=>'<span>'+title+'<b>'+n+'</b></span>').join('')+'</div>'+
  (s.covered?'<div>In target ≈'+Math.round(100*s.inside/s.covered)+'% · '+duration(s.inside)+' of '+duration(s.covered)+' covered</div>':'')+
  (s.daily!=null?'<div>Net change · '+(s.daily>0?'+':'')+fmt(s.daily)+unit+'/day</div>':'')+
  '<small>Timed tests only. Strips, bounds and forecasts excluded.'+(s.covered?' Time uses the calculated line between tests.':'')+(s.daily!=null?' Net change includes doses and use.':'')+'</small></div>';
}
