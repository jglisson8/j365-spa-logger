// Presentation only. Keep the original details, delegated actions and audit chain.
function setupHistoryCategories(panel){
 const select=$('historyCategory'),group=document.createElement('div');
 select.parentElement.hidden=true;
 group.className='history-choices';group.setAttribute('role','group');group.setAttribute('aria-label','Activity category');
 const names={all:'All',additions:'Doses',water:'Water',notes:'Notes'};
 for(const [key,label] of HISTORY_CATEGORIES){
  const button=document.createElement('button');button.type='button';button.className='secondary';
  button.dataset.historyCategory=key;button.textContent=names[key]||label;
  button.onclick=()=>{if(select.value!==key){select.value=key;select.dispatchEvent(new Event('change'));}};
  group.append(button);
 }
 panel.prepend(group);
 const tools=panel.querySelector('.history-filter-main');
 panel.append(tools);tools.prepend($('showOriginals').closest('label'));
 const style=document.createElement('style');style.textContent=`
 #historyFilters .history-choices{display:flex;flex-wrap:wrap;gap:6px}
 #historyFilters .history-choices button{flex:1 0 auto;width:auto;min-height:44px;padding:6px 12px;border-radius:24px;font-size:14px;margin:0}
 #historyFilters button[aria-pressed=true]{background:#80d8c6;color:#09222a;border-color:#80d8c6;font-weight:700}
 #historyFilters .history-filter-main{align-items:center;justify-content:space-between;margin-top:8px}
 #historyFilters label.inline{margin:0;min-height:44px;display:flex;align-items:center;gap:7px}
 #historyFilters #clearHistoryFilters{width:auto;padding:6px 9px;margin:0}
 #historyFilters #clearHistoryFilters:disabled{display:none}
 .app-ui #history{padding:0 12px}
 .app-ui #history .history-day{padding:10px 6px;background:#142936;border-radius:6px}
 .app-ui #history .entry{border-left:none;margin:0}
 #history .entry:before,#history .entry summary:after,#history .entry summary::-webkit-details-marker{display:none}
 .app-ui #history .entry summary{display:grid;grid-template-columns:32px minmax(0,1fr) auto;align-items:center;gap:10px;padding:13px 0;list-style:none;cursor:pointer;line-height:1.4}
 #history .activity-icon{width:32px;height:32px;border-radius:10px;background:#203844;display:grid;place-items:center;color:#90dcca}
 #history .activity-body{overflow-wrap:anywhere;font-size:15px;font-weight:550;color:#edf6fa}
 #history .activity-meta,#history .activity-link,#history .activity-open{display:block;font-size:12px;font-weight:500;color:#adbfca}
 #history .activity-link,#history .activity-open{color:#8adccc}
 #history .activity-meta{margin-bottom:3px}
 #history .activity-link{margin-top:4px;border-left:2px solid;padding-left:6px}
 .dose-results{border-block:1px solid #45616e;margin:12px 0;padding:12px 0;line-height:1.5;font-variant-numeric:tabular-nums}
 .dose-results h3{font-size:16px;margin:0 0 6px}
 .dose-results section{font-size:15px;overflow-wrap:anywhere}
 .dose-results section+section{border-top:1px solid #34515e;margin-top:10px;padding-top:10px}
 .dose-results strong{color:#8adccc}
 .dose-results small{font-size:13px;color:#b8ced7}
 .dose-results section>small{display:block;margin-top:5px}
 `;document.head.append(style);
 return group;
}

const historyIcons={
 tests:['Test','M8 3h8M10 3v7L4 19q-1 2 2 2h12q3 0 2-2l-6-9V3M8 14h8'],
 additions:['Dose','M12 2C9 7 5 11 5 15a7 7 0 0 0 14 0C19 11 15 7 12 2ZM9 14h6m-3-3v6'],
 soaks:['Soak','M3 12h18l-2 7H5ZM7 8q-2-2 0-5m5 5q-2-2 0-5m5 5q-2-2 0-5'],
 service:['Service','M13 4a6 6 0 0 0-1 7l-9 8 2 2 9-8a6 6 0 0 0 7-7l-4 4-4-3 3-4Z'],
 water:['Water','M3 7q4-4 9 0t9 0M3 12q4-4 9 0t9 0M3 17q4-4 9 0t9 0'],
 notes:['Note','M5 3h14v18H5ZM9 8h6m-6 4h6m-6 4h4']
};
let historyTimeFormat;
function historyDay(e){
 const instant=SpaTime.event(e);
 return Number.isFinite(instant)?SpaTime.day(instant):e.timestamp.slice(0,10);
}
function historyClock(e){
 if(e.date_precision==='date_only'||!e.timestamp.includes('T'))return 'Time unknown';
 const instant=SpaTime.event(e);
 if(Number.isFinite(instant)){
  historyTimeFormat??=new Intl.DateTimeFormat('en-US',{timeZone:SpaTime.zone,hour:'numeric',minute:'2-digit',timeZoneName:'short'});
  return historyTimeFormat.format(instant).replace(/\s/g,' ');
 }
 const [hours,minutes]=e.timestamp.slice(11,16).split(':');
 return (Number(hours)%12||12)+':'+minutes+(Number(hours)<12?' AM':' PM');
}
function historyLinks(records){
 const links=new Map(),counts=new Map(),byId=new Map(records.map(e=>[e.id,e]));
 const next=new Map(records.filter(e=>e.supersedes_event_id).map(e=>[e.supersedes_event_id,e]));
 for(const dose of records){
  if(dose.type!=='chemical_addition'||next.has(dose.id))continue;
  let test=byId.get(dose.test_before_dose_id||dose.source_test_id||dose.calculation?.acid_response_correction?.test_id);
  const seen=new Set();
  while(test&&next.has(test.id)&&!seen.has(test.id)){seen.add(test.id);test=next.get(test.id);}
  if(test?.type!=='chemistry'||seen.has(test.id)||test.fill_cycle_id!==dose.fill_cycle_id)continue;
  links.set(dose.id,'Linked test · '+(historyDay(dose)===historyDay(test)?'':historyDay(test)+' · ')+historyClock(test));
  counts.set(test.id,(counts.get(test.id)||0)+1);
 }
 for(const [id,n] of counts)links.set(id,n+' linked dose'+(n===1?'':'s'));
 return links;
}

function renderHistoryTimeline(){
 const records=read(),byId=new Map(records.map(e=>[e.id,e])),links=historyLinks(records);
 const followups=historyDoseFollowups(records),conditions=conditionTimeline(activeEvents());
 let last='';
 for(const entry of $('history').querySelectorAll('.entry')){
  const raw=byId.get(entry.dataset.historyId),summary=entry.querySelector('summary');
  if(!raw||!summary)continue;
  const e=historyFilterRecord(raw),day=historyDay(raw);
  if(day!==last){
   const h=document.createElement('h3');h.className='history-day';
   h.textContent=new Date(day+'T12:00Z').toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
   entry.before(h);last=day;
  }
  const [kind,path]=historyIcons[historyCategory(raw)],link=links.get(raw.id);
  const edit=entry.querySelector('[data-edit]'),restore=entry.querySelector('[data-restore-record]');
  const status=raw.record_removal?'Removed':!edit?'Superseded':raw.supersedes_event_id?'Corrected':'';
  const original=label(e);
  let text=original;
  if(e.type==='chemical_addition')text=text.replace(e.amount+' '+e.unit,doseShortcutLabel(e.amount,e.unit));
  if(e.type==='chemistry'){
   for(const [name,value] of [['FC',e.fc_ppm],['pH',e.ph]]){
    if(Number.isInteger(value))text=text.replace(name+' '+value,name+' '+value.toFixed(1));
   }
   if(e.temperature_f!=null)text+=(text?' · ':'')+e.temperature_f+'°F';
   if(e.acid_demand_drops!=null)text+=' · Acid demand: '+e.acid_demand_drops+' drops';
  }
  summary.dataset.title=kind+' — '+(e.type==='chemical_addition'?text:original);
  summary.dataset.timestamp=summary.querySelector('time')?.textContent||raw.timestamp;
  const meta=[kind,historyClock(raw),status,conditions.length&&conditionView(conditions,raw).conflicts.length?"Setting differs":""].filter(Boolean).join(' · ');
  summary.innerHTML='<span class="activity-icon" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+path+'"/></svg></span>'+
   '<span class="activity-body"><span class="activity-meta"><time datetime="'+esc(raw.timestamp)+'" hidden>'+esc(day)+'</time>'+esc(meta)+'</span>'+esc(text)+
   (link?'<span class="activity-link">'+esc(link)+'</span>':'')+
   (followups.has(raw.id)?'<span class="activity-link">'+esc(followups.get(raw.id))+'</span>':'')+
   '</span><span class="activity-open">'+(edit&&!historyDoseKeys(raw).length?'Edit':restore?'Restore':'Details')+' ›</span>';
 }
}
