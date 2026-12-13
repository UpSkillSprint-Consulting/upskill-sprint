import {MAX_CELL_EDITS} from './dataset.mjs';
import {parseExplorerEdit} from './explorer-values.mjs';

function tabularText(text) {
  if (!text || text.length > 262144) throw new Error('Enter up to 256 KiB of tab-separated values.');
  const rows = [[]];
  let value = '', quoted = false;
  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    const row = rows.at(-1);
    if (quoted) {
      if (character !== '"') value += character;
      else if (text[index + 1] === '"') { value += '"'; index++; }
      else {
        quoted = false;
        if (index + 1 < text.length && !/[\t\r\n]/.test(text[index+1])) throw new Error('Separate quoted values with a tab or line break.');
      }
    } else if (character === '"' && !value) quoted = true;
    else if (/[\t\r\n]/.test(character)) {
      row.push(value); value = '';
      if (character !== '\t') {
        if (character === '\r' && text[index+1] === '\n') index++;
        if (index + 1 === text.length) return rows;
        rows.push([]);
      }
    } else value += character;
  }
  if (quoted) throw new Error('Close quoted text before applying the paste.');
  rows.at(-1).push(value);
  return rows;
}

export function worksheetPasteCells(text,tile,range,mode) {
  const rows = tabularText(text);
  if (!range || !tile || rows.some(row => row.length !== rows[0].length) ||
      rows.length * rows[0].length > MAX_CELL_EDITS ||
      range.top + rows.length > tile.rows.length || range.left + rows[0].length > tile.columns.length) {
    throw new Error('Paste a rectangular selection of up to '+MAX_CELL_EDITS+' cells within the current page.');
  }
  return rows.flatMap((values,offset) => {
    const row = tile.rows[range.top+offset];
    return values.map((value,index) => {
      const column = tile.columns[range.left+index],type = column.type;
      const kind = type === 'boolean' ? 'boolean' : ['number','integer','date','time','datetime','duration'].includes(type) ? 'number' : 'text';
      return {rowIndex:row.index,rowId:row.id,columnId:column.id,
        value:mode==='text' ? value : value==='' ? null : parseExplorerEdit(kind,value,type)};
    });
  });
}

export function worksheetClearCells(tile,range) {
  const count=(range.bottom-range.top+1)*(range.right-range.left+1);
  if(count>MAX_CELL_EDITS)throw new Error('Select up to '+MAX_CELL_EDITS+' cells to cut.');
  return tile.rows.slice(range.top,range.bottom+1).flatMap(row=>
    tile.columns.slice(range.left,range.right+1).map(column=>({rowIndex:row.index,rowId:row.id,columnId:column.id,value:null})));
}
