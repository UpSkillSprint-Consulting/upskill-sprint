import {DAY_MS,parseIsoDate,parseIsoDatetime,parseIsoTime} from './temporal.mjs';
import {DataError} from './data-error.mjs';
import {checkFields} from './validation-policy.mjs';

const axes=['x','y','z','secondary','value','probability'];
const code='INVALID_RESULT_CONFIGURATION';

export function normalizeChartBounds(input){
 checkFields(input,axes,code);
 const entries=Object.entries(input).filter(([axis,bounds])=>{
  if(!Array.isArray(bounds)||bounds.length!==2||bounds.some(value=>value!==null&&
   (!Number.isFinite(value)||axis==='probability'&&(value<0||value>100)))||
   bounds[0]!==null&&bounds[1]!==null&&bounds[0]>=bounds[1])
   throw new DataError(code,'Enter axis limits with the minimum below the maximum. Probability limits run from 0% to 100%.');
  return bounds.some(value=>value!==null);
 });
 return Object.fromEntries(entries.map(([axis,bounds])=>[axis,[...bounds]]));
}

export function plotlyBounds(bounds,fallback){
 if(!bounds)return fallback?{range:fallback}:{};
 const [min,max]=bounds.map((value,index)=>value??fallback?.[index]??null);
 if(min!==null&&max!==null&&min>=max){
  // A single manual endpoint may fall outside the previous automatic range.
  return {range:bounds,autorange:bounds[0]===null?'min':'max'};
 }
 return {range:[min,max],autorange:min===null?'min':max===null?'max':false};
}

export function adjustableAxes(series){
 const plot=series[0];
 if(plot?.factorial)return [['value','Effect axis'],['x','Fitted value axis'],['y','Residual axis']];
 if(plot?.optimizer){
  const {request:{options},result}=plot.optimizer;
  return [...(typeof result.domains[options.sensitivity].levels?.[0]==='string'?[]:[['x','Sensitivity factor']]),['y','Desirability']];
 }
 if(plot?.optimal){
  const {request:{options},result}=plot.optimal;
  return options.display==='leverage'?[['x','Run order'],['y','Leverage']]:[
   ...(result.columns[options.horizontal].levels?[]:[['x','Horizontal factor']]),
   ...(result.columns[options.vertical]?.levels?[]:[['y','Vertical axis']]),
  ];
 }
 if(plot?.taguchi)return [...(['residuals','signal'].includes(plot.taguchi.request.options.view)?[['x','Horizontal axis']]:[]),['y','Statistic axis']];
 if(!plot||plot.correlationMatrix||plot.scatterMatrix||plot.gpm)return [];
 if(plot.imr)return plot.imr.request.method==='np-chart'?[['x','Sample axis'],['y','Defective count axis']]:
  plot.imr.request.method==='p-chart'?[['x','Sample axis'],['y','Defective proportion axis (0–1)']]:
  plot.imr.request.method==='u-chart'?[['x','Sample axis'],['y','Defect rate axis']]:
  plot.imr.request.method==='c-chart'?[['x','Sample axis'],['y','Defect count axis']]:
  [['x','Observation axis'],['y','Individuals axis'],['secondary','Moving Range axis']];
 if(plot.timeSeries)return [['x','Time axis',plot.timeSeries.result.timeType==='date'?'datetime':plot.timeSeries.result.timeType==='time'?'time':undefined],['y','Value axis'],
  ...(plot.timeSeries.request.options.secondary&&plot.timeSeries.request.options.layout==='overlay'?[['secondary','Secondary value axis']]:[])];
 if(plot.capability)return [['x','Measurement axis'],['y','Histogram scale']];
 if(plot.spatial)return [['x','X axis'],['y','Y axis'],...(plot.spatial.request.options.mode==='3d'?[['z','Z axis']]:[])];
 if(plot.pareto)return [['value','Bar value axis'],['probability','Cumulative axis (%)']];
 if(plot.oneWayAnova){
  const {graphs,comparison}=plot.oneWayAnova.request.options;
  return [...(graphs.some(graph=>['points','box','interval'].includes(graph))?[['value','Measurement axis']]:[]),...(graphs.includes('differences')&&comparison!=='none'?[['secondary','Difference axis']]:[])];
 }
 if(plot.twoWayAnova){
  const {graphs,comparison}=plot.twoWayAnova.request.options;
  return [...(graphs.some(graph=>['interaction','effects','points','box'].includes(graph))?[['value','Measurement axis']]:[]),...(graphs.includes('differences')&&comparison!=='none'?[['secondary','Difference axis']]:[])];
 }
 if(plot.oneSampleT)return [['value','Measurement axis']];
 if(plot.pairedT)return plot.pairedT.result.cloud?[['value','Measurement axis']]:[];
 if(plot.twoSampleT)return [['value','Measurement axis']];
 if(plot.tornado)return [['value','Value axis']];
 if(plot.barChart)return plot.barChart.result.mixedUnits?[]:[['value','Value axis']];
 if(plot.boxHistogram)return [['value','Measurement axis'],['y','Histogram scale']];
 if(plot.boxPlot||plot.violinPlot||plot.boxViolin||plot.raincloud)return [['value','Measurement axis']];
 if(plot.distributionPlot)return [['x','Measurement axis'],['probability','Probability axis (%)']];
 if(plot.alignment)return [
  ...(plot.dateType?[]:[['x','Horizontal axis']]),['y','Vertical axis'],
  ...(plot.secondary?[['secondary','Secondary Y axis']]:[]),
 ];
 if(plot.densityPlot||plot.histogram)return [['x','Horizontal axis'],['y','Vertical axis']];
 return [['y','Vertical axis']];
}

export function createChartAxisBoundsView(document,onChange){
 const node=(tag,label)=>{const element=document.createElement(tag);if(label)element.textContent=label;return element;};
 const panel=node('details'),form=node('form'),status=node('output'),controls=node('div');
 panel.className='pp-chart-axis-options';panel.hidden=true;
 status.setAttribute('role','status');
 const submit=node('button','Apply axis bounds');submit.type='submit';
 const reset=node('button','Clear axis bounds');reset.type='button';
 panel.append(node('summary','Axis bounds'),form);
 form.append(controls,submit,reset,status);
 let chartId,axisFields=[],currentAxes=[],committedValues=[];
 function load(id,axes,bounds={}){
  const rebuild=chartId!==id||axes.map(([key,,type])=>key+':'+(type??'')).join()!==axisFields.map(([key,,type])=>key+':'+(type??'')).join();
  chartId=id;currentAxes=axes.map(([key])=>key);panel.hidden=!id||!axes.length;
  if(rebuild){
   controls.replaceChildren();
   axisFields=axes.map(([axis,name,type])=>{
    const group=node('fieldset');group.append(node('legend',name));controls.append(group);
    const inputs=['Minimum','Maximum'].map(end=>{
     const wrapper=node('label',end+' '),input=node('input');
     Object.assign(input,type?{type:'text',placeholder:type==='time'?'HH:MM:SS':'YYYY-MM-DD or ISO timestamp'}:{type:'number',step:'any',placeholder:'Automatic'});
     input.setAttribute('aria-label',name+' '+end.toLowerCase());
     if(axis==='probability'){input.min='0';input.max='100';}
     wrapper.append(input);group.append(wrapper);return input;
    });
    return [axis,inputs,type];
   });
  }
  const values=axes.flatMap(([axis])=>bounds[axis]??[null,null]);
  // A formatting preview can redraw the chart while axis values are being entered.
  // Only replace the draft when the selected chart or the saved bounds changed.
  if(rebuild||values.some((value,index)=>value!==committedValues[index])){
   status.textContent='';
   axisFields.forEach(([,inputs,type],index)=>inputs.forEach((input,end)=>{
    const value=values[index*2+end];
    input.value=value==null?'':type==='time'&&Math.abs(value)<=8640000000000000?new Date(value).toISOString().slice(11,23):type==='datetime'&&Math.abs(value)<=8640000000000000?new Date(value).toISOString():value;
   }));
  }
  committedValues=values;
 }
 reset.addEventListener('click',()=>{
  for(const [,inputs] of axisFields)for(const input of inputs)input.value='';
  if(chartId)onChange(chartId,Object.fromEntries(currentAxes.map(axis=>[axis,null])));
  status.textContent='Axis bounds cleared.';
 });
 // The bounds form can be docked inside Graph Options. Its edits only apply through its own controls.
 for(const type of ['input','change'])form.addEventListener(type,event=>event.stopPropagation());
 form.addEventListener('submit',event=>{
  event.preventDefault();
  event.stopPropagation();
  if(!chartId)return;
  try{
   const coordinate=(input,type)=>{
    if(input.value==='')return null;
    if(!type)return input.valueAsNumber;
    try{return type==='time'?parseIsoTime(input.value):input.value.includes('T')?parseIsoDatetime(input.value):DAY_MS*parseIsoDate(input.value);}
    catch{throw new DataError(code,type==='time'?'Enter a valid time such as 09:30:00.':'Enter a calendar date or an ISO timestamp with a UTC offset.');}
   };
   const entered=Object.fromEntries(axisFields.map(([axis,inputs,type])=>[axis,inputs.map(input=>coordinate(input,type))]));
   const next=normalizeChartBounds(entered);
   onChange(chartId,Object.fromEntries(currentAxes.map(axis=>[axis,next[axis]??null])));
   status.textContent='Axis bounds applied.';
  }catch(error){status.textContent=error.message;}
 });
 return {panel,load};
}
