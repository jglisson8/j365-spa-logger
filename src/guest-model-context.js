// One disclosure contract for the server and owner preview. Pure, no storage,
// network, roles or write permissions. Never copy arbitrary nested objects.
const GuestModelContext=(()=>{
 const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
 const isDrain=e=>e.type==='maintenance'&&e.activity==='custom'&&e.spa_drained===true;
 const isService=e=>e.type==='maintenance'&&e.activity==='custom'&&['offline','online'].includes(e.spa_service);
 // Closing a filled tub isn't a chemistry boundary. Only a later return,
 // drain or new full fill ends it. A tied closure wins over a return.
 function filledOutAt(events,at,time){
  let closed=null,start,end,reset;
  for(const e of events){
   const boundary=isDrain(e)||(e.type==='water_change'&&e.full);
   if(!boundary&&!isService(e))continue;
   const t=time(e);if(t==null||!(t<=at))continue;
   if(boundary){if(reset==null||t>reset)reset=t;}
   else if(e.spa_service==='online'){if(end==null||t>end)end=t;}
   else if(start==null||t>start){closed=e;start=t;}
  }
  return closed&&(reset==null||start>reset)&&(end==null||start>=end)?closed:null;
 }
 // Compare effective records, not insertion order. A simultaneous full fill wins.
 function drainedAt(events,at,time){
  let drain=null,start,end;
  for(const e of events){
   const full=e.type==='water_change'&&e.full;
   if(!full&&!isDrain(e))continue;
   const t=time(e);if(t==null||!(t<=at))continue;
   if(full){if(end==null||end<t)end=t;}
   else if(start==null||start<t){drain=e;start=t;}
  }
  return end==null||start>end?drain:null;
 }
 const pick=(value,keys)=>Object.fromEntries(object(value)?keys.filter(k=>['string','number','boolean'].includes(typeof value[k])&&(typeof value[k]!=='number'||Number.isFinite(value[k]))).map(k=>[k,value[k]]):[]);
 const bounds=v=>pick(v,['operator','value','minimum','maximum']);
 const profile=p=>{
  const safe=pick(p,['schema_version','id','revision','name','manufacturer','family','form','legacy_reference','legacy_name','archived']);
  if(object(p?.concentration))safe.concentration=pick(p.concentration,['value','basis']);
  if(object(p?.density))safe.density=pick(p.density,['mode','value','unit','mass','mass_unit','volume','volume_unit']);return safe;
 };
 const seatFields=['aeration_seat_capacity','aerating_seats','air_on_minutes'];
 function event(e){
  const v=pick(e,['id','schema_version','app_version','type','timestamp','timestamp_instant','time_zone','utc_offset_minutes','date_precision','created_at','updated_at','fill_cycle_id','fc_ppm','cc_ppm','ph','ta_ppm','ch_ppm','cya_ppm','borates_ppm','temperature_f','acid_demand_drops','acid_demand_target_ph','bathers','duration_minutes','showered','jet_air_use',...seatFields,'aeration_session_id','product','product_id','product_revision','amount','unit','strength_percent','purity_percent','circulation_minutes','activity','filter_set','full','gallons','new_fill_cycle_id','starting_cya_ppm','starting_borates_ppm','cya_baseline_ppm','borates_baseline_ppm','water_source','softened','water_appearance','water_odor','cover_condition','cover_open_minutes','measurement_method','test_kit','test_before_dose_id','source_test_id','product_strength']);
  if(e.type==='note'&&object(e.operating_condition)){
   const {key,value}=e.operating_condition;
   if((key==='uv_enabled'||key==='circulation_enabled')&&typeof value==='boolean'||
      key==='temperature_f'&&Number.isFinite(value)&&value>=32&&value<=120||
      key==='filtration'&&typeof value==='string'&&/^[A-Z0-9][A-Z0-9 ._-]{0,23}$/.test(value))v.operating_condition={key,value};
  }
  if(object(e.product_profile))v.product_profile=profile(e.product_profile);
  if(object(e.ph_bounds))v.ph_bounds=bounds(e.ph_bounds);
  if(object(e.tablet_dispenser))v.tablet_dispenser=pick(e.tablet_dispenser,['schema_version','action','session_id','method','tablet_mass_g','available_chlorine_percent','purity_percent','dissolved_mass_g','bleach_ends_dispensing','confirmed_active_at']);
  if(object(e.exposure))v.exposure=pick(e.exposure,['kind','duration_minutes','ended_at','ended_at_instant','sunlight','air_on',...seatFields]);
  if(object(e.aeration_session))v.aeration_session=pick(e.aeration_session,['state','air_on','intended_minutes',...seatFields]);
  if(object(e.guest_actor))v.guest_actor=pick(e.guest_actor,['user_id','login','label','auth_type','grant_id']);
  if(object(e.measurement_sources))v.measurement_sources=pick(e.measurement_sources,['fc_ppm','ph','ta_ppm','cc_ppm','ch_ppm','cya_ppm','borates_ppm']);
  if(object(e.interval_confirmation))v.interval_confirmation=pick(e.interval_confirmation,['from_test_id','no_intervening_activity']);
  if(object(e.strip_observations))v.strip_observations={...pick(e.strip_observations,['schema_version','profile_id','product']),readings:Object.fromEntries(['fc_ppm','ph','ta_ppm'].filter(k=>object(e.strip_observations.readings?.[k])).map(k=>[k,pick(e.strip_observations.readings[k],['choice','minimum','maximum','working','censored','comparison_count','correction_applied'])]))};
  if(object(e.weather_context))v.weather_context={...pick(e.weather_context,['source','data_kind','retrieved_at','issued_at']),location:pick(e.weather_context.location,['latitude','longitude','site_elevation_ft','grid_elevation_ft','time_zone']),hours:(Array.isArray(e.weather_context.hours)?e.weather_context.hours:[]).map(h=>pick(h,['start','end','temperature_f','humidity_percent','wind_m_s','retrieved_at','issued_at','data_kind']))};
  if(e.type==='water_top_off')Object.assign(v,pick(e,['top_off_reason','measurement_water_level','volume_estimated']));
  if(['water_change','water_top_off'].includes(e.type)&&object(e.source_chemistry))v.source_chemistry=pick(e.source_chemistry,['fc_ppm','ta_ppm','ph','ch_ppm']);
  if(e.type==='water_top_off'&&object(e.evaporation_settings))v.evaporation_settings=pick(e.evaporation_settings,['area_sq_ft','air_temperature_f','humidity_percent','air_speed_m_s','covered_fraction','post_dose_minutes','wind_shelter_factor']);
  if(e.measurement_context==='initial_fill_before_balancing')v.measurement_context=e.measurement_context;
  if(object(e.calculation)){
   v.calculation=pick(e.calculation,['volume_gallons','suggested_amount','unit','measurement_timestamp','target_fc_ppm','target_ph']);
   if(object(e.calculation.source_measurements)){v.calculation.source_measurements=pick(e.calculation.source_measurements,['fc_ppm','ph','ta_ppm','acid_demand_drops','acid_demand_target_ph']);if(object(e.calculation.source_measurements.ph_bounds))v.calculation.source_measurements.ph_bounds=bounds(e.calculation.source_measurements.ph_bounds);}
   if(object(e.calculation.acid_response_correction))v.calculation.acid_response_correction=pick(e.calculation.acid_response_correction,['factor','count','provisional','reference_mass_grams','corrected_mass_grams','source','test_id','product_key','dose_timestamp','evidence_cutoff','version']);
  }
  // Custom user-written service strings remain private. The recognized jets
  // activity is a model input, not free-form notes or repair/audit history.
  if(e.type==='maintenance'&&e.custom_activity==='Standalone jets')v.custom_activity='Standalone jets';
  if(isDrain(e))v.spa_drained=true;
  if(isService(e))v.spa_service=e.spa_service;
  if(object(e.historical))v.historical=pick(e.historical,['status','import_id','exclude_from_training']);return v;
 }
 function config(c){
  const v=pick(c,['schema_version','current_fill_cycle_id']);v.spa=pick(c?.spa,['model','volume_gallons']);
  v.targets=pick(c?.targets,['fc_target_ppm','guest_fc_target_ppm','guest_ph_target','ph_post_adjustment_min','ph_post_adjustment_max','cya_ppm','borates_ppm']);
  v.chemicals=pick(c?.chemicals,['bleach_strength_percent']);
  if(object(c?.source_water))v.source_water=pick(c.source_water,['schema_version','mode']);
  if(object(c?.refill_settings))v.refill_settings=pick(c.refill_settings,['cya','borates','post_acid_low','post_acid_high','seats','standalone_seats','acid_max_minutes']);return v;
 }
 return Object.freeze({event,profile,config,isDrain,drainedAt,isService,filledOutAt});
})();
