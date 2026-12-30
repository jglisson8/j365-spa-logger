// Work belongs to the drain interval, not necessarily the refill's fill_cycle_id.
function refillServiceReview(events,at){
  const drain=Number.isFinite(at)&&drainedAt(events,at);
  if(!drain)return {items:[],answers:{}};
  const start=chartTime(drain);
  // Purging needs water. Accept only the nearest explicit purge within 24h,
  // never prep attached to a previous fill or an older drain cycle.
  let boundary=-Infinity,prior=null;
  for(const e of events){
    const t=modelTime(e);
    if(t==null||t>=start||start-t>86400000)continue;
    if(GuestModelContext.isDrain(e)||(e.type==='water_change'&&e.full))boundary=Math.max(boundary,t);
    if(e.type==='maintenance'&&e.activity==='custom'&&e.custom_activity===cleaningName('plumbing_purge')&&
       (!prior||t>modelTime(prior)))prior=e;
  }
  const items=events.filter(e=>{
    if(e.type!=='maintenance'||GuestModelContext.isDrain(e)||isCondition(e))return false;
    const t=modelTime(e);
    return t!=null&&t>=start&&t<=at;
  }).sort(timelineOrder);
  const before=prior&&modelTime(prior)>boundary?prior:null;
  if(before)items.unshift(before);
  const logged=key=>items.some(e=>e.activity==='custom'&&e.custom_activity===cleaningName(key))?'logged':'';
  const installs=items.filter(e=>['filter_swap','filter_replace'].includes(e.activity));
  const latest=installs.at(-1);
  const conflict=latest&&installs.some(e=>modelTime(e)===modelTime(latest)&&e.filter_set!==latest.filter_set);
  return {items,before,answers:{
    fillFilterSet:!conflict&&latest?.filter_set!=='Unknown'?latest?.filter_set:'',
    purgeProduct:logged('plumbing_purge'),shellCleaner:logged('shell_clean')
  }};
}

function setupRefillRecognition(form,select){
  const panel=$('drainWork'),manual=new Set();
  const fields=['fillFilterSet','purgeProduct','shellCleaner'];
  for(const id of fields)$(id).addEventListener('change',()=>manual.add(id));
  form.addEventListener('reset',()=>{manual.clear();panel.hidden=true;panel.replaceChildren();});
  function refresh(){
    if(select.value!=='water_change_full')return;
    const {items,answers,before}=refillServiceReview(activeEvents(),entryTime(timestamp(form)));
    let changed=false;
    for(const id of fields){
      if(manual.has(id))continue;
      const field=$(id),answer=answers[id]||'';
      const value=[...field.options].some(o=>o.value===answer)?answer:'';
      if(field.value!==value){field.value=value;changed=true;}
    }
    if(changed){
      cleanerUI();
      $('fillPrepError').hidden=true;
      // A time change or sync can invalidate answers after leaving step one.
      if($('fillPreparation').parentElement.hidden)$('fillWizard').reviewPreparation();
    }
    panel.hidden=!items.length;
    const lines=items.map((e,i)=>{
      const what=e.activity==='custom'?label(e):[e.activity.replaceAll('_',' '),e.filter_set&&filterDisplayName(e.filter_set),e.component].filter(Boolean).join(' · ');
      const stamp=i&&modelTime(items[i-1])===modelTime(e)?'':'<small>'+esc(historyDay(e)+' · '+historyClock(e))+'</small>';
      return '<li>'+stamp+esc(what.charAt(0).toUpperCase()+what.slice(1))+(e===before?' · Before drain':'')+'</li>';
    });
    panel.innerHTML=items.length?'<strong>Already logged for this refill</strong><ul>'+lines.join('')+'</ul><div class="help">Review the choices below. “Already logged” won’t add another entry.</div>':'';
  }
  select.addEventListener('change',refresh);
  for(const field of form.querySelectorAll('.date,.time'))field.addEventListener('change',refresh);
  return refresh;
}

function validateFillPreparation(){
  const missing=['fillFilterSet','purgeProduct','shellCleaner'].find(id=>!$(id).value);
  const other=$('purgeProduct').value==='other'&&!$('otherPurgeProduct').value.trim()?'otherPurgeProduct':
    $('shellCleaner').value==='other'&&!$('otherShellCleaner').value.trim()?'otherShellCleaner':null;
  const error=$('fillPrepError');
  error.hidden=!(missing||other);
  error.textContent=missing?'Choose the installed filter set and answer both cleaning questions.':other?'Enter the other cleaning product.':'';
  if(missing||other)$(missing||other).focus();
  return error.hidden;
}

function cleaningName(key){
  return key==='shell_clean'?'Shell cleaning':key==='plumbing_purge'?'Plumbing purge':null;
}
function serviceBatch(ts,first,notes,cost){
  const invalid=message=>{alert(message);return null;};
  const events=[],seen=new Set();
  for(const row of [null,...$('serviceExtras').children]){
    const activity=row?row.querySelector('select').value:first;
    if(!activity)return invalid('Choose an activity for each item or remove the empty item.');
    const event={...base('maintenance',ts),activity};
    const value=(id,selector)=>text((row?row.querySelector(selector):$(id)).value,200);
    if(activity.startsWith('filter_')){
      event.filter_set=value('filterSet','[data-filter]');
      if(!event.filter_set)return invalid('Choose a filter set for each filter task.');
    }else if(cleaningName(activity)){
      const box=row||$('serviceProduct'),choice=box.querySelector('[data-product]').value;
      event.product=choice==='other'?text(box.querySelector('input').value,200):choice;
      if(!event.product)return invalid('Choose a product for '+cleaningName(activity)+'.');
      event.activity='custom';event.custom_activity=cleaningName(activity);
    }else if(activity==='custom'){
      event.custom_activity=value('customActivity','[data-detail]');
      if(!event.custom_activity)return invalid('Describe the other service item.');
    }else{
      const detail=value('component','[data-detail]');
      if(detail)event.component=detail;
      if(activity==='uv_bulb_replace')event.brand_model=detail;
    }
    const key=JSON.stringify([event.activity,event.filter_set,event.custom_activity,event.component]);
    if(seen.has(key))return invalid('This service item appears twice. Remove the duplicate before saving.');
    if(['filter_swap','filter_replace'].includes(activity)&&events.some(e=>['filter_swap','filter_replace'].includes(e.activity)))return invalid('Choose just one installed filter set per service entry.');
    seen.add(key);
    if(!row){event.notes=notes;if(cost!=null)event.cost=cost;}
    events.push(event);
  }
  return events;
}

function setupServiceItems(form,select){
  const extras=$('serviceExtras'),add=$('addServiceItem');
  const separate=a=>a.startsWith('spa_')||a.startsWith('water_')||a.startsWith('exposure_');
  const special=[...select.options].filter(o=>separate(o.value));
  function product(box,a){
    if(box.dataset.activity===a)return;
    box.dataset.activity=a;box.replaceChildren();box.hidden=!cleaningName(a);
    if(box.hidden)return;
    const source=$(a==='shell_clean'?'shellCleaner':'purgeProduct');
    const field=document.createElement('select');field.dataset.product='';field.setAttribute('aria-label',cleaningName(a)+' product');
    field.add(new Option('Choose cleaning product',''));
    for(const o of source.options)if(o.value&&!['none','logged'].includes(o.value))field.add(new Option(o.text.replace(/^Yes · /,''),o.value));
    const custom=document.createElement('input');custom.hidden=true;custom.maxLength=200;custom.placeholder='Other product';custom.setAttribute('aria-label','Other product');
    field.onchange=()=>{custom.hidden=field.value!=='other';};
    box.append(field,custom);
  }
  function refresh(){
    const count=extras.children.length;
    const summary=$('maintenanceCost').closest('details')?.querySelector('summary');
    if(summary)summary.textContent=count?'Cost and notes · first item only':'More details — cost and notes';
    for(const o of special)o.disabled=!!count||o.hidden;
    add.hidden=separate(select.value);
    const close=select.value==='spa_offline',resume=select.value==='spa_online';
    $('serviceHelp').hidden=!close&&!resume;
    if(close||resume){
      $('saveMaintenance').textContent=close?'Mark out of service':'Return to service';
      $('serviceHelp').textContent=close?'Keep this water and its forecasts. Soaks and guest logging stop. If circulation or UV also stopped, record that in Settings → Operating conditions.':'Reopen soaking and guest logging without starting a new fill. Check your equipment settings separately.';
    }
    product($('serviceProduct'),select.value);
    if(!add.hidden)$('saveMaintenance').textContent=count?'Save '+(count+1)+' service items':'Save maintenance';
  }
  add.onclick=()=>{
    const row=document.createElement('div');row.className='service-item';
    row.innerHTML='<select class="service-item-activity" aria-label="Additional service activity"><option value="">Choose activity</option></select><select data-filter aria-label="Filter set" hidden></select><div data-cleaner hidden></div><input data-detail maxlength="200" hidden><button type="button" class="secondary">Remove item</button>';
    const activity=row.querySelector('select'),filter=row.querySelector('[data-filter]'),detail=row.querySelector('input');
    for(const o of select.options)if(!separate(o.value))activity.add(new Option(o.text,o.value));
    filter.innerHTML=$('fillFilterSet').innerHTML;
    activity.onchange=()=>{
      const a=activity.value;
      filter.hidden=!a.startsWith('filter_');
      product(row.querySelector('[data-cleaner]'),a);
      detail.hidden=!a||!filter.hidden||!!cleaningName(a);
      detail.value='';detail.placeholder=a==='custom'?'Describe activity':'Component / model (optional)';
      detail.setAttribute('aria-label',detail.placeholder);
    };
    row.querySelector('button').onclick=()=>{row.remove();refresh();};
    extras.append(row);refresh();activity.focus();
  };
  const oldUI=maintenanceUI;
  maintenanceUI=function(){oldUI();refresh();};
  select.onchange=maintenanceUI;
  form.addEventListener('reset',()=>{
    extras.replaceChildren();$('fillPrepError').hidden=true;
    queueMicrotask(refresh);
  });
  $('fillPreparation').addEventListener('change',()=>{$('fillPrepError').hidden=true;});
  refresh();
}

// Move existing owner controls, preserving input values, drafts and listeners.
// Replay only effective records. Clocks count Mountain calendar-day boundaries,
// as existing reminder settings do, not inferred pump hours.
function serviceLifecycle(events,now=Date.now()){
  const sets=new Map(),conditions={},anchors=new Map();
  function filter(id){
    if(!id||id==='Unknown')return null;
    if(!sets.has(id))sets.set(id,{id,days:0});
    return sets.get(id);
  }
  for(const id of ['A','B',...(config?.maintenance?.filter_sets??[])])filter(id);
  const records=events.filter(e=>e.type==='maintenance'||e.type==='water_change'&&e.full||isCondition(e))
    .filter(e=>chartTime(e)<=now).sort(timelineOrder);
  let installed=null,current=null,dry=false,previous=null,wet=0,uv=0;
  function advance(t){
    if(previous!==null&&!dry&&conditions.circulation_enabled!==false){
      const days=SpaTime.calendarDays(previous,t);
      wet+=days;
      if(conditions.uv_enabled!==false)uv+=days;
      if(current)current.days+=days;
    }
    previous=t;
  }
  function mark(event,clock){return {event,clock};}
  let lastFill=null;
  for(const e of records){
    const t=chartTime(e);
    advance(t);
    if(isCondition(e)){
      const {key,value}=e.operating_condition;conditions[key]=value;continue;
    }
    if(GuestModelContext.isDrain(e)){dry=t!==lastFill;continue;}
    const fill=e.type==='water_change';
    if(fill){
      lastFill=t;dry=false;
      anchors.set('water_change_full',mark(e,0));
      if(!e.filter_set||e.filter_set===installed?.filter_set)continue;
    }
    if(fill||['filter_swap','filter_replace'].includes(e.activity)){
      installed=e;
      if(e.activity==='filter_replace'&&filter(e.filter_set))sets.set(e.filter_set,{id:e.filter_set,days:0});
      current=filter(e.filter_set);
      if(current)current.first??=mark(e,current.days);
      anchors.set('filter_swap',mark(e,wet));
      continue;
    }
    const key=e.activity;
    if(key==='filter_clean'||key==='filter_rinse'){
      const set=filter(e.filter_set);
      if(set){
        set.rinse=mark(e,set.days);
        if(key==='filter_clean')set.clean=set.rinse;
        else set.lastRinse=e;
      }
    }
    anchors.set(key,mark(e,key==='uv_bulb_replace'?uv:wet));
  }
  advance(now);
  const items=SERVICE_TASKS.map(([id,title,key,fallback])=>{
    let anchor=anchors.get(id),clock=id==='uv_bulb_replace'?uv:wet;
    const perSet=id==='filter_clean'||id==='filter_rinse';
    if(perSet&&installed){
      if(current){
        anchor=(id==='filter_clean'?current.clean:current.rinse)??current.first;
        clock=current.days;
      }else anchor=id==='filter_rinse'?anchors.get('filter_swap'):null;
    }
    const last=anchor?.event,interval=serviceInterval(key,fallback);
    const age=!last?null:id==='water_change_full'?SpaTime.calendarDays(last,now):clock-anchor.clock;
    const name=perSet&&current?title+' ('+filterDisplayName(current.id)+')':title;
    const basis=perSet&&last&&last.activity!==id?(last.activity==='filter_clean'?'clean':'install'):null;
    return {id,name,title,last,basis,interval,left:age==null?null:interval-age};
  });
  return {sets,current,installed,items};
}

function filterHistory({sets,current,installed},open){
  const date=e=>e?esc(e.timestamp.slice(0,10)):'—';
  const rows=[...sets.values()].map(set=>{
    const state=set===current?'Installed':!installed||!current?'Location unknown':'Spare';
    return '<p class="help" data-filter-life="'+esc(set.id)+'"><strong>'+esc(filterDisplayName(set.id))+'</strong> · '+state+
      '<br>Logged use: '+(set.first?set.days+(set.days===1?' day':' days'):'—')+
      '<br>Rinsed: '+date(set.lastRinse)+' · Deep cleaned: '+date(set.clean?.event)+'</p>';
  });
  return '<details id="filterHistory"'+(open?' open':'')+'><summary>Filter sets</summary>'+rows.join('')+
    '<p class="help">Use counts installed days while circulating. Swaps retain use; replacement starts a new filter. UV days also exclude UV-off periods.</p></details>';
}

function setupServiceDashboard(){
  if(typeof window==='undefined'||!document.querySelector||guestPage())return;
  const service=$('tab-maintenance'),form=$('maintenanceForm');
  const settings=document.createElement('section');
  settings.className='tab panel';settings.id='tab-settings';settings.hidden=true;
  service.after(settings);
  settings.innerHTML='<h2>Settings</h2>';
  const gear=document.createElement('button');
  gear.type='button';gear.id='openSettings';gear.innerHTML=mobileIcon('settings');
  gear.setAttribute('aria-label','Settings');gear.setAttribute('aria-controls',settings.id);
  document.querySelector('.status').append(gear);
  gear.onclick=()=>{setTab('settings');window.scrollTo?.({top:0});};


  const group=(title,...controls)=>{
    const heading=document.createElement('h3');heading.textContent=title;
    settings.append(heading,...controls.filter(Boolean));
  };
  beta.id='advancedModelSettings';
  const backup=$('syncNow').closest('details');
  const older=document.createElement('button');older.type='button';older.className='secondary';
  older.textContent='Backup & older records';
  backup.before(older);
  older.onclick=()=>{setTab('settings');backup.open=true;backup.scrollIntoView?.({block:'start'});};
  settings.append($('configConflictPanel'));
  group('Water care',$('chartBoundsSettings'),$('productLibrary'),$('serviceSettings'));
  group('Spa & refill',$('sourceWaterSettings'),$('refillSettings'));
  openConditionEditor=setupConditionEditor(settings);
  group('Forecasts',$('trendActivity').closest('details'),$('forecastPerformanceSummary'),beta);
  group('Access & data',$('guestManagement'),$('appConnectionSettings'),backup);

  const board=document.createElement('section');board.id='serviceBoard';service.prepend(board);
  const heading=document.createElement('h3');heading.textContent='Log service';form.before(heading);
  const activities=new Map(SERVICE_TASKS.map(([id,title])=>[id,title]));
  function refreshBoard(){
    const events=activeEvents(),life=serviceLifecycle(events),{installed,items}=life;
    const installedLabel=installed?.filter_set&&installed.filter_set!=='Unknown'?filterDisplayName(installed.filter_set):'Not recorded';
    items.sort((a,b)=>(a.left??Infinity)-(b.left??Infinity));
    const row=({id,title:name,left,last,basis})=>{
      const due=left===null?'Not recorded':left<0?-left+'d overdue':left===0?'Due today':'In '+left+'d';
      const date=last?'<small>'+(basis?'Since '+basis:'Last')+' · '+esc(last.timestamp.slice(0,10))+'</small>':'';
      return '<button type="button" data-service-log="'+id+'"><span>'+esc(name)+date+'</span><span class="'+(left!==null&&left<=0?'service-due':'')+'">'+due+' ›</span></button>';
    };
    const recent=events.filter(e=>['maintenance','water_change','water_top_off'].includes(e.type)&&compareSpa(e,localNow())<=0).sort(timelineOrder).reverse().slice(0,5);
    board.innerHTML='<div class="service-title"><h2>Service</h2><button type="button" class="secondary" data-log-other>Log service</button></div>'+
      '<p class="help">Installed · <strong>'+esc(installedLabel)+'</strong></p>'+
      filterHistory(life,$('filterHistory')?.open)+
      (drainedAt(events)?'<button type="button" class="primary" data-service-log="water_change_full">Start new fill</button>':
        '<div class="service-tasks">'+items.map(row).join('')+'</div>'+
        (filledOutAt(events)?'<button type="button" class="primary" data-status="spa_online">Return to service</button>':'<button type="button" class="secondary" data-status="spa_offline">Out of service · keep water</button>')+
        '<button type="button" class="secondary" data-drain>Mark spa as drained</button>')+
      '<details><summary>Recent service</summary>'+(recent.map(e=>'<p class="help">'+esc(e.timestamp.slice(0,10))+' · '+esc(activities.get(e.activity)||label(e))+(e.filter_set?' · '+esc(filterDisplayName(e.filter_set)):'')+'</p>').join('')||'<p>No service recorded.</p>')+'</details>';
  }
  let quickSelection=null;
  function openLog(activity){
    setTab('maintenance');
    const state=appWorkflowState,select=$('maintenanceActivity');
    const signature=state.signature(form);
    const hasDraft=(signature!==state.baselines.get(form)&&signature!==quickSelection)||state.dateDirty.has(form);
    if(activity&&!hasDraft&&![...select.options].find(o=>o.value===activity)?.disabled){
      select.value=activity;
      select.dispatchEvent(new Event('change',{bubbles:true}));
      const installed=serviceLast('filter_swap',activeEvents())?.filter_set;
      if(['filter_rinse','filter_clean'].includes(activity)&&installed&&[...$('filterSet').options].some(o=>o.value===installed))$('filterSet').value=installed;
      quickSelection=state.signature(form);
      heading.textContent='Log service';
    }else if(activity&&select.value!==activity){
      heading.textContent='Finish your current service entry first';
    }
    form.scrollIntoView?.({block:'start'});select.focus({preventScroll:true});
  }
  form.addEventListener('reset',()=>{quickSelection=null;heading.textContent='Log service';});
  board.onclick=e=>{
    const button=e.target.closest('button');
    if(button)openLog(button.hasAttribute('data-drain')?'spa_drained':button.dataset.status||button.dataset.serviceLog);
  };
  const headerLog=$('headerMaintenance').querySelector('button');
  if(headerLog)headerLog.onclick=()=>openLog();
  const status=document.createElement('div');status.id='drainStatus';status.setAttribute('role','status');
  $('spaContext').before(status);
  const needsWater=a=>a.startsWith('exposure_')||['water_top_off','water_change_partial'].includes(a);
  const select=$('maintenanceActivity');
  const dryTabs=new Set(['maintenance','history','trends','settings']);
  const unavailable=[...select.options].filter(o=>needsWater(o.value)||o.value.startsWith('spa_'));
  $('soakForm').addEventListener('submit',e=>{
    const events=activeEvents();
    if(filledOutAt(events)||filledOutAt(events,entryTime(timestamp(e.currentTarget)))){
      e.preventDefault();e.stopImmediatePropagation();alert('Spa out of service. Check the soak time or return to service first.');
    }
  },true);
  function updateDrain(){
    const events=activeEvents(),drain=drainedAt(events),closed=!drain&&filledOutAt(events);
    const entering=!!drain&&!document.body.classList.contains('spa-drained');
    status.hidden=!drain&&!closed;
    document.body.classList.toggle('spa-offline',!!closed);
    document.body.classList.toggle('spa-drained',!!drain);
    for(const b of document.querySelectorAll('.tabs button'))if(!dryTabs.has(b.dataset.tab))b.disabled=!!drain||!!closed&&b.dataset.tab==='soak';
    if(entering||!drain&&!$('archiveFill').hidden){
      uiChartsDirty=true;
      $('trendDetail').textContent='';
      chartPins.clear();
      if(chartViewer.open)chartViewer.close();
    }
    $('archiveFill').hidden=!drain;
    $('archiveDates').hidden=!drain;
    $('trendWindow').hidden=!!drain;
    if(!drain&&$('archiveFill').options.length){$('archiveFill').replaceChildren();delete $('archiveFill').dataset.options;}
    $('tab-trends').querySelector('h2').textContent=drain?'Past fills':'Water trends';
    for(const o of unavailable){
      o.hidden=!!drain||o.value==='spa_online'&&!closed||o.value==='spa_offline'&&!!closed;
      o.disabled=o.hidden||!!$('serviceExtras').children.length;
    }
    if(closed){
      status.innerHTML='<strong>Filled · Out of service</strong><p class="help">Since '+esc(historyDay(closed)+' · '+historyClock(closed))+' · No soaks or guest logging. Reopen in Service.</p>';
      if(!$('tab-soak').hidden)setTab('maintenance');
    }
    if(!drain)return;
    status.innerHTML='<strong>Drained · Out of service</strong><p class="help">Since '+esc(historyDay(drain)+' · '+historyClock(drain))+'</p>';
    if(select.selectedOptions[0]?.disabled){
      const state=appWorkflowState,clean=state.signature(form)===state.baselines.get(form);
      select.value='inspection';maintenanceUI();
      if(clean)state.baselines.set(form,state.signature(form));
    }
    if(entering)for(const d of document.querySelectorAll('dialog[open]'))d.close();
    if(entering||!$('tab-chemistry').hidden||!$('tab-soak').hidden)setTab('maintenance');
    if(entering&&!service.hidden)window.requestAnimationFrame?.(()=>window.scrollTo(0,0));
  }
  setupServiceItems(form,select);
  const refreshPreparation=setupRefillRecognition(form,select);
  form.addEventListener('submit',e=>{
    const activity=$('maintenanceActivity').value;
    if((document.body.classList.contains('spa-drained')&&select.selectedOptions[0]?.disabled)||(needsWater(activity)&&drainedAt(activeEvents(),entryTime(timestamp(form))))){
      e.preventDefault();e.stopImmediatePropagation();alert('Spa drained at that time. Log a new full fill first.');
    }
  },true);
  const previousRender=render;
  render=function(...args){const result=previousRender(...args);updateDrain();refreshPreparation();if(!service.hidden)refreshBoard();return result;};
  const previousTab=setTab;
  setTab=function(tab,...args){
    if((document.body.classList.contains('spa-drained')&&!dryTabs.has(tab))||(tab==='soak'&&document.body.classList.contains('spa-offline')))tab='maintenance';
    const result=previousTab(tab,...args);
    gear.setAttribute('aria-pressed',String(tab==='settings'));
    if(tab==='maintenance')refreshBoard();
    if(tab==='settings')requestUiModelDetails();
    return result;
  };
  const style=document.createElement('style');
  style.textContent=`
  #fillPreparation{display:block}
  #drainWork{padding:12px;border-radius:12px;background:#132d36;color:#a5f2dc;font-size:14px;overflow-wrap:anywhere}
  #drainWork ul{list-style:none;padding:0;margin:8px 0;color:#e0edf1}
  #drainWork li{margin:6px 0}
  #drainWork small{display:block;color:#abc2cd;margin:10px 0 4px}
  #fillPrepError{color:#ffd490}
  .service-item{padding:12px 0 0;margin:14px 0;border-top:1px solid #385362}
  .service-item button{width:auto;font-size:13px}
  #addServiceItem{margin:12px 0}
  #serviceExtras [hidden],#serviceProduct [hidden]{display:none!important}
  .spa-drained #spaContext,.spa-drained #tabletTracking{display:none!important}
  body.app-ui.spa-drained .tabs{grid-template-columns:repeat(3,minmax(0,1fr))!important}
  body.app-ui.spa-drained .tabs button:disabled,body.spa-drained #runningJets,
  body.spa-drained #trendWindow,body.spa-drained #waterInsights,body.spa-drained .trend-guide,
  body.spa-drained #tab-chemistry,body.spa-drained #tab-soak{display:none!important}
  #archiveFill{width:auto;max-width:62%;margin:0;font-size:14px}
  #archiveDates{margin:5px 0 12px}
  #drainStatus{padding:12px 14px;border:1px solid #446671;background:#132a36;border-radius:14px;margin:10px 0;color:#a5f2dc}
  #drainStatus p{margin:5px 0 0}
  body.app-ui.spa-offline .tabs{grid-template-columns:repeat(4,minmax(0,1fr))!important}
  body.spa-offline [data-tab="soak"],body.spa-offline #tab-soak,body.spa-offline #runningJets{display:none!important}
  #openSettings{width:42px;min-width:42px;min-height:44px;padding:0;margin:0;background:transparent;color:#aadae1;font:24px system-ui;border:none}
  #openSettings[aria-pressed=true]{color:#87efd4;background:#20443f}
  .app-ui .tabs button[data-tab="maintenance"].active{background:#214940!important;color:#a5f2dc!important}
  #tab-settings #configConflictPanel:not(:has(#configConflictList button)){display:none}
  body.app-ui>.status:has(#openSettings){gap:3px;max-width:none}
  #tab-settings>h2,.service-title h2{margin:0}
  #tab-settings>h3{margin:22px 0 5px;font-size:13px;color:#9fe1d2}
  #tab-settings>details,#serviceBoard>details{border:0;border-bottom:1px solid #304550;border-radius:0;background:none;margin:0;padding:4px 0}
  #tab-settings>details>summary,#serviceBoard summary{padding:12px 0;line-height:1.4;font-size:15px}
  #tab-settings>details[open]{padding-bottom:16px}
  .service-title,.service-tasks button{display:flex;align-items:center;justify-content:space-between;gap:10px}
  .service-title button{width:auto;font-size:14px;min-height:44px}
  .service-tasks{border:1px solid #305061;border-radius:14px;overflow:hidden}
  .service-tasks button{background:#10212c;color:#e0edf1;border:0;border-radius:0;width:100%;margin:0;padding:10px 12px;min-height:52px;text-align:left;font-size:14px}
  .service-tasks button+button{border-top:1px solid #294450}
  .service-tasks small{display:block;color:#a3bac6;font-weight:400;margin-top:3px}
  .service-tasks button span+span{color:#91dfcd;font-size:12px;white-space:nowrap}
  .service-tasks button span.service-due{color:#ffd490}
  #maintenanceForm{scroll-margin-top:12px}
  `;
  document.head.append(style);
  updateDrain();
}
