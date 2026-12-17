const assert=require('node:assert/strict'),{c,run}=require('./app-harness.cjs')();
const t=Date.parse('2026-11-01T05:00Z'),hour=3600000;
const check=(h,error,i=0)=>({event:{type:'chemistry',id:'check-'+i,timestamp:new Date(t+(h+i)*hour).toISOString(),fill_cycle_id:'A'},
 anchor_time:t+i*hour,prediction_basis:{version:1},predicted:5-error,observed:5,error,review_origin:'frozen',extrapolated:h>18});
c.rows=[6,6.01,19.55,24,24.01,48,48.01,72,72.01,120].map((h,i)=>check(h,i%2?1:-2,i));
c.events=[{id:'first-fill',type:'water_change',timestamp:new Date(t-hour).toISOString(),full:true,new_fill_cycle_id:'A'}];
run('validForecastReviews=()=>rows');
for(const key of ['fc_ppm','ph','ta_ppm']){
 c.key=key;
 const bands=run('forecastPerformance(events,key).windows');
 assert.deepEqual(Array.from(bands,b=>b.count),[1,3,2,2,2]);
 assert.equal(bands[1].extrapolated,2);
 assert.equal(bands[1].mae,4/3);
 assert.equal(bands[1].bias,0);
 const html=run('accuracyWindowsHtml(forecastPerformance(events,key).windows,key)');
 assert.match(html,/Overnight/);assert.match(html,/Long-range/);assert.match(html,/high/);
 assert.equal(html.includes('ppm'),key!=='ph');
}
c.rows=[...Array.from({length:25},(_,i)=>check(84,1,i)),check(84,1,0),check(-1,2),{...check(75,-1,27),prediction_basis:undefined}];
assert.equal(run('forecastPerformance(events,"ph").windows[0].count'),25);
assert.match(run('accuracyWindowsHtml(forecastPerformance(events,"ph").windows,"ph")'),/low/);
assert.equal(run('insightAccuracy(rows).band'),'Long-range · >72 h');
c.rows=[check(19.55,1),check(30,-1,1)];
c.rows.forEach(r=>Object.assign(r.prediction_basis,{recovery_adjusted:true,normal_fc_ppm:9}));
c.events.push({type:'note',timestamp:new Date(t).toISOString(),water_appearance:'cloudy',fill_cycle_id:'A'});
assert.equal(run('forecastPerformance(events,"fc_ppm").windows.length'),0);
assert.equal(run('forecastPerformance(events,"fc_ppm").recovery.windows[0].paired.normal'),4);
assert.equal(run('forecastPerformance(events,"fc_ppm").recovery.windows[1].paired.adjusted'),1);
console.log('PASS: forecast windows, signed misses, recovery matching, all eligible anchors and extrapolation provenance');
