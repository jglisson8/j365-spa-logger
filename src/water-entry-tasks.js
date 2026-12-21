// Owner task navigation around the existing form. Calculations, snapshots,
// validation, persistence and the final single-save handler are unchanged.
let reviewSoakDose;
function setupWaterEntryTasks(){
  if(typeof document==='undefined'||!document.querySelector||guestPage())return;
  const form=$('chemistryForm'),tab=$('tab-chemistry');if(!form||$('waterEntryHeader'))return;
  let mode=null,overviewScroll=0,resumeProduct=false,navigating=false;
  const check=document.createElement('div');
  check.id='savedForecastCheck';check.hidden=true;check.setAttribute('role','status');
  $('nextActions').before(check);
  let checkId=null;
  function refreshCheck(){
    const html=checkId?testForecastComparison(checkId):'';
    check.hidden=!html;
    if(!html){checkId=null;check.replaceChildren();return;}
    const expanded=check.querySelector('details')?.open;
    check.innerHTML=html;
    if(expanded)check.querySelector('details').open=true;
    const dismiss=document.createElement('button');
    dismiss.type='button';dismiss.className='secondary';dismiss.textContent='Dismiss';
    dismiss.onclick=()=>{checkId=null;refreshCheck();};
    check.append(dismiss);
  }
  form.addEventListener('test-saved',e=>{
    checkId=e.detail;
    queueMicrotask(()=>{
      refreshCheck();
      if(!check.hidden&&!document.body.classList.contains('water-entry-open'))check.scrollIntoView?.({block:'nearest'});
    });
  });
  const renderOverview=render;
  render=function(...args){
    const result=renderOverview(...args);
    if(checkId)refreshCheck();
    return result;
  };
  const untouchedRows=new WeakMap(),rowState=row=>JSON.stringify(['.product','.amount','.unit','.doseDate','.doseTime'].map(selector=>row.querySelector(selector).value));
  const header=document.createElement('header');header.id='waterEntryHeader';header.hidden=true;header.innerHTML='<button type="button" class="secondary" id="closeWaterEntry">‹ Back</button><h2 id="waterEntryTitle">Test water</h2>';
  form.before(header);
  const actions=document.createElement('section');actions.id='waterEntryActions';actions.innerHTML='<div class="water-task-actions"><button type="button" id="startWaterTest" class="primary">Test water</button></div><button type="button" class="secondary" id="waterEntryResume" hidden>Resume entry</button>';
  header.before(actions);actions.querySelector('.water-task-actions').append($('quickLogDose'));$('quickLogDose').textContent='Log dose';$('quickLogDose').className='secondary';form.querySelector('.entry-shortcuts')?.remove();
  const measurements=document.createElement('section');measurements.id='entryMeasurements';
  const grid=$('fc').closest('.two'),heading=[...form.children].find(e=>e.classList.contains('subhead'));
  heading.before(measurements);measurements.append(heading,$('testSourceControls'),grid);
  const instruction=[...form.children].find(e=>e.matches('p.help')&&e.textContent.includes('matched automatically'));instruction?.remove();
  $('testSourceMode').setAttribute('aria-label','Testing method');$('testSourceControls').querySelector('label[for="testSourceMode"]').hidden=true;
  // Acid demand belongs beside the pH test, not inside a calculator submenu.
  const acid=document.createElement('details');acid.id='entryAcidDemand';acid.open=true;acid.innerHTML='<summary>Acid demand</summary>';
  const drops=$('acidDrops'),dropsLabel=drops.previousElementSibling,dropsHelp=drops.nextElementSibling;
  acid.append(dropsLabel,drops,dropsHelp);measurements.append(acid);
  dropsHelp.textContent='Count Taylor acid-demand drops until the sample reaches your target pH.';
  // One suggestions area, one actual-additions area. Existing details remain
  // open containers so old focus/deep-link handlers retain their contracts.
  const dose=$('doseEntrySection'),calcs=$('entryCalculators'),recommendations=$('recommendations'),baking=$('bakingMode').closest('details');
  dose.open=true;dose.querySelector('summary').hidden=true;dose.querySelector('.help').hidden=true;
  const suggestionHeading=document.createElement('h3');suggestionHeading.id='entrySuggestionHeading';suggestionHeading.textContent='Suggested additions';dose.prepend(suggestionHeading,recommendations);
  calcs.querySelector('summary').textContent='Dose targets';calcs.before(baking);calcs.classList.add('entry-targets');
  baking.querySelector('summary').textContent='Raise TA · baking soda';
  $('entryReview').hidden=true; // Inputs + footer already show what is being saved.
  const context=$('idleConfirmed').closest('details'),clock=form.querySelector('.date').closest('.two'),more=clock.closest('details');
  if(more){
    more.querySelector('summary').textContent='More details — conditions and notes';
    context.querySelector('summary').textContent='Advanced test context';more.append(context);
  }
  clock.classList.add('entry-clock');
  for(const [key,label] of [['date','Test date'],['time','Test time']]){
    const field=clock.querySelector('.'+key);
    field.id='measurement-'+key;field.previousElementSibling.htmlFor=field.id;
    field.previousElementSibling.textContent=label;
  }
  measurements.prepend(clock);
  const actualHeading=$('doses').previousElementSibling;
  const dirty=()=>!!$('calculatedActualAmount')||!!$('doses').children.length||appWorkflowState.signature(form)!==appWorkflowState.baselines.get(form)||appWorkflowState.dateDirty.has(form)&&appWorkflowState.dates(form)!==appWorkflowState.dateBaselines.get(form);
  const hasReadings=()=>Object.keys(calculatorMeasurements()).length>0;
  const syncLayout=()=>{
    const readings=hasReadings(),pending=!!$('calculatedActualAmount'),rows=$('doses').children.length;
    measurements.hidden=mode==='dose'&&!readings;
    acid.hidden=!(drops.value||$('ph').value&&($('ph').value==='8plus'||Number($('ph').value)>Number($('targetPh').value)))||drops.disabled;
    dropsLabel.textContent='Acid demand to pH '+$('targetPh').value+' (drops)';
    const taylor=!$('fc').disabled&&($('fc').value!==''||$('ph').value!=='');
    recommendations.hidden=!(pending||taylor&&!recommendations.querySelector('.empty-suggestion'));
    suggestionHeading.hidden=recommendations.hidden;
    calcs.hidden=!(taylor||pending);
    baking.hidden=$('ta').disabled||!$('ta').value;
    actualHeading.hidden=!rows;
    const addLabel=rows||pending?'+ Another chemical':'+ Enter a chemical addition';
    if($('addDose').textContent!==addLabel)$('addDose').textContent=addLabel;
    $('entryReview').hidden=true;
    $('waterEntryTitle').textContent=readings&&(rows||pending)?'Test & dose':mode==='dose'?'Add chemicals':'Test water';
    $('waterEntryResume').hidden=!dirty();
    if($('confirmActualDose'))$('confirmActualDose').textContent='Stage for another dose';
    for(const id of ['useBleach','useAcid','useBaking'])if($(id)){
      if($(id).textContent!=='Use or adjust')$(id).textContent='Use or adjust';
      $(id).hidden=pending;
    }
  };
  const close=()=>{
    for(const row of [...$('doses').children])if(row!==pendingProductRow&&!row.querySelector('.amount').value&&!row.dataset.calculation&&untouchedRows.get(row)===rowState(row))row.remove();
    mode=null;form.hidden=true;header.hidden=true;actions.hidden=false;document.body.classList.remove('water-entry-open');
    if(history.state?.waterEntry)history.replaceState({...history.state,waterEntry:null},'');
    syncLayout();window.scrollTo?.({top:overviewScroll,behavior:'auto'});
  };
  const open=(requested='test',push=true)=>{
    if(mode===null){overviewScroll=window.scrollY||0;
      // Refresh only an untouched entry's clock, not another form's draft or
      // an explicitly edited/backdated time. Resolve DST using the same clock.
      if(!dirty()&&appWorkflowState.dates(form)===appWorkflowState.dateBaselines.get(form)){
        const now=localNow(),instant=Math.floor(Date.now()/60000)*60000;if(SpaTime.candidates(now).includes(instant))spaEntryChoices.set(now,instant);
        form.querySelector('.date').value=now.slice(0,10);form.querySelector('.time').value=now.slice(11);appWorkflowState.dateBaselines.set(form,appWorkflowState.dates(form));
      }
      if(push)history.pushState({...history.state,spaTab:'chemistry',waterEntry:requested},'');
    }
    mode=requested==='dose'&&hasReadings()?'test':requested;form.hidden=false;header.hidden=false;actions.hidden=true;document.body.classList.add('water-entry-open');dose.open=true;
    navigating=true;try{setTab('chemistry');}finally{navigating=false;}syncLayout();window.scrollTo?.({top:0,behavior:'auto'});
  };
  $('nextActions').addEventListener('click',event=>{
    if(event.target.closest('[data-step-trend="ph"]')){openExpandedChart('ph');return;}
    const button=event.target.closest('[data-review-fc]');if(!button)return;
    if(dirty()||hasReadings()){
      $('waterEntryResume').hidden=false;
      $('toast').textContent='Finish or clear the existing entry before reviewing another dose.';
      $('waterEntryResume').focus();return;
    }
    const events=activeEvents(),review=savedFcReview(actionContext(events),events);
    if(!review||review.sample.id!==button.dataset.reviewFc){
      renderActionGuidance();$('toast').textContent='Water information changed. Check the updated next step.';return;
    }
    open('dose');
    confirmCalculatedDose(productChoice(review.product),review.oz,'fl oz',review.sample);
    const origin=$('calculatedDoseConfirm')?.querySelector('.dose-origin');
    if(origin)origin.textContent='Saved FC '+review.sample.fc_ppm+' → '+review.target+' ppm · '+origin.textContent;
    syncLayout();
  });
  $('startWaterTest').onclick=()=>open('test');$('waterEntryResume').onclick=()=>open(hasReadings()?'test':'dose');$('closeWaterEntry').onclick=close;
  const quick=$('quickLogDose').onclick;$('quickLogDose').onclick=()=>{open('dose');quick();};
  const add=addDose;addDose=function(...args){if(mode===null)open(hasReadings()?'test':'dose');const result=add(...args),row=$('doses').lastElementChild;if(row&&!row.querySelector('.amount').value)untouchedRows.set(row,rowState(row));syncLayout();return result;};
  const confirmDose=confirmCalculatedDose;confirmCalculatedDose=function(...args){if(mode===null)open('test');const result=confirmDose(...args);syncLayout();return result;};
  reviewSoakDose=({product,oz})=>{
    if(dirty()||hasReadings()||mode!==null)return;
    if(!(oz>0&&Number.isFinite(oz))||product?.family!=='hypochlorite')return;
    open('dose');
    addDose(productChoice(product),oz,'fl oz',product);
    return true;
  };
  const calc=calculate;calculate=function(...args){const result=calc(...args);syncLayout();return result;};
  const submit=form.onsubmit;form.onsubmit=function(e){const before=new Set(read().map(r=>r.id));const finish=()=>{if(read().some(r=>!before.has(r.id)))close();else syncLayout();};const result=submit.call(this,e);if(result?.then)return result.then(value=>{finish();return value;});finish();return result;};
  const set=setTab;setTab=function(target,...args){
    if(!navigating&&target!=='chemistry'&&mode!==null){resumeProduct=!!pendingProductRow;close();}
    const result=set(target,...args);
    if(!navigating&&target==='chemistry'&&resumeProduct){resumeProduct=false;open('dose');}
    return result;
  };
  // Existing guidance/refill/retest links open the same form before their
  // established focus handlers run. No recommendation itself stages a dose.
  document.addEventListener('click',e=>{const link=e.target.closest('[data-action-focus],[data-startup-go],[data-forecast-retest]');if(!link)return;
    const focus=link.dataset.actionFocus,startup=link.dataset.startupGo;
    if(focus&&!['fill','aeration'].includes(focus)||startup&&startup!=='aerate'||link.dataset.forecastRetest){open('test');if(focus==='acidDrops'||startup==='acid'){acid.hidden=false;acid.open=true;}if(focus==='bakingMode'){baking.hidden=false;baking.open=true;}}
  },true);
  window.addEventListener('popstate',e=>{if(e.state?.waterEntry)open(e.state.waterEntry,false);else if(mode!==null)close();});
  for(const name of ['input','change'])form.addEventListener(name,syncLayout);
  new MutationObserver(syncLayout).observe($('doses'),{childList:true});new MutationObserver(syncLayout).observe(recommendations,{childList:true});
  form.addEventListener('click',e=>{if(e.target.id==='cancelActualDose'||e.target.id==='confirmActualDose')syncLayout();});
  const style=document.createElement('style');style.textContent=`
body.water-entry-open #savedForecastCheck{display:none!important}
#savedForecastCheck{position:relative}
#savedForecastCheck>button{position:absolute;top:0;right:0;width:auto;padding:8px;font-size:13px;margin:0;min-height:44px}
.app-ui .forecast-check{background:#102c33;border:1px solid #38655f;border-radius:12px;padding:10px;margin:0 0 12px}
.app-ui .forecast-check h3{color:#9fe5da;font-size:16px;margin:2px 0 10px;padding-right:64px}
.app-ui .forecast-check table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums;font-size:14px}
.app-ui .forecast-check :is(th,td){text-align:right;padding:6px 1px;border-bottom:1px solid #365058}
.app-ui .forecast-check th:first-child{text-align:left}
.app-ui .forecast-check thead th{font-size:clamp(10px,3vw,13px);color:#bfd6df;font-weight:500}
.app-ui .forecast-check small{display:block;margin-top:7px;color:#bfd6df}
.app-ui .forecast-check details{margin:4px 0 0;padding:0;border:none}
.app-ui .forecast-check summary{padding:10px 0;color:#9fe5da;cursor:pointer}
.app-ui .forecast-check p{font-size:14px;margin:6px 0 12px;line-height:1.45}
#waterEntryActions{margin:14px 0 4px}.water-task-actions{display:grid;grid-template-columns:1fr 1fr;gap:10px}.water-task-actions button{margin:0;min-height:48px;font-size:15px}#waterEntryResume{width:100%;margin-top:10px}
#waterEntryHeader{display:flex;gap:14px;align-items:center;position:sticky;top:0;z-index:5;background:#18313f;padding:10px 0;border-bottom:1px solid #35535f;margin-bottom:14px}#waterEntryHeader h2{margin:0;font-size:19px}#waterEntryHeader button{margin:0;min-height:44px}
body.water-entry-open>.brand,body.water-entry-open>.status,body.water-entry-open>#spaContext,body.water-entry-open>#pwaStatus,body.water-entry-open>.tabs,body.water-entry-open #nextActions{display:none!important}
body.app-ui.water-entry-open{padding-top:0;padding-bottom:100px}body.water-entry-open #tab-chemistry{margin:0;min-height:calc(100dvh - 100px);border-radius:0;padding-top:0}body.water-entry-open #chemistryForm{padding-bottom:20px}
body.water-entry-open #chemistryForm select{appearance:none;-webkit-appearance:none;min-height:44px;height:44px;padding-right:32px;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 16 16'%3E%3Cpath d='m4 6 4 4 4-4' fill='none' stroke='%23aac4ce' stroke-width='2'/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:right 10px center}
body.water-entry-open .save-bar{bottom:calc(8px + env(safe-area-inset-bottom));width:min(calc(100% - 28px),644px)}body.water-entry-open #appSaveNotice{display:none!important}
#entryMeasurements>.subhead{display:none}#testSourceControls>select{font-size:13px;padding:8px;margin:0 0 12px}#entryMeasurements>.two{display:grid;grid-template-columns:1fr 1fr;gap:8px 12px}#entryMeasurements label{margin-top:8px}
#entryAcidDemand{border:0;margin-top:12px}#entryAcidDemand>summary{display:none}#entryAcidDemand .help{font-size:11px}
#chemistryForm .dose-goal{font-size:14px;font-weight:650;color:#99e8d2;margin-bottom:5px}
#chemistryForm .dose-caution{font-size:13px;color:#ffda9c;margin:6px 0}
#chemistryForm .dose-explanation summary{font-size:12px;min-height:40px;padding:10px 0}
#chemistryForm .dose-explanation{margin:3px 0 0}
#chemistryForm #recommendations>.rec{padding:12px;border-radius:13px;margin:8px 0}
#chemistryForm #recommendations>.rec>button{min-height:44px;margin-top:8px}
#chemistryForm #recommendations .actual-dose-card>button{margin-right:5px}
#chemistryForm .actual-dose-card .two{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px}
#chemistryForm .actual-dose-card .two input{height:44px}
#chemistryForm .actual-dose-card .two>div{min-width:0;display:flex;flex-direction:column;justify-content:flex-end}
#chemistryForm .actual-dose-card .two label{font-size:12px}
#chemistryForm #entryMeasurements>.entry-clock,#chemistryForm .actual-dose-card .entry-clock{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:10px;margin-bottom:12px}
#chemistryForm .entry-clock>div{min-width:0}
#chemistryForm .entry-clock label{display:block;width:100%;font-size:13px}
#chemistryForm .entry-clock input{display:block;min-width:0;width:100%;height:44px;padding:6px;margin:5px 0 0;font-size:16px}
#chemistryForm .actual-dose-card .actual-dose-check{margin:4px 0}
#chemistryForm .actual-dose-card .actual-dose-check input{width:22px;height:22px}
#doseEntrySection{border:0;margin:14px 0;padding:0}#doseEntrySection>summary,#entryReview{display:none!important}#entrySuggestionHeading{font-size:16px;margin:10px 0}#doseEntrySection>.help{display:none}
#entryCalculators{padding:0;border:0;background:transparent;margin:12px 0}#entryCalculators>.calcbox>.subhead{display:none}#entryCalculators .calcbox{padding:10px}#entryCalculators summary{font-size:13px}
body.water-entry-open .actual-dose-card{padding:12px;margin:12px 0}body.water-entry-open #confirmActualDose{font-size:12px;padding:8px;background:transparent}body.water-entry-open #cancelActualDose{font-size:12px;padding:8px}
@media(orientation:landscape) and (max-height:600px){#waterEntryHeader{padding:4px 0;margin-bottom:8px}#waterEntryHeader h2{font-size:17px}#waterEntryHeader button{min-height:36px}#entryMeasurements>.two{grid-template-columns:repeat(3,minmax(0,1fr))}}
`;document.head.append(style);
  appWorkflowState.baselines.set(form,appWorkflowState.signature(form));close();
}
