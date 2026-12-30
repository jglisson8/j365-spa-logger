// Interaction layer only: no chemistry/model/storage-schema changes.
let appWorkflowState=null;
let sharedAerationControls=null,attachRefillAeration=null;
function refreshSoakDurationPicker(input){const select=$(input.id+'Picker');if(!select)return;const value=Number(input.value);if(Number.isInteger(value)&&value>0&&value<=Number(input.max)&&![...select.options].some(o=>Number(o.value)===value)){const option=document.createElement('option');option.value=String(value);option.textContent=value+' min (current)';select.append(option)}select.value=input.value}
function installSoakDurationPicker(input,max){
 const select=document.createElement('select');select.id=input.id+'Picker';select.required=true;select.setAttribute('aria-label','Duration in minutes');
 for(let minutes=5;minutes<=max;minutes+=5){const option=document.createElement('option');option.value=String(minutes);option.textContent=minutes+' min';select.append(option)}
 input.before(select);input.hidden=true;refreshSoakDurationPicker(input);
 const label=document.querySelector('label[for="'+input.id+'"]');if(label)label.htmlFor=select.id;
 select.addEventListener('change',()=>{input.value=select.value;input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}))});
 input.addEventListener('change',()=>refreshSoakDurationPicker(input));
 if(input.id==='minutes'){const mode=()=>{const aeration=$('bathers').value==='0';input.hidden=!aeration;select.hidden=aeration;if(label)label.htmlFor=aeration?input.id:select.id;refreshSoakDurationPicker(input)};$('bathers').addEventListener('change',mode);mode()}
}
function setupSoakAeration(){
  const oldLabel=label;label=function(e){if(aerationSessionStart(e))return 'Aeration started · air controls '+(e.aeration_session.air_on?'open':'closed');if(isExposure(e)&&e.exposure.kind==='jets')return 'Jets / aeration — '+Number(Number(e.exposure.duration_minutes).toFixed(2))+' min · air controls '+(e.exposure.air_on?'open':'closed')+(e.exposure.air_on?' · '+Number((aerationMetrics(e)?.seatMinutes??0).toFixed(1))+' seat-min':'');return oldLabel(e);};
  const form=$('soakForm'),bathers=$('bathers'),shower=$('showered'),jets=$('jetAirUse'),button=form.querySelector('button[type="submit"]');
  jets.querySelector('option[value="mixed"]').textContent='Mixed seats (half with air by default)';
  installSoakDurationPicker($('minutes'),120);
  const hint=document.createElement('p');hint.id='aerationHint';hint.className='help';hint.hidden=true;hint.textContent='Jets without bathers. Date/time is when aeration ended (defaults to now); the start is calculated from the duration. Saved as a jets-only exposure for pH trends, not a soak.';bathers.closest('.two').after(hint);
  const controls=document.createElement('div');controls.id='aerationControls';controls.innerHTML='<p id="aerationActive" role="status"></p><button type="button" id="startAeration">Start aeration now</button><button type="button" id="stopAeration" hidden>Finish aeration now</button><details id="aerationOptions" class="optional"><summary>Aeration options</summary><label for="aerationSeatOverride">Aerating seats (optional)</label><input id="aerationSeatOverride" type="number" min="0.5" max="12" step="0.5"><label id="airOnOverrideLabel" for="airOnOverride">Actual air-on minutes (optional)</label><input id="airOnOverride" type="number" min="0" max="720" step="1"><div id="intendedAerationField"><label for="intendedAeration">Intended minutes (optional)</label><input id="intendedAeration" type="number" min="1" max="720" step="1"></div></details>';
  hint.after(controls);
  let clockTimer=null;
  const active=()=>{
    const last=activeEvents().filter(e=>aerationSessionStart(e)||GuestModelContext.isDrain(e)||e.type==='water_change'&&e.full).sort(timelineOrder).at(-1);
    return aerationSessionStart(last)?last:null;
  };
  const listeners=new Set();
  const update=()=>{
    const session=active(),isAeration=bathers.value==='0',now=Date.now(),elapsed=session?Math.max(0,Math.floor((now-modelTime(session))/1000)):0;
    $('startAeration').hidden=!isAeration||!!session;$('stopAeration').hidden=!session;$('aerationOptions').hidden=!isAeration&&!['air_on','mixed'].includes(jets.value);$('intendedAerationField').hidden=!isAeration;
    $('airOnOverride').hidden=$('airOnOverrideLabel').hidden=jets.value!=='air_on';
    const noAir=!['air_on','mixed'].includes(jets.value);$('aerationSeatOverride').hidden=$('aerationSeatOverride').previousElementSibling.hidden=noAir;
    $('aerationActive').hidden=!session;
    const status=session?'Aeration active · '+Math.floor(elapsed/60)+':'+String(elapsed%60).padStart(2,'0')+(session.aeration_session.intended_minutes?' / '+session.aeration_session.intended_minutes+' min planned':''):'';
    if($('aerationActive').textContent!==status)$('aerationActive').textContent=status;
    for(const listener of listeners)listener(session,status);
    button.disabled=isAeration&&!!session;
    if(session&&!clockTimer)clockTimer=setTimeout(()=>{clockTimer=null;update();},1000);
    if(!session&&clockTimer){clearTimeout(clockTimer);clockTimer=null;}
  };
  const startSession=(settings,intended)=>{
    if(active())return false;
    const record=aerationStartRecord(Date.now(),{...settings,...(intended==null?{}:{intended_minutes:intended})});
    save([record],'Aeration started');update();return true;
  };
  const finishSession=(actualAir=null)=>{
    const start=active();if(!start)return false;
    const record=aerationFinishRecord(start,Date.now());
    if(!record){alert('Choose an end after the start. For a very old session, correct the start or enter the completed session manually.');return false;}
    if(record.exposure.air_on&&actualAir!=null){if(actualAir<0||actualAir>record.exposure.duration_minutes){alert('Actual air-on minutes cannot exceed elapsed time.');return false;}record.exposure.air_on_minutes=actualAir;}
    save([record],'Aeration saved');$('intendedAeration').value='';$('aerationSeatOverride').value='';$('airOnOverride').value='';update();return true;
  };
  sharedAerationControls={startSession,finishSession,observe(listener){listeners.add(listener);update();}};
  attachRefillAeration?.();
  const options=minutes=>{
    const cap=refillSettings().seats,seat=num($('aerationSeatOverride').value),airField=$(jets.value==='mixed'?'airMinutes':'airOnOverride'),air=num(airField.value),open=['air_on','mixed'].includes(jets.value);
    if(open&&seat!=null&&(!(seat>0&&seat<=cap)||!$('aerationSeatOverride').checkValidity()))throw Error('Choose an aerating seat count up to '+cap+'.');
    if(open&&minutes!=null&&air!=null&&(!(air>=0&&air<=minutes)||!airField.checkValidity()))throw Error('Air-on minutes cannot exceed the actual duration.');
    return {aeration_seat_capacity:cap,aerating_seats:open?(seat??(bathers.value==='0'?Math.min(cap,refillSettings().standalone_seats):Math.min(cap,Number(bathers.value)*(jets.value==='mixed'?.5:1)))):0,...(open&&minutes!=null&&air!=null?{air_on_minutes:air}:{})};
  };
  $('startAeration').onclick=()=>{
    if(bathers.value!=='0'||active())return;
    try{
      const intended=num($('intendedAeration').value);if(intended!=null&&!$('intendedAeration').checkValidity())throw Error('Choose intended minutes between 1 and 720.');
      startSession({...options(null),air_on:jets.value==='air_on'},intended);
    }catch(e){alert(e.message);}
  };
  $('stopAeration').onclick=()=>finishSession(bathers.value==='0'?num($('airOnOverride').value):null);
  const beforeRender=render;render=function(...args){beforeRender(...args);update();};
  window.addEventListener('storage',e=>{if(e.key===KEY)update();});

  let zero=false,previousShower=shower.checked,previousJets=jets.value;
  const mode=()=>{const next=bathers.value==='0';if(next&&!zero){previousShower=shower.checked;previousJets=jets.value;}shower.disabled=next;shower.closest('.inline').style.opacity=next?'.45':'';if(next)shower.checked=false;else if(zero){shower.checked=previousShower;jets.value=previousJets;}
    for(const option of jets.options)option.disabled=next&&!['air_on','water_only'].includes(option.value);
    if(next&&!['air_on','water_only'].includes(jets.value))jets.value='air_on';const time=form.querySelector('.time');time.previousElementSibling.textContent=next?'Aeration ended at':'Time';if(next&&!zero){const details=time.closest('details');if(details)details.open=true;}hint.hidden=!next;button.textContent=next?'Save completed aeration':'Save soak';zero=next;conditionUI();update();};
  bathers.addEventListener('change',mode);mode();
  jets.addEventListener('change',update);
  let soakOptions=null;const beforeSave=save;
  /* Capture seat defaults at save so later settings do not reinterpret new records. */
  const submit=form.onsubmit;form.onsubmit=function(e){
    const duration=num($('minutes').value);try{soakOptions=options(duration)}catch(err){e.preventDefault();alert(err.message);return;}
    if(bathers.value!=='0'){try{return submit.call(this,e);}finally{soakOptions=null;$('aerationSeatOverride').value='';$('airOnOverride').value='';$('airMinutes').value='';}}
    e.preventDefault();if(active())return;const ended=timestamp(this),end=entryTime(ended),start=end-duration*60000;
    if(!Number.isInteger(duration)||duration<1||duration>720||!['air_on','water_only'].includes(jets.value)||!Number.isFinite(start)||end>Date.now()+60000){alert('Enter a completed aeration session: end time, 1–720 minutes, and air controls open or closed.');return;}
    const ts=SpaTime.input(start);spaEntryChoices.set(ts,start);save([{...base('maintenance',ts),activity:'custom',custom_activity:'Standalone jets',temperature_f:Number($('temperature').value),exposure:{kind:'jets',duration_minutes:duration,ended_at:ended,sunlight:false,air_on:jets.value==='air_on',...soakOptions},notes:text($('soakNotes').value)}],'Aeration saved');soakOptions=null;$('soakNotes').value='';$('aerationSeatOverride').value='';$('airOnOverride').value='';fillNow();
  };
  save=function(events,message,autoSync=true){
    if(message==='Soak saved'&&soakOptions)for(const e of events){Object.assign(e,soakOptions);const m=aerationMetrics({...e,jet_air_use:jets.value});if(m&&['air_on','mixed'].includes(m.mode))e.air_on_minutes=m.airMinutes;}
    if(message==='Exposure saved')for(const e of events.filter(e=>isExposure(e)&&e.exposure.kind==='jets')){
      const settings=refillSettings();e.exposure.aeration_seat_capacity??=settings.seats;e.exposure.aerating_seats??=e.exposure.air_on?Math.min(settings.seats,settings.standalone_seats):0;
    }
    return beforeSave(events,message,autoSync);
  };
  // Existing exposure records keep the same wire format; expose their nested
  // duration/air fields to the normal reversible correction flow.
  $('history').addEventListener('click',e=>{if(!e.target.closest('[data-edit]'))return;if(aerationSessionStart(editingRecord)){$('edit-timestamp').step='1';return;}if(!isExposure(editingRecord)||editingRecord.exposure.kind!=='jets')return;$('edit-timestamp').step='1';$('editFields').insertAdjacentHTML('beforeend','<label for="editAerationMinutes">Aeration minutes</label><input id="editAerationMinutes" type="number" min="0.016" max="10080" step="any" required value="'+editingRecord.exposure.duration_minutes+'"><label class="inline"><input id="editAerationAir" type="checkbox"'+(editingRecord.exposure.air_on?' checked':'')+'>Air controls open</label><label for="editAerationSeatCount">Aerating seats (blank uses default)</label><input id="editAerationSeatCount" type="number" min="0.5" max="12" step="0.5" value="'+(editingRecord.exposure.aerating_seats||'')+'"><label for="editAerationAirMinutes">Actual air-on minutes (blank uses duration)</label><input id="editAerationAirMinutes" type="number" min="0" step="any" value="'+(editingRecord.exposure.air_on_minutes??'')+'">');});
  const correct=$('editRecordForm').onsubmit;$('editRecordForm').onsubmit=function(e){if(!isExposure(editingRecord)||editingRecord.exposure.kind!=='jets'||!$('editAerationMinutes'))return correct.call(this,e);const duration=num($('editAerationMinutes').value),ts=$('edit-timestamp').value,start=ts===editingRecord.timestamp||ts===correctionTimestampValue(editingRecord)?modelTime(editingRecord):entryTime(ts);if(!(duration>0)||duration>10080||!Number.isFinite(start)||start+duration*60000>Date.now()+60000){e.preventDefault();alert('Enter a completed aeration session and a valid duration.');return;}const original=editingRecord,open=$('editAerationAir').checked,seat=num($('editAerationSeatCount').value),air=num($('editAerationAirMinutes').value),capacity=original.exposure.aeration_seat_capacity??refillSettings().seats,finish=aerationClockFields(start+duration*60000);
    if(open&&(seat!=null&&(!(seat>0&&seat<=capacity)||!$('editAerationSeatCount').checkValidity())||air!=null&&!(air>=0&&air<=duration))){e.preventDefault();alert('Check the aerating seat count and actual air-on minutes.');return;}
    const exposure={...original.exposure,duration_minutes:duration,air_on:open,ended_at:finish.timestamp,ended_at_instant:finish.timestamp_instant};
    delete exposure.air_on_minutes;delete exposure.aerating_seats;
    if(open&&seat!=null)exposure.aerating_seats=seat;if(open&&air!=null)exposure.air_on_minutes=air;
    editingRecord={...original,exposure};try{return correct.call(this,e);}finally{editingRecord=original;}};
}
function appHasUnsavedWork(){
  if(!appWorkflowState)return false;
  const s=appWorkflowState;
  if(document.querySelector('#doses .dose-row')||document.getElementById('calculatedActualAmount'))return true;
  if(document.getElementById('recordEditor')?.open||document.getElementById('productEditor')?.hidden===false)return true;
  if(typeof serviceSettingsDirty!=='undefined'&&serviceSettingsDirty)return true;
  if(typeof productDefaultsDirty!=='undefined'&&productDefaultsDirty)return true;
  return s.forms.some(form=>s.signature(form)!==s.baselines.get(form)||s.dateDirty.has(form)&&s.dates(form)!==s.dateBaselines.get(form));
}
function setupAppWorkflow(){
  if(typeof window==='undefined'||!document.querySelector)return;
  setupSoakAeration();
  setupStripTesting();
  const prefKey='j365_app_choices_v1';let prefs;
  try{prefs=JSON.parse(localStorage.getItem(prefKey)||'{}');if(!prefs||typeof prefs!=='object'||Array.isArray(prefs))prefs={};}catch{prefs={};}
  const persist=()=>{try{localStorage.setItem(prefKey,JSON.stringify(prefs));}catch{ /* optional preferences must never stop entry */ }};
  const productKey=choice=>profileForChoice(choice)?choice:null;
  const preferredUnit=choice=>units.includes(prefs.units?.[choice])?prefs.units[choice]:null;
  const entryUnit=choice=>preferredUnit(choice)??(profileForChoice(choice)?.form==='solid'?'tsp':'fl oz');
  const rememberDose=(choice,unit)=>{if(!productKey(choice)||!units.includes(unit))return;prefs.product=choice;prefs.units={...prefs.units,[choice]:unit};persist();};
  const originalAdd=addDose;addDose=function(product,amount,unit,snapshot){
    product=product??(productKey(prefs.product)&&!profileForChoice(prefs.product).archived?prefs.product:defaultProductChoice('bleach'));
    unit=unit??entryUnit(product);originalAdd(product,amount??'',unit,snapshot);
    const row=$('doses').lastElementChild;
    row.addEventListener('change',e=>{
      if(e.target.matches('.product')){
        if(row.querySelector('.amount').value)return;
        row.querySelector('.unit').value=entryUnit(e.target.value);
      }
      rememberDose(row.querySelector('.product').value,row.querySelector('.unit').value);
    });
    rememberDose(product,unit);
  };
  const originalConfirm=confirmCalculatedDose;confirmCalculatedDose=function(product,amount,unit,source){
    if(!originalConfirm(product,amount,unit,source))return;const u=preferredUnit(product);
    // Convert only the untouched, newly opened suggestion. Subsequent user unit
    // changes retain the entered number, matching the established unit contract.
    if(u&&$('calculatedActualUnit')&&[...$('calculatedActualUnit').options].some(o=>o.value===u)){
      const converted=convertActualDose(product,amount,unit,u);
      if(Number.isFinite(converted)&&converted>0){$('calculatedActualAmount').value=Number(converted.toFixed(4));$('calculatedActualUnit').value=u;}
    }
  };
  const safeActivity=a=>!['water_change_full','spa_drained','spa_online','spa_offline','shell_clean','plumbing_purge'].includes(a)&&[...$('maintenanceActivity').options].some(o=>o.value===a&&!o.disabled);
  if(safeActivity(prefs.service)){$('maintenanceActivity').value=prefs.service;maintenanceUI();}
  const originalOpen=openExpandedChart;openExpandedChart=function(key,outlook=null){originalOpen(key,outlook);if(outlook||archiveView(activeEvents()))return;const preset=prefs.chartPresets?.[key],view=prefs.chartViews?.[key];if(['24h','7d','14d','Fill'].includes(preset))document.querySelector('[data-chart-preset="'+preset+'"]')?.click();else if(view&&Number.isFinite(view.start)&&Number.isFinite(view.end)&&view.end>view.start&&view.end-view.start<=366*86400000){$('chartStart').value=chartInputTime(view.start);$('chartEnd').value=chartInputTime(view.end);updateExpandedChart();}};
  document.querySelector('.chart-quick-controls').addEventListener('click',e=>{const preset=e.target.closest('[data-chart-preset]');if(!archiveView(activeEvents())&&!outlookView&&preset&&expandedChartKey){prefs.chartPresets={...prefs.chartPresets,[expandedChartKey]:preset.dataset.chartPreset};persist();}});
  const rememberView=()=>{if(archiveView(activeEvents())||outlookView||$('chartRangeError').textContent||!expandedChartKey)return;const start=parseSpaTime($('chartStart').value),end=parseSpaTime($('chartEnd').value);if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return;prefs.chartViews={...prefs.chartViews,[expandedChartKey]:{start,end}};if(prefs.chartPresets)delete prefs.chartPresets[expandedChartKey];persist();};
  for(const id of ['applyChartRange','chartEarlier','chartLater','chartZoomIn','chartZoomOut'])$(id).addEventListener('click',rememberView);
  const fingers=new Set();let pinched=false;$('expandedChart').addEventListener('pointerdown',e=>{if(!e.target.closest('svg'))return;fingers.add(e.pointerId);if(fingers.size>1)pinched=true;});for(const type of ['pointerup','pointercancel'])$('expandedChart').addEventListener(type,e=>{fingers.delete(e.pointerId);if(!fingers.size&&pinched){rememberView();pinched=false;}});
  // One visible entry summary, one actual submit path. Nothing stages or saves
  // on navigation, calculator display, inspection or preference changes.
  const summary=document.createElement('details');summary.id='entryReview';summary.className='entry-review';summary.innerHTML='<summary>Review entry</summary><div id="entryReviewBody"></div>';$('doses').after(summary);
  const forms=['chemistryForm','soakForm','maintenanceForm'].map($),baselines=new Map(),dateDirty=new Set(),dateBaselines=new Map();
  const dates=form=>JSON.stringify([...form.querySelectorAll('.date,.time')].map(e=>e.value));
  const signature=form=>JSON.stringify([...form.querySelectorAll('input,select,textarea')].filter(e=>!e.matches('.date,.time')&&!['targetFc','targetPh','bakingMode','bakingTargetTa','bakingTargetPh','bakingMaxTa'].includes(e.id)).map(e=>[e.id||e.className,e.type==='checkbox'?e.checked:e.value]));
  const resetBaseline=form=>{baselines.set(form,signature(form));dateBaselines.set(form,dates(form));dateDirty.delete(form);};
  forms.forEach(resetBaseline);appWorkflowState={forms,baselines,dateDirty,dateBaselines,dates,signature};
  const review=()=>{
    const m=calculatorMeasurements(),measurements=Object.keys(m).filter(k=>['fc_ppm','cc_ppm','ph','ph_bounds','ta_ppm','ch_ppm','cya_ppm'].includes(k));
    const pending=$('calculatedActualAmount'),rows=[...$('doses').querySelectorAll('.dose-row')],parts=measurements.map(k=>(k==='ph_bounds'?'pH 8+':({fc_ppm:'FC',cc_ppm:'CC',ta_ppm:'TA',ch_ppm:'CH',cya_ppm:'CYA',ph:'pH'}[k]+' '+m[k])));
    if(pending)parts.push(($('actualDoseAdded')?.checked?'Actual dose ready to save: ':'Dose awaiting confirmation: ')+(pending.value||'Amount needed')+' '+$('calculatedActualUnit').value);
    for(const row of rows)parts.push((row.querySelector('.amount').value||'Amount needed')+' '+row.querySelector('.unit').value+' '+row.querySelector('.product').selectedOptions[0]?.textContent+' · '+row.querySelector('.doseTime').value);
    const doseCount=rows.length+Number(!!pending);
    summary.hidden=!parts.length;summary.querySelector('summary').textContent='Review entry · '+measurements.length+' reading'+(measurements.length===1?'':'s')+' / '+doseCount+' addition'+(doseCount===1?'':'s');
    $('entryReviewBody').innerHTML='<p class="help">Review your readings and actual additions. Nothing records until you press Save.</p>'+parts.map(s=>'<p>'+esc(s)+'</p>').join('');
    const status=$('draftStatus');if(status)status.textContent=parts.length?[measurements.length?measurements.length+' reading'+(measurements.length===1?'':'s'):'',doseCount?doseCount+' dose'+(doseCount===1?'':'s'):'',pending&&!$('actualDoseAdded')?.checked?'dose awaiting confirmation':'','not saved'].filter(Boolean).join(' · '):'';
  };
  $('chemistryForm').addEventListener('input',review);$('chemistryForm').addEventListener('change',review);new MutationObserver(review).observe($('doses'),{childList:true,subtree:true});new MutationObserver(review).observe($('recommendations'),{childList:true,subtree:true});review();
  for(const form of forms)for(const type of ['input','change'])form.addEventListener(type,e=>{if(e.target.matches('.date,.time'))dateDirty.add(form);});
  // Commit acknowledgement and Undo wrap the existing final save pipeline once.
  // Full refills are intentionally excluded: they change fill/config ownership.
  const originalSave=save,savedGeneration=new Map();let undoBatch=null,undoTimer=null;
  const notice=document.createElement('div');notice.id='appSaveNotice';notice.setAttribute('role','status');notice.hidden=true;notice.innerHTML='<span></span> <button type="button" class="secondary" id="undoLastSave">Undo</button>';document.body.append(notice);
  const clearUndo=()=>{undoBatch=null;notice.hidden=true;clearTimeout(undoTimer);};
  save=function(events,message,autoSync=true){
    const before=new Set(read().map(e=>e.id)),form=message==='Chemistry saved'?$('chemistryForm'):['Soak saved','Aeration saved','Aeration started'].includes(message)?$('soakForm'):['Maintenance saved','Exposure saved','New fill cycle saved'].includes(message)?$('maintenanceForm'):null;
    const activity=$('maintenanceActivity').value;
    const result=originalSave(events,message,autoSync),saved=read(),fresh=events.filter(e=>!before.has(e.id)&&saved.some(r=>r.id===e.id));
    if(form&&fresh.length){
      if(form.id==='chemistryForm'){
        const test=fresh.find(e=>e.type==='chemistry');
        form.dispatchEvent(new CustomEvent('test-saved',{detail:test?.id??null}));
      }
      const soak=fresh.find(e=>e.type==='soak');
      if(soak)form.dispatchEvent(new CustomEvent('soak-saved',{detail:soak.id}));
      savedGeneration.set(form,(savedGeneration.get(form)||0)+1);
      if(form.id==='maintenanceForm'&&safeActivity(activity)){prefs.service=activity;persist();}
      queueMicrotask(()=>{resetBaseline(form);review();});
      clearUndo();
      if(!fresh.some(e=>e.type==='water_change'&&e.full||e.aeration_session_id)){
        undoBatch={ids:fresh.map(e=>e.id),until:Date.now()+15000};
        const tests=fresh.filter(e=>e.type==='chemistry').length,added=fresh.filter(e=>e.type==='chemical_addition'),doses=added.length;
        const detail=doses===1?' · '+doseShortcutLabel(added[0].amount,added[0].unit)+' '+added[0].product:'';
        notice.querySelector('span').textContent=form.id==='chemistryForm'&&(tests||doses)?'Saved '+[tests?tests+' test'+(tests===1?'':'s'):'',doses?doses+' dose'+(doses===1?'':'s'):''].filter(Boolean).join(' + ')+detail+' · on this device':'Saved on this device · '+fresh.length+' entr'+(fresh.length===1?'y':'ies');
        notice.hidden=false;$('toast').textContent='';undoTimer=setTimeout(clearUndo,15000);
      }
    }
    return result;
  };
  $('undoLastSave').onclick=()=>{
    const batch=undoBatch;clearUndo();if(!batch||Date.now()>batch.until)return;
    const current=activeEvents(),targets=current.filter(e=>batch.ids.includes(e.id));
    if(targets.length!==batch.ids.length){$('toast').textContent='Entry changed since saving. Review it in History.';return;}
    const markers=targets.map(record=>({...removalMarker(record),supersedes_event_id:record.id,record_removal:true,removed_record:record,notes:'Undid recent entry: '+label(record),correction_reason:'Undo recent save'}));
    originalSave(markers,'Save undone');
  };
  // Stop repeated taps during async service saves; original validations and
  // confirmation callbacks still decide whether a save is allowed.
  for(const form of forms){const submit=form.onsubmit;let submitting=false;form.onsubmit=function(e){e.preventDefault();if(form.id==='chemistryForm'&&$('calculatedActualAmount')){review();alert('A dose is awaiting confirmation. Check “I added this dose” after adding it, or remove the dose to save only your test. Nothing has been saved or cleared.');focusPendingCalculatedDose();return;}if(submitting)return;submitting=true;const button=form.querySelector('button[type="submit"]'),generation=savedGeneration.get(form)||0;if(button)button.disabled=true;const done=()=>{submitting=false;if(button)button.disabled=false;if((savedGeneration.get(form)||0)>generation){resetBaseline(form);review();}};try{const result=submit.call(this,e);if(result?.then)return result.finally(done);done();return result;}catch(error){done();throw error;}};}
  // Restore a convenient service activity after the original form.reset().
  $('maintenanceForm').addEventListener('reset',()=>queueMicrotask(()=>{if(safeActivity(prefs.service)){$('maintenanceActivity').value=prefs.service;maintenanceUI();}resetBaseline($('maintenanceForm'));}));
  // Account detail belongs in Service; routine state stays as one compact badge.
  const settings=$('appConnectionSettings'),status=document.querySelector('.status');
  if(settings&&status){
    const detail=document.createElement('p');detail.append($('identity'));settings.append(detail);
    const link=document.createElement('a');link.id='appSyncLink';link.className='app-sync-button';link.append($('syncState'));status.append(link);
    const signInLabel=document.createElement('span');signInLabel.id='appSignInLabel';link.append(signInLabel);
    const signInTarget=()=>guestPage()||session?null:location.hostname.endsWith('workers.dev')?'/auth/start':location.hostname==='jglisson8.github.io'?'https://j365-spa-sync.jglisson8.workers.dev/':null;
    const isSignIn=()=>!!signInTarget();
    const refreshLink=()=>{const target=signInTarget(),signIn=!!target;link.href=target||'#appConnectionSettings';signInLabel.hidden=!signIn;signInLabel.textContent=target==='/auth/start'?'Sign in with GitHub':'Open secure app';link.classList.toggle('is-sign-in',signIn);link.setAttribute('aria-label',signIn?$('syncState').textContent.trim()+' — '+(target==='/auth/start'?'sign in with GitHub':'open secure app to sign in'):'Open app and connection settings');link.title=signIn?(target==='/auth/start'?'Sign in with GitHub':'Open the secure app in a new tab. Records saved only on this address stay here.'):'App & connection';if(target&&target!=='/auth/start'){link.target='_blank';link.rel='noopener noreferrer';}else{link.removeAttribute('target');link.removeAttribute('rel');}};
    const guardSignIn=e=>{if(appHasUnsavedWork()){e.preventDefault();alert('Save or finish your unsaved work before signing in. Your entry has not been cleared.');}};
    link.onclick=e=>{if(isSignIn()){guardSignIn(e);return;}e.preventDefault();setTab(guestPage()?'maintenance':'settings');settings.open=true;settings.scrollIntoView?.({behavior:'smooth',block:'center'});};
    $('identity').addEventListener('click',e=>{if(e.target.closest('a[href="/auth/start"]'))guardSignIn(e);});
    new MutationObserver(refreshLink).observe($('syncState'),{childList:true,characterData:true,subtree:true});refreshLink();
    // Retire the independent startup escape hatch only once its replacement exists.
    if($('startupSignIn'))$('startupSignIn').hidden=true;
    const signInStyle=document.createElement('style');signInStyle.textContent='.app-sync-button{display:inline-flex;align-items:center;min-height:44px;text-decoration:none;gap:10px}.app-sync-button.is-sign-in #appSignInLabel{font-size:13px;color:#9fe5da;text-decoration:underline;text-underline-offset:3px}.app-sync-button:focus-visible{outline:2px solid #79d6c2;outline-offset:3px;border-radius:5px}';document.head.append(signInStyle);
  }
  const style=document.createElement('style');style.textContent='.entry-review{margin:10px 0;font-size:12px}.entry-review p{margin:6px 0}#appSaveNotice{position:fixed;bottom:calc(var(--app-nav-height,76px) + 86px);left:50%;transform:translateX(-50%);z-index:40;max-width:calc(100% - 24px);width:max-content;padding:8px 12px;background:#142d32;border:1px solid #4c786e;border-radius:12px;color:#adf0de;font-size:13px;box-shadow:0 5px 25px #0005}#appSaveNotice button{margin-left:8px;min-height:40px}.app-ui .status{background:transparent;border:0;justify-content:flex-end;padding:0;margin:0 0 6px}.app-sync-button{background:transparent;border:0;font-size:11px;padding:6px;color:#aac4ce}.chart-readout[data-pinned="true"]{border-color:#79d6c2}';document.head.append(style);
  return {resetBaseline,review};
}
