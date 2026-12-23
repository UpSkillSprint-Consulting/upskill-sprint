import {distributionCurve,marginalModel} from './scatter-marginal-distributions.mjs';
import {isHistogramMarginal,marginalMeasure} from './scatter-marginal-options.mjs';

const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const lanePlot=type=>!isHistogramMarginal(type)&&type!=='kde'&&type!=='ecdf';
const hasData=plot=>Boolean(plot?.box||plot?.fit||plot?.curve?.length||plot?.marks?.length||plot?.bins?.some(bin=>bin.height!==null));
const hasPlot=marginal=>marginal?.groups?marginal.groups.some(group=>hasData(group.plot)):hasData(marginal);

function marginalAxis(marginal,options){
 const example=marginal.groups?.find(group=>hasData(group.plot))?.plot??marginal;
 const axis={type:'linear',rangemode:'tozero',fixedrange:true,nticks:3,automargin:true,showgrid:false,zeroline:false,...options};
 if(lanePlot(marginal.type)){
  const groups=marginal.groups;
  return {...axis,range:[0,1],showticklabels:Boolean(groups),...(groups?{
   tickvals:groups.map((_,i)=>(i+.5)/groups.length),ticktext:groups.map(group=>escape(group.label.slice(0,24))),
  }:{})};
 }
 const title=marginal.type==='ecdf'?'Proportion':marginal.type==='kde'?'Density':marginalMeasure(example.mode);
 return {...axis,title:{text:title,font:{size:10}},...(marginal.type==='ecdf'||example.mode==='cumulative-proportion'?{range:[0,1.05]}:{})};
}

// The top trace shares X with the scatterplot, and the right shares Y.
// These SVG primitives work with both Basic and GL2D scatter.
export function addMarginalHistograms(layout,marginals,colors,secondaryAxis=false,style={},outerMarginals,panelColor,appearance={}){
 const traces=[];
 const layers=side=>[marginals?.[side],outerMarginals?.[side]].map((plot,i)=>({plot,style:appearance[i?'outer'+side[0].toUpperCase()+side.slice(1):side]})).filter(({plot})=>hasPlot(plot));
 const top=layers('top'),right=layers('right');
 if(!top.length&&!right.length)return traces;
 layout.xaxis.domain=[0,right.length===2?(secondaryAxis ? .54 : .62):right.length?(secondaryAxis ? .66 : .76):1];
 layout.yaxis.domain=[0,top.length===2 ? .62 : top.length ? .74 : 1];
 const groupColor=style.mode==='lines'?style.lineColor:style.markerColor;
 for(const [side,plots,paletteIndex] of [['top',top,1],['right',right,2]]){
  const horizontal=side==='top',axis=horizontal?'y':'x',anchor=horizontal?'x':'y';
  const start=horizontal?(plots.length===2 ? .68 : .80):plots.length===2?(secondaryAxis ? .72 : .68):(secondaryAxis ? .84 : .82);
  const width=(1-start-(plots.length-1)*.04)/plots.length;
  for(const [slot,{plot:marginal,style:appearance}] of plots.entries()){
   // y3 belongs to the secondary scatter measurement.
   const ordinal=slot===0?2:horizontal?4:3;
   const ref=axis+ordinal,lower=start+slot*(width+.04);
   layout[axis+'axis'+ordinal]=marginalAxis(marginal,{domain:[lower,Math.min(1,lower+width)],anchor});
   const color=panelColor??colors[paletteIndex+slot]??colors[0];
   if(marginal.groups){
    marginal.groups.forEach((group,i)=>add(group.plot,side,ref,groupColor??colors[i%colors.length],appearance,group.label,i,marginal.groups.length));
   }else add(marginal,side,ref,color,appearance);
  }
 }
 return traces;

 function add(marginal,side,ref,color,appearance,label,index=0,total=1){
  color=appearance?.color??color;
  if(!hasData(marginal))return;
  const horizontal=side==='top',type=marginal.type;
  const name=(horizontal?'Top':'Right')+(label===undefined?'':' · '+escape(label));
  const trace=(values,heights,settings)=>{
   const perpendicular=lanePlot(type)?heights.map(value=>value===null?null:(index+value)/total):heights;
   traces.push({type:'scatter',mode:'lines',showlegend:false,hoverinfo:'skip',
    x:horizontal?values:perpendicular,y:horizontal?perpendicular:values,
    xaxis:horizontal?'x':ref,yaxis:horizontal?ref:'y',...settings,
    ...(appearance?.opacity===undefined?{}:{opacity:appearance.opacity}),
    ...(settings.line&&appearance?.width?{line:{...settings.line,width:appearance.width}}:{})});
  };
  const drawCurve=(curve,settings)=>trace(curve.map(point=>point[0]),curve.map(point=>point[1]),settings);
  const line={color,width:1.5},raincloud=type==='raincloud';
  if(type==='kde'||type==='ecdf'){
   drawCurve(marginal.curve,{name:name+(type==='kde'?' density':' empirical CDF'),line});
   return;
  }
  if((type==='violin'||raincloud)&&marginal.curve){
   const peak=Math.max(...marginal.curve.map(point=>point[1]));
   if(peak>0){
    const center=raincloud ? .56 : .5;
    const upper=marginal.curve.map(([value,density])=>[value,center+.38*density/peak]);
    const lower=marginal.curve.slice().reverse().map(([value,density])=>[value,raincloud?center:center-.38*density/peak]);
    drawCurve([...upper,...lower,upper[0]],{name:name+(raincloud?' density cloud':' violin'),line,fill:'toself',opacity:.58});
   }
  }
  if(marginal.marks?.length){
   if(type==='rug'){
    const values=[],heights=[];
    for(const [value] of marginal.marks){values.push(value,value,null);heights.push(.25,.75,null);}
    trace(values,heights,{name:name+' rug',line});
   }else{
    const heights=marginal.marks.map(([,offset])=>raincloud ? .20+offset*.32 : .5+offset);
    trace(marginal.marks.map(([value])=>value),heights,{name:name+' '+type+' observations',
     mode:'markers',marker:{color,size:Math.max(3,6-Math.floor(total/4)),opacity:.68}});
   }
  }
  if(marginal.box){
   const {q1,median,q3,lowerWhisker,upperWhisker,points,outliers,mean}=marginal.box;
   const center=raincloud ? .48 : .5,half=raincloud ? .06 : .25;
   trace([q1,q1,q3,q3,q1],[center-half,center+half,center+half,center-half,center-half],{name:name+' box plot',line,fill:'toself',opacity:.65});
   trace([lowerWhisker,q1,null,q3,upperWhisker,null,median,median,null,lowerWhisker,lowerWhisker,null,upperWhisker,upperWhisker],
    [center,center,null,center,center,null,center-half,center+half,null,center-half*.6,center+half*.6,null,center-half*.6,center+half*.6],
    {name:name+' box whiskers and median',line});
   if(points?.length&&!raincloud)trace(points,points.map(()=>.13),{mode:'markers',name:name+' box observations',marker:{color,size:4,opacity:.65}});
   if(outliers?.length)trace(outliers,outliers.map(()=>center),{mode:'markers',name:name+' box outliers',marker:{color,size:7,symbol:'circle-open'}});
   if(Number.isFinite(mean))trace([mean],[center],{mode:'markers',name:name+' box mean',marker:{color:layout.template.layout.font.color,size:8,symbol:'diamond',line:{color:layout.template.layout.plot_bgcolor??'#ffffff',width:1}}});
   return;
  }
  if(!marginal.bins)return;
  const values=[],counts=[];
  const cumulative=marginal.mode?.startsWith('cumulative');
  let previous=0;
  for(const {lower,upper,count,height=count} of marginal.bins){
   if(height===null)continue;
   if(cumulative){
    values.push(lower,upper,upper);
    counts.push(previous,previous,height);
    previous=height;
   }else{
    values.push(lower,lower,upper,upper,lower,null);
    counts.push(0,height,height,0,0,null);
   }
  }
  if(values.length)trace(values,counts,{...(cumulative?{}:{fill:'toself'}),line,opacity:total>1 ? .45 : .75,name:name+' histogram'});
  if(marginal.fit){
   const {model,count,curve,distribution}=marginal.fit;
   const range=(horizontal?layout.xaxis:layout.yaxis).range;
   const min=range?.[0]??curve[0][0],max=range?.[1]??curve.at(-1)[0];
   const visible=model&&range&&min<max?distributionCurve(marginalModel(model),min,max,marginal,count):curve;
   if(visible)drawCurve(visible,{
    name:name+' '+(distribution??'normal')+' fit',
    line:{color:total>1?color:layout.template.layout.font.color,width:2,...(total>1?{dash:'dot'}:{})},
   });
  }
 }
}
