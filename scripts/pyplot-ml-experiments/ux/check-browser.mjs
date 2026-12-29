// Checks the prototype in a real browser. Usage: node check-browser.mjs [folder for screenshots]
// Set AXE_PATH to axe.min.js to include the accessibility scan.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {startPreview} from './preview.mjs';

const shots=process.argv[2],preview=await startPreview(),origin=new URL(preview.url).origin;
const browser=await chromium.launch(process.env.PYPLOT_CHROMIUM_CHANNEL?{channel:process.env.PYPLOT_CHROMIUM_CHANNEL}:{});
const axe=process.env.AXE_PATH?await readFile(process.env.AXE_PATH,'utf8'):null;
const errors=[];
async function open(width,height,options={}){
 const page=await browser.newPage({viewport:{width,height},...options});
 page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
 page.on('pageerror',error=>errors.push(error.message));
 page.on('request',request=>{if(!request.url().startsWith(origin))errors.push('Outside request: '+request.url());});
 await page.goto(preview.url);await page.locator('.ml-lanes').waitFor();return page;
}
const names=(page,lane)=>page.locator(`[data-lane=${lane}] .ml-open strong`).allTextContents();
const focused=page=>page.evaluate(()=>document.activeElement?.dataset.key);
async function overflow(page){return page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);}
try{
 // Keyboard only: reorder, remove, undo, add, tune.
 const page=await open(1280,900);
 await page.locator('[data-lane=numeric] .ml-open').first().focus();
 await page.keyboard.press('Alt+ArrowDown');
 assert.deepEqual(await names(page,'numeric'),['Standardize','Fill missing values']);
 assert.equal(await focused(page),'open-step-1','Focus must follow the step that moved');
 await page.waitForFunction(()=>document.getElementById('ml-say').textContent.includes('step 2 of 2'));
 await page.keyboard.press('Delete');
 assert.deepEqual(await names(page,'numeric'),['Standardize']);
 assert.ok(await page.getByText('Fix: Ridge regression cannot use blanks').count());
 await page.keyboard.press('Control+z');await page.keyboard.press('Control+z');
 assert.deepEqual(await names(page,'numeric'),['Fill missing values','Standardize']);
 await page.locator('[data-key=add-features]').selectOption('pca');
 await page.locator('[data-key=put-features]').focus();await page.keyboard.press('Enter');
 assert.deepEqual(await names(page,'features'),['Combine into components (PCA)']);
 assert.ok((await focused(page)).startsWith('open-'));
 // Dragging works inside a lane and is refused across lanes.
 await page.locator('[data-lane=numeric] .ml-grip').first().dragTo(page.locator('[data-lane=numeric] .ml-card').nth(1),{targetPosition:{x:60,y:50}});
 assert.deepEqual(await names(page,'numeric'),['Standardize','Fill missing values']);
 await page.locator('[data-lane=numeric] .ml-grip').first().dragTo(page.locator('[data-lane=category] .ml-card').first());
 assert.deepEqual(await names(page,'category'),['Fill missing categories','One column per category']);
 assert.equal(await page.locator('.ml-dragging,[data-drop],.ml-refuse').count(),0);
 await page.close();
 // Settings: duplicate, edit, a bad value, reset and close, with focus kept.
 const set=await open(1280,900);
 await set.locator('[data-key=add-numeric]').selectOption('polynomial');await set.locator('[data-key=put-numeric]').click();
 const id=(await focused(set)).slice(5);
 await set.locator('[data-key=set-degree]').fill('2.5');await set.keyboard.press('Tab');
 assert.ok(await set.getByText('Fix: Highest power must be a whole number').isVisible());
 await set.locator(`[data-key=copy-${id}]`).focus();await set.keyboard.press('Enter');
 assert.equal(await set.getByText('Fix: Highest power must be a whole number').count(),2);
 assert.ok((await focused(set)).startsWith('open-')&&await focused(set)!=='open-'+id);
 await set.keyboard.press('Delete');await set.locator(`[data-key=open-${id}]`).focus();
 if(!await set.locator('[data-key=reset]').count())await set.keyboard.press('Enter');
 await set.locator('[data-key=reset]').focus();await set.keyboard.press('Enter');
 assert.equal(await set.getByText('Highest power must be').count(),0);assert.equal(await focused(set),'reset');
 await set.locator('[data-key=close]').focus();await set.keyboard.press('Enter');assert.equal(await focused(set),'open-'+id);
 await set.close();
 // Problems lead back to the step that needs fixing.
 const fix=await open(1280,900);
 await fix.locator('[data-lane=category] [aria-label="Remove One column per category"]').click();
 await fix.locator('[data-key=section-run]').click();
 assert.ok(await fix.locator('[data-key=run]').isDisabled());
 await fix.locator('[data-key=fix-0]').click();assert.ok(await fix.locator('.ml-lanes').isVisible());
 await fix.close();
 // A spent final test survives an edit and undo.
 const test=await open(1280,900);
 await test.locator('[data-key=section-results]').click();await test.locator('[data-key=phase]').selectOption('selected');
 await test.locator('[data-key=ask-spend]').click();await test.locator('[data-key=spend]').click();
 await test.locator('[data-key=section-build]').click();await test.locator('[data-key=add-model]').selectOption('forest');
 await test.locator('[data-key=section-results]').click();
 assert.equal(await test.locator('[data-key=phase]').inputValue(),'stale');assert.ok(await test.getByText('experiment 1 already used these held-back rows').isVisible());
 await test.locator('[data-key=undo]').click();assert.ok(await test.getByText('Experiment 1 already used its final test').isVisible());
 assert.equal(await test.locator('[data-key=phase]').inputValue(),'used');
 await test.locator('[data-key=phase]').selectOption('selected');
 assert.equal(await test.locator('[data-key=phase]').inputValue(),'used','A used final test must not look unused');
 await test.locator('[data-key=redo]').click();assert.ok(await test.getByText('Final tests used: experiment 1').isVisible());
 // Opening a recipe refuses bad ones, keeps the record of used tests, and gives back what was saved.
 await test.locator('[data-key=result-Reproducibility]').click();
 const recipe=test.locator('[data-key=recipe]'),saved=await recipe.inputValue();
 await recipe.fill(saved.replace('"folds": 5','"folds": 2.5'));await test.locator('[data-key=recipe-open]').click();
 assert.ok(await test.getByText('Folds must be a whole number').isVisible());
 await recipe.fill(saved.replace('"seed": 1','"seed": 42'));await test.locator('[data-key=recipe-open]').click();
 assert.match(await recipe.inputValue(),/"seed": 42/);assert.ok(await test.getByText('Final tests used: experiment 1').isVisible());
 for(const phase of ['none','running','failed']){await test.locator('[data-key=phase]').selectOption(phase);assert.ok(await test.getByText('Final tests used: experiment 1').isVisible());}
 await test.close();
 // Every section, both themes, three widths.
 for(const [width,height,name] of [[1280,900,'desktop'],[390,844,'phone'],[320,700,'small']]){
  const view=await open(width,height,name==='desktop'?{}:{hasTouch:true,isMobile:true});
  for(const theme of ['light','dark']){
   await view.locator('[data-key=section-data]').click();await view.locator('[data-key=role-cast]').selectOption('time');
   if(theme==='dark')await view.locator('[data-key=theme]').click();
   for(const section of ['data','validation','build','run','results']){
    await view.locator('[data-key=section-'+section+']').click();
    if(section==='build'){await view.locator('[data-lane=model] .ml-open').click();if(await view.locator('aside').count()!==1)throw Error('Settings must show once');}
    if(section==='validation')await view.locator('[data-key=split-grouped-ordered]').check();
    if(section==='results')await view.locator('[data-key=phase]').selectOption('selected');
    assert.ok(await overflow(view)<=0,`${section} is wider than the ${width}px screen`);
    if(axe){
     await view.evaluate(axe);
     const found=await view.evaluate(()=>axe.run(document,{runOnly:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}).then(result=>result.violations.map(item=>item.id+': '+item.nodes.slice(0,2).map(node=>node.html.slice(0,120)).join(' | '))));
     assert.deepEqual(found,[],`${name} ${theme} ${section}`);
    }
    if(shots)await view.screenshot({path:join(shots,`${name}-${theme}-${section}.png`),fullPage:true});
    if(section==='build')await view.locator('[data-lane=model] .ml-open').click();
   }
  }
  await view.close();
 }
 assert.deepEqual(errors,[]);
 console.log('Prototype browser checks passed'+(axe?', including the accessibility scan.':'. The accessibility scan was skipped.'));
}finally{await browser.close();await preview.close();}
