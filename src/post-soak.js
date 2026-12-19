// Owner-only calculator; never save a dose, mark a test or authorize bathing.
function postSoakPlan(events,p,now,next,residual,limits,profile){
 const stop=reason=>({reason}),hour=3600000;
 if(p?.recovery)return stop(recoveryMessage(p.recovery));
 if(p?.loadWatch)return stop(heavySoakMessage(p.loadWatch));
 if(p?.demandBalance)return stop(p.status);
 const last=events.filter(e=>e.type==='soak'&&modelTime(e)!=null&&modelTime(e)<=now).sort(timelineOrder).at(-1);
 const end=last&&modelTime(last)+last.duration_minutes*60000;
 const anchor=p?.points?.[0],k=p?.points?.at(-1)?.k??p?.model?.k;
 if(!last||last.historical||typeof last.showered!=='boolean'||last.condition_conflicts?.length||!(last.bathers>0&&last.duration_minutes>0)||!(end<=now&&now-end<=6*hour)||
    !anchor||!Number.isFinite(p.current)||p.blocked||p.strip_scenarios||p.tablet_context?.active||!(k>0)||
    !effectiveModelFill(last,events)||effectiveModelFill(last,events)!==fillAtTime(events,SpaTime.input(now)))
  return stop('Finish the soak and check FC. A current, supported FC forecast is needed.');
 const before=events.find(e=>e.id===anchor.event_id);
 if(!before||before.condition_conflicts?.length||before.historical||!Number.isFinite(before.fc_ppm)||isStripParameter(before,'fc_ppm')||before.fc_ppm<=0||now-anchor.t>6*hour||
    p.points.some(x=>x.v<=0)||tabletOverlap(events,anchor.t,now,effectiveModelFill(last,events)).length||
    events.some(e=>modelTime(e)!=null&&modelTime(e)>=modelTime(last)&&modelTime(e)<=now&&
      (e.type==='chemical_addition'||e.type==='water_change'||e.type==='water_top_off'||isExposure(e))))
  return stop('Check FC after mixing. No repeat dose suggested for this soak.');
 if(!Number.isFinite(next)||next<=now||next>Math.min(now+24*hour,p.supported_until??p.horizon??now,p.forecast_stop??Infinity))
  return stop('Choose a future test within the supported forecast and the next 24 hours.');
 const upper=Math.min(10,limits.upper),lower=Math.max(3,limits.lower);
 if(!Number.isFinite(residual)||residual<lower||residual>=upper)return stop('Choose a residual of at least '+lower+' ppm and below '+upper+' ppm.');
 if(p.current>=upper||p.current<lower&&now-anchor.t>15*60000)return stop('Retest FC now before planning a dose.');
 const fit=p.soakFit?.adaptive;
 if(!fit?.ready||!p.delayed?.ready||!p.delayedSoaks?.some(s=>s.end===end)||!fit.checks||fit.mae>1)
  return stop('Need more comparable soaks and post-soak checks. Log an FC test within 20 minutes of finishing and another at least 15 minutes later, within three hours of the soak. Vary the timing across soaks; only undisturbed pairs qualify.');
 // The projection already books the entry loss. Only unspent tails remain.
 const hours=(next-now)/hour,retained=Math.exp(-k*hours);
 const loss=delayedProjectionLoss(p,now,next,k);
 const remaining=releasedSoakDemand(p,now,next);
 const rise=Math.max(0,(residual+loss)/retained-p.current);
 const volume=fillVolume(events,last.timestamp);
 if(profile?.family!=='hypochlorite'||!(volume>0))return stop('Select a liquid chlorine product with a known strength.');
 const nominal=profileFcGrams(profile,1,'fl oz')*1000/(volume*3.78541);
 if(!(nominal>0))return stop('Check the bleach concentration and density.');
 const group=bleachDosePpm({product:profile.name,product_profile:profile,amount:1,unit:'fl oz',timestamp:last.timestamp},events)?.group;
 const pairs=bleachCalibration(events.filter(e=>isCondition(e)||effectiveModelFill(e,events)===effectiveModelFill(last,events)),p.model).get(group)??[];
 const response=nominal*(pairs.length>=3?median(pairs.map(d=>d.ratio)):1);
 const oz=Math.ceil(rise/response*100-1e-8)/100,peak=p.current+oz*response;
 if(!Number.isFinite(oz)||oz<0||p.current+oz*Math.max(response,nominal)>upper||rise>upper-lower)
  return stop('A single dose would exceed the FC limit. Test sooner and reassess.');
 return {oz,peak,reserve:fcReserveAt(p,next,limits.lower),remaining,expected:peak*retained-loss,background:peak*(1-retained)+loss-remaining,current:p.current};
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
  box.innerHTML='<p><strong>'+(fit.n?'≈'+fmt(fit.rate)+' ppm FC / bather-hour':'Learning your demand')+'</strong>'+
    (fit.n?' · ≈'+fmt(fit.ounces)+' fl oz of 7.5% bleach per bather-hour at 395 gal':'')+'</p>'+
    '<small>'+fit.n+' intervals · '+fit.confidence+' evidence · '+fit.censored+' depleted · '+(fit.excluded.length-fit.censored)+' excluded</small>'+
    '<details><summary>How it’s calculated</summary><p>Measured FC + estimated additions − ending FC − modeled background. Without a learned delayed response, losses are attributed at entry. Standard deviation: '+fmt(fit.sd)+' ppm/bather-hour. Forward checks: '+fit.checks+' · mean absolute error '+fmt(fit.mae)+' ppm FC.</p>'+
    '<p>'+esc(fit.effects.length?'Possible differences: '+fit.effects.map(x=>x.key+' '+x.levels.map((v,i)=>(x.split==null?v:(v?'> ':'≤ ')+x.split)+': '+fmt(x.rates[i])).join(' vs ')+' ppm/bather-hour').join('; ')+'. Not causal.':'No reliable subgroup differences yet.')+'</p>'+
    fit.rows.slice(-4).reverse().map(r=>'<p>'+esc(SpaTime.input(r.start))+' · '+fmt(r.batherHours)+' bather-h · measured '+fmt(r.before)+' → '+fmt(r.after)+' ppm · added ≈'+fmt(r.additions)+' · background ≈'+fmt(r.background)+' · bathers ≈'+fmt(r.demand)+'</p>').join('')+
    [...new Set(fit.excluded.map(x=>x.reason))].map(reason=>'<small>'+esc(reason)+' · '+fit.excluded.filter(x=>x.reason===reason).length+'</small><br>').join('')+'</details>'+
    '<label>Next FC test (Mountain time)<input type="datetime-local"></label><label>Residual at test (ppm)<input type="number" step="0.1" inputmode="decimal" value="'+Number($('targetFc').value)+'"></label>'+
    '<button type="button" class="secondary">Check one dose</button><p role="status"></p>';
  const [clock,target]=box.querySelectorAll('input'),output=box.querySelector('[role=status]');
  box.oninput=()=>{output.textContent='';};
  box.querySelector('button').onclick=()=>{
   const time=Date.now(),current=activeEvents().filter(e=>modelTime(e)==null||modelTime(e)<=time),fc=fcProjection(current,time),product=productForRole('bleach');
   const next=SpaTime.parse(clock.value),limits=chartBounds('fc_ppm');
   const plan=postSoakPlan(current,fc,time,next,num(target.value),limits,product);
   const reserve=next>time&&next-time<=86400000&&!fc?.loadWatch?fcReserveAt(fc,next,limits.lower):null;
   const margin=reserve==null?'':' Without another dose: ≈'+fmt(Math.abs(reserve))+' ppm '+(reserve<0?'below':'above')+' the lower target at test.';
   output.textContent=(plan.reason??((plan.oz?'One dose of '+product.name+': ≈'+fmt(plan.oz)+' fl oz · '+fmt(plan.oz*2)+' tbsp · '+(plan.oz/8).toFixed(3)+' cup.':'No additional bleach projected.')+
    ' FC now ≈'+fmt(plan.current)+' → after mixing ≈'+fmt(plan.peak)+' ppm. Until test: bathers ≈'+fmt(plan.remaining)+' + background ≈'+fmt(plan.background)+' ppm. At test ≈'+fmt(plan.expected)+' ppm. Estimates only; follow the label and verify FC before use.'))+margin;
  };
 };
}
