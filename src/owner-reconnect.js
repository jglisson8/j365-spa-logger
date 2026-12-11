// Non-secret owner preference + persisted OAuth loop guard. Never stores tokens
// or changes spa records. A passive session probe always runs before navigation.
function createOwnerReconnect({storage,now,online,trusted,hasDraft,navigate}){
  const SEEN='j365_owner_signed_in_v1',ATTEMPT='j365_owner_auth_attempt_v1';let claimed=false,tried=false;
  const prior=()=>{
    const seen=storage.getItem(SEEN);if(seen!==null)return seen==='1';
    const backup=Date.parse(storage.getItem('j365_last_backup')),ids=JSON.parse(storage.getItem('j365_backed_up_ids')||'[]');
    return Number.isFinite(backup)&&backup>0&&backup<=now()+60000&&Array.isArray(ids)&&ids.length>0;
  };
  const attemptState=()=>{const raw=storage.getItem(ATTEMPT);if(raw===null)return null;const a=JSON.parse(raw);if(!a||!['pending','blocked'].includes(a.phase)||!Number.isFinite(a.at)||a.at<0||a.phase==='blocked'&&!Number.isFinite(a.until))throw Error('Invalid reconnect guard');return a;};
  return {
    claimStartup(){const first=!claimed;claimed=true;return first;},
    remember(){try{if(!trusted())return false;storage.setItem(SEEN,'1');storage.removeItem(ATTEMPT);return true;}catch{return false;}},
    attempt(error,startup){
      if(!startup||tried)return false;tried=true;
      try{
        if(error?.status!==401||!trusted()||!online()||hasDraft()||!prior())return false;
        const a=attemptState();
        // The first failed/cancelled OAuth return consumes the pending marker.
        // Immediate reloads stay manual; no redirect is retried by focus/sync.
        if(a?.phase==='pending'){storage.setItem(ATTEMPT,JSON.stringify({phase:'blocked',at:now(),until:now()+60000,manual:a.manual===true}));return false;}
        if(a?.phase==='blocked'&&a.until>now())return false;
        storage.setItem(ATTEMPT,JSON.stringify({phase:'pending',at:now(),manual:false}));
        navigate('/auth/start');return true;
      }catch{return false;}
    },
    manual(){try{if(!trusted()||hasDraft())return false;storage.setItem(ATTEMPT,JSON.stringify({phase:'pending',at:now(),manual:true}));return true;}catch{return false;}},
    signOut(){try{if(!trusted())return false;storage.setItem(SEEN,'0');storage.removeItem(ATTEMPT);return true;}catch{return false;}}
  };
}
let ownerReconnectController=null;
function ownerReconnectTrusted(){return typeof location!=='undefined'&&location.origin==='https://j365-spa-sync.jglisson8.workers.dev'&&location.pathname==='/'&&!guestPage();}
function ownerReconnect(){
  if(typeof window==='undefined'||!ownerReconnectTrusted())return null;
  try{return ownerReconnectController??(ownerReconnectController=createOwnerReconnect({storage:window.localStorage,now:()=>Date.now(),online:()=>navigator.onLine!==false,trusted:ownerReconnectTrusted,hasDraft:()=>appHasUnsavedWork()||document.body.classList.contains('water-entry-open')||!!document.querySelector('dialog[open]'),navigate:path=>location.replace(path)}));}catch{return null;}
}
function ownerReconnectStartup(){return ownerReconnect()?.claimStartup()??false;}
function rememberOwnerConnection(){return ownerReconnect()?.remember()??false;}
function attemptOwnerReconnect(error,startup){return ownerReconnect()?.attempt(error,startup)??false;}
function setupOwnerReconnectUi(){
  if(typeof document==='undefined'||!document.querySelector||!ownerReconnectTrusted())return;
  const settings=$('appConnectionSettings');if(!settings||$('ownerSignOut'))return;
  const logout=document.createElement('a');logout.id='ownerSignOut';logout.href='/auth/logout';logout.textContent='Sign out';logout.style.cssText='display:inline-flex;align-items:center;min-height:44px;color:#9fe5da';settings.append(logout);
  const refresh=()=>{logout.hidden=!session||session.role==='guest';};new MutationObserver(refresh).observe($('syncState'),{childList:true,subtree:true});refresh();
  logout.onclick=e=>{if(appHasUnsavedWork()){e.preventDefault();alert('Save or finish your unsaved work before signing out. Your entry has not been cleared.');return;}ownerReconnect()?.signOut();};
  // Record manual attempts too, so cancellation cannot trigger an automatic
  // second login on return. Existing click guards retain authority to block.
  document.addEventListener('click',e=>{const a=e.target.closest('a');if(!a||e.defaultPrevented||appHasUnsavedWork())return;const u=new URL(a.href,location.href);if(u.origin===location.origin&&u.pathname==='/auth/start')ownerReconnect()?.manual();},true);
}
