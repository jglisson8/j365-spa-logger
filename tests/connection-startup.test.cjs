const assert=require('node:assert/strict'),harness=require('./app-harness.cjs');
(async()=>{
 const h=harness();h.c.location.hostname='j365-spa-sync.jglisson8.workers.dev';
 const original=JSON.stringify([{id:'connection-saved-note',type:'note',timestamp:'2026-12-10T12:00',notes:'Synthetic retained data'}]);h.storage.set('j365_spa_events_v2',original);
 let aborted=false;
 h.c.AbortSignal={timeout:ms=>{assert.equal(ms,20000);return AbortSignal.timeout(10)}};
 h.c.fetch=(path,options)=>new Promise((resolve,reject)=>{assert.equal(path,'/api/me');options?.signal?.addEventListener('abort',()=>{aborted=true;reject(options.signal.reason)},{once:true})});
 const outcome=await Promise.race([h.run('connect()').then(()=>true),new Promise(resolve=>setTimeout(()=>resolve(false),100))]);
 assert.equal(outcome,true,'The initial session check must finish after a bounded timeout');assert.equal(aborted,true);assert.equal(h.run('session'),null);assert.match(h.element('identity').innerHTML,/Sign in with GitHub/);assert.equal(h.element('syncState').textContent,'Local only');assert.equal(h.storage.get('j365_spa_events_v2'),original);
 for(const body of [{user:'jglisson8'},{user:'',csrf:''}]){h.c.fetch=async()=>Response.json(body);await h.run('connect()');assert.equal(h.run('session'),null,'Malformed session replies must not hide sign-in or claim an authenticated user');}
 console.log('PASS: hung/malformed startup session checks recover to sign-in without modifying saved records');
})().catch(e=>{console.error(e);process.exitCode=1});
