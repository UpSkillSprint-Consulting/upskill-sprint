import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parseIsoDate} from '../../pyplot/core/temporal.mjs';

export async function checkImr(browser,origin){
 const page=await browser.newPage({viewport:{width:1440,height:1000}});
 page.setDefaultTimeout(20000);
 try{
  const source=await readFile(new URL('../../pyplot/core/workspace-navigation.mjs',import.meta.url),'utf8');
  const before='2026-11-08',after='2026-11-09';
  const sample=Array.from({length:32},(_,index)=>[parseIsoDate(index<12||index>=24?before:after),index===28?30:10+(index%3)*.15,true]);
  const body=source.replace("{name:'Shift',type:'text'}","{name:'Phase date',type:'date'}")
   .replace("[['Day',10.06,true],['Night',9.95,true],['Day',10.12,false],['Night',null,null]]",JSON.stringify(sample));
  assert.notEqual(body,source);
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.fallback():route.abort());
  await page.route('**/pyplot/core/workspace-navigation.mjs',route=>route.fulfill({contentType:'text/javascript',body}));
  await page.addInitScript(()=>{
   const user={id:'synthetic-imr-admin'};
   window.UpskillAuth={getUser:()=>user,isConfigured:()=>true,onChange:listener=>listener(user),
    getClient:()=>({rpc:async()=>({data:'administrator'})})};
  });
  await page.goto(origin+'/pyplot/');
  const member=page.locator('#pyplot-member'),toolbar=member.locator('.pp-shell-toolbar');
  const menu=label=>member.locator('.pp-shell-menubar summary').filter({hasText:new RegExp('^'+label+'$')});
  const close=member.getByRole('button',{name:'Close all windows',exact:true});
  await menu('Data').click();
  await member.getByRole('link',{name:'Datasets',exact:true}).click();
  await member.locator('#dm-sample').click();
  await member.getByText('Worksheets (1)',{exact:true}).waitFor();
  await close.press('Enter');
  await menu('Stat').click();
  await member.locator('.pp-shell-menubar summary').filter({hasText:/^Control Charts$/}).click();
  await member.locator('.pp-shell-menubar summary').filter({hasText:/^Variable Chart$/}).press('ArrowRight');
  await member.getByRole('button',{name:'I-MR Chart',exact:true}).filter({visible:true}).first().click();
  const setup=member.locator('#pp-i-mr');
  await setup.getByLabel('Stage column',{exact:true}).selectOption({label:'Phase date'});
  const stageStart=setup.getByLabel('Start a new stage',{exact:true});
  const chooseDate=async(label,date)=>{
   const picker=setup.getByLabel(label,{exact:true});
   assert.equal(await picker.getAttribute('type'),'date');
   // Set the calendar selection without Playwright's synthetic focus on WebKit's native date segments.
   await picker.evaluate((input,value)=>{
    input.value=value;
    input.dispatchEvent(new Event('input',{bubbles:true}));
    input.dispatchEvent(new Event('change',{bubbles:true}));
   },date);
  };
  await stageStart.selectOption('first');
  await chooseDate('Stage start date or time',after);
  await setup.getByRole('button',{name:'Add stage start date or time',exact:true}).click();
  assert.equal(await setup.getByLabel(/^Stage start values/).inputValue(),after);
  await stageStart.selectOption('change');
  await setup.getByText('Moving range and historical parameters',{exact:true}).click();
  await setup.getByLabel('Historical mean',{exact:true}).fill('10');
  await setup.getByLabel('Historical sigma',{exact:true}).fill('.3');
  const historical=setup.getByLabel(/^Historical stage overrides/);
  await chooseDate('Historical override stage date or time',before);
  await setup.getByRole('button',{name:'Add historical override stage date or time',exact:true}).click();
  assert.match(await historical.inputValue(),new RegExp('^'+before));
  await historical.fill(before+' | 10 | .3 | 1\n'+before+' | 10.2 | .4 | 25');
  await setup.getByText('Individuals rules',{exact:true}).click();
  const individual=setup.locator('details').filter({has:page.getByText('Individuals rules',{exact:true})});
  const test2=individual.getByLabel('Test 2 · Points on one side of the center line',{exact:true});
  const threshold=setup.getByLabel('Individuals rules test 2 threshold',{exact:true});
  await test2.check();
  await threshold.fill('7');
  await setup.getByRole('button',{name:'Create I-MR Chart',exact:true}).click();
  await setup.getByText('I-MR Chart opened in Results.',{exact:true}).waitFor({state:'attached'});
  await setup.waitFor({state:'hidden'});
  const result=member.locator('#pp-result-document'),chart=result.locator('.pp-imr-result'),plot=chart.locator('.pp-imr-canvas');
  await plot.locator('.modebar').waitFor();
  assert.equal(await plot.evaluate(el=>el._fullLayout.yaxis2.title.text),'Moving range');
  await chart.getByText(/Special-cause signals ·/).click();
  await chart.getByRole('button',{name:'MR · Row 29 · Tests 1'}).click();
  const selected=chart.getByRole('region',{name:'Selected observation'});
  await selected.getByRole('button',{name:'Worksheet row 28',exact:true}).click();
  await member.locator('#pp-explorer').getByText('28',{exact:true}).first().waitFor();
  await result.getByRole('button',{name:'Graph Options',exact:true}).click();
  const options=member.locator('#pp-result-graph-options');
  const revealGraphLayout=async()=>{
   const summary=options.getByText('I-MR panels and guides',{exact:true});
   if(!await summary.evaluate(el=>el.parentElement.open))await summary.click();
  };
  await revealGraphLayout();
  await options.getByLabel('I-MR Panel layout',{exact:true}).selectOption('side');
  await options.getByLabel('I-MR Control limit color (hex, blank for theme)',{exact:true}).fill('#a33467');
  await member.locator('#pp-result-inspector').getByRole('button',{name:'Apply graph options',exact:true}).click();
  await plot.locator('.modebar').waitFor();
  assert.equal(await plot.evaluate(el=>el._fullLayout.xaxis2.matches),'x');
  await member.locator('#pp-result-inspector').getByRole('button',{name:'Close Graph Options',exact:true}).click();
  await result.getByText('Chart size',{exact:true}).click();
  await result.getByLabel('Width (px)',{exact:true}).fill('840');
  await result.getByLabel('Height (px)',{exact:true}).fill('560');
  await result.getByRole('button',{name:'Apply size',exact:true}).click();
  await result.getByLabel('Lock aspect ratio',{exact:true}).check();
  const handle=result.getByRole('button',{name:'Resize chart',exact:true});
  await handle.press('ArrowRight');
  const dimension=()=>plot.evaluate(el=>[el._fullLayout.width,el._fullLayout.height]);
  await page.waitForFunction(el=>document.querySelector(el)?._fullLayout?.width>840,'.pp-imr-canvas');
  const size=await dimension();
  assert.ok(Math.abs(size[0]/size[1]-1.5)<.01);
  await chart.getByRole('button',{name:'Store in worksheet',exact:true}).click();
  await member.getByText('Worksheets (2)',{exact:true}).waitFor();
  const editor=result.getByRole('complementary',{name:'Edit I-MR Chart',exact:true});
  const openEditor=async()=>{
   await result.getByRole('button',{name:'Edit analysis',exact:true}).click();
   await editor.getByRole('button',{name:'Apply changes',exact:true}).waitFor();
  };
  const reveal=async label=>{
   const details=setup.locator('details').filter({has:page.getByText(label,{exact:true})});
   if(!await details.evaluate(el=>el.open))await details.locator('summary').click();
  };
  await openEditor();
  await reveal('Control limits and display bounds');
  const extended=setup.getByLabel('Extended limits',{exact:true});
  await extended.selectOption('between-within');
  await setup.getByLabel('Additional sigma guides',{exact:true}).fill('1 2');
  await reveal('Row inclusion and estimation');
  await setup.getByLabel('Rows to estimate limits',{exact:true}).selectOption('omit');
  await setup.getByLabel('Baseline worksheet rows',{exact:true}).fill('1:12');
  assert.ok(await test2.isDisabled());
  await editor.getByRole('button',{name:'Apply changes',exact:true}).click();
  await editor.waitFor({state:'hidden'});
  await plot.locator('.modebar').waitFor();
  await chart.getByText(/2026-11-08 \(worksheet row 1\)\. Showing standard Individuals limits/).waitFor();
  await result.getByRole('button',{name:'Graph Options',exact:true}).click();
  await revealGraphLayout();
  await options.getByLabel('I-MR Panel layout',{exact:true}).selectOption('separate');
  await member.locator('#pp-result-inspector').getByRole('button',{name:'Apply graph options',exact:true}).click();
  await member.locator('#pp-result-inspector').getByRole('button',{name:'Close Graph Options',exact:true}).click();
  const individuals=chart.getByRole('region',{name:'Individuals chart',exact:true});
  const movingRange=chart.getByRole('region',{name:'Moving Range chart',exact:true});
  async function checkSeparate(){
   await individuals.locator('.modebar').waitFor();
   await movingRange.locator('.modebar').waitFor();
   for(const [figure,kind] of [[individuals,'i'],[movingRange,'mr']]){
    const axes=await figure.evaluate(el=>({single:!el._fullLayout.yaxis2,types:[...new Set(el.data.map(trace=>trace.meta))],
     size:[el._fullLayout.width,el._fullLayout.height],range:el._fullLayout.xaxis.range}));
    assert.ok(axes.single);
    assert.deepEqual(axes.types,[kind]);
    assert.deepEqual(axes.size,size);
    assert.ok(axes.range.length===2);
   }
  }
  await checkSeparate();
  const enable=async()=>{
   await member.locator('#wp-consent-check').check();
   await member.locator('#wp-enable').click();
  };
  const name='I-MR browser sample';
  await toolbar.getByRole('button',{name:'Open',exact:true}).click();
  await member.locator('#wp-name').fill(name);await enable();
  await toolbar.getByRole('button',{name:'Save',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
  await toolbar.getByRole('button',{name:'New',exact:true}).click();await enable();
  await member.getByText('Actions for '+name,{exact:true}).click();
  await member.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-status').textContent.includes('Project restored.'));
  await close.press('Enter');
  await checkSeparate();
  await chart.getByText(/2026-11-08 \(worksheet row 1\)\. Showing standard Individuals limits/).waitFor();
  assert.ok(await individuals.evaluate(el=>el.layout.shapes.some(shape=>shape.line?.color==='#a33467')));
  assert.ok(await movingRange.evaluate(el=>el.layout.shapes.some(shape=>shape.line?.color==='#a33467')));
  await openEditor();
  assert.equal(await setup.getByLabel('Historical sigma',{exact:true}).inputValue(),'0.3');
  assert.equal(await setup.getByLabel('Stage column',{exact:true}).locator('option:checked').textContent(),'Phase date');
  assert.equal(await historical.inputValue(),before+' | 10 | 0.3 | 1\n'+before+' | 10.2 | 0.4 | 25');
  assert.equal(await extended.inputValue(),'between-within');
  assert.equal(await setup.getByLabel('Additional sigma guides',{exact:true}).inputValue(),'1 2');
  assert.ok(await test2.isDisabled());
  await reveal('Control limits and display bounds');
  await extended.selectOption('off');
  await reveal('Individuals rules');
  assert.ok(await test2.isChecked());
  assert.ok(await test2.isEnabled());
  assert.equal(await threshold.inputValue(),'7');
  await editor.getByRole('button',{name:'Apply changes',exact:true}).click();
  await editor.waitFor({state:'hidden'});
 }finally{await page.close();}
}
