import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

export async function checkTwoSampleT(browser,origin){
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
   const user={id:'synthetic-t-test-admin'};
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
  // The start screen suggests steps for this worksheet. One click opens a setup with its columns.
  const steps=ui.getByRole('list',{name:'Suggested next steps'});
  await steps.getByRole('button',{name:/^2-Sample t/}).click();
  await ui.locator('#pp-two-sample-t').waitFor();
  assert.deepEqual(await ui.locator('#pp-two-sample-t').evaluate(root=>['Samples','Sample IDs'].map(name=>root.querySelector('[aria-label="'+name+'"]').selectedOptions[0].textContent)),['Diameter (mm)','Shift']);
  assert.equal(await steps.isVisible(),true);
  await page.evaluate(()=>{for(const name of ['Samples','Sample IDs']){const input=document.querySelector('#pp-two-sample-t [aria-label="'+name+'"]');input.value='';input.dispatchEvent(new Event('change',{bubbles:true}));}});
  await close.press('Enter');
  await menu('Stat').click();
  await menu('Basic Statistics').click();
  const command=ui.locator('.pp-shell-menubar').getByRole('button',{name:'2-Sample t',exact:true});
  assert.equal(await command.locator('svg').getAttribute('data-icon'),'two-sample-t');
  await command.click();
  await ui.getByRole('dialog',{name:'2-Sample t',exact:true}).waitFor();
  const setup=ui.locator('#pp-two-sample-t'),input=name=>setup.getByLabel(name,{exact:true});
  // Columns selected by their headings are already filled in. A later choice in the window is kept.
  const chosen=name=>input(name).evaluate(node=>node.selectedOptions[0]?.textContent);
  const open=async()=>{await menu('Stat').click();await menu('Basic Statistics').click();await command.click();await setup.waitFor();};
  const heading=name=>ui.locator('#pe-table [data-pe-column-id]').filter({hasText:name}).first().locator('.pp-worksheet-column-index');
  assert.equal(await input('Samples').inputValue(),'');
  await close.press('Enter');
  await heading('Shift').click();
  await heading('Diameter').click({modifiers:['Shift']});
  await open();
  assert.equal(await chosen('Samples'),'Diameter (mm)');
  assert.equal(await chosen('Sample IDs'),'Shift');
  await input('Samples').selectOption({label:'After'});
  await close.press('Enter');
  await open();
  assert.equal(await chosen('Samples'),'After');
  await input('Samples').selectOption({label:'Diameter (mm)'});
  await setup.getByText('Difference = mean of Day − mean of Night.',{exact:true}).waitFor();
  // On a laptop screen the button stays in view without scrolling the setup, and the chart gets most of the height.
  await page.setViewportSize({width:1366,height:768});
  await page.waitForFunction(()=>{
   const button=document.querySelector('#pp-two-sample-t [type=submit]').getBoundingClientRect(),pane=document.querySelector('.pp-tool-window:not([hidden])').getBoundingClientRect();
   return button.bottom<=Math.min(innerHeight,pane.bottom)&&button.top>=pane.top;
  });
  await setup.getByRole('button',{name:'Create 2-Sample t',exact:true}).click();
  await setup.waitFor({state:'hidden'});
  await result.locator('.pp-ttest-figure .main-svg').first().waitFor();
  await page.waitForFunction(()=>{
   const chart=document.querySelector('#pp-result-document .pp-ttest-figure').getBoundingClientRect(),pane=document.querySelector('#pp-results-pane').getBoundingClientRect();
   return Math.min(chart.bottom,pane.bottom,innerHeight)-chart.top>=250;
  });
  await page.setViewportSize({width:1440,height:1000});
  const plot=result.locator('.pp-ttest-figure'),verdict=result.locator('.pp-ttest-verdict');
  await plot.locator('.main-svg').first().waitFor();
  assert.match(await verdict.textContent(),/^There is evidence that the means of Day and Night differ \(p = 0\.0\d\d\)\. Day averages 1\.05 lower than Night\.$/);
  const figure=()=>plot.evaluate(node=>({colors:node.data.filter(trace=>trace.fill==='toself').map(trace=>trace.line.color),width:node._fullLayout.width,axis:node.layout.yaxis.title.text}));
  assert.equal((await figure()).axis,'Diameter (mm)');
  assert.equal(await result.getByLabel('Selected group',{exact:true}).filter({visible:true}).count(),0);
  await result.getByRole('table',{name:'Test'}).getByRole('columnheader',{name:'P-Value'}).waitFor();
  await result.getByRole('table',{name:/^Descriptive statistics/}).getByRole('cell',{name:'Night',exact:true}).waitFor();
  for(const title of ['Zoom','Pan','Zoom in','Zoom out','Autoscale','Reset axes'])
   await plot.locator('.modebar-btn[data-title="'+title+'"]').waitFor({state:'visible'});
  // Graph Options
  await result.getByRole('button',{name:'Graph Options',exact:true}).click();
  const options=result.locator('#pp-result-inspector'),option=name=>options.getByLabel(name,{exact:true}).filter({visible:true});
  for(const name of ['2-Sample t appearance','Points and boxes']){
   const summary=options.locator('summary').filter({hasText:new RegExp('^'+name+'$')});
   if(!await summary.evaluate(node=>node.parentElement.open))await summary.click();
  }
  await option('Day color').fill('#aa2244');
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
  assert.equal(download.suggestedFilename(),'two-sample-t.csv');
  assert.match(await readFile(await download.path(),'utf8'),/"Day",4,10\.3/);
  await result.getByText('Export chart',{exact:true}).click();
  // Copy the conclusion and tables
  await page.evaluate(()=>Object.defineProperty(navigator.clipboard,'write',{configurable:true,value:async([item])=>{
   window.copiedReport={};for(const type of item.types)window.copiedReport[type]=await(await item.getType(type)).text();
  }}));
  await result.getByRole('button',{name:'Copy results',exact:true}).click();
  await result.getByRole('button',{name:'Copied',exact:true}).waitFor();
  const copied=await page.evaluate(()=>window.copiedReport);
  assert.match(copied['text/plain'],/^2-Sample t: Day and Night[^\n]*\nSource: (?![^\n]*version)[^\n]+\n\nThere is evidence that the means of Day and Night differ/);
  assert.match(copied['text/plain'],/\nTest\nDifference\t95% CI\tT-Value\tDF\tP-Value\t[^\n]+\n-1\.05\t/);
  assert.match(copied['text/html'],/<b>Descriptive statistics<\/b>[^]*<table/);
  // A second run with one other setting: both tabs say what differs, and removing it brings the plain name back
  await open();
  await input('Assume equal variances').check();
  await setup.getByRole('button',{name:'Create 2-Sample t',exact:true}).click();
  const tabs=ui.locator('.pp-result-tabs [role=tab]');
  await tabs.filter({hasText:/ · equal variances$/}).waitFor();
  assert.deepEqual((await tabs.allTextContents()).map(text=>text.split(' · ')[1]),['unequal variances','equal variances']);
  await ui.getByRole('button',{name:/^Remove 2-Sample t.* · equal variances$/}).click();
  await ui.getByText(/^Removed "2-Sample t.* · equal variances"\.$/).waitFor();
  await page.waitForFunction(()=>document.querySelectorAll('.pp-result-tabs [role=tab]').length===1);
  assert.doesNotMatch(await tabs.first().textContent(),/variances/);
  await tabs.first().click();
  // Edit: a one-sided test on two columns
  await result.getByRole('button',{name:'Edit analysis',exact:true}).click();
  const editor=ui.getByRole('complementary',{name:'Edit 2-Sample t',exact:true});
  await input('Data arrangement').selectOption('columns');
  await input('Sample 1').selectOption({label:'Before'});
  await input('Sample 2').selectOption({label:'After'});
  await input('Alternative hypothesis').selectOption('less');
  await editor.getByRole('button',{name:'Apply changes',exact:true}).click();
  await editor.waitFor({state:'hidden'});
  await verdict.filter({hasText:'Not enough evidence that the mean of Before is less than the mean of After'}).waitFor();
  await result.getByRole('columnheader',{name:'95% upper bound',exact:true}).waitFor();
  await result.getByText(/Use Paired t instead/).waitFor();
  // Save and reopen
  const enable=async()=>{await ui.locator('#wp-consent-check').check();await ui.locator('#wp-enable').click();};
  await toolbar.getByRole('button',{name:'Open',exact:true}).click();
  await ui.locator('#wp-name').fill('T-test verification');await enable();
  await toolbar.getByRole('button',{name:'Save',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
  await toolbar.getByRole('button',{name:'New',exact:true}).click();await enable();
  await ui.getByText('Actions for T-test verification',{exact:true}).click();
  await ui.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-status').textContent.includes('Project restored.'));
  await close.press('Enter');
  await plot.locator('.main-svg').first().waitFor();
  assert.equal((await figure()).colors[0],'#aa2244');
  await verdict.filter({hasText:'Before is less than the mean of After'}).waitFor();
 }finally{await page.close();}
}
