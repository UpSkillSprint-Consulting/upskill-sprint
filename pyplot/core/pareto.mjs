import {barChartColumns,computeBarChart,normalizeBarOptions} from './bar-chart.mjs';
import {DataError} from './data-error.mjs';

export const PARETO='pareto';
export const PARETO_NAME='Pareto Chart';

export function normalizeParetoOptions(input,columnId){
 const options=normalizeBarOptions(input,columnId);
 if(!['rows','sum'].includes(options.aggregation)||options.series||options.categoryOrder||
    options.layout==='columns'&&(options.category||options.top!==null)||options.percentile!==50||options.uncertainty!=='none'||options.rankColumn)
  throw new DataError('INVALID_STATISTICAL_REQUEST','Choose categories to count or nonnegative values to sum.');
 return {...options,sort:'descending',other:options.top!==null};
}

export function paretoColumns(dataset,request){
 return barChartColumns(dataset,request);
}

export async function computePareto(dataset,request,config){
 const data=await computeBarChart(dataset,request,config,{nonnegative:true});
 if(!data.result.categories)return data;
 const {categories}=data.result;
 const groups=new Map();
 for(const category of categories){
  const entry=category.entries[0];
  if(entry?.value===null&&entry.n>0)
   throw new DataError('STATISTICAL_RESOURCE_LIMIT','A category total is too large. Rescale the worksheet values first.');
  if(entry?.value==null)continue;
  const {key,label}=category.parent;
  if(!groups.has(key))groups.set(key,{key,label,bars:[]});
  groups.get(key).bars.push({key:category.key,series:entry.key,label:category.label,value:entry.value,n:entry.n});
 }
 const panels=[];
 for(const group of groups.values()){
  const total=group.bars.reduce((sum,bar)=>sum+bar.value,0);
  if(!total)continue;
  if(!Number.isFinite(total))
   throw new DataError('STATISTICAL_RESOURCE_LIMIT','The Pareto total is too large. Rescale the worksheet values first.');
  let running=0;
  const bars=group.bars.map((bar,index)=>{
   running+=bar.value;
   return {...bar,share:100*(bar.value/total),
    cumulative:index===group.bars.length-1?100:100*(running/total)};
  });
  panels.push({...group,total,bars});
 }
 const displayed=new Set(panels.flatMap(panel=>panel.bars.map(bar=>bar.key)));
 return {...data,result:{...data.result,categories:categories.filter(category=>displayed.has(category.key)),panels}};
}
