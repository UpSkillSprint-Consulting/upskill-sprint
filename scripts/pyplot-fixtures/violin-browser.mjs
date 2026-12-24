import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {checkThemePresets} from './theme-presets-browser.mjs';

export async function checkViolinPlot(browser,origin){
 const page=await browser.newPage({viewport:{width:1440,height:920}});
 page.setDefaultTimeout(15000);
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 try{
  const path='../../pyplot/core/workspace-navigation.mjs';
  const source=await readFile(new URL(path,import.meta.url),'utf8');
  const rows=[['Day',2,true,6],['Day',4,true,8],['Day',3,false,7],['Day',7,false,9],
   ['Night',5,true,10],['Night',6,true,11],['Night',8,false,12],['Night',9,false,14]];
  const body=source.replace("{name:'Passed',type:'boolean'}","{name:'Passed',type:'boolean'},{name:'Second diameter',type:'number'}")
   .replace("[['Day',10.06,true],['Night',9.95,true],['Day',10.12,false],['Night',null,null]]",JSON.stringify(rows));
  assert.notEqual(body,source);
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  await page.route('**/pyplot/core/workspace-navigation.mjs',route=>route.fulfill({contentType:'text/javascript',body}));
  await page.addInitScript(()=>{
   const user={id:'synthetic-violin-admin'};
   window.UpskillAuth={getUser:()=>user,isConfigured:()=>true,onChange:listener=>listener(user),
    getClient:()=>({rpc:async()=>({data:'administrator'})})};
  });
  await page.goto(origin+'/pyplot/');
  const ui=page.locator('#pyplot-member'),toolbar=ui.locator('.pp-shell-toolbar');
  const menu=name=>ui.locator('.pp-shell-menubar summary').filter({hasText:new RegExp('^'+name+'$')});
  const close=ui.getByRole('button',{name:'Close all windows',exact:true});
  await menu('Data').click();
  await ui.getByRole('link',{name:'Datasets',exact:true}).click();
  await page.locator('#dm-sample').click();
  await ui.getByText('Worksheets (1)',{exact:true}).waitFor();
  await close.press('Enter');
  await menu('Graph').press('Enter');
  await menu('Distribution Analysis').press('Enter');
  await ui.getByRole('button',{name:'Violin Plot',exact:true}).press('Enter');
  const setup=ui.locator('#pp-violin');
  await setup.getByRole('heading',{name:'Violin Plot',exact:true}).waitFor();
  const arrangement=setup.getByLabel('Violin arrangement',{exact:true});
  const smoothing=setup.getByLabel('Smoothing multiplier',{exact:true});
  const quartiles=setup.getByLabel('Show quartile markers',{exact:true});
  await setup.getByLabel('Measurement 1',{exact:true}).selectOption({label:'Diameter (mm)'});
  await arrangement.selectOption('split');
  await setup.getByText('Select exactly two measurements, categories, or subgroup levels to split.',{exact:true}).waitFor();
  assert.equal(await setup.getByRole('button',{name:'Create Violin Plot',exact:true}).isDisabled(),true);
  await setup.getByLabel('Measurement 2',{exact:true}).selectOption({label:'Second diameter'});
  await setup.getByLabel('First split group (left or bottom)',{exact:true}).selectOption({label:'Second diameter'});
  await smoothing.fill('1.8');
  await quartiles.uncheck();
  await setup.getByLabel('Observation points',{exact:true}).selectOption('inside');
  const create=async button=>{
   await setup.getByRole('button',{name:button,exact:true}).click();
   await setup.getByText('Violin Plot opened in Results.',{exact:true}).waitFor({state:'attached'});
   await setup.waitFor({state:'hidden'});
  };
  await create('Create Violin Plot');
  const panel=ui.locator('#pp-result-document'),plot=panel.locator('.js-plotly-plot');
  await plot.locator('.main-svg').first().waitFor();
  const traces=await plot.evaluate(node=>node.data.map(trace=>({x:trace.x,fill:trace.fill,hover:trace.hovertemplate})));
  const [left,right]=traces.filter(trace=>trace.fill==='toself');
  assert.ok(left.x.every(x=>x>=0)&&right.x.every(x=>x<=0));
  assert.equal(traces.filter(trace=>trace.hover.includes('%{hovertext}')).length,2);
  assert.ok(!traces.some(trace=>trace.hover.startsWith('Median:')));
  await panel.getByRole('button',{name:'Edit analysis',exact:true}).click();
  const editor=panel.getByRole('complementary',{name:'Edit Violin Plot',exact:true});
  const applyEdit=editor.getByRole('button',{name:'Apply changes',exact:true});
  await applyEdit.waitFor();
  assert.equal(await smoothing.inputValue(),'1.8');
  assert.equal(await arrangement.inputValue(),'split');
  await setup.getByLabel('Data layout',{exact:true}).selectOption('category');
  await setup.getByLabel('Category column',{exact:true}).selectOption({label:'Shift'});
  await setup.getByLabel('Subgroup column',{exact:true}).selectOption({label:'Passed'});
  await arrangement.selectOption('side-by-side');
  await quartiles.check();
  await applyEdit.click();
  await editor.waitFor({state:'hidden'});
  await page.waitForFunction(()=>{
   const node=document.querySelector('#pp-result-document .js-plotly-plot');
   return node?.data?.filter(trace=>trace.fill==='toself').length===4&&
    node.data.filter(trace=>trace.hovertemplate?.startsWith('Median:')).length===4;
  });
  await panel.getByRole('button',{name:'Graph Options',exact:true}).click();
  const inspector=ui.getByRole('complementary',{name:'Graph Options'});
  await checkThemePresets(inspector);
  await inspector.getByText('Axes and reference line',{exact:true}).click();
  await inspector.getByLabel('Reference measurement',{exact:true}).fill('-5');
  await inspector.getByLabel('Theme preset',{exact:true}).selectOption('projector-dark');
  await inspector.getByText('Violin style',{exact:true}).click();
  await inspector.getByLabel('Violin fill color',{exact:true}).fill('#AA4466');
  await inspector.getByLabel('Violin outline style',{exact:true}).selectOption('dash');
  await inspector.getByRole('button',{name:'Apply graph options',exact:true}).click();
  const styled=()=>page.waitForFunction(()=>{
   const node=document.querySelector('#pp-result-document .js-plotly-plot');
   return node?.data?.some(trace=>trace.fillcolor==='rgba(170,68,102,0.38)'&&trace.line.dash==='dash')&&
    node._fullLayout?.paper_bgcolor==='#151515'&&node._fullLayout.shapes.some(shape=>shape.y0===-5);
  });
  await styled();
  await panel.getByRole('button',{name:'Show data summary',exact:true}).click();
  assert.equal(await panel.getByRole('table',{name:'Violin Plot statistics'}).locator('tbody tr').count(),4);
  const workspace='Violin demonstration';
  const enable=async()=>{
   await ui.locator('#wp-consent-check').check();
   await ui.locator('#wp-enable').click();
  };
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
  await styled();
  await panel.getByRole('table',{name:'Violin Plot statistics'}).waitFor();
  assert.deepEqual(errors,[]);
 }finally{await page.close();}
}
