import assert from 'node:assert/strict';
import {checkThemePresets} from './theme-presets-browser.mjs';

export async function checkBoxPlot(browser,origin){
 const page=await browser.newPage({viewport:{width:1440,height:920}});
 page.setDefaultTimeout(15000);
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 try{
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  await page.route('**/pyplot/core/workspace-navigation.mjs',async route=>{
   const response=await route.fetch();
   const baseRows=[['Day',8,true,9],['Night',11,true,10],['Day',12,false,14],['Night',15,false,16]]
    .map(row=>[...row,null,'Team','Batch']);
   const limitRows=Array.from({length:55},(_,i)=>[null,null,null,null,i,'Category '+(Math.floor(i/5)+1),'Subgroup '+(i%5+1)]);
   const body=(await response.text()).replace("{name:'Passed',type:'boolean'}",
    "{name:'Passed',type:'boolean'},{name:'Second diameter',type:'number'},{name:'Grouped value',type:'number'},"+
    "{name:'Category label',type:'text'},{name:'Subgroup label',type:'text'}")
    .replace("[['Day',10.06,true],['Night',9.95,true],['Day',10.12,false],['Night',null,null]]",
     JSON.stringify([...baseRows,...limitRows]));
   await route.fulfill({response,body});
  });
  await page.addInitScript(()=>{
   const user={id:'synthetic-boxplot-admin'};
   window.UpskillAuth={getUser:()=>user,isConfigured:()=>true,onChange:listener=>listener(user),
    getClient:()=>({rpc:async()=>({data:'administrator'})})};
  });
  await page.goto(origin+'/pyplot/');
  const ui=page.locator('#pyplot-member');
  const menu=name=>ui.locator('.pp-shell-menubar summary').filter({hasText:new RegExp('^'+name+'$')});
  await menu('Data').click();
  await ui.getByRole('link',{name:'Datasets',exact:true}).click();
  await page.locator('#dm-sample').click();
  await ui.getByText('Worksheets (1)',{exact:true}).waitFor();
  const close=ui.getByRole('button',{name:'Close all windows',exact:true});
  await close.press('Enter');
  async function open(){
   await menu('Graph').press('Enter');
   await menu('Distribution Analysis').press('Enter');
   await ui.getByRole('button',{name:'Box Plot',exact:true}).press('Enter');
   const setup=ui.locator('#pp-boxplot');
   await setup.getByRole('heading',{name:'Box Plot',exact:true}).waitFor();
   return setup;
  }
  async function create(setup,count){
   await setup.getByRole('button',{name:'Create Box Plot',exact:true}).click().catch(async error=>{throw new Error((await setup.getByRole('status').textContent())+' '+error.message);});
   await setup.getByText('Box Plot opened in Results.',{exact:true}).waitFor({state:'attached'});
   await setup.waitFor({state:'hidden'});
   await page.waitForFunction(n=>{
    const plot=document.querySelector('#pp-result-document .pp-result-plot');
    return plot?.data?.filter(trace=>trace.fill==='toself').length===n&&!!plot.querySelector('.main-svg');
   },count);
  }
  let setup=await open();
  await setup.getByLabel('Measurement 1',{exact:true}).selectOption({label:'Diameter (mm)'});
  await setup.getByLabel('Measurement 2',{exact:true}).selectOption({label:'Second diameter'});
  await setup.getByLabel('Observation points').selectOption('hidden');
  await create(setup,2);
  const panel=ui.locator('#pp-result-document');
  const summary=panel.getByRole('table',{name:'Box Plot statistics'});
  assert.equal(await summary.isVisible(),false);
  await panel.getByRole('button',{name:'Show data summary',exact:true}).click();
  assert.equal(await summary.locator('tbody tr').count(),2);
  const plot=panel.locator('.pp-result-plot');
  assert.equal(await plot.evaluate(node=>node._fullLayout.xaxis.zeroline),false);
  assert.equal(await plot.locator('.xzl').count(),0);
  const dimensions=await plot.evaluate(node=>({width:node.clientWidth,height:node.clientHeight,ratio:getComputedStyle(node).aspectRatio}));
  assert.equal(dimensions.ratio,'3 / 2');
  assert.ok(dimensions.width<=56*16&&Math.abs(dimensions.width/dimensions.height-1.5)<.02,JSON.stringify(dimensions));
  assert.equal(await plot.evaluate(node=>node.data.filter(trace=>trace.mode==='markers').length),2);
  await panel.getByRole('button',{name:'Edit analysis',exact:true}).click();
  const editor=panel.getByRole('complementary',{name:'Edit Box Plot',exact:true});
  const applyEdit=editor.getByRole('button',{name:'Apply changes',exact:true});
  const mode=setup.getByLabel('Box summary',{exact:true});
  await applyEdit.waitFor();
  const [plotBounds,editorBounds]=await Promise.all([plot.boundingBox(),editor.boundingBox()]);
  assert.ok(plotBounds.x+plotBounds.width<=editorBounds.x+1&&plotBounds.y<editorBounds.y+editorBounds.height);
  assert.equal(await ui.getByRole('dialog',{name:'Create Graph',exact:true}).isVisible(),false);
  await editor.getByRole('searchbox',{name:'Find a setting',exact:true}).fill('Box summary');
  await mode.waitFor();
  assert.equal(await setup.getByLabel('Data layout',{exact:true}).isVisible(),false);
  await mode.selectOption('mean-sd');
  await editor.getByRole('button',{name:'Discard changes',exact:true}).click();
  await summary.getByRole('columnheader',{name:'Q1',exact:true}).waitFor();
  await panel.getByRole('button',{name:'Edit analysis',exact:true}).click();
  await applyEdit.waitFor();
  assert.equal(await mode.inputValue(),'quartiles');
  await mode.selectOption('mean-sd');
  await applyEdit.click();
  await editor.waitFor({state:'hidden'});
  await summary.getByRole('columnheader',{name:'Mean + 3 SD',exact:true}).waitFor();
  await page.waitForFunction(()=>{
   const graph=document.querySelector('#pp-result-document .pp-result-plot');
   const first=graph?.data?.[0];
   return first?.fill==='toself'&&Math.abs(first.y[0]-(11.5-3*Math.sqrt(25/3)))<1e-10;
  });
  await panel.getByRole('button',{name:'Edit analysis',exact:true}).click();
  await mode.selectOption('quartiles');
  await applyEdit.click();
  await editor.waitFor({state:'hidden'});
  await summary.getByRole('columnheader',{name:'Q1',exact:true}).waitFor();
  setup=await open();
  assert.equal(await setup.getByLabel('Data layout',{exact:true}).inputValue(),'columns');
  const groupingFields=['Group by (A)','Then by (B)','Then by (C)','Then by (D)'];
  const selectedColumns=['Passed','Shift','Category label','Subgroup label'];
  for(const [index,label] of groupingFields.entries()){
   await setup.getByLabel(label,{exact:true}).selectOption({label:selectedColumns[index]});
  }
  await setup.getByLabel('Connect means by subgroup').check();
  await setup.getByRole('checkbox',{name:'Stacked group labels',exact:true}).check();
  await create(setup,8);
  await page.waitForFunction(()=>{
   const graph=document.querySelector('#pp-result-document .pp-result-plot');
   return graph?._fullLayout?.annotations?.some(note=>note.text==='Day')&&
    graph.querySelectorAll('.annotation-text').length===22;
  });
  assert.deepEqual(await plot.evaluate(node=>node._fullLayout.xaxis.range),[-.5,7.5]);
  assert.deepEqual(await plot.evaluate(node=>node.data.filter(trace=>trace.mode==='lines'&&trace.name.startsWith('Mean')).map(trace=>trace.y)),
   [[12,14],[15,16],[8,9],[11,10]]);
  await panel.getByRole('button',{name:'Edit analysis',exact:true}).click();
  await applyEdit.waitFor();
  assert.equal(await setup.getByRole('checkbox',{name:'Stacked group labels',exact:true}).isChecked(),true);
  for(const [index,label] of groupingFields.entries()){
   assert.equal(await setup.getByLabel(label,{exact:true}).locator('option:checked').textContent(),selectedColumns[index]);
  }
  await editor.getByRole('button',{name:'Discard changes',exact:true}).click();
  setup=await open();
  await setup.getByLabel('Data layout').selectOption('category');
  await setup.getByLabel('Category column',{exact:true}).selectOption({label:'Shift'});
  await setup.getByLabel('Subgroup column',{exact:true}).selectOption({label:'Passed'});
  await setup.getByLabel('Connect means by subgroup').check();
  await setup.getByLabel('Observation points').selectOption('outside');
  await create(setup,4);
  await plot.locator(".legend").filter({hasText:/^Passed/}).waitFor();
  assert.deepEqual(await plot.evaluate(node=>node.data.filter(trace=>trace.mode==='lines'&&trace.x.length===2).map(trace=>trace.y)),
   [[8,11],[12,15]]);
  assert.equal(await plot.evaluate(node=>node.data.filter(trace=>trace.hovertext?.[0]?.startsWith('Source row')).length),4);
  await panel.getByRole('button',{name:'Graph Options',exact:true}).click();
  const inspector=ui.getByRole('complementary',{name:'Graph Options'});
  await checkThemePresets(inspector);
  for(const heading of ['Box and whisker style','Observation point style','Mean style'])
   await inspector.getByText(heading,{exact:true}).click();
  for(const [label,value] of [
   ['Box fill color','#335577'],['Box fill opacity','0.2'],['Box outline color','#771122'],['Box outline width','3'],
   ['Whisker color','#006611'],['Median line color','#332244'],['Observation point color','#123456'],
   ['Observation point size','10'],['Mean marker color','#662288'],['Mean connector color','#552211'],
  ])await inspector.getByLabel(label,{exact:true}).fill(value);
  await inspector.getByLabel('Observation point shape',{exact:true}).selectOption('square');
  await inspector.getByLabel('Mean marker shape',{exact:true}).selectOption('triangle-up');
  await inspector.getByLabel('Mean connector style',{exact:true}).selectOption('dash');
  await inspector.getByRole('button',{name:'Apply graph options',exact:true}).click();
  const checkStyle=()=>page.waitForFunction(()=>{
   const graph=document.querySelector('#pp-result-document .pp-result-plot');
   const traces=graph?.data??[];
   return traces.some(trace=>trace.fillcolor==='rgba(51,85,119,0.2)'&&trace.line.color==='#771122'&&trace.line.width===3)&&
    traces.some(trace=>trace.line?.color==='#006611')&&traces.some(trace=>trace.line?.color==='#332244')&&
    traces.some(trace=>trace.marker?.color==='#123456'&&trace.marker.size===10&&trace.marker.symbol==='square')&&
    traces.some(trace=>trace.mode==='markers'&&trace.marker?.color==='#662288'&&trace.marker.symbol==='triangle-up')&&
    traces.some(trace=>trace.mode==='lines'&&trace.line?.color==='#552211'&&trace.line.dash==='dash');
  });
  await checkStyle();
  const toolbar=ui.locator('.pp-shell-toolbar');
  const workspace='Styled Box Plot';
  const enableLocal=async()=>{
   await ui.locator('#wp-consent-check').check();
   await ui.locator('#wp-enable').click();
  };
  await toolbar.getByRole('button',{name:'Open',exact:true}).click();
  await ui.locator('#wp-name').fill(workspace);
  await enableLocal();
  await toolbar.getByRole('button',{name:'Save',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
  await toolbar.getByRole('button',{name:'New',exact:true}).click();
  await enableLocal();
  await ui.getByText('Actions for '+workspace,{exact:true}).click();
  await ui.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-status').textContent.includes('Workspace restored.'));
  await close.press('Enter');
  await checkStyle();
  setup=await open();
  await setup.getByLabel('Measurement 1',{exact:true}).selectOption({label:'Grouped value'});
  await setup.getByLabel('Category column',{exact:true}).selectOption({label:'Category label'});
  await setup.getByLabel('Subgroup column',{exact:true}).selectOption({label:'Subgroup label'});
  const categoryPicker=setup.getByLabel('Category groups (choose up to 10)',{exact:true});
  const categories=Array.from({length:11},(_,i)=>({label:'Category '+(i+1)}));
  await categoryPicker.selectOption(categories);
  await setup.getByText('Choose 1 to 10 category groups.',{exact:true}).waitFor();
  assert.equal(await setup.getByRole('button',{name:'Create Box Plot',exact:true}).isDisabled(),true);
  await categoryPicker.selectOption(categories.slice(0,10));
  const subgroupPicker=setup.getByLabel('Subgroups (choose up to 4)',{exact:true});
  const subgroups=Array.from({length:5},(_,i)=>({label:'Subgroup '+(i+1)}));
  await subgroupPicker.selectOption(subgroups);
  await setup.getByText('Choose 1 to 4 subgroups.',{exact:true}).waitFor();
  assert.equal(await setup.getByRole('button',{name:'Create Box Plot',exact:true}).isDisabled(),true);
  await subgroupPicker.selectOption(subgroups.slice(0,4));
  await setup.getByLabel('Observation points').selectOption('hidden');
  await create(setup,40);
  assert.equal(await plot.evaluate(node=>node._fullLayout.xaxis.ticktext.length),10);
  assert.equal(await plot.evaluate(node=>node.data.filter(trace=>trace.mode==='lines'&&trace.name.startsWith('Mean')).length),4);
  await page.setViewportSize({width:600,height:850});
  await page.waitForFunction(previousWidth=>{
   const node=document.querySelector('#pp-result-document .pp-result-plot');
   return node?.clientWidth>0&&node.clientWidth<previousWidth&&node.clientHeight>=18*16&&
    node.clientWidth<=node.parentElement.clientWidth&&Math.abs(node._fullLayout.width-node.clientWidth)<=1;
  },dimensions.width);
  assert.deepEqual(errors,[]);
 }finally{await page.close();}
}
