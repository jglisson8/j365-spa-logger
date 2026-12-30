import assert from 'node:assert/strict';
import {createPrivateKey} from 'node:crypto';
import {execFileSync} from 'node:child_process';
execFileSync(process.execPath,['scripts/build-guest-worker.cjs','--check']);
const {default:worker,guestPolicy,guestConstruct,guestPublicEvent,guestStrip,guestPkcs8,guestInviteDigest,seal}=await import('../worker/j365-worker-v4.mjs');
const now=Date.now(),hours=3600000,profile={schema_version:1,id:'bleach-test',revision:1,name:'Test bleach',family:'hypochlorite',form:'liquid',concentration:{basis:'active_mass_percent',value:7.5}};
const grant={id:'grant-123456',user_id:17,login:'TestGuest',starts_at:new Date(now-24*hours).toISOString(),ends_at:new Date(now+24*hours).toISOString(),revoked:false,instructions:'Use strips',products:[{profile,max_single_mL:100,max_daily_mL:150}]};
const identity={user:'TestGuest',user_id:17,grant_id:grant.id,grant},config={schema_version:2,spa:{model:'Jacuzzi J-365',volume_gallons:395},current_fill_cycle_id:'fill1'};
const ts=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Denver',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(now-60000).replace(' ','T');
const base={id:'guest-test-123456789',timestamp:ts,timestamp_instant:new Date(now-60000).toISOString()};
assert.equal(guestPolicy({schema_version:1,grants:[grant]}).grants[0].user_id,17);
assert.throws(()=>guestPolicy({schema_version:1,grants:[{...grant,ends_at:grant.starts_at}]}));
assert.throws(()=>guestPolicy({schema_version:1,grants:[{...grant,products:[{...grant.products[0],max_single_mL:0}]}]}));
const sample=guestConstruct({...base,type:'chemistry',readings:{fc_ppm:'3',ph:'7.6'}},identity,[],config);
const drained={...base,type:'maintenance',activity:'custom',custom_activity:'Spa drained',spa_drained:true,notes:'PRIVATE'};
assert.equal(guestPublicEvent(drained).spa_drained,true);
assert.equal(guestPublicEvent(drained).notes,undefined);
const closed={...base,type:'maintenance',activity:'custom',spa_service:'offline',notes:'PRIVATE'};
assert.equal(guestPublicEvent(closed).spa_service,'offline');
assert.equal(guestPublicEvent(closed).notes,undefined);
assert.throws(()=>guestConstruct({...base,type:'chemistry',readings:{ph:'7.6'}},identity,[closed],config),/out of service/i);
assert.throws(()=>guestConstruct({...base,type:'soak',bathers:1,duration_minutes:15,showered:true,jet_air_use:'air_on'},identity,[closed],config),/out of service/i);
assert.throws(()=>guestConstruct({...base,type:'chemistry',readings:{ph:'7.6'}},identity,[drained],config),/drained/);
assert.equal(sample.measurement_method,'test_strip');assert.equal(sample.fc_ppm,3);assert.equal(sample.guest_actor.user_id,17);assert.equal(sample.fill_cycle_id,'fill1');assert.equal(guestStrip('ph','8.4').censored,true);
for(const changes of [{fc_ppm:99},{historical:{status:'assumed_added'}},{product_profile:profile},{guest_actor:{user_id:1}},{type:'maintenance'},{timestamp:'2026-01-01T12:00'},{readings:{ph:'7.3'}}])assert.throws(()=>guestConstruct({...base,type:'chemistry',readings:{ph:'7.6'},...changes},identity,[],config));
const dose=guestConstruct({...base,type:'chemical_addition',product_id:profile.id,amount:6,unit:'tsp'},identity,[],config);assert.equal(dose.amount,6);assert.equal(dose.unit,'tsp');assert.deepEqual(dose.product_profile,profile);
assert.throws(()=>guestConstruct({...base,type:'chemical_addition',product_id:profile.id,amount:1,unit:'cup'},identity,[],config),/single-dose/);
assert.throws(()=>guestConstruct({...base,type:'chemical_addition',product_id:profile.id,amount:90,unit:'mL'},identity,[{...dose,amount:90,unit:'mL'}],config),/24-hour/);
assert.throws(()=>guestConstruct({...base,id:'correct-123456789',type:'chemistry',readings:{ph:'7.6'},supersedes_event_id:'owner-event'},identity,[{id:'owner-event',type:'chemistry'}],config),/own active/);
const correction=guestConstruct({...base,id:'correct-123456789',type:'chemistry',readings:{ph:'7.8'},supersedes_event_id:sample.id},identity,[sample],config);assert.equal(correction.supersedes_event_id,sample.id);
const removal=guestConstruct({...base,id:'remove-1234567890',type:'remove',supersedes_event_id:sample.id},identity,[sample],config);assert.equal(removal.record_removal,true);
const redacted=guestPublicEvent({...sample,notes:'PRIVATE',cost:900,forecast_review:{secret:'PRIVATE'},removed_record:{notes:'PRIVATE'},migration:{notes:'PRIVATE'}});assert.doesNotMatch(JSON.stringify(redacted),/PRIVATE|cost|guest_submission/);
const sharedTopoff=guestPublicEvent({id:'topoff',type:'water_top_off',top_off_reason:'evaporation',measurement_water_level:'low',volume_estimated:true,source_chemistry:{ta_ppm:170,ph:8,ch_ppm:130,fc_ppm:0,notes:'PRIVATE'}});assert.equal(sharedTopoff.source_chemistry.ta_ppm,170);assert.equal(sharedTopoff.top_off_reason,'evaporation');assert.equal(sharedTopoff.measurement_water_level,'low');assert.doesNotMatch(JSON.stringify(sharedTopoff),/PRIVATE/);assert.equal(guestPublicEvent({...sample,measurement_context:'initial_fill_before_balancing'}).measurement_context,'initial_fill_before_balancing');
const env={SESSION_SECRET:'synthetic-session-secret-with-at-least-32-chars'};
let response=await worker.fetch(new Request('https://spa.test/api/guest/context'),env);assert.equal(response.status,401);
const cookie=await seal({role:'guest',user:'TestGuest',user_id:17,grant_id:grant.id,token:'synthetic-user-token',csrf:'csrf',until:now+hours},env),headers={Cookie:'__Host-j365='+cookie};
for(const path of ['/api/config','/api/events?month=2026-10','/api/log','/api/months','/api/guests']){response=await worker.fetch(new Request('https://spa.test'+path,{headers}),env);assert.equal(response.status,401,path);}
response=await worker.fetch(new Request('https://spa.test/api/me',{headers}),env);assert.equal(response.status,403); // Disabled by default, even with a valid cookie.
// Real WebCrypto JWT generation, fake GitHub: no credentials or private data.
const keys=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
env.GITHUB_PRIVATE_KEY='-----BEGIN PRIVATE KEY-----\n'+Buffer.from(await crypto.subtle.exportKey('pkcs8',keys.privateKey)).toString('base64')+'\n-----END PRIVATE KEY-----';env.GITHUB_APP_ID='123';env.GITHUB_INSTALLATION_ID='456';env.GUEST_ACCESS_ENABLED='true';
const pkcs1=createPrivateKey(env.GITHUB_PRIVATE_KEY).export({format:'pem',type:'pkcs1'});assert.deepEqual(Buffer.from(guestPkcs8(pkcs1)),Buffer.from(await crypto.subtle.exportKey('pkcs8',keys.privateKey)));
for(const wrapped of [JSON.stringify(pkcs1),pkcs1.replaceAll('\n','\\n'),Buffer.from(pkcs1).toString('base64')])assert.deepEqual(Buffer.from(guestPkcs8(wrapped)),Buffer.from(guestPkcs8(pkcs1)));
for(const invalid of ['not a key','"broken json','-----BEGIN RSA PRIVATE KEY-----\n?bad?\n-----END RSA PRIVATE KEY-----'])assert.throws(()=>guestPkcs8(invalid),e=>e.status===503&&!e.message.includes('?bad?'));
let policy={schema_version:1,grants:[grant]},policySha='policy-sha',calls=[],documents=new Map(),head=1,conflictOnce=false,postedTree=null,commitDocument=null;
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
globalThis.fetch=async(url,options={})=>{const u=new URL(url),p=u.pathname;calls.push([p,options.method||'GET']);
 if(p.endsWith('/access_tokens')){const body=JSON.parse(options.body);assert.deepEqual(body,{repositories:['j365-spa-data'],permissions:{contents:'write'}});const jwt=options.headers.Authorization.slice(7).split('.');assert.equal(JSON.parse(Buffer.from(jwt[0],'base64url')).alg,'RS256');assert.ok(await crypto.subtle.verify('RSASSA-PKCS1-v1_5',keys.publicKey,Buffer.from(jwt[2],'base64url'),new TextEncoder().encode(jwt[0]+'.'+jwt[1])));return json({token:'installation-token',expires_at:new Date(now+hours).toISOString()});}
 if(p.endsWith('/contents/guest-access.json')){if(options.method==='PUT'){const body=JSON.parse(options.body);if(body.sha!==policySha)return json({message:'Conflict'},409);policy=JSON.parse(Buffer.from(body.content,'base64').toString());policySha+='x';return json({content:{sha:policySha}});}return json({sha:policySha,content:Buffer.from(JSON.stringify(policy)).toString('base64')});}
 if(p.endsWith('/users/TestGuest'))return json({id:17,login:'TestGuest',type:'User'});
 if(p.endsWith('/contents/config.json'))return json({sha:'config-sha',content:Buffer.from(JSON.stringify(config)).toString('base64')});
 const match=p.match(/\/contents\/(events\/.*\.json)$/);if(match){const doc=documents.get(match[1]);return doc?json({sha:'file-sha',content:Buffer.from(JSON.stringify(doc)).toString('base64')}):json({message:'Not found'},404);}
 if(p.endsWith('/git/ref/heads/main'))return json({object:{sha:'head'+head}});
 if(/\/git\/commits\/head\d+$/.test(p))return json({tree:{sha:'tree'+head}});
 if(/\/git\/trees\/[^/]+$/.test(p))return json({tree:[...documents.keys()].map(path=>({path,type:'blob'})),truncated:false});
 if(p.endsWith('/git/trees')){postedTree=JSON.parse(options.body);return json({sha:'new-tree'});}
 if(p.endsWith('/git/commits')){commitDocument=postedTree;return json({sha:'new-commit'});}
 if(p.endsWith('/git/refs/heads/main')){assert.equal(JSON.parse(options.body).force,false);if(conflictOnce){conflictOnce=false;head++;return json({message:'Not fast forward'},422);}for(const entry of commitDocument.tree)documents.set(entry.path,JSON.parse(entry.content));head++;return json({ok:true});}
 throw Error('Unexpected GitHub request '+p);
};
response=await worker.fetch(new Request('https://spa.test/api/me',{headers}),env);assert.equal(response.status,200);assert.equal((await response.json()).role,'guest');
const input={...base,type:'chemistry',readings:{ph:'7.6'}},post=()=>new Request('https://spa.test/api/guest/entries',{method:'POST',headers:{...headers,Origin:'https://spa.test','Content-Type':'application/json','X-CSRF-Token':'csrf'},body:JSON.stringify({event:input})});
response=await worker.fetch(new Request('https://spa.test/api/guest/entries',{method:'POST',headers}),env);assert.equal(response.status,403);
conflictOnce=true;response=await worker.fetch(post(),env);assert.equal(response.status,200,await response.clone().text());assert.equal([...documents.values()][0].events.length,1);
response=await worker.fetch(post(),env);assert.equal(response.status,200);assert.equal((await response.json()).replayed,true);assert.equal([...documents.values()][0].events.length,1);
response=await worker.fetch(new Request('https://spa.test/api/guest/context',{headers}),env);assert.equal(response.status,200);assert.equal((await response.json()).events[0].measurement_method,'test_strip');
const ownerCookie=await seal({user:'jglisson8',token:'synthetic-owner-token',csrf:'owner-csrf',until:now+hours},env);
response=await worker.fetch(new Request('https://spa.test/api/guests',{headers:{Cookie:'__Host-j365='+ownerCookie}}),env);assert.equal(response.status,200);assert.equal((await response.json()).policy.grants[0].user_id,17);
env.GUEST_ACCESS_ENABLED='false';response=await worker.fetch(new Request('https://spa.test/api/guests/check',{headers:{Cookie:'__Host-j365='+ownerCookie}}),env);assert.equal(response.status,200);assert.deepEqual(await response.json(),{ok:true,repository:'j365-spa-data',backend_enabled:false});env.GUEST_ACCESS_ENABLED='true';
const invalidCsrf=new Request('https://spa.test/api/guest/entries',{method:'POST',headers:{...headers,Origin:'https://spa.test','Content-Type':'application/json','X-CSRF-Token':'wrong'},body:JSON.stringify({event:input})});response=await worker.fetch(invalidCsrf,env);assert.equal(response.status,403);
const crossOrigin=new Request('https://spa.test/api/guest/entries',{method:'POST',headers:{...headers,Origin:'https://evil.test','Content-Type':'application/json','X-CSRF-Token':'csrf'},body:JSON.stringify({event:input})});response=await worker.fetch(crossOrigin,env);assert.equal(response.status,403);
const oldMonth='2020-01',collisionId='collision-123456789';documents.set('events/2020/2020-01.json',{schema_version:2,year_month:oldMonth,events:[{id:collisionId,type:'note',timestamp:'2020-01-01T12:00',notes:'PRIVATE OWNER NOTE'}]});
const collision=new Request('https://spa.test/api/guest/entries',{method:'POST',headers:{...headers,Origin:'https://spa.test','Content-Type':'application/json','X-CSRF-Token':'csrf'},body:JSON.stringify({event:{...input,id:collisionId}})});response=await worker.fetch(collision,env);assert.equal(response.status,409);documents.delete('events/2020/2020-01.json');
policy={schema_version:1,grants:[{...grant,ends_at:new Date(now-1000).toISOString()}]};response=await worker.fetch(new Request('https://spa.test/api/me',{headers}),env);assert.equal(response.status,403);
policy={schema_version:1,grants:[{...grant,starts_at:new Date(now+hours).toISOString()}]};response=await worker.fetch(new Request('https://spa.test/api/me',{headers}),env);assert.equal(response.status,403);
policy={schema_version:1,grants:[{...grant,revoked:true}]};response=await worker.fetch(new Request('https://spa.test/api/me',{headers}),env);assert.equal(response.status,403);response=await worker.fetch(post(),env);assert.equal(response.status,403);
// Owner-created invitation: no guest GitHub login, token or repo membership.
// Default unset flag permits only explicit owner-created invitations; false is
// an emergency kill switch. Legacy GitHub grants still require explicit true.
delete env.GUEST_ACCESS_ENABLED;policy={schema_version:1,grants:[]};
const ownerHeaders={Cookie:'__Host-j365='+ownerCookie,Origin:'https://spa.test','Content-Type':'application/json','X-CSRF-Token':'owner-csrf'};
const invitation={label:'House sitter',starts_at:grant.starts_at,ends_at:grant.ends_at,products:grant.products,instructions:'Private instructions'};
response=await worker.fetch(new Request('https://spa.test/api/guests/invitations',{method:'POST',headers:ownerHeaders,body:JSON.stringify({sha:policySha,invitation})}),env);assert.equal(response.status,200,await response.clone().text());
const issued=await response.json(),url=new URL(issued.invitation_url),credential=new URLSearchParams(url.hash.slice(1)).get('invite');
assert.equal(url.pathname,'/guest');assert.equal(url.search,'');assert.equal(policy.grants.length,1);assert.equal(policy.grants[0].auth_type,'invite');assert.equal(issued.grant.invite_hash,undefined);assert.doesNotMatch(JSON.stringify(policy),new RegExp(credential.split('.')[1]));assert.equal(policy.grants[0].invite_hash,await guestInviteDigest(credential.split('.')[1]));
const prepare=()=>new Request('https://spa.test/api/guest/prepare',{method:'POST',headers:{Origin:'https://spa.test','Content-Type':'application/json'},body:'{}'});
response=await worker.fetch(prepare(),env);assert.equal(response.status,200);const deviceCookie=response.headers.get('Set-Cookie').split(';')[0];assert.match(response.headers.get('Set-Cookie'),/HttpOnly; Secure; SameSite=Lax/);
const redeem=(value=credential,origin='https://spa.test',device=deviceCookie,code=issued.access_code)=>new Request('https://spa.test/api/guest/redeem',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:'__Host-j365='+ownerCookie+'; '+device},body:JSON.stringify({invitation:value,access_code:code})});
assert.equal(issued.access_code.length,16);assert.equal(policy.grants[0].code_hash,await guestInviteDigest(issued.access_code));assert.doesNotMatch(JSON.stringify(policy),new RegExp(issued.access_code));assert.equal(issued.grant.code_hash,undefined);assert.equal(issued.grant.device_hash,undefined);
const codeRequest=(requestHeaders=ownerHeaders,id=issued.grant.id)=>new Request('https://spa.test/api/guests/code',{method:'POST',headers:requestHeaders,body:JSON.stringify({id})});
assert.ok(policy.grants[0].code_sealed);assert.equal(issued.grant.code_sealed,undefined);
const sealedCode=policy.grants[0].code_sealed;
response=await worker.fetch(codeRequest(),env);assert.equal(response.status,200);assert.equal((await response.json()).access_code,issued.access_code);assert.equal(response.headers.get('Cache-Control'),'no-store');
for(const h of [{},{...ownerHeaders,'X-CSRF-Token':'wrong'},{...ownerHeaders,Origin:'https://evil.test'},headers]){response=await worker.fetch(codeRequest(h),env);assert.ok([401,403].includes(response.status));assert.doesNotMatch(await response.text(),new RegExp(issued.access_code));}
delete policy.grants[0].code_sealed;response=await worker.fetch(codeRequest(),env);assert.equal(response.status,409);assert.match((await response.json()).error,/older code/);policy.grants[0].code_sealed=sealedCode;
policy.grants[0].code_sealed=await seal({purpose:'guest-access-code',grant_id:'different-grant',code:issued.access_code},env);response=await worker.fetch(codeRequest(),env);assert.equal(response.status,409);
policy.grants[0].code_sealed=sealedCode;response=await worker.fetch(codeRequest(),{...env,SESSION_SECRET:env.SESSION_SECRET+'rotated'});assert.equal(response.status,401); // Owner cookie also uses the old key.
const rotatedEnv={...env,SESSION_SECRET:env.SESSION_SECRET+'rotated'},rotatedCookie=await seal({user:'jglisson8',token:'owner-token',csrf:'owner-csrf',until:now+hours},rotatedEnv);
response=await worker.fetch(codeRequest({...ownerHeaders,Cookie:'__Host-j365='+rotatedCookie}),rotatedEnv);assert.equal(response.status,409);assert.match((await response.json()).error,/cannot be decrypted/);
policy.grants[0].code_sealed=await seal({purpose:'wrong-purpose',grant_id:issued.grant.id,code:issued.access_code},env);response=await worker.fetch(codeRequest(),env);assert.equal(response.status,409);policy.grants[0].code_sealed=sealedCode;
assert.throws(()=>guestPolicy({schema_version:1,grants:[{...policy.grants[0],code_sealed:issued.access_code}]}),/saved access code/);
response=await worker.fetch(redeem(credential,'https://spa.test',deviceCookie,'wrong'),env);assert.equal(response.status,403);assert.equal(policy.grants[0].device_hash,null);
response=await worker.fetch(redeem(credential,'https://evil.test'),env);assert.equal(response.status,403);
response=await worker.fetch(redeem(credential.slice(0,-1)+(credential.endsWith('A')?'B':'A')),env);assert.equal(response.status,403);
response=await worker.fetch(redeem(),env);assert.equal(response.status,200,await response.clone().text());
const setCookie=response.headers.get('Set-Cookie');assert.match(setCookie,/^__Host-j365-guest=/);assert.match(setCookie,/HttpOnly; Secure; SameSite=Lax/);assert.doesNotMatch(setCookie,/__Host-j365=/);
const invitationCookie=setCookie.split(';')[0],inviteHeaders={Cookie:invitationCookie+'; '+deviceCookie,Origin:'https://spa.test','Content-Type':'application/json'};
assert.ok(policy.grants[0].activated_at);assert.ok(policy.grants[0].device_hash);response=await worker.fetch(redeem(),env);assert.equal(response.status,200,'Same-browser retry after response loss');
response=await worker.fetch(prepare(),env);const otherDevice=response.headers.get('Set-Cookie').split(';')[0];response=await worker.fetch(redeem(credential,'https://spa.test',otherDevice),env);assert.equal(response.status,403);assert.equal(response.headers.get('Set-Cookie'),null);
response=await worker.fetch(new Request('https://spa.test/api/guest/me',{headers:{Cookie:invitationCookie}}),env);assert.equal(response.status,403,'Session without bound browser cookie must fail');
response=await worker.fetch(new Request('https://spa.test/api/guest/me',{headers:inviteHeaders}),env);assert.equal(response.status,200);const inviteMe=await response.json();assert.equal(inviteMe.user,'House sitter');assert.equal(inviteMe.user_id,'invite:'+issued.grant.id);
response=await worker.fetch(codeRequest({...inviteHeaders,'X-CSRF-Token':inviteMe.csrf}),env);assert.equal(response.status,401);
response=await worker.fetch(new Request('https://spa.test/api/me',{headers:{Cookie:'__Host-j365='+ownerCookie+'; '+invitationCookie}}),env);assert.equal((await response.json()).user,'jglisson8');
for(const p of ['/api/config','/api/log','/api/events?month='+ts.slice(0,7),'/api/guests']){response=await worker.fetch(new Request('https://spa.test'+p,{headers:inviteHeaders}),env);assert.equal(response.status,401,p);}
const guestDoseInput={...base,id:'invitation-dose-123456789',type:'chemical_addition',product_id:profile.id,amount:.25,unit:'cup'};
const saveInviteDose=()=>new Request('https://spa.test/api/guest/entries',{method:'POST',headers:{...inviteHeaders,'X-CSRF-Token':inviteMe.csrf},body:JSON.stringify({event:guestDoseInput})});
response=await worker.fetch(saveInviteDose(),env);assert.equal(response.status,200,await response.clone().text());const recorded=(await response.json()).event;assert.equal(recorded.amount,.25);assert.equal(recorded.unit,'cup');assert.equal(recorded.guest_actor.label,'House sitter');assert.equal(recorded.product_profile.id,profile.id);
response=await worker.fetch(saveInviteDose(),env);assert.equal((await response.json()).replayed,true);
// Owner monthly API sees exactly the canonical guest dose (no separate silo).
response=await worker.fetch(new Request('https://spa.test/api/events?month='+ts.slice(0,7),{headers:{Cookie:'__Host-j365='+ownerCookie}}),env);assert.equal(response.status,200);assert.equal((await response.json()).document.events.filter(e=>e.id===guestDoseInput.id).length,1);
response=await worker.fetch(new Request('https://spa.test/api/guest/context',{headers:inviteHeaders}),env);assert.equal(response.status,200);assert.equal((await response.json()).events.some(e=>e.id===guestDoseInput.id),true);
config.source_water={schema_version:1,mode:'average',notes:'PRIVATE'};response=await worker.fetch(new Request('https://spa.test/api/guest/context',{headers:inviteHeaders}),env);const sourceContext=await response.json();assert.deepEqual(sourceContext.config.source_water,{schema_version:1,mode:'average'});assert.doesNotMatch(JSON.stringify(sourceContext.config),/PRIVATE/);
config.refill_settings={seats:6,standalone_seats:3,acid_max_minutes:90,notes:'PRIVATE'};
config.targets={guest_fc_target_ppm:7.5,guest_ph_target:7.4,private_detail:'PRIVATE'};
response=await worker.fetch(new Request('https://spa.test/api/guest/context',{headers:inviteHeaders}),env);const modelContext=await response.json();
assert.equal(response.status,200);assert.deepEqual(modelContext.config.refill_settings,{seats:6,standalone_seats:3,acid_max_minutes:90});assert.deepEqual(modelContext.config.targets,{guest_fc_target_ppm:7.5,guest_ph_target:7.4});assert.doesNotMatch(JSON.stringify(modelContext.config),/PRIVATE|notes|private_detail/);
response=await worker.fetch(new Request('https://spa.test/api/config',{method:'POST',headers:ownerHeaders,body:JSON.stringify({sha:'config-sha',config})}),env);assert.equal(response.status,400,'Only the supported source-water settings can be saved');delete config.source_water;
// Owner reset preserves event identity but rotates both credentials, invalidates
// old sessions, and admits exactly one winner under concurrent activation.
response=await worker.fetch(new Request('https://spa.test/api/guests/reset',{method:'POST',headers:ownerHeaders,body:JSON.stringify({sha:policySha,id:issued.grant.id})}),env);assert.equal(response.status,200);const reset=await response.json(),resetCredential=new URLSearchParams(new URL(reset.invitation_url).hash.slice(1)).get('invite');assert.equal(reset.grant.id,issued.grant.id);assert.notEqual(reset.access_code,issued.access_code);assert.equal(policy.grants[0].device_hash,null);
response=await worker.fetch(new Request('https://spa.test/api/guest/me',{headers:inviteHeaders}),env);assert.equal(response.status,403);response=await worker.fetch(redeem(),env);assert.equal(response.status,403);
const contenders=await Promise.all([deviceCookie,otherDevice].map(device=>worker.fetch(redeem(resetCredential,'https://spa.test',device,reset.access_code),env)));assert.equal(contenders.filter(r=>r.status===200).length,1);assert.ok(contenders.some(r=>[403,409].includes(r.status)));for(const r of contenders)if(r.status!==200)assert.equal(r.headers.get('Set-Cookie'),null);
response=await worker.fetch(new Request('https://spa.test/api/guests',{headers:ownerHeaders}),env);const editable=await response.json();assert.equal(editable.policy.grants[0].invite_hash,undefined);assert.equal(editable.policy.grants[0].code_hash,undefined);assert.equal(editable.policy.grants[0].device_hash,undefined);
assert.equal(editable.policy.grants[0].code_sealed,undefined);response=await worker.fetch(codeRequest(),env);assert.equal((await response.json()).access_code,reset.access_code);
const encryptedReset=policy.grants[0].code_sealed;
response=await worker.fetch(new Request('https://spa.test/api/guests',{method:'POST',headers:ownerHeaders,body:JSON.stringify({sha:policySha,policy:{...editable.policy,grants:editable.policy.grants.map(g=>({...g,code_sealed:encryptedReset}))}})}),env);assert.equal(response.status,400);
response=await worker.fetch(new Request('https://spa.test/api/guests',{method:'POST',headers:ownerHeaders,body:JSON.stringify({sha:editable.sha,policy:{...editable.policy,grants:editable.policy.grants.map(g=>({...g,revoked:true}))}})}),env);assert.equal(response.status,200,await response.clone().text());
assert.equal(policy.grants[0].invite_hash,await guestInviteDigest(resetCredential.split('.')[1]));
assert.equal(policy.grants[0].code_sealed,encryptedReset);response=await worker.fetch(codeRequest(),env);assert.equal(response.status,404);
response=await worker.fetch(new Request('https://spa.test/api/guest/me',{headers:inviteHeaders}),env);assert.equal(response.status,403);response=await worker.fetch(saveInviteDose(),env);assert.equal(response.status,403);response=await worker.fetch(redeem(),env);assert.equal(response.status,403);
policy.grants[0].revoked=false;policy.grants[0].ends_at=new Date(now-1000).toISOString();response=await worker.fetch(redeem(),env);assert.equal(response.status,403);
response=await worker.fetch(codeRequest(),env);assert.equal(response.status,404);
policy.grants[0].ends_at=grant.ends_at;policy.grants[0].starts_at=new Date(now+hours).toISOString();response=await worker.fetch(redeem(),env);assert.equal(response.status,403);
policy.grants[0].starts_at=grant.starts_at;env.GUEST_ACCESS_ENABLED='false';response=await worker.fetch(redeem(),env);assert.equal(response.status,403);response=await worker.fetch(new Request('https://spa.test/api/guest/me',{headers:inviteHeaders}),env);assert.equal(response.status,403);
response=await worker.fetch(new Request('https://spa.test/guest/logout'),env);assert.equal(response.status,302);assert.match(response.headers.get('Set-Cookie'),/__Host-j365-guest=;.*Max-Age=0/);assert.doesNotMatch(response.headers.get('Set-Cookie'),/__Host-j365=/);
// Pre-upgrade reusable invitation links continue working until owner reset.
delete env.GUEST_ACCESS_ENABLED;for(const k of ['single_device','code_hash','code_sealed','device_hash','activated_at'])delete policy.grants[0][k];
response=await worker.fetch(redeem(resetCredential,'https://spa.test','',''),env);assert.equal(response.status,200,'Legacy invitation without code remains compatible');
console.log('PASS: code required, hash-only storage, exclusive concurrent browser claim, same-browser lost-response retry, cookie binding, reset invalidation and legacy invitations');
console.log('PASS: expiring hash-only invitations, separate guest cookies, owner session preservation, no-account redemption, dose sync, idempotency, owner-side revocation, access windows and kill switch');
console.log('PASS: guest allowlist, expiry, role isolation, strict strip/addition validation, own-only corrections/removal, redaction, scoped JWT, CSRF, conflict retry, idempotency and immediate revocation');
