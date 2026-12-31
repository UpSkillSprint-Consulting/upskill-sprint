import assert from 'node:assert/strict';
import {checkMLStudio} from './pyplot-fixtures/ml-manifest.mjs';
import {checkDoeMixture} from './pyplot-fixtures/doe-mixture-browser.mjs';
import {checkDoeOptimal} from './pyplot-fixtures/doe-optimal-browser.mjs';
import {checkDoeOptimizer} from './pyplot-fixtures/doe-optimizer-browser.mjs';
import {checkDoeTaguchi} from './pyplot-fixtures/doe-taguchi-browser.mjs';
import {checkDoeSurface} from './pyplot-fixtures/doe-surface-browser.mjs';
import {checkDoeSplitPlot} from './pyplot-fixtures/doe-split-plot-browser.mjs';
import {checkDoeFactorial,checkDoeResponse,checkDoeScreeningCentersAndSeed} from './pyplot-fixtures/doe-factorial-browser.mjs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { chromium, firefox, webkit } from 'playwright';
import {deserializeWorkspace} from '../pyplot/core/workspace-portable.mjs';
import {checkDenseScatter} from './pyplot-fixtures/dense-scatter-browser.mjs';
import {checkRendererCapabilities} from './pyplot-fixtures/renderer-capabilities-browser.mjs';
import {checkBoxViolin} from './pyplot-fixtures/boxviolin-browser.mjs';
import {checkBoxHistogram} from './pyplot-fixtures/box-histogram-browser.mjs';
import {checkScatter3d} from './pyplot-fixtures/scatter-3d-browser.mjs';
import {checkTwoWayAnova} from './pyplot-fixtures/two-way-anova-browser.mjs';
import {checkOneWayAnova} from './pyplot-fixtures/one-way-anova-browser.mjs';
import {checkOneSampleT} from './pyplot-fixtures/one-sample-t-browser.mjs';
import {checkPairedT} from './pyplot-fixtures/paired-t-browser.mjs';
import {checkTwoSampleT} from './pyplot-fixtures/two-sample-t-browser.mjs';
import {checkTornado} from './pyplot-fixtures/tornado-browser.mjs';
import {checkPareto} from './pyplot-fixtures/pareto-browser.mjs';
import {checkRaincloud} from './pyplot-fixtures/raincloud-browser.mjs';
import {checkScatterFusion} from './pyplot-fixtures/scatter-fusion-browser.mjs';
import {checkScatterMatrix} from './pyplot-fixtures/scatter-matrix-browser.mjs';
import {checkCorrelationBubbleMatrix,checkCorrelationHeatmap} from './pyplot-fixtures/correlation-heatmap-browser.mjs';
import {checkGeneralizedScatterMatrix} from './pyplot-fixtures/generalized-scatter-matrix-browser.mjs';
import {checkTimeSeries} from './pyplot-fixtures/time-series-browser.mjs';
import {checkRunChart} from './pyplot-fixtures/run-chart-browser.mjs';
import {checkXbarR} from './pyplot-fixtures/xbar-r-browser.mjs';
import {checkCChart} from './pyplot-fixtures/c-chart-browser.mjs';
import {checkUChart} from './pyplot-fixtures/u-chart-browser.mjs';
import {checkNpChart} from './pyplot-fixtures/np-chart-browser.mjs';
import {checkPChart} from './pyplot-fixtures/p-chart-browser.mjs';
import {checkImr} from './pyplot-fixtures/imr-browser.mjs';
import {checkCapability} from './pyplot-fixtures/capability-browser.mjs';
import {checkDistributionPlots} from './pyplot-fixtures/distribution-plots-browser.mjs';
import {checkDensityPlot} from './pyplot-fixtures/density-browser.mjs';
import {checkViolinPlot} from './pyplot-fixtures/violin-browser.mjs';
import {checkBoxPlot} from './pyplot-fixtures/boxplot-browser.mjs';
import {checkReferenceHistogram} from './pyplot-fixtures/reference-histogram-browser.mjs';
import {checkBarChart,checkQuantileModel,checkQuantileRegression,checkScatterplot,checkSimpleRegression} from './pyplot-fixtures/scatterplot-browser.mjs';
import {checkDistributionShadowing} from './pyplot-fixtures/distribution-shadowing-browser.mjs';
import {checkCellEditing} from './pyplot-fixtures/cell-editing-browser.mjs';
import {checkCleanColumn} from './pyplot-fixtures/clean-column-browser.mjs';
import {benchmarkWorksheetScroll} from './pyplot-fixtures/worksheet-scroll-browser.mjs';

const repo = new URL('../', import.meta.url);
const types = { html: 'text/html', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', wasm: 'application/wasm' };
// The longest checks come first so that the two queues finish close together.
const featureChecks=[
  {flag:'PYPLOT_DOE_SCREENING_CENTERS_ONLY',message:'DOE screening centers, WebKit seed input and save/reopen',run:checkDoeScreeningCentersAndSeed},
  {flag:'PYPLOT_DOE_ONLY',message:'DOE factorial and screening design, power, foldover, analysis and save/reopen',run:checkDoeFactorial},
  {flag:'PYPLOT_DOE_RESPONSE_ONLY',message:'DOE binary response, variability, CSV and save/reopen',run:checkDoeResponse},
  {flag:'PYPLOT_QUANTILE_REGRESSION_ONLY',isolatedInWebKit:true,message:'quantile regression fitting, edit, export and restore',
    run:async(...args)=>{await checkQuantileRegression(...args);await checkQuantileModel(...args);}},
  {flag:'PYPLOT_SCATTER_ONLY',message:'scatterplot create, edit, save, restore, exports, authorization and accessibility',run:checkScatterplot},
  {flag:'PYPLOT_BAR_ONLY',message:'Bar Chart, Pareto Chart and Scatter & Bubble layouts, row lookup, exports and restore',
    run:async(browser,origin,name)=>{
      await checkBarChart(browser,origin);await checkPareto(browser,origin);
      await checkScatter3d(browser,origin,{fallback:name!=='Chromium'});
    }},
  {flag:'PYPLOT_REFERENCE_ONLY',message:'reference histogram provenance, save, restore, edit and compatibility',run:checkReferenceHistogram},
  {flag:'PYPLOT_CORRELATION_ONLY',message:'Correlation Heatmap and Bubble Matrix filters, customization, exports and workspace restore',
    run:async(...args)=>{await checkCorrelationHeatmap(...args);await checkCorrelationBubbleMatrix(...args);}},
  {flag:'PYPLOT_REGRESSION_ONLY',message:'simple linear regression diagnostics, grouped fits, intervals, exports and restore',run:checkSimpleRegression},
  {flag:'PYPLOT_SCATTER_MATRIX_ONLY',message:'Scatter Matrix layouts, group styling, intervals, export and restore',run:checkScatterMatrix},
  {flag:'PYPLOT_FUSION_ONLY',message:'Scatter & Bubble Fusion views, grouped sizes, marginals, exports and restore',run:checkScatterFusion},
  {flag:'PYPLOT_XBAR_S_ONLY',message:'Xbar–S Can Weight, both layouts, separate plots, drill-down and restore',
    run:(browser,origin)=>checkXbarR(browser,origin,{sChart:true})},
  {flag:'PYPLOT_CAPABILITY_ONLY',message:'Capability Analysis methods, reports, source rows and workspace restore',run:checkCapability},
  {flag:'PYPLOT_DISTRIBUTION_ONLY',message:'ECDF, Probability Plot, and combined distribution workflow',run:checkDistributionPlots},
  {flag:'PYPLOT_GPM_ONLY',message:'Generalized Scatterplot Matrix, mixed panels, regression, toolbar, resize and save/reopen',run:checkGeneralizedScatterMatrix},
  {flag:'PYPLOT_IMR_ONLY',message:'I-MR Chart, worksheet drill-down, formatting and workspace restore',run:checkImr},
  {flag:'PYPLOT_TIME_SERIES_ONLY',message:'Time Series Plot presets, grouped worksheet rows, sizing and save/reopen',run:checkTimeSeries},
  {flag:'PYPLOT_RAINCLOUD_ONLY',message:'Raincloud Plot reference presets, grouped fits and subject pairing',run:checkRaincloud},
  {flag:'PYPLOT_RUN_CHART_ONLY',message:'Run Chart Radon Time, randomness tests, layouts, stages, drill-down and restore',run:checkRunChart},
  {flag:'PYPLOT_MEDIAN_R_ONLY',message:'Median–R Camshaft, both layouts, separate plots, drill-down and restore',
    run:(browser,origin)=>checkXbarR(browser,origin,{medianChart:true})},
  {flag:'PYPLOT_XBAR_R_ONLY',message:'Xbar–R separate charts, independent zoom, drill-down and restore',run:(browser,origin)=>checkXbarR(browser,origin)},
  {flag:'PYPLOT_NP_CHART_ONLY',message:'NP Chart Defective Light Bulbs, diagnostic, worksheet drill-down, customization and save/reopen',run:checkNpChart},
  {flag:'PYPLOT_P_CHART_ONLY',message:'P Chart Unanswered Calls, diagnostic, worksheet drill-down, customization and save/reopen',run:checkPChart},
  {flag:'PYPLOT_U_CHART_ONLY',message:'U Chart Transcription Errors, worksheet drill-down, customization and save/reopen',run:checkUChart},
  {flag:'PYPLOT_BOX_ONLY',message:'Box Plot layouts, point placement, and subgroup means',run:checkBoxPlot},
  {flag:'PYPLOT_C_CHART_ONLY',message:'C Chart Wallpaper Defects, linked worksheet rows, both split modes and zoom restore',run:checkCChart},
  {flag:'PYPLOT_BOX_HISTOGRAM_ONLY',message:'Box Plot + Histogram shared axis, grouping, styling and restore',run:checkBoxHistogram},
  {flag:'PYPLOT_DENSITY_ONLY',message:'Density Plot layouts, smoothing, themes and workspace restore',run:checkDensityPlot},
  {flag:'PYPLOT_BOXVIOLIN_ONLY',message:'BoxViolin shared scale, independent settings, reflow and restore',run:checkBoxViolin},
  {flag:'PYPLOT_SHADOW_ONLY',message:'Distribution Shadowing: limits, targets, choice of shift, live editing, numbers and phone',run:checkDistributionShadowing},
  {flag:'PYPLOT_CELL_ONLY',message:'Edit in the cell: double-click, typing on, reasons, place kept and undo',run:checkCellEditing},
  {flag:'PYPLOT_CLEAN_ONLY',message:'Clean a column: list, preview, new column, limits, colours and one-step undo',run:checkCleanColumn},
  {flag:'PYPLOT_TORNADO_ONLY',message:'Tornado Chart sides, options, resizing, source rows, correlation, export and restore',run:checkTornado},
  {flag:'PYPLOT_TWO_SAMPLE_T_ONLY',message:'2-Sample t setup, report, options, resizing, export, editing and restore',run:checkTwoSampleT},
  {flag:'PYPLOT_PAIRED_T_ONLY',message:'Paired t raincloud, report, options, resizing, export, editing and restore',run:checkPairedT},
  {flag:'PYPLOT_TWO_WAY_ANOVA_ONLY',message:'Two-Way ANOVA with and without replication, separate charts, options, export, editing and restore',run:checkTwoWayAnova},
  {flag:'PYPLOT_ONE_WAY_ANOVA_ONLY',message:'One-Way ANOVA setup, comparisons, report, options, resizing, export, editing and restore',run:checkOneWayAnova},
  {flag:'PYPLOT_ONE_SAMPLE_T_ONLY',message:'1-Sample t setup, report, options, resizing, export, editing and restore',run:checkOneSampleT},
  {flag:'PYPLOT_VIOLIN_ONLY',message:'Violin Plot layouts, smoothing, customization and workspace restore',run:checkViolinPlot},
  {flag:'PYPLOT_DOE_SPLIT_ONLY',message:'DOE split-plot worksheet, separate error strata, and save/reopen',run:checkDoeSplitPlot},
  {flag:'PYPLOT_DOE_SURFACE_ONLY',message:'DOE response surface, axial-stage preview, and save/reopen',run:checkDoeSurface},
  {flag:'PYPLOT_DOE_MIXTURE_ONLY',message:'DOE mixture designs, ternary and trace views, and save/reopen',run:checkDoeMixture},
  {flag:'PYPLOT_DOE_TAGUCHI_ONLY',message:'DOE Taguchi design, dynamic fits, confirmation, and save/reopen',run:checkDoeTaguchi},
  {flag:'PYPLOT_DOE_OPTIMAL_ONLY',message:'DOE optimal design selection, exchange, audit, augmentation, and save/reopen',run:checkDoeOptimal},
  {flag:'PYPLOT_DOE_OPTIMIZER_ONLY',message:'DOE response optimization, sensitivity, confirmation, exports and save/reopen',run:checkDoeOptimizer},
  {flag:'PYPLOT_ML_ONLY',message:'ML Studio switched off, saved ML results with charts, order, themes and restore, and the checks of its slices',run:checkMLStudio},
  // The Bar Chart group already runs these two.
  {flag:'PYPLOT_PARETO_ONLY',onlyWhenNamed:true,message:'Pareto Chart setup, styling, row lookup and docked editing',run:checkPareto},
  {flag:'PYPLOT_SPATIAL_ONLY',onlyWhenNamed:true,message:'Scatter & Bubble linked views, row lookup, settings and CSV',
    run:(browser,origin,name)=>checkScatter3d(browser,origin,{fallback:name!=='Chromium'})},
];
const server = createServer(async (request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname;
  if (process.env.PP_DEBUG) console.log('GET',path);
  if ((!/^\/pyplot\/(?:[a-z0-9-]+\/)*[a-z0-9.-]*$/i.test(path) &&
       !/^\/vendor\/highs-1\.15\.4\/highs\.(?:mjs|wasm)$/.test(path) &&
       !['/style.css','/site-nav.css','/theme.js','/site-nav.js','/site-sections.js','/vendor/plotly-basic-3.3.1.min.js', '/vendor/plotly-gl2d-3.3.1.min.js','/vendor/plotly-gl3d-3.3.1.min.js'].includes(path)) || path.includes('..')) {
    response.writeHead(404).end();
    return;
  }
  try {
    const file = path === '/pyplot/' ? 'pyplot/index.html' : path.slice(1);
    let body = await readFile(new URL(file, repo), file.endsWith('.wasm') ? null : 'utf8');
    if (file.endsWith('.html')) body = body.replace(/<script(?! type="module")[^>]*><\/script>/g, '');
    if (file.endsWith('.css')) body = body.replace(/@import[^;]*;/g, '');
    response.writeHead(200, { 'Content-Type': types[file.split('.').at(-1)] }).end(body);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
try {
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browsers=[{engine:chromium,name:'Chromium'},{engine:webkit,name:'WebKit'}];
  if(process.env.PYPLOT_FULL_BROWSER_MATRIX==='1'){
    browsers.push({engine:chromium,channel:'chrome',name:'Chrome'},
      {engine:chromium,channel:'msedge',name:'Edge'},{engine:firefox,name:'Firefox'});
  }
  const filter=process.env.PYPLOT_BROWSER_FILTER?.split(',');
  const selectedBrowsers=filter?browsers.filter(({name})=>filter.includes(name)):browsers;
  assert.ok(selectedBrowsers.length,'Select an available browser from the test matrix.');
  for (const {engine,channel,name} of selectedBrowsers) {
    const browser = await engine.launch(channel?{channel}:{});
    try {
      if(process.env.PYPLOT_SHELL_ONLY!=='1'){
        const only=Object.keys(process.env).filter(key=>/^PYPLOT_.*_ONLY$/.test(key)&&process.env[key]==='1');
        assert.ok(only.every(flag=>flag==='PYPLOT_RENDERER_ONLY'||featureChecks.some(check=>check.flag===flag)),'Unknown check: '+only);
        const selected=featureChecks.filter(check=>only.length?only.includes(check.flag):!check.onlyWhenNamed);
        // WebKit's quantile resampling can exhaust runner resources alongside another active worksheet.
        const isolated=check=>name==='WebKit'&&check.isolatedInWebKit;
        const queue=selected.filter(check=>!isolated(check));
        async function runCheck(check){
          const started=Date.now();
          try{await check.run(browser,origin,name);}
          catch(error){queue.length=0;console.error(name,check.flag,'failed',error.message);throw error;}
          console.log(name,check.message,'passed ('+Math.round((Date.now()-started)/1000)+' s)');
        }
        for(const check of selected.filter(isolated))await runCheck(check);
        // The remaining checks use isolated pages and can share a browser.
        await Promise.all(Array.from({length:2},async()=>{
          for(let check=queue.shift();check;check=queue.shift())await runCheck(check);
        }));
        if(only.length&&!only.includes('PYPLOT_RENDERER_ONLY'))continue;
        // Renderer and shell checks measure speed, so they run alone.
        const renderer=await checkRendererCapabilities(browser,origin);
        console.log(name, 'renderer capability and lazy loading', JSON.stringify(renderer));
        if(only.length)continue;
      }
      const page = await browser.newPage({viewport:{width:1440,height:920}});
      const errors = [];
      page.on('pageerror', error => { errors.push(error.message); console.error(error.message); });
      page.on('requestfailed', request => console.error(request.failure()?.errorText, request.url()));
      await page.addInitScript(() => {
        let user = { id: 'synthetic-admin' };
        let deliver;
        window.switchAccount = (id = 'registered') => { user = { id }; deliver(user); };
        window.UpskillAuth = {
          getUser: () => user, isConfigured: () => true,
          onChange: listener => { deliver = listener; listener(user); },
          getClient: () => ({ from: () => { const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ data: window.accessRequest ?? null }) }; return query; },
            rpc: async name => name === 'request_tool_access' ? { data: window.accessRequest = { status: 'pending', revision: 1 } } : ({ data: name === 'can_access_tool' ? user.id === 'granted' :
            user.id === 'synthetic-admin' ? 'administrator' : 'registered' }) }),
        };
      });
      await page.goto(origin + '/pyplot/', {waitUntil:'commit'});
      const ui = page.locator('#pyplot-member');
      const menu = category => ui.locator('.pp-shell-menubar').locator('summary').filter({hasText:new RegExp('^'+category+'$')});
      const closeWindows = async () => {
        // Close the front-most window until none are open (each close button stays reachable).
        for(let open=page.locator('.pp-tool-window:not([hidden])');await open.count();)
          await open.nth(await open.evaluateAll(ws=>ws.reduce((top,w,i)=>+w.style.zIndex>+ws[top].style.zIndex?i:top,0)))
            .locator('.pp-tool-window-actions button[aria-label^="Close"]').click();
      };
      const route = async (category, name, target) => {
        await menu(category).click();
        await ui.getByRole('link',{name,exact:true}).click();
        await page.locator(target).waitFor();
      };
      await ui.waitFor({timeout:12000}).catch(async error => {
        if(process.env.PP_DEBUG) console.log(await page.evaluate(() => ({ready:document.readyState, access:document.querySelector('#pyplot-access-status')?.textContent, shell:!!document.querySelector('.pp-shell-chrome'), scripts:[...document.scripts].map(script=>script.src), auth:!!window.UpskillAuth})));
        throw error;
      });
      const importOptions=ui.locator('.pp-shell-toolbar summary').filter({hasText:/^Import options$/});
      await importOptions.press('End');
      const importMenu=importOptions.locator('..');
      await importMenu.getByRole('button',{name:'Import data',exact:false}).waitFor();
      await page.keyboard.press('Tab');
      assert.equal(await importMenu.evaluate(node=>node.open),false);
      await menu('Graph').hover();
      const families=ui.locator('.pp-shell-menubar .pp-chart-picker');
      await families.locator('.pp-chart-family > summary').filter({hasText:'Distribution Analysis'}).hover();
      await families.getByRole('button',{name:'Histogram',exact:true}).waitFor();
      const flyoutBounds=await families.locator('.pp-chart-family[open] .pp-chart-family-items').evaluate(node=>{
        const rect=node.getBoundingClientRect();
        return rect.left>=0&&rect.top>=0&&rect.right<=innerWidth&&rect.bottom<=innerHeight;
      });
      assert.equal(flyoutBounds,true);
      await page.keyboard.press('Tab');
      await families.locator('.pp-chart-family[open] > summary').press('Escape');
      assert.equal(await families.locator('.pp-chart-family[open]').count(),0);
      await menu('Graph').press('Escape');
      // The main commands keep visible labels, each command appears once, and More waits until it is needed.
      const toolbarLabels=()=>ui.locator('.pp-shell-toolbar').evaluate(bar=>[...bar.querySelectorAll('.pp-toolbar-label')]
        .filter(label=>label.getClientRects().length).map(label=>label.textContent));
      const size=page.viewportSize();
      await page.setViewportSize({width:1440,height:size.height});
      await page.waitForFunction(()=>!document.querySelector('.pp-shell-toolbar').matches('.pp-toolbar-compact'));
      assert.deepEqual(await toolbarLabels(),['New','Open','Save','Undo','Redo','Import','Graph','Stat','DOE','Capability']);
      const compactToolbar=ui.locator('.pp-shell-toolbar.pp-toolbar-compact:not(.pp-toolbar-icons)');
      for(let width=1080;width>=760;width-=20){
        await page.setViewportSize({width,height:size.height});
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        if(await compactToolbar.count())break;
      }
      await compactToolbar.waitFor();
      assert.deepEqual(await toolbarLabels(),['Import','Graph','Stat','DOE','Capability']);
      assert.equal(await ui.locator('.pp-toolbar-more').isVisible(),false);
      await page.setViewportSize({width:800,height:size.height});
      await ui.locator('.pp-shell-toolbar').getByLabel('DOE',{exact:true}).waitFor();
      await page.setViewportSize(size);
      const flatGraph=ui.locator('.pp-shell-toolbar .pp-flat-chart-menu');
      const graphTrigger=flatGraph.locator(':scope > summary');
      await graphTrigger.press('Enter');
      await flatGraph.getByLabel('Find a chart').fill('density');
      assert.deepEqual(await flatGraph.locator('.pp-shell-menu-items > button:visible').allTextContents(),['Density Plot']);
      await flatGraph.getByRole('button',{name:'Density Plot',exact:true}).click();
      await ui.locator('#pp-density').waitFor();
      await closeWindows();
      // Find a tool: the shortcut, a common word, the arrow keys and Enter. The box keeps the title bar on one line.
      await page.keyboard.press('ControlOrMeta+k');
      const finder=ui.getByRole('combobox',{name:'Find a tool'});
      assert.equal(await finder.evaluate(node=>node===document.activeElement),true);
      await page.keyboard.type('t test');
      await ui.getByRole('listbox',{name:'Tools'}).getByRole('option').nth(2).waitFor();
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
      await ui.getByRole('dialog',{name:'2-Sample t',exact:true}).waitFor();
      await closeWindows();
      assert.equal(await finder.inputValue(),'');
      assert.equal(await ui.locator('.pp-shell-titlebar').evaluate(node=>node.clientHeight<=48),true);
      await graphTrigger.press('Enter');
      await flatGraph.locator('summary').filter({hasText:/^Manage favorites$/}).click();
      await flatGraph.getByRole('checkbox',{name:'Histogram',exact:true}).check();
      await flatGraph.getByLabel('Show charts').selectOption('favorites');
      assert.deepEqual(await flatGraph.locator('.pp-shell-menu-items > button:visible').allTextContents(),['Histogram']);
      await flatGraph.getByRole('button',{name:'Histogram',exact:true}).click();
      await ui.locator('#pp-statistical-profile').waitFor();
      await closeWindows();
      await graphTrigger.press('Enter');
      await flatGraph.getByLabel('Show charts').selectOption('recent');
      assert.deepEqual(await flatGraph.locator('.pp-shell-menu-items > button:visible').allTextContents(),['Histogram','Density Plot']);
      await graphTrigger.press('Escape');
      const layout=ui.locator('.pp-shell-titlebar summary').filter({hasText:/^Layout$/});
      for(const [label,expected] of [['Chart only',[true,false,false]],['Worksheet only',[false,true,false]],
        ['Split view',[true,true,false]],['Standard',[true,true,true]]]){
        await layout.press('Home');
        const choice=layout.locator('..').getByRole('button',{name:label,exact:true});
        await choice.waitFor();
        await choice.press('Enter');
        assert.deepEqual(await Promise.all(['#pp-results-pane','#pp-worksheet-pane','#pp-project-navigator']
          .map(id=>ui.locator(id).isVisible())),expected);
      }
      if(process.env.PP_SHELL_SCREENSHOTS && name === 'Chromium') {
        for(const [width,height] of [[1120,640],[1600,900]]) {
          await page.setViewportSize({width,height});
          await page.screenshot({path:process.env.PP_SHELL_SCREENSHOTS+'/empty-'+width+'.png'});
        }
      }
      const divider = ui.getByRole('separator',{name:'Project navigator width'});
      await divider.focus();
      await divider.press('ArrowRight');
      assert.equal(await divider.getAttribute('aria-valuenow'),'19');
      await divider.press('ArrowLeft');
      const navigator = ui.getByRole('complementary',{name:'Project navigator'});
      await ui.getByRole('button',{name:'Project navigator',exact:true}).click();
      await navigator.waitFor({state:'hidden'});
      await ui.getByRole('button',{name:'Project navigator',exact:true}).click();
      await navigator.waitFor();
      const worksheets = ui.locator('.pp-shell-worksheet .pp-shell-tabs');
      const save = ui.locator('.pp-shell-toolbar').getByRole('button',{name:'Save',exact:true});
      assert.equal(await save.isEnabled(),true);
      await ui.locator('.pp-shell-toolbar').getByRole('button',{name:'Import',exact:true}).click();
      await page.locator('#pyplot-import-wizard').waitFor();
      await route('Data','Datasets','#pp-dataset-manager');
      const closeAll = ui.getByRole('button',{name:'Close all windows',exact:true});
      const openToolWindows = ui.locator('.pp-tool-window:not([hidden])');
      assert.equal(await openToolWindows.count(),2);
      await closeAll.press('Enter');
      await closeAll.waitFor({state:'hidden'});
      assert.equal(await openToolWindows.count(),0);
      const worksheetToggle = ui.getByRole('button',{name:'Worksheet',exact:true});
      assert.equal(await worksheetToggle.evaluate(button=>document.activeElement===button),true);
      await route('Data','Datasets','#pp-dataset-manager');
      await page.locator('#dm-sample').click();
      await worksheets.getByRole('tab').waitFor();
      const firstId = await worksheets.getByRole('tab').getAttribute('id');
      await page.locator('#dm-sample').click();
      const temporaryWorksheet = worksheets.getByRole('tab').nth(1);
      await temporaryWorksheet.waitFor();
      const temporaryId = await temporaryWorksheet.getAttribute('id');
      const rows = page.locator('#pe-body [data-pe-row]');
      await rows.first().waitFor();
      await closeWindows();
      // A new worksheet opens on its data; the tools stay collapsed until requested.
      assert.equal(await page.locator('#pp-worksheet-view-controls').isVisible(),false);
      assert.equal(await page.locator('#pp-worksheet-tools').isVisible(),false);
      assert.equal(await page.locator('.pp-sheet-column-pager').isVisible(),false,'one page of columns needs no paging');
      await page.locator('#pe-body [data-pe-position="0"][data-pe-column="1"]').dblclick();
      await page.locator('.pp-cell-box:focus').waitFor();
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('#pe-edit').isVisible(),false,'an ordinary value needs no form below the grid');
      const keepWorksheet=page.locator('[id="'+firstId+'"]');
      await keepWorksheet.click();
      await page.waitForFunction(id=>document.getElementById(id)?.getAttribute('aria-selected')==='true',firstId);
      const deleteWorksheet=page.locator('[id="'+temporaryId+'"] + .pp-worksheet-tab-delete');
      const deletion=ui.getByRole('dialog',{name:'Delete worksheet',exact:true});
      const confirmDeletion=deletion.getByRole('button',{name:'Delete worksheet and versions',exact:true});
      await deleteWorksheet.press('Enter');
      await confirmDeletion.waitFor();
      assert.equal(await keepWorksheet.getAttribute('aria-selected'),'true');
      await deletion.getByRole('button',{name:'Cancel',exact:true}).click();
      await deletion.waitFor({state:'hidden'});
      assert.equal(await deleteWorksheet.evaluate(button=>button===document.activeElement),true);
      assert.equal(await worksheets.getByRole('tab').count(),2);
      await deleteWorksheet.click();
      await confirmDeletion.click();
      await temporaryWorksheet.waitFor({state:'detached'});
      assert.equal(await keepWorksheet.getAttribute('aria-selected'),'true');
      await rows.first().press('Shift+F10');
      const rowActions=ui.getByRole('group',{name:'Row actions'});
      await rowActions.getByRole('button',{name:'Edit rows or columns'}).waitFor();
      await page.keyboard.press('Escape');
      await rowActions.waitFor({state:'hidden'});
      const columnHeading=ui.locator('#pe-head [data-pe-column-id]').first();
      await columnHeading.press('Shift+F10');
      const columnActions=ui.getByRole('group',{name:'Column actions'});
      await columnActions.getByRole('button',{name:'Rename column'}).click();
      await page.waitForFunction(()=>document.activeElement.id==='pe-column-name');
      await ui.getByLabel('Search all columns').fill('probe with no matching rows');
      await ui.getByRole('button',{name:'Apply view',exact:true}).click();
      await page.waitForFunction(()=>document.getElementById('pp-applied-sheet-view').textContent==='Search active');
      await ui.getByRole('button',{name:'Clear filters and sort',exact:true}).click();
      await page.waitForFunction(()=>!document.getElementById('pp-applied-sheet-view').textContent);
      await rows.first().waitFor();
      await ui.getByRole('button',{name:'Add worksheet',exact:true}).click();
      await ui.locator('#pyplot-import-wizard').waitFor();
      await closeWindows();
      const firstTab=worksheets.getByRole('tab').first(),nameWas=await firstTab.textContent();
      if(engine===chromium)await worksheets.getByRole('tab').click({button:'right'});
      else await ui.getByText('Worksheet tab actions',{exact:true}).click();
      const tabMenu=ui.getByRole('menu',{name:'Worksheet tab'});
      assert.equal(await ui.getByLabel('Tab color',{exact:true}).count(),0);
      await tabMenu.getByRole('menuitem',{name:'Change sheet name'}).click();
      const newName=ui.locator('.pp-sheet-tab-name');
      await newName.fill('Not kept');await newName.press('Escape');
      assert.equal(await firstTab.textContent(),nameWas);
      await firstTab.dblclick();
      await newName.fill('Line 3 trial');await newName.press('Enter');
      await page.waitForFunction(()=>document.querySelector('.pp-worksheet-tab-item [role=tab]').textContent==='Line 3 trial');
      await firstTab.press('F2');
      await newName.fill(nameWas);await newName.press('Enter');
      await page.waitForFunction(name=>document.querySelector('.pp-worksheet-tab-item [role=tab]').textContent===name,nameWas);
      await closeWindows();
      await route('Data','Datasets','#pp-dataset-manager');
      const worksheetToolsToggle = ui.getByRole('button', {name: /^(Hide|Show) worksheet tools$/});
      const worksheetTools = page.locator('#pp-worksheet-tools');
      await worksheetToolsToggle.press('Enter');
      await worksheetTools.waitFor({state:'hidden'});
      assert.equal(await worksheetToolsToggle.getAttribute('aria-expanded'), 'false');
      assert.equal(await worksheetToolsToggle.evaluate(button => document.activeElement === button), true);
      assert.equal(await page.locator('#pe-scroll').isVisible(), true);
      await worksheetToolsToggle.press('Space');
      await worksheetTools.waitFor();
      assert.equal(await worksheetToolsToggle.getAttribute('aria-expanded'), 'true');
      if(process.env.PP_SHELL_SCREENSHOTS && name === 'Chromium') {
        await ui.getByRole('button',{name:'Close all windows',exact:true}).click();
        for(const [width,height] of [[1120,640],[1600,900]]) {
          await page.setViewportSize({width,height});
          await page.screenshot({path:process.env.PP_SHELL_SCREENSHOTS+'/worksheet-'+width+'.png'});
        }
      }
      await rows.first().focus();
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('Shift+ArrowRight');
      await page.keyboard.press('Shift+ArrowDown');
      assert.equal(await page.locator('#pe-body [aria-selected=true]').count(),4);
      await page.keyboard.press('Enter');
      const value = page.locator('.pp-cell-box:focus');
      await value.fill('999');
      await value.press('Enter');
      await page.waitForFunction(() => document.querySelector('#pe-pin').textContent.includes('v4'));
      assert.equal(await worksheets.getByRole('tab').getAttribute('id'),firstId);
      // The dataset manager still floats over the worksheet.
      await closeWindows();
      await page.locator('#pe-column').selectOption({label:'Diameter (mm)'});
      await page.locator('#pe-column-name').fill('Renamed measurement');
      await page.getByRole('button',{name:'Rename column',exact:true}).click();
      await page.waitForFunction(() => document.querySelector('#pe-pin').textContent.includes('v5'));
      await page.locator('#pe-head').getByText('Renamed measurement').waitFor();
      await page.locator('#pe-body [data-pe-position="0"][data-pe-column="1"]').click();
      await page.locator('#pe-paste summary').click();
      await page.locator('#pe-paste textarea').fill('12\n13');
      await page.locator('#pe-paste').getByRole('button',{name:'Apply paste'}).click();
      await page.waitForFunction(()=>document.querySelector('#pe-pin').textContent.includes('v6'));
      await menu('Edit').click();
      await ui.locator('.pp-shell-menu-items').getByRole('button',{name:'Undo',exact:true}).click();
      await page.waitForFunction(()=>document.querySelector('#pe-pin').textContent.includes('v7'));
      await menu('Edit').click();
      await ui.locator('.pp-shell-menu-items').getByRole('button',{name:'Redo',exact:true}).click();
      await page.waitForFunction(()=>document.querySelector('#pe-pin').textContent.includes('v8'));
      // Headings, row numbers and cells highlight like a spreadsheet, and each action can be switched off.
      const headings=page.locator('#pe-head [data-pe-column-id]'),sheetCell=(row,column)=>page.locator('#pe-body [data-pe-position="'+row+'"][data-pe-column="'+column+'"]');
      const nameOf=index=>headings.nth(index).locator('.pp-sheet-name');
      const lit=()=>page.evaluate(()=>['td[aria-selected=true]','td.pp-sheet-focus','th.pp-sheet-current'].map(query=>document.querySelectorAll('#pe-table '+query).length));
      await sheetCell(1,1).click();
      const sheetRows=await rows.count(),sheetColumns=await headings.count();
      assert.deepEqual(await lit(),[1,sheetRows+sheetColumns-1,2]);
      await headings.nth(1).getByText(/^C2$/).click();
      assert.deepEqual(await lit(),[sheetRows,0,1]);
      assert.equal(await page.locator('#pe-edit').isVisible(),false);
      await rows.nth(1).click();
      assert.deepEqual(await lit(),[sheetColumns,0,1]);
      const heading=await nameOf(0).textContent();
      await nameOf(0).dblclick();
      await page.keyboard.type('Not kept');
      await page.keyboard.press('Escape');
      assert.equal(await nameOf(0).textContent(),heading);
      await headings.first().press('F2');
      await page.keyboard.type('Crew');
      await page.keyboard.press('Enter');
      await page.waitForFunction(()=>document.querySelector('#pe-pin').textContent.includes('v9')&&document.activeElement.querySelector('.pp-sheet-name')?.textContent==='Crew');
      await nameOf(0).dblclick();
      await page.keyboard.type(heading);
      await page.keyboard.press('Enter');
      await page.waitForFunction(()=>document.querySelector('#pe-pin').textContent.includes('v10')&&document.activeElement.matches('#pe-head th'));
      // The data type sits between C1 and the name. Changing it keeps the values and can be taken back.
      const typeOf=index=>headings.nth(index).getByRole('combobox');
      const typeWas=await typeOf(1).inputValue(),cellWas=await sheetCell(0,1).textContent();
      await typeOf(1).selectOption(typeWas==='text'?'number':'text');
      // Takes the message in the same step that finds it, so nothing can replace it in between.
      const typeMessage=await page.waitForFunction(()=>document.querySelector('#pe-pin').textContent.includes('v11')&&document.activeElement.matches('#pe-head select')&&
        document.querySelector('#pe-status').textContent.match(/^.* is now .*$/)?.[0]);
      assert.match(await typeMessage.jsonValue(),/^C2 \(.+\) is now (Text|Numeric)\./);
      assert.equal(await sheetCell(0,1).textContent(),cellWas);
      await page.keyboard.press('ArrowRight');
      await page.waitForFunction(()=>document.activeElement===document.querySelectorAll('#pe-head [data-pe-column-id] select')[2],null,{timeout:5000})
        .catch(async()=>assert.fail('Right arrow should reach the next data type. Focus is on '+
          await page.evaluate(()=>document.activeElement.getAttribute('aria-label')||document.activeElement.id||document.activeElement.tagName)));
      await typeOf(1).selectOption(typeWas);
      await page.waitForFunction(()=>document.querySelector('#pe-pin').textContent.includes('v12'));
      // A sorted or filtered column shows it in its heading, and only there.
      const marks=()=>headings.evaluateAll(items=>items.map(item=>[...item.querySelectorAll('[data-mark]')].map(mark=>mark.dataset.mark).join('+')));
      const applyView=async(filter,sort,expected)=>{
        await page.locator('#pe-filter').selectOption(filter);
        await page.locator('#pe-sort').selectOption(sort);
        await page.locator('#pe-query [type=submit]').click();
        await page.waitForFunction(expected=>[...document.querySelectorAll('#pe-head [data-pe-column-id]')].map(item=>[...item.querySelectorAll('[data-mark]')].map(mark=>mark.dataset.mark).join('+')).join()===expected,expected);
      };
      await page.locator('#pe-column').selectOption({index:1});
      await applyView('valid','desc',',desc+filter,');
      assert.equal(await headings.nth(1).getAttribute('aria-sort'),'descending');
      await applyView('','asc',',asc,');
      await applyView('valid','',',filter,');
      await page.locator('#pp-clear-worksheet-view').click();
      await page.waitForFunction(()=>document.querySelector('#pe-head th')&&!document.querySelector('#pe-head [data-mark]'));
      assert.deepEqual(await marks(),['','','']);
      const sheetSettings=page.locator('.pp-sheet-settings');
      await sheetSettings.locator('summary').click();
      const sheetNav=sheetSettings.getByRole('navigation',{name:'Analysis settings'});
      await sheetNav.getByRole('button',{name:'Column headings',exact:true}).press('Enter');
      assert.equal(await sheetSettings.getByRole('checkbox').count(),2);
      const sheetSearch=sheetSettings.getByRole('searchbox',{name:'Find a setting'});
      await sheetSearch.fill('Selection and highlighting');
      assert.equal(await sheetNav.locator('button').count(),3);
      await sheetNav.locator('button').first().press('Enter');
      assert.equal(await sheetSettings.getByRole('checkbox').count(),3);
      await sheetNav.getByRole('button',{name:'All settings',exact:true}).press('Enter');
      const sheetDivider=sheetSettings.getByRole('separator',{name:'Settings sidebar width'});
      await sheetDivider.press('End');
      assert.equal(await sheetDivider.getAttribute('aria-valuenow'),await sheetDivider.getAttribute('aria-valuemax'));
      await sheetDivider.press('Home');
      const sheetSwitches=await sheetSettings.getByRole('checkbox').all();
      assert.equal(sheetSwitches.length,5);
      for(const item of sheetSwitches){assert.equal(await item.isChecked(),true);await item.uncheck();}
      await page.keyboard.press('Escape');
      await sheetCell(0,1).click();
      assert.deepEqual(await lit(),[1,0,0]);
      await nameOf(0).dblclick();
      assert.equal(await page.locator('.pp-sheet-rename').count(),0);
      assert.deepEqual(await lit(),[1,0,0]);
      await menu('View').click();
      await ui.locator('.pp-shell-menu-items').getByRole('button',{name:'Worksheet settings',exact:true}).click();
      for(const item of sheetSwitches)await item.check();
      assert.ok((await lit())[1]>0,'turning the setting on lights up the selected cell at once');
      await page.keyboard.press('Escape');
      await worksheetToolsToggle.press('Enter');
      await worksheetTools.waitFor({state:'hidden'});
      await route('View','Worksheet','#pp-explorer');
      const explorerNav=page.locator('#pp-worksheet-view-controls').getByRole('navigation',{name:'Analysis settings'});
      await explorerNav.getByRole('button',{name:'Filter and sort',exact:true}).press('Enter');
      assert.ok(await page.locator('#pe-search').isVisible());
      assert.ok(await page.locator('#pe-scroll').isVisible());
      await route('Data','Data validation','#pv-panel');
      assert.equal(await worksheetToolsToggle.getAttribute('aria-expanded'), 'true');
      const validationNav=page.locator('#pp-worksheet-advanced').getByRole('navigation',{name:'Analysis settings'});
      await validationNav.getByRole('button',{name:'Inspect observations',exact:true}).press('Enter');
      assert.equal(await page.locator('#pv-filter').isVisible(),false);
      assert.equal(await page.locator('#pv-state').isVisible(),true);
      await validationNav.getByRole('button',{name:'All settings',exact:true}).press('Enter');
      const worksheetControls=page.locator('#pp-worksheet-view-controls');
      const worksheetDivider=worksheetControls.getByRole('separator',{name:'Settings sidebar width',exact:true});
      await worksheetDivider.press('End');
      assert.equal(await worksheetDivider.getAttribute('aria-valuenow'),await worksheetDivider.getAttribute('aria-valuemax'));
      const worksheetNavWidth=await explorerNav.evaluate(nav=>Math.round(nav.getBoundingClientRect().width));
      assert.equal(Number(await worksheetDivider.getAttribute('aria-valuenow')),worksheetNavWidth);
      await worksheetDivider.press('Home');
      await worksheetDivider.press('ArrowRight');
      assert.ok(Number(await worksheetDivider.getAttribute('aria-valuenow'))>120);
      assert.ok(await page.locator('#pe-search').isVisible());
      await page.locator('#pv-validate').click();
      await page.getByText('Exact validation ready.',{exact:true}).waitFor();
      await route('Tools','Theme gallery','#pp-theme-gallery');
      // Every preset shows without a scroll bar of its own, and the chart fills its frame.
      await page.locator('.pp-theme-plot .main-svg').first().waitFor();
      await page.waitForFunction(()=>{
        const frame=document.querySelector('.pp-theme-plot'),chart=frame.querySelector('.main-svg').getBoundingClientRect(),presets=document.getElementById('pp-theme-presets');
        return presets.scrollHeight<=presets.clientHeight+1&&Math.abs(chart.width-frame.clientWidth)<=2&&Math.abs(chart.height-frame.clientHeight)<=2;
      });
      const favorite=page.getByRole('button',{name:'Favorite this preset',exact:true});
      await favorite.click();
      await page.waitForFunction(()=>document.getElementById('pp-theme-favorite').getAttribute('aria-pressed')==='true');
      await page.getByLabel('Show favorites only').check();
      assert.equal(await page.locator('#pp-theme-presets label:visible').count(),1);
      await page.getByLabel('Show favorites only').uncheck();
      await page.locator('#pp-theme-import').setInputFiles({
        name:'fixture-theme.json',mimeType:'application/json',
        buffer:Buffer.from(JSON.stringify({format:'pyplot-theme',schemaVersion:1,name:'Qualification theme',
          presetId:'qat-professional',overrides:{plotColor:'#f0f1f2'}})),
      });
      await page.getByText('Imported formatting applied. Use Save as custom theme to keep it.',{exact:true}).waitFor();
      assert.equal(await page.locator('#pp-theme-overrides input[name=plotColor]').inputValue(),'#f0f1f2');
      const [themeDownload]=await Promise.all([
        page.waitForEvent('download'), page.getByRole('button',{name:'Export formatting',exact:true}).click(),
      ]);
      const exported=JSON.parse(await readFile(await themeDownload.path(),'utf8'));
      assert.deepEqual(Object.keys(exported),['format','schemaVersion','name','presetId','overrides']);
      assert.deepEqual(exported.overrides,{plotColor:'#f0f1f2'});
      const print=page.getByRole('button',{name:'Print sample chart',exact:true});
      await page.evaluate(()=>{window.print=()=>{window.themePrintInvoked=true;};});
      await print.click();
      assert.equal(await page.evaluate(()=>window.themePrintInvoked),true);
      await page.emulateMedia({media:'print'});
      assert.equal(await page.locator('#pp-theme-print-data').isVisible(),true);
      assert.equal(await page.locator('#pp-explorer').isVisible(),false);
      if(engine===chromium){
        const pdf=await page.pdf();
        assert.equal(pdf.subarray(0,5).toString(),'%PDF-');
        assert.equal((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)??[]).length,1);
      }
      await page.emulateMedia({media:'screen'});
      await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
      await page.locator('#pp-custom-themes input[name=themeName]').fill('Qualification theme');
      await page.getByRole('button',{name:'Save as custom theme',exact:true}).click();
      await page.locator('#pp-custom-themes select[name=savedTheme] option').filter({hasText:'Qualification theme'}).waitFor({state:'attached'});
      // Tools float in their own windows: the gallery stays open until its window is closed.
      await page.locator('.pp-tool-window:has(#pp-theme-gallery) .pp-tool-window-actions button[aria-label^="Close"]').click();
      await page.locator('#pp-theme-preview-plot .pp-theme-plot').waitFor({state:'detached'});
      await route('Stat','Statistical profile','#pp-statistical-profile');
      await page.locator('#sp-overview').click();
      await page.locator('#sp-results').getByRole('table').first().waitFor();
      const results = page.locator('.pp-result-workspace');
      const reportList = page.locator('.pp-result-navigator');
      const overview = reportList.locator('[data-result]').filter({hasText:'Dataset overview'});
      await overview.waitFor();
      assert.equal(await overview.count(),1);
      await page.getByText('Analyses (1)',{exact:true}).waitFor();
      await page.getByText('No graphs yet',{exact:true}).waitFor();
      await page.locator('#sp-first').selectOption({label:'Renamed measurement · number'});
      await page.locator('#sp-run').click();
      await page.getByRole('button',{name:'Open result document'}).click();
      // Tool windows float over the plot area; close them to work with the output.
      await closeWindows();
      const chartTab = page.locator('.pp-result-tabs').getByRole('tab',{name:/Renamed measurement/});
      await chartTab.waitFor();
      await results.locator('.pp-result-plot .main-svg').first().waitFor();
      const canvas=results.getByRole('region',{name:'Chart canvas'});
      if(engine===chromium)await canvas.click({button:'right',position:{x:16,y:16}});
      else await canvas.press('Shift+F10');
      const context=results.locator('.pp-result-context-open');
      await context.waitFor();
      assert.equal(await context.evaluate(node=>{
        const {left,top,right,bottom}=node.lastElementChild.getBoundingClientRect();
        return left>=0&&top>=0&&right<=innerWidth&&bottom<=innerHeight;
      }),true);
      await context.getByRole('button',{name:'Duplicate result',exact:true}).click();
      const copy=page.locator('.pp-result-tabs').getByRole('tab',{name:/\(copy\)/});
      await copy.waitFor();
      await canvas.press('Shift+F10');
      page.once('dialog',dialog=>dialog.accept('UI audit chart copy'));
      await context.getByRole('button',{name:'Rename result',exact:true}).click();
      const renamed=page.locator('.pp-result-tabs').getByRole('tab',{name:'UI audit chart copy',exact:true});
      await renamed.waitFor();
      await canvas.press('Shift+F10');
      await context.getByRole('button',{name:'Remove saved result',exact:true}).click();
      await renamed.waitFor({state:'detached'});
      // The × beside a navigator entry removes the result, tab included. Undo brings both back.
      await context.waitFor({state:'detached'});
      await chartTab.click();
      await canvas.press('Shift+F10');
      await context.getByRole('button',{name:'Duplicate result',exact:true}).click();
      await copy.waitFor();
      const listedCopy=reportList.locator('.pp-result-item').filter({hasText:'(copy)'});
      await listedCopy.getByRole('button',{name:/^Remove /}).click();
      await copy.waitFor({state:'detached'});
      await page.getByRole('button',{name:/^Undo removing /}).click();
      await copy.waitFor();
      await results.locator('.pp-result-plot .main-svg').first().waitFor();
      await listedCopy.getByRole('button',{name:/^Remove /}).click();
      await page.getByRole('button',{name:'Dismiss message',exact:true}).click();
      await listedCopy.waitFor({state:'detached'});
      await copy.waitFor({state:'detached'});
      await chartTab.click();
      await canvas.press('Shift+F10');
      await context.getByRole('button',{name:'Reset chart size to Auto',exact:true}).waitFor();
      await page.keyboard.press('Escape');
      await context.waitFor({state:'detached'});
      assert.equal(await canvas.evaluate(node=>document.activeElement===node),true);
      if(engine===chromium&&await page.evaluate(()=>document.fullscreenEnabled)){
        await canvas.dblclick({position:{x:16,y:16}});
        await page.waitForFunction(()=>Boolean(document.fullscreenElement));
        await results.getByRole('button',{name:'Restore chart',exact:true}).waitFor();
        await results.locator(':fullscreen').getByText('Chart size',{exact:true}).waitFor();
        await canvas.press('Shift+F10');
        const maximizedActions=results.locator(':fullscreen .pp-chart-context-panel');
        await maximizedActions.getByRole('button',{name:'Reset chart size to Auto',exact:true}).waitFor();
        await maximizedActions.getByRole('button',{name:'Reset chart size to Auto',exact:true}).press('Escape');
        await maximizedActions.waitFor({state:'detached'});
        await results.getByRole('button',{name:'Restore chart',exact:true}).click();
        await page.waitForFunction(()=>!document.fullscreenElement);
      }
      await results.locator('.pp-result-actions').getByText('Chart size',{exact:true}).waitFor();
      await results.getByText('Chart size',{exact:true}).click();
      await results.getByLabel('Width (px)',{exact:true}).fill('600');
      await results.getByLabel('Height (px)',{exact:true}).fill('400');
      await results.getByRole('button',{name:'Apply size',exact:true}).click();
      assert.equal(await canvas.getAttribute('data-pp-sized'),'');
      await canvas.press('Shift+F10');
      await context.getByRole('button',{name:'Reset chart size to Auto',exact:true}).click();
      assert.equal(await canvas.getAttribute('data-pp-sized'),null);
      await results.getByRole('button',{name:'Graph Options',exact:true}).click();
      const settingSearch=results.getByRole('searchbox',{name:'Find a setting'});
      await settingSearch.fill('export width');
      await results.getByLabel('Export width (px)',{exact:true}).waitFor();
      assert.equal(await results.getByLabel('Chart title',{exact:true}).isVisible(),false);
      await settingSearch.fill('width (px)');
      await results.getByLabel('Width (px)',{exact:true}).waitFor();
      await settingSearch.clear();
      await results.getByLabel('Chart title',{exact:true}).waitFor();
      const inspectorWidth=results.getByRole('slider',{name:'Inspector width'});
      await inspectorWidth.press('End');
      assert.equal(await inspectorWidth.inputValue(),'380');
      await results.getByRole('checkbox',{name:'Preview formatting'}).check();
      await results.getByLabel('Chart title',{exact:true}).fill('Preview only');
      await page.waitForFunction(()=>document.querySelector('.pp-result-plot')?._fullLayout?.title?.text==='Preview only');
      await results.getByLabel('Choose plot color',{exact:true}).fill('#eaf5ee');
      await page.waitForFunction(()=>document.querySelector('.pp-result-plot')?._fullLayout?.plot_bgcolor==='#eaf5ee');
      await results.getByRole('button',{name:'Discard changes',exact:true}).click();
      assert.equal(await results.getByLabel('Chart title',{exact:true}).inputValue(),'');
      await results.getByLabel('Chart title',{exact:true}).fill('Qualified measurement result');
      await results.getByLabel('Saved custom theme',{exact:true}).selectOption({label:'Qualification theme'});
      assert.equal(await results.getByLabel('Plot color',{exact:true}).inputValue(),'#f0f1f2');
      await results.getByLabel('Theme preset',{exact:true}).selectOption('ocean-analytics');
      await results.getByLabel('Plot color',{exact:true}).fill('#f0f1f2');
      await results.getByRole('button',{name:'Apply graph options'}).click();
      await page.waitForFunction(()=>document.querySelector('.pp-result-plot')?._fullLayout?.plot_bgcolor==='#f0f1f2');
      const originalPlot=await results.locator('.pp-result-plot').elementHandle();
      await results.locator('summary').filter({hasText:/^More result actions$/}).click();
      await results.getByRole('combobox',{name:'When the data changes'}).selectOption('frozen');
      assert.equal(await originalPlot.evaluate(plot=>plot.isConnected),true);
      await results.getByRole('combobox',{name:'When the data changes'}).selectOption('manual');
      if(process.env.PP_SHELL_SCREENSHOTS&&name==='Chromium'){
        for(const [width,height] of [[1120,640],[1600,900]]){
          await page.setViewportSize({width,height});
          await page.locator('.pp-shell-results').evaluate(node=>{node.scrollTop=0;});
          await page.evaluate(()=>window.scrollTo(0,0));
          await page.screenshot({path:process.env.PP_SHELL_SCREENSHOTS+'/results-inspector-'+width+'.png'});
        }
      }
      await results.getByRole('button',{name:'Edit analysis',exact:true}).click();
      const profileEditor = results.getByRole('complementary',{name:'Edit Statistical Profile'});
      await profileEditor.getByRole('navigation',{name:'Analysis settings'}).waitFor();
      await profileEditor.getByRole('button',{name:'Apply changes',exact:true}).waitFor();
      assert.ok(await results.locator('.pp-result-plot').first().isVisible());
      await profileEditor.getByRole('button',{name:'Discard changes',exact:true}).click();
      await profileEditor.waitFor({state:'hidden'});
      assert.equal(await results.getByLabel('Chart title',{exact:true}).inputValue(),'Qualified measurement result');
      await overview.click();
      const overviewTable=results.getByRole('tabpanel').getByRole('table',{name:'Dataset overview'});
      await overviewTable.waitFor();
      await results.getByRole('button',{name:'Edit analysis',exact:true}).click();
      const overviewEditor=results.getByRole('complementary',{name:'Edit Dataset Overview'});
      const applyOverview=overviewEditor.getByRole('button',{name:'Apply changes',exact:true});
      await applyOverview.waitFor();
      assert.ok(await overviewTable.isVisible());
      assert.equal(await overviewEditor.getByRole('navigation',{name:'Analysis settings'}).count(),0);
      await applyOverview.click();
      await overviewEditor.waitFor({state:'hidden'});
      await overviewTable.waitFor();
      assert.equal(await results.locator('.pp-result-plot').count(),0);
      await page.locator('.pp-result-tabs').getByRole('tab',{name:/Dataset overview/}).press('ArrowLeft');
      assert.equal(await chartTab.evaluate(element=>element===document.activeElement),true);
      await chartTab.press('Enter');
      await chartTab.press('Delete');
      assert.equal(await chartTab.count(),0);
      assert.equal(await results.locator('.pp-result-plot').count(),0);
      await reportList.locator('[data-result]').filter({hasText:/Renamed measurement/}).click();
      await results.locator('.pp-result-plot .main-svg').first().waitFor();
      await route('Calc','Transform data','#pp-transformation');
      const stat = ui.locator('.pp-shell-toolbar summary[aria-label="Stat"]');
      const openAnalysis = async () => {
        await stat.click();
        await stat.locator('..').locator('summary').filter({hasText:/^Analysis setup$/}).press('ArrowRight');
        await stat.locator('..').getByRole('button',{name:'Configure analysis',exact:true}).click();
      };
      await openAnalysis();
      const dialog = ui.getByRole('dialog',{name:'Select variables'});
      await dialog.waitFor();
      await page.keyboard.press('Escape');
      await dialog.waitFor({state:'hidden'});
      assert.equal(await stat.evaluate(el => el === document.activeElement),true);
      await openAnalysis();
      await dialog.waitFor();
      await dialog.locator('#vs-analysis').selectOption('histogram');
      await dialog.locator('#vs-role').selectOption('measurement');
      await dialog.locator('#vs-variables').getByRole('option',{name:/Renamed measurement/}).waitFor();
      await dialog.locator('#vs-variables').getByRole('option',{name:/Renamed measurement/}).click();
      await dialog.locator('#vs-add').click();
      if(process.env.PP_SHELL_SCREENSHOTS && name === 'Chromium') await page.screenshot({path:process.env.PP_SHELL_SCREENSHOTS+'/analysis-dialog.png'});
      await dialog.locator('#vs-validate').click();
      await dialog.getByText('Selection reviewed. You can confirm this configuration.',{exact:true}).waitFor();
      await dialog.locator('#vs-confirm').click();
      await dialog.waitFor({state:'hidden'});
      await page.getByText('Saved setups (1)',{exact:true}).waitFor();
      const savedHistogram = navigator.getByRole('button',{name:/Histogram · Sample process measurements/});
      await openAnalysis();
      await dialog.getByText('Choose variables for the new analysis.',{exact:true}).waitFor();
      await dialog.locator('#vs-analysis').selectOption('box-plot');
      await dialog.locator('#vs-role').selectOption('measurement');
      await dialog.locator('#vs-variables').getByRole('option',{name:/Renamed measurement/}).click();
      await dialog.locator('#vs-add').click();
      await dialog.locator('#vs-validate').click();
      await dialog.getByText('Selection reviewed. You can confirm this configuration.',{exact:true}).waitFor();
      await dialog.locator('#vs-confirm').click();
      await dialog.waitFor({state:'hidden'});
      await page.getByText('Saved setups (2)',{exact:true}).waitFor();
      const savedBoxPlot = navigator.getByRole('button',{name:/Box plot · Sample process measurements/});
      async function checkSavedAnalysis(entry, kind) {
        await entry.click();
        await dialog.waitFor();
        await dialog.getByText('Configuration restored as an editable draft. Review it before confirming.',{exact:true}).waitFor();
        await dialog.locator('#vs-roles').getByText(/Renamed measurement/).first().waitFor();
        assert.equal(await dialog.locator('#vs-analysis').inputValue(),kind);
        await page.keyboard.press('Escape');
        await dialog.waitFor({state:'hidden'});
        assert.equal(await entry.evaluate(button=>document.activeElement===button),true);
      }
      await checkSavedAnalysis(savedHistogram,'histogram');
      await checkSavedAnalysis(savedBoxPlot,'box-plot');
      const histogramId = await savedHistogram.getAttribute('data-analysis-id');
      const boxPlotId = await savedBoxPlot.getAttribute('data-analysis-id');
      assert.notEqual(histogramId,boxPlotId);
      await savedHistogram.click();
      await dialog.getByText('Configuration restored as an editable draft. Review it before confirming.',{exact:true}).waitFor();
      await dialog.locator('#vs-roles').getByText(/Renamed measurement/).first().waitFor();
      await dialog.locator('#vs-validate').click();
      await dialog.getByText('Selection reviewed. You can confirm this configuration.',{exact:true}).waitFor();
      await dialog.locator('#vs-confirm').click();
      await dialog.waitFor({state:'hidden'});
      assert.equal(await savedHistogram.getAttribute('data-analysis-id'),histogramId);
      assert.equal(await page.getByText('Saved setups (2)',{exact:true}).count(),1);
      await menu('Stat').press('Enter');
      await ui.locator('.pp-shell-menubar summary').filter({hasText:/^Analysis setup$/}).press('ArrowRight');
      await ui.locator('.pp-shell-menubar').getByRole('link',{name:'Prepare analysis data',exact:true}).click();
      await page.locator('#pp-analysis-data').waitFor();
      await page.locator('#adp-plan').click();
      await page.locator('#adp-plan-output').waitFor();
      await route('Data','Datasets','#pp-dataset-manager');
      await page.locator('#dm-sample').click();
      const firstWorksheet=ui.locator('[id="'+firstId+'"]');
      const secondWorksheet=worksheets.getByRole('tab').nth(1);
      await secondWorksheet.waitFor();
      await closeWindows();
      await ui.locator('[id="'+firstId+'"] + .pp-worksheet-tab-delete').click();
      await deletion.getByText(/Remove this worksheet’s saved results/).waitFor();
      assert.equal(await confirmDeletion.isDisabled(),true);
      await deletion.getByRole('button',{name:'Cancel',exact:true}).click();
      await firstWorksheet.click();
      await page.waitForFunction(id=>document.getElementById(id)?.getAttribute('aria-selected')==='true',firstId);
      const pickColor=async(tab,name)=>{
        await tab.press('Shift+F10');
        await page.getByRole('menuitem',{name:'Change color'}).click();
        await page.getByRole('menuitemradio',{name,exact:true}).click();
      };
      const firstDataset=await firstWorksheet.getAttribute('data-id');
      const navigatorItems=navigator.locator('[data-worksheet-source="'+firstDataset+'"]');
      for(const section of ['Worksheets','Analyses']){
        const items=navigator.locator('details').filter({has:page.locator('summary').filter({hasText:new RegExp('^'+section+'(?: \\(\\d+\\))?$')})})
          .locator('[data-worksheet-source="'+firstDataset+'"]');
        assert.ok(await items.count(),section+' has an entry linked to the first worksheet');
      }
      await pickColor(firstWorksheet,'Teal');
      assert.equal(await firstWorksheet.evaluate(tab=>document.activeElement===tab),true);
      assert.equal(await firstWorksheet.evaluate(tab=>getComputedStyle(tab).backgroundColor),'rgb(0, 180, 137)');
      assert.ok((await navigatorItems.evaluateAll(items=>items.map(item=>item.dataset.tabColor))).every(color=>color==='teal'));
      assert.equal(await navigatorItems.locator('xpath=self::*[@aria-current="true"]').first()
        .evaluate(item=>getComputedStyle(item).backgroundColor),'rgb(0, 180, 137)');
      const overviewTab=page.locator('.pp-result-tabs').getByRole('tab',{name:/Dataset overview/});
      assert.equal(await chartTab.getAttribute('data-tab-color'),'teal');
      assert.equal(await overviewTab.getAttribute('data-tab-color'),'teal');
      await chartTab.click();
      assert.equal(await chartTab.evaluate(tab=>getComputedStyle(tab).backgroundColor),'rgb(0, 180, 137)');
      await pickColor(firstWorksheet,'Default');
      assert.equal(await chartTab.getAttribute('data-tab-color'),null);
      assert.equal(await overviewTab.getAttribute('data-tab-color'),null);
      await pickColor(firstWorksheet,'Teal');
      const secondId=await secondWorksheet.getAttribute('id');
      await firstWorksheet.press('ArrowRight');
      assert.equal(await secondWorksheet.evaluate(tab=>document.activeElement===tab),true);
      await page.keyboard.press('Enter');
      await page.waitForFunction(id=>document.getElementById(id)?.getAttribute('aria-selected')==='true',secondId);
      await pickColor(secondWorksheet,'Purple');
      assert.equal(await secondWorksheet.getAttribute('data-tab-color'),'purple');
      assert.equal(await chartTab.getAttribute('data-tab-color'),'teal');
      await pickColor(secondWorksheet,'Default');
      assert.equal(await secondWorksheet.getAttribute('data-tab-color'),null);
      const secondDataset=await secondWorksheet.getAttribute('data-id');
      assert.equal(await navigator.locator('[data-worksheet-source="'+secondDataset+'"]').first().getAttribute('data-tab-color'),null);
      await pickColor(secondWorksheet,'Purple');
      await firstWorksheet.click();
      await page.waitForFunction(id=>document.getElementById(id)?.getAttribute('aria-selected')==='true',firstId);
      await chartTab.click();
      await results.getByRole('button',{name:'Graph Options',exact:true}).click();
      const restoreInspector=results.getByLabel('Open Graph Options when this project is restored',{exact:true});
      await restoreInspector.check();
      await ui.locator('.pp-shell-toolbar').getByRole('button',{name:'Open',exact:true}).click();
      await page.locator('#wp-name').fill('Qualification project');
      assert.equal(await ui.locator('.pp-shell-titlebar span').textContent(),'Qualification project');
      // The first Save shows the storage notice, then saves in the same step.
      await save.click();
      await page.locator('#wp-dialog-confirm').click();
      await page.waitForFunction(() => document.querySelector('#wp-dirty').textContent === 'Saved locally');
      await ui.locator('.pp-shell-toolbar').getByRole('button',{name:'New',exact:true}).click();
      await page.getByText('Saved setups (0)',{exact:true}).waitFor({state:'hidden'});
      await page.locator('#wp-consent-check').check();
      await page.locator('#wp-enable').click();
      await page.getByText('Actions for Qualification project',{exact:true}).click();
      await page.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
      await page.getByText('Saved setups (2)',{exact:true}).waitFor();
      await page.waitForFunction(()=>document.getElementById('wp-status').textContent.includes('Project restored.'));
      await closeWindows();
      await restoreInspector.waitFor();
      assert.equal(await restoreInspector.isChecked(),true);
      assert.equal(await firstWorksheet.getAttribute('data-tab-color'),'teal');
      assert.equal(await secondWorksheet.getAttribute('data-tab-color'),'purple');
      assert.equal(await chartTab.getAttribute('data-tab-color'),'teal');
      assert.ok(await navigatorItems.count());
      assert.ok((await navigatorItems.evaluateAll(items=>items.map(item=>item.dataset.tabColor))).every(color=>color==='teal'));
      assert.equal(await savedHistogram.getAttribute('data-analysis-id'),histogramId);
      assert.equal(await savedBoxPlot.getAttribute('data-analysis-id'),boxPlotId);
      await checkSavedAnalysis(savedHistogram,'histogram');
      await checkSavedAnalysis(savedBoxPlot,'box-plot');
      await results.locator('.pp-result-plot .main-svg').first().waitFor();
      await page.waitForFunction(()=>document.querySelector('.pp-result-plot')?._fullLayout?.plot_bgcolor==='#f0f1f2');
      await page.setViewportSize({width:390,height:840});
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth),390);
      await page.setViewportSize({width:320,height:700});
      const responsiveToolbar=ui.locator('.pp-shell-toolbar');
      await responsiveToolbar.evaluate(node=>{node.style.maxWidth='14rem';});
      await page.waitForFunction(()=>document.querySelector(
        '.pp-toolbar-more > .pp-shell-menu-items > :is(.pp-toolbar-group,.pp-tool-window-controls,.pp-shell-menu,button[aria-label])'));
      await responsiveToolbar.evaluate(node=>{node.style.maxWidth='';});
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth),320);
      // On a phone a tool window fills the screen; close the windows to reach the output.
      await closeWindows();
      assert.equal(await page.locator('.pp-tool-window:not([hidden])').count(),0);
      if(!await inspectorWidth.isVisible())await results.getByRole('button',{name:'Graph Options',exact:true}).click();
      assert.equal(await inspectorWidth.inputValue(),'380');
      await page.waitForFunction(()=>{
        const plot=document.querySelector('.pp-result-plot');
        return plot?.clientWidth>0&&Math.abs(plot._fullLayout?.width-plot.clientWidth)<=1;
      });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth),320);
      if(process.env.PP_SHELL_SCREENSHOTS&&name==='Chromium')
        await page.screenshot({path:process.env.PP_SHELL_SCREENSHOTS+'/results-restored-320.png'});
      // Results come first on a phone, the project list last and in full, and the pane buttons go to each.
      const tops=await page.evaluate(()=>['pp-results-pane','pp-worksheet-pane','pp-project-navigator'].map(id=>document.getElementById(id).getBoundingClientRect().top));
      assert.deepEqual(tops,[...tops].sort((a,b)=>a-b));
      assert.ok(await navigator.evaluate(node=>node.scrollHeight-node.clientHeight)<=1);
      const inView=id=>page.waitForFunction(id=>{
        const box=document.getElementById(id).getBoundingClientRect();
        return box.top>=-1&&box.top<innerHeight*.95;
      },id);
      await ui.getByRole('button',{name:'Project navigator',exact:true}).click();
      await inView('pp-project-navigator');
      await navigator.locator('.pp-result-navigator [data-result]').last().click();
      await inView('pp-results-pane');
      if(process.env.PYPLOT_AXE_SCRIPT){
        await page.addScriptTag({path:process.env.PYPLOT_AXE_SCRIPT});
        const violations=await page.evaluate(async()=>{
          const audit=await window.axe.run('#pp-result-document',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}});
          return audit.violations.map(({id,nodes})=>({id,targets:nodes.map(node=>node.target)}));
        });
        assert.deepEqual(violations,[]);
      }
      await page.setViewportSize({width:1120,height:640});
      await ui.locator('.pp-shell-toolbar').getByRole('button',{name:'Open',exact:true}).click();
      await page.getByLabel('Compatible copy for older PyPlot builds').check();
      await page.getByRole('button',{name:'Export project',exact:true}).click();
      const [compatibilityDownload]=await Promise.all([
        page.waitForEvent('download',{timeout:12000}).catch(async error=>{
          throw new Error('Compatible export failed. '+await page.locator('#wp-status').textContent()+' '+
            await page.locator('#wp-error').textContent(),{cause:error});
        }),page.getByRole('button',{name:'Export file',exact:true}).press('Enter'),
      ]);
      const portable=await deserializeWorkspace(new Blob([await readFile(await compatibilityDownload.path())]));
      assert.deepEqual(Object.keys(portable.configuration),['explorer','selector','provider']);
      assert.ok(portable.configuration.selector);
      const grid=ui.locator('#pe-table[role="grid"][aria-rowcount]');
      const structure=ui.locator('#pe-structure');
      const gridSize=async(axis)=>Number(await grid.getAttribute('aria-'+axis+'count'));
      const waitForSize=async(axis,size)=>page.waitForFunction(
        ({axis,size})=>document.getElementById('pe-table').getAttribute('aria-'+axis+'count')===String(size),{axis,size});
      const editStructure=async ({axis,action,position,destination,columnName})=>{
        await structure.locator('summary').press('Enter');
        await structure.getByLabel('Worksheet axis').selectOption(axis);
        await structure.getByLabel('Worksheet action').selectOption(action);
        await structure.getByLabel('Source position').fill(String(position));
        if(destination!==undefined)await structure.getByLabel('Final position').fill(String(destination));
        if(columnName)await structure.getByLabel('New column name').fill(columnName);
        await structure.getByRole('button',{name:'Apply worksheet edit'}).press('Enter');
      };
      const rowsBefore=await gridSize('row'),columnsBefore=await gridSize('col');
      await editStructure({axis:'row',action:'insert',position:2});
      await waitForSize('row',rowsBefore+1);
      await editStructure({axis:'row',action:'move',position:2,destination:1});
      const firstCellMissing=()=>page.waitForFunction(
        ()=>document.querySelector('#pe-body [data-pe-position="0"][data-pe-column="0"]')?.textContent==='Missing');
      await firstCellMissing();
      await editStructure({axis:'column',action:'insert',position:2,columnName:'Structure notes'});
      await waitForSize('col',columnsBefore+1);
      await editStructure({axis:'column',action:'delete',position:2});
      await waitForSize('col',columnsBefore);
      await ui.getByRole('button',{name:'Undo worksheet edit',exact:true}).press('Enter');
      await waitForSize('col',columnsBefore+1);
      await ui.getByRole('button',{name:'Redo worksheet edit',exact:true}).press('Enter');
      await waitForSize('col',columnsBefore);
      // An empty column has a type and a name line. Naming it leads to its first row, and the cells are added together.
      const emptyColumn=ui.locator('#pe-head th.pp-sheet-extra').first();
      assert.equal(await emptyColumn.locator('select').evaluate(select=>select.selectedOptions[0].textContent),'Auto');
      await emptyColumn.locator('.pp-sheet-name').dispatchEvent('dblclick');
      await page.keyboard.type('Shift');
      await page.keyboard.press('Enter');
      await page.keyboard.type('Day');
      await page.keyboard.press('Enter');
      await ui.getByRole('button',{name:'Add to worksheet',exact:true}).press('Enter');
      await waitForSize('col',columnsBefore+1);
      // The column menu filters the rows that analyses use, and removes the filter again.
      const filterMark=ui.locator('#pe-head [data-mark="filter"]');
      const columnCommand=async name=>{
        await ui.locator('#pe-head [data-pe-column-id]').first().press('Shift+F10');
        await ui.getByRole('group',{name:'Column actions'}).getByRole('button',{name}).press('Enter');
      };
      await columnCommand('Filter…');
      const filterWindow=ui.getByRole('dialog',{name:/^Filter C1/});
      await filterWindow.getByLabel('Condition',{exact:true}).selectOption('not-equals');
      await filterWindow.getByLabel('Value',{exact:true}).fill('no such value');
      await filterWindow.getByRole('button',{name:'OK',exact:true}).press('Enter');
      await filterMark.waitFor({state:'attached'});
      await columnCommand('Clear filter from this column');
      await page.waitForFunction(()=>document.getElementById('pe-scroll').getAttribute('aria-busy')==='false'&&
        /The filter was removed/.test(document.getElementById('pe-status').textContent));
      assert.equal(await filterMark.count(),0);
      await save.click();
      await page.waitForFunction(()=>document.querySelector('#wp-dirty').textContent==='Saved locally');
      await ui.locator('.pp-shell-toolbar').getByRole('button',{name:'New',exact:true}).click();
      await page.getByText('Saved setups (0)',{exact:true}).waitFor({state:'hidden'});
      await page.locator('#wp-consent-check').check();
      await page.locator('#wp-enable').click();
      await page.getByText('Actions for Qualification project',{exact:true}).click();
      await page.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
      await waitForSize('row',rowsBefore+1);
      await waitForSize('col',columnsBefore+1);
      await firstCellMissing();
      await results.locator('.pp-result-plot .main-svg').first().waitFor();
      await openAnalysis();
      await dialog.waitFor();
      await page.evaluate(() => window.switchAccount());
      await ui.waitFor({state:'hidden'});
      assert.equal(await dialog.count(),0);
      assert.equal(await savedHistogram.count(),0);
      assert.equal(await savedBoxPlot.count(),0);
      assert.equal(await worksheets.getByRole('tab').count(),0);
      assert.equal(await results.locator('.pp-result-plot').count(),0);
      // An ordinary account stays out until an administrator grants it PyPlot. It then starts with nothing of anyone else's.
      // Signed in, it can ask for access and is not offered another sign-in.
      const access=page.locator('#pyplot-access-status'),visitor=page.locator('.pp-visitor-actions');
      await access.getByText('This account does not have PyPlot access. Please Request Access.',{exact:true}).waitFor();
      assert.deepEqual(await visitor.locator('a:visible,button:visible').allTextContents(),['Browse chart examples','Request Access']);
      await visitor.getByRole('button',{name:'Request Access'}).click();
      await access.getByText(/^Request sent\./).waitFor();
      assert.deepEqual(await visitor.locator('a:visible,button:visible').allTextContents(),['Browse chart examples']);
      await page.evaluate(() => window.switchAccount('granted'));
      await ui.waitFor();
      assert.equal(await results.locator('.pp-result-plot').count(),0);
      await page.evaluate(() => window.switchAccount());
      await ui.waitFor({state:'hidden'});
      const dense=await checkDenseScatter(page,{benchmark:process.env.PYPLOT_DENSE_CHART_BENCHMARK==='1'});
      console.log(name, 'dense scatter', JSON.stringify(dense));
      assert.deepEqual(errors, []);
      console.log(name, browser.version(), 'shell, worksheet structure and restore, result tabs, Plotly disposal, inspector, theme restore, 320px reflow and account invalidation passed');
      if(process.env.PYPLOT_SCROLL_BENCHMARK==='1')
        console.log(name, 'worksheet scroll', JSON.stringify(await benchmarkWorksheetScroll(browser,origin)));
    } finally {
      await browser.close();
    }
  }
} finally {
  server.close();
}
