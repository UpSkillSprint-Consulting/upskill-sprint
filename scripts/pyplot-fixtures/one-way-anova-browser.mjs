import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

export async function checkOneWayAnova(browser,origin){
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
   const user={id:'synthetic-anova-admin'};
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
  const command=ui.locator('.pp-shell-menubar').getByRole('button',{name:'One-Way ANOVA',exact:true});
  assert.equal(await command.locator('svg').getAttribute('data-icon'),'one-way-anova');
  await command.click();
  const setupDialog=ui.getByRole('dialog',{name:'One-Way ANOVA',exact:true});
  const setup=ui.locator('#pp-one-way-anova'),input=name=>setup.getByLabel(name,{exact:true});
  const setupNav=setupDialog.getByRole('navigation',{name:'Analysis settings'});
  const divider=setupDialog.getByRole('separator',{name:'Settings sidebar width',exact:true});
  await divider.waitFor();
  const originalWidth=(await setupNav.boundingBox()).width;
  const dividerBox=await divider.boundingBox();
  const x=dividerBox.x+dividerBox.width/2,y=dividerBox.y+dividerBox.height/2;
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x+48,y,{steps:6});
  await page.mouse.up();
  assert.ok((await setupNav.boundingBox()).width>originalWidth+20);
  await divider.press('Home');
  assert.equal((await setupNav.boundingBox()).width,120);
  await divider.press('ArrowRight');
  assert.equal((await setupNav.boundingBox()).width,136);
  assert.ok((await input('Response').locator('..').boundingBox()).x-(await divider.boundingBox()).x-dividerBox.width>=15);
  const all=setupNav.getByRole('button',{name:'All settings',exact:true});
  const graphs=setupNav.getByRole('button',{name:'Graphs',exact:true});
  assert.ok((await graphs.boundingBox()).x>(await all.boundingBox()).x);
  await graphs.press('Enter');
  const graphsHeading=setup.locator('summary').filter({hasText:/^Graphs$/});
  const graphField=input('Individual value plot').locator('..');
  assert.ok((await graphField.boundingBox()).x>=(await graphsHeading.boundingBox()).x+17);
  await all.press('Enter');
  await page.mouse.move(0,0);
  const lineColor=()=>divider.evaluate(node=>getComputedStyle(node,'::before').backgroundColor);
  const originalTheme=await page.evaluate(()=>document.documentElement.getAttribute('data-theme'));
  await page.evaluate(()=>document.documentElement.setAttribute('data-theme','light'));
  const lightColor=await lineColor();
  await page.evaluate(()=>document.documentElement.setAttribute('data-theme','dark'));
  assert.notEqual(await lineColor(),lightColor);
  await page.evaluate(theme=>theme===null?document.documentElement.removeAttribute('data-theme'):document.documentElement.setAttribute('data-theme',theme),originalTheme);
  await page.setViewportSize({width:340,height:880});
  await divider.waitFor({state:'hidden'});
  await page.setViewportSize({width:1440,height:1000});
  await divider.waitFor();
  assert.equal((await setupNav.boundingBox()).width,136);
  await divider.press('End');
  const initialMax=Number(await divider.getAttribute('aria-valuemax'));
  await setupDialog.getByRole('button',{name:/^Maximize/}).first().click();
  await page.waitForFunction(previous=>Number(document.querySelector('.pp-tool-window:has(#pp-one-way-anova) .pp-settings-divider')?.getAttribute('aria-valuemax'))>previous,initialMax);
  await setupDialog.getByRole('button',{name:/^Restore/}).first().click();
  await input('Response').selectOption({label:'Diameter (mm)'});
  await input('Factor').selectOption({label:'Shift'});
  // Without equal variances only Games-Howell applies, as in Minitab.
  await input('Assume equal variances').uncheck();
  assert.equal(await input('Comparison method').inputValue(),'games-howell');
  await input('Assume equal variances').check();
  assert.equal(await input('Comparison method').inputValue(),'tukey');
  await setup.getByRole('button',{name:'Create One-Way ANOVA',exact:true}).click();
  await setup.waitFor({state:'hidden'});
  const plots=result.locator('.pp-ttest-figure'),plot=plots.first(),verdict=result.locator('.pp-ttest-verdict');
  await plot.locator('.main-svg').first().waitFor();
  assert.match(await verdict.textContent(),/^There is evidence that mean Diameter \(mm\) differs between levels of Shift \(p = 0\.0\d\d\)\. Shift explains \d\d% of the variation\. Tukey: Night averages 1\.0\d higher than Day\.$/);
  const figure=()=>plot.evaluate(node=>({colors:node.data.filter(trace=>trace.fill==='toself').map(trace=>trace.line.color),width:node._fullLayout.width,axis:node.layout.yaxis.title.text}));
  assert.equal((await figure()).axis,'Diameter (mm)');
  assert.equal(await result.getByLabel('Selected group',{exact:true}).filter({visible:true}).count(),0);
  await result.getByRole('table',{name:'Analysis of Variance'}).getByRole('columnheader',{name:'P-Value'}).waitFor();
  await result.getByRole('table',{name:/^Grouping information, Tukey/}).getByRole('cell',{name:'Night',exact:true}).waitFor();
  for(const title of ['Zoom','Pan','Zoom in','Zoom out','Autoscale','Reset axes'])
   await plot.locator('.modebar-btn[data-title="'+title+'"]').waitFor({state:'visible'});
  // Graph Options
  await result.getByRole('button',{name:'Graph Options',exact:true}).click();
  const options=result.locator('#pp-result-inspector'),option=name=>options.getByLabel(name,{exact:true}).filter({visible:true});
  for(const name of ['One-Way ANOVA appearance','Points and boxes']){
   const summary=options.locator('summary').filter({hasText:new RegExp('^'+name+'$')});
   if(!await summary.evaluate(node=>node.parentElement.open))await summary.click();
  }
  await option('Day color').fill('#aa2244');
  await options.getByRole('button',{name:'Apply graph options',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.pp-ttest-figure').data.find(trace=>trace.fill==='toself').line.color==='#aa2244');
  await options.getByRole('button',{name:'Close Graph Options',exact:true}).click();
  // The charts widen when the options close. Wait until every one fills its space again.
  await page.waitForFunction(()=>{const nodes=[...document.querySelectorAll('.pp-ttest-figure')],room=nodes[0]?.closest('.pp-ttest').clientWidth;
   return document.querySelector('#pp-result-inspector').hidden&&nodes.length===2&&nodes.every(node=>node._fullLayout?.width===Math.min(1000,room));});
  const before=(await figure()).width;
  await result.getByRole('button',{name:'Resize Means',exact:true}).press('ArrowLeft');
  await page.waitForFunction(width=>document.querySelector('.pp-ttest-figure')._fullLayout.width!==width,before);
  // Each chart stands alone: its own size and its own image.
  assert.equal(await plots.count(),2);
  assert.equal(await plots.nth(1).evaluate(node=>node._fullLayout.width),before);
  const [image]=await Promise.all([page.waitForEvent('download'),plots.nth(1).locator('.modebar-btn[data-title="Download plot as a PNG"], .modebar-btn[data-title="Download plot as a png"]').click()]);
  assert.equal(image.suggestedFilename(),'differences-of-means.png');
  // A point leads back to its worksheet row.
  await plot.evaluate(node=>node.emit('plotly_click',{points:[{customdata:[3,0]}]}));
  await result.getByRole('button',{name:'Go to worksheet row 3',exact:true}).waitFor();
  await result.getByText('Export chart',{exact:true}).click();
  await result.getByLabel('Export format',{exact:true}).selectOption('csv');
  const [download]=await Promise.all([page.waitForEvent('download'),result.getByRole('button',{name:'Download',exact:true}).click()]);
  assert.equal(download.suggestedFilename(),'one-way-anova.csv');
  assert.match(await readFile(await download.path(),'utf8'),/"Day",4,10\.3/);
  await result.getByText('Export chart',{exact:true}).click();
  // Edit: Dunnett asks for a control level, then residual plots join the chart.
  await result.getByRole('button',{name:'Edit analysis',exact:true}).click();
  const editor=ui.getByRole('complementary',{name:'Edit One-Way ANOVA',exact:true});
  const editorDivider=editor.getByRole('separator',{name:'Settings sidebar width',exact:true});
  await editorDivider.press('End');
  assert.equal(await editorDivider.getAttribute('aria-valuenow'),await editorDivider.getAttribute('aria-valuemax'));
  assert.equal(await input('Factor').evaluate(node=>node.selectedOptions[0].textContent),'Shift');
  await input('Comparison method').selectOption('dunnett');
  await input('Control level').locator('option',{hasText:'Night'}).waitFor({state:'attached'});
  await input('Control level').selectOption('Night');
  await input('Residuals versus order').check();
  await editor.getByRole('button',{name:'Apply changes',exact:true}).click();
  await editor.waitFor({state:'hidden'});
  await verdict.filter({hasText:/Dunnett: Day \(1\.0\d lower\) differs from Night\./}).waitFor();
  await result.getByRole('cell',{name:'Night (control)',exact:true}).waitFor();
  await plots.nth(2).locator('.main-svg').first().waitFor();
  assert.deepEqual(await plots.evaluateAll(nodes=>nodes.map(node=>node.getAttribute('aria-label'))),['Means','Differences of means','Residuals versus order']);
  // The option puts them all in one figure.
  await result.getByLabel('Charts',{exact:true}).selectOption('combined');
  await page.waitForFunction(()=>{const nodes=document.querySelectorAll('.pp-ttest-figure');return nodes.length===1&&nodes[0].layout?.xaxis2&&nodes[0].layout.xaxis3;});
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
  await ui.locator('#wp-name').fill('ANOVA verification');await enable();
  await toolbar.getByRole('button',{name:'Save',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
  await toolbar.getByRole('button',{name:'New',exact:true}).click();await enable();
  await ui.getByText('Actions for ANOVA verification',{exact:true}).click();
  await ui.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-status').textContent.includes('Project restored.'));
  await close.press('Enter');
  await plot.locator('.main-svg').first().waitFor();
  assert.equal((await figure()).colors[0],'#aa2244');
  await verdict.filter({hasText:/differs from Night/}).waitFor();
  assert.equal(await plots.count(),1);
  await result.getByLabel('Charts',{exact:true}).selectOption('separate');
  await page.waitForFunction(width=>{const nodes=document.querySelectorAll('.pp-ttest-figure');return nodes.length===3&&nodes[0]._fullLayout?.width===width-10;},before);
 }finally{await page.close();}
}
