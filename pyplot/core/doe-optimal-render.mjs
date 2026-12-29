import {createPlotlyThemeTemplate} from './plotly-theme-adapter.mjs';
import {escape,renderTTest} from './t-test-report.mjs';
import {DOE_TICK_FORMAT,doeReportNumber as format} from './doe-display.mjs';
import {plotlyBounds} from './chart-axis-bounds.mjs';
import {barCsvCell} from './bar-chart-render.mjs';
import {OPTIMAL_NAME,OPTIMAL_CRITERIA,OPTIMAL_TASKS,OPTIMAL_MODELS} from './doe-optimal.mjs';

const names=choices=>new Map(choices);
const objectiveLabel=criterion=>criterion==='d-optimal'?'Log determinant of XᵀX':'Minimum squared distance';

export function optimalFigure({request,result},graph,width,height){
 const {options}=request,template=createPlotlyThemeTemplate(graph.presetId,graph.overrides);
 const layout={template,width,height:height??Math.max(340,Math.round(width*.53)),showlegend:graph.legend,
  paper_bgcolor:template.layout.paper_bgcolor,plot_bgcolor:template.layout.plot_bgcolor,margin:{l:76,r:32,t:54,b:60}};
 const axis=(name,format,ordered)=>{
  const categorical=Boolean(ordered);
  return {title:{text:escape(name)},showgrid:graph.grid,...(categorical?
   {type:'category',categoryorder:'array',categoryarray:ordered.map(value=>escape(value))}:{tickformat:DOE_TICK_FORMAT,...plotlyBounds(format)})};
 };
 const bounds=graph.formatting?.axisBounds;
 if(options.display==='leverage'){
  layout.title={text:escape(graph.title||'Selected run leverage')};
  layout.xaxis=axis(graph.horizontalLabel||'Run order',bounds?.x);
  layout.yaxis=axis(graph.verticalLabel||'Leverage',bounds?.y);
  if(result.after.maxLeverage===null)layout.annotations=[{text:'Leverage is unavailable for this rank-deficient model.',
   x:.5,y:.5,xref:'paper',yref:'paper',showarrow:false}];
  else{
   const average=result.after.parameters/result.after.runs;
   layout.shapes=[{type:'line',xref:'paper',x0:0,x1:1,y0:average,y1:average,line:{dash:'dot'}}];
  }
  return {layout,traces:[{type:'scatter',mode:'markers',name:'Leverage',x:result.schedule.map(row=>row.order),
   y:result.schedule.map(row=>row.leverage),customdata:result.schedule.map(row=>row.row?[row.row]:null),
   text:result.schedule.map(row=>row.id),hovertemplate:'Run %{text}<br>Leverage %{y:.2f}<extra></extra>'}]};
 }
 const {horizontal:x,vertical:y}=options;
 const xField=result.columns[x],yField=y===null?null:result.columns[y];
 layout.title={text:escape(graph.title||'Candidate coverage')};
 layout.xaxis=axis(graph.horizontalLabel||xField.name,bounds?.x,xField.levels);
 layout.yaxis=axis(graph.verticalLabel||(yField?.name??'Candidate position'),bounds?.y,yField?.levels);
 const position=new Map(result.candidates.map((row,i)=>[row.id,i+1]));
 const traces=[];
 const trace=(rows,name,symbol,size)=>{
  if(!rows.length)return;
  const values=(id,field)=>rows.map(row=>field.levels?escape(row.point[id]):row.point[id]);
  traces.push({type:'scatter',mode:'markers',name,x:values(x,xField),y:yField?values(y,yField):rows.map(row=>position.get(row.id)),
   marker:{symbol,size,opacity:name==='Unselected candidate'?.45:.9},customdata:rows.map(row=>row.row?[row.row]:null),
   text:rows.map(row=>escape(row.id+(row.row?' · worksheet row '+row.row:' · generated'))),
   hovertemplate:'%{text}<br>'+(xField.levels?'%{x}':'%{x:.2~f}')+'<br>'+(yField?.levels?'%{y}':'%{y:.2~f}')+'<extra>%{fullData.name}</extra>'});
 };
 trace(result.candidates.filter(row=>!row.selected),'Unselected candidate','circle-open',7);
 trace(result.schedule.filter(row=>['Audited','Added','Retained'].includes(row.disposition)),'Selected run','circle',10);
 trace(result.schedule.filter(row=>row.disposition==='Protected'),'Protected run','diamond',11);
 return {layout,traces};
}

function tables(data){
 const {request,result}=data,fields=result.columns.map(column=>column.name);
 const metrics=[
  ['Runs','runs'],['Distinct settings','distinct'],['Repeated settings','replicates'],['Model columns','parameters'],['Rank','rank'],
  ['Log determinant of XᵀX','logDet'],['D criterion per run','dRootPerRun'],['Condition number of X','condition'],['Maximum leverage','maxLeverage'],
  ['Minimum distinct-point distance','min'],['Maximum distinct-point distance','max'],['Mean nearest-neighbour distance','meanNearest'],
 ];
 const audit=metrics.map(([label,key])=>[label,result.before?.[key]??null,result.after[key],result.poolAudit[key]]);
 if(result.after.dRootPerRun!==null&&result.before?.dRootPerRun>0)audit.push(['D efficiency relative to initial (%)',100,100*result.after.dRootPerRun/result.before.dRootPerRun,null]);
 if(result.after.aliases.length||result.before?.aliases.length||result.poolAudit.aliases.length)
  audit.push(['Dependent model columns',...[result.before,result.after,result.poolAudit].map(entry=>entry?.aliases.join(', ')||null)]);
 const out=[{caption:'Design audit',headers:['Measure','Initial','Final','Candidate pool'],rows:audit},
  {caption:'Factor coding',headers:['Factor','Minimum','Maximum','Categorical levels'],rows:result.columns.map(row=>[row.name,row.min??null,row.max??null,row.levels?.join(' / ')??null])},
  {caption:'Selected run schedule',headers:['Order','Candidate','Source row','Run status','Decision',...fields,'Leverage'],
   rows:result.schedule.map(row=>[row.order,row.id,row.row,row.status,row.disposition,...row.point,row.leverage])}];
 if(result.search){
  const label=objectiveLabel(request.options.criterion);
  out.push({caption:'Search evidence',headers:['Criterion','Starting value','Final value','Starts','Evaluations','Stopping reason'],
   rows:[[label,result.search.initialScore?.[0]??null,result.search.score[0],result.search.starts,result.search.evaluations,result.search.reason]]});
 }
 return out;
}

export function optimalCsv(data){
 const {result,request}=data,sections=tables(data);
 sections.push({caption:'Candidate decisions',headers:['Candidate','Source row','Source row ID','Run status','Initial','Selected',...result.columns.map(column=>column.name)],
  rows:result.candidates.map(row=>[row.id,row.row,row.rowId,row.status,row.initial,row.selected,...row.point])},
 {caption:'Design request',headers:['Source worksheet ID','Version','Seed','Criterion','Task','Model terms'],
  rows:[[request.source.datasetId,request.source.version,request.options.seed,request.options.criterion,request.options.task,result.terms.join(' / ')]]});
 return sections.flatMap(table=>[[table.caption],table.headers,...table.rows,[]]).map(row=>row.map(barCsvCell).join(',')+'\r\n');
}

/** Copy selected source rows from the saved revision; newly generated rows contain only factor settings. */
export async function optimalWorksheet({request,result},api){
 if(request.options.task==='evaluate')throw new Error('Choose select, exchange or augment to create a run worksheet.');
 const {datasetId,version}=request.source,metadata=await api.metadata({datasetId,version});
 const {columns,validationPolicy}=metadata,names=new Set(columns.map(column=>column.name.toLowerCase()));
 function uniqueName(name){
  let candidate=name,index=2;
  while(names.has(candidate.toLowerCase())){
   candidate=name+' ('+index+')';
   index++;
  }
  names.add(candidate.toLowerCase());return candidate;
 }
 const extra=[['DOE selection order','integer'],['DOE candidate ID','text'],['DOE source row ID','text'],
  ['DOE run status','text'],['DOE selection decision','text']].map(([name,type])=>({name:uniqueName(name),type}));
 const factorIndices=request.options.factors.map(factor=>columns.findIndex(column=>column.id===factor.id));
 const original=new Map();
 for(const row of result.schedule){
  if(!row.row)continue;
  const page=await api.range({datasetId,version,offset:row.row-1,limit:1});
  if(page.rowIds[0]!==row.rowId||page.columns.length!==columns.length)throw new Error('A selected run no longer matches its pinned worksheet row.');
  original.set(row.id,page.columns.map(column=>column.values[0]));
 }
 return {name:(metadata.name.slice(0,90)+(request.options.task==='augment'?' · Augmented design':' · Selected design')),
  columns:[...extra,...columns.map(({id,...column})=>column)],
  rows:result.schedule.map(run=>{
   const cells=original.get(run.id)??Array(columns.length).fill(null);
   if(!original.has(run.id))factorIndices.forEach((index,i)=>{cells[index]=run.point[i];});
   const status=run.status==='completed'?'completed':run.disposition==='Protected'?'mandatory':'selected';
   return [run.order,run.id,run.rowId,status,run.disposition,...cells];
  }),source:{kind:'derived',parentDatasetId:datasetId,parentVersion:version},...(validationPolicy?{validationPolicy}:{})};
}

export function renderOptimal(document,host,data,graph,onReady,onError,onRow,store){
 const {result,request}=data,options=request.options,checks=[];
 if(result.after.rank!==null&&result.after.rank<result.after.parameters)
  checks.push({ok:false,name:'Model rank',message:'Only '+result.after.rank+' of '+result.after.parameters+' model columns are independent.'});
 if(result.after.replicates)checks.push({ok:true,name:'Replicates',message:result.after.replicates+' runs repeat an existing setting. Coverage distances use distinct settings.'});
 const excludedTotal=Object.values(result.excluded).reduce((sum,value)=>sum+value,0);
 if(excludedTotal)checks.push({ok:true,name:'Candidate exclusions',message:[
  [result.excluded.explicit,'marked excluded'],[result.excluded.unavailable,'invalid or infeasible worksheet rows'],
  [result.excluded.filtered,'filtered worksheet rows'],[result.excluded.grid,'grid settings unavailable or already present'],
 ].filter(([count])=>count).map(([count,reason])=>count+' '+reason).join(' · ')});
 const summary=result.search?(result.search.proven?'Optimal within the eligible candidate pool':'Best design found'):'Audit of existing runs';
 const source=options.pool==='grid'?'Generated grid and protected worksheet rows':'Worksheet candidate rows';
 const method=[['Task',names(OPTIMAL_TASKS).get(options.task)],['Criterion',names(OPTIMAL_CRITERIA).get(options.criterion)],
  ['Candidate pool',source],['Source worksheet version',request.source.version],['Model',names(OPTIMAL_MODELS).get(options.model)],
  ['Seed',options.seed],...(result.search?[['Stopping reason',result.search.reason]]:[])];
 const display=tables(data).map(table=>({...table,rows:table.rows.map(row=>row.map((value,i)=>{
  if(typeof value!=='number')return value??'—';
  if(['Order','Source row','Starts','Evaluations'].includes(table.headers[i])||
     table.caption==='Design audit'&&['Runs','Distinct settings','Repeated settings','Model columns','Rank'].includes(row[0]))return String(value);
  return format(value);
 }))}));
 const report={...data,observations:{excluded:{}},result:{...result,
  conclusion:{significant:false,text:summary+' · '+result.schedule.length+' runs'},checks}};
 const chart=renderTTest(document,host,report,graph,{name:OPTIMAL_NAME,figure:(w,h)=>optimalFigure(data,graph,w,h),
  tables:{method,tables:display},advice:'D-optimality uses the selected coded model. Distance uses scaled Euclidean geometry and distinct settings.',
  columnOf:()=>request.source.columnId},{onReady,onError,onRow});
 if(!store||options.task==='evaluate')return chart;
 const row=document.createElement('div'),button=document.createElement('button'),status=document.createElement('span');
 button.type='button';button.textContent='Create run worksheet';status.setAttribute('role','status');row.append(button,status);
 host.lastElementChild?.querySelector('.pp-ttest-details')?.before(row);
 button.addEventListener('click',async ()=>{
  button.disabled=true;status.textContent='Creating run worksheet…';
  try{await store();status.textContent='Run worksheet created.';}
  catch(error){status.textContent=error.message;}
  finally{button.disabled=false;}
 });
 return chart;
}
