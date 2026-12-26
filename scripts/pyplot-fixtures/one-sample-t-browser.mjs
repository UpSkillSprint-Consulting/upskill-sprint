import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

export async function checkOneSampleT(browser,origin){
 const page=await browser.newPage({viewport:{width:1440,height:1000}});
 page.setDefaultTimeout(20000);
 try{
  const source=await readFile(new URL('../../pyplot/core/workspace-navigation.mjs',import.meta.url),'utf8');
  // Shift, Diameter, Passed, Before, After
  const rows=[['Day',10.1,true,5,6],['Night',11.2,true,7,8.2],['Day',9.8,true,6,7.1],['Night',10.8,true,9,9.9],['Day',10.4,true,4,5.2],['Night',11.9,true,8,9.1],['Day',10.9,true,5.5,6.4],['Night',11.5,true,6.5,7.6]];
  const modified=source.replace("{name:'Passed',type:'boolean'}","{name:'Passed',type:'boolean'},{name:'Before',type:'number'},{name:'After',type:'number'}")
   .replace("[['Day',10.06,true],['Night',9.95,true],['Day',10.12,false],['Night',null,null]]",JSON.stringify(rows));
  assert.notEqual(modified,source);
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.fallback():route.abort());
  await page.route('**/pyplot/core/workspace-navigation.mjs',route=>route.fulfill({contentType:'text/javascript',body:modified}));
  await page.addInitScript(()=>{
   const user={id:'synthetic-one-sample-admin'};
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
  await menu('Stat').click();
  await menu('Basic Statistics').click();
  const command=ui.locator('.pp-shell-menubar').getByRole('button',{name:'1-Sample t',exact:true});
  assert.equal(await command.locator('svg').getAttribute('data-icon'),'one-sample-t');
  await command.click();
  await ui.getByRole('dialog',{name:'1-Sample t',exact:true}).waitFor();
  const setup=ui.locator('#pp-one-sample-t'),input=name=>setup.getByLabel(name,{exact:true});
  await input('Samples (choose one or more)').selectOption([{label:'Diameter (mm)'}]);
  // The target has no sensible default, so the window asks for it.
  await setup.getByRole('button',{name:'Create 1-Sample t',exact:true}).click();
  assert.equal(await input('Hypothesized mean').evaluate(node=>node.validity.valueMissing),true);
  await input('Hypothesized mean').fill('10');
  await setup.getByRole('button',{name:'Create 1-Sample t',exact:true}).click();
  await setup.waitFor({state:'hidden'});
  const plot=result.locator('.pp-ttest-figure'),verdict=result.locator('.pp-ttest-verdict');
  await plot.locator('.main-svg').first().waitFor();
  assert.match(await verdict.textContent(),/^There is evidence that the mean of Diameter \(mm\) is not 10 \(p = 0\.0\d\d\)\. It averages 10\.8\d, which is 0\.8\d above\.$/);
  const figure=()=>plot.evaluate(node=>({colors:node.data.filter(trace=>trace.fill==='toself').map(trace=>trace.line.color),width:node._fullLayout.width,axis:node.layout.yaxis.title.text}));
  assert.equal((await figure()).axis,'Diameter (mm)');
  assert.equal(await result.getByLabel('Selected group',{exact:true}).filter({visible:true}).count(),0);
  await result.getByRole('table',{name:'Test'}).getByRole('columnheader',{name:'P-Value'}).waitFor();
  await result.getByRole('table',{name:/^Descriptive statistics/}).getByRole('cell',{name:'Diameter (mm)',exact:true}).waitFor();
  for(const title of ['Zoom','Pan','Zoom in','Zoom out','Autoscale','Reset axes'])
   await plot.locator('.modebar-btn[data-title="'+title+'"]').waitFor({state:'visible'});
  // Graph Options
  await result.getByRole('button',{name:'Graph Options',exact:true}).click();
  const options=result.locator('#pp-result-inspector'),option=name=>options.getByLabel(name,{exact:true}).filter({visible:true});
  for(const name of ['1-Sample t appearance','Points and boxes']){
   const summary=options.locator('summary').filter({hasText:new RegExp('^'+name+'$')});
   if(!await summary.evaluate(node=>node.parentElement.open))await summary.click();
  }
  await option('Diameter (mm) color').fill('#aa2244');
  await options.getByRole('button',{name:'Apply graph options',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.pp-ttest-figure').data.find(trace=>trace.fill==='toself').line.color==='#aa2244');
  await options.getByRole('button',{name:'Close Graph Options',exact:true}).click();
  const before=(await figure()).width;
  await result.getByRole('button',{name:'Resize chart',exact:true}).press('ArrowLeft');
  await page.waitForFunction(width=>document.querySelector('.pp-ttest-figure')._fullLayout.width!==width,before);
  // A point leads back to its worksheet row.
  await plot.evaluate(node=>node.emit('plotly_click',{points:[{customdata:[3,0]}]}));
  await result.getByRole('button',{name:'Go to worksheet row 3',exact:true}).waitFor();
  await result.getByText('Export chart',{exact:true}).click();
  await result.getByLabel('Export format',{exact:true}).selectOption('csv');
  const [download]=await Promise.all([page.waitForEvent('download'),result.getByRole('button',{name:'Download',exact:true}).click()]);
  assert.equal(download.suggestedFilename(),'one-sample-t.csv');
  assert.match(await readFile(await download.path(),'utf8'),/"Diameter \(mm\)",8,10\.825/);
  await result.getByText('Export chart',{exact:true}).click();
  // Edit: several columns, one-sided, with a histogram
  await result.getByRole('button',{name:'Edit analysis',exact:true}).click();
  const editor=ui.getByRole('complementary',{name:'Edit 1-Sample t',exact:true});
  assert.equal(await input('Hypothesized mean').inputValue(),'10');
  await input('Samples (choose one or more)').selectOption([{label:'Before'},{label:'After'}]);
  await input('Hypothesized mean').fill('6.1');
  await input('Alternative hypothesis').selectOption('greater');
  await input('Histogram').check();
  await editor.getByRole('button',{name:'Apply changes',exact:true}).click();
  await editor.waitFor({state:'hidden'});
  await verdict.filter({hasText:/greater than 6\.1/}).waitFor();
  await result.getByRole('columnheader',{name:'95% lower bound for μ',exact:true}).waitFor();
  await result.getByText(/With 2 tests, the chance of at least one false alarm can reach 10%/).waitFor();
  assert.equal(await plot.evaluate(node=>node.data.filter(trace=>trace.type==='bar').length),2);
  // Save and reopen
  const enable=async()=>{await ui.locator('#wp-consent-check').check();await ui.locator('#wp-enable').click();};
  await toolbar.getByRole('button',{name:'Open',exact:true}).click();
  await ui.locator('#wp-name').fill('One-sample verification');await enable();
  await toolbar.getByRole('button',{name:'Save',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
  await toolbar.getByRole('button',{name:'New',exact:true}).click();await enable();
  await ui.getByText('Actions for One-sample verification',{exact:true}).click();
  await ui.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-status').textContent.includes('Workspace restored.'));
  await close.press('Enter');
  await plot.locator('.main-svg').first().waitFor();
  assert.equal((await figure()).colors[0],'#aa2244');
  await verdict.filter({hasText:/greater than 6\.1/}).waitFor();
 }finally{await page.close();}
}
