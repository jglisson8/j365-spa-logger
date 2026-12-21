// Presentation and draft entry only. No chemistry, model or history mutation.
function decorateRightNow(panel,context){
  if(!panel?.querySelectorAll||typeof document.querySelector!=='function')return;
  const container=panel.querySelector('.current-estimates');if(!container)return;
  const keys=['fc_ppm','ph','ta_ppm'],values=[...container.querySelectorAll('.estimate-value')],events=activeEvents();
  const tiles=values.map(value=>{
    // Parameter identity is data, never an index inferred from display text.
    // Keep unrecognized annotations visible rather than crashing or relabelling.
    const key=value.dataset.estimateParameter??keys.find(k=>value.textContent.startsWith({fc_ppm:'FC:',ph:'pH:',ta_ppm:'TA:'}[k])),fact=context.facts[key];
    if(!fact)return value;
    const sample=events.find(e=>e.id===fact.id),at=sample?modelTime(sample):null;
    const minutes=Number.isFinite(at)?Math.max(0,Math.floor((context.now-at)/60000)):null;
    const age=minutes==null?'No current-fill test':minutes<1?'Tested just now':minutes<60?'Tested '+minutes+' min ago':minutes<1440?'Tested '+Math.floor(minutes/60)+' h ago':'Tested '+Math.floor(minutes/1440)+' d ago';
    const tile=document.createElement('button');tile.type='button';tile.className='right-now-tile';tile.dataset.currentParameter=key;
    tile.setAttribute('aria-label',value.textContent+'. '+age+'. Open trend');
    const detail=document.createElement('small');detail.className='sample-age';detail.textContent=(sample?.measurement_sources?.[key]==='test_strip'||sample?.measurement_method==='test_strip'?'Strip · ':'')+age;
    if(Number.isFinite(at)){detail.title=new Intl.DateTimeFormat('en-US',{timeZone:'America/Denver',dateStyle:'medium',timeStyle:'short'}).format(at)+' Mountain time';detail.dataset.sampleId=sample.id;}
    tile.append(value,detail);tile.onclick=()=>openExpandedChart(key);return tile;
  });
  container.replaceChildren(...tiles);
}
function doseShortcutLabel(amount,unit){
  const fractions=[[.25,'¼'],[1/3,'⅓'],[.5,'½'],[2/3,'⅔'],[.75,'¾']];
  const fraction=fractions.find(([n])=>n===amount);
  return (fraction?fraction[1]:String(amount))+' '+unit;
}
function recentDoseAmounts(events,profile,now=Date.now()){
  if(!profile||profile.archived)return [];
  const stable=value=>Array.isArray(value)?value.map(stable):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(k=>[k,stable(value[k])])):value;
  const signature=p=>JSON.stringify(stable([p.id,p.revision,p.family,p.form,p.concentration??null,p.density??null]));
  const matches=e=>{
    if(e.product_profile)return signature(e.product_profile)===signature(profile);
    // Only established legacy names can use the known built-in reference.
    // Do not borrow an unversioned custom product's old concentration/density.
    return profile.legacy_reference&&e.product===profile.legacy_name&&!e.product_id
      &&(e.strength_percent==null||e.strength_percent===profile.concentration?.value)
      &&(e.purity_percent==null||e.purity_percent===profile.concentration?.value);
  };
  const replaced=new Set(events.map(e=>e.supersedes_event_id).filter(Boolean)),groups=new Map();
  const recent=events.filter(e=>e.type==='chemical_addition'&&!e.record_removal&&!replaced.has(e.id)&&!e.historical&&Number.isFinite(e.amount)&&e.amount>0&&e.amount<=100000&&units.includes(e.unit)&&modelTime(e)!=null&&modelTime(e)<=now&&matches(e)).sort((a,b)=>timelineOrder(b,a)).slice(0,100);
  for(const e of recent){
    const label=doseShortcutLabel(e.amount,e.unit),prior=groups.get(label);
    if(prior)prior.count++;else groups.set(label,{amount:e.amount,unit:e.unit,label,count:1,at:modelTime(e)});
  }
  return [...groups.values()].sort((a,b)=>b.count-a.count||b.at-a.at).slice(0,3);
}
// Preview the isolated theoretical change, not a post-mixing measurement or
// a dose recommendation. Use the same frozen profile and fill as the log.
function draftDoseEffect(row,events){
  const amount=Number(row.querySelector('.amount').value);
  if(!(amount>0&&amount<=100000))return '';
  let profile;
  try{profile=JSON.parse(row.dataset.productProfile||'null');}catch{return '';}
  if(!profile)return '';
  const date=row.querySelector('.doseDate').value;
  const timestamp=date+'T'+row.querySelector('.doseTime').value;
  if(!Number.isFinite(SpaTime.parse(timestamp)))return '';
  const dose={type:'chemical_addition',timestamp,amount,unit:row.querySelector('.unit').value,
    ...productIdentity(row.querySelector('.product').value,profile)};
  const change=(key,n)=>key+' ≈'+(n<0?'−':'+')+(Math.abs(n)<.05?'<0.05':Math.abs(n).toFixed(1))+' ppm';
  if(profile.family==='hypochlorite'){
    const fc=bleachDosePpm(dose,events)?.ppm;
    if(Number.isFinite(fc))return change('FC',fc)+' · theoretical increase';
  }
  if(['bisulfate','bicarbonate'].includes(profile.family)){
    const ta=theoreticalTaChange(dose,events);
    if(Number.isFinite(ta))return change('TA',ta)+(profile.family==='bisulfate'?' · pH ↓':'');
  }
  return '';
}
// Preview one proposed addition at its own timestamp, never as a saved
// measurement. A product yield alone is not evidence of a residual.
function bleachDraftForecast(events,sample,dose){
  const start=modelTime(sample),at=modelTime(dose);
  if(!Number.isFinite(start)||!Number.isFinite(at)||at<start||at>Date.now()||
     !(dose.amount>0&&dose.amount<=100000)||dose.product_profile?.family!=='hypochlorite')return '';
  const fill=fillAtTime(events,dose.timestamp);
  if(fill!==fillAtTime(events,sample.timestamp))return '';
  const addition={...dose,type:'chemical_addition',fill_cycle_id:fill,id:'preview-bleach-dose'};
  const delta=bleachDosePpm(addition,events)?.ppm;
  if(!Number.isFinite(delta))return '';
  const yieldOnly='Theoretical FC +'+delta.toFixed(1)+' ppm · not a residual';
  if(!fill||!Number.isFinite(sample.fc_ppm)||sample.fc_ppm<0||sample.fc_ppm>100||
     at-start>3600000||sample.historical||isStripParameter(sample,'fc_ppm')||
     events.some(e=>fcDisturbance(e,start,at)||e.type==='chemistry'&&e.id!==sample.id&&
       Number.isFinite(e.fc_ppm)&&modelTime(e)>=start&&modelTime(e)<=at))return yieldOnly;
  const rows=events.filter(e=>modelTime(e)==null||modelTime(e)<=at);
  if(!sample.id)rows.push({...sample,type:'chemistry',fill_cycle_id:fill,id:'preview-bleach-test'});
  rows.push(addition);
  const p=fcProjection(rows.sort(timelineOrder),at);
  const point=p?.points?.at(-1);
  if(!Number.isFinite(p?.current)||p.blocked||p.interruption||p.recovery||p.loadWatch||
     p.tablet_context||p.demandBalance||p.forecast_kind==='conditional'||point?.event_id!==addition.id||
     p.points[0].event_id!==(sample.id||'preview-bleach-test'))return yieldOnly;
  const label=point.kind==='calibrated_dose_estimate'?'Calibrated':'Theoretical';
  return label+' FC ≈'+p.current.toFixed(1)+' ppm after dose · not measured';
}
// Replay only the proposed test and addition, using the same frozen Taylor
// context and balance projections as Save and Trends. No IDs are persisted.
function balanceDraftForecast(events,sample,dose,goal={}){
  const baking=dose.product_profile?.family==='bicarbonate';
  const at=modelTime(dose),start=sample&&modelTime(sample);
  if(!Number.isFinite(at)||at>Date.now()||!(dose.amount>0&&dose.amount<=100000)||
     (!baking&&dose.product_profile?.family!=='bisulfate'))return '';
  const fill=fillAtTime(events,dose.timestamp);
  if(sample&&(!Number.isFinite(start)||at<start||fillAtTime(events,sample.timestamp)!==fill))return '';
  const addition={...dose,id:'preview-balance-dose',type:'chemical_addition',fill_cycle_id:fill};
  const change=theoreticalTaChange(addition,events);
  if(!Number.isFinite(change))return 'Check product strength and unit conversion.';
  const fallback='Theoretical TA '+(baking?'+':'−')+Math.abs(change).toFixed(1)+' ppm';
  if(!fill)return 'pH needs a fill baseline · '+fallback;
  const history=acidEventSubset(events,e=>modelTime(e)==null||modelTime(e)<=at);
  const draft=[addition];
  if(sample){
    const matching=history.find(e=>e.type==='chemistry'&&modelTime(e)===start&&
      Object.entries(sample).every(([k,v])=>JSON.stringify(e[k])===JSON.stringify(v)));
    if(history.some(e=>e!==matching&&e.type==='chemistry'&&modelTime(e)>=start&&(e.ph!=null||e.ph_bounds||e.ta_ppm!=null)))
      return 'Check overlapping tests · '+fallback;
    if(!matching)draft.unshift({...sample,type:'chemistry',id:'preview-balance-test',fill_cycle_id:fill});
  }
  if(!baking)freezeAcidDoseContexts(draft,history);
  const rows=[...history,...draft].sort(timelineOrder);
  const ph=balanceProjection(rows,'ph',at),ta=balanceProjection(rows,'ta_ppm',at);
  const after=p=>!p.blocked&&!p.interruption&&p.points?.some(x=>x.event_id===addition.id)&&Number.isFinite(p.current);
  const before=sample?.ph_bounds?'8+':sample?.ph?.toFixed(1);
  const conditional=sample?.ph_bounds||ph.workingBound||ph.partialAcid?.scenario||ph.tablet_context;
  const bound=ph.conditionalBound;
  const result=after(ph)?'≈'+ph.current.toFixed(2)+(conditional?' (conditional)':''):
    bound?.event_id===addition.id&&Number.isFinite(bound.value)?'≥≈'+bound.value.toFixed(2)+' (conditional)':
    ph.pendingAcid!=null?'partial dose · retest':ph.blocked?'outside model · retest':'needs a test';
  const alkalinity=after(ta)?'TA '+(sample?.ta_ppm!=null?sample.ta_ppm+' → ':'')+'≈'+Math.round(ta.current)+' ppm':fallback;
  if(baking){
    const unavailable=sample?.ph_bounds||ph.workingBound||ph.assumptions?.includes('Baking-soda pH effect awaiting calibration');
    const acidity=unavailable?'pH effect uncertain · retest':'pH '+(before?before+' → ':'')+result;
    const target=Number.isFinite(goal.target)?(goal.mode==='ph'?'Target pH '+goal.target.toFixed(1):'Target TA '+goal.target+' ppm'):'';
    const ceiling=after(ta)&&Number.isFinite(goal.ceiling)&&ta.current>goal.ceiling?
      'Warning: above TA ceiling ('+goal.ceiling+' ppm)':'';
    return [alkalinity,acidity,target,ceiling].filter(Boolean).join(' · ');
  }
  const target=sample?.acid_demand_target_ph;
  return 'pH '+(before?before+' → ':'')+result+' · '+alkalinity+
    (sample?.acid_demand_drops>0&&Number.isFinite(target)?' · Target pH '+target.toFixed(1):'');
}
function balanceEntryPreview(events,dose){
  if($('ph').disabled)return '';
  const m=calculatorMeasurements();
  if(m.ph!=null&&!(m.ph>=0&&m.ph<=14)||m.ta_ppm!=null&&!(m.ta_ppm>=0&&m.ta_ppm<=5000))return '';
  const sample=m.ph!=null||m.ph_bounds||m.ta_ppm!=null?{...m,timestamp:timestamp($('chemistryForm'))}:null;
  const goal={};
  if(dose.product_profile?.family==='bicarbonate'){
    goal.ceiling=num($('bakingMaxTa').value);
    if(dose.calculation){
      goal.mode=$('bakingMode').value;
      goal.target=num($(goal.mode==='ph'?'bakingTargetPh':'bakingTargetTa').value);
    }
  }
  return balanceDraftForecast(events,sample,dose,goal);
}
function bindDosePreview(panel,profile,source){
  const output=document.createElement('div');
  const balance=profile.family!=='hypochlorite';
  output.id=profile.family==='bicarbonate'?'bakingDraftPreview':balance?'acidDraftPreview':'bleachDraftPreview';
  output.className='dose-effect';output.setAttribute('role','status');
  $('calculatedAddedAt').after(output);
  let timer,lastInputs;
  const update=(event)=>{
    // WebKit dispatches change on blur before clicking the next control.
    // Don't collapse the preview and move the checkbox under that tap.
    const inputs=[$('calculatedActualAmount')?.value,$('calculatedActualUnit')?.value,
      $('calculatedAddedAt')?.value,$('fc').value,$('fc').disabled,timestamp($('chemistryForm')),
      balance&&JSON.stringify(calculatorMeasurements()),$('bakingMode').value,$('bakingMaxTa').value,
      $('bakingTargetTa').value,$('bakingTargetPh').value].join('|');
    if(event?.type==='change'&&lastInputs===inputs)return;
    lastInputs=inputs;
    clearTimeout(timer);
    output.textContent='';
    timer=setTimeout(()=>{
      if(!output.isConnected||$('doses').children.length)return;
      const events=activeEvents();
      if(balance){
        output.textContent=balanceEntryPreview(events,{...productIdentity(productChoice(profile),profile),
          timestamp:$('calculatedAddedAt').value,amount:num($('calculatedActualAmount').value),
          unit:$('calculatedActualUnit').value,calculation:panel._draftCalculation});
        return;
      }
      const sample=source?events.find(e=>e.id===source.id):
        {timestamp:timestamp($('chemistryForm')),fc_ppm:$('fc').disabled?null:num($('fc').value)};
      if(!sample||!Number.isFinite(sample.fc_ppm))return;
      output.textContent=bleachDraftForecast(events,sample,{
        ...productIdentity(productChoice(profile),profile),timestamp:$('calculatedAddedAt').value,
        amount:num($('calculatedActualAmount').value),unit:$('calculatedActualUnit').value
      });
    },150);
  };
  panel.refreshDosePreview=update;
  update();
}
// Replay the whole draft once, not the sum of independently predicted
// endpoints. IDs exist only in this view; Save still owns the real ledger.
function combinedDoseForecast(events,sample,doses,now=Date.now(),applyContext=null){
  const stop=reason=>({reason});
  if(doses.length<2)return stop('Enter two additions.');
  if(doses.some(d=>!(d.amount>0&&d.amount<=100000)))return stop('Enter an amount for each addition.');
  if(doses.some(d=>!Number.isFinite(modelTime(d))||modelTime(d)>now))
    return stop('Check dose dates and times. Use completed additions only.');
  const draft=doses.map((d,i)=>({...d,type:'chemical_addition',id:'draft-dose-'+String(i).padStart(4,'0'),
    fill_cycle_id:fillAtTime(events,d.timestamp)})).sort(timelineOrder);
  const start=modelTime(draft[0]),at=modelTime(draft.at(-1)),fill=draft[0].fill_cycle_id;
  if(sample&&(!Number.isFinite(modelTime(sample))||modelTime(sample)>start))
    return stop('Check dates: an addition is before the test.');
  if(!fill||draft.some(d=>d.fill_cycle_id!==fill)||sample&&fillAtTime(events,sample.timestamp)!==fill)
    return stop('A single known fill is needed for all entries.');
  if(draft.some(d=>!['hypochlorite','bisulfate','bicarbonate','dichlor'].includes(d.product_profile?.family)||
    !productDoseSupported(d)||(d.product_profile.family==='hypochlorite'||isDichlor(d)?
      !(bleachDosePpm(d,events)?.ppm>0):!Number.isFinite(theoreticalTaChange(d,events)))))
    return stop('Combined estimate unavailable for this product or unit.');
  const past=acidEventSubset(events,e=>modelTime(e)==null||modelTime(e)<=at);
  for(const d of draft){
    if(!d.test_before_dose_id)continue;
    const test=past.find(e=>e.id===d.test_before_dose_id);
    if(!test||effectiveModelFill(test,past)!==fill||!(modelTime(test)<=modelTime(d)))
      return stop('Check the linked test and dose times.');
  }
  if(sample){
    const matching=past.find(e=>e.type==='chemistry'&&modelTime(e)===modelTime(sample)&&
      Object.keys(sample).every(k=>JSON.stringify(e[k])===JSON.stringify(sample[k])));
    if(past.some(e=>e!==matching&&e.type==='chemistry'&&modelTime(e)>=modelTime(sample)&&
        (e.ph!=null||e.ph_bounds||e.ta_ppm!=null||e.fc_ppm!=null)))
      return stop('Check overlapping tests before previewing.');
    if(!matching){
      const test={...sample,id:'draft-chemistry',type:'chemistry',fill_cycle_id:fill};
      for(const d of draft)if(d.timestamp===test.timestamp)d.test_before_dose_id=test.id;
      draft.unshift(test);
    }
  }
  applyContext?.(draft);
  freezeAcidDoseContexts(draft,past);
  const rows=withOperatingConditions([...past,...draft].sort(timelineOrder));
  const fc=fcProjection(rows,at),ph=balanceProjection(rows,'ph',at),ta=balanceProjection(rows,'ta_ppm',at);
  const result={at,notes:[]};
  const supported=p=>Number.isFinite(p?.current)&&!p.blocked&&!p.interruption;
  const additions=draft.filter(d=>d.type==='chemical_addition');
  const acid=additions.some(d=>d.product_profile.family==='bisulfate');
  const duplicateTime=additions.some(d=>rows.some(e=>e.id!==d.id&&e.type==='chemical_addition'&&modelTime(e)===modelTime(d)));
  if(duplicateTime&&acid)result.notes.push('Use distinct dose times to resolve pH order.');
  else if(supported(ph)&&!ph.awaitingBound&&ph.pendingAcid==null&&
      !ph.assumptions?.includes('Baking-soda pH effect awaiting calibration'))result.ph=ph.current;
  else result.notes.push(ph.pendingAcid!=null?'Partial acid response · retest pH.':'Check pH and buffer readings.');
  if(supported(ta))result.ta=ta.current;
  else result.notes.push('Check TA baseline and dose limits.');
  if(supported(fc)&&!fc.demandBalance)result.fc=fc.current;
  else result.notes.push(fc?.demandBalance?'Unresolved chlorine demand · retest FC.':'Check FC baseline and decay history.');
  if(ph.workingBound||ph.partialAcid?.scenario||[fc,ph,ta].some(p=>p?.tablet_context||p?.strip_anchor||p?.forecast_kind==='conditional'))
    result.notes.push('Conditional estimate.');
  if([fc,ph,ta].some(p=>at>p?.supported_until))result.notes.push('Extended forecast.');
  if(acid&&additions.some(d=>d.product_profile.family==='bicarbonate'))result.notes.push('Acid and baking soda oppose each other.');
  return result;
}
function combinedDraftText(rows,pending,events){
  const doses=[...rows].map(row=>({
    ...productIdentity(row.querySelector('.product').value,JSON.parse(row.dataset.productProfile||'null')),
    timestamp:row.querySelector('.doseDate').value+'T'+row.querySelector('.doseTime').value,
    amount:num(row.querySelector('.amount').value),unit:row.querySelector('.unit').value,
    calculation:JSON.parse(row.dataset.calculation||'null'),test_before_dose_id:row.dataset.sourceTest
  }));
  if(pending){
    const panel=$('calculatedDoseConfirm'),profile=panel._shortcutProfile;
    if(!profile)return 'Check the selected product.';
    doses.push({...productIdentity(productChoice(profile),profile),timestamp:$('calculatedAddedAt').value,
      amount:num(pending.value),unit:$('calculatedActualUnit').value,calculation:panel._draftCalculation,
      test_before_dose_id:panel._previewSource});
  }
  const m=calculatorMeasurements();
  const sample=Object.keys(m).length?{...m,timestamp:timestamp($('chemistryForm'))}:null;
  const plan=combinedDoseForecast(events,sample,doses,Date.now(),applyChemistryContext);
  if(plan.reason)return plan.reason;
  const values=[['FC',plan.fc,1],['pH',plan.ph,2],['TA',plan.ta,0]].filter(([,v])=>Number.isFinite(v))
    .map(([key,v,n])=>key+' ≈'+v.toFixed(n)+(key==='pH'?'':' ppm'));
  if(plan.ta>num($('bakingMaxTa').value)&&doses.some(d=>d.product_profile?.family==='bicarbonate')&&num($('bakingMaxTa').value)!=null)
    plan.notes.push('Above TA ceiling.');
  return ['After '+doses.length+' doses · '+SpaTime.input(plan.at).replace('T',' '),
    values.join(' · '),plan.notes.join(' '),pending&&!$('actualDoseAdded')?.checked?'Includes unconfirmed amount.':'',
    'Preview only. Add separately; never mix chemicals.'].filter(Boolean).join('\n');
}
function setupQuickCareUi(){
  if(typeof document==='undefined'||!document.querySelector||!$('chemistryForm'))return;
  // Staging replaces the calculator panel with an editable row. Read the
  // final row after its source test, product snapshot and date are attached.
  let stagedTimer;
  const combined=document.createElement('div');
  combined.id='combinedDosePreview';combined.className='rec';combined.hidden=true;
  combined.setAttribute('role','status');combined.style.whiteSpace='pre-line';
  $('doses').after(combined);
  function refreshStaged(currentEvents){
    clearTimeout(stagedTimer);
    combined.hidden=true;
    if(guestPage())return;
    const rows=$('doses').children;
    if(!rows.length)return;
    const events=currentEvents??activeEvents();
    for(const row of rows){
      const effect=row.querySelector('.dose-effect');
      if(effect)effect.textContent=draftDoseEffect(row,events);
    }
    const pending=$('calculatedActualAmount');
    if(rows.length+Number(!!pending)>1){
      stagedTimer=setTimeout(()=>{
        try{combined.textContent=combinedDraftText(rows,pending,events);}
        catch{combined.textContent='Preview unavailable. Check dose details and timestamps.';}
        combined.hidden=false;
      },160);
      return;
    }
    const row=rows[0];
    if(rows.length!==1||$('calculatedActualAmount'))return;
    let profile;
    try{profile=JSON.parse(row.dataset.productProfile||'null');}catch{return;}
    const balance=['bisulfate','bicarbonate'].includes(profile?.family);
    if(!balance&&!(profile?.family==='hypochlorite'&&row.dataset.calculation))return;
    stagedTimer=setTimeout(()=>{
      if(!row.isConnected||rows.length!==1||$('calculatedActualAmount'))return;
      if(balance){
        row.querySelector('.dose-effect').textContent=balanceEntryPreview(events,{
          ...productIdentity(row.querySelector('.product').value,profile),
          timestamp:row.querySelector('.doseDate').value+'T'+row.querySelector('.doseTime').value,
          amount:num(row.querySelector('.amount').value),unit:row.querySelector('.unit').value,
          calculation:JSON.parse(row.dataset.calculation||'null')
        });
        return;
      }
      const sample=row.dataset.sourceTest?events.find(e=>e.id===row.dataset.sourceTest):
        {timestamp:timestamp($('chemistryForm')),fc_ppm:$('fc').disabled?null:num($('fc').value)};
      if(!Number.isFinite(sample?.fc_ppm))return;
      row.querySelector('.dose-effect').textContent=bleachDraftForecast(events,sample,{
        ...productIdentity(row.querySelector('.product').value,profile),
        timestamp:row.querySelector('.doseDate').value+'T'+row.querySelector('.doseTime').value,
        amount:num(row.querySelector('.amount').value),unit:row.querySelector('.unit').value
      });
    },150);
  }
  for(const name of ['input','change'])$('chemistryForm').addEventListener(name,e=>{
    if(e.target.matches('#fc,#ph,#ta,#acidDrops,#targetPh,#cya,#borates,#bakingMode,#bakingTargetTa,#bakingTargetPh,#bakingMaxTa,#testSourceMode,#measurement-date,#measurement-time,#calculatedActualAmount,#calculatedActualUnit,#calculatedAddedAt'))
      $('calculatedDoseConfirm')?.refreshDosePreview?.(e);
  });
  new MutationObserver(()=>{
    $('calculatedDoseConfirm')?.refreshDosePreview?.();
    refreshStaged();
  }).observe($('doses'),{childList:true});
  new MutationObserver(()=>refreshStaged()).observe($('recommendations'),{childList:true});
  // Keep the native numeric input authoritative; show the exact fraction only
  // while it isn't being edited. Never round a decimal into a different dose.
  function bindAmount(host,amount,unit){
    if(amount.dataset.fractionReady)return;
    amount.dataset.fractionReady='true';
    const label=document.createElement('span');label.className='fraction-label';label.setAttribute('aria-hidden','true');
    amount.after(label);amount.parentElement.classList.add('dose-number');
    const update=()=>{
      const n=Number(amount.value),text=doseShortcutLabel(n,'').trim();
      label.textContent=text!==String(n)?text:'';
      amount.classList.toggle('fractional',!!label.textContent);
      for(const button of host.querySelectorAll('[data-portion]')){
        button.setAttribute('aria-pressed',String(n===Number(button.dataset.portion)&&unit.value===button.dataset.unit));
      }
    };
    for(const field of [amount,unit])for(const event of ['input','change','blur'])field.addEventListener(event,update);
    amount._refreshPortion=update;update();
  }
  function bindQuickProducts(row,events){
    const select=row.querySelector('.product'),amount=row.querySelector('.amount');
    let group=row.querySelector('.dose-products');
    if(!group){
      group=document.createElement('div');group.className='dose-products';
      group.setAttribute('role','group');group.setAttribute('aria-label','Quick products');
      select.before(group);select.setAttribute('aria-label','All products');
      const effect=document.createElement('div');effect.className='dose-effect';effect.setAttribute('aria-live','polite');
      amount.closest('.two').after(effect);
      // Never transfer a preset to another chemical via the full product list.
      // A manually typed custom quantity retains the existing editor behavior.
      select.addEventListener('change',()=>{
        if(row.dataset.portionProduct&&select.value!==row.dataset.portionProduct){
          amount.value='';delete row.dataset.portionProduct;
        }
      });
      row.addEventListener('input',e=>{
        if(e.target.matches('.amount,.unit'))delete row.dataset.portionProduct;
      });
      group.onclick=e=>{
        const button=e.target.closest('[data-dose-role]');
        if(!button||button.value===select.value)return;
        select.value=button.value;
        amount.value='';
        row.querySelector('.unit').value=button.dataset.doseRole==='bleach'?'cup':'tbsp';
        select.dispatchEvent(new Event('change',{bubbles:true}));
      };
    }
    const choices=[['bleach','Bleach'],['acid','Spa Down'],['baking','Baking soda']].flatMap(([role,label])=>{
      const p=productForRole(role);
      if(!p||![...select.options].some(o=>o.value===productChoice(p)))return [];
      return [{role,label:p.legacy_reference?label:p.name,value:productChoice(p)}];
    });
    const signature=JSON.stringify(choices);
    if(group.dataset.signature!==signature){
      group.dataset.signature=signature;
      group.replaceChildren(...choices.map(({role,label,value})=>{
        const button=document.createElement('button');button.type='button';button.className='secondary';
        button.dataset.doseRole=role;button.textContent=label;button.value=value;return button;
      }));
    }
    for(const b of group.children)b.setAttribute('aria-pressed',String(b.value===select.value));
    group.hidden=!!row.dataset.calculation;
  }
  const attach=(host,profile,amount,unit,events)=>{
    bindAmount(host,amount,unit);
    const manual=host.classList.contains('dose-row')&&!guestPage();
    if(manual)bindQuickProducts(host,events);
    const recent=recentDoseAmounts(events,profile).filter(o=>[...unit.options].some(u=>u.value===o.unit));
    const solid=manual&&profile?.legacy_reference&&['legacy-acid','legacy-baking'].includes(profile.id);
    const common=solid?[1,2,3]:profile?.id==='legacy-bleach'&&profile.legacy_reference?[.25,1/3,.5]:[];
    const portionUnit=solid?'tbsp':'cup';
    const options=common.map(amount=>({amount,unit:portionUnit,label:doseShortcutLabel(amount,portionUnit),common:true,
      count:recent.find(o=>o.unit===portionUnit&&o.amount===amount)?.count}));
    options.push(...recent.filter(o=>o.unit!==portionUnit||!common.includes(o.amount)));
    if(manual&&recent[0]?.count>=2)options.find(o=>o.label===recent[0].label).usual=true;
    const signature=JSON.stringify(options);
    let box=host.querySelector('.recent-dose-amounts');
    if(box?.dataset.signature===signature){amount._refreshPortion();return;}
    box?.remove();if(!options.length)return;
    box=document.createElement('div');box.className='recent-dose-amounts';box.dataset.signature=signature;
    const title=document.createElement('p');title.className='help';title.textContent=common.length?'Quick amounts · not recommendations':'Recent amounts · not recommendations';box.append(title);
    const buttons=document.createElement('div');buttons.className='dose-shortcut-buttons';
    for(const option of options){const button=document.createElement('button');button.type='button';button.className='secondary';
      if(option.count)button.dataset.doseShortcut='true';
      if(option.common)button.dataset[solid?'solidPortion':'commonDose']='true';
      if(option.usual){button.dataset.usual='true';button.setAttribute('aria-label',option.label+', most used');}
      button.dataset.portion=String(option.amount);button.dataset.unit=option.unit;button.textContent=option.label;
      button.onclick=()=>{
        amount.blur();unit.value=option.unit;amount.value=option.amount;
        for(const field of [unit,amount]){
          field.dispatchEvent(new Event('input',{bubbles:true}));
          field.dispatchEvent(new Event('change',{bubbles:true}));
        }
        if(manual)host.dataset.portionProduct=host.querySelector('.product').value;
      };
      buttons.append(button);
    }
    box.append(buttons);amount.closest('.two').before(box);amount._refreshPortion();
  };
  const refresh=()=>{
    const events=activeEvents();
    for(const row of $('doses').querySelectorAll('.dose-row')){let profile;try{profile=JSON.parse(row.dataset.productProfile||'null');}catch{}attach(row,profile,row.querySelector('.amount'),row.querySelector('.unit'),events);}
    const input=$('calculatedActualAmount');if(input){const panel=input.closest('#calculatedDoseConfirm');attach(panel,panel._shortcutProfile,input,$('calculatedActualUnit'),events);}
    refreshStaged(events);
  };
  const add=addDose;addDose=function(...args){const result=add(...args);refresh();return result;};
  const confirmDose=confirmCalculatedDose;confirmCalculatedDose=function(product,...args){
    const existing=$('calculatedActualAmount'),result=confirmDose(product,...args);
    if(!existing&&$('calculatedActualAmount')){
      const panel=$('calculatedDoseConfirm');panel._shortcutProfile=profileForChoice(product);
      panel._previewSource=args[2]?.id;
      if(!guestPage()&&['hypochlorite','bisulfate','bicarbonate'].includes(panel._shortcutProfile?.family))bindDosePreview(panel,panel._shortcutProfile,args[2]);
      const original=document.createElement('p');original.className='dose-origin';
      original.textContent='Suggested ≈'+doseShortcutLabel(args[0],args[1]);panel.querySelector('strong').after(original);
    }
    refresh();return result;
  };
  const portions=document.createElement('style');portions.textContent=`
  .app-ui .dose-products:not([hidden]){display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;margin:0 0 7px}
  .app-ui .dose-products button{margin:0;padding:6px 2px;font-size:13px;min-height:44px;overflow-wrap:anywhere}
  .app-ui .dose-products [aria-pressed=true]{background:#78d6c1;color:#09222a;border-color:#78d6c1}
  .app-ui .dose-effect:not(:empty){margin:8px 0;color:#92dfcf;font-size:14px}
  .app-ui .dose-effect:not(:empty):before{content:'Effect · ';color:#aec6d0}
  .app-ui [data-usual]:after{content:'Most used';display:block;font-size:11px;color:#9de1d5}
  .dose-number{position:relative}
  .dose-number .fraction-label{display:none}
  .dose-number input.fractional:not(:focus){color:transparent;-webkit-text-fill-color:transparent}
  .dose-number input.fractional:not(:focus)+.fraction-label{display:flex;align-items:center;position:absolute;bottom:0;left:12px;height:44px;pointer-events:none;font-size:20px;color:#eef9fc}
  .app-ui .dose-shortcut-buttons button{font-size:14px;min-width:0;max-width:100%;flex:1 0 auto;overflow-wrap:anywhere;padding:9px 11px}
  .app-ui .actual-dose-card .remove{margin-top:10px}
  .app-ui .dose-shortcut-buttons button[aria-pressed=true]{background:#234940;border-color:#77d7c1;color:#a1f4db}
  .app-ui #calculatedDoseConfirm .dose-origin{font-size:13px;color:#a8c7d2;margin:4px 0 10px}
  `;document.head.append(portions);
  $('chemistryForm').addEventListener('change',e=>{if(e.target.matches('.product'))refresh();});
  const updateEffect=e=>{
    if(e.target.matches('.amount,.unit,.doseTime,.doseDate,.date,.time,#fc,#ph,#ta,#acidDrops,#targetPh,#cya,#borates,#bakingMode,#bakingTargetTa,#bakingTargetPh,#bakingMaxTa,#testSourceMode,#calculatedActualAmount,#calculatedActualUnit,#calculatedAddedAt,#actualDoseAdded,[id^="strip-"],#cc,#ch,#testTemperature,#waterAppearance,#waterOdor,#coverCondition,#coverOpenMinutes,#circulationMinutes'))refreshStaged();
  };
  for(const type of ['input','change'])$('chemistryForm').addEventListener(type,updateEffect);
  const renderBefore=render;render=function(...args){const result=renderBefore(...args);refresh();return result;};
  // An app left open must not keep yesterday's "right now" values/ages.
  // Update this panel only; never rebuild the form or interrupt a focused action.
  const refreshNow=()=>{
    const active=document.activeElement,chart=active?.dataset?.outlookChart;
    if(guestPage()||document.visibilityState!=='visible'||$('tab-chemistry').hidden||chartViewer.open||(!chart&&$('nextActions').contains(active)))return;
    uiPerformanceScope(renderActionGuidance)();
    // Closing an Outlook chart restores focus to its button. Keep it there
    // without freezing the dashboard clock or scrolling on each refresh.
    if(chart)$('waterOutlook')?.querySelector('[data-outlook-chart="'+chart+'"]')?.focus({preventScroll:true});
  };
  window.setInterval(refreshNow,60000);window.addEventListener('focus',refreshNow);document.addEventListener('visibilitychange',refreshNow);
  const style=document.createElement('style');style.textContent='.app-ui #nextActions>.current-estimates{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;margin-bottom:14px}.app-ui .right-now-tile{display:flex;flex-direction:column;justify-content:flex-start;text-align:left;gap:5px;width:100%;margin:0;padding:10px 8px;min-height:76px;background:#142d37;border:1px solid #355c63;border-radius:10px}.app-ui .right-now-tile .estimate-value{white-space:normal;font-size:14px;font-weight:650;overflow-wrap:anywhere}.sample-age{font-size:10px;color:#acc5ce;line-height:1.35}.right-now-tile:focus-visible{outline:2px solid #79d6c2;outline-offset:2px}.recent-dose-amounts{margin:10px 0}.recent-dose-amounts .help{font-size:11px;margin:0 0 5px}.dose-shortcut-buttons{display:flex;gap:7px;flex-wrap:wrap}.dose-shortcut-buttons button{width:auto;margin:0;min-height:44px;padding:8px 12px}';document.head.append(style);
  renderActionGuidance();refresh();
}
