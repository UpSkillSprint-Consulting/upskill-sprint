import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

export async function checkDistributionPlots(browser,origin){
  const page=await browser.newPage({viewport:{width:1440,height:920}});
  page.setDefaultTimeout(20000);
  try{
    const initial=await readFile(new URL('../../pyplot/core/workspace-navigation.mjs',import.meta.url),'utf8');
    const rows=Array.from({length:36},(_,i)=>[i<18?'Day':'Night',3+i/11+(i%4)/8,true]);
    const source=initial.replace("[['Day',10.06,true],['Night',9.95,true],['Day',10.12,false],['Night',null,null]]",JSON.stringify(rows));
    assert.notEqual(source,initial);
    await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.fallback():route.abort());
    await page.route('**/pyplot/core/workspace-navigation.mjs',route=>route.fulfill({contentType:'text/javascript',body:source}));
    await page.addInitScript(()=>{
      const user={id:'synthetic-distribution-admin'};
      window.UpskillAuth={getUser:()=>user,isConfigured:()=>true,onChange:listener=>listener(user),
        getClient:()=>({rpc:async()=>({data:'administrator'})})};
    });
    await page.goto(origin+'/pyplot/');
    const ui=page.locator('#pyplot-member'),toolbar=ui.locator('.pp-shell-toolbar');
    const close=ui.getByRole('button',{name:'Close all windows',exact:true});
    const menu=name=>ui.locator('.pp-shell-menubar summary').filter({hasText:new RegExp('^'+name+'$')});
    await menu('Data').click();
    await ui.getByRole('link',{name:'Datasets',exact:true}).click();
    await ui.locator('#dm-sample').click();
    await ui.getByText('Worksheets (1)',{exact:true}).waitFor();
    await close.press('Enter');
    const toolbarGraph=toolbar.locator('summary').filter({hasText:/^Graph$/});
    await toolbarGraph.press('Enter');
    const flatMenu=toolbarGraph.locator('..').locator('.pp-shell-menu-items');
    assert.equal(await flatMenu.locator('.pp-chart-family').count(),0);
    for(const name of ['ECDF Plot','Probability Plot','ECDF + Probability Plot'])
      await flatMenu.getByRole('button',{name,exact:true}).waitFor();
    await toolbarGraph.press('Escape');
    const result=ui.locator('#pp-result-document');
    for(const [kind,name,familyName,expected] of [
      ['ecdf','ECDF Plot','Distribution Analysis',['ecdf']],
      ['probability','Probability Plot','Distribution Analysis',['probability']],
      ['ecdf-probability','ECDF + Probability Plot','PlotFusion',['ecdf','probability']],
    ]){
      const graph=menu('Graph');await graph.click();
      const family=graph.locator('..').locator('summary').filter({hasText:new RegExp('^'+familyName+'$')});
      await family.click();
      if(familyName==='Distribution Analysis')
        assert.equal(await family.locator('..').getByRole('button',{name:'ECDF + Probability Plot',exact:true}).count(),0);
      await family.locator('..').getByRole('button',{name,exact:true}).click();
      const setup=ui.locator('#pp-'+kind);
      await setup.getByLabel('Measurement 1',{exact:true}).selectOption({label:'Diameter (mm)'});
      const distribution=setup.getByLabel('Distribution',{exact:true});
      assert.equal(await distribution.locator('option').count(),kind==='ecdf'?16:15);
      await distribution.selectOption('weibull');
      if(kind==='probability'){
        await setup.getByLabel('Percentile guide (%)',{exact:true}).fill('90');
        await setup.getByLabel('Run fitted goodness-of-fit test',{exact:true}).check();
      }
      if(kind==='ecdf-probability'){
        await distribution.selectOption('auto');
        await setup.getByLabel('Distributions to compare',{exact:true}).selectOption(['normal','weibull']);
        await setup.getByLabel('Data layout',{exact:true}).selectOption('category');
        await setup.getByLabel('Category column',{exact:true}).selectOption({label:'Shift'});
        await setup.getByRole('option',{name:'Day',exact:true}).waitFor();
        await setup.getByLabel('Percentile guide (%)',{exact:true}).fill('90');
        await setup.getByLabel('Show empirical confidence bands',{exact:true}).check();
        await setup.getByLabel('Lower specification limit',{exact:true}).fill('3.5');
        await setup.getByLabel('Upper specification limit',{exact:true}).fill('5.5');
      }
      await setup.getByRole('button',{name:'Create '+name,exact:true}).click();
      await setup.getByText(name+' opened in Results.',{exact:true}).waitFor({state:'attached'});
      await setup.waitFor({state:'hidden'});
      await result.locator('[data-distribution-panel="'+expected[0]+'"]').waitFor();
      assert.deepEqual(await result.locator('[data-distribution-panel]').evaluateAll(panels=>panels.map(panel=>panel.dataset.distributionPanel)),expected);
      if(kind==='probability'){
        await result.getByText(/Anderson–Darling simulation p =/).waitFor();
        await result.locator('[data-fitted-percentile-interval]').waitFor();
        await result.locator('[data-probability-band="fitted"]').waitFor();
        await result.getByRole('button',{name:'Graph Options',exact:true}).click();
        const inspector=ui.getByRole('complementary',{name:'Graph Options'});
        const view=inspector.getByLabel('Probability panel view',{exact:true});
        if(!await view.isVisible())await inspector.getByText('Distribution plot styles',{exact:true}).click();
        await view.selectOption('pp');
        await inspector.getByLabel('Probability panel 95% band',{exact:true}).selectOption('reference');
        await inspector.getByRole('button',{name:'Apply graph options',exact:true}).click();
        await result.locator('[data-probability-view="pp"] [data-probability-band="reference"]').waitFor();
        await inspector.getByRole('button',{name:'Close Graph Options',exact:true}).click();
        await result.getByLabel('Probe measurement',{exact:true}).fill('4');
        await result.locator('[data-probability-view="pp"] [data-distribution-cursor][visibility="visible"]').waitFor({state:'attached'});
      }
      await result.getByRole('button',{name:'Edit analysis',exact:true}).click();
      const editor=result.getByRole('complementary',{name:'Edit '+name,exact:true});
      const applyEdit=editor.getByRole('button',{name:'Apply changes',exact:true});
      await applyEdit.waitFor();
      assert.equal(await distribution.inputValue(),kind==='ecdf-probability'?'auto':'weibull');
      if(kind==='ecdf-probability')assert.equal(await setup.getByLabel('Lower specification limit',{exact:true}).inputValue(),'3.5');
      else await distribution.selectOption('normal');
      await editor.getByRole('button',{name:'Discard changes',exact:true}).press('Escape');
      await editor.waitFor({state:'hidden'});
      if(kind!=='ecdf-probability'){
        await result.getByRole('button',{name:'Edit analysis',exact:true}).click();
        await applyEdit.waitFor();
        assert.equal(await distribution.inputValue(),'weibull');
        await editor.getByRole('button',{name:'Discard changes',exact:true}).click();
      }
    }
    const groups=result.getByLabel('Displayed group',{exact:true});
    await groups.selectOption('panels');
    await result.locator('[data-chart-legend] text[font-weight=bold] > title').filter({hasText:/^Shift$/}).waitFor({state:'attached'});
    assert.equal(await result.locator('[data-distribution-panel="probability"]').count(),2);
    await groups.selectOption('0');
    const chart=result.locator('.pp-distribution-plot');
    await chart.getByRole('table',{name:'Specification limits'}).getByText('Outside specification',{exact:true}).waitFor();
    await chart.getByLabel('Probe measurement',{exact:true}).fill('4');
    assert.equal(await chart.locator('[data-distribution-cursor][visibility="visible"]').count(),2);
    const probabilityFrame=chart.locator('[data-distribution-panel="probability"] > rect');
    await probabilityFrame.scrollIntoViewIfNeeded();
    const probabilityArea=await probabilityFrame.boundingBox();
    await page.mouse.move(probabilityArea.x+probabilityArea.width*.72,probabilityArea.y+probabilityArea.height/2);
    await page.waitForFunction(()=>document.querySelector('.pp-distribution-plot output').textContent.split(' · ')[0]!=='4');
    const probeText=await chart.locator('output').textContent();
    assert.match(probeText,/observed .*fitted /);
    assert.notEqual(probeText.split(' · ')[0],'4');
    assert.equal(await chart.locator('[data-distribution-cursor][visibility="visible"]').count(),2);
    await result.getByText('Fit comparison',{exact:true}).click();
    const candidate=result.getByRole('button',{name:'Preview Normal for Day',exact:true});
    await candidate.click();
    assert.equal(await candidate.getAttribute('aria-pressed'),'true');
    await result.getByText('Previewing Normal for Day.',{exact:true}).waitFor();
    await result.getByText('Fit comparison',{exact:true}).click();
    await result.getByRole('button',{name:'Show data summary',exact:true}).click();
    await result.getByText(/Percentile 90 · Empirical/).first().waitFor();
    await result.getByRole('button',{name:'Graph Options',exact:true}).click();
    const inspector=ui.getByRole('complementary',{name:'Graph Options'});
    await inspector.getByText('Distribution plot group styles',{exact:true}).click();
    await inspector.getByRole('group',{name:'Day',exact:true}).getByLabel('Curve color',{exact:true}).fill('#ab1458');
    if(!await inspector.getByLabel('Fitted lines color',{exact:true}).isVisible())
      await inspector.getByText('Distribution plot styles',{exact:true}).click();
    await inspector.getByLabel('Fitted lines color',{exact:true}).fill('#861191');
    await inspector.getByLabel('Probability markers opacity',{exact:true}).fill('0.6');
    await inspector.getByText('Ticks and labels',{exact:true}).click();
    await inspector.getByLabel('Legend visibility',{exact:true}).selectOption('show');
    await inspector.getByLabel('Legend position',{exact:true}).selectOption('top');
    await inspector.getByLabel('Horizontal tick interval',{exact:true}).fill('1');
    await inspector.getByRole('button',{name:'Apply graph options',exact:true}).click();
    await result.locator('.pp-distribution-plot svg line[stroke="#ab1458"]').first().waitFor({state:'attached'});
    await chart.locator('[data-distribution-mark="fit"][stroke="#861191"]').first().waitFor({state:'attached'});
    await result.getByText('Chart size',{exact:true}).click();
    await result.getByLabel('Width (px)',{exact:true}).fill('960');
    await result.getByLabel('Height (px)',{exact:true}).fill('480');
    await result.getByRole('button',{name:'Apply size',exact:true}).click();
    const graphSvg=chart.locator('svg[role="img"]');
    await page.waitForFunction(()=>document.querySelector('.pp-distribution-plot svg[role="img"]')?.getAttribute('height')==='480');
    assert.equal(await graphSvg.getAttribute('width'),'960');
    await result.getByText('Axis bounds',{exact:true}).click();
    await result.getByLabel('Measurement axis minimum',{exact:true}).fill('3');
    await result.getByLabel('Measurement axis maximum',{exact:true}).fill('8');
    await result.getByLabel('Probability axis (%) minimum',{exact:true}).fill('5');
    await result.getByLabel('Probability axis (%) maximum',{exact:true}).fill('95');
    await result.getByRole('button',{name:'Apply axis bounds',exact:true}).click();
    await chart.locator('[data-distribution-panel="probability"]').getByText('95%',{exact:true}).waitFor();
    await chart.locator('[data-distribution-panel="ecdf"]').getByText('6',{exact:true}).waitFor();
    await result.locator('summary').filter({hasText:/^Export chart$/}).click();
    const format=result.getByRole('combobox',{name:'Export format'});
    await format.selectOption({label:'Full data CSV'});
    const [full]=await Promise.all([page.waitForEvent('download'),result.getByRole('button',{name:'Download',exact:true}).click()]);
    assert.equal(full.suggestedFilename(),'ecdf-probability.csv');
    assert.match(await readFile(await full.path(),'utf8'),/empirical CDF/);
    await format.selectOption({label:'Displayed points CSV'});
    const [display]=await Promise.all([page.waitForEvent('download'),result.getByRole('button',{name:'Download',exact:true}).click()]);
    assert.equal(display.suggestedFilename(),'ecdf-probability-displayed.csv');
    await format.selectOption('svg');
    const [svg]=await Promise.all([page.waitForEvent('download'),result.getByRole('button',{name:'Download',exact:true}).click()]);
    const svgText=await readFile(await svg.path(),'utf8');
    assert.match(svgText,/data-distribution-panel="probability"/);
    assert.match(svgText,/width="960" height="480"/);
    assert.equal(svg.suggestedFilename(),'ecdf-probability.svg');

    const enable=async()=>{await ui.locator('#wp-consent-check').check();await ui.locator('#wp-enable').click();};
    await toolbar.getByRole('button',{name:'Open',exact:true}).click();
    await ui.locator('#wp-name').fill('Distribution example');
    await enable();
    await toolbar.getByRole('button',{name:'Save',exact:true}).click();
    await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
    await toolbar.getByRole('button',{name:'New',exact:true}).click();
    await enable();
    await ui.getByText('Actions for Distribution example',{exact:true}).click();
    await ui.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
    await page.waitForFunction(()=>document.getElementById('wp-status').textContent.includes('Workspace restored.'));
    await close.press('Enter');
    await result.locator('[data-distribution-panel="probability"]').waitFor();
    assert.equal(await graphSvg.getAttribute('height'),'480');
    await result.getByText(/95% simultaneous empirical CDF bands/).waitFor();
    assert.equal(await groups.inputValue(),'0');
    await chart.getByRole('table',{name:'Specification limits'}).waitFor();
    await chart.locator('[data-distribution-mark="fit"][stroke="#861191"]').first().waitFor({state:'attached'});
    await chart.locator('[data-distribution-mark="marker"][opacity="0.6"]').first().waitFor({state:'attached'});
    await result.locator('.pp-distribution-plot svg line[stroke="#ab1458"]').first().waitFor({state:'attached'});
    const graph=menu('Graph');await graph.click();
    const family=graph.locator('..').locator('summary').filter({hasText:/^Distribution Analysis$/});
    await family.click();
    await family.locator('..').getByRole('button',{name:'Distribution Fit Comparison',exact:true}).click();
    const comparisonSetup=ui.locator('#pp-distribution-fit-comparison');
    await comparisonSetup.getByLabel('Measurement 1',{exact:true}).selectOption({label:'Diameter (mm)'});
    await comparisonSetup.getByRole('button',{name:'Create Distribution Fit Comparison',exact:true}).click();
    await comparisonSetup.getByText('Distribution Fit Comparison opened in Results.',{exact:true}).waitFor({state:'attached'});
    await comparisonSetup.waitFor({state:'hidden'});
    const ranked=result.getByRole('table',{name:/^Fits for/});
    await ranked.waitFor();
    assert.equal(await ranked.locator('tbody tr').count(),30);
    await result.getByRole('button',{name:'Graph Options',exact:true}).click();
    const comparisonOptions=ui.getByRole('complementary',{name:'Graph Options'});
    const comparisonBand=comparisonOptions.getByLabel('Probability panel 95% band',{exact:true});
    if(!await comparisonBand.isVisible())await comparisonOptions.getByText('Distribution plot styles',{exact:true}).click();
    await comparisonBand.selectOption('reference');
    await comparisonOptions.getByRole('button',{name:'Apply graph options',exact:true}).click();
    await comparisonOptions.getByRole('button',{name:'Close Graph Options',exact:true}).click();
    const band=result.locator('[data-distribution-panel="probability"] polygon[data-probability-band="reference"]');
    await band.first().waitFor();
    assert.equal(await band.count(),4);
    await result.locator('p.pp-note').filter({hasText:/95% pointwise reference band/}).waitFor();
    await result.getByRole('combobox',{name:'Probability panels'}).selectOption('all');
    assert.ok(await band.count()>4);
    await ranked.getByRole('button',{name:/^Preview Normal for/}).click();
    assert.equal(await band.count(),1);
    assert.ok(await ranked.getByRole('columnheader',{name:'p-value',exact:true}).count());
    const scores=await ranked.locator('tbody tr').evaluateAll(rows=>rows.map(row=>row.cells[6].textContent));
    assert.ok(scores.some(value=>/^(?:<)?(?:0(?:\.\d+)?|1)$/.test(value)));
    await toolbar.getByRole('button',{name:'Save',exact:true}).click();
    await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
    await toolbar.getByRole('button',{name:'New',exact:true}).click();
    await enable();
    await ui.getByText('Actions for Distribution example',{exact:true}).click();
    await ui.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
    await page.waitForFunction(()=>document.getElementById('wp-status').textContent.includes('Workspace restored.'));
    await close.press('Enter');
    await band.first().waitFor();
    assert.equal(await result.getByRole('combobox',{name:'Probability panels'}).inputValue(),'selected');
    assert.equal(await band.count(),1);
    await result.locator('[data-distribution-panel]').getByText('Normal',{exact:true}).waitFor();
    await result.getByRole('combobox',{name:'Probability panels'}).selectOption('top');
    assert.equal(await band.count(),4);
    if(process.env.PYPLOT_FIT_COMPARISON_SCREENSHOT){
      await page.setViewportSize({width:1720,height:1150});
      const worksheet=ui.getByRole('button',{name:'Worksheet',exact:true});
      const pane=await worksheet.getAttribute('aria-controls');
      if(await page.locator('#'+pane).isVisible())await worksheet.click();
      const comparison=result.locator('.pp-fit-comparison');
      const ranking=comparison.locator('.pp-distribution-fit-rows');
      await ranking.evaluate(element=>{element.scrollLeft=0;element.scrollTop=0;});
      await comparison.screenshot({path:process.env.PYPLOT_FIT_COMPARISON_SCREENSHOT});
    }
  }finally{await page.close();}
}

