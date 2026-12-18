export function densityPlotFigure(data,template,escape){
  const {groups,unit,measurementLabel}=data.result;
  const palette=template.layout.colorway;
  const traces=groups.flatMap(({label,n,curve},index)=>curve?[{
    type:'scatter',mode:'lines',name:escape(label),
    x:curve.map(([value])=>value),y:curve.map(([,density])=>density),
    line:{...template.data.scatter[0].line,color:palette[index%palette.length],simplify:false},
    hovertemplate:'%{x:.6~g}<br>Density: %{y:.6~g}<br>n = '+n+'<extra>'+escape(label)+'</extra>',
  }]:[]);
  const measurement=measurementLabel??'Measurement';
  return {traces,axes:{x:{type:'linear'},y:{type:'linear',rangemode:'tozero'}},
    labels:{x:unit?measurement+' ('+unit+')':measurement,y:'Probability density'}};
}

export function renderDensitySummary(document,data,host){
  const node=(tag,text)=>{
    const item=document.createElement(tag);
    item.textContent=text??'';
    return item;
  };
  const table=node('table'),heading=node('tr'),head=node('thead'),body=node('tbody');
  for(const label of ['Group','Measurements','Density curve']){
    const cell=node('th',label);cell.scope='col';heading.append(cell);
  }
  head.append(heading);
  for(const {label,n,curve} of data.result.groups){
    const row=node('tr'),name=node('th',label);name.scope='row';
    row.append(name,node('td',String(n)),node('td',curve?'Available':'Unavailable'));
    body.append(row);
  }
  table.append(node('caption','Density Plot groups'),head,body);
  host.append(node('p','Gaussian kernel density estimate. Smoothing multiplier '+data.request.options.smoothing+'.'),table);
}
