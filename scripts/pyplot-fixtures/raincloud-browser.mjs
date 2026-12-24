import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';

export async function checkRaincloud(browser,origin){
 const page=await browser.newPage({viewport:{width:1440,height:960}});
 page.setDefaultTimeout(15000);
 try{
  await page.route('**/pyplot/core/workspace-navigation.mjs',async route=>{
   const response=await route.fetch();
   const rows=Array.from({length:52},(_,i)=>{
    const shift=i%2?'Night':'Day',condition=i%4<2?'Pre':'Post',subject='Subject '+Math.floor(i/4);
    const value=(i%12<4?1.5:3)+(condition==='Post'?.4:0)+Math.sin(i)*.25;
    const category=['Group A','Group B','Group C','Group D'][i%4];
    return [shift,value,true,condition,subject,value+(i%2?-.3:.5),category];
   });
   const body=(await response.text()).replace("{name:'Passed',type:'boolean'}",
    "{name:'Passed',type:'boolean'},{name:'Condition',type:'text'},{name:'Subject',type:'text'},{name:'Follow-up (mm)',type:'number'},{name:'Category',type:'text'}")
    .replace("[['Day',10.06,true],['Night',9.95,true],['Day',10.12,false],['Night',null,null]]",JSON.stringify(rows));
   await route.fulfill({response,body});
  });
  await page.addInitScript(()=>{
   const user={id:'synthetic-raincloud-admin'};
   window.UpskillAuth={getUser:()=>user,isConfigured:()=>true,onChange:fn=>fn(user),
    getClient:()=>({rpc:async()=>({data:'administrator'})})};
  });
  await page.goto(origin+'/pyplot/');
  const capture=name=>process.env.PYPLOT_RAINCLOUD_SCREENSHOTS
   ?page.locator('#pp-result-document .pp-result-plot').screenshot({path:join(process.env.PYPLOT_RAINCLOUD_SCREENSHOTS,name)})
   :undefined;
  const ui=page.locator('#pyplot-member'),result=ui.locator('#pp-result-document');
  const menu=name=>ui.locator('.pp-shell-menubar summary').filter({hasText:new RegExp('^'+name+'$')});
  const close=ui.getByRole('button',{name:'Close all windows',exact:true});
  await menu('Data').press('Enter');
  await ui.getByRole('link',{name:'Datasets',exact:true}).press('Enter');
  await page.locator('#dm-sample').click();
  await ui.getByText('Worksheets (1)',{exact:true}).waitFor();
  await close.press('Enter');
  await menu('Graph').press('Enter');
  await menu('PlotFusion').press('Enter');
  await ui.getByRole('button',{name:'Raincloud Plot',exact:true}).press('Enter');
  const setup=ui.locator('#pp-raincloud');
  await setup.getByLabel('Data layout',{exact:true}).selectOption('category');
  await setup.getByLabel('Measurement 1',{exact:true}).selectOption({label:'Diameter (mm)'});
  await setup.getByLabel('Category column',{exact:true}).selectOption({label:'Category'});
  const preset=setup.getByLabel('Raincloud preset',{exact:true});
  await setup.getByRole('button',{name:'Create Raincloud Plot',exact:true}).click();
  await setup.getByText('Raincloud Plot opened in Results.',{exact:true}).waitFor({state:'attached'});
  await setup.waitFor({state:'hidden'});
  if(process.env.PYPLOT_RAINCLOUD_SCREENSHOTS){
   const layout=ui.locator('.pp-shell-titlebar summary').filter({hasText:/^Layout$/});
   await layout.press('Enter');
   await layout.locator('..').getByRole('button',{name:'Chart only',exact:true}).press('Enter');
  }
  await page.waitForFunction(()=>document.querySelector('#pp-result-document .pp-result-plot')?._fullLayout?.xaxis.ticktext?.includes('Group D'));
  await capture('vertical.png');
  const editAnalysis=result.getByRole('button',{name:'Edit analysis',exact:true});
  const editor=result.getByRole('complementary',{name:'Edit Raincloud Plot',exact:true});
  const applyChanges=editor.getByRole('button',{name:'Apply changes',exact:true});
  const search=editor.getByRole('searchbox',{name:'Find a setting',exact:true});
  const bandwidth=setup.getByLabel('Automatic bandwidth multiplier',{exact:true});
  const resultTab=await result.getAttribute('aria-labelledby');
  async function edit(next){
   await editAnalysis.click();
   await applyChanges.waitFor();
   await preset.selectOption(next);
  }
  async function apply(){
   await applyChanges.click();
   await editor.waitFor({state:'hidden'});
   assert.equal(await result.getAttribute('aria-labelledby'),resultTab);
  }
  await editAnalysis.click();
  await applyChanges.waitFor();
  const [plotBounds,editorBounds]=await Promise.all([result.locator('.pp-result-plot').boundingBox(),editor.boundingBox()]);
  assert.ok(plotBounds.x+plotBounds.width<=editorBounds.x+1&&plotBounds.y<editorBounds.y+editorBounds.height);
  assert.equal(await ui.getByRole('dialog',{name:'Create Graph',exact:true}).isVisible(),false);
  await preset.selectOption('horizontal');
  await editor.getByRole('button',{name:'Discard changes',exact:true}).press('Escape');
  await editor.waitFor({state:'hidden'});
  assert.equal(await editAnalysis.evaluate(button=>button===document.activeElement),true);
  await editAnalysis.click();
  await applyChanges.waitFor();
  assert.equal(await preset.inputValue(),'vertical');
  await editor.getByRole('button',{name:'Discard changes',exact:true}).click();
  await edit('horizontal');
  await apply();
  await page.waitForFunction(()=>document.querySelector('#pp-result-document .pp-result-plot')?._fullLayout?.yaxis.ticktext?.includes('Group D'));
  assert.ok(await page.evaluate(()=>{
   const traces=document.querySelector('#pp-result-document .pp-result-plot').data;
   const cloud=traces.find(trace=>trace.hoveron==='fills');
   return cloud.y.some(y=>y<cloud.y[0]);
  }));
  await capture('horizontal.png');
  await edit('means');
  await setup.getByLabel('Category column',{exact:true}).selectOption({label:'Condition'});
  await setup.getByLabel('Subgroup column',{exact:true}).selectOption({label:'Shift'});
  await apply();
  await page.waitForFunction(()=>document.querySelector('#pp-result-document .pp-result-plot')?.data?.some(trace=>trace.name==='Mean'&&trace.mode==='lines+markers'));
  await capture('group-means.png');
  await edit('paired');
  assert.equal(await applyChanges.isDisabled(),true);
  await setup.getByLabel('Subject ID column',{exact:true}).selectOption({label:'Subject'});
  await apply();
  await page.waitForFunction(()=>document.querySelector('#pp-result-document .pp-result-plot')?.data?.filter(trace=>trace.name==='Subject').length===2);
  await capture('individual-pairs.png');
  await result.getByRole('button',{name:'Show data summary',exact:true}).click();
  await result.getByRole('table',{name:'Raincloud Plot statistics',exact:true}).waitFor();
  await result.getByRole('table',{name:'Paired changes between consecutive conditions',exact:true}).waitFor();
  await result.getByText(/26 of 26 eligible connector paths/).waitFor();
  await result.getByText('Find a subject',{exact:true}).click();
  await result.getByRole('searchbox',{name:'Subject ID',exact:true}).fill('Subject 12');
  await result.getByRole('button',{name:'Find subjects',exact:true}).press('Enter');
  await result.getByRole('button',{name:'Subject 12 · Day',exact:true}).press('Enter');
  await result.getByRole('table',{name:'Measurements for Subject 12',exact:true}).waitFor();
  await result.getByRole('button',{name:'Graph Options',exact:true}).click();
  const inspector=result.getByRole('complementary',{name:'Graph Options'});
  await inspector.getByRole('searchbox',{name:'Find a setting'}).fill('cloud fill opacity');
  await inspector.getByLabel('Raincloud Cloud fill opacity',{exact:true}).fill('.23');
  await inspector.getByRole('searchbox',{name:'Find a setting'}).clear();
  await inspector.getByText('Reference lines and target bands',{exact:true}).click();
  await inspector.getByRole('button',{name:'Add reference line',exact:true}).click();
  await inspector.getByLabel('Position',{exact:true}).fill('-1');
  await inspector.getByRole('button',{name:'Add target band',exact:true}).click();
  await inspector.getByLabel('From',{exact:true}).fill('2');
  await inspector.getByLabel('To',{exact:true}).fill('3');
  await inspector.getByRole('button',{name:'Apply graph options',exact:true}).click();
  await inspector.getByText('Graph options applied.',{exact:true}).waitFor();
  await page.waitForFunction(()=>document.querySelector('#pp-result-document .pp-result-plot')?.data?.some(trace=>trace.fillcolor?.endsWith(',0.23)')));
  await page.waitForFunction(()=>{
   const shapes=document.querySelector('#pp-result-document .pp-result-plot')?._fullLayout?.shapes;
   return shapes?.some(shape=>shape.type==='line'&&shape.yref==='y'&&shape.y0===-1)&&
    shapes.some(shape=>shape.type==='rect'&&shape.yref==='y'&&shape.y0===2&&shape.y1===3);
  });
  await inspector.getByRole('searchbox',{name:'Find a setting'}).fill('group view');
  await inspector.getByLabel('Raincloud Group view',{exact:true}).selectOption('grid');
  await inspector.getByRole('button',{name:'Apply graph options',exact:true}).click();
  const panels=result.getByRole('group',{name:'Raincloud panels',exact:true});
  const night=panels.getByRole('button',{name:'Night',exact:true});
  await night.press('Enter');
  assert.equal(await night.getAttribute('aria-pressed'),'true');
  await result.getByRole('button',{name:'Open selected panel',exact:true}).press('Enter');
  await result.getByRole('button',{name:'Edit selected panel',exact:true}).press('Enter');
  assert.equal(await inspector.getByLabel('Raincloud group',{exact:true}).locator('option:checked').textContent(),'Night');
  await inspector.getByLabel('Raincloud Minimum for selected group',{exact:true}).fill('-2');
  await inspector.getByLabel('Raincloud Maximum for selected group',{exact:true}).fill('5');
  await inspector.getByRole('button',{name:'Apply graph options',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#pp-result-document .pp-result-plot')?._fullLayout?.yaxis.range.join(',')==='-2,5');
  await result.getByRole('button',{name:'Back to panel grid',exact:true}).press('Enter');
  await night.waitFor();
  assert.equal(await night.getAttribute('aria-pressed'),'true');
  if(await inspector.isVisible())await inspector.getByRole('button',{name:'Close Graph Options',exact:true}).click();
  await editAnalysis.click();
  await applyChanges.waitFor();
  await search.fill('Automatic bandwidth multiplier');
  await bandwidth.fill('1.45');
  await apply();
  assert.equal(await night.getAttribute('aria-pressed'),'true');
  await page.waitForFunction(()=>document.querySelector('#pp-result-document .pp-result-plot')?.data?.some(trace=>trace.fillcolor?.endsWith(',0.23)')));
  await result.getByRole('button',{name:'Open selected panel',exact:true}).press('Enter');
  await page.waitForFunction(()=>document.querySelector('#pp-result-document .pp-result-plot')?._fullLayout?.yaxis.range.join(',')==='-2,5');
  await result.getByRole('button',{name:'Back to panel grid',exact:true}).press('Enter');
  await result.getByRole('table',{name:'Paired changes between consecutive conditions',exact:true}).waitFor();
  const exportMenu=result.getByText('Export chart',{exact:true});
  await exportMenu.click();
  const format=result.getByLabel('Export format',{exact:true});
  await format.selectOption('csv');
  const [csv]=await Promise.all([page.waitForEvent('download'),result.getByRole('button',{name:'Download',exact:true}).click()]);
  assert.match(await readFile(await csv.path(),'utf8'),/bandwidth,displayed_points/);
  await format.selectOption('raincloud-full-csv');
  const [fullCsv]=await Promise.all([page.waitForEvent('download'),result.getByRole('button',{name:'Download',exact:true}).click()]);
  assert.equal((await readFile(await fullCsv.path(),'utf8')).trim().split('\r\n').length,53);
  await format.selectOption('displayed-csv');
  const [displayed]=await Promise.all([page.waitForEvent('download'),result.getByRole('button',{name:'Download',exact:true}).click()]);
  assert.match(await readFile(await displayed.path(),'utf8'),/"Connector endpoint"/);
  await format.selectOption('png');
  const [png]=await Promise.all([page.waitForEvent('download'),result.getByRole('button',{name:'Download',exact:true}).click()]);
  assert.equal((await readFile(await png.path())).subarray(1,4).toString(),'PNG');
  const toolbar=ui.locator('.pp-shell-toolbar');
  const workspace='Raincloud repeated measurements';
  const enable=async()=>{
   await ui.locator('#wp-consent-check').check();
   await ui.locator('#wp-enable').click();
  };
  await toolbar.getByRole('button',{name:'Open',exact:true}).click();
  await ui.locator('#wp-name').fill(workspace);
  await enable();
  await toolbar.getByRole('button',{name:'Save',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
  await toolbar.getByRole('button',{name:'New',exact:true}).click();
  await enable();
  await ui.getByText('Actions for '+workspace,{exact:true}).click();
  await ui.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-status').textContent.includes('Workspace restored.'));
  await close.press('Enter');
  await page.waitForFunction(()=>document.querySelector('#pp-result-document .pp-result-plot')?.data?.filter(trace=>trace.name==='Subject').length===2);
  await editAnalysis.click();
  await applyChanges.waitFor();
  await setup.getByLabel('Subject ID column',{exact:true}).locator('option:checked').filter({hasText:/^Subject$/}).waitFor({state:'attached'});
  assert.equal(await preset.inputValue(),'paired');
  assert.equal(await setup.getByLabel('Subject ID column',{exact:true}).locator('option:checked').textContent(),'Subject');
  await search.fill('Automatic bandwidth multiplier');
  assert.equal(await bandwidth.inputValue(),'1.45');
  await editor.getByRole('button',{name:'Discard changes',exact:true}).click();
 }finally{await page.close();}
}
