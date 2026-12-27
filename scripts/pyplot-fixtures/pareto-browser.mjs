import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

export async function checkPareto(browser,origin){
 const page=await browser.newPage({viewport:{width:1440,height:920}});
 page.setDefaultTimeout(25000);
 try{
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.fallback():route.abort());
  await page.addInitScript(()=>{
   const user={id:'synthetic-pareto-admin'};
   window.UpskillAuth={getUser:()=>user,isConfigured:()=>true,onChange:listener=>listener(user),
    getClient:()=>({rpc:async()=>({data:'administrator'})})};
  });
  await page.goto(origin+'/pyplot/',{waitUntil:'domcontentloaded'});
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
  await setup.getByText('Pareto Chart opened in Results.',{exact:true}).waitFor({state:'attached'});
  await setup.waitFor({state:'hidden'});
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
  const paretoSections=edit.getByRole('navigation',{name:'Analysis settings'});
  await paretoSections.getByRole('button',{name:'Aggregation',exact:true}).press('Enter');
  assert.equal(await setup.getByLabel('Defect category',{exact:true}).isVisible(),false);
  await setup.getByLabel('Summarize by',{exact:true}).selectOption('sum');
  await paretoSections.getByRole('button',{name:'Data',exact:true}).press('Enter');
  await setup.getByLabel('Value column',{exact:true}).selectOption({label:'Diameter (mm)'});
  await edit.getByRole('button',{name:'Apply changes',exact:true}).click();
  await edit.waitFor({state:'hidden'});
  await page.waitForFunction(()=>{
   const plot=document.querySelector('#pp-result-document .pp-bar-figure');
   return plot?.data?.[0]?.orientation==='h'&&Math.abs(plot.data[0].x[0]-20.18)<1e-10;
  });
  await result.locator('summary').filter({hasText:/^Export chart$/}).click();
  async function exportFile(format,name='pareto-chart.'+format){
   await result.getByRole('combobox',{name:'Export format'}).selectOption(format);
   const [download]=await Promise.all([page.waitForEvent('download'),
    result.getByRole('button',{name:'Download',exact:true}).click()]);
   assert.equal(download.suggestedFilename(),name);
   return readFile(await download.path());
  }
  assert.match((await exportFile('csv')).toString(),/Cumulative share.*\r?\n.*Day/);
  assert.match((await exportFile('svg')).toString(),/<svg\b/);
  assert.equal((await exportFile('png')).subarray(0,4).toString('hex'),'89504e47');
  assert.match((await exportFile('pareto-displayed-csv','pareto-chart-displayed.csv')).toString(),/Rank start/);
  assert.match((await exportFile('pareto-rows-csv','pareto-chart-contributing-rows.csv')).toString(),/Diameter \(mm\)/);
  await result.getByRole('button',{name:'Edit analysis',exact:true}).click();
  await setup.getByLabel('Data layout',{exact:true}).selectOption('columns');
  await setup.getByLabel('Value columns',{exact:true}).selectOption({label:'Diameter (mm)'});
  await setup.getByLabel('Separate chart for each group (optional)',{exact:true}).selectOption({label:'Shift'});
  await setup.getByLabel('Top N categories per group',{exact:true}).fill('1');
  await setup.getByLabel('Compare Current vs Prior',{exact:true}).check();
  await setup.getByLabel('Period column',{exact:true}).selectOption({label:'Passed'});
  await setup.getByLabel('Current period value',{exact:true}).fill('true');
  await setup.getByLabel('Prior period value',{exact:true}).fill('false');
  await edit.getByRole('button',{name:'Apply changes',exact:true}).click();
  await edit.waitFor({state:'hidden'});
  await result.getByRole('button',{name:'Open Night',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#pp-result-document .pp-bar-figure')?.data?.length===2);
  await result.getByRole('combobox',{name:'Pareto group',exact:true}).selectOption('');
  const selectDay=result.getByRole('button',{name:'Select Day',exact:true});
  await selectDay.click();
  await selectDay.filter({visible:true}).waitFor();
  assert.equal(await selectDay.getAttribute('aria-pressed'),'true');
  if(!await inspector.isVisible())await result.getByRole('button',{name:'Graph Options',exact:true}).click();
  if(!await inspector.getByLabel('Apply Pareto styling to',{exact:true}).isVisible())
   await inspector.getByText('Pareto bars and cumulative line',{exact:true}).click();
  await inspector.getByLabel('Apply Pareto styling to',{exact:true}).selectOption('selected');
  await inspector.getByRole('group',{name:'Day',exact:true}).getByLabel('Group title',{exact:true}).fill('Day cost review');
  await inspector.getByText('Pareto hover fields',{exact:true}).click();
  await inspector.getByRole('button',{name:'Move Category total up',exact:true}).click();
  const guides=inspector.locator('.pp-scatter-guides');
  await guides.getByText('Reference lines and target bands',{exact:true}).click();
  await guides.getByRole('button',{name:'Add reference line',exact:true}).click();
  const guide=guides.getByRole('group',{name:'Reference line 1',exact:true});
  await guide.getByLabel('Axis',{exact:true}).selectOption('x');
  await guide.getByLabel('Position',{exact:true}).fill('90');
  await guide.getByLabel('Label',{exact:true}).fill('Review at 90%');
  await inspector.getByRole('button',{name:'Apply graph options',exact:true}).click();
  await plot.getByText('Day cost review · Selected',{exact:true}).waitFor();
  await plot.getByText('Review at 90%',{exact:true}).first().waitFor();
 }finally{await page.close();}
}
