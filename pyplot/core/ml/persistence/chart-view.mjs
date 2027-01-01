// How a person wants to see one ML result: which charts, in which order, and their look. It is stored beside the experiment and never in it,
// so no choice here can change a recipe, a score or a hash. Themes and formatting are PyPlot's own, checked by the code that dashboards use.
import {normalizeQuantileAppearance} from '../../quantile-dashboard-appearance.mjs';
import {contract,dictionary,header,id,list,oneOf,record,refuse} from '../contracts/base.mjs';

export const CHART_CHOICES=Object.freeze(['recommended','all','custom']);
/** At most this many charts for one result. */
export const MAX_CHARTS=60;
const appearance=(value,at)=>value===null?null:normalizeQuantileAppearance(value)??refuse('invalid',`${at} is empty`);
const panel=(value,at)=>normalizeQuantileAppearance(value,{panel:true})??refuse('invalid',`${at} is empty`);
/**
 * `charts` is the person's own list in their own order; it counts only for "custom". `appearance` is for all charts, and `panels` for one chart
 * each. A custom theme is stored whole, so it stays when the saved theme is deleted. A chart that this release does not know is kept.
 */
export const readMLChartView=contract('ml-chart-view',{1:(value,at)=>{
 const view=record({...header('ml-chart-view',1),choice:oneOf(CHART_CHOICES),charts:list(id,{max:MAX_CHARTS,unique:true}),appearance,panels:dictionary(panel,{max:MAX_CHARTS})})(value,at);
 return view.choice==='custom'||!view.charts.length?view:refuse('invalid','Only a custom choice names its charts');
}});
export const DEFAULT_CHART_VIEW=readMLChartView({kind:'ml-chart-view',schemaVersion:1,choice:'recommended',charts:[],appearance:null,panels:{}});
