// Recovery is exceptional, read-only until an explicit restore. Normal logging
// gets no confirmation step. Damaged originals are retained, never repaired.
let historyRecoveryCandidate=null,historyRecoveryLoading=null,historyRecoveryMessage='';
function historyNeedsRecovery(){read();return SpaHistoryStorage.status().blocked;}
function renderHistoryRecovery(){
 if(typeof document.querySelector!=='function')return;
 const panel=$('historyRecovery');if(!panel||guestPage())return;
 const blocked=historyNeedsRecovery(),s=SpaHistoryStorage.status();panel.hidden=!blocked&&!historyRecoveryMessage;
 document.body.classList.toggle('history-recovery',blocked);
 // Guidance stays hidden during recovery, but an unsaved draft remains accessible.
 const actions=$('waterEntryActions'),guidance=$('nextActions');
 if(blocked&&actions&&guidance?.contains?.(actions))guidance.before(actions);
 if($('historyRecoveryTrends'))$('historyRecoveryTrends').hidden=!blocked;
 $('historyRecoveryTitle').textContent=blocked?'Saved history needs recovery':'History recovered';
 $('historyRecoveryText').textContent=blocked?(s.backup_available?'Showing the last readable device backup. ':'No readable device backup is available. ')+'Saving and uploads are paused to protect your records. Recover from GitHub or use the device backup. Recent unsynced entries may be missing; the damaged copy is retained.':historyRecoveryMessage;
 $('recoverHistoryGithub').hidden=!blocked;$('recoverHistoryLocal').hidden=!blocked||!s.backup_count;
 $('historyRecoverySignIn').hidden=!blocked||!!session;
 $('recoverHistoryGithub').disabled=!!historyRecoveryLoading;$('historyRecoveryStatus').textContent=!blocked?'':historyRecoveryLoading?'Checking your saved history…':historyRecoveryCandidate?'GitHub history is ready to recover.':historyRecoveryMessage;
}
async function prepareHistoryRecovery(){
 if(guestPage()||!historyNeedsRecovery())return null;if(historyRecoveryLoading)return historyRecoveryLoading;
 const originalRaw=localStorage.getItem(KEY);historyRecoveryCandidate=null;
 historyRecoveryLoading=Promise.resolve().then(async()=>{
  session=await eventSyncRequest('/api/me');if(session.role==='guest')throw Object.assign(Error('Owner sign-in is required to recover history.'),{status:403});
  $('identity').textContent='Connected as '+session.user;
  const archive=await eventSyncRequest('/api/months');
  if(!Array.isArray(archive.months)||archive.months.length>1200||archive.months.some(m=>!eventSyncMonthValid(m)))throw Error('The saved month list is incomplete or invalid. Your local copy is unchanged.');
  let events=SpaHistoryStorage.backup(localStorage,KEY)??[];
  for(const month of [...new Set(archive.months)].sort()){
   const file=await eventSyncRequest('/api/events?month='+month),doc=file.document;
   if(doc?.schema_version!==2||(doc.year_month??doc.month)!==month||!Array.isArray(doc.events)||doc.events.some(e=>typeof e?.timestamp!=='string'||!e.timestamp.startsWith(month)))throw Error('A saved month is invalid. Recovery stopped without replacing local history.');
   SpaHistoryStorage.validate(doc.events);events=merge(events,doc.events);
  }
  if(localStorage.getItem(KEY)!==originalRaw||!historyNeedsRecovery())throw Error('Local history changed while checking the backup. Retry recovery.');
  if(!events.length)throw Error('No recoverable saved records were found. Download the protected copy; local history has not been replaced.');
  historyRecoveryCandidate={events,originalRaw};historyRecoveryMessage='';return historyRecoveryCandidate;
 }).catch(e=>{historyRecoveryMessage=[401,403].includes(e.status)?'Sign in with GitHub, then tap Recover from GitHub.':e.message;if([401,403].includes(e.status))session=null;return null;}).finally(()=>{historyRecoveryLoading=null;renderHistoryRecovery();updateEventSyncState();});
 renderHistoryRecovery();return historyRecoveryLoading;
}
function downloadHistoryRecovery(){
 const metadata=localStorage.getItem(KEY+'_recovery_v1');let copies=[];
 try{const index=JSON.parse(metadata??'[]');if(Array.isArray(index))copies=index.map(x=>({...x,raw:localStorage.getItem(x.key)}));}catch{}
 const value={recovery_export:true,exported_at:new Date().toISOString(),original_raw:localStorage.getItem(KEY),last_good_raw:localStorage.getItem(KEY+'_last_good_v1'),recovery_index_raw:metadata,copies};
 const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='j365-protected-history-'+localNow().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function restoreHistoryChoice(remote){
 if(!historyNeedsRecovery())return;
 try{
  let candidate=remote?historyRecoveryCandidate: {events:SpaHistoryStorage.backup(localStorage,KEY),originalRaw:localStorage.getItem(KEY)};
  if(remote&&!candidate)candidate=await prepareHistoryRecovery();if(!candidate)return;
  if(!Array.isArray(candidate.events)||!candidate.events.length)throw Error('No readable device backup with records is available.');
  SpaHistoryStorage.restore(localStorage,KEY,candidate.events,candidate.originalRaw);
  historyRecoveryCandidate=null;historyRecoveryMessage='Recovered saved records. The damaged copy is still protected; download it if recent unsynced entries are missing.';
  render();renderHistoryRecovery();updateEventSyncState();if(session)void connect();
 }catch(e){historyRecoveryMessage=e.message;renderHistoryRecovery();}
}
const migrateBeforeRecovery=migrateLegacy;
migrateLegacy=function(...args){if(historyNeedsRecovery())return;return migrateBeforeRecovery(...args);};
const connectBeforeRecovery=connect;
connect=async function(...args){if(!guestPage()&&historyNeedsRecovery())return prepareHistoryRecovery();return connectBeforeRecovery(...args);};
$('syncNow').onclick=connect;
function setupHistoryRecovery(){
 if(guestPage()||typeof document.querySelector!=='function')return;
 const panel=document.createElement('section');panel.id='historyRecovery';panel.className='panel';panel.hidden=true;panel.setAttribute('role','status');panel.innerHTML='<h2 id="historyRecoveryTitle"></h2><p id="historyRecoveryText"></p><button type="button" id="recoverHistoryGithub">Recover from GitHub</button><button type="button" id="recoverHistoryLocal" class="secondary">Use device backup</button><button type="button" id="downloadHistoryRecovery" class="secondary">Download protected copy</button><p id="historyRecoveryStatus" class="help"></p><a href="/auth/start" id="historyRecoverySignIn">Sign in with GitHub</a>';
 document.querySelector('.tabs').before(panel);
 const notice=document.createElement('p');notice.id='historyRecoveryTrends';notice.className='help';notice.hidden=true;notice.textContent='Saved backup only: recent activity may be missing. Recover history before using these estimates for an adjustment.';$('tab-trends').prepend(notice);
 const style=document.createElement('style');style.textContent='#historyRecovery{border:1px solid #cfb473}#historyRecovery h2{font-size:18px}.history-recovery #nextActions,.history-recovery #refillStartup{display:none!important}.history-recovery #chartScreenStatus:after{content:" · Saved backup only — recovery needed";color:#ffd479}.history-recovery .save-bar{position:static!important;transform:none!important;width:auto!important}';document.head.append(style);
 $('recoverHistoryGithub').onclick=()=>restoreHistoryChoice(true);$('recoverHistoryLocal').onclick=()=>restoreHistoryChoice(false);$('downloadHistoryRecovery').onclick=downloadHistoryRecovery;
 const stop=e=>{if(!historyNeedsRecovery())return;e.preventDefault();e.stopImmediatePropagation();renderHistoryRecovery();panel.scrollIntoView?.({block:'center'});};
 document.addEventListener('submit',stop,true);
 document.addEventListener('click',e=>{if(!historyNeedsRecovery())return;const target=e.target.closest('button');if(!target)return;if(target.id==='exportJson'){e.preventDefault();e.stopImmediatePropagation();downloadHistoryRecovery();return;}if(target.matches('#startAeration,#stopAeration,#refillStartAeration,#refillStopAeration,#importHistorical,[data-edit],[data-remove-record],[data-restore-record]')||target.type==='submit')stop(e);},true);
 const beforeRender=render;render=function(...args){const result=beforeRender(...args);renderHistoryRecovery();return result;};
 window.addEventListener('storage',e=>{if(e.key===KEY||e.key===KEY+'_last_good_v1'){historyRecoveryCandidate=null;read();render();updateEventSyncState();}});
 renderHistoryRecovery();
}
