const labelFor=({primary,secondary})=>secondary?primary.label+' · '+secondary.label:primary.label;

export function boxPlotFigure(data,template,escape){
 const {boxes,unit,measurementLabel,categoryLabel}=data.result;
 const {orientation,points,connectMeans,showN,variableWidth}=data.request.options;
 const horizontal=orientation==='horizontal';
 const axes=(category,value)=>horizontal?{x:value,y:category}:{x:category,y:value};
 const primary=[...new Map(boxes.map(box=>[box.primary.key,box.primary])).values()];
 const secondary=[...new Map(boxes.map(box=>[box.secondary?.key,box.secondary])).values()];
 if(data.request.options.groupingColumnIds){
  const collator=new Intl.Collator('en',{numeric:true,sensitivity:'variant'});
  secondary.sort((a,b)=>{
   for(let i=0;i<a.path.length;i++){
    const order=collator.compare(a.path[i],b.path[i]);
    if(order)return order;
   }
   return a.key.localeCompare(b.key);
  });
 }
 const means=new Map(secondary.map(group=>[group?.key,new Map()]));
 const palette=template.layout.colorway;
 const lane=.78/secondary.length,maxN=Math.max(1,...boxes.map(box=>box.n));
 const legend=new Set(),traces=[];
 for(const item of boxes){
  const {box,n,marks}=item;
  const i=primary.findIndex(group=>group.key===item.primary.key);
  const j=secondary.findIndex(group=>group?.key===item.secondary?.key);
  const center=i+(j-(secondary.length-1)/2)*lane;
  const color=palette[(item.secondary?j:i)%palette.length];
  const width=lane*(points==='outside'?.48:.74)*(variableWidth?Math.sqrt(n/maxN):1);
  const name=escape(labelFor(item)),legendgroup='box-'+(item.secondary?.key??item.primary.key);
  const showlegend=!legend.has(legendgroup);legend.add(legendgroup);
  const left=center-width/2,right=center+width/2,cap=width/4;
  const stats=[['N',n],['Q1',box.q1],['Median',box.median],['Q3',box.q3],
   ['Lower whisker',box.lowerWhisker],['Upper whisker',box.upperWhisker]]
   .map(([label,value])=>label+': '+Number(value.toPrecision(7))).join('<br>');
  traces.push({type:'scatter',mode:'lines',...axes([left,right,right,left,left],[box.q1,box.q1,box.q3,box.q3,box.q1]),
   name:item.secondary?escape(item.secondary.label):name,legendgroup,showlegend,line:{color,width:1},
   fill:'toself',fillcolor:color,opacity:.44,hoveron:'fills',text:stats,hovertemplate:stats+'<extra>'+name+'</extra>'});
  traces.push({type:'scatter',mode:'lines',...axes(
   [center,center,null,center,center,null,center-cap,center+cap,null,center-cap,center+cap,null,left,right],
   [box.lowerWhisker,box.q1,null,box.q3,box.upperWhisker,null,box.lowerWhisker,box.lowerWhisker,
    null,box.upperWhisker,box.upperWhisker,null,box.median,box.median]),
   name,legendgroup,showlegend:false,line:{color,width:1.5},hoverinfo:'skip'});
  if(marks.length){
   const positions=marks.map(({row})=>{
    const jitter=(((row*97)%127)/126-.5);
    return center+(points==='outside'?lane*.35+jitter*lane*.13:points==='outliers'?0:jitter*width*.78);
   });
   const value=horizontal?'x':'y';
   traces.push({type:'scatter',mode:'markers',...axes(positions,marks.map(mark=>mark.value)),name,legendgroup,showlegend:false,
    marker:{color,size:5,opacity:.75},hovertext:marks.map(({row,fields})=>['Source row '+row,
     ...fields.map(([field,display])=>escape(field)+': '+escape(display))].join('<br>')),
    hovertemplate:'%{'+value+':.6~g}<br>%{hovertext}<extra>'+name+'</extra>'});
  }
  means.get(item.secondary?.key).set(i,{center,value:box.mean,color});
 }
 for(const group of secondary){
  const entries=means.get(group?.key);
  const lineColor=group?entries.values().next().value.color:template.layout.font.color;
  const label=group?'Mean · '+group.label:'Mean';
  const items=primary.map((_,i)=>entries.get(i));
  const meanTrace=({mode,items,color,legendgroup})=>({type:'scatter',mode,
   ...axes(items.map(item=>item?.center??null),items.map(item=>item?.value??null)),
   connectgaps:false,name:escape(label),showlegend:false,...(legendgroup?{legendgroup}:{}),
   marker:{symbol:'diamond',size:8,color,line:{color:template.layout.paper_bgcolor,width:1}},
   line:{color,width:2},hovertemplate:'Mean: %{'+(horizontal?'x':'y')+':.6~g}<extra>'+escape(group?.label??'')+'</extra>'});
  if(connectMeans)traces.push(meanTrace({mode:'lines',items,color:lineColor,...(group?{legendgroup:'box-'+group.key}:{})}));
  if(group)traces.push(meanTrace({mode:'markers',items,color:lineColor,legendgroup:'box-'+group.key}));
  else items.forEach((item,i)=>{if(item)traces.push(meanTrace({mode:'markers',items:[item],color:item.color,
   legendgroup:'box-'+primary[i].key}));});
 }
 const counts=new Map(primary.map(group=>[group.key,0]));
 for(const item of boxes)counts.set(item.primary.key,counts.get(item.primary.key)+item.n);
 const groupAxis={type:'linear',tickmode:'array',tickvals:primary.map((_,i)=>i),range:[-.52,primary.length-.48],
  ticktext:primary.map(group=>escape(group.label)+(showN?' (n='+counts.get(group.key)+')':''))};
 const valueAxis={type:'linear'};
 const label=measurementLabel??'Value';
 return {traces,horizontal,axes:axes(groupAxis,valueAxis),
  labels:axes(categoryLabel??'Group',unit?label+' ('+unit+')':label)};
}

export function renderBoxPlotSummary(document,data,host){
 const table=document.createElement('table');
 table.createCaption().textContent='Box Plot statistics';
 const headers=table.createTHead().insertRow();
 for(const label of ['Group','N','Mean','Q1','Median','Q3','Lower whisker','Upper whisker','Outliers']){
  const cell=document.createElement('th');cell.scope='col';cell.textContent=label;headers.append(cell);
 }
 const body=table.createTBody(),number=new Intl.NumberFormat(undefined,{maximumSignificantDigits:7});
 for(const item of data.result.boxes){
  const {box,n}=item;
  const row=body.insertRow();row.insertCell().textContent=labelFor(item);
  for(const value of [n,box.mean,box.q1,box.median,box.q3,box.lowerWhisker,box.upperWhisker,box.below+box.above])
   row.insertCell().textContent=number.format(value);
 }
 const details=document.createElement('p');
 const {included,excluded}=data.observations;
 const omitted=Object.values(excluded).reduce((total,count)=>total+count,0);
 const sampled=data.result.boxes.some(({n,box,marks})=>data.request.options.points!=='hidden'&&
  marks.length<(data.request.options.points==='outliers'?box.below+box.above:n));
 details.textContent=included+' measurements included. '+omitted+' excluded.'+
  (sampled?' A sample of observation points is drawn in large groups. Box statistics use all eligible measurements.':'');
 host.append(table,details);
}


export function boxPlotCsv(data){
 const text=value=>{
  const safe=/^\s*[=+@-]|^[\t\r\n]/.test(value)?"'"+value:value;
  return '"'+safe.replaceAll('"','""')+'"';
 };
 return ['group,subgroup,n,mean,q1,median,q3,lower_whisker,upper_whisker,outliers\r\n',
  ...data.result.boxes.map(({primary,secondary,n,box})=>[text(primary.label),text(secondary?.label??''),n,box.mean,
   box.q1,box.median,box.q3,box.lowerWhisker,box.upperWhisker,box.below+box.above].join(',')+'\r\n')];
}
