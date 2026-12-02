// Deliberately synthetic, independently specified frozen predictions. Never
// recover these values from a refitted model or from the private data repo.
const fill='qa-learning-fill',events=[
 {id:fill,type:'water_change',full:true,new_fill_cycle_id:fill,timestamp:'2026-11-01T08:00',gallons:395,starting_cya_ppm:30,starting_borates_ppm:40},
 ...[8,12,16].map((h,i)=>({id:'qa-learning-'+i,type:'chemistry',fill_cycle_id:fill,timestamp:'2026-11-02T'+h.toString().padStart(2,'0')+':00',fc_ppm:[6,5,4][i],ph:7.3+i*.05,ta_ppm:110}))
];
let hash=2166136261;for(const c of JSON.stringify(events)){hash^=c.charCodeAt(0);hash=Math.imul(hash,16777619);}
const environment={temperature_band:105,filter_rinse:'unknown',filter_clean:'unknown',filter_installed:'unknown'},anchor_time=Date.parse('2026-11-02T16:00:00-07:00'),timestamp='2026-11-03T08:00';
const review=(predicted,observed,reference_sd)=>({predicted,observed,error:observed-predicted,anchor_time,extrapolated:false,prediction_basis:{version:1,reference_sd,historical_prior:false,conditional:false,estimated_inventory:false,as_of:Date.parse(timestamp+'-07:00')}});
events.push({id:'qa-learning-holdout',type:'chemistry',fill_cycle_id:fill,timestamp,fc_ppm:2.4,ph:7.51,ta_ppm:110,forecast_review:{version:2,app_version:'qa-synthetic-frozen-v1',scored_at:timestamp,evidence_digest:(hash>>>0).toString(16),parameters:{
 fc_ppm:{...review(2.5,2.4,.5),uncertainty_context:{cya_band:30,dose_based:false,soak_based:false,environment}},
 ph:{...review(7.5,7.51,.15),ph_context:{cya_band:30,borate_band:40,ta_band:100,bounded_anchor:false,inferred_acid_endpoint:false,uncalibrated_aeration:false,environment}},
 ta_ppm:{...review(110,110,5),ta_context:{cya_band:30,borate_band:40,dose_based:false,adjustment_band:'none',environment}}
}}});
module.exports={id:'first-held-out-check-refines-ranges',now:'2026-11-03T08:15:00-07:00',events,expected:{fc_ppm:{numeric:true,range:[2.2,2.5]},ph:{numeric:true,range:[7.5,7.6]},ta_ppm:{numeric:true,range:[109,111]}},learningChecks:1};
