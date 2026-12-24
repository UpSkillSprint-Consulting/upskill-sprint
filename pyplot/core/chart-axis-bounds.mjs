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
 if(!plot||plot.correlationMatrix||plot.scatterMatrix)return [];
 if(plot.imr)return plot.imr.request.method==='np-chart'?[['x','Sample axis'],['y','Defective count axis']]:
  plot.imr.request.method==='p-chart'?[['x','Sample axis'],['y','Defective proportion axis (0–1)']]:
  plot.imr.request.method==='u-chart'?[['x','Sample axis'],['y','Defect rate axis']]:
  plot.imr.request.method==='c-chart'?[['x','Sample axis'],['y','Defect count axis']]:
  [['x','Observation axis'],['y','Individuals axis'],['secondary','Moving Range axis']];
 if(plot.capability)return [['x','Measurement axis'],['y','Histogram scale']];
 if(plot.spatial)return [['x','X axis'],['y','Y axis'],...(plot.spatial.request.options.mode==='3d'?[['z','Z axis']]:[])];
 if(plot.pareto)return [['value','Bar value axis'],['probability','Cumulative axis (%)']];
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
  const rebuild=chartId!==id||axes.map(([key])=>key).join()!==currentAxes.join();
  chartId=id;currentAxes=axes.map(([key])=>key);panel.hidden=!id||!axes.length;
  if(rebuild){
   controls.replaceChildren();
   axisFields=axes.map(([axis,name])=>{
    const group=node('fieldset');group.append(node('legend',name));controls.append(group);
    const inputs=['Minimum','Maximum'].map(end=>{
     const wrapper=node('label',end+' '),input=node('input');
     Object.assign(input,{type:'number',step:'any',placeholder:'Automatic'});
     input.setAttribute('aria-label',name+' '+end.toLowerCase());
     if(axis==='probability'){input.min='0';input.max='100';}
     wrapper.append(input);group.append(wrapper);return input;
    });
    return [axis,inputs];
   });
  }
  const values=axes.flatMap(([axis])=>bounds[axis]??[null,null]);
  // A formatting preview can redraw the chart while axis values are being entered.
  // Only replace the draft when the selected chart or the saved bounds changed.
  if(rebuild||values.some((value,index)=>value!==committedValues[index])){
   status.textContent='';
   axisFields.forEach(([,inputs],index)=>{
    inputs[0].value=values[index*2]??'';
    inputs[1].value=values[index*2+1]??'';
   });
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
   const entered=Object.fromEntries(axisFields.map(([axis,inputs])=>[axis,inputs.map(input=>input.value===''?null:input.valueAsNumber)]));
   const next=normalizeChartBounds(entered);
   onChange(chartId,Object.fromEntries(currentAxes.map(axis=>[axis,next[axis]??null])));
   status.textContent='Axis bounds applied.';
  }catch(error){status.textContent=error.message;}
 });
 return {panel,load};
}
