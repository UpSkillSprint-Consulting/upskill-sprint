import {barCsvCell} from './bar-chart-render.mjs';
import {createPlotlyThemeTemplate} from './plotly-theme-adapter.mjs';
import {escape,numberText,renderTTest} from './t-test-report.mjs';
import {FACTORIAL_NAME} from './doe-design.mjs';
import {plotlyBounds} from './chart-axis-bounds.mjs';

const shown=value=>numberText(value,2);
const probability=value=>value!==null&&value<.005?'<0.01':shown(value);

function figure(data,graph,width,height){
 const result=data.result,theme=createPlotlyThemeTemplate(graph.presetId,graph.overrides);
 const [color,second]=theme.layout.colorway,terms=result.coefficients.filter(item=>item.effect!==null)
  .sort((a,b)=>Math.abs(a.effect)-Math.abs(b.effect));
 const hasIntervals=terms.every(item=>item.high!==null);
 return {traces:[
  {type:'bar',orientation:'h',x:terms.map(item=>item.effect),y:terms.map(item=>item.term),
   text:terms.map(item=>escape(item.name)),
   hovertemplate:'%{text}<br>Effect %{x:.2f}<extra></extra>',
   marker:{color},...(hasIntervals?{error_x:{type:'data',array:terms.map(item=>2*(item.high-item.estimate)),visible:true}}:{})},
  {type:'scatter',mode:'markers',xaxis:'x2',yaxis:'y2',x:result.residuals.map(row=>row.fit),y:result.residuals.map(row=>row.residual),
   customdata:result.residuals.map(row=>[row.row]),marker:{color:second,size:theme.layout.meta?.markerSize??6},
   hovertemplate:'Worksheet row %{customdata[0]}<br>Fitted %{x:.2f}<br>Residual %{y:.2f}<extra></extra>'},
 ],layout:{template:theme,width,height:height??Math.max(420,Math.min(1200,34*terms.length)),showlegend:false,
   paper_bgcolor:theme.layout.paper_bgcolor,plot_bgcolor:theme.layout.plot_bgcolor,
   title:{text:escape(graph.title||'Factorial effects and residuals')},margin:{l:64,r:28,t:60,b:58},
   xaxis:{domain:[0,.44],title:{text:escape(graph.horizontalLabel||'Effect')},zeroline:true,showgrid:graph.grid,
    ...plotlyBounds(graph.formatting?.axisBounds?.value)},
   yaxis:{anchor:'x',type:'category',title:{text:'Model term'},showgrid:false},
   xaxis2:{domain:[.56,1],anchor:'y2',title:{text:'Fitted '+escape(result.response)},showgrid:graph.grid,
    ...plotlyBounds(graph.formatting?.axisBounds?.x)},
   yaxis2:{anchor:'x2',title:{text:escape(graph.verticalLabel||'Residual')},zeroline:true,showgrid:graph.grid,
    ...plotlyBounds(graph.formatting?.axisBounds?.y)},
 }};
}

export function factorialCsv({result}){
 const line=row=>row.map(value=>barCsvCell(value)).join(',')+'\r\n';
 return [
  line(['Worksheet row','Run ID','Run order','Block','Observed','Fitted','Residual','Leverage']),
  ...result.residuals.map(row=>line([row.row,row.run,row.order,row.block,row.value,row.fit,row.residual,row.leverage])),
  '\r\n',line(['Term','Effect','Coefficient','SE','T','P','CI lower','CI upper']),
  ...result.coefficients.map(item=>line([item.name,item.effect,item.estimate,item.se,item.t,item.p,item.low,item.high])),
  '\r\n',line(['Source','DF','Adj SS','Adj MS','F','P']),
  ...[{name:'Model',...result.model},...result.anova,{name:'Error',...result.error},
   {name:'Lack of fit',...result.lof},{name:'Pure error',...result.pure},{name:'Total',...result.total}]
   .map(item=>line([item.name,item.df,item.ss,item.ms,item.f,item.p])),
 ];
}

export function renderFactorial(document,host,data,graph,onReady,onError,onRow){
 const {result,request}=data,analysis=[
  {key:'model',name:'Model',...result.model},...result.anova,
  {key:'error',name:'Error',...result.error},...(result.pure.df?[{key:'lof',name:'Lack of fit',...result.lof},{key:'pure',name:'Pure error',...result.pure}]:[]),
  {key:'total',name:'Total',...result.total},
 ];
 const tables=[
  {caption:'Factorial coefficients',headers:['Term','Effect','Coefficient','SE','T','P','CI lower','CI upper'],
   rows:result.coefficients.map(item=>[item.name,shown(item.effect),shown(item.estimate),shown(item.se),shown(item.t),probability(item.p),shown(item.low),shown(item.high)])},
  {caption:'Adjusted analysis of variance',headers:['Source','DF','Adj SS','Adj MS','F','P'],
   rows:analysis.map(item=>[item.name,item.df,shown(item.ss),shown(item.ms),shown(item.f),probability(item.p??null)])},
 ];
 if(result.aliases?.resolution)tables.push({caption:'Defining aliases',headers:['Term','Aliases'],
  rows:result.aliases.terms.map(item=>[item.term,item.aliases.map(alias=>(alias.sign<0?'−':'+')+alias.term).join(' ')])});
 const report={...data,observations:{excluded:result.excluded},result:{...result,
  conclusion:{significant:false,text:result.used+' of '+result.plannedRuns+' runs analyzed · '+result.response},
  checks:result.warning?[{ok:false,name:'Inference',message:result.warning}]:[]}};
 return renderTTest(document,host,report,graph,{
  name:FACTORIAL_NAME,figure:(width,height)=>figure(data,graph,width,height),
  tables:{tables,method:[['Model','Least squares with coded two-level factors'],['Confidence level',request.options.confidence+'%'],
   ['R²',result.rSquared===null?'—':shown(100*result.rSquared)+'%'],['Adjusted R²',result.adjustedRSquared===null?'—':shown(100*result.adjustedRSquared)+'%'],
   ['Predicted R²',result.predictedRSquared===null?'—':shown(100*result.predictedRSquared)+'%']]},
  advice:'Inspect the residuals for structure and unequal variation before interpreting the effects.',
  columnOf:()=>request.source.columnId,
 },{onReady,onError,onRow});
}
