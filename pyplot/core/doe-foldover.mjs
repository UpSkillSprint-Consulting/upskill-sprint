import { DataError } from './data-error.mjs';
import { datasetReader } from './dataset.mjs';
import { DOE_RUN_COLUMNS, factorialSchedule, sourceSchedule } from './doe-design.mjs';
import {normalizeExperiment} from './doe-experiment.mjs';
import { screeningMainAlias } from './doe-screening.mjs';

const invalid=message=>{throw new DataError('INVALID_DOE_DESIGN',message);};

export function prepareFactorialStage(dataset,{name,flip,seed,randomize,alphaMode,alpha,axialCenters,copies},stage){
 const axial=stage==='axial',replicate=stage==='replication';
 const base=dataset.source.doe;
 if(!base)invalid(axial?'Select a two-level factorial worksheet.':'Select a worksheet generated as a regular fraction or unfolded Plackett–Burman design.');
 const baseOrder=dataset.source.experiment?.order;
 const plan=replicate?{version:11,family:'replication',name,base,copies}:axial?{version:8,family:'axial-augmentation',name,base,seed,randomize,alphaMode,alpha,axialCenters}:
  {version:5,family:'foldover',name,base,flip,seed,randomize,separateFoldoverBlocks:true};
 const {recipe,runs}=factorialSchedule({...plan,baseOrder});
 if((axial||replicate)&&dataset.columns.some(({name})=>name.toLowerCase()==='stage'))
  invalid('Rename the existing Stage column before adding axial points.');
 const previous=sourceSchedule(base,baseOrder);
 const names=[...DOE_RUN_COLUMNS,...base.factors.map(({name})=>name)];
 if(dataset.rowCount!==previous.length||names.some((label,i)=>dataset.columns[i]?.name!==label))
  invalid('Restore the original DOE columns and rows before creating a foldover.');
 const reader=datasetReader(dataset);
 const cells=run=>[run.id,run.standard,run.order,run.block,run.point,run.replicate,...run.settings];
 const indexById=new Map(Array.from({length:dataset.rowCount},(_,i)=>[reader.value(i,0),i]));
 const data=previous.map(run=>{
  const i=indexById.get(run.id);
  if(i===undefined)invalid('Restore the original run IDs before adding an experiment stage.');
  if(reader.hidden(i)||cells(run).some((value,j)=>reader.value(i,j)!==value))
   invalid('Run '+(i+1)+' differs from the recorded schedule. Restore the planned settings and order before foldover.');
  return [...dataset.columns.map((_,column)=>reader.value(i,column)),...(axial?['Factorial']:replicate?['Original']:[])];
 });
 const newRuns=runs.slice(previous.length);
 const aliasRows=rows=>base.family==='plackett-burman'?rows.filter(row=>row.point==='Screening'||row.point==='Foldover'):rows;
 for(const run of newRuns)data.push([...cells(run),...Array(dataset.columnCount-names.length).fill(null),...(axial?['Axial']:replicate?[run.stage]:[])]);
 const released=dataset.source.experiment;
 const experiment=released?normalizeExperiment({...released,state:'In progress',
  order:[...runs].sort((a,b)=>a.standard-b.standard).map(run=>run.order)}):null;
 return {
  input:{name:recipe.name,source:{kind:'derived',parentDatasetId:dataset.id,parentVersion:dataset.version,doe:recipe,
    ...(experiment?{experiment}:{})},
   columns:axial||replicate?[...dataset.columns,{name:'Stage',type:'text'}]:dataset.columns,rows:data,...(dataset.validationPolicy?{validationPolicy:dataset.validationPolicy}:{})},
  preview:{original:previous.length,added:newRuns.length,rows:newRuns.slice(0,20).map(cells),columns:names,
   ...(replicate?{}:axial?{alpha:recipe.alpha,limits:base.factors.flatMap(({name,low,high},i)=>{
    const values=newRuns.map(run=>run.settings[i]);
    return Math.min(...values)<low||Math.max(...values)>high?[[name,Math.min(...values),Math.max(...values)]]:[];
   })}:{before:screeningMainAlias(aliasRows(previous).map(run=>run.codes),base.factors),after:screeningMainAlias(aliasRows(runs).map(run=>run.codes),base.factors)})},
 };
}
