import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

export async function checkTornado(browser,origin){
 const page=await browser.newPage({viewport:{width:1440,height:1000}});
 page.setDefaultTimeout(20000);
 try{
  const source=await readFile(new URL('../../pyplot/core/workspace-navigation.mjs',import.meta.url),'utf8');
  // Shift, Diameter, Passed, Factor, Low, High
  const rows=[['Day',1,true,'Material',-30,50],['Night',2,true,'Transport',-20,25],['Day',3,false,'Labor',-15,20],['Night',4,true,'Rates',-10,10],['Day',5,true,'Other',-5,5]];
  const modified=source.replace("{name:'Passed',type:'boolean'}","{name:'Passed',type:'boolean'},{name:'Factor',type:'text'},{name:'Low',type:'number'},{name:'High',type:'number'}")
   .replace("[['Day',10.06,true],['Night',9.95,true],['Day',10.12,false],['Night',null,null]]",JSON.stringify(rows));
  assert.notEqual(modified,source);
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.fallback():route.abort());
  await page.route('**/pyplot/core/workspace-navigation.mjs',route=>route.fulfill({contentType:'text/javascript',body:modified}));
  await page.addInitScript(()=>{
   const user={id:'synthetic-tornado-admin'};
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
  await menu('Graph').click();
  await menu('Comparison Analysis').click();
  const command=ui.locator('.pp-shell-menubar').getByRole('button',{name:'Tornado Chart',exact:true});
  assert.equal(await command.locator('svg').getAttribute('data-icon'),'tornado');
  await command.click();
  const setup=ui.locator('#pp-tornado'),input=name=>setup.getByLabel(name,{exact:true});
  await input('Category column').selectOption({label:'Factor'});
  await input('Left value column').selectOption({label:'Low'});
  await input('Right value column').selectOption({label:'High'});
  await setup.getByRole('button',{name:'Create Tornado Chart',exact:true}).click();
  await setup.waitFor({state:'hidden'});
  const plot=result.locator('.pp-tornado-figure');
  await plot.locator('.main-svg').first().waitFor();
  const figure=()=>plot.evaluate(node=>({traces:node.data.map(({name,x,base,text,marker})=>({name,x:[...x],base:base&&[...base],text:[...text],color:marker.color})),
   rows:node.layout.yaxis.ticktext,width:node._fullLayout.width,title:node.layout.title.text}));
  const drawn=await figure();
  assert.deepEqual(drawn.rows,['Material','Transport','Labor','Rates','Other']);
  assert.deepEqual(drawn.traces.map(({name,x})=>[name,x]),[['Low',[-30,-20,-15,-10,-5]],['High',[50,25,20,10,5]]]);
  for(const title of ['Zoom','Pan','Zoom in','Zoom out','Autoscale','Reset axes'])
   await plot.locator('.modebar-btn[data-title="'+title+'"]').waitFor({state:'visible'});
  // Graph Options
  await result.getByRole('button',{name:'Graph Options',exact:true}).click();
  const options=result.locator('#pp-result-inspector'),option=name=>options.getByLabel(name,{exact:true}).filter({visible:true});
  const open=async name=>{const summary=options.locator('summary').filter({hasText:new RegExp('^'+name+'$')});if(!await summary.evaluate(node=>node.parentElement.open))await summary.click();};
  for(const name of ['Tornado layout and appearance','Bars and colors','Value labels'])await open(name);
  await option('Left bar color').fill('#aa2244');
  await option('Text before each value').fill('$');
  await options.getByRole('button',{name:'Apply graph options',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.pp-tornado-figure').data[0].marker.color==='#aa2244');
  assert.match((await figure()).traces[0].text[0],/-\$30/);
  await options.getByRole('button',{name:'Close Graph Options',exact:true}).click();
  // The corner handle changes the chart, and reset returns it to automatic.
  const before=(await figure()).width;
  await result.getByRole('button',{name:'Resize chart',exact:true}).press('ArrowLeft');
  await page.waitForFunction(width=>document.querySelector('.pp-tornado-figure')._fullLayout.width!==width,before);
  // Source rows and the data table
  await result.getByText('View contributing rows',{exact:true}).click();
  await result.getByLabel('Bar',{exact:true}).selectOption({label:'Labor / High'});
  await result.getByRole('button',{name:'Show source rows',exact:true}).click();
  await result.getByRole('table',{name:'Labor / High'}).getByRole('cell',{name:'20',exact:true}).waitFor();
  await result.getByText('Export chart',{exact:true}).click();
  await result.getByLabel('Export format',{exact:true}).selectOption('csv');
  const [download]=await Promise.all([page.waitForEvent('download'),result.getByRole('button',{name:'Download',exact:true}).click()]);
  assert.equal(download.suggestedFilename(),'tornado-chart.csv');
  assert.match(await readFile(await download.path(),'utf8'),/"Material",-30,1,50,1,80,1\r\n/);
  await result.getByText('Export chart',{exact:true}).click();
  // Edit: correlation of the inputs with an outcome
  await result.getByRole('button',{name:'Edit analysis',exact:true}).click();
  const editor=ui.getByRole('complementary',{name:'Edit Tornado Chart',exact:true});
  const tornadoSections=editor.getByRole('navigation',{name:'Analysis settings'});
  await tornadoSections.getByRole('button',{name:'Data',exact:true}).press('Enter');
  await input('Chart data').selectOption('correlation');
  await input('Outcome column').selectOption({label:'High'});
  await input('Input columns').selectOption([{label:'Low'},{label:'Diameter (mm)'}]);
  await tornadoSections.getByRole('button',{name:'Calculation',exact:true}).press('Enter');
  assert.equal(await input('Outcome column').isVisible(),false);
  assert.equal(await input('Bar order').isVisible(),false);
  assert.equal(await input('Correlation method').isVisible(),true);
  await editor.getByRole('button',{name:'Apply changes',exact:true}).click();
  await editor.waitFor({state:'hidden'});
  await page.waitForFunction(()=>document.querySelector('.pp-tornado-figure')?.layout?.yaxis.ticktext.length===2);
  assert.deepEqual((await figure()).traces.map(({x})=>x),[[-1,-1]]);
  // Save and reopen
  const enable=async()=>{await ui.locator('#wp-consent-check').check();await ui.locator('#wp-enable').click();};
  await toolbar.getByRole('button',{name:'Open',exact:true}).click();
  await ui.locator('#wp-name').fill('Tornado verification');await enable();
  await toolbar.getByRole('button',{name:'Save',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
  await toolbar.getByRole('button',{name:'New',exact:true}).click();await enable();
  await ui.getByText('Actions for Tornado verification',{exact:true}).click();
  await ui.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-status').textContent.includes('Project restored.'));
  await close.press('Enter');
  await plot.locator('.main-svg').first().waitFor();
  const restored=await figure();
  assert.equal(restored.traces[0].color,'#aa2244');
  assert.deepEqual(restored.traces.map(({x})=>x),[[-1,-1]]);
 }finally{await page.close();}
}
