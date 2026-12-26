import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

export async function checkTwoWayAnova(browser,origin){
 const page=await browser.newPage({viewport:{width:1440,height:1000}});
 page.setDefaultTimeout(20000);
 try{
  const source=await readFile(new URL('../../pyplot/core/workspace-navigation.mjs',import.meta.url),'utf8');
  // Shift, Diameter, Passed, Before, After, Line, Trial
  const rows=[['Day',10.1,true,5,6],['Night',11.2,true,7,8.2],['Day',9.8,true,6,7.1],['Night',10.8,true,9,9.9],['Day',10.4,true,4,5.2],['Night',11.9,true,8,9.1],['Day',10.9,true,5.5,6.4],['Night',11.5,true,6.5,7.6]].map((row,index)=>[...row,index%4<2?'A':'B','T'+(1+(index>>1))]);
  const modified=source.replace("{name:'Passed',type:'boolean'}","{name:'Passed',type:'boolean'},{name:'Before',type:'number'},{name:'After',type:'number'},{name:'Line',type:'text'},{name:'Trial',type:'text'}")
   .replace("[['Day',10.06,true],['Night',9.95,true],['Day',10.12,false],['Night',null,null]]",JSON.stringify(rows));
  assert.notEqual(modified,source);
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.fallback():route.abort());
  await page.route('**/pyplot/core/workspace-navigation.mjs',route=>route.fulfill({contentType:'text/javascript',body:modified}));
  await page.addInitScript(()=>{
   const user={id:'synthetic-two-way-admin'};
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
  await menu('ANOVA').click();
  const command=ui.locator('.pp-shell-menubar').getByRole('button',{name:'Two-Way ANOVA',exact:true});
  assert.equal(await command.locator('svg').getAttribute('data-icon'),'two-way-anova');
  await command.click();
  await ui.getByRole('dialog',{name:'Two-Way ANOVA',exact:true}).waitFor();
  const setup=ui.locator('#pp-two-way-anova'),input=name=>setup.getByLabel(name,{exact:true});
  await input('Response').selectOption({label:'Diameter (mm)'});
  await input('First factor').selectOption({label:'Shift'});
  await input('Second factor').selectOption({label:'Shift'});
  await setup.getByRole('button',{name:'Create Two-Way ANOVA',exact:true}).click();
  await setup.getByRole('status').filter({hasText:'Choose three different columns'}).waitFor();
  await input('Second factor').selectOption({label:'Line'});
  // The interaction needs repeated values, so it goes away without replication.
  assert.equal(await input('Include the interaction').isVisible(),true);
  await input('Design').selectOption('without');
  assert.equal(await input('Include the interaction').isVisible(),false);
  await setup.getByRole('button',{name:'Create Two-Way ANOVA',exact:true}).click();
  await setup.getByRole('status').filter({hasText:'each combination can have only 1 value'}).waitFor();
  await input('Design').selectOption('with');
  await setup.getByRole('button',{name:'Create Two-Way ANOVA',exact:true}).click();
  await setup.waitFor({state:'hidden'});
  const plots=result.locator('.pp-ttest-figure'),plot=plots.first(),verdict=result.locator('.pp-ttest-verdict');
  await plot.locator('.main-svg').first().waitFor();
  assert.match(await verdict.textContent(),/^No clear interaction between Shift and Line \(p = 0\.\d+\)\. There is evidence that mean Diameter \(mm\) differs between levels of Shift \(p = 0\.0\d+\)\. Not enough evidence of an effect of Line \(p = 0\.\d+\)\. Highest fitted mean: Night · A \(/);
  const figure=()=>plot.evaluate(node=>({colors:node.data.filter(trace=>trace.showlegend).map(trace=>trace.line.color),width:node._fullLayout.width,axis:node.layout.yaxis.title.text}));
  assert.equal((await figure()).axis,'Mean Diameter (mm)');
  assert.equal(await result.getByLabel('Selected group',{exact:true}).filter({visible:true}).count(),0);
  await result.getByRole('table',{name:'Analysis of Variance'}).getByRole('columnheader',{name:'P-Value'}).waitFor();
  await result.getByRole('table',{name:/^Grouping information for Shift, Tukey/}).getByRole('cell',{name:'Night',exact:true}).waitFor();
  for(const title of ['Zoom','Pan','Zoom in','Zoom out','Autoscale','Reset axes'])
   await plot.locator('.modebar-btn[data-title="'+title+'"]').waitFor({state:'visible'});
  // Graph Options
  await result.getByRole('button',{name:'Graph Options',exact:true}).click();
  const options=result.locator('#pp-result-inspector'),option=name=>options.getByLabel(name,{exact:true}).filter({visible:true});
  for(const name of ['Two-Way ANOVA appearance','Lines and means']){
   const summary=options.locator('summary').filter({hasText:new RegExp('^'+name+'$')});
   if(!await summary.evaluate(node=>node.parentElement.open))await summary.click();
  }
  await option('A color').fill('#aa2244');
  await options.getByRole('button',{name:'Apply graph options',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.pp-ttest-figure').data.find(trace=>trace.showlegend).line.color==='#aa2244');
  await options.getByRole('button',{name:'Close Graph Options',exact:true}).click();
  // The charts widen when the options close. Wait until every one fills its space again.
  await page.waitForFunction(()=>{const nodes=[...document.querySelectorAll('.pp-ttest-figure')],room=nodes[0]?.closest('.pp-ttest').clientWidth;
   return document.querySelector('#pp-result-inspector').hidden&&nodes.length===4&&nodes.every(node=>node._fullLayout?.width===Math.min(1000,room));});
  const before=(await figure()).width;
  await result.getByRole('button',{name:'Resize Interaction plot',exact:true}).press('ArrowLeft');
  await page.waitForFunction(width=>document.querySelector('.pp-ttest-figure')._fullLayout.width!==width,before);
  // Each chart stands alone: its own size and its own image.
  assert.equal(await plots.count(),4);
  assert.equal(await plots.nth(1).evaluate(node=>node._fullLayout.width),before);
  const [image]=await Promise.all([page.waitForEvent('download'),plots.nth(1).locator('.modebar-btn[data-title="Download plot as a PNG"], .modebar-btn[data-title="Download plot as a png"]').click()]);
  assert.equal(image.suggestedFilename(),'main-effects-plot.png');
  // A point leads back to its worksheet row.
  await plot.evaluate(node=>node.emit('plotly_click',{points:[{customdata:[3,0]}]}));
  await result.getByRole('button',{name:'Go to worksheet row 3',exact:true}).waitFor();
  await result.getByText('Export chart',{exact:true}).click();
  await result.getByLabel('Export format',{exact:true}).selectOption('csv');
  const [download]=await Promise.all([page.waitForEvent('download'),result.getByRole('button',{name:'Download',exact:true}).click()]);
  assert.equal(download.suggestedFilename(),'two-way-anova.csv');
  assert.match(await readFile(await download.path(),'utf8'),/"Shift","Day",4,10\.3/);
  await result.getByText('Export chart',{exact:true}).click();
  // Edit: one value per combination, with residual plots.
  await result.getByRole('button',{name:'Edit analysis',exact:true}).click();
  const editor=ui.getByRole('complementary',{name:'Edit Two-Way ANOVA',exact:true});
  assert.equal(await input('Second factor').evaluate(node=>node.selectedOptions[0].textContent),'Line');
  await input('Second factor').selectOption({label:'Trial'});
  await input('Design').selectOption('without');
  await input('Comparison method').selectOption('none');
  await input('Residuals versus order').check();
  await editor.getByRole('button',{name:'Apply changes',exact:true}).click();
  await editor.waitFor({state:'hidden'});
  await verdict.filter({hasText:/^There is evidence that mean Diameter \(mm\) differs between levels of Shift/}).waitFor();
  await result.getByText(/Tukey’s test for nonadditivity/).waitFor();
  await plots.nth(2).locator('.main-svg').first().waitFor();
  assert.deepEqual(await plots.evaluateAll(nodes=>nodes.map(node=>node.getAttribute('aria-label'))),['Interaction plot','Main effects plot','Residuals versus order']);
  // The option puts them all in one figure.
  await result.getByLabel('Charts',{exact:true}).selectOption('combined');
  await page.waitForFunction(()=>{const nodes=document.querySelectorAll('.pp-ttest-figure');return nodes.length===1&&nodes[0].layout?.xaxis3&&nodes[0].layout.xaxis8;});
  // The size box follows the taller chart instead of the frame it starts in.
  await result.getByRole('button',{name:'Graph Options',exact:true}).click();
  await options.getByRole('button',{name:'Close Graph Options',exact:true}).click();
  await result.getByText('Chart size',{exact:true}).click();
  await result.getByRole('button',{name:'Reset to automatic',exact:true}).click();
  await page.waitForFunction(()=>{const figure=document.querySelector('.pp-ttest-figure'),box=[...document.querySelectorAll('.pp-field input,label input')].find(input=>input.parentElement.textContent.startsWith('Height (px)'));
   return figure._fullLayout.height>600&&Math.abs(box.valueAsNumber-figure._fullLayout.height)<=2;});
  // Save and reopen
  const enable=async()=>{await ui.locator('#wp-consent-check').check();await ui.locator('#wp-enable').click();};
  await toolbar.getByRole('button',{name:'Open',exact:true}).click();
  await ui.locator('#wp-name').fill('Two-way verification');await enable();
  await toolbar.getByRole('button',{name:'Save',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
  await toolbar.getByRole('button',{name:'New',exact:true}).click();await enable();
  await ui.getByText('Actions for Two-way verification',{exact:true}).click();
  await ui.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-status').textContent.includes('Workspace restored.'));
  await close.press('Enter');
  await plot.locator('.main-svg').first().waitFor();
  assert.equal((await figure()).colors[0],'#aa2244');
  await verdict.filter({hasText:/differs between levels of Shift/}).waitFor();
  assert.equal(await plots.count(),1);
  await result.getByLabel('Charts',{exact:true}).selectOption('separate');
  await page.waitForFunction(width=>{const nodes=document.querySelectorAll('.pp-ttest-figure');return nodes.length===3&&nodes[0]._fullLayout?.width===width-10;},before);
 }finally{await page.close();}
}
