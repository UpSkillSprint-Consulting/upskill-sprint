export const QUANTILE_LINKED_AXES=new Set(['coefficient-profile','intercept-profile','scenario-profile','calibration','pinball-loss']);

export function linkedQuantileRange(event){
 if(event?.['xaxis.autorange']===true)return null;
 const range=event?.['xaxis.range']??[event?.['xaxis.range[0]'],event?.['xaxis.range[1]']];
 if(Array.isArray(range)&&range.length===2&&range.every(Number.isFinite)&&range[0]<range[1])return range;
 return undefined;
}

export function linkedWorksheetPoints(series,rowId){
 if(!rowId||!series.meta?.worksheetRows)return null;
 const selected=[];
 for(const [i,point] of (series.customdata??[]).entries())if(point[0]===rowId)selected.push(i);
 return selected.length?selected:null;
}
