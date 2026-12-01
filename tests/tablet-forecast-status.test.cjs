const assert=require('node:assert/strict'),harness=require('./app-harness.cjs');
const h=harness(),now=Date.parse('2026-11-23T19:00:00-07:00');
h.c.Date=class extends Date{constructor(...a){super(...(a.length?a:[now]))}static now(){return now}};
h.c.rows=[{id:'status-fill',type:'water_change',full:true,timestamp:'2026-11-01T08:00',gallons:395,new_fill_cycle_id:'status-fill'},h.run('confirmedTabletEvent("status-fill")')];
const original=JSON.stringify(h.c.rows);
// Reproduce the actual no-pH-baseline failure, not just a synthetic wrapper.
const base=h.run('balanceProjectionWithoutTablets(rows,"ph")'),wrapped=h.run('balanceProjection(rows,"ph")');
assert.equal(wrapped.status,base.status,'A missing reading must not be relabelled as an available tablet scenario');
assert.equal(wrapped.forecast_kind,'unsupported');assert.ok(wrapped.tablet_context);
assert.match(h.run('forecastSummary(balanceProjection(rows,"ph"))'),/timed pH sample/);
// Exercise each layer independently so future base failure states keep their
// precise reason, bounds, history, dose estimates and interruption metadata.
for(const key of ['fc_ppm','ph','ta_ppm'])for(const state of [
 {status:'A timed sample is needed',current:null,points:[]},
 {status:'Insufficient decay calibration',forecast_kind:'unsupported',kind:'insufficient_decay',current:null,points:[{t:now-1000,v:0,kind:'measured'}],theoretical_doses:[{v:5.3,delta_ppm:5.3}]},
 {status:'Unidentified treatment blocks prediction',forecast_kind:'unsupported',blocked:true,current:null,interruption:{reason:'unsupported_addition',message:'Correct this logged product'},points:[{t:now-1000,v:7.4,kind:'measured'}]},
 {status:'Partial acid endpoint cannot be resolved',forecast_kind:'unsupported',current:null,pendingAcid:true,conditionalBound:{value:7.5},points:[{t:now-1000,v:8,kind:'measured_bound'}]},
 {status:'Supported range limit reached',forecast_kind:'unsupported',current:null,blocked:true,ph_model_limit:{value:9,at:now-1},points:[{t:now-1000,v:7.4,kind:'measured'}]}
]){
 h.c.baseState=state;h.c.key=key;
 const p=h.run('(()=>{const before=fcProjectionCore,balance=balanceProjectionWithoutTablets;try{fcProjectionCore=()=>baseState;balanceProjectionWithoutTablets=()=>baseState;return key==="fc_ppm"?tabletFcProjection(rows,Date.now()):tabletBalanceProjection(rows,key,Date.now())}finally{fcProjectionCore=before;balanceProjectionWithoutTablets=balance}})()');
 for(const field of Object.keys(state))assert.deepEqual(JSON.parse(JSON.stringify(p[field])),state[field],key+' preserves '+field);
 assert.equal(p.forecast_kind,'unsupported');assert.equal(p.scenario_current,undefined);assert.ok(p.tablet_context);
}
assert.equal(JSON.stringify(h.c.rows),original);
console.log('PASS: FC/pH/TA tablet context preserves missing-baseline, insufficient-decay, blocked-addition, partial-acid and model-limit reasons/history; no fabricated scenario or data changes');
