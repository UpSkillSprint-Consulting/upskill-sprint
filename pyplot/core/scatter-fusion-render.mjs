import {getPalette} from './theme-catalog.mjs';
import {formatScatterX} from './scatter-axes.mjs';

export function fusionToolbar(selectable=false){
 return {staticPlot:false,displayModeBar:'hover',displaylogo:false,scrollZoom:false,
  modeBarButtons:[['zoom2d','pan2d',...(selectable?['select2d','lasso2d']:[])],['zoomIn2d','zoomOut2d','autoScale2d','resetScale2d']]};
}

const colorAt=(scale,fraction)=>scale[Math.max(0,Math.min(scale.length-1,Math.floor(fraction*(scale.length-1))))][1];
const lerp=(a,b,t)=>a*(1-t)+b*t;
const pathTrace=()=>({type:'scatter',mode:'lines',showlegend:false,x:[],y:[],hoverinfo:'skip'});

function keyTrace(max,scale,title,anchor){
 return {
  type:'scatter',mode:'markers',showlegend:false,hoverinfo:'skip',x:[anchor[0],anchor[0]],y:[anchor[1],anchor[1]],
  marker:{size:.1,opacity:0,color:[0,max],cmin:0,cmax:max,colorscale:scale,showscale:true,
   colorbar:{title:{text:title,side:'top'},thickness:11,len:.65,y:.45,outlinewidth:0}},
 };
}

function hexTraces(scatter,scope,max,scale,settings,xValue){
 const {bins}=scatter.fusion.aggregate;
 const bands=scale.map(()=>pathTrace()),hit={type:'scatter',mode:'markers',x:[],y:[],customdata:[],showlegend:false,
  marker:{size:8,opacity:.02},hovertemplate:'%{customdata[1]}<extra></extra>'};
 const title=settings.metric==='percent'?'Percent':'Count';
 for(const {id,count,value} of scope.cells){
  if(count<settings.minCount)continue;
  const {center,vertices}=bins[id];
  const fraction=max?value/max:0;
  const index=Math.max(0,Math.min(scale.length-1,Math.floor(fraction*(scale.length-1))));
  const trace=bands[index];
  for(const [x,y] of [...vertices,vertices[0]]){trace.x.push(xValue(x));trace.y.push(y);}
  trace.x.push(null);trace.y.push(null);
  hit.x.push(xValue(center[0]));hit.y.push(center[1]);
  hit.customdata.push([id,title+' '+(settings.metric==='percent'?value.toFixed(2)+'%':value.toLocaleString())+' · '+count+' observations']);
 }
 return [...bands.flatMap((trace,index)=>trace.x.length?[{...trace,fill:'toself',fillcolor:scale[index][1],
  line:{color:scale[index][1],width:.25},opacity:settings.opacity}]:[]),hit];
}

function contourPieces(triangle,threshold){
 const polygon=[],crossings=[];
 for(let i=0;i<3;i++){
  const from=triangle[i],to=triangle[(i+1)%3];
  if(from[2]>=threshold)polygon.push(from);
  if((from[2]>=threshold)===(to[2]>=threshold))continue;
  const t=(threshold-from[2])/(to[2]-from[2]);
  const point=[lerp(from[0],to[0],t),lerp(from[1],to[1],t)];
  polygon.push(point);crossings.push(point);
 }
 return {polygon,crossings};
}

function densityTraces(aggregate,scope,max,scale,settings,xValue,minimumPeak){
 const {x,y}=aggregate.grid;
 const result=[];
 // Divide cells into triangles so ambiguous saddle cells use one consistent interpolation.
 for(let level=1;level<=settings.levels;level++){
  const rank=level/(settings.levels+1);
  const fraction=minimumPeak<max?Math.exp(Math.log(minimumPeak/max*.5)*(1-(level-1)/settings.levels)):rank;
  const threshold=max*fraction;
  const trace=pathTrace(),filled=settings.contours==='filled';
  const color=colorAt(scale,fraction);
  const point=(i,j)=>[x[i],y[j],scope.values[j*x.length+i]];
  for(let j=0;j<y.length-1;j++)for(let i=0;i<x.length-1;i++){
   const a=point(i,j),b=point(i+1,j),c=point(i+1,j+1),d=point(i,j+1);
   if(Math.max(a[2],b[2],c[2],d[2])<threshold)continue;
   for(const triangle of [[a,b,c],[a,c,d]]){
    const {polygon,crossings}=contourPieces(triangle,threshold);
    const path=filled?(polygon.length>=3?[...polygon,polygon[0]]:[]):crossings;
    if(path.length<2)continue;
    for(const [vx,vy] of path){trace.x.push(xValue(vx));trace.y.push(vy);}
    trace.x.push(null);trace.y.push(null);
   }
  }
  if(trace.x.length)result.push({...trace,name:'Density level '+level,opacity:settings.opacity,
   ...(filled?{fill:'toself',fillcolor:color}:{}),line:{color,width:filled ? .35 : 1.55,simplify:false}});
 }
 return result;
}

export function fusionBackground(scatter,template){
 const {settings,aggregate,scope}=scatter.fusion??{};
 if(!aggregate||scatter.groupPanel&&!scope)return [];
 const sample=scope??aggregate.pooled;
 const shared=Boolean(scope&&(settings.mode==='hexbin'||settings.densityScale==='shared'));
 const max=shared?aggregate.groupMax:sample.max;
 if(!sample.n||!sample.max||!max)return [];
 const xValue=value=>scatter.dateType?formatScatterX(value,'datetime'):value;
 const colors=settings.palette?getPalette(settings.palette).colors:null;
 const scale=colors?colors.map((color,i)=>[i/(colors.length-1),color]):template.layout.colorscale.sequential;
 const anchor=[xValue(scatter.alignment.x[0]),scatter.alignment.y[0]];
 if(settings.mode==='hexbin'){
  const traces=hexTraces(scatter,sample,max,scale,settings,xValue);
  return [...traces,keyTrace(max,scale,settings.metric==='percent'?'Percent':'Count',anchor)];
 }
 const minimumPeak=shared?Math.min(...aggregate.groups.map(group=>group.max).filter(peak=>peak>0)):max;
 return [...densityTraces(aggregate,sample,max,scale,settings,xValue,minimumPeak),
  keyTrace(1,scale,shared?'Shared relative density':scope?'Within-group relative density':'Relative density',anchor)];
}

/** Bubbles keep a solid outline when only their fill is see-through. */
export function styleFusionBubbles(marker,settings,manualOpacity){
 const color=marker.color,hex=/^#([0-9a-f]{6})$/i.exec(color)?.[1];
 if(settings.bubbleOpacity!=null&&manualOpacity==null&&hex)
  marker.color='rgba('+[0,2,4].map(at=>parseInt(hex.slice(at,at+2),16)).join(',')+','+settings.bubbleOpacity+')';
 if(settings.outline==='match')marker.line={color,width:1.5};
 if(settings.outline==='none')marker.line={width:0};
}

export function applyFusionFrame(layout,settings,template){
 for(const [key,axis] of Object.entries(layout)){
  if(!/^[xy]axis$/.test(key))continue;
  if(settings?.frame)Object.assign(axis,{showline:true,mirror:true,linewidth:1.5,linecolor:template.layout[key]?.linecolor??template.layout.font.color});
  if(settings?.minorGrid)axis.minor={showgrid:true,nticks:2};
 }
}

export function createFusionHexInspector(document,plot,data,jumpToRow){
 const {aggregate,scope}=data;
 if(aggregate?.mode!=='hexbin')return null;
 const panel=document.createElement('details'),summary=document.createElement('summary'),status=document.createElement('p');
 const list=document.createElement('select'),label=document.createElement('label'),jump=document.createElement('button');
 summary.textContent='Inspect hexagon observations';status.textContent='Click the center of a hexagon.';
 label.append('Source row ',list);jump.textContent='Go to worksheet row';jump.type='button';
 panel.append(summary,status,label,jump);plot.after(panel);
 label.hidden=jump.hidden=true;
 function inspect(event){
  const detail=event.points?.find(point=>Array.isArray(point.customdata)&&Number.isInteger(point.customdata[0]))?.customdata;
  if(!detail)return;
  const [id]=detail;
  const scopeIndex=aggregate.groups.findIndex(group=>group.key===scope?.key),rows=[];
  for(let index=0;index<aggregate.pointBins.length&&rows.length<100;index++){
   if(aggregate.pointBins[index]===id&&(scopeIndex<0||aggregate.membership[index]===scopeIndex))
    rows.push(aggregate.sourceIndices[index]+1);
  }
  const cell=(scope??aggregate.pooled).cells.find(cell=>cell.id===id);
  status.textContent=cell.count+' contributing worksheet rows.'+(rows.length<cell.count?' Showing the first '+rows.length+'.':'');
  list.replaceChildren(...rows.map(row=>new document.defaultView.Option(String(row),String(row))));
  label.hidden=jump.hidden=!rows.length||!jumpToRow;panel.open=true;
 }
 jump.addEventListener('click',()=>jumpToRow?.(Number(list.value)));
 plot.on('plotly_click',inspect);
 return {dispose(){plot.removeListener('plotly_click',inspect);panel.remove();}};
}

export function createFusionPointInspector(document,plot,jumpToRow){
 if(!jumpToRow)return null;
 const panel=document.createElement('p'),status=document.createElement('span'),jump=document.createElement('button');
 jump.type='button';jump.textContent='Go to worksheet row';
 status.setAttribute('role','status');
 panel.append(status,' ',jump);panel.hidden=true;plot.after(panel);
 let row;
 function inspect(event){
  const next=event.points?.find(point=>Number.isInteger(point.customdata))?.customdata;
  if(!next)return;
  row=next;status.textContent='Source row '+row+'.';panel.hidden=false;
 }
 jump.addEventListener('click',()=>jumpToRow(row));
 plot.on('plotly_click',inspect);
 return {dispose(){plot.removeListener('plotly_click',inspect);panel.remove();}};
}
