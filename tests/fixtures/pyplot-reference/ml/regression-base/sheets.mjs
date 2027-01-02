// Turns a stored case into a worksheet and a configuration, in Node and in the browser. It works out no answer.
import {readMLConfig} from '../../../../../pyplot/core/ml/contracts/config.mjs';

export const step=(id,method,settings={})=>({id,method,methodVersion:1,settings,tune:{}});
export const inputOf=({columns,rows},name='Tests')=>({name,source:{kind:'manual'},columns:columns.map(([label,type])=>({name:label,type})),rows:structuredClone(rows)});
/** `ids` gives the column ID for each name. */
export function configOf(item,{source,ids}){
 return readMLConfig({kind:'ml-config',schemaVersion:1,analysisId:item.name,revision:1,source,task:'regression',
  roles:{target:ids.strength,predictors:item.predictors.map(([name,as])=>({columnId:ids[name],as})),group:item.split?.method==='random'||item.split?.method==='ordered'?null:ids.heat,time:item.split?.method.includes('ordered')?ids.cast:null,weight:null,identifiers:(item.rules?.keys??[]).map(name=>ids[name]),excluded:[]},
  policies:{missingTarget:'exclude',missingRole:'exclude',invalidPredictor:item.invalid??'reject',censored:item.censored??'use-half-limit'},
  split:{method:'grouped',testPercent:20,folds:4,seed:11,gapDays:0,rowsAreIndependent:false,...item.split},
  pipeline:{numeric:item.numeric,category:item.category,features:[],model:item.model,targetTransform:item.target??null},measure:item.measure,search:{mode:'fixed',candidates:1},budget:{seconds:300}});
}
/** The same worksheet with its target, the last column, multiplied. */
export const scaled=(sheet,scale)=>({...sheet,rows:sheet.rows.map(row=>[...row.slice(0,-1),row.at(-1)*scale])});
/** Enters a worksheet and returns what a configuration needs. `ask` is session.request or a worker service. */
export async function enter(ask,sheet){
 const {id,version,columns}=await ask('register',{input:inputOf(sheet)});return {source:{datasetId:id,version},ids:Object.fromEntries(columns.map(column=>[column.name,column.id]))};
}
export async function prepare(ask,item,entered){
 const config=configOf(item,entered),{confirm}=await ask('mlData',{action:'check',config}),made=await ask('mlData',{action:'prepare',config,...(item.rules?{rules:{kind:'ml-row-rules',schemaVersion:1,duplicates:{...item.rules,keys:item.rules.keys.map(name=>entered.ids[name])}}}:{}),...(confirm?{confirm}:{})});
 return {config,projection:made.projection,split:made.split};
}
