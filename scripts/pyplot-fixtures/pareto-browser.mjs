import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

export async function checkPareto(browser,origin){
 const page=await browser.newPage({viewport:{width:1440,height:920}});
 page.setDefaultTimeout(15000);
 try{
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.fallback():route.abort());
  await page.addInitScript(()=>{
   const user={id:'synthetic-pareto-admin'};
   window.UpskillAuth={getUser:()=>user,isConfigured:()=>true,onChange:listener=>listener(user),
    getClient:()=>({rpc:async()=>({data:'administrator'})})};
  });
  await page.goto(origin+'/pyplot/');
  const ui=page.locator('#pyplot-member'),toolbar=ui.locator('.pp-shell-toolbar');
  const menu=label=>ui.locator('.pp-shell-menubar summary').filter({hasText:new RegExp('^'+label+'$')});
  await menu('Data').click();
  await ui.getByRole('link',{name:'Datasets',exact:true}).click();
  await ui.locator('#dm-sample').click();
  await ui.getByText('Worksheets (1)',{exact:true}).waitFor();
  await ui.getByRole('button',{name:'Close all windows',exact:true}).press('Enter');
  const toolbarGraph=toolbar.locator('summary').filter({hasText:/^Graph$/});
  await toolbarGraph.click();
  await toolbar.getByRole('button',{name:'Pareto Chart',exact:true}).waitFor();
  await page.keyboard.press('Escape');
  const graph=menu('Graph');await graph.click();
  const quality=graph.locator('..').locator('summary').filter({hasText:/^Quality Analysis$/});
  await quality.click();
  const command=quality.locator('..').getByRole('button',{name:'Pareto Chart',exact:true});
  assert.equal(await command.locator('svg').getAttribute('data-icon'),'pareto');
  await command.click();
  const setup=ui.locator('#pp-pareto');
  await setup.getByLabel('Defect category',{exact:true}).selectOption({label:'Shift'});
  await setup.getByRole('button',{name:'Create Pareto Chart',exact:true}).click();
  await setup.getByText('Pareto Chart opened in Results.',{exact:true}).waitFor();
  await ui.getByRole('button',{name:'Close all windows',exact:true}).press('Enter');
  const result=ui.locator('#pp-result-document'),plot=result.locator('.pp-bar-figure');
  await plot.locator('.barlayer .trace').waitFor();
  assert.deepEqual(await plot.evaluate(node=>node.data.map(trace=>trace.y)),[[2,2],[50,100]]);
  await result.getByRole('button',{name:'Show data summary',exact:true}).click();
  await result.getByText(/2 categories to reach 80%/).waitFor();
  await result.getByText('View contributing rows',{exact:true}).click();
  await result.getByRole('button',{name:'Show source rows',exact:true}).click();
  await result.getByText('Showing 1–2 of 2 source rows.',{exact:true}).waitFor();
  await result.getByRole('button',{name:'Graph Options',exact:true}).click();
  const inspector=ui.getByRole('complementary',{name:'Graph Options'});
  await inspector.getByText('Pareto bars and cumulative line',{exact:true}).click();
  await inspector.getByLabel('Pareto orientation',{exact:true}).selectOption('horizontal');
  await inspector.getByLabel('Cumulative cutoff (%)',{exact:true}).fill('60');
  await inspector.getByLabel('Show cumulative line',{exact:true}).uncheck();
  await inspector.getByRole('button',{name:'Apply graph options',exact:true}).click();
  await page.waitForFunction(()=>{
   const plot=document.querySelector('#pp-result-document .pp-bar-figure');
   return plot?.data?.length===1&&plot.data[0].orientation==='h'&&plot.layout.shapes[0].x0===60;
  });
  await result.getByRole('button',{name:'Edit analysis',exact:true}).click();
  const edit=result.getByRole('complementary',{name:'Edit Pareto Chart',exact:true});
  await edit.waitFor();
  assert.equal(await plot.isVisible(),true);
  assert.equal(await setup.getByLabel('Defect category',{exact:true}).evaluate(input=>input.selectedOptions[0].textContent),'Shift');
  await setup.getByLabel('Summarize by',{exact:true}).selectOption('sum');
  await setup.getByLabel('Value column',{exact:true}).selectOption({label:'Diameter (mm)'});
  await edit.getByRole('button',{name:'Apply changes',exact:true}).click();
  await edit.waitFor({state:'hidden'});
  await page.waitForFunction(()=>{
   const plot=document.querySelector('#pp-result-document .pp-bar-figure');
   return plot?.data?.[0]?.orientation==='h'&&Math.abs(plot.data[0].x[0]-20.18)<1e-10;
  });
  await result.locator('summary').filter({hasText:/^Export chart$/}).click();
  async function exportFile(format){
   await result.getByRole('combobox',{name:'Export format'}).selectOption(format);
   const [download]=await Promise.all([page.waitForEvent('download'),
    result.getByRole('button',{name:'Download',exact:true}).click()]);
   assert.equal(download.suggestedFilename(),'pareto-chart.'+format);
   return readFile(await download.path());
  }
  assert.match((await exportFile('csv')).toString(),/Cumulative share.*\r?\n.*Day/);
  assert.match((await exportFile('svg')).toString(),/<svg\b/);
  assert.equal((await exportFile('png')).subarray(0,4).toString('hex'),'89504e47');
 }finally{await page.close();}
}
