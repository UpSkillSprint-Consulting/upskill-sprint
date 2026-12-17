import {formatExplorerValue} from './explorer-values.mjs';

export const MAX_HOVER_COLUMNS=8;
export const hoverColumnIds=hover=>hover?.columnIds??(hover?.columnId?[hover.columnId]:[]);
export const hoverColumnLabel=column=>column.name+(column.unit?' ('+column.unit+')':'');
export const formatHoverValue=(value,column)=>formatExplorerValue(value,column.storedType??column.type).slice(0,120);

export function hoverRows(hover,{x,y,sourceRow,secondary=false,fields=[]}){
 return [
  ...(hover.showX!==false?[['X',x]]:[]),
  ...(hover.showY!==false?[[secondary?'Secondary Y':'Y',y]]:[]),
  ...(hover.showSourceRow?[['Source row',sourceRow]]:[]),
  ...fields,
 ];
}
