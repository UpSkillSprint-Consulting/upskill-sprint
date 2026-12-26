import {adaptiveFormat,axisTickStyle,axisUnit,panelColumns} from './adaptive-chart-format.mjs';
import {barCsvCell} from './bar-chart-render.mjs';
import {plotlyBounds} from './chart-axis-bounds.mjs';
import {ANOVA_RESIDUAL_GRAPHS,ONE_WAY_ANOVA_NAME,anovaDecimals,comparisonName} from './one-way-anova.mjs';
import {ANOVA_COLORS,anovaCharts,normalizeOneWayAnovaStyle} from './one-way-anova-style.mjs';
import {createPlotlyThemeTemplate} from './plotly-theme-adapter.mjs';
import {scatterGuideLayout} from './scatter-guides.mjs';
import {alpha,escape,hypothesisShade,intervalText,numberText,percent,renderTTest,short} from './t-test-report.mjs';
import {drawSamples} from './t-test-samples.mjs';
import {effectSize,formatP,pText} from './two-sample-t.mjs';

/** The chart draws the pairs with the smallest p-values. The table lists every pair. */
export const MAX_DRAWN_PAIRS=30;
const CHART_NAMES={main:'Means',differences:'Differences of means',probability:'Normal probability plot of residuals',residuals:'Histogram of residuals',fits:'Residuals versus fits',order:'Residuals versus order'};
const digits=value=>value===null||!Number.isFinite(value)?'—':value===0?'0':Math.abs(value)>=1e9||Math.abs(value)<1e-6?value.toExponential(3):value.toFixed(Math.max(0,Math.min(9,3-Math.floor(Math.log10(Math.abs(value))))));
const share=value=>value===null?'—':(100*value).toFixed(2)+'%';
const degrees=value=>Number.isInteger(value)?value.toLocaleString('en'):value.toFixed(2);
const pairName=({from,to},samples,length=60)=>short(samples[to].label,length)+' − '+short(samples[from].label,length);
const level=options=>percent(100-options.errorRate);
const intervalTitle=options=>comparisonName(options.comparison)+': differences of means with '+level(options)+(options.comparison==='fisher'?' individual':' simultaneous')+' intervals';
const drawnPairs=pairs=>pairs.length<=MAX_DRAWN_PAIRS?pairs:pairs.map((pair,index)=>({pair,index})).sort((a,b)=>a.pair.p-b.pair.p).slice(0,MAX_DRAWN_PAIRS).sort((a,b)=>a.index-b.index).map(({pair})=>pair);

/** Draws every chart in one figure, or a single one when `only` names it. */
export function oneWayAnovaFigure(data,graph,width,requestedHeight=graph.formatting?.chartSize?.height,only=null){
 const charts=anovaCharts(data),shown=key=>charts.includes(key)&&(!only||only===key),lead=!only||only===charts[0];
 const style=normalizeOneWayAnovaStyle(graph.formatting?.oneWayAnovaStyle??{}),{result,request:{options}}=data,{samples,test,comparisons,residuals,unit}=result;
 const template=createPlotlyThemeTemplate(graph.presetId,graph.overrides),ink=template.layout.font.color,palette=template.layout.colorway,font=template.layout.font.size;
 const adaptive=adaptiveFormat(graph),formatting=graph.formatting,decimals=style.decimals??anovaDecimals(samples),text=value=>numberText(value,decimals),units=unit?' '+escape(unit):'';
 const colors=samples.map((_,index)=>style[ANOVA_COLORS[index]]??palette[index%palette.length]),meanColor=style.meanColor??ink,labelSize=adaptive.tickFontSize??font,tickSize=adaptive.tickFontSize?{tickfont:{size:labelSize}}:{};
 const has=name=>options.graphs.includes(name),points=has('points'),box=has('box'),interval=has('interval'),main=shown('main');
 const pairs=shown('differences')?drawnPairs(comparisons.pairs):[],panels=ANOVA_RESIDUAL_GRAPHS.filter(shown);
 const title=lead?graph.title:'',showResult=lead&&style.showResult!==false,margin={l:64,r:28,t:(title?44:16)+(showResult?26:8)+(width<640?22:0),b:8},guides=main?style.guides??[]:[];
 const pixels=width-margin.l-margin.r,columns=Math.min(panels.length,panelColumns(width,panels.length,adaptive,2,300)),rows=columns?Math.ceil(panels.length/columns):0;

 // Stack the panels in rows. Each row keeps room above for its title and below for its axis.
 const bands=[...(main?[{size:330,above:0,below:result.categoryLabel?74:58}]:[]),...(pairs.length?[{size:Math.max(90,pairs.length*26+16),above:34,below:58}]:[]),...Array.from({length:rows},()=>({size:only?300:210,above:34,below:58}))];
 const fixed=bands.reduce((sum,band)=>sum+band.above+band.below,0),natural=bands.reduce((sum,band)=>sum+band.size,0),wanted=requestedHeight?Math.max(240,requestedHeight):margin.t+margin.b+fixed+natural;
 const scale=Math.max(.2,(wanted-margin.t-margin.b-fixed)/natural),height=Math.round(Math.max(wanted,margin.t+margin.b+fixed+natural*scale)),inside=height-margin.t-margin.b;
 let used=0;
 for(const band of bands){used+=band.above;band.top=1-used/inside;used+=band.size*scale;band.bottom=Math.max(0,1-used/inside);used+=band.below;}
 const nextBand=()=>bands.shift(),grid=formatting?.horizontalGrid??graph.grid;
 const layout={template,width,height,margin,hovermode:'closest',dragmode:'zoom',showlegend:false,bargap:.04,title:{text:escape(title),y:1,yref:'container',yanchor:'top',pad:{t:14}},annotations:[],shapes:[]},traces=[];
 const heading=(band,x,label)=>layout.annotations.push({xref:'paper',yref:'paper',x,y:band.top,xanchor:'left',yanchor:'bottom',yshift:6,showarrow:false,text:'<b>'+escape(label)+'</b>',font:{size:font}});

 if(main){
  const band=nextBand(),reach=guides.flatMap(guide=>guide.kind==='band'?[guide.from,guide.to]:[guide.value]);
  for(const sample of samples)reach.push(...(style.showMeans===false&&!interval?[]:[sample.mean]),...(interval?sample.interval.filter(end=>end!==null):[]),...(points?sample.marks.map(mark=>mark.value):[]),
   ...(box?[sample.box.lowerWhisker,sample.box.upperWhisker,...sample.marks.filter(mark=>mark.outlier).map(mark=>mark.value)]:[]));
  const letters=options.comparison!=='dunnett'&&style.showLetters!==false&&comparisons?.letters,low=Math.min(...reach),high=Math.max(...reach),pad=(high-low||Math.abs(high)||1)*(points||box?.06:.15),range=[low-pad,high+pad*(letters?2.4:1)];
  layout.yaxis={type:'linear',anchor:'x',domain:[band.bottom,band.top],showgrid:grid,zeroline:false,automargin:true,
   title:{text:escape(axisUnit(graph.verticalLabel||result.measurementLabel+(unit&&!adaptive.yUnit?' ('+unit+')':''),adaptive,true))}};
  Object.assign(layout.yaxis,axisTickStyle(layout.yaxis,band.size*scale,adaptive,true),plotlyBounds(formatting?.axisBounds?.value,range));
  drawSamples(layout,traces,{samples,colors,style,graph,adaptive,template,text,units,labelSize,meanColor,range,points,box,interval,right:1,pixels,title:result.categoryLabel,boxWidth:.6,
   describe:sample=>intervalText(sample,options,decimals),extra:sample=>letters?'Grouping '+comparisons.letters[samples.indexOf(sample)].join(' '):''});
  if(letters)samples.forEach((_,index)=>layout.annotations.push({xref:'x',yref:'y domain',x:index,y:1,xanchor:'center',yanchor:'top',yshift:-3,showarrow:false,
   text:'<b>'+comparisons.letters[index].join(' ')+'</b>',hovertext:'Means that share a letter are not significantly different.',font:{color:ink}}));
  const overlay=scatterGuideLayout(guides,ink,escape,{xAxis:'x',yAxis:'y'});
  layout.shapes.push(...overlay.shapes);layout.annotations.push(...overlay.annotations);
 }
 if(pairs.length){
  const band=nextBand(),strong=style.significantColor??hypothesisShade(ink),weak=style.differenceColor??alpha(ink,.55),room=width<480?9:width<800?16:26,name=intervalTitle(options);
  heading(band,0,width<640?name.replace(': differences of means',''):name);
  // Plotly gives every trace one error bar color, so significant and other pairs are two traces.
  for(const significant of [true,false]){
   const shown=pairs.map((pair,index)=>({pair,index})).filter(({pair})=>pair.significant===significant),color=significant?strong:weak;
   if(shown.length)traces.push({type:'scatter',mode:'markers',showlegend:false,name:significant?'Significant':'Not significant',xaxis:'x2',yaxis:'y2',x:shown.map(({pair})=>pair.estimate),y:shown.map(({index})=>index),
    marker:{color,size:9,symbol:significant?'circle':'circle-open',line:{color,width:1.6}},
    error_x:{type:'data',symmetric:false,array:shown.map(({pair})=>pair.interval[1]-pair.estimate),arrayminus:shown.map(({pair})=>pair.estimate-pair.interval[0]),color,thickness:2,width:5},
    text:shown.map(({pair})=>'<b>'+escape(pairName(pair,samples))+'</b><br>Difference '+text(pair.estimate)+units+'<br>'+level(options)+' CI ('+pair.interval.map(text).join(', ')+')<br>'+escape(pText(pair.p))),hovertemplate:'%{text}<extra></extra>'});
  }
  const ends=[0,...pairs.flatMap(pair=>[pair.estimate,...pair.interval])],low=Math.min(...ends),high=Math.max(...ends),pad=(high-low||1)*.05;
  layout.xaxis2={type:'linear',anchor:'y2',domain:[0,1],zeroline:false,showgrid:grid,title:{text:'Difference of means'+units,standoff:8}};
  Object.assign(layout.xaxis2,axisTickStyle(layout.xaxis2,pixels,{...adaptive,labels:undefined},false),{nticks:width<640?5:9},plotlyBounds(formatting?.axisBounds?.secondary,[low-pad,high+pad]));
  layout.yaxis2={type:'linear',anchor:'x2',domain:[band.bottom,band.top],range:[pairs.length-.4,-.6],showgrid:false,zeroline:false,automargin:true,tickmode:'array',tickvals:pairs.map((_,index)=>index),
   ticktext:pairs.map(pair=>escape(pairName(pair,samples,room))),...tickSize};
  layout.shapes.push({type:'line',xref:'x2',yref:'y2 domain',x0:0,x1:0,y0:0,y1:1,line:{color:ink,width:1.4,dash:'dash'}});
 }
 const residualName='Residual'+units;
 let band;
 panels.forEach((panel,index)=>{
  const column=index%columns,at=index+3,gap=columns>1?.09:0,x0=column*(1+gap)/columns,x1=x0+(1-gap*(columns-1))/columns,axis={xaxis:'x'+at,yaxis:'y'+at};
  if(!column)band=nextBand();
  const x={type:'linear',anchor:'y'+at,domain:[x0,Math.min(1,x1)],zeroline:false,showgrid:false,nticks:6,...tickSize},y={type:'linear',anchor:'x'+at,domain:[band.bottom,band.top],zeroline:false,showgrid:grid,automargin:!column,nticks:6,...tickSize};
  layout['xaxis'+at]=x;layout['yaxis'+at]=y;
  const label=(node,value)=>{node.title={text:value,standoff:6};};
  heading(band,x0,CHART_NAMES[panel]);
  if(panel==='residuals'){
   const {histogram}=residuals;
   label(x,residualName);label(y,'Count');
   if(histogram)traces.push({type:'bar',showlegend:false,...axis,x:histogram.edges.map(edge=>edge+histogram.step/2),y:histogram.counts[0],width:histogram.step*.94,marker:{color:alpha(palette[0],.5),line:{color:palette[0],width:1}},
    text:histogram.edges.map(edge=>text(edge)+' to '+text(edge+histogram.step)),textposition:'none',hovertemplate:'%{text}'+units+'<br>%{y} values<extra></extra>'});
   return;
  }
  const items=panel==='order'?[...residuals.points].sort((a,b)=>a.row-b.row):residuals.points;
  const place={probability:item=>[item.residual,item.score],fits:item=>[samples[item.sample].mean,item.residual],order:item=>[item.row,item.residual]}[panel];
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
  traces.push({type:'scatter',mode:'markers',showlegend:false,...axis,x:items.map(item=>place(item)[0]),y:items.map(item=>place(item)[1]),customdata:items.map(item=>[item.row,samples[item.sample].column]),
   marker:{color:items.map(item=>colors[item.sample]),size:style.pointSize??6,opacity:style.pointOpacity??.7},
   text:items.map(item=>'<b>'+escape(samples[item.sample].label)+'</b><br>Residual '+text(item.residual)+units),hovertemplate:'%{text}<br>Worksheet row %{customdata[0]}<extra></extra>'});
 });
 if(showResult){
  const line=[(options.equalVariances?'F':'Welch’s F')+' = '+test.f.toFixed(2),pText(test.p),'R² = '+(100*test.fit.r2).toFixed(1)+'%'];
  layout.annotations.push({xref:'paper',yref:'paper',x:0,y:1,xanchor:'left',yanchor:'bottom',yshift:main?8:26,showarrow:false,text:escape(line.join(' · ')),font:{size:font}});
 }
 return {traces,layout};
}

function tables(data,decimals){
 const {request:{options},result:{samples,test,comparisons,unit,categoryLabel}}=data,{factor,error,total,fit}=test,suffix=unit?' ('+unit+')':'',name=categoryLabel||'Factor',fine=value=>numberText(value,Math.min(8,decimals+1));
 const limits=samples.map(sample=>intervalText(sample,options,decimals)),method=comparisonName(options.comparison),confidence=level(options);
 const list=[options.equalVariances?{caption:'Analysis of Variance',headers:['Source','DF','Adj SS','Adj MS','F-Value','P-Value'],rows:[
   [name,degrees(factor.df),digits(factor.ss),digits(factor.ms),test.f.toFixed(2),formatP(test.p)],['Error',degrees(error.df),digits(error.ss),digits(error.ms),'',''],['Total',degrees(total.df),digits(total.ss),'','','']]}:
  {caption:'Welch’s Test',headers:['Source','DF Num','DF Den','F-Value','P-Value'],rows:[[name,degrees(test.df),degrees(test.df2),test.f.toFixed(2),formatP(test.p)]]},
  {caption:'Model Summary',headers:[...(options.equalVariances?['S']:[]),'R-sq','R-sq(adj)','R-sq(pred)'],rows:[[...(options.equalVariances?[digits(fit.s)]:[]),share(fit.r2),share(fit.adjusted),share(fit.predicted)]]},
  {caption:'Means'+suffix,headers:[name,'N','Mean','StDev',limits[0].name],rows:samples.map((sample,index)=>[sample.label,sample.n.toLocaleString('en'),numberText(sample.mean,decimals),sample.sd===null?'—':fine(sample.sd),limits[index].value])}];
 if(comparisons?.letters)list.push({caption:'Grouping information, '+method+' method and '+confidence+' confidence',headers:[name,'N','Mean','Grouping'],
  rows:(options.comparison==='dunnett'?[comparisons.control,...comparisons.order.filter(index=>index!==comparisons.control)]:comparisons.order).map(index=>[samples[index].label+(index===comparisons.control?' (control)':''),samples[index].n.toLocaleString('en'),numberText(samples[index].mean,decimals),comparisons.letters[index].join(' ')])});
 if(comparisons)list.push({caption:method+(options.comparison==='fisher'?' individual':' simultaneous')+' tests for differences of means'+suffix,
  headers:[options.comparison==='mcb'?'Level − '+options.best+' other':'Difference of levels','Difference','SE of difference',confidence+' CI','T-Value',options.comparison==='fisher'?'P-Value':'Adjusted P-Value','Cohen’s d'],
  rows:comparisons.pairs.map(pair=>[pairName(pair,samples),numberText(pair.estimate,decimals),fine(pair.se),'('+pair.interval.map(value=>numberText(value,decimals)).join(', ')+')',pair.t.toFixed(2),formatP(pair.p),pair.effect.toFixed(2)+' ('+effectSize(pair.effect)+')'])});
 const single=comparisons?.individual!==undefined&&options.comparison!=='fisher'?' ('+percent(Number((100*comparisons.individual).toFixed(2)))+' for each one)':'';
 return {tables:list,method:[['Null hypothesis','All means are equal'],['Alternative hypothesis','Not all means are equal'],['Significance level','α = '+Number((1-options.confidence/100).toPrecision(4))],
  ['Equal variances',options.equalVariances?'Assumed. Intervals for means use the pooled StDev.':'Not assumed (Welch’s test)'],
  ...(comparisons?[['Comparisons',options.comparison==='fisher'?'Fisher, '+confidence+' confidence for each one ('+percent(Number((100*comparisons.simultaneous).toFixed(2)))+' for all together)':method+', '+confidence+' confidence for all together'+single]]:[['Comparisons','Not requested']]),
  ...(comparisons?.letters?[['Grouping letters',options.comparison==='dunnett'?'Means without the letter A differ from the control.':'Means that share a letter are not significantly different.']]:[]),
  ...(options.comparison==='mcb'?[['Reading MCB',options.best==='largest'?'An interval that ends at 0 rules that level out as the best. One that starts at 0 means it is the best.':'An interval that starts at 0 rules that level out as the best. One that ends at 0 means it is the best.']]:[]),
  ['R-sq','Share of the variation explained by '+(categoryLabel||'the factor')],...(comparisons?[['Cohen’s d',options.equalVariances?'difference ÷ pooled StDev':'difference ÷ average StDev of the pair']]:[])]};
}

export function oneWayAnovaCsv(data){
 const {request:{options},result:{samples,test,comparisons,conclusion,checks,unit}}=data,line=cells=>cells.map(cell=>barCsvCell(cell??'')).join(',')+'\r\n',{factor,error,total,fit}=test;
 return [line(['Level','N','Mean','StDev','Lower limit','Upper limit','Grouping','Unit']),...samples.map((sample,index)=>line([sample.label,sample.n,sample.mean,sample.sd,...sample.interval,comparisons?.letters?.[index].join(' '),unit])),'\r\n',
  ...(options.equalVariances?[line(['Source','DF','Adj SS','Adj MS','F-Value','P-Value']),line(['Factor',factor.df,factor.ss,factor.ms,test.f,test.p]),line(['Error',error.df,error.ss,error.ms]),line(['Total',total.df,total.ss])]:
   [line(['Source','DF Num','DF Den','F-Value','P-Value']),line(['Factor',test.df,test.df2,test.f,test.p])]),'\r\n',
  ...(comparisons?[line(['Difference of levels','Difference','SE','Lower limit','Upper limit','T-Value','P-Value','Cohen’s d','Significant']),...comparisons.pairs.map(pair=>line([pairName(pair,samples,160),pair.estimate,pair.se,...pair.interval,pair.t,pair.p,pair.effect,pair.significant?'Yes':'No'])),'\r\n']:[]),
  line(['Setting','Value']),...[['R-sq',fit.r2],['R-sq(adj)',fit.adjusted],['R-sq(pred)',fit.predicted],['Confidence level (%)',options.confidence],['Equal variances',options.equalVariances?'Assumed':'Not assumed'],
   ...(comparisons?[['Comparisons',comparisonName(options.comparison)],['Error rate (%)',options.errorRate]]:[]),['Conclusion',conclusion.text],...checks.map(check=>['Check: '+check.name,check.message])].map(line)];
}

export function renderOneWayAnova(document,host,data,graph,onReady,onError,onRow,onStyle){
 const {columnIds,graphs}=data.request.options,{samples,comparisons,residuals}=data.result,{combined=false,sizes:saved}=graph.formatting?.oneWayAnovaStyle??{},charts=anovaCharts(data);
 let sizes={...saved};
 return renderTTest(document,host,data,graph,{name:ONE_WAY_ANOVA_NAME,figure:(width,height)=>oneWayAnovaFigure(data,graph,width,height),
  tables:tables(data,graph.formatting?.oneWayAnovaStyle?.decimals??anovaDecimals(samples)),withoutGroup:'rows without a factor level',
  advice:'The worksheet cannot show whether values were collected independently and in random order. Confirm that yourself.',
  limited:[graphs.includes('differences')&&comparisons?.pairs.length>MAX_DRAWN_PAIRS?'The chart draws the '+MAX_DRAWN_PAIRS+' pairs with the smallest p-values. The table lists all '+comparisons.pairs.length+'.':'',
   graphs.includes('points')&&samples.some(sample=>sample.marks.length<sample.n)||residuals.points.length<residuals.total&&graphs.some(item=>['probability','fits','order'].includes(item))?'The chart draws a sample of the points. The results use every value.':''].filter(Boolean).join(' '),
  charts:charts.length>1?{combined,onCombined:onStyle&&(value=>onStyle({combined:value})),items:charts.map(key=>({key,name:CHART_NAMES[key],size:sizes[key]??null,figure:(width,height)=>oneWayAnovaFigure(data,graph,width,height??null,key)})),
   onSize(key,size){sizes={...sizes,[key]:size};onStyle?.({sizes});}}:null,
  columnOf:sample=>columnIds[sample]},{onReady,onError,onRow});
}
