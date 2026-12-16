// Shared owner/guest presentation. Never duplicate form controls or event handlers.
function mobileIcon(name){
 const paths={
  chemistry:'M12 2C10 6 5 10 5 15a7 7 0 0 0 14 0c0-5-5-9-7-13ZM9 15l2 2 4-5',
  soak:'M2 12h20l-2 6a2 2 0 0 1-2 1H6a2 2 0 0 1-2-1ZM7 8c2-2-2-3 0-5m5 5c2-2-2-3 0-5m5 5c2-2-2-3 0-5M6 19v2m12-2v2',
  maintenance:'M9 5H5v16h14V5h-4M9 3h6v4H9ZM8 14l3 3 5-6',
  trends:'M3 3v17h18M6 15l5-6 4 3 6-8',
  history:'M3 10a9 9 0 1 1 1 6M3 5v5h5m4-3v6l4 2',
  'guest-guide':'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 11v5m0-9v.5',
  settings:'M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0Zm6 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z'
 };
 return '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="'+paths[name]+'"/></svg>';
}
function setupMobileFinish(){
 if(typeof window==='undefined'||!document.querySelector)return;
 const style=document.createElement('style');
 style.textContent=`
 .app-ui{--sea:#83dfca;--ink:#e7f3f7;--dim:#afc9d5;--surface:#142733;--rule:#294451}
 .app-ui :is(button,input,textarea,select){font-family:inherit}
 .app-ui :is(button,a,summary,input,select,textarea):focus-visible{outline:3px solid var(--sea);outline-offset:2px}
 .app-ui .tabs{padding:6px 6px calc(6px + env(safe-area-inset-bottom));background:#0c1c27;gap:2px}
 .app-ui .tabs button[data-tab]{color:var(--dim);min-width:0;min-height:56px;gap:3px;border-radius:12px;box-shadow:none;padding:5px 0;line-height:1.25}
 .app-ui .tabs button[data-tab].active{background:#1c4144;color:#a1f6e1;font-weight:700;box-shadow:none}
 .app-ui .nav-icon,.app-ui #openSettings{display:grid;place-items:center}
 .app-ui .nav-icon svg{display:block}
 .app-ui #openSettings{min-width:44px;min-height:44px;color:var(--dim)}
 .app-ui #syncState{min-width:min-content;max-width:100%;text-wrap:balance}
 .app-ui .panel :is(input:not([type=checkbox],[type=radio]),select,textarea){font-size:16px}
 .app-ui :is(.tab,#recordEditor) select:not([multiple]){
  -webkit-appearance:none;appearance:none;min-height:46px;padding:10px 32px 10px 12px;border-radius:10px;
  background-image:linear-gradient(45deg,transparent 50%,var(--dim) 50%),linear-gradient(135deg,var(--dim) 50%,transparent 50%);
  background-position:calc(100% - 17px) 52%,calc(100% - 12px) 52%;background-repeat:no-repeat;background-size:5px 5px;
 }
 @media(forced-colors:active){.app-ui :is(.tab,#recordEditor) select:not([multiple]){appearance:auto;background-image:none}}
 .app-ui :is(#tab-settings,#tab-maintenance,#tab-soak,#historySheet,#recordEditor) :is(button,summary){min-height:44px}
 .app-ui :is(#historySheet,#recordEditor){position:fixed;inset:auto 0 0;margin:auto auto 0;width:min(100%,640px)!important;max-width:100%!important;max-height:88dvh!important;overflow:auto;overscroll-behavior:contain;padding:20px 18px calc(20px + env(safe-area-inset-bottom));background:var(--surface)!important;color:var(--ink)!important;border:1px solid var(--rule)!important;border-radius:20px 20px 0 0!important}
 .app-ui :is(#historySheet,#recordEditor)::backdrop{background:#031017b8}
 .app-ui #historySheet h2{overflow-wrap:anywhere;line-height:1.35}
 @media(min-width:720px){.app-ui :is(#historySheet,#recordEditor){margin:auto;inset:0;border-radius:20px!important}}
 @media(max-width:360px){.app-ui .tabs button[data-tab]{font-size:11px!important}}
 @media(prefers-reduced-motion:no-preference){
  .app-ui :is(#historySheet,#recordEditor)[open]{animation:spa-sheet-in .16s ease-out}
  @keyframes spa-sheet-in{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
 }
 .guest-mode #tab-chemistry,.guest-mode #tab-guest-guide{background:transparent;border:0;box-shadow:none;padding:0}
 .guest-mode #guestPanel,.guest-mode #tab-guest-guide{max-width:600px;margin:0 auto;line-height:1.45}
 .guest-mode #guestPanel h2,.guest-mode #tab-guest-guide h2{font-size:20px;margin:12px 0}
 .guest-mode #guestStatus.idle,.guest-mode #guestStatus:empty{display:none}
 .guest-mode #guestStatus:not(.idle):not(:empty){border-left:3px solid var(--sea);padding:6px 12px;font-size:15px}
 .guest-mode #guestActivities{gap:4px;padding:4px;background:var(--surface);border-radius:15px}
 .guest-mode #guestActivities button{display:flex;align-items:center;justify-content:center;gap:7px;min-height:46px;padding:8px 2px;border:0;border-radius:11px;font-weight:600;line-height:1.25}
 .guest-mode #guestActivities button[aria-pressed=false]{color:var(--dim);background:transparent}
 .guest-mode #guestActivities button[aria-pressed=true]{color:#08272a;background:var(--sea)}
 .guest-mode #guestPanel summary,.guest-mode #tab-guest-guide summary{min-height:44px;padding:12px 0;font-size:14px;line-height:1.4}
 .guest-mode #guestPanel :is(button,select,input:not([type=checkbox]),label.inline){min-height:46px}
 .guest-mode #guestPanel :is(.help,label){font-size:14px;color:var(--dim)}
 .guest-mode #guestPanel .help{margin:6px 0}
 .guest-mode #guestPanel label.inline{display:flex;align-items:center;gap:8px}
 .guest-mode .guest-pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:6px 0 12px}
 .guest-mode .guest-pair>div{min-width:0;display:flex;flex-direction:column;justify-content:flex-end}
 .guest-mode .guest-pair label{margin:0 0 6px;font-weight:600}
 .guest-mode .guest-pair :is(input,select){width:100%;min-width:0;margin:0}
 .guest-mode #guestSubmit{font-size:16px;min-height:50px;margin:14px 0}
 .guest-mode #guestPanel>details,.guest-mode #guestOtherOptions{border-top:1px solid var(--rule)}
 .guest-mode #guestConnection a{display:inline-flex;align-items:center;min-height:44px}
 .guest-mode #tab-guest-guide ol{list-style:none;counter-reset:guide;padding:0}
 .guest-mode #tab-guest-guide li{counter-increment:guide;padding:10px 0 10px 42px;position:relative;border-top:1px solid var(--rule);margin:0}
 .guest-mode #tab-guest-guide li:before{content:counter(guide);position:absolute;left:0;top:10px;display:grid;place-items:center;width:30px;height:30px;border-radius:50%;background:#1c4144;color:var(--sea);font-weight:700}
 `;
 document.head.append(style);
 for(const id of ['recordEditor','historySheet']){
  const dialog=$(id),title=dialog?.querySelector('h2');
  if(title){title.id=id+'Title';dialog.setAttribute('aria-labelledby',title.id);}
 }
 if(!guestPage()||!$('guestForm'))return;
 for(const b of $('guestActivities').querySelectorAll('button'))b.insertAdjacentHTML('afterbegin',mobileIcon(b.dataset.guestKind));
 function pair(first,second){
  const row=document.createElement('div');row.className='guest-pair';
  first.labels[0].before(row);
  for(const input of [first,second]){
   const field=document.createElement('div');row.append(field);field.append(input.labels[0],input);
  }
 }
 pair($('guest-fc_ppm'),$('guest-ph'));
 pair($('guestBathers'),$('guestMinutesPicker'));
 const hint=$('guestTest').querySelector('.help');
 $('guestTest').prepend(hint);
 hint.id='guestStripHint';
 for(const id of ['guest-fc_ppm','guest-ph'])$(id).setAttribute('aria-describedby',hint.id);
 $('guestBathers').inputMode='numeric';$('guestAmount').inputMode='decimal';
}
