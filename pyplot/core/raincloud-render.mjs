import {raincloudCsvRow,raincloudGroups,raincloudSeries} from './raincloud.mjs';
import {plotlyBounds} from './chart-axis-bounds.mjs';

const rgba=(color,alpha)=>{
 const match=/^#([a-f0-9]{6})$/i.exec(color);
 if(match)return 'rgba('+[0,2,4].map(i=>parseInt(match[1].slice(i,i+2),16)).join(',')+','+alpha+')';
 const rgb=/^rgb\(([^)]+)\)$/i.exec(color);
 return rgb?'rgba('+rgb[1]+','+alpha+')':color;
};
const jitter=row=>(((row*97)%127)/126-.5)*2;
const identity=(stage,group)=>JSON.stringify([stage,group]);

function pointPositions(marks,settings,center,side){
 if(settings.rain==='jitter'||settings.rain==='outliers')return marks.map(mark=>center+jitter(mark.row)*settings.pointSpread/2);
 const ordered=marks.map((mark,index)=>({index,value:mark.value})).sort((a,b)=>a.value-b.value);
 if(!ordered.length)return [];
 const min=ordered[0].value,max=ordered.at(-1).value;
 const range=max-min,scale=Number.isFinite(range)?1:Math.max(Math.abs(max),Math.abs(min));
 const span=max/scale-min/scale||1;
 const buckets=new Map(),result=[];
 const slots=Math.max(1,Math.floor(settings.pointSpread/.016));
 for(const {value,index} of ordered){
  const bucket=Math.floor((value/scale-min/scale)/span*(settings.rain==='swarm'?85:55));
  const count=buckets.get(bucket)??0;buckets.set(bucket,count+1);
  const offset=settings.rain==='swarm'?(count%2?-1:1)*Math.ceil(count/2):count*side;
  result[index]=center+Math.max(-slots,Math.min(slots,offset))*.016;
 }
 return result;
}

function area(curve,peak){
 let sum=0;
 for(let i=1;i<curve.length;i++){
  const [oldX,oldY]=curve[i-1],[x,y]=curve[i];
  sum+=(x-oldX)*(oldY/peak+y/peak)/2;
 }
 return sum;
}

export function raincloudFigure(data,template,escape,{narrow=false}={}){
 const {boxes,unit,measurementLabel,categoryLabel,stages}=data.result;
 const {raincloud:s,showN,summaryMode,variableWidth}=data.request.options;
 const perGroup=new Map();
 const paths=(data.result.paths??[]).filter(path=>{
  if(!narrow||s.connectorDensity!=='auto')return true;
  const index=perGroup.get(path.group)??0;
  perGroup.set(path.group,index+1);
  return index%2===0;
 });
 const horizontal=s.orientation==='horizontal';
 const axes=(categories,measurements)=>horizontal?{x:measurements,y:categories}:{x:categories,y:measurements};
 const axis=horizontal?'x':'y';
 const primary=new Map(boxes.map(({primary})=>[primary.key,primary]));
 const categoryKeys=stages.filter(key=>primary.has(key));
 const compareStages=s.scope==='complete'||s.connector!=='none';
 const groupKey=item=>item.secondary?.key??(compareStages?'comparison':item.primary.key);
 const groups=raincloudGroups(data);
 const labelsByGroup=new Map(data.result.groupLabels??[]);
 const palette=template.layout.colorway;
 const colors=new Map(s.groupColors?.map(style=>[style.key,style]));
 const hasSubgroups=boxes.some(box=>box.secondary);
 const maxN=Math.max(...boxes.map(box=>box.n));
 const peaks=boxes.map(box=>Math.max(0,...(box.curve?.curve??[]).map(point=>point[1])));
 const densityAreas=boxes.map((box,i)=>peaks[i]>0?area(box.curve.curve,peaks[i]):Infinity);
 const targetArea=Math.min(...densityAreas.filter(value=>value>0));
 const groupColor=(key,layer)=>colors.get(key)?.[layer]??s[layer]??palette[groups.findIndex(group=>group[0]===key)%palette.length];
 const panelKeys=s.layoutMode==='combined'?[]:s.layoutMode==='single'?[groups.some(([key])=>key===s.selectedGroup)?s.selectedGroup:groups[0]?.[0]]:
  groups.map(([key])=>key);
 const panelFor=key=>panelKeys.length?panelKeys.indexOf(key):0;
 const tracePaths=new Map(),pathLookup=new Map();
 const showPaths=['individual','both'].includes(s.connector);
 for(const [index,path] of (showPaths?paths:[]).entries()){
  for(const point of path.points)if(point)pathLookup.set(identity(point.stage,point.row),index);
 }
 const layers={cloud:[],lines:[],box:[],points:[],summary:[],highlight:[]};
 const csvEntries=[];
 const locations=new Map(),shown=new Set();
 const extent={low:-.5,high:categoryKeys.length-.5};
 const measurementExtent={low:Infinity,high:-Infinity};
 function limitValues(values){
  for(const value of values)if(Number.isFinite(value)){
   measurementExtent.low=Math.min(measurementExtent.low,value);
   measurementExtent.high=Math.max(measurementExtent.high,value);
  }
 }
 function track(values){
  for(const value of values)if(Number.isFinite(value)){
   extent.low=Math.min(extent.low,value-.05);extent.high=Math.max(extent.high,value+.05);
  }
 }
 function trace(layer,key,categories,values,properties={}){
  const panel=panelFor(key);
  if(panel<0)return;
  track(categories);limitValues(values);
  const suffix=panel?String(panel+1):'';
  layers[layer].push({type:'scatter',...axes(categories,values),...(suffix?{xaxis:'x'+suffix,yaxis:'y'+suffix}:{}),
   legendgroup:'raincloud-'+key,showlegend:false,hoverinfo:'skip',...properties});
 }
 for(const [index,item] of boxes.entries()){
  const {primary,secondary,box,n,curve}=item,key=groupKey(item);
  const marks=narrow&&s.pointDensity==='auto'&&item.marks.length>48?item.marks.filter((_,i)=>i%2===0):item.marks;
  const style={...s,...colors.get(key),...colors.get(primary.key)};
  const i=categoryKeys.indexOf(primary.key),j=groups.findIndex(group=>group[0]===key);
  const stage=i*(s.cloudSide==='outward'||s.pointSide==='inward'?1.4:1);
  const outward=i<(categoryKeys.length-1)/2?-1:1;
  const direction=side=>side==='outward'?outward:side==='inward'?-outward:side==='center'?0:
   (side==='negative'?-1:1)*(horizontal?-1:1);
  const cloudDirection=direction(s.cloudSide),pointDirection=direction(s.pointSide);
  const width=style.boxWidth*(variableWidth?Math.sqrt(n/maxN):1);
  const offset=hasSubgroups&&!panelKeys.length?(j-(groups.length-1)/2)*(s.boxWidth+s.gap/2):0;
  const pairedPlacement=s.cloudSide==='outward'||s.pointSide==='inward';
  const boxCenter=stage+offset+(pairedPlacement&&s.pointSide==='inward'?.28*outward:0)+s.boxOffset;
  const cloudCenter=(s.cloudArrangement==='overlay'?boxCenter-offset:boxCenter)+cloudDirection*(width/2+s.gap+(pairedPlacement?.07:0))+s.cloudOffset;
  const pointCenter=(s.pointSide==='inward'?stage+.09*pointDirection:boxCenter+pointDirection*(width/2+s.gap+s.pointSpread/2))+s.pointOffset;
  const pos=pointPositions(marks,style,pointCenter,pointDirection||1);
  const pointByRow=new Map(marks.map((mark,j)=>[mark.row,pos[j]]));
  locations.set(identity(primary.key,raincloudSeries(item)),{boxCenter,pointCenter,pointByRow,box,key});
  const label=escape(secondary?primary.label+' · '+secondary.label:primary.label);
  const legendName=escape(secondary?.label??(compareStages?'All observations':primary.label));
  const showlegend=!shown.has(key);if(panelFor(key)>=0)shown.add(key);
  trace('cloud',key,[stage],[null],{name:legendName,mode:'markers',showlegend,marker:{color:groupColor(key,'cloudColor')}});
  if(s.cloud&&curve?.curve&&peaks[index]>0){
   const densityScale=s.widthMode==='sample-size'?Math.sqrt(n/maxN):s.widthMode==='area'?targetArea/densityAreas[index]:1;
   const factor=Number.isFinite(densityScale)?densityScale:1;
   const points=curve.curve;
   const cloudColor=style.cloudColor??groupColor(key,'cloudColor');
   trace('cloud',key,[cloudCenter,...points.map(([,p])=>cloudCenter+cloudDirection*style.cloudWidth*factor*p/peaks[index]),cloudCenter],
    [points[0][0],...points.map(([x])=>x),points.at(-1)[0]],{mode:'lines',name:label,fill:'toself',
     fillcolor:rgba(cloudColor,style.cloudOpacity),line:{color:cloudColor,width:style.cloudLineWidth},
     hoverinfo:undefined,hoveron:'fills',hovertemplate:'n = '+n+'<br>Bandwidth '+Number(curve.bandwidth.toPrecision(5))+'<extra>'+label+'</extra>'});
  }
  const boxColor=style.boxColor??groupColor(key,'boxColor'),left=boxCenter-width/2,right=boxCenter+width/2;
  const meanSd=summaryMode==='mean-sd';
  const bounds=meanSd?box.bounds:[box.q1,box.q3];
  const marker=(value,name)=>trace('summary',key,[boxCenter],[value],{mode:'markers',name:label,marker:{symbol:s.meanSymbol,size:s.meanSize,color:s.meanColor??boxColor},
   hoverinfo:undefined,hovertemplate:name+': %{'+axis+':.6~g}<extra>'+label+'</extra>'});
  const median=()=>trace('box',key,[left,right],[box.median,box.median],
   {mode:'lines',name:label,line:{color:s.medianColor??boxColor,width:s.medianWidth??style.boxLineWidth}});
  if(s.summary==='box'&&bounds){
   const [low,high]=bounds;
   trace('box',key,[left,right,right,left,left],[low,low,high,high,low],{mode:'lines',name:label,
    fill:'toself',fillcolor:rgba(boxColor,style.boxOpacity),line:{color:boxColor,width:style.boxLineWidth}});
   if(!meanSd){
    trace('box',key,[boxCenter,boxCenter,null,boxCenter,boxCenter,null,left,right,null,left,right],
     [box.lowerWhisker,low,null,high,box.upperWhisker,null,box.lowerWhisker,box.lowerWhisker,null,box.upperWhisker,box.upperWhisker],
     {mode:'lines',line:{color:s.whiskerColor??boxColor,width:s.whiskerWidth??style.boxLineWidth}});
    median();
   }
   if(s.meanMarker)marker(box.mean,'Mean');
  }else if(s.summary==='box'&&s.meanMarker||s.summary==='mean')marker(box.mean,'Mean');
  else if(s.summary==='median'&&Number.isFinite(box.median))median();
  if(marks.length)trace('points',key,pos,marks.map(mark=>mark.value),{mode:'markers',name:label,
   ...(showPaths?{customdata:marks.map(mark=>pathLookup.get(identity(primary.key,mark.row))??null)}:{}),
   marker:{color:style.pointColor??groupColor(key,'pointColor'),size:narrow&&s.pointDensity==='auto'&&item.marks.length>48?
    Math.max(2,style.pointSize*.75):style.pointSize,opacity:style.pointOpacity,symbol:s.symbol},hoverinfo:undefined,
   text:marks.map(({row,fields})=>['Source row '+row,...fields.map(([key,value])=>escape(key)+': '+escape(value))].join('<br>')),
   hovertemplate:'%{'+axis+':.6~g}<br>%{text}<extra>'+label+'</extra>'});
  if(panelFor(key)>=0)for(const mark of marks)csvEntries.push({key,csv:raincloudCsvRow(primary.label,secondary?.label,
   mark.subject,mark.row,mark.value,'Point')});
 }
 function drawLinks(key,categories,values,text,summary=false){
  const style={...s,...colors.get(key)};
  trace('lines',key,categories,values,{mode:summary?'lines+markers':'lines',
   connectgaps:false,name:summary?s.location==='mean'?'Mean':'Median':'Subject',
   line:{color:groupColor(key,'connectorColor'),width:style.connectorWidth,dash:s.connectorDash},opacity:style.connectorOpacity,
   ...(summary?{marker:{symbol:'diamond',size:7}}:{}),text,hoverinfo:undefined,hovertemplate:'%{text}<extra></extra>'});
 }
 if(['summary','both'].includes(s.connector)||data.request.options.connectMeans){
  for(const group of new Set(boxes.map(raincloudSeries))){
   const points=categoryKeys.map(stage=>locations.get(identity(stage,group)));
   const key=group||points.find(Boolean)?.key;
   if(key!==undefined)drawLinks(key,points.map(point=>point?.boxCenter??null),points.map(point=>point?.box[s.location]??null),
    points.map(point=>point?s.location+': '+point.box[s.location]:''),true);
  }
 }
 if(showPaths){
  const lines=new Map();
  for(const [index,path] of paths.entries()){
   const first=path.points.find(Boolean),last=path.points.findLast(Boolean);
   const key=path.group||locations.get(identity(first.stage,''))?.key;
   if(key===undefined)continue;
   if(!lines.has(key))lines.set(key,{categories:[],values:[],text:[]});
   const line=lines.get(key);
   const details=escape(path.id)+'<br>'+escape(primary.get(first.stage)?.label??'First')+': '+first.value+
    '<br>'+escape(primary.get(last.stage)?.label??'Last')+': '+last.value+'<br>Change: '+Number((last.value-first.value).toPrecision(6));
   const categories=[],values=[];
   for(const [i,point] of path.points.entries()){
    const location=point&&locations.get(identity(point.stage,path.group));
    categories.push(location?(location.pointByRow.get(point.row)??location.pointCenter):null);
    values.push(point?.value??null);
    line.text.push(point?details:'');
    if(point&&(path.points[i-1]||path.points[i+1])&&panelFor(key)>=0)csvEntries.push({key,csv:raincloudCsvRow(primary.get(point.stage)?.label,
     labelsByGroup.get(path.group),path.id,point.row,point.value,'Connector endpoint')});
   }
   line.categories.push(...categories);line.values.push(...values);
   tracePaths.set(index,{...axes(categories,values),key,details,color:groupColor(key,'connectorColor')});
   line.categories.push(null);line.values.push(null);line.text.push('');
  }
  for(const [key,line] of lines){
   drawLinks(key,line.categories,line.values,line.text);
  }
  for(const pointTrace of layers.points){
   pointTrace.text=pointTrace.text.map((note,i)=>{
    const path=tracePaths.get(pointTrace.customdata[i]);
    return path?note+'<br>'+path.details:note;
   });
  }
 }
 if(data.result.pairing)for(const [key] of groups)trace('highlight',key,[null],[null],{
  name:'Highlighted subject',mode:'lines+markers',connectgaps:false,
  line:{color:groupColor(key,'connectorColor'),width:Math.max(2.5,s.connectorWidth)},marker:{size:s.pointSize+2}});
 const counts=categoryKeys.map(key=>boxes.reduce((total,item)=>total+(item.primary.key===key?item.n:0),0));
 const stageSpacing=s.cloudSide==='outward'||s.pointSide==='inward'?1.4:1;
 const valueLabel=measurementLabel??'Measurement';
 function selectedPath(path){
  if(!path)return null;
  const first=path.points.find(Boolean);
  const key=path.group||locations.get(identity(first?.stage,''))?.key;
  if(key===undefined||panelFor(key)<0)return null;
  const centers=path.points.map(point=>{
   const match=point&&locations.get(identity(point.stage,path.group));
   return match?(match.pointByRow.get(point.row)??match.pointCenter):null;
  });
  return {...axes(centers,path.points.map(point=>point?.value??null)),key};
 }
 return {traces:Object.values(layers).flat(),highlightPaths:tracePaths,selectedPath,csvEntries,horizontal,groups,
  panelKeys,selectedGroup:s.selectedGroup&&groups.some(([key])=>key===s.selectedGroup)?s.selectedGroup:groups[0]?.[0],
  groupRanges:colors,panels:panelKeys.map(key=>groups.find(group=>group[0]===key)[1]),
  measurementExtent,axes:axes({type:'linear',tickmode:'array',zeroline:false,showgrid:false,
   tickvals:categoryKeys.map((_,i)=>i*stageSpacing),
   ticktext:categoryKeys.map((key,i)=>escape(primary.get(key).label)+(showN?' (n='+counts[i]+')':'')),
   range:horizontal?[extent.high,extent.low]:[extent.low,extent.high]}, {type:'linear',zeroline:false}),
  labels:axes(categoryLabel??(stageSpacing>1?'Condition':'Group'),unit?valueLabel+' ('+unit+')':valueLabel)};
}

export function raincloudPanels(figure,layout,options,escape,width){
 const adaptive=options.formatting?.adaptive??{},gap=(adaptive.panelGap??12)/Math.max(320,width);
 const measurement=figure.horizontal?'x':'y';
 const ranges=figure.groupRanges;
 if(figure.panels.length<2){
  const manual=figure.panelKeys?.length&&ranges?.get(figure.panelKeys[0])?.range;
  return manual?{[measurement+'axis']:{...layout[measurement+'axis'],...plotlyBounds(manual)}}:{};
 }
 const columns=Math.max(1,Math.min(figure.panels.length,adaptive.panelColumns??3,Math.floor(width/(adaptive.panelMinWidth??280))));
 const rows=Math.ceil(figure.panels.length/columns);
 const output={shapes:[],annotations:[]};
 const {low,high}=figure.measurementExtent;
 const padding=(high-low)*.05;
 const sharedRange=Number.isFinite(padding)&&padding>0?[low-padding,high+padding]:undefined;
 figure.panels.forEach((name,i)=>{
  const suffix=i?String(i+1):'',x=i%columns,y=Math.floor(i/columns);
  const xdomain=[x/columns+gap/2,(x+1)/columns-gap/2];
  const ydomain=[1-(y+1)/rows+.06/rows,1-y/rows-.12/rows];
  const panelRef=(ref,other)=>ref==='paper'?other+suffix+' domain':ref?.replace(/^([xy])/,axis=>axis+suffix);
  const inPanel=item=>({...item,xref:panelRef(item.xref,'x'),yref:panelRef(item.yref,'y')});
  output.shapes.push(...layout.shapes.map(inPanel));
  output.annotations.push(...layout.annotations.map(inPanel));
  for(const axis of ['x','y']){
   const shared=axis===measurement&&adaptive.panelAxes!=='independent';
   const range=axis===measurement&&!shared?ranges?.get(figure.panelKeys[i])?.range:null;
   output[axis+'axis'+suffix]={...layout[axis+'axis'],anchor:(axis==='x'?'y':'x')+suffix,
    domain:axis==='x'?xdomain:ydomain,...(shared?plotlyBounds(options.formatting?.axisBounds?.value,sharedRange):range?plotlyBounds(range):{})};
   if(shared&&sharedRange&&!options.formatting?.axisBounds?.value)output[axis+'axis'+suffix].autorange=false;
  }
  output.annotations.push({xref:'paper',yref:'paper',x:(xdomain[0]+xdomain[1])/2,y:ydomain[1],
   yanchor:'bottom',text:escape(name),showarrow:false});
  if(figure.selectedGroup!==undefined&&figure.panelKeys?.[i]===figure.selectedGroup)output.shapes.push({type:'rect',xref:'paper',yref:'paper',
   x0:xdomain[0],x1:xdomain[1],y0:ydomain[0],y1:ydomain[1],line:{color:'#477ab8',width:2}});
 });
 return output;
}
