import {DataError} from './data-error.mjs';
import {checkFields} from './validation-policy.mjs';

export const adaptiveChoices=Object.freeze({
 labels:[['auto','Auto'],['all','Show all'],['wrap','Wrap labels'],['hide','Hide']],
 legend:[['auto','Auto'],['show','Show'],['hide','Hide']],
 legendPosition:[['auto','Auto'],['top','Top'],['right','Right'],['bottom','Bottom']],
 legendOrder:[['auto','Auto'],['normal','Chart order'],['reversed','Reverse order'],['alphabetical','Alphabetical']],
});
const code='INVALID_RESULT_CONFIGURATION';

export function normalizeAdaptiveFormat(input){
 checkFields(input,[...Object.keys(adaptiveChoices),'xStep','yStep','decimals'],code);
 for(const [key,value] of Object.entries(input)){
  const choices=adaptiveChoices[key];
  const valid=choices?choices.some(([id])=>id===value):key==='decimals'?
   Number.isInteger(value)&&value>=0&&value<=8:Number.isFinite(value)&&value>0;
  if(!valid)throw new DataError(code,'Enter positive tick intervals and choose valid label and legend options.');
 }
 return Object.fromEntries(Object.entries(input).filter(([,value])=>value!=='auto'));
}

export const adaptiveFormat=graph=>graph.formatting?.adaptive??{};

export function tickBudget(length,vertical=false){
 return Math.max(2,Math.min(12,Math.floor(length/(vertical?46:84))));
}

export function axisTickStyle(axis,length,settings,vertical=false){
 if(!axis||axis.type==='category'||axis.tickmode==='array')return {};
 const step=axis.type==='date'?undefined:settings[vertical?'yStep':'xStep'];
 const span=Array.isArray(axis.range)&&axis.range.every(Number.isFinite)?axis.range[1]-axis.range[0]:null;
 const boundedStep=step&&(span===null||span/step<=500)?step:undefined;
 return {
  ...(boundedStep?{tickmode:'linear',dtick:boundedStep}:{tickmode:'auto',dtick:null,nticks:tickBudget(length,vertical)}),
  ...(settings.decimals!==undefined&&axis.type!=='date'?{tickformat:'.'+settings.decimals+'f'}:{}),
 };
}

export function tickText(value,settings,fallback){
 return settings.decimals===undefined?fallback(value):value.toFixed(settings.decimals);
}

// The SVG renderers use the same tick budget and a bounded linear interval.
export function numericTicks(min,max,length,step,vertical=false){
 if(!Number.isFinite(min)||!Number.isFinite(max)||max<=min)return [];
 const span=max-min;
 if(!Number.isFinite(span)||span===0)return [min,max];
 if(!step||span/step>500){
  const rough=span/Math.max(1,tickBudget(length,vertical)-1);
  const power=10**Math.floor(Math.log10(rough));
  step=([1,2,2.5,5,10].find(value=>value>=rough/power)??1)*power;
 }
 if(!Number.isFinite(step)||step<=0)return [min,max];
 const ticks=[],first=Math.ceil(min/step);
 if(!Number.isSafeInteger(first))return [min,max];
 for(let i=0;i<=500;i++){
  const value=(first+i)*step;
  if(value>max+step*1e-10)break;
  if(value>=min-step*1e-10&&value<=max+step*1e-10)ticks.push(Object.is(value,-0)?0:value);
 }
 return ticks.length?ticks:[min,max];
}

export function chartLabel(text,budget,mode='auto',lineBreak='\n'){
 if(mode==='hide')return '';
 const characters=Array.from(String(text));
 if(mode==='all'||characters.length<=budget)return characters.join('');
 if(mode==='wrap'){
  const parts=[];
  while(characters.length>budget&&parts.length<2){
   const segment=characters.slice(0,budget).join('');
   const split=segment.lastIndexOf(' ');
   parts.push(characters.splice(0,split>budget/2?split:budget).join('').trim());
   if(characters[0]===' ')characters.shift();
  }
  parts.push(characters.length>budget?characters.slice(0,budget-1).join('')+'…':characters.join(''));
  return parts.join(lineBreak);
 }
 return characters.slice(0,Math.max(1,budget-1)).join('')+'…';
}

export function svgLabel(element,label,budget,mode){
 const lines=chartLabel(label,budget,mode).split('\n');
 if(lines.length===1){element.textContent=lines[0];return element;}
 for(const [index,line] of lines.entries()){
  const span=element.ownerDocument.createElementNS(element.namespaceURI,'tspan');
  span.setAttribute('x',element.getAttribute('x'));
  span.setAttribute('dy',index?'1em':String(1-lines.length)+'em');
  span.textContent=line;
  element.append(span);
 }
 return element;
}

export function categoryTickLabels(labels,length,{mode='auto',font=12,vertical=false,angle=null}={}){
 const pitch=length/Math.max(1,labels.length);
 const step=mode==='auto'&&!vertical&&angle!==90?Math.max(1,Math.ceil(22/Math.max(1,pitch))):1;
 const budget=vertical?Math.max(8,Math.floor(length/(font*.64))):
  Math.max(5,Math.floor((pitch*step)/(font*.58)));
 return labels.map((label,index)=>index%step===0?chartLabel(label,budget,mode):'');
}

export function showChartLegend(graph,seriesCount,{colorScale=false}={}){
 const choice=adaptiveFormat(graph).legend;
 if(choice==='hide')return false;
 if(choice==='show')return seriesCount>0||colorScale;
 return Boolean(graph.legend)||seriesCount>1||colorScale;
}

export function legendPosition(graph,width,count){
 const position=adaptiveFormat(graph).legendPosition;
 return position??(width>=680&&count<=6?'right':'bottom');
}

export function legendEntries(items,label,order){
 if(order==='reversed')return [...items].reverse();
 if(order==='alphabetical')return [...items].sort((a,b)=>label(a).localeCompare(label(b)));
 return items;
}

export function svgLegendSpace(graph,width,count){
 if(!showChartLegend(graph,count)||!count)return {columns:1,top:0,right:0,bottom:0};
 const position=legendPosition(graph,width,count);
 const columns=position==='right'?1:Math.max(1,Math.floor(width/170));
 const height=Math.ceil(count/columns)*21+8;
 return {columns,top:position==='top'?height:0,right:position==='right'?150:0,bottom:position==='bottom'?height:0};
}

export function plotlyLegendOptions(graph,width,entries){
 const settings=adaptiveFormat(graph),position=legendPosition(graph,width,entries.length);
 const coordinates=position==='right'?{orientation:'v',x:1.02,xanchor:'left',y:1,yanchor:'top'}:
  {orientation:'h',x:0,xanchor:'left',y:position==='top'?1.02:-.18,yanchor:position==='top'?'bottom':'top'};
 return {...coordinates,traceorder:settings.legendOrder==='reversed'?'reversed':'normal'};
}

export function orderPlotlyLegend(traces,graph){
 if(adaptiveFormat(graph).legendOrder!=='alphabetical')return traces;
 const order=new Map(legendEntries([...new Set(traces.filter(trace=>trace.showlegend!==false&&trace.name).map(trace=>trace.name))],
  label=>label,'alphabetical').map((label,index)=>[label,index]));
 traces.forEach(trace=>{if(order.has(trace.name))trace.legendrank=order.get(trace.name);});
 return traces;
}

export function plotlyAdaptiveUpdate(graph,layout,traces,width,height,{categories={},legend=true}={}){
 const settings=adaptiveFormat(graph),mode=settings.labels??'auto';
 const entries=traces.filter(trace=>trace.showlegend!==false&&trace.name);
 const count=new Set(entries.map(trace=>trace.name)).size;
 const update={
  showlegend:legend&&showChartLegend(graph,count),
  legend:plotlyLegendOptions(graph,width,entries),
 };
 for(const [key,axis] of Object.entries(layout)){
  if(!/^[xy]axis\d*$/.test(key)||!axis)continue;
  const vertical=key.startsWith('y');
  const [start,end]=axis.domain??[0,1];
  const length=(vertical?height:width)*(end-start);
  const ticks=axisTickStyle(axis,length,settings,vertical);
  const category=categories[key];
  const display={...ticks};
  if(axis.showticklabels!==false){
   display.showticklabels=mode!=='hide';
   if(category&&mode!=='hide'){
    const angle=vertical?null:graph.formatting?.horizontalTickAngle??(mode==='auto'&&length/category.labels.length<64?45:0);
    const budget=vertical?Math.min(175,width*.29):length;
    display.tickmode='array';
    display.tickvals=category.values;
    display.ticktext=categoryTickLabels(category.labels,budget,{mode,vertical,angle})
      .map(label=>label.split('\n').map(category.escape).join('<br>'));
    if(angle!==null)display.tickangle=angle;
   }
  }
  for(const [attribute,value] of Object.entries(display))update[key+'.'+attribute]=value;
 }
 return update;
}

export function setPlotlyAdaptiveLayout(layout,patch){
 for(const [key,value] of Object.entries(patch)){
  const [axis,attribute]=key.split('.');
  if(attribute)layout[axis][attribute]=value;
  else layout[key]=value;
 }
}
