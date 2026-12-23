import {scoreQuantileGrid} from './quantile-scenarios.mjs';
import {QUANTILE_PANELS} from './quantile-dashboard-options.mjs';

const finite=value=>Number.isFinite(value)?value:null;
const displayLimit=360;
const displaySample=rows=>rows.length<=displayLimit?rows:Array.from({length:displayLimit},(_,i)=>
 rows[Math.floor(i*(rows.length-1)/(displayLimit-1))]);
const unavailable=(id,reason)=>({id,title:QUANTILE_PANELS[id],points:[],reason});
const marker=(row,point)=>({row:row.sourceRow,rowId:row.rowId,repeat:row.repeat??null,fold:row.fold??null,...point});

export function diagnosticRows(result,sample){
 const diagnostics=result.diagnostics;
 if(!diagnostics)return [];
 const quantiles=result.fit.models;
 const create=(position,predictions,repeat,fold,reasons)=>({
  position,rowId:result.rowIds[position],sourceRow:result.sourceIndices[position]+1,
  actual:diagnostics.actual[position],predictions,repeat,fold,reasons,
 });
 if(sample==='fitted'){
  const reasons=quantiles.map(model=>model.reason);
  return result.rowIds.map((_,i)=>create(i,quantiles.map((_,j)=>finite(diagnostics.fitted[j]?.[i])),null,null,reasons));
 }
 const rows=[],positionBySource=new Map(Array.from(result.sourceIndices,(index,position)=>[index+1,position]));
 for(const fold of result.validation?.folds??[]){
  const lookup=new Map(Array.from(fold.predictionPositions??[],(position,index)=>[position,index]));
  const exclusions=new Map(fold.excluded.map(({row,reason})=>[row,reason]));
  const reasons=fold.metrics.map(metric=>metric.reason);
  for(const sourceRow of fold.membership.test){
   const position=positionBySource.get(sourceRow),index=lookup.get(position);
   rows.push(create(position,quantiles.map((_,j)=>finite(fold.predictions?.[j]?.[index])),fold.repeat,fold.fold,
    exclusions.has(sourceRow)?quantiles.map(()=>exclusions.get(sourceRow)):reasons));
  }
 }
 return rows;
}

export function endpointIndices(quantiles,coverage){
 const tail=(1-coverage)/2;
 const find=target=>quantiles.findIndex(q=>Math.abs(q-target)<=1e-12);
 return [find(tail),find(1-tail)];
}

export function diagnosticRange(predictions,lowerIndex,upperIndex){
 const lower=predictions[lowerIndex],upper=predictions[upperIndex];
 if(lower==null||upper==null)return {lower:null,upper:null,reason:'Both fitted endpoints are required.'};
 let previous=lower;
 for(let i=lowerIndex+1;i<=upperIndex;i++){
  const current=predictions[i];
  if(current===null)continue;
  if(previous-current>16*Number.EPSILON*Math.max(Math.abs(previous),Math.abs(current)))
   return {lower:null,upper:null,reason:'Quantiles cross within the range.'};
  previous=current;
 }
 if(lower>upper){const common=lower/2+upper/2;return {lower:common,upper:common};}
 return {lower,upper};
}

function buckets(rows,values,numeric,count){
 if(!numeric){
  const groups=new Map();
  for(const row of rows){
   const key=values[row.position];
   if(!groups.has(key))groups.set(key,[]);
   groups.get(key).push(row);
  }
  const names=[...groups.keys()].map(String);
  return [...groups].map(([key,members])=>({label:names.indexOf(String(key))===names.lastIndexOf(String(key))?
   String(key):String(key)+' ('+typeof key+')',members}));
 }
 const selected=rows.map(row=>values[row.position]),min=Math.min(...selected),max=Math.max(...selected);
 if(min===max)return [{label:String(min),members:rows}];
 const scale=Math.max(Math.abs(min),Math.abs(max)),lo=min/scale,hi=max/scale;
 if(lo===hi)return [{label:String(min)+' to '+String(max),members:rows}];
 const edge=i=>(lo*(1-i/count)+hi*i/count)*scale;
 const result=Array.from({length:count},(_,i)=>({
  label:(i+1)+'. '+Number(edge(i).toPrecision(6))+' to '+Number(edge(i+1).toPrecision(6)),members:[],
 }));
 for(const [i,row] of rows.entries()){
  const bin=Math.max(0,Math.min(count-1,Math.floor((selected[i]/scale-lo)/(hi-lo)*count)));
  result[bin].members.push(row);
 }
 return result.filter(group=>group.members.length);
}

function fan(result,settings,rows,quantiles,predictor,lowerIndex,upperIndex){
 const id='fan';
 if(!predictor||!result.diagnostics)return unavailable(id,'A fitted predictor is required.');
 const numeric=Object.hasOwn(result.numericDomain,predictor),levels=result.metadata[predictor].levels;
 const observed=displaySample(rows).map(row=>marker(row,{
  x:numeric?result.diagnostics.values[predictor][row.position]:String(result.diagnostics.values[predictor][row.position]),y:row.actual,
 }));
 const given=result.scenarios;
 let scenarios;
 if(given&&result.scenarioSettings?.grid?.columnId===predictor)scenarios=given.rows;
 else if(numeric){
  const distinct=result.profiles[predictor].observed;
  const options=distinct.length<=41?{grid:{columnId:predictor,mode:'observed'}}:{grid:{columnId:predictor,mode:'custom',
   values:Array.from({length:41},(_,i)=>distinct[Math.floor(i*(distinct.length-1)/40)])}};
  scenarios=scoreQuantileGrid(result,options).rows;
 }else scenarios=levels.flatMap(value=>scoreQuantileGrid(result,{fixed:{[predictor]:{mode:'custom',value}}}).rows);
 const corrected=settings.fanCrossing==='rearranged';
 const points=scenarios.map(row=>{
  const value=row.values[predictor],original=row.predictions?.map(point=>finite(point.value))??quantiles.map(()=>null);
  // Sort within each predictor value while leaving unavailable quantiles in place.
  const ordered=corrected?original.filter(value=>value!==null).sort((a,b)=>a-b):null;
  let index=0;
  const predictions=ordered?original.map(value=>value===null?null:ordered[index++]):original;
  return {x:numeric?value:String(value),predictions,...diagnosticRange(predictions,lowerIndex,upperIndex)};
 });
 if(numeric)points.sort((a,b)=>a.x-b.x);
 const ols=result.diagnostics.ols;
 return {id,title:QUANTILE_PANELS[id],points,observed,quantiles,predictor:result.columns[predictor],
  corrected,observationCount:rows.length,coverage:settings.coverage,ols:settings.ols&&settings.sample==='fitted'&&ols?.ok?ols:null,
  ...(settings.ols&&(!ols?.ok||settings.sample!=='fitted')?{note:'OLS overlay is available for a simple linear model in the fitted sample.'}:{})};
}

export function projectDiagnosticPanels(result,settings,q){
 const quantiles=result.fit.models.map(({q})=>q),qIndex=quantiles.indexOf(q);
 const [lowerIndex,upperIndex]=endpointIndices(quantiles,settings.coverage);
 const ids=Object.keys(result.diagnostics?.values??{});
 const predictor=ids.includes(settings.predictor)?settings.predictor:Object.keys(result.numericDomain??{})[0]??ids[0];
 const stratum=ids.includes(settings.stratum)?settings.stratum:predictor;
 const rows=diagnosticRows(result,settings.sample),panels=[];
 const sampleNote=settings.sample==='test'?'Held-out predictions':'In-sample fitted predictions';
 for(const id of ['fan','conditional-calibration','prediction-intervals','residuals-fitted','interval-width',
  'actual-predicted','residual-distribution','observation-ranges','interval-coverage']){
  if(id==='fan'){panels.push(fan(result,settings,rows,quantiles,predictor,lowerIndex,upperIndex));continue;}
  if(!rows.length){panels.push(unavailable(id,'No predictions are available for the selected sample.'));continue;}
  const ranges=['prediction-intervals','interval-width','observation-ranges','interval-coverage'].includes(id);
  if(ranges&&(lowerIndex<0||upperIndex<0)){
   panels.push(unavailable(id,'Fit both endpoint quantiles for the selected coverage.'));continue;
  }
  const panel={id,title:QUANTILE_PANELS[id],sample:sampleNote,q,coverage:settings.coverage,points:[]};
  if(id==='conditional-calibration'||id==='interval-coverage'){
   if(!stratum){panels.push(unavailable(id,'Choose a predictor to form groups.'));continue;}
   const values=result.diagnostics.values[stratum];
   panel.stratum=result.columns[stratum];
   panel.points=buckets(rows,values,Object.hasOwn(result.numericDomain,stratum),settings.bins).map(({label,members})=>{
    let strict=0,inclusive=0,n=0;
    for(const row of members){
     if(ranges){
      const range=diagnosticRange(row.predictions,lowerIndex,upperIndex);
      if(range.lower==null)continue;
      strict+=Number(row.actual>range.lower&&row.actual<range.upper);
      inclusive+=Number(row.actual>=range.lower&&row.actual<=range.upper);
     }else{
      const estimate=row.predictions[qIndex];
      if(estimate==null)continue;
      strict+=Number(row.actual<estimate);inclusive+=Number(row.actual<=estimate);
     }
     n++;
    }
    return {label,n,strict:n>=settings.minimum?strict/n:null,inclusive:n>=settings.minimum?inclusive/n:null};
   });
  }else if(id==='residual-distribution'){
   const residuals=rows.map(row=>row.predictions[qIndex]===null?null:finite(row.actual-row.predictions[qIndex])).filter(value=>value!==null);
   panel.points=residuals.length?buckets(residuals.map((_,position)=>({position})),residuals,true,settings.bins)
    .map(({label,members})=>({label,count:members.length})):[];
   panel.observationCount=residuals.length;
  }else{
   let points=rows.map((row,i)=>{
    const estimate=row.predictions[qIndex];
    if(ranges){
     const {lower,upper}=diagnosticRange(row.predictions,lowerIndex,upperIndex);
     if(lower===null)return null;
     const width=finite(upper-lower);
     if(id==='interval-width'&&(estimate===null||width===null))return null;
     return marker(row,{order:i+1,actual:row.actual,estimate,lower,upper,width});
    }
    if(estimate===null)return null;
    const residual=finite(row.actual-estimate);
    if(id==='residuals-fitted'&&residual===null)return null;
    return marker(row,{actual:row.actual,estimate,residual});
   }).filter(Boolean);
   if(id==='observation-ranges')points=points.sort((a,b)=>a.lower/2+a.upper/2-(b.lower/2+b.upper/2))
    .map((point,i)=>({...point,order:i+1}));
   panel.observationCount=points.length;
   panel.points=displaySample(points);
  }
  panels.push(panel.points.length?panel:unavailable(id,'The selected quantiles have no scoreable rows in this sample.'));
 }
 return panels;
}
