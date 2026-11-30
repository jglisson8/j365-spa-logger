const assert=require('node:assert/strict'),journeys=require('./fixtures/forecast-journeys.cjs'),harness=require('./app-harness.cjs'),{captureForecast,normalize}=require('./qa/forecast-snapshot.cjs');
function capture(journey,events){
 const original=JSON.stringify(events),h=harness(new Map([['j365_spa_events_v2',original]])),now=Date.parse(journey.now);h.c.now=now;h.c.Date=class extends Date{constructor(...a){super(...(a.length?a:[now]))}static now(){return now}};h.c.rows=h.run('activeEvents()');
 for(const [id,value]of Object.entries({fcMinimum:'1',fcTarget:'5',fcUpperThreshold:'10',phLowerThreshold:'7.2',phUpperThreshold:'7.8',taLowerThreshold:'100',taUpperThreshold:'150'}))h.element(id).value=value;
 const result={cya:normalize(h.run('calculatedCya(rows,localNow())'))};for(const key of ['fc_ppm','ph','ta_ppm']){
  h.c.key=key;const p=h.run('key==="fc_ppm"?fcProjection(rows,now):balanceProjection(rows,key,now)'),api=h.run('({time:modelTime,value:chartProjectionValue,band:historicalForecastBand,soakRange:phSoakRange,taRange:taSourceRangeAt,fcWindow:fcUncertainty,phWindow:phUncertainty,taWindow:taUncertainty,threshold:chartThresholdSummary,bounds:chartBounds})');
  result[key]=normalize({current:p.current,points:p.points?.map(p=>({time:p.t,value:p.v,kind:p.kind,event_id:p.event_id})),forecast:captureForecast(p,key,events,now,api)});
 }
 assert.equal(h.run('JSON.stringify(read())'),original,'Model inspection must not mutate any role history');return result;
}
(async()=>{
 const {guestPublicEvent}=await import('../worker/j365-worker-v4.mjs'),preview=harness();
 for(const journey of journeys){
  const owner=capture(journey,journey.events),guest=capture(journey,journey.events.map(guestPublicEvent));preview.c.records=structuredClone(journey.events);
  const practice=capture(journey,preview.run('records.map(guestPracticeEvent)'));
  assert.deepEqual(guest,owner,journey.id+' guest API must preserve supported model inputs');
  assert.deepEqual(practice,owner,journey.id+' preview must preserve supported model inputs');
 }
 console.log('PASS: all acceptance journeys produce equivalent owner/guest/preview FC/pH/TA trajectories with aligned settings; aeration/lifecycle gaps remain explicitly tracked known failures');
})().catch(error=>{console.error(error);process.exitCode=1});
