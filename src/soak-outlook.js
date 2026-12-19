// Follow the logged curve: book the whole demand at entry and decay the residual.
function soakDemand(fit,count,minutes,showered){
 return count*(minutes*fit.rate+(showered?0:fit.entry));
}
function soakScenario(p,start,count,showered,lower){
 const fit=p?.soakFit,k=p?.points?.at(-1)?.k??p?.model?.k;
 if(p?.demandBalance||p?.recovery||p?.loadWatch||!Number.isFinite(start)||!Number.isFinite(p?.current)||p.blocked||p.tablet_context?.active||
    p.strip_scenarios||!Number.isFinite(fit?.rate)||fit.rate<=0||!Number.isFinite(fit.entry)||fit.entry<0||
    !(k>0)||!Number.isFinite(k)||!(lower>0)||!Number.isInteger(count)||count<1||count>6)return null;
 const before=chartProjectionValue(p,start);
 if(!Number.isFinite(before))return null;
 function residual(minutes,later=0){
  const base=chartProjectionValue(p,start+(minutes+later)*60000);
  if(!Number.isFinite(base))return null;
  let loss=soakDemand(fit,count,minutes,showered)*Math.exp(-k*(minutes+later)/60);
  if(later&&p.delayed?.ready){
   const tail=selectDelayedFit(p.delayed,showered);
   loss+=delayedDemandLoss(tail.rate*count*minutes,tail.tau,k,later/60);
  }
  return Math.max(0,base-loss);
 }
 function crossing(){
  if(residual(0)<=lower)return 0;
  let lo=0,hi=120;
  if(residual(hi)>lower)return Infinity;
  for(let i=0;i<20;i++){
   const mid=(lo+hi)/2,v=residual(mid);
   if(v==null||v<=lower)hi=mid;else lo=mid;
  }
  return residual(hi)==null?null:hi;
 }
 return {before,residual,crossing,extended:m=>start+m*60000>(p.supported_until??p.horizon??Infinity)};
}
function soakCapacityText(s){
 const n=s?.crossing();
 if(n==null)return 'Unavailable';
 const label=n===0?'At entry':n===Infinity?'>120 min':n<1?'<1 min':'≈'+Math.round(n)+' min';
 return label+(s.extended(Math.min(n,120))?'*':'');
}
function soakForecastAvailable(c,p){
 return !p?.demandBalance&&!p?.recovery&&!p?.loadWatch&&c.facts.fc_ppm?.id&&!c.facts.fc_ppm.guidance_hold&&!c.aerationActive&&Number.isFinite(p?.current);
}
function soakRangeNotice(value,{lower,upper}){
 return value>upper?'FC above '+upper+' ppm':value<=lower?'FC '+(value===lower?'at':'below')+' '+lower+' ppm':'';
}
function addSoakPlanner(outlook,c,p,times){
 if(!soakForecastAvailable(c,p))return;
 const lower=c.limits.fc_ppm.lower,solo=soakScenario(p,c.now,1,true,lower);
 if(!solo)return;
 const notice=soakRangeNotice(solo.before,c.limits.fc_ppm);
 const warning=notice?notice+' now':c.fcTestHigh?'Last FC test high':'';
 const details=document.createElement('details');
 details.id='soakPlanner';
 details.innerHTML='<summary>Soak outlook · '+esc(warning||soakCapacityText(solo)+' solo, showered to '+lower+' ppm')+'</summary>'+
  (warning?'<p class="soak-warning">'+esc(warning)+'. Retest before use.</p>':'')+
  '<label>Start (MT)<select><option value="0">Now</option>'+
  times.map(([day,t])=>'<option value="'+t+'">'+esc(day+' · '+SpaTime.format(t,{hour:'numeric'}))+'</option>').join('')+
  '<option value="custom">Choose time…</option></select></label><input type="datetime-local" aria-label="Planned start in Mountain Time" hidden><label class="inline"><input type="checkbox" checked> Showered beforehand</label>'+
  '<div aria-live="polite"></div><small>Chlorine demand only, not a recommended soak time. Test before use. * Extrapolated</small>';
 const clock=details.querySelector('select'),custom=details.querySelector('[type=datetime-local]'),shower=details.querySelector('[type=checkbox]'),result=details.querySelector('div');
 const title=details.querySelector('summary'),collapsed=title.textContent;
 custom.min=SpaTime.input(c.now);custom.max=SpaTime.input(c.now+7*86400000);
 custom.value=SpaTime.input(times[0][1]);
 const update=()=>{
  custom.hidden=clock.value!=='custom';
  const start=custom.hidden?Number(clock.value)||Date.now():SpaTime.parse(custom.value);
  const first=soakScenario(p,start,1,shower.checked,lower);
  if(!first||start>c.now+7*86400000||(clock.value!=='0'&&start<Date.now())){
   result.textContent='Choose a time in the next 7 days with an FC forecast.';return;
  }
  if(first.before<=lower){result.textContent='FC expected at or below '+lower+' ppm at the start.';return;}
  const high=clock.value!=='0'&&first.before>c.limits.fc_ppm.upper;
  result.innerHTML='Time to '+lower+' ppm FC · starting ≈'+first.before.toFixed(1)+' ppm'+(first.extended(0)?'*':'')+
   (high?'<p class="soak-warning">Above '+c.limits.fc_ppm.upper+' ppm at the start.</p>':'')+
   '<div class="party-times">'+[1,2,4].map(n=>'<span data-party="'+n+'">'+n+(n===1?' person':' people')+'<b>'+
    esc(soakCapacityText(soakScenario(p,start,n,shower.checked,lower)))+'</b></span>').join('')+'</div>';
 };
 function reveal(){
  update();
  const bottom=document.querySelector('.tabs')?.getBoundingClientRect().top;
  if(bottom>0&&details.getBoundingClientRect().bottom>bottom)details.scrollIntoView?.({block:'center'});
 }
 details.addEventListener('change',reveal);
 let previousScroll;
 details.ontoggle=()=>{
  title.textContent=details.open?'Soak outlook':collapsed;
  if(details.open){previousScroll=window.scrollY;reveal();}
  else if(previousScroll!=null)window.scrollTo({top:previousScroll,behavior:'instant'});
 };
 outlook.append(details);
}
