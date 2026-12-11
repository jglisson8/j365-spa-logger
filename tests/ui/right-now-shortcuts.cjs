const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{JSDOM}=require('jsdom');
const html=fs.readFileSync(path.join(__dirname,'../../index.html'),'utf8').replace('render();calculate();connect();','render();calculate();');
const dom=new JSDOM(html,{url:'https://spa.test/',runScripts:'dangerously',beforeParse(w){w.scrollTo=()=>{};w.alert=m=>{throw Error(m)};}}),w=dom.window,$=id=>w.document.getElementById(id),run=s=>w.eval(s);
const now=Date.now(),stamp=minutes=>new Date(now-minutes*60000).toISOString();
w.fixture=[{id:'fill',type:'water_change',full:true,timestamp:stamp(1440),new_fill_cycle_id:'fill',gallons:395,starting_cya_ppm:30,starting_borates_ppm:40},{id:'test',type:'chemistry',timestamp:stamp(10),fill_cycle_id:'fill',fc_ppm:4,ph:7.4,ta_ppm:120,ch_ppm:180}];
run('write(fixture);render()');assert.equal($('nextActions').querySelectorAll('.right-now-tile').length,3,'FC, pH and TA each have a compact tile');
assert.match($('nextActions').querySelector('[data-current-parameter="ph"] .sample-age').textContent,/Tested 10 min ago/);
assert.equal($('nextActions').querySelector('[data-current-parameter="ph"] .estimate-value').textContent,'pH: 7.4');
assert.match($('nextActions').textContent,/enjoy the tub/i);
const untouched=w.localStorage.getItem('j365_spa_events_v2');
run("p=profileForChoice('7.5% liquid bleach')");w.profile=JSON.parse(run('JSON.stringify(p)'));
const doses=[1,2,3].map((n,i)=>({id:'dose-'+n,type:'chemical_addition',timestamp:stamp(30+n),amount:i===0?.5:1/3,unit:'cup',product:'7.5% liquid bleach',product_profile:w.profile}));
w.doseFixture=doses;run("write([...fixture,...doseFixture]);addDose('7.5% liquid bleach')");
const row=$('doses').lastElementChild,buttons=row.querySelectorAll('[data-dose-shortcut]');assert.equal(buttons.length,2);assert.equal(buttons[0].textContent,'⅓ cup');
const before=w.localStorage.getItem('j365_spa_events_v2');buttons[0].click();assert.equal(Number(row.querySelector('.amount').value),1/3);assert.equal(row.querySelector('.unit').value,'cup');assert.equal(w.localStorage.getItem('j365_spa_events_v2'),before,'Shortcut only fills actual-dose fields');
row.querySelector('.product').value='Leisure Time Spa Down';row.querySelector('.product').dispatchEvent(new w.Event('change',{bubbles:true}));assert.equal(row.querySelectorAll('[data-dose-shortcut]').length,0,'No bleach shortcut survives a product switch');
// Profile changes, assumptions, future records, and corrections must not seed shortcuts.
w.cases=[...doses,{...doses[0],id:'assumed',historical:{status:'assumed_added'},amount:5},{...doses[0],id:'future',timestamp:stamp(-60),amount:6},{...doses[0],id:'stronger',product_profile:{...w.profile,concentration:{value:12.5,basis:'legacy'}},amount:7},{...doses[0],id:'correction',supersedes_event_id:'dose-1',amount:.25}];
const options=JSON.parse(run('JSON.stringify(recentDoseAmounts(cases,p))'));assert.deepEqual(options.map(x=>x.amount),[1/3,.25]);
// A calculated suggestion stays separate and unchecked when a recent amount is chosen.
run("write([...fixture,...doseFixture]);document.getElementById('doses').innerHTML='';confirmCalculatedDose('7.5% liquid bleach',2,'fl oz')");
const choice=$('calculatedDoseConfirm').querySelector('[data-dose-shortcut]');assert.ok(choice);choice.click();assert.equal(Number($('calculatedActualAmount').value),1/3);assert.equal($('calculatedActualUnit').value,'cup');assert.equal($('actualDoseAdded').checked,false);assert.equal(run('read().length'),5);
$('cancelActualDose').click();run("write([{...fixture[0],id:'new-fill',new_fill_cycle_id:'new',timestamp:new Date(Date.now()-60000).toISOString()},...fixture]);render()");
assert.match($('nextActions').querySelector('[data-current-parameter="ph"] .sample-age').textContent,/No current-fill test/);
assert.equal($('nextActions').querySelector('[data-current-parameter="ph"] .estimate-value').textContent,'pH: needs a reading');
assert.ok(untouched);dom.window.close();console.log('PASS: compact current values, sample ages, current-fill isolation, actual-product history shortcuts, corrections, unit preservation and no automatic saves');
