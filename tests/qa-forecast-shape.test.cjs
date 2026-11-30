const assert=require('node:assert/strict'),{forecastDiff,unreviewedChanges}=require('../scripts/lib/qa-diff.cjs');
const before={parameters:{ph:{current:7.4,kind:'calculated',home_value:7.4,history_visible:true,points:[{time:1000,value:7.4},{time:2000,value:7.5}],forecast:{samples:[{time:1000,value:7.4},{time:2000,value:7.5}],threshold:{crossing:3000},uncertainty:{band:[7.3,7.6]},availability:{blocked:false}}}}};
for(const mutate of [
 p=>p.points[1].value=8.5,
 p=>p.forecast.samples[1].value=8.5,
 p=>p.forecast.threshold.crossing=9000,
 p=>p.forecast.uncertainty.band=[7,8],
 p=>p.forecast.availability.blocked=true,
 p=>p.forecast.samples[1].value=null
]){
 const after=structuredClone(before);mutate(after.parameters.ph);const changes=forecastDiff(before,after);
 assert.equal(changes.length,1,'An unchanged current value must not hide trajectory/range/state changes');
 assert.equal(unreviewedChanges([{id:'curve-canary',changes}],[],'source').length,1);
}
assert.equal(forecastDiff(before,{parameters:{}}).length,1,'Removing a parameter cannot bypass review');
assert.deepEqual(forecastDiff(before,structuredClone(before)),[]);
console.log('PASS: future curves, event anchors, threshold times, bands, unavailable states and removed parameters require review');
