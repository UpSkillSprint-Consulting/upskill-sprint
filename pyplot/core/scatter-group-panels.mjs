import {mergeScatterCategories,projectScatterHover,SCATTER_SVG_LIMIT,SCATTER_DUAL_AXIS_LIMIT} from './scatter-design.mjs';
import {hoverColumnIds} from './scatter-hover.mjs';
import {computeScatterMarginal} from './scatter-marginal-statistics.mjs';
import {fitScatterLines} from './scatter-linear-fit.mjs';
import {fitScatterSmooth} from './scatter-smooth-fit.mjs';

async function split(series,keys,checkpoint){
 const {alignment,categories,errors,fusion}=series;
 if(!categories)return new Map();
 const counts=new Uint32Array(categories.keys.length);
 for(let i=0;i<categories.membership.length;i++){
  counts[categories.membership[i]]++;
  if(i%2048===2047)await checkpoint('scan');
 }
 const groups=Array.from(counts, size=>({
  alignment:{x:new Float64Array(size),y:new Float64Array(size),sourceIndices:new Uint32Array(size)},
  ...(fusion?.sizes?{fusion:{settings:fusion.settings,sizes:{...fusion.sizes,values:new Float64Array(size),excluded:0}}}:{}),
  ...(errors?{errors:Object.fromEntries(Object.entries(errors).map(([axis,value])=>[axis,{
   plus:new Float64Array(size),minus:value.symmetric?null:new Float64Array(size),symmetric:value.symmetric,
  }]))}:{}),
 }));
 counts.fill(0);
 for(let i=0;i<categories.membership.length;i++){
  const member=categories.membership[i],at=counts[member]++,group=groups[member];
  for(const field of ['x','y','sourceIndices'])group.alignment[field][at]=alignment[field][i];
  if(fusion?.sizes){
   const value=fusion.sizes.values[i];group.fusion.sizes.values[at]=value;
   if(!Number.isFinite(value))group.fusion.sizes.excluded++;
  }
  if(errors)for(const [axis,target] of Object.entries(group.errors)){
   target.plus[at]=errors[axis].plus[i];
   if(!target.symmetric)target.minus[at]=errors[axis].minus[i];
  }
  if(i%2048===2047)await checkpoint('scan');
 }
 return new Map(keys.map(key=>[key,groups[categories.keys.indexOf(key)]]));
}

export async function computeScatterGroupPanels(dataset,result,options,checkpoint){
 const categories=mergeScatterCategories(result.categories,result.secondary?.categories);
 const {keys,labels}=categories;
 const primary=await split(result,keys,checkpoint);
 const secondary=result.secondary?await split(result.secondary,keys,checkpoint):new Map();
 const pointLimit=Math.max(1,Math.floor((result.secondary?SCATTER_DUAL_AXIS_LIMIT:SCATTER_SVG_LIMIT)/Math.max(1,keys.length)));
 const panels=[],fitsByKey=new Map(options.groupFits?.map(({key,fit})=>[key,fit]));
 for(const [index,key] of keys.entries()){
  const panel=primary.get(key)??{alignment:{x:new Float64Array(),y:new Float64Array(),sourceIndices:new Uint32Array()}};
  const other=secondary.get(key);
  if(result.fusion){
   const aggregate=result.fusion.aggregate,scope=aggregate?.groups.find(item=>item.key===key);
   panel.fusion={settings:result.fusion.settings,...panel.fusion,...(scope?{aggregate,scope}:{})};
  }
  for(const series of [panel,other]){
   if(series&&options.hover)series.hover={...options.hover,fields:await projectScatterHover(dataset,hoverColumnIds(options.hover),
    series.alignment.sourceIndices,checkpoint,pointLimit)};
  }
  for(const [output,layer] of [['marginals',options],['outerMarginals',options.outerMarginals]]){
   if(!layer?.marginals)continue;
   panel[output]={};
   for(const [side,axis] of [['top','x'],['right','y']]){
    if(!layer.marginals[side])continue;
    const existing=result[output]?.[side]?.groups?.find(group=>group.key===key);
    panel[output][side]=existing?.plot??await computeScatterMarginal(panel.alignment[axis].slice(),
     layer.marginalTypes?.[side]??'histogram',checkpoint,layer.marginalBins?.[side]??null,layer.marginalDetails?.[side]);
   }
  }
  const fit=fitsByKey.get(key)??(options.linearFit?{method:'linear'}:options.smoothFit);
  if(options.regression){
   const index=options.linearFit==='category'?result.categories.keys.indexOf(key):0;
   if(result.fits[index])panel.fits=[{...result.fits[index]}];
  }else if(fit?.method==='linear')panel.fits=await fitScatterLines(panel.alignment,null,checkpoint,options.fitIntervals);
  else if(fit&&fit.method!=='none')panel.fits=await fitScatterSmooth(panel.alignment,null,fit,checkpoint);
  if(!options.regression)for(const curve of panel.fits??[])curve.label=labels[index];
  panels.push({...panel,key,label:labels[index],pointLimit,...(other?{secondary:{...other,pointLimit}}:{})});
 }
 return panels;
}
