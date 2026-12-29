import {DataError} from './data-error.mjs';
import {datasetReader} from './dataset.mjs';
import {checkFields} from './validation-policy.mjs';
import {createObservationValidator} from './validation-values.mjs';
import {leastSquares} from './two-way-anova-model.mjs';
import {auditSpacing,designBasis,searchOptimal,shuffleOptimal} from './doe-optimal-search.mjs';
import {yieldToEventLoop} from './ingest/yield-to-event-loop.mjs';

export const OPTIMAL='doe-optimal',OPTIMAL_NAME='Optimal Design';
export const OPTIMAL_TASKS=[['select','Select runs'],['exchange','Improve by exchanging runs'],['augment','Augment an existing design'],['evaluate','Audit an existing design']];
export const OPTIMAL_CRITERIA=[['d-optimal','D-optimal'],['distance','Distance-based (maximin)']];
export const OPTIMAL_MODELS=[['none','None (distance only)'],['main','Main effects'],['interactions','Main effects and two-factor interactions'],
 ['quadratic','Full quadratic response surface'],['mixture-linear','Scheffé linear (proportions)'],['mixture-quadratic','Scheffé quadratic (proportions)']];
export const OPTIMAL_LIMITS=Object.freeze({candidates:400,runs:80,terms:24,levels:16,grid:25000});
export const OPTIMAL_FACTOR_TYPES=['number','integer','boolean','text'];
const invalid=(message,code='INVALID_STATISTICAL_REQUEST')=>{throw new DataError(code,message);};
const measure=value=>typeof value==='number'&&Number.isFinite(value)&&Math.abs(value)<=1e90;
const label=value=>typeof value==='string'&&value.trim().length>0&&value.length<=256;
const scalar=value=>measure(value)||label(value)||typeof value==='boolean';
const id=value=>typeof value==='string'&&value.length>0&&value.length<=4096;
const integer=(value,lo,hi)=>Number.isInteger(value)&&value>=lo&&value<=hi;
const sum=values=>values.reduce((a,b)=>a+b,0);
const dot=(a,b)=>sum(a.map((value,i)=>value*b[i]));
const same=(a,b)=>a.length===b.length&&a.every((value,i)=>value===b[i]);
const mixture=model=>model.startsWith('mixture-');
const choice=(values,value)=>values.some(([key])=>key===value);
const pairs=count=>Array.from({length:count},(_,a)=>Array.from({length:count-a-1},(_,i)=>[a,a+i+1])).flat();
const unique=values=>[...new Set(values)];
const blank=value=>value==null||typeof value==='string'&&value.trim()==='';

export function normalizeOptimalOptions(input,columnId){
 checkFields(input,['columnIds','factors','statusId','completedIds','criterion','task','pool','model','constraints',
  'size','seed','starts','passes','replicates','randomize','display','horizontal','vertical'],'INVALID_STATISTICAL_REQUEST');
 const criterion=input.criterion??'d-optimal',task=input.task??'select',pool=input.pool??'worksheet';
 const model=input.model??(criterion==='d-optimal'?'main':'none');
 if(!choice(OPTIMAL_CRITERIA,criterion)||!choice(OPTIMAL_TASKS,task)||!choice(OPTIMAL_MODELS,model)||
    !['worksheet','grid'].includes(pool)||criterion==='d-optimal'&&model==='none'||pool==='grid'&&task==='evaluate')
  invalid('Choose a task, candidate pool and compatible model.');
 if(!Array.isArray(input.factors)||input.factors.length<1||input.factors.length>8||input.factors[0]?.id!==columnId||
    mixture(model)&&input.factors.length<2)invalid('Choose 1 to 8 factor columns, or at least 2 mixture components.');
 const factors=input.factors.map(factor=>{
  checkFields(factor,['id','levels'],'INVALID_STATISTICAL_REQUEST');
  const levels=factor.levels??[];
  if(!id(factor.id)||!Array.isArray(levels)||(pool==='grid'&&(!integer(levels.length,2,OPTIMAL_LIMITS.levels)||
    levels.some(level=>!scalar(level)||typeof level!==typeof levels[0])||unique(levels).length!==levels.length))||
    (pool==='worksheet'&&levels.length))invalid('Choose factor columns and enter distinct grid levels of the same type.');
  return {id:factor.id,levels:[...levels]};
 });
 const completedIds=input.completedIds??[],statusId=input.statusId??null;
 if(!Array.isArray(completedIds)||completedIds.length>12)invalid('Choose up to 12 measurement columns for protecting completed rows.');
 const used=[...factors.map(item=>item.id),...(statusId===null?[]:[statusId]),...completedIds];
 if(used.some(value=>!id(value))||unique(used).length!==used.length||!Array.isArray(input.columnIds)||!same(used,input.columnIds))
  invalid('Each worksheet column can have only one design role.');
 const size=input.size??12,seed=input.seed??42,starts=input.starts??4,passes=input.passes??8,replicates=input.replicates??1;
 if(!integer(size,1,OPTIMAL_LIMITS.runs)||!integer(seed,0,0xffffffff)||!integer(starts,1,8)||!integer(passes,0,16)||
    !integer(replicates,1,4)||((pool!=='grid'||criterion==='distance')&&replicates!==1)||
    (input.randomize!==undefined&&typeof input.randomize!=='boolean'))invalid('Check the run count, seed, search limits and replication settings.');
 const constraints=input.constraints??[];
 if(!Array.isArray(constraints)||constraints.length>12)invalid('Enter up to 12 linear inequalities.');
 const inequalities=constraints.map(item=>{
  checkFields(item,['weights','max'],'INVALID_STATISTICAL_REQUEST');
  if(!Array.isArray(item.weights)||item.weights.length!==factors.length||item.weights.some(value=>!measure(value))||
     item.weights.every(value=>value===0)||!measure(item.max))invalid('Each constraint requires one numeric weight per factor and a numeric upper bound.');
  return {weights:[...item.weights],max:item.max};
 });
 const display=input.display??'coverage',horizontal=input.horizontal??0,
  vertical=input.vertical===undefined?(factors.length>1?(horizontal===0?1:0):null):input.vertical;
 if(!['coverage','leverage'].includes(display)||display==='leverage'&&model==='none'||
    !integer(horizontal,0,factors.length-1)||(vertical!==null&&(!integer(vertical,0,factors.length-1)||vertical===horizontal)))
  invalid('Choose a valid design view and different coverage axes.');
 return {columnIds:used,factors,statusId,completedIds:[...completedIds],criterion,task,pool,model,constraints:inequalities,
  size,seed,starts,passes,replicates,randomize:Boolean(input.randomize),display,horizontal,vertical};
}

export function optimalColumns(dataset,{source,options}){
 const indices=new Map(options.columnIds.map(id=>[id,dataset.columns.findIndex(column=>column.id===id)]));
 if(dataset.schemaVersion!==source.datasetSchemaVersion||[...indices.values()].some(index=>index<0))invalid('The source schema or selected columns have changed.');
 const columns=options.factors.map(({id})=>dataset.columns[indices.get(id)]);
 const numeric=columns.map(column=>['number','integer'].includes(column.type));
 if(columns.some(column=>!OPTIMAL_FACTOR_TYPES.includes(column.type)))invalid('Factors must be numeric, Boolean or text columns.');
 if(mixture(options.model)&&numeric.some(value=>!value))invalid('Scheffé models require numeric components recorded as proportions.');
 if(options.constraints.some(rule=>rule.weights.some((value,i)=>value!==0&&!numeric[i])))invalid('Linear constraints can only reference numeric factors.');
 for(const [i,factor] of options.factors.entries())if(factor.levels.some(value=>
  typeof value!==(numeric[i]?'number':columns[i].type==='boolean'?'boolean':'string')||columns[i].type==='integer'&&!Number.isSafeInteger(value)))
  invalid('Grid levels must agree with the worksheet type for '+columns[i].name+'.');
 return {indices,columns,numeric};
}

function feasible(point,options,numeric){
 if(mixture(options.model)&&(point.some(value=>value<0||value>1)||Math.abs(sum(point)-1)>1e-9))return false;
 return options.constraints.every(rule=>{
  const contributions=rule.weights.map((weight,i)=>numeric[i]?weight*point[i]:0);
  return sum(contributions)-rule.max<=1e-10*Math.max(1,Math.abs(rule.max),...contributions.map(Math.abs));
 });
}

function status(raw){
 if(blank(raw))return 'candidate';
 const value=String(raw).trim().toLowerCase().replace(/^−/,'-');
 if(['0','candidate','available'].includes(value))return 'candidate';
 if(['1','selected','initial','planned'].includes(value))return 'initial';
 if(['-1','mandatory','required','keep','protected'].includes(value))return 'mandatory';
 if(['-2','excluded','exclude','blocked'].includes(value))return 'excluded';
 if(['completed','complete','done'].includes(value))return 'completed';
 return null;
}

function gridCandidates(options,numeric,occupied,excluded){
 const levels=options.factors.map(factor=>factor.levels);
 const product=levels.reduce((count,list)=>count*list.length,1),available=[];
 if(product>OPTIMAL_LIMITS.grid)invalid('The Cartesian grid exceeds '+OPTIMAL_LIMITS.grid+' combinations. Use fewer levels.');
 let filtered=0;
 for(let ordinal=0;ordinal<product;ordinal++){
  let index=ordinal;
  const point=levels.map(list=>{
   const value=list[index%list.length];
   index=Math.floor(index/list.length);return value;
  });
  const key=JSON.stringify(point);
  if(occupied.has(key)||excluded.has(key)||!feasible(point,options,numeric)){filtered++;continue;}
  for(let rep=1;rep<=options.replicates;rep++)available.push({id:'G'+(ordinal+1)+(options.replicates>1?'.'+rep:''),point,status:'candidate',row:null,rowId:null});
  if(available.length>OPTIMAL_LIMITS.candidates)invalid('The eligible grid exceeds '+OPTIMAL_LIMITS.candidates+' candidate rows. Reduce the levels or add constraints.');
 }
 return {available,filtered};
}

function coding(records,columns,numeric,options){
 const values=columns.map((_,i)=>unique(records.map(row=>row.point[i])));
 const settings=values.map((list,i)=>{
  if(numeric[i]){
   const levels=options.pool==='grid'&&!mixture(options.model)?options.factors[i].levels:list;
   const min=Math.min(...levels),max=Math.max(...levels);
   return {name:columns[i].name,min,max};
  }
  if(list.length>OPTIMAL_LIMITS.levels)invalid('Categorical factor '+columns[i].name+' has more than '+OPTIMAL_LIMITS.levels+' levels.');
  const levels=(options.pool==='grid'?options.factors[i].levels:list).slice().sort((a,b)=>a<b?-1:a>b?1:0);
  return {name:columns[i].name,levels};
 });
 const distance=records.map(({point})=>point.flatMap((value,i)=>{
  const spec=settings[i];
  return numeric[i]?[mixture(options.model)?value:spec.max>spec.min?(value-spec.min)/(spec.max-spec.min):0]:
   spec.levels.map(level=>level===value?Math.SQRT1_2:0);
 }));
 if(options.model==='none')return {settings,distance,model:null,terms:[]};
 const termPairs=pairs(columns.length),names=columns.map(column=>column.name);
 if(mixture(options.model)){
  const quadratic=options.model==='mixture-quadratic',terms=[...names,...(quadratic?termPairs.map(([a,b])=>names[a]+' × '+names[b]):[])];
  return {settings,distance,terms,model:records.map(({point})=>[...point,...(quadratic?termPairs.map(([a,b])=>point[a]*point[b]):[])])};
 }
 const mainNames=settings.map((item,i)=>numeric[i]?[names[i]]:item.levels.slice(0,-1).map(value=>names[i]+' = '+value));
 const crossed=options.model!=='main',squared=options.model==='quadratic';
 const terms=['Intercept',...mainNames.flat(),
  ...(crossed?termPairs.flatMap(([a,b])=>mainNames[a].flatMap(left=>mainNames[b].map(right=>left+' × '+right))):[]),
  ...(squared?names.filter((_,i)=>numeric[i]).map(name=>name+'²'):[])];
 if(terms.length>OPTIMAL_LIMITS.terms)invalid('This model exceeds '+OPTIMAL_LIMITS.terms+' coefficients. Use fewer categorical levels, factors or interactions.');
 const model=records.map(({point})=>{
  const main=point.map((value,i)=>{
   const item=settings[i];
   if(numeric[i])return [item.max===item.min?0:2*(value-item.min)/(item.max-item.min)-1];
   return item.levels.slice(0,-1).map(level=>value===item.levels.at(-1)?-1:Number(level===value));
  });
  return [1,...main.flat(),...(crossed?termPairs.flatMap(([a,b])=>main[a].flatMap(x=>main[b].map(y=>x*y))):[]),
   ...(squared?main.filter((_,i)=>numeric[i]).map(([x])=>x*x):[])];
 });
 return {settings,distance,terms,model};
}

function conditionNumber(matrix,terms){
 const k=terms.length;
 const gram=Array.from({length:k},(_,i)=>Array.from({length:k},(_,j)=>sum(matrix.map(row=>row[i]*row[j]))));
 for(let step=0;step<70*k*k;step++){
  let a=0,b=0,largest=0;
  for(let i=0;i<k;i++)for(let j=i+1;j<k;j++)if(Math.abs(gram[i][j])>largest){a=i;b=j;largest=Math.abs(gram[i][j]);}
  const aa=gram[a][a],bb=gram[b][b],ab=gram[a][b];
  if(largest<1e-12*Math.max(1,Math.abs(aa),Math.abs(bb)))break;
  const angle=.5*Math.atan2(2*ab,bb-aa),c=Math.cos(angle),s=Math.sin(angle);
  for(let j=0;j<k;j++)if(j!==a&&j!==b){
   const left=gram[j][a],right=gram[j][b];
   gram[a][j]=gram[j][a]=c*left-s*right;gram[b][j]=gram[j][b]=s*left+c*right;
  }
  gram[a][a]=c*c*aa-2*s*c*ab+s*s*bb;gram[b][b]=s*s*aa+2*s*c*ab+c*c*bb;
  gram[a][b]=gram[b][a]=0;
 }
 const eigenvalues=gram.map((row,i)=>row[i]),min=Math.min(...eigenvalues);
 return min>0?Math.sqrt(Math.max(...eigenvalues)/min):null;
}

function audit(indices,code,keys){
 if(!indices.length)return null;
 const {distance,model,terms}=code,spacing=auditSpacing(indices,keys,distance),n=indices.length,p=terms.length;
 const metrics={runs:n,replicates:n-spacing.distinct,...spacing,rank:null,parameters:p,aliases:[],logDet:null,dRootPerRun:null,
  condition:null,maxLeverage:null,leverages:Array(n).fill(null)};
 if(!model)return metrics;
 const matrix=indices.map(index=>model[index]),basis=designBasis(terms.map((_,j)=>matrix.map(row=>row[j])));
 metrics.rank=basis.rank;metrics.aliases=basis.dependent.map(i=>terms[i]);
 if(basis.rank<p)return metrics;
 const fit=leastSquares(matrix,matrix.map(()=>0));
 if(!fit)return metrics;
 metrics.logDet=fit.logDetInformation;metrics.dRootPerRun=Math.exp(fit.logDetInformation/p)/n;
 metrics.leverages=matrix.map(row=>fit.leverage(row));metrics.maxLeverage=Math.max(...metrics.leverages);
 metrics.condition=conditionNumber(matrix,terms);
 return metrics;
}

export async function computeOptimal(dataset,request,{signal,onProgress}={}){
 const options=request.options,{indices,columns,numeric}=optimalColumns(dataset,request),reader=datasetReader(dataset);
 if(request.selection||dataset.rowCount>4096)invalid('Use a complete worksheet of up to 4,096 source rows for design planning.');
 const checks=columns.map(column=>createObservationValidator(column,column.validationPolicy??dataset.validationPolicy,reader.storedType(indices.get(column.id))));
 const records=[],excludedPoints=new Set(),excluded={unavailable:0,explicit:0,filtered:0,grid:0};
 const allExisting=options.pool==='grid'&&options.task==='augment'&&!options.statusId&&!options.completedIds.length;
 for(let i=0;i<dataset.rowCount;i++){
  if(i%128===0){await yieldToEventLoop();if(signal?.aborted)invalid('Optimal design search cancelled.','ABORTED');}
  const get=id=>reader.value(i,indices.get(id));
  const mark=options.statusId?status(get(options.statusId)):allExisting?'initial':'candidate';
  if(!mark)invalid('Unrecognized run status at source row '+(i+1)+'.');
  const measured=options.completedIds.some(id=>!blank(get(id)));
  if(mark==='excluded'&&measured)invalid('Source row '+(i+1)+' is marked excluded and contains a completed measurement.');
  const state=measured?'completed':mark;
  const protect=['mandatory','completed','initial'].includes(state);
  const point=options.factors.map(item=>get(item.id));
  if(state==='excluded'){
   excluded.explicit++;if(point.every(scalar))excludedPoints.add(JSON.stringify(point));continue;
  }
  if(options.pool==='grid'&&!protect)continue;
  if(reader.hidden(i)&&!protect){excluded.filtered++;continue;}
  const valid=point.every((value,j)=>scalar(value)&&checks[j](value).state==='valid'&&
   (numeric[j]?measure(value):columns[j].type==='boolean'?typeof value==='boolean':typeof value==='string'));
  if(!valid||!feasible(point,options,numeric)){
   if(protect)invalid('Protected or initial source row '+(i+1)+' has invalid or infeasible factor settings.');
   excluded.unavailable++;continue;
  }
  if(options.pool==='grid'&&point.some((value,j)=>{
   const levels=options.factors[j].levels;
   return numeric[j]?value<Math.min(...levels)||value>Math.max(...levels):!levels.includes(value);
  }))invalid('Protected or initial source row '+(i+1)+' is outside the declared grid region.');
  records.push({id:'W'+(i+1),row:i+1,rowId:reader.rowId(i),point,status:state});
 }
 if(options.pool==='grid'){
  const grid=gridCandidates(options,numeric,new Set(records.map(row=>JSON.stringify(row.point))),excludedPoints);
  records.push(...grid.available);excluded.grid=grid.filtered;
 }
 if(!records.length||records.length>OPTIMAL_LIMITS.candidates)invalid('The candidate pool must contain 1 to '+OPTIMAL_LIMITS.candidates+' feasible runs.');
 const keys=records.map(row=>JSON.stringify(row.point)),code=coding(records,columns,numeric,options);
 if(code.terms.length>OPTIMAL_LIMITS.terms)invalid('This model exceeds '+OPTIMAL_LIMITS.terms+' coefficients. Select fewer mixture components or terms.');
 const marked=records.flatMap((row,i)=>row.status==='candidate'?[]:[i]);
 const protectedRuns=marked.filter(i=>records[i].status!=='initial');
 const existing=options.task==='evaluate'&&!marked.length?records.map((_,i)=>i):marked;
 if(existing.length>OPTIMAL_LIMITS.runs&&options.task!=='select')invalid('Audit, augmentation and exchange support up to '+OPTIMAL_LIMITS.runs+' existing runs.');
 const locked=options.task==='augment'?marked:protectedRuns;
 const available=records.map((_,i)=>i).filter(i=>!locked.includes(i));
 let searched=null,chosen=existing;
 if(options.task!=='evaluate'){
  if(options.task==='augment'&&(!marked.length||options.size<=marked.length))invalid('Mark the existing runs and enter a final count greater than their count.');
  if(options.task==='exchange'&&(!marked.length||options.size!==marked.length))invalid('For exchanges, mark an initial design and keep its total run count.');
  if(options.size<locked.length||options.size>records.length)invalid('The final run count cannot accommodate the protected runs or exceeds the candidate pool.');
  if(options.criterion==='distance'){
   const filled=new Set(locked.map(index=>keys[index]));
   const remaining=new Set(available.map(index=>keys[index]).filter(key=>!filled.has(key)));
   if(options.size-locked.length>remaining.size)invalid('The distance design needs more distinct eligible settings.');
   if(options.task==='exchange'&&marked.filter(index=>!locked.includes(index)).some(index=>
    marked.some(other=>other!==index&&keys[other]===keys[index])))invalid('For distance exchange, mark distinct movable settings. Repeated completed runs can stay protected.');
  }
  if(options.criterion==='d-optimal'){
   const fixedRank=designBasis(locked.map(index=>code.model[index])).rank;
   if(options.size-locked.length<code.terms.length-fixedRank||
      designBasis(code.model).rank<code.terms.length)invalid('The run budget or candidate pool cannot estimate every selected model term.');
  }
  searched=await searchOptimal({criterion:options.criterion,task:options.task,size:options.size,locked,initial:existing,free:available,
   model:code.model,vectors:code.distance,keys,seed:options.seed,starts:options.starts,passes:options.passes,signal,onProgress});
  chosen=searched.indices;
 }
 const keep=new Set(locked),selected=new Set(chosen),prior=new Set(existing);
 const old=chosen.filter(index=>prior.has(index)).sort((a,b)=>a-b),add=chosen.filter(index=>!prior.has(index));
 const ordered=[...old,...(options.randomize?shuffleOptimal(add,options.seed):[...add].sort((a,b)=>a-b))];
 const before=audit(existing,code,keys),after=audit(ordered,code,keys),poolAudit=audit(records.map((_,i)=>i),code,keys);
 if(searched&&options.criterion==='d-optimal'&&after.logDet===null)invalid('A full-rank design was not found under the current budget and constraints.');
 const schedule=ordered.map((index,i)=>({...records[index],order:i+1,leverage:after.leverages[i],
  disposition:options.task==='evaluate'?'Audited':keep.has(index)?'Protected':prior.has(index)?'Retained':'Added'}));
 const candidates=records.map((row,i)=>({...row,selected:selected.has(i),initial:prior.has(i)}));
 delete poolAudit.leverages;
 return {request,result:{name:dataset.name,columns:code.settings,terms:code.terms,excluded,before,after,poolAudit,candidates,schedule,search:searched?
  {proven:searched.proven,reason:searched.reason,starts:searched.starts,evaluations:searched.evaluations,
   initialScore:searched.initialScore?.every(Number.isFinite)?searched.initialScore:null,score:searched.score}:null}};
}
