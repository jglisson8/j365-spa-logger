const assert=require('node:assert/strict'),harness=require('../app-harness.cjs');
async function observeKnownIssues(){
 const observations=[];
 const sync=harness();sync.c.calls=[];
 sync.run('session={csrf:"isolated"};render=()=>{};syncMonth=async month=>{calls.push(month);if(calls.length===1)await new Promise(resolve=>release=resolve)}');
 const first=sync.run('syncMonths(["2026-10"])'),second=sync.run('syncMonths(["2026-11"])');await Promise.resolve();sync.c.release();await Promise.all([first,second]);
 const syncObserved={uploadedMonths:Array.from(sync.c.calls),reported:sync.element('syncState').textContent};
 observations.push({id:'sync-during-upload',violation:syncObserved.uploadedMonths.length!==2,observed:syncObserved});

 const {guestPublicEvent}=await import('../../worker/j365-worker-v4.mjs'),roles=harness();
 const jets={id:'qa-role-jets',type:'maintenance',activity:'custom',custom_activity:'Standalone jets',timestamp:'2026-11-23T12:00',exposure:{kind:'jets',duration_minutes:20,air_on:true,aeration_seat_capacity:4,aerating_seats:1}};
 const active={id:'qa-role-active',type:'maintenance',activity:'custom',timestamp:'2026-11-23T12:00',aeration_session:{state:'started',air_on:true,aerating_seats:4,aeration_seat_capacity:4}};
 const removal={id:'qa-role-remove',type:'note',timestamp:'2026-11-23T12:00',tablet_dispenser:{schema_version:1,session_id:'qa-role-load',action:'removed'}};
 roles.c.owner=jets;roles.c.guest=guestPublicEvent(jets);roles.c.active=active;roles.c.guestActive=guestPublicEvent(active);roles.c.removal=removal;
 const parity=JSON.parse(roles.run('JSON.stringify({ownerSeatMinutes:aerationMetrics(owner).seatMinutes,guestSeatMinutes:aerationMetrics(guest).seatMinutes,previewSeatMinutes:aerationMetrics(guestPracticeEvent(owner)).seatMinutes,activeOwner:aerationSessionStart(active),activeGuest:aerationSessionStart(guestActive),activePreview:aerationSessionStart(guestPracticeEvent(active)),previewTabletRemoval:!!guestPracticeEvent(removal).tablet_dispenser})'));
 observations.push({id:'guest-model-input-parity',violation:parity.ownerSeatMinutes!==parity.guestSeatMinutes||!parity.activeGuest||!parity.activePreview||!parity.previewTabletRemoval,observed:parity});

 const bytes='[{broken',storage=new Map([['j365_spa_events_v2',bytes]]),corrupt=harness(storage);
 const corruption={readAsEmpty:corrupt.run('read().length===0')};
 try{corrupt.run('write(merge(read(),[{id:"qa-new",type:"note",timestamp:"2026-11-23T12:00"}]))');}catch(e){assert.equal(e.code,'HISTORY_RECOVERY');}corruption.originalBytesLost=storage.get('j365_spa_events_v2')!==bytes;
 observations.push({id:'corrupt-local-history',violation:corruption.readAsEmpty&&corruption.originalBytesLost,observed:corruption});

 const state=harness(),now=Date.parse('2026-11-23T19:00:00-07:00');state.c.Date=class extends Date{constructor(...a){super(...(a.length?a:[now]))}static now(){return now}};
 state.c.rows=[{id:'qa-state-fill',type:'water_change',timestamp:'2026-11-01T08:00',full:true,gallons:395,new_fill_cycle_id:'qa-state-fill'},state.run('confirmedTabletEvent("qa-state-fill")')];
 const status=state.run('(()=>{const base=balanceProjectionWithoutTablets(rows,"ph"),p=balanceProjection(rows,"ph");return {baseReasonPreserved:p.status===base.status,reportedKind:p.forecast_kind,numeric:Number.isFinite(p.current)}})()');
 observations.push({id:'overwritten-forecast-status',violation:!status.baseReasonPreserved&&!status.numeric,observed:JSON.parse(JSON.stringify(status))});

 const perf=harness(),start=Date.parse('2026-11-01T08:00Z');perf.c.now=start+8*3600000;perf.c.Date=class extends Date{constructor(...a){super(...(a.length?a:[perf.c.now]))}static now(){return perf.c.now}};
 perf.c.rows=[{id:'qa-perf-fill',type:'water_change',timestamp:new Date(start).toISOString(),full:true,gallons:395,new_fill_cycle_id:'qa-perf-fill',starting_cya_ppm:30,starting_borates_ppm:40},...Array.from({length:6},(_,i)=>({id:'qa-perf-'+i,type:'chemistry',fill_cycle_id:'qa-perf-fill',timestamp:new Date(start+(i+1)*3600000).toISOString(),ph:7.3+i*.001,ta_ppm:100,fc_ppm:5*Math.exp(-.01*i)}))];
 perf.run('rebuilds=0;const before=buildParameterFramework;buildParameterFramework=function(...args){rebuilds++;return before(...args)};uiPerformanceRun(()=>actionContext(rows,now))');
 const rebuilding={readings:6,frameworkBuilds:perf.c.rebuilds};observations.push({id:'repeated-framework-builds',violation:rebuilding.frameworkBuilds>2,observed:rebuilding});
 return observations;
}
function assessKnownIssues(observations,registry){
 const ids=new Set(observations.map(r=>r.id));assert.equal(ids.size,observations.length,'Duplicate issue reproducer');assert.equal(new Set(registry.map(r=>r.id)).size,registry.length,'Duplicate known-issue allowance');for(const entry of registry)assert.ok(ids.has(entry.id),'Stale known-issue allowance '+entry.id);
 return observations.map(row=>{
  const allowance=registry.find(r=>r.id===row.id);
  if(allowance){assert.ok(row.violation,'Issue resolved: remove allowance and promote to passing contract: '+row.id);assert.deepEqual(row.observed,allowance.observed,'Known issue changed unexpectedly: '+row.id);assert.ok(allowance.phase&&allowance.reason?.length>=30,'Known issue needs a scoped explanation');}
  else assert.equal(row.violation,false,'Unacknowledged regression: '+row.id);
  return {...row,status:allowance?'known_failure':'pass',phase:allowance?.phase??null};
 });
}
module.exports={observeKnownIssues,assessKnownIssues};
