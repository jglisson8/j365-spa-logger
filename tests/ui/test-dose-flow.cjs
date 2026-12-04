const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{JSDOM}=require('jsdom');
const html=fs.readFileSync(path.join(__dirname,'../../index.html'),'utf8').replace('render();calculate();connect();','render();calculate();'),alerts=[];
const dom=new JSDOM(html,{url:'https://spa.test/',runScripts:'dangerously',beforeParse(w){w.scrollTo=()=>{};w.alert=m=>alerts.push(m);w.confirm=()=>true;}}),w=dom.window,$=id=>w.document.getElementById(id),form=$('chemistryForm'),button=form.querySelector('button[type=submit]');
const events=()=>JSON.parse(w.localStorage.getItem('j365_spa_events_v2')||'[]');
const change=(input,value)=>{input.value=value;input.dispatchEvent(new w.Event('input',{bubbles:true}));};
const time=()=>{form.querySelector('.date').value='2026-10-21';form.querySelector('.time').value='10:00';};
const submit=()=>form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
// Dose-only must be available directly, without a required or invented test.
assert.ok($('quickLogDose'),'A dose-only shortcut is visible above measurements');
time();$('quickLogDose').click();$('quickLogDose').click();let row=$('doses').lastElementChild;
assert.equal($('doses').children.length,1,'Repeated shortcut taps reuse an empty entry');
change(row.querySelector('.amount'),'.333');change(row.querySelector('.unit'),'cup');row.querySelector('.doseTime').value='10:01';
assert.equal(button.textContent,'Save dose');submit();
assert.equal(events().filter(e=>e.type==='chemistry').length,0);assert.equal(events().filter(e=>e.type==='chemical_addition').length,1);assert.equal(events()[0].amount,.333);assert.equal(events()[0].unit,'cup');
assert.match($('appSaveNotice').textContent,/Saved 1 dose/);
// Test only does not log suggestions, and the dose calculator opens on request.
time();change($('fc'),'2');assert.equal(button.textContent,'Save test');assert.equal($('doseEntrySection').open,true);submit();assert.equal(events().length,2);
// Combined: no Add-to-draft handoff; actual confirmation + the single Save.
time();change($('fc'),'1.8');w.eval("confirmCalculatedDose('7.5% liquid bleach',2.7,'fl oz')");
change($('calculatedActualAmount'),'.333');change($('calculatedActualUnit'),'cup');$('calculatedAddedAt').value='2026-10-21T10:02';
assert.equal(button.textContent,'Save test + dose');const before=events().length;submit();assert.equal(events().length,before,'A proposed dose is not an actual addition');
const input=$('calculatedActualAmount');w.eval('calculate()');assert.equal($('calculatedActualAmount'),input);assert.equal(input.value,'.333');
$('actualDoseAdded').checked=true;submit();submit();
const saved=events(),dose=saved.filter(e=>e.type==='chemical_addition').at(-1);
assert.equal(saved.filter(e=>e.type==='chemical_addition').length,2);assert.equal(saved.filter(e=>e.type==='chemistry').length,2);
assert.equal(dose.amount,.333);assert.equal(dose.unit,'cup');assert.equal(dose.timestamp,'2026-10-21T10:02');assert.equal(dose.calculation.suggested_amount,2.7);assert.equal($('actualDoseAdded'),null);assert.equal($('fc').value,'');
// Failed timestamp validation preserves both readings and the actual-dose input.
time();change($('fc'),'1.6');w.eval("confirmCalculatedDose('Leisure Time Spa Down',2,'tsp')");$('actualDoseAdded').checked=true;$('calculatedAddedAt').value='2026-10-21T09:59';const count=events().length;submit();assert.equal(events().length,count);assert.equal($('fc').value,'1.6');assert.ok($('calculatedActualAmount'));assert.match(alerts.at(-1),/at or after/);
$('cancelActualDose').click();assert.equal(button.textContent,'Save test');submit();assert.equal(events().filter(e=>e.type==='chemical_addition').length,2);
// A failure after confirmation must leave the same actual dose available to
// retry; never clear the form or record only half the combined entry.
time();change($('fc'),'2.2');w.eval("confirmCalculatedDose('7.5% liquid bleach',2,'fl oz')");change($('calculatedActualAmount'),'.25');change($('calculatedActualUnit'),'cup');$('calculatedAddedAt').value='2026-10-21T10:03';$('actualDoseAdded').checked=true;
const beforeFailure=events().length;w.eval('window.entrySave=save;save=()=>{throw Error("Simulated save failure")}');
assert.throws(()=>form.onsubmit({preventDefault(){},currentTarget:form}),/Simulated save failure/);
assert.equal(events().length,beforeFailure);assert.equal($('fc').value,'2.2');assert.equal($('doses').children.length,1);assert.equal($('doses').querySelector('.amount').value,'0.25');assert.equal($('doses').querySelector('.unit').value,'cup');
w.eval('save=window.entrySave');submit();assert.equal(events().length,beforeFailure+2);assert.equal(events().filter(e=>e.type==='chemical_addition').at(-1).amount,.25);
dom.window.close();console.log('PASS: streamlined test-only, dose-only and combined single-save paths; actual confirmation, units, timestamps, duplicate taps and failed validation');
