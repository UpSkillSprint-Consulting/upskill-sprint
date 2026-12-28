import { DataError } from './data-error.mjs';
import { datasetReader } from './dataset.mjs';
import { DOE_RUN_COLUMNS, factorialSchedule } from './doe-design.mjs';
import { screeningMainAlias } from './doe-screening.mjs';

const invalid=message=>{throw new DataError('INVALID_DOE_DESIGN',message);};

export function prepareWorksheetFoldover(dataset,{name,flip,seed,randomize}){
 const base=dataset.source.doe;
 if(!base)invalid('Select a worksheet generated as a regular fraction or unfolded Plackett–Burman design.');
 const {recipe,runs}=factorialSchedule({version:5,family:'foldover',name,base,flip,seed,randomize});
 const previous=factorialSchedule(base).runs;
 const names=[...DOE_RUN_COLUMNS,...base.factors.map(({name})=>name)];
 if(dataset.rowCount!==previous.length||names.some((label,i)=>dataset.columns[i]?.name!==label))
  invalid('Restore the original DOE columns and rows before creating a foldover.');
 const reader=datasetReader(dataset);
 const cells=run=>[run.id,run.standard,run.order,run.block,run.point,run.replicate,...run.settings];
 const data=previous.map((run,i)=>{
  if(reader.hidden(i)||cells(run).some((value,j)=>reader.value(i,j)!==value))
   invalid('Run '+(i+1)+' differs from the recorded schedule. Restore the planned settings and order before foldover.');
  return dataset.columns.map((_,column)=>reader.value(i,column));
 });
 const newRuns=runs.slice(previous.length);
 for(const run of newRuns)data.push([...cells(run),...Array(dataset.columnCount-names.length).fill(null)]);
 return {
  input:{name:recipe.name,source:{kind:'derived',parentDatasetId:dataset.id,parentVersion:dataset.version,doe:recipe},
   columns:dataset.columns,rows:data,...(dataset.validationPolicy?{validationPolicy:dataset.validationPolicy}:{})},
  preview:{original:previous.length,added:newRuns.length,rows:newRuns.slice(0,20).map(cells),columns:names,
   before:screeningMainAlias(previous.map(run=>run.codes),base.factors),
   after:screeningMainAlias(runs.map(run=>run.codes),base.factors)},
 };
}
