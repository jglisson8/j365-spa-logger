// Move existing owner controls, preserving input values, drafts and listeners.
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
    const events=activeEvents(),installed=serviceLast('filter_swap',events);
    const installedLabel=installed?.filter_set&&installed.filter_set!=='Unknown'?filterDisplayName(installed.filter_set):'Not recorded';
    const items=SERVICE_TASKS.map(([id,name,key,fallback])=>{
      const last=serviceLast(id,events);
      return {id,name,last,left:last?serviceInterval(key,fallback)-daysSince(last.timestamp):null};
    }).sort((a,b)=>(a.left??Infinity)-(b.left??Infinity));
    const row=({id,name,left,last})=>{
      const due=left===null?'Not recorded':left<0?-left+'d overdue':left===0?'Due today':'In '+left+'d';
      const date=last?'<small>'+((id==='filter_rinse'&&last.activity!=='filter_rinse')?'Since '+(last.activity==='filter_clean'?'clean':'install'):'Last')+' · '+esc(last.timestamp.slice(0,10))+'</small>':'';
      return '<button type="button" data-service-log="'+id+'"><span>'+esc(name)+date+'</span><span class="'+(left!==null&&left<=0?'service-due':'')+'">'+due+' ›</span></button>';
    };
    const recent=events.filter(e=>['maintenance','water_change','water_top_off'].includes(e.type)&&compareSpa(e,localNow())<=0).sort(timelineOrder).reverse().slice(0,5);
    board.innerHTML='<div class="service-title"><h2>Service</h2><button type="button" class="secondary" data-log-other>Log service</button></div>'+
      '<p class="help">Installed · <strong>'+esc(installedLabel)+'</strong></p>'+
      (drainedAt(events)?'<button type="button" class="primary" data-service-log="water_change_full">Start new fill</button>':
        '<div class="service-tasks">'+items.map(row).join('')+'</div><button type="button" class="secondary" data-drain>Mark spa as drained</button>')+
      '<details><summary>Recent service</summary>'+(recent.map(e=>'<p class="help">'+esc(e.timestamp.slice(0,10))+' · '+esc(activities.get(e.activity)||label(e))+(e.filter_set?' · '+esc(filterDisplayName(e.filter_set)):'')+'</p>').join('')||'<p>No service recorded.</p>')+'</details>';
  }
  let quickSelection=null;
  function openLog(activity){
    setTab('maintenance');
    const state=appWorkflowState,select=$('maintenanceActivity');
    const signature=state.signature(form);
    const hasDraft=(signature!==state.baselines.get(form)&&signature!==quickSelection)||state.dateDirty.has(form);
    if(activity&&!hasDraft){
      select.value=activity;
      select.dispatchEvent(new Event('change',{bubbles:true}));
      const installed=serviceLast('filter_swap',activeEvents())?.filter_set;
      if(activity==='filter_rinse'&&installed&&[...$('filterSet').options].some(o=>o.value===installed))$('filterSet').value=installed;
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
    if(button)openLog(button.hasAttribute('data-drain')?'spa_drained':button.dataset.serviceLog);
  };
  const headerLog=$('headerMaintenance').querySelector('button');
  if(headerLog)headerLog.onclick=()=>openLog();
  const status=document.createElement('div');status.id='drainStatus';status.setAttribute('role','status');
  $('spaContext').before(status);
  const needsWater=a=>a.startsWith('exposure_')||['water_top_off','water_change_partial'].includes(a);
  const select=$('maintenanceActivity');
  const unavailable=[...select.options].filter(o=>needsWater(o.value)||o.value==='spa_drained');
  function updateDrain(){
    const drain=drainedAt(activeEvents());
    const entering=!!drain&&!document.body.classList.contains('spa-drained');
    status.hidden=!drain;
    document.body.classList.toggle('spa-drained',!!drain);
    for(const b of document.querySelectorAll('.tabs button'))if(b.dataset.tab!=='maintenance')b.disabled=!!drain;
    gear.disabled=!!drain;
    for(const o of unavailable)o.hidden=o.disabled=!!drain;
    if(!drain)return;
    status.innerHTML='<strong>Drained · Out of service</strong><p class="help">Since '+esc(historyDay(drain)+' · '+historyClock(drain))+'. Log service below or start a new fill when refilled.</p>';
    if(select.selectedOptions[0]?.disabled){
      const state=appWorkflowState,clean=state.signature(form)===state.baselines.get(form);
      select.value='inspection';maintenanceUI();
      if(clean)state.baselines.set(form,state.signature(form));
    }
    for(const d of document.querySelectorAll('dialog[open]'))d.close();
    if(service.hidden)setTab('maintenance');
    if(entering&&!service.hidden)window.requestAnimationFrame?.(()=>window.scrollTo(0,0));
  }
  $('maintenanceActivity').addEventListener('change',()=>{
    if($('maintenanceActivity').value==='water_change_full'&&drainedAt(activeEvents())){
      $('purgeProduct').value=$('shellCleaner').value='none';cleanerUI();
    }
  });
  form.addEventListener('submit',e=>{
    const activity=$('maintenanceActivity').value;
    if((!status.hidden&&select.selectedOptions[0]?.disabled)||(needsWater(activity)&&drainedAt(activeEvents(),entryTime(timestamp(form))))){
      e.preventDefault();e.stopImmediatePropagation();alert('Spa drained at that time. Log a new full fill first.');
    }
  },true);
  const previousRender=render;
  render=function(...args){const result=previousRender(...args);updateDrain();if(!service.hidden)refreshBoard();return result;};
  const previousTab=setTab;
  setTab=function(tab,...args){
    if(!status.hidden)tab='maintenance';
    const result=previousTab(tab,...args);
    gear.setAttribute('aria-pressed',String(tab==='settings'));
    if(tab==='maintenance')refreshBoard();
    if(tab==='settings')requestUiModelDetails();
    return result;
  };
  const style=document.createElement('style');
  style.textContent=`
  .spa-drained #spaContext,.spa-drained #tabletTracking{display:none!important}
  body.app-ui.spa-drained .tabs,body.spa-drained #openSettings,body.spa-drained #runningJets{display:none!important}
  body.app-ui.spa-drained{padding-bottom:calc(24px + env(safe-area-inset-bottom))}
  #drainStatus{padding:12px 14px;border:1px solid #446671;background:#132a36;border-radius:14px;margin:10px 0;color:#a5f2dc}
  #drainStatus p{margin:5px 0 0}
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
