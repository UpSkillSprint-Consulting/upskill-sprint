import assert from 'node:assert/strict';

export async function checkBoxPlot(browser,origin){
 const page=await browser.newPage({viewport:{width:1440,height:920}});
 page.setDefaultTimeout(15000);
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 try{
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  await page.route('**/pyplot/core/workspace-navigation.mjs',async route=>{
   const response=await route.fetch();
   const body=(await response.text()).replace("{name:'Passed',type:'boolean'}",
    "{name:'Passed',type:'boolean'},{name:'Second diameter',type:'number'}")
    .replace("[['Day',10.06,true],['Night',9.95,true],['Day',10.12,false],['Night',null,null]]",
     JSON.stringify([['Day',8,true,9],['Night',11,true,10],['Day',12,false,14],['Night',15,false,16]]));
   await route.fulfill({response,body});
  });
  await page.addInitScript(()=>{
   const user={id:'synthetic-boxplot-admin'};
   window.UpskillAuth={getUser:()=>user,isConfigured:()=>true,onChange:listener=>listener(user),
    getClient:()=>({rpc:async()=>({data:'administrator'})})};
  });
  await page.goto(origin+'/pyplot/');
  const ui=page.locator('#pyplot-member');
  const menu=name=>ui.locator('.pp-shell-menubar summary').filter({hasText:new RegExp('^'+name+'$')});
  await menu('Data').click();
  await ui.getByRole('link',{name:'Datasets',exact:true}).click();
  await page.locator('#dm-sample').click();
  await ui.getByText('Worksheets (1)',{exact:true}).waitFor();
  const close=ui.getByRole('button',{name:'Close all windows',exact:true});
  await close.press('Enter');
  async function open(){
   await menu('Graph').press('Enter');
   await ui.getByRole('button',{name:'Box Plot',exact:true}).press('Enter');
   const setup=ui.locator('#pp-boxplot');
   await setup.getByRole('heading',{name:'Box Plot',exact:true}).waitFor();
   return setup;
  }
  async function create(setup,count){
   await setup.getByRole('button',{name:'Create Box Plot',exact:true}).click().catch(async error=>{throw new Error((await setup.getByRole('status').textContent())+' '+error.message);});
   await setup.getByText('Box Plot opened in Results.',{exact:true}).waitFor();
   await close.press('Enter');
   await page.waitForFunction(n=>{
    const plot=document.querySelector('#pp-result-document .pp-result-plot');
    return plot?.data?.filter(trace=>trace.fill==='toself').length===n&&!!plot.querySelector('.main-svg');
   },count);
  }
  let setup=await open();
  await setup.getByLabel('Measurement 1',{exact:true}).selectOption({label:'Diameter (mm)'});
  await setup.getByLabel('Measurement 2',{exact:true}).selectOption({label:'Second diameter'});
  await setup.getByLabel('Observation points').selectOption('hidden');
  await create(setup,2);
  const panel=ui.locator('#pp-result-document');
  const summary=panel.getByRole('table',{name:'Box Plot statistics'});
  assert.equal(await summary.isVisible(),false);
  await panel.getByRole('button',{name:'Show data summary',exact:true}).click();
  assert.equal(await summary.locator('tbody tr').count(),2);
  const plot=panel.locator('.pp-result-plot');
  const dimensions=await plot.evaluate(node=>({width:node.clientWidth,height:node.clientHeight,ratio:getComputedStyle(node).aspectRatio}));
  assert.equal(dimensions.ratio,'3 / 2');
  assert.ok(dimensions.width<=56*16&&Math.abs(dimensions.width/dimensions.height-1.5)<.02,JSON.stringify(dimensions));
  assert.equal(await plot.evaluate(node=>node.data.filter(trace=>trace.mode==='markers').length),2);
  setup=await open();
  await setup.getByLabel('Data layout').selectOption('category');
  await setup.getByLabel('Category column',{exact:true}).selectOption({label:'Shift'});
  await setup.getByLabel('Subgroup column',{exact:true}).selectOption({label:'Passed'});
  await setup.getByLabel('Connect means by subgroup').check();
  await setup.getByLabel('Observation points').selectOption('outside');
  await create(setup,4);
  assert.deepEqual(await plot.evaluate(node=>node.data.filter(trace=>trace.mode==='lines'&&trace.x.length===2).map(trace=>trace.y)),
   [[8,11],[12,15]]);
  assert.equal(await plot.evaluate(node=>node.data.filter(trace=>trace.hovertext?.[0]?.startsWith('Source row')).length),4);
  await page.setViewportSize({width:600,height:850});
  await page.waitForFunction(previousWidth=>{
   const node=document.querySelector('#pp-result-document .pp-result-plot');
   return node?.clientWidth>0&&node.clientWidth<previousWidth&&node.clientHeight>=18*16&&
    node.clientWidth<=node.parentElement.clientWidth&&Math.abs(node._fullLayout.width-node.clientWidth)<=1;
  },dimensions.width);
  assert.deepEqual(errors,[]);
 }finally{await page.close();}
}
