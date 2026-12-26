import {axisTickStyle} from './adaptive-chart-format.mjs';
import {plotlyBounds} from './chart-axis-bounds.mjs';
import {alpha,escape,hypothesisShade,short} from './t-test-report.mjs';
import {pText} from './two-sample-t.mjs';

/** Charts and number formats that One-Way and Two-Way ANOVA share. */
export const RESIDUAL_NAMES=Object.freeze({probability:'Normal probability plot of residuals',residuals:'Histogram of residuals',fits:'Residuals versus fits',order:'Residuals versus order'});
/** The chart draws the pairs with the smallest p-values. The table lists every pair. */
export const MAX_DRAWN_PAIRS=30;
export const digits=value=>value===null||!Number.isFinite(value)?'—':value===0?'0':Math.abs(value)>=1e9||Math.abs(value)<1e-6?value.toExponential(3):value.toFixed(Math.max(0,Math.min(9,3-Math.floor(Math.log10(Math.abs(value))))));
export const share=value=>value===null?'—':(100*value).toFixed(2)+'%';
export const degrees=value=>Number.isInteger(value)?value.toLocaleString('en'):value.toFixed(2);
export const pairName=({from,to},names,length=60)=>short(names[to],length)+' − '+short(names[from],length);
export const drawnPairs=pairs=>pairs.length<=MAX_DRAWN_PAIRS?pairs:pairs.map((pair,index)=>({pair,index})).sort((a,b)=>a.pair.p-b.pair.p).slice(0,MAX_DRAWN_PAIRS).sort((a,b)=>a.index-b.index).map(({pair})=>pair);

/** Places rows of charts below each other. Each keeps room above for its title and below for its axis, and the rest scales with the height. */
export function stackBands(bands,margin,requestedHeight){
 const fixed=bands.reduce((sum,band)=>sum+band.above+band.below,0),natural=bands.reduce((sum,band)=>sum+band.size,0),wanted=requestedHeight?Math.max(240,requestedHeight):margin.t+margin.b+fixed+natural;
 const scale=Math.max(.2,(wanted-margin.t-margin.b-fixed)/natural),height=Math.round(Math.max(wanted,margin.t+margin.b+fixed+natural*scale)),inside=height-margin.t-margin.b;
 let used=0;
 for(const band of bands){used+=band.above;band.top=1-used/inside;used+=band.size*scale;band.bottom=Math.max(0,1-used/inside);used+=band.below;}
 return {height,scale};
}
export const heading=(layout,band,x,label,font)=>layout.annotations.push({xref:'paper',yref:'paper',x,y:band.top,xanchor:'left',yanchor:'bottom',yshift:6,showarrow:false,text:'<b>'+escape(label)+'</b>',font:{size:font}});

/** One row per pair: the difference between two means with its interval. */
export function drawDifferences(layout,traces,{band,pairs,names,at,title,interval,bounds,style,ink,adaptive,grid,text,units,width,pixels,tickSize,font}){
 const strong=style.significantColor??hypothesisShade(ink),weak=style.differenceColor??alpha(ink,.55),room=width<480?9:width<800?16:26;
 heading(layout,band,0,title,font);
 // Plotly gives every trace one error bar color, so significant and other pairs are two traces.
 for(const significant of [true,false]){
  const shown=pairs.map((pair,index)=>({pair,index})).filter(({pair})=>pair.significant===significant),color=significant?strong:weak;
  if(shown.length)traces.push({type:'scatter',mode:'markers',showlegend:false,name:significant?'Significant':'Not significant',xaxis:'x'+at,yaxis:'y'+at,x:shown.map(({pair})=>pair.estimate),y:shown.map(({index})=>index),
   marker:{color,size:9,symbol:significant?'circle':'circle-open',line:{color,width:1.6}},
   error_x:{type:'data',symmetric:false,array:shown.map(({pair})=>pair.interval[1]-pair.estimate),arrayminus:shown.map(({pair})=>pair.estimate-pair.interval[0]),color,thickness:2,width:5},
   text:shown.map(({pair})=>'<b>'+escape(pairName(pair,names))+'</b><br>Difference '+text(pair.estimate)+units+'<br>'+interval+' CI ('+pair.interval.map(text).join(', ')+')<br>'+escape(pText(pair.p))),hovertemplate:'%{text}<extra></extra>'});
 }
 const ends=[0,...pairs.flatMap(pair=>[pair.estimate,...pair.interval])],low=Math.min(...ends),high=Math.max(...ends),pad=(high-low||1)*.05;
 layout['xaxis'+at]={type:'linear',anchor:'y'+at,domain:[0,1],zeroline:false,showgrid:grid,title:{text:'Difference of means'+units,standoff:8}};
 Object.assign(layout['xaxis'+at],axisTickStyle(layout['xaxis'+at],pixels,{...adaptive,labels:undefined},false),{nticks:width<640?5:9},plotlyBounds(bounds,[low-pad,high+pad]));
 layout['yaxis'+at]={type:'linear',anchor:'x'+at,domain:[band.bottom,band.top],range:[pairs.length-.4,-.6],showgrid:false,zeroline:false,automargin:true,tickmode:'array',tickvals:pairs.map((_,index)=>index),
  ticktext:pairs.map(pair=>escape(pairName(pair,names,room))),...tickSize};
 layout.shapes.push({type:'line',xref:'x'+at,yref:'y'+at+' domain',x0:0,x1:0,y0:0,y1:1,line:{color:ink,width:1.4,dash:'dash'}});
}

/** The four residual plots, in one or two columns. `first` numbers their axes. */
export function drawResiduals(layout,traces,{nextBand,panels,columns,first,residuals,fitted,describe,cell,color,style,ink,palette,meanColor,grid,text,units,tickSize,font}){
 const residualName='Residual'+units;
 let band;
 panels.forEach((panel,index)=>{
  const column=index%columns,at=index+first,gap=columns>1?.09:0,x0=column*(1+gap)/columns,x1=x0+(1-gap*(columns-1))/columns,axis={xaxis:'x'+at,yaxis:'y'+at};
  if(!column)band=nextBand();
  const x={type:'linear',anchor:'y'+at,domain:[x0,Math.min(1,x1)],zeroline:false,showgrid:false,nticks:6,...tickSize},y={type:'linear',anchor:'x'+at,domain:[band.bottom,band.top],zeroline:false,showgrid:grid,automargin:!column,nticks:6,...tickSize};
  layout['xaxis'+at]=x;layout['yaxis'+at]=y;
  const label=(node,value)=>{node.title={text:value,standoff:6};};
  heading(layout,band,x0,RESIDUAL_NAMES[panel],font);
  if(panel==='residuals'){
   const {histogram}=residuals;
   label(x,residualName);label(y,'Count');
   if(histogram)traces.push({type:'bar',showlegend:false,...axis,x:histogram.edges.map(edge=>edge+histogram.step/2),y:histogram.counts[0],width:histogram.step*.94,marker:{color:alpha(palette[0],.5),line:{color:palette[0],width:1}},
    text:histogram.edges.map(edge=>text(edge)+' to '+text(edge+histogram.step)),textposition:'none',hovertemplate:'%{text}'+units+'<br>%{y} values<extra></extra>'});
   return;
  }
  const items=panel==='order'?[...residuals.points].sort((a,b)=>a.row-b.row):residuals.points;
  const place={probability:item=>[item.residual,item.score],fits:item=>[fitted(item),item.residual],order:item=>[item.row,item.residual]}[panel];
  if(panel==='probability'){
   const ends=[items[0].residual,items.at(-1).residual],marks=[.1,1,5,20,50,80,95,99,99.9],scores=[-3.0902,-2.3263,-1.6449,-.8416,0,.8416,1.6449,2.3263,3.0902],edge=Math.max(1.8,...items.map(item=>Math.abs(item.score)+.25));
   label(x,residualName);label(y,'Percent');
   Object.assign(y,{range:[-edge,edge],tickmode:'array',tickvals:scores,ticktext:marks.map(String)});
   traces.push({type:'scatter',mode:'lines',showlegend:false,...axis,x:ends,y:ends.map(value=>value/residuals.sd),line:{color:meanColor,width:1.4},hoverinfo:'skip'});
  }else{
   label(x,panel==='fits'?'Fitted value'+units:'Worksheet row');label(y,residualName);
   layout.shapes.push({type:'line',xref:'x'+at+' domain',yref:'y'+at,x0:0,x1:1,y0:0,y1:0,line:{color:meanColor,width:1.2,dash:'dash'}});
  }
  if(panel==='order')traces.push({type:'scatter',mode:'lines',showlegend:false,...axis,x:items.map(item=>item.row),y:items.map(item=>item.residual),line:{color:alpha(ink,.3),width:1},hoverinfo:'skip'});
  traces.push({type:'scatter',mode:'markers',showlegend:false,...axis,x:items.map(item=>place(item)[0]),y:items.map(item=>place(item)[1]),customdata:items.map(item=>[item.row,cell(item)]),
   marker:{color:items.map(item=>color(item)),size:style.pointSize??6,opacity:style.pointOpacity??.7},
   text:items.map(item=>'<b>'+escape(describe(item))+'</b><br>Residual '+text(item.residual)+units),hovertemplate:'%{text}<br>Worksheet row %{customdata[0]}<extra></extra>'});
 });
}
