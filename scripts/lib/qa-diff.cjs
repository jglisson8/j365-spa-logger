function forecastDiff(before,current){
 const {normalize}=require('../../tests/qa/forecast-snapshot.cjs');
 const changes=[];
 const projection=p=>p?normalize({value:p.current,kind:p.kind,home:p.home_value,home_text:p.home_text,chart_summary:p.chart_summary,history:p.history_visible,points:p.points,theoretical:p.theoretical,forecast:p.forecast}):null;
 for(const key of new Set([...Object.keys(before.parameters),...Object.keys(current.parameters)])){
  const a=projection(before.parameters[key]),b=projection(current.parameters[key]);
  if(JSON.stringify(a)!==JSON.stringify(b))changes.push({parameter:key,before:a,after:b});
 }
 if(JSON.stringify(before.cya)!==JSON.stringify(current.cya))changes.push({parameter:'cya_ppm',before:before.cya??null,after:current.cya??null});
 return changes;
}
function unreviewedChanges(results,reviews,fingerprint){
 return results.flatMap(r=>r.changes.filter(c=>!reviews.some(v=>v.source_sha256===fingerprint&&v.scenario===r.id&&v.parameter===c.parameter&&typeof v.reason==='string'&&v.reason.trim().length>=30)).map(c=>({scenario:r.id,...c})));
}
module.exports={forecastDiff,unreviewedChanges};
