import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

export async function checkScatter3d(browser,origin,{fallback=false}={}){
 const page=await browser.newPage({viewport:{width:1440,height:950}});
 page.setDefaultTimeout(30000);
 try{
  const input=await readFile(new URL('../../pyplot/core/workspace-navigation.mjs',import.meta.url),'utf8');
  const sample=input.replace("{name:'Passed',type:'boolean'}",
   "{name:'Passed',type:'boolean'},{name:'Pressure',type:'number'},{name:'Temperature',type:'number'},{name:'Weight',type:'number'}")
   .replace("[['Day',10.06,true],['Night',9.95,true],['Day',10.12,false],['Night',null,null]]",
    JSON.stringify([['Day',10.06,true,28,51,5],['Night',9.95,true,27,52,8],['Day',10.12,false,31,54,11],['Night',10.2,false,32,55,13]]));
  assert.notEqual(sample,input);
  const bundles=[];
  await page.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.pathname.includes('plotly-gl3d-'))bundles.push(url.pathname);
   return url.origin===origin?route.fallback():route.abort();
  });
  await page.route('**/pyplot/core/workspace-navigation.mjs',route=>route.fulfill({contentType:'text/javascript',body:sample}));
  await page.addInitScript(fallback=>{
   const user={id:'synthetic-spatial-admin'};
   window.UpskillAuth={getUser:()=>user,isConfigured:()=>true,onChange:callback=>callback(user),
    getClient:()=>({rpc:async()=>({data:'administrator'})})};
   if(fallback){
    const get=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(type,...args){return /webgl/.test(type)?null:get.call(this,type,...args);};
   }
  },fallback);
  await page.goto(origin+'/pyplot/',{waitUntil:'commit'});
  const ui=page.locator('#pyplot-member'),toolbar=ui.locator('.pp-shell-toolbar');
  const menu=label=>ui.locator('.pp-shell-menubar summary').filter({hasText:new RegExp('^'+label+'$')});
  await menu('Data').click();
  await ui.getByRole('link',{name:'Datasets',exact:true}).click();
  await ui.locator('#dm-sample').click();
  await ui.getByText('Worksheets (1)',{exact:true}).waitFor();
  const close=()=>ui.getByRole('button',{name:'Close all windows',exact:true}).press('Enter');
  await close();
  assert.equal(bundles.length,0);
  const graph=menu('Graph');await graph.click();
  const family=graph.locator('..').locator('summary').filter({hasText:/^Relationship Analysis$/});
  await family.click();
  await family.locator('..').getByRole('button',{name:'3D Scatter & Bubble Plot',exact:true}).click();
  const setup=ui.locator('#pp-scatter-3d');
  await setup.getByLabel('Bubble size',{exact:true}).selectOption({label:'Weight'});
  await setup.getByLabel('Group by',{exact:true}).selectOption({label:'Shift'});
  await setup.getByLabel('Tooltip columns',{exact:true}).selectOption({label:'Passed'});
  await setup.getByRole('button',{name:'Create 3D plot',exact:true}).click();
  await setup.getByText('3D Scatter & Bubble Plot opened in Results.',{exact:true}).waitFor({state:'attached'});
  await setup.waitFor({state:'hidden'});
  const result=ui.locator('#pp-result-document'),views=result.getByRole('group',{name:'Scatter & Bubble views'});
  const frame=result.locator('.pp-spatial-frame');
  await frame.waitFor();
  if(fallback){
   await frame.getByRole('status').filter({hasText:'3D rendering is unavailable'}).waitFor();
   assert.equal(bundles.length,0);
   assert.equal(await views.getByRole('button',{name:'Rotate without dragging',exact:true}).count(),0);
  }else{
   await page.waitForFunction(()=>document.querySelector('.pp-spatial-panel[data-spatial-view="3d"] .js-plotly-plot')?.data?.some(trace=>trace.type==='scatter3d'))
    .catch(async error=>{throw new Error('3D scene unavailable. '+(await frame.getByRole('status').allTextContents()).join(' ')+
     ' Bundle requests '+bundles.length,{cause:error});});
   assert.equal(bundles.length,1);
   const camera=frame.locator('[data-spatial-view="3d"] .js-plotly-plot');
   const orbit=views.getByRole('button',{name:'Rotate without dragging',exact:true});
   const waitForVisibleScene=()=>page.waitForFunction(()=>{
    const plot=document.querySelector('[data-spatial-view="3d"] .js-plotly-plot');
    if(!plot?._fullLayout?.scene)return false;
    const bounds=plot.getBoundingClientRect();
    return plot.contains(document.elementFromPoint(bounds.x+bounds.width/2,bounds.y+bounds.height/2));
   });
   await waitForVisibleScene();
   await orbit.click();
   const surface=frame.getByRole('button',{name:'Stop rotating the 3D plot',exact:true});
   await surface.waitFor();
   const checkTransparentSurface=async()=>{
    const paint=await surface.evaluate(element=>{
     const style=getComputedStyle(element);
     return [style.backgroundColor,style.backgroundImage,style.color];
    });
    assert.deepEqual(paint,['rgba(0, 0, 0, 0)','none','rgba(0, 0, 0, 0)'],'Rotation control must not cover the plot');
   };
   await checkTransparentSurface();
   const noDragStart=await camera.evaluate(plot=>plot._fullLayout.scene.camera.eye.y);
   await surface.hover({position:{x:55,y:30}});
   await surface.hover({position:{x:155,y:44}});
   await page.waitForFunction(y=>document.querySelector('[data-spatial-view="3d"] .js-plotly-plot')._fullLayout.scene.camera.eye.y!==y,noDragStart);
   await checkTransparentSurface();
   const keyStart=await camera.evaluate(plot=>plot._fullLayout.scene.camera.eye.z);
   await page.keyboard.press('ArrowUp');
   await page.waitForFunction(z=>document.querySelector('[data-spatial-view="3d"] .js-plotly-plot')._fullLayout.scene.camera.eye.z!==z,keyStart);
   await page.keyboard.press('Escape');
   await orbit.waitFor();
   assert.equal(await surface.isVisible(),false);
   await views.getByText('Rotate or tilt',{exact:true}).click();
   for(const [name,axis,sign] of [['Rotate left','y',-1],['Rotate right','y',1],['Tilt up','z',1],['Tilt down','z',-1]]){
    const start=await camera.evaluate((plot,key)=>plot._fullLayout.scene.camera.eye[key],axis);
    await views.getByRole('button',{name,exact:true}).click();
    await page.waitForFunction(({axis,start,sign})=>{
     const plot=document.querySelector('[data-spatial-view="3d"] .js-plotly-plot');
     const bounds=plot.getBoundingClientRect();
     const center=document.elementFromPoint(bounds.x+bounds.width/2,bounds.y+bounds.height/2);
     return plot.contains(center)&&(plot._fullLayout.scene.camera.eye[axis]-start)*sign>0.01;
    },{axis,start,sign});
   }
   await views.getByRole('button',{name:'Reset view',exact:true}).click();
   await waitForVisibleScene();
   await views.getByRole('combobox',{name:'Camera projection'}).selectOption('orthographic');
   await page.waitForFunction(()=>document.querySelector('.pp-spatial-panel[data-spatial-view="3d"] .js-plotly-plot')?._fullLayout?.scene?.camera?.projection?.type==='orthographic');
   // Use the same Plotly event boundary as the linked-plane tests below.
   const positions=await camera.evaluate(async plot=>{
    const top=()=>plot.getBoundingClientRect().top;
    const nextFrame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
    const mouse=(type,detail)=>plot.dispatchEvent(new MouseEvent(type,{bubbles:true,cancelable:true,detail}));
    const before=top();
    plot.emit('plotly_hover',{points:[{customdata:[1]}]});
    await nextFrame();
    const during=top();
    mouse('mousedown',1);
    plot.emit('plotly_unhover',{});
    await nextFrame();
    mouse('mousedown',2);mouse('dblclick',2);
    return [before,during,top()];
   });
   assert.equal(new Set(positions).size,1,'The coordinate probe must not shift the plot');
   await frame.locator('dl').getByText('Day',{exact:true}).waitFor();
   assert.equal(await frame.getByLabel('Inspect source row').inputValue(),'1');
   assert.equal(await page.evaluate(()=>Boolean(document.fullscreenElement)),false);
   await views.getByRole('button',{name:'Clear selection',exact:true}).click();
  }
  await views.getByRole('button',{name:'Linked views',exact:true}).click();
  const xy=frame.locator('[data-spatial-view="xy"] .js-plotly-plot');
  await xy.locator('.main-svg').first().waitFor().catch(async error=>{
   throw new Error('Linked views unavailable. '+(await frame.getByRole('status').allTextContents()).join(' '),{cause:error});
  });
  await frame.locator('[data-spatial-view="xz"] .main-svg').first().waitFor();
  await frame.locator('[data-spatial-view="yz"] .main-svg').first().waitFor();
  await xy.evaluate(plot=>{plot.emit('plotly_relayout',{'xaxis.range[0]':10,'xaxis.range[1]':30});});
  await page.waitForFunction(()=>document.querySelector('[data-spatial-view="xz"] .js-plotly-plot').layout.xaxis.range.join() === '10,30');
  await xy.evaluate(plot=>{plot.emit('plotly_hover',{points:[{customdata:[2]}]});});
  await frame.getByLabel('Coordinate probe',{exact:true}).filter({hasText:/Row 2/}).waitFor();
  await page.waitForFunction(()=>[...document.querySelectorAll('.pp-spatial-panel .js-plotly-plot')].every(plot=>
   plot.data?.find(trace=>trace.meta?.probe)?.x?.length===1));
  await xy.evaluate(plot=>{plot.emit('plotly_unhover',{});});
  await xy.evaluate(plot=>{plot.emit('plotly_click',{points:[{customdata:[2]}]});});
  await frame.getByText(/Source row 2/).last().waitFor();
  await page.waitForFunction(()=>[...document.querySelectorAll('.pp-spatial-panel .js-plotly-plot')].every(plot=>
   plot.data?.find(trace=>trace.meta?.highlight)?.x?.length===1));
  await frame.getByRole('button',{name:'Read worksheet row',exact:true}).click();
  await frame.locator('dl').getByText('Night',{exact:true}).waitFor();
  const picker=frame.getByLabel('Inspect source row');
  const clear=views.getByRole('button',{name:'Clear selection',exact:true});
  await clear.click();
  assert.equal(await frame.locator('dl').count(),0);
  assert.equal(await picker.inputValue(),'');
  await picker.selectOption('1');
  assert.equal(await frame.locator('output').isVisible(),true);
  const group=views.getByLabel('Scatter & Bubble group');
  await group.selectOption({label:'Night'});
  await picker.locator('option[value="1"]').waitFor({state:'detached'});
  assert.equal(await clear.isDisabled(),true);
  assert.equal(await frame.locator('output').isVisible(),false);
  assert.equal(await frame.getByRole('button',{name:'Read worksheet row',exact:true}).isDisabled(),true);
  await group.selectOption({label:'All groups'});
  await picker.locator('option[value="1"]').waitFor({state:'attached'});
  await result.getByRole('button',{name:'Graph Options',exact:true}).click();
  const inspector=ui.getByRole('complementary',{name:'Graph Options'});
  await inspector.getByText('Scatter & Bubble customization',{exact:true}).click();
  await inspector.getByLabel('Project onto XY wall',{exact:true}).check();
  await inspector.getByLabel('Reference plane Z value',{exact:true}).fill('53');
  await inspector.getByRole('button',{name:'Add reference line or plane',exact:true}).click();
  await inspector.getByLabel('Reference value',{exact:true}).fill('20');
  await inspector.getByLabel('Reference label',{exact:true}).fill('Target');
  await inspector.getByRole('button',{name:'Apply graph options',exact:true}).click();
  if(!fallback){
   await page.waitForFunction(()=>document.querySelector('.pp-spatial-panel[data-spatial-view="3d"] .js-plotly-plot')?.data
    ?.some(trace=>trace.type==='surface')&&document.querySelector('.pp-spatial-panel[data-spatial-view="3d"] .js-plotly-plot').data.some(trace=>trace.meta?.wall==='XY'));
  }
  await result.getByText('Export chart',{exact:true}).click();
  await result.getByLabel('Export format',{exact:true}).selectOption('svg');
  const [svgDownload]=await Promise.all([page.waitForEvent('download'),result.getByRole('button',{name:'Download',exact:true}).click()]);
  const svg=await readFile(await svgDownload.path(),'utf8');
  const embedded=[...svg.matchAll(/href="(data:image\/svg\+xml[^"]+)"/gu)];
  assert.equal(embedded.length,fallback?3:4);
  assert.ok(embedded.some(([,url])=>decodeURIComponent(url).includes('scatterlayer')));
  assert.ok(svg.includes('data-chart-paper'));
  await result.getByText('Export chart',{exact:true}).click();
  await result.getByRole('button',{name:'Edit analysis',exact:true}).click();
  const editor=result.getByRole('complementary',{name:'Edit 3D Scatter & Bubble Plot',exact:true});
  await editor.waitFor();
  assert.equal(await frame.isVisible(),true);
  await setup.getByText('Tooltip preview',{exact:true}).click();
  await setup.getByText('Worksheet row 1 example',{exact:true}).waitFor();
  await setup.getByLabel('Plot type',{exact:true}).selectOption('bubble');
  await editor.getByRole('button',{name:'Apply changes',exact:true}).click();
  await editor.waitFor({state:'hidden'});
  await frame.locator('[data-spatial-view="xy"] .main-svg').first().waitFor();
  await result.getByRole('button',{name:'Show data summary',exact:true}).click();
  await result.getByText(/4 of 4 eligible rows/).waitFor();
  await result.getByText('Export chart',{exact:true}).click();
  await result.getByLabel('Export format',{exact:true}).selectOption('csv');
  const [download]=await Promise.all([page.waitForEvent('download'),result.getByRole('button',{name:'Download',exact:true}).click()]);
  assert.equal(download.suggestedFilename(),'bubble-plot.csv');
  assert.match(await readFile(await download.path(),'utf8'),/Weight/);
  assert.equal(await toolbar.isVisible(),true);
 }finally{await page.close();}
}
