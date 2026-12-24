import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

export async function checkScatterMatrix(browser,origin){
  const page=await browser.newPage({viewport:{width:1440,height:920}});
  page.setDefaultTimeout(20000);
  try{
    const source=await readFile(new URL('../../pyplot/core/workspace-navigation.mjs',import.meta.url),'utf8');
    const rows=Array.from({length:36},(_,i)=>[
      ['Setosa','Versicolor','Virginica'][Math.floor(i/12)],4+i/9,i%3>0,2+(i*7%9)/8,1+i/8+(i%4)/5,.2+i/15,
    ]);
    const sample=source.replace("{name:'Passed',type:'boolean'}",
      "{name:'Passed',type:'boolean'},{name:'Sepal Width (cm)',type:'number'},{name:'Petal Length (cm)',type:'number'},{name:'Petal Width (cm)',type:'number'}")
      .replace("[['Day',10.06,true],['Night',9.95,true],['Day',10.12,false],['Night',null,null]]",JSON.stringify(rows));
    assert.notEqual(sample,source);
    await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.fallback():route.abort());
    await page.route('**/pyplot/core/workspace-navigation.mjs',route=>route.fulfill({contentType:'text/javascript',body:sample}));
    await page.addInitScript(()=>{
      const user={id:'synthetic-matrix-admin'};
      window.UpskillAuth={getUser:()=>user,isConfigured:()=>true,onChange:listener=>listener(user),
        getClient:()=>({rpc:async()=>({data:'administrator'})})};
    });
    await page.goto(origin+'/pyplot/');
    const ui=page.locator('#pyplot-member'),toolbar=ui.locator('.pp-shell-toolbar');
    const close=ui.getByRole('button',{name:'Close all windows',exact:true});
    const menu=name=>ui.locator('.pp-shell-menubar summary').filter({hasText:new RegExp('^'+name+'$')});
    await menu('Data').click();
    await ui.getByRole('link',{name:'Datasets',exact:true}).click();
    await ui.locator('#dm-sample').click();
    await ui.getByText('Worksheets (1)',{exact:true}).waitFor();
    await close.press('Enter');
    const graph=menu('Graph');await graph.click();
    const family=graph.locator('..').locator('summary').filter({hasText:/^Relationship Analysis$/});
    await family.click();
    await family.locator('..').getByRole('button',{name:'Scatter Matrix',exact:true}).click();
    const setup=ui.locator('#pp-scatter-matrix');
    for(const name of ['Diameter (mm)','Sepal Width (cm)','Petal Length (cm)','Petal Width (cm)']){
      await setup.getByRole('checkbox',{name,exact:true}).check();
    }
    await setup.locator('select').nth(1).selectOption({label:'Shift'});
    await setup.getByText('Extra tooltip columns (up to four)',{exact:true}).click();
    await setup.getByRole('checkbox',{name:'Passed',exact:true}).check();
    await setup.getByRole('button',{name:'Create Scatter Matrix',exact:true}).click();
    await setup.getByText('Scatter Matrix opened in Results.',{exact:true}).waitFor({state:'attached'});
    await setup.waitFor({state:'hidden'});

    const result=ui.locator('#pp-result-document');
    const panel=(r,c)=>result.locator('[data-row="'+r+'"][data-column="'+c+'"]');
    const expectPanel=(r,c,type)=>result.locator('[data-row="'+r+'"][data-column="'+c+'"][data-panel-type="'+type+'"]').waitFor();
    await expectPanel(0,1,'correlation');
    await expectPanel(1,0,'points');
    await expectPanel(0,0,'density');
    await result.getByText('Chart size',{exact:true}).click();
    const chart=result.getByRole('region',{name:'Scatter Matrix chart'});
    const matrix=chart.locator('svg');
    const chartWidth=result.getByLabel('Width (px)',{exact:true});
    const chartHeight=result.getByLabel('Height (px)',{exact:true});
    const plotCell=panel(1,0).locator(':scope > rect');
    await chartWidth.fill('620');
    await chartHeight.fill('440');
    await result.getByRole('button',{name:'Apply size',exact:true}).click();
    await result.locator('[data-chart-legend] text[font-weight=bold] > title').filter({hasText:/^Shift$/}).waitFor({state:'attached'});
    assert.deepEqual(await chart.evaluate(region=>[region.offsetWidth,region.offsetHeight]),[620,440]);
    await page.waitForFunction(svg=>{
      const {width,height}=svg.viewBox.baseVal;
      return Math.abs(svg.width.baseVal.value-width*Math.max(100/160,Math.min(620/width,440/height)))<.1;
    },await matrix.elementHandle());
    const originalWidth=(await plotCell.boundingBox()).width;
    await result.getByLabel('Lock aspect ratio',{exact:true}).check();
    const resize=result.getByRole('button',{name:'Resize chart'});
    await resize.scrollIntoViewIfNeeded();
    const corner=await resize.boundingBox();
    await page.mouse.move(corner.x+corner.width/2,corner.y+corner.height/2);
    await page.mouse.down();
    await page.mouse.move(corner.x+corner.width/2+155,corner.y+corner.height/2+110,{steps:5});
    await page.mouse.up();
    assert.deepEqual(await chart.evaluate(region=>[region.offsetWidth,region.offsetHeight]),[775,550]);
    await page.waitForFunction(({cell,originalWidth})=>cell.getBoundingClientRect().width>originalWidth*1.15,
      {cell:await plotCell.elementHandle(),originalWidth});
    const panelSize=await plotCell.boundingBox();
    assert.ok(Math.abs(panelSize.width-panelSize.height)<1,'Resize preserves square panels');
    await result.getByLabel('Scale (%)',{exact:true}).fill('110');
    await result.getByRole('button',{name:'Scale chart',exact:true}).click();
    assert.deepEqual(await chart.evaluate(region=>[region.offsetWidth,region.offsetHeight]),[853,605]);
    const marker=panel(1,0).locator('path[opacity]').first();
    await marker.evaluate(path=>{
      const [,x,y]=path.getAttribute('d').match(/^M([\d.]+) ([\d.]+)/);
      const point=new DOMPoint(Number(x)+2,Number(y)).matrixTransform(path.getScreenCTM());
      path.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:point.x,clientY:point.y}));
    });
    assert.match(await result.locator('.pp-scatter-matrix-tooltip').textContent(),/Row .*Passed = /);
    assert.match(await result.locator('svg[aria-label^="Scatter Matrix for"]').textContent(),/Setosa.*Versicolor.*Virginica/s);
    await result.getByRole('button',{name:'Graph Options',exact:true}).click();
    const inspector=ui.getByRole('complementary',{name:'Graph Options'});
    await inspector.getByText('Scatter Matrix panels and style',{exact:true}).click();
    const preset=inspector.getByLabel('Matrix layout preset',{exact:true});
    const apply=inspector.getByRole('button',{name:'Apply graph options',exact:true});
    await preset.selectOption('curves');await apply.click();
    await expectPanel(0,1,'points');await expectPanel(0,0,'density');
    await preset.selectOption('histograms');await apply.click();
    await expectPanel(0,1,'points');await expectPanel(0,0,'histogram');
    await preset.selectOption('normal');await apply.click();
    await expectPanel(0,1,'points');await expectPanel(0,0,'normal');
    assert.equal(await panel(0,0).locator('[data-normal-fit]').count(),3);
    await preset.selectOption('fits');
    const diagonal=inspector.getByLabel('Diagonal',{exact:true});
    await diagonal.selectOption('box-histogram');
    await inspector.getByLabel('Fit intervals',{exact:true}).selectOption('both');
    await inspector.getByLabel('Fit scope',{exact:true}).selectOption('group');
    await inspector.getByLabel('Correlation labels',{exact:true}).selectOption('both');
    assert.equal(await inspector.getByLabel('Include fit bands in auto range',{exact:true}).isChecked(),true);
    await inspector.getByLabel('Setosa color',{exact:true}).fill('#bb3261');
    await inspector.getByLabel('Histogram bins',{exact:true}).selectOption('8');
    await inspector.getByLabel('Histogram scale',{exact:true}).selectOption('percent');
    await inspector.getByLabel('Density smoothing',{exact:true}).fill('1.4');
    const firstVariable=inspector.getByRole('group',{name:'Diameter (mm)',exact:true});
    await firstVariable.getByLabel('Minimum',{exact:true}).fill('3');
    await firstVariable.getByLabel('Maximum',{exact:true}).fill('9');
    await firstVariable.getByLabel('Reference value',{exact:true}).fill('5');
    await apply.click();
    await expectPanel(1,0,'fit');await expectPanel(0,0,'box-histogram');
    assert.ok(await panel(1,0).locator('path[fill-opacity="0.19"]').count());
    assert.ok(await panel(1,0).locator('path[fill="#bb3261"]').count());
    assert.equal(await panel(0,1).locator('[data-correlation-scope="pooled"]').count(),1);
    assert.equal(await panel(0,1).locator('[data-correlation-scope="group"]').count(),3);
    await result.getByRole('button',{name:'Show data summary',exact:true}).click();
    assert.equal(await result.getByRole('table',{name:'Pearson correlation pairs'}).locator('tbody tr').count(),6);
    await result.locator('summary').filter({hasText:/^Export chart$/}).click();
    const format=result.getByRole('combobox',{name:'Export format'});
    await format.selectOption('svg');
    const [svg]=await Promise.all([page.waitForEvent('download'),result.getByRole('button',{name:'Download',exact:true}).click()]);
    const svgText=await readFile(await svg.path(),'utf8');
    assert.match(svgText,/Scatter Matrix for/);
    assert.match(svgText,/<title>Shift<\/title>/);
    assert.match(svgText,/data-matrix-diagonal-layer="box"/);
    assert.equal(Number(svgText.match(/<svg[^>]*\swidth="(\d+)"/)[1]),Math.round((await matrix.boundingBox()).width));
    assert.equal(svg.suggestedFilename(),'scatter-matrix.svg');
    await inspector.getByRole('button',{name:'Close Graph Options',exact:true}).click();

    const diagonalOptions=[
      ['box-histogram',['histogram','box']],['box',['box']],['violin',['violin']],
      ['ecdf',['ecdf']],['rug',['rug']],['box-violin',['violin','box']],
      ['box-density',['density','box']],['box-ecdf',['ecdf','box']],['box-normal',['normal','box']],
      ['violin-histogram',['histogram','violin']],['density-rug',['density','rug']],
    ];
    const tabs=ui.getByRole('tab',{name:/^Scatter Matrix/});
    const captured=new Map();
    async function captureDiagonal(option,expected){
      await expectPanel(0,0,option);
      const snapshots=[];
      for(let variable=0;variable<4;variable++){
        const layers=await panel(variable,variable).locator('[data-matrix-diagonal-layer]').evaluateAll(nodes=>
          nodes.map(node=>({type:node.dataset.matrixDiagonalLayer,
            coloredMarks:node.querySelectorAll('[fill="#bb3261"],[stroke="#bb3261"]').length,
            markup:node.innerHTML})));
        assert.deepEqual(layers.map(layer=>layer.type),expected);
        assert.ok(layers.every(layer=>layer.coloredMarks>0),option+' preserves the custom group color on every diagonal');
        snapshots.push(layers.map(layer=>layer.markup));
      }
      return snapshots;
    }
    for(const [index,[option,layers]] of diagonalOptions.entries()){
      if(index){
        await tabs.first().click();
        const duplicate=result.getByRole('button',{name:'Duplicate result',exact:true});
        if(!await duplicate.isVisible())await result.getByText('More result actions',{exact:true}).click();
        await duplicate.click();
        await result.getByRole('button',{name:'Graph Options',exact:true}).click();
        if(!await diagonal.isVisible())await inspector.getByText('Scatter Matrix panels and style',{exact:true}).click();
        await diagonal.selectOption(option);
        await apply.click();
        await inspector.getByRole('button',{name:'Close Graph Options',exact:true}).click();
      }
      captured.set(option,await captureDiagonal(option,layers));
    }
    await tabs.first().click();

    const enable=async()=>{
      await ui.locator('#wp-consent-check').check();await ui.locator('#wp-enable').click();
    };
    const workspace='Scatter Matrix browser sample';
    await toolbar.getByRole('button',{name:'Open',exact:true}).click();
    await ui.locator('#wp-name').fill(workspace);
    await enable();
    await toolbar.getByRole('button',{name:'Save',exact:true}).click();
    await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
    await toolbar.getByRole('button',{name:'New',exact:true}).click();
    await enable();
    await ui.getByText('Actions for '+workspace,{exact:true}).click();
    await ui.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
    await page.waitForFunction(()=>document.getElementById('wp-status').textContent.includes('Workspace restored.'));
    await close.press('Enter');
    await expectPanel(1,0,'fit');
    assert.equal(await tabs.count(),diagonalOptions.length);
    for(const [index,[option,layers]] of diagonalOptions.entries()){
      await tabs.nth(index).click();
      assert.deepEqual(await captureDiagonal(option,layers),captured.get(option),option+' renders identically after reopening');
    }
    await tabs.first().click();
    assert.equal(await chartWidth.inputValue(),'853');
    assert.equal(await chartHeight.inputValue(),'605');
    assert.equal(await result.getByLabel('Lock aspect ratio',{exact:true}).isChecked(),true);
    assert.ok(await panel(1,0).locator('path[fill-opacity="0.19"]').count());
    await result.getByRole('button',{name:'Graph Options',exact:true}).click();
    if(!await diagonal.isVisible())await inspector.getByText('Scatter Matrix panels and style',{exact:true}).click();
    assert.equal(await diagonal.inputValue(),'box-histogram');
    assert.equal(await inspector.getByLabel('Histogram bins',{exact:true}).inputValue(),'8');
    assert.equal(await inspector.getByLabel('Histogram scale',{exact:true}).inputValue(),'percent');
    assert.equal(await inspector.getByLabel('Density smoothing',{exact:true}).inputValue(),'1.4');
    assert.equal(await inspector.getByLabel('Setosa color',{exact:true}).inputValue(),'#bb3261');
    for(const [label,value] of [['Minimum','3'],['Maximum','9'],['Reference value','5']])
      assert.equal(await firstVariable.getByLabel(label,{exact:true}).inputValue(),value);
    await inspector.getByRole('button',{name:'Close Graph Options',exact:true}).click();
    await result.getByRole('button',{name:'Edit analysis',exact:true}).click();
    const editor=result.getByRole('complementary',{name:'Edit Scatter Matrix',exact:true});
    const applyEdit=editor.getByRole('button',{name:'Apply changes',exact:true});
    await applyEdit.waitFor();
    assert.equal(await setup.getByRole('group',{name:'Available numeric variables'})
      .getByRole('checkbox',{name:'Petal Width (cm)',exact:true}).isChecked(),true);
    assert.equal(await setup.getByRole('combobox',{name:/^Group by/}).locator('option:checked').textContent(),'Shift');
    await applyEdit.click();
    await editor.waitFor({state:'hidden'});
    await expectPanel(1,0,'fit');
    assert.ok(await panel(1,0).locator('path[fill="#bb3261"]').count());
    await result.getByRole('button',{name:'Reset to automatic',exact:true}).click();
    assert.equal(await chart.evaluate(region=>region.closest('.pp-chart-canvas').hasAttribute('data-pp-sized')),false);
  }finally{await page.close();}
}
