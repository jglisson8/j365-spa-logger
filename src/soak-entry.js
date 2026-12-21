// Read the already-adjusted curve. Never simulate the saved soak a second time.
function savedSoakOutlook(events,soak,p,now,limits){
 if(!soak||soak.type!=='soak'||soak.historical||!events.some(e=>e.id===soak.id)||
    !(soak.bathers>0&&soak.duration_minutes>0)||!Number.isFinite(modelTime(soak)))return null;
 const fill=effectiveModelFill(soak,events);
 if(fill&&fill!==parameterFrameworkFill(events,now))return null;
 const finish=modelTime(soak)+soak.duration_minutes*60000;
 const at=Math.max(finish,now),laterAt=at+12*3600000;
 const anchor=p?.points?.[0],sample=events.find(e=>e.id===anchor?.event_id);
 const measured=Number.isFinite(sample?.fc_ppm)?sample.fc_ppm:null;
 const unavailable=warning=>({fc:null,measured,warning});
 if(modelTime(soak)>now)return unavailable('This soak starts later. It is not in the current forecast.');
 if(!Number.isFinite(p?.current)||p.blocked||p.interruption||at>=(p.forecast_stop??Infinity))
  return unavailable(p?.interruption?.message||(!fill?'No current fill baseline.':measured==null?'No timed FC sample for this fill.':'FC forecast unavailable for this interval.'));
 const fc=at===now?p.current:chartProjectionValue(p,at);
 if(!Number.isFinite(fc))return unavailable('End-of-soak FC unavailable.');
 const included=p.points?.some(x=>x.jump_kind==='soak'&&x.event_id===soak.id);
 const demand=included&&p.soakFit&&typeof soak.showered==='boolean'?
  soakDemand(p.soakFit,soak.bathers,soak.duration_minutes,soak.showered):null;
 const later=chartProjectionValue(p,laterAt),horizon=p.supported_until??p.horizon??Infinity;
 const uncertain=p.tablet_context||p.demandBalance||p.strip_scenarios||p.strip_anchor||p.soak_scenarios;
 const crossing=p.cross;
 const timing=fc<=limits.lower?'At or below '+limits.lower+' ppm '+(at>now?'at finish':'now'):
  !uncertain&&Number.isFinite(crossing)&&crossing>at&&crossing<(p.forecast_stop??Infinity)?
   'Lower target ('+limits.lower+' ppm) '+forecastClock(crossing,now):'';
 const warning=p.recovery?recoveryMessage(p.recovery):
  p.tablet_context?'Conditional · Tablet release excluded.':
  p.demandBalance?'Remaining demand uncertain after depletion.':
  p.loadWatch?'Heavy use · FC may fall faster.':
  uncertain?'Conditional estimate.':fc>limits.upper?'Above upper FC target.':'';
 return {fc,demand,measured,atFinish:at>now,timing,warning,
  later:Number.isFinite(later)?later:null,
  extended:at>horizon||Number.isFinite(later)&&laterAt>horizon||!!timing&&crossing>at&&crossing>horizon};
}
// Presets drive the original controls; only the existing submit/start/finish
// handlers create events. Keep owner entry separate from the guest form.
function setupSoakEntry(){
  if(typeof window==='undefined'||!document.querySelector||guestPage())return;
  const form=$('soakForm'),people=$('bathers'),duration=$('minutes'),picker=$('minutesPicker'),jets=$('jetAirUse');
  const counts=people.closest('.two'),shower=$('showered').closest('.inline'),extra=$('soakNotes').closest('details');
  const saveButton=form.querySelector('[type=submit]'),controls=$('aerationControls');
  const preview=document.createElement('div');
  preview.id='soakFcPreview';preview.className='help';preview.setAttribute('aria-live','polite');
  saveButton.before(preview);
  const result=document.createElement('section');
  result.id='savedSoakOutlook';result.hidden=true;result.setAttribute('role','status');
  form.before(result);
  let savedId=null;
  let planner;
  function dismiss(){savedId=null;result.hidden=true;planner=null;}
  function showSaved(events,p,now){
    const soak=events.find(e=>e.id===savedId);
    const view=savedSoakOutlook(events,soak,p,now,limits);
    if(!view){dismiss();return;}
    const ppm=v=>'≈'+v.toFixed(1)+' ppm';
    const lines=['Saved · '+soak.bathers+' × '+soak.duration_minutes+' min'];
    if(view.fc!=null){
      lines.push('FC '+(view.atFinish?'at finish':'now')+' '+ppm(view.fc)+(view.later!=null?' → '+ppm(view.later)+' in 12 h':''));
      if(view.demand!=null)lines.push('Soak demand '+ppm(view.demand)+' · already included');
      if(view.timing)lines.push(view.timing);
      lines.push('No further use or doses'+(view.extended?' · Extrapolated':''));
    }else if(view.measured!=null)lines.push('Last measured FC: '+view.measured+' ppm');
    if(view.warning)lines.push(view.warning);
    if(view.atFinish)lines.push('Dose check available after the soak ends.');
    const summary=document.createElement('div');
    if(result.firstChild)result.firstChild.replaceWith(summary);else result.append(summary);
    for(const line of lines){
      const el=document.createElement(line.startsWith('FC ')?'strong':'div');
      el.textContent=line;summary.append(el);
    }
    if(planner?.id!==savedId){
      result.replaceChildren(summary);
      planner=savedSoakPlanner(result,soak);
    }
    planner.update(events,p,now,limits);
    result.hidden=false;
  }
  let projection,limits,highTest;
  function refreshForecast(){
    const events=activeEvents(),now=Date.now(),models={},context=actionContext(events,now,models);
    const p=models.fc_ppm??fcProjection(events,now);
    projection=soakForecastAvailable(context,p)?p:null;
    limits=context.limits.fc_ppm;highTest=context.fcTestHigh;
    if(savedId)showSaved(events,p,now);
    updatePreview();
  }
  form.addEventListener('soak-saved',e=>{
    savedId=e.detail;
    queueMicrotask(()=>{
      refreshForecast();
      if(!result.hidden)result.scrollIntoView?.({block:'nearest'});
    });
  });
  form.addEventListener('input',dismiss);
  form.addEventListener('change',dismiss);
  function updatePreview(){
    preview.hidden=true;
    if(savedId||!projection||people.value==='0'||appWorkflowState.dateDirty.has(form)||running)return;
    const minutes=Number(duration.value),count=Number(people.value);
    const limit=limits.lower,s=soakScenario(projection,Date.now(),count,$('showered').checked,limit);
    if(!s||!(minutes>0)||minutes>120)return;
    const end=s.residual(minutes);
    if(end==null)return;
    const later=projection.delayed?.ready?s.residual(minutes,60):null;
    const warning=soakRangeNotice(s.before,limits)||(highTest?'Last FC test high':'');
    preview.classList.toggle('soak-warning',!!warning);
    preview.textContent=(warning?warning+'. Retest before use. ':'')+'FC if starting now: ≈'+s.before.toFixed(1)+' → ≈'+end.toFixed(1)+' ppm'+
      (s.before>limit&&end<=limit?' · At or below target':'')+(later==null?'':' · ≈'+later.toFixed(1)+' ppm 1 hr later')+
      (s.extended(minutes+(later==null?0:60))?' · Extrapolated':'');
    preview.hidden=false;
  }
  const dispatch=el=>el.dispatchEvent(new Event('change',{bubbles:true}));
  const mode=document.createElement('div');
  mode.className='soak-buttons soak-mode';
  mode.innerHTML='<button type="button" data-soak-mode="soak">Soak</button><button type="button" data-soak-mode="aerate">Aeration only</button>';
  form.prepend(mode);
  counts.classList.add('soak-counts');
  const groups=[];
  function presets(input,name,values){
    const group=document.createElement('div');
    group.setAttribute('role','group');group.setAttribute('aria-label',name);
    group.className='soak-buttons';input.before(group);
    for(const [value,label] of values){
      const button=document.createElement('button');button.type='button';
      button.dataset.choice=value;button.textContent=label;
      button.onclick=()=>{
        if(value==='custom'){picker.hidden=false;picker.focus();return;}
        input.value=value;dispatch(input);
      };
      group.append(button);
    }
    groups.push({input,group});
    return group;
  }
  presets(people,'Bathers',['1','2','3','4','5','6'].map(n=>[n,n]));
  const durations=presets(picker,'Minutes',[['10','10'],['15','15'],['20','20'],['30','30'],['custom','Other']]);
  const air=presets(jets,'Jet and air use',[['air_on','Air open'],['water_only','Air closed'],['mixed','Mixed'],['off','Jets off'],['','Unknown']]);
  air.classList.add('soak-air');
  people.hidden=jets.hidden=true;
  const manual=document.createElement('button');
  manual.type='button';manual.className='secondary';manual.id='completedJets';
  manual.textContent='Log a past session';
  controls.after(manual);
  const banner=document.createElement('button');
  banner.type='button';banner.id='runningJets';banner.hidden=true;
  $('spaContext').after(banner);
  let lastPeople='1',aerating=false,past=false,running=false;
  const showMode=next=>{
    if(next===aerating)return;
    people.value=next?'0':lastPeople;
    dispatch(people);
  };
  mode.onclick=e=>{const button=e.target.closest('button');if(button)showMode(button.dataset.soakMode==='aerate');};
  manual.onclick=()=>{past=!past;extra.open=past;sync();};
  banner.onclick=()=>{setTab('soak');showMode(true);$('stopAeration').scrollIntoView?.({block:'center'});};
  const values=['minutes','airOnOverride','airMinutes','aerationSeatOverride','soakNotes','temperature'];
  // Standalone jets must not inherit a one-bather seat override or duration.
  const drafts=new Map(),clockDrafts=new Map();
  function setClock(stamp){
    form.querySelector('.date').value=stamp.slice(0,10);
    form.querySelector('.time').value=stamp.slice(11,16);
  }
  function switchDraft(next){
    const dirty=appWorkflowState.dateDirty;
    if(dirty.has(form))clockDrafts.set(aerating,timestamp(form));else clockDrafts.delete(aerating);
    if(clockDrafts.has(next))dirty.add(form);else dirty.delete(form);
    setClock(clockDrafts.get(next)??localNow());
    drafts.set(aerating,values.map(id=>$(id).value));
    const restored=drafts.get(next)??['15','','','','',$('temperature').value];
    values.forEach((id,i)=>$(id).value=restored[i]);
    refreshSoakDurationPicker(duration);
    aerating=next;past=false;extra.open=false;$('aerationOptions').open=false;
  }
  function sync(){
    updatePreview();
    const next=people.value==='0';
    if(next!==aerating)switchDraft(next);
    if(!next)lastPeople=people.value;
    const completed=next&&past&&!running;
    form.classList.toggle('jets-only',next);
    for(const b of mode.children)b.setAttribute('aria-pressed',String((b.dataset.soakMode==='aerate')===next));
    for(const {input,group} of groups){
      const custom=![...group.children].some(b=>b.dataset.choice===input.value);
      for(const b of group.children){
        const v=b.dataset.choice;
        b.hidden=input===jets&&next&&!['air_on','water_only'].includes(v);
        b.setAttribute('aria-pressed',String(v===input.value||v==='custom'&&custom));
        if(v==='custom')b.textContent=custom?input.value+' min':'Other';
      }
    }
    counts.hidden=next&&!completed;people.parentElement.hidden=next;
    durations.hidden=next;picker.hidden=true;duration.hidden=!next;
    shower.hidden=next;manual.hidden=!next||running;
    manual.textContent=completed?'Back to live aeration':'Log a past session';
    $('aerationHint').hidden=!completed;
    extra.hidden=saveButton.hidden=next&&!completed;
    saveButton.disabled=next&&!completed;
    $('startAeration').hidden=!next||running||completed;
    $('intendedAerationField').hidden=!next||running||completed;
    air.hidden=next&&running;
    form.querySelector('label[for="jetAirUse"]').hidden=next&&running;
    $('aerationOptions').querySelector('summary').textContent=next?'Aeration options':'Seat & air details';
    extra.querySelector('summary').textContent=next?'End time, temperature & notes':'Time, temperature & notes';
  }
  form.addEventListener('change',sync);
  // A live start must never submit the historical end-time form on Enter.
  form.addEventListener('keydown',e=>{
    if(aerating&&!past&&e.key==='Enter'&&e.target.tagName==='INPUT')e.preventDefault();
  });
  const submit=form.onsubmit;
  form.onsubmit=function(e){
    // A retry can have a new ID, even after reload. Check active records only;
    // a matching time is not proof that two people logged the same session.
    if(Number(people.value)>0){
      const at=entryTime(timestamp(form)),now=Date.now();
      const match=Number.isFinite(at)&&activeEvents().find(row=>{
        if(row.type!=='soak'||row.historical||row.bathers!==Number(people.value)||
           row.duration_minutes!==Number(duration.value))return false;
        const t=modelTime(row);
        if(!Number.isFinite(t))return false;
        const minutes=Math.abs(Math.floor(t/60000)-Math.floor(at/60000));
        const age=now-Date.parse(row.created_at);
        return minutes===0||(minutes===1&&age>=0&&age<10000);
      });
      if(match&&!window.confirm('Already saved: '+match.bathers+' '+(match.bathers===1?'person':'people')+
        ' · '+match.duration_minutes+' min at '+SpaTime.input(modelTime(match)).slice(11,16)+
        '. Save a separate soak?')){
        e.preventDefault();
        return;
      }
    }
    const result=submit.call(this,e);
    conditionUI();
    sync();return result;
  };
  const tab=setTab;
  setTab=function(name,...args){
    const result=tab(name,...args);
    if(name!=='soak')dismiss();
    if(name==='soak'){
      if(!appWorkflowState.dateDirty.has(form))setClock(localNow());
      refreshForecast();
      window.scrollTo?.({top:0});
    }
    banner.hidden=!running||name==='soak';
    return result;
  };
  sharedAerationControls.observe((session,status)=>{
    const changed=running!==!!session;
    running=!!session;banner.hidden=!running||!$('tab-soak').hidden;
    if(running)banner.textContent=status+' · View ›';
    if(changed){past=false;sync();}
  });
  sync();
  const refreshVisible=()=>{if(!$('tab-soak').hidden&&!document.hidden)refreshForecast();};
  $('undoLastSave')?.addEventListener('click',()=>queueMicrotask(refreshVisible));
  window.setInterval(refreshVisible,60000);
  document.addEventListener('visibilitychange',refreshVisible);
  const style=document.createElement('style');
  style.textContent=`
  #tab-soak{padding:14px}
  #savedSoakOutlook{padding:12px;margin-bottom:12px;background:#102c33;border:1px solid #38655f;border-radius:12px;font-size:14px;line-height:1.5;color:#c2d9e1}
  #savedSoakOutlook strong{display:block;color:#9fe5da;font-size:16px}
  #soakForm{display:flex;flex-direction:column;gap:6px}
  #soakFcPreview{font-size:13px;margin:0;font-variant-numeric:tabular-nums}
  #soakForm [hidden]{display:none!important}
  #soakForm .soak-counts{display:grid;grid-template-columns:1fr;gap:10px}
  #soakForm label{font-size:14px;margin:0 0 5px}
  #soakForm .inline label{margin:0}
  #soakForm .soak-buttons{display:flex;gap:5px}
  #soakForm .soak-buttons button{flex:1;min-width:0;min-height:44px;margin:0;padding:6px 2px;font-size:15px;background:#102430;border:1px solid #395763;color:#c2d9e1;border-radius:10px}
  #soakForm .soak-buttons button[aria-pressed=true]{background:#214a46;color:#a6f1df;border-color:#6bceba}
  #soakForm .soak-mode button[aria-pressed=true],#soakForm #startAeration,#soakForm #stopAeration{background:#7ad5c3;color:#082522;font-weight:700}
  #soakForm .soak-air{display:grid;grid-template-columns:repeat(3,1fr)}
  #soakForm .soak-air button{font-size:13px}
  #soakForm.jets-only .soak-air{grid-template-columns:1fr 1fr}
  #soakForm .inline{min-height:36px;margin:0}
  #soakForm .optional{margin:0;padding:0;border:0;background:none}
  #soakForm summary{font-size:14px;min-height:38px;padding:8px 0}
  #soakForm #aerationControls{order:1}
  #soakForm:not(.jets-only) [type=submit]{order:0}
  #soakForm #completedJets,#soakForm .optional:has(#soakNotes),#soakForm [type=submit]{order:2}
  #soakForm [type=submit],#soakForm #startAeration,#soakForm #stopAeration{width:100%;min-height:48px;margin:0}
  #runningJets,#aerationActive{background:#173e43;color:#a0f4e4;border:1px solid #438d87;padding:12px;width:100%;font-variant-numeric:tabular-nums;border-radius:12px}
  .app-ui .tabs button[data-tab="soak"].active{background:#214940!important;color:#a5f2dc!important}
  `;
  document.head.append(style);
}
