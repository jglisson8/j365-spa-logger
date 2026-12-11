const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{JSDOM,VirtualConsole}=require('jsdom');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
async function check(url,broken){
 const alerts=[],errors=[],dom=new JSDOM(broken?html.replace('setupUiPerformance();','throw Error("Synthetic startup interruption");'):html.replace('render();calculate();connect();','render();calculate();'),{url,runScripts:'dangerously',virtualConsole:new VirtualConsole().on('jsdomError',e=>errors.push(e)),beforeParse(w){w.scrollTo=()=>{};w.alert=s=>alerts.push(s);}});
 try{await new Promise(r=>setTimeout(r,30));const w=dom.window,d=w.document,link=d.getElementById('startupSignIn');
  assert.ok(link,'Sign-in must exist independently of the main startup script');
  if(url.endsWith('/guest'))assert.equal(link.hidden,true);
  else if(!broken)assert.equal(link.hidden,true,'Working enhanced status replaces fallback without duplicate buttons');
  else{
   assert.equal(link.hidden,false);assert.equal(link.getAttribute('href'),url.includes('github.io')?'https://j365-spa-sync.jglisson8.workers.dev/':'/auth/start');
   if(url.includes('github.io'))assert.equal(link.target,'_blank');
   let blocked;link.addEventListener('click',e=>{blocked=e.defaultPrevented;e.preventDefault();});link.click();assert.equal(blocked,false);
   const input=d.getElementById('fc');input.value='2.7';input.dispatchEvent(new w.Event('input',{bubbles:true}));link.click();assert.equal(blocked,true);assert.match(alerts.at(-1),/Save or finish/);assert.equal(input.value,'2.7');
   assert.ok(errors.length,'Regression injects a real startup interruption');
  }
 }finally{dom.window.close();}
}
async function renderFailure(){
 const requests=[],shell=html.replace('migrateLegacy();fillNow();render();calculate();connect();','migrateLegacy();fillNow();render=()=>{throw Error("Synthetic forecast render failure")};render();calculate();connect();');
 const dom=new JSDOM(shell,{url:'https://j365-spa-sync.jglisson8.workers.dev/',runScripts:'dangerously',virtualConsole:new VirtualConsole(),beforeParse(w){w.fetch=async p=>{requests.push(p);return Response.json({error:'Isolated signed-out session'},{status:401})};w.scrollTo=()=>{};}});
 try{await new Promise(r=>setTimeout(r,50));assert.ok(requests.includes('/api/me'),'A synchronous forecast/render error must not prevent the session check');assert.match(dom.window.document.getElementById('identity').textContent,/Sign in with GitHub/);let blocked;const link=dom.window.document.getElementById('startupSignIn');link.addEventListener('click',e=>{blocked=e.defaultPrevented;e.preventDefault();});link.click();assert.equal(blocked,false,'Recovery must not mistake initialization for unsaved user input');}finally{dom.window.close();}
}
(async()=>{await check('https://j365-spa-sync.jglisson8.workers.dev/',true);await check('https://jglisson8.github.io/j365-spa-logger/',true);await check('https://j365-spa-sync.jglisson8.workers.dev/guest',true);await check('https://j365-spa-sync.jglisson8.workers.dev/',false);await renderFailure();console.log('PASS: sign-in survives interrupted startup, protects drafts, excludes guests, and yields to working enhanced status');})().catch(e=>{console.error(e);process.exitCode=1;});
