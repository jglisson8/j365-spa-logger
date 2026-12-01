const assert=require('node:assert/strict'),harness=require('./app-harness.cjs');
const KEY='j365_spa_events_v2',entry={id:'history-test',type:'chemistry',timestamp:'2026-11-23T12:00',ph:7.4};
const bytes='[{broken',storage=new Map([[KEY,bytes]]),h=harness(storage);
assert.throws(()=>h.run('write([{id:"new-entry",type:"note",timestamp:"2026-11-23T12:01"}])'),/recover/i,'Unreadable history must not be overwritten by a new save');
assert.equal(storage.get(KEY),bytes);assert.equal(h.run('SpaHistoryStorage.status().blocked'),true);
for(const bad of ['',null,'{}','null','[null]','[{"id":"bad"}]']){
 if(bad===null)continue;
 const s=new Map([[KEY,bad]]),x=harness(s);assert.equal(x.run('read().length'),0);assert.throws(()=>x.run('write([])'),/recover/i);assert.equal(s.get(KEY),bad);
}
const s=new Map(),x=harness(s);x.c.entry=entry;x.run('write([entry])');const original=s.get(KEY);assert.equal(s.get(KEY+'_last_good_v1'),original);
s.set(KEY,bytes);assert.equal(x.run('read()[0].ph'),7.4,'Keep the last supported snapshot visible');assert.equal(s.get(KEY),bytes);assert.throws(()=>x.run('write([])'),/recover/i);
const status=x.run('SpaHistoryStorage.status()');assert.equal(s.get(status.archive_key),bytes,'Preserve exact original bytes');
x.c.candidate=[entry,{id:'remote-note',type:'note',timestamp:'2026-11-23T13:00'}];x.run('SpaHistoryStorage.restore(localStorage,KEY,candidate)');assert.equal(x.run('read().length'),2);assert.equal(x.run('SpaHistoryStorage.status().blocked'),false);assert.equal(s.get(status.archive_key),bytes);
const missing=new Map([[KEY+'_last_good_v1',original]]),m=harness(missing);assert.equal(m.run('read().length'),1);assert.equal(m.run('SpaHistoryStorage.status().blocked'),true);assert.throws(()=>m.run('write([])'),/recover/);m.c.rows=[entry];m.run('SpaHistoryStorage.restore(localStorage,KEY,rows,null)');assert.equal(m.run('read().length'),1);
const badBackup=new Map([[KEY,original],[KEY+'_last_good_v1',bytes]]),b=harness(badBackup);assert.equal(b.run('read().length'),1);assert.ok([...badBackup.entries()].some(([k,v])=>k.includes('_damaged_')&&v===bytes),'Never overwrite a corrupt secondary copy without protecting it');
const quota=new Map([[KEY,bytes],[KEY+'_last_good_v1',original]]),q=harness(quota);q.c.localStorage.setItem=()=>{throw Object.assign(Error('Quota exceeded'),{name:'QuotaExceededError'})};assert.equal(q.run('read().length'),1);q.c.rows=[entry];assert.throws(()=>q.run('SpaHistoryStorage.restore(localStorage,KEY,rows)'),/Quota/);assert.equal(quota.get(KEY),bytes);
const raced=new Map([[KEY,bytes]]),r=harness(raced);r.run('read()');raced.set(KEY,'{newer broken');r.c.rows=[entry];assert.throws(()=>r.run('SpaHistoryStorage.restore(localStorage,KEY,rows,"[{broken")'),/changed during recovery/);assert.equal(raced.get(KEY),'{newer broken');
const unavailable=harness();unavailable.c.localStorage.getItem=()=>{throw Error('Storage blocked')};assert.equal(unavailable.run('read().length'),0);assert.equal(unavailable.run('SpaHistoryStorage.status().blocked'),true);assert.throws(()=>unavailable.run('write([])'),/recover/);
const postQuota=harness();postQuota.c.entry=entry;const set=postQuota.c.localStorage.setItem;postQuota.c.localStorage.setItem=(k,v)=>{if(k.endsWith('_last_good_v1'))throw Error('Quota exceeded');set(k,v)};assert.doesNotThrow(()=>postQuota.run('write([entry])'));assert.equal(postQuota.run('read()[0].id'),entry.id,'Do not claim a successful primary save failed just because its extra checkpoint failed');
assert.throws(()=>postQuota.run('write([{id:"bad",timestamp:"now"}])'),/unreadable/);
console.log('PASS: malformed history cannot be overwritten; exact bytes, supported snapshot, immutable IDs and explicit recovery preserved');
