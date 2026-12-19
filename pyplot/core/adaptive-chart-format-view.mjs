import {adaptiveChoices,normalizeAdaptiveFormat} from './adaptive-chart-format.mjs';

export function createAdaptiveFormatView(document,field,form){
 const panel=document.createElement('details'),heading=document.createElement('summary');
 heading.textContent='Ticks, labels, and legend';panel.append(heading);form.append(panel);
 const select=(label,key)=>field(label,'adaptive-'+key,'',adaptiveChoices[key],panel);
 const number=(label,key,attributes)=>Object.assign(field(label,'adaptive-'+key,'number',null,panel),
  {placeholder:'Auto',...attributes});
 const inputs={
  xStep:number('Horizontal tick interval','xStep',{step:'any'}),
  yStep:number('Vertical tick interval','yStep',{step:'any'}),
  decimals:number('Tick decimal places','decimals',{min:0,max:8,step:1}),
  labels:select('Axis label display','labels'),
  legend:select('Legend visibility','legend'),
  legendPosition:select('Legend position','legendPosition'),
  legendOrder:select('Legend order','legendOrder'),
 };
 let showOrder=true;
 function sync(){
  inputs.legendPosition.parentElement.hidden=inputs.legend.value==='hide';
  inputs.legendOrder.parentElement.hidden=!showOrder||inputs.legend.value==='hide';
 }
 inputs.legend.addEventListener('change',sync);
 return {
  load(graph,{x=true,y=true,legendOrder=true,probability=false}={}){
   showOrder=legendOrder;
   const settings=graph.formatting?.adaptive??{};
   for(const [key,input] of Object.entries(inputs)){
    input.value=settings[key]??(input.type==='number'?'':key==='legend'&&graph.legend?'show':'auto');
   }
   inputs.xStep.parentElement.hidden=!x;
   inputs.yStep.parentElement.hidden=!y;
   inputs.decimals.parentElement.hidden=!x&&!y;
   inputs.yStep.parentElement.firstElementChild.textContent=probability?'Vertical tick interval (percentage points)':'Vertical tick interval';
   sync();
  },
  capture(){
   return normalizeAdaptiveFormat(Object.fromEntries(Object.entries(inputs)
    .filter(([,input])=>input.value!==''||input.validity.badInput)
    .map(([key,input])=>[key,input.type==='number'?input.valueAsNumber:input.value])));
  },
 };
}
