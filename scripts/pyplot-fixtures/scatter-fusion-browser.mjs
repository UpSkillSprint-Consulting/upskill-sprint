import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

export async function checkScatterFusion(browser,origin){
 const page=await browser.newPage({viewport:{width:1500,height:1050}});
 page.setDefaultTimeout(20000);
 try{
  const source=await readFile(new URL('../../pyplot/core/workspace-navigation.mjs',import.meta.url),'utf8');
  const rows=Array.from({length:36},(_,i)=>[i%2?'Day':'Night',i%12+1,true,(i%12)*2+Math.sin(i),i===5?null:i]);
  const modified=source.replace("{name:'Passed',type:'boolean'}","{name:'Passed',type:'boolean'},{name:'Pressure',type:'number'},{name:'Volume',type:'number'}")
   .replace("[['Day',10.06,true],['Night',9.95,true],['Day',10.12,false],['Night',null,null]]",JSON.stringify(rows));
  assert.notEqual(modified,source);
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.fallback():route.abort());
  await page.route('**/pyplot/core/workspace-navigation.mjs',route=>route.fulfill({contentType:'text/javascript',body:modified}));
  await page.addInitScript(()=>{
   const user={id:'synthetic-fusion-admin'};
   window.UpskillAuth={getUser:()=>user,isConfigured:()=>true,onChange:listener=>listener(user),
    getClient:()=>({rpc:async()=>({data:'administrator'})})};
  });
  await page.goto(origin+'/pyplot/');
  const ui=page.locator('#pyplot-member'),toolbar=ui.locator('.pp-shell-toolbar'),result=ui.locator('#pp-result-document');
  const close=ui.getByRole('button',{name:'Close all windows',exact:true});
  const menu=name=>ui.locator('.pp-shell-menubar summary').filter({hasText:new RegExp('^'+name+'$')});
  await menu('Data').click();
  await ui.getByRole('link',{name:'Datasets',exact:true}).click();
  await ui.locator('#dm-sample').click();
  await ui.getByText('Worksheets (1)',{exact:true}).waitFor();
  await close.press('Enter');
  await menu('Graph').click();
  await menu('PlotFusion').click();
  const command=ui.locator('.pp-shell-menubar').getByRole('button',{name:'Scatter & Bubble Fusion',exact:true});
  await command.click();
  const setup=ui.locator('#pp-scatterplot');
  await setup.locator('select[name=x]').selectOption({label:'Diameter (mm)'});
  await setup.locator('select[name=y]').selectOption({label:'Pressure'});
  await setup.locator('select[name=category]').selectOption({label:'Shift'});
  await setup.getByLabel('Main view',{exact:true}).waitFor();
  const sizeField=setup.getByLabel('Bubble size measurement',{exact:true});
  await sizeField.selectOption({label:'Volume'});
  assert.equal(await setup.getByLabel('Main view',{exact:true}).inputValue(),'bubble');
  await setup.getByLabel('Layer 1 Top marginal (X)',{exact:true}).selectOption('normal');
  await setup.getByLabel('Layer 2 Top marginal (X)',{exact:true}).selectOption('kde');
  await setup.getByLabel('Layer 2 Top bandwidth multiplier',{exact:true}).fill('1.4');
  await setup.getByLabel('Regression fit',{exact:true}).selectOption('linear');
  await setup.getByLabel('Regression intervals',{exact:true}).selectOption('both');
  await setup.getByRole('button',{name:'Create graph',exact:true}).click();
  await setup.getByText('Scatter & Bubble Fusion opened in Results.',{exact:true}).waitFor();
  await close.press('Enter');
  const plots=result.locator('.js-plotly-plot');
  const loaded=()=>plots.first().locator('.main-svg').first().waitFor();
  await loaded();
  const traces=()=>plots.first().evaluate(node=>node.data.map(trace=>({name:trace.name,xaxis:trace.xaxis,yaxis:trace.yaxis,
   size:trace.marker?.size,customdata:trace.customdata,hovertemplate:trace.hovertemplate,type:trace.type})));
  const raw=(await traces()).filter(trace=>['Day','Night'].includes(trace.name));
  assert.equal(raw.reduce((n,trace)=>n+trace.size.length,0),35);
  assert.equal(Math.min(...raw.flatMap(trace=>trace.size)),5);
  assert.equal(Math.max(...raw.flatMap(trace=>trace.size)),28);
  assert.ok((await traces()).some(trace=>trace.yaxis==='y2')&&(await traces()).some(trace=>trace.yaxis==='y4'));
  assert.ok((await traces()).some(trace=>/prediction/i.test(trace.name)));
  await result.getByText('Select displayed source rows',{exact:false}).locator('input').fill('1, 3');
  await result.getByRole('button',{name:'Select rows',exact:true}).click();
  await result.getByText('2 of 35 displayed points selected.',{exact:true}).waitFor();
  await result.getByText('Export chart',{exact:true}).click();
  await result.getByLabel('Export format',{exact:true}).selectOption({label:'Selected points CSV'});
  const [selected]=await Promise.all([page.waitForEvent('download'),result.getByRole('button',{name:'Download',exact:true}).click()]);
  const selectedCsv=(await readFile(await selected.path(),'utf8')).trim().split('\n');
  assert.deepEqual(selectedCsv.map(row=>row.split(',')[0]),['source_row','1','3']);
  await result.getByText('Export chart',{exact:true}).click();
  await result.getByText('Chart size',{exact:true}).click();
  await result.getByLabel('Width (px)',{exact:true}).fill('660');
  await result.getByLabel('Height (px)',{exact:true}).fill('480');
  await result.getByRole('button',{name:'Apply size',exact:true}).click();
  await result.getByText('Chart size 660 × 480 px.',{exact:true}).waitFor();
  const edit=async mode=>{
   await result.getByRole('button',{name:'Edit analysis',exact:true}).click();
   const editor=ui.getByRole('complementary',{name:'Edit Scatter & Bubble Fusion',exact:true});
   await editor.getByText('Scatter & Bubble Fusion',{exact:true}).click();
   await editor.getByLabel('Main view',{exact:true}).selectOption(mode);
   if(mode==='hexbin')await editor.getByLabel('Hexagon resolution',{exact:true}).fill('12');
   await editor.getByRole('button',{name:'Apply changes',exact:true}).click();
   await editor.waitFor({state:'hidden'});
   await loaded();
  };
  await edit('scatter');
  assert.ok((await traces()).filter(trace=>['Day','Night'].includes(trace.name)).every(trace=>typeof trace.size==='number'));
  await edit('hexbin');
  await page.waitForFunction(()=>document.querySelectorAll('#pp-result-document .pp-scatter-panel-grid .js-plotly-plot').length===2);
  assert.ok((await traces()).some(trace=>trace.hovertemplate?.includes('customdata[1]')));
  await plots.first().evaluate(node=>{
   const hit=node.data.find(trace=>trace.hovertemplate?.includes('customdata[1]'));
   node.emit('plotly_click',{points:[{customdata:hit.customdata[0]}]});
  });
  await result.getByText(/contributing worksheet rows\./).first().waitFor();
  await result.getByText('Export chart',{exact:true}).click();
  await result.getByLabel('Export format',{exact:true}).selectOption({label:'Hexbin summary CSV'});
  const [csv]=await Promise.all([page.waitForEvent('download'),result.getByRole('button',{name:'Download',exact:true}).click()]);
  assert.match(await readFile(await csv.path(),'utf8'),/^scope,center_x,center_y,count,percent/);
  await result.getByText('Export chart',{exact:true}).click();
  await edit('density');
  await result.getByRole('button',{name:'Edit analysis',exact:true}).click();
  const editor=ui.getByRole('complementary',{name:'Edit Scatter & Bubble Fusion',exact:true});
  await editor.getByText('Scatter & Bubble Fusion',{exact:true}).click();
  await editor.getByLabel('Main view',{exact:true}).selectOption('scatter');
  await editor.getByRole('button',{name:'Discard changes',exact:true}).click();
  await editor.waitFor({state:'hidden'});
  assert.ok((await traces()).some(trace=>trace.name?.startsWith('Density level')));
  const enable=async()=>{await ui.locator('#wp-consent-check').check();await ui.locator('#wp-enable').click();};
  await toolbar.getByRole('button',{name:'Open',exact:true}).click();
  await ui.locator('#wp-name').fill('Fusion verification');await enable();
  await toolbar.getByRole('button',{name:'Save',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
  await toolbar.getByRole('button',{name:'New',exact:true}).click();await enable();
  await ui.getByText('Actions for Fusion verification',{exact:true}).click();
  await ui.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-status').textContent.includes('Workspace restored.'));
  await close.press('Enter');await loaded();
  assert.ok((await traces()).some(trace=>trace.name?.startsWith('Density level')));
 }finally{await page.close();}
}
