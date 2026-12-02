const assert=require('node:assert/strict'),journeys=require('./fixtures/forecast-journeys.cjs'),harness=require('./app-harness.cjs'),{captureForecast,normalize}=require('./qa/forecast-snapshot.cjs');
function capture(journey,events,settings){
 const original=JSON.stringify(events),h=harness(new Map([['j365_spa_events_v2',original]])),now=Date.parse(journey.now);h.c.now=now;h.c.Date=class extends Date{constructor(...a){super(...(a.length?a:[now]))}static now(){return now}};h.c.rows=h.run('activeEvents()');
 for(const [id,value]of Object.entries({fcMinimum:'1',fcTarget:'5',fcUpperThreshold:'10',phLowerThreshold:'7.2',phUpperThreshold:'7.8',taLowerThreshold:'100',taUpperThreshold:'150'}))h.element(id).value=value;
 if(settings){h.c.settings=settings;h.run('config=settings');}
 const result={cya:normalize(h.run('calculatedCya(rows,localNow())'))};for(const key of ['fc_ppm','ph','ta_ppm']){
  h.c.key=key;const p=h.run('key==="fc_ppm"?fcProjection(rows,now):balanceProjection(rows,key,now)'),api=h.run('({time:modelTime,value:chartProjectionValue,band:historicalForecastBand,soakRange:phSoakRange,taRange:taSourceRangeAt,fcWindow:fcUncertainty,phWindow:phUncertainty,taWindow:taUncertainty,threshold:chartThresholdSummary,bounds:chartBounds})');
  result[key]=normalize({current:p.current,points:p.points?.map(p=>({time:p.t,value:p.v,kind:p.kind,event_id:p.event_id})),forecast:captureForecast(p,key,events,now,api)});
  const window=key==='fc_ppm'?api.fcWindow(p,events,now):key==='ph'?api.phWindow(p,events,now):api.taWindow(p,events,now);result[key].rangeLearning=normalize(window?.learning?{checks:window.learning.checks,scale:window.learning.scale}:null);
 }
 assert.equal(h.run('JSON.stringify(read())'),original,'Model inspection must not mutate any role history');return result;
}
(async()=>{
 const {guestPublicEvent}=await import('../worker/j365-worker-v4.mjs'),preview=harness();
 const base=journeys.find(j=>j.id==='steady-water'),fill=base.events.find(e=>e.full),seat=(id,extra)=>({id,type:'maintenance',activity:'custom',custom_activity:'Standalone jets',timestamp:'2026-11-10T16:05',fill_cycle_id:fill.id,...extra});
 const contexts=[
  {id:'one-seat-jets',events:[seat('parity-one-seat',{exposure:{kind:'jets',duration_minutes:8,air_on:true,aerating_seats:1,aeration_seat_capacity:4,air_on_minutes:6}})]},
  {id:'four-seat-jets',events:[seat('parity-four-seat',{exposure:{kind:'jets',duration_minutes:8,air_on:true,aerating_seats:4,aeration_seat_capacity:4}})]},
  {id:'active-jets',events:[seat('parity-active',{aeration_session:{state:'started',air_on:true,aerating_seats:2,aeration_seat_capacity:4,intended_minutes:20}})]},
  {id:'mixed-soak',events:[{id:'parity-mixed',type:'soak',timestamp:'2026-11-10T16:05',fill_cycle_id:fill.id,bathers:1,duration_minutes:8,showered:true,jet_air_use:'mixed',aerating_seats:.5,aeration_seat_capacity:4,air_on_minutes:6}]},
  {id:'legacy-jets',events:[seat('parity-legacy',{exposure:{kind:'jets',duration_minutes:8,air_on:true}})]},
  {id:'water-only-jets',events:[seat('parity-water',{exposure:{kind:'jets',duration_minutes:8,air_on:false,aerating_seats:0,aeration_seat_capacity:4}})]},
  ...['removed','exhausted'].map(action=>({id:'tablet-'+action,events:[{id:'parity-tablets',type:'chemical_addition',timestamp:'2026-11-10T15:00',fill_cycle_id:fill.id,product:'GLB 1-inch trichlor tablets',amount:4,unit:'tablets',tablet_dispenser:{schema_version:1,action:'start',tablet_mass_g:14.1747615625,purity_percent:99,available_chlorine_percent:90}},{id:'parity-'+action,type:'note',timestamp:'2026-11-10T16:10',fill_cycle_id:fill.id,tablet_dispenser:{schema_version:1,session_id:'parity-tablets',action,dissolved_mass_g:15}}]})),
  {id:'cross-fill-active-jets',events:[seat('parity-old-active',{timestamp:'2026-11-10T15:50',aeration_session:{state:'started',air_on:true,aerating_seats:4,aeration_seat_capacity:4}}),{id:'parity-new-fill',type:'water_change',timestamp:'2026-11-10T16:00',full:true,gallons:395,new_fill_cycle_id:'parity-new-fill',starting_cya_ppm:0,starting_borates_ppm:0},{id:'parity-new-test',type:'chemistry',timestamp:'2026-11-10T16:00',fill_cycle_id:'parity-new-fill',fc_ppm:1,ph:7.4,ta_ppm:150}]}
 ].map(c=>({...base,id:c.id,events:[...base.events,...c.events]}));
 const settings={schema_version:2,spa:{model:'Jacuzzi J-365',volume_gallons:395},refill_settings:{seats:6,standalone_seats:3,acid_max_minutes:90,cya:25,borates:35},source_water:{schema_version:1,mode:'average'},targets:{cya_ppm:25,borates_ppm:35}};
 preview.c.settings=settings;const sharedSettings=preview.run('GuestModelContext.config(settings)');
 for(const journey of [...journeys,...contexts]){
  const owner=capture(journey,journey.events,settings),guest=capture(journey,journey.events.map(guestPublicEvent),sharedSettings);preview.c.records=structuredClone(journey.events);
  const practice=capture(journey,preview.run('records.map(guestPracticeEvent)'),sharedSettings);
  if(journey.learningChecks!=null){
   // Private frozen reviews were never part of guest disclosure. Preserve
   // exact central forecasts, events and crossing calculations, while checking
   // that absence of validation history retains a wider/default guest range.
   assert.ok(journey.events.map(guestPublicEvent).every(e=>e.forecast_review===undefined));
   const central=result=>Object.fromEntries(['fc_ppm','ph','ta_ppm'].map(key=>[key,{current:result[key].current,points:result[key].points,curve:result[key].forecast.samples.map(x=>[x.time,x.value,x.availability]),support:result[key].forecast.support,threshold:result[key].forecast.threshold}]));
   assert.deepEqual(central(guest),central(owner),'Private range learning must not change guest central forecasts');
   assert.deepEqual(central(practice),central(owner),'Preview central forecasts stay identical');
   for(const key of ['fc_ppm','ph','ta_ppm']){assert.equal(guest[key].rangeLearning.scale,1,'Guests retain default variability without private validation');assert.equal(guest[key].rangeLearning.checks,0);assert.ok(owner[key].rangeLearning.scale<1,'Only the owner uses the private consistent check');}
  }else{
   assert.deepEqual(guest,owner,journey.id+' guest API must preserve supported model inputs');
   assert.deepEqual(practice,owner,journey.id+' preview must preserve supported model inputs');
  }
 }
 console.log('PASS: acceptance + aeration/lifecycle/cross-fill journeys have matching owner/guest/preview FC/pH/TA/CYA and future trajectories, including custom seat settings');
})().catch(error=>{console.error(error);process.exitCode=1});
