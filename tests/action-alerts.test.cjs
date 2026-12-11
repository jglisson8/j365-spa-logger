const assert=require('node:assert/strict'),h=require('./app-harness.cjs')();
const fact=(value,extra={})=>({kind:'sample',value,lo:value,hi:value,...extra});
const context={fill:'alert-fill',facts:{fc_ppm:fact(.5),ph:{kind:'estimate',value:7.4,lo:7.4,hi:Infinity},ta_ppm:fact(79,{kind:'estimate'}),ch_ppm:fact(180),cc_ppm:fact(0)},limits:{fc_ppm:{lower:1,upper:10},ph:{lower:7.2,upper:7.8},ta_ppm:{lower:100,upper:150},ch_ppm:{lower:150,upper:250}},evidence:[],aerationIds:[]};
h.c.ctx=context;
const plan=h.run('buildActionPlan(ctx)');
assert.ok(plan.cards.some(c=>c.id.startsWith('balance')&&/TA below target/i.test(c.title)),'Low TA must not disappear behind unresolved pH');
assert.equal(plan.cards.filter(c=>c.id.startsWith('balance')).length,1);
assert.equal(plan.cards[0].id,'fc-low','Sanitizer priority is retained');
assert.match(h.run('JSON.stringify(actionAlerts(ctx))'),/TA below target/);
// Both the independent alert and one coordinated balancing card survive each
// pH state. The chemistry sequence is still selected by the existing planner.
for(const ph of [fact(7.4),fact(8),fact(7),{kind:'unknown',value:null},{kind:'sample',value:8,lo:8,hi:Infinity}]){
 h.c.ctx={...context,facts:{...context.facts,ph}};
 assert.ok(h.run('actionAlerts(ctx).some(a=>a.key==="ta_ppm"&&a.side==="low"&&!a.possible)'));
 assert.equal(h.run('buildActionPlan(ctx).cards.filter(c=>c.id.startsWith("balance")).length'),1);
}
const cases=[
 [fact(95,{kind:'estimate',lo:90,hi:110}),true,'low'],
 [fact(120,{kind:'estimate',lo:90,hi:160}),true,'outside'],
 [{kind:'unknown',value:null,lo:50,hi:50},null], // unsupported: never reuse stale bounds
 [{kind:'unknown',value:null,display_estimate:79,conditional:true},true,'low'],
 [fact(100),null],[fact(150),null],[fact(151),false,'high'],
 [fact(79,{lo:100,hi:70}),null]
];
for(const [ta,possible,side]of cases){h.c.ctx={...context,facts:{...context.facts,ta_ppm:ta}};const alert=h.run('actionAlerts(ctx).find(a=>a.key==="ta_ppm")');if(possible===null)assert.equal(alert,undefined);else{assert.equal(alert.possible,possible);assert.equal(alert.side,side);}}
// Threshold changes are used directly; no hard-coded TA targets.
h.c.ctx={...context,limits:{...context.limits,ta_ppm:{lower:60,upper:90}}};assert.equal(h.run('actionAlerts(ctx).some(a=>a.key==="ta_ppm")'),false);
h.c.ctx={...context,fcTestHigh:true,facts:{...context.facts,fc_ppm:fact(12)}};
assert.ok(h.run('actionAlerts(ctx).some(a=>a.key==="ta_ppm")'),'Treatment interference cannot hide the review alert');
assert.equal(h.run('buildActionPlan(ctx).cards.some(c=>c.id.startsWith("balance"))'),false,'The high-chlorine treatment hold remains');
// A deferred recommendation does not conceal the independent alert summary.
h.c.ctx=context;h.run('actionContext=()=>ctx;renderActionGuidance()');
let html=h.element('nextActions').innerHTML;assert.ok(html.indexOf('data-action-alert="ta_ppm"')<html.indexOf('<article'),'Independent TA alert precedes both upfront action cards');
h.run('localStorage.setItem("j365_deferred_actions_v1",JSON.stringify(buildActionPlan(ctx).cards.map(c=>({id:c.id,signature:actionSignature(ctx,c.id)}))));renderActionGuidance()');
html=h.element('nextActions').innerHTML;assert.match(html,/data-action-alert="ta_ppm"/);assert.match(html,/Suggestions deferred/);assert.doesNotMatch(html,/Things look good/);
h.c.ctx={...context,facts:{...context.facts,ph:fact(7.4),fc_ppm:fact(5),ta_ppm:fact(110)}};h.run('renderActionGuidance()');
html=h.element('nextActions').innerHTML;assert.doesNotMatch(html,/data-action-alert/);assert.match(html,/Things look good/);
console.log('PASS: independent FC/pH/TA/CH alerts, uncertain ranges, supported-vs-stale values, custom limits, coordinated sequencing, priority, deferral visibility and quiet resolved state');
// Replay actual event progression independently from the constructed facts:
// a dose and then a new test must recompute the alert, not latch it forever.
const live=require('./app-harness.cjs')(),journey=require('./fixtures/forecast-journeys.cjs').find(j=>j.id==='low-ta-with-bounded-ph-and-low-fc');
let at=Date.parse(journey.now);live.c.rows=structuredClone(journey.events);const original=JSON.stringify(live.c.rows);
live.c.Date=class extends Date{constructor(...a){super(...(a.length?a:[at]))}static now(){return at}};
assert.ok(live.run('actionAlerts(actionContext(rows)).some(a=>a.key==="ta_ppm"&&a.side==="low")'));
live.c.rows.push({id:'alert-baking-dose',type:'chemical_addition',fill_cycle_id:'qa-fill',timestamp:'2026-11-25T12:04',product:'Baking soda',amount:100,unit:'grams'});at=Date.parse('2026-11-25T12:05:00-07:00');
assert.equal(live.run('actionAlerts(actionContext(rows)).some(a=>a.key==="ta_ppm")'),false,'A logged bicarbonate correction updates the working TA alert');
live.c.rows.push({id:'alert-low-retest',type:'chemistry',fill_cycle_id:'qa-fill',timestamp:'2026-11-25T12:06',ta_ppm:70,ph:7.4,fc_ppm:5});at=Date.parse('2026-11-25T12:07:00-07:00');
assert.ok(live.run('actionAlerts(actionContext(rows)).some(a=>a.key==="ta_ppm"&&a.side==="low")'),'New measurements take precedence over earlier dose calculations');
assert.equal(JSON.stringify(live.c.rows.slice(0,journey.events.length)),original,'No prior measurements or doses were rewritten');
console.log('PASS: real event-based low-TA alert, bicarbonate update, independent retest reset and immutable event history');
