const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{JSDOM}=require('jsdom');
const html=fs.readFileSync(path.join(__dirname,'../../index.html'),'utf8').replace('render();calculate();connect();','render();calculate();');
const dom=new JSDOM(html,{url:'https://spa.test/',runScripts:'dangerously',beforeParse(w){w.scrollTo=()=>{};}}),w=dom.window,run=s=>w.eval(s);
try{
 // Synthetic display state, not private records: a bounded value contains the
 // same separator as the three-parameter summary. It is still one pH value.
 run(`write([{id:'synthetic-bounds-note',type:'note',timestamp:'2026-12-10T12:00',notes:'Synthetic regression'}]);const originalContext=actionContext;actionContext=function(...args){const c=originalContext(...args);c.facts.ph={...c.facts.ph,kind:'unknown',ph_model_limit:{}};return c};phModelLimitText=()=> '≈9+ · Last measured: 8+';`);
 assert.doesNotThrow(()=>run('renderActionGuidance()'),'Bound text must not become a fourth parameter and crash startup');
 const panel=w.document.getElementById('nextActions'),tiles=panel.querySelectorAll('.right-now-tile');assert.equal(tiles.length,3);
 assert.equal(panel.querySelector('[data-current-parameter="ph"] .estimate-value').textContent,'pH: ≈9+ · Last measured: 8+');
 assert.match(panel.querySelector('[data-current-parameter="ta_ppm"] .estimate-value').textContent,/^TA:/);
 assert.ok(w.document.getElementById('appSyncLink'),'Connection controls remain initialized');
 const before=w.localStorage.getItem('j365_spa_events_v2');run('renderActionGuidance()');assert.equal(w.localStorage.getItem('j365_spa_events_v2'),before);
 console.log('PASS: bounded/annotated pH stays one parameter, FC/pH/TA tiles and connection setup remain usable, and records are unchanged');
}finally{dom.window.close();}
