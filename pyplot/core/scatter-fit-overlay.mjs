import {trendlineName} from './scatter-smooth-fit.mjs';

const number=value=>Number(value.toPrecision(6)).toString();
export function scatterFitLabel(fit,{fitEquation,fitRSquared}){
 const parts=[];
 if(fitEquation)parts.push('y = '+number(fit.slope)+' × x '+(fit.intercept<0?'− ':'+ ')+number(Math.abs(fit.intercept)));
 if(fitRSquared)parts.push('R² '+(fit.rSquared===null?'undefined':'= '+number(fit.rSquared)));
 return parts.join(' · ');
}

export function scatterFitOverlay(scatter,template,escape){
 const bands=[],lines=[],labels=[];
 const fits=scatter.fits??[];
 for(const [index,fit] of fits.entries()){
  if(!fit.ok)continue;
  const color=fit.color??template.layout.colorway[(scatter.paletteIndex??index)%template.layout.colorway.length];
  const label=escape(fit.label);
  const {x,...ranges}=fit.intervals??{};
  for(const [kind,dash,opacity,name] of [
   ['prediction','dash',.17,'95% prediction interval'],['confidence','solid',.28,'95% confidence interval'],
  ]){
   const range=ranges[kind];
   if(!range)continue;
   bands.push({type:'scatter',mode:'lines',name:label+' '+name,
    x:[...x,...[...x].reverse()],y:[...range.upper,...[...range.lower].reverse()],
    fill:'toself',fillcolor:color,opacity,hoverinfo:'skip',zorder:-1,
    line:{color,dash,width:1.5}});
  }
  lines.push({type:'scatter',mode:fit.x.length===1?'markers':'lines',name:label+' '+trendlineName(fit.method),
   x:fit.x,y:fit.y,hoverinfo:'skip',marker:{color,symbol:'diamond',size:8},
   line:{color,dash:fit.method?'dot':'solid',width:2}});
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
