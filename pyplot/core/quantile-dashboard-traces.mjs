const bandColor='rgba(59, 111, 183, 0.2)';
const olsColor='#64748b';
const trace=(name,x,y,mode='lines+markers',extra={})=>({type:'scatter',name,x,y,mode,connectgaps:false,...extra});
const axis=title=>({title:{text:title},automargin:true});
const rowLabel=point=>point.row==null?'':point.repeat==null?'Worksheet row '+point.row:
 'Worksheet row '+point.row+' · repeat '+point.repeat+' · fold '+point.fold;
const percent=axis('Coverage');
const marker={size:5,opacity:.72};
const rowMarks=points=>({text:points.map(rowLabel),customdata:points.map(point=>[point.rowId,point.row]),
 meta:{worksheetRows:true},marker});

function band(name,points,color=bandColor){
 const result=[];
 let section=[];
 function flush(){
  if(!section.length)return;
  const x=section.map(point=>point.x),first=result.length===0;
  result.push(trace(name,x,section.map(point=>point.lower),'lines',{
   showlegend:false,line:{width:0},hoverinfo:'skip',legendgroup:name,
  }),trace(name,x,section.map(point=>point.upper),'lines',{
   showlegend:first,line:{width:0},fill:'tonexty',fillcolor:color,hoverinfo:'skip',legendgroup:name,
  }));
  section=[];
 }
 for(const point of points){
  if(point.lower==null||point.upper==null)flush();
  else section.push(point);
 }
 flush();
 return result;
}

function intervalSegments(points){
 return trace('Conditional quantile range',points.flatMap(({order})=>[order,order,null]),
  points.flatMap(({lower,upper})=>[lower,upper,null]),'lines',{line:{width:2},hoverinfo:'skip'});
}

export function quantilePanelFigure(panel,response='Response'){
 const {id,points}=panel;
 if(panel.reason||!points.length)return {reason:panel.reason??'No plot values are available.'};
 const values=key=>points.map(point=>point[key]);
 const coverage=Number((panel.coverage*100).toPrecision(8))+'%';
 const interval=panel.uncertainty?
  (panel.uncertainty.confidence*100)+'% '+panel.uncertainty.scope+' coefficient CI':'Coefficient CI';
 const linked=rowMarks(points);
 let traces,xaxis=axis('Quantile'),yaxis=axis('Value');
 switch(id){
  case 'fan': {
   xaxis=axis(panel.predictor);yaxis=axis(response);
   traces=[...band(coverage+' conditional quantile range'+(panel.corrected?' (corrected)':''),points),
    trace('Observed',panel.observed.map(point=>point.x),panel.observed.map(point=>point.y),'markers',rowMarks(panel.observed)),
    ...panel.quantiles.map((q,i)=>trace('Q('+q+')',values('x'),points.map(point=>point.predictions[i]),'lines+markers',{marker:{size:3}}))];
   if(panel.ols){
    const {x,y,intervals}=panel.ols;
    if(intervals?.confidence)traces.unshift(...band('OLS 95% mean CI',intervals.x.map((value,i)=>({x:value,
     lower:intervals.confidence.lower[i],upper:intervals.confidence.upper[i]})),'rgba(100, 116, 139, 0.18)'));
    traces.push(trace('OLS mean fit',x,y,'lines',{line:{color:olsColor,dash:'dash'}}));
   }
   break;
  }
  case 'coefficient-profile':
  case 'intercept-profile':
   yaxis=axis(panel.term);
   traces=[...band(interval,points.map(point=>({x:point.q,lower:point.interval?.lower,upper:point.interval?.upper}))),
    trace('Estimate',values('q'),values('estimate'),'lines+markers')];
   break;
  case 'coefficient-forest': {
   xaxis=axis('Estimate at Q('+panel.q+')');yaxis=axis('Term');
   traces=[trace('Estimate',values('estimate'),values('term'),'markers',{marker:{size:8}})];
   const intervals=points.filter(point=>point.interval);
   if(intervals.length)traces.unshift(trace(interval,intervals.flatMap(({interval})=>[interval.lower,interval.upper,null]),
    intervals.flatMap(({term})=>[term,term,null]),'lines',{line:{width:2}}));
   break;
  }
  case 'scenario-profile':
   yaxis=axis('Conditional prediction');
   traces=[trace('Scenario '+panel.scenarioId,values('q'),values('prediction'))];
   break;
  case 'calibration':
   xaxis=axis('Nominal quantile');yaxis={...percent,tickformat:'.0%',range:[0,1]};
   traces=[trace('Ideal',[0,1],[0,1],'lines',{line:{dash:'dash'}}),
    trace('Below prediction',values('q'),values('strictCoverage')),
    trace('At or below prediction',values('q'),values('inclusiveCoverage'))];
   break;
  case 'pinball-loss':
   yaxis=axis('Mean pinball loss');
   traces=[trace('Held-out model',values('q'),values('meanLoss')),trace('Training baseline',values('q'),values('baselineLoss'))];
   break;
  case 'conditional-calibration':
  case 'interval-coverage':
   xaxis=axis(panel.stratum);yaxis={...percent,tickformat:'.0%',range:[0,1]};
   traces=[trace('Nominal',values('label'),points.map(()=>id==='interval-coverage'?panel.coverage:panel.q),'lines',{line:{dash:'dash'}}),
    trace('Strict coverage',values('label'),values('strict'),'markers',{text:points.map(point=>'Scored rows '+point.n)}),
    trace('Inclusive coverage',values('label'),values('inclusive'),'markers',{text:points.map(point=>'Scored rows '+point.n)})];
   break;
  case 'prediction-intervals':
  case 'observation-ranges':
   xaxis=axis(id==='observation-ranges'?'Rows ordered by range midpoint':'Observation order');yaxis=axis(response);
   traces=[intervalSegments(points),trace('Observed',values('order'),values('actual'),'markers',linked)];
   if(id==='observation-ranges')traces.push(trace('Selected quantile',values('order'),values('estimate'),'markers',linked));
   break;
  case 'residuals-fitted':
   xaxis=axis('Fitted quantile');yaxis=axis('Observed − fitted');
   traces=[trace('Residual',values('estimate'),values('residual'),'markers',linked)];
   break;
  case 'interval-width':
   xaxis=axis('Fitted quantile');yaxis=axis('Conditional range width');
   traces=[trace('Width',values('estimate'),values('width'),'markers',linked)];
   break;
  case 'actual-predicted': {
   xaxis=axis('Observed');yaxis=axis('Fitted quantile');
   const extents=points.flatMap(({actual,estimate})=>[actual,estimate]),limits=[Math.min(...extents),Math.max(...extents)];
   traces=[trace('Identity',limits,limits,'lines',{line:{dash:'dash'}}),trace('Prediction',values('actual'),values('estimate'),'markers',linked)];
   break;
  }
  case 'residual-distribution':
   xaxis=axis('Residual bin');yaxis=axis('Count');
   traces=[{type:'bar',name:'Residuals',x:values('label'),y:values('count')}];
   break;
 }
 if(!traces?.some(series=>series.y.some(value=>value!=null)&&series.x.some(value=>value!=null)))
  return {reason:'No available estimates meet the selected panel settings.'};
 const shapes=id==='residuals-fitted'?[{type:'line',xref:'paper',x0:0,x1:1,y0:0,y1:0,line:{color:olsColor,dash:'dash',width:1}}]:
  id==='coefficient-profile'||id==='intercept-profile'?[{type:'line',xref:'paper',x0:0,x1:1,y0:0,y1:0,line:{color:olsColor,dash:'dot',width:1}}]:[];
 return {traces,xaxis,yaxis,shapes};
}
