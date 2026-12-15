const fs=require('node:fs'),path=require('node:path'),{replaceBlock,replaceOne}=require('./lib/build-contract.cjs');
const root=path.join(__dirname,'..'),htmlPath=path.join(root,'index.html'),html=fs.readFileSync(htmlPath,'utf8'),version=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8')).version;
const lib=fs.readFileSync(path.join(root,'src/pwa-client.js'),'utf8').trimEnd();
const ui=['src/event-sync.js','src/owner-reconnect.js','src/framework-demand.js','src/history-recovery.js','src/guest-model-context.js','src/app-ui.js','src/app-workflow.js','src/test-dose-ui.js','src/quick-care-ui.js','src/water-dashboard.js','src/water-entry-tasks.js','src/history-filters.js','src/refill-models.js','src/forecast-priors.js','src/refill-ui.js','src/strip-testing.js','src/source-water.js','src/guest-dose.js','src/guest-mode.js','src/guest-workflow.js','src/guest-practice.js','src/forecast-usability.js','src/tablets.js','src/corrected-forecast-reviews.js','src/prediction-learning.js','src/ui-performance.js','src/mobile-input.js'].map(p=>fs.readFileSync(path.join(root,p),'utf8').trimEnd()).join('\n');
const history=fs.readFileSync(path.join(root,'src/local-history.js'),'utf8').trimEnd();
const next=replaceBlock(replaceBlock(replaceBlock(html,'LOCAL HISTORY',history),'PWA CLIENT',lib),'APP UI',ui);
const template=fs.readFileSync(path.join(root,'src/sw-template.js'),'utf8'),sw=replaceOne(template,'__APP_VERSION__',version,'offline app version');
if(process.argv.includes('--check')){if(next!==html||sw!==fs.readFileSync(path.join(root,'sw.js'),'utf8')){console.error('Run node scripts/build-pwa.cjs');process.exit(1)}}else{fs.writeFileSync(htmlPath,next);fs.writeFileSync(path.join(root,'sw.js'),sw)}
console.log('PWA client and versioned offline worker match '+version);
