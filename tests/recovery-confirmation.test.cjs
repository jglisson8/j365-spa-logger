const assert=require('node:assert/strict');
const {c,run}=require('./app-harness.cjs')();
const hour=3600000,start=Date.parse('2026-12-19T16:55:00-07:00');
const event=(minutes,type,extra)=>({id:type+'-'+minutes,fill_cycle_id:'A',type,
 timestamp:new Date(start+minutes*60000).toISOString(),...extra});
const test=(minutes,fc_ppm,extra={})=>event(minutes,'chemistry',{fc_ppm,...extra});
const bleach=minutes=>event(minutes,'chemical_addition',{product:'7.5% liquid bleach',amount:.5,unit:'cup'});
// Synthetic idle intervals reproduce the reference rate, not private event IDs.
const k=.02484,at=26*60+33;
const base=[event(-3000,'water_change',{full:true,new_fill_cycle_id:'A',starting_cya_ppm:30,gallons:395}),
 test(-2400,8),test(-1680,8*Math.exp(-12*k)),test(-960,8*Math.exp(-24*k)),
 test(-360,10,{water_appearance:'cloudy'}),test(0,7.5,{water_appearance:'clear',cc_ppm:.5}),
 event(1,'chemical_addition',{product:'Leisure Time Spa Down',amount:3,unit:'tbsp'})];
const measured=test(at,8.5,{cc_ppm:.5});
function replay(events){
 c.events=events;c.now=Math.max(...events.map(e=>Date.parse(e.timestamp)));
 return run('fcProjection(events,now)');
}
const rows=[...base,bleach(20),measured],saved=JSON.stringify(rows);
const first=replay([...rows,bleach(at)]).waterStatus;
assert.equal(first.check.expected.toFixed(2),'6.99');
assert.equal(first.check.tolerance.toFixed(2),'0.52');
assert.equal(first.demand,'recovering');
assert.equal(first.matches,1);
assert.equal(first.check.matchesBackground,false);
assert.equal(first.check.noExcess,true);
assert.equal(first.completedAt,undefined);
assert.equal(replay(rows).waterStatus.matches,1);
assert.equal(JSON.stringify(rows),saved);
const second=test(at+720,7.9,{cc_ppm:0});
const resolved=replay([...rows,second]);
assert.equal(resolved.waterStatus.demand,'normal');
assert.equal(resolved.waterStatus.check.matchesBackground,false);
assert.equal(resolved.recovery,undefined);
assert.equal(resolved.model.intervals.length,2);
assert.equal(resolved.model.supplementalIntervals.length,0);
assert.ok(Math.abs(resolved.model.k-k)<1e-9);
const later=replay([...rows,second,test(at+1440,7.3),test(at+2160,6.8)]);
assert.equal(later.model.intervals.length,4);
assert.ok(later.model.k<k);
assert.ok(later.model.intervals.every(r=>Date.parse(r.b.timestamp)<start||Date.parse(r.a.timestamp)>=Date.parse(second.timestamp)));
for(const invalid of [[measured],[{...bleach(20),estimated:true},measured],
 [bleach(20),{...measured,cc_ppm:1}],[bleach(20),{...measured,condition_conflicts:['uv']}],
 [bleach(20),{...measured,measurement_method:'test_strip'}],
 [bleach(20),{...measured,estimated:true}],
 [bleach(20),test(120,undefined,{cc_ppm:1}),measured],
 [bleach(20),measured,{...measured,id:'duplicate'}],
 [bleach(20),event(90,'water_top_off',{gallons:2}),measured]]){
 assert.equal(replay([...base,...invalid]).waterStatus.matches,0);
}
assert.equal(replay([...rows,test(at+720,9)]).waterStatus.matches,0);
assert.equal(replay([...rows,test(at+20,9)]).waterStatus.matches,0);
assert.equal(replay([...rows,test(at+720,8.5*Math.exp(-12*k))]).waterStatus.check.matchesBackground,true);
assert.equal(replay([...rows,test(at+720,4)]).waterStatus.demand,'elevated');
assert.equal(replay([...rows,test(at+720,4),test(at+1440,3.6)]).waterStatus.matches,1);
console.log('PASS: slower FC consumption confirms recovery without training or validating the idle coefficient');
