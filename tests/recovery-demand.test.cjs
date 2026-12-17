const assert=require('node:assert/strict'),{c,run,element}=require('./app-harness.cjs')();
element('fcMinimum').value='1';
const start=Date.parse('2026-12-01T08:00Z'),stamp=h=>new Date(start+3600000*h).toISOString();
const fill={id:'fill-event',type:'water_change',full:true,new_fill_cycle_id:'A',timestamp:stamp(-12),gallons:395,starting_cya_ppm:30};
const test=(h,fc_ppm,extra={})=>({id:'test-'+h,timestamp:stamp(h),type:'chemistry',fill_cycle_id:'A',fc_ppm,...extra});
const dose=h=>({id:'dose-'+h,timestamp:stamp(h),type:'chemical_addition',product:'7.5% liquid bleach',unit:'fl oz',amount:1,fill_cycle_id:'A'});
const cloudy={water_appearance:'cloudy'};
const rows=[fill,test(0,8),test(12,4),test(24,2),test(26,4,cloudy),dose(26),test(34,1.4,cloudy),dose(34)];
const original=JSON.stringify(rows);
function project(events,h=38){c.events=events;c.now=start+h*3600000;return run('fcProjection(events,now)')}
const before=project(rows.slice(0,6),30);
assert.equal(project(rows,30).current,before.current);
const p=project(rows);
assert.equal(p.recovery?.fit?.count,1);
c.meta={key:'fc_ppm',projection:p,events:rows,start:start+26*3600000,end:c.now+3600000,plotted:[],history:{bridges:[]}};
const stats=()=>run('trendStatsHtml(meta,now)');
assert.match(stats(),/1 recent FC interval\b/);
assert.match(stats(),/No timed numeric samples/);
const label=run('recoveryTrendLabel(meta.projection)');
assert.ok(label.includes('≈'+(Math.LN2/p.model.k).toFixed(1)+' h'));
assert.match(label,/normal ≈12\.0 h/);
for(const patch of [{blocked:true},{current:null},{tablet_context:{}},{recovery:null},{model:{k:0}}]){
 c.meta.projection={...p,...patch};
 assert.doesNotMatch(stats(),/recent FC interval/);
}
c.meta.projection=p;c.meta.key='ph';
assert.doesNotMatch(stats(),/recent FC interval/);
c.meta.key='fc_ppm';c.meta.end=c.now-3600000;
assert.doesNotMatch(stats(),/recent FC interval/);
assert.ok(p.model.k>before.model.k&&p.model.k<Math.log(5.49/1.4)/8);
assert.ok(Math.abs(p.current-2.89*Math.exp(-4*p.model.k))<1e-6);
assert.equal(p.model.intervals.length,before.model.intervals.length);
assert.match(run('forecastSummary(fcProjection(events,now))'),/recovery/i);
assert.equal(run('fcUncertainty(fcProjection(events,now),events,now)'),null);
assert.ok(Math.abs(run('(()=>{const p=fcProjection(events,now);return fcChartValue(p,p.points.at(-1),now)})()')-p.current)<1e-8);
assert.equal(project([...rows,test(42,1),test(42.25,1)],43).recovery.fit.count,2);
assert.ok(!project([...rows,test(37,2,{measurement_method:'test_strip',measurement_sources:{fc_ppm:'test_strip'}})]).recovery?.fit);
assert.ok(!project([...rows,{...test(34,2),id:'duplicate'}]).recovery?.fit);
assert.ok(!project([...rows,{...test(37,undefined),water_appearance:'clear'}]).recovery?.fit);
assert.equal(JSON.stringify(rows),original);
for(const item of [{type:'water_top_off',gallons:5},{type:'soak',duration_minutes:15,bathers:1},{type:'chemical_addition',product:'unknown'}]){
 const x={...item,id:'extra-event',timestamp:stamp(28),fill_cycle_id:'A'};
 assert.ok(!project([...rows,x]).recovery?.fit);
}
assert.ok(!project(rows.map(e=>e.id==='test-34'?test(34,0):e)).recovery?.fit);
assert.ok(!project(rows.map(e=>e.id==='test-34'?test(34,5.6):e)).recovery?.fit);
assert.equal(project([...rows,test(37,2,{water_appearance:'clear'})]).recovery,undefined);
assert.ok(!project([...rows,{...fill,id:'second-fill',timestamp:stamp(36),new_fill_cycle_id:'B'},test(36,3,{fill_cycle_id:'B'})]).recovery);
console.log('PASS: temporary recovery demand, dose timing, confounders and reset');
