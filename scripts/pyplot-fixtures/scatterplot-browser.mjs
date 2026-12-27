import assert from 'node:assert/strict';
import {checkThemePresets} from './theme-presets-browser.mjs';
import {readFile} from 'node:fs/promises';

export async function checkBarChart(browser,origin){
 const page=await browser.newPage({viewport:{width:1440,height:920}});
 page.setDefaultTimeout(20000);
 try{
  const input=await readFile(new URL('../../pyplot/core/workspace-navigation.mjs',import.meta.url),'utf8');
  const rows=[
   ['Clothing',14,true,'ActiveWear',10],['Clothing',17,true,'Dresses',14],['Clothing',25,false,'Jackets',20],
   ['Shoes',18,true,'Sandals',15],['Shoes',27,true,'Sneakers',24],['Shoes',13,false,'Boots',15],
   ['Accessories',25,true,'Jewelry',22],['Accessories',19,false,'Belts',16],['Accessories',23,false,'Bags',19],
  ];
  const sample=input.replace("{name:'Passed',type:'boolean'}","{name:'Passed',type:'boolean'},{name:'Product',type:'text'},{name:'Last period',type:'number'}")
   .replace("[['Day',10.06,true],['Night',9.95,true],['Day',10.12,false],['Night',null,null]]",JSON.stringify(rows));
  assert.notEqual(input,sample);
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.fallback():route.abort());
  await page.route('**/pyplot/core/workspace-navigation.mjs',route=>route.fulfill({contentType:'text/javascript',body:sample}));
  await page.addInitScript(()=>{
   const user={id:'synthetic-bar-admin'};
   window.UpskillAuth={getUser:()=>user,isConfigured:()=>true,onChange:listener=>listener(user),
    getClient:()=>({rpc:async()=>({data:'administrator'})})};
  });
  await page.goto(origin+'/pyplot/');
  const ui=page.locator('#pyplot-member'),toolbar=ui.locator('.pp-shell-toolbar');
  const menu=label=>ui.locator('.pp-shell-menubar summary').filter({hasText:new RegExp('^'+label+'$')});
  const close=()=>ui.getByRole('button',{name:'Close all windows',exact:true}).press('Enter');
  await menu('Data').click();
  await ui.getByRole('link',{name:'Datasets',exact:true}).click();
  await ui.locator('#dm-sample').click();
  await ui.getByText('Worksheets (1)',{exact:true}).waitFor();
  await close();
  const graph=menu('Graph');await graph.click();
  const family=graph.locator('..').locator('summary').filter({hasText:/^Comparison Analysis$/});
  await family.click();
  const command=family.locator('..').getByRole('button',{name:'Bar Chart',exact:true});
  assert.equal(await command.locator('svg').getAttribute('data-icon'),'bar-chart');
  await command.click();
  const setup=ui.locator('#pp-bar-chart');
  await setup.getByLabel('Group by',{exact:true}).selectOption({label:'Shift'});
  await setup.getByLabel('Then by',{exact:true}).selectOption({label:'Product'});
  await setup.getByLabel('Value column',{exact:true}).selectOption({label:'Diameter (mm)'});
  await setup.getByText('Choose and order categories',{exact:true}).click();
  await setup.getByRole('button',{name:'Load categories',exact:true}).click();
  await setup.getByText('9 categories. Order applies within each group.',{exact:true}).waitFor({timeout:5000}).catch(async error=>{
   throw new Error('Loading Bar Chart categories: '+(await setup.getByRole('status').allTextContents()).join(' / '),{cause:error});
  });
  await setup.getByLabel('Clothing / Jackets',{exact:true}).uncheck();
  await setup.getByRole('button',{name:'Move Clothing / Dresses up',exact:true}).click();
  assert.match(await setup.locator('.pp-bar-category-list li').first().innerText(),/Dresses/);
  await setup.getByRole('button',{name:'Create Bar Chart',exact:true}).click();
  await setup.getByText('Bar Chart opened in Results.',{exact:true}).waitFor({state:'attached'});
  await setup.waitFor({state:'hidden'});
  const result=ui.locator('#pp-result-document'),chart=result.locator('.pp-bar-figure');
  await chart.getByText('Clothing',{exact:true}).last().waitFor();
  await result.getByRole('button',{name:'Graph Options',exact:true}).click();
  const inspector=ui.getByRole('complementary',{name:'Graph Options'});
  await inspector.getByText('Bar layout and appearance',{exact:true}).click();
  await inspector.getByLabel('Bar orientation',{exact:true}).selectOption('horizontal');
  await inspector.getByLabel('Data labels',{exact:true}).selectOption('outside');
  await inspector.getByRole('button',{name:'Apply graph options',exact:true}).click();
  await page.waitForFunction(()=>{
   const traces=document.querySelector('.pp-bar-figure')?.data;
   return traces?.length===3&&traces.every(trace=>trace.orientation==='h'&&trace.textposition==='outside');
  });
  const zonesAreSeparate=()=>page.waitForFunction(()=>{
   const chart=document.querySelector('.pp-bar-figure');
   const annotations=[...chart.querySelectorAll('.annotation-text')];
   const title=annotations.find(node=>node.textContent==='Shift / Product');
   const parent=annotations.find(node=>node.textContent==='Clothing');
   const tick=[...chart.querySelectorAll('.ytick text')].find(node=>node.textContent==='ActiveWear');
   if(!title||!parent||!tick)return false;
   return title.getBoundingClientRect().right<parent.getBoundingClientRect().left&&
    parent.getBoundingClientRect().right<tick.getBoundingClientRect().left;
  });
  await zonesAreSeparate();
  await chart.getByText('Jackets',{exact:true}).waitFor({state:'hidden'});
  await result.getByRole('button',{name:'Show data summary',exact:true}).click();
  await result.getByRole('table',{name:'Bar Chart summary'}).getByText('Sneakers',{exact:true}).waitFor();
  const apply=()=>inspector.getByRole('button',{name:'Apply graph options',exact:true}).click();
  const edit=()=>inspector.getByRole('button',{name:'Edit Bar Chart data',exact:true}).click();
  const editor=result.getByRole('complementary',{name:'Edit Bar Chart',exact:true});
  const calculate=async()=>{
   await editor.getByRole('button',{name:'Apply changes',exact:true}).click();
   await editor.waitFor({state:'hidden'});
   if(!(await inspector.isVisible()))await result.getByRole('button',{name:'Graph Options',exact:true}).click();
   if(!(await inspector.getByLabel('Bar layout',{exact:true}).isVisible()))
    await inspector.getByText('Bar layout and appearance',{exact:true}).click();
  };
  const groupColor=name=>inspector.getByRole('group',{name,exact:true}).getByLabel('Group fill color',{exact:true});
  await groupColor('Shoes').fill('#227744');
  await apply();
  await edit();
  const barSections=editor.getByRole('navigation',{name:'Analysis settings'});
  await barSections.getByRole('button',{name:'Categories and ordering',exact:true}).press('Enter');
  assert.equal(await setup.getByLabel('Data layout',{exact:true}).isVisible(),false);
  await setup.getByLabel('Filter categories or series',{exact:true}).fill('Clothing');
  await calculate();
  await groupColor('Clothing').fill('#884488');
  await apply();
  await edit();
  await setup.getByLabel('Filter categories or series',{exact:true}).fill('');
  await calculate();
  assert.equal(await groupColor('Shoes').inputValue(),'#227744');
  assert.equal(await groupColor('Clothing').inputValue(),'#884488');
  await edit();
  await setup.getByText('Choose and order categories',{exact:true}).click();
  await setup.getByRole('button',{name:'Load categories',exact:true}).click();
  assert.equal(await setup.getByLabel('Clothing / Jackets',{exact:true}).isChecked(),false);
  assert.match(await setup.locator('.pp-bar-category-list li').first().innerText(),/Dresses/);
  await setup.getByLabel('Data layout',{exact:true}).selectOption('columns');
  await setup.getByLabel('Value columns',{exact:true}).selectOption([{label:'Diameter (mm)'},{label:'Last period'}]);
  await calculate();
  await result.getByText('View contributing rows',{exact:true}).click();
  await result.getByLabel('Bar',{exact:true}).selectOption({label:'Clothing / ActiveWear / Diameter (mm)'});
  await result.getByRole('button',{name:'Show source rows',exact:true}).click();
  await result.getByRole('table',{name:'Clothing / ActiveWear / Diameter (mm)'}).getByRole('cell',{name:'14',exact:true}).waitFor();
  await inspector.getByLabel('Baseline series',{exact:true}).selectOption({label:'Last period'});
  await inspector.getByLabel('Baseline display',{exact:true}).selectOption('percent');
  await apply();
  await page.waitForFunction(()=>document.querySelector('.pp-bar-figure')?.data.some(trace=>
   trace.name==='Diameter (mm)'&&trace.x.some(value=>Math.abs(value-40)<1e-9)));
  await inspector.getByLabel('Baseline display',{exact:true}).selectOption('none');
  await inspector.getByText('Reference lines and target bands',{exact:true}).click();
  await inspector.getByRole('button',{name:'Add reference line',exact:true}).click();
  await inspector.getByRole('group',{name:'Reference line 1'}).getByLabel('Position').fill('21');
  await inspector.getByRole('group',{name:'Reference line 1'}).getByLabel('Label',{exact:true}).fill('Target output');
  await inspector.getByRole('button',{name:'Add target band',exact:true}).click();
  await inspector.getByRole('group',{name:'Target band 2'}).getByLabel('From').fill('15');
  await inspector.getByRole('group',{name:'Target band 2'}).getByLabel('To').fill('20');
  await apply();
  await chart.getByText('Target output',{exact:true}).waitFor();
  for(const [mode,expected] of [['stack','relative'],['percent','relative'],['grid','group']]){
   await inspector.getByLabel('Bar layout',{exact:true}).selectOption(mode);
   if(mode==='stack'){
    await inspector.getByLabel('Show stack totals',{exact:true}).check();
    await inspector.getByLabel('Data label decimal places',{exact:true}).fill('2');
    await inspector.getByLabel('Data label content',{exact:true}).selectOption('both');
   }
   await apply();
   await page.waitForFunction(expected=>document.querySelector('.pp-bar-figure')?._fullLayout?.barmode===expected,expected);
   if(mode!=='grid'){
    await chart.getByText('Total: 24.00',{exact:true}).waitFor();
    await page.waitForFunction(()=>document.querySelector('.pp-bar-figure')?.data.some(trace=>trace.text?.includes('14.00 (58.33%)')));
   }
  }
  await result.getByLabel('Displayed bar group',{exact:true}).selectOption({label:'Last period'});
  await chart.getByText('Last period · Selected',{exact:true}).waitFor();
  await inspector.locator('select[aria-labelledby="pp-result-option-bar-scope"]').selectOption('selected');
  await inspector.getByLabel('Share value axis across panels',{exact:true}).uncheck();
  const selectedGroup=inspector.getByRole('group',{name:'Last period',exact:true});
  await selectedGroup.getByLabel('Group value axis minimum',{exact:true}).fill('0');
  await selectedGroup.getByLabel('Group value axis maximum',{exact:true}).fill('35');
  await selectedGroup.getByLabel('Group border width',{exact:true}).fill('3');
  await apply();
  await page.waitForFunction(()=>{
   const chart=document.querySelector('.pp-bar-figure');
   return chart?.layout?.xaxis2?.range?.[1]===35&&chart?.data?.[1]?.marker.line.width===3;
  });
  await selectedGroup.getByRole('button',{name:'Reset group style'}).click();
  await apply();
  await page.waitForFunction(()=>document.querySelector('.pp-bar-figure')?.data?.[1]?.marker.line.width===0);
  await result.getByRole('button',{name:'Open Last period',exact:true}).click();
  await result.getByRole('button',{name:'Show all panels'}).waitFor();
  await result.getByRole('button',{name:'Show all panels'}).click();
  await chart.getByText('Last period · Selected',{exact:true}).waitFor();
  await result.getByText('Chart size',{exact:true}).click();
  await result.getByLabel('Width (px)',{exact:true}).fill('720');
  await result.getByLabel('Height (px)',{exact:true}).fill('500');
  await result.getByRole('button',{name:'Apply size',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.pp-bar-figure')?.layout?.width===720&&
   document.querySelector('.pp-bar-figure')?.layout?.height===500);
  const handle=result.getByRole('button',{name:'Resize chart',exact:true});
  await handle.scrollIntoViewIfNeeded();
  const grip=await handle.boundingBox();
  await page.mouse.move(grip.x+grip.width/2,grip.y+grip.height/2);
  await page.mouse.down();
  await page.mouse.move(grip.x+grip.width/2+45,grip.y+grip.height/2+35,{steps:6});
  await page.mouse.up();
  await page.waitForFunction(()=>document.querySelector('.pp-bar-figure')?.layout?.width===765&&
   document.querySelector('.pp-bar-figure')?.layout?.height===535);
  await result.getByText('Axis bounds',{exact:true}).click();
  const bounds=result.locator('.pp-chart-axis-options');
  await bounds.getByLabel('Value axis minimum',{exact:true}).fill('0');
  await bounds.getByLabel('Value axis maximum',{exact:true}).fill('38');
  await bounds.getByRole('button',{name:'Apply axis bounds',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.pp-bar-figure')?.layout?.xaxis?.range?.[1]===38);
  const adaptivePanel=inspector.getByText('Ticks and labels',{exact:true});
  await adaptivePanel.click();
  const tickInterval=inspector.getByLabel('Horizontal tick interval',{exact:true});
  const labelDisplay=inspector.getByLabel('Axis label display',{exact:true});
  const legendVisibility=inspector.getByLabel('Legend visibility',{exact:true});
  assert.equal(await tickInterval.inputValue(),'');
  assert.equal(await labelDisplay.inputValue(),'auto');
  assert.equal(await legendVisibility.inputValue(),'auto');
  await tickInterval.fill('5');
  await inspector.getByLabel('Tick decimal places',{exact:true}).fill('1');
  await labelDisplay.selectOption('hide');
  await legendVisibility.selectOption('hide');
  await apply();
  const manualFormatting=()=>page.waitForFunction(()=>{
   const layout=document.querySelector('.pp-bar-figure')?.layout;
   return layout?.xaxis?.dtick===5&&layout.xaxis.tickformat==='.1f'&&layout.yaxis?.showticklabels===false&&layout.showlegend===false;
  });
  await manualFormatting();
  await result.locator('summary').filter({hasText:/^Export chart$/}).click();
  const download=async format=>{
   await result.getByLabel('Export format',{exact:true}).selectOption(format);
   const [file]=await Promise.all([page.waitForEvent('download'),result.getByRole('button',{name:'Download',exact:true}).click()]);
   return readFile(await file.path());
  };
  assert.match((await download('csv')).toString(),/Sneakers/);
  const png=await download('png');
  assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[765,535]);
  const panelOptions=inspector.getByText('Panel layout',{exact:true});
  await panelOptions.click();
  await inspector.getByLabel('Grid column limit',{exact:true}).fill('1');
  await inspector.getByLabel('Panel spacing (px)',{exact:true}).fill('22');
  await apply();
  await page.waitForFunction(()=>{
   const layout=document.querySelector('.pp-bar-figure')?.layout;
   return layout?.yaxis?.domain?.[0]>layout?.yaxis2?.domain?.[0];
  });
  await result.getByText('Image export options',{exact:true}).click();
  await result.getByLabel('Export width (px)',{exact:true}).fill('600');
  await result.getByLabel('Export height (px)',{exact:true}).fill('420');
  await result.getByLabel('Raster resolution multiplier',{exact:true}).fill('2');
  await result.getByLabel('Export background',{exact:true}).selectOption('white');
  await result.getByLabel('Export legend',{exact:true}).selectOption('include');
  await result.getByLabel('Export summary',{exact:true}).selectOption('include');
  await result.getByRole('button',{name:'Apply image export options',exact:true}).click();
  const customized=await download('png');
  assert.deepEqual([customized.readUInt32BE(16),customized.readUInt32BE(20)],[1200,840]);
  const svg=(await download('svg')).toString();
  assert.match(svg,/<svg[^>]*width="600" height="420"/);
  assert.match(svg,/Data summary/);
  assert.match(svg,/data-chart-legend/);
  const enable=async()=>{await ui.locator('#wp-consent-check').check();await ui.locator('#wp-enable').click();};
  await toolbar.getByRole('button',{name:'Open',exact:true}).click();
  await ui.locator('#wp-name').fill('Saved nested bars');
  await enable();
  await toolbar.getByRole('button',{name:'Save',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
  await toolbar.getByRole('button',{name:'New',exact:true}).click();
  await enable();
  await ui.getByText('Actions for Saved nested bars',{exact:true}).click();
  await ui.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-status').textContent.includes('Project restored.'));
  await close();
  await chart.getByText('Last period · Selected',{exact:true}).waitFor();
  await result.getByRole('table',{name:'Bar Chart summary'}).waitFor();
  await page.waitForFunction(()=>document.querySelector('.pp-bar-figure')?.data.some(trace=>trace.text?.includes('14.00 (58.33%)')));
  await page.waitForFunction(()=>document.querySelector('.pp-bar-figure')?.layout?.width===765&&
   document.querySelector('.pp-bar-figure')?.layout?.height===535&&
   document.querySelector('.pp-bar-figure')?.layout?.xaxis?.range?.[1]===38);
  await manualFormatting();
  assert.equal(await result.getByLabel('Export width (px)',{exact:true}).inputValue(),'600');
  if(!(await inspector.isVisible()))await result.getByRole('button',{name:'Graph Options',exact:true}).click();
  const presetDetails=inspector.getByText('Formatting presets',{exact:true});
  await presetDetails.click();
  const preset=inspector.getByLabel('Formatting preset',{exact:true});
  await preset.selectOption({label:'Report'});
  await inspector.getByLabel('New preset name',{exact:true}).fill('Team report');
  await inspector.getByRole('button',{name:'Save formatting preset',exact:true}).click();
  await inspector.getByText('Formatting preset saved.',{exact:true}).waitFor();
  await preset.selectOption({label:'Auto'});
  await preset.selectOption({label:'Team report'});
  assert.equal(await inspector.getByLabel('Axis thousands separators',{exact:true}).inputValue(),'grouped');
  const beforeReset=(await download('csv')).toString();
  await inspector.getByRole('button',{name:'Reset all formatting to Auto',exact:true}).click();
  await inspector.getByText('Chart formatting is back to Auto.',{exact:true}).waitFor();
  if(!(await legendVisibility.isVisible()))await adaptivePanel.click();
  assert.equal(await labelDisplay.inputValue(),'auto');
  assert.equal(await legendVisibility.inputValue(),'auto');
  assert.equal((await download('csv')).toString(),beforeReset);
  const appearance=inspector.getByText('Bar layout and appearance',{exact:true});
  if(!(await inspector.getByLabel('Bar layout',{exact:true}).isVisible()))await appearance.click();
  await inspector.getByLabel('Bar layout',{exact:true}).selectOption('group');
  await inspector.getByLabel('Axis label display',{exact:true}).selectOption('all');
  await apply();
  const sizeDetails=result.getByText('Chart size',{exact:true});
  const width=result.getByLabel('Width (px)',{exact:true});
  if(!(await width.isVisible()))await sizeDetails.click();
  const size=async value=>{
   await width.fill(String(value));
   await result.getByLabel('Height (px)',{exact:true}).fill('520');
   await result.getByRole('button',{name:'Apply size',exact:true}).click();
  };
  const angleAt=(width,angle)=>page.waitForFunction(({width,angle})=>{
   const layout=document.querySelector('.pp-bar-figure')?._fullLayout;
   return layout?.width===width&&layout.xaxis.tickangle===angle&&layout.xaxis.ticktext.includes('ActiveWear');
  },{width,angle});
  await size(1050);
  await angleAt(1050,0);
  await size(420);
  await angleAt(420,90);
  const axes=inspector.getByText('Axes and reference line',{exact:true});
  const labelAngle=inspector.getByLabel('Horizontal tick labels',{exact:true});
  if(!(await labelAngle.isVisible()))await axes.click();
  await labelAngle.selectOption('45');
  await apply();
  await angleAt(420,45);
  await labelAngle.selectOption('');
  await apply();
  await angleAt(420,90);
 }finally{await page.close();}
}

export async function checkSimpleRegression(browser,origin){
 const page=await browser.newPage({viewport:{width:1440,height:920}});
 page.setDefaultTimeout(20000);
 try{
  const source=await readFile(new URL('../../pyplot/core/workspace-navigation.mjs',import.meta.url),'utf8');
  const rows=Array.from({length:32},(_,i)=>[i<16?'Day':'Night',20+(i%16),true,12+(i<16?2.5:1.25)*(i%16)+Math.sin(i)*2]);
  const fixture=source.replace("{name:'Passed',type:'boolean'}","{name:'Passed',type:'boolean'},{name:'Pressure',type:'number'}")
   .replace("[['Day',10.06,true],['Night',9.95,true],['Day',10.12,false],['Night',null,null]]",JSON.stringify(rows));
  assert.notEqual(source,fixture);
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.fallback():route.abort());
  await page.route('**/pyplot/core/workspace-navigation.mjs',route=>route.fulfill({contentType:'text/javascript',body:fixture}));
  await page.addInitScript(()=>{
   const user={id:'synthetic-regression-admin'};
   window.UpskillAuth={getUser:()=>user,isConfigured:()=>true,onChange:listener=>listener(user),
    getClient:()=>({rpc:async()=>({data:'administrator'})})};
  });
  await page.goto(origin+'/pyplot/');
  const ui=page.locator('#pyplot-member'),toolbar=ui.locator('.pp-shell-toolbar');
  const menu=label=>ui.locator('.pp-shell-menubar summary').filter({hasText:new RegExp('^'+label+'$')});
  const close=()=>ui.getByRole('button',{name:'Close all windows',exact:true}).press('Enter');
  await menu('Data').click();
  await ui.getByRole('link',{name:'Datasets',exact:true}).click();
  await ui.locator('#dm-sample').click();
  await ui.getByText('Worksheets (1)',{exact:true}).waitFor();
  await close();
  const graph=menu('Graph');await graph.click();
  const family=graph.locator('..').locator('summary').filter({hasText:/^Relationship Analysis$/});
  await family.click();
  const command=family.locator('..').getByRole('button',{name:'Simple Linear Regression',exact:true});
  assert.equal(await command.locator('svg').getAttribute('data-icon'),'regression');
  await command.click();
  const setup=ui.locator('#pp-scatterplot');
  await setup.locator('select[name="x"]').selectOption({label:'Diameter (mm)'});
  await setup.locator('select[name="y"]').selectOption({label:'Pressure'});
  await setup.locator('select[name="category"]').selectOption({label:'Shift'});
  await setup.getByLabel('Regression scope',{exact:true}).selectOption('category');
  await setup.getByLabel('Regression intervals',{exact:true}).selectOption('both');
  await setup.getByRole('button',{name:'Fit simple linear regression'}).click();
  await setup.getByText('Simple Linear Regression opened in Results.',{exact:true}).waitFor({state:'attached'}).catch(async error=>{
   throw new Error('Simple linear regression status: '+await setup.getByRole('status').textContent(),{cause:error});
  });
  await setup.waitFor({state:'hidden'});
  const result=ui.locator('#pp-result-document'),diagnostics=result.locator('.pp-regression-residuals');
  await diagnostics.getByText('Residuals versus observation order',{exact:true}).waitFor();
  const waitFits=(ci,pi,fits)=>page.waitForFunction(({ci,pi,fits})=>{
   const data=document.querySelector('#pp-result-document .pp-result-plot')?.data??[];
   return data.filter(trace=>trace.name?.includes('confidence interval')).length===ci&&
     data.filter(trace=>trace.name?.includes('prediction interval')).length===pi&&
     data.filter(trace=>trace.name?.includes('linear fit')).length===fits;
  },{ci,pi,fits});
  await waitFits(2,2,2);
  await result.getByRole('button',{name:'Show regression summary',exact:true}).click();
  const report=result.locator('.pp-ols-report');
  await report.getByRole('heading',{name:'OLS Regression Results',exact:true}).waitFor();
  await result.getByRole('table',{name:'Analysis of variance'}).first().waitFor();
  assert.equal(await result.getByRole('table',{name:'Analysis of variance'}).count(),2);
  assert.deepEqual(await report.locator('.pp-ols-model h5').allTextContents(),['Day','Night']);
  await result.getByRole('button',{name:'Graph Options',exact:true}).click();
  const inspector=ui.getByRole('complementary',{name:'Graph Options'});
  for(const [value,ci,pi] of [['confidence',2,0],['prediction',0,2],['both',2,2]]){
   await inspector.getByText('Trendlines',{exact:true}).click();
   await inspector.getByLabel('Regression intervals',{exact:true}).selectOption(value);
   await inspector.getByRole('button',{name:'Apply graph options',exact:true}).click();
   await waitFits(ci,pi,2);
   await inspector.getByText('Graph options applied.',{exact:true}).waitFor();
   const trendlines=inspector.getByText('Trendlines',{exact:true}).locator('..');
   if(await trendlines.getAttribute('open')!==null)await trendlines.locator('summary').click();
  }
  await inspector.getByText('Trendlines',{exact:true}).click();
  await inspector.getByLabel('Trendline scope',{exact:true}).selectOption('all');
  await inspector.getByLabel('Interval confidence level (%)',{exact:true}).fill('90');
  await inspector.getByRole('button',{name:'Apply graph options',exact:true}).click();
  await waitFits(1,1,1);
  await result.getByRole('table',{name:'90% coefficient confidence intervals',exact:true}).waitFor();
  await inspector.getByLabel('Trendline scope',{exact:true}).selectOption('category');
  await inspector.getByRole('button',{name:'Apply graph options',exact:true}).click();
  await waitFits(2,2,2);
  await inspector.getByText('Regression and residual styling',{exact:true}).click();
  await inspector.getByLabel('Fitted line color',{exact:true}).fill('#82487c');
  await inspector.getByLabel('Plot standardized residuals',{exact:true}).check();
  await inspector.getByLabel('Residual probability view',{exact:true}).selectOption('qq');
  await inspector.getByLabel('Residual probability 95% band',{exact:true}).selectOption('reference');
  await inspector.getByRole('button',{name:'Apply graph options',exact:true}).click();
  await diagnostics.getByText('Standardized residual',{exact:true}).first().waitFor();
  await diagnostics.getByText('Residual Q–Q plot',{exact:true}).waitFor();
  await result.getByText('95% pointwise normal residual reference band',{exact:true}).waitFor();
  await inspector.getByLabel('Theme preset',{exact:true}).selectOption('dark-analytics');
  await inspector.getByLabel('Series palette',{exact:true}).selectOption('earth-tones');
  await inspector.getByLabel('Plot color',{exact:true}).fill('#183042');
  await inspector.getByRole('button',{name:'Apply graph options',exact:true}).click();
  const reportColors=()=>report.evaluate(node=>[
   getComputedStyle(node).backgroundColor,
   getComputedStyle(node.querySelector('.pp-ols-header')).backgroundColor,
   getComputedStyle(node.querySelector('.pp-ols-model-header')).backgroundColor,
  ]);
  const darkColors=['rgb(17, 24, 36)','rgb(88, 110, 56)','rgb(24, 48, 66)'];
  assert.deepEqual(await reportColors(),darkColors);
  await result.locator('summary').filter({hasText:/^Export chart$/}).click();
  const exportAs=async(value)=>{
   await result.getByLabel('Export format',{exact:true}).selectOption(value);
   const [download]=await Promise.all([page.waitForEvent('download'),result.getByRole('button',{name:'Download',exact:true}).click()]);
   return readFile(await download.path(),'utf8');
  };
  const summary=await exportAs('regression-report');
  assert.match(summary,/Separate models by group/);
  assert.match(summary,/Durbin–Watson/);
  assert.equal((await exportAs('regression-residuals')).trim().split('\r\n').length,33);
  assert.match(await exportAs('regression-diagnostics'),/Residuals versus observation order/);
  const enable=async()=>{await ui.locator('#wp-consent-check').check();await ui.locator('#wp-enable').click();};
  await toolbar.getByRole('button',{name:'Open',exact:true}).click();
  await ui.locator('#wp-name').fill('Saved simple regression');
  await enable();
  await toolbar.getByRole('button',{name:'Save',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
  await toolbar.getByRole('button',{name:'New',exact:true}).click();
  await enable();
  await ui.getByText('Actions for Saved simple regression',{exact:true}).click();
  await ui.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-status').textContent.includes('Project restored.'));
  await close();
  await waitFits(2,2,2);
  await diagnostics.getByText('Standardized residual',{exact:true}).first().waitFor();
  await result.getByRole('table',{name:'Analysis of variance'}).first().waitFor();
  assert.deepEqual(await reportColors(),darkColors);
  const [summaryImage]=await Promise.all([page.waitForEvent('download'),report.getByRole('button',{name:'Save summary as PNG'}).click()]);
  assert.equal(summaryImage.suggestedFilename(),'simple-linear-regression-summary.png');
  const png=await readFile(await summaryImage.path());
  assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(png.readUInt32BE(16),2160);
  assert.ok(png.readUInt32BE(20)>2200,'both group summaries are included in the tall report export');
  const pixels=await page.evaluate(async source=>{
   const image=new Image();image.src=source;await image.decode();
   const canvas=document.createElement('canvas');
   canvas.width=image.width;canvas.height=image.height;
   const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);
   return [1,image.height-2].map(y=>Array.from(ctx.getImageData(1,y,1,1).data));
  },'data:image/png;base64,'+png.toString('base64'));
  assert.deepEqual(pixels,[[88,110,56,255],[17,24,36,255]]);
  assert.equal(await result.getByLabel('Export format',{exact:true}).locator('option[value="regression-report-png"]').textContent(),'Regression summary PNG');
  await graph.click();
  const fusion=graph.locator('..').locator('summary').filter({hasText:/^PlotFusion$/});
  await fusion.click();
  await fusion.locator('..').getByRole('button',{name:'Residual360',exact:true}).click();
  await setup.locator('select[name="x"]').selectOption({label:'Diameter (mm)'});
  await setup.locator('select[name="y"]').selectOption({label:'Pressure'});
  await setup.locator('select[name="category"]').selectOption({label:'Shift'});
  await setup.getByLabel('Regression scope',{exact:true}).selectOption('category');
  await setup.getByRole('button',{name:'Create Residual360',exact:true}).click();
  await setup.getByText('Residual360 opened in Results.',{exact:true}).waitFor({state:'attached'});
  await setup.waitFor({state:'hidden'});
  const dashboard=result.getByLabel('Residual360 dashboard',{exact:true});
  await dashboard.waitFor().catch(async error=>{
   throw new Error('Residual360 result: '+(await result.innerText()).slice(0,850),{cause:error});
  });
  const panelCount=count=>page.waitForFunction(count=>
   document.querySelector('.pp-residual360 .js-plotly-plot')?.layout?.annotations?.filter(item=>item.yanchor==='bottom').length===count,count).catch(async error=>{
   throw new Error('Residual360 panel count: '+await dashboard.evaluate(node=>JSON.stringify({
    annotations:node.layout?.annotations?.map(({text,yanchor})=>[text,yanchor]),message:node.textContent.slice(0,320),
   })),{cause:error});
  });
  await panelCount(10);
  const perRow=result.getByLabel('Plots per row',{exact:true});
  assert.equal(await perRow.inputValue(),'1');
  assert.deepEqual(await dashboard.evaluate(node=>node.layout.xaxis2.domain),[0,1]);
  await perRow.selectOption('4');
  await panelCount(10);
  assert.ok(await dashboard.evaluate(node=>node.layout.xaxis4.domain[0]>.65));
  await perRow.selectOption('2');
  await panelCount(10);
  await dashboard.getByText('Residuals vs. predictor',{exact:true}).waitFor();
  await result.getByRole('button',{name:'Graph Options',exact:true}).click();
  const panelOptions=inspector.getByText('Residual360 panels and axes',{exact:true});
  await panelOptions.click();
  const dashboardPreset=inspector.getByLabel('Dashboard layout',{exact:true});
  for(const count of [4,6,9,10]){
   await dashboardPreset.selectOption(String(count));
   await inspector.getByRole('button',{name:'Apply graph options',exact:true}).click();
   await panelCount(count);
   if(count===4)assert.equal(await dashboard.evaluate(node=>node.layout.xaxis3.domain[0]),0);
  }
  await dashboardPreset.selectOption('');
  await inspector.getByLabel('Residuals vs. predictor',{exact:true}).uncheck();
  await inspector.getByRole('button',{name:'Apply graph options',exact:true}).click();
  await panelCount(9);
  assert.equal(await dashboardPreset.inputValue(),'');
  const cookSettings=inspector.getByText('Cook’s distance axes',{exact:true}).locator('..');
  await cookSettings.locator('summary').click();
  await cookSettings.getByLabel('Panel title',{exact:true}).fill('Influence by worksheet row');
  await cookSettings.getByLabel('Vertical minimum',{exact:true}).fill('0');
  await cookSettings.getByLabel('Horizontal reference at Y',{exact:true}).fill('0.4');
  const histogramSettings=inspector.getByText('Histogram of residuals axes',{exact:true}).locator('..');
  await histogramSettings.locator('summary').click();
  await histogramSettings.getByLabel('Horizontal minimum',{exact:true}).fill('-10');
  await histogramSettings.getByLabel('Horizontal maximum',{exact:true}).fill('10');
  await histogramSettings.getByLabel('Vertical maximum',{exact:true}).fill('0.01');
  await inspector.getByRole('button',{name:'Apply graph options',exact:true}).click();
  await dashboard.getByText('Influence by worksheet row',{exact:true}).waitFor();
  const histogramFit=await dashboard.evaluate(node=>({
   domain:node.data.filter(trace=>trace.xaxis==='x3'&&trace.mode==='lines').map(trace=>[trace.x[0],trace.x.at(-1)]),
   ceiling:node.layout.yaxis3.range[1],
  }));
  assert.deepEqual(histogramFit.domain,[[-10,10],[-10,10]]);
  assert.ok(histogramFit.ceiling>.01);
  await inspector.getByRole('button',{name:'Close Graph Options',exact:true}).click();
  await perRow.selectOption('4');
  await panelCount(9);
  const exporting=result.locator('summary').filter({hasText:/^Export chart$/});
  if(await exporting.locator('..').getAttribute('open')===null)await exporting.click();
  const svg=await exportAs('svg');
  assert.match(svg,/Influence by worksheet row/);
  const size=await dashboard.evaluate(node=>[node._fullLayout.width,node._fullLayout.height]);
  const svgRoot=svg.match(/<svg[^>]*>/)?.[0];
  assert.ok(svgRoot?.includes('width="'+size[0]+'"')&&svgRoot.includes('height="'+size[1]+'"'));
  assert.equal((await exportAs('csv')).trim().split('\r\n').length,33);
  const display=result.getByLabel('Display diagnostics',{exact:true});
  const matrixCanvas=result.getByRole('region',{name:'Chart canvas',exact:true});
  await dashboard.hover();
  await dashboard.locator('.modebar-btn[data-title="Zoom in"]').waitFor({state:'visible'});
  await matrixCanvas.locator('..').getByRole('button',{name:'Resize chart',exact:true}).waitFor();
  await display.selectOption('separate');
  const panels=result.locator('.pp-residual360-separate > section');
  assert.equal(await panels.count(),9);
  assert.equal(await perRow.inputValue(),'1');
  await perRow.selectOption('4');
  assert.equal(await perRow.inputValue(),'4');
  assert.equal(await panels.nth(0).evaluate(panel=>panel.offsetTop),await panels.nth(3).evaluate(panel=>panel.offsetTop));
  await perRow.selectOption('1');
  const fitted=result.getByRole('region',{name:'Residuals vs. fitted values',exact:true});
  const fittedChart=fitted.getByLabel('Residuals vs. fitted values chart',{exact:true});
  await fittedChart.locator('.main-svg').first().waitFor();
  await fittedChart.hover();
  const zoomIn=fittedChart.locator('.modebar-btn[data-title="Zoom in"]');
  const reset=fittedChart.locator('.modebar-btn[data-title="Reset axes"]');
  const range=()=>fittedChart.evaluate(node=>node._fullLayout.xaxis.range.slice());
  const initialRange=await range();
  await zoomIn.click();
  await page.waitForFunction(initial=>{
   const axis=document.querySelector('[aria-label="Residuals vs. fitted values chart"]')._fullLayout.xaxis;
   return axis.range[1]-axis.range[0]<initial[1]-initial[0];
  },initialRange);
  await reset.click();
  await fitted.getByRole('button',{name:'Resize chart',exact:true}).click();
  await fitted.getByLabel('Width (px)',{exact:true}).fill('640');
  await fitted.getByLabel('Aspect ratio',{exact:true}).selectOption({label:'4:3 Classic'});
  await fitted.getByRole('button',{name:'Apply size',exact:true}).click();
  await fitted.getByText('Chart size 640 × 480 px.',{exact:true}).waitFor();
  await fitted.getByRole('button',{name:'Resize chart',exact:true}).press('Shift+ArrowRight');
  await fitted.getByText('Chart size 680 × 510 px.',{exact:true}).waitFor();
  const handle=fitted.getByRole('button',{name:'Resize chart',exact:true});
  await handle.scrollIntoViewIfNeeded();
  const grip=await handle.boundingBox();
  assert.ok(grip);
  const x=grip.x+grip.width/2,y=grip.y+grip.height/2;
  await page.mouse.move(x,y);await page.mouse.down();
  await page.mouse.move(x+40,y+30,{steps:5});await page.mouse.up();
  await fitted.getByText('Chart size 720 × 540 px.',{exact:true}).waitFor();
  await perRow.selectOption('2');
  assert.equal(await panels.nth(0).evaluate(panel=>panel.offsetTop),await panels.nth(1).evaluate(panel=>panel.offsetTop));
  const separateSvg=await exportAs('svg');
  assert.match(separateSvg,/Influence by worksheet row/);
  await toolbar.getByRole('button',{name:'Save',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
  await toolbar.getByRole('button',{name:'New',exact:true}).click();await enable();
  await ui.getByText('Actions for Saved simple regression',{exact:true}).click();
  await ui.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-status').textContent.includes('Project restored.'));
  await close();
  assert.equal(await display.inputValue(),'separate');
  assert.equal(await perRow.inputValue(),'2');
  await fitted.getByText('Chart size',{exact:true}).click();
  assert.equal(await fitted.getByLabel('Width (px)',{exact:true}).inputValue(),'720');
  assert.equal(await fitted.getByLabel('Height (px)',{exact:true}).inputValue(),'540');
  assert.equal(await fitted.getByLabel('Lock aspect ratio',{exact:true}).isChecked(),true);
  await display.selectOption('matrix');
  assert.equal(await perRow.inputValue(),'4');
  await dashboard.getByText('Influence by worksheet row',{exact:true}).waitFor();
  await panelCount(9);
  const formatting=await dashboard.evaluate(node=>({
   axis:node.layout.yaxis7.range,
   guide:node.layout.shapes.find(shape=>shape.yref==='y7'&&shape.y0===.4)?.y1,
   groups:node.data.filter(trace=>trace.showlegend).map(trace=>trace.name),
  }));
  assert.equal(formatting.axis[0],0);
  assert.equal(formatting.guide,.4);
  assert.deepEqual(formatting.groups,['Day','Night']);

  await dashboard.locator('.legend .legendtoggle').first().click();
  await page.waitForFunction(()=>{
   const traces=document.querySelector('.pp-residual360 .js-plotly-plot')?.data??[];
   const group=traces.filter(trace=>trace.legendgroup==='0');
   return group.length>1&&group.every(trace=>trace.visible==='legendonly')&&
    traces.some(trace=>trace.legendgroup==='1'&&trace.visible!=='legendonly');
  });
  await dashboard.locator('.legend .legendtoggle').first().click();
  await result.getByLabel('Group layout',{exact:true}).selectOption('single');
  await result.getByLabel('Selected group',{exact:true}).selectOption({label:'Night'});
  await page.waitForFunction(()=>{
   const traces=document.querySelector('.pp-residual360 .js-plotly-plot')?.data??[];
   return traces.length>0&&traces.every(trace=>trace.legendgroup==='1');
  });
  const rowLookup=result.getByLabel('Inspect worksheet row',{exact:true});
  await rowLookup.fill('1');
  await rowLookup.press('Enter');
  await result.getByText('Enter a worksheet row included in the displayed fit.',{exact:true}).waitFor();
  const marker=dashboard.locator('.scatterlayer .points .point').first();
  await marker.scrollIntoViewIfNeeded();
  const markerBounds=await marker.boundingBox();
  assert.ok(markerBounds);
  await page.mouse.click(markerBounds.x+markerBounds.width/2,markerBounds.y+markerBounds.height/2);
  const goToRow=result.getByRole('button',{name:/^Go to worksheet row \d+$/});
  const row=Number((await goToRow.textContent()).split(' ').at(-1));
  assert.ok(row>=17&&row<=32);
  await goToRow.click();
  await ui.locator('#pe-body button[data-pe-row="'+(row-1)+'"][aria-pressed="true"]').waitFor();
 }finally{await page.close();}
}

export async function checkQuantileRegression(browser,origin){
 const page=await browser.newPage({viewport:{width:1440,height:920}});
 page.setDefaultTimeout(20000);
 try{
  const template=await readFile(new URL('../../pyplot/core/workspace-navigation.mjs',import.meta.url),'utf8');
  const rows=Array.from({length:36},(_,i)=>['All',i+1,true,2+i*1.5+Math.sin(i)*(.5+i/8)]);
  const sample=template.replace("{name:'Passed',type:'boolean'}","{name:'Passed',type:'boolean'},{name:'Pressure',type:'number'}")
   .replace("[['Day',10.06,true],['Night',9.95,true],['Day',10.12,false],['Night',null,null]]",JSON.stringify(rows));
  assert.notEqual(template,sample);
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.fallback():route.abort());
  await page.route('**/pyplot/core/workspace-navigation.mjs',route=>route.fulfill({contentType:'text/javascript',body:sample}));
  await page.addInitScript(()=>{
   const user={id:'synthetic-quantile-admin'};
   window.UpskillAuth={getUser:()=>user,isConfigured:()=>true,onChange:listener=>listener(user),
    getClient:()=>({rpc:async()=>({data:'administrator'})})};
  });
  await page.goto(origin+'/pyplot/');
  const ui=page.locator('#pyplot-member'),toolbar=ui.locator('.pp-shell-toolbar');
  const menu=label=>ui.locator('.pp-shell-menubar summary').filter({hasText:new RegExp('^'+label+'$')});
  const close=()=>ui.getByRole('button',{name:'Close all windows',exact:true}).press('Enter');
  await menu('Data').click();
  await ui.getByRole('link',{name:'Datasets',exact:true}).click();
  await ui.locator('#dm-sample').click();
  await ui.getByText('Worksheets (1)',{exact:true}).waitFor();
  await close();
  const graph=menu('Graph');
  await graph.click();
  const family=graph.locator('..').locator('summary').filter({hasText:/^Relationship Analysis$/});
  await family.click();
  await family.locator('..').getByRole('button',{name:'Quantile Regression Plot',exact:true}).click();
  const setup=ui.locator('#pp-scatterplot');
  await setup.locator('select[name="x"]').selectOption({label:'Diameter (mm)'});
  await setup.locator('select[name="y"]').selectOption({label:'Pressure'});
  await setup.getByLabel('Quantiles',{exact:true}).fill('.1, .5, .9');
  await setup.getByRole('button',{name:'Fit quantile regression',exact:true}).click();
  await setup.getByText('Quantile Regression Plot opened in Results.',{exact:true}).waitFor({state:'attached'});
  await setup.waitFor({state:'hidden'});
  const result=ui.locator('#pp-result-document');
  const expected=['τ = 0.1','τ = 0.5','τ = 0.9'];
  const waitForFits=names=>page.waitForFunction(names=>{
   const traces=document.querySelector('#pp-result-document .pp-result-plot')?.data??[];
   return JSON.stringify(traces.filter(trace=>trace.name?.startsWith('τ = ')).map(trace=>trace.name))===JSON.stringify(names);
  },names);
  await waitForFits(expected);
  await result.getByRole('button',{name:'Show data summary',exact:true}).click();
  const models=result.getByRole('table',{name:'Quantile regression estimates'});
  await models.waitFor();
  assert.equal(await models.locator('tbody tr').count(),3);
  const edit=result.getByRole('button',{name:'Edit analysis',exact:true});
  const dock=result.getByRole('complementary',{name:'Edit Quantile Regression Plot',exact:true});
  await edit.click();
  await dock.getByLabel('Quantiles',{exact:true}).fill('.2, .8');
  await dock.press('Escape');
  await waitForFits(expected);
  await edit.click();
  await dock.getByLabel('Quantiles',{exact:true}).fill('.25, .5, .75');
  await dock.getByRole('button',{name:'Apply changes',exact:true}).click();
  const changed=['τ = 0.25','τ = 0.5','τ = 0.75'];
  await waitForFits(changed);
  await result.getByRole('button',{name:'Graph Options',exact:true}).click();
  const inspector=ui.getByRole('complementary',{name:'Graph Options'});
  const chartTitle=inspector.getByLabel('Chart title',{exact:true});
  if(!await chartTitle.isVisible())await inspector.getByText('General',{exact:true}).click();
  await chartTitle.fill('Conditional pressure quantiles');
  await inspector.getByRole('button',{name:'Apply graph options',exact:true}).click();
  await waitForFits(changed);
  const exportMenu=result.locator('summary').filter({hasText:/^Export chart$/});
  if(await exportMenu.locator('..').getAttribute('open')===null)await exportMenu.click();
  await result.getByLabel('Export format',{exact:true}).selectOption('quantile-regression-csv');
  const [csv]=await Promise.all([page.waitForEvent('download'),result.getByRole('button',{name:'Download',exact:true}).click()]);
  assert.match(await readFile(await csv.path(),'utf8'),/regression\.quantile\.linear/);
  const enable=async()=>{await ui.locator('#wp-consent-check').check();await ui.locator('#wp-enable').click();};
  await toolbar.getByRole('button',{name:'Open',exact:true}).click();
  await ui.locator('#wp-name').fill('Saved quantile regression');
  await enable();
  await toolbar.getByRole('button',{name:'Save',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
  await toolbar.getByRole('button',{name:'New',exact:true}).click();
  await enable();
  await ui.getByText('Actions for Saved quantile regression',{exact:true}).click();
  await ui.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-status').textContent.includes('Project restored.'));
  await close();
  await waitForFits(changed);
  await result.getByText('Conditional pressure quantiles',{exact:true}).waitFor();
 }finally{await page.close();}
}

export async function checkQuantileModel(browser,origin){
 const page=await browser.newPage({viewport:{width:1440,height:920}});
 page.setDefaultTimeout(20000);
 try{
  const template=await readFile(new URL('../../pyplot/core/workspace-navigation.mjs',import.meta.url),'utf8');
  const rows=Array.from({length:32},(_,i)=>{
   const diameter=(i>>1)+1,factor=i%2;
   return [factor?'Night':'Day',diameter,true,2+2*diameter+factor+.25*diameter*factor];
  });
  const sample=template.replace("{name:'Passed',type:'boolean'}","{name:'Passed',type:'boolean'},{name:'Pressure',type:'number'}")
   .replace("[['Day',10.06,true],['Night',9.95,true],['Day',10.12,false],['Night',null,null]]",JSON.stringify(rows));
  assert.notEqual(template,sample);
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.fallback():route.abort());
  await page.route('**/pyplot/core/workspace-navigation.mjs',route=>route.fulfill({contentType:'text/javascript',body:sample}));
  await page.addInitScript(()=>{
   let user={id:'synthetic-quantile-model-admin'};
   const listeners=new Set();
   window.UpskillAuth={getUser:()=>user,isConfigured:()=>true,onChange(listener){
    listeners.add(listener);listener(user);return ()=>listeners.delete(listener);
   },getClient:()=>({rpc:async()=>({data:user?.id==='synthetic-quantile-model-admin'?'administrator':'none'})})};
   window.revokeQuantileAccount=()=>{
    user={id:'synthetic-quantile-model-non-admin'};
    for(const listener of [...listeners])listener(user);
   };
   window.quantileFitRequests=0;
   const post=Worker.prototype.postMessage;
   Worker.prototype.postMessage=function(message,...args){
    if(message?.operation==='statisticalComputation'&&message.args?.method==='regression.quantile.multivariable')
     window.quantileFitRequests++;
    return post.call(this,message,...args);
   };
  });
  await page.goto(origin+'/pyplot/');
  const ui=page.locator('#pyplot-member'),toolbar=ui.locator('.pp-shell-toolbar');
  const menu=label=>ui.locator('.pp-shell-menubar summary').filter({hasText:new RegExp('^'+label+'$')});
  const close=()=>ui.getByRole('button',{name:'Close all windows',exact:true}).press('Enter');
  await menu('Data').click();
  await ui.getByRole('link',{name:'Datasets',exact:true}).click();
  await ui.locator('#dm-sample').click();
  await ui.getByText('Worksheets (1)',{exact:true}).waitFor();
  await close();
  const stat=menu('Stat');
  await stat.click();
  const regression=stat.locator('..').locator('summary').filter({hasText:/^Regression$/});
  await regression.click();
  await regression.locator('..').getByRole('button',{name:'Quantile Regression',exact:true}).click();
  const setup=ui.locator('#pp-quantile-model');
  const field=(parent,label)=>parent.getByLabel(label,{exact:true});
  await field(setup,'Response').selectOption({label:'Pressure'});
  await field(setup,'Diameter (mm) role').selectOption('numeric');
  await field(setup,'Shift role').selectOption('factor');
  await field(setup,'Shift reference level').fill('Night');
  await field(setup,'Standardize Diameter (mm)').check();
  await field(setup,'Quantiles').fill('.25, .5, .75');
  await field(setup,'First worksheet row').fill('3');
  await field(setup,'Last worksheet row').fill('30');
  await setup.getByRole('button',{name:'Add interaction',exact:true}).click();
  await field(setup,'Interaction 1 first predictor').selectOption({label:'Diameter (mm)'});
  await field(setup,'Interaction 1 second predictor').selectOption({label:'Shift'});
  await setup.getByRole('button',{name:'Fit Quantile Regression',exact:true}).click();
  await setup.getByText('Quantile Regression opened in Results.',{exact:true}).waitFor({state:'attached'}).catch(async error=>{
   throw new Error('Multivariable model setup: '+await setup.getByRole('status').textContent(),{cause:error});
  });
  await setup.waitFor({state:'hidden'});
  const result=ui.locator('#pp-result-document');
  const models=result.getByRole('table',{name:'Multivariable quantile regression estimates'});
  await models.waitFor();
  assert.equal(await models.locator('tbody tr').count(),12);
  assert.match(await models.textContent(),/Diameter \(mm\) × Shift = Day/);
  const exportMenu=result.locator('summary').filter({hasText:/^Export chart$/});
  await exportMenu.click();
  await result.getByLabel('Export format',{exact:true}).selectOption('quantile-fitted-model-json');
  const [otherFitDownload]=await Promise.all([page.waitForEvent('download'),
   result.getByRole('button',{name:'Download',exact:true}).click()]);
  const otherFitText=await readFile(await otherFitDownload.path(),'utf8');
  await exportMenu.click();
  const edit=result.getByRole('button',{name:'Edit analysis',exact:true});
  const dock=result.getByRole('complementary',{name:'Edit Quantile Regression',exact:true});
  const dockSetup=dock.locator('#pp-quantile-model');
  await edit.click();
  await dockSetup.waitFor({timeout:5000}).catch(async error=>{
   throw new Error('Multivariable model editor: '+(await dock.locator('.pp-analysis-setup > p').allTextContents()).join(' '),{cause:error});
  });
  await field(dockSetup,'Quantiles').fill('.2');
  await dock.press('Escape');
  assert.equal(await models.locator('tbody tr').count(),12);
  await edit.click();
  await field(dockSetup,'Quantiles').fill('.2, .8');
  await dock.getByRole('button',{name:'Apply changes',exact:true}).click();
  await models.getByRole('cell',{name:'0.80',exact:true}).first().waitFor();
  assert.equal(await models.getByRole('columnheader',{name:'CI lower',exact:true}).count(),0);
  const inferenceAction=result.getByRole('button',{name:'Inference options',exact:true});
  await inferenceAction.click();
  const inferenceMethod=field(dockSetup,'Inference method');
  assert.equal(await inferenceMethod.inputValue(),'none');
  await inferenceMethod.selectOption('pairs-percentile-v1');
  await field(dockSetup,'Interval scope').selectOption('bonferroni');
  await field(dockSetup,'Confidence level').selectOption('0.9');
  await dock.getByRole('button',{name:'Apply changes',exact:true}).click();
  await dockSetup.getByRole('status').getByText(/at least 640 resamples/).waitFor();
  assert.equal(await models.getByRole('columnheader',{name:'CI lower',exact:true}).count(),0);
  await field(dockSetup,'Resamples').fill('699');
  await field(dockSetup,'Bootstrap seed').fill('1234');
  await dock.getByRole('button',{name:'Apply changes',exact:true}).click();
  await models.getByRole('columnheader',{name:'CI lower',exact:true}).waitFor({timeout:30000}).catch(async error=>{
   const notices=await dockSetup.getByRole('status').allTextContents();
   throw new Error('Quantile bootstrap did not finish: '+notices.join(' '),{cause:error});
  });
  await result.getByText(/90\.00% Bonferroni across 8 coefficients.*Seed 1234/).waitFor();
  assert.equal(await models.getByRole('cell',{name:'Available',exact:true}).count(),8);
  const validationAction=result.getByRole('button',{name:'Validation options',exact:true});
  await validationAction.click();
  const validationMethod=field(dockSetup,'Validation method');
  assert.equal(await validationMethod.inputValue(),'none');
  await validationMethod.selectOption('kfold');
  await field(dockSetup,'Folds').fill('3');
  await field(dockSetup,'Repeats').fill('2');
  await field(dockSetup,'Validation seed').fill('901');
  await dock.getByRole('button',{name:'Apply changes',exact:true}).click();
  const pooled=result.getByRole('table',{name:'Pooled validation metrics',exact:true});
  // Refits 699 resamples and six folds, which takes WebKit several times longer than Chromium.
  await pooled.waitFor({timeout:60000});
  assert.equal(await pooled.locator('tbody tr').first().locator('td').first().textContent(),'0.20');
  assert.match(await pooled.locator('tbody tr').first().locator('td').nth(2).textContent(),/^\d+\.\d{2}$/);
  assert.equal(await pooled.getByRole('cell',{name:'56',exact:true}).count(),2);
  const savedMetrics=await pooled.textContent();
  const detail=result.getByText('Fold metrics and worksheet rows',{exact:true});
  await detail.click();
  const membership=result.getByRole('table',{name:'Validation fold membership',exact:true});
  assert.equal(await membership.locator('tbody tr').count(),6);
  const savedMembership=await membership.textContent();
  const saved=await models.textContent();
  assert.equal(await models.locator('tbody tr').count(),8);
  const fitsBeforeScenarios=await page.evaluate(()=>window.quantileFitRequests);
  assert.ok(fitsBeforeScenarios>0);
  await result.getByRole('button',{name:'Prediction options',exact:true}).click();
  const predictions=result.getByRole('table',{name:'Scenario predictions',exact:true});
  await field(result,'Vary predictor').selectOption({label:'Diameter (mm)'});
  await field(result,'Grid values').selectOption('count');
  await field(result,'Grid minimum').fill('0');
  await field(result,'Grid maximum').fill('14');
  await field(result,'Grid points').fill('45');
  await field(result,'Hold Shift').selectOption('custom');
  await field(result,'Shift scenario level').selectOption({label:'Day'});
  await field(result,'Prediction range').selectOption('upper');
  await field(result,'Nominal coverage (%)').fill('80');
  await result.getByRole('button',{name:'Apply scenarios',exact:true}).click();
  await predictions.getByText(/Numeric predictors exceed the fitted data range/).first().waitFor();
  await result.getByText(/80\.00% upper limit from fitted conditional quantiles/).waitFor();
  await field(result,'Allow numeric extrapolation').check();
  await field(result,'Prediction range').selectOption('central');
  await field(result,'Nominal coverage (%)').fill('60');
  await result.getByRole('button',{name:'Apply scenarios',exact:true}).click();
  await result.getByText(/45 of 45 scenarios scored/).waitFor();
  assert.equal(await models.textContent(),saved);
  assert.equal(await page.evaluate(()=>window.quantileFitRequests),fitsBeforeScenarios);
  const savedPredictions=await predictions.textContent();
  await result.getByRole('button',{name:'Next scenarios',exact:true}).click();
  assert.equal(await predictions.locator('tbody tr').count(),5);
  if(await exportMenu.locator('..').getAttribute('open')===null)await exportMenu.click();
  await result.getByLabel('Export format',{exact:true}).selectOption('csv');
  const [csv]=await Promise.all([page.waitForEvent('download'),result.getByRole('button',{name:'Download',exact:true}).click()]);
  assert.match(await readFile(await csv.path(),'utf8'),/Mean pinball loss.*CI lower.*CI upper.*Rank-deficient draws/);
  await result.getByLabel('Export format',{exact:true}).selectOption('quantile-scenarios-csv');
  const [scenarioCsv]=await Promise.all([page.waitForEvent('download'),result.getByRole('button',{name:'Download',exact:true}).click()]);
  const exported=await readFile(await scenarioCsv.path(),'utf8');
  assert.match(exported,/Source version.*Diameter \(mm\).*Quantile.*Nominal coverage.*Lower limit.*Upper limit/);
  assert.equal(exported.trimEnd().split(/\r?\n/).length,91);
  await result.getByRole('button',{name:'Open Quantile360 dashboard',exact:true}).click();
  const dashboard=result.locator('[data-quantile-dashboard]');
  const cards=dashboard.locator('[data-quantile-panel]');
  const fan=dashboard.locator('[data-quantile-panel="fan"]');
  await field(dashboard,'Dashboard columns').selectOption('3');
  await field(dashboard,'Diagnostic sample').selectOption('test');
  await dashboard.getByText('Panels and diagnostic settings',{exact:true}).click();
  await field(dashboard,'Dashboard range coverage (%)').fill('60');
  await field(dashboard,'Dashboard range coverage (%)').press('Tab');
  await field(dashboard,'Report decimal places').fill('4');
  await field(dashboard,'Report decimal places').press('Tab');
  await field(dashboard,'Dashboard preset').selectOption('All');
  await dashboard.locator('.pp-quantile-panel-plot .main-svg').last().waitFor({timeout:25000});
  await page.waitForFunction(()=>[...document.querySelectorAll('[data-quantile-panel] .pp-quantile-panel-plot')]
   .filter(plot=>plot.data?.length).length===15,undefined,{timeout:25000});
  assert.equal(await cards.count(),15);
  const fanMode=field(dashboard,'Quantile fan');
  assert.equal(await fanMode.inputValue(),'original');
  await fanMode.selectOption('rearranged');
  await fan.getByText(/Corrected fan\. Predicted values are reordered/).waitFor();
  assert.equal(await page.evaluate(()=>window.quantileFitRequests),fitsBeforeScenarios);
  await fan.getByRole('button',{name:'Maximize panel',exact:true}).click();
  assert.equal(await cards.count(),1);
  const fanPlot=fan.locator('.pp-quantile-panel-plot');
  await fanPlot.locator('.main-svg').first().waitFor();
  const autoSize=await fanPlot.evaluate(({layout})=>[layout.width,layout.height]);
  assert.ok(Math.abs(autoSize[1]-autoSize[0]*9/16)<=1);
  await fan.getByText('Chart size',{exact:true}).click();
  await field(fan,'Width (px)').fill('360');
  await field(fan,'Aspect ratio').selectOption({label:'4:3 Classic'});
  assert.equal(await field(fan,'Height (px)').inputValue(),'270');
  assert.equal(await field(fan,'Lock aspect ratio').isChecked(),true);
  await fan.getByRole('button',{name:'Apply size',exact:true}).click();
  const waitForFanSize=(width,height)=>page.waitForFunction(([width,height])=>{
   const layout=document.querySelector('[data-quantile-panel="fan"] .pp-quantile-panel-plot')?.layout;
   return layout?.width===width&&layout.height===height;
  },[width,height]);
  await waitForFanSize(360,270);
  const resizeHandle=fan.getByRole('button',{name:'Resize chart',exact:true});
  await resizeHandle.scrollIntoViewIfNeeded();
  const handleBox=await resizeHandle.boundingBox();
  const dragX=handleBox.x+handleBox.width/2,dragY=handleBox.y+handleBox.height/2;
  await page.mouse.move(dragX,dragY);
  await page.mouse.down();
  await page.mouse.move(dragX+40,dragY+30,{steps:4});
  await page.mouse.up();
  await waitForFanSize(400,300);
  await fan.getByRole('button',{name:'Restore panel layout',exact:true}).click();
  await fan.getByRole('button',{name:'Move panel later',exact:true}).click();
  assert.equal(await cards.nth(1).getAttribute('data-quantile-panel'),'fan');
  const [fanSvg]=await Promise.all([page.waitForEvent('download'),fan.getByRole('button',{name:'Save SVG',exact:true}).click()]);
  assert.match(await readFile(await fanSvg.path(),'utf8'),/<svg\b[^>]*width="400"[^>]*height="300"/);
  await dashboard.locator('[data-quantile-panel="interval-coverage"]').getByRole('button',{name:'Close panel',exact:true}).click();
  assert.equal(await cards.count(),14);
  const savedPanelOrder=await cards.evaluateAll(nodes=>nodes.map(node=>node.dataset.quantilePanel));
  await page.evaluate(async()=>{
   const {createSavedThemeStore}=await import('/pyplot/core/saved-themes.mjs');
   await createSavedThemeStore().save('synthetic-quantile-model-admin','Pressure Review','qat-professional',
    {plotColor:'#ddf4ee',textColor:'#16483b',fontSize:18},()=>true);
  });
  await result.getByRole('button',{name:'Graph Options',exact:true}).click();
  const inspector=result.locator('#pp-result-inspector'),options=inspector.locator('.pp-quantile-graph-options');
  await field(options,'Graph to edit').waitFor();
  assert.equal(await inspector.getByRole('button',{name:'Open full graph editor',exact:true}).isVisible(),false);
  await field(options,'Theme').selectOption('dark-analytics');
  await field(options,'Font size').fill('18');
  await options.getByRole('button',{name:'Preview',exact:true}).click();
  const waitForDashboardFont=size=>page.waitForFunction(size=>
   document.querySelector('[data-quantile-panel="fan"] .pp-quantile-panel-plot')?.layout?.font?.size===size,size);
  await waitForDashboardFont(18);
  await options.getByRole('button',{name:'Discard changes',exact:true}).click();
  assert.equal(await field(options,'Theme').inputValue(),'');
  await field(options,'Theme').selectOption('dark-analytics');
  await field(options,'Font size').fill('18');
  await field(options,'Grid lines').selectOption('false');
  await options.getByRole('button',{name:'Apply graph options',exact:true}).click();
  await waitForDashboardFont(18);
  await fan.getByRole('button',{name:'Edit graph',exact:true}).click();
  await field(options,'Saved custom theme').selectOption({label:'Pressure Review'});
  await field(options,'Chart title').fill('Operating envelope');
  await field(options,'Horizontal axis title').fill('Diameter <mm>');
  await field(options,'Grid lines').selectOption('true');
  await field(options,'Horizontal minimum').fill('1');
  await field(options,'Horizontal maximum').fill('13');
  await options.getByRole('button',{name:'Apply graph options',exact:true}).click();
  const waitForPanelStyles=()=>page.waitForFunction(()=>{
   const layout=id=>document.querySelector('[data-quantile-panel="'+id+'"] .pp-quantile-panel-plot')?.layout;
   const fan=layout('fan'),profile=layout('coefficient-profile');
   return fan?.xaxis?.showgrid===true&&fan.xaxis.range?.join(',')==='1,13'&&fan.plot_bgcolor==='#ddf4ee'&&
    fan.font?.color==='#16483b'&&profile?.xaxis?.showgrid===false&&profile.plot_bgcolor!=='#ddf4ee';
  });
  await waitForPanelStyles();
  await fan.getByText('Operating envelope',{exact:true}).waitFor();
  assert.equal(await fanPlot.evaluate(plot=>plot.layout.yaxis.title.text),'Pressure');
  await fan.getByText('Chart data',{exact:true}).click();
  await fan.getByRole('columnheader',{name:'Diameter <mm>',exact:true}).waitFor();
  await dashboard.getByText('Dashboard templates',{exact:true}).click();
  await field(dashboard,'New template name').fill('Review layout');
  await dashboard.getByRole('button',{name:'Save dashboard template',exact:true}).click();
  await field(dashboard,'Dashboard columns').selectOption('2');
  await dashboard.getByRole('button',{name:'Apply dashboard template',exact:true}).click();
  assert.equal(await field(dashboard,'Dashboard columns').inputValue(),'3');
  assert.equal(await field(dashboard,'Quantile fan').inputValue(),'rearranged');
  await waitForPanelStyles();
  await dashboard.getByText('Linked interaction',{exact:true}).click();
  const rowInput=field(dashboard,'Worksheet row to highlight');
  await rowInput.fill('3');
  await rowInput.press('Tab');
  await dashboard.getByText('Linked worksheet row 3.',{exact:true}).waitFor();
  await page.waitForFunction(()=>document.querySelector('[data-quantile-panel="actual-predicted"] .pp-quantile-panel-plot')
   ?.data?.find(trace=>trace.meta?.worksheetRows)?.selectedpoints?.length===2);
  const actual=dashboard.locator('[data-quantile-panel="actual-predicted"]');
  await actual.getByText('Chart data',{exact:true}).click();
  await field(actual,'Actual versus predicted data series').selectOption('1');
  const accessibleData=actual.getByRole('table',{name:'Actual versus predicted chart data',exact:true});
  await accessibleData.getByRole('button',{name:'Link row 3',exact:true}).first().press('Enter');
  assert.equal(await accessibleData.locator('tr[aria-current="true"]').count()>=1,true);
  if(process.env.PYPLOT_AXE_SCRIPT){
   await page.addScriptTag({path:process.env.PYPLOT_AXE_SCRIPT});
   const violations=await dashboard.evaluate(async element=>{
    const audit=await window.axe.run(element,{runOnly:{type:'rule',
     values:['button-name','label','select-name','aria-valid-attr-value','td-headers-attr','th-has-data-cells']}});
    return audit.violations.map(({id,nodes})=>({id,targets:nodes.map(node=>node.target)}));
   });
   assert.deepEqual(violations,[]);
  }
  await field(dashboard,'Link quantile-axis zoom').check();
  const waitForZoom=()=>page.waitForFunction(()=>document.querySelector('[data-quantile-panel="pinball-loss"] .pp-quantile-panel-plot')
   ?.layout?.xaxis?.range?.join(',')==='0.15,0.85');
  await page.waitForFunction(()=>Boolean(document.querySelector('[data-quantile-panel="pinball-loss"] .pp-quantile-panel-plot')?.data?.length));
  await page.evaluate(()=>{
   const plot=document.querySelector('[data-quantile-panel="coefficient-profile"] .pp-quantile-panel-plot');
   plot.emit('plotly_relayout',{'xaxis.range':[.15,.85]});
  });
  await waitForZoom();
  await waitForPanelStyles();
  await field(options,'Graph to edit').selectOption('');
  await inspector.getByRole('button',{name:'Close Graph Options',exact:true}).click();
  await options.waitFor({state:'hidden'});
  assert.equal(await page.evaluate(()=>window.quantileFitRequests),fitsBeforeScenarios);
  await dashboard.getByText('Quantile360 reports',{exact:true}).click();
  const observationReport=dashboard.getByRole('table',{name:'Quantile360 observation predictions',exact:true});
  await field(dashboard,'Filter by worksheet row').fill('3');
  assert.equal(await observationReport.locator('tbody tr').count(),2);
  assert.equal(await observationReport.locator('tbody tr[aria-current="true"]').count(),2);
  await result.getByLabel('Export format',{exact:true}).selectOption('quantile-dashboard-observations-csv');
  const [observationCsv]=await Promise.all([page.waitForEvent('download'),result.getByRole('button',{name:'Download',exact:true}).click()]);
  const allPredictions=await readFile(await observationCsv.path(),'utf8');
  assert.match(allPredictions,/Row ID.*Repeat.*Fold.*Residual.*Range width/);
  assert.equal(allPredictions.trimEnd().split(/\r?\n/).length,113);
  await result.getByLabel('Export format',{exact:true}).selectOption('quantile-fitted-model-json');
  const [modelDownload]=await Promise.all([page.waitForEvent('download'),result.getByRole('button',{name:'Download',exact:true}).click()]);
  const fittedExport=JSON.parse(await readFile(await modelDownload.path(),'utf8'));
  assert.equal(fittedExport.kind,'quantile-fitted-model');
  assert.deepEqual(fittedExport.model.quantiles.map(({q})=>q),[.2,.8]);
  assert.equal(fittedExport.recipe.options.inference.seed,1234);
  assert.equal(fittedExport.validation.foldCount,6);
  assert.equal(fittedExport.presentation.dashboard.panelStyles.fan.title,'Operating envelope');
  assert.equal(Object.hasOwn(fittedExport.presentation.dashboard,'selectedRowId'),false);
  assert.equal(Object.hasOwn(fittedExport.model,'diagnostics'),false);
  assert.equal(Object.hasOwn(fittedExport.validation,'folds'),false);
  await result.getByLabel('Export format',{exact:true}).selectOption('quantile-scoring-python');
  const [pythonDownload]=await Promise.all([page.waitForEvent('download'),result.getByRole('button',{name:'Download',exact:true}).click()]);
  const script=await readFile(await pythonDownload.path(),'utf8');
  assert.equal(pythonDownload.suggestedFilename(),'quantile360-score.py');
  assert.match(script,/ARTIFACT = json.loads/);
  assert.match(script,/"(?:\\")?version/);
  const enable=async()=>{await ui.locator('#wp-consent-check').check();await ui.locator('#wp-enable').click();};
  await toolbar.getByRole('button',{name:'Open',exact:true}).click();
  await ui.locator('#wp-name').fill('Saved multivariable quantiles');
  await enable();
  await toolbar.getByRole('button',{name:'Save',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
  await toolbar.getByRole('button',{name:'New',exact:true}).click();
  await enable();
  await ui.getByText('Actions for Saved multivariable quantiles',{exact:true}).click();
  await ui.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-status').textContent.includes('Project restored.'));
  await close();
  await models.waitFor({timeout:60000});
  assert.equal(await models.textContent(),saved);
  assert.equal(await dashboard.getAttribute('open'),'');
  assert.deepEqual(await cards.evaluateAll(nodes=>nodes.map(node=>node.dataset.quantilePanel)),savedPanelOrder);
  assert.equal(await field(dashboard,'Dashboard columns').inputValue(),'3');
  assert.equal(await field(dashboard,'Diagnostic sample').inputValue(),'test');
  assert.equal(await field(dashboard,'Quantile fan').inputValue(),'rearranged');
  assert.equal(await field(dashboard,'Dashboard range coverage (%)').inputValue(),'60');
  assert.equal(await field(dashboard,'Report decimal places').inputValue(),'4');
  // The saved theme, font and grid show in the restored charts. The settings panel is not opened again: it resizes all of them.
  await page.waitForFunction(()=>{
   const profile=document.querySelector('[data-quantile-panel="coefficient-profile"] .pp-quantile-panel-plot')?.layout;
   return profile?.font?.size===18&&profile.plot_bgcolor==='#192435';
  });
  await waitForDashboardFont(18);
  await waitForPanelStyles();
  await waitForFanSize(400,300);
  await waitForZoom();
  assert.equal(await rowInput.inputValue(),'3');
  assert.equal(await field(dashboard,'Link quantile-axis zoom').isChecked(),true);
  assert.equal(await field(dashboard,'Saved dashboard template').getByRole('option',{name:'Review layout',includeHidden:true}).count(),1);
  assert.equal(await field(dashboard,'Filter by worksheet row').inputValue(),'3');
  assert.equal(await observationReport.locator('tbody tr').count(),2);
  assert.equal(await pooled.textContent(),savedMetrics);
  assert.equal(await predictions.textContent(),savedPredictions);
  assert.equal(await field(result,'Grid points').inputValue(),'45');
  assert.equal(await field(result,'Prediction range').inputValue(),'central');
  assert.equal(await field(result,'Nominal coverage (%)').inputValue(),'60');
  assert.equal(await field(result,'Allow numeric extrapolation').isChecked(),true);
  assert.equal(await field(result,'Shift scenario level').locator('option:checked').textContent(),'Day');
  await detail.click();
  assert.equal(await membership.textContent(),savedMembership);
  await validationAction.click();
  assert.equal(await validationMethod.inputValue(),'kfold');
  assert.equal(await field(dockSetup,'Folds').inputValue(),'3');
  assert.equal(await field(dockSetup,'Repeats').inputValue(),'2');
  assert.equal(await field(dockSetup,'Validation seed').inputValue(),'901');
  await dock.press('Escape');
  await inferenceAction.click();
  assert.equal(await inferenceMethod.inputValue(),'pairs-percentile-v1');
  assert.equal(await field(dockSetup,'Interval scope').inputValue(),'bonferroni');
  assert.equal(await field(dockSetup,'Confidence level').inputValue(),'0.9');
  assert.equal(await field(dockSetup,'Resamples').inputValue(),'699');
  assert.equal(await field(dockSetup,'Bootstrap seed').inputValue(),'1234');
  assert.equal(await field(dockSetup,'Quantiles').inputValue(),'0.2, 0.8');
  assert.equal(await field(dockSetup,'Shift reference level').inputValue(),'Night');
  assert.equal(await field(dockSetup,'Standardize Diameter (mm)').isChecked(),true);
  assert.equal(await field(dockSetup,'First worksheet row').inputValue(),'3');
  assert.equal(await field(dockSetup,'Last worksheet row').inputValue(),'30');
  assert.equal(await field(dockSetup,'Interaction 1 second predictor').locator('option:checked').textContent(),'Shift');
  await inferenceMethod.selectOption('none');
  await dock.getByRole('button',{name:'Apply changes',exact:true}).click();
  await models.getByRole('columnheader',{name:'CI lower',exact:true}).waitFor({state:'detached'});
  assert.equal(await predictions.textContent(),savedPredictions);
  const fitCount=await page.evaluate(()=>window.quantileFitRequests);
  const tablist=ui.locator('.pp-shell-results .pp-shell-tabs');
  const originalTabId=await tablist.getByRole('tab',{selected:true}).getAttribute('id');
  const originalTab=tablist.locator('[id="'+originalTabId+'"]');
  await result.getByText('More result actions',{exact:true}).click();
  await result.getByRole('button',{name:'Duplicate result',exact:true}).press('Enter');
  const copyTab=tablist.getByRole('tab',{name:/\(copy\)/});
  await copyTab.waitFor();
  assert.equal(await copyTab.getAttribute('aria-selected'),'true');
  await waitForPanelStyles();
  await field(dashboard,'Dashboard columns').selectOption('2');
  await originalTab.click();
  assert.equal(await originalTab.getAttribute('aria-selected'),'true');
  assert.equal(await field(dashboard,'Dashboard columns').inputValue(),'3');
  await copyTab.click();
  assert.equal(await copyTab.getAttribute('aria-selected'),'true');
  assert.equal(await field(dashboard,'Dashboard columns').inputValue(),'2');
  assert.equal(await page.evaluate(()=>window.quantileFitRequests),fitCount);
  await page.setViewportSize({width:520,height:850});
  await page.waitForFunction(()=>{
   const grid=document.querySelector('.pp-quantile-dashboard-grid');
   return grid?.clientWidth>0&&getComputedStyle(grid).gridTemplateColumns.trim().split(/\s+/).length===1;
  });
  await page.setViewportSize({width:1440,height:920});
  await stat.click();
  await regression.click();
  await regression.locator('..').getByRole('button',{name:'Score saved quantile model',exact:true}).click();
  const scoring=ui.locator('#pp-quantile-saved-model');
  await scoring.waitFor();
  await field(scoring,'Fitted model JSON').setInputFiles({
   name:'model.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fittedExport)),
  });
  await field(scoring,'Scoring CSV').setInputFiles({
   name:'new-samples.csv',mimeType:'text/csv',buffer:Buffer.from('Machine setting,Work shift\n7,Night\n8,Day\n9,Swing\n50,Day'),
  });
  await scoring.getByText('Review the mappings before scoring.',{exact:true}).waitFor().catch(async error=>{
   throw new Error('Saved model scoring files failed: '+await scoring.getByRole('status').textContent(),{cause:error});
  });
  await field(scoring,'Diameter (mm) scoring column').selectOption('Machine setting');
  await field(scoring,'Shift scoring column').selectOption('Work shift');
  await field(scoring,'Saved model prediction range').selectOption('central');
  await field(scoring,'Saved model nominal coverage (%)').fill('60');
  await scoring.getByRole('button',{name:'Score saved model',exact:true}).click();
  const savedPredictionsTable=scoring.getByRole('table',{name:'Saved model predictions',exact:true});
  await savedPredictionsTable.getByRole('cell',{name:'18.75',exact:true}).first().waitFor();
  assert.equal(await savedPredictionsTable.locator('tbody tr').count(),4);
  assert.match(await savedPredictionsTable.textContent(),/Unseen categorical level.*exceed the fitted data range/);
  const [inputsDownload]=await Promise.all([page.waitForEvent('download'),
   scoring.getByRole('button',{name:'Download inputs for Python',exact:true}).click()]);
  const inputs=JSON.parse(await readFile(await inputsDownload.path(),'utf8'));
  assert.match(inputs.modelId,/^sha256:[a-f0-9]{64}$/);
  assert.ok(script.includes('MODEL_ID = "'+inputs.modelId+'"'));
  assert.deepEqual(inputs.rows[0].values,{'Machine setting':7,'Work shift':'Night'});
  assert.deepEqual(inputs.range,{kind:'central',coverage:.6});
  assert.deepEqual(JSON.parse(otherFitText).source,fittedExport.source);
  const csvResult=await savedPredictionsTable.textContent();
  const source=field(scoring,'Scoring input source');
  await source.selectOption('json');
  assert.equal(await field(scoring,'Scoring CSV').isVisible(),false);
  assert.equal(await field(scoring,'Saved model prediction range').isVisible(),false);
  assert.equal(await savedPredictionsTable.count(),0);
  const replayFile=field(scoring,'Scoring-input JSON');
  const scoreButton=scoring.getByRole('button',{name:'Score saved model',exact:true});
  await replayFile.setInputFiles({
   name:'invalid-input.json',mimeType:'application/json',buffer:Buffer.from('{}'),
  });
  await scoring.getByText(/no valid fitted-model identity/).waitFor();
  assert.equal(await scoreButton.isDisabled(),true);
  await replayFile.setInputFiles({
   name:'score.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(inputs)),
  });
  const readyToReplay=scoring.getByText('Ready to replay the saved scoring input.',{exact:true});
  await readyToReplay.waitFor();
  await scoreButton.click();
  await savedPredictionsTable.waitFor();
  assert.equal(await savedPredictionsTable.textContent(),csvResult);
  const [replayDownload]=await Promise.all([page.waitForEvent('download'),
   scoring.getByRole('button',{name:'Download inputs for Python',exact:true}).click()]);
  assert.deepEqual(JSON.parse(await readFile(await replayDownload.path(),'utf8')),inputs);
  const fittedModelFile=field(scoring,'Fitted model JSON');
  await fittedModelFile.setInputFiles({
   name:'other-fit.json',mimeType:'application/json',buffer:Buffer.from(otherFitText),
  });
  await readyToReplay.waitFor();
  await scoreButton.click();
  await scoring.getByText(/scoring input does not match this fitted model/).waitFor();
  assert.equal(await savedPredictionsTable.count(),0);
  assert.equal(await scoring.getByRole('button',{name:'Download inputs for Python',exact:true}).count(),0);
  await fittedModelFile.setInputFiles({
   name:'model.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fittedExport)),
  });
  await readyToReplay.waitFor();
  await scoreButton.click();
  await savedPredictionsTable.waitFor();
  assert.equal(await savedPredictionsTable.textContent(),csvResult);
  assert.equal(await page.evaluate(()=>window.quantileFitRequests),fitCount);
  const selectedModelFile=await field(scoring,'Fitted model JSON').elementHandle();
  const selectedReplayFile=await replayFile.elementHandle();
  await page.evaluate(()=>window.revokeQuantileAccount());
  await ui.waitFor({state:'hidden'});
  assert.equal(await savedPredictionsTable.count(),0);
  assert.equal(await selectedModelFile.evaluate(input=>input.value),'');
  await selectedModelFile.dispose();
  assert.equal(await selectedReplayFile.evaluate(input=>input.value),'');
  await selectedReplayFile.dispose();
  assert.equal(await dashboard.count(),0);
  assert.equal(await models.count(),0);
  assert.equal(await tablist.getByRole('tab').count(),0);
 }finally{await page.close();}
}

export async function checkScatterplot(browser,origin){
 const page=await browser.newPage({viewport:{width:1440,height:920}});
 page.setDefaultTimeout(15_000);
 try{
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  await page.route('**/pyplot/core/workspace-navigation.mjs',async route=>{
   const response=await route.fetch();
   const source=await response.text();
   const columns="{name:'Passed',type:'boolean'}";
   const rows="[['Day',10.06,true],['Night',9.95,true],['Day',10.12,false],['Night',null,null]]";
   assert.ok(source.includes(columns)&&source.includes(rows));
   await route.fulfill({response,body:source.replace(columns,columns+",{name:'Pressure',type:'number'},{name:'Temperature',type:'number'},{name:'Visit',type:'date'},{name:'Lot code',type:'text'}")
    .replace(rows,"[['Day',1,true,2,7,19723,'00123'],['Night',2,true,4,4,19724,'00456'],['Day',3,false,6,5,19728,'00012'],['Swing',null,null,8,6,19730,'00000']]")});
  });
  await page.addInitScript(()=>{
   const user={id:'synthetic-scatter-admin'};
   let role='administrator';
   window.revokeScatter=()=>{role='registered';};
   window.UpskillAuth={getUser:()=>user,isConfigured:()=>true,onChange:listener=>listener(user),
    getClient:()=>({rpc:async()=>({data:role})})};
   window.print=()=>{
    const image=document.querySelector('#pp-scatter-print img');
    window.scatterPrint={ready:image?.complete&&image.naturalWidth>0,mime:image?.src.slice(0,14)};
    window.dispatchEvent(new Event('afterprint'));
   };
   if(window.ClipboardItem&&navigator.clipboard){
    Object.defineProperty(navigator.clipboard,'write',{configurable:true,value:async ([item])=>{
     const blob=await item.getType('image/png');
     window.scatterClipboard=Array.from(new Uint8Array(await blob.slice(0,4).arrayBuffer()));
    }});
   }
  });
  await page.goto(origin+'/pyplot/');
  const ui=page.locator('#pyplot-member');
  const menu=async(category,command)=>{
   await ui.locator('.pp-shell-menubar summary').filter({hasText:new RegExp('^'+category+'$')}).click();
   await ui.getByRole('link',{name:command,exact:true}).click();
  };
  const closeWindows=async()=>{
   const close=ui.getByRole('button',{name:'Close all windows',exact:true});
   if(await close.isVisible())await close.press('Enter');
  };
  await menu('Data','Datasets');
  await page.locator('#dm-sample').click();
  await ui.getByRole('tab',{name:'Sample process measurements',exact:true}).waitFor({timeout:30000}).catch(async error=>{
   throw new Error('Scatterplot sample did not register: '+await page.locator('#dm-status').textContent(),{cause:error});
  });
  await closeWindows();
  const graphHeading=ui.locator('.pp-shell-menubar summary').filter({hasText:/^Graph$/});
  await graphHeading.press('Enter');
  const relationships=graphHeading.locator('..').locator('.pp-chart-family > summary').filter({hasText:/^Relationship Analysis$/});
  await relationships.press('Enter');
  await relationships.locator('..').getByRole('link',{name:'Scatterplot',exact:true}).press('Enter');
  const setup=ui.locator('#pp-scatterplot');
  await setup.getByLabel('X measurement').selectOption({label:'Diameter (mm)'});
  await setup.getByLabel('Y measurement').selectOption({label:'Pressure'});
  await setup.getByRole('button',{name:'Create Scatterplot',exact:true}).click();
  const result=ui.locator('#pp-result-document'),tab=ui.getByRole('tab',{name:/Scatterplot.*Pressure/});
  await tab.waitFor().catch(async error=>{throw Error(await setup.getByRole('status').textContent(),{cause:error});});
  const id=await tab.getAttribute('id');
  await closeWindows();
  const resultsToggle=ui.getByRole('button',{name:'Results',exact:true});
  const worksheetToggle=ui.getByRole('button',{name:'Worksheet',exact:true});
  const worksheet=page.locator('#pp-worksheet-pane');
  const resultsPane=page.locator('#pp-results-pane');
  const divider=ui.getByRole('separator',{name:'Results pane height'});
  const initialSplit=await divider.getAttribute('aria-valuenow');
  const initialWorksheetHeight=await page.locator('#pe-scroll').evaluate(node=>node.clientHeight);
  await resultsToggle.press('Enter');
  await resultsPane.waitFor({state:'hidden'});
  assert.equal(await resultsToggle.getAttribute('aria-expanded'),'false');
  assert.equal(await resultsToggle.evaluate(button=>document.activeElement===button),true);
  assert.equal(await divider.count(),0);
  assert.ok(await page.locator('#pe-scroll').evaluate(node=>node.clientHeight)>initialWorksheetHeight);
  await worksheetToggle.press('Enter');
  await worksheet.waitFor({state:'hidden'});
  await resultsPane.waitFor();
  assert.equal(await resultsToggle.getAttribute('aria-expanded'),'true');
  assert.equal(await worksheetToggle.getAttribute('aria-expanded'),'false');
  await worksheetToggle.press('Enter');
  await divider.waitFor();
  assert.equal(await divider.getAttribute('aria-valuenow'),initialSplit);
  assert.equal(await tab.getAttribute('id'),id);
  await result.getByText('Chart size',{exact:true}).click();
  await result.getByLabel('Width (px)',{exact:true}).fill('640');
  await result.getByLabel('Aspect ratio',{exact:true}).selectOption({label:'16:9 Wide'});
  assert.equal(await result.getByLabel('Height (px)',{exact:true}).inputValue(),'360');
  await result.getByRole('button',{name:'Apply size',exact:true}).click();
  const waitSize=async(width,height)=>{
   await page.waitForFunction(([w,h])=>{
    const layout=document.querySelector('#pp-result-document .pp-result-plot')?._fullLayout;
    return layout?.width===w&&layout?.height===h;
   },[width,height]).catch(async error=>{
    throw new Error('Scatterplot resize: '+JSON.stringify(await result.locator('.pp-result-plot').evaluate(plot=>({
     layout:[plot._fullLayout?.width,plot._fullLayout?.height],size:[plot.clientWidth,plot.clientHeight],
     canvas:plot.closest('.pp-chart-canvas')?.getAttribute('style'),
     controls:document.querySelector('.pp-chart-size-options output')?.textContent,
    }))),{cause:error});
   });
  };
  await waitSize(640,360);
  await result.getByLabel('Scale (%)',{exact:true}).fill('125');
  await result.getByRole('button',{name:'Scale chart',exact:true}).click();
  await waitSize(800,450);
  await result.getByText('Axis bounds',{exact:true}).click();
  await result.getByLabel('Horizontal axis minimum',{exact:true}).fill('0');
  await result.getByLabel('Horizontal axis maximum',{exact:true}).fill('12');
  await result.getByLabel('Vertical axis minimum',{exact:true}).fill('1');
  await result.getByRole('button',{name:'Apply axis bounds',exact:true}).click();
  await page.waitForFunction(()=>{
   const layout=document.querySelector('#pp-result-document .pp-result-plot')?._fullLayout;
   return layout?.xaxis.range.join() === '0,12'&&layout.yaxis.range[0]===1;
  });
  await result.getByRole('button',{name:'Clear axis bounds',exact:true}).click();
  await result.getByRole('button',{name:'Reset to automatic',exact:true}).click();
  await result.getByText('Axis bounds',{exact:true}).click();
  await result.getByText('Chart size',{exact:true}).click();
  const showSummary=result.getByRole('button',{name:'Show data summary',exact:true});
  const hideSummary=result.getByRole('button',{name:'Hide data summary',exact:true});
  const summary=result.getByRole('table',{name:'Usable pairs'});
  const plot=result.locator('.pp-result-plot');
  await plot.locator('.main-svg').first().waitFor();
  assert.equal(await showSummary.getAttribute('aria-expanded'),'false');
  assert.equal(await summary.count(),0);
  const chartNode=await plot.elementHandle();
  await showSummary.press('Enter');
  await summary.waitFor();
  assert.equal(await hideSummary.getAttribute('aria-expanded'),'true');
  await hideSummary.press('Enter');
  await summary.waitFor({state:'hidden'});
  assert.equal(await chartNode.evaluate(node=>node.isConnected),true);
  await showSummary.press('Enter');
  await result.getByText('3 usable pairs of 4 source rows.').waitFor();
  assert.equal(await result.getByRole('row',{name:'Missing 1',exact:true}).count(),1);
  const checkChart=async(y,size)=>page.waitForFunction(({y,size})=>{
   const graph=document.querySelector('#pp-result-document .pp-result-plot');
   const trace=graph?._fullData?.[0];
   return trace?.type==='scatter'&&trace.marker.size===size&&Array.from(trace.x).join()=='1,2,3'&&Array.from(trace.y).join()===y;
  },{y,size});
  await result.locator('.pp-result-plot .main-svg').first().waitFor();
  const original=await summary.innerText();
  await page.setViewportSize({width:2000,height:920});
  const size=await plot.evaluate(node=>({width:node.clientWidth,height:node.clientHeight,
   left:node.getBoundingClientRect().left-node.parentElement.getBoundingClientRect().left,parentWidth:node.parentElement.clientWidth}));
  assert.ok(size.width<size.parentWidth&&size.width/size.height<1.6,JSON.stringify(size));
  assert.ok(Math.abs(size.left-(size.parentWidth-size.width)/2)<=1,JSON.stringify(size));
  await page.setViewportSize({width:390,height:920});
  assert.equal(await plot.evaluate(node=>node.clientWidth<=node.parentElement.clientWidth),true);
  await page.setViewportSize({width:1440,height:920});
  await result.getByRole('button',{name:'Graph Options',exact:true}).click();
  const inspector=result.getByRole('complementary',{name:'Graph Options'});
  await checkThemePresets(inspector);
  const adaptive=inspector.getByText('Ticks and labels',{exact:true});
  await adaptive.click();
  await inspector.getByLabel('Horizontal axis scale',{exact:true}).selectOption('log');
  await inspector.getByLabel('Horizontal axis unit',{exact:true}).fill('mm');
  await inspector.getByText('Dense charts',{exact:true}).click();
  await inspector.getByLabel('Dense point size (px)',{exact:true}).fill('9');
  await inspector.getByLabel('Dense point opacity',{exact:true}).fill('0.4');
  await inspector.getByRole('button',{name:'Apply graph options',exact:true}).click();
  await page.waitForFunction(()=>{
   const chart=document.querySelector('.pp-scatter-plot');
   return chart?._fullLayout?.xaxis?.type==='log'&&chart._fullLayout.xaxis.title.text.includes('(mm)')&&
    chart._fullData[0].marker.size===9&&chart._fullData[0].marker.opacity===.4;
  });
  await inspector.getByRole('button',{name:'Reset all formatting to Auto',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.pp-scatter-plot')?._fullLayout?.xaxis?.type==='linear');
  await inspector.getByText('Axes and reference line',{exact:true}).click();
  await inspector.getByLabel('Y measurement',{exact:true}).selectOption({label:'Temperature'});
  await inspector.getByLabel('Theme marker size',{exact:true}).fill('15');
  const open=inspector.getByRole('button',{name:'Open full graph editor'});
  await open.press('Enter');
  const editor=result.getByRole('dialog',{name:'Graph Options'});
  assert.equal(await editor.getByLabel('Theme marker size',{exact:true}).inputValue(),'15');
  await page.keyboard.press('Escape');
  await editor.waitFor({state:'hidden'});
  assert.equal(await result.getByRole('table',{name:'Usable pairs'}).innerText(),original);
  await inspector.getByLabel('Y measurement',{exact:true}).selectOption({label:'Temperature'});
  await inspector.getByLabel('Theme marker size',{exact:true}).fill('15');
  await inspector.getByText('Marginal plots',{exact:true}).click();
  await inspector.getByLabel('Top marginal (X)',{exact:true}).selectOption('histogram');
  await inspector.getByLabel('Right marginal (Y)',{exact:true}).selectOption('histogram');
  await inspector.getByRole('button',{name:'Apply graph options'}).click();
  await inspector.getByText('Graph options applied.',{exact:true}).waitFor();
  await checkChart('7,4,5',15);
  const checkMarginals=async()=>{
   await result.getByRole('table',{name:'Top histogram (X)',exact:true}).waitFor();
   await result.getByRole('table',{name:'Right histogram (Y)',exact:true}).waitFor();
   await page.waitForFunction(()=>{
    const graph=document.querySelector('#pp-result-document .pp-result-plot');
    const data=graph?._fullData;
    return data?.length===3&&data[1].xaxis==='x'&&data[1].yaxis==='y2'&&
     data[2].xaxis==='x2'&&data[2].yaxis==='y'&&graph._fullLayout.xaxis.domain[1]<1&&graph._fullLayout.yaxis.domain[1]<1;
   });
  };
  await checkMarginals();
  const marginalSize=await plot.evaluate(node=>({width:node.clientWidth,height:node.clientHeight}));
  assert.ok(marginalSize.width<=56*16&&Math.abs(marginalSize.width/marginalSize.height-6/5)<.02,JSON.stringify(marginalSize));
  assert.ok(await plot.evaluate(node=>{
   const {xaxis,yaxis}=node._fullLayout;
   return node.clientWidth/node.clientHeight<1.3&&xaxis._length/yaxis._length<1.7&&yaxis._length>=245;
  }),'Both marginals should leave a readable main plot.');
  const guideSection=inspector.locator('.pp-scatter-guides');
  await guideSection.getByText('Reference lines and target bands',{exact:true}).click();
  const addLine=guideSection.getByRole('button',{name:'Add reference line'});
  await addLine.click();
  const horizontal=guideSection.getByRole('group',{name:'Reference line 1'});
  await horizontal.getByLabel('Position').fill('5');
  await horizontal.getByLabel('Label').fill('Review threshold');
  await horizontal.getByLabel('Line width').fill('3');
  await horizontal.getByLabel('Line style').selectOption('dot');
  await horizontal.getByLabel('Color',{exact:true}).fill('#922222');
  await addLine.click();
  const vertical=guideSection.getByRole('group',{name:'Reference line 2'});
  await vertical.getByLabel('Axis').selectOption('x');
  await vertical.getByLabel('Position').fill('2');
  await vertical.getByLabel('Label').fill('Target X');
  await guideSection.getByRole('button',{name:'Add target band'}).click();
  const band=guideSection.getByRole('group',{name:'Target band 3'});
  await band.getByLabel('From').fill('4');
  await band.getByLabel('To').fill('6');
  await band.getByLabel('Label').fill('Target range');
  await inspector.getByRole('button',{name:'Apply graph options'}).press('Enter');
  const checkGuides=async()=>{
   await result.getByRole('list',{name:'Chart reference lines and target bands'}).getByText('Target range from 4 to 6 on Y.').waitFor();
   await page.waitForFunction(()=>{
    const shapes=document.querySelector('#pp-result-document .pp-result-plot')?.layout?.shapes;
    return shapes?.length===3&&shapes[0].xref==='x domain'&&shapes[0].y0===5&&
     shapes[0].line.color==='#922222'&&shapes[0].line.width===3&&shapes[0].line.dash==='dot'&&
     shapes[1].x0===2&&shapes[1].yref==='y domain'&&
     shapes[2].type==='rect'&&shapes[2].layer==='below'&&shapes[2].y0===4&&shapes[2].y1===6;
   });
  };
  await checkGuides();
  await checkMarginals();
  await inspector.getByLabel('Group by category').selectOption({label:'Shift'});
  if(!(await inspector.getByLabel('Legend visibility').isVisible()))await inspector.getByText('Ticks and labels',{exact:true}).click();
  await inspector.getByLabel('Legend visibility').selectOption('show');
  await inspector.getByLabel('Theme preset').selectOption('ocean-analytics');
  await inspector.getByLabel('Theme marker size',{exact:true}).fill('15');
  await inspector.locator('summary').filter({hasText:/^Lines and markers$/}).click();
  await inspector.getByLabel('Draw',{exact:true}).selectOption('lines+markers');
  await inspector.getByLabel('Marker shape',{exact:true}).selectOption('diamond');
  await inspector.getByLabel('Marker opacity').fill('0.6');
  await inspector.getByLabel('Line color',{exact:true}).fill('#335588');
  await inspector.locator('summary').filter({hasText:/^Trendlines$/}).click();
  await inspector.getByLabel('Trendline method').selectOption('linear');
  await inspector.getByLabel('Trendline scope').selectOption('category');
  await inspector.getByLabel('Equal X and Y scaling').check();
  await inspector.getByLabel('Top marginal (X)',{exact:true}).selectOption('box');
  await inspector.getByLabel('Top box quartile method').selectOption('exclusive');
  await inspector.getByLabel('Top show observations').check();
  await inspector.getByLabel('Top show outliers').check();
  await inspector.getByLabel('Right marginal (Y)',{exact:true}).selectOption('normal');
  await inspector.getByLabel('Right bin start').fill('4');
  await inspector.getByLabel('Right bin end').fill('7');
  await inspector.getByLabel('Right bin width').fill('2');
  await inspector.getByLabel('Right histogram scale').selectOption('density');
  await inspector.getByLabel('Right cumulative histogram').check();
  await inspector.locator('summary').filter({hasText:/^Error bars$/}).click();
  await inspector.getByLabel('Y positive error').selectOption({label:'Pressure'});
  await inspector.getByLabel('Y negative error').selectOption({label:'Temperature'});
  await inspector.locator('summary').filter({hasText:/^Point hover$/}).click();
  await inspector.getByLabel('Show point hover').check();
  await inspector.getByRole('checkbox',{name:'Passed',exact:true}).check();
  await inspector.getByRole('checkbox',{name:'Lot code',exact:true}).check();
  await inspector.getByRole('checkbox',{name:'Show source row'}).check();
  await inspector.getByRole('button',{name:'Move up Lot code'}).press('Enter');
  const hoverPreview=inspector.locator('.pp-hover-settings dl');
  await hoverPreview.getByText('00123',{exact:true}).waitFor().catch(async error=>{
   throw Error('Tooltip preview: '+await inspector.locator('.pp-hover-settings').innerText(),{cause:error});
  });
  assert.deepEqual(await hoverPreview.locator('dt').allTextContents(),['X','Y','Source row','Lot code','Passed']);
  await inspector.getByLabel('X and Y decimal places').fill('2');
  await inspector.getByRole('button',{name:'Apply graph options'}).press('Enter');
  const checkDesign=async(method='linear',layered=false)=>{
   await result.getByRole('list',{name:'Scatterplot categories'}).getByText('Day: 2 usable pairs').waitFor();
   await result.getByText(/Top box plot \(X\): median 2/).waitFor();
   await result.getByText('Top box quartile method: exclusive median of halves.').waitFor();
   await result.getByText('Right histogram range: 3 pairs inside, 0 outside.').waitFor();
   await result.getByRole('table',{name:'Right histogram with normal fit (Y)'}).getByRole('columnheader',{name:'Cumulative proportion'}).waitFor();
   await result.getByText(/Normal fit on Y: mean/).waitFor();
   if(method==='linear'){
    await result.getByRole('list',{name:'Linear fits'}).getByText(/Night: At least two distinct X values/).waitFor();
   }else{
    await result.getByRole('list',{name:'Smoothed trendlines'}).getByText(/Day: moving average with a 2-pair window/).waitFor();
    await result.getByRole('list',{name:'Smoothed trendlines'}).getByText(/Night: This series has fewer pairs/).waitFor();
   }
   await result.getByText(/Y error bars: 3 pairs with asymmetric errors/).waitFor();
   await result.getByRole('table',{name:'Usable pairs'}).getByRole('columnheader',{name:'Passed'}).waitFor();
   await page.waitForFunction(({method,layered})=>{
    const graph=document.querySelector('#pp-result-document .pp-result-plot');
    const traces=graph?._fullData;
    const histogram=traces?.find(trace=>trace.name==='Right histogram');
    const day=traces?.[layered?1:0],night=traces?.[layered?0:1];
    return traces?.length===9&&day.name==='Day'&&night.name==='Night'&&day.legendrank===0&&night.legendrank===1&&
     Array.from(day.x).join()==='1,3'&&day.marker.size===15&&day.marker.symbol==='diamond'&&
     day.marker.opacity===.6&&day.line.color==='#335588'&&
     !day.error_y.symmetric&&day.error_y.array.join()==='2,6'&&day.error_y.arrayminus.join()==='7,5'&&
     day.hovertemplate.includes('%{x:.2f}')&&day.text[0]==='Lot code: 00123<br>Passed: true'&&day.customdata[0]===1&&
     (method==='linear'?traces[2].name==='Day linear fit':
      traces[2].name==='Day moving average'&&traces[2].mode==='markers'&&traces[2].x[0]===3&&traces[2].y[0]===6)&&
     traces[3].name==='Top box plot'&&traces[5].name==='Top box observations'&&
     traces[6].name==='Top box mean'&&traces[8].name==='Right normal fit'&&histogram?.x.at(-1)===1&&
     graph.layout.yaxis.scaleanchor==='x'&&graph._fullLayout.showlegend;
   },{method,layered});
  };
  await checkDesign();
  // Plotly's transparent drag layer receives pointer events above the marks.
  await result.locator('.pp-result-plot .scatterlayer .point').first().hover({force:true});
  await result.locator('.pp-result-plot .hovertext').getByText(/Lot code: 00123/).waitFor();
  await result.locator('.pp-result-plot .hovertext').getByText(/Passed: true/).waitFor();
  await result.getByText('Inspect a plotted point',{exact:true}).press('Enter');
  const pointInspector=result.locator('.pp-point-inspector');
  await pointInspector.getByLabel('Source row').fill('2');
  await pointInspector.getByRole('button',{name:'Inspect point'}).press('Enter');
  await pointInspector.getByText('00456',{exact:true}).waitFor();
  await inspector.getByLabel('Trendline scope').selectOption('all');
  await inspector.getByLabel('Regression intervals').selectOption('both');
  await inspector.getByRole('checkbox',{name:'Show regression equation',exact:true}).check();
  await inspector.getByRole('checkbox',{name:'Show R²',exact:true}).check();
  await inspector.getByRole('button',{name:'Apply graph options'}).press('Enter');
  await page.waitForFunction(()=>{
   const graph=document.querySelector('#pp-result-document .pp-result-plot');
   return graph?.data?.some(trace=>trace.name==='All pairs 95% prediction interval'&&trace.fill==='toself')&&
    graph.data.some(trace=>trace.name==='All pairs 95% confidence interval'&&trace.fill==='toself')&&
    graph.layout.annotations.some(note=>note.text.includes('y =')&&note.text.includes('R²'));
  });
  await inspector.getByRole('checkbox',{name:'Show regression equation',exact:true}).uncheck();
  await inspector.getByRole('button',{name:'Apply graph options'}).press('Enter');
  await page.waitForFunction(()=>{
   const labels=document.querySelector('#pp-result-document .pp-result-plot')?.layout?.annotations;
   return labels?.some(note=>note.text.includes('R²'))&&!labels.some(note=>note.text.includes('y ='));
  });
  await inspector.getByLabel('Trendline method').selectOption('lowess');
  await inspector.getByLabel('Trendline scope').selectOption('all');
  await inspector.getByLabel('LOWESS span (%)',{exact:true}).fill('100');
  await inspector.getByRole('button',{name:'Apply graph options'}).press('Enter');
  await result.getByRole('list',{name:'Smoothed trendlines'}).getByText(/All pairs: LOWESS with a 100% span/).waitFor();
  await page.waitForFunction(()=>document.querySelector('#pp-result-document .pp-result-plot')?._fullData?.some(
   trace=>trace.name==='All pairs LOWESS'&&trace.x.join()==='1,2,3'));
  await inspector.getByLabel('Trendline method').selectOption('moving-average');
  await inspector.getByLabel('Trendline scope').selectOption('category');
  await inspector.getByLabel('Moving-average window (pairs)',{exact:true}).fill('2');
  await inspector.locator('summary').filter({hasText:/^Series layers$/}).click();
  await inspector.getByRole('button',{name:'Move Day toward front'}).press('Enter');
  await inspector.locator('summary').filter({hasText:/^Point selection styles$/}).click();
  await inspector.getByLabel('Enable point selection').check();
  await inspector.getByLabel('Selected point color',{exact:true}).fill('#ad5221');
  await inspector.getByLabel('Selected point size',{exact:true}).fill('21');
  await inspector.getByLabel('Selected point opacity',{exact:true}).fill('0.9');
  await inspector.getByLabel('Unselected point color',{exact:true}).fill('#345779');
  await inspector.getByLabel('Unselected point size',{exact:true}).fill('8');
  await inspector.getByLabel('Unselected point opacity',{exact:true}).fill('0.3');
  await inspector.getByRole('button',{name:'Apply graph options'}).press('Enter');
  await checkDesign('moving-average',true);
  const selection=result.getByRole('group',{name:'Chart point selection'});
  const selectRow=async row=>{
   const field=selection.getByRole('textbox',{name:'Select displayed source rows'});
   await field.fill(String(row));await field.press('Enter');
   await selection.getByText('1 of 3 displayed points selected.').waitFor();
   await page.waitForFunction(row=>{
    const graph=document.querySelector('#pp-result-document .pp-result-plot');
    const traces=graph?._fullData;
    return traces?.slice(0,2).filter(trace=>trace.selectedpoints?.length===1)
     .some(trace=>trace.customdata[trace.selectedpoints[0]]===row);
   },row);
  };
  await selectRow(2);
  await page.waitForFunction(()=>{
   const points=[...document.querySelectorAll('#pp-result-document .pp-result-plot .scatterlayer .trace .points .point')];
   return points.some(point=>point.style.fill==='rgb(173, 82, 33)'&&point.style.opacity==='0.9')&&
    points.some(point=>point.style.fill==='rgb(52, 87, 121)'&&point.style.opacity==='0.3');
  });
  await selection.getByRole('button',{name:'Clear selection'}).press('Enter');
  await selection.getByText('0 of 3 displayed points selected.').waitFor();
  const dayPoint=result.locator('.pp-result-plot .scatterlayer .trace').nth(1).locator('.point').first();
  await dayPoint.scrollIntoViewIfNeeded();
  const bounds=await dayPoint.boundingBox();
  const center={x:bounds.x+bounds.width/2,y:bounds.y+bounds.height/2};
  await page.mouse.move(center.x-9,center.y-9);
  await page.mouse.down();
  await page.mouse.move(center.x+9,center.y+9,{steps:8});
  await page.mouse.up();
  await selection.getByText('1 of 3 displayed points selected.').waitFor();
  await page.waitForFunction(()=>document.querySelector('#pp-result-document .pp-result-plot')?._fullData?.[1].selectedpoints?.join()==='0');
  const topMarginal=inspector.getByLabel('Top marginal (X)',{exact:true});
  const rightMarginal=inspector.getByLabel('Right marginal (Y)',{exact:true});
  const topGrouping=inspector.getByLabel('Top marginal grouping',{exact:true});
  const rightGrouping=inspector.getByLabel('Right marginal grouping',{exact:true});
  assert.equal(await topMarginal.locator('option').count(),13);
  assert.equal(await topGrouping.inputValue(),'pooled');
  await topMarginal.selectOption('histogram-kde');
  await rightMarginal.selectOption('raincloud');
  await topGrouping.selectOption('grouped');
  await rightGrouping.selectOption('grouped');
  await inspector.getByRole('button',{name:'Apply graph options'}).press('Enter');
  await page.waitForFunction(()=>{
   const plot=document.querySelector('#pp-result-document .pp-result-plot');
   const traces=plot?._fullData??[];
   const selected=traces.find(trace=>trace.name==='Day'&&trace.yaxis==='y');
   return selected&&traces.some(trace=>trace.name==='Top · Day kde fit'&&trace.line.color===selected.marker.color)&&
    traces.some(trace=>trace.name==='Top · Night histogram'&&trace.yaxis==='y2')&&
    traces.some(trace=>trace.name==='Right · Day raincloud observations'&&trace.xaxis==='x2')&&
    traces.some(trace=>trace.name==='Right · Night box mean'&&trace.marker.symbol==='diamond'&&trace.xaxis==='x2');
  });
  await result.getByRole('heading',{name:/Right marginal · Day · 2 usable pairs/}).waitFor();
  const scatterLayout=result.getByLabel('Group layout',{exact:true});
  await scatterLayout.selectOption('grid');
  const scatterCards=result.locator('.pp-scatter-panel-grid > section');
  await scatterCards.nth(1).locator('.js-plotly-plot .main-svg').first().waitFor();
  await scatterCards.getByRole('button',{name:'Night',exact:true}).press('Enter');
  assert.equal(await scatterCards.getByRole('button',{name:'Night',exact:true}).getAttribute('aria-pressed'),'true');
  await scatterLayout.selectOption('single');
  assert.equal(await scatterCards.count(),1);
  await scatterLayout.selectOption('overlay');
  // Restore the original configuration before testing its persistence and exports.
  await topGrouping.selectOption('pooled');
  await rightGrouping.selectOption('pooled');
  await topMarginal.selectOption('box');
  await rightMarginal.selectOption('normal');
  await inspector.getByLabel('Top box quartile method').selectOption('exclusive');
  await inspector.getByLabel('Top show observations').check();
  await inspector.getByLabel('Top show outliers').check();
  await inspector.getByLabel('Right bin start').fill('4');
  await inspector.getByLabel('Right bin end').fill('7');
  await inspector.getByLabel('Right bin width').fill('2');
  await inspector.getByLabel('Right histogram scale').selectOption('density');
  await inspector.getByLabel('Right cumulative histogram').check();
  await inspector.getByRole('button',{name:'Apply graph options'}).press('Enter');
  await checkDesign('moving-average',true);
  const editedTab=ui.getByRole('tab',{name:/Scatterplot.*Temperature/});
  assert.equal(await editedTab.getAttribute('id'),id);
  const toolbar=ui.locator('.pp-shell-toolbar');
  await toolbar.getByRole('button',{name:'Open',exact:true}).click();
  await page.locator('#wp-name').fill('Scatterplot workspace');
  const enableLocal=async()=>{
   await page.locator('#wp-consent-check').check();
   await page.locator('#wp-enable').click();
  };
  await enableLocal();
  await closeWindows();
  await resultsToggle.press('Enter');
  await resultsPane.waitFor({state:'hidden'});
  await toolbar.getByRole('button',{name:'Save',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
  await toolbar.getByRole('button',{name:'New',exact:true}).click();
  await editedTab.waitFor({state:'hidden'});
  await enableLocal();
  await ui.getByText('Actions for Scatterplot workspace',{exact:true}).click();
  await page.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-status').textContent.includes('Project restored.'));
  await closeWindows();
  await resultsPane.waitFor({state:'hidden'});
  await worksheet.waitFor();
  assert.equal(await resultsToggle.getAttribute('aria-expanded'),'false');
  await resultsToggle.press('Enter');
  await tab.or(ui.getByRole('tab',{name:/Scatterplot.*Temperature/})).first().waitFor();
  assert.equal(await hideSummary.getAttribute('aria-expanded'),'true');
  await summary.waitFor();
  await checkDesign('moving-average',true);
  await selection.getByText('0 of 3 displayed points selected.').waitFor();
  await selectRow(2);
  await checkGuides();
  assert.equal(await editedTab.getAttribute('id'),id);
  const editAnalysis=result.getByRole('button',{name:'Edit analysis',exact:true});
  const analysisEditor=result.getByRole('complementary',{name:'Edit Scatterplot',exact:true});
  const analysisSections=analysisEditor.getByRole('navigation',{name:'Analysis settings'});
  const jumpTo=name=>analysisSections.getByRole('button',{name,exact:true}).click();
  await editAnalysis.click();
  await analysisEditor.getByLabel('X measurement',{exact:true}).waitFor();
  assert.equal(await analysisEditor.getByLabel('Trendline method',{exact:true}).isVisible(),false);
  assert.equal(await editor.isVisible(),false);
  const chartSurface=result.locator('.pp-result-plot:visible').first();
  const [plotBox,editorBox]=await Promise.all([chartSurface.boundingBox(),analysisEditor.boundingBox()]);
  assert.ok(plotBox.x+plotBox.width<=editorBox.x+1,'The chart and editor must not overlap');
  assert.ok(plotBox.y<editorBox.y+editorBox.height,'The chart should remain beside the editor');
  const settingsDivider=analysisEditor.getByRole('separator',{name:'Settings sidebar width',exact:true});
  const originalSidebarWidth=(await analysisSections.boundingBox()).width;
  await settingsDivider.press('ArrowRight');
  assert.ok((await analysisSections.boundingBox()).width>originalSidebarWidth);
  await settingsDivider.press('ArrowLeft');
  assert.ok(Math.abs((await analysisSections.boundingBox()).width-originalSidebarWidth)<=1);
  const chartAfterResize=await chartSurface.boundingBox();
  assert.ok(chartAfterResize.width>0&&chartAfterResize.x+chartAfterResize.width<=editorBox.x+1);
  const search=analysisEditor.getByRole('searchbox',{name:'Find a setting'});
  const trendlines=analysisSections.getByRole('button',{name:'Trendlines ›',exact:true});
  await trendlines.press('Enter');
  assert.equal(await analysisSections.getByRole('button',{name:'Trendline method ›',exact:true}).count(),0);
  await search.fill('Statistics Trendlines');
  const matchingSettings=await analysisSections.locator('button').count();
  assert.ok(matchingSettings>0,'A section-name search finds its controls');
  assert.ok(await analysisEditor.getByText(matchingSettings+' matching settings',{exact:true}).isVisible());
  assert.ok(await analysisEditor.getByLabel('Trendline method',{exact:true}).isVisible());
  assert.equal(await analysisEditor.getByLabel('X measurement',{exact:true}).isVisible(),false);
  await analysisSections.getByTitle('Statistics › Trendlines › Trendline method',{exact:true}).click();
  assert.equal(await analysisEditor.getByLabel('Trendline method',{exact:true}).evaluate(node=>node===document.activeElement),true);
  if(process.env.PP_SHELL_SCREENSHOTS)await page.screenshot({path:process.env.PP_SHELL_SCREENSHOTS+'/scatterplot-settings-sidebar.png'});
  await search.fill('theme marker size');
  assert.equal(await analysisEditor.getByLabel('Theme marker size',{exact:true}).inputValue(),'15');
  const applyChanges=analysisEditor.getByRole('button',{name:'Apply changes',exact:true});
  const beforeScroll=await applyChanges.boundingBox();
  const resultsBounds=await resultsPane.boundingBox();
  assert.ok(beforeScroll.y+beforeScroll.height<=resultsBounds.y+resultsBounds.height,'Apply should be visible above the worksheet');
  await analysisEditor.locator('.pp-analysis-editor-body').evaluate(body=>{body.scrollTop=body.scrollHeight;});
  assert.equal((await applyChanges.boundingBox()).y,beforeScroll.y);
  await analysisEditor.getByLabel('Theme marker size',{exact:true}).fill('19');
  await page.keyboard.press('Escape');
  await analysisEditor.waitFor({state:'hidden'});
  assert.equal(await editAnalysis.evaluate(button=>button===document.activeElement),true);
  await page.setViewportSize({width:620,height:780});
  await editAnalysis.click();
  await analysisEditor.getByLabel('X measurement',{exact:true}).waitFor();
  await page.waitForFunction(()=>{
   const x=document.querySelector('[aria-labelledby="pp-result-option-scatterX"]')?.getBoundingClientRect();
   const y=document.querySelector('[aria-labelledby="pp-result-option-scatterY"]')?.getBoundingClientRect();
   return x?.height&&y?.height&&y.top>=x.bottom;
  });
  await analysisEditor.getByRole('button',{name:'Discard changes',exact:true}).click();
  await page.setViewportSize({width:1440,height:920});
  await result.locator('summary').filter({hasText:/^Export chart$/}).click();
  const chooseFormat=result.getByRole('combobox',{name:'Export format'});
  async function exportFile(format,suffix,base='scatterplot'){
   await chooseFormat.selectOption(format);
   const [download]=await Promise.all([
    page.waitForEvent('download'),result.getByRole('button',{name:'Download',exact:true}).click(),
   ]);
   assert.equal(download.suggestedFilename(),base+'.'+suffix);
   return readFile(await download.path());
  }
  assert.equal((await exportFile('png','png')).subarray(0,4).toString('hex'),'89504e47');
  assert.equal((await exportFile('jpeg','jpeg')).subarray(0,2).toString('hex'),'ffd8');
  const svg=(await exportFile('svg','svg')).toString();
  assert.match(svg,/<svg\b/);
  assert.match(svg,/Review threshold/);
  const config=JSON.parse(await exportFile('json','json'));
  assert.equal(config.kind,'scatterplot');
  assert.equal(config.request.method,'paired-alignment');
  assert.equal(config.request.source.version,1);
  assert.equal(config.graph.overrides.markerSize,15);
  assert.equal(config.graph.presetId,'ocean-analytics');
  assert.equal(config.graph.formatting.scatterStyle.mode,'lines+markers');
  assert.equal(config.graph.formatting.scatterStyle.seriesOrder.length,2);
  assert.deepEqual(config.graph.formatting.scatterStyle.selection,{
   selected:{color:'#ad5221',size:21,opacity:.9},unselected:{color:'#345779',size:8,opacity:.3},
  });
  assert.match(svg,/rgb\(173, 82, 33\)/);
  assert.equal(typeof config.request.options.categoryColumnId,'string');
  assert.deepEqual(config.request.options.marginalTypes,{top:'box',right:'normal'});
  assert.deepEqual(config.request.options.marginalDetails,{
   top:{quartiles:'exclusive',showOutliers:true,showPoints:true},
   right:{scale:'density',cumulative:true,range:{start:4,end:7,width:2}},
  });
  assert.deepEqual(config.request.options.smoothFit,{method:'moving-average',scope:'category',window:2});
  assert.ok(config.request.options.errors.y.minus);
  assert.equal(config.request.options.hover.digits,2);
  assert.equal(config.request.options.hover.columnIds.length,2);
  assert.equal(config.request.options.hover.showSourceRow,true);
  assert.deepEqual(config.graph.formatting.guides,[
   {kind:'line',axis:'y',label:'Review threshold',color:'#922222',value:5,width:3,dash:'dot'},
   {kind:'line',axis:'x',label:'Target X',color:null,value:2,width:2,dash:'dash'},
   {kind:'band',axis:'y',label:'Target range',color:null,from:4,to:6,opacity:.2},
  ]);
  assert.deepEqual(config.request.options.marginals,{top:true,right:true});
  assert.deepEqual(Object.keys(config),['schemaVersion','kind','request','graph']);
  assert.equal((await exportFile('csv','csv')).toString(),'source_row,x,y\r\n1,1,7\r\n2,2,4\r\n3,3,5\r\n');
  await result.getByRole('button',{name:'Print chart'}).click();
  await page.waitForFunction(()=>window.scatterPrint?.ready&&window.scatterPrint.mime==='data:image/png');
  assert.equal(await page.locator('#pp-scatter-print').count(),0);
  const copy=result.getByRole('button',{name:'Copy chart'});
  if(await copy.isVisible()){
   await copy.click();
   await page.waitForFunction(()=>window.scatterClipboard?.join()==='137,80,78,71');
  }
  if(process.env.PYPLOT_AXE_SCRIPT){
   await page.addScriptTag({path:process.env.PYPLOT_AXE_SCRIPT});
   const violations=await result.evaluate(async element=>{
    const {violations}=await window.axe.run(element,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}});
    return violations.map(({id,nodes})=>({id,targets:nodes.map(node=>node.target)}));
   });
   assert.deepEqual(violations,[]);
  }
  await editAnalysis.click();
  await analysisEditor.getByLabel('X measurement').selectOption({label:'Visit'});
  await jumpTo('Axes');
  await analysisEditor.getByText('Axes and reference line',{exact:true}).click();
  await analysisEditor.getByLabel('Secondary Y measurement').selectOption({label:'Pressure'});
  await analysisEditor.getByText('Time axis',{exact:true}).click();
  await analysisEditor.getByLabel('Hide weekends').check();
  await analysisEditor.getByLabel('Dates to hide (YYYY-MM-DD, comma-separated)',{exact:true}).fill('2024-01-03');
  await analysisEditor.getByLabel('Show range slider').check();
  await analysisEditor.getByLabel('Visible range start (UTC)').fill('2024-01-01');
  await analysisEditor.getByLabel('Visible range end (UTC)').fill('2024-01-09');
  await applyChanges.press('Enter');
  await analysisEditor.waitFor({state:'hidden'});
  const assertAxes=async()=>{
   await result.getByRole('table',{name:'Secondary Y pairs'}).getByRole('cell',{name:'2024-01-08'}).waitFor();
   await result.locator('.pp-result-plot .rangeslider-container').waitFor();
   await page.waitForFunction(()=>{
    const chart=document.querySelector('#pp-result-document .pp-result-plot');
    return chart?._fullLayout?.xaxis.type==='date'&&chart._fullLayout.yaxis3?.overlaying==='y'&&
     chart._fullLayout.yaxis3.side==='right'&&chart._fullLayout.yaxis2.domain[0]>.7&&
     chart._fullLayout.xaxis.rangebreaks.length===2&&chart._fullData.some(trace=>trace.yaxis==='y3'&&trace.name==='Pressure · Day');
   }).catch(async error=>{
    const layout=await result.locator('.pp-result-plot').evaluate(chart=>({
     x:chart._fullLayout?.xaxis.type,breaks:chart._fullLayout?.xaxis.rangebreaks,
     topDomain:chart._fullLayout?.yaxis2?.domain,right:chart._fullLayout?.yaxis3?.side,traces:chart._fullData?.map(trace=>[trace.name,trace.yaxis]),
    }));
    throw new Error(JSON.stringify(layout),{cause:error});
   });
  };
  await assertAxes();
  const axisRange=()=>page.locator('#pp-result-document .pp-result-plot').evaluate(chart=>chart._fullLayout.xaxis.range.join(','));
  const originalRange=await axisRange();
  const handle=result.locator('.pp-result-plot .rangeslider-grabarea-min');
  await handle.scrollIntoViewIfNeeded();
  const sliderBounds=await handle.boundingBox();
  await page.mouse.move(sliderBounds.x+sliderBounds.width/2,sliderBounds.y+sliderBounds.height/2);
  await page.mouse.down();
  await page.mouse.move(sliderBounds.x+sliderBounds.width/2+70,sliderBounds.y+sliderBounds.height/2,{steps:10});
  await page.mouse.up();
  await page.waitForFunction(original=>document.querySelector('#pp-result-document .pp-result-plot')._fullLayout.xaxis.range.join(',')!==original,
   originalRange);
  assert.equal((await exportFile('csv','csv')).toString(),
   'source_row,x,y,y_secondary\r\n1,2024-01-01,7,2\r\n2,2024-01-02,4,4\r\n3,2024-01-06,5,6\r\n4,2024-01-08,6,8\r\n');
  const axisConfig=JSON.parse(await exportFile('json','json'));
  assert.equal(axisConfig.request.options.dateX,true);
  assert.ok(axisConfig.request.options.secondaryYColumnId);
  assert.deepEqual(axisConfig.graph.formatting.timeAxis,{weekends:true,offHours:null,dates:['2024-01-03'],slider:true,
   range:[Date.UTC(2024,0,1),Date.UTC(2024,0,9)]});
  await toolbar.getByRole('button',{name:'Save',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
  await toolbar.getByRole('button',{name:'New',exact:true}).click();
  await result.waitFor({state:'hidden'});
  await enableLocal();
  await ui.getByText('Actions for Scatterplot workspace',{exact:true}).click();
  await page.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-status').textContent.includes('Project restored.'));
  await closeWindows();
  await assertAxes();
  assert.equal(await axisRange(),originalRange);
  if(process.env.PYPLOT_AXE_SCRIPT){
   const violations=await result.evaluate(async element=>{
    const {violations}=await window.axe.run(element,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}});
    return violations.map(({id,nodes})=>({id,targets:nodes.map(node=>node.target)}));
   });
   assert.deepEqual(violations,[]);
  }
  await editAnalysis.click();
  await jumpTo('Layout');
  await analysisEditor.getByText('Facets and animation',{exact:true}).click();
  await analysisEditor.getByLabel('Facet by category').check();
  await analysisEditor.getByLabel('Panels per row').fill('2');
  await applyChanges.press('Enter');
  const checkFacets=async()=>{
   const panels=result.getByRole('list',{name:'Facet panels'});
   await panels.getByText('Night',{exact:true}).waitFor();
   await panels.getByText('Day',{exact:true}).waitFor();
   await panels.getByText('Swing',{exact:true}).waitFor();
   await page.waitForFunction(()=>{
    const chart=document.querySelector('#pp-result-document .pp-presentation-plot');
    const layout=chart?._fullLayout;
    return layout?.yaxis3?.domain?.[1]<layout.yaxis.domain[0]&&layout.yaxis4?.overlaying==='y'&&
     layout.yaxis5?.overlaying==='y2'&&layout.yaxis6?.overlaying==='y3'&&
     layout.xaxis.domain[0]===layout.xaxis3.domain[0]&&layout.xaxis2.domain[0]>layout.xaxis.domain[0]&&
     layout.xaxis.range.join()===layout.xaxis3.range.join();
   });
   const gap=await result.locator('.pp-presentation-plot').evaluate(chart=>{
    const lower=[...chart.querySelectorAll('.annotation-text')].find(label=>label.textContent==='Swing');
    const upper=[...chart.querySelectorAll('.g-xtitle text,.g-x2title text')];
    if(!lower||upper.length!==2)return null;
    return lower.getBoundingClientRect().top-Math.max(...upper.map(label=>label.getBoundingClientRect().bottom));
   });
   assert.ok(gap!==null&&gap>=8,'Expected at least 8px between the lower facet title and the upper X-axis titles, received '+gap);
  };
  await checkFacets();
  await editAnalysis.click();
  await jumpTo('Layout');
  await analysisEditor.getByText('Facets and animation',{exact:true}).click();
  await analysisEditor.getByLabel('Animation time column').selectOption({label:'Visit'});
  await analysisEditor.getByLabel('Frame interval (UTC)').selectOption('day');
  await analysisEditor.getByLabel('Milliseconds per frame').fill('500');
  await applyChanges.press('Enter');
  const animation=result.getByRole('group',{name:'Time animation'});
  await animation.getByText(/Frame 1 of 4 · 2024-01-01/).waitFor();
  await checkFacets();
  const frame=animation.getByRole('slider',{name:'Frame'});
  await frame.press('ArrowRight');
  await animation.getByText(/Frame 2 of 4 · 2024-01-02/).waitFor();
  const framePoints=await result.locator('.pp-presentation-plot').evaluate(plot=>plot.data
   .filter(trace=>trace.x[0]!==null).map(trace=>[trace.name,Array.from(trace.x)]));
  assert.deepEqual(framePoints,[['Night',[Date.UTC(2024,0,2)]],['Pressure · Night',[Date.UTC(2024,0,2)]]]);
  await animation.getByRole('button',{name:'Play animation'}).click();
  assert.equal(await animation.getByRole('status').getAttribute('aria-busy'),'true');
  await animation.getByText(/Frame 4 of 4 · 2024-01-08/).waitFor();
  await animation.getByRole('button',{name:'Play animation'}).waitFor();
  assert.equal(await animation.getByRole('status').getAttribute('aria-busy'),'false');
  await animation.getByRole('button',{name:'Previous frame'}).press('Enter');
  await animation.getByText(/Frame 3 of 4/).waitFor();
  const nextFrame=animation.getByRole('button',{name:'Next frame'});
  await nextFrame.press('Enter');
  await animation.getByText(/Frame 4 of 4/).waitFor();
  assert.equal(await nextFrame.getAttribute('aria-disabled'),'true');
  assert.equal(await nextFrame.evaluate(button=>button===document.activeElement),true);
  assert.equal((await exportFile('csv','csv')).toString(),
   'source_row,x,y,y_secondary\r\n1,2024-01-01,7,2\r\n2,2024-01-02,4,4\r\n3,2024-01-06,5,6\r\n4,2024-01-08,6,8\r\n');
  const presentation=JSON.parse(await exportFile('json','json'));
  assert.deepEqual(presentation.graph.formatting.presentation,{facetColumns:2,frameMs:500});
  assert.equal(presentation.request.options.animation.interval,'day');
  await toolbar.getByRole('button',{name:'Save',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
  await toolbar.getByRole('button',{name:'New',exact:true}).click();
  await result.waitFor({state:'hidden'});
  await enableLocal();
  await ui.getByText('Actions for Scatterplot workspace',{exact:true}).click();
  await page.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-status').textContent.includes('Project restored.'));
  await closeWindows();
  await animation.getByText(/Frame 1 of 4 · 2024-01-01/).waitFor();
  await checkFacets();
  assert.match((await exportFile('svg','svg')).toString(),/<svg\b/);
  if(process.env.PYPLOT_AXE_SCRIPT){
   const violations=await result.evaluate(async element=>{
    const {violations}=await window.axe.run(element,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}});
    return violations.map(({id,nodes})=>({id,targets:nodes.map(node=>node.target)}));
   });
   assert.deepEqual(violations,[]);
  }
  await closeWindows();
  await graphHeading.press('Enter');
  const familyMenu=graphHeading.locator('..').locator('.pp-shell-menu-items');
  const families=familyMenu.locator('.pp-chart-family > summary');
  assert.deepEqual(await families.allTextContents(),
    ['Distribution Analysis','Relationship Analysis','Comparison Analysis','Quality Analysis','PlotFusion']);
  assert.equal(await familyMenu.getByRole('button').count(),0);
  const quality=families.filter({hasText:/^Quality Analysis$/});
  await quality.press('Enter');
  assert.deepEqual(await quality.locator('..').getByRole('button').allTextContents(),
    ['Pareto Chart','Run Chart','I-MR Chart','Xbar–R Chart','Xbar–S Chart','Median–R Chart','C Chart','U Chart','P Chart','NP Chart']);
  await quality.press('Escape');
  assert.equal(await quality.locator('..').getAttribute('open'),null);
  assert.equal(await quality.evaluate(node=>node===document.activeElement),true);
  const fusion=families.filter({hasText:/^PlotFusion$/});
  await fusion.press('Enter');
  const fusionCharts=fusion.locator('..').locator('.pp-chart-family-items');
  assert.deepEqual(await fusionCharts.getByRole('button').allTextContents(),['Scatter & Bubble Fusion','ScatterPlot Trio','BoxViolin','Box Plot + Histogram','Marginal Plot','ECDF + Probability Plot','Raincloud Plot','Residual360']);
  assert.deepEqual(await fusionCharts.locator('button svg').evaluateAll(icons=>icons.map(icon=>icon.dataset.icon)),
    ['scatter-bubble-fusion','scatter-trio','boxviolin','box-histogram','marginal-plot','ecdf-probability','raincloud','residual360']);
  const graphMenu=ui.locator('.pp-shell-toolbar summary').filter({hasText:/^Graph$/});
  await graphMenu.press('Enter');
  const plotCommands=graphMenu.locator('..').locator('.pp-shell-menu-items');
  assert.equal(await plotCommands.locator('.pp-chart-family').count(),0);
  assert.deepEqual(await plotCommands.getByRole('button').allTextContents(),
    ['Scatterplot','3D Scatter & Bubble Plot','Marginal Plot','Residual360','Scatter & Bubble Fusion','ScatterPlot Trio','Histogram','Box Plot','BoxViolin','Box Plot + Histogram','Raincloud Plot','Violin Plot','Enhanced Generalized Scatterplot Matrix (GPM)','Scatter Matrix','Correlation Heatmap','Correlation Bubble Matrix','Density Plot','Simple Linear Regression','Quantile Regression Plot',
      'ECDF Plot','Probability Plot','Distribution Fit Comparison','ECDF + Probability Plot','Pareto Chart','Time Series Plot','Bar Chart','Tornado Chart']);
  assert.deepEqual(await plotCommands.locator('button svg').evaluateAll(icons=>icons.map(icon=>icon.dataset.icon)),
    ['scatterplot','scatter-3d','marginal-plot','residual360','scatter-bubble-fusion','scatter-trio','histogram','boxplot','boxviolin','box-histogram','raincloud','violin','generalized-scatter-matrix','scatter-matrix','correlation-heatmap','correlation-bubble-matrix','density','regression','quantile-regression','ecdf','probability','distribution-fit-comparison','ecdf-probability','pareto','time-series','bar-chart','tornado']);
  await plotCommands.getByRole('button',{name:'Marginal Plot',exact:true}).press('Enter');
  await ui.getByRole('dialog',{name:'Marginal Plot',exact:true}).getByRole('heading',{name:'Marginal Plot',exact:true}).waitFor();
  await setup.getByLabel('X measurement').selectOption({label:'Diameter (mm)'});
  await setup.getByLabel('Y measurement').selectOption({label:'Pressure'});
  await setup.getByLabel('Category (optional)').selectOption({label:'Shift'});
  await setup.getByLabel('Layer 2 Top marginal (X)',{exact:true}).selectOption('kde');
  await setup.getByLabel('Layer 2 Right marginal (Y)',{exact:true}).selectOption('ecdf');
  await setup.getByRole('button',{name:'Create Marginal Plot',exact:true}).click();
  const marginalTab=ui.getByRole('tab',{name:/Marginal Plot.*Pressure/});
  await marginalTab.waitFor();
  await closeWindows();
  await page.waitForFunction(()=>{
   const traces=document.querySelector('#pp-result-document .js-plotly-plot')?.data??[];
   return [['x','y2'],['x','y4'],['x2','y'],['x3','y']].every(([x,y])=>
    traces.some(trace=>trace.xaxis===x&&trace.yaxis===y));
  });
  const marginalConfig=JSON.parse(await exportFile('json','json','marginal-plot'));
  assert.equal(marginalConfig.request.options.marginalPlot,true);
  assert.deepEqual(marginalConfig.request.options.outerMarginals.marginalTypes,{top:'kde',right:'ecdf'});
  await result.getByRole('button',{name:'Edit analysis',exact:true}).click();
  const marginalEditor=result.getByRole('complementary',{name:'Edit Marginal Plot'});
  const sidebar=marginalEditor.getByRole('navigation',{name:'Analysis settings'});
  const layerOneNav=sidebar.getByRole('button',{name:'Marginal layer 1 ›',exact:true});
  const layerTwoNav=sidebar.getByRole('button',{name:'Marginal layer 2 ›',exact:true});
  const layerOneTop=marginalEditor.getByLabel('Top marginal (X)',{exact:true});
  const outerTop=marginalEditor.getByLabel('Layer 2 Top marginal (X)',{exact:true});
  await layerOneNav.press('Enter');
  const firstTopSection=sidebar.locator('[data-settings-path="Layout › Marginal layer 1 › Top (X)"]');
  const secondTopSection=sidebar.locator('[data-settings-path="Layout › Marginal layer 2 › Top (X)"]');
  assert.equal(await firstTopSection.getAttribute('data-depth'),'2');
  await firstTopSection.press('Enter');
  assert.equal(await firstTopSection.getAttribute('aria-current'),'location');
  assert.equal(await secondTopSection.getAttribute('aria-current'),null);
  assert.equal(await marginalEditor.getByLabel('Right marginal (Y)',{exact:true}).isVisible(),false);
  await layerOneTop.selectOption('normal');
  assert.equal(await sidebar.locator('[aria-current="location"]').count(),1);
  assert.equal(await sidebar.getByRole('button',{name:'Top marginal (X) ›',exact:true}).count(),0);
  assert.equal(await outerTop.isVisible(),false);
  await layerTwoNav.press('Enter');
  assert.equal(await layerTwoNav.getAttribute('aria-current'),'location');
  assert.equal(await layerOneTop.isVisible(),false);
  await outerTop.selectOption('violin');
  const marginalPlot=result.locator('.js-plotly-plot:visible').first();
  const [plotViewport,marginalBounds,handleBounds]=await Promise.all([
   marginalPlot.locator('xpath=ancestor::*[contains(@class,"pp-chart-viewport")][1]').boundingBox(),
   marginalEditor.boundingBox(),
   result.getByRole('button',{name:'Resize chart',exact:true}).boundingBox(),
  ]);
  assert.ok(plotViewport.x+plotViewport.width<=marginalBounds.x+1);
  assert.ok(handleBounds.x+handleBounds.width<=marginalBounds.x+1);
  if(process.env.PP_SHELL_SCREENSHOTS)await page.screenshot({path:process.env.PP_SHELL_SCREENSHOTS+'/marginal-layer-isolated.png'});
  await marginalEditor.getByRole('button',{name:'Apply changes',exact:true}).click();
  await marginalEditor.waitFor({state:'hidden'});
  const appliedMarginals=JSON.parse(await exportFile('json','json','marginal-plot')).request.options;
  assert.equal(appliedMarginals.marginalTypes.top,'normal');
  assert.equal(appliedMarginals.outerMarginals.marginalTypes.top,'violin');
  const graphOptions=result.getByRole('button',{name:'Graph Options',exact:true});
  if(await graphOptions.getAttribute('aria-expanded')!=='true')await graphOptions.click();
  await checkThemePresets(inspector);
  const secondLayer=inspector.getByText('Marginal layer 2',{exact:true});
  if(!await secondLayer.evaluate(summary=>summary.parentElement.open))await secondLayer.click();
  const secondX=inspector.getByLabel('Layer 2 Top marginal (X)',{exact:true});
  assert.equal(await secondX.inputValue(),'violin');
  await secondX.selectOption('rug');
  await inspector.getByRole('button',{name:'Apply graph options'}).press('Enter');
  await page.waitForFunction(()=>document.querySelector('#pp-result-document .js-plotly-plot')?.data
   ?.some(trace=>trace.xaxis==='x'&&trace.yaxis==='y4'&&trace.name==='Top rug'));
  assert.equal((await exportFile('json','json','marginal-plot')).includes(Buffer.from('"top": "rug"')),true);
  const panelLayout=result.getByLabel('Group layout',{exact:true});
  await panelLayout.selectOption('grid');
  const cards=result.locator('.pp-scatter-panel-grid > section');
  await cards.nth(1).locator('.js-plotly-plot .main-svg').first().waitFor();
  const groupCounts=await cards.locator('.js-plotly-plot').evaluateAll(plots=>plots.map(plot=>({
   count:plot.data[0].x.length,
   layers:[['x','y2'],['x','y4'],['x2','y'],['x3','y']].every(([x,y])=>
    plot.data.some(trace=>trace.xaxis===x&&trace.yaxis===y)),
  })));
  assert.deepEqual(groupCounts,[{count:2,layers:true},{count:1,layers:true}]);
  const night=cards.getByRole('button',{name:'Night',exact:true});
  await night.press('Enter');
  assert.equal(await night.getAttribute('aria-pressed'),'true');
  assert.equal(await night.evaluate(button=>button===document.activeElement),true);
  await inspector.getByLabel('Apply to',{exact:true}).selectOption('selected');
  const groupSettingSearch=inspector.getByRole('searchbox',{name:'Find a setting'});
  await groupSettingSearch.fill('group plot title');
  await inspector.getByLabel('Group plot title',{exact:true}).waitFor();
  assert.equal(await inspector.getByLabel('Group marker shape',{exact:true}).isVisible(),false);
  assert.equal(await inspector.getByRole('button',{name:'Apply graph options',exact:true}).count(),0);
  await inspector.locator('.pp-inspector-actions').getByRole('button',{name:'Apply to selected group',exact:true}).waitFor();
  await groupSettingSearch.clear();
  await inspector.getByLabel('Group plot title',{exact:true}).fill('Night inspection');
  await inspector.getByLabel('Group marker and line color',{exact:true}).fill('#1144aa');
  await inspector.getByLabel('Group marker shape',{exact:true}).selectOption('diamond');
  await inspector.getByRole('button',{name:'Apply to selected group',exact:true}).press('Enter');
  await page.waitForFunction(()=>{
   const charts=[...document.querySelectorAll('.pp-scatter-panel-grid .js-plotly-plot')];
   return charts[0]?.data?.[0].marker.color!=='#1144aa'&&charts[1]?.data?.[0].marker.color==='#1144aa'&&
    charts[1].data[0].marker.symbol==='diamond'&&charts[1]._fullLayout.title.text==='Night inspection';
  });
  await inspector.getByLabel('Apply to',{exact:true}).selectOption('all');
  await inspector.getByLabel('Horizontal axis title',{exact:true}).fill('Shared measurement');
  await inspector.getByRole('button',{name:'Apply graph options'}).press('Enter');
  await page.waitForFunction(()=>{
   const plots=[...document.querySelectorAll('.pp-scatter-panel-grid .js-plotly-plot')];
   return plots.length===2&&plots.every(plot=>plot._fullLayout?.xaxis.title.text==='Shared measurement');
  });
  await cards.getByRole('button',{name:'Open Day in Single group',exact:true}).press('Enter');
  assert.equal(await panelLayout.inputValue(),'single');
  assert.equal(await cards.count(),1);
  const day=cards.getByRole('button',{name:'Day',exact:true});
  assert.equal(await day.getAttribute('aria-pressed'),'true');
  await result.getByRole('checkbox',{name:'Shared axes',exact:true}).uncheck();
  await inspector.getByLabel('Apply to',{exact:true}).selectOption('selected');
  await inspector.getByLabel('Group X minimum',{exact:true}).fill('0');
  await inspector.getByLabel('Group X maximum',{exact:true}).fill('5');
  await inspector.getByLabel('Group Y minimum',{exact:true}).fill('0');
  await inspector.getByLabel('Group Y maximum',{exact:true}).fill('10');
  await inspector.getByLabel('Group draw mode',{exact:true}).selectOption('lines+markers');
  await inspector.getByLabel('Group marker color',{exact:true}).fill('#1155bb');
  await inspector.getByLabel('Group marker size',{exact:true}).fill('12');
  await inspector.getByLabel('Group line color',{exact:true}).fill('#993311');
  await inspector.getByLabel('Group line width',{exact:true}).fill('3');
  await inspector.getByLabel('Group line dash',{exact:true}).selectOption('dash');
  await inspector.getByLabel('Group fit',{exact:true}).selectOption('moving-average');
  await inspector.getByLabel('Group moving-average window',{exact:true}).fill('2');
  await inspector.getByRole('button',{name:'Apply to selected group',exact:true}).press('Enter');
  const checkGroupStyle=()=>page.waitForFunction(()=>{
   const plot=document.querySelector('.pp-scatter-panel-grid .js-plotly-plot');
   const trace=plot?.data?.[0],layout=plot?._fullLayout;
   return trace?.mode==='lines+markers'&&trace.marker.color==='#1155bb'&&trace.marker.size===12&&
    trace.line.color==='#993311'&&trace.line.width===3&&trace.line.dash==='dash'&&
    layout?.xaxis.range.join()==='0,5'&&layout.yaxis.range.join()==='0,10'&&
    plot.data.some(item=>item.name==='Day moving average');
  });
  await checkGroupStyle();
  await toolbar.getByRole('button',{name:'Save',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
  await toolbar.getByRole('button',{name:'New',exact:true}).click();
  await result.waitFor({state:'hidden'});
  await enableLocal();
  await ui.getByText('Actions for Scatterplot workspace',{exact:true}).click();
  await page.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-status').textContent.includes('Project restored.'));
  await closeWindows();
  await day.waitFor();
  assert.equal(await panelLayout.inputValue(),'single');
  assert.equal(await day.getAttribute('aria-pressed'),'true');
  await checkGroupStyle();
  await panelLayout.selectOption('overlay');
  await page.waitForFunction(()=>document.querySelector('#pp-result-document .js-plotly-plot')?.data
   ?.some(trace=>trace.name==='Day moving average'));
  const trioMenu=ui.locator('.pp-shell-menubar summary').filter({hasText:/^Graph$/});
  await trioMenu.click();
  await trioMenu.locator('..').locator('summary').filter({hasText:/^PlotFusion$/}).click();
  await trioMenu.locator('..').getByRole('button',{name:'ScatterPlot Trio',exact:true}).click();
  await setup.getByRole('heading',{name:'ScatterPlot Trio',exact:true}).waitFor();
  await setup.getByLabel('X measurement').selectOption({label:'Diameter (mm)'});
  await setup.getByLabel('Y measurement').selectOption({label:'Pressure'});
  await setup.getByLabel('Regression fit',{exact:true}).selectOption('linear');
  await setup.getByLabel('Regression scope',{exact:true}).selectOption('all');
  await setup.getByLabel('Regression intervals',{exact:true}).selectOption('both');
  await setup.getByRole('checkbox',{name:'Show R²',exact:true}).check();
  await setup.getByRole('button',{name:'Create ScatterPlot Trio',exact:true}).click();
  const trioTab=ui.getByRole('tab',{name:/ScatterPlot Trio.*Pressure/});
  await trioTab.waitFor();
  await closeWindows();
  const trio=result.locator('.pp-scatter-trio');
  const trioOptionsClosed=await graphOptions.getAttribute('aria-expanded')!=='true';
  if(trioOptionsClosed)await graphOptions.click();
  await checkThemePresets(inspector);
  if(trioOptionsClosed)await graphOptions.click();
  await page.waitForFunction(()=>{
   const plots=[...document.querySelectorAll('#pp-result-document .pp-scatter-trio .js-plotly-plot')];
   return plots.length===3&&plots.every(plot=>plot._fullLayout)&&
    !plots[0].data.some(trace=>trace.name.includes('linear fit'))&&
    plots.slice(1).every(plot=>plot.data.some(trace=>trace.name.includes('prediction interval'))&&
     plot.layout.annotations.some(note=>note.text.includes('R²')))&&
    !plots[1].data.some(trace=>trace.yaxis==='y2')&&plots[2].data.some(trace=>trace.yaxis==='y2')&&
    plots[2].data.some(trace=>trace.yaxis==='y4');
  });
  assert.equal(await trio.getByRole('region',{name:'Fitted scatter with marginals',exact:true}).isVisible(),true);
  const trioSizes=await trio.locator('.pp-result-plot').evaluateAll(nodes=>nodes.map(node=>({width:node.clientWidth,height:node.clientHeight})));
  assert.equal(trioSizes.length,3);
  assert.ok(trioSizes.every(({width,height},index)=>width<=56*16&&Math.abs(width/height-(index===2?6/5:3/2))<.02),JSON.stringify(trioSizes));
  assert.equal(await result.getByRole('button',{name:'Show data summary',exact:true}).isVisible(),true);
  const trioJSON=JSON.parse((await exportFile('json','json','scatterplot-trio')).toString());
  assert.equal(trioJSON.request.options.scatterTrio,true);
  const trioSVG=(await exportFile('svg','svg','scatterplot-trio')).toString();
  assert.equal((trioSVG.match(/<image /g)??[]).length,3);
  await toolbar.getByRole('button',{name:'Save',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
  await toolbar.getByRole('button',{name:'New',exact:true}).click();
  await result.waitFor({state:'hidden'});
  await enableLocal();
  await ui.getByText('Actions for Scatterplot workspace',{exact:true}).click();
  await page.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-status').textContent.includes('Project restored.'));
  await closeWindows();
  await trio.locator('section').nth(2).locator('.js-plotly-plot .main-svg').first().waitFor();
  await chooseFormat.selectOption('json');
  const forbiddenDownloads=[];
  page.on('download',download=>forbiddenDownloads.push(download.suggestedFilename()));
  const revokedExport=result.getByRole('button',{name:'Download',exact:true});
  await revokedExport.waitFor();
  assert.equal(await revokedExport.isEnabled(),true);
  // Change the synthetic role immediately before dispatching the export.
  await revokedExport.evaluate(button=>{window.revokeScatter();button.click();});
  await ui.waitFor({state:'hidden'});
  assert.deepEqual(forbiddenDownloads,[]);
  assert.equal(await result.locator('.pp-result-plot').count(),0);
 }finally{await page.close();}
}
