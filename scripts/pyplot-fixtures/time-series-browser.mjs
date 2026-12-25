import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

export async function checkTimeSeries(browser,origin){
 const page=await browser.newPage({viewport:{width:1440,height:1050}});
 page.setDefaultTimeout(10000);
 if(process.env.PP_DEBUG)page.on('pageerror',error=>console.error(error));
 try{
  const {stockPrice,callCenter}=JSON.parse(await readFile(new URL('../../tests/fixtures/pyplot-time-series-samples.json',import.meta.url)));
  const source=await readFile(new URL('../../pyplot/core/workspace-navigation.mjs',import.meta.url),'utf8');
  const columns=['Company A','Company B','Center 1','Center 2','Stage','Date labels'].map(name=>({name,type:name==='Date labels'?'text':'number'}));
  const rows=stockPrice.a.map((a,i)=>[a,stockPrice.b[i],...(callCenter.publishedRows[i]??[null,null,null,null])]);
  const prepared=source.replace("name:'Sample process measurements'","name:'Stock and call-center samples'")
   .replace("{name:'Shift',type:'text'},{name:'Diameter (mm)',type:'number'},{name:'Passed',type:'boolean'}",JSON.stringify(columns).slice(1,-1))
   .replace("[['Day',10.06,true],['Night',9.95,true],['Day',10.12,false],['Night',null,null]]",JSON.stringify(rows));
  assert.notEqual(prepared,source);
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.fallback():route.abort());
  await page.route('**/pyplot/core/workspace-navigation.mjs',route=>route.fulfill({contentType:'text/javascript',body:prepared}));
  await page.addInitScript(()=>{
   const user={id:'synthetic-time-series-admin'};
   window.UpskillAuth={getUser:()=>user,isConfigured:()=>true,onChange:listener=>listener(user),
    getClient:()=>({rpc:async()=>({data:'administrator'})})};
  });
  await page.goto(origin+'/pyplot/');
  const member=page.locator('#pyplot-member'),toolbar=member.locator('.pp-shell-toolbar'),menubar=member.locator('.pp-shell-menubar');
  const menu=label=>menubar.locator('summary').filter({hasText:new RegExp('^'+label+'$')});
  const dismiss=member.getByRole('button',{name:'Close all windows',exact:true});
  await menu('Data').press('Enter');
  await menubar.getByRole('link',{name:'Datasets',exact:true}).press('Enter');
  await member.locator('#dm-sample:enabled').press('Enter');
  await member.getByText('Worksheets (1)',{exact:true}).waitFor();
  await dismiss.press('Enter');
  await menu('Graph').press('Enter');
  await menu('Relationship Analysis').press('ArrowRight');
  await menubar.getByRole('button',{name:'Time Series Plot',exact:true}).press('Enter');

  const setup=member.locator('#pp-time-series'),result=member.locator('#pp-result-document');
  const edit=result.getByRole('button',{name:'Edit analysis',exact:true});
  const editor=result.getByRole('complementary',{name:'Edit Time Series Plot',exact:true});
  const plot=result.locator('.pp-time-series-card .js-plotly-plot').first();
  const allTraces=()=>result.locator('.pp-time-series-card .js-plotly-plot').evaluateAll(elements=>elements.flatMap(el=>
   el.data?.filter(trace=>trace.customdata).map(trace=>[trace.name,trace.y.filter(value=>value!==null)])??[]));
  const expand=async(root,label)=>{
   const section=root.getByText(label,{exact:true});
   if(!await section.evaluate(el=>el.closest('details').open))await section.press('Enter');
  };
  const setupField=label=>setup.getByLabel(label,{exact:true});
  await setupField('Series columns').selectOption({label:'Company A'});
  await setup.getByRole('button',{name:'Create Time Series Plot',exact:true}).click();
  await plot.locator('.modebar').waitFor();
  const checkToolbar=async target=>{
   assert.deepEqual(await target.locator('.modebar-btn').evaluateAll(buttons=>buttons.map(button=>button.getAttribute('data-title'))),
    ['Zoom','Pan','Box Select','Lasso Select','Zoom in','Zoom out','Autoscale','Reset axes']);
  };
  await checkToolbar(plot);
  assert.deepEqual(await allTraces(),[['Company A',stockPrice.a]]);
  const revise=async(preset,series)=>{
   await edit.click();await editor.waitFor();
   await setupField('Time Series preset').selectOption(preset);
   await setupField('Series columns').selectOption(series.map(label=>({label})));
  };
  const apply=async()=>{
   await editor.getByRole('button',{name:'Apply changes',exact:true}).click();
   await editor.waitFor({state:'hidden'});
   await plot.locator('.modebar').waitFor();
  };
  await revise('multiple',['Company A','Company B']);
  await expand(setup,'Time scale');await setupField('Time scale').selectOption('calendar');
  await setupField('Starting date or time').fill('2024-01-01');await setupField('Calendar unit').selectOption('month');
  await setupField('Calendar outer level 1').selectOption('year');
  await setupField('Explicit tick positions').fill('1:24/4');
  await expand(setup,'Layout and scales');await setupField('Series layout').selectOption('overlay');
  await apply();
  assert.deepEqual(await allTraces(),[['Company A',stockPrice.a],['Company B',stockPrice.b]]);
  assert.equal(await plot.evaluate(el=>el._fullLayout.xaxis.type),'date');
  assert.equal(await plot.evaluate(el=>el._fullLayout.xaxis.ticktext[0]),'Jan<br>2024');

  await revise('groups',['Center 1']);
  await setupField('Group by 1').selectOption({label:'Stage'});
  await expand(setup,'Time scale');await setupField('Time scale').selectOption('stamp');
  await setupField('Stamp column 1').selectOption({label:'Date labels'});
  await setupField('Stamp column 2').selectOption({label:'Stage'});
  await setupField('Stamp data increment').fill('2');
  await setupField('Explicit tick positions').fill('1:4/2');
  await setupField('Level 2 explicit tick positions').fill('1:2/1');
  await apply();
  assert.deepEqual(await allTraces(),[['Center 1 · 1',[281,688]],['Center 1 · 2',[687,717]]]);

  await revise('multiple-groups',['Center 1','Center 2']);
  await expand(setup,'Layout and scales');await setupField('Series layout').selectOption('panels');
  await setupField('Plots per row (blank for Auto)').fill('2');
  await expand(setup,'Series and group styles');await setup.getByRole('button',{name:'Add style override'}).click();
  await setupField('Style target').fill('Center 1');await setupField('Style color').fill('#553772');
  await apply();
  assert.deepEqual(await allTraces(),[['Center 1 · 1',[281,688]],['Center 1 · 2',[687,717]],['Center 2 · 1',[147,354]],['Center 2 · 2',[775,315]]]);
  await checkToolbar(plot);
  assert.equal(await plot.evaluate(el=>el.data[0].line.color),'#553772');
  assert.deepEqual(await plot.evaluate(el=>[el._fullLayout.xaxis.tickvals,el._fullLayout.xaxis.ticktext]),[[1,5],['Mar 23<br>1','Apr 7<br>2']]);
  assert.deepEqual(await plot.evaluate(el=>el._fullLayout.xaxis.range),await plot.evaluate(el=>el._fullLayout.xaxis2.range));
  await plot.evaluate(el=>el.emit('plotly_click',{points:[{customdata:el.data[0].customdata[0]}]}));
  await result.getByRole('button',{name:'Go to worksheet row',exact:true}).click();
  await member.locator('#pp-explorer').getByText('1',{exact:true}).first().waitFor();
  await result.getByRole('button',{name:'Show data summary',exact:true}).click();
  await result.getByText('Time series by group and panel',{exact:true}).waitFor();
  await expand(result,'Export chart');
  const format=result.getByLabel('Export format',{exact:true});
  for(const value of ['csv','displayed-csv']){
   await format.selectOption(value);
   const [download]=await Promise.all([page.waitForEvent('download'),result.getByRole('button',{name:'Download',exact:true}).click()]);
   const csv=await readFile(await download.path(),'utf8');
   assert.equal(csv.trim().split('\r\n').length,9);
   assert.match(csv,/"Center 2","","2",4,7,315,"Apr 8","2"/);
  }
  await result.getByText('Export chart',{exact:true}).press('Enter');

  const size=result.locator('.pp-chart-size-options');
  await expand(result,'Chart size');
  await size.getByLabel('Width (px)',{exact:true}).fill('720');
  await size.getByLabel('Height (px)',{exact:true}).fill('480');
  await size.getByLabel('Lock aspect ratio',{exact:true}).check();
  await size.getByRole('button',{name:'Apply size',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.pp-time-series-card .js-plotly-plot')?._fullLayout?.width===720);
  await result.getByRole('button',{name:'Resize chart',exact:true}).press('ArrowRight');
  await page.waitForFunction(()=>document.querySelector('.pp-time-series-card .js-plotly-plot')?._fullLayout?.width===730);
  await plot.locator('.modebar-btn[data-attr="zoom"][data-val="in"]').click();
  assert.deepEqual(await plot.evaluate(el=>el._fullLayout.xaxis.range),await plot.evaluate(el=>el._fullLayout.xaxis2.range));
  const before=await plot.evaluate(el=>[el.data[0].line.color,el._fullLayout.width,el._fullLayout.height,[...el._fullLayout.xaxis.range]]);

  const name='Time Series samples';
  const enable=async()=>{
   await member.locator('#wp-consent-check').check();
   await member.locator('#wp-enable').click();
  };
  await toolbar.getByRole('button',{name:'Open',exact:true}).click();
  await member.locator('#wp-name').fill(name);
  await enable();
  await toolbar.getByRole('button',{name:'Save',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
  await toolbar.getByRole('button',{name:'New',exact:true}).click();await enable();
  await member.getByText('Actions for '+name,{exact:true}).click();
  await member.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-status').textContent.includes('Workspace restored.'));
  if(await dismiss.isVisible())await dismiss.press('Enter');
  await plot.locator('.modebar').waitFor();
  assert.deepEqual(await plot.evaluate(el=>[el.data[0].line.color,el._fullLayout.width,el._fullLayout.height,[...el._fullLayout.xaxis.range]]),before);
  await edit.click();await editor.waitFor();
  assert.equal(await setupField('Time Series preset').inputValue(),'multiple-groups');
  assert.equal(await setupField('Group by 1').locator('option:checked').textContent(),'Stage');
  await expand(setup,'Time scale');
  assert.equal(await setupField('Stamp column 1').locator('option:checked').textContent(),'Date labels');
  assert.equal(await setupField('Stamp column 2').locator('option:checked').textContent(),'Stage');
  assert.equal(await setupField('Explicit tick positions').inputValue(),'1:4/2');
  assert.equal(await setupField('Stamp data increment').inputValue(),'2');
  assert.equal(await setupField('Level 2 explicit tick positions').inputValue(),'1:2/1');
  await expand(setup,'Layout and scales');
  assert.equal(await setupField('Plots per row (blank for Auto)').inputValue(),'2');
  await editor.getByRole('button',{name:'Discard changes',exact:true}).click();
  await editor.waitFor({state:'hidden'});

  await revise('multiple',['Company A','Company B']);
  await expand(setup,'Time scale');await setupField('Time scale').selectOption('index');
  await expand(setup,'Layout and scales');await setupField('Series layout').selectOption('separate');
  await setupField('Vertical scale').selectOption('percent-range');
  await apply();
  const cards=result.locator('.pp-time-series-card');
  assert.equal(await cards.count(),2);
  const first=cards.nth(0),second=cards.nth(1);
  const firstPlot=first.locator('.js-plotly-plot'),secondPlot=second.locator('.js-plotly-plot');
  await secondPlot.locator('.modebar').waitFor();
  await checkToolbar(firstPlot);await checkToolbar(secondPlot);
  for(const points of (await allTraces()).map(([,y])=>y))assert.deepEqual([Math.min(...points),Math.max(...points)],[0,100]);
  await expand(first,'Chart size');
  await first.getByLabel('Width (px)',{exact:true}).fill('360');
  await first.getByLabel('Height (px)',{exact:true}).fill('280');
  await first.getByLabel('Lock aspect ratio',{exact:true}).check();
  await first.getByRole('button',{name:'Apply size',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('[aria-label="Company A time series"]')?._fullLayout?.width===360);
  const otherWidth=await secondPlot.evaluate(el=>el._fullLayout.width);
  const handle=first.getByRole('button',{name:'Resize Company A chart',exact:true});
  await handle.scrollIntoViewIfNeeded();
  const rect=await handle.boundingBox();
  assert.ok(rect);
  await page.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2);
  await page.mouse.down();
  await page.mouse.move(rect.x+rect.width/2+24,rect.y+rect.height/2,{steps:4});
  await page.mouse.up();
  await page.waitForFunction(()=>document.querySelector('[aria-label="Company A time series"]')?._fullLayout?.width===384);
  assert.equal(await firstPlot.evaluate(el=>el._fullLayout.height),299);
  assert.equal(await secondPlot.evaluate(el=>el._fullLayout.width),otherWidth);
  await edit.click();await editor.waitFor();
  await expand(setup,'Display and labels');
  await setupField('Subtitle').fill('StockPrice scaled to each series range');
  await apply();
  await page.waitForFunction(()=>document.querySelector('[aria-label="Company A time series"]')?._fullLayout?.width===384);
  await expand(result,'Axis bounds');
  await result.getByLabel('Time axis minimum',{exact:true}).fill('2');
  await result.getByRole('button',{name:'Apply axis bounds',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('[aria-label="Company A time series"]')?._fullLayout?.xaxis.range[0]===2);
  assert.equal(await firstPlot.evaluate(el=>el._fullLayout.width),384);
  await toolbar.getByRole('button',{name:'Save',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
  await toolbar.getByRole('button',{name:'New',exact:true}).click();await enable();
  await member.getByText('Actions for '+name,{exact:true}).click();
  await member.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-status').textContent.includes('Workspace restored.'));
  if(await dismiss.isVisible())await dismiss.press('Enter');
  await page.waitForFunction(()=>document.querySelector('[aria-label="Company A time series"]')?._fullLayout?.width===384);
  assert.equal(await firstPlot.evaluate(el=>el._fullLayout.height),299);
  assert.equal(await secondPlot.evaluate(el=>el._fullLayout.width),otherWidth);
  assert.equal(await firstPlot.evaluate(el=>el._fullLayout.xaxis.range[0]),2);
  assert.equal(await firstPlot.evaluate(el=>el._fullLayout.yaxis.title.text),'Percent of range');
  await edit.click();await editor.waitFor();
  await expand(setup,'Layout and scales');
  assert.equal(await setupField('Vertical scale').inputValue(),'percent-range');
 }finally{await page.close();}
}
