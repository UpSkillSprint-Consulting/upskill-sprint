import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

export async function checkDoeTaguchi(browser,origin){
 const page=await browser.newPage({viewport:{width:1440,height:1000}});
 page.setDefaultTimeout(24000);
 const pageErrors=[];
 page.on('pageerror',error=>pageErrors.push(error.message));
 try{
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.fallback():route.abort());
  await page.addInitScript(()=>{
   const user={id:'synthetic-doe-taguchi-admin'};
   window.UpskillAuth={getUser:()=>user,isConfigured:()=>true,onChange:listener=>listener(user),
    getClient:()=>({rpc:async()=>({data:'administrator'})})};
  });
  await page.goto(origin+'/pyplot/');
  const ui=page.locator('#pyplot-member'),toolbar=ui.locator('.pp-shell-toolbar'),result=ui.locator('#pp-result-document');
  const setup=ui.locator('#pp-doe-taguchi-design'),analysis=ui.locator('#pp-doe-taguchi');
  const command=async name=>{
   const menu=ui.locator('.pp-shell-menubar');
   await menu.getByText('Stat',{exact:true}).press('Home');
   await menu.getByText('DOE',{exact:true}).press('ArrowDown');
   await menu.getByRole('button',{name,exact:true}).press('Enter');
  };
  const taguchiDesign='Create Taguchi Design';
  await command(taguchiDesign);
  await setup.getByText('8 measurement rows · 8 inner runs per replicate',{exact:true}).waitFor();
  await setup.getByLabel('Two-factor interactions',{exact:true}).selectOption('0:1');
  await setup.getByRole('status').filter({hasText:'confounded with Control factor 3'}).waitFor();
  await setup.getByLabel('Inner array',{exact:true}).selectOption('L4');
  await setup.getByLabel('Number of control factors',{exact:true}).selectOption('2');
  await setup.getByLabel('Design type',{exact:true}).selectOption('dynamic');
  await setup.getByLabel('Outer noise array',{exact:true}).selectOption('L4');
  await setup.getByLabel('Planned reference signal',{exact:true}).fill('0');
  await setup.getByRole('checkbox',{name:'Randomize measurement rows'}).uncheck();
  await setup.getByText('48 measurement rows · 4 inner runs per replicate',{exact:true}).waitFor();
  await setup.getByRole('button',{name:'Create Taguchi worksheet',exact:true}).press('Enter');
  await ui.getByText('Worksheets (1)',{exact:true}).waitFor();
  // The worksheet is listed before its rows arrive.
  await ui.locator('#pe-body [data-pe-position="47"][data-pe-column="9"]').waitFor({state:'attached'});
  const values=await ui.locator('#pe-body').evaluate(node=>{
   const fetch=(row,column)=>Number(node.querySelector('[data-pe-position="'+row+'"][data-pe-column="'+column+'"]').textContent);
   return Array.from({length:48},(_,i)=>fetch(i,9)*(1+fetch(i,6)+fetch(i,7)+i%5/20)+(fetch(i,8)===1?.35:-.35));
  });
  await ui.locator('#pe-body [data-pe-position="0"][data-pe-column="10"]').click();
  // A new worksheet opens on its rows; the paste form is in the tools.
  const showTools=ui.getByRole('button',{name:'Show worksheet tools',exact:true});
  if(await showTools.isVisible())await showTools.click();
  const paste=ui.locator('#pe-paste');
  await paste.locator('summary').click();await paste.locator('textarea').fill(values.join('\n'));
  await paste.getByRole('button',{name:'Apply paste',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#pe-pin').textContent.includes('v2'));
  await command('Analyze Taguchi Design');
  assert.equal(await analysis.getByLabel('Design type',{exact:true}).inputValue(),'dynamic');
  await analysis.getByLabel('Dynamic slope reference',{exact:true}).selectOption('fixed');
  assert.equal(await analysis.getByLabel('Reference signal',{exact:true}).inputValue(),'0');
  await analysis.getByLabel('Reference response',{exact:true}).fill('0');
  await analysis.getByLabel('Confidence level (%)',{exact:true}).fill('91');
  await analysis.getByRole('button',{name:'Create Taguchi Analysis',exact:true}).click();
  const ranked=result.getByRole('table',{name:'Response table · Slope',exact:true});
  const chart=result.getByRole('region',{name:'Taguchi Analysis chart',exact:true});
  await ranked.waitFor({timeout:12000}).catch(async error=>{
   const status=(await analysis.locator('[role="status"]').allTextContents()).join(' ');
   const report=await ui.evaluate(node=>[...node.querySelectorAll('#pp-result-document > h3, #pp-result-document [role="status"], #pp-result-document caption, #pp-command-status, .pp-shell-pane-status, [role="tab"][aria-selected="true"]')]
    .map(item=>item.textContent.trim()).join('\n'));
   throw new Error('Taguchi fit failed: '+[status,report,...pageErrors].join('\n'),{cause:error});
  });
  await chart.getByText('Taguchi main effects',{exact:true}).waitFor();
  const rankedBefore=await ranked.textContent();
  const editor=result.getByRole('complementary',{name:'Edit Analyze Taguchi Design',exact:true});
  await result.getByRole('button',{name:'Edit analysis',exact:true}).click();
  await editor.getByLabel('Taguchi view',{exact:true}).selectOption('interactions');
  await editor.getByLabel('Prediction levels (separate with |)',{exact:true}).fill('2 | 2');
  const confirmation='0, 0.5\n0, -0.5\n1, 5\n1, 6\n2, 10\n2, 11';
  await editor.getByLabel('Independent confirmation measurements',{exact:true}).fill(confirmation);
  await editor.getByRole('button',{name:'Apply changes',exact:true}).click();
  await editor.waitFor({state:'hidden'});await chart.getByText('Taguchi interaction effects',{exact:true}).waitFor();
  const predictions=result.getByRole('table',{name:'Prediction and independent confirmation',exact:true});
  const recorded=await predictions.textContent();
  await result.getByRole('button',{name:'Create confirmation worksheet',exact:true}).click();
  await ui.getByText('Worksheets (2)',{exact:true}).waitFor();
  await result.getByText('Export chart',{exact:true}).click();
  await result.getByLabel('Export format',{exact:true}).selectOption('csv');
  const [download]=await Promise.all([page.waitForEvent('download'),result.getByRole('button',{name:'Download',exact:true}).click()]);
  assert.equal(download.suggestedFilename(),'doe-taguchi.csv');
  assert.match(await readFile(await download.path(),'utf8'),/Independent confirmation observations/);
  const enable=async()=>{await ui.locator('#wp-consent-check').check();await ui.locator('#wp-enable').click();};
  await toolbar.getByRole('button',{name:'Open',exact:true}).click();
  await ui.locator('#wp-name').fill('Taguchi reference');await enable();
  await toolbar.getByRole('button',{name:'Save',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
  await toolbar.getByRole('button',{name:'New',exact:true}).click();await enable();
  await ui.getByText('Actions for Taguchi reference',{exact:true}).click();
  await ui.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
  await page.waitForFunction(()=>/Project restored[.]|Project operation failed[.]/.test(document.getElementById('wp-status').textContent));
  assert.match(await ui.locator('#wp-status').textContent(),/Project restored[.]/,await ui.locator('#wp-error').textContent());
  const close=ui.getByRole('button',{name:'Close all windows',exact:true});
  if(await close.isVisible())await close.press('Enter');
  await chart.getByText('Taguchi interaction effects',{exact:true}).waitFor();
  assert.equal(await ranked.textContent(),rankedBefore);
  assert.equal(await predictions.textContent(),recorded);
  await result.getByRole('button',{name:'Edit analysis',exact:true}).click();
  assert.equal(await editor.getByLabel('Taguchi view',{exact:true}).inputValue(),'interactions');
  assert.equal(await editor.getByLabel('Dynamic slope reference',{exact:true}).inputValue(),'fixed');
  assert.equal(await editor.getByLabel('Confidence level (%)',{exact:true}).inputValue(),'91');
  assert.equal(await editor.getByLabel('Independent confirmation measurements',{exact:true}).inputValue(),confirmation);
  await editor.getByRole('button',{name:'Discard changes',exact:true}).click();
  await ui.getByRole('tab',{name:'Taguchi experiment',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#pe-pin').textContent.includes('Taguchi experiment'));
  await command(taguchiDesign);
  await setup.getByRole('button',{name:'Load selected Taguchi design',exact:true}).click();
  assert.equal(await setup.getByLabel('Design type',{exact:true}).inputValue(),'dynamic');
  assert.equal(await setup.getByLabel('Outer noise array',{exact:true}).inputValue(),'L4');
  await setup.getByText('48 measurement rows · 4 inner runs per replicate',{exact:true}).waitFor();
 }finally{await page.close();}
}
