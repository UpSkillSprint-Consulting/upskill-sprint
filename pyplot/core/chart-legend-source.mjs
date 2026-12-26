// Follow the columns that define the legend entries, in the same order as nested group values.
export function legendSourceColumns(kind,options={}){
 switch(kind){
  case 'time-series':return options.groups??[];
  case 'bar-chart':return options.series?[options.series]:[];
  case 'two-way-anova':return [options.lines==='first'?options.categoryColumnId:options.subgroupColumnId].filter(Boolean);
  case 'one-way-anova':
  case 'one-sample-t':return options.categoryColumnId?[options.categoryColumnId]:[];
  case 'paired-t':return options.groupColumnId?[options.groupColumnId]:[];
  case 'two-sample-t':return options.categoryColumnId?[options.categoryColumnId]:[];
  case 'tornado':return options.side?[options.side]:[];
  case 'pareto':return options.comparison?[options.comparison.columnId]:[];
  case 'scatter-3d':return [options.category,options.subgroup].filter(Boolean);
  case 'reference-histogram':return options.grouping?.kind==='category'?[options.grouping.columnId]:[];
  default:return options.groupingColumnIds??[options.subgroupColumnId??options.categoryColumnId].filter(Boolean);
 }
}

export function legendSourceTitle(kind,options,columns=[]){
 const ids=legendSourceColumns(kind,options);
 const names=ids.map(id=>columns.find(column=>column.id===id)?.name);
 if(names.length)return names.every(Boolean)?names.join(' › '):'';
 const wideColumns=options?.grouping?.kind==='columns'?options.grouping.columnIds:
  options?.layout==='columns'&&kind!=='tornado'?options.columnIds:undefined;
 return wideColumns?.length>1?'Worksheet columns':'';
}
