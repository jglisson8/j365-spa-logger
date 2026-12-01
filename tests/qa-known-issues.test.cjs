const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{observeKnownIssues,assessKnownIssues}=require('./qa/known-issues.cjs'),root=path.join(__dirname,'..');
(async()=>{
 const registry=JSON.parse(fs.readFileSync(path.join(root,'qa/known-issues.json'),'utf8')),observations=await observeKnownIssues();
 const rows=assessKnownIssues(observations,registry);
 const out=path.join(root,'artifacts');fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'known-issues.json'),JSON.stringify({schema_version:1,known_failures:rows.filter(r=>r.status==='known_failure').length,checks:rows},null,2)+'\n');
 for(const row of rows)console.log((row.status==='known_failure'?'KNOWN FAILURE · phase '+row.phase:'PASS')+': '+row.id+' '+JSON.stringify(row.observed));
 // Registry enforcement must remain tested after the last real allowance is
 // removed. These synthetic violations never become production allowances.
 const sample=[{id:'synthetic-failure',violation:true,observed:{value:false}}],allowed=[{id:sample[0].id,phase:6,reason:'Synthetic registry contract, not a waived application failure.',observed:{value:false}}];
 const worsened=structuredClone(sample);worsened[0].observed.unexpected='Unexpected state';assert.throws(()=>assessKnownIssues(worsened,allowed),/changed unexpectedly/);
 assert.throws(()=>assessKnownIssues(sample,[]),/Unacknowledged regression/);
 const fixed=structuredClone(sample);fixed[0].violation=false;assert.throws(()=>assessKnownIssues(fixed,allowed),/Issue resolved/);
 assert.equal(assessKnownIssues(fixed,[])[0].status,'pass','Resolved issues must become mandatory passing checks');
})().catch(error=>{console.error(error);process.exitCode=1});
