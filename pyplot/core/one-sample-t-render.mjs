import {barCsvCell} from './bar-chart-render.mjs';
import {createPlotlyThemeTemplate} from './plotly-theme-adapter.mjs';
import {scatterGuideLayout} from './scatter-guides.mjs';
import {plotlyBounds} from './chart-axis-bounds.mjs';
import {adaptiveFormat,axisTickStyle,axisUnit,categoryTickLabels,plotlyLegendOptions,showChartLegend} from './adaptive-chart-format.mjs';
import {alpha,escape,hypothesisShade,intervalText,numberText,renderTTest,short} from './t-test-report.mjs';
import {effectSize,formatP,pText} from './two-sample-t.mjs';
import {ONE_SAMPLE_T_NAME,oneSampleDecimals} from './one-sample-t.mjs';
import {ONE_SAMPLE_COLORS,normalizeOneSampleTStyle} from './one-sample-t-style.mjs';

const decimalsFor=data=>oneSampleDecimals(data.result.samples,data.request.options);
const plain=value=>Number(value.toPrecision(7)).toString();

function resultLine(data,decimals){
 const {samples:[sample],unit}=data.result,{options}=data.request,interval=intervalText(sample,options,decimals);
 return 'Mean '+numberText(sample.mean,decimals)+(unit?' '+unit:'')+' · '+interval.name+' '+interval.value+(options.test?' · '+pText(sample.p):'');
}

export function oneSampleTFigure(data,graph,width,requestedHeight=graph.formatting?.chartSize?.height){
 const style=normalizeOneSampleTStyle(graph.formatting?.oneSampleTStyle??{}),{result,request:{options}}=data;
 const {samples,histogram,unit}=result,count=samples.length,template=createPlotlyThemeTemplate(graph.presetId,graph.overrides),ink=template.layout.font.color,palette=template.layout.colorway;
 const adaptive=adaptiveFormat(graph),decimals=style.decimals??decimalsFor(data),formatting=graph.formatting,font=template.layout.font.size,meanColor=style.meanColor??ink;
 const colors=samples.map((_,index)=>style[ONE_SAMPLE_COLORS[index]]??palette[index%palette.length]);
 const has=name=>options.graphs.includes(name),points=has('points'),box=has('box'),interval=has('interval'),bars=has('histogram')&&Boolean(histogram),main=points||box||interval;
 const single=count===1,showResult=single&&style.showResult!==false,title=graph.title,showlegend=showChartLegend(graph,bars&&!main?count:1);
 const margin={l:64,r:28,t:(title?44:16)+(showResult?26:14)+(width<640?22:0),b:bars||result.categoryLabel?70:56};
 const height=requestedHeight?Math.max(240,requestedHeight):440,layout={template,width,height,margin,hovermode:'closest',dragmode:'zoom',barmode:'overlay',showlegend,
  legend:plotlyLegendOptions(graph,width,samples.map(sample=>sample.label)),title:{text:escape(title),y:1,yref:'container',yanchor:'top',pad:{t:14}},annotations:[],shapes:[]};
 const traces=[],units=unit?' '+escape(unit):'',text=value=>numberText(value,decimals),labelSize=adaptive.tickFontSize??font,tickSize=adaptive.tickFontSize?{tickfont:{size:labelSize}}:{};
 const guides=style.guides??[],hypothesis=options.test&&style.showHypothesis!==false;

 const reach=[...(hypothesis?[options.hypothesized]:[]),...guides.flatMap(guide=>guide.kind==='band'?[guide.from,guide.to]:[guide.value]),
  ...(bars?[histogram.edges[0],histogram.edges.at(-1)+histogram.step]:[])];
 for(const sample of samples)reach.push(...(style.showMeans===false&&!interval?[]:[sample.mean]),...(interval?sample.interval.filter(end=>end!==null):[]),...(points?sample.marks.map(mark=>mark.value):[]),
  ...(box?[sample.box.lowerWhisker,sample.box.upperWhisker,...sample.marks.filter(mark=>mark.outlier).map(mark=>mark.value)]:[]));
 const low=Math.min(...reach),high=Math.max(...reach),pad=(high-low||Math.abs(high)||1)*(points||box||bars?.06:.15),range=[low-pad,high+pad];
 const measurement={type:'linear',showgrid:formatting?.horizontalGrid??graph.grid,zeroline:false,automargin:true,
  title:{text:escape(axisUnit(graph.verticalLabel||result.measurementLabel+(unit&&!adaptive.yUnit?' ('+unit+')':''),adaptive,true))}};
 Object.assign(measurement,axisTickStyle(measurement,height-margin.t-margin.b,adaptive,true),plotlyBounds(formatting?.axisBounds?.value,range));
 layout.yaxis={...measurement,anchor:main?'x':'x2'};
 const split=main&&bars?.68:main?1:0;

 if(main){
  const pitch=(width-margin.l-margin.r)*(split-(bars?.03:0))/count,room=Math.max(4,Math.floor(pitch/(labelSize*.58))-1);
  const labels=categoryTickLabels(samples.map(sample=>sample.label),pitch,{mode:adaptive.labels??'auto',font:labelSize,pitch}).map((label,index)=>label===''?'':label.includes('\n')?label.split('\n').map(escape).join('<br>'):escape(short(samples[index].label,room)));
  layout.xaxis={type:'linear',domain:[0,split-(bars?.03:0)],anchor:'y',range:[-.6,count-.4],showgrid:false,zeroline:false,tickmode:'array',tickvals:samples.map((_,index)=>index),...tickSize,
   ticktext:samples.map((sample,index)=>labels[index]+(style.showSampleSize===false||!labels[index]?'':'<br>n = '+sample.n.toLocaleString('en'))),showticklabels:adaptive.labels!=='hide',
   title:{text:escape(axisUnit(graph.horizontalLabel||result.categoryLabel,adaptive,false)),standoff:8}};
  const half=(style.boxWidth??(single?.4:.6))/2,spread=(style.pointSpread??.5)*.4;
  samples.forEach((sample,index)=>{
   const color=colors[index],shared={legendgroup:sample.key,name:escape(sample.label),showlegend:false};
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
    const [from,to]=sample.interval,limits=intervalText(sample,options,decimals);
    // An open end runs to the edge of the chart.
    if(interval&&(from===null||to===null))layout.shapes.push({type:'line',xref:'x',yref:'y',x0:index,x1:index,y0:sample.mean,y1:from===null?range[0]:range[1],line:{color:meanColor,width:2,dash:'dot'}});
    traces.push({type:'scatter',mode:'markers',...shared,x:[index],y:[sample.mean],marker:{symbol:'diamond',size:10,color:meanColor,line:{color:template.layout.plot_bgcolor??'#ffffff',width:1}},
     ...(interval?{error_y:{type:'data',symmetric:false,array:[to===null?0:to-sample.mean],arrayminus:[from===null?0:sample.mean-from],color:meanColor,thickness:2,width:7}}:{}),
     hovertemplate:'<b>'+escape(sample.label)+'</b><br>Mean '+text(sample.mean)+units+(interval?'<br>'+limits.name+' '+limits.value:'')+(options.test?'<br>'+escape(pText(sample.p)):'')+'<extra></extra>'});
    if(style.showMeans!==false&&style.showMeanLabels!==false&&pitch>90)layout.annotations.push({xref:'x',yref:'y',x:index+Math.max(box?half:0,points?spread:0,.04)+.02,y:sample.mean,xanchor:'left',showarrow:false,
     text:'<b>'+text(sample.mean)+'</b>',font:{color:meanColor}});
   }
  });
 }
 if(bars){
  layout.xaxis2={type:'linear',domain:[split,1],anchor:'y',showgrid:false,zeroline:false,rangemode:'tozero',nticks:5,...tickSize,title:{text:'Count',standoff:8}};
  samples.forEach((sample,index)=>traces.push({type:'bar',orientation:'h',name:escape(sample.label),legendgroup:sample.key,showlegend:!main,xaxis:'x2',yaxis:'y',x:histogram.counts[index],
   // Several samples share each step, one bar per sample.
   y:histogram.edges.map(edge=>edge+histogram.step*(.03+.94*(index+.5)/count)),width:histogram.step*.94/count,marker:{color:alpha(colors[index],.5),line:{color:colors[index],width:1}},customdata:histogram.edges.map(edge=>text(edge)+' to '+text(edge+histogram.step)),
   hovertemplate:'<b>'+escape(sample.label)+'</b><br>%{customdata}'+units+'<br>%{x} values<extra></extra>'}));
 }
 if(hypothesis){
  const color=style.hypothesisColor??hypothesisShade(ink);
  for(const axis of [...(main?['x']:[]),...(bars?['x2']:[])])layout.shapes.push({type:'line',xref:axis+' domain',yref:'y',x0:0,x1:1,y0:options.hypothesized,y1:options.hypothesized,line:{color,width:1.8,dash:'dash'}});
  layout.annotations.push({xref:(main?'x':'x2')+' domain',yref:'y',x:.01,y:options.hypothesized,xanchor:'left',yanchor:'bottom',showarrow:false,text:'H₀: '+plain(options.hypothesized),...(/^#[0-9a-f]{6}$/i.test(template.layout.plot_bgcolor)?{bgcolor:alpha(template.layout.plot_bgcolor,.75)}:{}),font:{color,size:Math.max(10,font-1)}});
 }
 const overlay=scatterGuideLayout(guides,ink,escape,{xAxis:main?'x':'x2',yAxis:'y'});
 layout.shapes.push(...overlay.shapes);layout.annotations.push(...overlay.annotations);
 if(showResult){
  const line=resultLine(data,decimals);
  layout.annotations.push({xref:'paper',yref:'paper',x:0,y:1,xanchor:'left',yanchor:'bottom',yshift:8,showarrow:false,text:escape(width<480?line.split(' · ').slice(1).join(' · '):line),font:{size:font}});
 }
 return {traces,layout};
}

function tables(data,decimals){
 const {request:{options},result:{samples,unit}}=data,limits=samples.map(sample=>intervalText(sample,options,decimals)),fine=value=>numberText(value,Math.min(8,decimals+1));
 const none='H₀: μ = '+(options.test?plain(options.hypothesized):''),sign={less:'<','two-sided':'≠',greater:'>'}[options.alternative];
 return {
  tables:[...(options.test?[{caption:'Test',headers:['Sample','T-Value','DF','P-Value','Cohen’s d'],
    rows:samples.map(sample=>[sample.label,sample.t.toFixed(2),sample.df.toLocaleString('en'),formatP(sample.p),sample.effect.toFixed(2)+' ('+effectSize(sample.effect)+')'])}]:[]),
   {caption:'Descriptive statistics'+(unit?' ('+unit+')':''),headers:['Sample','N','Mean','StDev','SE Mean',limits[0].name+' for μ'],
    rows:samples.map((sample,index)=>[sample.label,sample.n.toLocaleString('en'),numberText(sample.mean,decimals),fine(sample.sd),fine(sample.se),limits[index].value])}],
  method:[['μ','population mean of '+(samples.length>1?'each sample':samples[0].label)],
   ...(options.test?[['Null hypothesis',none],['Alternative hypothesis',none.replace('H₀','H₁').replace(' = ',' '+sign+' ')],['Cohen’s d','(mean − hypothesized mean) ÷ StDev']]:[['Hypothesis test','Not requested']]),
   ['Standard deviation','Estimated from the data (t distribution)']],
 };
}

export function oneSampleTCsv(data){
 const {request:{options},result:{samples,conclusion,checks,unit}}=data,line=cells=>cells.map(barCsvCell).join(',')+'\r\n';
 return [line(['Sample','N','Mean','StDev','SE Mean','Lower limit','Upper limit',...(options.test?['T-Value','DF','P-Value','Cohen’s d']:[]),'Unit']),
  ...samples.map(sample=>line([sample.label,sample.n,sample.mean,sample.sd,sample.se,...sample.interval,...(options.test?[sample.t,sample.df,sample.p,sample.effect]:[]),unit??''])),'\r\n',line(['Setting','Value']),
  ...[...(options.test?[['Hypothesized mean',options.hypothesized],['Alternative',options.alternative]]:[]),['Confidence level (%)',options.confidence],['Conclusion',conclusion.text],
   ...checks.map(check=>['Check: '+check.name,check.message])].map(line)];
}

export function renderOneSampleT(document,host,data,graph,onReady,onError,onRow){
 const {columnIds,graphs}=data.request.options;
 return renderTTest(document,host,data,graph,{name:ONE_SAMPLE_T_NAME,figure:(width,height)=>oneSampleTFigure(data,graph,width,height),
  tables:tables(data,graph.formatting?.oneSampleTStyle?.decimals??decimalsFor(data)),
  advice:'The worksheet cannot show whether values were collected independently. Confirm that yourself.',
  limited:graphs.includes('points')&&data.result.samples.some(sample=>sample.marks&&sample.marks.length<sample.n)?'The chart draws up to 500 points per sample. The results use every value.':'',
  columnOf:sample=>columnIds[sample]},{onReady,onError,onRow});
}
