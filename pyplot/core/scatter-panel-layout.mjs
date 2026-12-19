import {formatScatterX} from './scatter-axes.mjs';
import {MAX_EPOCH_MS} from './temporal.mjs';

function extent(arrays,dateType){
 let minimum=Infinity,maximum=-Infinity;
 for(const values of arrays)for(const value of values){
  if(!Number.isFinite(value))continue;
  minimum=Math.min(minimum,value);maximum=Math.max(maximum,value);
 }
 if(!Number.isFinite(minimum))return;
 const distance=maximum-minimum;
 const pad=minimum===maximum?(dateType?43_200_000:(Math.abs(minimum)*.05||1)):
  Number.isFinite(distance)?distance*.06:0;
 const low=Number.isFinite(minimum-pad)?minimum-pad:minimum;
 const high=Number.isFinite(maximum+pad)?maximum+pad:maximum;
 return dateType?[Math.max(-MAX_EPOCH_MS,low),Math.min(MAX_EPOCH_MS,high)].map(value=>formatScatterX(value,'datetime')):
  [low,high];
}

function* errorLimits(values,error){
 if(!error)return;
 for(let i=0;i<values.length;i++){
  yield values[i]+error.plus[i];
  yield values[i]-((error.symmetric?error.plus:error.minus)[i]);
 }
}

export function scatterPanelRanges(scatter,panels,formatting){
 const {alignment,secondary,dateType,errors}=scatter;
 const guides=axis=>(formatting?.guides??[]).filter(guide=>guide.axis===axis)
  .flatMap(guide=>guide.kind==='band'?[guide.from,guide.to]:[guide.value]);
 const fitted=axis=>panels.flatMap(panel=>(panel.fits??[]).filter(fit=>fit.ok).flatMap(fit=>
  [fit[axis],...(axis==='y'&&fit.intervals?
   [fit.intervals.confidence,fit.intervals.prediction].filter(Boolean).flatMap(band=>[band.lower,band.upper]):[])]));
 return {x:extent([alignment.x, errorLimits(alignment.x,errors?.x), guides('x'),...fitted('x'),
  ...(secondary?[secondary.alignment.x,errorLimits(secondary.alignment.x,secondary.errors?.x)]:[])],dateType),
  y:extent([alignment.y,errorLimits(alignment.y,errors?.y),guides('y'),...fitted('y')]),
  ...(secondary?{secondary:extent([secondary.alignment.y,errorLimits(secondary.alignment.y,secondary.errors?.y)])}:{})};
}

export function scatterPanelSeries(scatter,panels,view){
 return panels.map((panel,index)=>{
  const groupStyle=view.styles.find(style=>style.key===panel.key);
  const ranges=groupStyle?.ranges?{...groupStyle.ranges,manual:true}:undefined;
  if(ranges?.x&&scatter.dateType)ranges.x=ranges.x.map(value=>formatScatterX(value,'datetime'));
  const color=groupStyle?.lineColor??groupStyle?.color;
  return {...panel,groupPanel:true,groupStyle,paletteIndex:index,title:groupStyle?.title,ranges,
   fits:panel.fits?.map(fit=>({...fit,color})),fitEquation:scatter.fitEquation,fitRSquared:scatter.fitRSquared,scatterTrio:scatter.scatterTrio,
   regression:scatter.regression,
   included:panel.alignment.x.length+(panel.secondary?.alignment.x.length??0),
   xLabel:scatter.xLabel,yLabel:scatter.yLabel,dateType:scatter.dateType,
   ...(panel.secondary?{secondary:{...panel.secondary,yLabel:scatter.secondary.yLabel}}:{})};
 });
}
