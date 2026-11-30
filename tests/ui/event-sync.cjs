const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{JSDOM,VirtualConsole}=require('jsdom');
const html=fs.readFileSync(path.join(__dirname,'../../index.html'),'utf8').replace('render();calculate();connect();','render();calculate();');
const initial={id:'ui-queue-first',type:'note',timestamp:'2026-10-02T12:00',notes:'Synthetic UI fixture'},later={...initial,id:'ui-queue-second'};
let entered,release;const waiting=new Promise(r=>entered=r),resume=new Promise(r=>release=r),files=new Map(),errors=[],requests=[];
const vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));
const dom=new JSDOM(html,{url:'https://spa.test/',runScripts:'dangerously',virtualConsole:vc,beforeParse(w){
 w.localStorage.setItem('j365_spa_events_v2',JSON.stringify([initial]));w.scrollTo=()=>{};w.alert=m=>errors.push(m);w.confirm=()=>true;w.HTMLDialogElement.prototype.showModal=function(){this.open=true};w.HTMLDialogElement.prototype.close=function(){this.open=false};
 w.fetch=async(path,options={})=>{
  requests.push({path:String(path),method:options.method??'GET'});const month=String(path).split('month=')[1];
  if(!String(path).startsWith('/api/events?month='))return Response.json({error:'Isolated UI test'},{status:401});
  if(!files.has(month))files.set(month,[]);
  if(options.method!=='POST')return Response.json({sha:'fixture-sha',document:{schema_version:2,year_month:month,events:files.get(month)}});
  const body=JSON.parse(options.body);if(requests.filter(r=>r.method==='POST').length===1){entered();await resume;}
  files.set(month,body.document.events);return Response.json({ok:true,sha:'saved-fixture'});
 };
}});
(async()=>{try{
 const w=dom.window,$=id=>w.document.getElementById(id);w.extra=later;
 const upload=w.eval('session={user:"jglisson8",csrf:"isolated"};syncMonths(["2026-10"])');await waiting;
 w.eval('save([extra],"UI fixture")');assert.equal($('syncState').textContent,'Syncing…');assert.match($('backupStatus').textContent,/2 record\(s\) awaiting backup/);
 assert.equal(JSON.parse(w.localStorage.getItem('j365_backed_up_ids')||'[]').includes(later.id),false);
 release();await upload;assert.equal($('syncState').textContent,'Synced');assert.match($('backupStatus').textContent,/0 record\(s\) awaiting backup/);
 assert.equal(files.get('2026-10').length,2);assert.equal(w.eval('read().length'),2);assert.equal(w.eval('eventSyncPending()'),false);
 assert.ok(requests.every(r=>r.path.startsWith('/api/events?month=')||r.path==='/api/weather'&&r.method==='GET'),JSON.stringify(requests));assert.deepEqual(errors,[]);
 console.log('PASS: actual DOM keeps Syncing/backup counts accurate during overlapping saves and shows Synced only after both acknowledgements; no real requests');
}finally{dom.window.close();}})().catch(error=>{console.error(error);process.exitCode=1});
