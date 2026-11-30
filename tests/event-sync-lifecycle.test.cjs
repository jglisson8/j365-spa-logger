const assert=require('node:assert/strict'),{note,device,server}=require('./event-sync.test.cjs');
const seed=(h,...rows)=>{h.c.rows=rows;h.run('write(rows)');};
function timers(h){const list=[];h.c.setTimeout=(fn,delay)=>{const timer={fn,delay,cancelled:false};list.push(timer);return timer;};h.c.clearTimeout=t=>{t.cancelled=true;};return list;}
const ack=h=>JSON.parse(h.storage.get('j365_backed_up_ids')||'[]');
(async()=>{
 // Offline saves and absent/legacy queue metadata are recovered from stored IDs.
 let h=device(),s=server(h),a=note('offline-entry');h.c.navigator.onLine=false;h.c.a=a;
 h.run('save([a],"Offline fixture")');assert.equal(s.requests.length,0);assert.ok(h.run('eventSyncPending()'));assert.equal(ack(h).length,0);
 let reloaded=device(new Map(h.storage)),rs=server(reloaded);await reloaded.run('syncMonths([])');assert.equal(rs.files.get('2026-10').events[0].id,a.id);assert.equal(reloaded.run('eventSyncPending()'),false);
 h=device();seed(h,note('legacy-unacked'));s=server(h);await h.run('syncMonths([])');assert.equal(ack(h)[0],'legacy-unacked');

 // Reload with a request still in flight: two clients may race, but IDs do not duplicate.
 h=device();seed(h,note('interrupted-entry'));s=server(h,{pause:true});let first=h.run('syncMonths(["2026-10"])');await s.entered.promise;
 reloaded=device(new Map(h.storage));rs=server(reloaded,{files:s.files});await reloaded.run('syncMonths([])');s.release.resolve();await first;
 assert.equal(s.files.get('2026-10').events.length,1);assert.equal(ack(reloaded)[0],'interrupted-entry');

 // One failed month must not starve another, or incorrectly show Synced.
 h=device();seed(h,note('bad-month'),note('good-month','2026-11'));s=server(h);timers(h);s.setFailure(month=>month==='2026-10'?Object.assign(Error('Unavailable'),{status:503}):null);
 assert.equal(await h.run('syncMonths(["2026-11","2026-10"])'),false);assert.deepEqual(ack(h),['good-month']);assert.equal(h.element('syncState').textContent,'Sync pending');
 assert.deepEqual(Array.from(h.run('Object.keys(readEventSyncQueue())')),['2026-10']);s.setFailure(null);await h.run('syncMonths([])');assert.equal(ack(h).length,2);

 // Transient retries are automatic but bounded; failed requests retain the queue.
 h=device();seed(h,note('retry-entry'));s=server(h);let clock=timers(h);s.setFailure(Object.assign(Error('Unavailable'),{status:503}));await h.run('syncMonths([])');
 for(let i=0;i<3;i++){assert.equal(clock[i].delay,[5000,15000,60000][i]);clock[i].fn();await h.run('eventSyncPromise');}
 assert.equal(clock.length,3);assert.equal(s.requests.length,4);assert.equal(ack(h).length,0);assert.ok(h.run('eventSyncPending()'));
 s.setFailure(null);await h.run('syncMonths([])');assert.equal(h.element('syncState').textContent,'Synced');
 h=device();seed(h,note('rate-limited'));s=server(h);clock=timers(h);s.setFailure(Object.assign(Error('Rate limited'),{status:429,retryAfter:'120'}));await h.run('syncMonths([])');assert.equal(clock[0].delay,120000);
 h=device();seed(h,note('long-rate-limit'));s=server(h);clock=timers(h);s.setFailure(Object.assign(Error('Rate limited'),{status:429,retryAfter:'900'}));await h.run('syncMonths([])');assert.equal(clock[0].delay,900000,'Do not retry earlier than the server permits');

 // Authentication/validation failures do not retry indefinitely or acknowledge records.
 for(const status of [400,401,403,422]){
  h=device();seed(h,note('auth-'+status));s=server(h);clock=timers(h);s.setFailure(Object.assign(Error('Rejected'),{status}));await h.run('syncMonths([])');
  assert.equal(clock.length,0);assert.equal(ack(h).length,0);assert.ok(h.run('eventSyncPending()'));
  if([401,403].includes(status))assert.equal(h.element('syncState').textContent,'Local only');
  s.setFailure(null);h.run('session={user:"jglisson8",csrf:"reauthorized"}');await h.run('syncMonths([])');assert.equal(ack(h).length,1);
 }
 h=device();seed(h,note('renewed-session'));s=server(h);let renewed=false;s.setFailure(()=>{if(!renewed){renewed=true;h.run('session={user:"jglisson8",csrf:"renewed"}');return Object.assign(Error('Old session expired'),{status:401});}return null;});
 assert.equal(await h.run('syncMonths([])'),true);assert.equal(h.run('session.csrf'),'renewed');assert.equal(ack(h).length,1,'A stale request cannot invalidate a newly established session');

 // A SHA conflict refetches and merges the remote record; repeated conflicts stop.
 h=device();seed(h,note('local-conflict'));s=server(h);let conflicts=0;s.setFailure((month,method)=>{if(method==='POST'&&conflicts++===0){s.files.set(month,{sha:'remote-update',events:[note('other-device')]});return Object.assign(Error('Conflict'),{status:409});}return null;});
 await h.run('syncMonths([])');assert.equal(s.files.get('2026-10').events.length,2);assert.equal(ack(h).length,2);
 h=device();seed(h,note('repeated-conflict'));s=server(h);timers(h);s.setFailure((m,method)=>method==='POST'?Object.assign(Error('Conflict'),{status:409}):null);await h.run('syncMonths([])');assert.equal(s.requests.filter(r=>r.method==='POST').length,2);assert.equal(ack(h).length,0);

 // A missing acknowledgement is not success. A later GET recovers the committed record.
 h=device();seed(h,note('lost-reply'));s=server(h,{reply:()=>({})});timers(h);assert.equal(await h.run('syncMonths([])'),false);assert.equal(ack(h).length,0);
 await h.run('syncMonths([])');assert.equal(ack(h).length,1);assert.equal(s.requests.filter(r=>r.method==='POST').length,1);

 // A save triggered during final render must join the same drain, not fall into a gap.
 h=device();seed(h,note('render-first'));s=server(h);h.c.extra=note('render-second');h.run('added=false;render=()=>{if(!added){added=true;save([extra],"Render fixture")}}');await h.run('syncMonths([])');assert.equal(s.files.get('2026-10').events.length,2);assert.equal(h.run('eventSyncPending()'),false);

 // Acknowledgement-storage failure is visible and recoverable without another POST.
 h=device();seed(h,note('quota-entry'));s=server(h);clock=timers(h);const originalSet=h.c.localStorage.setItem;
 h.c.localStorage.setItem=(key,value)=>{if(key==='j365_backed_up_ids')throw Object.assign(Error('Quota exceeded'),{name:'QuotaExceededError'});originalSet(key,value);};
 assert.equal(await h.run('syncMonths([])'),false);assert.equal(h.run('read().length'),1);assert.equal(clock.length,0);assert.equal(h.element('syncState').textContent,'Sync pending');
 h.c.localStorage.setItem=originalSet;await h.run('syncMonths([])');assert.equal(ack(h).length,1);assert.equal(s.requests.filter(r=>r.method==='POST').length,1);

 // Queue metadata cannot cause destructive history migration or arbitrary API paths.
 h=device();seed(h,note('queue-recovery'));h.storage.set('j365_event_sync_queue_v1','{broken');s=server(h);await h.run('syncMonths([])');assert.equal(ack(h).length,1);
 const before=JSON.stringify([...h.storage]);h.c.location.pathname='/guest';assert.equal(await h.run('syncMonths(["2026-11"])'),false);assert.equal(JSON.stringify([...h.storage]),before);
 // Metadata quota failures leave the saved event available for reconstruction.
 h=device();seed(h,note('queue-quota'));s=server(h);const setQueue=h.c.localStorage.setItem;
 h.c.localStorage.setItem=(key,value)=>{if(key==='j365_event_sync_queue_v1')throw Object.assign(Error('Quota exceeded'),{name:'QuotaExceededError'});setQueue(key,value);};
 assert.equal(await h.run('syncMonths([])'),false);assert.equal(s.requests.length,0);assert.equal(h.run('read()[0].id'),'queue-quota');h.c.localStorage.setItem=setQueue;await h.run('syncMonths([])');assert.equal(ack(h)[0],'queue-quota');
 // Every request has a deadline. Test both native and older-browser abort support.
 for(const fallback of [false,true]){
  h=device();seed(h,note('timeout-'+fallback));clock=timers(h);let aborted=false;
  h.c.AbortSignal=fallback?{}:{timeout:ms=>{assert.equal(ms,20000);return AbortSignal.timeout(10);}};
  if(fallback){h.c.AbortController=AbortController;const originalTimer=h.c.setTimeout;h.c.setTimeout=(fn,delay)=>delay===20000?setTimeout(fn,10):originalTimer(fn,delay);h.c.clearTimeout=t=>{if(t?.fn)t.cancelled=true;else clearTimeout(t);};}
  h.c.fetch=(path,options)=>new Promise((resolve,reject)=>options.signal.addEventListener('abort',()=>{aborted=true;reject(options.signal.reason);},{once:true}));
  const keepAlive=setTimeout(()=>{},100);try{assert.equal(await h.run('syncMonths([])'),false);}finally{clearTimeout(keepAlive);}
  assert.ok(aborted);assert.equal(ack(h).length,0);assert.ok(h.run('eventSyncPending()'));assert.equal(h.element('syncState').textContent,'Sync pending');
 }
 console.log('PASS: offline/reload recovery, in-flight interruption, fair draining, bounded retries/rate limits, auth, conflicts, lost acknowledgements, final-render saves, quota and guest isolation');
})().catch(error=>{console.error(error);process.exitCode=1});
