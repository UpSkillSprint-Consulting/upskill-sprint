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
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.fallback():route.abort());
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
   await setup.getByText('Density Plot opened in Results.',{exact:true}).waitFor({state:'attached'});
   await setup.waitFor({state:'hidden'});
  };
  const expectCurves=names=>page.waitForFunction(expected=>{
   const plot=document.querySelector('#pp-result-document .js-plotly-plot');
   if(plot?._fullLayout?.yaxis?.title?.text!=='Probability density')return false;
   const curves=plot.data.filter(trace=>trace.mode==='lines');
   return JSON.stringify(curves.map(trace=>trace.name))===JSON.stringify(expected)&&
    curves.every(trace=>trace.type==='scatter'&&trace.x.length>50);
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
  const editor=panel.getByRole('complementary',{name:'Edit Density Plot',exact:true});
  await editor.getByRole('button',{name:'Apply changes',exact:true}).click();
  await editor.waitFor({state:'hidden'});
  await expectCurves(['Day','Night']);
  await panel.getByRole('button',{name:'Graph Options',exact:true}).click();
  const inspector=ui.getByRole('complementary',{name:'Graph Options'});
  const theme=inspector.getByLabel('Theme preset',{exact:true});
  await checkThemePresets(inspector);
  await theme.selectOption('arctic-report');
  await inspector.getByLabel('Curve line width',{exact:true}).fill('4');
  await inspector.getByText('Axes and reference line',{exact:true}).click();
  await inspector.getByLabel('Density X minimum',{exact:true}).fill('0');
  await inspector.getByLabel('Density X maximum',{exact:true}).fill('10');
  await inspector.getByText('Density curves by group',{exact:true}).click();
  const day=inspector.getByRole('group',{name:'Day',exact:true});
  await day.getByLabel('Curve color',{exact:true}).fill('#993300');
  await day.getByLabel('Line width',{exact:true}).fill('3');
  await day.getByLabel('Line style',{exact:true}).selectOption('dot');
  await day.getByLabel('Fill under curve',{exact:true}).check();
  await day.getByLabel('Fill opacity',{exact:true}).fill('0.3');
  await day.getByLabel('Show rug marks',{exact:true}).check();
  await inspector.getByRole('button',{name:'Apply graph options',exact:true}).click();
  const checkStyle=()=>page.waitForFunction(()=>{
   const plot=document.querySelector('#pp-result-document .js-plotly-plot');
   const [day,night,rug]=plot?.data??[];
   return plot?.layout?.xaxis?.range?.join() === '0,10'&&day?.line.color==='#993300'&&day.line.width===3&&day.line.dash==='dot'&&
    day.fill==='tozeroy'&&day.fillcolor==='rgba(153,51,0,0.3)'&&night.line.width===4&&rug?.mode==='markers'&&rug.x.length===4;
  });
  await checkStyle();
  await panel.getByText(/Effective bandwidth by group: Day/).waitFor();
  await panel.locator('summary').filter({hasText:/^Export chart$/}).click();
  const format=panel.getByRole('combobox',{name:'Export format'}),download=panel.getByRole('button',{name:'Download',exact:true});
  await format.selectOption('csv');
  const [csv]=await Promise.all([page.waitForEvent('download'),download.click()]);
  assert.equal(csv.suggestedFilename(),'density-plot.csv');
  assert.match(await readFile(await csv.path(),'utf8'),/^group,unit,observations,bandwidth,x,density\r\n"Day",/);
  await format.selectOption('png');
  const [png]=await Promise.all([page.waitForEvent('download'),download.click()]);
  assert.equal(png.suggestedFilename(),'density-plot.png');
  assert.equal((await readFile(await png.path())).subarray(0,8).toString('hex'),'89504e470d0a1a0a');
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
  await checkStyle();
  await panel.getByRole('table',{name:'Density Plot groups',exact:true}).waitFor();
  await panel.getByRole('button',{name:'Graph Options',exact:true}).click();
  assert.equal(await theme.inputValue(),'arctic-report');
  await panel.getByRole('button',{name:'Edit analysis',exact:true}).click();
  await editor.getByRole('button',{name:'Apply changes',exact:true}).waitFor();
  assert.equal(await smoothing.inputValue(),'1.75');
  assert.equal(await setup.getByLabel('Data layout',{exact:true}).inputValue(),'category');
 }finally{await page.close();}
}
