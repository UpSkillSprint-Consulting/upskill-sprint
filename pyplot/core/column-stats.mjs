// Quick stats: the numbers shown beside a column's right-click menu. They come from the same routine as Descriptive Statistics.
import {numericProfile} from './profile-numeric.mjs';

/** `numbers` is a Float64Array and is sorted in place. A value that cannot be worked out is null. */
export async function quickStats(numbers,checkpoint){
 const {metrics,box}=await numericProfile(numbers,{percentiles:[],includeHistogram:false,detail:'distribution'},checkpoint);
 const value=item=>{const found=item?.value??item;return Number.isFinite(found)?found:null;};
 return {n:numbers.length,mean:value(metrics.mean),median:value(metrics.median),sd:value(metrics.sampleStdDev),q1:value(box?.q1),q3:value(box?.q3),min:value(metrics.min),max:value(metrics.max)};
}
const number=value=>value===null?'—':String(Number.isInteger(value)?value:Number(value.toPrecision(7))),whole=value=>value.toLocaleString('en');
/** The lines to show, as [name,text]. */
export const quickStatRows=stats=>[
 ...(stats.n?[['Mean',number(stats.mean)],['Median',number(stats.median)],['SD',number(stats.sd)],['Q1',number(stats.q1)],['Q3',number(stats.q3)],['Min',number(stats.min)],['Max',number(stats.max)]]:[]),
 ['Count (N)',whole(stats.n)],['Missing',whole(stats.missing)],...(stats.other?[['Not used',whole(stats.other)]]:[]),
];
