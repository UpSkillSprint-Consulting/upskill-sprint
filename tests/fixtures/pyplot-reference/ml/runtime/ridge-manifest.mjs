// What the test model can do. The test page, the test worker and the Node tests read it. It is not the product's catalog.

/** Pinned like every other file the worker loads. */
export const PROBE_SHA256='40eb497a2ef437497d463b6d0f83ab54e4c411b46495d2a0d49f9ffb395c80fc';
const evidence='tests/fixtures/pyplot-reference/ml/runtime/evidence.json';
const method=(id,lane,settings,rest={})=>({id,version:1,lane,tasks:['regression'],settings,blanks:'refuses',encodes:false,sparse:{accepts:false,gives:'same',denseSetting:null},
 weights:false,probabilities:false,internalSplit:'none',explain:'none',limits:{rows:10000,encodedCells:840000},evidence,...rest});
const measure=(id,better)=>({id,task:'regression',better,probabilities:false,weights:false});
/** Memory and time one job needs. Generous on purpose: ten times the full table, which covers every copy that Ridge makes. */
export function ridgeCost({config,projection}){
 const levels=new Map(projection.columns.map(column=>[column.columnId,column.levels?.length??0])),{predictors}=config.roles;
 const columns=predictors.reduce((sum,item)=>sum+(item.as==='category'?levels.get(item.columnId)+1:1),0),table=projection.rowCount*columns*8;
 return {peakBytes:table*10+16*1024*1024,modelBytes:projection.rowCount*predictors.length*8+1024*1024,stepSeconds:5};
}
export const probeManifest=runtime=>({kind:'ml-capabilities',schemaVersion:1,runtime,splits:['grouped','grouped-ordered','ordered','random'],
 methods:[
  method('fill-number','numeric',{strategy:{type:'choice',options:['median','mean'],initial:'median'}},{blanks:'fills'}),
  method('standardize','numeric',{},{blanks:'keeps'}),
  method('fill-category','category',{label:{type:'choice',options:['Missing'],initial:'Missing'}},{blanks:'fills'}),
  method('one-hot','category',{minRows:{type:'number',min:1,max:500,whole:true,initial:1,tunable:false},dense:{type:'flag',initial:false}},{encodes:true,sparse:{accepts:false,gives:'sparse',denseSetting:'dense'}}),
  method('ridge','model',{alpha:{type:'number',min:.001,max:10000,whole:false,initial:1,tunable:true}},{sparse:{accepts:true,gives:'same',denseSetting:null},explain:'linear'})
 ],
 measures:[measure('rmse','lower'),measure('mae','lower'),measure('r2','higher')]});
