const count=(n,one)=>n.toLocaleString('en')+' '+one+(n===1?'':'s');

/** Which worksheet a setup reads, such as "pipe data.csv · 120 rows". */
export const worksheetSummary=dataset=>dataset.name+(Number.isInteger(dataset.rowCount)?' · '+count(dataset.rowCount,'row'):'');
