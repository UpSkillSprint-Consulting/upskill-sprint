import {adaptiveFormat,axisTickStyle,axisUnit,plotlyLegendOptions,showChartLegend,orderPlotlyLegend} from './adaptive-chart-format.mjs';
import {barCsvCell} from './bar-chart-render.mjs';
import {chartHeight,observeChartSize} from './chart-sizing.mjs';
import {addMarginalHistograms} from './marginal-histograms.mjs';
import {createPlotlyThemeTemplate} from './plotly-theme-adapter.mjs';
import {GPM_NAME,gpmDiagonalTypes} from './generalized-scatter-matrix.mjs';

const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const orientation=axis=>axis==='x'?'top':'right';
const layoutKey=ref=>ref[0]+'axis'+ref.slice(1);
const inset=(domain,fraction,limit)=>[domain[0]+(domain[1]-domain[0])*fraction,domain[0]+(domain[1]-domain[0])*limit];
const sum=counts=>counts.reduce((a,b)=>a+b,0);
const transpose=table=>table[0]?.map((_,i)=>table.map(row=>row[i]))??[];
const compact=value=>value===null?'—':Number(value.toPrecision(4)).toString();
const stars=p=>p===null?'':p<.001?'***':p<.01?'**':p<.05?'*':'';
const headings=['X variable','Y variable','Group','Usable pairs','Pearson r','Two-sided p','Adjusted q'];
// Downloaded files keep their column names, so scripts that read them still work.
const csvHeadings=headings.map(name=>name==='Usable pairs'?'Eligible pairs':name);

export function gpmCsv(data){
 const {result}=data,rows=[csvHeadings];
 for(const pair of result.pairs){
  const x=result.variables[pair.i].label,y=result.variables[pair.j].label;
  if(pair.correlation)for(const stat of pair.correlation)rows.push([x,y,stat.label,stat.n,stat.r,stat.p,stat.q]);
  else rows.push([x,y,'All observations',pair.n,null,null,null]);
 }
 return rows.map(row=>row.map(barCsvCell).join(',')+'\r\n');
}

export function showGpmSummary(document,target,data){
 const table=document.createElement('table'),caption=table.createCaption();
 caption.textContent=data.result.eligibleRows+' usable worksheet rows. Counts apply to each pair.';
 const header=table.createTHead().insertRow();
 for(const text of headings){
  const th=document.createElement('th');th.scope='col';th.textContent=text;header.append(th);
 }
 const body=table.createTBody(),{variables,pairs}=data.result;
 for(const pair of pairs){
  for(const stat of pair.correlation??[{label:'All observations',n:pair.n,r:null,p:null,q:null}]){
   const row=body.insertRow(),values=[variables[pair.i].label,variables[pair.j].label,stat.label,stat.n,compact(stat.r),compact(stat.p),compact(stat.q)];
   for(const value of values)row.insertCell().textContent=String(value);
  }
 }
 target.append(table);
}

export function gpmFigure(data,graph,width,height){
 const {result:{variables,groups,diagonal,rails,pairs,hoverLabels,hoverRows},request:{options:o}}=data,adaptive=adaptiveFormat(graph);
 const template=createPlotlyThemeTemplate(graph.presetId,graph.overrides),ink=template.layout.font.color,colors=template.layout.colorway;
 const palette=groups.map((group,i)=>o.colors.find(entry=>entry.key===group)?.color??colors[i%colors.length]);
 const cellOptions=new Map(o.cells.map(cell=>[JSON.stringify([cell.row,cell.column]),cell]));
 const override=(row,col)=>cellOptions.get(JSON.stringify([variables[row].id,variables[col].id]));
 const legendNames=new Set(),axisRoots=new Map(),traces=[],annotations=[],shapes=[];
 const margin={l:76,r:30,t:graph.title?79:51,b:showChartLegend(graph,groups.length)?105:66};
 const layout={template,width,height,margin,annotations,shapes,dragmode:'zoom',hovermode:'closest',uirevision:'gpm',
  ...(graph.title?{title:{text:escape(graph.title),x:.025}}:{})};
 let cursor=0;
 const gridSize=variables.length,top=['top2','top1'].filter(key=>o.rails[key].type!=='none'),
  right=['right1','right2'].filter(key=>o.rails[key].type!=='none');
 const topHeight=top.length*.12,rightWidth=right.length*.12;
 const gap=Math.min(.025,Math.max(.008,10/width)),ygap=Math.min(.028,Math.max(.008,10/height));
 const cell=(1-rightWidth-(gridSize-1)*gap)/gridSize,rowHeight=(1-topHeight-(gridSize-1)*ygap)/gridSize;
 const xDomain=index=>[index*(cell+gap),index*(cell+gap)+cell];
 const yDomain=index=>[1-topHeight-index*(rowHeight+ygap)-rowHeight,1-topHeight-index*(rowHeight+ygap)];
 const refs=()=>{const n=++cursor;return ['x'+(n>1?n:''),'y'+(n>1?n:'')];};
 const hiddenAxis=(domain,anchor)=>({domain,anchor,visible:false,showgrid:false,zeroline:false});
 const variableAxis=(ref,domain,anchor,index,ticks)=>{
  const variable=variables[index],settings=o.axes.find(entry=>entry.id===variable.id);
  const root=axisRoots.get(index);
  const linked=o.linkedAxes&&root;
  if(!root)axisRoots.set(index,ref);
  const side=ref[0];
  let range=settings&&settings.min!==null?[settings.min,settings.max]:null;
  if(!range&&!o.includeFitBands&&variable.bounds){
   const [min,max]=variable.bounds;
   const padding=max===min?(Math.abs(min)||1)*.05:Math.abs(max/2-min/2)*.1;
   range=[Number.isFinite(min-padding)?min-padding:min,Number.isFinite(max+padding)?max+padding:max];
  }
  const axis={type:'linear',domain,anchor,automargin:false,showticklabels:o.ticks&&ticks&&adaptive.labels!=='hide',showgrid:graph.grid,
   showline:true,linecolor:template.layout.xaxis.linecolor,zeroline:false,ticks:ticks?'outside':'',
   ...(variable.categorical?{range:[-.5,Math.max(.5,variable.levels.length-.5)],tickmode:'array',
    tickvals:variable.levels.map((_,i)=>i),ticktext:variable.levels.map(name=>escape(name.length>15?name.slice(0,14)+'…':name))}:
    {...axisTickStyle({},side==='x'?width*(domain[1]-domain[0]):height*(domain[1]-domain[0]),adaptive,side==='y'),...(range?{range}:{})}),
   ...(linked?{matches:root}:{})};
  if(variable.categorical&&side==='x')axis.tickangle=-40;
  layout[layoutKey(ref)]=axis;
  return settings?.reference;
 };
 const note=(x,y,text,extra={})=>annotations.push({xref:'paper',yref:'paper',x,y,text,showarrow:false,...extra});
 const center=(domain)=>(domain[0]+domain[1])/2;
 const makeAxes=(xd,yd,xIndex,yIndex,tickX,tickY)=>{
  const [x,y]=refs();
  const a=xIndex===null?(layout[layoutKey(x)]=hiddenAxis(xd,y),null):variableAxis(x,xd,y,xIndex,tickX);
  const b=yIndex===null?(layout[layoutKey(y)]=hiddenAxis(yd,x),null):variableAxis(y,yd,x,yIndex,tickY);
  for(const [index,ref,other,value] of [[xIndex,x,y,a],[yIndex,y,x,b]])if(index!==null&&Number.isFinite(value)&&!variables[index].categorical){
   const horizontal=ref[0]==='y';
   shapes.push({type:'line',xref:horizontal?other+' domain':ref,yref:horizontal?ref:other+' domain',
    x0:horizontal?0:value,x1:horizontal?1:value,y0:horizontal?value:0,y1:horizontal?value:1,line:{dash:'dot',color:ink,width:1}});
  }
  return [x,y];
 };

 function drawMarginal(plot,type,dimension,xd,yd,index,ticks,settings={},localColors=palette){
  if(!plot)return;
  if(o.histogramScale==='percent'&&settings.scale===undefined){
   const normalize=part=>{
    const total=sum((part.bins??[]).map(bin=>bin.count)),factor=total?100/total:1;
    return {...part,...(part.bins?{bins:part.bins.map(bin=>({...bin,height:(bin.height??bin.count)*factor}))}:{}),
     ...(part.fit?{fit:{...part.fit,model:null,curve:part.fit.curve.map(([value,height])=>[value,height*factor])}}:{})};
   };
   plot=plot.groups?{...plot,groups:plot.groups.map(group=>({...group,plot:normalize(group.plot)}))}:normalize(plot);
  }
  const boxMean=part=>part.box&&!settings.showMean?{...part,box:{...part.box,mean:null}}:part;
  plot=plot.groups?{...plot,groups:plot.groups.map(group=>({...group,plot:boxMean(group.plot)}))}:boxMean(plot);
  const side=orientation(dimension),local={xaxis:{},yaxis:{},template},normalized={...plot,type};
  const parts=addMarginalHistograms(local,{[side]:normalized},localColors,false,{},null,
   normalized.groups?undefined:localColors[0],{[side]:{color:settings.color||undefined,opacity:settings.opacity??undefined,width:settings.width??undefined}});
  if(!parts.length)return;
  const horizontal=dimension==='x',[x,y]=makeAxes(xd,yd,horizontal?index:null,horizontal?null:index,horizontal&&ticks,!horizontal&&ticks);
  const peripheralRef=horizontal?y:x,peripheralAxis=horizontal?'yaxis2':'xaxis2';
  const {range,rangemode}=local[peripheralAxis]??{};
  Object.assign(layout[layoutKey(peripheralRef)],{...(range?{range}:{}),...(rangemode?{rangemode}:{})});
  for(const trace of parts){
   const group=normalized.groups?groups.findIndex(label=>trace.name.startsWith((horizontal?'Top':'Right')+' · '+escape(label)+' ')):-1;
   const showlegend=groups.length>1&&group>=0&&!legendNames.has(group);
   if(showlegend)legendNames.add(group);
   const fill=o.densityFill&&type==='kde'?{fill:horizontal?'tozeroy':'tozerox'}:{};
   traces.push({...trace,...fill,xaxis:x,yaxis:y,name:showlegend?escape(groups[group]):escape(variables[index].label)+' · '+trace.name,
    ...(group>=0?{legendgroup:'group'+group,showlegend}:{})});
  }
 }

 function drawCounts(counts,dimension,xd,yd,index,ticks,{grouped=true,color,opacity}={}){
  const horizontal=dimension==='x',[x,y]=makeAxes(xd,yd,horizontal?index:null,horizontal?null:index,horizontal&&ticks,!horizontal&&ticks);
  const levels=variables[index].levels.map((_,i)=>i);
  const cohorts=grouped?counts:[levels.map((_,level)=>sum(counts.map(row=>row[level])))];
  for(const [g,raw] of cohorts.entries()){
   const total=sum(raw),counts=o.histogramScale==='percent'&&total?raw.map(n=>100*n/total):raw;
   const showlegend=grouped&&groups.length>1&&!legendNames.has(g);
   if(showlegend)legendNames.add(g);
   traces.push({type:'bar',orientation:horizontal?'v':'h',name:grouped?escape(groups[g]??'Count'):'Count',xaxis:x,yaxis:y,
    x:horizontal?levels:counts,y:horizontal?counts:levels,
    marker:{color:color??palette[g]??colors[0]},opacity:opacity??.84,...(grouped?{legendgroup:'group'+g}:{}),showlegend,
    customdata:variables[index].levels.map(escape),hovertemplate:'%{customdata}: '+(horizontal?'%{y}':'%{x}')+'<extra></extra>'});
  }
 }

 function drawNumeric(pair,side,xd,yd,xIndex,yIndex,tx,ty,options){
  const mode=options?.type??o[side],flip=side==='upper';
  if(mode==='none')return;
  if(mode==='correlation'){
   const stats=o.correlationScope==='pooled'?pair.correlation.slice(0,1):o.correlationScope==='group'?pair.correlation.slice(1):
    pair.correlation;
   const rows=(stats.length?stats:pair.correlation.slice(0,1)).slice(0,groups.length>4?4:6);
   const lines=rows.map(({label,r,p,q,n})=>{
    const coefficient=o.showR?(r===null?'r unavailable':'r = '+r.toFixed(o.decimals)):'';
    const significance=o.significance==='stars'?stars(p):o.significance==='p'?' · p='+compact(p):o.significance==='q'?' · q='+compact(q):'';
    return (rows.length>1?escape(label)+' · ':'')+[coefficient,significance.replace(/^ · /,''),o.showN?'n='+n:''].filter(Boolean).join(' · ');
   });
   note(center(xd),center(yd),lines.join('<br>'),{font:{size:Math.max(8,Math.min(13,Math.floor(width/gridSize/11)))},align:'center'});
   return;
  }
  if(pair.distributions?.[side]?.length){
   const horizontal=options.variable==='x',plots=pair.distributions[side];
   for(const [slot,{type,plot}] of plots.entries())drawMarginal(plot,type,horizontal?'x':'y',
    horizontal?xd:inset(xd,slot/plots.length,(slot+1)/plots.length),horizontal?inset(yd,slot/plots.length,(slot+1)/plots.length):yd,
    horizontal?xIndex:yIndex,slot===0&&(horizontal?tx:ty),options);
   return;
  }
  if(!['points','fit','density'].includes(mode))return;
  const [x,y]=makeAxes(xd,yd,xIndex,yIndex,tx,ty);
  if(mode==='density'){
   if(pair.density?.x.length){
    const {x:xs,y:ys,tiles}=pair.density;
    const across=flip?ys:xs,down=flip?xs:ys,counts=flip?transpose(tiles):tiles;
    const peak=Math.max(1,...counts.flat()),halfX=(across[1]-across[0])/2,halfY=(down[1]-down[0])/2;
    const centersX=[],centersY=[],totals=[];
    for(const [i,row] of counts.entries())for(const [j,count] of row.entries()){
     if(!count)continue;
     const a=across[j],b=down[i];
     centersX.push(a);centersY.push(b);totals.push(count);
     shapes.push({type:'rect',xref:x,yref:y,x0:a-halfX,x1:a+halfX,y0:b-halfY,y1:b+halfY,
      line:{width:0},fillcolor:options?.color||colors[0],opacity:.12+.83*count/peak,layer:'below'});
    }
    traces.push({type:'scatter',mode:'markers',xaxis:x,yaxis:y,x:centersX,y:centersY,customdata:totals,
     marker:{color:'rgba(0,0,0,0)',size:15},hovertemplate:'%{customdata} pairs<extra></extra>',showlegend:false,name:'Pair density'});
   }
   return;
  }
  for(const [g,sample] of pair.samples.entries()){
   if(!sample.length)continue;
   const name=escape(groups[g]),showlegend=groups.length>1&&!legendNames.has(g);
   if(showlegend)legendNames.add(g);
   traces.push({type:'scatter',mode:'markers',xaxis:x,yaxis:y,name,legendgroup:'group'+g,showlegend,
    x:sample.map(point=>point[flip?1:0]),y:sample.map(point=>point[flip?0:1]),
    customdata:sample.map(([, ,row])=>[row,escape(variables[xIndex].label),escape(variables[yIndex].label),
     hoverLabels.map((label,i)=>escape(label)+': '+escape(hoverRows.get(row)?.[i]??'')).join('<br>')]),
    marker:{color:options?.color||palette[g],size:adaptive.pointSize??o.pointSize,opacity:options?.opacity??adaptive.pointOpacity??o.opacity,symbol:o.marker},
    selected:{marker:{opacity:1}},unselected:{marker:{opacity:.18}},
    hovertemplate:'%{customdata[1]}: %{x}<br>%{customdata[2]}: %{y}<br>Worksheet row %{customdata[0]}<br>%{customdata[3]}<extra>%{fullData.name}</extra>'});
  }
  const descriptions=[];
  for(const fit of pair.fits?.[side]??[]){
   if(!fit.ok)continue;
   const color=options?.color||o.fitColor||(palette[groups.indexOf(fit.label)]??ink);
   const equation='y = '+compact(fit.slope)+'x '+(fit.intercept<0?'−':'+')+' '+compact(Math.abs(fit.intercept));
   const description=[o.showEquation?equation:'',o.showR2?'R² = '+compact(fit.rSquared):''].filter(Boolean).join(' · ');
   if(description)descriptions.push(escape(fit.label)+' · '+description);
   if(fit.intervals)for(const [kind,band] of Object.entries(fit.intervals)){
    if(kind==='x')continue;
    const index=kind==='confidence'?0:1;
    traces.push({type:'scatter',mode:'lines',xaxis:x,yaxis:y,name:kind+' interval',showlegend:false,hoverinfo:'skip',
     x:[...fit.intervals.x,...fit.intervals.x.slice().reverse()],y:[...band.lower,...band.upper.slice().reverse()],
     line:{width:0},fill:'toself',fillcolor:color,opacity:index?.10:.20});
   }
   traces.push({type:'scatter',mode:'lines',xaxis:x,yaxis:y,x:fit.x,y:fit.y,name:escape(fit.label)+' linear fit',
    showlegend:false,line:{color,width:options?.width??graph.overrides?.lineWidth??2},hovertemplate:'Linear fit<extra></extra>'});
  }
  if(descriptions.length)note(xd[0]+.006,yd[1]-.008,descriptions.join('<br>'),{xanchor:'left',yanchor:'top',align:'left',font:{size:9}});
 }

 function drawCategorical(pair,xd,yd,i,j,tx,ty,options){
  const type=options?.type??o.categoricalPair;
  if(!['bars','heatmap','mosaic'].includes(type)||!pair.n)return;
  const flip=i===pair.j,table=flip?transpose(pair.table):pair.table;
  if(type==='bars'){
   drawCounts([variables[i].levels.map((_,col)=>sum(table.map(row=>row[col])))],'x',xd,yd,i,tx,{grouped:false,color:options?.color});
   return;
  }
  if(type==='heatmap'){
   const [x,y]=makeAxes(xd,yd,i,j,tx,ty);
   const labelsX=variables[i].levels,labelsY=variables[j].levels;
   const peak=Math.max(1,...table.flat()),pointsX=[],pointsY=[],descriptions=[];
   for(const [row,counts] of table.entries())for(const [column,count] of counts.entries()){
    const text=escape(labelsX[column])+' · '+escape(labelsY[row])+'<br>Count: '+count;
    pointsX.push(column);pointsY.push(row);descriptions.push(text);
    shapes.push({type:'rect',xref:x,yref:y,x0:column-.5,x1:column+.5,y0:row-.5,y1:row+.5,
     line:{color:template.layout.plot_bgcolor,width:1},fillcolor:options?.color||colors[0],opacity:.07+.88*count/peak,layer:'below'});
   }
   traces.push({type:'scatter',mode:'markers',xaxis:x,yaxis:y,x:pointsX,y:pointsY,customdata:descriptions,
    marker:{color:'rgba(0,0,0,0)',size:15},hovertemplate:'%{customdata}<extra></extra>',showlegend:false,name:'Contingency heatmap'});
   return;
  }
  let left=0;
  for(const [column,xLabel] of variables[i].levels.entries()){
   const columnTotal=sum(table.map(row=>row[column]));
   if(!columnTotal)continue;
   const fraction=columnTotal/pair.n;
   let bottom=0;
   for(const [row,yLabel] of variables[j].levels.entries()){
    const count=table[row][column];
    if(!count)continue;
    const height=count/columnTotal,[x0,x1]=inset(xd,left,left+fraction),[y0,y1]=inset(yd,bottom,bottom+height);
    shapes.push({type:'rect',xref:'paper',yref:'paper',x0,x1,y0,y1,line:{color:template.layout.plot_bgcolor,width:1},
     fillcolor:colors[row%colors.length],opacity:.75});
    if(fraction>.22&&height>.16)note((x0+x1)/2,(y0+y1)/2,escape(xLabel)+' · '+escape(yLabel)+'<br>'+count,{font:{size:9}});
    bottom+=height;
   }
   left+=fraction;
  }
 }

 const lookup=new Map(pairs.map(pair=>[pair.i+':'+pair.j,pair]));
 for(let row=0;row<gridSize;row++)for(let col=0;col<gridSize;col++){
  const side=row<col?'upper':'lower',options=override(row,col);
  if(row!==col&&o.layout!=='full'&&o.layout!==side)continue;
  const xd=xDomain(col),yd=yDomain(row),tx=row===gridSize-1,ty=col===0;
  if(row===col){
   if((options?.type??o.diagonal)==='label'){note(center(xd),center(yd),escape(variables[col].label));continue;}
   if((options?.type??o.diagonal)!=='none'){
    if(variables[col].categorical)drawCounts(diagonal[col].counts,'x',xd,yd,col,tx,options??{});
    else for(const [slot,{type,plot}] of diagonal[col].plots.entries()){
     const slots=diagonal[col].plots.length;
     drawMarginal(plot,type,'x',xd,inset(yd,slot/slots,(slot+1)/slots),col,tx&&slot===0,options??{});
    }
   }
   continue;
  }
  const pair=lookup.get(Math.min(row,col)+':'+Math.max(row,col));
  if(pair.kind==='numeric')drawNumeric(pair,side,xd,yd,col,row,tx,ty,options);
  else if(pair.kind==='categorical')drawCategorical(pair,xd,yd,col,row,tx,ty,options);
  else{
   const types=pair.plots[side];
   const plots=types[0]?.plots??[];
   const numericX=pair.categories===row,index=numericX?col:row,lanes=variables[pair.categories].levels;
   if(!plots.length)continue;
   for(const [k,plot] of plots.entries()){
    const lane=(k+.5)/plots.length;
    const x=numericX?xd:inset(xd,k/plots.length,(k+.94)/plots.length);
    const y=numericX?inset(yd,k/plots.length,(k+.94)/plots.length):yd;
    for(const [slot,{type,plots:byLevel}] of types.entries()){
     const count=types.length;
     drawMarginal(byLevel[k],type,numericX?'x':'y',
      numericX?x:inset(x,slot/count,(slot+1)/count),numericX?inset(y,slot/count,(slot+1)/count):y,index,
      slot===0&&(numericX?tx&&k===0:ty&&k===0),options??{});
    }
    const cellPixels=(numericX?height*(yd[1]-yd[0]):width*(xd[1]-xd[0]))/plots.length;
    if(cellPixels>15)note(numericX?xd[0]+.007:xd[0]+(xd[1]-xd[0])*lane,
     numericX?yd[0]+(yd[1]-yd[0])*lane:yd[1]-.012,escape(lanes[k].slice(0,16)),
     {xanchor:numericX?'left':'center',font:{size:9},bgcolor:template.layout.paper_bgcolor});
   }
  }
 }
 for(const [index,variable] of variables.entries()){
  const label=escape(variable.label);
  note(center(xDomain(index)),1,label,{yanchor:'bottom'});
  note(1,center(yDomain(index)),label,{xanchor:'left',textangle:90});
  for(const [slot,key] of top.entries()){
   const yd=[1-topHeight+slot*.12+.014,1-topHeight+(slot+1)*.12-.014],settings=o.rails[key];
   if(variable.categorical)drawCounts(diagonal[index].counts,'x',xDomain(index),yd,index,false,settings);
   else drawMarginal(rails[index][key],settings.type,'x',xDomain(index),yd,index,false,settings);
  }
  for(const [slot,key] of right.entries()){
   const xd=[1-rightWidth+slot*.12+.014,1-rightWidth+(slot+1)*.12-.014],settings=o.rails[key];
   if(variable.categorical)drawCounts(diagonal[index].counts,'y',xd,yDomain(index),index,false,settings);
   else drawMarginal(rails[index][key],settings.type,'y',xd,yDomain(index),index,false,settings);
  }
 }
 if(graph.horizontalLabel)note(.5,0,axisUnit(escape(graph.horizontalLabel),adaptive,false,escape),{yshift:-52});
 if(graph.verticalLabel)note(0,.5,axisUnit(escape(graph.verticalLabel),adaptive,true,escape),{xshift:-56,textangle:-90});
 if(!traces.length){const [x,y]=makeAxes([0,1],[0,1],null,null,false,false);traces.push({type:'scatter',x:[null],y:[null],xaxis:x,yaxis:y,showlegend:false});}
 layout.barmode='group';
 layout.showlegend=showChartLegend(graph,groups.length);
 layout.legend={x:0,y:-.12,orientation:'h',...plotlyLegendOptions(graph,width,traces.filter(trace=>trace.showlegend))};
 orderPlotlyLegend(traces,graph);
 return {traces,layout};
}

export function renderGpm(document,host,data,graph,loadRenderer,{onReady,onError,onRow}){
 const node=(tag,text)=>{const element=document.createElement(tag);if(text)element.textContent=text;return element;};
 const frame=node('section'),plot=node('div'),status=node('p'),rowButton=node('button','Go to worksheet row');
 frame.className='pp-gpm';plot.dataset.ppChartFrame='';plot.setAttribute('aria-label',GPM_NAME);
 status.setAttribute('role','status');status.textContent='Select points in a scatter panel to link the same worksheet rows across the matrix.';
 rowButton.type='button';rowButton.hidden=true;
 frame.append(plot,status,rowButton);host.append(frame);
 const config={displayModeBar:true,displaylogo:false,responsive:false,scrollZoom:false,modeBarButtons:[
  ['zoom2d','pan2d','select2d','lasso2d'],['zoomIn2d','zoomOut2d','autoScale2d','resetScale2d']]};
 let renderer,observer,disposed=false,registered=false,rendering=false,queued=false,syncing=false,lastSize='',selected=new Set(),row,column;
 rowButton.addEventListener('click',()=>onRow?.({...data.request.source,columnId:column},row));
 function announce(){
  if(!selected.size){status.textContent='Select points in a scatter panel to link worksheet rows across the matrix.';rowButton.hidden=true;return;}
  row=selected.values().next().value;
  status.textContent=selected.size===1?'Selected worksheet row '+row+'.':selected.size+' distinct worksheet rows selected.';
  rowButton.hidden=!onRow||selected.size!==1;
 }
 async function link(){
  if(syncing||!data.request.options.linkedSelection||disposed)return;
  const updates=[],indices=[];
  plot.data.forEach((trace,index)=>{
   if(!trace.customdata?.some(item=>Array.isArray(item)&&Number.isInteger(item[0])))return;
   indices.push(index);updates.push(selected.size?trace.customdata.flatMap((d,i)=>selected.has(d[0])?[i]:[]):null);
  });
  if(!indices.length)return;
  syncing=true;
  try{await renderer.restyle(plot,{selectedpoints:updates},indices);}
  finally{syncing=false;}
 }
 function select(event,click=false){
  if(syncing||disposed)return;
  const points=(event?.points??[]).filter(point=>Array.isArray(point.customdata)&&Number.isInteger(point.customdata[0]));
  if(click&&!points.length)return;
  selected=new Set(points.map(point=>point.customdata[0]));
  const first=points[0];
  column=first?data.result.variables.find(variable=>escape(variable.label)===first.customdata[1])?.id??data.request.source.columnId:null;
  announce();void link().catch(onError);
 }
 async function draw(){
  if(!renderer||disposed)return;
  if(rendering){queued=true;return;}
  const count=data.result.variables.length,manual=chartHeight(frame),available=frame.clientWidth||900;
  const width=Math.min(2400,manual?Math.max(240,available):Math.max(Math.min(available,1400),count*(data.request.options.cellSize+5)+95));
  const height=manual??Math.min(2300,Math.max(365,count*data.request.options.cellSize+125));
  const size=width+':'+height;
  if(lastSize===size)return;
  lastSize=size;rendering=true;
  try{
   const {traces,layout}=gpmFigure(data,graph,width,height);
   await renderer.react(plot,traces,layout,config);
   if(disposed){renderer.purge(plot);return;}
   if(!registered){
    registered=true;
    plot.on('plotly_click',event=>select(event,true));
    plot.on('plotly_selected',event=>select(event));
    plot.on('plotly_deselect',()=>select(null));
   }
   await link();
   onReady?.();
  }catch(error){if(!disposed){lastSize='';onError?.(error);}}
  finally{rendering=false;if(queued){queued=false;void draw();}}
 }
 loadRenderer().then(library=>{
  if(disposed)return;
  renderer=library;
  observer=observeChartSize(frame,()=>void draw());
  void draw();
 }).catch(error=>{if(!disposed)onError?.(error);});
 return {
  dispose(){disposed=true;observer?.();if(registered)renderer?.purge(plot);frame.remove();},
  async image(format){
   if(disposed||rendering||!registered)throw new Error('Wait for GPM to finish rendering.');
   return renderer.toImage(plot,{format});
  },
 };
}
