const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),{createRequire}=require('node:module'),root=path.join(__dirname,'..');
function build(script,mutate=(file,text)=>text,check=true){
 const filename=path.join(root,'scripts',script),localRequire=createRequire(filename),logs=[],writes=[];
 const fakeFs={...fs,readFileSync(file,...args){const value=fs.readFileSync(file,...args);return typeof value==='string'?mutate(path.relative(root,file),value):value;},writeFileSync(file,value){if(check)throw Error('Check mode must never write');writes.push([file,value]);}};
 try{vm.runInNewContext(fs.readFileSync(filename,'utf8'),{__dirname:path.dirname(filename),require:name=>name==='node:fs'?fakeFs:localRequire(name),process:{argv:['node',filename,...(check?['--check']:[])],exit:code=>{throw Object.assign(Error('exit'),{exitCode:code});}},console:{log:s=>logs.push(s),error:s=>logs.push(s)}});return {ok:true,logs,writes};}
 catch(error){return {ok:error.exitCode===0,error,logs,writes};}
}
for(const check of [true,false]){
for(const [script,marker]of [['build-time.cjs','SPA TIME'],['build-pwa.cjs','LOCAL HISTORY'],['build-pwa.cjs','PWA CLIENT'],['build-pwa.cjs','APP UI']]){
 const valid=build(script,undefined,check);assert.ok(valid.ok,script+' valid generation');for(const [file,bytes]of valid.writes)assert.equal(bytes,fs.readFileSync(file,'utf8'),'Strict generation must preserve deployed bytes');
 for(const edge of ['BEGIN','END'])for(const mode of ['missing','duplicate']){
  const token='// '+edge+' GENERATED '+marker;
  const result=build(script,(file,text)=>file==='index.html'?text.replace(token,mode==='missing'?'// removed marker':token+'\n'+token):text,check);
  assert.equal(result.ok,false,script+' must reject '+mode+' '+edge+' marker');
  assert.equal(result.writes.length,0,'Reject malformed generation before any output is written');
 }
 assert.equal(build(script,(file,text)=>file==='index.html'?text.replace('// BEGIN GENERATED '+marker,'// TEMP').replace('// END GENERATED '+marker,'// BEGIN GENERATED '+marker).replace('// TEMP','// END GENERATED '+marker):text,check).ok,false,'Reversed markers must fail');
}
for(const mode of ['missing','duplicate'])assert.equal(build('build-pwa.cjs',(file,text)=>file==='src/sw-template.js'?text.replace('__APP_VERSION__',mode==='missing'?'absent':'__APP_VERSION____APP_VERSION__'):text,check).ok,false,'Offline version token must occur exactly once');
for(const hook of ['export default {','try {\n      if (Object.hasOwn(PWA_ASSETS, path))',"req.method === 'GET' && path === '/'","if (me.login !== OWNER) return json({ error: 'GitHub account not authorized' }, 403);",'user: me.login,',"const headers = new Headers({ Location: '/', 'Cache-Control': 'no-store' });","if (req.method === 'GET' && path === '/api/me') {","version: '3.8'",'Worker v3.8 — installable public PWA assets; private APIs unchanged.'])for(const mode of ['missing','duplicate']){
 const result=build('build-guest-worker.cjs',(file,text)=>file==='worker/base-v3.8.js'?text.replace(hook,mode==='missing'?'/* missing hook */':hook+'\n'+hook):text,check);
 assert.equal(result.ok,false,'Worker hook '+mode+' must fail: '+hook);assert.equal(result.writes.length,0);
}
const worker=build('build-guest-worker.cjs',undefined,check);assert.ok(worker.ok);for(const [file,bytes]of worker.writes)assert.equal(bytes,fs.readFileSync(file,'utf8'));
}
console.log('PASS: all active build boundaries fail closed for missing, duplicate and reversed markers/hooks; checks never write');
