import assert from 'node:assert/strict';
import {checkThemePresets} from './theme-presets-browser.mjs';

export async function checkBoxViolin(browser,origin){
 const page=await browser.newPage({viewport:{width:1440,height:920}});
 page.setDefaultTimeout(15000);
 try{
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  await page.addInitScript(()=>{
   const user={id:'synthetic-boxviolin-admin'};
   window.UpskillAuth={getUser:()=>user,isConfigured:()=>true,onChange:listener=>listener(user),
    getClient:()=>({rpc:async()=>({data:'administrator'})})};
  });
  await page.goto(origin+'/pyplot/');
  const ui=page.locator('#pyplot-member'),toolbar=ui.locator('.pp-shell-toolbar');
  const menu=name=>ui.locator('.pp-shell-menubar summary').filter({hasText:new RegExp('^'+name+'$')});
  const close=ui.getByRole('button',{name:'Close all windows',exact:true});
  await menu('Data').click();
  await ui.getByRole('link',{name:'Datasets',exact:true}).click();
  await page.locator('#dm-sample').click();
  await ui.getByText('Worksheets (1)',{exact:true}).waitFor();
  await close.press('Enter');
  await menu('Graph').press('Enter');
  await menu('PlotFusion').press('Enter');
  await ui.getByRole('button',{name:'BoxViolin',exact:true}).press('Enter');
  const setup=ui.locator('#pp-boxviolin');
  await setup.getByLabel('Data layout',{exact:true}).selectOption('category');
  await setup.getByLabel('Measurement 1',{exact:true}).selectOption({label:'Diameter (mm)'});
  await setup.getByLabel('Category column',{exact:true}).selectOption({label:'Shift'});
  await setup.getByLabel('Box observation points',{exact:true}).selectOption('inside');
  await setup.getByLabel('Violin observation points',{exact:true}).selectOption('hidden');
  await setup.getByLabel('Smoothing multiplier',{exact:true}).fill('1.8');
  await setup.getByLabel('Violin summary marks',{exact:true}).selectOption('median');
  await setup.getByLabel('Violin width scaling',{exact:true}).selectOption('area');
  await setup.getByRole('button',{name:'Create BoxViolin',exact:true}).click();
  await setup.getByText('BoxViolin opened in Results.',{exact:true}).waitFor({state:'attached'});
  await setup.waitFor({state:'hidden'});
  const panel=ui.locator('#pp-result-document');
  await panel.getByRole('button',{name:'Graph Options',exact:true}).click();
  const inspector=ui.getByRole('complementary',{name:'Graph Options'});
  await checkThemePresets(inspector);
  const box=inspector.getByRole('group',{name:'Box panel',exact:true});
  const violin=inspector.getByRole('group',{name:'Violin panel',exact:true});
  await box.getByLabel('Box panel title',{exact:true}).fill('Summary');
  await violin.getByLabel('Violin panel title',{exact:true}).fill('Density');
  await box.getByText('Box and whisker style',{exact:true}).click();
  await violin.getByText('Violin style',{exact:true}).click();
  await box.getByLabel('Box fill color',{exact:true}).fill('#112233');
  await inspector.getByText('Axes and reference line',{exact:true}).click();
  await inspector.getByLabel('Reference measurement',{exact:true}).fill('-5');
  await inspector.getByLabel('Measurement minimum',{exact:true}).fill('-10');
  await inspector.getByLabel('Measurement maximum',{exact:true}).fill('20');
  await inspector.getByText('Group colors for both panels',{exact:true}).click();
  await inspector.getByLabel('Day color',{exact:true}).fill('#996633');
  await violin.getByLabel('Violin fill color',{exact:true}).fill('#445566');
  await box.getByRole('button',{name:'Reset box styling',exact:true}).click();
  assert.equal(await box.getByLabel('Box fill color',{exact:true}).inputValue(),'');
  assert.equal(await violin.getByLabel('Violin fill color',{exact:true}).inputValue(),'#445566');
  await box.getByLabel('Box fill color',{exact:true}).fill('#112233');
  await inspector.getByRole('button',{name:'Apply graph options',exact:true}).click();
  const check=stacked=>page.waitForFunction(expected=>{
   const plot=document.querySelector('#pp-result-document .pp-boxviolin-plot');
   const layout=plot?._fullLayout, data=plot?.data??[];
   if(!layout?.yaxis2||layout.yaxis2.matches!=='y'||layout.yaxis.range.join()!==layout.yaxis2.range.join())return false;
   const correctlyPositioned=expected?layout.yaxis.domain[0]>layout.yaxis2.domain[1]:
    layout.xaxis.domain[1]<layout.xaxis2.domain[0];
   return correctlyPositioned&&layout.yaxis.range.join() === '-10,20'&&
    layout.shapes.filter(shape=>shape.y0===-5).length===2&&
    data.some(trace=>trace.xaxis==='x2'&&trace.hovertemplate?.startsWith('Median:'))&&layout.annotations.some(note=>note.text==='Summary')&&
    layout.annotations.some(note=>note.text==='Density')&&
    data.some(trace=>!trace.xaxis&&trace.fillcolor==='rgba(17,34,51,0.44)')&&
    data.some(trace=>trace.xaxis==='x2'&&trace.fillcolor==='rgba(68,85,102,0.38)')&&
    data.some(trace=>!trace.xaxis&&trace.hovertext)&&
    !data.some(trace=>trace.xaxis==='x2'&&(trace.hovertext||trace.hovertemplate?.startsWith('Quartile:')));
  },stacked);
  if(await inspector.isVisible())await panel.getByRole('button',{name:'Graph Options',exact:true}).click();
  await check(false);
  await panel.getByRole('button',{name:'Show data summary',exact:true}).click();
  await panel.getByRole('table',{name:'BoxViolin statistics',exact:true}).waitFor();
  await panel.getByRole('button',{name:'Hide data summary',exact:true}).click();
  await page.setViewportSize({width:550,height:900});
  await check(true);
  await page.setViewportSize({width:1440,height:920});
  await check(false);

  const workspace='BoxViolin comparison';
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
  await check(false);
  await panel.getByRole('button',{name:'Edit analysis',exact:true}).click();
  await panel.getByRole('complementary',{name:'Edit BoxViolin',exact:true}).getByRole('button',{name:'Apply changes',exact:true}).waitFor();
  assert.equal(await setup.getByLabel('Smoothing multiplier',{exact:true}).inputValue(),'1.8');
  assert.equal(await setup.getByLabel('Violin observation points',{exact:true}).inputValue(),'hidden');
  assert.equal(await setup.getByLabel('Violin summary marks',{exact:true}).inputValue(),'median');
  assert.equal(await setup.getByLabel('Violin width scaling',{exact:true}).inputValue(),'area');
 }finally{await page.close();}
}
