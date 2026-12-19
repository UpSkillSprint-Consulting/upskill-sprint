import {DataError} from './data-error.mjs';
import {checkFields} from './validation-policy.mjs';

export const MAX_SCATTER_GUIDES=12;
export const GUIDE_DASHES=['solid','dash','dot','dashdot'];
const invalid=()=>new DataError('INVALID_RESULT_CONFIGURATION',
  'Enter valid reference lines and target bands. Each band needs an increasing range.');

export function normalizeScatterGuides(input){
  if(!Array.isArray(input)||input.length>MAX_SCATTER_GUIDES)throw invalid();
  return Array.from(input,guide=>{
    const band=guide?.kind==='band';
    checkFields(guide,['kind','axis','label','color',...(band?['from','to','opacity']:['value','width','dash'])],
      'INVALID_RESULT_CONFIGURATION');
    const {kind,axis,label,color}=guide;
    if(!['line','band'].includes(kind)||!['x','y'].includes(axis)||
       typeof label!=='string'||label.length>80||/[<>\u0000-\u001f]/u.test(label)||
       color!==null&&(typeof color!=='string'||!/^#[a-f0-9]{6}$/i.test(color)))throw invalid();
    const common={kind,axis,label:label.trim(),color};
    if(band){
      const {from,to,opacity}=guide;
      if(!Number.isFinite(from)||!Number.isFinite(to)||from>=to||
         !Number.isFinite(opacity)||opacity<.05||opacity>.8)throw invalid();
      return {...common,from,to,opacity};
    }
    const {value,width,dash}=guide;
    if(!Number.isFinite(value)||!Number.isInteger(width)||width<1||width>8||!GUIDE_DASHES.includes(dash))throw invalid();
    return {...common,value,width,dash};
  });
}

export function describeScatterGuide(guide){
  const name=guide.label||(guide.kind==='band'?'Target band':'Reference line');
  const axis=guide.axis.toUpperCase();
  return guide.kind==='band'?name+' from '+guide.from+' to '+guide.to+' on '+axis+'.':
    name+' at '+axis+' '+guide.value+'.';
}

export function scatterGuideLayout(guides,themeColor,escape,{xAxis='x',yAxis='y'}={}){
  const shapes=[],annotations=[];
  for(const guide of guides){
    const band=guide.kind==='band';
    const x=guide.axis==='x',color=guide.color??themeColor;
    const start=band?guide.from:guide.value,end=band?guide.to:guide.value;
    const references=x?{xref:xAxis,yref:yAxis+' domain'}:{xref:xAxis+' domain',yref:yAxis};
    const limits=x?{x0:start,x1:end,y0:0,y1:1}:{x0:0,x1:1,y0:start,y1:end};
    shapes.push(band?{...references,...limits,type:'rect',layer:'below',fillcolor:color,
      opacity:guide.opacity,line:{width:0}}:{...references,...limits,type:'line',
      line:{color,width:guide.width,dash:guide.dash}});
    if(guide.label){
      annotations.push({...references,text:escape(guide.label),showarrow:false,font:{color:themeColor},
        ...(x?{x:start,y:1,xanchor:'left',yanchor:'top'}:{x:.01,y:end,xanchor:'left',yanchor:'bottom'})});
    }
  }
  return {shapes,annotations};
}
