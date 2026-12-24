import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

export async function checkCorrelationHeatmap(browser,origin){
 const page=await browser.newPage({viewport:{width:1440,height:920}});
 page.setDefaultTimeout(20000);
 try{
  const source=await readFile(new URL('../../pyplot/core/workspace-navigation.mjs',import.meta.url),'utf8');
  const rows=Array.from({length:10},(_,i)=>['Day',i,true,i*2,i%2]);
  const body=source.replace("{name:'Passed',type:'boolean'}","{name:'Passed',type:'boolean'},{name:'Second diameter',type:'number'},{name:'Third sensor',type:'number'}")
   .replace("[['Day',10.06,true],['Night',9.95,true],['Day',10.12,false],['Night',null,null]]",JSON.stringify(rows));
  assert.notEqual(body,source);
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.fallback():route.abort());
  await page.route('**/pyplot/core/workspace-navigation.mjs',route=>route.fulfill({contentType:'text/javascript',body}));
  await page.addInitScript(()=>{
   const user={id:'synthetic-correlation-admin'};
   window.UpskillAuth={getUser:()=>user,isConfigured:()=>true,onChange:listener=>listener(user),
    getClient:()=>({rpc:async()=>({data:'administrator'})})};
  });
  await page.goto(origin+'/pyplot/');
  const ui=page.locator('#pyplot-member'),toolbar=ui.locator('.pp-shell-toolbar');
  const menu=name=>ui.locator('.pp-shell-menubar summary').filter({hasText:new RegExp('^'+name+'$')});
  const close=ui.getByRole('button',{name:'Close all windows',exact:true});
  await menu('Data').click();
  await ui.getByRole('link',{name:'Datasets',exact:true}).click();
  await ui.locator('#dm-sample').click();
  await ui.getByText('Worksheets (1)',{exact:true}).waitFor();
  await close.press('Enter');
  const graph=menu('Graph');await graph.click();
  const relationship=graph.locator('..').locator('summary').filter({hasText:/^Relationship Analysis$/});
  await relationship.click();
  await relationship.locator('..').getByRole('button',{name:'Correlation Heatmap',exact:true}).click();
  const setup=ui.locator('#pp-correlation-heatmap');
  const create=setup.getByRole('button',{name:'Create Correlation Heatmap',exact:true});
  assert.equal(await create.isDisabled(),true);
  for(const name of ['Diameter (mm)','Second diameter','Third sensor'])
   await setup.getByRole('checkbox',{name,exact:true}).check();
  await setup.getByRole('button',{name:'Move Second diameter up',exact:true}).click();
  await create.click();
  await setup.getByText('Correlation Heatmap opened in Results.',{exact:true}).waitFor({state:'attached'});
  await setup.waitFor({state:'hidden'});
  const panel=ui.locator('#pp-result-document');
  const cells=panel.locator('[data-role="heatmap-cells"]');
  await cells.locator('[data-row="0"][data-column="1"] > text').getByText('1.00',{exact:true}).waitFor();
  const svg=panel.locator('svg[aria-label="Pearson correlation matrix"]');
  const variableNames=['Second diameter','Diameter (mm)','Third sensor'];
  for(const axis of ['column','row']){
   const labels=svg.locator('[data-role="heatmap-'+axis+'-headers"] text:has(title)');
   assert.deepEqual(await labels.evaluateAll(nodes=>nodes.map(node=>node.firstChild.nodeValue)),variableNames);
  }
  const cell=svg.locator('[data-row="0"][data-column="1"] rect');
  assert.ok((await cell.boundingBox()).width>54,'Auto enlarges a small heatmap');
  await panel.getByText('Chart size',{exact:true}).click();
  const width=panel.getByLabel('Width (px)',{exact:true});
  const height=panel.getByLabel('Height (px)',{exact:true});
  await width.fill('420');
  await height.fill('320');
  await panel.getByRole('button',{name:'Apply size',exact:true}).click();
  const chart=panel.getByRole('region',{name:/Correlation heatmap/});
  await page.waitForFunction(({frame,graphic})=>{
   const {width,height}=graphic.viewBox.baseVal;
   return frame.clientWidth===420&&frame.clientHeight===320&&
    Math.abs(graphic.width.baseVal.value-width*Math.max(36/54,Math.min(420/width,320/height)))<.1;
  },{frame:await chart.elementHandle(),graphic:await svg.elementHandle()});
  const manualCellWidth=(await cell.boundingBox()).width;
  await panel.getByLabel('Lock aspect ratio',{exact:true}).check();
  const handle=panel.getByRole('button',{name:'Resize chart'});
  await handle.scrollIntoViewIfNeeded();
  const corner=await handle.boundingBox();
  await page.mouse.move(corner.x+corner.width/2,corner.y+corner.height/2);
  await page.mouse.down();
  await page.mouse.move(corner.x+corner.width/2+84,corner.y+corner.height/2+64,{steps:5});
  await page.mouse.up();
  await page.waitForFunction(element=>element.clientWidth===504&&element.clientHeight===384,await chart.elementHandle());
  await page.waitForFunction(({element,manualCellWidth})=>element.getBoundingClientRect().width>manualCellWidth,
   {element:await cell.elementHandle(),manualCellWidth});
  await panel.getByRole('button',{name:'Show data summary',exact:true}).click();
  const table=panel.getByRole('table',{name:'Pearson correlation pairs'});
  await table.waitFor();
  await panel.getByLabel('Sort pairs',{exact:true}).selectOption({label:'Smallest adjusted q-value'});
  assert.equal(await panel.getByLabel('Show matching pairs only',{exact:true}).isDisabled(),true);
  await panel.getByRole('button',{name:'Graph Options',exact:true}).click();
  const inspector=ui.getByRole('complementary',{name:'Graph Options'});
  await inspector.getByText('Heatmap display and filters',{exact:true}).click();
  await inspector.getByLabel('Show correlation coefficients',{exact:true}).uncheck();
  await inspector.getByLabel('Show p-values in matrix',{exact:true}).check();
  await inspector.getByLabel('Significance measure',{exact:true}).selectOption('bh');
  await inspector.getByLabel('Maximum p-value or q-value',{exact:true}).fill('0.05');
  await inspector.getByLabel('Minimum absolute correlation |r|',{exact:true}).fill('0.8');
  await inspector.getByLabel('Positive correlation color',{exact:true}).fill('#123456');
  await inspector.getByLabel('Matrix layout',{exact:true}).selectOption('lower');
  await inspector.getByLabel('Show diagonal',{exact:true}).uncheck();
  await inspector.getByRole('button',{name:'Apply graph options',exact:true}).click();
  const check=async()=>{
   await cells.locator('[data-status="visible"]').getByText(/^q /).waitFor();
   assert.equal(await cells.locator('[data-status="visible"]').count(),1);
   assert.equal(await cells.locator('[data-status="filtered"]').count(),2);
   assert.equal(await cells.locator('[data-status="visible"] rect').getAttribute('fill'),'#123456');
   const headers=svg.locator('[data-role="heatmap-column-headers"]');
   const labels=headers.locator('text');
   const lastRow=svg.locator('[data-row="2"][data-column="0"] rect');
   assert.equal(await headers.getAttribute('transform'),'translate(0 0)');
   const bottom=await lastRow.evaluate(rect=>Number(rect.getAttribute('y'))+Number(rect.getAttribute('height')));
   for(const label of await labels.all()){
    assert.ok(Number(await label.getAttribute('y'))>bottom,'Column label baselines follow the last row');
   }
  };
  await check();
  assert.equal(await table.locator('tbody tr').count(),3);
  assert.equal(await panel.getByLabel('Sort pairs',{exact:true}).inputValue(),'4');
  assert.match(await table.locator('tbody tr').first().innerText(),/Second diameter.*Diameter \(mm\)/s);
  await panel.getByLabel('Show matching pairs only',{exact:true}).check();
  assert.equal(await table.locator('tbody tr').count(),1);
  await panel.getByLabel('Show matching pairs only',{exact:true}).uncheck();
  assert.match(await table.locator('tbody tr').nth(1).innerText(),/Filtered/);
  await panel.locator('summary').filter({hasText:/^Export chart$/}).click();
  const format=panel.getByRole('combobox',{name:'Export format'});
  await format.selectOption('csv');
  const download=panel.getByRole('button',{name:'Download',exact:true});
  const [csv]=await Promise.all([page.waitForEvent('download'),download.click()]);
  assert.match(await readFile(await csv.path(),'utf8'),/^variable_1,variable_2,n,pearson_r,p_two_sided,q_bh,display/);
  await format.selectOption('png');
  const [png]=await Promise.all([page.waitForEvent('download'),download.click()]);
  const image=await readFile(await png.path()),chartBounds=await svg.boundingBox();
  assert.equal(image.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(image.readUInt32BE(16),Math.round(chartBounds.width));
  assert.equal(image.readUInt32BE(20),Math.round(chartBounds.height));

  const enable=async()=>{
   await ui.locator('#wp-consent-check').check();await ui.locator('#wp-enable').click();
  };
  const workspace='Correlation matrix sample';
  await toolbar.getByRole('button',{name:'Open',exact:true}).click();
  await ui.locator('#wp-name').fill(workspace);
  await enable();
  await toolbar.getByRole('button',{name:'Save',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
  await toolbar.getByRole('button',{name:'New',exact:true}).click();
  await enable();
  await ui.getByText('Actions for '+workspace,{exact:true}).click();
  await ui.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-status').textContent.includes('Workspace restored.'));
  await close.press('Enter');
  await check();
  assert.equal(await width.inputValue(),'504');
  assert.equal(await height.inputValue(),'384');
  assert.equal(await panel.getByLabel('Lock aspect ratio',{exact:true}).isChecked(),true);
  await panel.getByRole('button',{name:'Reset to automatic',exact:true}).click();
  const lowerCell=cells.locator('[data-row="1"][data-column="0"] rect');
  await page.waitForFunction(({element,manualCellWidth})=>element.getBoundingClientRect().width>manualCellWidth,
   {element:await lowerCell.elementHandle(),manualCellWidth});
  await table.waitFor();
  await panel.getByRole('button',{name:'Edit analysis',exact:true}).click();
  const editor=panel.getByRole('complementary',{name:'Edit Correlation Heatmap',exact:true});
  const applyEdit=editor.getByRole('button',{name:'Apply changes',exact:true});
  await applyEdit.waitFor();
  const missing=setup.getByRole('combobox',{name:/^Missing observations/});
  assert.equal(await missing.inputValue(),'pairwise');
  await missing.selectOption('listwise');
  await applyEdit.click();
  await editor.waitFor({state:'hidden'});
  await check();

  await page.evaluate(async()=>{
   const {renderCorrelationHeatmap}=await import('/pyplot/core/correlation-render.mjs');
   const {defaultGraphOptions,defaultPlotFormatting}=await import('/pyplot/core/plot-formatting.mjs');
   const variables=Array.from({length:30},(_,i)=>({label:'Process Temperature Sensor '+(i+1)}));
   const matrix=variables.map(()=>variables.map(()=>({r:1,p:0,q:0,n:10})));
   for(const triangle of ['full','lower']){
    const host=document.createElement('section');
    host.id='correlation-compact-'+triangle;host.style.width='360px';
    document.body.append(host);
    renderCorrelationHeatmap(document,host,{request:{options:{missing:'pairwise'}},result:{variables,matrix,testedPairs:435}},
     {...defaultGraphOptions(),formatting:{...defaultPlotFormatting(true),
      correlation:{triangle,labelAngle:0,cellSize:36,positiveColor:'#777777'}}});
   }
  });
  const compact=page.locator('#correlation-compact-full');
  const denseLabels=compact.locator('[data-role="heatmap-column-headers"] text');
  assert.equal(await denseLabels.count(),30);
  assert.equal(await denseLabels.last().evaluate(node=>node.firstChild.nodeValue),'Process Temperature Sensor 30');
  const scroller=compact.getByRole('region',{name:/Correlation heatmap/});
  await scroller.evaluate(element=>element.scrollTo(180,240));
  await page.waitForFunction(()=>{
   const chart=document.querySelector('#correlation-compact-full');
   return chart.querySelector('[data-role="heatmap-row-headers"]').getAttribute('transform')==='translate(180 0)'&&
    chart.querySelector('[data-role="heatmap-column-headers"]').getAttribute('transform')==='translate(0 240)';
  });
  assert.equal(await compact.locator('[data-row="8"][data-column="8"] > text').getAttribute('fill'),'#000000');
  const lower=page.locator('#correlation-compact-lower');
  await lower.getByRole('region',{name:/Correlation heatmap/}).evaluate(element=>element.scrollTo(180,240));
  await page.waitForFunction(()=>{
   const chart=document.querySelector('#correlation-compact-lower');
   return chart.querySelector('[data-role="heatmap-row-headers"]').getAttribute('transform')==='translate(180 0)'&&
    chart.querySelector('[data-role="heatmap-column-headers"]').getAttribute('transform')==='translate(0 0)';
  });
 }finally{await page.close();}
}

export async function checkCorrelationBubbleMatrix(browser,origin){
 const page=await browser.newPage({viewport:{width:1500,height:1050}});
 page.setDefaultTimeout(20000);
 try{
  const source=await readFile(new URL('../../pyplot/core/workspace-navigation.mjs',import.meta.url),'utf8');
  const variables=['Diameter (mm)','Pressure (bar)','Reverse pressure',...Array.from({length:27},(_,i)=>'Sensor '+(i+1))];
  const rows=Array.from({length:24},(_,i)=>[i%2?'Day':'Night',i,true,2*i,-i,
    ...Array.from({length:27},(_,j)=>(i*(j+3)+i*i)%(11+j))]);
  const body=source.replace("{name:'Passed',type:'boolean'}",["{name:'Passed',type:'boolean'}",
    ...variables.slice(1).map(name=>JSON.stringify({name,type:'number'}))].join(','))
   .replace("[['Day',10.06,true],['Night',9.95,true],['Day',10.12,false],['Night',null,null]]",JSON.stringify(rows));
  assert.notEqual(body,source);
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.fallback():route.abort());
  await page.route('**/pyplot/core/workspace-navigation.mjs',route=>route.fulfill({contentType:'text/javascript',body}));
  await page.addInitScript(()=>{
   const user={id:'synthetic-correlation-bubble-admin'};
   window.UpskillAuth={getUser:()=>user,isConfigured:()=>true,onChange:listener=>listener(user),
    getClient:()=>({rpc:async()=>({data:'administrator'})})};
  });
  await page.goto(origin+'/pyplot/');
  const ui=page.locator('#pyplot-member'),toolbar=ui.locator('.pp-shell-toolbar'),panel=ui.locator('#pp-result-document');
  const close=ui.getByRole('button',{name:'Close all windows',exact:true});
  const menu=name=>ui.locator('.pp-shell-menubar summary').filter({hasText:new RegExp('^'+name+'$')});
  await menu('Data').click();
  await ui.getByRole('link',{name:'Datasets',exact:true}).click();
  await ui.locator('#dm-sample').click();
  await ui.getByText('Worksheets (1)',{exact:true}).waitFor();
  await close.press('Enter');
  await toolbar.locator('summary').filter({hasText:/^Graph$/}).click();
  const command=toolbar.getByRole('button',{name:'Correlation Bubble Matrix',exact:true});
  assert.equal(await command.locator('svg').getAttribute('data-icon'),'correlation-bubble-matrix');
  await command.click();
  const setup=ui.locator('#pp-correlation-bubble-matrix');
  for(const name of variables.slice(0,11))await setup.getByRole('checkbox',{name,exact:true}).check();
  await setup.getByLabel('Group by (optional)',{exact:true}).selectOption({label:'Shift'});
  await setup.getByLabel('Period column (optional)',{exact:true}).selectOption({label:'Shift'});
  await setup.getByLabel('Current worksheet value',{exact:true}).fill('Day');
  await setup.getByLabel('Prior worksheet value',{exact:true}).fill('Night');
  await setup.getByRole('button',{name:'Create Correlation Bubble Matrix',exact:true}).click();
  await setup.getByText('Correlation Bubble Matrix opened in Results.',{exact:true}).waitFor({state:'attached'});
  await setup.waitFor({state:'hidden'});
  const frame=panel.getByRole('region',{name:'Correlation Bubble Matrix chart',exact:true});
  const plot=frame.locator('.js-plotly-plot');
  await plot.locator('.main-svg').first().waitFor();
  const chartState=()=>plot.evaluate(node=>({labels:node.layout.xaxis.ticktext,
   points:node.data[0].x.length,axesSide:node.layout.xaxis.side,colors:node.layout.coloraxis.colorscale,
   direction:node.data[0].marker.color,opacity:node.data[0].marker.opacity}));
  const initial=await chartState();
  assert.equal(initial.points,121);
  assert.deepEqual(initial.labels,variables.slice(0,11));
  assert.equal(initial.direction[1],1);
  assert.equal(initial.direction[2],-1);
  const bubble=plot.locator('.scatterlayer .point').nth(1);
  await bubble.scrollIntoViewIfNeeded();
  const mark=await bubble.boundingBox();
  assert.ok(mark);
  await page.mouse.click(mark.x+mark.width/2,mark.y+mark.height/2);
  await panel.locator('output.pp-note').filter({hasText:/Diameter \(mm\) × Pressure \(bar\): r = 1/}).waitFor();
  await panel.getByRole('button',{name:'Inspect selected pair',exact:true}).click();
  await panel.getByText('24 eligible worksheet rows.',{exact:true}).waitFor();
  await panel.locator('.pp-correlation-drilldown .main-svg').first().waitFor();
  await panel.getByRole('button',{name:'Close pair scatterplot',exact:true}).click();
  await panel.getByRole('button',{name:'Show data summary',exact:true}).click();
  assert.equal(await panel.getByRole('table',{name:'Pearson correlation pairs'}).locator('tbody tr').count(),1);
  await panel.getByText('Export chart',{exact:true}).click();
  await panel.getByLabel('Export format',{exact:true}).selectOption({label:'Selected pairs CSV'});
  const [selectedCsv]=await Promise.all([page.waitForEvent('download'),panel.getByRole('button',{name:'Download',exact:true}).click()]);
  const selectedRows=(await readFile(await selectedCsv.path(),'utf8')).trim().split('\n');
  assert.equal(selectedRows.length,2);
  assert.match(selectedRows[1],/^pooled,"Pooled","Diameter \(mm\)","Pressure \(bar\)",24,1/);
  await panel.getByText('Export chart',{exact:true}).click();
  await panel.getByRole('button',{name:'Hide data summary',exact:true}).click();
  await panel.getByRole('button',{name:'Clear pair selection',exact:true}).click();
  await plot.evaluate(node=>node.emit('plotly_selected',{points:[1,11,2].map(pointIndex=>({pointIndex}))}));
  await panel.getByText('2 unique pairs selected.',{exact:true}).waitFor();
  await panel.getByRole('button',{name:'Show data summary',exact:true}).click();
  assert.equal(await panel.getByRole('table',{name:'Pearson correlation pairs'}).locator('tbody tr').count(),2);
  await panel.getByRole('button',{name:'Hide data summary',exact:true}).click();
  await panel.getByRole('button',{name:'Clear pair selection',exact:true}).click();
  await frame.hover();
  await plot.locator('.modebar-btn[data-title="Zoom in"]').click();
  await page.waitForFunction(()=>{
   const [lo,hi]=document.querySelector('.pp-correlation-bubbles .js-plotly-plot')._fullLayout.xaxis.range;
   return hi-lo<11;
  });
  for(const title of ['Pan','Box Select','Lasso Select','Reset axes'])
   await plot.locator('.modebar-btn[data-title="'+title+'"]').click();
  await panel.getByText('Chart size',{exact:true}).click();
  const width=panel.getByLabel('Width (px)',{exact:true}),height=panel.getByLabel('Height (px)',{exact:true});
  await width.fill('640');
  await panel.getByLabel('Aspect ratio',{exact:true}).selectOption({label:'4:3 Classic'});
  await panel.getByRole('button',{name:'Apply size',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.pp-correlation-bubbles .js-plotly-plot')._fullLayout.width===640);
  const handle=panel.getByRole('button',{name:'Resize chart'});
  await handle.scrollIntoViewIfNeeded();
  const corner=await handle.boundingBox(),x=corner.x+corner.width/2,y=corner.y+corner.height/2;
  await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+80,y+60,{steps:5});await page.mouse.up();
  await panel.getByText('Chart size 720 × 540 px.',{exact:true}).waitFor();
  await panel.getByRole('button',{name:'Graph Options',exact:true}).click();
  const inspector=ui.getByRole('complementary',{name:'Graph Options'});
  await inspector.getByText('Bubble matrix display and filters',{exact:true}).click();
  await inspector.getByLabel('Show correlation coefficients',{exact:true}).check();
  await inspector.getByLabel('Show p-values in matrix',{exact:true}).check();
  await inspector.getByLabel('Significance measure',{exact:true}).selectOption('bh');
  await inspector.getByLabel('Maximum p-value or q-value',{exact:true}).fill('0.05');
  await inspector.getByLabel('Minimum absolute correlation |r|',{exact:true}).fill('0.8');
  await inspector.getByLabel('Filtered bubbles',{exact:true}).selectOption('fade');
  await inspector.getByLabel('Positive correlation color',{exact:true}).fill('#123456');
  await inspector.getByLabel('Matrix layout',{exact:true}).selectOption('lower');
  await inspector.getByLabel('Show diagonal',{exact:true}).uncheck();
  await inspector.getByRole('button',{name:'Apply graph options',exact:true}).click();
  await inspector.getByRole('button',{name:'Close Graph Options',exact:true}).click();
  const check=async()=>{
   await plot.locator('.annotation-text').filter({hasText:/q 0/}).first().waitFor();
   const info=await chartState();
   assert.equal(info.points,55);
   assert.equal(info.axesSide,'bottom');
   assert.equal(info.colors.at(-1)[1],'#123456');
   assert.ok(info.opacity.some(value=>value<.3));
  };
  await check();
  await panel.getByRole('button',{name:'Show data summary',exact:true}).click();
  const table=panel.getByRole('table',{name:'Pearson correlation pairs'});
  await panel.getByLabel('Sort pairs',{exact:true}).selectOption({label:'Smallest adjusted q-value'});
  assert.equal(await table.locator('tbody tr').count(),55);
  await panel.getByLabel('Show matching pairs only',{exact:true}).check();
  assert.ok((await table.locator('tbody tr').count())<55);
  await panel.getByText('Export chart',{exact:true}).click();
  const format=panel.getByRole('combobox',{name:'Export format'}),download=panel.getByRole('button',{name:'Download',exact:true});
  for(const extension of ['csv','svg','png']){
   await format.selectOption(extension);
   const [file]=await Promise.all([page.waitForEvent('download'),download.click()]);
   const result=await readFile(await file.path());
   if(extension==='csv')assert.match(result.toString(),/variable_1,variable_2,n,pearson_r,p_two_sided,q_bh,display/);
   if(extension==='svg')assert.match(result.toString(),/Bubble area/);
   if(extension==='png')assert.equal(result.readUInt32BE(16),720);
  }
  await panel.getByText('Image export options',{exact:true}).click();
  await panel.getByLabel('Export legend',{exact:true}).selectOption('hide');
  await panel.getByRole('button',{name:'Apply image export options',exact:true}).click();
  await format.selectOption('svg');
  const [withoutLegend]=await Promise.all([page.waitForEvent('download'),download.click()]);
  const exportedSvg=await readFile(await withoutLegend.path(),'utf8');
  assert.equal(exportedSvg.includes('Bubble area'),false,'The bubble size key is excluded');
  assert.equal(/class="[^"]*\bcolorbar\b/.test(exportedSvg),false,'The correlation colorbar is excluded');
  await plot.locator('.annotation-text').filter({hasText:'Bubble area |r|'}).waitFor();
  const enable=async()=>{await ui.locator('#wp-consent-check').check();await ui.locator('#wp-enable').click();};
  await toolbar.getByRole('button',{name:'Open',exact:true}).click();
  await ui.locator('#wp-name').fill('Saved correlation bubble matrix');
  await enable();
  await toolbar.getByRole('button',{name:'Save',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
  await toolbar.getByRole('button',{name:'New',exact:true}).click();await enable();
  await ui.getByText('Actions for Saved correlation bubble matrix',{exact:true}).click();
  await ui.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-status').textContent.includes('Workspace restored.'));
  await close.press('Enter');
  await check();
  if(!await width.isVisible())await panel.getByText('Chart size',{exact:true}).click();
  assert.equal(await width.inputValue(),'720');
  assert.equal(await height.inputValue(),'540');
  assert.equal(await panel.getByLabel('Lock aspect ratio',{exact:true}).isChecked(),true);
  await panel.getByRole('button',{name:'Edit analysis',exact:true}).click();
  const editor=panel.getByRole('complementary',{name:'Edit Correlation Bubble Matrix',exact:true});
  for(const name of variables.slice(11))await editor.getByRole('checkbox',{name,exact:true}).check();
  await editor.getByRole('combobox',{name:/Missing observations/}).selectOption('listwise');
  await editor.getByRole('button',{name:'Apply changes',exact:true}).click();
  await editor.waitFor({state:'hidden'});
  await page.waitForFunction(()=>document.querySelector('.pp-correlation-bubbles .js-plotly-plot')?.data?.[0]?.x.length===435);
  assert.deepEqual((await chartState()).labels,variables);
  const view=panel.getByLabel('Correlation view',{exact:true});
  await view.selectOption({label:'Group: Day'});
  await plot.locator('.main-svg').first().waitFor();
  assert.match(await plot.evaluate(node=>node.data[0].customdata[0]),/n = 12.*Day/);
  await view.selectOption({label:'Current vs. Prior'});
  await panel.getByText(/Current Day in the lower triangle. Prior Night in the upper triangle/).waitFor();
  await plot.locator('.main-svg').first().waitFor();
  const comparison=await plot.evaluate(node=>node.data[0].customdata);
  assert.equal(comparison.length,870);
  assert.match(comparison[0],/Day$/);
  assert.match(comparison.at(-1),/Night$/);
  await panel.getByLabel('Lock aspect ratio',{exact:true}).uncheck();
  await width.fill('360');await height.fill('240');
  await panel.getByRole('button',{name:'Apply size',exact:true}).click();
  const scroller=frame.getByRole('region',{name:'Scrollable correlation matrix'});
  await page.waitForFunction(()=>document.querySelector('.pp-correlation-bubble-viewport')?.clientWidth<=360);
  assert.ok(await scroller.evaluate(node=>node.scrollHeight>node.clientHeight&&node.scrollWidth>node.clientWidth));
  assert.ok(await plot.evaluate(node=>{
   const labels=[...node.querySelectorAll('.ytick text')].map(tick=>tick.getBoundingClientRect());
   return labels.length===30&&labels.slice(1).every((label,index)=>label.top>=labels[index].bottom);
  }));
  await toolbar.getByRole('button',{name:'Save',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
  await toolbar.getByRole('button',{name:'New',exact:true}).click();await enable();
  await ui.getByText('Actions for Saved correlation bubble matrix',{exact:true}).click();
  await ui.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-status').textContent.includes('Workspace restored.'));
  await close.press('Enter');
  assert.equal(await view.inputValue(),'comparison');
 }finally{await page.close();}
}
