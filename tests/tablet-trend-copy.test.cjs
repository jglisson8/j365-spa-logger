const assert=require('node:assert/strict'),{c,run}=require('./app-harness.cjs')(),journeys=require('./fixtures/forecast-journeys.cjs');
const journey=journeys.find(j=>j.id==='tablet-rounded-acid-and-earlier-ta-anchor'),now=Date.parse(journey.now);
c.Date=class extends Date{constructor(...a){super(...(a.length?a:[now]))}static now(){return now}};
c.rows=structuredClone(journey.events);const original=JSON.stringify(c.rows);
for(const key of ['fc_ppm','ph','ta_ppm']){
 c.key=key;const p=run('key==="fc_ppm"?fcProjection(rows):balanceProjection(rows,key)');c.p=p;
 const overview=run('chartOverview(p,key,[])'),legend=run('chartKey(key,p)'),inspection=run('inspectChartValue({key,projection:p,plotted:[],history:{},start:p.t,end:p.horizon},Date.now()+60000)');
 assert.doesNotMatch(overview,/conditional/i,'Do not repeat internal scenario classification on the chart');
 assert.match(overview,/≈/);assert.match(legend,/Forecast ≈/);assert.doesNotMatch(legend,/Conditional|excludes tablets/);
 assert.match(inspection.text,/Forecast ≈/);assert.doesNotMatch(inspection.text,/Conditional|not actual concentration/);
 assert.equal(p.forecast_kind,'conditional','Presentation must not promote tablet estimates to clean calibration');
 assert.ok(p.tablet_context);assert.equal(run('key==="fc_ppm"?fcUncertainty(p,rows):key==="ph"?phUncertainty(p,rows).ready:taUncertainty(p,rows).ready'),key==='fc_ppm'?null:false);
 const details=run('chartModelDetails(p,key,3)');assert.match(details,/tablet/i,'Keep the actual modeling limitation accessible');
 c.blocked={...p,current:null,blocked:true,interruption:{message:'Unknown treatment: record the product before forecasting.'}};
 assert.match(run('chartOverview(blocked,key,[])'),/Unknown treatment/,'Tablet note must not hide an unrelated blocking reason');
}
assert.equal(JSON.stringify(c.rows),original);
const inventoryMarkup=run('tabletCyaTrendMarkup(calculatedCya(rows,localNow()))');
assert.match(inventoryMarkup,/CYA ≈35\.3 ppm · includes full tablet load/);assert.match(inventoryMarkup,/<details><summary>Calculation details/);
assert.doesNotMatch(inventoryMarkup,/conditional|If the entire load dissolves/i);
c.readout={};c.readoutResult={text:'Nov 18 · Calculated between points · conditional scenario: ≈7.80 (retrospective, not measured; bounded pH / time unknown)',value:7.8};
run('chartUiReadout(readout,readoutResult,{key:"ph"})');assert.match(c.readout.innerHTML,/Calculated between points/);assert.doesNotMatch(c.readout.innerHTML,/Conditional scenario/);
c.readoutResult={text:'Nov 23 · Post-dose scenario ≈7.40 (not measured)',value:7.4};
run('chartUiReadout(readout,readoutResult,{key:"ph"})');assert.match(c.readout.innerHTML,/Post-dose/);assert.doesNotMatch(c.readout.innerHTML,/Conditional scenario/);
c.closedRows=[...c.rows,{id:'qa-stop-bleach',type:'chemical_addition',fill_cycle_id:'qa-fill',timestamp:'2026-11-23T18:46:30',product:'HDX bleach',strength_percent:7.5,amount:.25,unit:'cup'}];
c.removedRows=[...c.rows,{id:'qa-explicit-removal',type:'note',fill_cycle_id:'qa-fill',timestamp:'2026-11-23T18:46:30',tablet_dispenser:{schema_version:1,session_id:'qa-tablet-start',action:'removed'}}];
for(const source of ['closedRows','removedRows'])for(const key of ['fc_ppm','ph','ta_ppm']){
 c.key=key;const p=run(`key==="fc_ppm"?fcProjection(${source}):balanceProjection(${source},key)`);c.p=p;
 assert.equal(p.tablet_context.active,false);
 const overview=run('chartOverview(p,key,[])');assert.doesNotMatch(overview,/during tablet use|ongoing|Tablets may add|conditional/i,'Removed tablets must not look active');
 assert.match(run('tabletTrendDetails(p,key)'),/No ongoing|no ongoing/);
}
console.log('PASS: concise tablet forecast labels across FC/pH/TA, readable touch values, accessible limitations, preserved blockers/calibration and unchanged records');
