const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{replay}=require('./qa/replay.cjs'),{forecastDiff,unreviewedChanges}=require('../scripts/lib/qa-diff.cjs'),journeys=require('./fixtures/forecast-journeys.cjs');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const journey=journeys.find(j=>j.id==='ended-tablets-ph-retains-rise'),base=replay(journey,html);
const mutations=[
 'const qaValue=chartProjectionValue;chartProjectionValue=function(p,t){const v=qaValue(p,t);return p?.key==="ph"&&t>Date.now()&&Number.isFinite(v)?v+.15:v};',
 'const qaBand=historicalForecastBand;historicalForecastBand=function(p,t){const b=qaBand(p,t);return p?.key==="ph"&&t>Date.now()&&b?b.map(v=>v+.15):b};',
 'const qaLimit=chartProjectionValue;chartProjectionValue=function(p,t){const v=qaLimit(p,t);return p?.key==="ph"&&t>p.horizon?7.4:v};',
 'const qaTa=chartProjectionValue;chartProjectionValue=function(p,t){const v=qaTa(p,t);return p?.key==="ta_ppm"&&t>Date.now()&&Number.isFinite(v)?v+5:v};',
 'const qaFc=chartProjectionValue;chartProjectionValue=function(p,t){const v=qaFc(p,t);return p?.model&&p.kind!=="balance"&&t>Date.now()&&Number.isFinite(v)?v+.5:v};'
];
for(const code of mutations){
 const changed=replay(journey,html.replace('setupUiPerformance();',code+'\nsetupUiPerformance();'));
 assert.equal(changed.parameters.ph.current,base.parameters.ph.current,'Canary must leave the current prediction unchanged');
 const changes=forecastDiff(base,changed);assert.ok(changes.length,'Future-only mutation must be detected');
 assert.ok(unreviewedChanges([{id:journey.id,changes}],[],'runtime').length,'Unreviewed future mutation must block release');
}
const fcJourney=journeys.find(j=>j.id==='steady-water'),fcBase=replay(fcJourney,html);
const crossCode='const qaCross=fcProjection;fcProjection=function(...args){const p=qaCross(...args);return Number.isFinite(p.cross)?{...p,cross:p.cross+3600000}:p};';
const crossed=replay(fcJourney,html.replace('setupUiPerformance();',crossCode+'\nsetupUiPerformance();'));
assert.equal(crossed.parameters.fc_ppm.current,fcBase.parameters.fc_ppm.current);
assert.ok(forecastDiff(fcBase,crossed).some(c=>c.parameter==='fc_ppm'),'A changed threshold time must not hide behind the same current FC');
console.log('PASS: real-runtime FC/pH/TA future-only curves, ranges, crossing times and unsupported-domain canaries block release despite unchanged current values');
