const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{observeKnownIssues,assessKnownIssues}=require('./qa/known-issues.cjs'),root=path.join(__dirname,'..');
(async()=>{
 const registry=JSON.parse(fs.readFileSync(path.join(root,'qa/known-issues.json'),'utf8')),observations=await observeKnownIssues();
 const rows=assessKnownIssues(observations,registry);
 const out=path.join(root,'artifacts');fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'known-issues.json'),JSON.stringify({schema_version:1,known_failures:rows.filter(r=>r.status==='known_failure').length,checks:rows},null,2)+'\n');
 for(const row of rows)console.log((row.status==='known_failure'?'KNOWN FAILURE · phase '+row.phase:'PASS')+': '+row.id+' '+JSON.stringify(row.observed));
 const index=observations.findIndex(row=>row.id===registry[0]?.id);assert.ok(index>=0);
 const worsened=structuredClone(observations);worsened[index].observed.unexpected='Unexpected state';assert.throws(()=>assessKnownIssues(worsened,registry),/changed unexpectedly/);
 assert.throws(()=>assessKnownIssues(observations,[]),/Unacknowledged regression/);
 const fixed=structuredClone(observations);fixed[index].violation=false;assert.throws(()=>assessKnownIssues(fixed,registry),/Issue resolved/);
 assert.equal(assessKnownIssues(fixed,registry.filter(r=>r.id!==fixed[index].id))[index].status,'pass','Resolved issues must become mandatory passing checks');
})().catch(error=>{console.error(error);process.exitCode=1});
