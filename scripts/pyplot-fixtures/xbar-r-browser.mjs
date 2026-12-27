import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

export async function checkXbarR(browser,origin,{sChart=false,medianChart=false}={}){
 const title=medianChart?'Median–R':sChart?'Xbar–S':'Xbar–R',chartName=title+' Chart';
 const kind=medianChart?'median-r':sChart?'xbar-s':'xbar-r',location=medianChart?'Median':'Xbar';
 const sampleName=sChart?'Can Weight':'Camshaft Length',size=sChart?10:5,subgroup=sChart?3:8;
 const reading=sChart?'Weight':'Machine 1',sourceRow=(subgroup-1)*size+1,spread=sChart?'S':'Range';
 const page=await browser.newPage({viewport:{width:1440,height:1050}});
 page.setDefaultTimeout(20000);
 try{
  const source=await readFile(new URL('../../pyplot/core/workspace-navigation.mjs',import.meta.url),'utf8');
  const file=sChart?'pyplot-can-weight.json':'pyplot-camshaft-length.json';
  const sample=JSON.parse(await readFile(new URL('../../tests/fixtures/'+file,import.meta.url),'utf8'));
  const wide=Array.from({length:size},(_,index)=>'Reading '+(index+1));
  const cols=[...sample.columns,...wide].map(name=>({name,type:'number'}));
  const wideRows=Array.from({length:sample.rows.length/size},(_,index)=>sample.rows.slice(index*size,index*size+size).map(row=>row[sChart?1:0]));
  const rows=sample.rows.map((row,index)=>[...row,...(wideRows[index]??Array(size).fill(null))]);
  const body=source.replace("name:'Sample process measurements'",JSON.stringify({name:sampleName}).slice(1,-1))
   .replace("{name:'Shift',type:'text'},{name:'Diameter (mm)',type:'number'},{name:'Passed',type:'boolean'}",JSON.stringify(cols).slice(1,-1))
   .replace("[['Day',10.06,true],['Night',9.95,true],['Day',10.12,false],['Night',null,null]]",JSON.stringify(rows));
  assert.notEqual(body,source);
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.fallback():route.abort());
  await page.route('**/pyplot/core/workspace-navigation.mjs',route=>route.fulfill({contentType:'text/javascript',body}));
  await page.addInitScript(()=>{
   const user={id:'synthetic-xbar-r-admin'};
   window.UpskillAuth={getUser:()=>user,isConfigured:()=>true,onChange:listener=>listener(user),
    getClient:()=>({rpc:async()=>({data:'administrator'})})};
  });
  await page.goto(origin+'/pyplot/');
  const member=page.locator('#pyplot-member'),toolbar=member.locator('.pp-shell-toolbar');
  const menu=label=>member.locator('.pp-shell-menubar summary').filter({hasText:new RegExp('^'+label+'$')});
  const close=member.getByRole('button',{name:'Close all windows',exact:true});
  await menu('Data').click();
  await member.getByRole('link',{name:'Datasets',exact:true}).click();
  await member.locator('#dm-sample').click();
  await member.getByText('Worksheets (1)',{exact:true}).waitFor();
  await close.press('Enter');
  await menu('Stat').click();
  await member.locator('.pp-shell-menubar summary').filter({hasText:/^Control Charts$/}).click();
  await member.locator('.pp-shell-menubar summary').filter({hasText:/^Variable Chart$/}).press('ArrowRight');
  await member.getByRole('button',{name:chartName,exact:true}).filter({visible:true}).first().click();
  const setup=member.locator('#pp-'+kind);
  await setup.getByLabel('Measurements',{exact:true}).selectOption((sChart?['Weight']:['Machine 1','Machine 2','Machine 3']).map(label=>({label})));
  await setup.getByLabel('Subgroup ID',{exact:true}).selectOption({label:'Subgroup ID'});
  if(medianChart){
   await setup.getByText('Display and reporting',{exact:true}).click();
   await setup.getByLabel('Show measurements on the Median plot',{exact:true}).check();
  }
  await setup.getByRole('button',{name:'Create '+chartName,exact:true}).click();
  await setup.getByText(chartName+' opened in Results.',{exact:true}).waitFor({state:'attached'});
  await setup.waitFor({state:'hidden'});
  const result=member.locator('#pp-result-document'),chart=result.locator('.pp-imr-result');
  await chart.locator('.modebar').waitFor();
  if(sChart){
   await chart.locator('.pp-imr-canvas').evaluate(plot=>{
    const means=plot.data.find(trace=>trace.name==='Subgroup mean');
    plot.emit('plotly_selected',{points:means.customdata.slice(2,3).map(customdata=>({customdata}))});
   });
   assert.equal(await chart.getByLabel('Brushed worksheet rows',{exact:true}).inputValue(),'21:30');
  }
  if(medianChart){
   await chart.locator('.pp-imr-canvas').evaluate((plot,index)=>{
    const trace=plot.data.find(trace=>trace.name==='Subgroup median');
    plot.emit('plotly_click',{points:[{customdata:trace.customdata[index],data:trace}]});
   },subgroup-1);
  }else{
   await chart.getByText(/Special-cause signals ·/).click();
   await chart.getByRole('button',{name:'Xbar · Subgroup '+subgroup+' · Tests 1',exact:true}).click();
  }
  const selected=chart.getByRole('region',{name:'Selected observation'});
  await selected.getByText('Subgroup measurements',{exact:true}).click();
  await selected.getByRole('button',{name:reading+' · row '+sourceRow,exact:true}).click();
  await member.locator('#pp-explorer').getByText(String(sourceRow),{exact:true}).first().waitFor();

  await result.getByRole('button',{name:'Graph Options',exact:true}).click();
  const options=member.locator('#pp-result-graph-options');
  await options.getByText(title+' panels and guides',{exact:true}).click();
  await options.getByLabel(title+' Panel layout',{exact:true}).selectOption('separate');
  if(sChart){
   await options.getByLabel('Xbar–S Subgroup index reference lines (space-separated)',{exact:true}).fill('4 8');
   await options.getByLabel('Xbar–S Xbar Y reference lines (space-separated)',{exact:true}).fill('3.03');
  }
  const inspector=member.locator('#pp-result-inspector');
  await inspector.getByRole('button',{name:'Apply graph options',exact:true}).click();
  await inspector.getByRole('button',{name:'Close Graph Options',exact:true}).click();
  const mean=chart.getByRole('region',{name:location+' chart',exact:true}),range=chart.getByRole('region',{name:spread+' chart',exact:true});
  const checkLayout=async()=>{
   for(const [chart,key] of [[mean,'i'],[range,'mr']]){
    await chart.locator('.modebar').waitFor();
    assert.deepEqual(await chart.evaluate(el=>[...new Set(el.data.map(trace=>trace.meta).filter(Boolean))]),[key]);
    assert.equal(await chart.evaluate(el=>Boolean(el._fullLayout.yaxis2)),false);
   }
  };
  await checkLayout();
  if(sChart){
   assert.ok(await mean.evaluate(plot=>plot.layout.shapes.some(line=>line.yref==='y'&&line.y0===3.03)));
   assert.ok(await range.evaluate(plot=>plot.layout.shapes.some(line=>line.yref==='y domain'&&line.x0===8)));
  }
  const dimensions=figure=>figure.evaluate(el=>[el._fullLayout.width,el._fullLayout.height]);
  const meanSize=mean.locator('../../..');
  await meanSize.getByText(location+' chart size',{exact:true}).click();
  await meanSize.getByLabel('Width (px)',{exact:true}).fill('720');
  await meanSize.getByLabel('Height (px)',{exact:true}).fill('480');
  await meanSize.getByLabel('Lock aspect ratio',{exact:true}).check();
  await meanSize.getByRole('button',{name:'Apply size',exact:true}).click();
  const waitForWidth=width=>page.waitForFunction(({location,width})=>
   document.querySelector('[aria-label="'+location+' chart"]')?._fullLayout?.width===width,{location,width});
  await waitForWidth(720);
  const originalRangeSize=await dimensions(range);
  await meanSize.getByRole('button',{name:'Resize '+location+' chart',exact:true}).press('ArrowRight');
  await waitForWidth(730);
  assert.deepEqual(await dimensions(mean),[730,487]);
  assert.deepEqual(await dimensions(range),originalRangeSize);
  const xRange=figure=>figure.evaluate(el=>el._fullLayout.xaxis.range.slice());
  const zoomIn=figure=>figure.locator('.modebar-btn[data-attr="zoom"][data-val="in"]').click();
  const beforeMean=await xRange(mean),beforeRange=await xRange(range);
  await zoomIn(mean);
  await page.waitForFunction(({location,initial})=>{
   const axis=document.querySelector('[aria-label="'+location+' chart"]')?._fullLayout?.xaxis;
   return axis?.range[0]!==initial;
  },{location,initial:beforeMean[0]});
  assert.deepEqual(await xRange(range),beforeRange);
  const zoomedMean=await xRange(mean);
  await zoomIn(range);
  await page.waitForFunction(({initial,spread})=>{
   const axis=document.querySelector('[aria-label="'+spread+' chart"]')?._fullLayout?.xaxis;
   return axis?.range[0]!==initial;
  },{initial:beforeRange[0],spread});
  assert.deepEqual(await xRange(mean),zoomedMean);
  if(sChart)await zoomIn(range);
  const zoomedRange=await xRange(range);
  if(sChart)assert.notDeepEqual(zoomedMean,zoomedRange);
  const enable=async()=>{
   await member.locator('#wp-consent-check').check();
   await member.locator('#wp-enable').click();
  };
  const name=title+' browser sample';
  await toolbar.getByRole('button',{name:'Open',exact:true}).click();
  await member.locator('#wp-name').fill(name);await enable();
  const saveAndReopen=async()=>{
   await toolbar.getByRole('button',{name:'Save',exact:true}).click();
   await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
   await toolbar.getByRole('button',{name:'New',exact:true}).click();await enable();
   await member.getByText('Actions for '+name,{exact:true}).click();
   await member.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
   await page.waitForFunction(()=>document.getElementById('wp-status').textContent.includes('Project restored.'));
   await close.press('Enter');
  };
  await saveAndReopen();
  await checkLayout();
  assert.deepEqual(await dimensions(mean),[730,487]);
  if(sChart){
   await page.waitForFunction(expected=>document.querySelector('[aria-label="S chart"]')?._fullLayout?.xaxis.range[0]===expected,zoomedRange[0]);
   assert.deepEqual(await xRange(mean),zoomedMean);
   assert.deepEqual(await xRange(range),zoomedRange);
   await meanSize.getByRole('button',{name:'Resize Xbar chart',exact:true}).press('ArrowRight');
   await page.waitForFunction(()=>document.querySelector('[aria-label="Xbar chart"]')?._fullLayout?.width===740);
   await page.waitForFunction(expected=>document.querySelector('[aria-label="Xbar chart"]')?._fullLayout?.xaxis.range[0]===expected,zoomedMean[0]);
   assert.deepEqual(await xRange(mean),zoomedMean);
   assert.deepEqual(await xRange(range),zoomedRange);
   await mean.locator('.modebar-btn[data-attr="zoom"][data-val="reset"]').click();
   assert.deepEqual(await xRange(mean),beforeMean);
   assert.deepEqual(await xRange(range),zoomedRange);
  }
  if(medianChart){
   assert.deepEqual(await xRange(mean),zoomedMean);
   assert.deepEqual(await xRange(range),zoomedRange);
   assert.equal(await mean.evaluate(plot=>plot.data.find(trace=>trace.name==='Subgroup measurements').y.length),sample.rows.length);
  }
  const locationValues=plot=>plot.evaluate(el=>el.data.find(trace=>trace.name==='Subgroup median'||trace.name==='Subgroup mean').y.slice());
  const longMeans=await locationValues(mean);
  const longRanges=await range.evaluate(el=>el.data.find(trace=>trace.meta==='mr').y.slice());
  await result.getByRole('button',{name:'Edit analysis',exact:true}).click();
  const editor=result.getByRole('complementary',{name:'Edit '+chartName,exact:true});
  await setup.getByLabel('Data layout',{exact:true}).selectOption('wide');
  await setup.getByLabel('Measurements',{exact:true}).selectOption(wide.map(label=>({label})));
  await setup.getByText('Row inclusion and estimation',{exact:true}).click();
  await setup.getByLabel('Rows to chart',{exact:true}).selectOption('include');
  await setup.getByLabel('Matching worksheet rows',{exact:true}).fill('1:'+wideRows.length);
  await editor.getByRole('button',{name:'Apply changes',exact:true}).click();
  await editor.waitFor({state:'hidden'});
  await checkLayout();
  assert.deepEqual(await locationValues(mean),longMeans);
  assert.deepEqual(await range.evaluate(el=>el.data.find(trace=>trace.meta==='mr').y.slice()),longRanges);
  if(medianChart){
   await saveAndReopen();
   await checkLayout();
   assert.deepEqual(await locationValues(mean),longMeans);
   await result.getByRole('button',{name:'Edit analysis',exact:true}).click();
   assert.equal(await setup.getByLabel('Data layout',{exact:true}).inputValue(),'wide');
   await setup.getByText('Display and reporting',{exact:true}).click();
   assert.equal(await setup.getByLabel('Show measurements on the Median plot',{exact:true}).isChecked(),true);
   return;
  }
  if(sChart){
   await result.getByRole('button',{name:'Graph Options',exact:true}).click();
   const guides=options.getByText(title+' panels and guides',{exact:true});
   if(!await guides.evaluate(summary=>summary.closest('details').open))await guides.click();
   await options.getByLabel('Xbar–S Split chart',{exact:true}).selectOption('count');
   await options.getByLabel('Xbar–S Subgroups per page',{exact:true}).fill('5');
   await inspector.getByRole('button',{name:'Apply graph options',exact:true}).click();
   await inspector.getByRole('button',{name:'Close Graph Options',exact:true}).click();
   await chart.getByRole('button',{name:'Next chart page',exact:true}).click();
   const plottedPositions=()=>mean.evaluate(el=>el.data.find(trace=>trace.name==='Subgroup mean').x.slice());
   await page.waitForFunction(()=>document.querySelector('[aria-label="Xbar chart"]')?.data?.find(trace=>trace.name==='Subgroup mean')?.x[0]===6);
   assert.deepEqual(await plottedPositions(),[6,7,8,9,10]);
   await saveAndReopen();
   await chart.getByText('Page 2 of 3 · Subgroup positions 6–10',{exact:true}).waitFor();
   await checkLayout();
   assert.deepEqual(await plottedPositions(),[6,7,8,9,10]);
   await chart.getByText(/Special-cause signals ·/).click();
   await chart.getByRole('button',{name:'Xbar · Subgroup 3 · Tests 1',exact:true}).click();
   await chart.getByText('Page 1 of 3 · Subgroup positions 1–5',{exact:true}).waitFor();
   await result.getByRole('button',{name:'Edit analysis',exact:true}).click();
   await setup.getByText('Box-Cox transformation',{exact:true}).click();
   await setup.getByLabel('Box-Cox method',{exact:true}).selectOption('auto');
   await editor.getByRole('button',{name:'Apply changes',exact:true}).click();
   await editor.waitFor({state:'hidden'});
   await chart.getByText('Stage estimates and control limits',{exact:true}).click();
   await chart.getByText('Unavailable. Estimated λ reached the search boundary at 5.',{exact:true}).waitFor();
   return;
  }
  await page.evaluate(async sample=>{
   const {createWorkerService}=await import('/pyplot/core/worker-service.mjs');
   const {imrFigure}=await import('/pyplot/core/imr-render.mjs');
   const {defaultGraphOptions}=await import('/pyplot/core/plot-formatting.mjs');
   const {loadPlotly}=await import('/pyplot/core/plotly-renderer.mjs');
   const worker=createWorkerService();
   const dataset=await worker('register',{input:{name:'Camshaft',source:{kind:'sample'},
    columns:sample.columns.map(name=>({name,type:'number'})),rows:sample.rows}});
   const data=await worker('statisticalComputation',{schemaVersion:1,method:'xbar-r',methodVersion:1,
    source:{datasetId:dataset.id,version:dataset.version,datasetSchemaVersion:dataset.schemaVersion,columnId:dataset.columns[0].id},
    options:{subgroupColumnId:dataset.columns[3].id,boxCox:'auto'}});
   const plotly=await loadPlotly(document),host=document.createElement('div');
   document.body.append(host);
   try{
    for(const [width,layout,chart] of [[420,'stacked',null],[960,'side',null],[420,'separate','i']]){
     const graph={...defaultGraphOptions(),legendTitle:'Camshaft subgroup ID',
      formatting:{adaptive:{legend:'show',legendPosition:'right'},imr:{layout}}};
     const figure=imrFigure(data,graph,width,570,null,chart);
     await plotly.react(host,figure.traces,figure.layout);
     const legend=host.querySelector('.legend').getBoundingClientRect();
     const labels=[...host.querySelectorAll('.annotation-text')]
      .filter(node=>/^(UCL|CL|LCL) /.test(node.textContent));
     if(!legend.width||labels.length!==(chart?3:6))throw Error('Control limits or legend are missing');
     if(!labels.some(label=>label.textContent.includes('e+')))throw Error('Large control limits use full-width numbers');
     for(const label of labels)if(label.getBoundingClientRect().right>=legend.left)
      throw Error('Control-limit text overlaps the legend at '+width+' px: '+label.textContent);
    }
   }finally{plotly.purge(host);host.remove();}
  },sample);
 }finally{await page.close();}
}
