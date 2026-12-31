const {test}=require('node:test'),assert=require('node:assert/strict'),{readFile,readdir}=require('node:fs/promises');
const {join}=require('node:path'),root=join(__dirname,'..'),read=path=>readFile(join(root,path),'utf8'),json=async path=>JSON.parse(await read(path));
const load=path=>import('../'+path),FOLDER='tests/fixtures/pyplot-reference/ml/foundation/',CORE='pyplot/core/';
let parts;
/** The real worker service with the ML operation added, as the separate worker entry does it. */
const all=()=>parts??=(async()=>{
 const [service,data,sheet,projection,split,config,planner,fixture]=await Promise.all([load(CORE+'worker-service.mjs'),load(CORE+'ml/integration/data-service.mjs'),load(FOLDER+'worksheet.mjs'),load(CORE+'ml/contracts/projection.mjs'),load(CORE+'ml/contracts/split-plan.mjs'),load(CORE+'ml/contracts/config.mjs'),load(CORE+'ml/splits/split-planner.mjs'),json('tests/fixtures/pyplot-reference/ml/runtime/ridge-probe.json')]);
 service.addWorkerOperation('mlData',data.createMLDataService);
 return {...service,...data,...sheet,...projection,...split,...config,...planner,fixture};
})();
const NO={kind:'ml-row-rules',schemaVersion:1,duplicates:null};
async function openStored(options){
 const lib=await all(),dispatch=lib.createWorkerService(),ask=async(...args)=>dispatch(...args),built=lib.buildWorksheet(lib.fixture,options),sheet=await lib.enterWorksheet(ask,built.input);
 return {...lib,ask,ml:(action,args,signal)=>ask('mlData',{action,...args},signal),sheet,built,config:lib.configFor(lib.fixture,sheet)};
}
/** A small worksheet of its own. `roles` and the rest use column names. */
async function openSmall(columns,rows,{task='regression',target='y',predictors,group=null,time=null,weight=null,split={},policies={},rules=NO,columnPatch}={}){
 const lib=await all(),dispatch=lib.createWorkerService(),ask=async(...args)=>dispatch(...args);
 let sheet=await ask('register',{input:{name:'Small',source:{kind:'manual'},columns,rows}});
 if(columnPatch)sheet=await columnPatch(ask,sheet);
 const id=Object.fromEntries(sheet.columns.map(column=>[column.name,column.id])),step=(name,method)=>({id:name,method,methodVersion:1,settings:{},tune:{}}),one=name=>name===null?null:id[name];
 const config={kind:'ml-config',schemaVersion:1,analysisId:'small',revision:1,source:{datasetId:sheet.id,version:sheet.version},task,
  roles:{target:one(target),predictors:(predictors??['x']).map(item=>typeof item==='string'?{columnId:one(item),as:'numeric'}:{columnId:one(item[0]),as:item[1]}),group:one(group),time:one(time),weight:one(weight),identifiers:[],excluded:[]},
  policies:{missingTarget:'exclude',missingRole:'exclude',invalidPredictor:'reject',censored:'reject',...policies},
  split:{method:group&&time?'grouped-ordered':group?'grouped':time?'ordered':'random',testPercent:20,folds:2,seed:1,gapDays:0,rowsAreIndependent:!group&&!time,...split},
  pipeline:{numeric:[],category:[],features:[],model:step('model','ridge'),targetTransform:null},measure:'rmse',search:{mode:'fixed',candidates:1},budget:{seconds:60}};
 const own=typeof rules==='function'?rules(id):rules;
 return {...lib,ask,id,config,rules:own,ml:(action,args={})=>ask('mlData',{action,config,rules:own,...args})};
}
const by=(prepared,columnId)=>prepared.projection.columns.find(column=>column.columnId===columnId),counts=list=>Object.fromEntries(list.map(item=>[item.reason,item.count]));
const duplicates=(mode,keys,more={})=>id=>({kind:'ml-row-rules',schemaVersion:1,duplicates:{mode,keys:keys.map(name=>id[name]),blanks:'differ',keep:mode==='remove'?'first':null,...more}});
const XY=[{name:'x',type:'number'},{name:'y',type:'number'}],plain=n=>Array.from({length:n},(_,index)=>[index,index*2]);

test('a real worksheet gives exactly the stored rows, and every other row has a reason',async()=>{
 const {ml,sheet,config,rulesFor,fixture,built,projectionFingerprint}=await openStored(),rules=rulesFor(sheet.id);
 const seen=await ml('check',{config,rules});
 // Row numbers are the ones that a person sees. The second entries are the last four rows.
 assert.deepEqual(seen.repeats,{sets:3,rows:7,removed:4,examples:[[built.places[3]+1,497],[built.places[50]+1,498],[built.places[100]+1,499,500]]});
 assert.deepEqual([seen.rowCount,seen.usable,counts(seen.excluded)],[500,480,{filtered:8,'missing-target':8,duplicate:4}]);
 const made=await ml('prepare',{config,rules,confirm:seen.confirm}),{projection}=made;
 assert.deepEqual([projection.rowCount,projection.sourceRowCount],[480,500]);assert.match(projection.filter,/^[0-9a-f]{64}$/);
 for(const name of ['carbon','finish','speed','strength'])assert.deepEqual([...by(made,sheet.id[name]).values].map(value=>Number.isNaN(value)?null:value),fixture.columns[name]);
 const line=by(made,sheet.id.line);assert.deepEqual(line.levels,['Line 1','Line 2','Line 3','Line 4'],'A value that only hidden rows have is not listed');
 assert.deepEqual(Array.from(line.codes,code=>code?line.levels[code-1]:null),fixture.columns.line);
 // Heats are numbered. Their names stay in the worksheet.
 const heats=[...new Set(fixture.columns.heat)];assert.deepEqual([...by(made,sheet.id.heat).values],fixture.columns.heat.map(name=>heats.indexOf(name)+1));
 assert.deepEqual(projection.rowIds,built.places.map(place=>projection.rowIds[0].replace(/\d+$/,'')+place));
 const reasons=Array.from(made.report.rowReasons,code=>code&&made.report.reasons[code-1]);
 assert.deepEqual(reasons.slice(-4),Array(4).fill('duplicate'));assert.deepEqual(reasons.flatMap((reason,index)=>reason?[]:[index]),built.places);
 assert.equal(projectionFingerprint(projection),made.split.projection);
});
test('the planned split is the one that ordinary Python has answered',async()=>{
 const {ml,sheet,config,rulesFor}=await openStored(),rules=rulesFor(sheet.id),{confirm}=await ml('check',{config,rules}),{split}=await ml('prepare',{config,rules,confirm}),stored=(await json(FOLDER+'planned-split.json')).split;
 assert.deepEqual([[...split.holdout.train],[...split.holdout.test]],[stored.train,stored.test]);
 assert.deepEqual(split.folds.map(fold=>[[...fold.train],[...fold.check]]),stored.folds.map(fold=>[fold.train,fold.check]));
});
test('changing the values of held-back rows changes nothing that a person sees before the final test',async()=>{
 const first=await openStored(),rules=first.rulesFor(first.sheet.id),confirm=(await first.ml('check',{config:first.config,rules})).confirm,base=await first.ml('prepare',{config:first.config,rules,confirm}),held=new Set(base.split.holdout.test);
 const profile=async(world,made)=>{
  const {id,source}=world.sheet,histogram=await world.ml('profile',{handle:made.handle,request:{providerSchemaVersion:1,selection:{schemaVersion:1,analysisSchemaVersion:1,analysisId:'histogram',datasetPin:source,roles:{measurement:[id.strength]}},output:{kind:'auto',delivery:'bounded'},options:{aggregates:['count','sum','mean','min','max'].map(operation=>operation==='count'?{operation}:{operation,columnId:id.strength})}}});
  const pages=[];for(let offset=0;offset!==null;){const page=await world.ask('analysisData',{action:'page',handle:histogram.handle,offset,limit:80});pages.push(...page.rows.map(row=>[row.sourceRow,row.values]));offset=page.nextOffset;}
  return {histogram,pages};
 };
 // Everything that a held-back row holds is changed, except what decides the split: its heat, and its sample number, which finds repeats.
 const second=await openStored({change:(row,index)=>held.has(index)?[row[0],row[1]===null?null:row[1]*50,-7,99,'Line 2',1e6+index,row[6],row[7]]:row});
 const again=await second.ml('prepare',{config:second.config,rules:second.rulesFor(second.sheet.id),confirm:(await second.ml('check',{config:second.config,rules:second.rulesFor(second.sheet.id)})).confirm});
 // Identifiers are random in every worksheet, so they are replaced before comparing.
 const clean=(value,world)=>{let text=JSON.stringify(value);for(const [name,id] of Object.entries(world.sheet.id))text=text.replaceAll(id,name);return text.replaceAll(world.sheet.source.datasetId,'sheet').replace(/"(selectionIdentity|handle)":"[^"]+"/g,'"$1":""').replace(/adp-[0-9a-f-]+/g,'');};
 assert.deepEqual([[...again.split.holdout.train],[...again.split.holdout.test],again.split.folds],[[...base.split.holdout.train],[...base.split.holdout.test],base.split.folds]);
 const plainReport=made=>({...made.report,rowReasons:[...made.report.rowReasons]});
 assert.equal(clean(plainReport(again),second),clean(plainReport(base),first));
 const a=await profile(first,base),b=await profile(second,again);
 assert.equal(clean(b,second),clean(a,first));assert.equal(a.pages.length,base.split.holdout.train.length);
 const shown=new Set(a.pages.map(([row])=>row-1));for(const index of held)assert.ok(!shown.has(first.built.places[index]));
 // The control: the change is real, and the data for the ML worker does carry it.
 assert.notEqual(again.split.projection,base.split.projection);assert.ok([...by(again,second.sheet.id.strength).values].some(value=>value>1e6));
});
test('the profiler cannot be asked for held-back rows, another version, or a split that is gone',async()=>{
 const {ml,ask,sheet,config}=await openStored(),made=await ml('prepare',{config}),selection={schemaVersion:1,analysisSchemaVersion:1,analysisId:'histogram',datasetPin:sheet.source,roles:{measurement:[sheet.id.strength]}},request={providerSchemaVersion:1,selection};
 await assert.rejects(ml('profile',{handle:made.handle,request:{...request,rowSelection:{mode:'all'}}}),{code:'ML_DATA_REQUEST'});
 await assert.rejects(ml('profile',{handle:made.handle,request:{...request,selection:{...selection,datasetPin:{...sheet.source,version:1}}}}),{code:'ML_DATA_REQUEST'});
 await assert.rejects(ml('profile',{handle:made.handle,request:null}),{code:'ML_DATA_REQUEST'});
 await assert.rejects(ml('profile',{handle:made.handle,request,all:true}),{code:'ML_DATA_REQUEST'});
 for(let index=0;index<3;index++)await ml('prepare',{config});
 await assert.rejects(ml('profile',{handle:made.handle,request}),{code:'ML_DATA_EXPIRED'});
 const last=await ml('prepare',{config});assert.deepEqual(await ml('release',{handle:last.handle}),{released:true});await assert.rejects(ml('profile',{handle:last.handle,request}),{code:'ML_DATA_EXPIRED'});
 const open=await ml('prepare',{config});await ask('delete',{id:sheet.source.datasetId,version:sheet.source.version});
 await assert.rejects(ml('profile',{handle:open.handle,request}),{code:'UNKNOWN_DATASET'});
});
test('repeats are only counted unless a person confirms exactly these rows',async()=>{
 const {ml,sheet,config,rulesFor}=await openStored(),report=rulesFor(sheet.id,'report'),remove=rulesFor(sheet.id);
 const kept=await ml('prepare',{config,rules:report});assert.equal(kept.projection.rowCount,484);assert.deepEqual([kept.report.repeats.sets,kept.report.repeats.removed,kept.projection.links],[3,0,null]);
 await assert.rejects(ml('prepare',{config,rules:remove}),{code:'ML_DATA_CONFIRM',message:/4 repeated rows would be removed/});
 const {confirm}=await ml('check',{config,rules:remove}),other=rulesFor(sheet.id,'remove',{keep:'last'});
 await assert.rejects(ml('prepare',{config,rules:other,confirm}),{code:'ML_DATA_CONFIRM'});
 assert.equal((await ml('prepare',{config,rules:remove,confirm})).projection.rowCount,480);
 // Looking for nothing is different from finding nothing.
 assert.equal((await ml('check',{config})).repeats,null);assert.equal((await ml('prepare',{config})).projection.repeats,null);
});
test('repeated tests on one heat are not repeats, and equal readings alone do not make one',async()=>{
 const rows=Array.from({length:40},(_,index)=>['H'+Math.floor(index/4),5,index,'T'+index]),columns=[{name:'heat',type:'text'},...XY,{name:'test',type:'text'}];
 const small=await openSmall(columns,rows,{group:'heat',rules:duplicates('report',['heat','test'])});assert.deepEqual((await small.ml('check')).repeats,{sets:0,rows:0,removed:0,examples:[]});
 // The same predictors with different targets: found when a person picks only these keys, and reported as different.
 const loose=await openSmall(columns,rows,{group:'heat',rules:duplicates('report',['heat','x'])}),made=await loose.ml('prepare');assert.equal(made.report.repeats.sets,10);assert.equal(made.report.repeats.differentTargets,8,'Only the training heats are compared');assert.equal(made.report.repeats.crossing,0);
});
test('repeats can be kept on one side, even across groups, and a split with equal shares says that it cannot',async()=>{
 const rows=Array.from({length:60},(_,index)=>['H'+Math.floor(index/3),index%7,index,'T'+(index<30?index%15:index)]),columns=[{name:'heat',type:'text'},...XY,{name:'test',type:'text'}];
 const together=await openSmall(columns,rows,{group:'heat',rules:duplicates('keep-together',['test'])}),made=await together.ml('prepare'),{projection,split}=made,side=new Set(split.holdout.test);
 assert.equal(projection.repeats.sets,15);for(let index=0;index<15;index++){assert.equal(projection.links[index],projection.links[index+15]);assert.equal(side.has(index),side.has(index+15));}
 assert.equal(made.report.repeats.crossing,0);
 const separate=await openSmall(columns,rows,{split:{seed:3},rules:duplicates('report',['test'])});assert.ok((await separate.ml('prepare')).report.repeats.crossing>0,'A repeat on both sides is counted');
 const classes=await openSmall([{name:'x',type:'number'},{name:'y',type:'text'}],Array.from({length:60},(_,index)=>[index%20,index%2?'a':'b']),{task:'classification',split:{method:'stratified'},rules:duplicates('keep-together',['x'])});
 await assert.rejects(classes.ml('prepare'),/Remove them, or choose a grouped or random split/);
 // A forged plan that divides a linked pair is refused by the contract itself.
 const {matchSplitPlan,projectionFingerprint}=together,forged=structuredClone(split),moved=forged.holdout.test[0];
 forged.holdout.test=forged.holdout.test.filter(row=>row!==moved);forged.holdout.train=Uint32Array.from([...forged.holdout.train,moved]).sort();
 assert.throws(()=>matchSplitPlan(forged,together.config,projection,projectionFingerprint(projection)),/same group|part of a group/);
});
test('the row that is kept is chosen by place or time, ties are stable, and blank keys never match unless asked',async()=>{
 const day=n=>'2026-01-'+String(n).padStart(2,'0'),columns=[{name:'key',type:'text'},{name:'when',type:'date'},...XY],base=Array.from({length:20},(_,index)=>['k'+index,day(index+1),index,index]);
 const rows=[...base,['same',day(9),1,100],['same',day(5),2,101],['same',day(5),3,102],['same',day(9),4,103],[null,day(3),5,104],[null,day(3),6,105]];
 const kept=async(keep,more={})=>{const small=await openSmall(columns,rows,{time:'when',rules:duplicates('remove',['key'],{keep,...more})}),{confirm}=await small.ml('check'),made=await small.ml('prepare',{confirm});return [...by(made,small.id.y).values].filter(value=>value>=100);};
 assert.deepEqual(await kept('first'),[100,104,105]);assert.deepEqual(await kept('last'),[103,104,105]);assert.deepEqual(await kept('earliest'),[101,104,105]);assert.deepEqual(await kept('latest'),[103,104,105]);
 assert.deepEqual(await kept('first',{blanks:'match'}),[100,104]);
 const noTime=await openSmall(columns,rows,{rules:duplicates('remove',['key'],{keep:'latest'})});await assert.rejects(noTime.ml('check'),/needs a time column/);
});
test('blanks, limits and unreadable values follow the chosen policy, and are never repaired',async()=>{
 const rows=[...plain(30),['<0.5',1],[null,2],[3,null],[4,'<2'],[5,5]],open=(policies,more={})=>openSmall(XY,rows,{policies,...more});
 await assert.rejects((await open({})).ml('check'),error=>error.code==='ML_DATA_REJECTED'&&/"x" has 1 value below or above a detection limit.*row 31/.test(error.message)||/target must be measured.*row 34/.test(error.message));
 await assert.rejects((await open({censored:'use-limit'})).ml('check'),/"y" is the target and has 1 value below or above a detection limit.*row 34/);
 const left=await (await open({censored:'exclude-row'})).ml('check');assert.deepEqual(counts(left.excluded),{'missing-target':1,censored:2});
 await assert.rejects((await open({missingTarget:'reject',censored:'exclude-row'})).ml('check'),/"y" is the target and has 1 row without a usable value\. The first is in row 33/);
 const limits=await openSmall(XY,rows.toSpliced(33,1),{policies:{censored:'use-half-limit'}}),made=await limits.ml('prepare'),x=by(made,limits.id.x);
 assert.deepEqual([x.values[30],x.flags[30]],[.5,limits.CELL.below],'The limit is passed on with its mark. The ML worker applies the policy');assert.deepEqual([x.values[31],x.flags[31]],[NaN,limits.CELL.missing]);
 const above=await openSmall(XY,[...plain(30),['>9',1]],{policies:{censored:'use-half-limit'}});await assert.rejects(above.ml('check'),/Half the limit makes sense only below one/);
});
test('a group, time or weight that is blank or negative leaves the row out with its own reason',async()=>{
 const columns=[{name:'heat',type:'text'},{name:'when',type:'date'},{name:'w',type:'number'},...XY],rows=Array.from({length:40},(_,index)=>['H'+Math.floor(index/2),'2026-01-'+String(1+Math.floor(index/2)).padStart(2,'0'),1,index,index]);
 rows[1][0]=null;rows[4][1]=null;rows[7][2]=null;rows[9][2]=-1;rows[11][0]=null;rows[11][2]=-1;
 const small=await openSmall(columns,rows,{group:'heat',time:'when',weight:'w'});assert.deepEqual(counts((await small.ml('check')).excluded),{'missing-group':2,'missing-time':1,'missing-weight':1,'invalid-weight':1});
 const strict=await openSmall(columns,rows,{group:'heat',time:'when',weight:'w',policies:{missingRole:'reject'}});await assert.rejects(strict.ml('check'),/"heat" has 2 rows without a usable value\. The first is in row 2/);
 const {projection,split}=await small.ml('prepare'),time=projection.columns.find(column=>column.type==='time').values;assert.equal(new Date(time[0]).toISOString(),'2026-01-01T00:00:00.000Z');
 const latest=rows=>Math.max(...Array.from(rows,row=>time[row])),first=rows=>Math.min(...Array.from(rows,row=>time[row]));
 for(const [learn,score] of [[split.holdout.train,split.holdout.test],...split.folds.map(fold=>[fold.train,fold.check])])assert.ok(latest(learn)<first(score),'Training must end before scoring starts');
});
test('too much data is refused with the counts, before and after repeats are removed, and nothing is sampled',async()=>{
 const many=await openSmall(XY,plain(10001));await assert.rejects(many.ml('check'),error=>error.code==='ML_DATA_TOO_LARGE'&&/10,001 rows can be used.*takes 10,000 with 2 columns/.test(error.message));
 const fits=await openSmall(XY,[...plain(10000),[0,0]],{rules:duplicates('remove',['x'])});assert.equal((await fits.ml('check')).usable,10000);
 const wide=Array.from({length:60},(_,index)=>({name:'c'+index,type:'number'})),cells=await openSmall([...wide,{name:'y',type:'number'}],Array.from({length:5000},(_,row)=>[...wide.map((_,index)=>row*index),row]),{predictors:wide.map(item=>item.name)});
 await assert.rejects(cells.ml('check'),/5,000 rows can be used.*takes 4,918 with 61 columns/);
 const names=await openSmall([{name:'x',type:'text'},{name:'y',type:'number'}],Array.from({length:1200},(_,index)=>['v'+index,index]),{predictors:[['x','category']]});await assert.rejects(names.ml('prepare'),/more than 1,000 different values/);
});
test('a full-size job in time order is planned quickly, and a stop is obeyed',async()=>{
 const rows=Array.from({length:10000},(_,index)=>[new Date(Date.UTC(2026,0,1,0,index)).toISOString(),index,index%97]),big=await openSmall([{name:'when',type:'datetime'},...XY],rows,{time:'when',split:{folds:5}});
 const begin=performance.now(),made=await big.ml('prepare');assert.equal(made.split.holdout.test.length,2000);assert.ok(performance.now()-begin<15000);
 const stop=new AbortController(),run=big.ask('mlData',{action:'prepare',config:big.config},stop.signal);stop.abort();await assert.rejects(run,{code:'ABORTED'});
 const late=new AbortController();setTimeout(()=>late.abort(),5);await assert.rejects(big.ask('mlData',{action:'prepare',config:big.config},late.signal),{code:'ABORTED'});
});
test('data that cannot support the split is refused with advice, never split more weakly',async()=>{
 const heat=[{name:'heat',type:'text'},...XY],grouped=(sizes,split)=>openSmall(heat,sizes.flatMap((size,index)=>Array.from({length:size},(_,row)=>['H'+index,row,row])),{group:'heat',split});
 await assert.rejects((await grouped([50,50])).ml('prepare'),/largest group in it has 50 rows/);await assert.rejects((await grouped([20,20,60],{folds:5})).ml('prepare'),/too few for 5 folds/);
 await assert.rejects((await grouped([40])).ml('prepare'),/All rows belong together/);
 const sameDay=await openSmall([{name:'when',type:'date'},...XY],plain(30).map(row=>['2026-01-01',...row]),{time:'when'});await assert.rejects(sameDay.ml('prepare'),/same time/);
 const rare=await openSmall([{name:'x',type:'number'},{name:'y',type:'text'}],Array.from({length:40},(_,index)=>[index,index<2?'rare':'usual']),{task:'classification',split:{method:'stratified'}});await assert.rejects(rare.ml('prepare'),/Class "rare" has 2 rows, which is too few/);
});
test('random worksheets of every kind give a proven plan or a refusal in plain words, and the same seed gives the same plan',async()=>{
 const {quantileRandom}=await load(CORE+'quantile-random.mjs'),random=quantileRandom(11),whole=(low,high)=>low+Math.floor(random()*(high-low+1)),made={};let differ=0;
 for(let turn=0;turn<200;turn++){
  const method=['grouped','grouped-ordered','ordered','stratified','random'][turn%5],size=whole(20,160),heats=whole(4,30),isClass=method==='stratified',group=method.startsWith('grouped')?'heat':null,time=method.endsWith('ordered')?'when':null;
  const rows=Array.from({length:size},(_,index)=>{const heat=Math.floor(index/size*heats);return ['H'+heat,new Date(Date.UTC(2026,0,1+heat*2+whole(0,2))).toISOString().slice(0,10),index,isClass?'c'+index%3:random()];});
  const small=await openSmall([{name:'heat',type:'text'},{name:'when',type:'date'},{name:'x',type:'number'},{name:'y',type:isClass?'text':'number'}],rows,{group,time,task:isClass?'classification':'regression',split:{method,testPercent:whole(10,50),folds:whole(2,5),seed:turn,rowsAreIndependent:true}});
  // The planner itself passes every plan through the contract, so a plan that comes back has been proven.
  try{const [one,two]=[await small.ml('prepare'),await small.ml('prepare')];assert.deepEqual(one.split,two.split);made[method]=(made[method]??0)+1;
   if(method==='random'){const other=await small.ml('prepare',{config:{...small.config,split:{...small.config.split,seed:turn+1000}}});if(other.split.holdout.test.join()!==one.split.holdout.test.join())differ++;}}
  catch(error){assert.match(error.code,/^ML_/);assert.match(error.message,/fewer folds|shorter gap|smaller groups|too few/i,error.message);}
 }
 for(const method of ['grouped','ordered','stratified','random'])assert.ok(made[method]>=30,method+' '+made[method]);assert.ok(made['grouped-ordered']>=8);assert.ok(differ>30);
});
test('the worksheet is never changed, and wrong requests are refused',async()=>{
 const {ml,ask,sheet,config,rulesFor}=await openStored(),state=async()=>JSON.stringify([await ask('list'),await ask('metadata',sheet.source),await ask('range',{...sheet.source,offset:0,limit:100,columnOffset:0,columnLimit:8})]),before=await state(),rules=rulesFor(sheet.id);
 await ml('prepare',{config,rules,confirm:(await ml('check',{config,rules})).confirm});assert.equal(await state(),before);
 for(const args of [{action:'read'},{action:'constructor'},{action:'check',config,rows:'all'},null])await assert.rejects(ask('mlData',args),{code:'ML_DATA_REQUEST'});
 await assert.rejects(ml('check',{config:{...config,source:{...config.source,version:9}}}),error=>/^[A-Z_]+$/.test(error.code));
 const date=await openSmall([{name:'x',type:'date'},{name:'y',type:'number'}],Array.from({length:30},(_,index)=>['2026-01-01',index]));await assert.rejects(date.ml('check'),/"x" cannot be used here\. It needs numbers, and its type is date/);
});
test('version 1 of the data contract is unchanged, and version 2 proves its own counts',async()=>{
 const {fixture,readMLProjection,projectionFingerprint,arraysOf,openStored:_,...lib}=await all(),{makeSetup}=await load('tests/fixtures/pyplot-reference/ml/runtime/setup.mjs'),old=makeSetup(fixture).projection;
 // Made with the code from before version 2 existed.
 assert.equal(projectionFingerprint(old),(await json(FOLDER+'version-1.json')).projection);assert.equal(Object.hasOwn(old,'links'),false);
 assert.throws(()=>readMLProjection({...old,links:null}),{code:'ML_CONTRACT_INVALID'});assert.throws(()=>readMLProjection({...old,sourceRowCount:481,excluded:[{reason:'duplicate',count:1}]}),{code:'ML_CONTRACT_INVALID'});
 const keep={kind:'ml-row-rules',schemaVersion:1,duplicates:{mode:'keep-together',keys:['a'],blanks:'differ',keep:null}},links=new Uint32Array(480);links[3]=links[9]=1;links[5]=links[7]=links[8]=2;
 const good={...old,schemaVersion:2,rules:keep,repeats:{sets:2,rows:5,removed:0},links},read=readMLProjection(good);assert.equal(arraysOf(read).at(-1),read.links);
 const swapped=links.slice();swapped[3]=swapped[9]=2;swapped[5]=swapped[7]=swapped[8]=1;const other=links.slice();other[9]=0;other[10]=1;
 assert.notEqual(projectionFingerprint(readMLProjection({...good,links:other})),projectionFingerprint(read),'The links count in the hash');
 for(const [change,says] of [[{links:swapped},/not numbered in order/],[{links:null},/linked only when/],[{repeats:{sets:2,rows:6,removed:0}},/do not match their counts/],[{repeats:null},/only when there is a rule/],[{repeats:{sets:2,rows:5,removed:1}},/do not match the rule/],[{links:new Uint32Array(480)},/do not match their counts/],[{rules:{...keep,duplicates:{...keep.duplicates,keep:'first'}}},/which row of each set to keep/]])assert.throws(()=>readMLProjection({...good,...change}),says);
 assert.throws(()=>lib.readMLRowRules({...keep,schemaVersion:2}),/newer version/);
});
test('the live PyPlot cannot reach any of this',async()=>{
 const names=(await readdir(join(root,'pyplot'),{recursive:true})).filter(name=>/\.m?js$/.test(name)&&!name.startsWith(join('core','ml')));
 for(const name of names){const text=await read(join('pyplot',name));assert.doesNotMatch(text,/worksheet-entry|add-data-service|data-service|core\/ml\/|\.\/ml\//,name);if(name!==join('core','worker-service.mjs'))assert.doesNotMatch(text,/addWorkerOperation/,name);}
 // A worker made from the live files answers that the operation does not exist. A new process is used, because this one has added it.
 const {execFileSync}=require('node:child_process'),code="import {attachWorker} from './pyplot/core/worker-entry.mjs';let say;attachWorker({listen:fn=>say=fn,send:reply=>console.log(JSON.stringify(reply))});say({protocol:1,id:1,operation:'mlData',args:{action:'check'},cancellable:true});";
 assert.deepEqual(JSON.parse(execFileSync(process.execPath,['--input-type=module','-e',code],{cwd:root,encoding:'utf8'})),{protocol:1,id:1,ok:false,error:{code:'UNKNOWN_OPERATION',message:'Unsupported worker operation'}});
 assert.deepEqual([...(await read(CORE+'ml/integration/worksheet-entry.mjs')).matchAll(/^import '(.*)';$/gm)].map(match=>match[1]),['./add-data-service.mjs','../../dataset.worker.mjs']);
});
