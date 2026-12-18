const rgba=(color,opacity)=>'rgba('+[1,3,5].map(index=>parseInt(color.slice(index,index+2),16)).join(',')+','+opacity+')';

export function violinPlotFigure(data,template,escape,style={},groupColors){
 const {boxes,unit,measurementLabel,categoryLabel}=data.result;
 const {orientation,arrangement,points,showQuartiles,showN,variableWidth,medianOnly,widthMode}=data.request.options;
 const horizontal=orientation==='horizontal',split=arrangement==='split',subgrouped=boxes.some(item=>item.secondary);
 const flatSplit=split&&!subgrouped;
 const axes=(category,value)=>horizontal?{x:value,y:category}:{x:category,y:value};
 const primary=[...new Map(boxes.map(box=>[box.primary.key,box.primary])).values()];
 const series=[...new Map(boxes.map(box=>{
  const group=box.secondary??box.primary;
  return [group.key,group];
 })).values()];
 const primaryIndex=new Map(primary.map(({key},index)=>[key,index]));
 const seriesIndex=new Map(series.map(({key},index)=>[key,index]));
 if(split&&subgrouped){
  // Explicit subgroup selection fixes which side each group occupies, even with missing combinations.
  data.request.options.subgroupKeys?.forEach((key,index)=>seriesIndex.set(key,index));
 }
 const maxN=Math.max(1,...boxes.map(box=>box.n)),palette=template.layout.colorway;
 const traces=[],shown=new Set(),counts=new Map();
 const scaleByCount=widthMode?widthMode==='sample-size':variableWidth;
 const areaMode=widthMode==='area';
 const curves=boxes.map(({curve})=>{
  const peak=Math.max(0,...(curve?.map(([,density])=>density)??[]));
  return {curve,peak};
 });
 const valueScale=areaMode?Math.max(1e-300,...curves.flatMap(({curve})=>curve?.map(([value])=>Math.abs(value))??[])):1;
 const areas=areaMode?curves.map(({curve,peak})=>peak>0?curve.slice(1).reduce((area,[value,density],index)=>{
  const [previous,previousDensity]=curve[index];
  return area+(value/valueScale-previous/valueScale)*(density/peak+previousDensity/peak)/2;
 },0):0):[];
 const minArea=areaMode?Math.min(...areas.filter(area=>area>0)):0;
 const lane=subgrouped&&!split ? .82/series.length : .82;
 for(const [index,{primary:group,secondary,n,box,curve,marks}] of boxes.entries()){
  const key=(secondary??group).key,i=primaryIndex.get(group.key),j=seriesIndex.get(key);
  counts.set(group.key,(counts.get(group.key)??0)+n);
  const center=flatSplit?0:subgrouped&&!split?i+(j-(series.length-1)/2)*lane:i;
  const side=(data.request.options.splitLeft===undefined?j===0:key===data.request.options.splitLeft)?-1:1;
  const color=groupColors?.get(key)??palette[j%palette.length],fill=style.fillColor??color;
  const width=lane*.47*(style.bodyWidth??100)/100*(scaleByCount?Math.sqrt(n/maxN):1)*(points==='outside'?.8:1)*
   (areaMode&&areas[index]>0?minArea/areas[index]:1);
  const outline={color:style.outlineColor??color,width:style.outlineWidth??1.5,dash:style.outlineDash??'solid'};
  const density=curve?.map(([,value])=>value)??[],peak=curves[index].peak;
  const values=curve?.map(([value])=>value)??[];
  const bounds=peak>0?density.map(value=>value/peak*width):[];
  const name=escape((secondary??group).label),legendgroup='violin-'+key,showlegend=!shown.has(key);
  shown.add(key);
  const hover=escape(secondary?group.label+' · '+secondary.label:group.label)+'<br>n = '+n;
  if(bounds.length){
   const left=bounds.map(w=>center-(split&&side>0?0:w));
   const right=bounds.map(w=>center+(split&&side<0?0:w));
   traces.push({type:'scatter',mode:'lines',...axes([...left,...right.reverse()],[...values,...values.slice().reverse()]),
    name,legendgroup,showlegend,line:outline,fill:'toself',fillcolor:rgba(fill,style.fillOpacity??.38),
    hoveron:'fills',hovertemplate:hover+'<extra></extra>'});
  }else{
   const low=center-(split&&side>0?0:width*.35),high=center+(split&&side<0?0:width*.35);
   traces.push({type:'scatter',mode:'lines',...axes([low,high],[box.median,box.median]),
    name,legendgroup,showlegend,line:outline,hovertemplate:hover+'<br>%{'+(horizontal?'x':'y')+'}<extra></extra>'});
  }
  const inner=center+(split?side*width*.18:0);
  if(marks.length){
   const positions=marks.map(({row,value})=>{
    if(points==='outliers')return inner;
    const jitter=((row*97)%127)/126;
    if(points==='outside')return center+(split?side:1)*lane*(.39+jitter*.075);
    if(!bounds.length)return inner;
    let k=0;
    while(k<values.length-1&&values[k]<value)k++;
    const w=bounds[k];
    return center+(split?side*jitter:(2*jitter-1))*w*.78;
   });
   const hovertext=marks.map(({row,fields})=>['Source row '+row,...fields.map(([field,value])=>escape(field)+': '+escape(value))].join('<br>'));
   traces.push({type:'scatter',mode:'markers',...axes(positions,marks.map(mark=>mark.value)),name,legendgroup,showlegend:false,
    marker:{color:style.pointColor??color,size:style.pointSize??5,opacity:style.pointOpacity??.72,symbol:style.pointSymbol??'circle'},
    hovertext,hovertemplate:'%{'+(horizontal?'x':'y')+':.6~g}<br>%{hovertext}<extra>'+name+'</extra>'});
  }
  if(showQuartiles||medianOnly){
   const color=style.quartileColor??outline.color;
   const line={color,width:style.quartileWidth??3};
   if(showQuartiles)traces.push({type:'scatter',mode:'lines',...axes([inner,inner],[box.q1,box.q3]),name,legendgroup,showlegend:false,line,
    hovertemplate:'Quartile: %{'+(horizontal?'x':'y')+':.6~g}<extra>'+name+'</extra>'});
   traces.push({type:'scatter',mode:'markers',...axes([inner],[box.median]),name,legendgroup,showlegend:false,
    marker:{color,symbol:style.medianSymbol??'diamond',size:style.medianSize??7,line:{color:template.layout.paper_bgcolor,width:1}},
    hovertemplate:'Median: %{'+(horizontal?'x':'y')+':.6~g}<extra>'+name+'</extra>'});
  }
 }
 const splitSeries=flatSplit&&data.request.options.splitLeft===series[1]?.key?[...series].reverse():series;
 const ticks=flatSplit?[splitSeries.map(({label,key})=>label+(showN?' (n='+counts.get(key)+')':'')).join(' / ')]:
  primary.map(({key,label})=>label+(showN?' (n='+counts.get(key)+')':''));
 const groupAxis={type:'linear',zeroline:false,tickmode:'array',range:[-.53,ticks.length-.47],
  tickvals:ticks.map((_,index)=>index),ticktext:ticks.map(escape)};
 const measurement=measurementLabel??'Value';
 return {traces,horizontal,axes:axes(groupAxis,{type:'linear'}),
  labels:axes(categoryLabel??'Group',unit?measurement+' ('+unit+')':measurement)};
}
