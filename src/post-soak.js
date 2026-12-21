// Owner-only calculator; never save a dose, mark a test or authorize bathing.
function postSoakPlan(events,p,now,next,residual,limits,profile){
 const stop=reason=>({reason}),hour=3600000;
 const recovery=p?.recovery;
 let watch=p?.loadWatch??recovery?.loadWatch;
 const fit=p?.model?.recoveryFit;
 if(recovery&&(!recovery.tracksDemand||!['cloudy','clear'].includes(recovery.appearance)||!recovery.fit||!fit||fit.priorEpisodes||next>fit.expires||
    !(fit.count>=2)||!(fit.pairs?.length>=2)||watch))
  return stop(recoveryMessage(recovery)+' A recovery dose needs two qualifying FC intervals from this episode.');
 if(p?.demandBalance)return stop(watch?heavySoakMessage(watch):'Remaining demand is uncertain. Check FC after mixing before adding more.');
 const last=events.filter(e=>e.type==='soak'&&modelTime(e)!=null&&modelTime(e)<=now).sort(timelineOrder).at(-1);
 const end=last&&modelTime(last)+last.duration_minutes*60000;
 const anchor=p?.points?.[0],k=p?.points?.at(-1)?.k??p?.model?.k;
 if(!last||last.historical||typeof last.showered!=='boolean'||last.condition_conflicts?.length||!(last.bathers>0&&last.duration_minutes>0)||!(end<=now&&(recovery||now-end<=6*hour))||
    !anchor||!Number.isFinite(p.current)||p.blocked||p.interruption||p.strip_anchor||p.strip_scenarios||p.tablet_context||!(k>0)||
    !effectiveModelFill(last,events)||effectiveModelFill(last,events)!==fillAtTime(events,SpaTime.input(now)))
  return stop('Finish the soak and check FC. A current, supported FC forecast is needed.');
 const before=events.find(e=>e.id===anchor.event_id);
 // A follow-up test dismisses the notice, but cannot make an unusually
 // large soak comparable to normal use for treatment purposes.
 if(!recovery&&!watch){
  const atEnd=heavySoakWatch(events,end,effectiveModelFill(last,events));
  if(atEnd?.single&&atEnd.id===last.id)watch=atEnd;
 }
 if((watch||recovery)&&(!before||anchor.t<end||now-anchor.t>15*60000||anchor.t>now||
    p.points.length!==1||before.fc_ppm<=0||before.fc_ppm>=Math.min(10,limits.upper)||
    isStripParameter(before,'fc_ppm')||before.cc_ppm>.5||['left_open','blown_open'].includes(before.cover_condition)))
  return stop((watch?'Heavy use. ':'Avoid soaking. ')+'Log a fresh post-soak FC test using the drop kit and check water quality before planning.');
 if(recovery&&(fit.pairs?.at(-1)?.to!==before.id||fit.pairs.at(-1).end!==anchor.t||
    !Number.isFinite(anchor.excessK)||p.current<FC_EXTRA.minResidual))
  return stop('Avoid soaking. A fresh, qualifying recovery interval is needed.');
 const changes=events.filter(e=>modelTime(e)!=null&&modelTime(e)>=(recovery?anchor.t:modelTime(last))&&modelTime(e)<=now);
 if(changes.some(e=>e.type==='chemical_addition'&&bleachDosePpm(e,events)?.ppm>0))
  return stop('Check FC after mixing. No repeat dose suggested for this soak.');
 if(now-anchor.t>6*hour)return stop('Last FC reading is older than 6 hours. The forecast is still available, but a dose needs a newer reading.');
 if(!before||before.condition_conflicts?.length||before.historical||!Number.isFinite(before.fc_ppm)||isStripParameter(before,'fc_ppm')||before.fc_ppm<=0||
    p.points.some(x=>x.v<=0)||tabletOverlap(events,anchor.t,now,effectiveModelFill(last,events)).length||
    changes.some(e=>e.type==='chemical_addition'||e.type==='water_change'||e.type==='water_top_off'||isExposure(e)))
  return stop('The reading or intervening activity does not support a dose calculation.');
 if(!Number.isFinite(next)||next<=now||next>Math.min(now+24*hour,p.supported_until??p.horizon??now)||next>=(p.forecast_stop??Infinity))
  return stop('Choose a future test within the supported forecast and the next 24 hours.');
 const upper=Math.min(10,limits.upper),lower=Math.max(3,limits.lower);
 if(!Number.isFinite(lower)||!Number.isFinite(upper)||lower>=upper)return stop('Check the FC target limits.');
 if(!Number.isFinite(residual)||residual<lower||residual>=upper)return stop('Choose a residual of at least '+lower+' ppm and below '+upper+' ppm.');
 if(p.current>=upper||p.current<lower&&now-anchor.t>15*60000)return stop('Retest FC now before planning a dose.');
 const learned=p.soakFit?.adaptive;
 if(watch){
  // Do not extrapolate a solo fit to a party or a cluster of soaks.
  const similar=new Set((p.delayed?.pairs??[]).filter(r=>r.soak_end<modelTime(last)&&
   r.showered===last.showered&&r.load>=watch.rolling*.5&&r.load<=watch.rolling*2).map(r=>r.soak_id));
  if(similar.size<3)return stop(heavySoakMessage(watch)+' Not enough comparable heavy soaks for a dose.');
 }
 if(!recovery&&(!learned?.ready||!p.delayed?.ready||!p.delayedSoaks?.some(s=>s.end===end)||!learned.checks||!(learned.mae<=1)))
  return stop('Need more comparable soaks and post-soak checks. Log an FC test within 20 minutes of finishing and another at least 15 minutes later, within three hours of the soak. Vary the timing across soaks; only undisturbed pairs qualify.');
 // Insert a hypothetical rise at the current instant, not the test time.
 // The same chart kernel accounts for delayed loss and taper exactly once.
 const base={t:now,k,...(recovery?{excessK:recoverySegment(p,anchor,now).excess}:{})};
 const forecast=(v,t)=>fcChartValue(p,{...base,v},t);
 const limit='A single dose would exceed the FC limit. Test sooner and reassess.';
 let lo=p.current,hi=upper;
 if(!(forecast(hi,next)>=residual))return stop(limit);
 if(forecast(lo,next)>=residual)hi=lo;
 else for(let i=0;i<42;i++){
  const mid=(lo+hi)/2;
  if(forecast(mid,next)>=residual)hi=mid;else lo=mid;
 }
 const rise=hi-p.current;
 const volume=fillVolume(events,before.timestamp);
 if(profile?.family!=='hypochlorite'||!(volume>0))return stop('Select a liquid chlorine product with a known strength.');
 const nominal=profileFcGrams(profile,1,'fl oz')*1000/(volume*3.78541);
 if(!(nominal>0))return stop('Check the bleach concentration and density.');
 const group=bleachDosePpm({product:profile.name,product_profile:profile,amount:1,unit:'fl oz',timestamp:before.timestamp},events)?.group;
 const pairs=bleachCalibration(events.filter(e=>isCondition(e)||effectiveModelFill(e,events)===effectiveModelFill(last,events)),p.model).get(group)??[];
 const response=nominal*(pairs.length>=3?median(pairs.map(d=>d.ratio)):1);
 const oz=Math.ceil(rise/response*100-1e-8)/100,peak=p.current+oz*response;
 const maxRise=oz*Math.max(response,nominal);
 if(!Number.isFinite(oz)||oz<0||!(response>0)||maxRise>upper-lower||
    Math.max(p.current,watch||recovery?before.fc_ppm:0)+maxRise>upper)return stop(limit);
 const expected=forecast(peak,next);
 if(!Number.isFinite(expected)||expected+1e-7<residual)return stop(limit);
 const split=recovery?partitionFcLoss(p,now,next,peak,t=>forecast(peak,t)):null;
 if(recovery&&!split)return stop('Test FC again before planning recovery.');
 const remaining=split?.ppm??releasedSoakDemand(p,now,next);
 return {oz,peak,withoutDose:chartProjectionValue(p,next),reserve:fcReserveAt(p,next,limits.lower),remaining,excess:remaining,expected,
  background:peak-remaining-expected,current:p.current,recovery:!!recovery,heavy:!!watch};
}
function postSoakComparison(plan){
 const ppm=value=>'≈'+value.toFixed(1)+' ppm';
 if(!Number.isFinite(plan.withoutDose))return 'FC at test '+ppm(plan.expected)+'.';
 return 'At test: '+ppm(plan.withoutDose)+' without'+(plan.oz?' · '+ppm(plan.expected)+' with dose':' another dose')+'.';
}
// Re-read the timeline before handing off to the editable owner form.
// Replacing the result also invalidates the old review action.
function offerSoakReview(output,plan,product,recheck){
 if(!plan.oz)return;
 const button=document.createElement('button');
 button.className='secondary';button.type='button';button.textContent='Review dose';
 const signature=JSON.stringify([product,plan.oz]);
 button.onclick=()=>{
  if(!button.isConnected)return;
  const fresh=recheck();
  if(!fresh?.plan.oz)return;
  if(signature!==JSON.stringify([fresh.product,fresh.plan.oz])){
   output.prepend('Updated — review the new amount. ');return;
  }
  if(!reviewSoakDose?.({product:fresh.product,oz:fresh.plan.oz}))
   output.prepend('Finish or clear your existing water entry first. ');
 };
 button.style.display='block';
 output.append(button);
}
// Keep edits through the saved card's minute refresh. Never pass a future
// end-of-soak estimate as the current FC for treatment.
function savedSoakPlanner(card,soak){
 const box=document.createElement('div');
 box.innerHTML='<details><summary></summary><label>Next FC test (Mountain time)<input type="datetime-local"></label>'+
  '<label>Target FC at test (ppm)<input type="number" step="0.1" inputmode="decimal"></label></details>'+
  '<div></div>';
 const [clock,target]=box.querySelectorAll('input'),label=box.querySelector('summary');
 const output=box.querySelector('div');
 let initialized=false;
 card.append(box);
 function update(events,p,now,limits){
  output.replaceChildren();
  const latest=events.filter(e=>e.type==='soak'&&modelTime(e)!=null&&modelTime(e)<=now).sort(timelineOrder).at(-1);
  box.hidden=!card.isConnected||latest?.id!==soak.id||now<modelTime(soak)+soak.duration_minutes*60000;
  if(box.hidden)return;
  if(!initialized){
   const until=p?.supported_until??p?.horizon;
   clock.value=SpaTime.input(until>now?Math.min(now+12*3600000,until):now+12*3600000);
   target.value=$('targetFc').value;
   initialized=true;
  }
  const product=productForRole('bleach'),next=SpaTime.parse(clock.value),goal=num(target.value);
  label.textContent='Next FC test · '+(clock.value.replace('T',' ')||'Set time')+' · '+(target.value||'—')+' ppm';
  const plan=postSoakPlan(events,p,now,next,goal,limits,product);
  if(plan.reason){
   output.textContent=plan.reason;
   return;
  }
  const dose=plan.oz?product.name+' ≈'+plan.oz.toFixed(2)+' fl oz':'No additional bleach projected';
  output.textContent=dose+'. '+postSoakComparison(plan)+' '+
   'Includes ≈'+plan.remaining.toFixed(1)+' ppm extra loss.'+
   (plan.oz?' Follow the label. Verify FC after mixing and before use.':'');
  offerSoakReview(output,plan,product,refresh);
  return {plan,product};
 }
 function refresh(){
  const now=Date.now(),events=activeEvents().filter(e=>modelTime(e)==null||modelTime(e)<=now);
  return update(events,fcProjection(events,now),now,chartBounds('fc_ppm'));
 }
 box.oninput=refresh;
 return {id:soak.id,update};
}
function renderBatherPanel(panel,events,p,now){
 if(guestPage()||!events.some(e=>e.type==='soak'))return;
 const card=document.createElement('details');card.id='batherDemand';card.className='calcbox';
 card.innerHTML='<summary>Post-soak chlorine</summary><div></div>';
 panel.append(card);
 card.ontoggle=()=>{
  if(!card.open||card.querySelector('input'))return;
  const fit=batherCalibration(events,now),box=card.querySelector('div');
  const fmt=x=>Number.isFinite(x)?x.toFixed(2):'—';
  const evidence=p?.recovery?.fit?'<p><strong>'+esc(recoveryEvidence(p.recovery))+'</strong></p>':
    '<p><strong>'+(fit.n?'≈'+fmt(fit.rate)+' ppm FC / bather-hour':'Learning your demand')+'</strong>'+
    (fit.n?' · ≈'+fmt(fit.ounces)+' fl oz of 7.5% bleach per bather-hour at 395 gal':'')+'</p>'+
    '<small>'+fit.n+' intervals · '+fit.confidence+' evidence · '+fit.censored+' depleted · '+(fit.excluded.length-fit.censored)+' excluded</small>';
  box.innerHTML=evidence+(p?.recovery?.fit?'<details><summary>How it’s calculated</summary><p>The forecast uses recent FC tests and logged doses. Extra loss tapers toward normal. The calculation includes that loss once, through your next test. '+esc(recoveryFeedbackText(p.recovery.fit.feedback))+'</p></details>':
    '<details><summary>How it’s calculated</summary><p>Measured FC + estimated additions − ending FC − modeled background. Without a learned delayed response, losses are attributed at entry. Standard deviation: '+fmt(fit.sd)+' ppm/bather-hour. Forward checks: '+fit.checks+' · mean absolute error '+fmt(fit.mae)+' ppm FC.</p>'+
    '<p>'+esc(fit.effects.length?'Possible differences: '+fit.effects.map(x=>x.key+' '+x.levels.map((v,i)=>(x.split==null?v:(v?'> ':'≤ ')+x.split)+': '+fmt(x.rates[i])).join(' vs ')+' ppm/bather-hour').join('; ')+'. Not causal.':'No reliable subgroup differences yet.')+'</p>'+
    (fit.weight<fit.n?'<p>Tests more than 48 hours apart count half as much because background loss is harder to separate. Gaps over '+FC_EXTRA.maxHours+' hours are excluded.</p>':'')+
    fit.rows.slice(-4).reverse().map(r=>'<p>'+esc(SpaTime.input(r.start))+' · '+r.hours.toFixed(1)+' h'+(r.weight<1?' (half weight)':'')+' · '+fmt(r.batherHours)+' bather-h · measured '+fmt(r.before)+' → '+fmt(r.after)+' ppm · added ≈'+fmt(r.additions)+' · background ≈'+fmt(r.background)+' · bathers ≈'+fmt(r.demand)+'</p>').join('')+
    [...new Set(fit.excluded.map(x=>x.reason))].map(reason=>'<small>'+esc(reason)+' · '+fit.excluded.filter(x=>x.reason===reason).length+'</small><br>').join('')+'</details>')+
    '<label>Next FC test (Mountain time)<input type="datetime-local"></label><label>Target FC at that test (ppm)<input type="number" step="0.1" inputmode="decimal" value="'+Number($('targetFc').value)+'"></label>'+
    '<button type="button" class="secondary">Check one dose</button><p role="status"></p>';
  const [clock,target]=box.querySelectorAll('input'),output=box.querySelector('[role=status]');
  box.oninput=()=>{output.textContent='';};
  function checkPlan(){
   const time=Date.now(),current=activeEvents().filter(e=>modelTime(e)==null||modelTime(e)<=time),fc=fcProjection(current,time),product=productForRole('bleach');
   const next=SpaTime.parse(clock.value),limits=chartBounds('fc_ppm');
   const plan=postSoakPlan(current,fc,time,next,num(target.value),limits,product);
   const reserve=plan.reserve;
   const margin=reserve==null?'':' Without another dose: ≈'+fmt(Math.abs(reserve))+' ppm '+(reserve<0?'below':'above')+' the lower target at test.';
   if(plan.reason){output.textContent=plan.reason;return;}
   const dose=plan.oz?'One dose of '+product.name+': ≈'+fmt(plan.oz)+' fl oz · '+fmt(plan.oz*2)+' tbsp · '+(plan.oz/8).toFixed(3)+' cup.':'No additional bleach projected.';
   const caution=plan.recovery?recoveryMessage(fc.recovery):plan.heavy?'Heavy use · Recheck FC after mixing.':'';
   output.style.whiteSpace='pre-line';
   output.textContent=[caution,dose,
    'FC now ≈'+fmt(plan.current)+(plan.oz?' → after mixing ≈'+fmt(plan.peak):'')+' ppm.',postSoakComparison(plan),
    'Extra loss ≈'+fmt(plan.excess)+' ppm + normal loss ≈'+fmt(plan.background)+' ppm. Both included.',
    margin.trim(),'Follow the label. Verify FC after mixing and before use.'].filter(Boolean).join('\n');
   offerSoakReview(output,plan,product,checkPlan);
   return {plan,product};
  }
  box.querySelector('button').onclick=checkPlan;
 };
}
