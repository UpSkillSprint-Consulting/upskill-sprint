// Checks the prototype in a real browser. Usage: node check-browser.mjs [folder for screenshots]
// Set AXE_PATH to axe.min.js to include the accessibility scan.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {extname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';

const root=fileURLToPath(new URL('../../../',import.meta.url)),shots=process.argv[2];
const types={'.html':'text/html','.css':'text/css','.mjs':'text/javascript'};
const server=createServer(async(request,response)=>{
 const path=new URL(request.url,'http://localhost').pathname;
 if(!/^\/(?:scripts\/pyplot-ml-experiments\/ux\/[\w.-]+|pyplot\/application\.css)$/.test(path))return response.writeHead(404).end();
 try{const body=await readFile(join(root,path));response.writeHead(200,{'Content-Type':types[extname(path)]??'text/plain'}).end(body);}catch{response.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port,browser=await chromium.launch(process.env.PYPLOT_CHROMIUM_CHANNEL?{channel:process.env.PYPLOT_CHROMIUM_CHANNEL}:{});
const axe=process.env.AXE_PATH?await readFile(process.env.AXE_PATH,'utf8'):null;
const errors=[];
async function open(width,height,options={}){
 const page=await browser.newPage({viewport:{width,height},...options});
 page.on('pageerror',error=>errors.push(error.message));
 page.on('request',request=>{if(!request.url().startsWith(origin))errors.push('Outside request: '+request.url());});
 await page.goto(origin+'/scripts/pyplot-ml-experiments/ux/index.html');await page.locator('.ml-lanes').waitFor();return page;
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
}finally{await browser.close();server.close();}
