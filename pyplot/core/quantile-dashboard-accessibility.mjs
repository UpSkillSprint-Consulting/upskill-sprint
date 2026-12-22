export function renderQuantilePanelData(document,host,figure,title,precision,{onRowSelect,linked,getLinkedRow}){
 const add=(parent,tag,text)=>{
  const node=document.createElement(tag);if(text!=null)node.textContent=text;parent.append(node);return node;
 };
 const details=add(host,'details');
 add(details,'summary','Chart data');
 details.addEventListener('toggle',()=>{
  if(!details.open||details.children.length>1)return;
  const controls=add(details,'div');
  controls.className='pp-quantile-dashboard-controls';
  const label=add(controls,'label','Data series ');
  const select=add(label,'select');
  select.setAttribute('aria-label',title+' data series');
  for(const [i,series] of figure.traces.entries())add(select,'option',(i+1)+'. '+series.name).value=i;
  const region=add(details,'div');region.className='pp-result-table-scroll';
  const table=add(region,'table');table.setAttribute('aria-label',title+' chart data');
  const head=add(add(table,'thead'),'tr');
  for(const name of [figure.xaxis.title.text,figure.yaxis.title.text,'Worksheet row'])add(head,'th',name).scope='col';
  const body=add(table,'tbody');
  const pages=add(details,'div');pages.className=controls.className;
  const prev=add(pages,'button','Previous data points'),next=add(pages,'button','Next data points');
  prev.type=next.type='button';
  const status=add(pages,'span');status.setAttribute('role','status');
  const format=new Intl.NumberFormat(undefined,{maximumFractionDigits:precision});
  const text=value=>value==null?'—':typeof value==='number'?format.format(value):String(value);
  let offset=0;
  function display(){
   body.replaceChildren();
   const trace=figure.traces[Number(select.value)],length=trace.x.length;
   const end=Math.min(offset+25,length);
   for(let i=offset;i<end;i++){
    const tr=add(body,'tr');
    add(tr,'td',text(trace.x[i]));add(tr,'td',text(trace.y[i]));
    const point=trace.meta?.worksheetRows?trace.customdata?.[i]:null;
    const cell=add(tr,'td',point?.[0]?null:'—');
    if(point?.[0]){
     tr.dataset.quantileRowId=point[0];
     if(linked&&point[0]===getLinkedRow()){
      tr.classList.add('pp-quantile-linked-row');tr.setAttribute('aria-current','true');
     }
     if(linked){
      const link=add(cell,'button','Link row '+point[1]);link.type='button';
      link.addEventListener('click',()=>onRowSelect(point[0]));
     }else cell.textContent=point[1];
    }
   }
   prev.disabled=offset===0;next.disabled=end===length;
   status.textContent=length?'Points '+(offset+1)+'–'+end+' of '+length:'No points in this series.';
  }
  select.addEventListener('change',()=>{offset=0;display();});
  prev.addEventListener('click',()=>{offset-=25;display();});
  next.addEventListener('click',()=>{offset+=25;display();});
  display();
 });
}
