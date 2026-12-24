import assert from 'node:assert/strict';

export async function checkBoxHistogram(browser,origin){
 const page=await browser.newPage({viewport:{width:1440,height:920}});
 page.setDefaultTimeout(18000);
 try{
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.fallback():route.abort());
  await page.route('**/pyplot/core/workspace-navigation.mjs',async route=>{
   const response=await route.fetch();
   const rows=[-3,-2,-1.5,-1,-.7,-.4,-.1,.2,.4,.7,1.1,1.5,2,3].flatMap(value=>[['Day',value,true],['Night',value+.7,true]]);
   const source=await response.text();
   const body=source.replace("[['Day',10.06,true],['Night',9.95,true],['Day',10.12,false],['Night',null,null]]",JSON.stringify(rows));
   assert.notEqual(body,source);
   await route.fulfill({response,body});
  });
  await page.addInitScript(()=>{
   const user={id:'synthetic-box-histogram-admin'};
   window.UpskillAuth={getUser:()=>user,isConfigured:()=>true,onChange:listener=>listener(user),
    getClient:()=>({rpc:async()=>({data:'administrator'})})};
  });
  await page.goto(origin+'/pyplot/');
  const ui=page.locator('#pyplot-member'),toolbar=ui.locator('.pp-shell-toolbar'),panel=ui.locator('#pp-result-document');
  const menu=name=>ui.locator('.pp-shell-menubar summary').filter({hasText:new RegExp('^'+name+'$')});
  const button=(scope,name)=>scope.getByRole('button',{name,exact:true});
  const close=async()=>{const trigger=button(ui,'Close all windows');if(await trigger.isVisible())await trigger.press('Enter');};
  await menu('Data').click();
  await ui.getByRole('link',{name:'Datasets',exact:true}).click();
  await page.locator('#dm-sample').click();
  await ui.getByText('Worksheets (1)',{exact:true}).waitFor();
  await close();
  await menu('Graph').press('Enter');
  await menu('PlotFusion').press('Enter');
  await button(ui,'Box Plot + Histogram').press('Enter');
  const setup=ui.locator('#pp-box-histogram');
  await setup.getByLabel('Data layout',{exact:true}).selectOption('category');
  await setup.getByLabel('Measurement 1',{exact:true}).selectOption({label:'Diameter (mm)'});
  await setup.getByLabel('Category column',{exact:true}).selectOption({label:'Shift'});
  await setup.getByLabel('Histogram bins',{exact:true}).fill('10');
  await setup.getByLabel('Distribution fit',{exact:true}).selectOption('normal');
  await setup.getByLabel('Histogram scale',{exact:true}).selectOption('percent');
  await button(setup,'Create Box Plot + Histogram').click();
  await setup.getByText('Box Plot + Histogram opened in Results.',{exact:true}).waitFor({state:'attached'});
  await setup.waitFor({state:'hidden'});
  const sheet=button(ui,'Worksheet');
  if(await ui.locator('#'+await sheet.getAttribute('aria-controls')).isVisible())await sheet.click();
  const plot=panel.locator('.js-plotly-plot');
  const verify=async(count)=>page.waitForFunction(count=>{
   const plots=[...document.querySelectorAll('#pp-result-document .js-plotly-plot')];
   return plots.length===count&&plots.every(plot=>plot._fullLayout?.xaxis2?.matches==='x'&&
    plot._fullLayout.yaxis.domain[0]>plot._fullLayout.yaxis2.domain[1]&&
    plot.data.some(trace=>trace.fill==='toself')&&plot.data.some(trace=>trace.type==='bar'&&trace.xaxis==='x2')&&
    plot.data.some(trace=>trace.type==='scatter'&&trace.xaxis==='x2'));
  },count);
  await verify(1);
  await plot.locator(".legend").filter({hasText:/^Shift/}).waitFor();
  assert.equal(await plot.evaluate(node=>node.data.filter(trace=>trace.type==='bar').length),2);
  if(process.env.PP_SHELL_SCREENSHOTS){
    const viewport=page.viewportSize();
    await page.setViewportSize({...viewport,height:Math.max(viewport.height,1250)});
    await page.screenshot({path:process.env.PP_SHELL_SCREENSHOTS+'/box-histogram.png'});
    await page.setViewportSize(viewport);
  }
  await button(panel,'Show data summary').click();
  await panel.getByRole('table',{name:'Histogram fit rankings',exact:true}).waitFor();
  await panel.getByRole('table',{name:'Histogram bins',exact:true}).waitFor();
  await button(panel,'Hide data summary').click();
  await panel.getByText('Export chart',{exact:true}).click();
  await panel.getByLabel('Export format',{exact:true}).selectOption('box-histogram-bins');
  const [download]=await Promise.all([page.waitForEvent('download'),button(panel,'Download').click()]);
  assert.equal(download.suggestedFilename(),'box-histogram-bins.csv');
  await panel.getByText('Export chart',{exact:true}).click();
  await button(panel,'Graph Options').click();
  const inspector=ui.getByRole('complementary',{name:'Graph Options',exact:true});
  await inspector.getByText('Reference lines and zones',{exact:true}).click();
  await button(inspector,'Add zone').click();
  const zone=inspector.getByRole('group',{name:'Zone 1',exact:true});
  await zone.getByLabel('From',{exact:true}).fill('-1');
  await zone.getByLabel('To',{exact:true}).fill('1');
  await zone.getByLabel('Label',{exact:true}).fill('Target range');
  await zone.getByLabel('Color',{exact:true}).fill('#43794c');
  await zone.getByLabel('Fill opacity',{exact:true}).fill('.3');
  const apply=()=>button(inspector,'Apply graph options').click();
  const checkZone=(vertical=false)=>page.waitForFunction(vertical=>{
    const plot=document.querySelector('#pp-result-document .js-plotly-plot');
    const bands=plot?.layout?.shapes?.filter(shape=>shape.type==='rect'&&shape.fillcolor==='#43794c');
    if(bands?.length!==2)return false;
    const axis=vertical?'y':'x';
    return bands.every(band=>band[axis+'0']===-1&&band[axis+'1']===1&&band.opacity===.3)&&
      [axis,axis+'2'].every(id=>bands.some(band=>band[axis+'ref']===id));
  },vertical);
  await apply();
  await checkZone();
  const display=inspector.getByLabel('Histogram display',{exact:true});
  await display.selectOption('bars');
  await apply();
  await page.waitForFunction(()=>{
    const traces=document.querySelector('#pp-result-document .js-plotly-plot')?.data;
    return traces?.some(trace=>trace.type==='bar')&&!traces.some(trace=>trace.type==='scatter'&&trace.xaxis==='x2');
  });
  await display.selectOption('both');
  await apply();
  await verify(1);

  const bounds=inspector.locator('.pp-chart-axis-options');
  await bounds.evaluate(node=>{node.closest('details').open=true;node.parentElement.closest('details').open=true;});
  await inspector.getByLabel('Preview formatting',{exact:true}).check();
  const measurementMin=bounds.getByLabel('Measurement axis minimum',{exact:true});
  await measurementMin.fill('-1.5');
  await inspector.getByLabel('Preview formatting',{exact:true}).uncheck();
  await inspector.getByLabel('Preview formatting',{exact:true}).check();
  assert.equal(await measurementMin.inputValue(),'-1.5');
  await bounds.getByLabel('Measurement axis maximum',{exact:true}).fill('2');
  await bounds.getByLabel('Histogram scale minimum',{exact:true}).fill('0');
  await bounds.getByLabel('Histogram scale maximum',{exact:true}).fill('35');
  await button(bounds,'Apply axis bounds').press('Enter');
  await inspector.getByLabel('Preview formatting',{exact:true}).uncheck();
  const checkBounds=(count,vertical=false)=>page.waitForFunction(({count,vertical})=>{
    const plots=[...document.querySelectorAll('#pp-result-document .js-plotly-plot')];
    return plots.length===count&&plots.every(plot=>{
      const measure=vertical?'yaxis':'xaxis',scale=vertical?'xaxis2':'yaxis2';
      const rendered=plot._fullLayout;
      return rendered?.[measure]?.range?.join() === '-1.5,2'&&rendered[measure+'2']?.range?.join() === '-1.5,2'&&
       rendered[scale]?.range?.join() === '0,35';
    });
  },{count,vertical});
  await checkBounds(1);
  await measurementMin.fill('-5');
  await bounds.getByLabel('Measurement axis maximum',{exact:true}).fill('6');
  await bounds.getByLabel('Histogram scale maximum',{exact:true}).fill('10');
  await button(bounds,'Apply axis bounds').press('Enter');
  await page.waitForFunction(()=>{
    const chart=document.querySelector('#pp-result-document .js-plotly-plot');
    const fits=chart?.data?.filter(trace=>trace.type==='scatter'&&trace.yaxis==='y2');
    return fits?.length===2&&chart._fullLayout.xaxis.range.join()==='-5,6'&&chart._fullLayout.xaxis2.range.join()==='-5,6'&&
      chart._fullLayout.yaxis2.range[1]>Math.max(...fits.flatMap(trace=>trace.y))&&
      fits.every(trace=>Math.abs(trace.x[0]+5)<1e-10&&Math.abs(trace.x.at(-1)-6)<1e-10);
  });
  await display.selectOption('bars');await apply();
  await page.waitForFunction(()=>document.querySelector('#pp-result-document .js-plotly-plot')?._fullLayout?.yaxis2.range.join()==='0,10');
  await display.selectOption('both');await apply();
  await measurementMin.fill('-1.5');
  await bounds.getByLabel('Measurement axis maximum',{exact:true}).fill('2');
  await bounds.getByLabel('Histogram scale maximum',{exact:true}).fill('35');
  await button(bounds,'Apply axis bounds').press('Enter');
  await checkBounds(1);
  const layout=panel.getByLabel('Group layout',{exact:true});
  await layout.selectOption('grid');await verify(2);await checkBounds(2);
  assert.equal(await panel.locator('.pp-histogram-panel[data-selected="true"]').count(),1);
  await panel.getByRole('button',{name:'Open Night in Single group',exact:true}).click();
  await verify(1);
  assert.equal(await layout.inputValue(),'single');
  await inspector.getByLabel('Apply to',{exact:true}).selectOption('selected');
  await inspector.getByLabel('Group color for both panels',{exact:true}).fill('#65429a');
  await button(inspector,'Apply to selected group').click();
  await page.waitForFunction(()=>document.querySelector('#pp-result-document .js-plotly-plot')?.data
   .some(trace=>trace.type==='bar'&&trace.marker.color==='#65429a'));
  const workspace='Box histogram browser check';
  const enable=async()=>{await ui.locator('#wp-consent-check').check();await ui.locator('#wp-enable').click();};
  await button(toolbar,'Open').click();await ui.locator('#wp-name').fill(workspace);await enable();
  await button(toolbar,'Save').click();
  await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
  await button(toolbar,'New').click();await enable();
  await ui.getByText('Actions for '+workspace,{exact:true}).click();
  await button(ui.locator('#wp-rows'),'Open').click();
  await page.waitForFunction(()=>document.getElementById('wp-status').textContent.includes('Workspace restored.'));
  await close();
  await verify(1);
  assert.equal(await layout.inputValue(),'single');
  await checkZone();
  await checkBounds(1);
  assert.equal(await plot.evaluate(node=>node.data.find(trace=>trace.type==='bar').marker.color),'#65429a');
  await button(panel,'Edit analysis').click();
  await setup.getByLabel('Histogram bins',{exact:true}).waitFor();
  assert.equal(await setup.getByLabel('Histogram bins',{exact:true}).inputValue(),'10');
  assert.equal(await setup.getByLabel('Histogram scale',{exact:true}).inputValue(),'percent');
  assert.ok(await plot.isVisible());
  await setup.getByLabel('Distribution fit',{exact:true}).selectOption({label:'No fit'});
  await setup.getByLabel('Orientation',{exact:true}).selectOption('vertical');
  await button(panel.getByRole('complementary',{name:'Edit Box Plot + Histogram',exact:true}),'Apply changes').click();
  await checkZone(true);
  await checkBounds(1,true);
  const restoredBounds=panel.locator('.pp-chart-axis-options');
  await restoredBounds.evaluate(node=>{node.open=true;});
  await button(restoredBounds,'Clear axis bounds').click();
  await page.waitForFunction(()=>{
    const layout=document.querySelector('#pp-result-document .js-plotly-plot')?._fullLayout;
    return layout?.yaxis?.range?.[0]<-1.5&&layout.yaxis2.range[1]>2&&layout.xaxis2.range[1]!==35;
  });
  assert.equal(await restoredBounds.getByLabel('Measurement axis minimum',{exact:true}).inputValue(),'');
  assert.equal(await plot.evaluate(node=>node.data.filter(trace=>trace.type==='scatter'&&trace.yaxis==='y2').length),0);
 }finally{await page.close();}
}
