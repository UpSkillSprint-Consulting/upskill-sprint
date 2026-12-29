import {createPlotlyThemeTemplate} from './plotly-theme-adapter.mjs';
import {supportsWebGL} from './plotly-renderer.mjs';
import {escape,renderTTest} from './t-test-report.mjs';
import {DOE_TICK_FORMAT,doeReportNumber as shown,doeDisplayText} from './doe-display.mjs';
import {plotlyBounds} from './chart-axis-bounds.mjs';
import {barCsvCell} from './bar-chart-render.mjs';
import {fromMixtureProportions,MIXTURE_NAME} from './doe-mixture-design.mjs';

const pShown=value=>value!==null&&value<.005?'<0.01':shown(value);

function contourLines(grid,min,max){
 if(!(max>min))return [];
 const lines=[];
 for(let level=1;level<=8;level++){
  const height=min+(max-min)*level/9,x=[],y=[];
  const triangle=points=>{
   if(points.some(point=>!Number.isFinite(point.fit)))return;
   const crossing=[];
   points.forEach((point,i)=>{
    const next=points[(i+1)%3];
    if((point.fit<height)===(next.fit<height))return;
    const fraction=(height-point.fit)/(next.fit-point.fit);
    crossing.push([point.x+fraction*(next.x-point.x),point.y+fraction*(next.y-point.y)]);
   });
   if(crossing.length===2){x.push(crossing[0][0],crossing[1][0],null);y.push(crossing[0][1],crossing[1][1],null);}
  };
  for(let i=0;i<grid.length-1;i++)for(let j=0;j<grid[i].length-1;j++){
   triangle([grid[i][j],grid[i+1][j],grid[i][j+1]]);
   triangle([grid[i+1][j+1],grid[i+1][j],grid[i][j+1]]);
  }
  lines.push({type:'scatter',mode:'lines',x,y,line:{width:1,color:'rgba(50,50,50,.65)'},showlegend:false,
   hovertemplate:'Fitted contour '+shown(height)+'<extra></extra>'});
 }
 return lines;
}

export function mixtureFigure({request,result},graph,width,height,spatial=false){
 const template=createPlotlyThemeTemplate(graph.presetId,graph.overrides),{slice}=result,options=request.options;
 const title=slice?.kind==='trace'?'Mixture response trace':slice?spatial?'Ternary response surface':'Ternary contour':'Mixture residuals versus fitted';
 const layout={template,width,height:height??Math.max(350,Math.round(width*.68)),title:{text:escape(graph.title||title)},
  paper_bgcolor:template.layout.paper_bgcolor,plot_bgcolor:template.layout.plot_bgcolor,showlegend:graph.legend,margin:{l:72,r:80,t:58,b:62}};
 const traces=[];
 const axes=(x,y)=>{
  layout.xaxis={title:{text:escape(graph.horizontalLabel||x)},showgrid:graph.grid,tickformat:DOE_TICK_FORMAT,...plotlyBounds(graph.formatting?.axisBounds?.x)};
  layout.yaxis={title:{text:escape(graph.verticalLabel||y)},showgrid:graph.grid,tickformat:DOE_TICK_FORMAT,...plotlyBounds(graph.formatting?.axisBounds?.y)};
 };
 if(!slice){
  axes('Fitted '+result.response,'Residual');
  traces.push({type:'scatter',mode:'markers',x:result.residuals.map(row=>row.fit),y:result.residuals.map(row=>row.residual),
   customdata:result.residuals.map(row=>[row.row]),hovertemplate:'Worksheet row %{customdata[0]}<br>Residual %{y:.2f}<extra></extra>'});
  layout.shapes=[{type:'line',xref:'paper',x0:0,x1:1,y0:0,y1:0,line:{dash:'dot'}}];
  return {traces,layout};
 }
 if(slice.kind==='trace'){
  axes('Change in component proportion','Fitted '+result.response);
  for(const {name,points} of slice.traces)traces.push({type:'scatter',mode:'lines',name:escape(name),x:points.map(row=>row.x),
   y:points.map(row=>row.fit),text:points.map(row=>row.point.map(shown).join(' / ')),
   hovertemplate:'Blend %{text}<br>Fitted %{y:.2f}<extra>%{fullData.name}</extra>'});
  layout.shapes=[{type:'line',y0:slice.referenceValue,y1:slice.referenceValue,xref:'paper',x0:0,x1:1,line:{dash:'dot'}}];
  return {traces,layout};
 }

 const names=options.view.axes.map(index=>options.components[index].name);
 const colorbar={title:{text:escape(result.response)},tickformat:DOE_TICK_FORMAT};
 const grid=slice.grid.flat().filter(point=>Number.isFinite(point.fit));
 if(!grid.length){
  axes('','');
  layout.annotations=[{text:'No feasible blends at the held settings',xref:'paper',yref:'paper',x:.5,y:.5,showarrow:false}];
  return {traces,layout};
 }
 const observations={type:spatial?'scatter3d':'scatter',mode:'markers',name:'Observed runs',
  x:slice.observations.map(row=>row.x),y:slice.observations.map(row=>row.y),
  customdata:slice.observations.map(row=>[row.row,row.value]),marker:{symbol:'circle-open',size:spatial?4:8,color:template.layout.font?.color??'#555'},
  hovertemplate:'Worksheet row %{customdata[0]}<br>Observed %{customdata[1]:.2f}<extra></extra>'};
 if(spatial){
  layout.scene={xaxis:{title:{text:escape(names[0]+' / '+names[2])}},yaxis:{title:{text:escape(names[1])}},
   zaxis:{title:{text:escape(result.response)},tickformat:DOE_TICK_FORMAT,...plotlyBounds(graph.formatting?.axisBounds?.value)}};
  traces.push({type:'surface',x:slice.grid.map(row=>row.map(point=>point.x)),y:slice.grid.map(row=>row.map(point=>point.y)),
   z:slice.grid.map(row=>row.map(point=>point.fit)),colorbar,connectgaps:false,hovertemplate:'Fitted %{z:.2f}<extra></extra>'},
   {...observations,z:slice.observations.map(row=>row.value)});
 }else{
  const h=Math.sqrt(3)/2,ink=template.layout.font?.color??'#555';
  axes('','');
  Object.assign(layout.xaxis,{visible:false,range:[-.08,1.08]});
  Object.assign(layout.yaxis,{visible:false,scaleanchor:'x',scaleratio:1,range:[-.07,h+.1]});
  layout.annotations=[[1,0,names[0]],[.5,h+.045,names[1]],[0,0,names[2]]].map(([x,y,name])=>({x,y,text:escape(name),showarrow:false,yshift:y===0?-14:0}));
  const fitted=grid.map(row=>row.fit);
  traces.push({type:'scatter',mode:'markers',x:grid.map(row=>row.x),y:grid.map(row=>row.y),showlegend:false,
   customdata:grid.map(row=>[row.point.map(shown).join(' / '),row.fit]),
   marker:{size:Math.max(5,Math.min(width,height??width*.68)/32),color:fitted,colorscale:'Viridis',showscale:true,colorbar},
   hovertemplate:'Blend %{customdata[0]}<br>Fitted %{customdata[1]:.2f}<extra></extra>'},
   ...contourLines(slice.grid,Math.min(...fitted),Math.max(...fitted)),observations,
   {type:'scatter',mode:'lines',x:[0,1,.5,0],y:[0,0,h,0],line:{color:ink,width:1},showlegend:false,hoverinfo:'skip'});
 }
 return {traces,layout};
}

function tables(data){
 const {result,request}=data,options=request.options;
 const labels=options.components.map(item=>item.name);
 const process=result.processNames;
 const out=[
  {caption:'Scheffé coefficients',headers:['Term','Estimate','SE','P','CI lower','CI upper'],
   rows:result.coefficients.map(row=>[row.name,row.estimate,row.se,row.p,row.low,row.high])},
  {caption:'Model adequacy',headers:['Source','DF','SS','F','P'],
   rows:[['Residual error',result.df,result.rss,null,null],['Pure error',result.pureDF,result.pureSS,null,null],
    ['Lack of fit',result.lackDF,result.lackSS,result.lackF,result.lackP]]},
  {caption:'Observed and fitted runs',headers:['Worksheet row',...labels,...process,'Total amount','Block','Observed','Fitted','Residual'],
   rows:result.residuals.map(row=>[row.row,...fromMixtureProportions(row.point,options,options.units,row.amount),
    ...row.process,row.amount,row.block,row.value,row.fit,row.residual])},
 ];
 if(result.scenario){
  const row=result.scenario;
  out.push({caption:'Prediction from this fit',headers:[...labels,...process,'Total amount','Fitted','CI lower','CI upper'],
   rows:[[...row.point,...row.process,row.amount,row.estimate,...row.confidence]]});
 }
 return out;
}

export function mixtureCsv(data){
 const {result,request}=data,labels=request.options.components.map(item=>item.name);
 const rows=tables(data);
 if(result.slice?.kind==='ternary'){
  rows.push({caption:'Feasible ternary grid (proportions)',headers:[...labels,'Fitted'],
   rows:result.slice.grid.flat().filter(row=>row.fit!==null).map(row=>[...row.point,row.fit])});
 }else if(result.slice?.kind==='trace'){
  rows.push({caption:'Response trace (proportions)',headers:['Varying component',...labels,'Change','Fitted'],
   rows:result.slice.traces.flatMap(trace=>trace.points.map(row=>[trace.name,...row.point,row.x,row.fit]))});
 }
 return rows.flatMap(table=>[[table.caption],table.headers,...table.rows,[]]).map(row=>row.map(barCsvCell).join(',')+'\r\n');
}

export function renderMixture(document,host,data,graph,onReady,onError,onRow){
 const {result,request}=data,options=request.options;
 const spatial=options.view?.kind==='3d'&&Boolean(result.slice?.total)&&supportsWebGL(document);
 const display=tables(data).map(table=>({...table,rows:(table.caption==='Observed and fitted runs'?table.rows.slice(0,100):table.rows)
  .map(row=>row.map((value,i)=>typeof value==='number'&&!['Worksheet row','Block','DF'].includes(table.headers[i])?
   table.headers[i]==='P'?pShown(value):shown(value):value??'—'))}));
 if(result.slice?.kind==='ternary'){
  let minimum=null,maximum=null;
  for(const row of result.slice.grid.flat())if(row.fit!==null){
   if(!minimum||row.fit<minimum.fit)minimum=row;
   if(!maximum||row.fit>maximum.fit)maximum=row;
  }
  if(minimum)display.push({caption:'Feasible slice grid extrema (proportions)',headers:['Grid result',...options.components.map(item=>item.name),'Fitted'],
   rows:[[ 'Minimum',...minimum.point.map(shown),shown(minimum.fit)],['Maximum',...maximum.point.map(shown),shown(maximum.fit)]]});
 }
 const method=[
  ['Scheffé model',options.model],['Model basis',options.basis],['Worksheet version',request.source.version],
  ['Confidence level',doeDisplayText(options.confidence)+'%'],['R²',shown(result.rSquared===null?null:100*result.rSquared)+' %'],
  ['Reference (proportions)',result.reference.map(shown).join(' / ')],
  ...(options.view?[['Held settings',[['Total amount',options.view.amount],...result.processNames.map((name,i)=>[name,options.view.process[i]])]
   .map(([name,value])=>name+' = '+(typeof value==='number'?shown(value):value)).join(' · ')]]:[]),
  ...(options.view?.kind==='3d'&&!spatial?[['View','Ternary contour fallback for this browser or slice.']]:[]),
 ];
 const report={...data,observations:{excluded:result.excluded},result:{...result,
  conclusion:{significant:false,text:result.used+' blends analyzed · '+result.response},
  checks:result.warning?[{ok:false,name:'Inference',message:result.warning}]:[]}};
 return renderTTest(document,host,report,graph,{
  name:MIXTURE_NAME,spatial,figure:(width,height)=>mixtureFigure(data,graph,width,height,spatial),
  tables:{tables:display,method},columnOf:()=>request.source.columnId,
  limited:result.used>100?'Showing the first 100 fitted runs. CSV includes all runs and the current view.':null,
  advice:'Mixture coefficients use a no-intercept Scheffé basis. Fixed block effects are averaged for predictions.',
 },{onReady,onError,onRow});
}
