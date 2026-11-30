const fs=require('node:fs'),path=require('node:path'),root=path.join(__dirname,'..');
const read=name=>{const file=path.join(root,'artifacts',name);return fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):null;};
const forecast=read('forecast-qa.json'),known=read('known-issues.json');
const lines=['## Forecast release QA',forecast?`${forecast.results.length} synthetic journeys; fixed future grids and event boundaries for FC, pH and TA; ${forecast.unreviewed.length} unreviewed changes.`:'Forecast report unavailable: the preceding checks did not complete.'];
if(known){lines.push(`### ${known.known_failures} tracked existing failure(s) — not passing features`);for(const row of known.checks)lines.push(`- ${row.status==='known_failure'?'KNOWN FAILURE (phase '+row.phase+')':'PASS'}: ${row.id}`);}
else lines.push('Known-issue report unavailable: the preceding checks did not complete.');
lines.push('Known failures are exact scoped baselines for later phases, not skips. Changed observations fail; resolved issues must be promoted to mandatory passing contracts.');
const text=lines.join('\n')+'\n';if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,text);else console.log(text);
