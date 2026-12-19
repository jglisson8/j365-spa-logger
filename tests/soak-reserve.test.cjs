const assert=require('node:assert/strict'),{c,run,element}=require('./app-harness.cjs')();
const hour=3600000,t=Date.parse('2026-11-20T12:00Z');
element('fcMinimum').value='1';
let id=0;
const event=(h,type,fields)=>({id:'reserve-'+(++id),timestamp:new Date(t+h*hour).toISOString(),type,fill_cycle_id:'a',...fields});
const test=(h,fc_ppm)=>event(h,'chemistry',{fc_ppm});
const soak=(h,duration_minutes,bathers=1)=>event(h,'soak',{bathers,duration_minutes,showered:true});
const dose=(h,amount)=>event(h,'chemical_addition',{amount,unit:'fl oz',product:'7.5% bleach'});
const base=[event(-500,'water_change',{full:true,new_fill_cycle_id:'a',gallons:395}),test(-24,8),test(-12,6),test(-1,5)];
function project(rows,h=2){c.ev=rows;c.at=t+h*hour;return c.p=run('fcProjection(ev,at)')}
assert.equal(project([...base,soak(0,60)]).loadWatch?.threshold,60);
assert.equal(project([...base,soak(-8,45),soak(-4,45),soak(0,40)]).loadWatch?.rolling,130);
assert.ok(!project([...base,soak(-28,45),soak(-4,45),soak(0,40)]).loadWatch);
const heavy=[...base,soak(0,60,3)],raw=JSON.stringify(heavy);
const a=project(heavy),debt=a.demandBalance.outstanding;
assert.ok(debt>4&&debt<5);
assert.equal(project(heavy,24).demandBalance.outstanding,debt);
const b=project([...heavy,dose(1.1,1),dose(1.5,4)]);
assert.ok(Math.abs(b.value-(5*1.49-debt))<1e-6);
assert.equal(b.demandBalance.outstanding,0);
assert.match(run('chartThresholdSummary(p,"fc_ppm",at)'),/unavailable/i);
assert.ok(Math.abs(b.current-run('fcChartValue(p,p.points.at(-1),at)'))<1e-8);
assert.equal(JSON.stringify(heavy),raw);
const zero=[...heavy,test(5,0),dose(6,3)];
assert.equal(project(zero,52).demandBalance.censored,true);
assert.equal(run('soakScenario(p,at,1,true,1)'),null);
assert.equal(run('fcReserveAt(p,at+3600000,1)'),null);
assert.match(run('postSoakPlan(ev,p,at,at+3600000,4,{lower:1,upper:10}).reason'),/mixing/i);
assert.ok(run('buildActionPlan(actionContext(ev,at)).cards.some(x=>x.id==="fc-load")'));
assert.ok(!project([...zero,test(7,3)],8).demandBalance);
assert.ok(!project([...zero,event(7,'water_change',{full:true,new_fill_cycle_id:'b',gallons:395}),{...test(8,4),fill_cycle_id:'b'}],9).demandBalance);
const normal=project([...base,soak(0,15)]);
assert.ok(!normal.demandBalance);
assert.ok(Math.abs(run('fcReserveAt(p,at+3600000,1)')-(normal.current*Math.exp(-normal.model.k)-1))<1e-6);
// Tail demand after depletion is the undiscounted amount released after
// zero, even if the replenishing dose comes several hours later.
c.mock={model:{k:.04},current:3,soakFit:{rate:.05,entry:0},
 delayed:{ready:true,rate:.1,tau:1},delayedSoaks:[{end:t,load:20,showered:true}],
 points:[{t,v:.5,k:.04,event_id:'anchor'},{t:t+4*hour,v:3,k:.04,jump_kind:'dose',jump_delta:3}]};
run('reconcileSoakDemand(mock,[], "a",mock.points[1].t)');
const zeroTime=-Math.log(1-.5*.96/2)/.96;
assert.ok(Math.abs(c.mock.demandBalance.paid-2*(Math.exp(-zeroTime)-Math.exp(-4)))<1e-7);
assert.ok(Math.abs(c.mock.current-(3-c.mock.demandBalance.paid))<1e-7);
console.log('PASS: sparse and rolling load, unmet demand, later doses, censored reset, reserve and fill isolation');
