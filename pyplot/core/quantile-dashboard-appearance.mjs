import {DataError} from './data-error.mjs';
import {plotlyBounds} from './chart-axis-bounds.mjs';
import {createPlotlyThemeTemplate} from './plotly-theme-adapter.mjs';
import {getPalette,getTheme} from './theme-catalog.mjs';
import {validateOverrides} from './saved-themes.mjs';
import {checkFields} from './validation-policy.mjs';

const code='INVALID_QUANTILE_APPEARANCE';
const fields=['presetId','customTheme','paletteId','fontSize','lineWidth','markerSize','grid','legend'];
const panelFields=['title','xLabel','yLabel','xScale','yScale','xMin','xMax','yMin','yMax','lineColor','markerColor','bandOpacity'];
const validNumber=(value,min,max)=>value===undefined||Number.isFinite(value)&&value>=min&&value<=max;

export function normalizeQuantileAppearance(input,{panel=false}={}){
 if(input===undefined)return;
 const allowed=panel?[...fields,...panelFields]:fields;
 checkFields(input,allowed,code);
 const {presetId,paletteId,fontSize,lineWidth,markerSize,grid,legend}=input;
 if(presetId!==undefined&&!getTheme(presetId)||paletteId!==undefined&&getPalette(paletteId)?.kind!=='categorical'||
    !validNumber(fontSize,8,28)||!validNumber(lineWidth,.5,8)||!validNumber(markerSize,2,18)||
    grid!==undefined&&typeof grid!=='boolean'||legend!==undefined&&typeof legend!=='boolean')
  throw new DataError(code,'Choose a supported dashboard preset, palette and appearance values.');
 let customTheme;
 if(input.customTheme!==undefined){
  checkFields(input.customTheme,['name','presetId','overrides'],code);
  const {name,presetId:base,overrides}=input.customTheme;
  if(presetId!==undefined||typeof name!=='string'||!name.trim()||name.length>64||
     /[\u0000-\u001f\u007f]/u.test(name)||!getTheme(base))
   throw new DataError(code,'Choose a valid saved custom theme.');
  checkFields(overrides,['plotColor','textColor','fontSize','lineWidth','markerSize','paletteId'],code);
  const validated=validateOverrides(overrides);
  if(Object.keys(validated).length!==Object.keys(overrides).length)
   throw new DataError(code,'The saved theme contains unsupported formatting.');
  customTheme={name,presetId:base,overrides:validated};
 }
 if(panel){
  for(const key of ['title','xLabel','yLabel'])if(input[key]!==undefined&&
   (typeof input[key]!=='string'||input[key].length>120||/[\u0000-\u001f\u007f]/u.test(input[key])))
   throw new DataError(code,'Enter plain panel and axis titles of at most 120 characters.');
  for(const key of ['lineColor','markerColor'])if(input[key]!==undefined&&
   (typeof input[key]!=='string'||!/^#[0-9a-f]{6}$/i.test(input[key])))
   throw new DataError(code,'Enter colors in #RRGGBB format.');
  for(const axis of ['x','y']){
   const scale=input[axis+'Scale'],low=input[axis+'Min'],high=input[axis+'Max'];
   if(scale!==undefined&&!['linear','log','reversed'].includes(scale)||
      low!==undefined&&!Number.isFinite(low)||high!==undefined&&!Number.isFinite(high)||
      low!==undefined&&high!==undefined&&low>=high||
      scale==='log'&&(low!==undefined&&low<=0||high!==undefined&&high<=0))
    throw new DataError(code,'Enter compatible finite axis bounds with the minimum below the maximum.');
  }
  if(!validNumber(input.bandOpacity,0,1))throw new DataError(code,'Choose a band opacity from zero to one.');
 }
 const settings=Object.fromEntries(allowed.filter(key=>input[key]!==undefined).map(key=>[key,input[key]]));
 if(customTheme)settings.customTheme=customTheme;
 return Object.keys(settings).length?settings:undefined;
}

export function quantileAppearanceStyle(graph,input,traces,panelInput){
 const shared=normalizeQuantileAppearance(input);
 const panel=normalizeQuantileAppearance(panelInput,{panel:true});
 const customTheme=panel?.customTheme??(panel?.presetId?undefined:shared?.customTheme);
 const presetId=panel?.presetId??customTheme?.presetId??shared?.presetId;
 const appearance={...customTheme?.overrides,...shared,...panel?.customTheme?.overrides,...panel};
 const {paletteId,fontSize,lineWidth,markerSize,grid,legend}=appearance;
 const overrides={...(presetId?{}:graph.overrides),...customTheme?.overrides,
  ...(paletteId?{paletteId}:{}),...(fontSize?{fontSize}:{})};
 const {layout}=createPlotlyThemeTemplate(presetId??graph.presetId,overrides);
 if(grid!==undefined){
  layout.xaxis.showgrid=grid;layout.yaxis.showgrid=grid;
 }
 if(legend!==undefined)layout.showlegend=legend;
 const {lineColor,markerColor,bandOpacity}=appearance;
 return {layout,traces:traces.map(series=>{
  const line=series.mode?.includes('lines')&&series.line?.width!==0;
  const mark=series.mode?.includes('markers');
  const fill=bandOpacity!==undefined&&typeof series.fillcolor==='string'&&/^rgba\(/.test(series.fillcolor)?
   series.fillcolor.replace(/,[^,]+\)$/u,', '+bandOpacity+')'):series.fillcolor;
  return {...series,...(line&&(lineWidth||lineColor)?{line:{...series.line,
   ...(lineWidth?{width:lineWidth}:{}),...(lineColor?{color:lineColor}:{})}}:{}),
   ...(mark&&(markerSize||markerColor)?{marker:{...series.marker,
    ...(markerSize?{size:markerSize}:{}),...(markerColor?{color:markerColor}:{})}}:{}),
   ...(fill===undefined?{}:{fillcolor:fill})};
 })};
}

export function quantilePanelAxis(axis,traces,key,appearance={}){
 const values=traces.flatMap(trace=>trace[key]??[]).filter(value=>value!=null);
 const numeric=values.length>0&&values.every(Number.isFinite);
 const scale=appearance[key+'Scale'],low=appearance[key+'Min'],high=appearance[key+'Max'];
 const title=appearance[key+'Label']??axis.title.text;
 const layout={...axis,title:{text:title}};
 if(!numeric||scale==='log'&&values.some(value=>value<=0))
  return {layout,note:scale||low!==undefined||high!==undefined?
   (numeric?'Log scale requires positive values.':'Numeric axis settings are unavailable on a categorical axis.'):null,linked:false};
 if(scale==='log')layout.type='log';
 else if(scale==='linear'||scale==='reversed')layout.type='linear';
 const reversed=scale==='reversed',manual=low!==undefined||high!==undefined;
 if(manual){
  const a=low===undefined?null:scale==='log'?Math.log10(low):low;
  const b=high===undefined?null:scale==='log'?Math.log10(high):high;
  const bounds=plotlyBounds([a,b]);
  Object.assign(layout,bounds);
  if(reversed){
   layout.range=[b,a];
   if(bounds.autorange)layout.autorange=bounds.autorange+' reversed';
  }
 }else if(reversed)layout.autorange='reversed';
 return {layout,note:null,linked:!manual&&!reversed&&scale!=='log'};
}
