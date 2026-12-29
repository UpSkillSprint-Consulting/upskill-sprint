import assert from 'node:assert/strict';

export async function checkDoeSurface(browser,origin){
 const page=await browser.newPage({viewport:{width:1440,height:1000}});
 page.setDefaultTimeout(20000);
 try{
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.fallback():route.abort());
  await page.addInitScript(()=>{
   const user={id:'synthetic-doe-surface-admin'};
   window.UpskillAuth={getUser:()=>user,isConfigured:()=>true,onChange:listener=>listener(user),
    getClient:()=>({rpc:async()=>({data:'administrator'})})};
  });
  await page.goto(origin+'/pyplot/');
  const ui=page.locator('#pyplot-member'),toolbar=ui.locator('.pp-shell-toolbar'),result=ui.locator('#pp-result-document');
  const setup=ui.locator('#pp-doe-design'),analysis=ui.locator('#pp-doe-factorial'),axial=ui.locator('#pp-doe-axial');
  const close=ui.getByRole('button',{name:'Close all windows',exact:true});
  const command=async name=>{
   const menu=ui.locator('.pp-shell-menubar');
   await menu.getByText('Stat',{exact:true}).press('Home');
   await menu.getByText('DOE',{exact:true}).press('ArrowDown');
   await menu.getByRole('button',{name,exact:true}).press('Enter');
  };
  await command('Create Factorial Design');
  await setup.getByLabel('Number of factors',{exact:true}).selectOption('2');
  await setup.getByLabel('Centers per block',{exact:true}).fill('2');
  await setup.getByLabel('Replicates',{exact:true}).fill('1');
  await setup.getByLabel('Experiment name',{exact:true}).fill('Seal factorial');
  await setup.getByRole('checkbox',{name:'Randomize within blocks'}).uncheck();
  await setup.getByRole('button',{name:'Create design worksheet',exact:true}).press('Enter');
  await ui.getByText('Worksheets (1)',{exact:true}).waitFor();
  await command('Add Axial Points');
  await axial.getByLabel('Alpha mode',{exact:true}).selectOption('face');
  await axial.getByRole('checkbox',{name:'Randomize new runs within blocks'}).uncheck();
  await axial.getByRole('button',{name:'Preview axial runs',exact:true}).click();
  await axial.getByText('6 original runs retained · 6 new axial-stage runs',{exact:true}).waitFor();
  await axial.getByRole('button',{name:'Create augmented worksheet',exact:true}).click();
  await ui.getByText('Worksheets (2)',{exact:true}).waitFor();
  await page.waitForFunction(()=>document.querySelector('.pp-worksheet-tab-item [aria-selected=true]')?.textContent.includes('Axial'));
  const responses=[21,26,24,33,28,29,23,29,26,32,27,28];
  await ui.locator('#pe-body [data-pe-position="0"][data-pe-column="8"]').click();
  // A new worksheet opens on its rows; the paste form is in the tools.
  const showTools=ui.getByRole('button',{name:'Show worksheet tools',exact:true});
  if(await showTools.isVisible())await showTools.click();
  const paste=ui.locator('#pe-paste');
  await paste.locator('summary').click();
  await paste.locator('textarea').fill(responses.join('\n'));
  await paste.getByRole('button',{name:'Apply paste',exact:true}).click();
  await page.waitForFunction(values=>values.every((value,index)=>
   document.querySelector('#pe-body [data-pe-position="'+index+'"][data-pe-column="8"]')?.textContent===String(value)),responses);
  await page.waitForFunction(()=>document.querySelector('#pe-pin').textContent.includes('v2'));
  await command('Analyze Factorial Design');
  assert.equal(await analysis.getByLabel('Factorial model',{exact:true}).inputValue(),'response-surface');
  await analysis.getByLabel('Surface view',{exact:true}).selectOption('contour');
  await analysis.getByRole('checkbox',{name:'Predict a new run',exact:true}).check();
  await analysis.getByLabel('Prediction value for factor A',{exact:true}).fill('180');
  await analysis.getByLabel('Confidence level (%)',{exact:true}).fill('92');
  await analysis.getByRole('button',{name:'Create Factorial Analysis',exact:true}).press('Enter');
  const summary=result.getByRole('table',{name:'Fitted range of the displayed slice',exact:true});
  const prediction=result.getByRole('table',{name:'Prediction from this fit',exact:true});
  await summary.waitFor();
  await prediction.getByText('Outside supported region',{exact:true}).waitFor();
  await result.getByText('Response surface contour',{exact:true}).waitFor();
  const original=await summary.textContent();
  const editor=result.getByRole('complementary',{name:'Edit Analyze Factorial Design',exact:true});
  await result.getByRole('button',{name:'Edit analysis',exact:true}).click();
  assert.equal(await editor.getByLabel('Surface view',{exact:true}).inputValue(),'contour');
  await editor.getByLabel('Surface view',{exact:true}).selectOption('3d');
  await editor.getByRole('button',{name:'Apply changes',exact:true}).click();
  await editor.waitFor({state:'hidden'});
  await summary.waitFor();
  const enable=async()=>{await ui.locator('#wp-consent-check').check();await ui.locator('#wp-enable').click();};
  await toolbar.getByRole('button',{name:'Open',exact:true}).click();
  await ui.locator('#wp-name').fill('Surface reference');await enable();
  await toolbar.getByRole('button',{name:'Save',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
  await toolbar.getByRole('button',{name:'New',exact:true}).click();await enable();
  await ui.getByText('Actions for Surface reference',{exact:true}).click();
  await ui.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
  await page.waitForFunction(()=>/Project restored[.]|Project operation failed[.]/.test(document.getElementById('wp-status').textContent));
  assert.match(await ui.locator('#wp-status').textContent(),/Project restored[.]/,await ui.locator('#wp-error').textContent());
  if(await close.isVisible())await close.press('Enter');
  await summary.waitFor();
  assert.equal(await summary.textContent(),original);
  await prediction.getByText('Outside supported region',{exact:true}).waitFor();
  await result.getByRole('button',{name:'Edit analysis',exact:true}).click();
  assert.equal(await editor.getByLabel('Surface view',{exact:true}).inputValue(),'3d');
  assert.equal(await editor.getByLabel('Confidence level (%)',{exact:true}).inputValue(),'92');
  assert.equal(await editor.getByLabel('Prediction value for factor A',{exact:true}).inputValue(),'180');
  await editor.getByRole('button',{name:'Discard changes',exact:true}).click();
 }finally{await page.close();}
}
