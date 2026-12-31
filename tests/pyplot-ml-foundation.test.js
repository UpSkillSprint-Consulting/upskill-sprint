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
async function openSmall(columns,rows,{task='regression',target='y',predictors,group=null,time=null,weight=null,identifiers=[],excluded=[],split={},policies={},rules=NO,columnPatch}={}){
 const lib=await all(),dispatch=lib.createWorkerService(),ask=async(...args)=>dispatch(...args);
 let sheet=await ask('register',{input:{name:'Small',source:{kind:'manual'},columns,rows}});
 if(columnPatch)sheet=await columnPatch(ask,sheet);
 const id=Object.fromEntries(sheet.columns.map(column=>[column.name,column.id])),step=(name,method)=>({id:name,method,methodVersion:1,settings:{},tune:{}}),one=name=>name===null?null:id[name];
 const config={kind:'ml-config',schemaVersion:1,analysisId:'small',revision:1,source:{datasetId:sheet.id,version:sheet.version},task,
  roles:{target:one(target),predictors:(predictors??['x']).map(item=>typeof item==='string'?{columnId:one(item),as:'numeric'}:{columnId:one(item[0]),as:item[1]}),group:one(group),time:one(time),weight:one(weight),identifiers:identifiers.map(one),excluded:excluded.map(one)},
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
 const small=await openSmall(columns,rows,{group:'heat',identifiers:['test'],rules:duplicates('report',['heat','test'])});assert.deepEqual((await small.ml('check')).repeats,{sets:0,rows:0,removed:0,examples:[]});
 // The same predictors with different targets: found when a person picks only these keys, and reported as different.
 const loose=await openSmall(columns,rows,{group:'heat',rules:duplicates('report',['heat','x'])}),made=await loose.ml('prepare');assert.equal(made.report.repeats.sets,10);assert.equal(made.report.repeats.differentTargets,8,'Only the training heats are compared');assert.equal(made.report.repeats.crossing,0);
});
test('repeats can be kept on one side, even across groups, and a split with equal shares says that it cannot',async()=>{
 const rows=Array.from({length:60},(_,index)=>['H'+Math.floor(index/3),index%7,index,'T'+(index<30?index%15:index)]),columns=[{name:'heat',type:'text'},...XY,{name:'test',type:'text'}];
 const together=await openSmall(columns,rows,{group:'heat',identifiers:['test'],rules:duplicates('keep-together',['test'])}),made=await together.ml('prepare'),{projection,split}=made,side=new Set(split.holdout.test);
 assert.equal(projection.repeats.sets,15);for(let index=0;index<15;index++){assert.equal(projection.links[index],projection.links[index+15]);assert.equal(side.has(index),side.has(index+15));}
 assert.equal(made.report.repeats.crossing,0);
 const separate=await openSmall(columns,rows,{split:{seed:3},identifiers:['test'],rules:duplicates('report',['test'])});assert.ok((await separate.ml('prepare')).report.repeats.crossing>0,'A repeat on both sides is counted');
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
 const kept=async(keep,more={})=>{const small=await openSmall(columns,rows,{time:'when',identifiers:['key'],rules:duplicates('remove',['key'],{keep,...more})}),{confirm}=await small.ml('check'),made=await small.ml('prepare',{confirm});return [...by(made,small.id.y).values].filter(value=>value>=100);};
 assert.deepEqual(await kept('first'),[100,104,105]);assert.deepEqual(await kept('last'),[103,104,105]);assert.deepEqual(await kept('earliest'),[101,104,105]);assert.deepEqual(await kept('latest'),[103,104,105]);
 assert.deepEqual(await kept('first',{blanks:'match'}),[100,104]);
 const noTime=await openSmall(columns,rows,{identifiers:['key'],rules:duplicates('remove',['key'],{keep:'latest'})});await assert.rejects(noTime.ml('check'),/needs a time column/);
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
 assert.deepEqual([...(await read(CORE+'ml/integration/worksheet-entry.mjs')).matchAll(/^import '(.*)';$/gm)].map(match=>match[1]),['./add-data-service.mjs','./add-saved-results.mjs','../../dataset.worker.mjs']);
});

// The six findings of the audit of PR #644 at commit c22d2cc1. Eleven of these tests fail on that commit. The other three (every target changed,
// predictors of their own, ordinary analyses) hold on both and guard what must stay true.
const profileOf=(world,columnId,more={})=>({providerSchemaVersion:1,selection:{schemaVersion:1,analysisSchemaVersion:1,analysisId:'histogram',datasetPin:world.config?.source??world.sheet.source,roles:{measurement:[columnId]},...more}});
const pageOf=(world,handle)=>world.ask('analysisData',{action:'page',handle,offset:0,limit:80}),heldIn=(prepared,rows)=>{const held=new Set(Array.from(prepared.split.holdout.test,row=>prepared.projection.rowIds[row]));return rows.filter(id=>held.has(id)).length;};
const reseed=(config,seed)=>({...config,split:{...config.split,seed}});

test('ML06-P1-01: only a predictor, an identifier, the group or the time can find repeats, never the target',async()=>{
 const columns=[...XY,{name:'sample',type:'text'},{name:'note',type:'text'},{name:'w',type:'number'}],rows=Array.from({length:40},(_,index)=>[index,index%5,'S'+index,'n',1]);
 for(const mode of ['report','keep-together','remove']){
  const open=keys=>openSmall(columns,rows,{identifiers:['sample'],excluded:['note'],weight:'w',rules:duplicates(mode,keys)});
  for(const keys of [['y'],['x','y'],['sample','y']])for(const action of ['check','prepare'])await assert.rejects((await open(keys)).ml(action),{code:'ML_CONTRACT_MISMATCH',message:/target cannot be used to find repeated rows/});
  for(const keys of [['note'],['w'],['x','note']])await assert.rejects((await open(keys)).ml('check'),{code:'ML_CONTRACT_MISMATCH',message:/only by predictors, identifiers, the group or the time/});
  // The contract refuses it too, so data that was built elsewhere cannot reach the ML worker with such a rule.
  const good=await open(['x','sample']),{projection}=await good.ml('prepare'),{matchProjection,config,id}=good;matchProjection(projection,config);
  for(const key of [id.y,id.note,id.w,'missing'])assert.throws(()=>matchProjection({...projection,rules:{...projection.rules,duplicates:{...projection.rules.duplicates,keys:[key]}}},config),{code:'ML_CONTRACT_MISMATCH'});
 }
 const bad=await openSmall([{name:'x',type:'number'},{name:'y',type:'number'}],[['not read',1]],{rules:duplicates('report',['y'])});await assert.rejects(bad.ml('check'),/target cannot be used/,'It is refused before any row is read');
});
test('ML06-P1-01: changing every target changes neither the repeats, the kept rows nor the split',async()=>{
 const columns=[{name:'when',type:'date'},...XY,{name:'sample',type:'text'}],day=index=>new Date(Date.UTC(2026,0,1+index%23)).toISOString().slice(0,10);
 for(const mode of ['report','keep-together','remove'])for(const keep of mode==='remove'?['first','last','earliest','latest']:[null]){
  const result=async target=>{const small=await openSmall(columns,Array.from({length:80},(_,index)=>[day(index),index%50,target(index),'S'+index%50]),{time:mode==='remove'?'when':null,identifiers:['sample'],excluded:mode==='remove'?[]:['when'],rules:duplicates(mode,['x','sample'],{keep})}),seen=await small.ml('check'),made=await small.ml('prepare',{confirm:seen.confirm});
   return JSON.stringify([seen.repeats,seen.excluded,made.projection.repeats,made.projection.links&&[...made.projection.links],made.projection.rowIds.map(id=>id.split(':').at(-1)),[...made.split.holdout.test],made.split.folds.map(fold=>[...fold.check]),[...made.report.rowReasons]]);};
  const base=await result(index=>index);assert.match(base,/"sets":30/);for(const target of [index=>-index,()=>7,index=>(index*7919)%101])assert.equal(await result(target),base,mode+' '+keep);
 }
});
test('ML06-P1-01: rows with their own predictors are not repeats, however equal their targets are',async()=>{
 const small=await openSmall(XY,Array.from({length:40},(_,index)=>[index,1]),{rules:duplicates('remove',['x'])}),seen=await small.ml('check');assert.deepEqual([seen.repeats,seen.confirm],[{sets:0,rows:0,removed:0,examples:[]},null]);assert.equal((await small.ml('prepare')).projection.rowCount,40);
});
test('ML06-P1-02: a profile of an earlier split cannot show the rows that a later split holds back',async()=>{
 const world=await openSmall(XY,plain(60));let last=await world.ml('prepare'),old=[],control=0;
 for(let seed=2;seed<8;seed++){
  const profile=await world.ask('mlData',{action:'profile',handle:last.handle,request:profileOf(world,world.id.y)}),page=await pageOf(world,profile.handle);assert.equal(page.rows.length,48);assert.equal(heldIn(last,page.rows.map(row=>row.rowId)),0);old.push(profile.handle);
  last=await world.ml('prepare',{config:reseed(world.config,seed)});
  // The control: without the fix, these rows would be shown.
  control+=heldIn(last,page.rows.map(row=>row.rowId));
  for(const handle of old)for(const action of [{action:'page',offset:0,limit:80},{action:'describe'},{action:'text',rowOffset:0,columnId:world.id.y}])await assert.rejects(world.ask('analysisData',{...action,handle}),{code:'STALE_PROVIDER_HANDLE'});
  assert.equal((await world.ask('analysisData',{action:'resources'})).handles,0,'The old profile is also freed');
 }
 assert.ok(control>20,String(control));
});
test('ML06-P1-02: profiles end with their split when it is released, pushed out, or loses its worksheet',async()=>{
 const world=await openSmall(XY,plain(60)),{ask}=world,resources=async()=>(await ask('analysisData',{action:'resources'})).handles;
 const enter=async()=>{const sheet=await ask('register',{input:{name:'More',source:{kind:'manual'},columns:XY,rows:plain(60)}}),[x,y]=sheet.columns.map(column=>column.id),config={...world.config,source:{datasetId:sheet.id,version:1},roles:{...world.config.roles,target:y,predictors:[{columnId:x,as:'numeric'}]}};
  const made=await ask('mlData',{action:'prepare',config}),profile=await ask('mlData',{action:'profile',handle:made.handle,request:profileOf({config},y)});return {sheet,config,made,profile};};
 const one=await enter(),two=await enter();assert.equal(await resources(),2);
 assert.deepEqual(await ask('mlData',{action:'release',handle:one.made.handle}),{released:true});await assert.rejects(pageOf(world,one.profile.handle),{code:'STALE_PROVIDER_HANDLE'});assert.equal((await pageOf(world,two.profile.handle)).rows.length,48,'Another worksheet keeps its own');
 for(let index=0;index<world.MAX_PREPARED;index++)await enter();
 await assert.rejects(pageOf(world,two.profile.handle),{code:'STALE_PROVIDER_HANDLE'});await assert.rejects(ask('mlData',{action:'profile',handle:two.made.handle,request:profileOf(two,two.config.roles.target)}),{code:'ML_DATA_EXPIRED'});
 const gone=await enter();await ask('delete',{id:gone.sheet.id,version:1});await assert.rejects(pageOf(world,gone.profile.handle),error=>['UNKNOWN_DATASET','STALE_PROVIDER_HANDLE'].includes(error.code));assert.deepEqual(await ask('mlData',{action:'release',handle:gone.made.handle}),{released:false},'The split went with its worksheet');
});
test('ML06-P1-02: rows that are withdrawn during a read or just before publication are not given out',async()=>{
 const {DatasetRegistry}=await load(CORE+'dataset.mjs'),{createAnalysisDataProvider}=await load(CORE+'analysis-data-provider.mjs'),registry=new DatasetRegistry(),sheet=registry.register({name:'s',source:{kind:'manual'},columns:XY,rows:plain(60)}),provider=createAnalysisDataProvider(registry),request=profileOf({config:{source:{datasetId:sheet.id,version:1}}},sheet.columns[1].id);
 let turns=Infinity;const guard=()=>{if(turns--<=0)throw Object.assign(Error('withdrawn'),{code:'STALE_PROVIDER_HANDLE'});},count=async()=>(await provider.dispatch({action:'resources'})).handles;
 turns=0;await assert.rejects(provider.dispatch({action:'prepare',request},undefined,undefined,guard),/withdrawn/);assert.equal(await count(),0);
 turns=Infinity;const {handle}=await provider.dispatch({action:'prepare',request},undefined,undefined,guard),page=()=>provider.dispatch({action:'page',handle,offset:0,limit:80});assert.equal((await page()).rows.length,60);
 turns=1;await assert.rejects(page(),/withdrawn/,'Allowed when the page began, withdrawn when it was ready');turns=0;await assert.rejects(page(),/withdrawn/);
 // The real thing: a page and a newer split at the same moment. The page may come only from before the change.
 const world=await openSmall(XY,plain(60));let first=await world.ml('prepare');
 for(let seed=2;seed<30;seed++){const profile=await world.ask('mlData',{action:'profile',handle:first.handle,request:profileOf(world,world.id.y)});let replaced=false;
  const [next,read]=await Promise.all([world.ml('prepare',{config:reseed(world.config,seed)}).then(value=>{replaced=true;return value;}),(async()=>{for(let turn=0;turn<seed%9;turn++)await new Promise(setImmediate);try{const value=await pageOf(world,profile.handle);assert.equal(replaced,false);return value;}catch(error){return error;}})()]);
  assert.ok(read.rows||read.code==='STALE_PROVIDER_HANDLE',String(read));first=next;}
});
test('ML06-P1-02: a stopped or overtaken preparation leaves nothing behind',async()=>{
 const wide=Array.from({length:12},(_,index)=>({name:'c'+index,type:'number'})),world=await openSmall([...XY,...wide],plain(60).map(row=>[...row,...wide.map((_,index)=>row[0]*index)])),{ask,id,config}=world;
 // The first one has more columns to read, so the second one, started later, is ready before it.
 const slow={...config,roles:{...config.roles,predictors:['x',...wide.map(item=>item.name)].map(name=>({columnId:id[name],as:'numeric'}))}},[late,early]=await Promise.allSettled([ask('mlData',{action:'prepare',config:slow}),ask('mlData',{action:'prepare',config:reseed(config,5)})]);
 assert.equal(early.status,'fulfilled');assert.equal(late.reason?.code,'ML_DATA_REPLACED');const {handle}=early.value;
 const profile=await ask('mlData',{action:'profile',handle,request:profileOf(world,id.y)});assert.equal((await pageOf(world,profile.handle)).rows.length,48);
 for(const turns of [0,1,2,3,5,8]){const stop=new AbortController(),run=ask('mlData',{action:'profile',handle,request:profileOf(world,id.y)},stop.signal).then(value=>value,error=>error);for(let turn=0;turn<turns;turn++)await Promise.resolve();stop.abort();const answer=await run;if(answer.handle)await ask('analysisData',{action:'release',handle:answer.handle});else assert.equal(answer.code,'ABORTED');}
 assert.equal((await ask('analysisData',{action:'resources'})).handles,1);
 // A cancel that arrives after the answer was sent releases it, for a profile and for a split.
 const {attachWorker}=await load(CORE+'worker-entry.mjs'),replies=new Map();let say,number=0;attachWorker({listen:fn=>say=fn,send:reply=>{if(reply.kind!=='progress')replies.get(reply.id)(reply);}});
 const send=(operation,args,cancellable=true)=>new Promise(resolve=>{const key=++number;replies.set(key,reply=>setImmediate(()=>resolve({...reply,key})));say({protocol:1,id:key,operation,args,...(cancellable?{cancellable:true}:{})});});
 const sheet=(await send('register',{input:{name:'s',source:{kind:'manual'},columns:XY,rows:plain(60)}})).value,own={...config,source:{datasetId:sheet.id,version:1},roles:{...config.roles,target:sheet.columns[1].id,predictors:[{columnId:sheet.columns[0].id,as:'numeric'}]}};
 const made=(await send('mlData',{action:'prepare',config:own})).value,shown=await send('mlData',{action:'profile',handle:made.handle,request:profileOf({config:own},sheet.columns[1].id)});assert.equal(shown.ok,true);
 say({protocol:1,kind:'cancel',id:shown.key});assert.equal((await send('analysisData',{action:'page',handle:shown.value.handle,offset:0,limit:5})).error.code,'STALE_PROVIDER_HANDLE');
 const again=await send('mlData',{action:'prepare',config:reseed(own,2)});say({protocol:1,kind:'cancel',id:again.key});assert.deepEqual((await send('mlData',{action:'release',handle:again.value.handle})).value,{released:false});
});
test('ML06-P1-02: ordinary analyses keep their prepared data, and a message cannot set a guard',async()=>{
 const world=await openSmall(XY,plain(60)),request=profileOf(world,world.id.y),mine=await world.ask('analysisData',{action:'prepare',request}),before=await pageOf(world,mine.handle);
 const first=await world.ml('prepare');await world.ask('mlData',{action:'profile',handle:first.handle,request});await world.ml('prepare',{config:reseed(world.config,4)});await world.ask('mlData',{action:'release',handle:first.handle});
 assert.deepEqual(await pageOf(world,mine.handle),before);assert.equal(before.rows.length,60);assert.deepEqual(await world.ask('analysisData',{action:'describe',handle:mine.handle}),mine);
 await assert.rejects(world.ask('analysisData',{action:'prepare',request,guard:true}));
});
/** A class worksheet with these class sizes, mixed. */
const classed=(sizes,split,more={})=>{const names=sizes.flatMap((size,index)=>Array(size).fill('class '+index)),rows=names.map((_,row)=>[row,names[(row*7+3)%names.length]]);if(new Set(names.map((_,row)=>(row*7+3)%names.length)).size!==names.length)rows.forEach((row,index)=>{row[1]=names[index];});return openSmall([{name:'x',type:'number'},{name:'y',type:'text'}],rows,{task:'classification',split:{method:'stratified',...split},...more});};
test('ML06-P1-03: 97 and 3 rows with a 10% final test and two folds give every part a rare row',async()=>{
 const small=await classed([97,3],{testPercent:10,folds:2}),made=await small.ml('prepare'),{codes,levels}=by(made,small.id.y),rare=levels.indexOf('class 1')+1,count=rows=>rows.reduce((sum,row)=>sum+(codes[row]===rare),0),{holdout,folds}=made.split;
 assert.deepEqual([holdout.test.length,count(holdout.test),count(holdout.train)],[10,1,2]);for(const fold of folds)assert.deepEqual([count(fold.check),count(fold.train)],[1,1]);
 assert.deepEqual((await small.ml('prepare')).split,made.split,'The same seed gives the same plan');
 await assert.rejects((await classed([98,2],{testPercent:10,folds:2})).ml('prepare'),/Class "class 1" has 2 rows, which is too few for a final test and 2 folds/);await assert.rejects((await classed([97,3],{testPercent:10,folds:3})).ml('prepare'),/too few for a final test and 3 folds. Use fewer folds or more rows/);
 // Twelve rare classes cannot each have a row in a test of ten.
 await assert.rejects((await classed([64,...Array(12).fill(3)],{testPercent:10,folds:2})).ml('prepare'),/about 10 rows cannot have an equal share of all 13 classes/);
});
test('ML06-P1-03: a split with equal shares is made exactly when one exists',async()=>{
 const {planSplit}=await load(CORE+'ml/splits/split-planner.mjs'),{readMLProjection,readMLConfig}=await load(CORE+'ml/contracts/projection.mjs').then(async one=>({...one,...await load(CORE+'ml/contracts/config.mjs')})),base=await classed([10,10],{});
 /** Tries every number of held-back rows for every class, straight from the rules of the contract. */
 const possible=(sizes,percent,folds)=>{const total=sizes.reduce((a,b)=>a+b),asked=total*percent/100;return [Math.floor(asked),Math.ceil(asked)].some(test=>{if(test<1||test>=total)return false;const go=(index,left)=>index===sizes.length?left===0:Array.from({length:sizes[index]+1},(_,take)=>take).some(take=>take>=1&&sizes[index]-take>=folds&&Math.abs(take-sizes[index]*test/total)<1-1e-9&&take<=left&&go(index+1,left-take));return go(0,test);});};
 let made=0,refused=0;const kinds=[];for(let a=2;a<=16;a++)for(let b=2;b<=a;b++){kinds.push([a,b]);for(let c=2;c<=b;c+=2)kinds.push([a,b,c]);}for(const extra of [[97,3],[95,5],[60,3,3,3],[200,3,4],[30,3,3,3,3]])kinds.push(extra);
 for(const sizes of kinds)for(const percent of [10,15,20,33,50])for(const folds of [2,3]){
  const total=sizes.reduce((a,b)=>a+b),codes=Uint32Array.from(sizes.flatMap((size,index)=>Array(size).fill(index+1))),flags=new Uint8Array(total),{id}=base,config=readMLConfig({...base.config,split:{...base.config.split,testPercent:percent,folds,seed:total}});
  const projection=readMLProjection({kind:'ml-projection',schemaVersion:1,source:config.source,rowCount:total,sourceRowCount:total,rowIds:Array.from({length:total},(_,row)=>'r'+row),filter:null,excluded:[],columns:[{columnId:id.y,type:'category',codes,flags,levels:sizes.map((_,index)=>'c'+index)},{columnId:id.x,type:'number',values:Float64Array.from({length:total},(_,row)=>row),flags}]});
  let plan=null;try{plan=planSplit(config,projection);}catch(error){assert.equal(error.code,'ML_CONTRACT_INVALID');}
  assert.equal(plan!==null,possible(sizes,percent,folds),`${sizes} at ${percent}% with ${folds} folds`);plan?made++:refused++;
 }
 assert.ok(made>300&&refused>300,`${made} made, ${refused} refused`);
});
test('ML06-P1-04: keeping repeats together allows equal class shares when nothing repeats, and only then',async()=>{
 const none=await classed([40,20],{},{rules:duplicates('keep-together',['x'])}),free=await classed([40,20],{}),made=await none.ml('prepare');assert.equal(made.projection.links.length,60);assert.ok(made.projection.links.every(set=>set===0));assert.deepEqual(made.report.repeats,{sets:0,rows:0,removed:0,crossing:0,differentTargets:0});
 assert.deepEqual([made.split.holdout,made.split.folds],[(await free.ml('prepare')).split.holdout,(await free.ml('prepare')).split.folds],'It is the split without the rule');
 // One real pair: refused by the planner, and by the contract for a plan that was made without looking.
 const {matchSplitPlan,projectionFingerprint,readMLProjection,config}=none,links=new Uint32Array(60);links[0]=links[1]=1;const linked=readMLProjection({...made.projection,repeats:{sets:1,rows:2,removed:0},links}),hash=projectionFingerprint(linked);
 assert.throws(()=>matchSplitPlan({...made.split,projection:hash},config,linked,hash),/Repeats cannot be kept together in a split with equal class shares/);assert.throws(()=>none.planSplit(config,linked),/Repeats cannot be kept together/);
 // Random splits are the same as without the rule too, and still protect a real pair.
 const random=async rules=>(await (await openSmall(XY,plain(50),{rules})).ml('prepare')).split;assert.deepEqual((await random(duplicates('keep-together',['x']))).holdout,(await random(NO)).holdout);
});
test('ML06-P1-05: a limit in a category column is refused at the first check, or its row is left out, and never becomes a category',async()=>{
 for(const [type,value] of [['number',index=>index%4],['integer',index=>index%4],['text',index=>'k'+index%4],['boolean',index=>index%2===0]]){
  const rows=Array.from({length:40},(_,index)=>[index===3?'<5':index===7?'>=9':value(index),index]),open=(censored,more={})=>openSmall([{name:'x',type},{name:'y',type:'number'}],rows,{predictors:[['x','category']],policies:{censored},...more});
  for(const policy of ['reject','use-limit','use-half-limit'])for(const action of ['check','prepare'])await assert.rejects((await open(policy)).ml(action),error=>error.code==='ML_DATA_REJECTED'&&/"x" is used as a category and has 2 values below or above a detection limit.*Leave those rows out.*row 4/.test(error.message)||assert.fail(type+' '+policy+' '+action+': '+error.message));
  const left=await open('exclude-row'),seen=await left.ml('check'),made=await left.ml('prepare');assert.deepEqual([counts(seen.excluded),made.projection.rowCount],[{censored:2},38]);assert.ok(by(made,left.id.x).levels.every(level=>!/[<>]|^[59]$/.test(level)),type);
 }
 // Names that only look like limits can be listed as levels. The worksheet then says that they are names.
 const ages=await openSmall([{name:'x',type:'text',levels:['<40','40-60','>60']},{name:'y',type:'number'}],Array.from({length:40},(_,index)=>[['<40','40-60','>60'][index%3],index]),{predictors:[['x','category']]});assert.deepEqual(by(await ages.ml('prepare'),ages.id.x).levels,['<40','40-60','>60']);
 // As a number, the same column still follows the policy, and as a key "<5" is not "<=5" or 5.
 const limits=await openSmall(XY,[...plain(30),['<5',1],['<=5',2],['<5',3],[5,4]],{policies:{censored:'use-limit'},rules:duplicates('report',['x'])}),made=await limits.ml('prepare');assert.deepEqual([...by(made,limits.id.x).flags].slice(30),[3,3,3,0]);assert.deepEqual(made.report.repeats,{sets:2,rows:4,removed:0,crossing:made.report.repeats.crossing,differentTargets:made.report.repeats.differentTargets});
 const classTarget=await openSmall([{name:'x',type:'number'},{name:'y',type:'text'}],Array.from({length:40},(_,index)=>[index,index===5?'<5':index%2?'a':'b']),{task:'classification',policies:{censored:'exclude-row'}});assert.deepEqual(by(await classTarget.ml('prepare'),classTarget.id.y).levels,['a','b']);
});
test('ML06-P1-05: whatever passes the check can be prepared',async()=>{
 const values=[1,2,3,null,'<5','>9','<=1','text',true,'0.5'];let passed=0,refused=0;
 for(const type of ['number','integer','text','boolean'])for(const as of ['numeric','category'])for(const censored of ['reject','exclude-row','use-limit','use-half-limit'])for(const invalidPredictor of ['reject','treat-as-blank'])for(const odd of values){
  const world=await openSmall([{name:'x',type},{name:'y',type:'number'}],Array.from({length:30},(_,index)=>[index===4?odd:type==='text'?'k'+index%3:type==='boolean'?index%2===0:index%3,index]),{predictors:[['x',as]],policies:{censored,invalidPredictor}}).catch(error=>{if(error.code?.startsWith('ML_'))throw error;return null;});
  if(!world)continue;let check=null;try{check=await world.ml('check');}catch(error){assert.match(error.code,/^ML_DATA_/);refused++;await assert.rejects(world.ml('prepare'),{message:error.message});continue;}
  const made=await world.ml('prepare');assert.equal(made.projection.rowCount,check.usable);passed++;
 }
 assert.ok(passed>150&&refused>100,`${passed} passed, ${refused} refused`);
});
test('ML06-P1-06: impossible counts of repeated rows are refused, and real ones always add up',async()=>{
 const rows=[...plain(30),[0,0],[0,0],[1,1]],prepare=async mode=>{const world=await openSmall(XY,rows,{rules:duplicates(mode,['x'])});return {...world,made:await world.ml('prepare',{confirm:(await world.ml('check')).confirm})};};
 const expected={report:{sets:2,rows:5,removed:0},'keep-together':{sets:2,rows:5,removed:0},remove:{sets:2,rows:5,removed:3}};
 for(const mode of Object.keys(expected)){
  const {made:{projection},readMLProjection}=await prepare(mode),{repeats,rowCount}=projection;assert.deepEqual(repeats,expected[mode]);assert.equal(rowCount,mode==='remove'?30:33);assert.ok(repeats.rows<=rowCount+repeats.removed);
  const bad=[{sets:2,rows:rowCount+repeats.removed+1,removed:repeats.removed},{sets:500,rows:99999,removed:0},{sets:3,rows:5,removed:repeats.removed},{sets:0,rows:5,removed:repeats.removed},{sets:2,rows:3,removed:repeats.removed},{sets:2,rows:5,removed:repeats.removed+1},{sets:2,rows:5,removed:-1},{sets:2.5,rows:5,removed:repeats.removed},{sets:2,rows:Number.MAX_SAFE_INTEGER,removed:repeats.removed}];
  for(const item of bad)assert.throws(()=>readMLProjection({...projection,repeats:item}),{code:'ML_CONTRACT_INVALID'},mode+' '+JSON.stringify(item));
 }
 // Removing: more sets than rows that stayed, with every other sum made to fit. Only the eligible rows can say that this is impossible.
 const {made:{projection},readMLProjection}=await prepare('remove'),forged={...projection,sourceRowCount:30+31,excluded:[{reason:'duplicate',count:31}],repeats:{sets:31,rows:62,removed:31}};assert.throws(()=>readMLProjection(forged),/more repeated rows than rows that could be used/);
 // Rows that were left out for another reason were never looked at, so they cannot be repeats.
 const {made:{projection:report}}=await prepare('report');assert.throws(()=>readMLProjection({...report,sourceRowCount:60,excluded:[{reason:'missing-target',count:27}],repeats:{sets:2,rows:40,removed:0}}),/more repeated rows than rows/);
});

// ML06-P1-07, from the second audit, at commit 99e94010. PyPlot's own validator is the judge in every one of these tests.
const BLANKS=[{blankIsMissing:true,whitespaceIsMissing:false},{blankIsMissing:true,whitespaceIsMissing:true},{blankIsMissing:false,whitespaceIsMissing:false},{blankIsMissing:false,whitespaceIsMissing:true}],SETTING={'':'Empty text is missing','  ':'Whitespace-only text is missing','\t':'Whitespace-only text is missing'};
const judged=async(type,policy,value)=>{const {createObservationValidator}=await load(CORE+'validation-values.mjs'),{normalizeValidationPolicy}=await load(CORE+'validation-policy.mjs');return createObservationValidator({type},normalizeValidationPolicy(policy))(value).state;};
test('ML06-P1-07: the first settings are the ones that a worksheet starts with',async()=>{
 const {normalizeValidationPolicy}=await load(CORE+'validation-policy.mjs'),{blankIsMissing,whitespaceIsMissing}=normalizeValidationPolicy();assert.deepEqual({blankIsMissing,whitespaceIsMissing},BLANKS[0]);
 assert.deepEqual([await judged('number',{},'  '),await judged('number',{},''),await judged('text',{},'  '),await judged('text',{blankIsMissing:false},'')],['invalid','missing','valid','valid']);
});
test('ML06-P1-07: a number column with empty text or spaces follows the settings of the worksheet, for predictors, targets and weights',async()=>{
 for(const policy of [undefined,...BLANKS])for(const type of ['number','integer'])for(const value of ['','  ','\t',null]){
  const state=await judged(type,policy??{},value),columns=['x','y','w'].map(name=>({name,type,...(policy?{validationPolicy:policy}:{})})),open=(column,policies={})=>openSmall(columns,Array.from({length:30},(_,row)=>['x','y','w'].map(name=>name===column&&row===4?value:row%7+1)),{weight:'w',policies}),label=JSON.stringify([policy,type,value,state]);
  assert.ok(['missing','invalid'].includes(state),label);
  const strict=await open('x');
  if(state==='invalid')for(const action of ['check','prepare'])await assert.rejects(strict.ml(action),{code:'ML_DATA_REJECTED',message:/"x" has 1 value that cannot be read.*row 5/},label);
  const world=state==='invalid'?await open('x',{invalidPredictor:'treat-as-blank'}):strict,made=await world.ml('prepare'),x=by(made,world.id.x);
  assert.equal(x.flags[4],world.CELL[state],label);assert.ok(Number.isNaN(x.values[4]),label);
  const training=made.report.training[0],trained=[...made.split.holdout.train].includes(4)?1:0;assert.deepEqual([training.missing,training.invalid],state==='invalid'?[0,trained]:[trained,0],label);
  assert.deepEqual(counts((await (await open('y')).ml('check')).excluded),{[state+'-target']:1},label);assert.deepEqual(counts((await (await open('w')).ml('check')).excluded),{[state+'-weight']:1},label);
 }
});
test('ML06-P1-07: in a text column, spaces and empty text are missing only if the worksheet says so, and real text without a name is refused early',async()=>{
 const classes=row=>row%2?'a':'b';
 for(const policy of [undefined,...BLANKS])for(const value of ['','  ','\t',null]){
  const state=await judged('text',policy??{},value),text={type:'text',...(policy?{validationPolicy:policy}:{})},label=JSON.stringify([policy,value,state]);
  const predictor=()=>openSmall([{name:'x',...text},{name:'y',type:'number'}],Array.from({length:30},(_,row)=>[row===4||row===9?value:classes(row),row]),{predictors:[['x','category']]});
  const target=(policies={})=>openSmall([{name:'x',type:'number'},{name:'y',...text}],Array.from({length:30},(_,row)=>[row,row===4||row===9?value:classes(row)]),{task:'classification',policies});
  if(state==='missing'){
   const world=await predictor(),made=await world.ml('prepare'),x=by(made,world.id.x);assert.deepEqual([x.flags[4],x.codes[4],x.levels],[world.CELL.missing,0,['a','b']],label);assert.deepEqual(counts((await (await target()).ml('check')).excluded),{'missing-target':2},label);
   await assert.rejects((await target({missingTarget:'reject'})).ml('check'),/"y" is the target and has 2 rows without a usable value/,label);continue;
  }
  assert.equal(state,'valid',label);
  // Not missing, so it may be left out by no policy. The message names the setting as the worksheet shows it.
  for(const [name,open] of [['x',predictor],['y',target]])for(const action of ['check','prepare'])await assert.rejects((await open()).ml(action),error=>error.code==='ML_DATA_REJECTED'&&error.message.startsWith(`"${name}" is used as a category and has 2 values of ${value===''?'empty text':'only spaces'}.`)&&error.message.includes(`Turn on "${SETTING[value]}" there, or enter a name. The first is in row 5`)||assert.fail(label+' '+error.message));
 }
 const page=await read('pyplot/index.html');for(const setting of new Set(Object.values(SETTING)))assert.ok(page.includes(setting),'The worksheet shows this setting');
});
test('ML06-P1-07: names with spaces around them stay as they are, and a true/false column follows the validator',async()=>{
 const world=await openSmall([{name:'x',type:'text'},{name:'y',type:'number'}],Array.from({length:30},(_,row)=>[[' a','a','a '][row%3],row]),{predictors:[['x','category']]});assert.deepEqual(by(await world.ml('prepare'),world.id.x).levels,[' a','a','a ']);
 for(const policy of BLANKS)for(const value of ['','  ']){
  const state=await judged('boolean',policy,value),flags=await openSmall([{name:'x',type:'boolean',validationPolicy:policy},{name:'y',type:'number'}],Array.from({length:30},(_,row)=>[row===4?value:row%2===0,row]),{predictors:[['x','category']],policies:{invalidPredictor:'treat-as-blank'}}),made=await flags.ml('prepare');
  assert.equal(by(made,flags.id.x).flags[4],flags.CELL[state]);
 }
});
test('ML06-P1-07: as a key, missing text repeats only if asked, real text always repeats itself, and unreadable cells never do',async()=>{
 for(const type of ['text','number'])for(const policy of [undefined,...BLANKS])for(const value of ['','  '])for(const blanks of ['differ','match']){
  const state=await judged(type,policy??{},value),key=row=>row<30?(type==='text'?'k'+row:row):value,world=await openSmall([{name:'key',type,...(policy?{validationPolicy:policy}:{})},...XY],Array.from({length:32},(_,row)=>[key(row),row,row]),{identifiers:['key'],rules:duplicates('report',['key'],{blanks})});
  const repeats=state==='valid'||state==='missing'&&blanks==='match';assert.deepEqual((await world.ml('check')).repeats,repeats?{sets:1,rows:2,removed:0,examples:[[31,32]]}:{sets:0,rows:0,removed:0,examples:[]},JSON.stringify([type,policy,value,blanks,state]));
 }
 // Empty text and spaces are two different texts, and a missing cell is neither.
 const mixed=await openSmall([{name:'key',type:'text',validationPolicy:BLANKS[2]},...XY],[...Array.from({length:30},(_,row)=>['k'+row,row,row]),['',1,1],['  ',2,2],[null,3,3]],{identifiers:['key'],rules:duplicates('report',['key'],{blanks:'match'})});assert.equal((await mixed.ml('check')).repeats.sets,0);
});
test('ML06-P1-07: a group follows the settings too, and settings of the whole worksheet count when a column has none',async()=>{
 for(const policy of BLANKS)for(const value of ['','  ']){
  const state=await judged('text',policy,value),world=await openSmall([{name:'heat',type:'text',validationPolicy:policy},...XY],Array.from({length:40},(_,row)=>[row<4?value:'H'+(row>>2),row,row]),{group:'heat'}),made=await world.ml('prepare');
  assert.deepEqual(counts(made.projection.excluded),state==='missing'?{'missing-group':4}:{});if(state==='valid'){const side=new Set(made.split.holdout.test);assert.equal(new Set([0,1,2,3].map(row=>side.has(row))).size,1,'It is one real group, so it stays together');}
 }
 const lib=await all(),ask=lib.createWorkerService(),sheet=ask('register',{input:{name:'s',source:{kind:'manual'},validationPolicy:{whitespaceIsMissing:true},columns:[{name:'x',type:'text'},{name:'y',type:'number'}],rows:Array.from({length:30},(_,row)=>[row===4?'  ':'k'+row%3,row])}}),base=await openSmall(XY,plain(30));
 const config={...base.config,source:{datasetId:sheet.id,version:1},roles:{...base.config.roles,target:sheet.columns[1].id,predictors:[{columnId:sheet.columns[0].id,as:'category'}]}},made=await ask('mlData',{action:'prepare',config});assert.equal(made.projection.columns.find(column=>column.type==='category').flags[4],lib.CELL.missing);
});
