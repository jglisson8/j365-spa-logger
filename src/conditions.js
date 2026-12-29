// Append-only settings. Project onto read views only; never serialize inherited data.
function setupConditionEditor(parent){
 const panel=document.createElement('details');panel.className='calcbox';panel.id='operatingSettings';
 panel.innerHTML='<summary>Operating conditions</summary><p class="help">Changes apply from the selected Mountain time until the next change to that setting. Measurements stay as recorded.</p>'+
 '<div id="operatingCurrent"></div><form id="conditionForm"><label>Setting<select id="conditionKey">'+Object.entries(conditionFields()).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')+'</select></label>'+
 '<label>Value<span id="conditionInput"></span></label><label>Effective from<input required type="datetime-local" id="conditionAt"></label>'+
 '<button id="conditionSubmit">Save change</button> <button type="button" class="secondary" id="conditionCancel" hidden>Cancel correction</button></form><p role="status" id="conditionMessage"></p><div id="conditionRows"></div>';
 parent.append(panel);
 const key=$('conditionKey'),at=$('conditionAt'),cancel=$('conditionCancel'),message=$('conditionMessage');
 let original=null;
 function field(){
  $('conditionInput').innerHTML=key.value==='temperature_f'?'<input id="conditionValue" required type="number" min="32" max="120" step="0.1" placeholder="°F">':key.value==='filtration'?'<input id="conditionValue" required maxlength="24" placeholder="Program, e.g. PF6">':'<select id="conditionValue"><option value="true">On</option><option value="false">Off</option></select>';
 }
 function edit(row){
  original=row;key.disabled=!!row;cancel.hidden=!row;
  $('conditionSubmit').textContent=row?'Save correction':'Save change';
  if(row)key.value=row.operating_condition.key;
  field();at.value=row?.timestamp??localNow();
  if(row)$('conditionValue').value=String(row.operating_condition.value);
  message.textContent='';
 }
 function refresh(){
  const rows=conditionTimeline(activeEvents()),current=conditionView(rows,Date.now()).inherited;
  $('operatingCurrent').textContent=Object.entries(current).map(([k,v])=>conditionText(k,v)).join(' · ')||'No settings recorded yet.';
  $('conditionRows').innerHTML=rows.reverse().map(e=>'<button type="button" class="secondary" data-condition="'+esc(e.id)+'">'+esc(e.timestamp.replace('T',' ')+' · '+conditionText(e.operating_condition.key,e.operating_condition.value))+' · Correct</button>').join('');
 }
 function open(row){setTab('settings');panel.open=true;edit(row);refresh();panel.scrollIntoView?.({block:'start'});}
 panel.addEventListener('toggle',()=>{if(panel.open){if(!original&&!at.value)at.value=localNow();refresh();}});
 key.onchange=field;cancel.onclick=()=>edit(null);
 $('conditionRows').onclick=e=>{const row=activeEvents().find(x=>x.id===e.target.dataset.condition);if(row)open(row);};
 $('conditionForm').onsubmit=e=>{
  e.preventDefault();
  try{
   const k=key.value,raw=$('conditionValue').value.trim(),value=k==='temperature_f'?Number(raw):k==='filtration'?raw.toUpperCase():raw==='true';
   if(!validCondition(k,value))throw Error('Check the setting. Use a short program name such as PF6.');
   const rows=conditionTimeline(activeEvents());
   if(original&&!rows.some(x=>x.id===original.id))throw Error('Entry changed. Cancel and select it again.');
   const row={...base('note',at.value),operating_condition:{key:k,value}};
   if(modelTime(row)==null||modelTime(row)>Date.now())throw Error('Choose a valid time up to now.');
   if(rows.some(x=>x.id!==original?.id&&x.operating_condition.key===k&&modelTime(x)===modelTime(row)))throw Error('That setting already has a change at this time. Correct it below.');
   if(original)Object.assign(row,{supersedes_event_id:original.id,correction_reason:'Correct operating condition'});
   save([row],'Operating conditions saved');edit(null);refresh();message.textContent='Saved. History and models updated.';
  }catch(err){message.textContent=err.message;}
 };
 field();
 const prior=render;render=function(...args){const result=prior(...args);if(panel.open)refresh();return result;};
 return open;
}
var openConditionEditor;
function conditionFields(){
 return {uv_enabled:'UV',temperature_f:'Water setting',filtration:'Filtration',circulation_enabled:'Circulation'};
}
function validCondition(key,value){
 if(key==='temperature_f')return Number.isFinite(value)&&value>=32&&value<=120;
 if(key==='filtration')return typeof value==='string'&&/^[A-Z0-9][A-Z0-9 ._-]{0,23}$/.test(value);
 return ['uv_enabled','circulation_enabled'].includes(key)&&typeof value==='boolean';
}
function isCondition(e){
 const c=e?.operating_condition;
 return e?.type==='note'&&c&&validCondition(c.key,c.value)&&modelTime(e)!=null;
}
function conditionTimeline(events){
 const changes=events.filter(isCondition);
 if(!changes.length)return [];
 const replaced=new Set(events.map(e=>e.supersedes_event_id).filter(Boolean));
 return changes.filter(e=>!replaced.has(e.id)&&!e.record_removal).sort((a,b)=>modelTime(a)-modelTime(b)||String(a.created_at||'').localeCompare(String(b.created_at||''))||String(a.id).localeCompare(String(b.id)));
}
function conditionView(changes,event){
 const t=typeof event==='number'?event:typeof event==='string'?SpaTime.parse(event):modelTime(event);
 const inherited={},effective={},conflicts=[],sources={};
 if(Number.isFinite(t)){
  for(const row of changes){
   if(modelTime(row)>t)break;
   const {key,value}=row.operating_condition;
   inherited[key]=value;sources[key]=row.id;
  }
 }
 for(const key of Object.keys(conditionFields())){
  const observed=event?.observed_conditions?.[key]??event?.[key];
  if(validCondition(key,observed)){
   effective[key]=observed;
   if(key in inherited&&observed!==inherited[key])conflicts.push({key,observed,inherited:inherited[key]});
  }else if(key in inherited)effective[key]=inherited[key];
 }
 return {effective,inherited,sources,conflicts};
}
function withOperatingConditions(events){
 const changes=conditionTimeline(events);
 if(!changes.length)return events;
 return events.map(event=>{
  const v=conditionView(changes,event);
  return Object.defineProperties({...event},{
   effective_conditions:{value:v.effective},condition_sources:{value:v.sources},condition_conflicts:{value:v.conflicts}
  });
 });
}
function conditionTransition(events,a,b){
 if(crossesDryPeriod(events,a,b))return true;
 const changes=conditionTimeline(events);
 if(!changes.length)return false;
 const start=modelTime(a),end=modelTime(b),first=conditionView(changes,a),last=conditionView(changes,b);
 if(first.conflicts.length||last.conflicts.length)return true;
 // Include reversals inside the interval, even with identical endpoints.
 return changes.some(e=>modelTime(e)>start&&modelTime(e)<=end&&first.inherited[e.operating_condition.key]!==e.operating_condition.value);
}
function crossesDryPeriod(events,a,b){
 if(!events.some(GuestModelContext.isDrain))return false;
 const start=chartTime(a),end=chartTime(b);
 return !!drainedAt(events,start)||events.some(e=>GuestModelContext.isDrain(e)&&chartTime(e)>start&&chartTime(e)<=end);
}
function operatingEnvironment(events,ts,temperature){
 const changes=conditionTimeline(events),instant=typeof ts==='object'?modelTime(ts):SpaTime.parse(ts);
 const measurement=temperature&&modelTime(temperature)===instant?temperature:null;
 const observation=typeof ts==='object'?ts:events.find(e=>e.type==='chemistry'&&e.timestamp===ts)??measurement??ts;
 const v=conditionView(changes,observation);
 const setting=v.inherited.temperature_f;
 const value=setting==null?temperature?.temperature_f??106:measurement?.temperature_f??v.effective.temperature_f;
 return {...v.effective,temperature_f:value,temperature_source:setting!=null&&!measurement?'setpoint':temperature?'logged':'106°F working assumption',temperature_band:Math.floor(value/5)*5};
}
function conditionText(key,value){
 return conditionFields()[key]+': '+(key==='temperature_f'?value+'°F':typeof value==='boolean'?value?'On':'Off':value);
}
function historyConditionDetails(id){
 const events=activeEvents(),event=events.find(e=>e.id===id);
 if(!event?.effective_conditions||!Object.keys(event.condition_sources).length)return '';
 const items=Object.entries(event.condition_sources).map(([key,source])=>{
  const row=events.find(e=>e.id===source),c=event.condition_conflicts.find(x=>x.key===key);
  return '<li>'+esc(conditionText(key,event.effective_conditions[key]))+(c?' · observed; differs from '+esc(conditionText(key,c.inherited)):'')+' · since '+esc(row.timestamp.replace('T',' '))+'</li>';
 });
 return '<details'+(event.condition_conflicts.length?' open':'')+'><summary>Operating conditions</summary><ul>'+items.join('')+'</ul></details>';
}
