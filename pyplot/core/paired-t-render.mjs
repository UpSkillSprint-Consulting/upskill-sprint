import {barCsvCell} from './bar-chart-render.mjs';
import {createPlotlyThemeTemplate} from './plotly-theme-adapter.mjs';
import {scatterGuideLayout} from './scatter-guides.mjs';
import {plotlyBounds} from './chart-axis-bounds.mjs';
import {adaptiveFormat,axisTickStyle,axisUnit,plotlyLegendOptions,showChartLegend} from './adaptive-chart-format.mjs';
import {raincloudFigure} from './raincloud-render.mjs';
import {raincloudPreset} from './raincloud.mjs';
import {alpha,decimalsFor,escape,hypothesisShade,intervalText,numberText,renderTTest,resultLine,short} from './t-test-report.mjs';
import {effectSize,formatP} from './two-sample-t.mjs';
import {PAIRED_T_NAME} from './paired-t.mjs';
import {PAIRED_COLORS,normalizePairedTStyle} from './paired-t-style.mjs';

/** The Raincloud Plot drawing, fed with the pairs of this test. */
function cloudTraces(data,style,template,colors,narrow){
 const {cloud,pairGroups:groups,unit,measurementLabel,categoryLabel}=data.result,grouped=Boolean(groups);
 const paint=color=>({cloudColor:color,boxColor:color,pointColor:color});
 const settings={...raincloudPreset('paired'),scope:'complete',cloud:style.showClouds!==false,summary:style.showBoxes===false?'hidden':'box',meanMarker:style.showMeans!==false,
  connector:style.showLines===false?'none':'individual',...(style.meanColor?{meanColor:style.meanColor}:{}),
  ...Object.fromEntries([['pointSize','pointSize'],['pointOpacity','pointOpacity'],['cloudOpacity','cloudOpacity'],['cloudWidth','cloudWidth'],['boxOpacity','boxOpacity'],
   ['lineWidth','connectorWidth'],['lineOpacity','connectorOpacity'],['lineColor','connectorColor']].flatMap(([from,to])=>style[from]===undefined?[]:[[to,style[from]]])),
  // Groups color the pairs. Without groups, each sample has its own color and the lines stay neutral.
  groupColors:grouped?cloud.groupLabels.map(([key],index)=>({key,...paint(colors[index]),connectorColor:style.lineColor??colors[index]})):cloud.stages.map((key,index)=>({key,...paint(colors[index])})),
  ...(grouped||style.lineColor?{}:{connectorColor:template.layout.font.color})};
 const boxes=style.showPoints===false?cloud.boxes.map(item=>({...item,marks:[]})):cloud.boxes;
 const figure=raincloudFigure({result:{...cloud,boxes,unit,measurementLabel,categoryLabel},request:{options:{raincloud:settings,summaryMode:'quartiles',showN:false,variableWidth:false}}},template,escape,{narrow});
 const points=figure.traces.filter(trace=>trace.mode==='markers'&&trace.marker?.opacity!==undefined&&Array.isArray(trace.text));
 // A click on a point leads to its worksheet row.
 boxes.filter(item=>item.marks.length).forEach((item,index)=>{
  const trace=points[index],rows=trace.text.map(note=>Number(/^Source row (\d+)/.exec(note)[1]));
  trace.customdata=rows.map(row=>[row,cloud.stages.indexOf(item.primary.key)]);
 });
 for(const trace of figure.traces)if(!grouped)trace.showlegend=false;
 return figure;
}

export function pairedTFigure(data,graph,width,requestedHeight=graph.formatting?.chartSize?.height){
 const style=normalizePairedTStyle(graph.formatting?.pairedTStyle??{}),{result,request:{options}}=data;
 const {names,differences,pairGroups:groups,histogram,test,unit}=result,template=createPlotlyThemeTemplate(graph.presetId,graph.overrides),ink=template.layout.font.color;
 const adaptive=adaptiveFormat(graph),decimals=style.decimals??decimalsFor(data),formatting=graph.formatting,palette=template.layout.colorway;
 const colors=PAIRED_COLORS.map((key,index)=>style[key]??palette[index%palette.length]),meanColor=style.meanColor??ink;
 const has=name=>options.graphs.includes(name),cloud=has('raincloud')&&Boolean(result.cloud),bars=has('histogram')&&Boolean(histogram);
 const points=has('points')&&Boolean(differences.marks),box=has('box')&&Boolean(differences.box),interval=has('difference'),beam=points||box||interval,panel=beam||bars;
 const wide=width>=640,both=cloud&&panel,beside=both&&wide,showResult=style.showResult!==false,title=graph.title,font=template.layout.font.size;
 const legendNames=groups?.map(group=>group.label)??[],showlegend=Boolean(groups)&&showChartLegend(graph,legendNames.length),placed=plotlyLegendOptions(graph,width,legendNames);
 // A legend at the side would cover the axis of the differences.
 const legend=beside&&placed.orientation!=='h'?{...placed,orientation:'h',x:0,xanchor:'left',y:-.2,yanchor:'top'}:placed;
 const top=(title?44:16)+(showResult?26:6)+(width<640&&showResult?22:0),bottomLegend=showlegend&&legend.orientation==='h'&&legend.y<0;
 const margin={l:64,r:panel&&!(cloud&&!beside)&&cloud?76:28,t:top,b:62+(bottomLegend?34:0)};
 const height=requestedHeight?Math.max(240,requestedHeight):both&&!beside?780:460;
 const layout={template,width,height,margin,hovermode:'closest',dragmode:'zoom',showlegend,legend:{...legend,...(bottomLegend?{y:-(64/Math.max(120,height-margin.t-margin.b))}:{})},
  title:{text:escape(title),y:1,yref:'container',yanchor:'top',pad:{t:14}},annotations:[],shapes:[]};
 const traces=[],labelSize=adaptive.tickFontSize??font,showgrid=formatting?.horizontalGrid??graph.grid;
 const cloudX=beside?[0,.62]:[0,1],cloudY=both&&!beside?[.46,1]:[0,1],panelX=beside?[.72,1]:[0,1],panelY=both&&!beside?[0,.3]:[0,1];
 const tickSize=adaptive.tickFontSize?{tickfont:{size:labelSize}}:{};

 if(cloud){
  const figure=cloudTraces(data,style,template,colors,width<480);
  traces.push(...figure.traces);
  const guides=style.guides??[],{low,high}=figure.measurementExtent,reach=[low,high,...guides.flatMap(guide=>guide.kind==='band'?[guide.from,guide.to]:[guide.value])];
  const min=Math.min(...reach),max=Math.max(...reach),pad=(max-min||Math.abs(max)||1)*.05;
  const measurement={type:'linear',showgrid,zeroline:false,automargin:true,
   title:{text:escape(axisUnit(graph.verticalLabel||result.measurementLabel+(unit&&!adaptive.yUnit?' ('+unit+')':''),adaptive,true))}};
  Object.assign(measurement,axisTickStyle(measurement,(height-margin.t-margin.b)*(cloudY[1]-cloudY[0]),adaptive,true),plotlyBounds(formatting?.axisBounds?.value,[min-pad,max+pad]));
  layout.yaxis={...measurement,domain:cloudY,anchor:'x'};
  const room=Math.max(8,Math.floor((width-margin.l-margin.r)*(cloudX[1]-cloudX[0])/2/(labelSize*.58))-2);
  layout.xaxis={...figure.axes.x,domain:cloudX,anchor:'y',...tickSize,showticklabels:adaptive.labels!=='hide',
   ticktext:names.map(name=>escape(short(name,room))+(style.showSampleSize===false?'':'<br>n = '+differences.n.toLocaleString('en'))),
   title:{text:escape(axisUnit(graph.horizontalLabel||result.categoryLabel,adaptive,false)),standoff:8}};
  const overlay=scatterGuideLayout(guides,ink,escape,{xAxis:'x',yAxis:'y'});
  layout.shapes.push(...overlay.shapes);layout.annotations.push(...overlay.annotations);
 }

 if(panel){
  const span=panelX[1]-panelX[0],split=beam&&bars?panelX[0]+span*.62:panelX[1];
  const beamX=[panelX[0],beam&&bars?split-span*.03:panelX[1]],barX=[beam?split:panelX[0],panelX[1]];
  const main=beam?'x2':'x3',[from,to]=test.interval,text=value=>numberText(value,decimals),units=unit?' '+escape(unit):'';
  const reach=[...(interval?[test.estimate,from,to]:style.showMeans===false?[]:[test.estimate]),...(style.showHypothesis===false?[]:[options.difference]),
   ...(points?differences.marks.map(mark=>mark.value):[]),...(box?[differences.box.lowerWhisker,differences.box.upperWhisker,...differences.marks.filter(mark=>mark.outlier).map(mark=>mark.value)]:[]),
   ...(bars?[histogram.bins[0].from,histogram.bins.at(-1).from+histogram.step]:[])].filter(value=>value!==null);
  const min=Math.min(...reach),max=Math.max(...reach),pad=(max-min||Math.abs(max)||1)*(points||box||bars?.06:.18),range=[min-pad,max+pad];
  layout.yaxis2={type:'linear',range,showgrid,zeroline:false,automargin:true,domain:panelY,anchor:main,side:cloud&&beside?'right':'left',...tickSize,
   title:{text:escape('Difference'+(unit?' ('+unit+')':'')),standoff:8}};
  if(cloud&&beside&&beam&&bars)layout.yaxis2.anchor='x3';
  const name=escape(short(names[0],16))+' − '+escape(short(names[1],16));
  if(beam)layout.xaxis2={type:'linear',range:[-1,1],domain:beamX,anchor:'y2',showgrid:false,zeroline:false,fixedrange:true,tickmode:'array',tickvals:[0],ticktext:[name],...tickSize};
  if(bars){
   layout.xaxis3={type:'linear',domain:barX,anchor:'y2',showgrid:false,zeroline:false,rangemode:'tozero',nticks:4,...tickSize,title:{text:'Pairs',standoff:8}};
   traces.push({type:'bar',orientation:'h',name:'Differences',showlegend:false,xaxis:'x3',yaxis:'y2',x:histogram.bins.map(bin=>bin.count),y:histogram.bins.map(bin=>bin.from+histogram.step/2),
    width:histogram.step*.94,marker:{color:alpha(palette[2%palette.length],.55),line:{color:palette[2%palette.length],width:1}},
    customdata:histogram.bins.map(bin=>text(bin.from)+' to '+text(bin.from+histogram.step)),hovertemplate:'%{customdata}'+units+'<br>%{x} pairs<extra></extra>'});
  }
  const axes={xaxis:'x2',yaxis:'y2',showlegend:false},neutral=groups?ink:palette[2%palette.length];
  if(box){
   // This Plotly build has no box trace, so draw the box, the median and the whiskers.
   const {q1,median,q3,lowerWhisker,upperWhisker}=differences.box,half=.5,cap=.2,line={color:neutral,width:1.6},parts={type:'scatter',mode:'lines',name:'Differences',...axes,line,hoverinfo:'skip'};
   traces.push({...parts,fill:'toself',fillcolor:/^#[0-9a-f]{6}$/i.test(neutral)?alpha(neutral,style.boxOpacity??.14):'rgba(0,0,0,0)',x:[-half,half,half,-half,-half],y:[q1,q1,q3,q3,q1]},
    {...parts,connectgaps:false,x:[-half,half,null,0,0,null,-cap,cap,null,0,0,null,-cap,cap],y:[median,median,null,q3,upperWhisker,null,upperWhisker,upperWhisker,null,q1,lowerWhisker,null,lowerWhisker,lowerWhisker]},
    {...parts,mode:'markers',marker:{color:neutral,opacity:0,size:14},hoverinfo:undefined,x:[.3,.4,.3],y:[q3,median,q1],
     hovertemplate:'<b>Differences</b><br>Q3 '+text(q3)+'<br>Median '+text(median)+'<br>Q1 '+text(q1)+'<extra></extra>'});
  }
  const marks=points?differences.marks:box?differences.marks.filter(mark=>mark.outlier):[];
  if(marks.length){
   const shade=marks.map(mark=>groups?colors[mark.group]:neutral);
   traces.push({type:'scatter',mode:'markers',name:'Differences',...axes,x:marks.map((_,index)=>points?((index*.618034)%1-.5)*.7:0),y:marks.map(mark=>mark.value),
    customdata:marks.map(mark=>[mark.row,0,(options.layout==='columns'?'Worksheet row ':'Pair ')+escape(mark.id)+(groups?'<br>'+escape(groups[mark.group].label):'')]),
    marker:{color:shade,size:style.pointSize??6,opacity:style.pointOpacity??.6,symbol:marks.map(mark=>mark.outlier?'circle-open':'circle'),line:{color:shade,width:marks.map(mark=>mark.outlier?1.6:0)}},
    hovertemplate:'<b>Difference</b> %{y}'+units+'<br>%{customdata[2]}<extra></extra>'});
  }
  if(beam&&(interval||style.showMeans!==false)){
   const limits=intervalText(test,options,decimals);
   // An open end runs to the edge of the panel.
   if(interval&&(from===null||to===null))layout.shapes.push({type:'line',xref:'x2',yref:'y2',x0:0,x1:0,y0:test.estimate,y1:from===null?range[0]:range[1],line:{color:meanColor,width:2.5,dash:'dot'}});
   traces.push({type:'scatter',mode:'markers',name:'Mean difference',...axes,x:[0],y:[test.estimate],marker:{symbol:'diamond',size:11,color:meanColor},
    ...(interval?{error_y:{type:'data',symmetric:false,array:[to===null?0:to-test.estimate],arrayminus:[from===null?0:test.estimate-from],color:meanColor,thickness:2.5,width:9}}:{}),
    hovertemplate:'<b>Mean difference</b><br>'+text(test.estimate)+units+(interval?'<br>'+limits.name+' '+limits.value:'')+'<extra></extra>'});
  }
  if(style.showHypothesis!==false){
   const color=style.hypothesisColor??hypothesisShade(ink),line={color,width:1.8,dash:'dash'};
   for(const axis of [...(beam?['x2']:[]),...(bars?['x3']:[])])layout.shapes.push({type:'line',xref:axis+' domain',yref:'y2',x0:0,x1:1,y0:options.difference,y1:options.difference,line});
   layout.annotations.push({xref:main+' domain',yref:'y2',x:.02,y:options.difference,xanchor:'left',yanchor:'bottom',showarrow:false,
    text:'H₀: '+numberText(options.difference,Number.isInteger(options.difference)?0:decimals),font:{color,size:Math.max(10,font-1)}});
  }
 }
 if(showResult){
  const line=resultLine(data,decimals,'Mean difference');
  layout.annotations.push({xref:'paper',yref:'paper',x:0,y:1,xanchor:'left',yanchor:'bottom',yshift:8,showarrow:false,text:escape(width<480?line.split(' · ').slice(1).join(' · '):line),font:{size:font}});
 }
 return {traces,layout};
}

function tables(data,decimals){
 const {request:{options},result:{names,samples,differences,pairGroups:groups,groupLabel,test,unit}}=data,interval=intervalText(test,options,decimals);
 const text=value=>numberText(value,decimals),fine=value=>numberText(value,Math.min(8,decimals+1)),units=unit?' ('+unit+')':'';
 const row=(label,{n,mean,sd,se=sd/Math.sqrt(n)})=>[label,n.toLocaleString('en'),text(mean),fine(sd),fine(se)],headers=['Sample','N','Mean','StDev','SE Mean'];
 const none='H₀: μ_d = '+Number(options.difference.toPrecision(7)),sign={less:'<','two-sided':'≠',greater:'>'}[options.alternative];
 return {
  tables:[{caption:'Test',headers:['Mean difference',interval.name,'T-Value','DF','P-Value','Cohen’s d'],
    rows:[[text(test.estimate),interval.value,test.t.toFixed(2),test.df.toLocaleString('en'),formatP(test.p),test.effect.toFixed(2)+' ('+effectSize(test.effect)+')']]},
   {caption:'Descriptive statistics'+units,headers,rows:[...samples.map(sample=>row(sample.label,sample)),row('Difference',differences)]},
   ...(groups?[{caption:'Mean difference by '+groupLabel+units,headers:[groupLabel,...headers.slice(1)],rows:groups.map(group=>group.n>1?row(group.label,group):[group.label,'1',text(group.mean),'—','—'])}]:[])],
  method:[['Difference','each pair’s '+names[0]+' − '+names[1]],['μ_d','population mean of the differences'],['Null hypothesis',none],
   ['Alternative hypothesis',none.replace('H₀','H₁').replace(' = ',' '+sign+' ')],['Pairs matched by',{columns:'worksheet row',category:'pair ID',summary:'summarized before entry'}[options.layout]],
   ['Cohen’s d','mean difference ÷ StDev of the differences']],
 };
}

export function pairedTCsv(data){
 const {request:{options},result:{samples,differences,pairGroups:groups,groupLabel,test,conclusion,checks,unit}}=data,line=cells=>cells.map(barCsvCell).join(',')+'\r\n';
 const row=(label,{n,mean,sd})=>line([label,n,mean,sd,sd===null?null:sd/Math.sqrt(n),unit??'']);
 return [line(['Sample','N','Mean','StDev','SE Mean','Unit']),...samples.map(sample=>row(sample.label,sample)),row('Difference',differences),
  ...(groups??[]).map(group=>row('Difference, '+groupLabel+' '+group.label,group)),'\r\n',line(['Statistic','Value']),
  ...[['Mean difference',test.estimate],['Hypothesized difference',options.difference],['Alternative',options.alternative],['Confidence level (%)',options.confidence],
   ['Lower limit',test.interval[0]],['Upper limit',test.interval[1]],['T-Value',test.t],['DF',test.df],['P-Value',test.p],['Cohen’s d',test.effect],
   ['Conclusion',conclusion.text],...checks.map(check=>['Check: '+check.name,check.message])].map(line)];
}

export function renderPairedT(document,host,data,graph,onReady,onError,onRow){
 const {layout,columnIds,graphs}=data.request.options,{cloud,differences}=data.result,decimals=graph.formatting?.pairedTStyle?.decimals??decimalsFor(data);
 const drawn=cloud?cloud.boxes.filter(item=>item.primary.key===cloud.stages[0]).reduce((sum,item)=>sum+item.marks.length,0):0;
 return renderTTest(document,host,data,graph,{name:PAIRED_T_NAME,figure:(width,height)=>pairedTFigure(data,graph,width,height),tables:tables(data,decimals),
  advice:'The worksheet cannot show whether one pair influenced another. Confirm that the pairs are independent of each other.',
  limited:cloud&&drawn<differences.n?'The raincloud draws '+drawn.toLocaleString('en')+' of '+differences.n.toLocaleString('en')+' pairs. The clouds, boxes and test use every pair.':
   graphs.includes('points')&&differences.marks?.length<differences.n?'The chart draws up to 500 differences. The test uses every pair.':'',
  columnOf:sample=>columnIds[layout==='columns'?sample:0]},{onReady,onError,onRow});
}
