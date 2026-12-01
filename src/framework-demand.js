// Do not construct all parameter/response fits just to identify a fill or carry
// TA. Every demanded fit still uses its own exact events and historical cutoff.
function parameterFrameworkFill(events,now){
 const fillEvent=events.filter(e=>e.type==='water_change'&&e.full&&chartTime(e)<=now).sort(timelineOrder).at(-1);
 return fillEvent?.new_fill_cycle_id??config?.current_fill_cycle_id;
}
function parameterFrameworkView(events,now){
 let full;
 const demand=()=>full??(full=buildParameterFramework(events,now));
 return {fill:parameterFrameworkFill(events,now),
  get parameters(){return demand().parameters;},
  get automaticPairs(){return demand().automaticPairs;},
  get responses(){return demand().responses;},
  get borates(){return demand().borates;}
 };
}
