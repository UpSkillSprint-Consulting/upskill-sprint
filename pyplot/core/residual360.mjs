export const RESIDUAL_PANELS=[
 ['probability','Normal probability plot','Residual','Normal probability'],
 ['fitted','Residuals vs. fitted values','Fitted value','Residual'],
 ['histogram','Histogram of residuals','Residual','Count'],
 ['order','Residuals vs. observation order','Worksheet row','Residual'],
 ['scale','Scale–location','Fitted value','√|Standardized residual|'],
 ['leverage','Residuals vs. leverage','Leverage','Standardized residual'],
 ['cook','Cook’s distance','Worksheet row','Cook’s distance'],
 ['acf','Residual autocorrelation','Lag','Autocorrelation'],
 ['actual','Actual vs. predicted','Actual','Predicted'],
 ['predictor','Residuals vs. predictor','Predictor','Residual'],
];

export function residualAutocorrelation(values,maximum){
 const n=values.length;
 if(n<3)return [];
 const scale=values.reduce((max,value)=>Math.max(max,Math.abs(value)),0);
 if(!scale)return [];
 const mean=values.reduce((sum,value)=>sum+value/scale/n,0);
 const centered=Float64Array.from(values,value=>value/scale-mean);
 const squares=centered.reduce((sum,value)=>sum+value*value,0);
 if(!(squares>0))return [];
 return Array.from({length:Math.min(maximum,n-1)+1},(_,lag)=>{
  let cross=0;
  for(let i=lag;i<n;i++)cross+=centered[i]*centered[i-lag];
  return cross/squares;
 });
}

const range=(values,rows)=>{
 let min=Infinity,max=-Infinity;
 for(const i of rows)if(Number.isFinite(values[i])){min=Math.min(min,values[i]);max=Math.max(max,values[i]);}
 return [min,max];
};
const line=(x,y,color,dash='dash')=>({type:'scatter',mode:'lines',x,y,line:{color,dash,width:1.4},hoverinfo:'skip',showlegend:false});
const stems=(x,y,style)=>({...line(x.flatMap(value=>[value,value,null]),y.flatMap(value=>[0,value,null]),style.color),line:style});

export function extendedResidualTraces(data,{allRows,chosen,residual,point,fit,settings,show,scale,source,marker,label,seriesLine}){
 const {alignment,regression}=data.result;
 const {fitted,leverage,standardized,cooks}=regression;
 const rule=settings.guideColor??seriesLine.color;
 const marks=(xs,ys)=>point(chosen.filter(i=>Number.isFinite(xs[i])&&Number.isFinite(ys[i])),xs,ys);
 const result={};
 if(show.has('scale')){
  result.scale=[marks(fitted,scale)];
  if(settings.smooth!==false){
   const [min,max]=range(fitted,allRows),cells=Array.from({length:12},()=>({x:0,y:0,n:0}));
   const divisor=Math.max(Math.abs(min),Math.abs(max));
   const span=max/divisor-min/divisor;
   if(span>0)for(const i of allRows){
    if(!Number.isFinite(scale[i]))continue;
    const index=Math.floor(12*(fitted[i]/divisor-min/divisor)/span);
    const cell=cells[Math.max(0,Math.min(11,index))];
    cell.n++;cell.x+=(fitted[i]/divisor-cell.x)/cell.n;cell.y+=(scale[i]-cell.y)/cell.n;
   }
   const populated=cells.filter(cell=>cell.n);
   if(populated.length>1)result.scale.push(line(populated.map(cell=>cell.x*divisor),populated.map(cell=>cell.y),rule,'solid'));
  }
 }
 if(show.has('leverage')){
  result.leverage=[marks(leverage,standardized)];
  const [min,max]=range(leverage,allRows);
  if(settings.guides!==false&&min<max&&fit.ols?.regular){
   const x=Array.from({length:48},(_,i)=>min+(max-min)*i/47);
   for(const limit of [.5,1])for(const sign of [-1,1]){
    result.leverage.push(line(x,x.map(h=>sign*Math.sqrt(limit*2*(1-h)/h)),rule,limit===1?'dash':'dot'));
   }
  }
 }
 if(show.has('cook')){
  const rows=chosen.filter(i=>Number.isFinite(cooks[i]));
  // Retain the most influential row even when display sampling skips its rank.
  let maximum=null;
  for(const i of allRows)if(Number.isFinite(cooks[i])&&(maximum===null||cooks[i]>cooks[maximum]))maximum=i;
  if(maximum!==null&&!rows.includes(maximum)){rows.push(maximum);rows.sort((a,b)=>a-b);}
  result.cook=[stems(rows.map(i=>source[i]),rows.map(i=>cooks[i]),seriesLine),point(rows,source,cooks)];
  if(settings.guides!==false&&rows.length){
   const limit=settings.cookLimit??4/allRows.length;
   result.cook.push(line([source[allRows[0]],source[allRows.at(-1)]],[limit,limit],rule));
  }
 }
 if(show.has('acf')){
  const values=allRows.map(i=>residual[i]).filter(Number.isFinite);
  const correlations=residualAutocorrelation(values,settings.lags??20),lags=correlations.map((_,i)=>i);
  result.acf=correlations.length?[stems(lags,correlations,seriesLine),{
   type:'scatter',mode:'markers',x:lags,y:correlations,marker,name:label,
   hovertemplate:'Lag %{x}<br>ACF %{y:.4g}<extra>%{fullData.name}</extra>',
  }]:[];
  if(settings.guides!==false&&correlations.length){
   for(const bound of [-1.96,1.96])result.acf.push(line([0,lags.at(-1)],Array(2).fill(bound/Math.sqrt(values.length)),rule));
  }
 }
 if(show.has('actual')){
  result.actual=[marks(alignment.y,fitted)];
  if(settings.guides!==false){
   const [a,b]=range(alignment.y,allRows),[c,d]=range(fitted,allRows);
   const domain=[Math.min(a,c),Math.max(b,d)];
   if(domain.every(Number.isFinite))result.actual.push(line(domain,domain,rule));
  }
 }
 if(show.has('predictor'))result.predictor=[marks(alignment.x,residual)];
 return result;
}
