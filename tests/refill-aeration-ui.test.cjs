const assert=require('node:assert/strict'),fs=require('node:fs'),{JSDOM}=require('jsdom');
const html=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8').replace('render();calculate();connect();','render();calculate();');
let now=Date.parse('2026-11-09T20:00:10Z'),saved={},alerts=[];
function open(){
 const dom=new JSDOM(html,{url:'https://spa.test/',runScripts:'dangerously',beforeParse(w){
  const Real=w.Date;w.Date=class extends Real{constructor(...a){super(...(a.length?a:[now]))}static now(){return now}};
  for(const [k,v] of Object.entries(saved))w.localStorage.setItem(k,v);
  w.alert=m=>alerts.push(m);w.confirm=()=>true;w.scrollTo=()=>{};
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true};w.HTMLDialogElement.prototype.close=function(){this.open=false};
 }});
 const w=dom.window,$=id=>w.document.getElementById(id),run=s=>w.eval(s),change=e=>e.dispatchEvent(new w.Event('change',{bubbles:true})),submit=e=>e.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
 return {dom,w,$,run,change,submit};
}
async function main(){
 const outage=open();
 try{
  const {$,change,run,submit,w}=outage;
  const service=(action,time)=>{
   const form=$('maintenanceForm');
   form.querySelector('.time').value=time;
   $('maintenanceActivity').value=action;change($('maintenanceActivity'));
   assert.equal($('maintenanceActivity').value,action);
   submit(form);
  };
  run(`write([{id:'fill-1',type:'water_change',full:true,new_fill_cycle_id:'same',timestamp:'2026-11-08T09:00'},
    {id:'sample-1',type:'chemistry',fc_ppm:5,ph:7.5,fill_cycle_id:'same',timestamp:'2026-11-09T10:00'}]);render();setTab('maintenance')`);
  const original=run('JSON.stringify(read())');
  service('spa_offline','11:00');
  await new Promise(resolve=>setImmediate(resolve));
  assert.match($('drainStatus').textContent,/Filled · Out of service/);
  assert.equal(run('drainedAt(activeEvents())'),null);
  assert.equal(run('activeEvents().filter(e=>e.spa_service==="offline").length'),1);
  assert.equal(run('JSON.stringify(read().filter(e=>!e.spa_service))'),original);
  assert.equal(w.document.querySelector('[data-tab="soak"]').disabled,true);
  for(const tab of ['chemistry','trends','history','maintenance']){
   run('setTab("'+tab+'")');assert.equal($('tab-'+tab).hidden,false);
  }
  assert.equal($('soakPlanner'),null);
  assert.doesNotMatch($('nextActions').textContent,/enjoy the tub/i);
  assert.equal(run('activeEvents().filter(e=>e.type==="water_change").length'),1);
  assert.equal(run('filledOutAt(activeEvents(),SpaTime.parse("2026-11-09T10:59"))'),null);
  assert.equal(run('filledOutAt([...activeEvents(),{type:"water_change",full:true,timestamp:"2026-11-09T11:30"}])'),null);
  assert.equal(run('filledOutAt([...activeEvents(),{type:"maintenance",activity:"custom",spa_drained:true,timestamp:"2026-11-09T11:30"}])'),null);
  service('spa_online','12:00');
  assert.equal($('drainStatus').hidden,true);
  assert.equal(w.document.querySelector('[data-tab="soak"]').disabled,false);
  assert.equal(run('filledOutAt(activeEvents(),SpaTime.parse("2026-11-09T11:30")).spa_service'),'offline');
  assert.equal(run('activeEvents().find(e=>e.spa_service==="online").fill_cycle_id'),'same');
  assert.equal(run('JSON.stringify(read().filter(e=>!e.spa_service))'),original);
 }finally{outage.dom.window.close();}
 const check=open();
 try{
  const {$,change,run,w}=check;
  const task=(id,time,extra)=>({id,type:'maintenance',activity:'custom',timestamp:'2026-11-09T'+time,...extra});
  w.work=[
   task('prior','08:00',{custom_activity:'Shell cleaning'}),
   task('drain','09:00',{custom_activity:'Spa drained',spa_drained:true}),
   task('purge','09:15',{custom_activity:'Plumbing purge',product:'Ahh-Some'}),
   task('swap','10:00',{activity:'filter_swap',filter_set:'B'}),
   task('clean','10:15',{activity:'filter_clean',filter_set:'A'}),
   task('shell','11:00',{custom_activity:'Shell cleaning',product:'water only'}),
   task('later','12:00',{activity:'filter_replace',filter_set:'A'})
  ];
  run('write(work);render()');
  const clock=$('maintenanceForm').querySelector('.time');
  const purge=task('pre','08:45',{custom_activity:'Plumbing purge',product:'Ahh-Some'});
  w.pre=[w.work[1],purge,w.work[0]];
  const review=()=>run('refillServiceReview(pre,Date.now())');
  assert.equal(review().answers.purgeProduct,'logged');
  assert.equal(review().answers.shellCleaner,'');
  run('write(pre);render()');
  $('maintenanceActivity').value='water_change_full';change($('maintenanceActivity'));
  assert.equal($('purgeProduct').value,'logged');
  assert.match($('drainWork').textContent,/Ahh-Some.*Before drain/);
  run('write(work);render()');
  w.pre.push(task('previous','08:45',{type:'water_change',full:true}));
  assert.equal(review().answers.purgeProduct,'','exclude prep from prior fill');
  w.pre=[w.work[1],{...purge,timestamp:'2026-11-08T08:30'}];
  assert.equal(review().answers.purgeProduct,'','exclude stale work');
  clock.value='11:00';$('maintenanceActivity').value='water_change_full';change($('maintenanceActivity'));
  assert.equal($('purgeProduct').value,'logged');
  assert.equal($('shellCleaner').value,'logged');
  assert.equal($('fillFilterSet').value,'B');
  assert.match($('drainWork').textContent,/Ahh-Some/);
  assert.match($('drainWork').textContent,/PoolPure Filter/);
  const next=$('fillWizard').querySelector('.wizard-actions button:last-child');
  next.click();next.click();
  assert.equal($('saveMaintenance').hidden,false);
  clock.value='10:30';change(clock);
  assert.equal($('saveMaintenance').hidden,true,'review missing information after changing the refill time');
  assert.equal($('shellCleaner').value,'','exclude earlier cycles and service after refill time');
  $('fillFilterSet').value='A';change($('fillFilterSet'));
  clock.value='11:30';change(clock);
  assert.equal($('shellCleaner').value,'logged');assert.equal($('fillFilterSet').value,'A');
  run('write([...work,{...work[2],id:"corrected",supersedes_event_id:"purge",custom_activity:"Other"}]);render()');
  assert.equal($('purgeProduct').value,'','corrected records replace previous evidence');
  assert.equal($('fillFilterSet').value,'A');
  run('write([...work,{id:"refilled",type:"water_change",full:true,new_fill_cycle_id:"next",timestamp:"2026-11-09T11:20"}]);render()');
  assert.equal($('drainWork').hidden,true);
  assert.equal($('shellCleaner').value,'');
  run(`write([...read(),
    {id:'older',type:'water_change',full:true,new_fill_cycle_id:'old',timestamp:'2026-10-01T15:00'},
    {id:'old-test',type:'chemistry',fill_cycle_id:'old',timestamp:'2026-10-02T15:00',ph:7.4},
    {id:'old-drain',type:'maintenance',activity:'custom',spa_drained:true,timestamp:'2026-10-03T15:00'},
    {id:'new-test',type:'chemistry',fill_cycle_id:'next',timestamp:'2026-11-09T11:21',ph:7.6},
    {id:'last-drain',type:'maintenance',activity:'custom',spa_drained:true,timestamp:'2026-11-09T11:30'}
  ]);render();setTab("trends")`);
  assert.equal($('archiveFill').options.length,2); // the unmatched drain has no water history
  assert.equal(run('chartInspection.get("trendCharts-ph").plotted[0].v'),7.6);
  $('archiveFill').value='older';change($('archiveFill'));
  assert.equal(run('chartInspection.get("trendCharts-ph").plotted[0].v'),7.4);
  assert.equal(run('chartInspection.get("trendCharts-ph").end'),run('entryTime("2026-10-03T15:00")'));
  assert.equal($('trendCharts').querySelector('[data-forecast-retest]'),null);
 }finally{check.dom.window.close();}
 let app=open();
 try{
  let {$,run,change,submit}=app;
  $('maintenanceActivity').value='water_change_full';change($('maintenanceActivity'));
  const next=$('fillWizard').querySelector('.wizard-actions button:last-child');
  assert.equal($('purgeProduct').value,'');
  assert.equal($('shellCleaner').value,'');
  assert.equal($('fillFilterSet').value,'');
  next.click();assert.ok(!$('fillFilterSet').parentElement.hidden);
  assert.ok($('fillPrepError').textContent);
  $('fillFilterSet').value='B';$('purgeProduct').value='none';$('shellCleaner').value='logged';
  next.click();next.click();
  $('fillFc').value='0';$('fillPh').value='7.3';$('fillTa').value='210';$('fillCh').value='175';$('fillTemp').value='100';
  $('fillWizard').querySelector('[data-fill-check="Circulation"]').checked=true;
  submit($('maintenanceForm'));await Promise.resolve();
  assert.equal(run('read().filter(e=>e.type==="water_change").length'),1);
  assert.equal(run('serviceLast("filter_swap",activeEvents()).filter_set'),'B');
  assert.equal(run('read().filter(e=>e.type==="maintenance").length'),0);
  assert.equal(run('read().find(e=>e.full).preparation.shell_cleaning'),'logged');
  await new Promise(resolve=>setImmediate(resolve)); // let the async save guard release
  $('maintenanceActivity').value='water_change_full';change($('maintenanceActivity'));
  assert.equal($('saveMaintenance').hidden,true,'new wizard starts at filter and cleaning');
  assert.equal($('fillFilterSet').value,'');
  $('maintenanceActivity').value='filter_clean';change($('maintenanceActivity'));
  $('addServiceItem').click();
  const extra=$('serviceExtras').querySelector('select');
  extra.value='filter_clean';change(extra);
  $('serviceExtras').querySelector('[data-filter]').value=$('filterSet').value;
  submit($('maintenanceForm'));await Promise.resolve();
  assert.match(alerts.pop(),/twice/);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(run('read().filter(e=>e.type==="maintenance").length'),0);
  $('serviceExtras').querySelector('button').click();
  assert.equal($('serviceExtras').children.length,0);
  assert.equal(run('read().filter(e=>e.type==="chemistry").length'),1);
  assert.equal(run('read().find(e=>e.type==="chemistry").temperature_f'),100);
  assert.equal(run('read().find(e=>e.type==="water_change").startup_checks[0]'),'Circulation');
  assert.equal($('refillStartup').open,true);assert.match($('refillTasks').textContent,/No|no calcium addition/);
  run('setTab("maintenance")');
  $('refillTasks').querySelector('[data-startup-go="aerate"]').click();
  assert.equal($('tab-maintenance').hidden,false);assert.equal($('refillAeration').open,true);
  $('refillAerationMinutes').value='20';$('refillStartAeration').click();$('refillStartAeration').click();
  assert.equal(run('read().filter(aerationSessionStart).length'),1);
  const started=run('read().find(aerationSessionStart)');assert.equal(started.timestamp_instant,new Date(now).toISOString());
  assert.equal(started.aeration_session.intended_minutes,20);assert.equal(started.aeration_session.aerating_seats,4);assert.equal(started.exposure,undefined);
  assert.equal($('stopAeration').hidden,false);
  run('setTab("chemistry")');$('nextActions').querySelector('[data-action-focus="aeration"]').click();
  assert.equal($('tab-soak').hidden,false);assert.equal(app.w.document.activeElement,$('stopAeration'));
  saved={...app.w.localStorage};app.dom.window.close();now+=6.5*60000;app=open();({$,run,change,submit}=app);
  assert.match($('aerationActive').textContent,/6:30.*20 min planned/);assert.equal($('stopAeration').hidden,false);
  assert.match($('refillAerationStatus').textContent,/6:30.*20 min planned/);
  assert.equal(run('elapsedAerationView(activeEvents(),Date.now()).find(isExposure).exposure.duration_minutes'),6.5);
  assert.equal(run('aerationMetrics(elapsedAerationView(activeEvents(),Date.now()).find(isExposure)).seatMinutes'),26);
  $('refillStopAeration').click();$('stopAeration').click();
  assert.equal(run('activeEvents().filter(aerationSessionStart).length'),0);
  const completed=run('activeEvents().filter(isExposure)');assert.equal(completed.length,1);
  assert.equal(completed[0].aeration_session_id,started.id);assert.equal(completed[0].exposure.duration_minutes,6.5);
  assert.equal(completed[0].exposure.ended_at_instant,new Date(now).toISOString());assert.equal($('stopAeration').hidden,true);
  const stored=run('read().find(aerationSessionStart)');assert.equal(JSON.stringify(stored),JSON.stringify(started));
  // A concurrent stop after sync may add another immutable audit record, but
  // must never count its exposure a second time.
  app.w.replay={...completed[0],id:'duplicate-finish-fixture',created_at:new Date(now+1000).toISOString()};
  run('write([...read(),replay]);render()');assert.equal(run('activeEvents().filter(isExposure).length'),1);
  const id=run('activeEvents().find(isExposure).id');app.w.document.querySelector('[data-edit="'+id+'"]').click();
  $('editAerationMinutes').value='5';$('editReason').value='Correct actual finish';submit($('editRecordForm'));
  assert.equal(run('activeEvents().find(isExposure).exposure.duration_minutes'),5);
  assert.equal(run('activeEvents().filter(isExposure).length'),1);
  $('refillAeration').open=true;
  $('refillAirControls').value='closed';$('refillStartAeration').click();
  now+=3*60000;$('refillStopAeration').click();
  assert.equal(run('activeEvents().filter(isExposure).length'),2);
  assert.equal(run('activeEvents().filter(isExposure).sort(timelineOrder).at(-1).exposure.air_on'),false);
  assert.equal(run('activeEvents().filter(isExposure).sort(timelineOrder).at(-1).exposure.duration_minutes'),3);
  assert.deepEqual(alerts,[]);
 }finally{app.dom.window.close();}
}
main().then(()=>console.log('PASS: real wizard startup, immediate aeration persistence, reload, elapsed-only exposure, early finish, duplicate prevention and correction')).catch(e=>{console.error(e);process.exitCode=1;});
