// One fixed, as-of projection: never refit with information from the future.
function normalize(value){
 if(value==null)return null;
 if(typeof value==='number')return Number.isFinite(value)?value:String(value);
 if(Array.isArray(value))return Array.from(value,normalize);
 if(typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[k,normalize(value[k])]));
 return value;
}
function captureForecast(p,key,events,now,api){
 const anchor=p.t??p.points?.[0]?.t;
 const fixedTimes=new Set([0,1,6,24,72,168,336].map(h=>now+h*3600000)),times=new Set(fixedTimes),windows=new Map();
 const pick=(obj,keys)=>Object.fromEntries(keys.map(k=>[k,obj?.[k]]));
 const windowAt=(time,value)=>{
  if(!windows.has(time)){
   const projection={...p,current:value};
   const window=key==='fc_ppm'?api.fcWindow(projection,events,time):key==='ph'?api.phWindow(projection,events,time):api.taWindow(projection,events,time);
   windows.set(time,pick(window,['version','ready','status','label','current_band','lower','upper','earliest','latest','central','calibrated','coverage_goal','lower_supported','upper_supported','threshold','limit','horizon','no_cross_fraction']));
  }
  return windows.get(time);
 };
 const limits=api.bounds(key),crossing=side=>{
  if(p.tablet_context)return {state:'not_modeled',time:null};
  const initial=api.value(p,now);if(!Number.isFinite(initial))return {state:'unavailable',time:null};
  const crossed=v=>side==='lower'?v<=limits.lower:v>=limits.upper;
  if(crossed(initial))return {state:'already_reached',time:now};
  const stop=Math.min(now+14*86400000,p.kind==='balance'?p.horizon??now:Infinity,p.forecast_stop??Infinity);let previous=now;
  for(let time=Math.min(now+3600000,stop);time>previous;time=Math.min(time+3600000,stop)){
   const value=api.value(p,time);if(!Number.isFinite(value))return {state:'support_ended',time:null};
   if(crossed(value)){let lo=previous,hi=time;for(let j=0;j<32;j++){const mid=(lo+hi)/2,v=api.value(p,mid);if(!Number.isFinite(v)||crossed(v))hi=mid;else lo=mid;}return {state:'crossing',time:hi};}previous=time;
  }
  return {state:'not_reached_in_window',time:null};
 };
 const boundary=t=>{if(Number.isFinite(t))for(const delta of [-1,0,1])times.add(t+delta);};
 for(const t of [anchor,p.horizon,p.supported_until,p.forecast_stop,p.ph_model_limit?.at])boundary(t);
 for(const point of p.points??[])boundary(point.t);
 for(const e of events){
  const t=api.time(e);if(!Number.isFinite(t)||!Number.isFinite(anchor)||t<anchor||t>now)continue;
  if(['chemical_addition','soak','water_change','water_top_off'].includes(e.type)||e.exposure||e.aeration_session){boundary(t);const minutes=e.exposure?.duration_minutes??(e.type==='soak'?e.duration_minutes:null);if(Number.isFinite(minutes))boundary(Math.min(now,t+minutes*60000));}
 }
 const samples=[...times].filter(Number.isFinite).sort((a,b)=>a-b).map(time=>{
  const before=Number.isFinite(anchor)&&time<anchor;
  const value=before||!Number.isFinite(anchor)?null:api.value(p,time)??null;
  if(value!==null&&!Number.isFinite(value))throw Error('Non-finite '+key+' forecast at '+time);
  const limit=p.ph_model_limit&&time>=p.ph_model_limit.at?p.ph_model_limit:null;
  const availability=before?'before_anchor':Number.isFinite(value)?'estimate':limit?'model_limit':'unavailable';
  const range=Number.isFinite(value)?p.soak_scenarios?api.soakRange(p,time):key==='ta_ppm'?api.taRange(p,time):api.band(p,time):null;
  return {time,value,availability,range,uncertainty:fixedTimes.has(time)&&Number.isFinite(value)?windowAt(time,value):null,extended:Number.isFinite(value)&&time>(p.supported_until??p.horizon??Infinity),model_limit:limit};
 });
 return normalize({version:2,samples,
  availability:{kind:p.forecast_kind??p.kind??'unsupported',blocked:!!p.blocked,awaiting_bound:!!p.awaitingBound,pending_acid:p.pendingAcid,gaps:p.gaps,model_limit:p.ph_model_limit,forecast_stop:p.forecast_stop,reason:p.interruption?.reason??p.status??'',tablet_active:p.tablet_context?.active},
  support:{anchor,horizon:p.horizon,supported_until:p.supported_until},
  threshold:{crossing:p.cross,range:p.range,description:api.threshold(p,key,now),limits,curve_crossings:{lower:crossing('lower'),upper:crossing('upper')}},
  uncertainty:windowAt(now,p.current)});
}
module.exports={captureForecast,normalize};
