// Coordinates are relative to the current bounded explorer tile.
export function worksheetRange(tile, anchor, end, mode = 'cells') {
  if (!tile?.rows.length || !tile.columns.length) return null;
  if (mode === 'page') return {top: 0, bottom: tile.rows.length - 1, left: 0, right: tile.columns.length - 1};
  if (!anchor || !end) return null;
  return {
    top: mode === 'column' ? 0 : Math.min(anchor.row, end.row),
    bottom: mode === 'column' ? tile.rows.length - 1 : Math.max(anchor.row, end.row),
    left: mode === 'row' ? 0 : Math.min(anchor.column, end.column),
    right: mode === 'row' ? tile.columns.length - 1 : Math.max(anchor.column, end.column),
  };
}

export function worksheetClipboardText(tile, range, format) {
  if (!range) return null;
  const lines = [];
  for (let row = range.top; row <= range.bottom; row++) {
    const fields = [];
    for (let column = range.left; column <= range.right; column++) {
      const cell = tile.rows[row].values[column];
      // Never silently export a shortened cell or spreadsheet formula.
      if (cell.truncated) return null;
      let text = cell.value === null ? '' : typeof cell.value === 'string' ? cell.value : format(cell.value, tile.columns[column]);
      if (typeof cell.value === 'string' && /^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/u.test(text)) text = "'" + text;
      fields.push(/[\t\r\n"]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text);
    }
    lines.push(fields.join('\t'));
  }
  return lines.join('\n');
}
