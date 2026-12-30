const assert=require('node:assert/strict'),fs=require('node:fs'),{JSDOM}=require('jsdom');
const html=fs.readFileSync('index.html','utf8').replace('render();calculate();connect();','render();calculate();');
const now=Date.parse('2026-11-12T19:00:00-07:00');
const dom=new JSDOM(html,{url:'https://spa.test/',runScripts:'dangerously',beforeParse(w){
 const Real=w.Date;w.Date=class extends Real{constructor(...args){super(...(args.length?args:[now]))}static now(){return now;}};
 w.scrollTo=()=>{};
}});
const {window:w}=dom,run=s=>w.eval(s);
const event=(id,activity,filter_set,timestamp)=>({id,type:'maintenance',activity,filter_set,timestamp});
const rinse=event('poolpure-rinse','filter_rinse','A','2026-10-25T15:12');
const clean=event('poolpure-clean','filter_clean','A','2026-11-07T15:00');
const install=event('jacuzzi-install','filter_replace','B','2026-11-07T16:00');
try{
 w.rows=[rinse,clean,install];const original=JSON.stringify(w.rows);
 run('write(rows);render()');
 const d=w.document,byId=id=>d.getElementById(id);
 assert.ok(byId('openSettings'),'owner settings gear');
 byId('openSettings').click();
 assert.equal(byId('tab-settings').hidden,false);
 for(const id of ['productLibrary','chartBoundsSettings','serviceSettings','guestManagement','sourceWaterSettings','forecastPerformanceSummary','appConnectionSettings','refillSettings','syncNow']){
   assert.ok(byId('tab-settings').contains(byId(id)),id);
   assert.equal(d.querySelectorAll('#'+id).length,1);
 }
 d.querySelector('[data-tab="maintenance"]').click();
 assert.equal(d.querySelectorAll('#serviceBoard [data-service-log]').length,6);
 assert.match(byId('serviceBoard').textContent,/Jacuzzi Filter/);
 d.querySelector('#serviceBoard [data-service-log="filter_rinse"]').click();
 assert.equal(byId('maintenanceActivity').value,'filter_rinse');
 assert.equal(byId('filterSet').value,'B');
 d.querySelector('[data-service-log="uv_bulb_replace"]').click();
 assert.equal(byId('maintenanceActivity').value,'uv_bulb_replace');
 byId('maintenanceNotes').value='Keep this draft';
 d.querySelector('[data-service-log="filter_clean"]').click();
 assert.equal(byId('maintenanceActivity').value,'uv_bulb_replace');
 assert.equal(byId('maintenanceNotes').value,'Keep this draft');
 assert.equal(run('JSON.stringify(read())'),original,'Opening a reminder must not log service');
 assert.match(w.document.getElementById('nextService').textContent,/Filter rinse \(Jacuzzi Filter\).*in 25 days/);
 assert.match(w.document.getElementById('maintenanceDue').textContent,/Filter rinse \(Jacuzzi Filter\): 2026-11-07 · due in 25 days/);
 assert.equal(run("serviceLast('filter_rinse',rows).id"),install.id);
 assert.equal(run("serviceLast('filter_clean',rows).id"),clean.id,'The separate deep-clean reminder is unchanged');
 assert.equal(JSON.stringify(w.rows),original);
 w.rows.push(event('inactive-clean','filter_clean','A','2026-11-10T12:00'),event('unknown-rinse','filter_rinse','Unknown','2026-11-11T12:00'),event('future-rinse','filter_rinse','B','2026-11-14T12:00'));
 assert.equal(run("serviceLast('filter_rinse',rows).id"),install.id);
 w.rows.push(event('installed-clean','filter_clean','B','2026-11-12T12:00'));
 assert.equal(run("serviceLast('filter_rinse',rows).id"),'installed-clean');
 w.rows.push(event('installed-rinse','filter_rinse','B','2026-11-12T13:00'));
 assert.equal(run("serviceLast('filter_rinse',rows).id"),'installed-rinse');
 w.rows.push({type:'water_change',full:true,filter_set:'B',id:'same-set',timestamp:'2026-11-12T13:15'});
 assert.equal(run("serviceLast('filter_swap',rows).id"),install.id);
 assert.equal(run("serviceLast('filter_rinse',rows).id"),'installed-rinse');
 w.rows.push({type:'water_change',full:true,filter_set:'A',id:'changed-set',timestamp:'2026-11-12T13:30'});
 assert.equal(run("serviceLast('filter_swap',rows).id"),'changed-set');
 w.rows.push(event('poolpure-reinstall','filter_swap','A','2026-11-12T14:00'));
 assert.equal(run("serviceLast('filter_rinse',rows).id"),'poolpure-reinstall');
 assert.equal(run("serviceLast('filter_rinse',rows.slice(0,2)).id"),rinse.id,'Old histories without installation still have a reminder');
 w.rows.push(event('unknown-install','filter_swap','Unknown','2026-11-12T15:00'));
 assert.equal(run("serviceLast('filter_rinse',rows).id"),'unknown-install','Do not assign older rinse to an unidentified installation');
 const task=(day,activity,set,extra={})=>({...event(activity+day,activity,set,'2026-11-'+day+'T12:00'),...extra});
 const condition=(day,key,value)=>task(day,key,null,{type:'note',operating_condition:{key,value}});
 w.rows=[
   task('01','filter_swap','A'),task('01','uv_bulb_replace'),task('01','quartz_sleeve_clean'),
   task('03','custom',null,{spa_drained:true}),task('04','filter_swap','B'),
   task('05','filter_clean','A'),task('06','partial',null,{type:'water_change',full:false}),
   task('07','fill','B',{type:'water_change',full:true,new_fill_cycle_id:'refilled'}),
   condition('08','uv_enabled',false),condition('10','uv_enabled',true),
   task('09','filter_swap','A'),task('11','filter_clean','B')
 ].reverse();
 const snapshot=JSON.stringify(w.rows);
 run('write(rows);render()');
 const due=byId('maintenanceDue').textContent;
 assert.match(due,/UV bulb replacement: 2026-11-01 · due in 360 days/);
 assert.match(due,/Quartz sleeve cleaning: 2026-11-01 · due in 358 days/);
 assert.match(due,/Filter deep clean \(PoolPure Filter\): 2026-11-05 · due in 57 days/);
 assert.match(byId('nextService').textContent,/PoolPure Filter.*in 27 days/);
 const status=set=>d.querySelector('[data-filter-life="'+set+'"]').textContent;
 assert.match(status('A'),/Installed.*5 days.*2026-11-05/);
 assert.match(status('B'),/Spare.*2 days.*2026-11-11/);
 assert.equal(run('JSON.stringify(read())'),snapshot);
 w.rows.push(task('12','filter_swap','B'));
 run('write(rows);render()');
 assert.match(status('B'),/Installed.*2 days/);
 assert.match(byId('nextService').textContent,/Jacuzzi Filter.*in 30 days/);
 w.rows.push(task('12','filter_replace','B',{timestamp:'2026-11-12T13:00'}));
 run('write(rows);render()');
 assert.match(status('B'),/Installed.*0 days/);
 assert.doesNotMatch(status('B'),/2026-11-11/);
 assert.match(status('A'),/Spare.*5 days/);
 const off=condition('10','circulation_enabled',false);
 w.rows.push(off,condition('12','circulation_enabled',true));
 run('write(rows);render()');
 assert.match(status('A'),/Spare.*3 days/);
 assert.match(byId('maintenanceDue').textContent,/UV bulb replacement: 2026-11-01 · due in 362 days/);
 w.rows.push({...condition('11','circulation_enabled',false),supersedes_event_id:off.id});
 run('write(rows);render()');
 assert.match(status('A'),/Spare.*4 days/);
 assert.match(byId('maintenanceDue').textContent,/UV bulb replacement: 2026-11-01 · due in 361 days/);
 assert.equal(run('JSON.stringify(read())'),JSON.stringify(w.rows));
}finally{dom.window.close();}
console.log('PASS: installed-set rinse reminder, legacy fallback, off-tub service exclusion and home/maintenance parity');
