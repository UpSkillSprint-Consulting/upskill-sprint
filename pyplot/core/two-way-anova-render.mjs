import {adaptiveFormat,axisTickStyle,axisUnit,categoryTickLabels,panelColumns,plotlyLegendOptions,showChartLegend} from './adaptive-chart-format.mjs';
import {MAX_DRAWN_PAIRS,RESIDUAL_NAMES,degrees,digits,drawDifferences,drawResiduals,drawnPairs,heading,pairName,share,stackBands} from './anova-panels.mjs';
import {barCsvCell} from './bar-chart-render.mjs';
import {plotlyBounds} from './chart-axis-bounds.mjs';
import {ANOVA_RESIDUAL_GRAPHS} from './one-way-anova.mjs';
import {createPlotlyThemeTemplate} from './plotly-theme-adapter.mjs';
import {scatterGuideLayout} from './scatter-guides.mjs';
import {alpha,escape,numberText,percent,renderTTest,short} from './t-test-report.mjs';
import {drawSamples} from './t-test-samples.mjs';
import {TWO_WAY_ANOVA_NAME,methodName} from './two-way-anova.mjs';
import {TWO_WAY_COLORS,lineFactor,normalizeTwoWayAnovaStyle,twoWayCharts} from './two-way-anova-style.mjs';
import {effectSize,formatP,pText,testDecimals} from './two-sample-t.mjs';

const rate=options=>percent(100-options.errorRate),kind=options=>options.comparison==='fisher'?'individual':'simultaneous';
const decimalsOf=({cells})=>testDecimals({se:Math.min(...cells.map(cell=>cell.se))});
const termName=(term,factors)=>term==='ab'?factors.map(factor=>factor.label).join('*'):factors[term==='b'?1:0].label;
const chartName=(key,{result:{comparisons}})=>key.startsWith('differences-')?'Differences of means, '+comparisons.find(({term})=>'differences-'+term===key).label:
 {interaction:'Interaction plot',effects:'Main effects plot',values:'Values by combination',...RESIDUAL_NAMES}[key];

/** Draws every chart in one figure, or a single one when `only` names it. */
export function twoWayAnovaFigure(data,graph,width,requestedHeight=graph.formatting?.chartSize?.height,only=null){
 const charts=twoWayCharts(data),shown=key=>charts.includes(key)&&(!only||only===key),lead=!only||only===charts[0];
 const style=normalizeTwoWayAnovaStyle(graph.formatting?.twoWayAnovaStyle??{}),{result,request:{options}}=data,{cells,factors,comparisons,residuals,table,fit,unit}=result;
 const template=createPlotlyThemeTemplate(graph.presetId,graph.overrides),ink=template.layout.font.color,palette=template.layout.colorway,font=template.layout.font.size;
 const adaptive=adaptiveFormat(graph),formatting=graph.formatting,decimals=style.decimals??decimalsOf(result),text=value=>numberText(value,decimals),units=unit?' '+escape(unit):'';
 const byLine=lineFactor(options),lines=factors[byLine],across=factors[1-byLine],lineOf=cell=>byLine?cell.b:cell.a,placeOf=cell=>byLine?cell.a:cell.b;
 const colors=lines.levels.map((_,index)=>style[TWO_WAY_COLORS[index]]??palette[index%palette.length]),meanColor=style.meanColor??ink,labelSize=adaptive.tickFontSize??font,tickSize=adaptive.tickFontSize?{tickfont:{size:labelSize}}:{};
 const title=lead?graph.title:'',showResult=lead&&style.showResult!==false,guides=style.guides??[],intervals=style.showIntervals!==false,confidence=percent(options.confidence);
 const legendRows=Math.ceil(lines.levels.reduce((sum,level)=>sum+Math.min(30,level.label.length)*font*.6+46,lines.label.length*font*.62+16)/Math.max(200,width-92));
 const showlegend=shown('interaction')&&showChartLegend(graph,lines.levels.length),side=showlegend&&adaptive.legendPosition==='right',below=showlegend&&adaptive.legendPosition==='bottom',above=showlegend&&!side&&!below;
 const margin={l:64,r:28,t:(title?44:16)+(showResult?width<640?32+font*1.3*(table.length+1):26:8),b:8},pixels=width-margin.l-margin.r;
 const panels=ANOVA_RESIDUAL_GRAPHS.filter(shown),columns=Math.min(panels.length,panelColumns(width,panels.length,adaptive,2,300)),rows=columns?Math.ceil(panels.length/columns):0;
 const drawn=comparisons.filter(({term})=>shown('differences-'+term)).map(comparison=>({...comparison,shown:drawnPairs(comparison.pairs)}));
 // Under the values: the second factor below each column, then the first factor below its group. Long names turn upright.
 const tickNames=factors[1].levels.map(level=>short(level.label,14)),longest=Math.max(...tickNames.map(label=>label.length))*labelSize*.6,upright=longest+6>pixels/cells.length,counted=options.replication&&style.showSampleSize!==false&&!upright;
 const tickRoom=(upright?longest+8:labelSize*(counted?2.6:1.3))+8;
 const legendRoom=legendRows*(font+8)+4,bands=[...(shown('interaction')?[{size:310,above:34+(above?legendRoom:0),below:62+(below?legendRoom+6:0)}]:[]),...(shown('effects')?[{size:260,above:34,below:62}]:[]),
  ...drawn.map(({shown:pairs})=>({size:Math.max(90,pairs.length*26+16),above:34,below:58})),...(shown('values')?[{size:320,above:34,below:tickRoom+labelSize*1.5+44}]:[]),...Array.from({length:rows},()=>({size:only?300:210,above:34,below:58}))];
 const {height,scale}=stackBands(bands,margin,requestedHeight),inside=height-margin.t-margin.b,nextBand=()=>bands.shift(),grid=formatting?.horizontalGrid??graph.grid;
 const layout={template,width,height,margin,hovermode:'closest',dragmode:'zoom',showlegend,bargap:.04,title:{text:escape(title),y:1,yref:'container',yanchor:'top',pad:{t:14}},annotations:[],shapes:[]},traces=[];

 /** An axis for the response. It always leaves room for the reference lines. */
 function responseAxis(at,anchor,band,values,label,space=.08){
  const reach=[...values,...guides.flatMap(guide=>guide.kind==='band'?[guide.from,guide.to]:[guide.value])],low=Math.min(...reach),high=Math.max(...reach),pad=(high-low||Math.abs(high)||1)*space,range=[low-pad,high+pad];
  const axis={type:'linear',anchor:'x'+anchor,domain:[band.bottom,band.top],showgrid:grid,zeroline:false,automargin:true,title:{text:escape(axisUnit(graph.verticalLabel||label+(unit&&!adaptive.yUnit?' ('+unit+')':''),adaptive,true))}};
  layout['yaxis'+at]=Object.assign(axis,axisTickStyle(axis,band.size*scale,adaptive,true),plotlyBounds(formatting?.axisBounds?.value,range));
  return range;
 }
 const categories=(levels,room)=>categoryTickLabels(levels.map(level=>level.label),room,{mode:adaptive.labels??'auto',font:labelSize,pitch:room}).map((label,index)=>label.includes('\n')?label.split('\n').map(escape).join('<br>'):label&&escape(short(levels[index].label,Math.max(4,Math.floor(room/(labelSize*.58))-1))));
 const levelAxis=(at,domain,factor,room)=>({type:'linear',anchor:'y'+(at===3?2:at),domain,range:[-.5,factor.levels.length-.5],showgrid:false,zeroline:false,tickmode:'array',tickvals:factor.levels.map((_,index)=>index),ticktext:categories(factor.levels,room),
  showticklabels:adaptive.labels!=='hide',...tickSize,title:{text:escape(axisUnit(factor.label,adaptive,false)),standoff:8}});
 const overlay=(xAxis,yAxis)=>{const extra=scatterGuideLayout(guides,ink,escape,{xAxis,yAxis});layout.shapes.push(...extra.shapes);layout.annotations.push(...extra.annotations);};
 const bars=(items,color)=>intervals?{error_y:{type:'data',symmetric:false,array:items.map(item=>item.interval[1]-item.mean),arrayminus:items.map(item=>item.mean-item.interval[0]),color,thickness:1.6,width:5}}:{};

 if(shown('interaction')){
  // Without an interaction in the model its fitted lines are parallel by design, so show the plain averages.
  const band=nextBand(),fitted=options.interaction,items=cells.map(cell=>({...cell,mean:fitted?cell.fit:cell.mean})),withBars=fitted&&intervals;
  heading(layout,{top:band.top+(above?legendRoom/inside:0)},0,fitted?'Interaction plot, fitted means'+(withBars&&width>=640?' with '+confidence+' intervals':''):options.replication?'Interaction plot, data means'+(width>=640?' (the interaction is not in the model)':''):'Interaction plot'+(width>=640?' of the values (parallel lines suggest no interaction)':''),font);
  responseAxis('','',band,items.flatMap(item=>withBars?[item.mean,...item.interval]:[item.mean]),(options.replication?'Mean ':'')+result.measurementLabel);
  layout.xaxis=levelAxis('',[0,1],across,pixels/across.levels.length);
  const shift=Math.min(.05,.3/lines.levels.length);
  lines.levels.forEach((level,index)=>{
   const own=items.filter(item=>lineOf(item)===index).sort((a,b)=>placeOf(a)-placeOf(b)),color=colors[index];
   traces.push({type:'scatter',mode:'lines+markers',name:escape(short(level.label,30)),legendgroup:level.key,showlegend,x:own.map(item=>placeOf(item)+(withBars?(index-(lines.levels.length-1)/2)*shift:0)),y:own.map(item=>item.mean),
    line:{color,width:style.lineWidth??2.4},marker:{color,size:style.meanSize??9,symbol:['circle','square','diamond','triangle-up','cross','x','star','triangle-down','pentagon','hexagon'][index]},...(withBars?bars(own,color):{}),
    text:own.map(item=>'<b>'+escape(item.label)+'</b><br>'+(fitted?'Fitted mean ':options.replication?'Mean ':'')+text(item.mean)+units+(fitted?'<br>'+confidence+' CI ('+item.interval.map(text).join(', ')+')':'')+'<br>n = '+item.n.toLocaleString('en')),hovertemplate:'%{text}<extra></extra>'});
  });
  if(showlegend){
   const placed=plotlyLegendOptions(graph,width,lines.levels.map(level=>level.label));
   layout.legend={...placed,title:{text:(placed.title?.text||escape(lines.label))+(side?'':'  ')},...(side?{y:band.top}:{orientation:'h',x:0,xanchor:'left',y:below?band.bottom-60/inside:band.top+2/inside,yanchor:below?'top':'bottom'})};
  }
  overlay('x','y');
 }
 if(shown('effects')){
  const band=nextBand(),gap=.05,half=(1-gap)/2,all=factors.flatMap(factor=>factor.levels);
  heading(layout,band,0,'Main effects plot, fitted means'+(intervals&&width>=640?' with '+confidence+' intervals':''),font);
  responseAxis(2,2,band,all.flatMap(level=>intervals?[level.mean,...level.interval]:[level.mean]),'Mean '+result.measurementLabel);
  factors.forEach((factor,index)=>{
   const at=index+2,x0=index*(half+gap),color=meanColor;
   layout['xaxis'+at]=levelAxis(at,[x0,x0+half],factor,pixels*half/factor.levels.length);
   traces.push({type:'scatter',mode:'lines+markers',showlegend:false,name:escape(factor.label),xaxis:'x'+at,yaxis:'y2',x:factor.levels.map((_,place)=>place),y:factor.levels.map(level=>level.mean),line:{color:alpha(palette[0],.9),width:style.lineWidth??2.4},
    marker:{color:palette[0],size:style.meanSize??9},...bars(factor.levels,color),text:factor.levels.map(level=>'<b>'+escape(factor.label+': '+level.label)+'</b><br>Fitted mean '+text(level.mean)+units+'<br>'+confidence+' CI ('+level.interval.map(text).join(', ')+')<br>n = '+level.n.toLocaleString('en')),hovertemplate:'%{text}<extra></extra>'});
   if(style.showCentre!==false)layout.shapes.push({type:'line',xref:'x'+at+' domain',yref:'y2',x0:0,x1:1,y0:result.centre,y1:result.centre,line:{color:alpha(ink,.6),width:1.3,dash:'dash'}});
   overlay('x'+at,'y2');
  });
 }
 drawn.forEach(({term,label,names,shown:pairs},index)=>drawDifferences(layout,traces,{band:nextBand(),pairs,names,at:index+4,interval:rate(options),bounds:formatting?.axisBounds?.secondary,style,ink,adaptive,grid,text,units,width,pixels,tickSize,font,
  title:methodName(options.comparison)+', '+(term==='interaction'?'combinations':short(label,24))+(width<640?', '+rate(options):': differences of means with '+rate(options)+' '+kind(options)+' intervals')}));
 if(shown('values')){
  const band=nextBand(),points=options.graphs.includes('points'),box=options.graphs.includes('box'),samples=cells.map(cell=>({...cell,mean:cell.fit,column:0}));
  heading(layout,band,0,(points&&box?'Individual values and boxplots':points?'Individual value plot':'Boxplot')+(width>=640?' with fitted means':''),font);
  const range=responseAxis(7,7,band,samples.flatMap(sample=>[...(style.showMeans===false?[]:[sample.mean]),...(points?sample.marks.map(mark=>mark.value):[]),...(box?[sample.box.lowerWhisker,sample.box.upperWhisker,...sample.marks.filter(mark=>mark.outlier).map(mark=>mark.value)]:[])]),result.measurementLabel,.06);
  drawSamples(layout,traces,{samples,colors:samples.map(sample=>colors[lineOf(sample)]),style:options.replication?style:{...style,pointSpread:0},graph,adaptive,template,text,units,labelSize,meanColor,range,points,box,interval:false,right:1,pixels,title:factors.map(factor=>factor.label).join(' · '),boxWidth:.6,at:7,
   describe:()=>({name:'',value:''}),extra:()=>''});
  Object.assign(layout.xaxis7,{ticktext:cells.map(cell=>escape(tickNames[cell.b])+(counted?'<br>n = '+cell.n.toLocaleString('en'):'')),tickangle:upright?-90:0,title:undefined});
  layout.annotations.push({xref:'x7 domain',yref:'y7 domain',x:.5,y:0,yanchor:'top',yshift:-(tickRoom+labelSize*1.5+4),showarrow:false,text:escape(axisUnit(factors.map(factor=>factor.label).join(' · '),adaptive,false)),font:{size:font+1}});
  factors[0].levels.forEach((level,index)=>{
   const own=cells.flatMap((cell,at)=>cell.a===index?[at]:[]),from=own[0],to=own.at(-1);
   if(adaptive.labels!=='hide')layout.annotations.push({xref:'x7',yref:'y7 domain',x:(from+to)/2,y:0,yanchor:'top',yshift:-tickRoom,showarrow:false,text:'<b>'+escape(short(level.label,Math.max(4,Math.floor(pixels*own.length/cells.length/(labelSize*.62)))))+'</b>',font:{size:labelSize}});
   if(index)layout.shapes.push({type:'line',xref:'x7',yref:'y7 domain',x0:from-.5,x1:from-.5,y0:0,y1:1,line:{color:alpha(ink,.25),width:1,dash:'dot'}});
  });
  overlay('x7','y7');
 }
 drawResiduals(layout,traces,{nextBand,panels,columns,first:8,residuals,fitted:item=>cells[item.sample].fit,describe:item=>cells[item.sample].label,cell:()=>0,color:item=>colors[lineOf(cells[item.sample])],style,ink,palette,meanColor,grid,text,units,tickSize,font});
 if(showResult){
  const line=[...table.map(row=>short(termName(row.term,factors),24)+' '+pText(row.p)),'R² = '+(100*fit.r2).toFixed(1)+'%'];
  layout.annotations.push({xref:'paper',yref:'paper',x:0,y:1,xanchor:'left',yanchor:'bottom',yshift:8,showarrow:false,align:'left',text:line.map(escape).join(width<640?'<br>':' · '),font:{size:font}});
 }
 return {traces,layout};
}

function tables(data,decimals){
 const {request:{options},result}=data,{cells,factors,table,error,lackOfFit,additivity,total,fit,comparisons,unit}=result,suffix=unit?' ('+unit+')':'',fine=value=>numberText(value,Math.min(8,decimals+1)),text=value=>numberText(value,decimals);
 const line=(name,{df,ss,ms,f,p},part)=>[name,degrees(df),digits(ss),digits(ms),f===undefined?'':f.toFixed(2),p===undefined?'':formatP(p),part===undefined?'':(100*part).toFixed(1)+'%'];
 const joint=termName('ab',factors),confidence=percent(options.confidence),plain=factors.some(factor=>factor.levels.some(level=>Math.abs(level.average-level.mean)>1e-9*(Math.abs(level.mean)+error.ms)));
 const list=[{caption:'Analysis of Variance',headers:['Source','DF','Adj SS','Adj MS','F-Value','P-Value','Partial η²'],rows:[...table.map(row=>line(termName(row.term,factors),row,row.share)),line('Error',error),
   ...(lackOfFit?[line('Lack-of-Fit',lackOfFit),line('Pure Error',lackOfFit.pure)]:[]),...(additivity?[line('Nonadditivity (Tukey)',additivity)]:[]),['Total',degrees(total.df),digits(total.ss),'','','','']]},
  {caption:'Model Summary',headers:['S','R-sq','R-sq(adj)','R-sq(pred)'],rows:[[digits(fit.s),share(fit.r2),share(fit.adjusted),share(fit.predicted)]]},
  ...factors.map(factor=>({caption:'Fitted means of '+factor.label+suffix,headers:[factor.label,'N','Fitted mean','SE of mean',confidence+' CI',...(plain?['Plain average']:[])],
   rows:factor.levels.map(level=>[level.label,level.n.toLocaleString('en'),text(level.mean),fine(level.se),'('+level.interval.map(text).join(', ')+')',...(plain?[text(level.average)]:[])])})),
  {caption:'Means of '+joint+suffix,headers:[...factors.map(factor=>factor.label),'N','Mean','StDev','Fitted mean','SE of mean',confidence+' CI'],
   rows:cells.map(cell=>[factors[0].levels[cell.a].label,factors[1].levels[cell.b].label,cell.n.toLocaleString('en'),text(cell.mean),cell.n>1?fine(cell.sd):'—',text(cell.fit),fine(cell.se),'('+cell.interval.map(text).join(', ')+')'])}];
 for(const {term,label,names,pairs,order,letters} of comparisons){
  const means=term==='interaction'?cells.map(cell=>({n:cell.n,mean:cell.fit})):factors[term==='second'?1:0].levels;
  list.push({caption:'Grouping information for '+label+', '+methodName(options.comparison)+' method and '+rate(options)+' confidence',headers:[label,'N','Fitted mean','Grouping'],rows:order.map(index=>[names[index],means[index].n.toLocaleString('en'),text(means[index].mean),letters[index].join(' ')])},
   {caption:methodName(options.comparison)+' '+kind(options)+' tests for differences of means, '+label+suffix,headers:['Difference of levels','Difference','SE of difference',rate(options)+' CI','T-Value',options.comparison==='fisher'?'P-Value':'Adjusted P-Value','Cohen’s d'],
    rows:pairs.map(pair=>[pairName(pair,names),text(pair.estimate),fine(pair.se),'('+pair.interval.map(text).join(', ')+')',pair.t.toFixed(2),formatP(pair.p),pair.effect.toFixed(2)+' ('+effectSize(pair.effect)+')'])});
 }
 return {tables:list,method:[['Design',options.replication?'With replication':'Without replication (1 value per combination)'],['Model',termName('a',factors)+', '+termName('b',factors)+(options.interaction?', '+joint:' (no interaction)')],['Factors','Both fixed'],['Sums of squares','Adjusted (Type III): each term is tested after the others'],['Significance level','α = '+Number((1-options.confidence/100).toPrecision(4))],
  ['Comparisons',comparisons.length?methodName(options.comparison)+', '+rate(options)+' '+kind(options)+' confidence within each factor':'Not requested'],...(comparisons.length?[['Grouping letters','Means that share a letter are not significantly different.'],['Cohen’s d','difference ÷ S']]:[]),
  ['Fitted mean','The mean the model expects when every level of the other factor counts equally'],['Partial η²','Share of the variation left after the other terms that this term explains']]};
}

export function twoWayAnovaCsv(data){
 const {request:{options},result:{cells,factors,table,error,lackOfFit,additivity,total,fit,comparisons,conclusion,checks,unit}}=data,line=values=>values.map(value=>barCsvCell(typeof value==='number'?Number(value.toPrecision(14)):value??'')).join(',')+'\r\n';
 return [line([...factors.map(factor=>factor.label),'N','Mean','StDev','Fitted mean','SE','Lower limit','Upper limit','Unit']),...cells.map(cell=>line([factors[0].levels[cell.a].label,factors[1].levels[cell.b].label,cell.n,cell.mean,cell.n>1?cell.sd:'',cell.fit,cell.se,...cell.interval,unit])),'\r\n',
  line(['Factor','Level','N','Fitted mean','SE','Lower limit','Upper limit','Plain average']),...factors.flatMap(factor=>factor.levels.map(level=>line([factor.label,level.label,level.n,level.mean,level.se,...level.interval,level.average]))),'\r\n',
  line(['Source','DF','Adj SS','Adj MS','F-Value','P-Value','Partial eta squared']),...table.map(row=>line([termName(row.term,factors),row.df,row.ss,row.ms,row.f,row.p,row.share])),line(['Error',error.df,error.ss,error.ms]),
  ...(lackOfFit?[line(['Lack-of-Fit',lackOfFit.df,lackOfFit.ss,lackOfFit.ms,lackOfFit.f,lackOfFit.p]),line(['Pure Error',lackOfFit.pure.df,lackOfFit.pure.ss,lackOfFit.pure.ms])]:[]),...(additivity?[line(['Nonadditivity (Tukey)',additivity.df,additivity.ss,additivity.ms,additivity.f,additivity.p])]:[]),line(['Total',total.df,total.ss]),'\r\n',
  ...(comparisons.length?[line(['Term','Difference of levels','Difference','SE','Lower limit','Upper limit','T-Value','P-Value','Cohen’s d','Significant']),
   ...comparisons.flatMap(({label,names,pairs})=>pairs.map(pair=>line([label,pairName(pair,names,160),pair.estimate,pair.se,...pair.interval,pair.t,pair.p,pair.effect,pair.significant?'Yes':'No']))),'\r\n']:[]),
  line(['Setting','Value']),...[['S',fit.s],['R-sq',fit.r2],['R-sq(adj)',fit.adjusted],['R-sq(pred)',fit.predicted],['Design',options.replication?'With replication':'Without replication'],['Interaction',options.interaction?'Included':'Not included'],['Confidence level (%)',options.confidence],
   ...(comparisons.length?[['Comparisons',methodName(options.comparison)],['Error rate (%)',options.errorRate]]:[]),['Conclusion',conclusion.text],...checks.map(check=>['Check: '+check.name,check.message])].map(line)];
}

export function renderTwoWayAnova(document,host,data,graph,onReady,onError,onRow,onStyle){
 const {columnIds,graphs}=data.request.options,{cells,comparisons,residuals}=data.result,{combined=false,sizes:saved,decimals}=graph.formatting?.twoWayAnovaStyle??{},charts=twoWayCharts(data);
 let sizes={...saved};
 return renderTTest(document,host,data,graph,{name:TWO_WAY_ANOVA_NAME,figure:(width,height)=>twoWayAnovaFigure(data,graph,width,height),tables:tables(data,decimals??decimalsOf(data.result)),withoutGroup:'rows without a level for both factors',
  advice:'The worksheet cannot show whether values were collected independently and in random order. Confirm that yourself.',
  limited:[...(graphs.includes('differences')?comparisons.filter(({pairs})=>pairs.length>MAX_DRAWN_PAIRS).map(({pairs,label})=>'The chart draws the '+MAX_DRAWN_PAIRS+' pairs of '+label+' with the smallest p-values. The table lists all '+pairs.length+'.'):[]),
   graphs.includes('points')&&cells.some(cell=>cell.marks.length<cell.n)||residuals.points.length<residuals.total&&graphs.some(item=>['probability','fits','order'].includes(item))?'The chart draws a sample of the points. The results use every value.':''].filter(Boolean).join(' '),
  charts:charts.length>1?{combined,onCombined:onStyle&&(value=>onStyle({combined:value})),items:charts.map(key=>({key,name:chartName(key,data),size:sizes[key]??null,figure:(width,height)=>twoWayAnovaFigure(data,graph,width,height??null,key)})),
   onSize(key,size){sizes={...sizes,[key]:size};onStyle?.({sizes});}}:null,
  columnOf:()=>columnIds[0]},{onReady,onError,onRow});
}
