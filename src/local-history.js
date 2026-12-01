// Local safety boundary only. Never repair JSON fragments or invent records.
const SpaHistoryStorage=(()=>{
 let state={blocked:false},lastStore=null,lastKey=null,lastRaw;
 const backupKey=key=>key+'_last_good_v1',manifestKey=key=>key+'_recovery_v1';
 const error=()=>Object.assign(Error('History recovery is needed before saving. Your existing copy has not been overwritten.'),{code:'HISTORY_RECOVERY'});
 function validate(events){
  if(!Array.isArray(events))throw Error('History is not a list');const ids=new Set();
  for(const e of events){if(!e||typeof e!=='object'||Array.isArray(e)||typeof e.id!=='string'||!e.id||typeof e.type!=='string'||!e.type||typeof e.timestamp!=='string'||!e.timestamp||ids.has(e.id))throw Error('History contains an unreadable or repeated record');ids.add(e.id);}return events;
 }
 function parse(raw){return validate(raw===null?[]:JSON.parse(raw));}
 function backup(storage,key){try{const raw=storage.getItem(backupKey(key));return raw===null?null:parse(raw);}catch{return null;}}
 function archive(storage,key,raw,reason){
  const bytes=storage.getItem(manifestKey(key)),manifest=bytes===null?[]:JSON.parse(bytes);
  if(!Array.isArray(manifest)||manifest.some(x=>!x||typeof x.key!=='string'))throw Error('Recovery index is unreadable');
  const existing=manifest.find(x=>storage.getItem(x.key)===raw);if(existing)return existing.key;
  const name=key+'_damaged_'+(crypto.randomUUID?crypto.randomUUID():Date.now()+'-'+Math.random().toString(36).slice(2));
  storage.setItem(name,raw);if(storage.getItem(name)!==raw)throw Error('Protected copy could not be verified');
  storage.setItem(manifestKey(key),JSON.stringify([...manifest,{key:name,detected_at:new Date().toISOString(),reason}]));return name;
 }
 function checkpoint(storage,key,raw){
  const existing=storage.getItem(backupKey(key));
  if(existing!==null){try{parse(existing);}catch{archive(storage,key,existing,'Unreadable device backup');}}
  storage.setItem(backupKey(key),raw);
 }
 function read(storage,key){
  let raw;try{raw=storage.getItem(key);}catch{
   state={blocked:true,reason:'Browser storage is unavailable',archive_saved:false,backup_count:0};return [];
  }
  try{
   if(raw===null&&backup(storage,key)?.length)throw Error('Primary history is missing');
   const events=lastStore===storage&&lastKey===key&&lastRaw===raw?(raw===null?[]:JSON.parse(raw)):parse(raw);state={blocked:false};
   // Checkpoint existing installations too. A failed extra checkpoint must not
   // turn an otherwise readable log into an empty one or stop startup.
   if(lastStore!==storage||lastKey!==key||lastRaw!==raw){try{if(raw!==null)checkpoint(storage,key,raw);}catch{}lastStore=storage;lastKey=key;lastRaw=raw;}
   return events;
  }catch(e){
   const saved=backup(storage,key);state={blocked:true,reason:e.message,backup_count:saved?.length??0,backup_available:saved!==null,archive_saved:false};
   try{state.archive_key=archive(storage,key,raw??storage.getItem(backupKey(key)),e.message);state.archive_saved=true;}catch{}
   return saved??[];
  }
 }
 function write(storage,key,events){
  validate(events);read(storage,key);if(state.blocked)throw error();
  // Protect the previous readable snapshot before replacing the primary key.
  const previous=storage.getItem(key);if(previous!==null)checkpoint(storage,key,previous);
  const raw=JSON.stringify(events);storage.setItem(key,raw);
  // The primary save already succeeded. A quota failure here must not report
  // a false failed save and encourage the user to log the same dose again.
  try{checkpoint(storage,key,raw);}catch{}
  lastStore=storage;lastKey=key;lastRaw=raw;state={blocked:false};
 }
 function restore(storage,key,events,expectedRaw=storage.getItem(key)){
  validate(events);read(storage,key);if(!state.blocked)throw Error('History changed or is already readable; reload recovery first.');
  const raw=storage.getItem(key);if(raw!==expectedRaw)throw Error('History changed during recovery. Retry without replacing the newer copy.');
  const protectedRaw=raw??storage.getItem(backupKey(key));if(protectedRaw===null)throw error();
  const protectedKey=archive(storage,key,protectedRaw,state.reason);
  if(storage.getItem(protectedKey)!==protectedRaw)throw Error('Cannot verify the protected copy; download it before retrying recovery.');
  storage.setItem(key,JSON.stringify(events));lastRaw=undefined;read(storage,key);return events.length;
 }
 return Object.freeze({read,write,restore,validate,backup,status:()=>({...state}),error});
})();
