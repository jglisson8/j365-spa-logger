// Owner-only, local-first queue. Queue tokens never enter the spa event schema.
const EVENT_SYNC_QUEUE_KEY='j365_event_sync_queue_v1';
let eventSyncPromise=null,eventSyncRetryTimer=null,eventSyncRetryCount=0,eventSyncError=null;
const EVENT_SYNC_RETRY_MS=[5000,15000,60000];
function eventSyncMonthValid(month){return typeof month==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(month);}
function eventAcknowledgedIds(){const ids=readSyncJSON('j365_backed_up_ids',[]);return new Set(Array.isArray(ids)?ids.filter(id=>typeof id==='string'):[]);}
function readEventSyncQueue(){
 const value=readSyncJSON(EVENT_SYNC_QUEUE_KEY,null);
 return value?.schema_version===1&&value.months&&typeof value.months==='object'&&!Array.isArray(value.months)?Object.fromEntries(Object.entries(value.months).filter(([m,token])=>eventSyncMonthValid(m)&&typeof token==='string'&&token.length>0&&token.length<=128)):{};
}
function writeEventSyncQueue(months){localStorage.setItem(EVENT_SYNC_QUEUE_KEY,JSON.stringify({schema_version:1,months}));}
function unacknowledgedEventMonths(){const ids=eventAcknowledgedIds();return [...new Set(read().filter(e=>!ids.has(e.id)).map(e=>e.timestamp?.slice(0,7)).filter(eventSyncMonthValid))];}
function eventSyncPending(){return Object.keys(readEventSyncQueue()).length>0||unacknowledgedEventMonths().length>0;}
function enqueueEventSync(months){
 if(!Array.isArray(months)||months.some(m=>!eventSyncMonthValid(m)))throw Error('Invalid event sync month');
 const queue=readEventSyncQueue();for(const month of months)queue[month]=id();
 for(const month of unacknowledgedEventMonths())if(!queue[month])queue[month]=id();
 writeEventSyncQueue(queue);return queue;
}
function updateEventSyncState(){
 if(guestPage())return;
 const pending=eventSyncPending()||configPending||hasServicePatch()||hasProductPatch()||!!eventSyncError;
 const recovery=SpaHistoryStorage.status().blocked;
 $('syncState').textContent=recovery?'Recovery needed':syncing?'Syncing…':!session?'Local only':pending?'Sync pending':'Synced';
 $('syncState').className=recovery||syncing||!session||pending?'warn':'ok';
}
function cancelEventSyncRetry(){if(eventSyncRetryTimer!=null&&typeof clearTimeout==='function')clearTimeout(eventSyncRetryTimer);eventSyncRetryTimer=null;}
function scheduleEventSyncRetry(error){
 if(error?.code==='HISTORY_RECOVERY')return;
 if(!session||guestPage()||navigator.onLine===false||eventSyncRetryTimer!=null||eventSyncRetryCount>=EVENT_SYNC_RETRY_MS.length)return;
 if(error?.status&&![408,409,425,429].includes(error.status)&&error.status<500)return;
 if(error?.name==='QuotaExceededError'||/quota|conflicting versions|invalid sync month/i.test(error?.message??''))return;
 let delay=EVENT_SYNC_RETRY_MS[eventSyncRetryCount++];
 if(error?.retryAfter){const seconds=Number(error.retryAfter),until=Number.isFinite(seconds)?seconds*1000:Date.parse(error.retryAfter)-Date.now();if(Number.isFinite(until))delay=Math.max(delay,Math.min(2147483647,until));}
 eventSyncRetryTimer=setTimeout(()=>{eventSyncRetryTimer=null;void syncMonths([],{automatic:true});},delay);
}
async function eventSyncRequest(path,options){
 let signal=null,timer=null;
 if(typeof AbortSignal!=='undefined'&&typeof AbortSignal.timeout==='function')signal=AbortSignal.timeout(20000);
 else if(typeof AbortController!=='undefined'){const controller=new AbortController();signal=controller.signal;timer=setTimeout(()=>controller.abort(),20000);}
 try{return await api(path,signal?{...options,signal}:options);}
 finally{if(timer!=null&&typeof clearTimeout==='function')clearTimeout(timer);}
}
async function syncMonth(month,retry=true){
 if(historyNeedsRecovery())throw SpaHistoryStorage.error();
 if(!eventSyncMonthValid(month))throw Error('Invalid sync month');
 const remote=await eventSyncRequest(`/api/events?month=${month}`);
 if(!(remote.sha===null||typeof remote.sha==='string')||remote.document?.schema_version!==2||(remote.document.year_month??remote.document.month)!==month||!Array.isArray(remote.document.events))throw Object.assign(Error('Invalid monthly sync response'),{status:502});
 const local=read().filter(e=>e.timestamp.startsWith(month)),events=merge(remote.document.events,local);
 if(SpaHistoryStorage.status().blocked)throw SpaHistoryStorage.error();
 if(JSON.stringify(events)!==JSON.stringify(remote.document.events)){
  try{
   const saved=await eventSyncRequest(`/api/events?month=${month}`,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':session?.csrf??''},body:JSON.stringify({sha:remote.sha,document:{schema_version:2,year_month:month,events}})});
   if(saved.ok!==true||typeof saved.sha!=='string'||!saved.sha)throw Object.assign(Error('Upload was not acknowledged; will retry safely'),{status:502});
  }catch(error){if(error.status===409&&retry)return syncMonth(month,false);throw error;}
 }
 // Merge a fresh local read: a save during either request must never be lost.
 write(merge(read(),events));
 const acknowledged=eventAcknowledgedIds();for(const event of events)acknowledged.add(event.id);
 localStorage.setItem('j365_backed_up_ids',JSON.stringify([...acknowledged]));
 localStorage.setItem('j365_last_backup',new Date().toISOString());renderBackup();return events.length;
}
async function syncMonths(months=[],options={}){
 if(guestPage())return false;
 if(historyNeedsRecovery()){updateEventSyncState();return false;}
 try{enqueueEventSync(months);}catch(error){eventSyncError=error;updateEventSyncState();return false;}
 if(!options.automatic){cancelEventSyncRetry();eventSyncRetryCount=0;}
 if(eventSyncPromise)return eventSyncPromise;
 if(!session||navigator.onLine===false){updateEventSyncState();return false;}
 syncing=true;updateEventSyncState();
 // Defer the drain until the shared promise is assigned, even for an empty queue.
 eventSyncPromise=Promise.resolve().then(async()=>{
  const failed=new Map();let failure=null;
  try{
   while(session&&navigator.onLine!==false){
    let queue=enqueueEventSync([]),month=Object.keys(queue).sort().find(m=>!failed.has(m));
    if(!month){render();queue=enqueueEventSync([]);month=Object.keys(queue).sort().find(m=>!failed.has(m));if(!month)break;}
    const token=queue[month],requestSession=session;
    try{
     await syncMonth(month);
     const latest=readEventSyncQueue();if(latest[month]===token){delete latest[month];writeEventSyncQueue(latest);}
    }catch(error){
     failure=error;failed.set(month,error);
     if([401,403].includes(error.status)){
      if(session===requestSession){session=null;break;}
      if(session){failed.delete(month);failure=[...failed.values()].at(-1)??null;continue;}break;
     }
    }
   }
   eventSyncError=failure;
   if(!eventSyncPending()&&!failure){cancelEventSyncRetry();eventSyncRetryCount=0;}
   return !failure&&!eventSyncPending();
  }catch(error){eventSyncError=error;failure=error;return false;}
  finally{
   syncing=false;eventSyncPromise=null;updateEventSyncState();
   if(failure)scheduleEventSyncRetry(failure);
  }
 });
 return eventSyncPromise;
}
function setupEventSync(){
 if(typeof window==='undefined'||guestPage())return;
 const resume=()=>{if(navigator.onLine===false||syncing)return;if(eventSyncPending()||eventSyncError){if(session&&!eventSyncError)void syncMonths([]);else void connect();}};
 window.addEventListener('online',resume);
 window.addEventListener('offline',()=>{cancelEventSyncRetry();updateEventSyncState();});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)resume();});
 window.addEventListener('storage',event=>{if([KEY,EVENT_SYNC_QUEUE_KEY,'j365_backed_up_ids'].includes(event.key)){updateEventSyncState();resume();}});
}
