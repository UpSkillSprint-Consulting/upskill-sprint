export const HISTOGRAM_SCALES=Object.freeze([
 ['count','Frequency (Count)'],
 ['proportion','Relative Frequency (Proportion)'],
 ['percent','Percentage'],
 ['density','Probability Density'],
]);

export function histogramScaleLabel(scale,grouped=false){
 if(scale==='percent')return grouped?'Percent within group':'Percentage';
 return HISTOGRAM_SCALES.find(([value])=>value===(scale??'count'))?.[1];
}

export const usesAdditionalHistogramScale=scale=>scale==='proportion'||scale==='density';

// A constant dataset has one display bin centered on its only value.
export function histogramBinWidth({lower,upper}){
 return upper===lower?Math.abs(lower)/20||1:upper-lower;
}

export function histogramBarHeight(count,included,scale,bin){
 if(!scale||scale==='count')return count;
 const proportion=included?count/included:0;
 if(scale==='percent')return included?100*count/included:0;
 if(scale==='proportion')return proportion;
 const width=histogramBinWidth(bin);
 const density=Number.isFinite(width)?proportion/width:(proportion/2)/(bin.upper/2-bin.lower/2);
 return Number.isFinite(density)?density:null;
}
