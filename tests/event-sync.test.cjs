const assert=require('node:assert/strict'),harness=require('./app-harness.cjs');
const note=(id,month='2026-10')=>({id,type:'note',timestamp:month+'-02T12:00',notes:'Synthetic queue fixture'});
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
function device(storage){const h=harness(storage);h.run('session={user:"jglisson8",csrf:"fixture"};render=()=>{}');return h;}
function server(h,{pause=false,files=new Map(),reply=null}={}){
 const requests=[],entered=deferred(),release=deferred();let held=false,fail=null;
 h.c.mockApi=async(path,options)=>{
  const month=path.split('month=')[1],method=options?.method??'GET';requests.push({month,method});const error=typeof fail==='function'?fail(month,method):fail;if(error)throw error;
  if(!files.has(month))files.set(month,{sha:'sha-0',events:[]});const file=files.get(month);
  if(method==='GET')return {sha:file.sha,document:{schema_version:2,year_month:month,events:structuredClone(file.events)}};
  const payload=JSON.parse(options.body);
  if(pause&&!held){held=true;entered.resolve();await release.promise;}
  if(payload.sha!==file.sha)throw Object.assign(Error('Conflict'),{status:409});
  file.events=structuredClone(payload.document.events);file.sha='sha-'+requests.length;
  return reply?reply(file):{ok:true,sha:file.sha};
 };h.run('api=mockApi');return {files,requests,entered,release,setFailure:e=>fail=e};
}
if(require.main===module)(async()=>{
 for(const month of ['2026-10','2026-11']){
  const h=device(),remote=server(h,{pause:true}),a=note('queue-first'),b=note('queue-second',month);h.c.rows=[a];h.run('write(rows)');
  const first=h.run('syncMonths(["2026-10"])');await remote.entered.promise;
  h.c.b=b;h.run('write(merge(read(),[b]))');const second=h.run('syncMonths([b.timestamp.slice(0,7)])');
  assert.doesNotMatch(h.element('syncState').textContent,/^(Synced|Backed up)$/);
  assert.ok(!JSON.parse(h.storage.get('j365_backed_up_ids')||'[]').includes(b.id),'Never acknowledge an entry that was not uploaded');
  remote.release.resolve();await Promise.all([first,second]);
  assert.ok(remote.files.get(month)?.events.some(e=>e.id===b.id),'A save during upload must be drained, in the same or another month');
  assert.deepEqual(JSON.parse(h.storage.get('j365_backed_up_ids')).sort(),[a.id,b.id].sort());
  assert.equal(h.run('read().length'),2);assert.equal(h.element('syncState').textContent,'Synced');
 }
 console.log('PASS: overlapping same/cross-month saves drain and only remotely acknowledged records show Synced');
})().catch(error=>{console.error(error);process.exitCode=1});
module.exports={note,deferred,device,server};
