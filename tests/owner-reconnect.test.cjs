const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const sourcePath=path.join(__dirname,'../src/owner-reconnect.js');assert.ok(fs.existsSync(sourcePath),'A bounded previous-owner reconnect policy is required');
const create=vm.runInNewContext(fs.readFileSync(sourcePath,'utf8')+';createOwnerReconnect');
const SEEN='j365_owner_signed_in_v1',ATTEMPT='j365_owner_auth_attempt_v1';
let now=100000,online=true,trusted=true,draft=false,navigations=[];
const data=new Map(),storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
const controller=()=>create({storage,now:()=>now,online:()=>online,trusted:()=>trusted,hasDraft:()=>draft,navigate:url=>navigations.push(url)});
let c=controller();assert.equal(c.attempt({status:401},c.claimStartup()),false,'First-time visitors are never sent to OAuth automatically');
c.remember();assert.equal(data.get(SEEN),'1');c=controller();const initial=c.claimStartup();assert.equal(c.claimStartup(),false);assert.equal(c.attempt({status:401},initial),true);assert.deepEqual(navigations,['/auth/start']);assert.equal(c.attempt({status:401},c.claimStartup()),false);
// An unsuccessful OAuth return and immediate reload cannot form a redirect loop.
c=controller();assert.equal(c.attempt({status:401},c.claimStartup()),false);c=controller();assert.equal(c.attempt({status:401},c.claimStartup()),false);assert.equal(navigations.length,1);
now+=61000;c=controller();assert.equal(c.attempt({status:401},c.claimStartup()),true,'A later fresh load can make one new attempt');c.remember();assert.equal(data.has(ATTEMPT),false);
for(const status of [undefined,403,500]){c=controller();assert.equal(c.attempt({status},c.claimStartup()),false);}
for(const state of ['offline','draft','untrusted']){online=state!=='offline';draft=state==='draft';trusted=state!=='untrusted';c=controller();assert.equal(c.attempt({status:401},c.claimStartup()),false);}
online=true;draft=false;trusted=true;
data.set('j365_spa_events_v2','original records');c=controller();c.signOut();assert.equal(data.get(SEEN),'0');assert.equal(data.get('j365_spa_events_v2'),'original records');c=controller();assert.equal(c.attempt({status:401},c.claimStartup()),false);
c.manual();c.remember();assert.equal(data.get(SEEN),'1','A newly validated successful sign-in re-enables reconnect');
data.delete(SEEN);data.set('j365_last_backup',new Date(now).toISOString());data.set('j365_backed_up_ids','["already-synced"]');c=controller();assert.equal(c.attempt({status:401},c.claimStartup()),true,'Existing verified-backup history supports upgrade migration');
data.delete(ATTEMPT);data.set(ATTEMPT,'{broken');c=controller();assert.equal(c.attempt({status:401},c.claimStartup()),false,'Broken loop-guard storage fails safely');
const blocked=create({storage:{getItem:storage.getItem,setItem(){throw Error('Storage blocked')},removeItem(){}},now:()=>now,online:()=>true,trusted:()=>true,hasDraft:()=>false,navigate(){throw Error('Must not redirect without a persisted loop guard')}});data.delete(ATTEMPT);assert.equal(blocked.attempt({status:401},blocked.claimStartup()),false);
console.log('PASS: previous-owner startup reconnect, one attempt, failed-return/reload loop prevention, later load, offline/403/draft/origin guards, logout/manual re-enable, legacy migration and storage failure');
