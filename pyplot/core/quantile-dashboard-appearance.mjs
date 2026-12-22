import {DataError} from './data-error.mjs';
import {createPlotlyThemeTemplate} from './plotly-theme-adapter.mjs';
import {getPalette,getTheme} from './theme-catalog.mjs';
import {checkFields} from './validation-policy.mjs';

const code='INVALID_QUANTILE_APPEARANCE';
const fields=['presetId','paletteId','fontSize','lineWidth','markerSize','grid','legend'];
const validNumber=(value,min,max)=>value===undefined||Number.isFinite(value)&&value>=min&&value<=max;

export function normalizeQuantileAppearance(input){
 if(input===undefined)return;
 checkFields(input,fields,code);
 const {presetId,paletteId,fontSize,lineWidth,markerSize,grid,legend}=input;
 if(presetId!==undefined&&!getTheme(presetId)||paletteId!==undefined&&getPalette(paletteId)?.kind!=='categorical'||
    !validNumber(fontSize,8,28)||!validNumber(lineWidth,.5,8)||!validNumber(markerSize,2,18)||
    grid!==undefined&&typeof grid!=='boolean'||legend!==undefined&&typeof legend!=='boolean')
  throw new DataError(code,'Choose a supported dashboard preset, palette and appearance values.');
 const settings=Object.fromEntries(fields.filter(key=>input[key]!==undefined).map(key=>[key,input[key]]));
 return Object.keys(settings).length?settings:undefined;
}

export function quantileAppearanceStyle(graph,input,traces){
 const appearance=normalizeQuantileAppearance(input)??{};
 const {presetId,paletteId,fontSize,lineWidth,markerSize,grid,legend}=appearance;
 const overrides={...(presetId?{}:graph.overrides),...(paletteId?{paletteId}:{}),...(fontSize?{fontSize}:{})};
 const {layout}=createPlotlyThemeTemplate(presetId??graph.presetId,overrides);
 if(grid!==undefined){
  layout.xaxis.showgrid=grid;layout.yaxis.showgrid=grid;
 }
 if(legend!==undefined)layout.showlegend=legend;
 return {layout,traces:traces.map(series=>({...series,
  ...(lineWidth&&series.mode?.includes('lines')&&series.line?.width!==0?
   {line:{...series.line,width:lineWidth}}:{}),
  ...(markerSize&&series.mode?.includes('markers')?{marker:{...series.marker,size:markerSize}}:{}),
 }))};
}
