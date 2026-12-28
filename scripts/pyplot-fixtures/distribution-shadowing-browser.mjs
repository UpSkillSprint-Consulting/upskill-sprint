import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const sample="[['Day',10.06,true],['Night',9.95,true],['Day',10.12,false],['Night',null,null]]";

export async function checkDistributionShadowing(browser,origin){
 const source=await readFile(new URL('../../pyplot/core/workspace-navigation.mjs',import.meta.url),'utf8');
 assert.ok(source.includes(sample),'The baseline sample fixture changed');
 // 200 values spread evenly around 450 with a standard deviation near 15.
 const body=source.replace(sample,'Array.from({length:200},(_,i)=>["H"+(i+1),450+15*1.702**-1*Math.log((i+.5)/(199.5-i)),true])').replace("name:'Diameter (mm)'","name:'Yield strength (MPa)'");
 const page=await browser.newPage({viewport:{width:1440,height:1000}});
 page.setDefaultTimeout(20000);const errors=[];page.on('pageerror',error=>errors.push(error.message));
 try{
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.fallback():route.abort());
  await page.route('**/pyplot/core/workspace-navigation.mjs',route=>route.fulfill({contentType:'text/javascript',body}));
  await page.addInitScript(()=>{
   const user={id:'synthetic-shadow-administrator'};
   window.UpskillAuth={getUser:()=>user,isConfigured:()=>true,onChange:listener=>listener(user),getClient:()=>({rpc:async()=>({data:'administrator'})})};
  });
  await page.goto(origin+'/pyplot/',{waitUntil:'commit'});
  await page.locator('.pp-shell-menubar summary').filter({hasText:/^Data$/}).click();
  await page.getByRole('link',{name:'Datasets',exact:true}).click();
  await page.locator('#dm-sample').click();
  await page.locator('#pe-body [data-pe-row="0"]').waitFor();
  await page.getByRole('button',{name:'Close all windows',exact:true}).press('Enter');
  const finder=page.locator('.pp-tool-finder input');
  await finder.fill('shadowing');await finder.press('Enter');

  const setup=page.locator('#pp-probability-distributions'),analyze=setup.getByRole('button',{name:'Analyze distributions',exact:true});
  await setup.getByLabel('Analysis mode').selectOption('shadow');
  await setup.getByLabel('Measurement or calculation column').selectOption({label:'Yield strength (MPa)'});
  await setup.getByLabel('Lower specification limit').fill('420');await setup.getByLabel('Upper specification limit').fill('490');
  await setup.getByLabel('Target tail').selectOption('combined');await setup.getByLabel('Target nonconformance (%)').fill('0.2');
  await analyze.click();await setup.getByText(/^No shift puts 0\.2% outside the limits\./).waitFor();
  assert.equal(await page.getByRole('region',{name:'Saved Probability Distributions'}).count(),0,'no chart until the target can be reached');
  await setup.getByLabel('Target nonconformance (%)').fill('5');await analyze.click();

  await page.getByRole('tab',{name:'Distribution Shadowing · Yield strength (MPa)',exact:true}).waitFor();await setup.waitFor({state:'hidden'});
  const result=page.getByRole('region',{name:'Saved Probability Distributions'}),message=result.locator('p[role="status"]'),pick=result.getByLabel('Shift to show');
  await message.filter({hasText:'2 shifts reach this target.'}).waitFor();
  const drawn=()=>page.evaluate(()=>{
   const plot=document.querySelector('[aria-label="Saved Probability Distributions"] .js-plotly-plot'),mean=name=>plot.data.find(item=>item.name?.startsWith(name))?.x[0];
   return {original:mean('Original mean'),shifted:mean('Shifted mean'),names:plot.data.filter(item=>item.showlegend!==false).map(item=>item.name.replace(/ [\d.]+$/,'')),limits:plot.layout.shapes.map(item=>item.x0)};
  });
  const left=await drawn();
  assert.deepEqual(left.names,['Histogram','Nonconforming','Original fit (Normal)','Original mean','Distribution shadow','Shifted mean']);
  assert.deepEqual(left.limits,[420,490]);assert.ok(left.shifted<left.original,'the smallest shift goes left');
  await result.getByRole('table',{name:/^Distribution Shadowing/}).getByRole('row',{name:/^Total nonconformance.*5\.00$/}).waitFor();
  await pick.selectOption('2');await message.filter({hasText:', right)'}).waitFor();assert.ok((await drawn()).shifted>left.original);

  // Editing in Results shows each change on the chart before it is applied.
  await page.getByRole('button',{name:'Edit analysis',exact:true}).click();
  await result.getByLabel('Target tail').selectOption('lower');await message.filter({hasText:'for 5% below the LSL'}).waitFor();
  assert.equal(await pick.isVisible(),false);
  await result.getByLabel('Target slider').focus();await page.keyboard.press('ArrowRight');await message.filter({hasText:'for 5.5% below the LSL'}).waitFor();
  await result.getByRole('button',{name:'Apply changes',exact:true}).click();
  await result.getByRole('button',{name:'Apply changes',exact:true}).waitFor({state:'hidden'});await message.filter({hasText:'for 5.5% below the LSL'}).waitFor();

  await result.getByText('Export and worksheet',{exact:true}).click();
  const [file]=await Promise.all([page.waitForEvent('download'),result.getByRole('button',{name:'Summary CSV',exact:true}).click()]);
  assert.equal(file.suggestedFilename(),'distribution-shadowing.csv');assert.match(await readFile(await file.path(),'utf8'),/^"Statistic","Observed data","Original fit","Shadow"\r\n"Mean",/);
  // A column chosen as input in another mode is fitted, and its chart opens in Results as well.
  await finder.fill('shadowing');await finder.press('Enter');
  await setup.getByLabel('Analysis mode').selectOption('single');await setup.getByLabel('Input source').selectOption('column');await analyze.click();
  await page.getByRole('tab',{name:'Probability Distributions',exact:true}).waitFor();
  await message.filter({hasText:'Distribution A is fitted to Yield strength (MPa): mean 450'}).waitFor();
  // Vary parameters: the data behind a fitted curve and a second curve that starts from the fit.
  await finder.fill('shadowing');await finder.press('Enter');
  await setup.getByLabel('Chart title').evaluate(input=>{input.value='Vary the mean';});
  await setup.getByLabel('Analysis mode').selectOption('vary');
  const mean=setup.getByRole('group',{name:'Distribution B'}).getByLabel('Mean',{exact:true});
  await page.waitForFunction(()=>[...document.querySelectorAll('#pp-probability-distributions [aria-label="Mean"]')][1].value.startsWith('450'));
  await mean.fill('465');await analyze.click();
  await page.getByRole('tab',{name:'Vary the mean',exact:true}).waitFor();
  await message.filter({hasText:'Distribution B uses the parameters you entered: mean 465'}).waitFor();
  assert.deepEqual(await page.evaluate(()=>document.querySelector('[aria-label="Saved Probability Distributions"] .js-plotly-plot').data.map(item=>item.name)),['Data','Normal A','Normal B']);
  const parameters=page.getByRole('region',{name:'Saved Probability Distributions'}).getByRole('table',{name:'Curve parameters'});
  await parameters.getByRole('row',{name:/^Mean 45\S+ 45\S+ 465$/}).waitFor();
  await page.getByRole('tab',{name:/^Distribution Shadowing/}).click();await message.filter({hasText:'for 5.5% below the LSL'}).waitFor();
  await page.setViewportSize({width:390,height:844});
  await page.waitForFunction(()=>{const plot=document.querySelector('[aria-label="Saved Probability Distributions"] .js-plotly-plot'),box=plot.getBoundingClientRect();return box.width<390&&plot._fullLayout.width<390;});
  const table=result.getByRole('table',{name:/^Distribution Shadowing/});
  assert.ok(await table.evaluate(node=>node.scrollWidth<=node.parentElement.clientWidth+1),'the whole table fits a phone');
  assert.deepEqual(errors,[]);
 }finally{await page.close();}
}
