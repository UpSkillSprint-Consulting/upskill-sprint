import {DataError} from './data-error.mjs';
import {checkFields} from './validation-policy.mjs';

export const adaptiveChoices=Object.freeze({
 labels:[['auto','Auto'],['all','Show all'],['wrap','Wrap labels'],['hide','Hide']],
 legend:[['auto','Auto'],['show','Show'],['hide','Hide']],
 legendPosition:[['auto','Auto'],['top','Top'],['right','Right'],['bottom','Bottom']],
 legendOrder:[['auto','Auto'],['normal','Chart order'],['reversed','Reverse order'],['alphabetical','Alphabetical']],
 grouping:[['auto','Auto'],['grouped','Thousands separators'],['plain','No separators']],
 xScale:[['auto','Auto'],['linear','Linear'],['log','Logarithmic']],
 yScale:[['auto','Auto'],['linear','Linear'],['log','Logarithmic']],
 panelAxes:[['auto','Auto'],['shared','Shared'],['independent','Independent']],
 density:[['auto','Auto'],['light','Fewer points'],['full','More points']],
 exportBackground:[['auto','Auto (chart theme)'],['white','White'],['transparent','Transparent']],
 exportLegend:[['auto','Auto (as displayed)'],['include','Include legend'],['hide','Exclude legend']],
 exportSummary:[['auto','Auto (chart only)'],['include','Include summary']],
});
const code='INVALID_RESULT_CONFIGURATION';
export const formattingPresets=Object.freeze({
 Presentation:{decimals:1,tickFontSize:15,labels:'wrap',legend:'show',legendPosition:'bottom',panelMinWidth:360,panelGap:20},
 Report:{grouping:'grouped',decimals:2,tickFontSize:11,labels:'wrap',legendPosition:'bottom',panelAxes:'shared',panelGap:14},
 Compact:{tickFontSize:9,panelMinWidth:250,panelGap:6,density:'light'},
});
export const adaptiveNumbers=Object.freeze({
 decimals:[0,8,1],xStep:[Number.MIN_VALUE,Infinity],yStep:[Number.MIN_VALUE,Infinity],
 panelColumns:[1,4,1],panelGap:[0,48,1],panelMinWidth:[240,640,1],pointSize:[2,32],pointOpacity:[.05,1],
 exportWidth:[240,4800,1],exportHeight:[240,4800,1],exportScale:[1,3,1],
 tickFontSize:[8,28,1],
});

export function normalizeAdaptiveFormat(input){
 checkFields(input,[...Object.keys(adaptiveChoices),...Object.keys(adaptiveNumbers),'xUnit','yUnit'],code);
 for(const [key,value] of Object.entries(input)){
  const choices=adaptiveChoices[key];
  const range=adaptiveNumbers[key];
  const valid=choices?choices.some(([id])=>id===value):range?
   Number.isFinite(value)&&value>=range[0]&&value<=range[1]&&(!range[2]||Number.isInteger(value)):
   typeof value==='string'&&value.length<=32&&!/[<>\u0000-\u001f]/u.test(value);
  if(!valid)throw new DataError(code,'Enter valid axis, panel, and point formatting values.');
 }
 return Object.fromEntries(Object.entries(input).filter(([key,value])=>value!==''&&!(adaptiveChoices[key]&&value==='auto')));
}

export const adaptiveFormat=graph=>graph.formatting?.adaptive??{};

export function panelColumns(width,count,settings,defaultColumns=2,minWidth=256){
 const gap=settings.panelGap??12;
 return Math.max(1,Math.min(count,settings.panelColumns??defaultColumns,
  Math.floor((width+gap)/((settings.panelMinWidth??minWidth)+gap))));
}

export function pointDisplay(settings,cap,available,area){
 const limit=settings.density==='light'?Math.max(1,Math.floor(cap/4)):cap;
 const crowded=Math.min(available,limit)>Math.max(500,area/90);
 const automatic=!settings.density||settings.density==='auto';
 return {limit,size:settings.pointSize,opacity:settings.pointOpacity,factor:automatic&&crowded?0.7:1};
}

export function scatterLogAxes(scatter){
 const plain=Boolean(scatter?.alignment&&!scatter.marginals&&!scatter.outerMarginals&&!scatter.scatterTrio&&
  !scatter.frames&&!scatter.secondary);
 return {logX:plain&&!scatter.dateType,logY:plain};
}

export function applyScatterScale(axis,values,scale){
 if(scale==='linear'){axis.type='linear';return true;}
 if(scale!=='log')return true;
 if(!values.every(value=>value>0)||axis.range?.some(value=>value!==null&&value<=0))return false;
 axis.type='log';axis.zeroline=false;
 if(axis.range)axis.range=axis.range.map(value=>value===null?null:Math.log10(value));
 return true;
}

export function axisUnit(title,settings,vertical,escape=value=>value){
 const unit=settings[vertical?'yUnit':'xUnit'];
 return unit?(title?title+' ('+escape(unit)+')':escape(unit)):title;
}

export function tickBudget(length,vertical=false){
 return Math.max(2,Math.min(12,Math.floor(length/(vertical?46:84))));
}

export function axisTickStyle(axis,length,settings,vertical=false){
 if(!axis)return {};
 const font=settings.tickFontSize?{tickfont:{...axis.tickfont,size:settings.tickFontSize}}:{};
 if(axis.type==='category'||axis.tickmode==='array')return font;
 const numeric=axis.type!=='date';
 const step=!numeric||axis.type==='log'?undefined:settings[vertical?'yStep':'xStep'];
 const span=Array.isArray(axis.range)&&axis.range.every(Number.isFinite)?axis.range[1]-axis.range[0]:null;
 const boundedStep=step&&(span===null||span/step<=500)?step:undefined;
 return {
  ...font,
  ...(boundedStep?{tickmode:'linear',dtick:boundedStep}:{tickmode:'auto',dtick:null,nticks:tickBudget(length,vertical)}),
  ...(numeric&&(settings.decimals!==undefined||settings.grouping)?
   {tickformat:(settings.grouping==='grouped'?',':'')+(settings.decimals===undefined?'~g':'.'+settings.decimals+'f')}:{}),
  ...(numeric&&settings.grouping?{separatethousands:settings.grouping==='grouped'}:{}),
 };
}

function traceRange(traces,key){
 const vertical=key.startsWith('y'),dimension=vertical?'y':'x';
 const axisId=key.replace('axis','');
 let minimum=Infinity,maximum=-Infinity;
 for(const trace of traces){
  if((trace[dimension+'axis']??dimension)!==axisId)continue;
  for(const value of trace[dimension]??[]){
   if(!Number.isFinite(value))continue;
   minimum=Math.min(minimum,value);maximum=Math.max(maximum,value);
  }
 }
 return Number.isFinite(minimum)?[minimum,maximum]:null;
}

export function tickText(value,settings,fallback){
 if(settings.grouping==='grouped')return value.toLocaleString('en-US',{useGrouping:true,
  ...(settings.decimals===undefined?{maximumSignificantDigits:6}:{minimumFractionDigits:settings.decimals,maximumFractionDigits:settings.decimals})});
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

const tickFontWidth=font=>font*.62;
const longestLine=labels=>labels.reduce((longest,label)=>Math.max(longest,...String(label).split('\n')
 .map(line=>Array.from(line).length)),0);

export function categoryTickAngle(labels,pitch,font=12){
 if(labels.length<=1)return 0;
 const needed=longestLine(labels)*tickFontWidth(font),available=pitch-5;
 if(needed<=available)return 0;
 return (needed+font)*Math.SQRT1_2<=available?45:90;
}

export function categoryTickRoom(labels,angle,font=12){
 const width=longestLine(labels)*tickFontWidth(font);
 return Math.ceil((angle===90?width:angle===45?(width+font)*Math.SQRT1_2:font)+11);
}

export function categoryTickLabels(labels,length,{mode='auto',font=12,vertical=false,angle=0,
 pitch=length/Math.max(1,labels.length)}={}){
 const minPitch=(angle===90?font:angle===45?font*1.75:font*1.85)+4;
 const step=mode==='auto'&&!vertical?Math.max(1,Math.ceil(minPitch/Math.max(1,pitch))):1;
 const available=Math.max(1,pitch*step-5);
 const labelWidth=vertical?length:angle===90?144:angle===45?available/Math.SQRT1_2-font:available;
 const budget=Math.max(4,Math.floor(labelWidth/tickFontWidth(font)));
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
 if(!showChartLegend(graph,count)||!count)return {columns:1,top:0,right:0,bottom:0,titleHeight:0};
 const position=legendPosition(graph,width,count);
 const columns=position==='right'?1:Math.max(1,Math.floor(width/170));
 const titleHeight=graph.legendTitle?21:0;
 const height=Math.ceil(count/columns)*21+8+titleHeight;
 return {columns,top:position==='top'?height:0,right:position==='right'?150:0,bottom:position==='bottom'?height:0,titleHeight};
}

export function plotlyLegendOptions(graph,width,entries){
 const settings=adaptiveFormat(graph),position=legendPosition(graph,width,entries.length);
 const coordinates=position==='right'?{orientation:'v',x:1.02,xanchor:'left',y:1,yanchor:'top'}:
  {orientation:'h',x:0,xanchor:'left',y:position==='top'?1.02:-.18,yanchor:position==='top'?'bottom':'top'};
 const title=graph.legendTitle?.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
 return {...coordinates,traceorder:settings.legendOrder==='reversed'?'reversed':'normal',...(title?{title:{text:title}}:{})};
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
  const margin=layout.margin??{};
  const innerWidth=Math.max(1,width-(margin.l??0)-(margin.r??0));
  const innerHeight=Math.max(1,height-(margin.t??0)-(margin.b??0));
  const length=(vertical?innerHeight:innerWidth)*(end-start);
  const manualStep=settings[vertical?'yStep':'xStep'];
  const observed=manualStep&&axis.type!=='date'&&axis.type!=='log'&&!axis.range?.every(Number.isFinite)?traceRange(traces,key):null;
  const displayedRange=observed?.map((value,index)=>axis.range?.[index]??value);
  const ticks=axisTickStyle(displayedRange?{...axis,range:displayedRange}:axis,length,settings,vertical);
  const category=categories[key];
  const display={...ticks};
  if(axis.showticklabels!==false){
   display.showticklabels=mode!=='hide';
   if(category&&mode!=='hide'){
    const pitch=length/Math.max(1,category.labels.length),font=settings.tickFontSize??layout.template?.layout?.font?.size??12;
    const angle=vertical?0:graph.formatting?.horizontalTickAngle??categoryTickAngle(category.labels,pitch,font);
    const budget=vertical?Math.min(175,width*.29):length;
    display.tickmode='array';
    display.tickvals=category.values;
    display.ticktext=categoryTickLabels(category.labels,budget,{mode,vertical,angle,font,pitch})
      .map(label=>label.split('\n').map(category.escape).join('<br>'));
    if(!vertical)display.tickangle=angle;
   }else if(!vertical&&!category&&mode!=='hide'){
    display.tickangle=graph.formatting?.horizontalTickAngle??'auto';
    display.autotickangles=[0,45,90];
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
