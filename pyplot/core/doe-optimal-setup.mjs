import {createTestForm} from './t-test-form.mjs';
import {OPTIMAL,OPTIMAL_NAME,OPTIMAL_TASKS,OPTIMAL_CRITERIA,OPTIMAL_MODELS,OPTIMAL_FACTOR_TYPES,OPTIMAL_LIMITS,normalizeOptimalOptions} from './doe-optimal.mjs';

const counts=Array.from({length:8},(_,i)=>[String(i+1),String(i+1)]);
const chosen=input=>[...input.selectedOptions].map(option=>option.value);
const show=(input,visible,busy)=>{input.parentElement.hidden=!visible;input.disabled=!visible||busy;};
const levelsFrom=(text,type)=>text.trim()?text.split('|').map(raw=>{
 const value=raw.trim();
 if(type==='boolean')return value.toLowerCase()==='true'?true:value.toLowerCase()==='false'?false:null;
 if(type==='integer'||type==='number')return value===''?NaN:Number(value);
 return value;
}):[];

export function createOptimalSetup(config){
 const {document}=config,{field,section,fill,start}=createTestForm(config,{method:OPTIMAL,name:OPTIMAL_NAME});
 const taskBox=section('Task and run budget'),task=field('Design task','',OPTIMAL_TASKS,taskBox),
  size=field('Final number of runs','number',null,taskBox),pool=field('Candidate pool','',[
   ['worksheet','Candidate rows in this worksheet'],['grid','Generate a grid from factor levels']],taskBox);
 Object.assign(size,{min:1,max:OPTIMAL_LIMITS.runs,step:1,value:12,required:true});
 const roles=section('Factors and candidate levels'),count=field('Number of factors','',counts,roles);count.value='2';
 const factors=Array.from({length:8},(_,i)=>{
  const box=document.createElement('fieldset'),legend=document.createElement('legend');
  legend.textContent='Factor '+(i+1);box.append(legend);roles.append(box);
  const column=field(legend.textContent+' column','',[],box),
   levels=field(legend.textContent+' grid levels (separate with |)','text',null,box);
  levels.maxLength=4120;return {box,column,levels};
 });
 const restrictions=section('Constraints and existing runs'),status=field('Worksheet run status column','',[],restrictions),
  complete=field('Measurement columns that mark completed runs','',[],restrictions);
 complete.multiple=true;complete.size=4;
 const roleHelp=document.createElement('p');
 roleHelp.textContent='In the status column, use candidate (0), selected (1), mandatory (−1), excluded (−2), or completed. Blank cells are candidates. A nonblank selected measurement protects its row.';
 restrictions.append(roleHelp);
 const wrapping=document.createElement('label'),constraints=document.createElement('textarea'),constraintHelp=document.createElement('p');
 wrapping.className='pp-field';constraints.setAttribute('aria-label','Linear constraints (JSON)');constraints.maxLength=4500;
 constraints.placeholder='[{"weights":[1,1],"max":10}]';constraints.rows=3;
 wrapping.append('Linear constraints (JSON)',constraints);restrictions.append(wrapping,constraintHelp);
 constraintHelp.textContent='Enter one weight per factor, in order. Each weighted sum must be at most max. Negate both sides for a lower bound. Use zero weight for categorical factors.';
 const optionsBox=section('Criterion and search'),criterion=field('Selection criterion','',OPTIMAL_CRITERIA,optionsBox),
  model=field('Model terms','',OPTIMAL_MODELS,optionsBox),seed=field('Search and run-order seed','number',null,optionsBox),
  starts=field('Search starts','number',null,optionsBox),passes=field('Exchange passes per start','number',null,optionsBox),
  replicates=field('Copies per grid setting','number',null,optionsBox),random=field('Randomize added runs','checkbox',null,optionsBox);
 for(const [input,max,value,min] of [[seed,0xffffffff,42,0],[starts,8,4,1],[passes,16,8,0],[replicates,4,1,1]])
  Object.assign(input,{min,max,step:1,value,required:true});
 model.value='main';
 const view=section('Chart'),display=field('Design chart','',[['coverage','Candidate coverage'],['leverage','Selected run leverage']],view),
  horizontal=field('Horizontal factor','',[],view),vertical=field('Vertical factor','',[],view);
 let dataset;
 const visibleFactors=()=>factors.slice(0,Number(count.value));
 const byId=id=>dataset?.columns.find(column=>column.id===id);
 function query(selection){
  const grid=pool.value==='grid',chosenFactors=visibleFactors().map(item=>({id:item.column.value,
   levels:grid?levelsFrom(item.levels.value,byId(item.column.value)?.type):[]}));
  const statusId=status.value||null,completedIds=chosen(complete);
  const columnIds=[...chosenFactors.map(factor=>factor.id),...[statusId].filter(Boolean),...completedIds];
  return {columnIds,selection,options:{factors:chosenFactors,criterion:criterion.value,task:task.value,pool:pool.value,model:model.value,
   statusId,completedIds,constraints:constraints.value.trim()?JSON.parse(constraints.value):[],
   size:task.value==='evaluate'?12:size.valueAsNumber,seed:seed.valueAsNumber,starts:starts.valueAsNumber,passes:passes.valueAsNumber,
   replicates:grid&&criterion.value==='d-optimal'?replicates.valueAsNumber:1,randomize:random.checked,display:display.value,
   horizontal:Number(horizontal.value),vertical:vertical.value===''?null:Number(vertical.value)}};
 }
 const frame=start({
  adopt(next){
   dataset=next;const columns=next?.columns??[],eligible=columns.filter(item=>OPTIMAL_FACTOR_TYPES.includes(item.type));
   const ordinary=eligible.filter(column=>!column.roles?.includes('identifier')&&!/^DOE (run |source |selection |candidate )/i.test(column.name));
   for(const [i,item] of factors.entries()){fill(item.column,eligible,'Choose a column');item.column.value=ordinary[i]?.id??'';item.levels.value='';}
   fill(status,columns.filter(item=>['text','number','integer'].includes(item.type)),'None');
   status.value=columns.findLast(column=>/^DOE run status(?: \(\d+\))?$/.test(column.name))?.id??'';
   fill(complete,columns);for(const option of complete.options)option.selected=false;
   constraints.value='';count.value=String(Math.max(1,Math.min(2,ordinary.length)));
   horizontal.value=vertical.value='';
  },
  sync(busy){
   const audit=task.value==='evaluate',d=criterion.value==='d-optimal';
   if(audit)pool.value='worksheet';
   const grid=pool.value==='grid',active=visibleFactors(),ids=active.map(item=>item.column.value);
   for(const control of [task,count,status,complete,criterion,model,display,constraints])control.disabled=busy;
   pool.disabled=busy||audit;
   show(size,!audit,busy);for(const control of [seed,starts,passes,random])show(control,!audit,busy);
   show(replicates,!audit&&grid&&d,busy);
   const none=[...model.options].find(option=>option.value==='none');
   none.disabled=d;if(d&&model.value==='none')model.value='main';
   const leverage=[...display.options].find(option=>option.value==='leverage');
   leverage.disabled=model.value==='none';if(leverage.disabled&&display.value==='leverage')display.value='coverage';
   for(const [i,item] of factors.entries()){
    const visible=i<active.length;
    item.box.hidden=!visible;show(item.column,visible,busy);show(item.levels,visible&&grid,busy);
    item.levels.placeholder=['number','integer'].includes(byId(item.column.value)?.type)?'Example 0 | 5 | 10':
     byId(item.column.value)?.type==='boolean'?'true | false':'Example Low | High';
   }
   for(const control of [status,complete])for(const option of control.options)option.disabled=option.value!==''&&ids.includes(option.value);
   if(status.selectedOptions[0]?.disabled)status.value='';
   for(const option of complete.options)if(option.disabled||option.value===status.value)option.selected=false;
   const axes=active.map((item,i)=>({id:String(i),name:byId(item.column.value)?.name??'Factor '+(i+1)}));
   const x=horizontal.value,y=vertical.value;
   fill(horizontal,axes);if(horizontal.value==='')horizontal.value='0';
   fill(vertical,axes.filter(item=>item.id!==horizontal.value),'Run position');
   if(y===''&&x===''&&axes.length>1)vertical.value='1';
   show(horizontal,display.value==='coverage',busy);show(vertical,display.value==='coverage',busy);
  },
  problem(){
   try{const {options,columnIds}=query(null);normalizeOptimalOptions({...options,columnIds},columnIds[0]);return '';}
   catch(error){return error instanceof SyntaxError?'Enter valid JSON for the linear constraints.':error.message;}
  },
  query:(_,selection)=>query(selection),
  title:({request})=>new Map(OPTIMAL_TASKS).get(request.options.task),
  restore(options){
   count.value=String(options.factors.length);
   options.factors.forEach((item,i)=>{factors[i].column.value=item.id;factors[i].levels.value=item.levels.join(' | ');});
   task.value=options.task;size.value=options.size;pool.value=options.pool;
   status.value=options.statusId??'';
   for(const option of complete.options)option.selected=options.completedIds.includes(option.value);
   constraints.value=options.constraints.length?JSON.stringify(options.constraints):'';
   criterion.value=options.criterion;model.value=options.model;seed.value=options.seed;starts.value=options.starts;
   passes.value=options.passes;replicates.value=options.replicates;random.checked=options.randomize;display.value=options.display;
   frame.sync();horizontal.value=String(options.horizontal);frame.sync();vertical.value=options.vertical==null?'':String(options.vertical);
  },
 });
 return frame.setup;
}
