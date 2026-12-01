// Deploy only tested code to the existing Worker. Never import secrets or vars.
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const assert=require('node:assert/strict');
const root=path.join(__dirname,'..'),wrangler=path.join(root,'node_modules/wrangler/bin/wrangler.js'),configPath='worker/wrangler.jsonc';
const env={...process.env,WRANGLER_SEND_METRICS:'false',CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV:'false'};
function run(command,args,capture=false,extra={}){
 const r=spawnSync(command,args,{cwd:root,env:{...env,...extra},encoding:'utf8',stdio:capture?'pipe':'inherit',timeout:900000});
 if(r.error)throw r.error;if(r.status!==0){if(capture)process.stderr.write(r.stderr||r.stdout||'Command failed\n');throw Error('Stopped before continuing: '+args[0]);}return capture?r.stdout.trim():'';
}
function cf(args,capture=true){return run(process.execPath,[wrangler,...args,'--config',configPath],capture);}
function checkRemote(local,remote){
 const runtime=remote.resources?.script_runtime;
 if(runtime?.compatibility_date!==local.compatibility_date||JSON.stringify(runtime.compatibility_flags??[])!==JSON.stringify(local.compatibility_flags??[]))throw Error('Remote runtime settings differ. Review before deploying; do not silently change them.');
 if((remote.resources?.bindings??[]).some(b=>!['plain_text','secret_text','secret_key','json'].includes(b.type)))throw Error('Worker has additional resource bindings. Import and review those settings first.');
}
function checkPreserved(before,after){
 const bindings=x=>(x.resources?.bindings??[]).slice().sort((a,b)=>a.name.localeCompare(b.name));
 // Compare in memory, never print variable values or include them in errors.
 try{assert.deepEqual(bindings(after),bindings(before));assert.deepEqual(after.resources.script_runtime,before.resources.script_runtime);}
 catch{throw Error('Remote bindings or runtime changed unexpectedly; inspect deployment and the recorded rollback version.');}
}
if(require.main===module)(async()=>{
 const local=JSON.parse(fs.readFileSync(path.join(root,configPath),'utf8'));
 if(local.name!=='j365-spa-sync'||local.keep_vars!==true||local.no_bundle!==true||local.vars||local.secrets||local.routes||local.assets)throw Error('Unexpected deployment configuration; review before continuing.');
 const baseline=process.env.QA_BASE_REF||run(process.execPath,['scripts/find-qa-baseline.cjs'],true);
 if(!/^[a-f0-9]{40}$/.test(baseline))throw Error('A verified production comparison baseline is required.');
 run(process.platform==='win32'?'npm.cmd':'npm',['run','qa'],false,{QA_BASE_REF:baseline});
 const before=JSON.parse(cf(['deployments','status','--name',local.name,'--json']));
 if(before.versions?.length!==1||before.versions[0].percentage!==100)throw Error('Production uses split traffic. Review the rollout before deploying.');
 const previous=before.versions[0].version_id,metadata=JSON.parse(cf(['versions','view',previous,'--name',local.name,'--json']));checkRemote(local,metadata);
 fs.mkdirSync(path.join(root,'artifacts'),{recursive:true});
 fs.writeFileSync(path.join(root,'artifacts/worker-rollback.json'),JSON.stringify({version_id:previous,deployment_id:before.id,runtime:metadata.resources.script_runtime,recorded_at:new Date().toISOString()},null,2)+'\n');
 console.log('Rollback version retained: '+previous+'. Dashboard variables and existing secrets are preserved.');
 cf(['deploy','--strict','--keep-vars','--no-bundle'],false);
 const deployed=JSON.parse(cf(['deployments','status','--name',local.name,'--json']));
 if(deployed.versions?.length!==1||deployed.versions[0].percentage!==100)throw Error('Unexpected production rollout after upload.');
 checkPreserved(metadata,JSON.parse(cf(['versions','view',deployed.versions[0].version_id,'--name',local.name,'--json'])));
 const expected=fs.readFileSync(path.join(root,'worker/j365-worker-v4.mjs'),'utf8').match(/version: '([\d.]+)'/)?.[1];
 if(!expected)throw Error('Cannot determine the tested Worker version.');
 const response=await fetch('https://j365-spa-sync.jglisson8.workers.dev/health',{cache:'no-store',signal:AbortSignal.timeout(15000)}),health=await response.json();
 if(!response.ok||health.version!==expected)throw Error('Deployment needs verification; rollback version is in artifacts/worker-rollback.json.');
 for(const route of ['/api/config','/api/events?month=2026-11','/api/guest/context']){const r=await fetch('https://j365-spa-sync.jglisson8.workers.dev'+route,{signal:AbortSignal.timeout(15000)});if(![401,403].includes(r.status))throw Error('Private route protection check failed: '+route);}
 console.log('Verified Worker '+expected+' and private-route protections. No spa-data records were changed.');
})().catch(e=>{console.error(e.message);process.exitCode=1});
module.exports={checkRemote,checkPreserved};
