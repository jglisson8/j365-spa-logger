// Owner dashboard. The chart model owns the curve, limits and crossing times.
function dashboardTimes(now){
 const today=SpaTime.day(now),tonight=SpaTime.parse(today+'T20:00');
 const tomorrow=SpaTime.day(SpaTime.parse(today+'T12:00')+86400000);
 return [
  ...(tonight>now?[['Tonight',tonight]]:[]),
  ['Tomorrow',SpaTime.parse(tomorrow+'T08:00')],
  ...(tonight<=now?[['Tomorrow',SpaTime.parse(tomorrow+'T20:00')]]:[])
 ];
}
// Use the crossing instant, never a rounded duration parsed from chart text.
function forecastClock(at,now){
 if(at-now<15*60000)return 'within 15 min';
 const day=SpaTime.day(at),today=SpaTime.day(now);
 const tomorrow=SpaTime.day(SpaTime.parse(today+'T12:00')+86400000);
 const label=day===today?'today':day===tomorrow?'tomorrow':SpaTime.format(at,{month:'short',day:'numeric'});
 const rounded=Math.round(at/1800000)*1800000;
 if(SpaTime.day(rounded)!==day)return label+' near midnight';
 const clock=SpaTime.format(rounded,{hour:'numeric',minute:'2-digit',hour12:true}).replace(':00','');
 return label+' around '+clock;
}
function readableThreshold(p,key,now,compact=false){
 let crossing;
 const detail=chartThresholdSummary(p,key,now,(side,at,extended)=>{crossing={side,at,extended};});
 if(!crossing)return {text:compact||detail==='Lower target reached'?detail:'',detail};
 const {side,at,extended}=crossing;
 if(at>=(p.forecast_stop??Infinity))return {text:compact?'Timing unavailable':'',detail:''};
 const text='Expected '+(side==='lower'?'below':'above')+' target '+forecastClock(at,now);
 return {text:text+(extended?(compact?' (extrapolated)':'*'):''),detail,extended};
}
function dashboardForecast(p,key,fact,times,now){
 const empty={cells:['—','—'],direction:'',timing:''};
 if(!fact?.id||fact.guidance_hold||fact.ph_model_limit||!Number.isFinite(p?.current)||p.blocked||p.ph_model_limit)return empty;
 const digits=key==='ph'?2:key==='fc_ppm'?1:0;
 const format=v=>v.toFixed(digits);
 const conditional=p.workingBound||p.partialAcid?.scenario||p.tablet_context||p.unmodeled_dichlor;
 const values=times.map(([,at])=>{
  if(at>=(p.forecast_stop??Infinity))return null;
  const v=chartProjectionValue(p,at);
  if(!Number.isFinite(v))return null;
  const range=phSoakRange(p,at)??taSourceRangeAt(p,at)??stripProjectionRange(p,at);
  if((p.soak_scenarios||p.strip_scenarios)&&!range)return null;
  const text=range?[...new Set(range.map(format))].join('–'):format(v);
  const extended=at>(p.supported_until??p.horizon??Infinity);
  return {v,text:'≈'+text+(extended?'*':''),range:!!range,extended};
 });
 const first=values.find(Boolean);
 const change=first?Number(format(first.v))-Number(format(p.current)):0;
 const timing=readableThreshold(p,key,now);
 return {cells:values.map(v=>v?.text??'—'),extended:timing.extended||values.some(v=>v?.extended),
  direction:!first||first.range||conditional?'':change>0?'↗':change<0?'↘':'→',
  timing:timing.text,detail:timing.detail,
  note:!first?'':p.demandBalance?'Check FC after mixing':p.tablet_context?.active?(key==='fc_ppm'?'Tablet release excluded':'Tablet acidity excluded'):conditional?'Conditional':p.historical_prior?'Historical rate':''};
}
function dashboardTestLabel(e){
 const fields=[['FC','fc_ppm'],['pH','ph'],['TA','ta_ppm'],['CH','ch_ppm'],['CYA','cya_ppm'],['CC','cc_ppm'],['Temp','temperature_f']];
 const values=fields.flatMap(([name,key])=>{
  const bound=e.ph_bounds;
  if(key==='ph'&&bound)return ['pH '+(bound.operator?(bound.operator==='>='?'≥':'>')+bound.value:bound.minimum+'–'+bound.maximum)];
  if(!Number.isFinite(e[key]))return [];
  const strip=e.measurement_sources?.[key]==='test_strip'||e.measurement_method==='test_strip';
  return [name+' '+(strip?'≈':'')+Number(e[key].toFixed(3))+(key==='temperature_f'?'°F':'')];
 });
 return 'Test'+(values.length?' · '+values.slice(0,3).join(' · '):'')+(values.length>3?' +'+(values.length-3):'');
}
function dashboardRecent(events,now){
 const rows=events.filter(e=>!e.historical&&e.type!=='note'&&modelTime(e)!=null&&modelTime(e)<=now).sort(historyOrder).slice(0,2);
 if(!rows.length)return '';
 return '<section id="recentWaterActivity"><button type="button">Recent activity <span>History ›</span></button>'+rows.map(e=>{
  const t=modelTime(e),date=SpaTime.day(t)===SpaTime.day(now)?'Today':SpaTime.format(t,{month:'short',day:'numeric'});
  const detail=e.type==='chemical_addition'?e.product+' · '+doseShortcutLabel(e.amount,e.unit):
   e.type==='soak'?'Soak · '+e.duration_minutes+' min':e.type==='chemistry'?dashboardTestLabel(e):label(e);
  return '<div><time datetime="'+new Date(t).toISOString()+'">'+esc(date+' · '+SpaTime.format(t,{hour:'numeric',minute:'2-digit'}))+'</time><span>'+esc(detail)+'</span></div>';
 }).join('')+'</section>';
}
function renderWaterDashboard(panel,context,actions,projections){
 if(document.body.classList.contains('history-recovery'))return;
 const tiles=panel.querySelector('.current-estimates');
 if(!tiles)return;
 tiles.after(actions);
 if(context.recovery){
  const notice=document.createElement('p');notice.className='water-recovery';notice.setAttribute('role','status');
  notice.textContent=recoveryMessage(projections.fc_ppm?.recovery??context.recovery);actions.after(notice);
 }else if(!context.loadWatch&&projections.fc_ppm?.waterStatus?.demand==='normal'&&
          context.now-projections.fc_ppm.waterStatus.completedAt<=FC_EXTRA.maxHours*3600000){
  const status=document.createElement('small');
  status.textContent=recoveryLabels(projections.fc_ppm.waterStatus);actions.after(status);
 }
 const {now,facts}=context,events=activeEvents(),times=dashboardTimes(now);
 const rows=[];
 let extended=false,hasValues=false,chlorine;
 for(const [key,name] of [['fc_ppm','FC'],['ph','pH'],['ta_ppm','TA']]){
  const tile=tiles.querySelector('[data-current-parameter="'+key+'"]');
  if(!tile)continue;
  const fact=facts[key],p=projections[key]??(fact.id?(key==='fc_ppm'?fcProjection(events,now):balanceProjection(events,key,now)):null);
  const result=dashboardForecast(p,key,fact,times,now);
  if(key==='fc_ppm')chlorine=p;
  const value=tile.querySelector('.estimate-value'),raw=value.textContent.slice(name.length+2);
  const [number,...extra]=raw.split(' · ');
  value.innerHTML='<span data-direction="'+result.direction+'">'+name+': </span><b>'+esc(number.replace(/ ppm$/,''))+'</b>'+(number.endsWith(' ppm')?'<small> ppm</small>':'')+(extra.length?'<small> · '+esc(extra.join(' · '))+'</small>':'');
  if(number==='needs a reading'||number.length>10)value.classList.add('long-value');
  if(result.direction)tile.setAttribute('aria-label',tile.getAttribute('aria-label')+'. Forecast '+({'↗':'rising','↘':'falling','→':'steady'})[result.direction]);
  if(panel.querySelector('[data-action-alert="'+key+'"]'))tile.classList.add('review-value');
  if(result.extended)extended=true;
  if(result.cells.some(v=>v!=='—'))hasValues=true;
  const timing=[result.timing,result.note,key==='fc_ppm'?excessDemandText(p):''].filter(Boolean).join(' · ');
  const link='<button type="button" data-outlook-chart="'+key+'" aria-label="Open '+name+' trend">'+name+' ›</button>';
  rows.push('<tbody data-outlook="'+key+'"><tr><th scope="row">'+link+'</th>'+result.cells.map((v,i)=>'<td>'+(v==='—'?v:'<button type="button" data-outlook-at="'+times[i][1]+'" aria-label="'+name+' '+times[i][0]+' '+SpaTime.format(times[i][1],{hour:'numeric'})+' MT '+esc(v)+'">'+esc(v)+'</button>')+'</td>').join('')+'</tr>');
  if(timing)rows.push('<tr class="outlook-timing"><td colspan="3" title="'+esc(result.detail||'')+'">'+esc(timing)+'</td></tr>');
  rows.push('</tbody>');
 }
 const header=times.map(([day,t])=>'<th scope="col">'+day+'<br>'+SpaTime.format(t,{hour:'numeric'})+' MT</th>').join('');
 const outlook=document.createElement('section');outlook.id='waterOutlook';
 outlook.innerHTML='<table aria-label="Forecast in Mountain Time"><thead><tr><th scope="col">Outlook</th>'+header+'</tr></thead>'+rows.join('')+'</table>'+(extended?'<small>* Extrapolated</small>':'');
 if(hasValues){
  if(!filledOutAt(events,now))addSoakPlanner(outlook,context,chlorine,times);
  outlook.onclick=e=>{
   const row=e.target.closest('[data-outlook]');
   if(!row)return;
   const point=e.target.closest('[data-outlook-at]');
   if(!point&&e.target.closest('tr:first-child td'))return;
   const selected=point||row.querySelector('[data-outlook-at]');
   openExpandedChart(row.dataset.outlook,{at:selected?Number(selected.dataset.outlookAt):null});
  };
  // Keep urgent decisions ahead of the forecast without hiding any alerts.
  const last=[...panel.querySelectorAll(':scope > .action-card')].at(-1);
  (last||actions).after(outlook);
 }
 renderBatherPanel(panel,events,chlorine,now);
 panel.insertAdjacentHTML('beforeend',dashboardRecent(events,now));
 const historyButton=panel.querySelector('#recentWaterActivity button');
 if(historyButton)historyButton.onclick=()=>setTab('history');
}
function setupWaterDashboard(){
 if(typeof document==='undefined'||!document.querySelector||guestPage())return;
 const actions=$('waterEntryActions');if(!actions)return;
 actions.classList.add('dashboard-actions');
 const style=document.createElement('style');
 style.textContent=dashboardStyles();document.head.append(style);
 renderActionGuidance();
}
function dashboardStyles(){return `
body.app-ui:has(#tab-chemistry:not([hidden]) .dashboard-actions):not(.water-entry-open){
 --water-mint:#88deca;--water-dim:#acc5ce;--water-line:#294350;
 padding-top:max(10px,env(safe-area-inset-top));
}
body.app-ui:not(.guest-mode):has(#tab-chemistry:not([hidden]) .dashboard-actions,#tab-trends:not([hidden]),#tab-soak:not([hidden]),#tab-history:not([hidden]),#tab-maintenance:not([hidden])) .brand{margin:0;min-height:46px;gap:9px}
body.app-ui:not(.guest-mode):has(#tab-chemistry:not([hidden]) .dashboard-actions,#tab-trends:not([hidden]),#tab-soak:not([hidden]),#tab-history:not([hidden]),#tab-maintenance:not([hidden])) .brand .logo-mark{width:var(--brand-size,52px)!important;height:44px!important}
body.app-ui:not(.guest-mode):has(#tab-chemistry:not([hidden]) .dashboard-actions,#tab-trends:not([hidden]),#tab-soak:not([hidden]),#tab-history:not([hidden]),#tab-maintenance:not([hidden])) .brand h1{font-size:var(--brand-title,21px)}
body.app-ui:not(.guest-mode):has(#tab-chemistry:not([hidden]) .dashboard-actions,#tab-trends:not([hidden]),#tab-soak:not([hidden]),#tab-history:not([hidden]),#tab-maintenance:not([hidden])) .brand-model{display:none}
body.app-ui:not(.guest-mode):has(#tab-chemistry:not([hidden]) .dashboard-actions,#tab-trends:not([hidden]),#tab-soak:not([hidden]),#tab-history:not([hidden]),#tab-maintenance:not([hidden]))>.status:not(:has(.is-sign-in)){margin:-46px 0 0 auto;width:fit-content;max-width:max(130px,34%);padding-inline:0;min-height:46px}
body.app-ui:not(.guest-mode):has(#tab-chemistry:not([hidden]) .dashboard-actions,#tab-trends:not([hidden]),#tab-soak:not([hidden]),#tab-history:not([hidden]),#tab-maintenance:not([hidden])) #spaContext{padding:3px 0 2px;gap:2px 12px;margin-bottom:6px;font-size:12px;line-height:1.5;align-items:center}
body.app-ui:not(.guest-mode) #headerMaintenance>summary{min-height:44px;display:flex;align-items:center;cursor:pointer;font-size:13px}
body.app-ui:not(.guest-mode) #headerMaintenance[open]>summary:after{content:' ▾';margin-left:6px}
body.app-ui:not(.guest-mode) #headerMaintenance>summary::-webkit-details-marker{display:none}
body.app-ui:not(.guest-mode) #syncState{text-wrap:wrap;overflow-wrap:anywhere;padding-inline:5px}
@media(max-width:359px){
 body.app-ui{--brand-size:34px;--brand-title:17px}

}
body.app-ui:not(.guest-mode) #headerMaintenance:not([open]) summary:after{content:' ›';margin-left:6px}
.app-ui:not(.water-entry-open) #tab-chemistry:has(.dashboard-actions){padding:0;background:transparent;border:0;box-shadow:none}
.app-ui #nextActions:has(.dashboard-actions){margin:0;padding:6px 0;background:none;border:0}
#nextActions:has(.dashboard-actions)>.current-estimates{margin:0;gap:7px}
#nextActions .right-now-tile:has([data-direction]){border-radius:14px;gap:4px;padding:11px 9px;background:linear-gradient(145deg,#183843,#122731);min-width:0}
#nextActions .right-now-tile.review-value{border-color:#ae8348}
#nextActions [data-direction]{display:block;color:var(--water-dim);font-size:13px;line-height:1.3;margin-bottom:5px}
#nextActions [data-direction]:after{content:attr(data-direction);float:right;color:var(--water-mint);font-size:17px}
#nextActions .estimate-value b{font-size:clamp(20px,5.7vw,27px);font-weight:650;letter-spacing:-.5px;line-height:1.15;font-variant-numeric:tabular-nums}
#nextActions .estimate-value.long-value b{font-size:14px;letter-spacing:0}
#nextActions .estimate-value small{font-size:11px;color:var(--water-dim);font-weight:500}
#nextActions .sample-age{font-size:11px;font-weight:400;margin-top:auto}
#nextActions .dashboard-actions{margin:12px 0}
#waterOutlook{margin:12px 0;padding:11px 14px;background:#122631;border:1px solid var(--water-line);border-radius:14px}
#waterOutlook table{color:inherit;width:100%;font-size:15px;border-collapse:collapse;table-layout:fixed;text-align:right;font-variant-numeric:tabular-nums}
#waterOutlook th,#waterOutlook td{padding:3px 0;text-align:right;line-height:1.3;overflow-wrap:anywhere}
#waterOutlook th:first-child{width:24%;text-align:left}
#waterOutlook thead th:not(:first-child),#waterOutlook small{font-size:11px;font-weight:500;color:var(--water-dim)}
#waterOutlook tbody th{font-size:13px;color:var(--water-dim)}
#waterOutlook tbody{cursor:pointer}
#waterOutlook [data-outlook-at]{display:block;text-align:right;width:100%;min-height:44px;color:inherit;font:inherit;font-weight:600;font-variant-numeric:tabular-nums;padding:0;margin:0;background:none;border:0}
#waterOutlook [data-outlook-at]:active{background:#24424b}
.water-recovery{font-size:14px;color:#ffda9e;line-height:1.45;margin:8px 0}
#soakPlanner{border-top:1px solid var(--water-line);margin:4px 0 0;padding:0}
#nextActions #soakPlanner summary{font-size:14px;color:var(--water-mint);padding:12px 0 4px;min-height:44px}
#soakPlanner .party-times{display:flex;justify-content:space-between;margin:12px 0;color:var(--water-dim)}
#soakPlanner b{display:block;color:var(--water-mint);margin-top:4px}
#soakPlanner .inline{min-height:44px}
#soakPlanner .soak-warning,#soakFcPreview.soak-warning{color:#ffd092}
#waterOutlook [data-outlook-chart]{color:var(--water-mint);text-align:left;min-height:40px;padding:0;margin:0;background:none;border:none;font-size:14px}
#waterOutlook .outlook-timing td{font-size:13px;color:var(--water-dim);text-align:left;padding:0 0 8px}
#waterOutlook tbody+tbody{border-top:1px solid var(--water-line)}
#nextActions:has(.dashboard-actions) .next-steps-heading{margin:18px 0 8px}
#nextActions:has(.dashboard-actions) .action-alerts{font-size:13px;margin:6px 0;padding:0;list-style:none;color:#ffd092}
#nextActions:has(.dashboard-actions) .action-card{padding:8px 0;border-top:1px solid var(--water-line)}
#nextActions:has(.dashboard-actions) .action-card details{margin:0}
#nextActions:has(.dashboard-actions) .action-card summary{font-size:13px;min-height:44px;padding:12px 0}
#nextActions:has(.dashboard-actions) .first-step [data-action-focus],#nextActions:has(.dashboard-actions) .first-step [data-review-fc]{background:var(--water-mint);color:#09222a;font-size:14px;font-weight:700}
#nextActions:has(.dashboard-actions) .follow-up h3{font-size:14px;color:var(--water-dim)}
#nextActions:has(.dashboard-actions) .action-card .action-buttons{float:left;margin:0 12px 0 0}
#nextActions:has(.dashboard-actions) .action-card details[open]{clear:both}
#nextActions:has(.dashboard-actions) .action-card{display:flow-root}
#nextActions:has(.dashboard-actions) .action-card .action-buttons{gap:4px}
#nextActions:has(.dashboard-actions) .action-card button{padding:7px 9px;font-size:12px;min-height:44px}
#nextActions:has(.dashboard-actions) .action-card [data-action-defer]{border:0;background:none;color:var(--water-dim)}
#nextActions:has(.dashboard-actions) .action-card h3,#nextActions:has(.dashboard-actions) p{margin:4px 0}
#nextActions:has(.dashboard-actions) details summary{font-size:12px;min-height:36px;line-height:1.4;padding:8px 0}
#nextActions:has(.dashboard-actions) .action-buttons{margin:0}
#nextActions:has(.dashboard-actions) .action-buttons button{margin:0}
#recentWaterActivity{margin-top:10px;border-top:1px solid var(--water-line)}
#recentWaterActivity button,#recentWaterActivity div{display:flex;align-items:center;justify-content:space-between;gap:10px;text-align:left;padding:6px 0}
#recentWaterActivity button{background:none;color:inherit;border:0;width:100%;margin:0;font-size:15px;min-height:44px}
#recentWaterActivity button span{font-size:13px;color:var(--water-mint)}
#recentWaterActivity div{font-size:13px;text-align:right;overflow-wrap:anywhere}
#recentWaterActivity time{color:var(--water-dim);font-size:11px;flex:none}
`}
