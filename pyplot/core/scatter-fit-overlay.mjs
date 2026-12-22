import {trendlineName} from './scatter-smooth-fit.mjs';

const number=value=>Number(value.toPrecision(6)).toString();
export function scatterFitLabel(fit,{fitEquation,fitRSquared}){
 const parts=[];
 if(fitEquation)parts.push('y = '+number(fit.slope)+' × x '+(fit.intercept<0?'− ':'+ ')+number(Math.abs(fit.intercept)));
 if(fitRSquared)parts.push('R² '+(fit.rSquared===null?'undefined':'= '+number(fit.rSquared)));
 return parts.join(' · ');
}

export function scatterFitOverlay(scatter,template,escape,style){
 if(scatter.quantileRegression){
  const traces=scatter.quantileRegression.models.flatMap((model,index)=>model.reason?[]:[{
   type:'scatter',mode:'lines',name:'τ = '+model.q,x:model.x,y:model.y,
   line:{color:style?.lineColor??template.layout.colorway[(index+1)%template.layout.colorway.length],
    width:style?.lineWidth??2,dash:style?.dash??'solid'},
   hovertemplate:'X %{x:.6g}<br>Fitted quantile %{y:.6g}<extra>%{fullData.name}</extra>',
  }]);
  return {traces,annotation:null};
 }
 const bands=[],lines=[],labels=[];
 const fits=scatter.fits??[];
 for(const [index,fit] of fits.entries()){
  if(!fit.ok)continue;
  const key=scatter.groupedRegression?scatter.categories?.keys[index]:null;
  const group=key===null?null:scatter.groupStyles?.find(item=>item.key===key);
  const panelStyle=scatter.regression?scatter.groupStyle:null;
  const color=fit.color??group?.lineColor??group?.color??style?.lineColor??template.layout.colorway[(scatter.paletteIndex??index)%template.layout.colorway.length];
  const label=escape(fit.label);
  const {x,...ranges}=fit.intervals??{};
  for(const [kind,dash,opacity,name] of [
   ['prediction','dash',.17,'prediction interval'],['confidence','solid',.28,'confidence interval'],
  ]){
   const range=ranges[kind];
   if(!range)continue;
   const level=Number(((fit.intervalLevel??.95)*100).toPrecision(4));
   bands.push({type:'scatter',mode:'lines',name:label+' '+level+'% '+name,
    x:[...x,...[...x].reverse()],y:[...range.upper,...[...range.lower].reverse()],
    fill:'toself',fillcolor:color,opacity:style?.[kind+'Opacity']??opacity,hoverinfo:'skip',zorder:-1,
    ...(scatter.regression?{showlegend:false}:{}),
    line:{color,dash,width:1.5}});
  }
  lines.push({type:'scatter',mode:fit.x.length===1?'markers':'lines',name:label+' '+trendlineName(fit.method),
   x:fit.x,y:fit.y,hoverinfo:'skip',marker:{color,symbol:'diamond',size:8},
   ...(scatter.groupedRegression?{showlegend:false}:{}),
   line:{color,dash:group?.dash??panelStyle?.dash??style?.lineDash??(fit.method?'dot':'solid'),
    width:group?.lineWidth??panelStyle?.lineWidth??style?.lineWidth??2}});
  if(!fit.method){
   const details=scatterFitLabel(fit,scatter);
   if(details)labels.push((fits.length>1?label+' · ':'')+details);
  }
 }
 const annotation=labels.length?{
  xref:'paper',yref:'paper',x:.015,y:1,
  xanchor:'left',yanchor:'top',align:'left',showarrow:false,
  text:labels.join('<br>'),bgcolor:template.layout.paper_bgcolor,
  borderpad:4,font:{size:12,color:template.layout.font.color},
 }:null;
 return {traces:[...bands,...lines],annotation};
}
