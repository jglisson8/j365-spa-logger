const assert=require('node:assert/strict'),{c,run}=require('./app-harness.cjs')();
const start=Date.parse('2026-12-01T08:00Z'),stamp=h=>new Date(start+3600000*h).toISOString();
const fill={id:'fill-event',type:'water_change',full:true,new_fill_cycle_id:'A',timestamp:stamp(-12),gallons:395,starting_cya_ppm:30};
const test=(h,fc_ppm)=>({id:'test-'+h,timestamp:stamp(h),type:'chemistry',fill_cycle_id:'A',fc_ppm});
const dose=(h,amount=1)=>({id:'dose-'+h,timestamp:stamp(h),type:'chemical_addition',product:'7.5% liquid bleach',unit:'fl oz',amount,fill_cycle_id:'A'});
const remaining=h=>2**(-h/20);
const samples=[fill,test(0,2),dose(0),dose(8,2),test(20,(2+1.49)*remaining(20)+2.98*remaining(12))];
function model(events){
 c.rows=events;
 return run('buildDecayModel(rows,false,rows.at(-1).timestamp)');
}
const original=JSON.stringify(samples),m=model(samples);
assert.equal(m.intervals.length,0,'Not an independent idle pair');
assert.equal(m.supplementalIntervals.length,1);
const row=m.supplementalIntervals[0];
assert.ok(Math.abs(row.k-Math.LN2/20)<1e-8);
assert.ok(row.weight>0&&row.weight<.35);
assert.equal(row.doses.length,2);
assert.ok(Math.abs(run('fcProjection(rows,modelTime(rows.at(-1))+3600000).current')-samples.at(-1).fc_ppm*remaining(1))<1e-6);
assert.equal(JSON.stringify(samples),original);
const stable=model([fill,test(0,2),{...dose(1),product:'Dichlor',unit:'tbsp'},test(18,3)]);
assert.equal(stable.supplementalIntervals.length,1);
assert.equal(stable.supplementalIntervals[0].weight,.175);
assert.ok(stable.supplementalIntervals[0].doses[0].ppm>5);
const long=model([fill,test(0,6),test(60,1)]);
assert.equal(long.supplementalIntervals.length,1);
assert.equal(long.intervals.length,0);
const reject=events=>assert.equal(model(events).supplementalIntervals.length,0,JSON.stringify(events.at(-2)));
reject([fill,test(0,6),test(73,1)]);
reject([fill,test(0,6),test(60,0)]);
reject([fill,test(0,2),dose(0),test(2,3)]);
reject([fill,test(0,2),dose(17),test(20,3)]);
reject([fill,test(0,2),dose(0),test(20,3.48)]);
reject([fill,test(0,2),dose(0),test(20,0)]);
reject([fill,test(0,2),dose(0),{...test(20,1),measurement_method:'test_strip'}]);
for(const change of [
 {type:'soak',duration_minutes:30,bathers:1},{type:'water_top_off',gallons:4},
 {type:'note',water_appearance:'cloudy'},{type:'note',operating_condition:{key:'uv_enabled',value:true}},
 {product:'Unknown'}, {amount:null},{unit:'scoop'},{historical:{status:'assumed_added'}},
 {product:'Dichlor',amount:2,unit:'tbsp'},{fill_cycle_id:'B'},{timestamp:'2026-12-01'}
])reject([...samples.slice(0,-1),{...dose(4),...change},samples.at(-1)]);
reject([fill,{...dose(-1),type:'soak',duration_minutes:30},...samples.slice(1)]);
reject([...samples.slice(0,-1),test(0,3),samples.at(-1)]);
assert.equal(model([fill,test(0,4),test(12,2),dose(12)]).intervals.length,1);
console.log('PASS: reduced-weight FC evidence, dose timing, depletion, confounders and independent idle calibration');
// A timed soak can constrain decay without pretending bather demand was measured.
const soak=(h)=>({id:'bath-'+h,type:'soak',bathers:1,duration_minutes:15,showered:true,timestamp:stamp(h),fill_cycle_id:'A'});
const mixed=[fill,test(0,8),soak(5),dose(6),test(24,8*remaining(24)-.75*remaining(19)+1.49*remaining(18))];
const limited=model(mixed);
assert.equal(limited.intervals.length,0);
assert.equal(limited.supplementalIntervals.length,0);
assert.equal(limited.soakBounds.length,1);
assert.ok(limited.soakBounds[0].maxK>Math.log(2)/20);
assert.equal(limited.k,null);
for(const patch of [{showered:null},{bathers:5},{duration_minutes:90},{estimated:true},{timestamp:stamp(23)}]){
 assert.equal(model(mixed.map(e=>e.type==='soak'?{...e,...patch}:e)).soakBounds.length,0);
}
for(const extra of [{...dose(10),amount_estimated:true},{...dose(10),product:'Unknown'},{...soak(11),type:'water_top_off',gallons:10},{...soak(11),type:'note',water_appearance:'cloudy'}]){
 assert.equal(model([...mixed.slice(0,-1),extra,mixed.at(-1)]).soakBounds.length,0);
}
const slow=[fill,test(0,8),test(10,4),soak(14),test(34,2.5),soak(42),test(58,1.4)];
const prior=items=>{c.items=items;return run('fcDecayForFill(items,items.at(-1),modelTime(items.at(-1)),"before",true)')};
assert.equal(prior(slow.slice(0,5)).k,Math.log(2)/10);
assert.ok(prior(slow).k<Math.log(2)/10);
assert.equal(prior(slow).intervals.length,1);
assert.equal(prior([...slow,test(68,.7)]).rate_basis.soak_bound_adjustment,undefined);
const post=[fill,test(0,8),test(10,4),test(20,2),dose(20),{...dose(20.1),product:'Leisure Time Spa Down',unit:'tbsp'},test(21,3.49*2**(-.1))];
function yieldsFor(items){c.items=items;return run('[...bleachCalibration(items,buildDecayModel(items,false)).values()].flat()')}
assert.equal(yieldsFor(post).length,1);
assert.equal(yieldsFor(post.map(e=>e.product==='Leisure Time Spa Down'?{...e,product:'Unknown'}:e)).length,0);
assert.equal(yieldsFor(post.map(e=>e.id==='dose-20'?{...e,amount_estimated:true}:e)).length,0);
