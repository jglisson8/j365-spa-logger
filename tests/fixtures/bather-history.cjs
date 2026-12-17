// Eight completed soaks and a ninth with a fresh measured FC. Synthetic only.
module.exports=function history(){
 const hr=3600000,t=Date.parse('2026-11-12T15:00Z'),k=.04;
 const rows=[];
 function add(h,type,fields){
  rows.push({id:'bather-test-'+rows.length,fill_cycle_id:'f',type,timestamp:new Date(t+h*hr).toISOString(),...fields});
 }
 add(-5,'water_change',{full:true,new_fill_cycle_id:'f',gallons:395,starting_cya_ppm:30});
 const test=(h,fc_ppm)=>add(h,'chemistry',{fc_ppm});
 test(-4,7);test(-2,7*Math.exp(-2*k));
 for(let i=0;i<9;i++){
  const h=8*i,start=i?7:7*Math.exp(-4*k);
  test(h,start);
  const value=elapsed=>start*Math.exp(-k*(elapsed+.75))-.5*Math.exp(-k*(elapsed+.25))-.3*(Math.exp(-k*elapsed)-Math.exp(-elapsed))/(1-k);
  add(h+.5,'soak',{bathers:1,duration_minutes:15,showered:true,temperature_f:104,jet_air_use:'air_on'});
  test(h+1,value(.25));
  if(i<8){const later=.75+i%3*.5;test(h+.75+later,value(later));}
 }
 return {rows,now:t+65*hr};
};
