// The one place where ML Studio's browser checks join the PyPlot checks. A slice adds its own file to the folder `ml` beside this one and
// exports `check(browser, origin, name)`. It is found here, so no slice has to edit a shared list.
import assert from 'node:assert/strict';
import {readdir,readFile} from 'node:fs/promises';

const ROOT=new URL('../../',import.meta.url),FIXTURES='/tests/fixtures/pyplot-reference/ml/';
/** The files of the slices, in a fixed order. A file without a check is an error, never a silent pass. */
export async function sliceChecks(folder=new URL('ml/',import.meta.url)){
 const files=(await readdir(folder).catch(error=>{if(error.code==='ENOENT')return [];throw error;})).filter(name=>name.endsWith('.mjs')).sort();
 return Promise.all(files.map(async file=>{
  const {check}=await import(new URL(file,folder));
  if(typeof check!=='function')throw Error(`${file} does not export a check`);
  return {file,check};
 }));
}
async function open(browser,origin,owner){
 const context=await browser.newContext({viewport:{width:1440,height:1000}}),page=await context.newPage(),errors=[],asked=[];
 page.setDefaultTimeout(20000);page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>asked.push(new URL(request.url()).pathname));
 await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.fallback():route.abort());
 await page.addInitScript(id=>{const user={id};window.UpskillAuth={getUser:()=>user,isConfigured:()=>true,onChange:listener=>listener(user),getClient:()=>({rpc:async()=>({data:'administrator'})})};},owner);
 return {context,page,errors,asked};
}
const ready=page=>page.locator('#pyplot-member .pp-shell-toolbar').getByRole('button',{name:'Open',exact:true}).waitFor();
/** PyPlot as people use it today: nothing of ML Studio is loaded or named. */
async function checkSwitchedOff(browser,origin){
 const {context,page,errors,asked}=await open(browser,origin,'synthetic-ml-off');
 try{
  await page.goto(origin+'/pyplot/');await ready(page);
  assert.deepEqual(asked.filter(path=>path.includes('/core/ml/')),[]);assert.doesNotMatch(await page.locator('#pyplot-member').textContent(),/ML Studio|ML experiment/);assert.deepEqual(errors,[]);
 }finally{await context.close();}
}
/**
 * The real page with the result view added: opens a saved project, shows the evaluation and the charts, changes the choice and the theme,
 * saves, and finds the same after a reload. The run is made up, so no model is involved; the real model is in pyplot-ml-foundation-browser.mjs.
 */
async function checkResultsArea(browser,origin){
 const {context,page,errors,asked}=await open(browser,origin,'synthetic-ml-results');
 try{
  // These files are never published. Only this check hands them out.
  await page.route('**'+FIXTURES+'**',async route=>{const {pathname}=new URL(route.request().url());await route.fulfill({contentType:pathname.endsWith('.json')?'application/json':'text/javascript',body:await readFile(new URL(pathname.slice(1),ROOT))});});
  await page.route('**/pyplot/ml-check.html',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>check</title>'}));
  await page.goto(origin+'/pyplot/ml-check.html');
  const before=await page.evaluate(async folder=>{
   const load=path=>import(path),[{WorkspaceSession},{DatasetWorkerClient},{createExperimentStore},sheets,runs]=await Promise.all([load('/pyplot/core/session.mjs'),load('/pyplot/core/worker-client.mjs'),load('/pyplot/core/ml/persistence/experiment-store.mjs'),load(folder+'foundation/worksheet.mjs'),load(folder+'foundation/results.mjs')]);
   const fixture=await(await fetch(folder+'runtime/ridge-probe.json')).json(),session=new WorkspaceSession({verify:async()=>({data:'administrator'}),workerFactory:options=>new DatasetWorkerClient({...options,workerFactory:()=>new Worker('/pyplot/core/ml/integration/worksheet-entry.mjs',{type:'module'})})});
   await session.update({id:'synthetic-ml-results'});const ask=(...args)=>session.request(...args),sheet=await sheets.enterWorksheet(ask,sheets.buildWorksheet(fixture).input),config=sheets.configFor(fixture,sheet),rules=sheets.rulesFor(sheet.id),{confirm}=await ask('mlData',{action:'check',config,rules}),prepared={config,...await ask('mlData',{action:'prepare',config,rules,confirm})};
   const run=runs.madeRun(prepared),scorer=runs.fakeSession();let project=null;await ask('workspacePersistence',{action:'localEnable',consent:true});
   const store=createExperimentStore({session:{holdsML:()=>true,finalTestML:input=>scorer.finalTestML({...input,testRows:runs.testPredictions(prepared)})},save:async()=>{
    const answer=await ask('workspacePersistence',{action:'localSave',...(project?{id:project.id}:{}),name:'ML check',expectedRevision:project?.revision??null,requestId:crypto.randomUUID(),configuration:{results:store.addTo({schemaVersion:1,documents:[],open:['ml-1'],active:'ml-1',layout:{...runs.LAYOUT}})}});
    project={id:answer.workspace.id,revision:answer.revision.id};}});
   store.add({id:'ml-1',title:'Strength model',graph:runs.GRAPH,experiment:run.experiment});await store.finalTest('ml-1',{context:run.context,confirmed:'unused',runId:'check-final',limits:{seconds:60,resultBytes:1e6}});
   session.dispose();return JSON.stringify([store.documents[0].experiment,store.ledger]);
  },FIXTURES);
  // The same page as in production, with the two additions that a later package will make: the worksheet worker and the result view.
  await page.addInitScript(()=>{const Own=window.Worker;window.Worker=function(url,options){return new Own(String(url).includes('/core/dataset.worker.mjs')?new URL('/pyplot/core/ml/integration/worksheet-entry.mjs',location.href):url,options);};});
  await page.route(origin+'/pyplot/',async route=>{const answer=await route.fetch(),start=`<script type="module" src="${FIXTURES}foundation/page-entry.mjs"></script><script type="module" src="/pyplot/access.js">`,html=await answer.text();assert.ok(html.includes('<script type="module" src="/pyplot/access.js">'));await route.fulfill({response:answer,body:html.replace('<script type="module" src="/pyplot/access.js">',start)});});
  const ui=page.locator('#pyplot-member'),toolbar=ui.locator('.pp-shell-toolbar'),result=ui.locator('#pp-result-document');
  const reopen=async()=>{
   await page.goto(origin+'/pyplot/');await ready(page);await toolbar.getByRole('button',{name:'Open',exact:true}).click();
   await ui.locator('#wp-consent-check').check();await ui.locator('#wp-enable').click();await ui.getByText('Actions for ML check',{exact:true}).click();
   await ui.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
   await page.waitForFunction(()=>/Project restored[.]|Project operation failed[.]/.test(document.getElementById('wp-status').textContent));assert.match(await ui.locator('#wp-status').textContent(),/Project restored[.]/,await ui.locator('#wp-error').textContent());
   const close=ui.getByRole('button',{name:'Close all windows',exact:true});if(await close.isVisible())await close.press('Enter');await result.locator('[data-evaluation]').waitFor();
  };
  const cards=()=>result.locator('[data-chart]').evaluateAll(items=>items.map(item=>item.dataset.chart)),drawn=()=>page.waitForFunction(()=>[...document.querySelectorAll('[data-chart]')].every(item=>item.querySelector('.main-svg')));
  const colour=id=>result.locator(`[data-chart="${id}"] [role=img]`).evaluate(plot=>plot._fullLayout.plot_bgcolor),state=()=>page.evaluate(()=>{const {documents:[document],ledger}=window.mlCheck.store;return JSON.stringify([document.experiment,ledger]);});
  await reopen();await drawn();assert.equal(await state(),before);
  assert.match(await result.textContent(),/Final test done once/);assert.deepEqual(await cards(),['probe-agreement','probe-final-agreement','probe-residuals']);
  await result.getByText('Charts',{exact:true}).click();await result.getByRole('checkbox',{name:'Scores of each fold',exact:true}).check();await result.getByRole('checkbox',{name:'Actual and predicted (folds)',exact:true}).uncheck();
  // By keyboard: the bars go first, and the focus stays on the chart that moved.
  const up=result.getByRole('button',{name:'Move up Scores of each fold',exact:true});await up.focus();await page.keyboard.press('Enter');await page.keyboard.press('Enter');
  assert.deepEqual(await cards(),['probe-fold-scores','probe-final-agreement','probe-residuals']);assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('aria-label')),'Move down Scores of each fold');
  await result.getByRole('button',{name:'Graph Options',exact:true}).click();await result.getByLabel('Theme',{exact:true}).selectOption('projector-dark');await result.getByRole('button',{name:'Apply graph options',exact:true}).click();
  await drawn();assert.equal(await colour('probe-residuals'),'#212121');
  await toolbar.getByRole('button',{name:'Save',exact:true}).click();await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
  await reopen();await drawn();assert.deepEqual(await cards(),['probe-fold-scores','probe-final-agreement','probe-residuals']);assert.equal(await colour('probe-fold-scores'),'#212121');assert.equal(await state(),before);
  // Phone width: nothing sticks out sideways, and the charts are redrawn to fit.
  await page.setViewportSize({width:390,height:844});await page.waitForTimeout(400);
  const wide=await result.evaluate(panel=>[...panel.querySelectorAll('[data-chart]')].filter(item=>item.getBoundingClientRect().width>panel.getBoundingClientRect().width+1).length);assert.equal(wide,0);
  // Showing a result needs no model: neither the ML worker nor its files were asked for.
  assert.deepEqual(asked.filter(path=>/core\/ml\/runtime\/.*worker|pyodide|\/vendor\/ml/.test(path)),[]);assert.deepEqual(errors,[]);
 }finally{await context.close();}
}
export async function checkMLStudio(browser,origin,name){
 await checkSwitchedOff(browser,origin);await checkResultsArea(browser,origin);
 for(const {file,check} of await sliceChecks()){
  try{await check(browser,origin,name);}catch(error){error.message=file+': '+error.message;throw error;}
 }
}
