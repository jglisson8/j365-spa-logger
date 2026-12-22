const assert=require('node:assert/strict'),{c,run,element}=require('./app-harness.cjs')();
element('fcMinimum').value='1';
const hr=3600000,t=Date.parse('2026-12-12T15:00Z'),time=h=>t+h*hr;
const event=(h,type,fields)=>({type,id:type+h,timestamp:new Date(time(h)).toISOString(),fill_cycle_id:'A',...fields});
const fc=(h,fc_ppm,water_appearance,cc_ppm)=>event(h,'chemistry',{fc_ppm,water_appearance,cc_ppm});
const clear=h=>event(h,'note',{water_appearance:'clear'});
const base=[event(-30,'water_change',{full:true,new_fill_cycle_id:'A',starting_cya_ppm:30,gallons:395}),
 fc(-24,8),fc(-12,4),fc(0,2),event(1,'soak',{bathers:3,duration_minutes:60,showered:false}),fc(6,8,'cloudy'),fc(12,4)];
function project(rows,h){c.ev=rows;c.now=time(h);return c.p=run('fcProjection(ev,now)')}
const early=[...base,clear(13)];
assert.equal(project(early,14).recovery.appearance,'clear');
assert.equal(c.p.current,project(base,14).current);
for(const appearance of ['foamy','discolored','other']){
 const changed=[...early,event(14,'note',{water_appearance:appearance})];
 const active=project(changed,15);
 assert.equal(active.recovery.appearance,appearance);
 assert.equal(active.current,project(base,15).current,'A visual change must not erase the taper');
 assert.equal(project([...changed,fc(18,1.5)],18).model.intervals.length,2);
 assert.equal(project([...changed,fc(18,1.5,'clear')],18).recovery.demand,'elevated');
}
const first=fc(18,4*Math.SQRT1_2,'clear',0),last=fc(24,2);
const during=[...base,first];
assert.equal(project(during,18).recovery.demand,'recovering');
assert.ok(c.p.recovery.fit);
assert.equal(c.p.current,first.fc_ppm);
assert.equal(project([...during,last],24).recovery,undefined);
assert.equal(c.p.waterStatus.demand,'normal');
assert.equal(c.p.model.intervals.length,2,'Confirming interval is quarantined');
assert.equal(project([...during,last,fc(30,Math.SQRT2)],30).model.intervals.length,3);
const cloudy=[...base,fc(18,first.fc_ppm),last];
assert.equal(project(cloudy,24).recovery.demand,'normal');
assert.equal(c.p.recovery.appearance,'cloudy');
assert.ok(!c.p.model.recoveryFit);
assert.ok(!project([...cloudy,clear(25)],25).recovery);
for(const extra of [event(21,'water_top_off',{gallons:2}),event(21,'soak',{bathers:3,duration_minutes:60,showered:true}),
 event(21,'note',{operating_condition:{key:'uv_enabled',value:true}}),fc(21,0),fc(21,2.4,undefined,1)]){
 assert.notEqual(project([...during,extra,last],24).waterStatus.demand,'normal');
}
assert.equal(project(early,100).waterStatus.demand,'uncertain');
assert.ok(Math.abs(c.p.model.k-Math.LN2/12)<1e-8);
assert.ok(!c.p.excessDemand&&!c.p.recovery.fit);
assert.ok(!project([...during,fc(24,1.1,'clear',0)],24).waterStatus.completedAt);
assert.equal(project([...during,fc(24,2,'clear',1)],24).waterStatus.demand,'uncertain');
// Synthetic December-like sequence. Preserve a paired forecast exactly as
// saved; the measurement (not either forecast) seeds subsequent projections.
const dose=h=>event(h,'chemical_addition',{amount:.75,unit:'cup',product:'7.5% liquid bleach'});
const weekend=[base[0],fc(-24,8),fc(-12,8*Math.exp(-.025*12)),fc(0,8*Math.exp(-.025*24)),
 event(3,'soak',{bathers:3,duration_minutes:75,showered:false}),
 event(12,'note',{water_appearance:'cloudy'}),fc(72,0),dose(72),fc(73,4),dose(73),fc(89,3),dose(89),
 fc(98,6),dose(98),fc(118,5),dose(118),fc(146,4.5),{...dose(146),amount:1}];
const dec19=fc(168,7.5,'clear',.5);
dec19.forecast_review={parameters:{fc_ppm:{predicted:8.48,prediction_basis:{normal_fc_ppm:9.50,recovery_adjusted:true}}}};
const record=JSON.stringify(dec19);
const dec=[...weekend,dec19];
// A longer test interval following short ones must update the taper now.
const bridge=project(weekend,146).recovery.fit;
assert.equal(bridge.pairs.at(-1).to,'chemistry146');
assert.equal(bridge.expires,time(146+72));
const onset=project([...weekend.slice(0,10),fc(89,3,undefined,1)],89).recovery.fit;
assert.ok(onset.k>(onset.normalK+onset.pairs[0].k)/2);
assert.ok(onset.k<onset.pairs[0].k&&onset.k<=4*onset.normalK);
assert.equal(project(dec,168).recovery.fit.remainingFraction,1,'Missing CC is not low CC');
const late=project(dec.map(e=>e.id==='chemistry146'?{...e,cc_ppm:.5}:e),168).recovery.fit;
assert.ok(late.k<bridge.k&&late.k>late.normalK);
assert.ok(late.remainingFraction<1&&late.remainingFraction>0);
assert.equal(project(during,18).recovery.fit.remainingFraction,.5);
assert.equal(project([...during,fc(19,2.7)],19).recovery.fit.remainingFraction,.5);
const actual=project(dec,168);
assert.equal(actual.current,7.5);
assert.equal(actual.recovery.appearance,'clear');
assert.equal(actual.recovery.demand,'elevated');
assert.ok(actual.recovery.fit.k>actual.recovery.fit.normalK);
assert.ok(actual.excessDemand.ppm>0);
assert.equal(actual.model.intervals.length,2);
assert.equal(project([...weekend,{...dec19,water_appearance:undefined}],169).current,project(dec,169).current);
assert.equal(project(dec,167).current,project(weekend,167).current);
assert.equal(project([...dec,fc(169,7.2)],169).model.k,project(dec,169).model.k);
assert.equal(JSON.stringify(dec19),record);
// A completed episode cannot mask a later episode in the same fill.
project([...during,last,fc(30,Math.SQRT2),event(31,'note',{water_appearance:'cloudy'}),fc(36,1)],36);
assert.deepEqual(Array.from(c.p.model.intervals,r=>r.a.id),['chemistry-24','chemistry-12','chemistry24']);
assert.equal(c.p.waterStatus.since,time(31));
assert.equal(project([...during,last,event(27,'water_change',{full:true,new_fill_cycle_id:'B',gallons:395}),
 {...fc(28,4),fill_cycle_id:'B'}],28).waterStatus,undefined);
console.log('PASS: independent visual and chemical recovery, confirmation, calibration isolation and stale evidence');
