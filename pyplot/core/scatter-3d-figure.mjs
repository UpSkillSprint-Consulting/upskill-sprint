import {SCATTER_PLANES} from './scatter-3d.mjs';
import {DEFAULT_3D_CAMERA,normalizeScatter3dStyle,scatter3dSymbols} from './scatter-3d-style.mjs';
import {adaptiveFormat,axisTickStyle,axisUnit,orderPlotlyLegend,plotlyLegendOptions,showChartLegend} from './adaptive-chart-format.mjs';
import {plotlyBounds} from './chart-axis-bounds.mjs';
import {createPlotlyThemeTemplate} from './plotly-theme-adapter.mjs';

export const escapePlotText=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const format=value=>value==null?'—':typeof value==='number'?Number(value.toPrecision(7)).toString():value;
const dims=['x','y','z'];
const fmt=axis=>axis.toUpperCase();

function padded([low,high]){
 if(!Number.isFinite(low)||!Number.isFinite(high))return [0,1];
 if(low===high){
  const extra=Math.abs(low)*.05||.5;
  const a=low-extra,b=high+extra;
  return [Number.isFinite(a)?a:low,Number.isFinite(b)?b:high];
 }
 const extra=(high*.04-low*.04);
 return [Number.isFinite(low-extra)?low-extra:low,Number.isFinite(high+extra)?high+extra:high];
}
export function scatterBubbleDiameter(value,maximum,style){
 if(!(maximum>0))return style.minSize;
 const fraction=Math.max(0,Math.min(1,value/maximum));
 if(style.sizeScale==='diameter')return style.minSize+(style.maxSize-style.minSize)*fraction;
 const area=style.sizeScale==='sqrt'?Math.sqrt(fraction):fraction;
 return Math.sqrt(style.minSize**2+(style.maxSize**2-style.minSize**2)*area);
}

export function scatter3dHover(point,data,group){
 const {columns,hover}=data.result;
 return ['Source row '+point.row,...Object.entries(columns).map(([key,column])=>escapePlotText(column.name)+': '+format(point[key])),
  ...(group?['Group: '+escapePlotText(group)]:[]),
  ...hover.map((label,i)=>escapePlotText(label)+': '+escapePlotText(point.hover[i]))].join('<br>');
}

function axisName(data,graph,style,key){
 return (key==='x'?graph.horizontalLabel:key==='y'?graph.verticalLabel:style.zTitle)||data.result.columns[key]?.name||fmt(key);
}

export function scatter3dFigure(data,graph,{view='3d',style:rawStyle=graph.formatting?.scatter3d,groupKey='',selected=new Set(),
 width=720,height=525,compact=false,legend=true,drag='orbit'}={}){
 const style=normalizeScatter3dStyle(rawStyle??{}),settings=adaptiveFormat(graph);
 const spatial=view==='3d',plane=SCATTER_PLANES[view]??SCATTER_PLANES.xy;
 const {columns,ranges,fits,groups}=data.result,overrides=new Map(style.groups.map(group=>[group.key,group]));
 const template=createPlotlyThemeTemplate(graph.presetId,graph.overrides);
 const {colorway,font}=template.layout;
 const all=groupKey?groups.filter(group=>group.key===groupKey):groups;
 const type=spatial?'scatter3d':'scatter';
 const positive=key=>style['scale'+fmt(key)]!=='log';
 const good=point=>dims.every(key=>point[key]===undefined||positive(key)||point[key]>0);
 const byGroup=new Map(all.map(group=>[group.key,[]]));
 for(const point of data.result.points)if(good(point))byGroup.get(point.group)?.push(point);
 if(settings.density==='light')for(const [key,points] of byGroup){
  if(points.length<=4)continue;
  const count=Math.ceil(points.length/4);
  byGroup.set(key,Array.from({length:count},(_,index)=>points[Math.floor((index+.5)*points.length/count)]));
 }
 const eligible=[...byGroup.values()].flat();
 const dense=settings.density!=='full'&&eligible.length>Math.max(500,width*height/90)?0.7:1;
 const maxSize=ranges.size?.[1],pointSize=settings.pointSize??graph.overrides?.markerSize??style.pointSize;
 const size=point=>columns.size?scatterBubbleDiameter(point.size,maxSize,style):pointSize;
 const manual=graph.formatting?.axisBounds??{};
 const planeFit=!spatial&&plane.every(positive)?fits[view]:null;
 const models=planeFit?(style.fitScope==='group'||groupKey?all.map(group=>planeFit.groups[groups.indexOf(group)]??planeFit.pooled):[planeFit.pooled]):[];
 function limits(key){
  const group=groupKey&&settings.panelAxes==='independent'?all[0]:null;
  let domain=group?.ranges[key]??ranges[key];
  if(!domain)return [0,1];
  const useLogs=!positive(key);
  if(useLogs){
   let low=domain[0]>0?domain[0]:Infinity;
   if(low===Infinity)for(const point of eligible)low=Math.min(low,point[key]);
   domain=Number.isFinite(low)&&domain[1]>0?[Math.log10(low),Math.log10(domain[1])]:[0,1];
  }else if(key===plane[1]&&models.length){
   const values=models.flatMap(fit=>fit?.ok?[...fit.y,...Object.entries(fit.intervals??{}).flatMap(([label,band])=>
    label==='x'?[]:[...band.lower,...band.upper])]:[]);
   domain=[Math.min(domain[0],...values),Math.max(domain[1],...values)];
  }
  return padded(domain);
 }
 const axis=(key,vertical)=>{
  const log=!positive(key);
  const bounds=log?manual[key]?.map(value=>value>0?Math.log10(value):null):manual[key];
  const options={...template.layout.xaxis,automargin:true,type:log?'log':'linear',
   title:{text:axisUnit(escapePlotText(axisName(data,graph,style,key)),settings,vertical,escapePlotText)},
   showgrid:key==='z'?style.zGrid:graph.formatting?.[key==='x'?'verticalGrid':'horizontalGrid']??graph.grid,
   ...plotlyBounds(bounds,limits(key))};
  if(spatial)Object.assign(options,{showbackground:style.sceneWalls,backgroundcolor:style.wallColor||template.layout.plot_bgcolor});
  return {...options,...axisTickStyle(options,vertical?height:width,settings,vertical)};
 };
 const legendSpec=all.map(({label})=>({label})),legendPosition=plotlyLegendOptions(graph,width,legendSpec);
 const layout={template,width,height,hovermode:'closest',showlegend:legend&&showChartLegend(graph,legendSpec.length+(columns.size?2:0)),
  title:{text:compact?'':escapePlotText(graph.title)},margin:{l:spatial?12:compact?50:63,r:columns.color?82:spatial?12:27,t:compact?12:graph.title?51:25,b:spatial?12:59},
  legend:legendPosition,autosize:false};
 if(spatial){
  layout.scene={xaxis:axis('x',false),yaxis:axis('y',false),zaxis:axis('z',true),
   aspectmode:style.aspect,aspectratio:{x:style.xRatio,y:style.yRatio,z:style.zRatio},dragmode:drag,
   camera:{...(style.camera??DEFAULT_3D_CAMERA),projection:{type:style.projection}},uirevision:'scatter3d-camera'};
 }else{
  layout.xaxis=axis(plane[0],false);layout.yaxis=axis(plane[1],true);layout.dragmode=drag==='pan'?'pan':drag==='zoom'?'zoom':'lasso';
 }
 const traces=[];
 const coordinates=points=>spatial?Object.fromEntries(dims.map(key=>[key,points.map(point=>point[key])])):
  {x:points.map(point=>point[plane[0]]),y:points.map(point=>point[plane[1]])};
 function guide(x,y,shape,label){
  layout.shapes??=[];layout.annotations??=[];
  layout.shapes.push({...shape,line:{width:1.5,dash:'dot',color:style.guideColor||font.color}});
  layout.annotations.push({x,y,xref:shape.xref,yref:shape.yref,text:label,showarrow:false,xanchor:'left',yanchor:'bottom'});
 }
 for(const key of dims){
  const value=style['guide'+fmt(key)];
  if(value===null||!columns[key]||!positive(key)&&value<=0)continue;
  const label=escapePlotText(axisName(data,graph,style,key))+' = '+format(value);
  if(spatial){
   const other=dims.filter(axis=>axis!==key);
   const corners=other.map(axis=>ranges[axis]);
   const matrices=Object.fromEntries(dims.map(axis=>[axis,axis===key?[[value,value],[value,value]]:
    axis===other[0]?[corners[0],corners[0]]:[[corners[1][0],corners[1][0]],[corners[1][1],corners[1][1]]]]));
   const color=style.guideColor||font.color;
   traces.push({type:'surface',...matrices,opacity:style.guideOpacity,colorscale:[[0,color],[1,color]],showscale:false,hoverinfo:'skip'});
   layout.scene.annotations??=[];
   layout.scene.annotations.push({[key]:value,[other[0]]:corners[0][1],[other[1]]:corners[1][1],text:label,showarrow:false});
  }else if(plane[0]===key)guide(value,1,{type:'line',xref:'x',yref:'paper',x0:value,x1:value,y0:0,y1:1},label);
  else if(plane[1]===key)guide(0,value,{type:'line',xref:'paper',yref:'y',x0:0,x1:1,y0:value,y1:value},label);
 }
 if(models.length){
  const fitLines=[];
  for(const [index,fit] of models.entries()){
   if(!fit?.ok)continue;
   const group=style.fitScope==='group'||groupKey?all[index]:null;
   const groupColor=group?overrides.get(group.key)?.fill||colorway[groups.indexOf(group)%colorway.length]:font.color;
   for(const kind of ['prediction','confidence']){
    const band=fit.intervals?.[kind],xs=fit.intervals?.x;
    if(!band)continue;
    traces.push({type:'scatter',mode:'lines',x:[...xs,...xs.slice().reverse()],y:[...band.lower,...band.upper.slice().reverse()],
     fill:'toself',line:{width:0,color:groupColor},opacity:kind==='prediction'?.10:.22,showlegend:false,hoverinfo:'skip'});
   }
   const label=(group?group.label+' · ':'')+'Linear fit';
   const details=[...(style.equation?['y = '+format(fit.intercept)+' + '+format(fit.slope)+'x']:[]),
    ...(style.rSquared?['R² = '+format(fit.rSquared)]:[])];
   fitLines.push({type:'scatter',mode:'lines',x:fit.x,y:fit.y,name:escapePlotText(label),showlegend:false,
    line:{color:groupColor,width:graph.overrides?.lineWidth??2,dash:'dash'},hovertemplate:escapePlotText(label)+'<extra></extra>'});
   if(details.length){
    layout.annotations??=[];layout.annotations.push({xref:'paper',yref:'paper',x:.015,y:1-index*.08,xanchor:'left',yanchor:'top',
     text:escapePlotText((group?group.label+' · ':'')+details.join(' · ')),showarrow:false});
   }
  }
  traces.push(...fitLines);
 }
 let colorBar=Boolean(columns.color&&legend);
 for(const group of all){
  const points=byGroup.get(group.key),index=groups.indexOf(group),appearance=overrides.get(group.key);
  const fill=appearance?.fill||style.fill||colorway[index%colorway.length];
  const configured=appearance?.symbol??style.symbol;
  const symbol=configured==='auto'?(groups.length>1?scatter3dSymbols[(index*2)%scatter3dSymbols.length]:'circle'):configured;
  if(spatial)for(const [plane,key] of [['XY','z'],['XZ','y'],['YZ','x']]){
   if(!style['wall'+plane]||!points.length)continue;
   const boundary=layout.scene[key+'axis'].range?.[0]??limits(key)[0];
   const coordinate=positive(key)?boundary:10**boundary;
   const wall=points.map(point=>({...point,[key]:coordinate}));
   traces.push({type,mode:'markers',...coordinates(wall),legendgroup:group.key,showlegend:false,hoverinfo:'skip',
    name:plane+' projection',meta:{wall:plane},marker:{size:3,color:style.wallColor||fill,opacity:style.wallOpacity}});
  }
  const scale=columns.color?{color:points.map(point=>point.color),colorscale:style.palette,reversescale:style.reverseColor,
   cmin:ranges.color[0],cmax:ranges.color[1],showscale:colorBar,
   colorbar:{title:{text:escapePlotText(columns.color.name)},thickness:12,len:.65}}:{color:fill};
  if(points.length)colorBar=false;
  traces.push({type,mode:'markers',...coordinates(points),name:escapePlotText(appearance?.title||group.label),
   legendgroup:group.key,showlegend:groups.length>1&&legend,meta:{rows:points.map(point=>point.row)},
   marker:{...scale,symbol,size:columns.size?points.map(point=>Math.max(1,size(point)*dense)):Math.max(1,(appearance?.pointSize??pointSize)*dense),
    opacity:appearance?.opacity??settings.pointOpacity??style.opacity,
    line:{width:appearance?.outline??style.outline,color:appearance?.edge||style.edge||font.color}},
   customdata:points.map(point=>[point.row,scatter3dHover(point,data,groups.length>1?group.label:null)]),
   hovertemplate:'%{customdata[1]}<extra></extra>'});
 }
 if(columns.size&&maxSize>0&&legend){
  for(const value of [...new Set([ranges.size[0],ranges.size[0]*.5+maxSize*.5,maxSize])]){
   traces.push({type,mode:'markers',x:[null],y:[null],...(spatial?{z:[null]}:{}),
    name:escapePlotText(columns.size.name)+' · '+format(value),marker:{size:scatterBubbleDiameter(value,maxSize,style),color:font.color},
    showlegend:true,hoverinfo:'skip',legendgroup:'bubble-size'});
  }
 }
 const highlighted=eligible.filter(point=>selected.has(point.row));
 traces.push({type,mode:'markers',...coordinates(highlighted),showlegend:false,hoverinfo:'skip',meta:{highlight:true},
  marker:{size:highlighted.map(point=>Math.min(105,size(point)+6)),symbol:'circle-open',color:font.color,line:{color:font.color,width:2.5}}});
 return {traces:orderPlotlyLegend(traces,graph),layout,eligible,coordinates};
}
