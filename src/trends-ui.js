// Historical ranges stop at the first drain or replacement, never at today's date.
function drainArchives(events,now=Date.now()){
 const rows=events.filter(e=>chartTime(e)<=now).sort(timelineOrder),ranges=[];
 let current=null,empty=false;
 function close(end){
   if(current&&end>current.start)ranges.push({...current,end});
   current=null;
 }
 for(const e of rows){
   const t=chartTime(e);
   if(GuestModelContext.isDrain(e)){close(t);empty=true;}
   else if(e.type==='water_change'&&e.full){
     close(t);empty=false;current={id:e.id,fill:e.new_fill_cycle_id,start:t};
   }else if(!empty&&!current&&e.type==='chemistry'){
     current={id:e.id,fill:e.fill_cycle_id,start:t,legacy:true};
   }
 }
 return ranges.reverse();
}
function archiveView(events){
 if(typeof window==='undefined'||guestPage()||!drainedAt(events))return null;
 const selector=$('archiveFill');
 if(!selector)return null;
 const ranges=drainArchives(events),date=t=>SpaTime.format(t,{month:'short',day:'numeric',year:'numeric'});
 const chosen=ranges.find(r=>r.id===selector.value)??ranges[0];
 const labels=ranges.map(r=>[r.id,(r.legacy?'Earlier · ':'')+date(r.start)]);
 const signature=JSON.stringify(labels);
 if(selector.dataset.options!==signature){
   selector.replaceChildren(...labels.map(([id,name])=>new Option(name,id)));
   selector.dataset.options=signature;
 }
 if(!chosen){$('archiveDates').textContent='';return {empty:true};}
 selector.value=chosen.id;
 $('archiveDates').textContent=date(chosen.start)+' – '+date(chosen.end)+' · History only';
 return chosen;
}
function archiveRange(view,range){
 if(!range)return {start:view.start,end:view.end};
 const duration=Math.min(view.end-view.start,Math.max(60000,range.end-range.start));
 const start=Math.max(view.start,Math.min(range.start,view.end-duration));
 return {start,end:start+duration};
}
function archiveEvents(events,view){
 return events.filter(e=>{
   const t=chartTime(e);
   if(isCondition(e))return t<view.end;
   if(t<view.start||!(t<view.end))return false;
   return !view.fill||!e.fill_cycle_id||e.type==='water_change'&&e.full||e.fill_cycle_id===view.fill;
 });
}

// Both sizes use the original plot, its time domain and its inspection metadata.
function decorateTrendPlot(card,svg,meta,expanded){
  if(svg.hasAttribute('data-trend-view'))return;
  svg.dataset.trendView=expanded?'detail':'overview';
  const {geometry:g,scale,key,start,end,projection:p}=meta;
  if(meta.archived)for(const node of card.querySelectorAll('.chart-targets,.chart-model-details'))node.remove();
  const b=chartBounds(key),y=v=>chartUiValueY(key,v,scale,g);
  const ink=svg.querySelector('g[clip-path]'),now=Date.now();
  ink.insertAdjacentHTML('afterbegin','<rect data-target-band="" x="50" width="470" y="'+y(b.upper)+'" height="'+Math.max(0,y(b.lower)-y(b.upper))+'" fill="#75e5bf" opacity=".09" pointer-events="none"/>');
  if(!meta.archived&&start<=now&&now<=end&&end>start){
    const x=50+470*(now-start)/(end-start);
    svg.insertAdjacentHTML('beforeend','<line data-now-line="" x1="'+x+'" x2="'+x+'" y1="'+g.top+'" y2="'+g.bottom+'" stroke="#e0f8ff" stroke-width="1.4" stroke-dasharray="4 3" pointer-events="none" vector-effect="non-scaling-stroke"/>');
    svg.insertAdjacentHTML('beforeend','<text data-now-label="" x="'+x+'" y="'+(expanded?g.top+g.font:g.top-5*g.scale)+'" text-anchor="middle" fill="#eefaff" font-size="'+g.font+'" stroke="#101c23" stroke-width="4" paint-order="stroke" pointer-events="none">Now</text>');
  }
  if(key==='fc_ppm'&&(p?.recovery||(p?.loadWatch||p?.depletionWatch)&&start<=now&&now<=end)){
    const warning=document.createElement('small');warning.className='water-recovery';
    const comparison=p.recovery&&start<=now&&now<=end&&recoveryTrendLabel(p);
    warning.textContent=p.depletionWatch?'Soak demand uncertain · Check FC':p.loadWatch||p.recovery?.loadWatch?'Heavy use · FC may drop faster than forecast':recoveryLabels(p.recovery)+(comparison?' · '+comparison+' · Less reliable':'');
    svg.before(warning);
  }
  if(expanded&&outlookView&&p){
    chartThresholdSummary(p,key,now,(side,at,extended)=>{
      if(at>end||at<=now||at>=(p.forecast_stop??Infinity))return;
      const x=50+470*(at-start)/(end-start),cy=y(b[side]);
      if(cy<g.top||cy>g.bottom)return;
      const label=side==='lower'?'Low':'High';
      svg.insertAdjacentHTML('beforeend','<g data-outlook-crossing="" pointer-events="none"><circle cx="'+x+'" cy="'+cy+'" r="'+4*g.scale+'" fill="#ffd092" stroke="#122631"/><text x="'+(x+(x>390?-8:8)*g.scale)+'" text-anchor="'+(x>390?'end':'start')+'" y="'+(cy+(cy<g.top+g.font*2?1.6:-.65)*g.font)+'" font-size="'+g.font+'" fill="#ffd092" paint-order="stroke" stroke="#122631" stroke-width="3">'+label+' ≈'+esc(SpaTime.format(at,{weekday:'short',hour:'numeric',minute:'2-digit'}))+(extended?'*':'')+'</text></g>');
    });
  }
  if(expanded){
    const legend=card.querySelector('.chart-key');
    legend.querySelector('summary').textContent='Chart key · targets · stats';
    legend.querySelector('.key-items').insertAdjacentHTML('afterbegin','<details class="trend-stats-panel"><summary>Statistics</summary>'+trendStatsHtml(meta,now)+'</details>');
    legend.querySelector('.key-items').insertAdjacentHTML('afterbegin','<span class="key-item"><i style="background:#284746;width:22px;height:11px"></i>Target range</span>');
    return;
  }
  // Match activity glyphs to the rendered pixel scale, not SVG viewBox units.
  for(const marker of svg.querySelectorAll('g[data-trend-marker]')){
    // Use a second lane for bathers/jets, without shifting the time coordinate.
    if(marker.dataset.trendMarker!=='chemical_addition'){
      const offset=14*g.scale;
      marker.setAttribute('transform',marker.getAttribute('transform')+' translate(0,'+offset+')');
      marker.querySelector('line')?.setAttribute('transform','translate(0,'+(-offset)+')');
    }
    marker.querySelector('circle').setAttribute('r',7*g.scale);
    const glyph=marker.querySelector('text');
    glyph.setAttribute('font-size',10*g.scale);
    glyph.setAttribute('y',3.5*g.scale);
  }
  for(const label of ink.querySelectorAll('[data-chart-bound] + text')){
    label.setAttribute('font-size',10*g.scale);
    label.setAttribute('paint-order','stroke');
    label.setAttribute('stroke','#142630');
    label.setAttribute('stroke-width',3*g.scale);
  }
  const button=card.querySelector('[data-expand-chart]'),heading=card.querySelector('h3');
  const title={fc_ppm:'Free chlorine',ph:'pH',ta_ppm:'Total alkalinity',ch_ppm:'Calcium hardness'}[key];
  button.setAttribute('aria-label','Expand '+title+' chart');
  button.textContent='›';
  heading.textContent=title;
  const summary=card.querySelector('.chart-summary');
  const header=document.createElement('div');header.className='trend-head';
  card.prepend(header);header.append(heading,summary,button);
  if(Number.isFinite(p?.current)&&!p.blocked&&!p.ph_model_limit&&!p.soak_scenarios){
    const next=chartProjectionValue(p,Math.min(now+6*3600000,p.horizon??end));
    if(Number.isFinite(next)){
      const delta=next-p.current,flat=Math.abs(delta)<(key==='ph'?.005:.05);
      const arrow=document.createElement('span');
      arrow.textContent=flat?' →':delta>0?' ↗':' ↘';
      arrow.setAttribute('aria-label',flat?'steady':delta>0?'rising':'falling');
      arrow.className='trend-direction';summary.after(arrow);
    }
  }
  header.after(svg);
  svg.insertAdjacentHTML('afterend','<details class="trend-stats-panel"><summary>Statistics</summary>'+trendStatsHtml(meta,now)+'</details>');
  const info=card.querySelector('.chart-model-details'),basis=card.querySelector('.forecast-basis');
  if(basis&&info)info.append(basis);
}

function setupTrendScreen(){
  const tab=$('tab-trends'),windowSelect=$('trendWindow'),charts=$('trendCharts');
  const row=document.createElement('div');row.className='trend-tools';
  windowSelect.setAttribute('aria-label','History window');
  tab.prepend(row);row.append(tab.querySelector('h2'),windowSelect);
  const archive=document.createElement('select');archive.id='archiveFill';archive.hidden=true;
  archive.setAttribute('aria-label','Historical fill');row.append(archive);
  const dates=document.createElement('p');dates.id='archiveDates';dates.className='help';dates.hidden=true;row.after(dates);
  archive.onchange=()=>{chartPins.clear();$('trendDetail').textContent='';renderCharts(activeEvents());};
  const guide=tab.querySelector('p.help:not(#archiveDates)');
  if(guide&&guide.textContent.startsWith('Samples,'))guide.remove();
  setupWaterInsights(charts);
  charts.insertAdjacentHTML('beforebegin','<div class="trend-guide"><span>History</span><span>Forecast ≈</span><span>Now</span><span>Target</span></div>');
  const settings=$('trendActivity').closest('details');
  if(settings)charts.after(settings);
  if($('chartBoundsSettings'))charts.after($('chartBoundsSettings'));
  const range=$('chartRangeControls'),tools=document.createElement('div');
  tools.className='trend-adjust';
  tools.append($('chartPanBack'),$('chartPanForward'),$('chartMagnify'),$('chartReduce'),$('chartScaleMode'));
  range.querySelector('summary').after(tools);
  $('chartCustom').textContent='Options';
  $('chartZoomIn').closest('.two').hidden=true;
  $('chartCustom').setAttribute('aria-controls',range.id);
  range.addEventListener('toggle',()=>$('chartCustom').setAttribute('aria-expanded',String(range.open)));
  const resetPresets=()=>chartViewer.querySelectorAll('[data-chart-preset]').forEach(b=>b.setAttribute('aria-pressed','false'));
  chartViewer.addEventListener('close',()=>{range.open=false;resetPresets();if(outlookView)chartPins.delete('expandedChart-'+expandedChartKey);outlookView=null;});
  range.addEventListener('click',e=>{
    if(e.target.closest('#applyChartRange,.trend-adjust button'))resetPresets();
  });
  const scaleFields=$('chartScaleMin').closest('.two');
  const syncScaleFields=()=>{
    scaleFields.hidden=$('applyChartScale').hidden=$('chartScaleMode').value!=='custom';
  };
  range.addEventListener('toggle',syncScaleFields);
  $('chartScaleMode').addEventListener('change',syncScaleFields,true);
  const style=document.createElement('style');
  style.textContent=`
  .trend-stats-panel{margin:0;border-top:1px solid #2d4854}
  .trend-stats-panel summary{color:#9de1d5;cursor:pointer;font-size:13px;min-height:44px;padding:12px 0}
  .trend-stats{flex:1 0 100%;font-size:13px;color:#c4dae3;line-height:1.5;white-space:normal;padding-bottom:6px}
  .trend-stats small{display:block;font-size:12px;color:#a1bac6;margin-top:5px}
  .stats-row{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin:6px 0}
  .stats-row span{padding:6px 9px;background:#0f202b;border-radius:8px;font-size:12px}
  .stats-row b{display:block;font-size:17px;color:#e7f9f5;font-variant-numeric:tabular-nums}
  #chartViewer .chart-key .trend-stats-panel{flex:1 0 100%;margin:0}
  #chartViewer .chart-key .trend-stats-panel summary{padding:6px;min-height:44px}
  #chartViewer #expandedChart .chart-key[open]:has(.trend-stats-panel[open]) .key-items{max-height:40dvh;overflow-y:auto}
  #waterInsights{background:#122731;border:1px solid #304d56;border-radius:13px;margin:9px 0;padding:0 12px}
  #waterInsights summary{color:#a1ead9;font-size:14px;cursor:pointer;padding:12px 0;min-height:44px}
  #waterInsights .activity-accuracy>div,
  #waterInsights>div>div{display:grid;grid-template-columns:1fr auto;gap:3px 8px;border-top:1px solid #304d56;padding:10px 0;font-size:14px}
  #waterInsights b{font-variant-numeric:tabular-nums;color:#a1ead9}
  #waterInsights small{grid-column:1/-1;font-size:12px;color:#b3c9d3;line-height:1.45}
  #tab-trends{padding:10px;background:transparent;border:none;box-shadow:none}
  .app-ui .tabs button[data-tab="trends"].active{background:#214940!important;color:#a5f2dc!important}
  #tab-trends>label[for=trendWindow],.chart-quick-controls label[for=chartScaleMode]{display:none}
  .trend-tools,.trend-head,.trend-guide,.trend-adjust{display:flex;align-items:center;gap:8px}
  .trend-tools{justify-content:space-between}.trend-tools h2{margin:0;font-size:18px}
  #trendWindow{width:auto;max-width:55%;margin:0;font-size:14px;min-height:40px;padding:7px}
  .trend-guide{font-size:11px;color:#b6cdd6;justify-content:space-between;margin:10px 0}
  .trend-guide span:before{content:'';display:inline-block;width:15px;border-top:2px solid #65e5bc;vertical-align:middle;margin-right:4px}
  .trend-guide span:nth-child(2):before{border-top:2px dashed #ed8cfa}
  .trend-guide span:nth-child(3):before{width:0;height:12px;border-left:2px dashed #e0f8ff;border-top:0}
  .trend-guide span:last-child:before{height:9px;background:#284746;border:0}
  .app-ui #trendCharts .trend-card{padding:4px 12px 9px;background:#142630;border:1px solid #2d4854;border-radius:15px;margin:0 0 9px}
  .app-ui #trendCharts .trend-head h3{font-size:15px;padding:0;margin:0;flex:1}
  .app-ui #trendCharts .chart-summary{margin:0;font-size:16px;font-variant-numeric:tabular-nums;max-width:55%;line-height:1.2}
  .trend-direction{color:#90dfce}
  .app-ui #trendCharts .trend-head [data-expand-chart]{position:static;width:44px;min-height:44px;padding:0;background:none;border:none;font-size:20px;color:#92dfcf}
  .trend-head [data-expand-chart]:after{content:'';position:absolute;inset:0 0 auto;height:44px}
  .app-ui #trendCharts svg[data-trend-view]{height:200px;display:block;margin:0;padding:0;background:none;border:0}
  #trendCharts .chart-model-details,#trendCharts .chart-edge-limits{display:none}
  #trendCharts .chart-key{margin:5px 0 0}
  #trendCharts .chart-key summary{font-size:13px;min-height:44px;padding:12px 0;color:#9de1d5}
  #trendCharts .chart-key .key-items [hidden]{display:none}
  #trendCharts [data-chart-bound]{opacity:.85}
  #trendCharts [data-axis-tick=minor]{stroke:#314e5d}
  #trendCharts .chart-targets,#trendCharts .chart-warning{font-size:13px;line-height:1.45;margin:4px 0 0}
  .app-ui #trendCharts .chart-readout{display:none}
  .app-ui #trendCharts .trend-card:has([data-inspection-marker]) .chart-readout{display:flex;position:absolute;top:0;left:0;right:0;margin:0;pointer-events:none}
  .app-chart-screen .chart-quick-controls button{flex:1;padding:5px;min-width:0}
  .trend-adjust{gap:5px;margin:6px 0}.trend-adjust button{padding:4px;min-width:34px;min-height:40px}
  .trend-adjust select{width:auto;min-width:0;margin:0;flex:1;font-size:14px}
  #chartViewer #expandedChart .chart-key>summary{display:list-item;cursor:pointer;color:#9de1d5;padding:6px;min-height:36px}
  #chartViewer #expandedChart .chart-key .key-items [hidden]{display:none}
  #chartViewer #expandedChart .chart-key:not([open]) .key-items{display:none}
  #chartViewer #expandedChart .chart-key .key-items{flex-wrap:wrap;max-height:22dvh;overflow:auto;gap:6px 12px}
  #chartViewer #expandedChart .chart-key{padding:0}
  #chartViewer #expandedChart .chart-key[open]{position:absolute;bottom:0;left:0;right:0;padding:8px 14px;background:#142630;z-index:3}
  `;
  document.head.append(style);
}
