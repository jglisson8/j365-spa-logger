const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{JSDOM}=require('jsdom');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8').replace('render();calculate();connect();','render();calculate();'),alerts=[];
(async()=>{const dom=new JSDOM(html,{url:'https://j365-spa-sync.jglisson8.workers.dev/',runScripts:'dangerously',beforeParse(w){w.scrollTo=()=>{};w.alert=m=>alerts.push(m);}});try{
 const w=dom.window,$=id=>w.document.getElementById(id),SEEN='j365_owner_signed_in_v1';w.localStorage.setItem(SEEN,'1');w.eval('session={user:"jglisson8",csrf:"fixture"}');$('syncState').textContent='Synced';await new Promise(r=>setTimeout(r,20));
 const logout=$('ownerSignOut');assert.equal(logout.hidden,false);let blocked;logout.addEventListener('click',e=>{blocked=e.defaultPrevented;e.preventDefault()});
 $('fc').value='2.7';const records=w.localStorage.getItem('j365_spa_events_v2');logout.click();assert.equal(blocked,true);assert.match(alerts.at(-1),/Save or finish/);assert.equal(w.localStorage.getItem(SEEN),'1');assert.equal($('fc').value,'2.7');
 $('fc').value='';logout.click();assert.equal(blocked,false);assert.equal(w.localStorage.getItem(SEEN),'0');assert.equal(w.localStorage.getItem('j365_spa_events_v2'),records);
 w.eval('session=null');$('syncState').textContent='Local only';await new Promise(r=>setTimeout(r,20));assert.equal(logout.hidden,true);const login=$('appSyncLink');login.addEventListener('click',e=>e.preventDefault());login.click();w.eval('rememberOwnerConnection()');assert.equal(w.localStorage.getItem(SEEN),'1');
 console.log('PASS: explicit owner sign-out visibility, unfinished-entry protection, reconnect opt-out, preserved records and manual-login re-enable');
 }finally{dom.window.close();}})().catch(e=>{console.error(e);process.exitCode=1});
