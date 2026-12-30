function guestPage(){return typeof location!=='undefined'&&location.pathname==='/guest';}
function guestInvitationMessage(grant,link){
 const windowText=grant?.starts_at&&grant?.ends_at?'Access: '+SpaTime.format(Date.parse(grant.starts_at),{dateStyle:'medium',timeStyle:'short'})+' to '+SpaTime.format(Date.parse(grant.ends_at),{dateStyle:'medium',timeStyle:'short'})+' (Mountain time).\n\n':'';
 return 'Hi '+(grant?.label||'there')+'! Here is your J-365 Spa Log invitation. No account needed.\n\n'+windowText+'Link:\n'+link+'\n\nI will send your access code separately.\n\nOpen in Chrome on Android or Safari on iPhone, not the texting app’s browser. Enter the code once, then use the same browser. Avoid private/incognito mode and do not clear its cookies. Normal refreshes are fine.\n\nLog tests, soaks and actual doses; Trends and Instructions are there when needed. Internet is required. Keep this private. If you change phones/browsers or lose access, ask me to reset it.';
}
let guestContext=null,guestPending=null,guestBusy=false,guestConnecting=false,guestCorrection=null,guestBaseline=null,guestTimeEdited=false;
function guestSignature(){return $('guestForm')?JSON.stringify([...$('guestForm').querySelectorAll('input,select')].map(e=>[e.id,e.id==='guestAt'&&!guestTimeEdited&&!guestCorrection?'NOW':e.value,e.checked])):null;}
function guestStatus(message){if($('guestStatus')){$('guestStatus').textContent=message;$('guestStatus').classList.toggle('idle',message==='Ready.'||message==='Practice · Ready.');}}
const GUEST_AFTER_DOSE='Keep the cover open and run Jets 1 and Jets 2 until mixed. Keep everyone out while treating the water; test after the final dose before soaking. Follow product-label handling and re-entry directions.';
const GUEST_DOSE_DETAILS='Only adults handle chemicals. Never mix bleach and acid together or use contaminated measuring tools. Add one product at a time to the water with the jets running. Follow label precautions and re-entry limits. Keep children and animals away while dosing.';
function guestQuickGuide(){return `<h2>Quick spa guide</h2>
<ol>
<li><strong>Log → Check water.</strong> Match the free chlorine (FC) and pH colors on the bottle. Tap <strong>Save test</strong>.</li>
<li><strong>Follow the suggested dose.</strong> Tap <strong>Use this amount</strong>. After an adult adds it, confirm the actual amount and tap <strong>Save dose</strong>.</li>
<li><strong>If both products are needed:</strong> bleach first. Run both jets with the cover open until mixed, then tap <strong>Mixing finished—continue to pH Down</strong>. After the final dose, circulate and test before soaking.</li>
<li><strong>Log → Soak.</strong> Set bathers, minutes and jets, then <strong>Save soak</strong>. Change the start time if logging afterward. Secure the cover when finished.</li>
</ol>
<p><strong>Save failed?</strong> Retry the entry—never add the chemical again.</p>
<details><summary>More help</summary>
<p>No dose shown? Follow the message rather than guessing an amount.</p>
<p>Trends shows samples and ≈ forecasts. Cloudy water or readings outside limits? Do not soak until checked.</p>
<p>Other options → Enter a dose manually records an addition already completed. Your recent entries → Correct my entry or Remove my entry fixes mistakes without adding chemicals again.</p>
</details>
<h3 id="guestGuideOwnerHeading" hidden>From the owner</h3><p id="guestGuideOwner" style="white-space:pre-wrap" hidden></p>
<details><summary>Chemical handling</summary><p>${GUEST_DOSE_DETAILS}</p></details>
<p><button type="button" class="secondary" id="guestGuideTest">Log a test</button> <button type="button" class="secondary" id="guestGuideTrends">View Trends</button></p>`;}
function guestDoseReminder(){const box=$('guestAfterDose');if(box){box.hidden=false;box.querySelector('p').textContent='Dose saved. If you have not already done so: '+GUEST_AFTER_DOSE;box.scrollIntoView?.({behavior:'smooth',block:'start'});}}
async function guestRemove(id){
 if(guestBusy||!confirm('Remove your own accidental entry? The original remains in the audit history.'))return;
 const old=guestContext?.events.find(e=>e.id===id);if(!old)return;guestBusy=true;
 try{const event={id:crypto.randomUUID(),type:'remove',timestamp:old.timestamp,timestamp_instant:old.timestamp_instant,supersedes_event_id:old.id};await api('/api/guest/entries',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrf},body:JSON.stringify({event})});await connectGuest();guestStatus('Entry removed.');}catch(e){guestStatus(e.message);}finally{guestBusy=false;}
}
async function connectGuest(){
 if(guestConnecting)return false;guestConnecting=true;
 const clean=!guestContext||guestBaseline===guestSignature();
 try{
  // Startup invokes connect before the generated guest panel is mounted.
  await Promise.resolve();
  $('guestActivate').disabled=true;
  if(guestInvitationToken){
   // Reopening the original texted link should not reactivate a valid session.
   // Match the invitation identity, not merely any guest cookie on this browser.
   try{const active=await api('/api/guest/me');if(active.role==='guest'&&active.user_id==='invite:'+guestInvitationToken.split('.')[0]){session=active;guestInvitationToken=null;}}catch{}
  }
  if(guestInvitationToken){
   $('guestActivation').hidden=false;$('guestForm').hidden=true;
   await api('/api/guest/prepare',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
   await api('/api/guest/redeem',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({invitation:guestInvitationToken,access_code:$('guestAccessCode').value.trim()})});guestInvitationToken=null;$('guestAccessCode').value='';
  }
  session=await api('/api/guest/me');if(session.role!=='guest')throw Error('Open your guest invitation link.');
  const data=await api('/api/guest/context');guestContext=data;config=data.config;write(data.events);render();
  $('guestActivation').hidden=true;$('guestForm').hidden=false;
  $('identity').textContent='Guest · '+data.user;$('syncState').textContent='Connected';$('syncState').className=GUEST_PRACTICE?'warn':'ok';
  if(GUEST_PRACTICE){$('identity').textContent='Guest practice · '+(data.snapshot?'actual water snapshot':'synthetic data');$('syncState').textContent='Not synced';refreshGuestPracticeBanner();}
  $('guestInstructions').textContent=data.instructions||'Record strip tests, soaks and completed doses. Forecasts are approximate, not acid-dose instructions.';
  const drained=!!drainedAt(data.events),dry=drained||!!filledOutAt(data.events);
  document.body.classList.toggle('spa-drained',dry);
  for(const tab of document.querySelectorAll('.tabs [data-tab]'))if(tab.dataset.tab!=='chemistry')tab.disabled=dry;
  $('guestRecent').hidden=dry;
  $('spaContext').hidden=dry;
  if(dry){
   if(chartViewer.open)chartViewer.close();
   $('guestAfterDose').hidden=true;
   setTab('chemistry');$('guestForm').hidden=true;
   $('guestBleachShortcut').hidden=true;
   guestStatus(drained?'Spa drained · Out of service until refilled.':'Spa out of service · Guest access paused until the owner reopens it.');return;
  }
  $('guestGuideOwner').textContent=data.instructions||'';$('guestGuideOwner').hidden=!data.instructions?.trim();$('guestGuideOwnerHeading').hidden=$('guestGuideOwner').hidden;
  $('guestGoalSummary').textContent='Dosing goals: pH '+(data.config.targets?.guest_ph_target??7.4)+' · FC '+(data.config.targets?.guest_fc_target_ppm??data.config.targets?.fc_target_ppm??7.5)+' ppm. Dose limits still apply.';
  $('guestExpiry').textContent='Access ends '+SpaTime.format(Date.parse(data.expires_at),{dateStyle:'medium',timeStyle:'short'});
  const selectedProduct=$('guestProduct').value;
  $('guestProduct').innerHTML='<option value="">Choose product</option>'+data.products.map(p=>'<option value="'+esc(p.profile.id)+'">'+esc(p.profile.name)+'</option>').join('');
  $('guestProduct').value=data.products.some(p=>p.profile.id===selectedProduct)?selectedProduct:clean?data.products[0]?.profile.id||'':'';
  $('guestKind').querySelector('[value="chemical_addition"]').disabled=!data.products.length;
  $('guestChooseDose').disabled=!data.products.length;
  refreshGuestDoseAdvice();
  $('guestOwnEntries').innerHTML=data.events.filter(e=>e.guest_actor?.user_id===session.user_id).sort((a,b)=>compareSpa(b,a)).slice(0,30).map(e=>'<div class="entry"><small>'+esc(historyDay(e)+' · '+historyClock(e))+'</small><strong>'+esc(label(e))+'</strong><button type="button" class="secondary" data-guest-correct="'+esc(e.id)+'">Correct my entry</button> <button type="button" class="secondary" data-guest-remove="'+esc(e.id)+'">Remove my entry</button></div>').join('')||'<p>No entries yet.</p>';
  guestStatus('Ready.');
  if($('guestReconnect'))$('guestReconnect').hidden=true;
  if(clean&&!guestBusy)guestResumeDoseSequence();
  if(clean)guestBaseline=guestSignature();
  return true;
 }catch(error){session=null;guestContext=null;$('guestForm').hidden=true;write([]);if(typeof chartViewer!=='undefined'&&chartViewer.open)chartViewer.close();render();$('identity').textContent=GUEST_PRACTICE?'Guest preview':'Guest access';$('syncState').className='warn';$('syncState').textContent=GUEST_PRACTICE?'Not loaded':'Invitation required';guestStatus(!GUEST_PRACTICE&&error.status===401?'Open the invitation link sent by the spa owner. No GitHub account is needed.':guestFlow.phase==='sequence'?'Bleach is already saved. Reconnect to check the next step—do not add bleach again. '+error.message:error.message);if($('guestReconnect'))$('guestReconnect').hidden=false;return false;}finally{guestConnecting=false;$('guestActivate').disabled=false;}
}
function guestInput(){
 const ts=guestPending?.timestamp||(!guestTimeEdited&&!guestCorrection?localNow():$('guestAt').value),type=$('guestKind').value,event={id:guestPending?.id||crypto.randomUUID(),type,timestamp:ts,timestamp_instant:guestPending?.timestamp_instant||SpaTime.metadata(ts).timestamp_instant};
 if(guestCorrection)event.supersedes_event_id=guestCorrection;
 if(type==='chemistry'){event.readings={};for(const k of Object.keys(STRIP_PROFILE.blocks))if($('guest-'+k).value)event.readings[k]=$('guest-'+k).value;if(!Object.keys(event.readings).length)throw Error('Choose at least one strip reading.');}
 if(type==='soak')Object.assign(event,{bathers:Number($('guestBathers').value),duration_minutes:Number($('guestMinutes').value),showered:$('guestShowered').checked,jet_air_use:$('guestAir').value});
 if(type==='chemical_addition')Object.assign(event,{product_id:$('guestProduct').value,amount:Number($('guestAmount').value),unit:$('guestUnit').value});return event;
}
function setupGuestMode(){
 if(typeof window==='undefined'||!document.querySelector)return;
 const describe=label;label=function(e){return describe(e)+(e.guest_actor?' · Guest: '+(e.guest_actor.label||e.guest_actor.login||'Guest'):'');};
 if(!guestPage()){setupGuestManagement();setupGuestDoseTarget();return;}
 document.body.classList.add('guest-mode');const style=document.createElement('style');
 // Guest status is hosted on the Log tab. Back/Forward must not reopen old forecasts.
 const guestTab=setTab;
 setTab=(name,...args)=>guestTab(document.body.classList.contains('spa-drained')?'chemistry':name,...args);
 style.textContent='.guest-mode #chemistryForm,.guest-mode #tab-maintenance,.guest-mode #tab-soak,.guest-mode #tab-history,.guest-mode #headerMaintenance,.guest-mode #nextActions,.guest-mode #backupStatus,.guest-mode #chartBoundsSettings,.guest-mode #pwaStatus,.guest-mode #nextService{display:none!important}.guest-mode .tabs{grid-template-columns:repeat(3,1fr)}.guest-mode #tab-trends>div.two{display:none}.guest-dose-reminder{border:1px solid #b4a06a;border-radius:12px;padding:12px;margin:12px 0}.guest-mode #tab-guest-guide li{margin-bottom:12px}';document.head.append(style);
 style.textContent+='.guest-mode #guestActivities{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:12px 0}.guest-mode #guestActivities button{min-width:0;margin:0;font-size:14px;padding:12px 8px}';
 const decorate=decorateAppCharts;decorateAppCharts=function(...args){decorate(...args);for(const b of document.querySelectorAll('[data-edit-chart-bound],[data-bound-key]')){b.disabled=true;b.style.cursor='default';}};
 style.textContent+='.guest-mode.spa-drained .tabs,.guest-mode.spa-drained #spaContext{display:none!important}';
 for(const b of document.querySelectorAll('.tabs [data-tab]'))if(!['chemistry','trends'].includes(b.dataset.tab))b.hidden=true;
 const guide=document.createElement('section');guide.id='tab-guest-guide';guide.className='panel tab';guide.hidden=true;guide.innerHTML=guestQuickGuide();$('tab-chemistry').before(guide);
 // Keep navigation shortcuts above the long guide, clear of fixed mobile tabs.
 guide.querySelector('h2').after(guide.querySelector('#guestGuideTest').parentElement);
 const goalSummary=document.createElement('p');goalSummary.id='guestGoalSummary';goalSummary.className='help';guide.querySelector('h2').after(goalSummary);
 const guideTab=document.createElement('button');guideTab.type='button';guideTab.dataset.tab='guest-guide';guideTab.setAttribute('aria-label','Instructions');guideTab.setAttribute('aria-pressed','false');guideTab.setAttribute('aria-controls',guide.id);guideTab.innerHTML='<span class="nav-icon" aria-hidden="true">'+mobileIcon('guest-guide')+'</span><span>Instructions</span>';guideTab.onclick=()=>setTab('guest-guide');document.querySelector('.tabs').append(guideTab);
 $('guestGuideTest').onclick=()=>{setTab('chemistry');if(guestCorrection){guestStatus('Save or cancel your correction before starting a test.');return;}$('guestKind').value='chemistry';$('guestKind').dispatchEvent(new Event('change',{bubbles:true}));};$('guestGuideTrends').onclick=()=>setTab('trends');
 const logTab=document.querySelector('.tabs [data-tab="chemistry"]');logTab.querySelector('span:last-child').textContent='Log';logTab.setAttribute('aria-label','Log guest activity');
 for(const id of Object.values(CHART_BOUNDS).flatMap(v=>v.ids))if($(id))$(id).disabled=true;
 document.addEventListener('click',e=>{if(e.target.closest('[data-edit-chart-bound],[data-bound-key],[data-edit],[data-remove-record],[data-restore-record]')){e.preventDefault();e.stopImmediatePropagation();}},true);
 syncMonths=async()=>{};syncConfig=async()=>{};save=()=>{throw Error('Use the guest form to record an activity.');};
 const panel=document.createElement('section');panel.id='guestPanel';panel.innerHTML='<h2>Guest water care</h2><p id="guestExpiry" class="help"></p><p id="guestInstructions"></p><p id="guestStatus" role="status">Connecting…</p><button id="guestRefresh" type="button" class="secondary">Refresh status &amp; trends</button> <a href="/guest/logout">Sign out</a><form id="guestForm"><label for="guestKind">Record</label><select id="guestKind"><option value="chemistry">Strip test</option><option value="soak">Soak</option><option value="chemical_addition">Bleach / pH adjustment</option></select><label for="guestAt">When · Mountain time</label><input id="guestAt" type="datetime-local" required><div id="guestTest">'+Object.entries(STRIP_PROFILE.blocks).map(([k,values])=>'<label for="guest-'+k+'">'+({fc_ppm:'FC · ppm',ph:'pH',ta_ppm:'TA · ppm'}[k])+'</label><select id="guest-'+k+'"><option value="">Not tested</option>'+values.map(v=>'<option>'+v+'</option>').join('')+'</select>').join('')+'<p class="help">Choose the AQUANEXO block. Results and forecasts retain approximate ranges.</p></div><div id="guestSoak" hidden><label for="guestBathers">Bathers</label><input id="guestBathers" type="number" min="1" max="6" value="1"><label for="guestMinutes">Minutes</label><input id="guestMinutes" type="number" min="1" max="180" value="15"><label class="inline"><input id="guestShowered" type="checkbox" checked>Showered beforehand</label><label for="guestAir">Jets / air</label><select id="guestAir"><option value="air_on">Air controls open</option><option value="water_only">Air controls closed</option><option value="off">Jets off</option></select></div><div id="guestDose" hidden><label for="guestProduct">Approved product</label><select id="guestProduct"></select><label for="guestAmount">Amount actually added</label><input id="guestAmount" type="number" min="0" step="any"><label for="guestUnit">Unit</label><select id="guestUnit"><option>cup</option><option>tbsp</option><option>tsp</option><option>fl oz</option><option>mL</option></select><p class="help">Follow the owner’s instructions. This records an actual dose, not a recommendation.</p></div><button id="guestSubmit" class="primary">Save entry</button><button id="guestCancel" class="secondary" type="button" hidden>Cancel correction</button></form><h3>Your recent entries</h3><div id="guestOwnEntries"></div>';
 const activation=document.createElement('form');activation.id='guestActivation';activation.hidden=true;activation.innerHTML='<label for="guestAccessCode">Access code</label><input id="guestAccessCode" type="password" autocomplete="off" autocapitalize="none" spellcheck="false" required><p class="help">Paste the code supplied separately by the owner. First activation locks this invitation to this browser. Switching browsers or clearing cookies requires an owner reset.</p><button class="primary" id="guestActivate">Activate this browser</button>';panel.querySelector('#guestForm').before(activation);
 activation.onsubmit=async e=>{e.preventDefault();if(guestBusy)return;guestBusy=true;$('guestActivate').disabled=true;try{await connectGuest();}finally{guestBusy=false;$('guestActivate').disabled=false;}};
 $('tab-chemistry').prepend(panel);$('guestAt').value=localNow();
 $('guestForm').hidden=true;
 const suggestion=document.createElement('section');suggestion.id='guestDoseAdvice';suggestion.className='calcbox';suggestion.setAttribute('aria-live','polite');$('guestDose').prepend(suggestion);
 $('guestDose').querySelector('p.help').textContent='Save the amount actually added. Choose cups, tbsp, tsp, fl oz or mL; changing units does not convert the entered number.';
 const confirmed=document.createElement('label');confirmed.id='guestConfirmRow';confirmed.className='inline';confirmed.hidden=true;confirmed.innerHTML='<input id="guestConfirmAdded" type="checkbox">I added the amount shown above';$('guestAmount').closest('#guestDose').append(confirmed);
 const shortcut=document.createElement('button');shortcut.id='guestBleachShortcut';shortcut.type='button';shortcut.className='secondary';shortcut.hidden=true;shortcut.textContent='Check bleach dose';$('guestStatus').after(shortcut);shortcut.onclick=()=>{if(guestBusy||guestCorrection)return;const bleach=guestContext?.products.find(p=>p.profile.family==='hypochlorite');if(!bleach)return;if(Number($('guestAmount').value)>0&&$('guestProduct').value!==bleach.profile.id){guestStatus('Finish the current addition before switching products.');return;}$('guestChooseDose').click();$('guestProduct').value=bleach.profile.id;refreshGuestDoseAdvice();suggestion.scrollIntoView?.({behavior:'smooth',block:'start'});};
 for(const event of ['input','change'])for(const id of ['guestProduct','guestUnit','guestAmount'])$(id).addEventListener(event,()=>{if(!$('guestConfirmRow').hidden)$('guestConfirmAdded').checked=false;refreshGuestDoseAdvice();});
 // Keep the main task in view; account details and history are available on demand.
 $('guestInstructions').hidden=true;const retry=document.createElement('button');retry.id='guestReconnect';retry.type='button';retry.className='secondary';retry.textContent='Reconnect';retry.hidden=true;retry.onclick=connectGuest;$('guestStatus').after(retry);
 const connection=document.createElement('details');connection.id='guestConnection';connection.innerHTML='<summary>Access &amp; connection</summary><p class="help">Internet is needed to save. Entries sync to the owner’s private history.</p>';connection.append($('guestExpiry'),$('guestRefresh'),panel.querySelector('a[href="/guest/logout"]'));panel.append(connection);
 const recent=document.createElement('details');recent.id='guestRecent';recent.innerHTML='<summary>Your recent entries</summary>';const recentTitle=$('guestOwnEntries').previousElementSibling;if(recentTitle?.tagName==='H3')recentTitle.remove();recent.append($('guestOwnEntries'));panel.append(recent);
 const activities=document.createElement('div');activities.className='three';activities.id='guestActivities';activities.setAttribute('role','group');activities.setAttribute('aria-label','Activity');activities.innerHTML='<button type="button" id="guestChooseTest" data-guest-kind="chemistry">Test</button><button type="button" id="guestChooseSoak" data-guest-kind="soak">Soak</button><button type="button" id="guestChooseDose" data-guest-kind="chemical_addition" disabled>Dose</button>';$('guestKind').before(activities);$('guestKind').hidden=true;$('guestKind').labels[0].hidden=true;
 const optionalTests=document.createElement('details');optionalTests.id='guestOptionalTests';optionalTests.innerHTML='<summary>Optional · alkalinity</summary>';optionalTests.append($('guest-ta_ppm').labels[0],$('guest-ta_ppm'));$('guestTest').append(optionalTests);$('guestTest').prepend($('guest-fc_ppm').labels[0],$('guest-fc_ppm'),$('guest-ph').labels[0],$('guest-ph'));$('guestTest').querySelector('.help').textContent='Match the strip colors to the bottle.';$('guest-fc_ppm').labels[0].textContent='Free chlorine (FC · ppm)';
 const timeBox=document.createElement('details');timeBox.id='guestTimeDetails';timeBox.innerHTML='<summary id="guestTimeSummary">Time: Now · change</summary>';$('guestAt').before(timeBox);timeBox.append($('guestAt').labels[0],$('guestAt'));const useNow=document.createElement('button');useNow.id='guestUseNow';useNow.type='button';useNow.className='secondary';useNow.textContent='Use current time';timeBox.append(useNow);
 const timeSummary=()=>{$('guestTimeSummary').textContent=guestTimeEdited||guestCorrection?'Time: '+$('guestAt').value.replace('T',' '):$('guestKind').value==='soak'?'Soak starts now · change':'Time: Now · change';};
 for(const event of ['input','change'])$('guestAt').addEventListener(event,()=>{guestTimeEdited=true;timeSummary();});useNow.onclick=()=>{guestTimeEdited=false;guestPending=null;$('guestAt').value=localNow();timeBox.open=false;timeSummary();};
 const afterDose=document.createElement('section');afterDose.id='guestAfterDose';afterDose.className='guest-dose-reminder';afterDose.hidden=true;afterDose.setAttribute('role','status');afterDose.innerHTML='<h3>After your dose</h3><p></p><details><summary>Safety details</summary>'+GUEST_DOSE_DETAILS+'</details><button type="button" class="secondary" id="guestDoseUnderstood">Got it</button>';panel.querySelector('#guestForm').before(afterDose);$('guestDoseUnderstood').onclick=()=>{afterDose.hidden=true;};
 const kind=()=>{for(const [id,type]of [['guestTest','chemistry'],['guestSoak','soak'],['guestDose','chemical_addition']]){const active=$('guestKind').value===type;$(id).hidden=!active;for(const input of $(id).querySelectorAll('input,select'))input.disabled=!active;}for(const b of activities.querySelectorAll('button')){const active=b.dataset.guestKind===$('guestKind').value;b.setAttribute('aria-pressed',String(active));b.className=active?'primary':'secondary';}timeSummary();refreshGuestDoseAdvice();};$('guestKind').onchange=kind;activities.onclick=e=>{const b=e.target.closest('[data-guest-kind]');if(!b||b.disabled||b.dataset.guestKind===$('guestKind').value)return;if(guestCorrection){guestStatus('Save or cancel your correction before switching activities.');return;}$('guestKind').value=b.dataset.guestKind;$('guestKind').dispatchEvent(new Event('change',{bubbles:true}));};kind();
 $('guestAmount').required=true;$('guestAmount').min='0.000001';$('guestProduct').required=true;$('guestBathers').required=true;$('guestMinutes').required=true;installSoakDurationPicker($('guestMinutes'),120);
 const clear=()=>{guestCorrection=null;guestPending=null;guestTimeEdited=false;$('guestConfirmAdded').required=false;$('guestConfirmAdded').checked=false;$('guestConfirmRow').hidden=true;$('guestAt').value=localNow();timeBox.open=false;timeSummary();$('guestSubmit').textContent='Save entry';$('guestCancel').hidden=true;};$('guestCancel').onclick=clear;
 for(const event of ['input','change'])$('guestForm').addEventListener(event,()=>{guestPending=null;});
 $('guestForm').onsubmit=async e=>{e.preventDefault();if(guestBusy)return;if(!session||!guestContext){guestStatus('Connect before saving.');return;}if(!$('guestForm').checkValidity()){$('guestForm').reportValidity?.();return;}guestBusy=true;
  const controls=[...$('guestForm').querySelectorAll('input,select,button')].map(input=>[input,input.disabled]);for(const [input]of controls)input.disabled=true;
  let confirmed=null;
  try{const submitted=guestInput();guestPending=submitted;await api('/api/guest/entries',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrf},body:JSON.stringify({event:submitted})});if(submitted.type==='chemical_addition'&&!submitted.supersedes_event_id)guestDoseReminder();clear();$('guestAmount').value='';for(const k of Object.keys(STRIP_PROFILE.blocks))$('guest-'+k).value='';$('guestAt').value=localNow();guestBaseline=guestSignature();const refreshed=await connectGuest();guestStatus(refreshed?'Saved. Trends refreshed.':'Entry saved. Reconnect to refresh Trends; do not log it again.');confirmed={event:submitted,refreshed};}catch(error){guestStatus('Save not confirmed: '+error.message+'. Retry unchanged to check the same submission safely.');}finally{guestBusy=false;for(const [input,disabled]of controls)input.disabled=disabled;kind();$('guestChooseDose').disabled=!guestContext?.products?.length;}
  if(confirmed)document.dispatchEvent(new CustomEvent('guest-entry-saved',{detail:confirmed}));
 };
 $('guestOwnEntries').onclick=e=>{const remove=e.target.closest('[data-guest-remove]');if(remove){guestRemove(remove.dataset.guestRemove);return;}const b=e.target.closest('[data-guest-correct]');if(!b)return;const old=guestContext.events.find(x=>x.id===b.dataset.guestCorrect);if(!old)return;clear();guestCorrection=old.id;guestTimeEdited=true;$('guestKind').value=old.type;$('guestAt').value=old.timestamp;timeBox.open=true;kind();if(old.type==='chemistry')for(const k of Object.keys(STRIP_PROFILE.blocks))$('guest-'+k).value=old.strip_observations?.readings[k]?.choice||'';if(old.type==='soak'){ $('guestBathers').value=old.bathers;$('guestMinutes').value=old.duration_minutes;refreshSoakDurationPicker($('guestMinutes'));$('guestShowered').checked=old.showered;$('guestAir').value=old.jet_air_use;}if(old.type==='chemical_addition'){ $('guestProduct').value=old.product_id;$('guestAmount').value=old.amount;$('guestUnit').value=old.unit;}$('guestSubmit').textContent='Save correction';$('guestCancel').hidden=false;setTab('chemistry');$('guestForm').scrollIntoView?.({behavior:'smooth',block:'start'});};
 $('guestRefresh').onclick=connectGuest;$('syncNow').onclick=connectGuest;document.querySelector('[data-tab="chemistry"]').click();
  guestBaseline=guestSignature();appHasUnsavedWork=()=>!!guestPending||guestSignature()!==guestBaseline;
  window.addEventListener('beforeunload',e=>{if(appHasUnsavedWork()){e.preventDefault();e.returnValue='';}});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!guestBusy)connectGuest();});
  setupGuestWorkflow();
}
function setupGuestManagement(){
 if(!$('tab-maintenance')||$('guestManagement'))return;
 const box=document.createElement('details');box.id='guestManagement';
 box.innerHTML='<summary>Guest invitations</summary><p class="help">No account needed. Each private link allows strip tests, soaks, approved additions and read-only Trends during its access window.</p><button type="button" class="secondary" id="guestLoadAccess">Load invitations</button> <button type="button" class="secondary" id="guestCheckBackend">Check guest connection</button><p id="guestManageStatus" role="status"></p><div id="guestGrantList"></div><div id="guestLinkPanel" hidden><label for="guestInviteLink">New private invitation link</label><input id="guestInviteLink" readonly autocomplete="off" spellcheck="false"><button type="button" class="secondary" id="guestCopyInvite">Copy invitation link</button><p class="help">Treat this link like a password. Anyone holding it has this guest’s access. Copy and send privately; the link cannot be retrieved after leaving/reloading. Revoke and create another if lost.</p></div><form id="guestGrantForm" hidden><label for="guestName">Guest name</label><input id="guestName" maxlength="100" required autocomplete="off"><label for="guestStart">Access starts · Mountain time</label><input id="guestStart" type="datetime-local" required><label for="guestEnd">Access ends · Mountain time</label><input id="guestEnd" type="datetime-local" required><label for="guestOwnerInstructions">Instructions</label><textarea id="guestOwnerInstructions" maxlength="2000"></textarea><p class="help">Optional product caps are permission limits, not recommended doses. Leave unchecked for tests and soaks only.</p>'+['bleach','acid'].map(role=>'<label class="inline"><input id="guestAllow-'+role+'" type="checkbox">Allow current '+role+' product</label><div class="three"><div><label for="guestSingle-'+role+'">Maximum per addition</label><input id="guestSingle-'+role+'" type="number" min="0.000001" step="any"></div><div><label for="guestDaily-'+role+'">Maximum in 24 hours</label><input id="guestDaily-'+role+'" type="number" min="0.000001" step="any"></div><div><label for="guestLimitUnit-'+role+'">Unit for both limits</label><select id="guestLimitUnit-'+role+'">'+['cup','tbsp','tsp','fl oz','mL'].map(u=>'<option'+(u===(role==='bleach'?'cup':'tbsp')?' selected':'')+'>'+u+'</option>').join('')+'</select></div></div>').join('')+'<button class="primary">Create invitation link</button></form>';
 $('tab-maintenance').append(box);
 for(const role of ['bleach','acid'])for(const option of $('guestLimitUnit-'+role).options){option.defaultSelected=option.value==='cup';option.selected=option.value==='cup';}
 const codeLabel=document.createElement('label');codeLabel.htmlFor='guestInviteCode';codeLabel.textContent='Separate access code';const code=document.createElement('input');code.id='guestInviteCode';code.readOnly=true;code.autocomplete='off';code.spellcheck=false;const copyCode=document.createElement('button');copyCode.id='guestCopyCode';copyCode.type='button';copyCode.className='secondary';copyCode.textContent='Copy access code';$('guestLinkPanel').append(codeLabel,code,copyCode);
 $('guestLinkPanel').querySelector('.help').textContent='Send the link privately and provide the access code separately. First activation locks it to one browser, not a physical phone. The link is shown only once; newly created codes are encrypted and retrievable using Show access code. Use Reset browser if switching browsers or cookies are cleared.';
 const messageLabel=document.createElement('label');messageLabel.htmlFor='guestInviteMessage';messageLabel.textContent='Link + instructions · code not included';const message=document.createElement('textarea');message.id='guestInviteMessage';message.readOnly=true;message.rows=7;message.autocomplete='off';message.spellcheck=false;$('guestCopyInvite').before(messageLabel,message);$('guestCopyInvite').textContent='Copy link + instructions';
 let remote=null,busy=false;const status=m=>$('guestManageStatus').textContent=m;
 const dirty=appHasUnsavedWork;appHasUnsavedWork=function(){return dirty()||[...$('guestGrantForm').querySelectorAll('input,textarea,select')].some(e=>e.type==='checkbox'?e.checked!==e.defaultChecked:e.tagName==='SELECT'?e.selectedIndex!==[...e.options].findIndex(o=>o.defaultSelected):e.value!==e.defaultValue);};
 $('guestCheckBackend').onclick=async()=>{try{const result=await api('/api/guests/check');status(result.ok?'Repository connection verified. '+(result.backend_enabled?'Ready for owner-created invitations.':'Guest access is disabled in Cloudflare.'):'Connection not ready.');}catch(e){status(e.status===404?'Invitation Worker deployment is still required.':e.message);}};
 const load=async()=>{
  try{
   if(!session||session.role==='guest')throw Error('Sign in as the owner first.');
   remote=await api('/api/guests');$('guestGrantForm').hidden=false;
   status(remote.backend_enabled&&remote.backend_configured?'Ready. Only guests you explicitly invite can access the app.':'Guest connection is disabled or not configured. Check the connection first.');
   $('guestGrantList').innerHTML=remote.policy.grants.map(g=>'<div class="entry"><strong>'+esc(g.label||g.login)+'</strong><small>'+esc(SpaTime.format(Date.parse(g.starts_at),{dateStyle:'medium',timeStyle:'short'}))+' → '+esc(SpaTime.format(Date.parse(g.ends_at),{dateStyle:'medium',timeStyle:'short'}))+' · '+(g.revoked?'Revoked':Date.now()>=Date.parse(g.ends_at)?'Expired':Date.now()<Date.parse(g.starts_at)?'Scheduled':'Active')+'</small>'+(g.revoked?'':' <button type="button" class="secondary" data-revoke-guest="'+esc(g.id)+'">Revoke access</button>')+'</div>').join('')||'<p class="help">No guests authorized.</p>';
   for(const g of remote.policy.grants){const revoke=$('guestGrantList').querySelector('[data-revoke-guest="'+g.id+'"]');if(g.auth_type==='invite'&&revoke&&Date.parse(g.ends_at)>Date.now()){const state=document.createElement('small');state.textContent=g.single_device?(g.activated_at?'Browser activated':'Awaiting browser activation'):'Legacy reusable link · reset to secure';const reset=document.createElement('button');reset.type='button';reset.className='secondary';reset.dataset.resetGuest=g.id;reset.textContent='Reset browser';revoke.parentElement.append(state,reset);}}
   for(const g of remote.policy.grants){const reset=$('guestGrantList').querySelector('[data-reset-guest="'+g.id+'"]');if(reset&&g.single_device){const show=document.createElement('button');show.type='button';show.className='secondary';show.dataset.showGuestCode=g.id;show.textContent='Show access code';reset.before(show);}}
  }catch(e){status(e.status===404?'Invitation Worker deployment is required. Your owner app is unchanged.':e.message);}
 };
 const persist=async policy=>{await api('/api/guests',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrf},body:JSON.stringify({sha:remote.sha,policy})});await load();};
 $('guestLoadAccess').onclick=load;
 $('guestCopyInvite').onclick=async()=>{try{await navigator.clipboard.writeText($('guestInviteMessage').value);status('Link and instructions copied, without the code. Send the access code separately.');}catch{$('guestInviteMessage').focus();$('guestInviteMessage').select();status('Select and copy the link and instructions above; the code is separate.');}};
 $('guestCopyCode').onclick=async()=>{try{await navigator.clipboard.writeText($('guestInviteCode').value);status('Access code copied. Supply separately from the invitation link.');}catch{$('guestInviteCode').focus();$('guestInviteCode').select();status('Select and copy the access code above.');}};
 const showInvite=result=>{$('guestInviteLink').value=result.invitation_url;$('guestInviteCode').value=result.access_code||'';$('guestInviteMessage').value=guestInvitationMessage(result.grant,result.invitation_url);$('guestLinkPanel').hidden=false;};
 $('guestGrantList').onclick=async e=>{
  const reveal=e.target.closest('[data-show-guest-code]');if(reveal){if(busy)return;const row=reveal.parentElement,existing=row.querySelector('[data-saved-guest-code]');if(existing){existing.remove();reveal.textContent='Show access code';return;}busy=true;reveal.disabled=true;try{const result=await api('/api/guests/code',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrf},body:JSON.stringify({id:reveal.dataset.showGuestCode})});const holder=document.createElement('div');holder.dataset.savedGuestCode='';const input=document.createElement('input');input.readOnly=true;input.autocomplete='off';input.spellcheck=false;input.setAttribute('aria-label','Access code for '+(remote.policy.grants.find(g=>g.id===reveal.dataset.showGuestCode)?.label||'guest'));input.value=result.access_code;const copy=document.createElement('button');copy.type='button';copy.className='secondary';copy.textContent='Copy access code';copy.onclick=async()=>{try{await navigator.clipboard.writeText(input.value);status('Access code copied. Send separately from the invitation link.');}catch{input.focus();input.select();status('Select and copy the access code.');}};holder.append(input,copy);row.append(holder);reveal.textContent='Hide access code';status('Code retrieved securely. The invitation link is still separate.');}catch(error){status(error.status===404?'Code retrieval is unavailable. The invitation may be inactive or the Worker update may still be needed.':error.message);}finally{busy=false;reveal.disabled=false;}return;}
  const reset=e.target.closest('[data-reset-guest]');if(reset){if(busy||!confirm('Reset this browser activation? Existing sessions and old links/codes will stop working. Send the new link and code to the guest.'))return;busy=true;try{const result=await api('/api/guests/reset',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrf},body:JSON.stringify({sha:remote.sha,id:reset.dataset.resetGuest})});showInvite(result);await load();status('Browser reset. Copy the new link and code; previous access is invalid.');}catch(e){status(e.message+' Reload invitations before retrying an interrupted reset.');}finally{busy=false;}return;}
  const b=e.target.closest('[data-revoke-guest]');if(!b||busy||!confirm('Revoke this guest’s access immediately, including already-open sessions?'))return;busy=true;
  try{await persist({...remote.policy,grants:remote.policy.grants.map(g=>g.id===b.dataset.revokeGuest?{...g,revoked:true}:g)});$('guestInviteLink').value='';$('guestInviteCode').value='';$('guestInviteMessage').value='';$('guestLinkPanel').hidden=true;status('Guest access revoked.');}catch(e){status(e.message);}finally{busy=false;}
 };
 $('guestGrantForm').onsubmit=async e=>{
  e.preventDefault();if(busy||!remote)return;busy=true;const button=e.currentTarget.querySelector('button');button.disabled=true;
  try{
   const products=[];
   for(const role of ['bleach','acid'])if($('guestAllow-'+role).checked){
    const profile=productForRole(role);if(!profile||!['hypochlorite','bisulfate'].includes(profile.family))throw Error('Choose a supported bleach/dry-acid product first.');
    const unit=$('guestLimitUnit-'+role).value,scale=PRODUCT_VOLUME[unit],single=Number($('guestSingle-'+role).value),daily=Number($('guestDaily-'+role).value);
    if(!(single>0&&daily>=single))throw Error('Enter positive limits; the daily total must be at least the single-addition limit.');
    products.push({profile,max_single_mL:single*scale,max_daily_mL:daily*scale});
   }
   const invitation={label:$('guestName').value.trim(),starts_at:SpaTime.metadata($('guestStart').value).timestamp_instant,ends_at:SpaTime.metadata($('guestEnd').value).timestamp_instant,products,instructions:$('guestOwnerInstructions').value};
   const result=await api('/api/guests/invitations',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrf},body:JSON.stringify({sha:remote.sha,invitation})});
   showInvite(result);e.target.reset();await load();status('Invitation created. Copy the link and separate code. Only the first browser can activate; no GitHub account is needed.');
  }catch(e){status(e.message+' If creation was interrupted, load invitations and revoke any unwanted entry before trying again.');}finally{busy=false;button.disabled=false;}
 };
}
