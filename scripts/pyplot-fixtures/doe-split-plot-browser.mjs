import assert from 'node:assert/strict';

export async function checkDoeSplitPlot(browser,origin){
 const page=await browser.newPage({viewport:{width:1440,height:1000}});
 page.setDefaultTimeout(20000);
 try{
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.fallback():route.abort());
  await page.addInitScript(()=>{
   const user={id:'synthetic-doe-split-admin'};
   window.UpskillAuth={getUser:()=>user,isConfigured:()=>true,onChange:listener=>listener(user),
    getClient:()=>({rpc:async()=>({data:'administrator'})})};
  });
  await page.goto(origin+'/pyplot/');
  const ui=page.locator('#pyplot-member'),toolbar=ui.locator('.pp-shell-toolbar'),result=ui.locator('#pp-result-document');
  const setup=ui.locator('#pp-doe-design'),analysis=ui.locator('#pp-doe-factorial');
  const close=ui.getByRole('button',{name:'Close all windows',exact:true});
  const command=async name=>{
   const menu=ui.locator('.pp-shell-menubar');
   await menu.getByText('Stat',{exact:true}).press('Home');
   await menu.getByText('DOE',{exact:true}).press('ArrowDown');
   await menu.getByRole('button',{name,exact:true}).press('Enter');
  };
  await command('Create Factorial Design');
  await setup.getByLabel('Design',{exact:true}).selectOption('split-plot');
  await setup.getByLabel('Number of factors',{exact:true}).selectOption('2');
  await setup.getByLabel('Hard-to-change factors',{exact:true}).selectOption(['0']);
  await setup.getByRole('checkbox',{name:'Randomize within blocks'}).uncheck();
  await setup.getByText('8 planned runs · 4 whole plots · 2 subplots per whole plot',{exact:true}).waitFor();
  await setup.getByRole('button',{name:'Create design worksheet',exact:true}).press('Enter');
  await ui.getByText('Worksheets (1)',{exact:true}).waitFor();
  // Leave the last subplot unmeasured so the saved result exercises unequal inference.
  const responses=[5,9,9,13,11,15,9];
  for(const [index,value] of responses.entries()){
   const cell=ui.locator('#pe-body [data-pe-position="'+index+'"][data-pe-column="10"]');
   await cell.dblclick();
   await ui.locator('.pp-cell-box').fill(String(value));
   await ui.locator('.pp-cell-box').press('Enter');
   await page.waitForFunction(({index,value})=>document.querySelector('#pe-body [data-pe-position="'+index+'"][data-pe-column="10"]')?.textContent===String(value),{index,value});
  }
  await command('Analyze Factorial Design');
  assert.equal(await analysis.getByLabel('Factorial model',{exact:true}).inputValue(),'split-plot');
  assert.equal(await analysis.getByLabel('Whole plot column',{exact:true}).locator('option:checked').textContent(),'Whole plot');
  await analysis.getByLabel('Confidence level (%)',{exact:true}).fill('91');
  await analysis.getByRole('button',{name:'Create Factorial Analysis',exact:true}).press('Enter');
  const strata=result.getByRole('table',{name:'Split-plot error strata',exact:true});
  const chart=result.getByRole('region',{name:'Split-plot Analysis chart',exact:true});
  await strata.waitFor();
  await chart.getByText('Whole-plot residuals',{exact:true}).waitFor();
  const rows=strata.locator('tbody tr');
  assert.equal(await rows.count(),2);
  const before=await rows.allTextContents();
  const coefficients=result.getByRole('table',{name:'Split-plot coefficients',exact:true});
  await chart.evaluate(node=>node.emit('plotly_click',{points:[{customdata:[1]}]}));
  await result.getByRole('button',{name:'Go to worksheet row 1',exact:true}).waitFor();

  const editor=result.getByRole('complementary',{name:'Edit Analyze Factorial Design',exact:true});
  async function verifyOptions(level){
   await result.getByRole('button',{name:'Edit analysis',exact:true}).click();
   assert.equal(await editor.getByLabel('Factorial model',{exact:true}).inputValue(),'split-plot');
   assert.equal(await editor.getByLabel('Hard-to-change factors',{exact:true}).inputValue(),'0');
   assert.equal(await editor.getByLabel('Confidence level (%)',{exact:true}).inputValue(),level);
   assert.equal(await editor.getByLabel('Unequal subplot inference',{exact:true}).inputValue(),'ems');
  }
  await verifyOptions('91');
  await editor.getByLabel('Confidence level (%)',{exact:true}).fill('92');
  await editor.getByRole('button',{name:'Apply changes',exact:true}).click();
  await editor.waitFor({state:'hidden'});
  await strata.waitFor();
  const beforeCoefficients=await coefficients.textContent();
  const enable=async()=>{await ui.locator('#wp-consent-check').check();await ui.locator('#wp-enable').click();};
  await toolbar.getByRole('button',{name:'Open',exact:true}).click();
  await ui.locator('#wp-name').fill('Split-plot reference');await enable();
  await toolbar.getByRole('button',{name:'Save',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
  await toolbar.getByRole('button',{name:'New',exact:true}).click();await enable();
  await ui.getByText('Actions for Split-plot reference',{exact:true}).click();
  await ui.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
  await page.waitForFunction(()=>/Project restored[.]|Project operation failed[.]/.test(document.getElementById('wp-status').textContent));
  assert.match(await ui.locator('#wp-status').textContent(),/Project restored[.]/,await ui.locator('#wp-error').textContent());
  if(await close.isVisible())await close.press('Enter');
  await strata.waitFor();
  assert.deepEqual(await rows.allTextContents(),before);
  assert.equal(await coefficients.textContent(),beforeCoefficients);
  await verifyOptions('92');
  await editor.getByRole('button',{name:'Discard changes',exact:true}).click();
  await command('Create Factorial Design');
  await setup.getByRole('button',{name:'Load selected worksheet design',exact:true}).click();
  assert.equal(await setup.getByLabel('Design',{exact:true}).inputValue(),'split-plot');
  assert.equal(await setup.getByLabel('Whole-plot replicates',{exact:true}).inputValue(),'2');
  assert.equal(await setup.getByLabel('Hard-to-change factors',{exact:true}).inputValue(),'0');
  await setup.getByText('8 planned runs · 4 whole plots · 2 subplots per whole plot',{exact:true}).waitFor();
 }finally{await page.close();}
}
