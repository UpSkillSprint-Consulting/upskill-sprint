import assert from 'node:assert/strict';
import {checkThemePresets} from './theme-presets-browser.mjs';
import {checkDarkCharts} from './dark-charts-browser.mjs';
import { readFile } from 'node:fs/promises';
import { deserializeWorkspace } from '../../pyplot/core/workspace-portable.mjs';

export async function checkReferenceHistogram(browser,origin) {
  const page=await browser.newPage({viewport:{width:1440,height:920}});
  page.setDefaultTimeout(15000);
  const pageErrors=[];
  let fitSample=false;
  page.on('pageerror',error=>pageErrors.push(error.message));
  try {
    await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    await page.route('**/pyplot/core/workspace-navigation.mjs',async route=>{
      const response=await route.fetch();
      const source=await response.text();
      const rows=fitSample?Array.from({length:80},(_,i)=>['Day',2*(-Math.log1p(-(i+.5)/80))**(1/3),true,0]):
        [['Day',10.06,true,10.1],['Night',9.95,true,10],['Day',10.12,false,9.9],['Night',null,null,null]];
      await route.fulfill({response,body:source
        .replace("{name:'Passed',type:'boolean'}","{name:'Passed',type:'boolean'},{name:'Second diameter',type:'number'}")
        .replace("[['Day',10.06,true],['Night',9.95,true],['Day',10.12,false],['Night',null,null]]",
          JSON.stringify(rows))});
    });
    await page.addInitScript(()=>{
      const user={id:'synthetic-reference-histogram-admin'};
      window.UpskillAuth={
        getUser:()=>user,isConfigured:()=>true,onChange:listener=>listener(user),
        getClient:()=>({rpc:async()=>({data:'administrator'})}),
      };
    });
    await page.goto(origin+'/pyplot/');
    const ui=page.locator('#pyplot-member');
    await ui.waitFor();
    const route=async (menu,command)=>{
      await ui.locator('.pp-shell-menubar summary').filter({hasText:new RegExp('^'+menu+'$')}).click();
      await ui.getByRole('link',{name:command,exact:true}).click();
    };
    const closeTools=async ()=>{
      const close=ui.getByRole('button',{name:'Close all windows',exact:true});
      if(await close.isVisible())await close.press('Enter');
    };
    const toolbar=ui.locator('.pp-shell-toolbar');
    const tab=ui.getByRole('tab',{name:/Diameter.*histogram/});
    const panel=ui.getByRole('tabpanel',{name:/Diameter.*histogram/});
    const intervals=panel.getByRole('table',{name:'Histogram intervals'});
    const showSummary=result=>result.getByRole('button',{name:'Show data summary',exact:true});
    const hideSummary=result=>result.getByRole('button',{name:'Hide data summary',exact:true});
    const histogramEditor=ui.getByRole('complementary',{name:'Edit Histogram',exact:true});
    async function runHistogram() {
      await ui.getByRole('button',{name:/^(Run histogram|Create Histogram)$/}).click();
      const state=page.locator('#sp-state');
      // The setup window closes when the histogram opens in Results.
      await page.locator('#pp-statistical-profile').waitFor({state:'hidden'}).catch(async error=>{
        throw new Error('Reference histogram status: '+await state.textContent(),{cause:error});
      });
    }
    async function applyHistogramEdit() {
      await histogramEditor.getByRole('button',{name:'Apply changes',exact:true}).click();
      await histogramEditor.waitFor({state:'hidden'}).catch(async error=>{
        throw new Error('Reference histogram edit: '+await page.locator('#sp-state').textContent(),{cause:error});
      });
    }
    async function waitForResult(binCount) {
      await tab.waitFor();
      await panel.getByText(/^Histogram · From .+/).waitFor();
      await intervals.waitFor();
      await page.waitForFunction(count=>document.querySelector('#pp-result-document table caption')&&
        [...document.querySelectorAll('#pp-result-document table')]
          .find(table=>table.caption?.textContent==='Histogram intervals')?.tBodies[0].rows.length===count,binCount);
      await panel.locator('.pp-result-plot .main-svg').first().waitFor();
      assert.equal(await intervals.locator('tbody tr').count(),binCount);
    }

    await route('Data','Datasets');
    await page.locator('#dm-sample').click();
    await ui.getByText('Worksheets (1)',{exact:true}).waitFor();
    await closeTools();
    const graph=ui.locator('.pp-shell-menubar summary').filter({hasText:/^Graph$/});
    await graph.press('Enter');
    const choices=graph.locator('..').locator('.pp-shell-menu-items');
    const distribution=choices.locator('summary').filter({hasText:/^Distribution Analysis$/});
    await distribution.press('Enter');
    assert.deepEqual(await distribution.locator('..').locator('button svg').evaluateAll(icons=>icons.map(icon=>icon.dataset.icon)),
      ['histogram','boxplot','violin','density','ecdf','probability','probability-distributions','distribution-fit-comparison']);
    await page.evaluate(async()=>{
      const {createSavedThemeStore}=await import('/pyplot/core/saved-themes.mjs');
      const store=createSavedThemeStore();
      await store.save('synthetic-reference-histogram-admin','Probability qualification theme','matplotlib-classic',
        {plotColor:'#efe3cc',textColor:'#334455',fontSize:17,lineWidth:5},()=>true);
      await store.save('another-admin','Another administrator theme','matplotlib-classic',{fontSize:22},()=>true);
    });
    await choices.getByRole('button',{name:'Probability Distributions',exact:true}).press('Enter');
    const setupWindow=page.locator('#pp-probability-distributions');
    await setupWindow.getByText('Chart formatting and export options',{exact:true}).click();
    const themePicker=setupWindow.getByLabel('Saved custom theme');
    await themePicker.selectOption({label:'Probability qualification theme'});
    assert.equal(await themePicker.locator('option').filter({hasText:'Another administrator theme'}).count(),0);
    await setupWindow.getByLabel('Chart title').fill('Probability areas');
    await setupWindow.getByLabel('Theoretical line width').fill('4');
    await setupWindow.getByLabel('Export width (px)').fill('1200');
    await setupWindow.getByLabel('Calculation',{exact:true}).selectOption('right');
    await setupWindow.getByLabel('Input values',{exact:true}).fill('1');
    await setupWindow.getByRole('button',{name:'Analyze distributions',exact:true}).click();
    // The window only holds settings. The chart opens in the Results canvas, and the window closes.
    await ui.getByRole('tab',{name:'Probability areas',exact:true}).waitFor();
    await setupWindow.waitFor({state:'hidden'});
    assert.equal(await setupWindow.locator('.pp-probability-result, .js-plotly-plot, svg.main-svg').count(),0);
    const savedProbability=ui.getByRole('region',{name:'Saved Probability Distributions'}),probability=savedProbability;
    const editProbability=ui.getByRole('button',{name:'Edit analysis',exact:true}),formatProbability=ui.getByRole('button',{name:'Graph Options',exact:true});
    const applyProbability=async()=>{
      const apply=probability.getByRole('button',{name:'Apply changes',exact:true});
      await apply.click();await apply.waitFor({state:'hidden'});
    };
    const plot=probability.getByLabel('Probability distribution chart',{exact:true});
    await plot.locator('.js-fill').first().waitFor();
    await formatProbability.click();
    await probability.getByLabel('Show shaded probability areas').uncheck();
    await plot.locator('.js-fill').first().waitFor({state:'detached'});
    await probability.getByLabel('Show probability labels on chart').check();
    await plot.getByText(/Normal A: 15.87%/).waitFor();
    await applyProbability();
    await editProbability.click();
    await probability.getByLabel('Calculation',{exact:true}).selectOption('outside');
    await probability.getByLabel('Input values',{exact:true}).fill('-1');
    await probability.getByLabel('Upper cutoff',{exact:true}).fill('1');
    await formatProbability.click();
    await probability.getByLabel('Show shaded probability areas').check();
    await applyProbability();
    await plot.getByText(/Normal A: 31.73%/).waitFor();
    await plot.locator('.js-fill').nth(1).waitFor();
    assert.equal(await plot.locator('.js-fill').count(),2);
    const tailBounds=await plot.evaluate(chart=>chart.data.filter(trace=>trace.fill==='tozeroy')
      .map(trace=>[trace.x[0],trace.x.at(-1)]));
    assert.deepEqual([tailBounds[0][1],tailBounds[1][0]],[-1,1]);
    await formatProbability.click();
    await probability.getByLabel('Show all three regions').check();
    const middleColor=probability.getByLabel('Middle region color');
    await middleColor.fill('#006061');
    // Commit the color picker edit on engines where fill only updates its value.
    await middleColor.dispatchEvent('change');
    await plot.getByText('Normal A · Middle: 68.27%',{exact:true}).waitFor();
    await page.waitForFunction(()=>document.querySelector('[aria-label="Saved Probability Distributions"] .js-plotly-plot')?.data
      .filter(trace=>trace.fill==='tozeroy')[1]?.fillcolor==='rgba(0,96,97,0.32)');
    assert.equal(await plot.locator('.js-fill').count(),3);
    assert.equal(await plot.evaluate(chart=>chart.layout.annotations.find(item=>item.text.endsWith('Middle: 68.27%')).font.color),'#006061');
    await applyProbability();
    // The next chart starts from the settings of the last one.
    await graph.press('Enter');
    await distribution.press('Enter');
    await choices.getByRole('button',{name:'Probability Distributions',exact:true}).press('Enter');
    assert.equal(await setupWindow.getByLabel('Chart title').inputValue(),'Probability areas');
    await setupWindow.getByLabel('Chart title').fill('Saved probability comparison');
    await setupWindow.getByLabel('Analysis mode').selectOption('observed');
    await setupWindow.getByLabel('Calculation',{exact:true}).selectOption('right');
    await setupWindow.getByLabel('Input values',{exact:true}).fill('1');
    await setupWindow.getByLabel('Measurement or calculation column').selectOption({label:'Diameter (mm)'});
    await setupWindow.getByLabel('Lower specification limit').fill('-1');
    await setupWindow.getByLabel('Upper specification limit').fill('10');
    await setupWindow.getByLabel('Empirical confidence level').selectOption('95');
    await setupWindow.getByRole('button',{name:'Analyze distributions',exact:true}).click();
    const probabilityTab=ui.getByRole('tab',{name:'Saved probability comparison',exact:true});
    await probabilityTab.waitFor();
    await probability.locator('.main-svg').first().waitFor();
    const resize=probability.getByRole('button',{name:'Resize chart',exact:true});
    await resize.waitFor();
    await resize.press('Enter');
    const size=probability.locator('.pp-chart-size-options');
    await size.getByLabel('Width (px)',{exact:true}).fill('620');
    await size.getByLabel('Height (px)',{exact:true}).fill('420');
    await size.getByRole('button',{name:'Apply size',exact:true}).click();
    await resize.press('ArrowDown');
    await size.getByText('Chart size 620 × 430 px.',{exact:true}).waitFor();
    await resize.scrollIntoViewIfNeeded();
    const handle=await resize.boundingBox();
    await page.mouse.move(handle.x+handle.width/2,handle.y+handle.height/2);
    await page.mouse.down();
    await page.mouse.move(handle.x+handle.width/2+20,handle.y+handle.height/2+10,{steps:4});
    await page.mouse.up();
    await size.getByText('Chart size 640 × 440 px.',{exact:true}).waitFor();
    await plot.locator('svg.main-svg[width="640"][height="440"]').first().waitFor();
    await probability.getByRole('button',{name:'Show data summary',exact:true}).click();
    await probability.getByRole('table',{name:/Specification limits/}).waitFor();
    const displayed=await probability.locator('.pp-probability-summary:not(.pp-curve-parameters) tbody td').allTextContents();
    assert.ok(displayed.some(value=>/^-?\d+\.\d{2}$/.test(value)));
    assert.ok(displayed.every(value=>!/^-?\d+\.\d{3,}$/.test(value)));
    await probability.getByText('Export and worksheet',{exact:true}).click();
    const [preciseCsv]=await Promise.all([
      page.waitForEvent('download'),probability.getByRole('button',{name:'Specification limits CSV',exact:true}).click(),
    ]);
    assert.match(await readFile(await preciseCsv.path(),'utf8'),/"\d+\.\d{3,}"/);
    const savedSize=savedProbability.locator('.pp-chart-size-options');
    assert.equal(await savedSize.getByLabel('Height (px)',{exact:true}).inputValue(),'440');
    assert.equal(await savedProbability.getByLabel('Chart title').inputValue(),'Saved probability comparison');
    assert.equal(await savedProbability.getByLabel('Theoretical line width').inputValue(),'4');
    assert.equal(await savedProbability.getByLabel('Export width (px)').inputValue(),'1200');
    await savedProbability.getByRole('table',{name:/Specification limits/}).waitFor();
    await ui.getByRole('button',{name:'Close Saved probability comparison tab',exact:true}).click();
    await probabilityTab.waitFor({state:'hidden'});
    const verifyProbability=async()=>{
      await savedProbability.getByLabel('Saved custom theme').locator('option:checked').filter({hasText:'Probability qualification theme'}).waitFor({state:'attached'});
      await savedProbability.locator('[aria-label="Probability distribution chart"] .main-svg').first().waitFor();
      const style=await savedProbability.locator('.js-plotly-plot').evaluate(plot=>({
        plotColor:plot._fullLayout.plot_bgcolor,textColor:plot._fullLayout.font.color,fontSize:plot._fullLayout.font.size,
      }));
      assert.deepEqual(style,{plotColor:'#efe3cc',textColor:'#334455',fontSize:17});
      await probabilityTab.waitFor();
      await savedProbability.getByRole('table',{name:/Specification limits/}).waitFor();
      assert.equal(await savedProbability.getByLabel('Empirical confidence level').inputValue(),'95');
      assert.equal(await savedProbability.getByLabel('Lower specification limit').inputValue(),'-1');
      assert.equal(await savedProbability.getByLabel('Theoretical line width').inputValue(),'4');
      assert.equal(await savedProbability.getByLabel('Export width (px)').inputValue(),'1200');
    };
    const openProbability=async(keepOpen=false)=>{
      await ui.getByRole('button',{name:'Saved probability comparison',exact:true}).filter({visible:true}).first().click();
      await verifyProbability();
      if(keepOpen)return;
      await ui.getByRole('button',{name:'Close Saved probability comparison tab',exact:true}).click();
      await probabilityTab.waitFor({state:'hidden'});
    };
    await openProbability();
    await closeTools();
    await graph.press('Enter');
    await distribution.press('Enter');
    await choices.getByRole('button',{name:'Histogram',exact:true}).press('Enter');
    const setup=ui.getByRole('dialog',{name:'Histogram',exact:true});
    await setup.getByRole('heading',{name:'Histogram',exact:true}).waitFor();
    assert.deepEqual(await setup.getByLabel('Histogram scale',{exact:true}).locator('option').allTextContents(),
      ['Frequency (Count)','Relative Frequency (Proportion)','Percentage','Probability Density']);
    assert.equal(await setup.getByLabel('Profile type').isVisible(),false);
    await page.locator('#sp-first').selectOption({label:'Diameter (mm) · number'});
    await page.locator('#sp-settings summary').click();
    await page.locator('#sp-bins').fill('2');
    await runHistogram();
    await closeTools();
    await panel.locator('.pp-result-plot .main-svg').first().waitFor();
    assert.equal(await showSummary(panel).getAttribute('aria-expanded'),'false');
    assert.equal(await intervals.isVisible(),false);
    const histogramChart=await panel.locator('.pp-result-plot').elementHandle();
    await page.setViewportSize({width:2000,height:920});
    const desktop=await histogramChart.evaluate(node=>({width:node.clientWidth,height:node.clientHeight,parent:node.parentElement.clientWidth}));
    assert.ok(desktop.width<desktop.parent&&Math.abs(desktop.width/desktop.height-1.5)<.02,JSON.stringify(desktop));
    await page.setViewportSize({width:1440,height:920});
    await showSummary(panel).click();
    await intervals.waitFor();
    assert.equal(await hideSummary(panel).getAttribute('aria-expanded'),'true');
    await hideSummary(panel).click();
    await intervals.waitFor({state:'hidden'});
    assert.equal(await histogramChart.evaluate(node=>node.isConnected),true);
    await showSummary(panel).click();
    await waitForResult(2);
    await checkDarkCharts(page,panel);
    const resultId=await tab.getAttribute('id');
    const original=await intervals.locator('tbody').innerText();
    const inspector=ui.getByRole('complementary',{name:'Graph Options'});
    const graphOptions=panel.getByRole('button',{name:'Graph Options',exact:true});
    const checkFormatting=(includeTarget=true)=>page.waitForFunction(expected=>{
      const layout=document.querySelector('#pp-result-document .pp-result-plot')?._fullLayout;
      return layout?.xaxis.tickangle===45&&layout.xaxis.showgrid&&layout.yaxis.showgrid===false&&
        layout.shapes?.length===expected.length+1&&
        layout.shapes[0].y0===2&&layout.annotations?.[0]?.text==='Review threshold'&&
        expected.every(([position,label],index)=>{
          const shape=layout.shapes[index+1];
          return shape.xref==='x'&&shape.x0===position&&shape.x1===position&&
            shape.yref==='y domain'&&shape.y0===0&&shape.y1===1&&layout.annotations[index+1]?.text===label;
        });
    },includeTarget?[[10,'Target diameter'],[10.1,'Upper target']]:[[10.1,'Upper target']]);
    await graphOptions.click();
    await checkThemePresets(inspector);
    await inspector.getByText('Axes and reference line',{exact:true}).click();
    await inspector.getByLabel('Vertical axis grid lines').uncheck();
    await inspector.getByLabel('Horizontal tick labels').selectOption('45');
    const showEditor=inspector.getByRole('button',{name:'Open full graph editor'});
    await showEditor.press('Enter');
    const editor=ui.getByRole('dialog',{name:'Graph Options'});
    assert.equal(await editor.getByLabel('Horizontal tick labels').inputValue(),'45');
    const guideSection=editor.getByText('Reference lines',{exact:true});
    if(!(await editor.getByRole('button',{name:'Add reference line',exact:true}).isVisible()))await guideSection.click();
    const createGuide=async (index,axis,value,label)=>{
      await editor.getByRole('button',{name:'Add reference line',exact:true}).click();
      const guide=editor.getByRole('group',{name:'Reference line '+index,exact:true});
      await guide.getByLabel('Axis').selectOption(axis);
      await guide.getByLabel('Position').fill(value);
      await guide.getByLabel('Label').fill(label);
    };
    await createGuide(1,'y','2','Review threshold');
    await createGuide(2,'x','10','Target diameter');
    await createGuide(3,'x','10.1','Upper target');
    await editor.getByRole('button',{name:'Apply graph options'}).press('Enter');
    await editor.waitFor({state:'hidden'});
    assert.equal(await showEditor.evaluate(element=>element===document.activeElement),true);
    await checkFormatting();
    await panel.getByText('Review threshold at Y 2.',{exact:true}).waitFor();
    await panel.getByText('Target diameter at X 10.',{exact:true}).waitFor();
    assert.equal(await intervals.locator('tbody').innerText(),original);
    if(process.env.PYPLOT_AXE_SCRIPT){
      await page.addScriptTag({path:process.env.PYPLOT_AXE_SCRIPT});
      const violations=await panel.evaluate(async element=>{
        const {violations}=await window.axe.run(element,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}});
        return violations.map(({id,nodes})=>({id,targets:nodes.map(node=>node.target)}));
      });
      assert.deepEqual(violations,[]);
    }

    const name='Reference histogram workspace';
    const enableLocal=async ()=>{
      await page.locator('#wp-consent-check').check();
      await page.locator('#wp-enable').click();
    };
    const save=async ()=>{
      await toolbar.getByRole('button',{name:'Save',exact:true}).click();
      await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
    };
    await toolbar.getByRole('button',{name:'Open',exact:true}).click();
    await page.locator('#wp-name').fill(name);
    await enableLocal();
    await save();

    await ui.getByLabel('Compatible copy for older PyPlot builds').check();
    await ui.getByRole('button',{name:'Export project',exact:true}).click();
    const [download]=await Promise.all([
      page.waitForEvent('download'),ui.getByRole('button',{name:'Export file',exact:true}).press('Enter'),
    ]);
    const legacy=await deserializeWorkspace(new Blob([await readFile(await download.path())]));
    assert.equal(Object.hasOwn(legacy.configuration,'results'),false);

    await toolbar.getByRole('button',{name:'New',exact:true}).click();
    await tab.waitFor({state:'hidden'});
    await enableLocal();
    await ui.getByText('Actions for '+name,{exact:true}).click();
    await page.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
    await page.waitForFunction(()=>document.getElementById('wp-status').textContent.includes('Project restored.'));
    await closeTools();
    await waitForResult(2);
    assert.equal(await tab.getAttribute('id'),resultId);
    assert.equal(await intervals.locator('tbody').innerText(),original);
    await openProbability();
    await tab.click();
    await waitForResult(2);
    await checkFormatting();

    await openProbability(true);
    await save();
    await toolbar.getByRole('button',{name:'New',exact:true}).click();
    await probabilityTab.waitFor({state:'hidden'});
    await enableLocal();
    await ui.getByText('Actions for '+name,{exact:true}).click();
    await page.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
    await page.waitForFunction(()=>document.getElementById('wp-status').textContent.includes('Project restored.'));
    await closeTools();
    await verifyProbability();
    assert.equal(await probabilityTab.getAttribute('aria-selected'),'true');
    await tab.click();
    await waitForResult(2);

    if(!(await inspector.isVisible()))await graphOptions.click();
    const addGuide=inspector.getByRole('button',{name:'Add reference line',exact:true});
    if(!(await addGuide.isVisible()))await inspector.getByText('Reference lines',{exact:true}).click();
    await inspector.getByRole('group',{name:'Reference line 2',exact:true})
      .getByRole('button',{name:'Remove reference line',exact:true}).click();
    await inspector.getByRole('button',{name:'Apply graph options',exact:true}).click();
    await checkFormatting(false);

    await panel.getByRole('button',{name:'Edit analysis',exact:true}).click();
    await histogramEditor.getByText('Apply changes to update this histogram.',{exact:true}).waitFor();
    assert.equal(await page.locator('#sp-bins').inputValue(),'2');
    await page.locator('#sp-bins').fill('3');
    await applyHistogramEdit();
    await waitForResult(3);
    assert.equal(await tab.getAttribute('id'),resultId);
    await checkFormatting(false);
    await save();
    await closeTools();
    await graph.press('Enter');
    await distribution.press('Enter');
    await choices.getByRole('button',{name:'Histogram',exact:true}).press('Enter');
    await setup.getByLabel('Data layout').selectOption('columns');
    await setup.getByRole('checkbox',{name:'Diameter (mm)',exact:true}).check();
    await setup.getByRole('checkbox',{name:'Second diameter',exact:true}).check();
    await setup.getByLabel('Histogram scale',{exact:true}).selectOption('percent');
    await setup.getByLabel('Bar arrangement').selectOption('overlay');
    await runHistogram();
    await closeTools();
    const grouped=ui.getByRole('tabpanel',{name:/Grouped histogram/});
    await showSummary(grouped).waitFor();
    assert.equal(await grouped.getByRole('table',{name:'Histogram groups'}).isVisible(),false);
    await showSummary(grouped).click();
    await grouped.getByRole('table',{name:'Histogram groups'}).waitFor();
    const groupedPlot=grouped.locator('.js-plotly-plot');
    await page.waitForFunction(()=>document.querySelector('#pp-result-document .js-plotly-plot')?._fullLayout?.barmode==='overlay');
    const checkNumericBins=plot=>({
      axis:plot._fullLayout.xaxis.type,
      ticks:[...plot.querySelectorAll('.xtick text')].map(tick=>tick.textContent),
      interactive:!plot._context.staticPlot,
      ranges:plot.data[0].customdata,
      positions:plot.data[0].x,
    });
    const assertNumericBins=({axis,ticks,interactive,ranges,positions})=>{
      assert.equal(axis,'linear');
      assert.ok(ticks.length>=2&&ticks.every(tick=>!tick.includes(' to ')));
      assert.ok(interactive);
      assert.ok(positions.every(Number.isFinite));
      assert.ok(ranges.every(range=>range.includes(' to ')&&!/\d{13}/.test(range)));
    };
    assertNumericBins(await groupedPlot.evaluate(checkNumericBins));
    const bars=groupedPlot.locator('.barlayer .point path');
    const barIndex=await bars.evaluateAll(paths=>paths.findIndex(path=>{
      const {width,height}=path.getBoundingClientRect();
      return width>5&&height>5;
    }));
    assert.ok(barIndex>=0,'Expected a non-empty histogram bar');
    // Plotly's drag layer captures the pointer above the bars. Playwright
    // scrolls the bar into view before moving the pointer to its center.
    await bars.nth(barIndex).hover({force:true});
    await groupedPlot.locator('.hovertext').filter({hasText:/Bin .* to .*Percent:/}).first().waitFor();
    assert.deepEqual(await groupedPlot.evaluate(plot=>plot.data.map(trace=>[trace.name,trace.y.reduce((sum,n)=>sum+n,0)])),
      [['Diameter (mm)',100],['Second diameter',100]]);
    const layoutControl=grouped.getByLabel('Group layout',{exact:true});
    const groupPanels=grouped.locator('.pp-histogram-panel');
    await layoutControl.selectOption('grid');
    await groupPanels.nth(1).locator('.js-plotly-plot .main-svg').first().waitFor();
    assertNumericBins(await groupPanels.nth(1).locator('.js-plotly-plot').evaluate(checkNumericBins));
    const selectedPlot=groupPanels.nth(1).getByRole('button',{name:'Second diameter',exact:true});
    await selectedPlot.press('Enter');
    assert.equal(await selectedPlot.getAttribute('aria-pressed'),'true');
    assert.equal(await selectedPlot.evaluate(button=>document.activeElement===button),true);
    assert.equal(await groupPanels.nth(1).getByText('Selected',{exact:true}).isVisible(),true);
    await groupPanels.nth(1).locator('.js-plotly-plot .main-svg').first().waitFor();
    const ranges=await groupPanels.locator('.js-plotly-plot').evaluateAll(plots=>plots.map(plot=>plot._fullLayout.yaxis.range));
    assert.deepEqual(ranges[0],ranges[1]);
    assert.ok(ranges[0][1]>200/3);
    const sharedScale=grouped.getByRole('checkbox',{name:'Shared vertical scale',exact:true});
    await sharedScale.uncheck();
    await page.waitForFunction(()=>{
      const plots=[...document.querySelectorAll('.pp-histogram-panel .js-plotly-plot')];
      return plots.length===2&&plots.every(plot=>plot._fullLayout?.yaxis.autorange);
    });
    await sharedScale.check();
    await page.setViewportSize({width:480,height:920});
    await page.waitForFunction(()=>{
      const panels=[...document.querySelectorAll('.pp-histogram-panel')];
      return panels.length===2&&panels[1].getBoundingClientRect().top>panels[0].getBoundingClientRect().top;
    });
    await page.setViewportSize({width:1440,height:920});
    await grouped.getByRole('button',{name:'Graph Options',exact:true}).click();
    const options=grouped.getByRole('complementary',{name:'Graph Options'});
    await options.getByLabel('Apply to',{exact:true}).selectOption('selected');
    await options.getByLabel('Group plot title',{exact:true}).fill('Second measurement');
    await options.getByLabel('Group bar color',{exact:true}).fill('#1144aa');
    await options.getByLabel('Group bar opacity',{exact:true}).fill('0.7');
    await options.getByRole('button',{name:'Apply to selected group',exact:true}).click();
    await page.waitForFunction(()=>{
      const plots=[...document.querySelectorAll('.pp-histogram-panel .js-plotly-plot')];
      return plots[0]?.data?.[0].marker.color!=='#1144aa'&&plots[1]?.data?.[0].marker.color==='#1144aa'&&
        plots[1].data[0].opacity===.7&&plots[1]._fullLayout.title.text==='Second measurement';
    });
    await options.getByLabel('Apply to',{exact:true}).selectOption('all');
    await options.getByLabel('Horizontal axis title',{exact:true}).fill('Shared diameter');
    await options.getByRole('button',{name:'Apply graph options',exact:true}).click();
    await page.waitForFunction(()=>{
      const plots=[...document.querySelectorAll('.pp-histogram-panel .js-plotly-plot')];
      return plots.length===2&&plots.every(plot=>plot._fullLayout?.xaxis.title.text==='Shared diameter');
    });
    await groupPanels.getByRole('button',{name:'Open Second diameter in Single group',exact:true}).press('Enter');
    assert.equal(await layoutControl.inputValue(),'single');
    assert.equal(await groupPanels.count(),1);
    await groupPanels.locator('.pp-result-plot .main-svg').first().waitFor();
    const single=await groupPanels.locator('.pp-result-plot').evaluate(node=>({width:node.clientWidth,height:node.clientHeight}));
    assert.ok(single.width<=56*16&&Math.abs(single.width/single.height-4/3)<.02,JSON.stringify(single));
    await sharedScale.uncheck();
    await options.getByLabel('Apply to',{exact:true}).selectOption('selected');
    await options.getByLabel('Group X minimum',{exact:true}).fill('9.8');
    await options.getByLabel('Group X maximum',{exact:true}).fill('10.2');
    await options.getByLabel('Group Y minimum',{exact:true}).fill('0');
    await options.getByLabel('Group Y maximum',{exact:true}).fill('80');
    await options.getByLabel('Group fit',{exact:true}).selectOption('normal');
    await options.getByLabel('Group histogram display',{exact:true}).selectOption('fit');
    await options.getByLabel('Group Fit line color',{exact:true}).fill('#a02070');
    await options.getByLabel('Group Fit line width',{exact:true}).fill('4');
    await options.getByLabel('Group Fit line style',{exact:true}).selectOption('dot');
    await options.getByRole('button',{name:'Apply to selected group',exact:true}).click();
    const checkManualFit=()=>page.waitForFunction(()=>{
      const plot=document.querySelector('.pp-histogram-panel .js-plotly-plot');
      return plot?._fullLayout?.xaxis.range.join() === '9.8,10.2'&&plot._fullLayout.yaxis.range.join()==='0,80'&&
        plot.data.length===1&&plot.data.some(trace=>trace.name==='Second diameter normal fit'&&trace.line.dash==='dot'&&
          trace.line.color==='#a02070'&&trace.line.width===4&&trace.x.length>200);
    });
    await checkManualFit();
    assert.equal(await groupPanels.getByRole('button',{name:'Second diameter',exact:true}).getAttribute('aria-pressed'),'true');
    await hideSummary(grouped).click();
    await save();
    await toolbar.getByRole('button',{name:'New',exact:true}).click();
    await grouped.waitFor({state:'hidden'});
    await enableLocal();
    await ui.getByText('Actions for '+name,{exact:true}).click();
    await page.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
    await page.waitForFunction(()=>document.getElementById('wp-status').textContent.includes('Project restored.'));
    await closeTools();
    await showSummary(grouped).waitFor();
    assert.equal(await grouped.getByRole('table',{name:'Histogram groups'}).isVisible(),false);
    assert.equal(await layoutControl.inputValue(),'single');
    assert.equal(await groupPanels.getByRole('button',{name:'Second diameter',exact:true}).getAttribute('aria-pressed'),'true');
    await checkManualFit();
    await layoutControl.selectOption('grid');
    await page.waitForFunction(()=>{
      const plots=[...document.querySelectorAll('.pp-histogram-panel .js-plotly-plot')];
      return plots.length===2&&plots[0].data?.[0].type==='bar'&&plots[1].data?.length===1&&plots[1].data[0].type==='scatter';
    });
    await layoutControl.selectOption('single');
    await checkManualFit();
    await grouped.getByRole('button',{name:'Edit analysis',exact:true}).click();
    await histogramEditor.getByText('Apply changes to update this histogram.',{exact:true}).waitFor();
    const editHistogram=page.locator('#pp-statistical-profile');
    assert.equal(await editHistogram.getByLabel('Data layout',{exact:true}).inputValue(),'columns');
    assert.equal(await editHistogram.getByLabel('Histogram scale',{exact:true}).inputValue(),'percent');
    assert.equal(await editHistogram.getByLabel('Bar arrangement').inputValue(),'overlay');
    assert.equal(await editHistogram.getByRole('checkbox',{name:'Second diameter',exact:true}).isChecked(),true);
    await editHistogram.getByLabel('Data layout',{exact:true}).selectOption('category');
    await editHistogram.locator('#sp-first').selectOption({label:'Diameter (mm) · number'});
    await editHistogram.getByLabel('Group column').selectOption({label:'Shift'});
    await editHistogram.getByLabel('Histogram scale',{exact:true}).selectOption('count');
    await editHistogram.getByLabel('Bar arrangement').selectOption('side-by-side');
    await applyHistogramEdit();
    const byShift=ui.getByRole('tabpanel',{name:/Diameter.*histogram by Shift/});
    await byShift.getByLabel('Group layout',{exact:true}).selectOption('side-by-side');
    await showSummary(byShift).click();
    await byShift.getByRole('table',{name:'Histogram groups'}).getByRole('rowheader',{name:'Night'}).waitFor().catch(async error=>{
      const results=await ui.locator('#pp-result-document').innerText();
      const details=await page.locator('#sp-state').textContent();
      throw new Error(details+' '+results.slice(0,1200),{cause:error});
    });
    await page.waitForFunction(()=>document.querySelector('#pp-result-document .js-plotly-plot')?._fullLayout?.barmode==='group');
    const sideBySide=byShift.locator('.js-plotly-plot');
    assertNumericBins(await sideBySide.evaluate(checkNumericBins));
    assert.ok(await sideBySide.evaluate(plot=>{
      const [first,second]=plot.data;
      return first.offset.every((offset,i)=>offset<second.offset[i]&&offset+first.width[i]<=second.offset[i]+Number.EPSILON);
    }));
    assert.deepEqual(await byShift.locator('.js-plotly-plot').evaluate(plot=>plot.data.map(trace=>[trace.name,trace.y.reduce((sum,n)=>sum+n,0)])),
      [['Day',2],['Night',1]]);
    fitSample=true;
    await page.reload();
    await ui.waitFor();
    await route('Data','Datasets');
    await page.locator('#dm-sample').click();
    await ui.getByText('Worksheets (1)',{exact:true}).waitFor();
    await closeTools();
    await graph.press('Enter');
    await distribution.press('Enter');
    await choices.getByRole('button',{name:'Histogram',exact:true}).press('Enter');
    await page.locator('#sp-first').selectOption({label:'Diameter (mm) · number'});
    const fitControl=page.getByLabel('Distribution fit',{exact:true});
    await fitControl.selectOption('auto');
    await runHistogram();
    await closeTools();
    await showSummary(panel).click();
    const comparison=panel.getByRole('table',{name:'Histogram distribution comparison'});
    await comparison.waitFor();
    assert.equal(await comparison.locator('tbody tr').count(),6);
    assert.match(await comparison.locator('tbody tr').first().innerText(),/Weibull/);
    const waitForFit=name=>page.waitForFunction(label=>
      document.querySelector('#pp-result-document .js-plotly-plot')?.data.some(trace=>trace.type==='scatter'&&trace.name===label&&
        trace.mode==='lines'&&trace.line.dash==='solid'&&trace.x.length>200),name);
    await waitForFit('Histogram Weibull fit');
    await panel.getByRole('button',{name:'Edit analysis',exact:true}).click();
    await histogramEditor.getByText('Apply changes to update this histogram.',{exact:true}).waitFor();
    assert.equal(await fitControl.inputValue(),'auto');
    await fitControl.selectOption('normal');
    const scaleControl=page.getByLabel('Histogram scale',{exact:true});
    await scaleControl.selectOption('proportion');
    await applyHistogramEdit();
    await waitForFit('Histogram Normal fit');
    const waitForScale=label=>page.waitForFunction(expected=>
      document.querySelector('#pp-result-document .js-plotly-plot')?._fullLayout?.yaxis.title.text===expected,label);
    await waitForScale('Relative Frequency (Proportion)');
    const scaledPlot=panel.locator('.js-plotly-plot');
    assert.ok(await scaledPlot.evaluate(({data:[bars]})=>Math.abs(bars.y.reduce((sum,value)=>sum+value,0)-1)<1e-12));
    await panel.getByRole('button',{name:'Edit analysis',exact:true}).click();
    await histogramEditor.getByText('Apply changes to update this histogram.',{exact:true}).waitFor();
    assert.equal(await scaleControl.inputValue(),'proportion');
    await scaleControl.selectOption('density');
    await applyHistogramEdit();
    await waitForScale('Probability Density');
    assert.ok(await scaledPlot.evaluate(({data:[bars]})=>
      Math.abs(bars.y.reduce((sum,value,i)=>sum+value*bars.width[i],0)-1)<1e-12));
    await intervals.getByRole('columnheader',{name:'Probability Density',exact:true}).waitFor();
    assert.ok(await scaledPlot.evaluate(({data})=>data[0].marker.color!==data[1].line.color));
    const originalStyle=await scaledPlot.evaluate(({data:[bars,fit]})=>({x:bars.x,y:bars.y,width:bars.width,fit:fit.y}));
    await graphOptions.click();
    await inspector.getByLabel('Bar color',{exact:true}).fill('#334455');
    await inspector.getByLabel('Bar opacity',{exact:true}).fill('0.6');
    await inspector.getByLabel('Bar outline color',{exact:true}).fill('#223344');
    await inspector.getByLabel('Bar outline width',{exact:true}).fill('2');
    await inspector.getByLabel('Bar spacing (%)',{exact:true}).fill('25');
    await inspector.getByLabel('Fit line color',{exact:true}).fill('#dd5577');
    await inspector.getByLabel('Fit line width',{exact:true}).fill('5');
    await inspector.getByLabel('Fit line style',{exact:true}).selectOption('dash');
    const visible=inspector.getByLabel('Histogram display',{exact:true});
    const apply=inspector.getByRole('button',{name:'Apply graph options',exact:true});
    await apply.click();
    await page.waitForFunction(()=>{
      const data=document.querySelector('#pp-result-document .js-plotly-plot')?.data;
      return data?.[0]?.marker?.color==='#334455'&&data[0].opacity===.6&&
        data[0].marker.line.color==='#223344'&&data[0].marker.line.width===2&&
        data[1]?.line?.color==='#dd5577'&&data[1].line.width===5&&data[1].line.dash==='dash';
    });
    const styled=await scaledPlot.evaluate(({data:[bars,fit]})=>({x:bars.x,y:bars.y,width:bars.width,fit:fit.y}));
    assert.deepEqual(styled,{...originalStyle,width:originalStyle.width.map(width=>width*.75)});
    await visible.selectOption('fit');
    await apply.click();
    await page.waitForFunction(()=>{
      const data=document.querySelector('#pp-result-document .js-plotly-plot')?.data;
      return data?.length===1&&data[0].type==='scatter'&&data[0].line.color==='#dd5577';
    });
    await waitForScale('Probability Density');
    const fitLimits=await scaledPlot.evaluate(({data:[fit]})=>[
      Math.floor(fit.x[0])-1,Math.ceil(fit.x.at(-1))+1,Math.max(...fit.y)/2,
    ]);
    const axisBounds=inspector.locator('.pp-chart-axis-options');
    await axisBounds.evaluate(node=>{node.open=true;node.parentElement.closest('details').open=true;});
    for(const [label,value] of [['Horizontal axis minimum',fitLimits[0]],['Horizontal axis maximum',fitLimits[1]],
     ['Vertical axis maximum',fitLimits[2]]])await axisBounds.getByLabel(label,{exact:true}).fill(String(value));
    await axisBounds.getByRole('button',{name:'Apply axis bounds',exact:true}).press('Enter');
    await page.waitForFunction(([min,max,limit])=>{
      const chart=document.querySelector('#pp-result-document .js-plotly-plot');
      const fit=chart?.data?.[0];
      return fit?.type==='scatter'&&Math.abs(fit.x[0]-min)<1e-9&&Math.abs(fit.x.at(-1)-max)<1e-9&&
        chart._fullLayout.xaxis.range.join()===[min,max].join()&&
        chart._fullLayout.yaxis.range[1]>limit&&chart._fullLayout.yaxis.range[1]>Math.max(...fit.y);
    },fitLimits);
    assert.deepEqual(pageErrors,[]);
  } finally {
    await page.close();
  }
}
