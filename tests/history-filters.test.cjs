const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{JSDOM}=require('jsdom');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8').replace('render();calculate();connect();','render();calculate();');
const fill={id:'fill',type:'water_change',full:true,timestamp:'2026-09-01T12:00',new_fill_cycle_id:'fill',gallons:395};
const event=(id,type,extra={})=>({id,type,timestamp:'2026-10-20T12:00',fill_cycle_id:'fill',...extra});
const records=[fill,event('old-ph','chemistry',{timestamp:'2026-09-02',date_precision:'date_only',ph_bounds:{operator:'>=',value:8}}),
 event('fc-zero','chemistry',{fc_ppm:0,cc_ppm:0}),event('mixed','chemistry',{fc_ppm:1.8,ph:7.4,ta_ppm:60}),event('acid-test','chemistry',{ph:7.8,acid_demand_drops:0}),
 event('bleach','chemical_addition',{test_before_dose_id:'mixed',product:'7.5% liquid bleach',amount:.333,unit:'cup'}),event('dichlor','chemical_addition',{product:'Dichlor',amount:2,unit:'tsp'}),event('acid','chemical_addition',{product:'Leisure Time Spa Down',amount:3,unit:'tbsp'}),event('baking','chemical_addition',{product:'Baking soda',amount:1,unit:'tbsp'}),event('boric','chemical_addition',{product:'Boric acid',amount:10,unit:'grams'}),event('calcium','chemical_addition',{product:'Calcium increaser',amount:1,unit:'tsp'}),event('unknown','chemical_addition',{product:'Unidentified product',amount:1,unit:'tsp'}),
 event('rinse-a','maintenance',{activity:'filter_rinse',filter_set:'A'}),event('rinse-b','maintenance',{activity:'filter_rinse',filter_set:'B'}),event('bulb','maintenance',{activity:'uv_bulb_replace'}),event('purge','maintenance',{activity:'custom',custom_activity:'Plumbing purge'}),
 event('top','water_top_off',{gallons:5}),event('partial','water_change',{full:false,gallons:50}),event('note','note',{notes:'Water clear'}),event('weather','note',{weather_for_event_id:'bleach',weather_context:{source:'test'}}),
 ...Array.from({length:125},(_,i)=>event('soak-'+i,'soak',{timestamp:new Date(Date.parse('2026-10-20T13:00Z')+i*60000).toISOString(),bathers:1,duration_minutes:15}))];
function make(storage){return new JSDOM(html,{url:'https://spa.test/',runScripts:'dangerously',beforeParse(w){w.scrollTo=()=>{};w.alert=m=>{throw Error(m)};w.confirm=()=>true;w.HTMLDialogElement.prototype.showModal=function(){this.open=true};w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'))};for(const [key,value]of Object.entries(storage||{'j365_spa_events_v2':JSON.stringify(records)}))w.localStorage.setItem(key,value);}});}
const tick=()=>new Promise(r=>setTimeout(r,20));
(async()=>{const dom=make(),w=dom.window,d=w.document,$=id=>d.getElementById(id);await tick();const original=w.localStorage.getItem('j365_spa_events_v2'),training=w.eval('JSON.stringify(trainingEvents())');
 const choose=(id,value)=>{$(id).value=value;$(id).dispatchEvent(new w.Event('change',{bubbles:true}));};const entries=()=>d.querySelectorAll('#history .entry').length;
 const baseTest=event('before','chemistry',{fc_ppm:1.2,ph_bounds:{operator:'>=',value:8},ta_ppm:90});
 const addition=event('dose','chemical_addition',{product:'7.5% liquid bleach',amount:1/3,unit:'cup',test_before_dose_id:'before'});
 const later=event('next','chemistry',{timestamp:'2026-10-20T13:30',fc_ppm:4.8,ph:7.3,ta_ppm:80});
 w.baseRows=[fill,baseTest,addition];
 later.forecast_review={scored_at:later.timestamp,evidence_digest:w.eval('forecastEvidenceDigest(baseRows)'),parameters:{fc_ppm:{predicted:4.6,observed:4.8,error:.2}}};
 const effects=(rows,id='dose')=>{w.rows=rows;w.doseId=id;return w.eval('historyDoseDetails(doseId,rows)')};
 const rows=[...w.baseRows,later],copy=JSON.stringify(rows),result=effects(rows);
 assert.match(result,/FC.*1\.2.*≈5\.2/s);assert.match(result,/1 h 30 min/);
 assert.match(result,/Forecast.*≈4\.6.*Measured.*4\.8.*\+0\.2/s);
 assert.equal(JSON.stringify(rows),copy);
 const withSoak=effects([...rows,event('swim','soak',{timestamp:'2026-10-20T12:30'})]);
 assert.doesNotMatch(withSoak,/≈4\.6/);assert.match(withSoak,/Other activity/);
 assert.doesNotMatch(effects([...rows,{...fill,id:'refill',new_fill_cycle_id:'new',timestamp:'2026-10-20T13:00'}]),/4\.8/);
 assert.doesNotMatch(effects([...rows,{...later,id:'fixed',supersedes_event_id:'next',fc_ppm:4.1}]),/4\.8|≈4\.6/);
 assert.equal(effects([...rows,event('delete','note',{record_removal:true,supersedes_event_id:'dose'})]),'');
 const acid={...addition,product:'Leisure Time Spa Down',amount:2,unit:'tbsp'};
 const balance=effects([fill,baseTest,acid,later]);
 assert.match(balance,/pH.*≥8/s);assert.match(balance,/TA.*≈82\.5/s);
 assert.doesNotMatch(balance,/≈4\.6/);
 const strip=effects([fill,baseTest,addition,{...later,measurement_method:'test_strip'}]);
 assert.match(strip,/Strip/);assert.doesNotMatch(strip,/≈4\.6/);
 assert.equal(entries(),100);assert.equal($('historyLoadMore').hidden,false);assert.ok(!$('history').textContent.includes('Weather'));
 assert.equal(w.eval("historyClock({timestamp:'2026-11-13T00:00Z'})"),'5:00 PM MST');
 assert.equal(w.eval("historyDay({timestamp:'2026-11-13T00:00Z'})"),'2026-11-12');
 assert.equal(w.eval("historyDay({timestamp:'2026-11-13',date_precision:'date_only'})"),'2026-11-13');
 d.querySelector('[data-history-category="tests"]').click();
 assert.equal($('historyCategory').value,'tests');
 assert.match(d.querySelector('[data-history-id="old-ph"] summary').textContent,/Time unknown/);
 assert.match(d.querySelector('[data-history-id="mixed"] summary').textContent,/1 linked dose/);
 assert.match(d.querySelector('[data-history-id="fc-zero"] summary').textContent,/FC 0.0/);
 d.querySelector('[data-history-category="additions"]').click();
 assert.match(d.querySelector('[data-history-id="bleach"] summary').textContent,/Linked test/);
 assert.doesNotMatch(d.querySelector('[data-history-id="acid"] summary').textContent,/Linked test/);
 assert.ok($('historyFilters').contains($('showOriginals')));
 choose('historyCategory','tests');choose('historyDetail','ph');assert.equal(entries(),3);assert.match($('history').textContent,/2026-09-02/,'Filtering occurs before the display cap');assert.match($('historyFilterCount').textContent,/3 matching entries/);assert.equal($('historyLoadMore').hidden,true);
 choose('historyDetail','fc_ppm');assert.equal(entries(),2,'Zero FC is a recorded test, not missing');choose('historyDetail','cc_ppm');assert.equal(entries(),1);choose('historyDetail','acid_demand_drops');assert.equal(entries(),1);choose('historyDetail','ch_ppm');assert.equal(entries(),0);assert.match($('history').textContent,/No matching entries/);
 choose('historyCategory','additions');choose('historyDetail','chlorine');assert.equal(entries(),2);assert.equal($('historyProductField').hidden,false);choose('historyProduct','id:legacy-bleach');assert.equal(entries(),1);assert.match($('history').textContent,/0.333 cup/);choose('historyDetail','cya');assert.equal(entries(),1);assert.match($('history').textContent,/Dichlor/);for(const [kind,name]of [['acid','Spa Down'],['bicarbonate','Baking soda'],['borates','Boric acid'],['calcium','Calcium'],['other','Unidentified']]){choose('historyDetail',kind);assert.equal(entries(),1);assert.match($('history').textContent,new RegExp(name));}
 choose('historyCategory','service');choose('historyDetail','filter_rinse');assert.equal(entries(),2);assert.match($('historyFilterSet').textContent,/PoolPure Filter/);choose('historyFilterSet','A');assert.equal(entries(),1);assert.match($('history').textContent,/PoolPure Filter/);choose('historyFilterSet','all');choose('historyDetail','uv_bulb_replace');assert.equal(entries(),1);choose('historyDetail','custom:Plumbing purge');assert.equal(entries(),1);
 choose('historyCategory','water');for(const kind of ['full','partial','top_off']){choose('historyDetail',kind);assert.equal(entries(),1);}
 choose('historyCategory','notes');assert.equal(entries(),1);assert.match($('history').textContent,/Water clear/);
 choose('historyCategory','soaks');assert.equal(entries(),100);$('historyLoadMore').click();assert.equal(entries(),125);assert.equal($('historyLoadMore').hidden,true);$('clearHistoryFilters').click();assert.equal($('historyCategory').value,'all');assert.equal(entries(),100);assert.equal($('clearHistoryFilters').disabled,true);
 assert.equal(w.localStorage.getItem('j365_spa_events_v2'),original);assert.equal(w.eval('JSON.stringify(trainingEvents())'),training,'History filtering cannot alter model evidence');
 // Legacy and snapshot versions of the same built-in product share one key;
 // custom names use their saved family, not a guess from display text.
 w.eval("snapshot=profileById('legacy-bleach')");w.snap={...event('snapshot','chemical_addition'),product:'7.5% liquid bleach',product_id:'legacy-bleach',product_profile:w.snapshot};assert.equal(w.eval('historyProductKey(snap)'), 'id:legacy-bleach');
 w.custom={...event('custom-acid','chemical_addition'),product:'My new product',product_id:'my-acid',product_profile:{schema_version:1,id:'my-acid',revision:1,name:'My new product',family:'bisulfate',form:'solid',concentration:{value:93.2,basis:'active_mass_percent'}}};assert.equal(w.eval('historyAdditionKind(custom)'),'acid');w.incomplete={...w.custom,product_profile:{id:'bad'}};assert.equal(w.eval('historyAdditionKind(incomplete)'),'other');
 // Removals are filterable by the removed record and remain restorable in the
 // existing Show originals view. Corrections retain the selected filter.
 choose('historyCategory','tests');choose('historyDetail','fc_ppm');w.eval("removeRecord('fc-zero')");assert.equal(entries(),1);$('showOriginals').checked=true;$('showOriginals').dispatchEvent(new w.Event('change'));assert.ok(d.querySelector('[data-restore-record]'));$('showOriginals').checked=false;$('showOriginals').dispatchEvent(new w.Event('change'));
 d.querySelector('#history .entry summary').click();await tick();$('historySheetBody').querySelector('[data-edit]').click();await tick();$('edit-fc_ppm').value='2.1';$('editReason').value='Test correction';$('editRecordForm').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await tick();assert.equal($('historyCategory').value,'tests');assert.equal($('historyDetail').value,'fc_ppm');assert.equal(entries(),1);assert.match($('historySheet').textContent,/2.1/);
 const stored={'j365_spa_events_v2':w.localStorage.getItem('j365_spa_events_v2'),'j365_history_filters_v1':w.localStorage.getItem('j365_history_filters_v1')};const reload=make(stored);await tick();assert.equal(reload.window.document.getElementById('historyCategory').value,'tests');assert.equal(reload.window.document.getElementById('historyDetail').value,'fc_ppm');reload.window.close();dom.window.close();
 console.log('PASS: categories/parameter/product/service/water subfilters, zero and bounded samples, before-limit filtering/pagination, clear/counts, preference reload, correction/restore and unchanged model evidence');
})().catch(e=>{console.error(e);process.exitCode=1});
