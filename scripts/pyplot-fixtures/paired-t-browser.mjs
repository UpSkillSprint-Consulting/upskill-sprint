import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

export async function checkPairedT(browser,origin){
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
   const user={id:'synthetic-paired-t-admin'};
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
  const command=ui.locator('.pp-shell-menubar').getByRole('button',{name:'Paired t',exact:true});
  assert.equal(await command.locator('svg').getAttribute('data-icon'),'paired-t');
  await command.click();
  await ui.getByRole('dialog',{name:'Paired t',exact:true}).waitFor();
  const setup=ui.locator('#pp-paired-t'),input=name=>setup.getByLabel(name,{exact:true});
  await input('Sample 1').selectOption({label:'Before'});
  await input('Sample 2').selectOption({label:'After'});
  await setup.getByText('Difference = Before − After for each pair.',{exact:true}).waitFor();
  await input('Color pairs by (optional)').selectOption({label:'Shift'});
  assert.equal(await input('Paired raincloud plot').isChecked(),true);
  await setup.getByRole('button',{name:'Create Paired t',exact:true}).click();
  await setup.waitFor({state:'hidden'});
  const plot=result.locator('.pp-ttest-figure'),verdict=result.locator('.pp-ttest-verdict');
  await plot.locator('.main-svg').first().waitFor();
  assert.match(await verdict.textContent(),/^There is evidence that the means of Before and After differ \(p < 0\.001\)\. Before averages 1\.\d+ lower than After\.$/);
  const figure=()=>plot.evaluate(node=>({lines:node.data.filter(trace=>trace.name==='Subject').map(trace=>trace.line.color),width:node._fullLayout.width,axis:node.layout.yaxis.title.text,panels:Object.keys(node.layout).filter(key=>/^xaxis/.test(key)).length}));
  const drawn=await figure();
  assert.equal(drawn.axis,'Before / After');assert.equal(drawn.lines.length,2);assert.equal(drawn.panels,2);
  assert.equal(await result.getByLabel('Selected group',{exact:true}).filter({visible:true}).count(),0);
  await result.getByRole('table',{name:'Mean difference by Shift'}).getByRole('cell',{name:'Night',exact:true}).waitFor();
  for(const title of ['Zoom','Pan','Zoom in','Zoom out','Autoscale','Reset axes'])
   await plot.locator('.modebar-btn[data-title="'+title+'"]').waitFor({state:'visible'});
  // Graph Options
  await result.getByRole('button',{name:'Graph Options',exact:true}).click();
  const options=result.locator('#pp-result-inspector'),option=name=>options.getByLabel(name,{exact:true}).filter({visible:true});
  for(const name of ['Paired t appearance','Paired raincloud']){
   const summary=options.locator('summary').filter({hasText:new RegExp('^'+name+'$')});
   if(!await summary.evaluate(node=>node.parentElement.open))await summary.click();
  }
  await option('Day color').fill('#aa2244');
  await options.getByRole('button',{name:'Apply graph options',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.pp-ttest-figure').data.find(trace=>trace.name==='Subject').line.color==='#aa2244');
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
  assert.equal(download.suggestedFilename(),'paired-t.csv');
  assert.match(await readFile(await download.path(),'utf8'),/"Before",8,6\.375/);
  await result.getByText('Export chart',{exact:true}).click();
  // Edit: a one-sided test, with a histogram and without the raincloud
  await result.getByRole('button',{name:'Edit analysis',exact:true}).click();
  const editor=ui.getByRole('complementary',{name:'Edit Paired t',exact:true});
  await input('Alternative hypothesis').selectOption('greater');
  await input('Histogram of differences').check();
  await editor.getByRole('button',{name:'Apply changes',exact:true}).click();
  await editor.waitFor({state:'hidden'});
  await verdict.filter({hasText:'Not enough evidence that the mean of Before is greater than the mean of After'}).waitFor();
  await page.waitForFunction(()=>document.querySelector('.pp-ttest-figure').data?.some(trace=>trace.type==='bar'));
  // Save and reopen
  const enable=async()=>{await ui.locator('#wp-consent-check').check();await ui.locator('#wp-enable').click();};
  await toolbar.getByRole('button',{name:'Open',exact:true}).click();
  await ui.locator('#wp-name').fill('Paired verification');await enable();
  await toolbar.getByRole('button',{name:'Save',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
  await toolbar.getByRole('button',{name:'New',exact:true}).click();await enable();
  await ui.getByText('Actions for Paired verification',{exact:true}).click();
  await ui.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-status').textContent.includes('Workspace restored.'));
  await close.press('Enter');
  await plot.locator('.main-svg').first().waitFor();
  assert.equal((await figure()).lines[0],'#aa2244');
  await verdict.filter({hasText:'Before is greater than the mean of After'}).waitFor();
 }finally{await page.close();}
}
