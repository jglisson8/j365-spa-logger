// Owner entry presentation only. Existing calculators, frozen product snapshots,
// actual-dose validation, one-save pipeline and Undo remain authoritative.
function validCalculatedDoseTime(addedAt,ts,source){
  const instant=entryTime(addedAt);
  if(!addedAt||!Number.isFinite(instant)||instant<(source?modelTime(source):entryTime(ts))){
    alert('The addition time must be at or after the test time.');return false;
  }
  if(instant>Date.now()){alert('Only log completed additions, not a future dose.');return false;}
  if(fillAt(addedAt)!==(source?effectiveModelFill(source,activeEvents()):fillAt(ts))){
    alert('This test belongs to a different fill. Enter a current-fill test first.');return false;
  }
  return true;
}
function setupTestDoseUi(){
  if(typeof document==='undefined'||!document.querySelector)return;
  const form=$('chemistryForm'),section=$('recommendations')?.closest('details');
  if(!form||!section||$('quickLogDose'))return;
  section.id='doseEntrySection';
  const setText=(node,text)=>{if(node&&node.textContent!==text)node.textContent=text;};
  setText(section.querySelector('summary'),'Doses & calculators');
  setText(section.querySelector('.help'),'Calculate from your test, or enter a dose directly. Only record chemicals you actually added.');
  // Actual entries come first. Dose-only logging should not scroll through
  // targets, acid-demand instructions and an empty calculator to reach Amount.
  const calc=form.querySelector('.calcbox'),calculatorDetails=document.createElement('details');
  calculatorDetails.id='entryCalculators';calculatorDetails.innerHTML='<summary>Calculate from a test</summary>';
  const baking=$('bakingMode')?.closest('details');
  calc.before(calculatorDetails);calculatorDetails.append(calc);if(baking)calculatorDetails.append(baking);
  section.append(calculatorDetails);
  setText($('doses').previousElementSibling,'Actual additions');
  const shortcuts=document.createElement('div');shortcuts.className='entry-shortcuts';shortcuts.innerHTML='<button type="button" class="secondary" id="quickLogDose">+ Log a dose</button><span class="help">No test required</span>';
  form.prepend(shortcuts);
  const reveal=field=>{for(let parent=field?.parentElement;parent;parent=parent.parentElement)if(parent.tagName==='DETAILS')parent.open=true;field?.scrollIntoView?.({behavior:'smooth',block:'center'});field?.focus({preventScroll:true});};
  $('quickLogDose').onclick=()=>{
    // Repeated shortcut taps must not accumulate blank, required dose rows.
    let row=[...$('doses').children].find(row=>row.classList.contains('dose-row')&&!row.querySelector('.amount').value);
    if(!row){addDose();row=$('doses').lastElementChild;}
    // Returning users can pick their usual quantity without opening a keypad.
    reveal(row.querySelector('[data-usual],[data-dose-shortcut]')||row.querySelector('[data-dose-role][aria-pressed=true]')||row.querySelector('.amount'));
  };
  const decorateRow=row=>{
    if(!row||row.dataset.entryCard)return;
    row.dataset.entryCard='true';row.classList.add('actual-dose-card');
    const amount=row.querySelector('.amount'),amountLabel=amount?.previousElementSibling;
    setText(amountLabel,'Amount actually added');
    row.querySelector('.remove').addEventListener('click',()=>refresh());
  };
  const decoratePending=()=>{
    const panel=$('calculatedActualAmount')?.closest('#calculatedDoseConfirm');
    if(!panel||$('actualDoseAdded'))return;
    panel.classList.add('actual-dose-card');
    setText(panel.querySelector('strong'),panel.querySelector('strong').textContent.replace('Confirm dose ·','Dose to record ·'));
    const help=panel.querySelector('.help');setText(help,'Record only what you added. Changing units keeps your number unchanged.');
    const check=document.createElement('label');check.className='actual-dose-check';check.innerHTML='<input id="actualDoseAdded" type="checkbox"> <span>I added this dose</span>';
    panel.insertBefore(check,$('confirmActualDose'));
    // Keep the established staging action for multiple calculated additions,
    // but the ordinary path is checkbox + the one final Save, not two saves.
    setText($('confirmActualDose'),'Keep dose & calculate another');
    setText($('cancelActualDose'),'Remove dose');
    const cancel=$('cancelActualDose').onclick;$('cancelActualDose').onclick=()=>{cancel();refresh();};
    const confirmDose=$('confirmActualDose').onclick;$('confirmActualDose').onclick=()=>{confirmDose();refresh();};
    const confirm=$('actualDoseAdded'),stage=$('confirmActualDose');
    stage.hidden=true;
    confirm.addEventListener('change',()=>{stage.hidden=!confirm.checked;refresh();});
    // Confirm the final amount, not a previous selection.
    for(const name of ['input','change'])panel.addEventListener(name,e=>{
      if(e.target.matches('#calculatedActualAmount,#calculatedActualUnit')&&confirm.checked){
        confirm.checked=false;stage.hidden=true;refresh();
      }
    });
    reveal(check.querySelector('input'));
  };
  const refresh=()=>{
    decoratePending();for(const row of $('doses').children)decorateRow(row);
    const m=calculatorMeasurements(),hasTest=Object.keys(m).length>0,count=$('doses').querySelectorAll('.dose-row').length+Number(!!$('calculatedActualAmount'));
    setText(form.querySelector('button[type="submit"]'),hasTest?(count?'Save test + '+(count===1?'dose':'doses'):'Save test'):count?(count===1?'Save dose':'Save doses'):'Save entry');
    if(!$('waterEntryHeader'))setText($('addDose'),count?'+ Another dose':'+ Enter actual dose');
    setText($('entryReviewBody')?.querySelector('.help'),'Review your readings and actual additions. Nothing records until you press Save.');
  };
  const originalAdd=addDose;addDose=function(...args){const result=originalAdd(...args);refresh();return result;};
  const originalConfirm=confirmCalculatedDose;confirmCalculatedDose=function(...args){const result=originalConfirm(...args);refresh();return result;};
  function showGoals(){
    for(const id of ['useBleach','useAcid']){
      const button=$(id);if(!button)continue;
      const card=button.closest('.rec'),acid=id==='useAcid',drops=Number($('acidDrops').value);
      const goal=document.createElement('div');goal.className='dose-goal';
      const ph=$('ph').value==='8plus'?'≥8':$('ph').value;
      goal.textContent=acid?'pH '+ph+' → '+$('targetPh').value+' · '+drops+(drops===1?' drop':' drops'):
        'FC '+$('fc').value+' → '+$('targetFc').value+' ppm';
      card.prepend(goal);
      const info=document.createElement('details');info.className='dose-explanation';
      info.innerHTML='<summary>Calculation details</summary>';
      const explanation=card.querySelectorAll(':scope > span')[1];
      if(explanation)info.append(explanation);
      if(acid&&(drops>3||!densityGml(productForRole('acid')?.density))){
        const warning=document.createElement('p');warning.className='dose-caution';
        warning.textContent=(!densityGml(productForRole('acid')?.density)?'Weigh this product. ':'')+(drops>3?'Add half, circulate and retest before adding more.':'');
        button.before(warning);
      }
      card.append(info);
    }
    if($('useAcid')&&$('useBleach')){
      const warning=document.createElement('p');warning.className='dose-caution';
      warning.textContent='Add chemicals separately. Never mix acid and chlorine.';
      $('recommendations').prepend(warning);
    }
  }
  const originalCalculate=calculate;calculate=function(...args){const result=originalCalculate(...args);showGoals();refresh();return result;};
  // Capture the existing submit guard, not the underlying core handler. All
  // timestamp/fill checks and atomic-save safeguards still run unchanged.
  const originalSubmit=form.onsubmit;
  form.onsubmit=function(e){
    e.preventDefault();
    // A staged calculator dose can be backdated after initial confirmation.
    for(const row of $('doses').querySelectorAll('[data-calculation]')){
      const source=row.dataset.sourceTest&&activeEvents().find(x=>x.id===row.dataset.sourceTest);
      const addedAt=row.querySelector('.doseDate').value+'T'+row.querySelector('.doseTime').value;
      if(!validCalculatedDoseTime(addedAt,JSON.parse(row.dataset.calculation).measurement_timestamp,source))return;
    }
    if($('calculatedActualAmount')&&$('actualDoseAdded')?.checked){
      $('confirmActualDose').click();
      if($('calculatedActualAmount'))return; // Validation failed; retain draft.
    }
    const result=originalSubmit.call(this,e);refresh();return result;
  };
  for(const name of ['input','change'])form.addEventListener(name,e=>{
    // Show relevant suggestions without requiring the user to discover a
    // closed calculator. Opening a section never stages or records a dose.
    if(['fc','ph','acidDrops','ta'].includes(e.target.id)&&e.target.value!=='')section.open=true;
    refresh();
  });
  new MutationObserver(refresh).observe($('doses'),{childList:true});
  new MutationObserver(refresh).observe($('recommendations'),{childList:true});
  const style=document.createElement('style');style.textContent='.entry-shortcuts{display:flex;align-items:center;gap:12px;margin:0 0 14px}.entry-shortcuts button{width:auto;margin:0;min-height:44px}.entry-shortcuts .help{margin:0}.actual-dose-card{border:1px solid #42666e;border-radius:12px;padding:14px;margin:12px 0;background:#142d37}.actual-dose-check{display:flex;align-items:center;gap:10px;min-height:48px;font-weight:650}.actual-dose-check input{width:22px;height:22px;margin:0;flex:none}.actual-dose-card>button{width:auto;min-height:44px;margin-right:8px}.actual-dose-card>strong{display:block;margin-bottom:8px}';document.head.append(style);
  refresh();
  // Newly installed optional controls are clean, not an unsaved user draft.
  appWorkflowState?.baselines.set(form,appWorkflowState.signature(form));
}
