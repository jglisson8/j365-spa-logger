const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{JSDOM}=require('jsdom');
const html=fs.readFileSync(path.join(__dirname,'../../index.html'),'utf8').replace('render();calculate();connect();','render();calculate();');
const dom=new JSDOM(html,{url:'https://spa.test/',runScripts:'dangerously',beforeParse(w){w.scrollTo=()=>{};w.alert=m=>{throw Error(m)}}}),w=dom.window,d=w.document,run=s=>w.eval(s),fact=value=>({kind:'sample',value,lo:value,hi:value,changed:[]});
const context={fill:'synthetic-guidance-fill',now:Date.now(),pendingSanitizer:true,evidence:[],aerationIds:[],facts:{fc_ppm:{kind:'unknown',value:null},ph:{kind:'unknown',value:null,ph_model_limit:{value:9,last_measured_bound:true}},ta_ppm:{...fact(79),kind:'estimate'},ch_ppm:fact(180),cc_ppm:fact(0)},limits:{fc_ppm:{lower:1,upper:10},ph:{lower:7.2,upper:7.8},ta_ppm:{lower:100,upper:150},ch_ppm:{lower:150,upper:250}}};
try{
 w.ctx=context;const original=w.localStorage.getItem('j365_spa_events_v2');run('actionContext=()=>ctx;renderActionGuidance()');
 const panel=d.getElementById('nextActions'),top=()=>[...panel.querySelectorAll(':scope > .action-card')];
 assert.equal(top().length,2,'FC and pH testing must both be upfront, not collapsed behind Other suggestions');
 assert.match(top()[0].textContent,/Test FC/);assert.match(top()[1].textContent,/Test pH/);
 for(const key of ['ph','ta_ppm']){const alert=panel.querySelector('[data-action-alert="'+key+'"]');assert.ok(alert,key+' review alert remains alongside the testing actions');assert.equal(alert.closest('details'),null);}
 assert.match(panel.querySelector('[data-action-alert="ph"]').textContent,/model limit/);
 assert.match(panel.querySelector('[data-action-alert="ta_ppm"]').textContent,/79.*100/);
 // Deferring one action cannot hide the other or remove the independent alerts.
 top()[0].querySelector('[data-action-defer]').click();assert.equal(top().length,1);assert.match(top()[0].textContent,/Test pH/);assert.ok(panel.querySelector('[data-action-alert="ta_ppm"]'));
 // New evidence clears the warning and task without rewriting older records.
 run("localStorage.removeItem('j365_deferred_actions_v1')");w.ctx={...context,pendingSanitizer:false,facts:{...context.facts,fc_ppm:fact(5),ph:fact(7.4),ta_ppm:fact(120)}};run('renderActionGuidance()');assert.equal(top().length,0);assert.equal(panel.querySelectorAll('[data-action-alert]').length,0);assert.match(panel.textContent,/enjoy the tub/i);
 // A chlorine interference hold still prevents a pH treatment sequence.
 w.ctx={...context,fcTestHigh:true,facts:{...context.facts,fc_ppm:fact(12)}};run('renderActionGuidance()');assert.equal(top().length,1);assert.match(top()[0].textContent,/high chlorine/i);assert.match(panel.querySelector('[data-action-alert="ph"]').textContent,/FC first/);
 w.ctx={...context,aerationActive:true};run('renderActionGuidance()');assert.equal(top().length,1);assert.match(top()[0].textContent,/Finish aeration/);assert.match(panel.querySelector('[data-action-alert="ph"]').textContent,/Finish aeration, then test/);
 w.ctx={...context,limits:{...context.limits,ph:{lower:7.2,upper:10}}};run('renderActionGuidance()');assert.equal(panel.querySelector('[data-action-alert="ph"]'),null,'A custom upper limit above the model ceiling does not create a numeric out-of-range claim');assert.match(top()[1].textContent,/Test pH/);
 assert.equal(w.localStorage.getItem('j365_spa_events_v2'),original);
 console.log('PASS: upfront FC+pH tests, adjacent bounded-pH/TA alerts, independent deferral, clear after retesting, interference hold and unchanged records');
}finally{dom.window.close();}
