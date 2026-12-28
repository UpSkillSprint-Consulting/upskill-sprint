// Distribution Shadowing: the shifts, the numbers and wording made from them, and the tool itself.
const test=require('node:test'),assert=require('node:assert/strict');
const {JSDOM}=require('jsdom');
const load=name=>import('../pyplot/core/'+name+'.mjs');
const near=(actual,expected,tolerance=1e-9)=>assert.ok(Math.abs(actual-expected)<=tolerance,actual+' is not '+expected);
const steel=async()=>(await load('probability-distributions')).createProbabilityModel('normal',[450,15]);

test('one tail moves the mean to the place where exactly the target falls outside',async()=>{
 const {solveShadow}=await load('distribution-shadow'),model=await steel(),limits={lower:420,upper:490,target:.05};
 const [left]=solveShadow(model,{...limits,tail:'lower'}).solutions,[right]=solveShadow(model,{...limits,tail:'upper'}).solutions;
 near(left.mean,444.672804,1e-6);near(left.shift,-5.327196,1e-6);near(left.tails.below,.05);near(left.tails.above,.00125633,1e-8);near(left.tails.yield,.94874367,1e-8);
 near(right.mean,465.327196,1e-6);near(right.tails.above,.05);near(right.tails.below+right.tails.above,right.tails.total);
 near(solveShadow(model,{tail:'lower',target:.05,lower:420,upper:null}).solutions[0].shift,left.shift);
});
test('combined tails give every shift, and a target out of reach gives the best one there is',async()=>{
 const {solveShadow,pickSolution}=await load('distribution-shadow'),model=await steel(),solve=target=>solveShadow(model,{tail:'combined',target,lower:420,upper:490});
 const {solutions,minimum}=solve(.05);assert.equal(solutions.length,2);
 near(solutions[0].shift,-5.134546,1e-6);near(solutions[1].shift,15.134546,1e-6);for(const {tails} of solutions)near(tails.total,.05);
 near(minimum.mean,455,1e-5);near(minimum.share,.0196306573,1e-9);
 assert.equal(pickSolution(solutions,'nearest'),solutions[0]);assert.equal(pickSolution(solutions,'2'),solutions[1]);assert.equal(pickSolution(solutions,'5'),solutions[0]);
 assert.deepEqual(solve(.01).solutions,[]);assert.equal(solve(minimum.share).solutions.length,1,'the turning point is one shift');
 const single=solveShadow(model,{tail:'combined',target:.05,lower:null,upper:490});assert.equal(single.solutions.length,1);near(single.solutions[0].tails.above,.05);
});
test('every continuous distribution keeps its spread, and reaches single and combined targets',async()=>{
 const {canShadow,modelMoments,shiftModel,solveShadow}=await load('distribution-shadow'),{createProbabilityModel,DISTRIBUTION_CATALOG,probabilityQuantile}=await load('probability-distributions');
 const first={'loglogistic':5,'loglogistic-3':5,weibull:2,gamma:3};let count=0;
 for(const {id,parameters} of DISTRIBUTION_CATALOG.filter(item=>canShadow(item.id))){
  count++;
  const model=createProbabilityModel(id,parameters.map((item,i)=>i===0&&first[id]?first[id]:item.value)),q=p=>probabilityQuantile(model,p),{mean,sd}=modelMoments(model);
  if(id==='cauchy')assert.ok(Number.isNaN(mean));
  else{
   // The same moments, summed over the quantiles.
   let sum=0,squares=0;for(let i=0;i<4000;i++){const x=q((i+.5)/4000);sum+=x;squares+=x*x;}
   sum/=4000;near(mean,sum,.002*Math.max(1,sd));near(sd,Math.sqrt(squares/4000-sum*sum),.03*sd);
  }
  for(const tail of ['lower','upper','combined']){
   const {solutions}=solveShadow(model,{tail,target:.2,lower:q(.1),upper:q(.95)});assert.ok(solutions.length,id+' '+tail);
   for(const {shift,tails} of solutions){
    near(tail==='lower'?tails.below:tail==='upper'?tails.above:tails.total,.2,1e-8);
    const moved=shiftModel(model,shift);near(moved.cdf(q(.3)+shift),.3,1e-8);
   }
  }
 }
 assert.equal(count,22);
});
test('a curve with two peaks can have more than two shifts',async()=>{
 const {solveShadow}=await load('distribution-shadow'),{createProbabilityModel}=await load('probability-distributions');
 const {solutions}=solveShadow(createProbabilityModel('beta',[.4,.4]),{tail:'combined',target:.65,lower:.3,upper:.7});
 assert.equal(solutions.length,4);for(const {tails} of solutions)near(tails.total,.65);
});
test('requests that cannot be answered say why',async()=>{
 const {solveShadow}=await load('distribution-shadow'),{createProbabilityModel}=await load('probability-distributions'),model=await steel(),ok={tail:'lower',target:.05,lower:420,upper:490};
 for(const [change,reason] of [[{target:0},/above 0%/],[{target:1},/below 100%/],[{target:NaN},/target nonconformance/],[{lower:null,upper:null},/lower or an upper/],[{lower:490,upper:420},/less than/],
  [{lower:null},/needs a lower/],[{tail:'upper',upper:null},/needs an upper/]])assert.throws(()=>solveShadow(model,{...ok,...change}),reason);
 assert.throws(()=>solveShadow(createProbabilityModel('poisson',[4]),ok),/continuous distribution/);
});
test('the chart, table and sentence come from one solution',async()=>{
 const {solveShadow}=await load('distribution-shadow'),{shadowFigure,shadowMessage,percent,percentCell,signed}=await load('distribution-shadow-view'),model=await steel();
 const points=[410,430,440,450,450,455,460,470,480,495],sample={points,n:10},base={model,sample,lower:420,upper:490,tail:'lower',target:.05};
 const plan=solveShadow(model,base),solution=plan.solutions[0];
 const look={showShadow:true,showOriginal:true,showHistogram:true,bins:null,dash:'dash',width:3,originalWidth:2,opacity:.1},colors={original:'#126d8a',shadow:'#c26a00',rejected:'#c0362c',limit:'#c0362c',histogram:'#6b7f99'};
 const draw=(more={},style={})=>shadowFigure({...base,solution,name:'Yield <MPa>',look:{...look,...style},colors,width:900,xaxis:{},yaxis:{},...more});
 const {traces,layout,summary}=draw(),names=traces.filter(item=>item.showlegend!==false).map(item=>item.name);
 assert.deepEqual(names,['Histogram','Nonconforming','Original fit (Normal)','Original mean 450.00','Distribution shadow','Shifted mean 444.67']);
 const [bars]=traces;near(bars.y.reduce((sum,y,i)=>sum+y*bars.width[i],0),1);assert.equal(bars.customdata.reduce((sum,[,count])=>sum+count,0),10);
 assert.equal(layout.xaxis.title.text,'Yield &lt;MPa&gt;');assert.deepEqual(layout.shapes.map(item=>item.x0),[420,490]);
 assert.match(layout.annotations[0].text,/LSL 420.*Data 10% · Shadow 5%/);assert.match(layout.annotations[1].text,/USL 490.*Data 10% · Shadow 0\.13%/);
 const red=traces.filter(item=>item.name==='Nonconforming');assert.equal(red[0].x.at(-1),420,'the red part ends exactly at the limit');assert.equal(red[1].x[0],490);
 const row=name=>summary.rows.find(item=>item.name===name).items;
 near(row('Below LSL (%)')[0],.1);near(row('Below LSL (%)')[1],.0227501,1e-7);near(row('Below LSL (%)')[2],.05);near(row('Standard deviation')[2],15);assert.deepEqual(row('Mean').map(value=>Number(value.toFixed(2))),[454,450,444.67]);
 assert.equal(shadowMessage({...base,...plan,solution,summary}),'Move the mean from 450.00 to 444.67 (−5.33, left) for 5% below the LSL. Expected: 5.13% nonconforming in total and 94.87% yield.');
 assert.deepEqual(draw({},{showShadow:false,showHistogram:false}).traces.map(item=>item.name),['Nonconforming','Nonconforming','Original fit (Normal)','Original mean 450.00']);
 const poor=solveShadow(model,{...base,tail:'combined',target:.01}),none=draw({solution:null});
 assert.ok(!none.traces.some(item=>/shadow|Shifted/i.test(item.name)));assert.match(shadowMessage({...base,...poor,tail:'combined',target:.01,solution:null,summary:none.summary}),/^No shift puts 1% outside the limits\. The smallest total this spread allows is 1\.9631%, with the mean at 455\.00\./);
 assert.deepEqual([percent(.00001),percent(0),percent(1),percentCell(.05),percentCell(NaN),signed(-5.327,2),signed(.0001,2)],['<0.01','0','100','5.00','—','−5.33','0.00']);
});
test('saved settings are checked, and charts from before the feature still open',async()=>{
 const {normalizeProbabilityResult,SHADOW_DEFAULTS,probabilityTitle}=await load('probability-result-contract'),{view,recorded,run,set}=await tool();
 set('Analysis mode','shadow');set('Measurement or calculation column','wall');set('Lower specification limit','9');await run(()=>recorded.length);
 const [saved]=recorded,change=settings=>({...saved,settings:{...saved.settings,...settings}});
 assert.deepEqual(normalizeProbabilityResult(saved),saved);assert.equal(saved.showSummary,true,'the numbers are shown');
 for(const wrong of [{shadowTarget:'0'},{shadowTarget:'100'},{shadowTarget:''},{shadowTail:'both'},{shadowSolution:'7'},{shadowColor:'red'},{shadowBins:'2.5'},{shadowOpacity:'2'},{showShadow:'yes'},{specLower:''},{measure:''}])
  assert.throws(()=>normalizeProbabilityResult(change(wrong)),undefined,JSON.stringify(wrong));
 const old=change({mode:'observed'});for(const key of Object.keys(SHADOW_DEFAULTS))delete old.settings[key];
 const {settings}=normalizeProbabilityResult(old);assert.deepEqual(Object.fromEntries(Object.keys(SHADOW_DEFAULTS).map(key=>[key,settings[key]])),{...SHADOW_DEFAULTS});
 assert.equal(probabilityTitle(saved,'Wall'),'Distribution Shadowing · Wall');assert.equal(probabilityTitle(change({label:' Mine '}),'Wall'),'Mine');view.show('closed');
});

// The tool with a worksheet of 200 rows. As a setup window it records; with `host` it draws, as in Results.
async function tool({host=false,wrong=false}={}){
 const {createProbabilityWorkspace}=await load('probability-workspace'),{probabilityQuantile}=await load('probability-distributions'),model=await steel();
 const {window}=new JSDOM('<!doctype html><section id="pp-probability-distributions"></section><section id="host"></section>',{url:'https://example.test/pyplot/'}),{document}=window;
 const charts=[],recorded=[],changes=[],registered=[],values=Array.from({length:200},(_,i)=>wrong?i:probabilityQuantile(model,(i+.5)/200)),append=document.head.append.bind(document.head);
 window.Plotly={version:'3.3.1',react:async(_plot,traces,layout)=>charts.push({traces,layout}),purge(){}};
 document.head.append=(...items)=>{append(...items);for(const item of items)if(item.tagName==='SCRIPT')queueMicrotask(()=>item.onload());};
 const columns=[{id:'wall',name:'Yield strength (MPa)',type:'number'}],dataset={id:'sheet',version:1,rowCount:200,columns};
 const api={range:async()=>({datasetId:'sheet',version:1,offset:0,columns:[{column:columns[0],values}]}),register:async input=>registered.push(input)};
 const view=createProbabilityWorkspace({document,api,authorize:async()=>()=>true,...(host?{host:document.getElementById('host'),onChange:(request,name)=>changes.push([request,name])}:{onRecord:request=>recorded.push(request)})});
 view.show('ready');if(host)view.adopt(dataset);else view.open(dataset);
 const control=label=>view.root.querySelector('[aria-label="'+label+'"]');
 const set=(label,value)=>{const input=control(label);if(typeof value==='boolean')input.checked=value;else input.value=value;input.dispatchEvent(new window.Event('change',{bubbles:true}));};
 const until=async done=>{for(let i=0;i<400&&!done();i++)await new Promise(resolve=>setTimeout(resolve,5));assert.ok(done(),view.root.querySelector('p[role=status]').textContent);};
 const run=done=>{view.root.querySelector('form').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));return until(done);};
 return {window,document,view,dataset,charts,recorded,changes,registered,control,set,run,until,status:()=>view.root.querySelector('p[role=status]').textContent};
}
const seen=node=>{for(let item=node;item;item=item.parentElement)if(item.hidden)return false;return true;};
test('the setup window asks only for what the simulation needs, and corrects a target out of reach',async()=>{
 const x=await tool();assert.equal(seen(x.control('Target tail')),false);
 x.set('Distribution','poisson');x.set('Analysis mode','shadow');
 assert.equal(x.control('Distribution').value,'normal','a discrete distribution cannot slide');assert.ok([...x.control('Distribution').options].find(item=>item.value==='poisson').disabled);
 for(const label of ['Target tail','Target nonconformance (%)','Lower specification limit','Measurement or calculation column','Fit distribution A from the active worksheet','Shadow color','Shadow line style','Shadow line width','Shadow fill opacity (0 to 1)','Show distribution shadow'])assert.ok(seen(x.control(label)),label);
 for(const label of ['Calculation','Input values','Input source','Group by','Empirical confidence level','Mean'])assert.equal(seen(x.control(label)),false,label);
 assert.equal(x.control('Fit distribution A from the active worksheet').checked,true);assert.equal(x.control('Target nonconformance (%)').value,'5');
 await x.run(()=>/Choose the measurement column/.test(x.status()));x.set('Measurement or calculation column','wall');
 await x.run(()=>/lower or an upper specification limit/.test(x.status()));x.set('Lower specification limit','420');x.set('Upper specification limit','490');
 x.set('Target tail','combined');x.set('Target nonconformance (%)','1');await x.run(()=>/^No shift puts 1% outside/.test(x.status()));assert.equal(x.recorded.length,0);
 x.set('Target nonconformance (%)','5');await x.run(()=>x.recorded.length===1);assert.equal(x.recorded[0].settings.shadowTail,'combined');assert.equal(x.charts.length,0);
 x.set('Fit distribution A from the active worksheet',false);assert.ok(seen(x.control('Mean')),'without a fit the parameters are typed');
 x.set('Analysis mode','single');assert.equal(seen(x.control('Target tail')),false);assert.ok(seen(x.control('Calculation')));assert.equal([...x.control('Distribution').options].some(item=>item.disabled),false);
});
test('in Results the choice of shift, the target and the looks redraw at once, without touching the data',async()=>{
 const setup=await tool();for(const [label,value] of [['Analysis mode','shadow'],['Measurement or calculation column','wall'],['Lower specification limit','420'],['Upper specification limit','490'],['Target tail','combined']])setup.set(label,value);
 await setup.run(()=>setup.recorded.length);
 const x=await tool({host:true});assert.equal(await x.view.restore(setup.recorded[0],x.dataset),true,x.status());
 const cells=name=>[...x.view.root.querySelectorAll('.pp-probability-summary:not(.pp-curve-parameters) tr')].find(row=>row.cells[0].textContent===name)?.cells,shown=()=>x.charts.at(-1).traces.find(item=>/^Shifted mean/.test(item.name))?.name;
 assert.match(x.status(),/2 shifts reach this target/);const pick=x.control('Shift to show');assert.ok(seen(pick));assert.equal(pick.options.length,3);
 assert.equal(cells('Standard deviation')[2].textContent,cells('Standard deviation')[3].textContent);assert.equal(cells('Total nonconformance (%)')[3].textContent,'5.00');
 const left=shown();x.set('Shift to show','2');await x.until(()=>shown()!==left);assert.match(x.status(),/right/);assert.equal(x.changes.at(-1)[0].settings.shadowSolution,'2','the choice is saved');
 const again=await tool({host:true});await again.view.restore(x.changes.at(-1)[0],again.dataset);assert.equal(again.control('Shift to show').value,'2');assert.match(again.status(),/right/);
 x.view.edit();x.set('Target tail','lower');await x.until(()=>/below the LSL/.test(x.status()));assert.equal(seen(pick),false,'one tail has one answer');
 const slider=x.control('Target slider');slider.value='12';slider.dispatchEvent(new x.window.Event('input',{bubbles:true}));await x.until(()=>/for 12% below/.test(x.status()));assert.equal(x.control('Target nonconformance (%)').value,'12');
 x.set('Upper specification limit','500');await x.until(()=>x.charts.at(-1).layout.shapes[1].x0===500);
 x.set('Shadow line style','dot');x.set('Shadow color','#112233');await x.until(()=>{const line=x.charts.at(-1).traces.find(item=>item.name==='Distribution shadow').line;return line.dash==='dot'&&line.color==='#112233';});
 x.set('Target tail','combined');x.set('Target nonconformance (%)','0.1');await x.until(()=>/^No shift/.test(x.status()));assert.equal(shown(),undefined,'the data and the fit stay');assert.equal(cells('Mean')[3].textContent,'—');
 [...x.view.root.querySelectorAll('button')].find(item=>item.textContent==='Discard changes').click();await x.until(()=>/2 shifts/.test(x.status()));
 [...x.view.root.querySelectorAll('button')].find(item=>item.textContent==='Save results to new worksheet').click();await x.until(()=>x.registered.length);
 assert.deepEqual(x.registered[0].columns.map(item=>item.name),['Statistic','Observed data','Original fit','Shadow']);assert.equal(x.registered[0].source.parentDatasetId,'sheet');assert.equal(x.dataset.version,1);
});
test('a worksheet column in the other modes is fitted, not looked up on a standard curve',async()=>{
 const x=await tool();x.set('Input source','column');assert.equal(x.control('Fit distribution A from the active worksheet').checked,true);assert.equal(seen(x.control('Mean')),false);
 x.set('Measurement or calculation column','wall');await x.run(()=>x.recorded.length===1);
 const y=await tool({host:true});assert.equal(await y.view.restore(x.recorded[0],y.dataset),true,y.status());
 assert.match(y.status(),/^200 calculations\. Distribution A is fitted to Yield strength \(MPa\): mean 450, standard deviation 14\.9\d*\.$/);
 const [data,curve]=y.charts.at(-1).traces;assert.equal(data.name,'Data');assert.equal(data.type,'bar');assert.ok(curve.x[0]>390&&curve.x.at(-1)<510,'the chart is where the data are');
 x.set('Fit distribution A from the active worksheet',false);assert.ok(seen(x.control('Mean')));await x.run(()=>x.recorded.length===2);
 await y.view.restore(x.recorded[1],y.dataset);assert.match(y.status(),/The curve uses the parameters you entered, not a fit to the column\./);
 const {normalizeProbabilityResult,SHADOW_DEFAULTS}=await load('probability-result-contract'),old=structuredClone(x.recorded[0]);for(const key of Object.keys(SHADOW_DEFAULTS))delete old.settings[key];
 assert.equal(normalizeProbabilityResult(old).settings.fit,false,'an older chart keeps its numbers');
 for(const mode of ['vary','compare'])assert.equal(normalizeProbabilityResult({...old,settings:{...old.settings,mode}}).settings.fit,false,'an older '+mode+' chart keeps its numbers');
});
test('Vary parameters draws the column, fits A and starts B from the fit',async()=>{
 const x=await tool(),B=label=>[...x.view.root.querySelectorAll('[aria-label="'+label+'"]')][1];
 x.set('Analysis mode','vary');x.set('Calculation','left');x.set('Input source','column');assert.equal(x.control('Fit distribution A from the active worksheet').checked,true);
 x.set('Measurement or calculation column','wall');await x.until(()=>B('Mean').value==='450');assert.match(B('Standard deviation').value,/^14\.9/);assert.equal(seen(x.control('Mean')),false);assert.ok(seen(B('Mean')));
 assert.match(x.view.root.textContent,/Distribution B starts from the same values/);
 B('Mean').value='460';B('Mean').dispatchEvent(new x.window.Event('change',{bubbles:true}));await x.run(()=>x.recorded.length===1);
 const y=await tool({host:true});assert.equal(await y.view.restore(x.recorded[0],y.dataset),true,y.status());
 const {traces,layout}=y.charts.at(-1);assert.deepEqual(traces.map(item=>item.name),['Data','Normal A','Normal B'],'no single cutoff is shaded');assert.equal(layout.xaxis.title.text,'Yield strength (MPa)');
 near(traces[0].y.reduce((sum,value,i)=>sum+value*traces[0].width[i],0),1);
 const top=trace=>trace.x[trace.y.indexOf(Math.max(...trace.y))];near(top(traces[1]),450,.5);near(top(traces[2]),460,.5);
 assert.match(y.status(),/Distribution A is fitted to Yield strength \(MPa\): mean 450, .*Distribution B uses the parameters you entered: mean 460,/);
 y.set('Chart scale','cdf');y.set('Show histogram',false);await y.until(()=>y.charts.at(-1).traces.length===2);
 // Typed at once after the column, the calculation waits for B's starting values.
 const z=await tool();z.set('Analysis mode','vary');z.set('Input source','column');z.set('Measurement or calculation column','wall');await z.run(()=>z.recorded.length===1);assert.equal(z.recorded[0].models[1].parameters[0],'450');
});
test('Compare fits both, and inverse probabilities do not treat probabilities as measurements',async()=>{
 const x=await tool(),y=await tool({host:true}),families=[...x.view.root.querySelectorAll('[aria-label="Distribution"]')];
 x.set('Analysis mode','compare');x.set('Input source','column');x.set('Measurement or calculation column','wall');families[1].value='weibull';families[1].dispatchEvent(new x.window.Event('change',{bubbles:true}));
 assert.ok(x.control('Fit both distributions to the worksheet column').checked);await x.run(()=>x.recorded.length===1);
 await y.view.restore(x.recorded[0],y.dataset);assert.match(y.status(),/Distribution A is fitted to .*Distribution B is fitted to/);assert.deepEqual(y.charts.at(-1).traces.map(item=>item.name),['Data','Normal A','Weibull B']);
 assert.ok(y.charts.at(-1).traces[2].x[0]>300,'the axis stays around the data');assert.equal(y.charts.at(-1).layout.yaxis.tickformat,'.3~g');
 y.view.edit();y.set('Chart scale','cdf');y.view.root.querySelector('form').dispatchEvent(new y.window.Event('submit',{bubbles:true,cancelable:true}));
 await y.until(()=>y.charts.at(-1).traces[0].line?.shape==='hv');assert.equal(y.charts.at(-1).traces[0].name,'Data');
 x.set('Calculation','quantile');assert.equal(seen(x.control('Fit both distributions to the worksheet column')??x.control('Fit distribution A from the active worksheet')),false);assert.equal(seen(x.control('Show histogram')),false);assert.ok(seen(x.control('Mean')));
});
test('every curve lists what is needed to draw it again, with its mean and standard deviation',async()=>{
 const {curveMoments,curveParameterTables}=await load('probability-parameters'),{DISTRIBUTION_CATALOG,createProbabilityModel,probabilityQuantile}=await load('probability-distributions');
 for(const {id,parameters} of DISTRIBUTION_CATALOG){
  const model=createProbabilityModel(id,parameters.map(({value})=>value),[[1,.25],[4,.75]]),{mean,sd}=curveMoments(model);
  if(model.discrete){
   const top=Math.min(400,probabilityQuantile(model,1-1e-13)),xs=model.points??Array.from({length:top-model.low+1},(_,i)=>model.low+i),sum=f=>xs.reduce((total,x)=>total+f(x)*model.pdf(x),0);
   near(mean,sum(x=>x),1e-6);near(sd,Math.sqrt(sum(x=>(x-mean)**2)),1e-5);
  }
  const [table,values]=curveParameterTables({curves:[{name:'A',model}]}),names=table.rows.map(([name])=>name);
  for(const {label} of parameters)assert.ok(names.includes(label),id+' '+label);
  assert.deepEqual(names.slice(-2),['Mean','Standard deviation']);assert.equal(Boolean(values),id==='custom-discrete');
  if(values)assert.deepEqual(values.rows,[[1,.25],[4,.75]]);
 }
 const cell=(table,name,column=1)=>table.rows.find(row=>row[0]===name)[column];
 // A slid curve can be drawn from its row too: the mean moves, or a threshold appears.
 const [normal]=curveParameterTables({curves:[{name:'Shadow',model:createProbabilityModel('normal',[10,2]),shift:-3}]});assert.equal(cell(normal,'Mean'),7);assert.equal(cell(normal,'Source'),'Shifted');
 const weibull=createProbabilityModel('weibull',[2,5]),[slid]=curveParameterTables({curves:[{name:'Shadow',model:weibull,shift:-3}]});
 assert.equal(cell(slid,'Threshold'),-3);near(createProbabilityModel('weibull-3',[cell(slid,'Shape'),cell(slid,'Scale'),cell(slid,'Threshold')]).cdf(1),weibull.cdf(4),1e-12);
 assert.equal(cell(curveParameterTables({curves:[{name:'A',model:createProbabilityModel('cauchy',[0,1])}]})[0],'Mean'),'Not finite');
});
test('the parameter table shows under the chart and copies as a table',async()=>{
 const x=await tool(),y=await tool({host:true});x.set('Analysis mode','compare');x.set('Mean','5');await x.run(()=>x.recorded.length===1);await y.view.restore(x.recorded[0],y.dataset);
 const panel=y.view.root.querySelector('.pp-curve-parameters'),rows=()=>[...panel.querySelectorAll('tr')].map(row=>[...row.cells].map(cell=>cell.textContent));
 assert.ok(seen(panel));assert.deepEqual(rows(),[['Parameter','Normal A','Normal B'],['Distribution','Normal','Normal'],['Source','Entered','Entered'],['Mean','5','0'],['Standard deviation','1','1']]);
 let written='';Object.defineProperty(y.window.navigator,'clipboard',{configurable:true,value:{writeText:async value=>{written=value;}}});
 [...panel.querySelectorAll('button')].find(button=>button.textContent==='Copy table').click();await y.until(()=>/^Copied/.test(panel.querySelector('[role=status]').textContent));
 assert.match(written,/Parameter\tNormal A\tNormal B\n/);assert.match(written,/\nMean\t5\t0\nStandard deviation\t1\t1\n/);
 x.set('Input source','column');x.set('Measurement or calculation column','wall');await x.run(()=>x.recorded.length===2);await y.view.restore(x.recorded[1],y.dataset);
 assert.deepEqual(rows()[0],['Parameter','Data','Normal A','Normal B']);assert.deepEqual(rows()[2],['Source','Worksheet','Fitted to the data','Fitted to the data']);assert.equal(rows()[3][1],'200');
 const [,own,fitted]=rows().find(([name])=>name==='Standard deviation');assert.equal(own,fitted);
});
test('no Probability Distributions chart comes without its parameter table',async()=>{
 const x=await tool(),y=await tool({host:true}),{DISTRIBUTION_CATALOG}=await load('probability-distributions'),panel=()=>y.view.root.querySelector('.pp-curve-parameters');
 let count=0;
 const draw=async what=>{
  await x.run(()=>x.recorded.length===count+1);assert.equal(await y.view.restore(x.recorded[count++],y.dataset),true,what+': '+y.status());
  const table=panel().querySelector('table');assert.ok(seen(panel())&&table,what+' has no table');
  return [...table.rows].map(row=>[...row.cells].map(cell=>cell.textContent));
 };
 const options=name=>[...x.control(name).options].map(({value})=>value);
 // Every calculation, typed and from a column, in each mode with curves.
 for(const mode of ['single','vary','compare'])for(const operation of options('Calculation')){
  x.set('Analysis mode',mode);x.set('Input source','constant');x.set('Calculation',operation);x.set('Input values','0.2');if(['between','outside'].includes(operation))x.set('Upper cutoff','0.9');
  const rows=await draw(mode+' '+operation);assert.equal(rows[0].length,mode==='single'?2:3);assert.ok(rows.some(([name])=>name==='Mean')&&rows.some(([name])=>name==='Standard deviation'));
 }
 x.set('Calculation','left');x.set('Input source','column');x.set('Measurement or calculation column','wall');
 for(const mode of ['single','vary','compare']){x.set('Analysis mode',mode);assert.equal((await draw(mode+' column'))[0][1],'Data');}
 x.set('Input source','constant');
 for(const mode of options('Analysis mode').filter(value=>!['single','vary','compare','shadow'].includes(value))){
  x.set('Analysis mode',mode);const rows=await draw(mode);assert.ok(rows.flat().includes('Mean'),mode);
 }
 // Every distribution, with every parameter it takes.
 x.set('Analysis mode','single');
 for(const {id,parameters} of DISTRIBUTION_CATALOG){
  if(id==='custom-discrete')continue;
  x.set('Distribution',id);const names=(await draw(id)).map(([name])=>name);for(const {label} of parameters)assert.ok(names.includes(label),id+' '+label);
 }
 x.set('Distribution','normal');x.set('Analysis mode','shadow');x.set('Lower specification limit','420');x.set('Upper specification limit','490');
 assert.deepEqual((await draw('shadow'))[0],['Parameter','Data','Original fit','Shadow']);
});
