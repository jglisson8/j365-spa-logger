// Use the same dose calculation for a new test and a review of a saved test.
function liquidChlorineOz(profile,fc,target){
 const perOz=profile?profileFcGrams(profile,1,'fl oz')*1000/(VOLUME_GAL*3.78541):null;
 return perOz>0?Math.round((target-fc)/perOz*10)/10:null;
}

// Only a direct, unchanged current-fill measurement may seed a calculator.
// Recheck at tap time: a resumed dashboard can outlive the one-hour sample window.
function savedFcReview(c,events){
 const f=c.facts.fc_ppm,sample=events.find(e=>e.id===f.id);
 if(!c.fill||!sample||f.kind!=='sample'||f.changed?.length||f.guidance_hold||
    c.pendingSanitizer||c.aerationActive||c.fcTestHigh||actionRange(f,c.limits.fc_ppm)!=='low'||
    isStripParameter(sample,'fc_ppm')||sample.historical||sample.fc_ppm!==f.value||
    effectiveModelFill(sample,events)!==c.fill||tabletContext(events,c.now)?.active||
    c.recovery||c.loadWatch||c.facts.cc_ppm?.value>.5||['cloudy','discolored','foamy'].includes(c.appearance))return null;
 const at=modelTime(sample);
 if(!Number.isFinite(at)||at>c.now||c.now-at>3600000)return null;
 const target=num($('targetFc').value),product=productForRole('bleach');
 if(!Number.isFinite(target)||target<=f.value||target<c.limits.fc_ppm.lower||target>Math.min(10,c.limits.fc_ppm.upper)||product?.family!=='hypochlorite')return null;
 const oz=liquidChlorineOz(product,f.value,target);
 return Number.isFinite(oz)&&oz>0?{sample,target,product,oz}:null;
}

function focusNextSteps(cards,c,ph,ta){
 if(c.loadWatch&&!c.recovery&&!cards.some(x=>x.id==='fc-high'||x.id==='water-quality')){
  const prior=cards.find(x=>x.id==='fc-unknown'||x.id==='fc-low');
  if(prior)cards.splice(cards.indexOf(prior),1);
  cards.push({id:'fc-load',priority:prior?.priority??4,title:c.loadWatch.depletion?'Check FC after mixing':prior?.id==='fc-low'?'Check low FC after heavy use':'Check FC after heavy use',focus:'fc',
   reason:heavySoakMessage(c.loadWatch),
   steps:[c.pendingSanitizer?'Let the dose mix, then test FC. Recheck later for delayed demand.':
    'FC may fall faster than forecast. Test after the soak and recheck later.',
    'Check water clarity. Use a measurement, not the forecast, before adjusting.']});
 }
 const f=c.facts,measured=k=>f[k]?.kind==='sample'&&!f[k].changed?.length;
 const needPh=!measured('ph'),needTa=!measured('ta_ppm')&&f.ta_ppm.kind!=='carried';
 for(const card of cards){
  if(card.id==='fc-low'){
   if(c.pendingSanitizer){
    card.steps[0]='A dose is logged. Let it mix, then test FC before adding more.';
   }else if(measured('fc_ppm')){
    card.title='Review chlorine adjustment';
    card.steps[0]='Use the recent FC test to review your sanitizer plan.';
    card.reviewFc=true;
   }else{
    card.title='Confirm low chlorine';
    card.steps[0]='Test FC before adjusting. The low value is an estimate.';
   }
  }
  if(card.id==='fc-unknown'&&c.pendingSanitizer&&!f.fc_ppm.hold_reason){
   card.title='Test FC after mixing';
   card.steps[0]='A sanitizer dose is logged. Check its effect before adding more.';
  }
  if(!card.id.startsWith('balance-'))continue;
  if(needPh||needTa){
   const missing=needPh&&needTa?'pH and TA':needPh?'pH':'TA';
   card.focus=needPh?'ph':'ta';
   card.heading='Test '+missing+(c.pendingBalance?' after mixing':'');
   card.title=card.heading+(ta==='low'?' · TA below target':'');
   card.button='Enter '+missing;
   card.steps[0]=f.ph?.ph_model_limit?'The forecast reached its limit. Test pH before adjusting.':
    c.needsPostAerationBalance?'Check '+missing+' now that aeration has ended.':
    c.pendingBalance?'An adjustment is logged. Check its effect before making another.':
    'Confirm the current level before adjusting.';
  }else if(ph==='high'){
   card.steps[0]=c.acidTaAfter==null?'Check acid demand with the Taylor kit before adjusting.':
    card.id==='balance-high-low'?card.steps[1]:'Review the saved acid demand and its effect on TA before adjusting.';
  }else if(ph==='low'){
   card.steps[0]=card.steps[1];
   if(ta!=='low'){card.focus='aeration';card.button='Open aeration';}
  }else if(ta==='low'){
   card.title='Review low TA';
   card.steps[0]='Use the baking soda calculator to review a TA adjustment.';
  }else if(ta==='high'){
   card.steps[0]='Review the pH trend before deciding whether TA needs correction.';
   card.trend='ph';card.button='View pH trend';
  }
 }
}

function nextStepCard(card,primary){
 const {id,title,reason,steps,focus}=card;
 const labels={fc:'Test FC',ta:'Test TA',ph:'Test pH',ch:'Test CH',cc:'Test CC',acidDrops:'Acid demand',fill:'Open service',aeration:'Open aeration'};
 const action=card.reviewFc?'data-review-fc="'+esc(card.sampleId)+'"':card.trend?'data-step-trend="'+esc(card.trend)+'"':'data-action-focus="'+esc(focus)+'"';
 return '<article class="action-card'+(primary?' first-step':' follow-up')+'" data-step="'+esc(id)+'"><h3>'+esc(card.heading||title)+'</h3><p>'+esc(steps[0])+'</p>'+
  '<div class="action-buttons"><button type="button" class="secondary" '+action+'>'+esc(card.reviewFc?'Review dose':card.button||labels[focus]||'Open test')+'</button>'+
  '<button type="button" class="secondary" data-action-defer="'+esc(id)+'">Not now</button></div>'+
  '<details><summary>Why &amp; next steps</summary><p>'+esc(reason)+'</p><ol>'+steps.slice(1).filter(s=>s!==steps[0]).map(s=>'<li>'+esc(s)+'</li>').join('')+'</ol></details></article>';
}
