import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {checkThemePresets} from './theme-presets-browser.mjs';

export async function checkDensityPlot(browser,origin){
 const page=await browser.newPage({viewport:{width:1440,height:920}});
 page.setDefaultTimeout(20000);
 try{
  const source=await readFile(new URL('../../pyplot/core/workspace-navigation.mjs',import.meta.url),'utf8');
  const rows=[['Day',2,true,6],['Day',4,true,8],['Day',3,false,7],['Day',7,false,9],
   ['Night',5,true,10],['Night',6,true,11],['Night',8,false,12],['Night',9,false,14]];
  const body=source.replace("{name:'Passed',type:'boolean'}","{name:'Passed',type:'boolean'},{name:'Second diameter',type:'number'},{name:'Constant',type:'number'}")
   .replace("[['Day',10.06,true],['Night',9.95,true],['Day',10.12,false],['Night',null,null]]",JSON.stringify(rows.map(row=>[...row,5])));
  assert.notEqual(body,source);
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  await page.route('**/pyplot/core/workspace-navigation.mjs',route=>route.fulfill({contentType:'text/javascript',body}));
  await page.addInitScript(()=>{
   const user={id:'synthetic-density-admin'};
   window.UpskillAuth={getUser:()=>user,isConfigured:()=>true,onChange:listener=>listener(user),getClient:()=>({rpc:async()=>({data:'administrator'})})};
  });
  await page.goto(origin+'/pyplot/');
  const ui=page.locator('#pyplot-member'),toolbar=ui.locator('.pp-shell-toolbar');
  const menu=name=>ui.locator('.pp-shell-menubar summary').filter({hasText:new RegExp('^'+name+'$')});
  const close=ui.getByRole('button',{name:'Close all windows',exact:true});
  const setup=ui.locator('#pp-density'),panel=ui.locator('#pp-result-document');
  const smoothing=setup.getByLabel('Smoothing multiplier',{exact:true});
  const measurement=index=>setup.getByLabel('Measurement '+index,{exact:true});
  await menu('Data').click();
  await ui.getByRole('link',{name:'Datasets',exact:true}).click();
  await ui.locator('#dm-sample').click();
  await ui.getByText('Worksheets (1)',{exact:true}).waitFor();
  await close.press('Enter');
  const graph=menu('Graph');
  await graph.click();
  const distribution=graph.locator('..').locator('summary').filter({hasText:/^Distribution Analysis$/});
  await distribution.click();
  await distribution.locator('..').getByRole('button',{name:'Density Plot',exact:true}).click();
  await setup.getByRole('heading',{name:'Density Plot',exact:true}).waitFor();
  const create=async action=>{
   await setup.getByRole('button',{name:action+' Density Plot',exact:true}).click();
   await setup.getByText('Density Plot opened in Results.',{exact:true}).waitFor();
   await close.press('Enter');
  };
  const expectCurves=names=>page.waitForFunction(expected=>{
   const plot=document.querySelector('#pp-result-document .js-plotly-plot');
   return plot?._fullLayout?.yaxis?.title?.text==='Probability density'&&
    JSON.stringify(plot.data.map(trace=>trace.name))===JSON.stringify(expected)&&
    plot.data.every(trace=>trace.type==='scatter'&&trace.mode==='lines'&&trace.x.length>300);
  },names);
  await measurement(1).selectOption({label:'Diameter (mm)'});
  await measurement(2).selectOption({label:'Second diameter'});
  await measurement(3).selectOption({label:'Constant'});
  await create('Create');
  await expectCurves(['Diameter (mm)','Second diameter']);
  await panel.getByText('Density unavailable for Constant.',{exact:false}).waitFor();
  await panel.getByRole('button',{name:'Edit analysis',exact:true}).click();
  await setup.getByLabel('Data layout',{exact:true}).selectOption('category');
  await setup.getByLabel('Category column',{exact:true}).selectOption({label:'Shift'});
  const groups=setup.getByLabel(/Category groups/);
  await groups.locator('option').filter({hasText:'Night'}).waitFor({state:'attached'});
  await groups.selectOption([{label:'Day'},{label:'Night'}]);
  await smoothing.fill('1.75');
  await create('Update');
  await expectCurves(['Day','Night']);
  await panel.getByRole('button',{name:'Graph Options',exact:true}).click();
  const inspector=ui.getByRole('complementary',{name:'Graph Options'});
  const theme=inspector.getByLabel('Theme preset',{exact:true});
  await checkThemePresets(inspector);
  await theme.selectOption('arctic-report');
  await inspector.getByLabel('Curve line width',{exact:true}).fill('4');
  await inspector.getByRole('button',{name:'Apply graph options',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#pp-result-document .js-plotly-plot')?.data?.every(trace=>trace.line.width===4));
  await panel.getByRole('button',{name:'Show data summary',exact:true}).click();
  await panel.getByRole('table',{name:'Density Plot groups',exact:true}).waitFor();

  const enable=async()=>{
   await ui.locator('#wp-consent-check').check();
   await ui.locator('#wp-enable').click();
  };
  await toolbar.getByRole('button',{name:'Open',exact:true}).click();
  await ui.locator('#wp-name').fill('Density sample workspace');
  await enable();
  await toolbar.getByRole('button',{name:'Save',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
  await toolbar.getByRole('button',{name:'New',exact:true}).click();
  await enable();
  await ui.getByText('Actions for Density sample workspace',{exact:true}).click();
  await ui.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-status').textContent.includes('Workspace restored.'));
  await close.press('Enter');
  await expectCurves(['Day','Night']);
  await panel.getByRole('table',{name:'Density Plot groups',exact:true}).waitFor();
  await panel.getByRole('button',{name:'Graph Options',exact:true}).click();
  assert.equal(await theme.inputValue(),'arctic-report');
  await panel.getByRole('button',{name:'Edit analysis',exact:true}).click();
  assert.equal(await smoothing.inputValue(),'1.75');
  assert.equal(await setup.getByLabel('Data layout',{exact:true}).inputValue(),'category');
 }finally{await page.close();}
}
