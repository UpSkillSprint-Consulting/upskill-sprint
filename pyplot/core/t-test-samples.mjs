import {axisUnit,categoryTickLabels} from './adaptive-chart-format.mjs';
import {alpha,escape,short} from './t-test-report.mjs';

/** Draws one column per sample: its box, its values, and its mean with the confidence interval. Fills the x-axis numbered `at`, `layout.shapes` and `layout.annotations`. */
export function drawSamples(layout,traces,{samples,colors,style,graph,adaptive,template,text,units,labelSize,meanColor,range,points,box,interval,right,pixels,title,boxWidth,describe,extra,at=''}){
 const count=samples.length,tickSize=adaptive.tickFontSize?{tickfont:{size:labelSize}}:{};
 const pitch=pixels*right/count,room=Math.max(4,Math.floor(pitch/(labelSize*.58))-1);
 const labels=categoryTickLabels(samples.map(sample=>sample.label),pitch,{mode:adaptive.labels??'auto',font:labelSize,pitch}).map((label,index)=>label===''?'':label.includes('\n')?label.split('\n').map(escape).join('<br>'):escape(short(samples[index].label,room)));
 layout['xaxis'+at]={type:'linear',domain:[0,right],anchor:'y'+at,range:[-.6,count-.4],showgrid:false,zeroline:false,tickmode:'array',tickvals:samples.map((_,index)=>index),...tickSize,
  ticktext:samples.map((sample,index)=>labels[index]+(style.showSampleSize===false||!labels[index]?'':'<br>n = '+sample.n.toLocaleString('en'))),showticklabels:adaptive.labels!=='hide',
  title:{text:escape(axisUnit(graph.horizontalLabel||title,adaptive,false)),standoff:8}};
 const half=(style.boxWidth??boxWidth)/2,spread=(style.pointSpread??.5)*.4;
 samples.forEach((sample,index)=>{
  const color=colors[index],shared={legendgroup:sample.key,name:escape(sample.label),showlegend:false,...(at?{xaxis:'x'+at,yaxis:'y'+at}:{})};
  if(box){
   // This Plotly build has no box trace, so draw the box, the median and the whiskers.
   const {q1,median,q3,lowerWhisker,upperWhisker}=sample.box,cap=half*.4,line={color,width:1.6},parts={type:'scatter',mode:'lines',...shared,line,hoverinfo:'skip'};
   traces.push({...parts,fill:'toself',fillcolor:alpha(color,style.boxOpacity??.18),x:[-half,half,half,-half,-half].map(x=>index+x),y:[q1,q1,q3,q3,q1]},
    {...parts,connectgaps:false,x:[-half,half,null,0,0,null,-cap,cap,null,0,0,null,-cap,cap].map(x=>x===null?null:index+x),
     y:[median,median,null,q3,upperWhisker,null,upperWhisker,upperWhisker,null,q1,lowerWhisker,null,lowerWhisker,lowerWhisker]},
    {...parts,mode:'markers',marker:{color,opacity:0,size:14},hoverinfo:undefined,x:[.6,.8,.6].map(x=>index+half*x),y:[q3,median,q1],
     hovertemplate:'<b>'+escape(sample.label)+'</b><br>Q3 '+text(q3)+'<br>Median '+text(median)+'<br>Q1 '+text(q1)+'<extra></extra>'});
  }
  const marks=points?sample.marks:box?sample.marks.filter(mark=>mark.outlier):[];
  if(marks.length)traces.push({type:'scatter',mode:'markers',...shared,x:marks.map((_,at)=>index+(points?((at*.618034)%1-.5)*2*spread:0)),y:marks.map(mark=>mark.value),
   customdata:marks.map(mark=>[mark.row,sample.column]),marker:{color,size:style.pointSize??6,opacity:style.pointOpacity??.6,
    symbol:marks.map(mark=>mark.outlier?'circle-open':'circle'),line:{color,width:marks.map(mark=>mark.outlier?1.6:0)}},
   hovertemplate:'<b>'+escape(sample.label)+'</b><br>%{y}'+units+'<br>Worksheet row %{customdata[0]}<extra></extra>'});
  if(interval||style.showMeans!==false){
   const [from,to]=sample.interval,limits=describe(sample),note=extra(sample);
   // An open end runs to the edge of the chart.
   if(interval&&(from===null||to===null))layout.shapes.push({type:'line',xref:'x'+at,yref:'y'+at,x0:index,x1:index,y0:sample.mean,y1:from===null?range[0]:range[1],line:{color:meanColor,width:2,dash:'dot'}});
   traces.push({type:'scatter',mode:'markers',...shared,x:[index],y:[sample.mean],marker:{symbol:'diamond',size:10,color:meanColor,line:{color:template.layout.plot_bgcolor??'#ffffff',width:1}},
    ...(interval?{error_y:{type:'data',symmetric:false,array:[to===null?0:to-sample.mean],arrayminus:[from===null?0:sample.mean-from],color:meanColor,thickness:2,width:7}}:{}),
    hovertemplate:'<b>'+escape(sample.label)+'</b><br>Mean '+text(sample.mean)+units+(interval?'<br>'+limits.name+' '+limits.value:'')+(note?'<br>'+escape(note):'')+'<extra></extra>'});
   if(style.showMeans!==false&&style.showMeanLabels!==false&&pitch>90)layout.annotations.push({xref:'x'+at,yref:'y'+at,x:index+Math.max(box?half:0,points?spread:0,.04)+.02,y:sample.mean,xanchor:'left',showarrow:false,
    text:'<b>'+text(sample.mean)+'</b>',font:{color:meanColor}});
  }
 });
}
