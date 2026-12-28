import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const sample="[['Day',10.06,true],['Night',9.95,true],['Day',10.12,false],['Night',null,null]]";
const wall=[9.52,9.48,null,9.55,'NA',9.50,12.80,9.47,9.50,8.10];

export async function checkCleanColumn(browser,origin){
 const source=(await readFile(new URL('../../pyplot/core/workspace-navigation.mjs',import.meta.url),'utf8'));
 assert.ok(source.includes(sample)&&source.includes("name:'Diameter (mm)'"),'The baseline sample fixture changed');
 const body=source.replace(sample,JSON.stringify(wall.map((value,index)=>['H'+(index+1),value,true]))).replace("name:'Shift'","name:'Heat'").replace("name:'Diameter (mm)'","name:'Wall'");
 const page=await browser.newPage({viewport:{width:1440,height:920}});
 page.setDefaultTimeout(20000);
 // PYPLOT_CLEAN_SHOTS names a folder for pictures of the list, the window and the coloured cells.
 const shot=name=>process.env.PYPLOT_CLEAN_SHOTS?page.screenshot({path:process.env.PYPLOT_CLEAN_SHOTS+'/'+browser.browserType().name()+'-'+name+'.png'}):null;
 try{
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.fallback():route.abort());
  await page.route('**/pyplot/core/workspace-navigation.mjs',route=>route.fulfill({contentType:'text/javascript',body}));
  await page.addInitScript(()=>{
   const user={id:'synthetic-clean-administrator'};
   window.UpskillAuth={getUser:()=>user,isConfigured:()=>true,onChange:listener=>listener(user),getClient:()=>({rpc:async()=>({data:'administrator'})})};
  });
  await page.goto(origin+'/pyplot/',{waitUntil:'commit'});
  await page.locator('.pp-shell-menubar summary').filter({hasText:/^Data$/}).click();
  await page.getByRole('link',{name:'Datasets',exact:true}).click();
  await page.locator('#dm-sample').click();
  await page.locator('#pe-body [data-pe-row="0"]').waitFor();
  await page.getByRole('button',{name:'Close all windows',exact:true}).press('Enter');

  const heading=name=>page.locator('#pe-head [data-pe-column-id]').filter({has:page.locator('.pp-sheet-name').filter({hasText:new RegExp('^'+name+'$')})});
  const menu=page.locator('.pp-worksheet-context:popover-open'),panel=page.locator('.pp-sheet-panel');
  const focused=()=>page.evaluate(()=>document.activeElement.textContent);
  const status=pattern=>page.waitForFunction(text=>new RegExp(text).test(document.querySelector('#pe-status').textContent),pattern.source);
  const preview=text=>page.waitForFunction(wanted=>document.querySelector('.pp-clean-preview')?.textContent.includes(wanted)&&!document.querySelector('.pp-sheet-clean [type=submit]').disabled,text);
  const marks=()=>page.locator('#pe-body .pp-clean-mark').evaluateAll(cells=>cells.map(cell=>[Number(cell.dataset.pePosition),Number(cell.dataset.peColumn),cell.dataset.mark,cell.textContent]));
  const marked=count=>page.waitForFunction(wanted=>document.querySelectorAll('#pe-body .pp-clean-mark').length===wanted,count);
  const fits=async locator=>{
   const box=await locator.boundingBox(),view=page.viewportSize();
   assert.ok(box.x>=0&&box.y>=0&&box.x+box.width<=view.width+.5&&box.y+box.height<=view.height+.5,'The window should fit on screen: '+JSON.stringify(box));
  };
  const openClean=async name=>{
   await heading(name).click({button:'right'});await menu.waitFor();
   await menu.getByRole('button',{name:'Clean ▸',exact:true}).click();
   await menu.getByRole('button',{name:'Winsorize…',exact:true}).waitFor();
  };

  // Quick stats: pointing at the item shows the numbers beside the menu, on top of the sheet. Another item hides them.
  const stats=menu.locator('.pp-quick-stats'),quick=menu.getByRole('button',{name:'Quick stats ▸',exact:true});
  await heading('Wall').click({button:'right'});await menu.waitFor();await quick.hover();
  await stats.getByRole('row',{name:'Mean 9.74',exact:true}).waitFor();
  assert.deepEqual(await stats.locator('td').allTextContents(),['9.74','9.5','1.330596','9.4775','9.5275','8.1','12.8','8','1','1']);
  await fits(stats);await shot('stats');
  assert.ok(await stats.evaluate(node=>{const box=node.getBoundingClientRect(),list=node.closest('.pp-worksheet-context').getBoundingClientRect();return (box.left>=list.right||box.right<=list.left)&&node.contains(document.elementFromPoint(box.left+box.width/2,box.top+box.height/2));}),'The numbers show beside the menu');
  await menu.getByRole('button',{name:'Duplicate column',exact:true}).hover();await stats.waitFor({state:'detached'});
  await page.keyboard.press('Escape');await menu.waitFor({state:'hidden'});
  // The list takes the place of the column menu, and the arrow keys move through it.
  await openClean('Wall');
  assert.deepEqual(await menu.locator('button:visible').allTextContents(),['‹ Back','Replace missing / NA…','Winsorize…','Truncate…']);
  assert.equal(await focused(),'Replace missing / NA…');
  await page.keyboard.press('ArrowDown');assert.equal(await focused(),'Winsorize…');
  await page.keyboard.press('ArrowUp');await fits(menu);await shot('list');
  await page.keyboard.press('Enter');await panel.waitFor();
  await preview('Found 1 blank cell and 1 NA text. The mean of 8 numbers is 9.74. 2 cells will change: row 3 (blank) → 9.74, row 5 NA → 9.74.');
  await fits(panel);await shot('window');
  const radio=await panel.getByRole('radio').first().boundingBox();assert.ok(radio.width<30,'A radio button keeps its own size');
  await panel.getByRole('button',{name:'OK',exact:true}).click();
  await status(/Filled 2 cells in the new column Wall clean\. Undo takes this back\./);await marked(2);
  const filled=await marks();assert.deepEqual(filled.map(([row,column,mark])=>[row,column,mark]),[[2,2,'filled'],[4,2,'filled']]);assert.match(filled[0][3],/^9\.74/);
  assert.equal(await page.locator('#pe-body .pp-clean-mark').first().getAttribute('aria-description'),'Filled in by Clean');

  await page.mouse.move(2,2);await shot('filled');

  // Limits, in the same column.
  await openClean('Wall clean');await menu.getByRole('button',{name:'Winsorize…',exact:true}).click();
  await panel.getByRole('radio',{name:'Actual values'}).check();
  await panel.getByLabel('Lower limit',{exact:true}).fill('9.4');await panel.getByLabel('Upper limit',{exact:true}).fill('9.6');
  await panel.getByRole('radio',{name:'This column'}).check();
  // The two cells filled with 9.74 are now above the limit as well.
  await preview('4 cells will change');await fits(panel);await shot('winsorize');
  await panel.getByRole('button',{name:'OK',exact:true}).click();
  await status(/Pulled 4 cells to a limit in Wall clean/);await marked(4);
  assert.deepEqual((await marks()).map(([row,,mark,text])=>[row,mark,Number(text)]),[[2,'limit',9.6],[4,'limit',9.6],[6,'limit',9.6],[9,'limit',9.4]]);
  await openClean('Wall');await menu.getByRole('button',{name:'Truncate…',exact:true}).click();
  await preview('percentile');await panel.getByRole('radio',{name:'This column'}).check();
  await panel.getByRole('button',{name:'OK',exact:true}).click();
  await status(/Removed 2 cells, leaving them blank/);await marked(6);
  await openClean('Heat');await page.keyboard.press('Escape');

  // Every tint differs from a plain cell and from the others, on both themes.
  await page.mouse.move(2,2);
  for(const theme of ['light','dark']){
   await page.evaluate(name=>{document.querySelector('#pyplot-member').closest('[data-theme]')?.setAttribute('data-theme',name);document.documentElement.dataset.theme=name;},theme);
   const look=await page.evaluate(()=>{
    const style=cell=>{const {backgroundColor,boxShadow}=getComputedStyle(cell);return [backgroundColor,boxShadow];};
    return {plain:style(document.querySelector('#pe-body td:not(.pp-clean-mark):not([aria-selected="true"])'))[0],limit:style(document.querySelector('[data-mark="limit"]')),removed:style(document.querySelector('[data-mark="removed"]'))};
   });
   assert.equal(new Set([look.plain,look.limit[0],look.removed[0]]).size,3,theme+': '+JSON.stringify(look));
   for(const [,edge] of [look.limit,look.removed])assert.equal(edge,'none',theme+': a plain tint, with no edge');
   await shot('cells-'+theme);
  }
  await page.evaluate(()=>{document.querySelector('#pyplot-member').closest('[data-theme]')?.setAttribute('data-theme','light');document.documentElement.dataset.theme='light';});

  // Undo in the toolbar takes back one Clean at a time.
  const undo=page.locator('.pp-shell-toolbar').getByRole('button',{name:/^Undo/});
  await undo.click();await marked(4);
  await undo.click();await marked(2);assert.deepEqual((await marks()).map(item=>item[2]),['filled','filled']);
  const names=()=>page.locator('#pe-head [data-pe-column-id] .pp-sheet-name').allTextContents();
  assert.ok((await names()).includes('Wall clean'));
  await page.setViewportSize({width:390,height:844});
  await openClean('Wall');await fits(menu);await shot('list-narrow');await menu.getByRole('button',{name:'Replace missing / NA…',exact:true}).click();
  await preview('9.74');await fits(panel);await shot('window-narrow');
  await panel.getByRole('button',{name:'Cancel',exact:true}).click();
  await page.locator('#pe-body .pp-clean-mark').first().scrollIntoViewIfNeeded();await shot('cells-narrow');
 }finally{await page.close();}
}
