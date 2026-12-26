import {MAX_DRAWN_PAIRS,RESIDUAL_NAMES,degrees,digits,drawDifferences,drawResiduals,drawnPairs,pairName,share,stackBands} from './anova-panels.mjs';
import {adaptiveFormat,axisTickStyle,axisUnit,panelColumns} from './adaptive-chart-format.mjs';
import {barCsvCell} from './bar-chart-render.mjs';
import {plotlyBounds} from './chart-axis-bounds.mjs';
import {ANOVA_RESIDUAL_GRAPHS,ONE_WAY_ANOVA_NAME,anovaDecimals,comparisonName} from './one-way-anova.mjs';
import {ANOVA_COLORS,anovaCharts,normalizeOneWayAnovaStyle} from './one-way-anova-style.mjs';
import {createPlotlyThemeTemplate} from './plotly-theme-adapter.mjs';
import {scatterGuideLayout} from './scatter-guides.mjs';
import {escape,intervalText,numberText,percent,renderTTest} from './t-test-report.mjs';
import {drawSamples} from './t-test-samples.mjs';
import {effectSize,formatP,pText} from './two-sample-t.mjs';

const CHART_NAMES={main:'Means',differences:'Differences of means',...RESIDUAL_NAMES};
const names=samples=>samples.map(sample=>sample.label);
const level=options=>percent(100-options.errorRate);
const intervalTitle=options=>comparisonName(options.comparison)+': differences of means with '+level(options)+(options.comparison==='fisher'?' individual':' simultaneous')+' intervals';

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
 const {height,scale}=stackBands(bands,margin,requestedHeight);
 const nextBand=()=>bands.shift(),grid=formatting?.horizontalGrid??graph.grid;
 const layout={template,width,height,margin,hovermode:'closest',dragmode:'zoom',showlegend:false,bargap:.04,title:{text:escape(title),y:1,yref:'container',yanchor:'top',pad:{t:14}},annotations:[],shapes:[]},traces=[];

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
  const name=intervalTitle(options);
  drawDifferences(layout,traces,{band:nextBand(),pairs,names:names(samples),at:2,title:width<640?name.replace(': differences of means',''):name,interval:level(options),bounds:formatting?.axisBounds?.secondary,
   style,ink,adaptive,grid,text,units,width,pixels,tickSize,font});
 }
 drawResiduals(layout,traces,{nextBand,panels,columns,first:3,residuals,fitted:item=>samples[item.sample].mean,describe:item=>samples[item.sample].label,cell:item=>samples[item.sample].column,color:item=>colors[item.sample],
  style,ink,palette,meanColor,grid,text,units,tickSize,font});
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
  rows:comparisons.pairs.map(pair=>[pairName(pair,names(samples)),numberText(pair.estimate,decimals),fine(pair.se),'('+pair.interval.map(value=>numberText(value,decimals)).join(', ')+')',pair.t.toFixed(2),formatP(pair.p),pair.effect.toFixed(2)+' ('+effectSize(pair.effect)+')'])});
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
  ...(comparisons?[line(['Difference of levels','Difference','SE','Lower limit','Upper limit','T-Value','P-Value','Cohen’s d','Significant']),...comparisons.pairs.map(pair=>line([pairName(pair,names(samples),160),pair.estimate,pair.se,...pair.interval,pair.t,pair.p,pair.effect,pair.significant?'Yes':'No'])),'\r\n']:[]),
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
