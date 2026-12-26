export function scatterSelectedPoints(sourceRows,selection){
 if(!selection.size)return null;
 const indices=[];
 sourceRows.forEach((row,index)=>{if(selection.has(row))indices.push(index);});
 return indices;
}

function readRanges(value){
 const parts=value.trim().split(',');
 if(parts.length>100)throw new Error('Enter up to 100 source row numbers or ranges.');
 return parts.map(part=>{
  const match=/^\s*([1-9]\d*)\s*(?:-\s*([1-9]\d*)\s*)?$/.exec(part);
  const first=Number(match?.[1]),last=Number(match?.[2]??first);
  if(!match||!Number.isSafeInteger(last)||!Number.isSafeInteger(first)||first>last){
   throw new Error('Enter source rows such as 1, 4, 7-9.');
  }
  return [first,last];
 });
}

export function createScatterSelection({document,plot,traces,selection,renderer,active,offset=0,onChange}){
 const element=(tag,text='')=>{const node=document.createElement(tag);node.textContent=text;return node;};
 const group=element('div');group.className='pp-point-selection';group.setAttribute('role','group');
 group.setAttribute('aria-label','Chart point selection');
 const label=element('label','Select displayed source rows ');
 const input=element('input');
 input.type='text';input.placeholder='1, 4, 7-9';input.maxLength=1600;label.append(input);
 const select=element('button','Select rows'),clear=element('button','Clear selection');
 select.type=clear.type='button';
 const status=element('p');status.setAttribute('role','status');
 const help=element('p','Drag a box on the chart or enter source rows from the worksheet.');
 group.dataset.ppCopy='skip';group.append(help,label,select,clear,status);
 plot.after(group);
 const displayed=new Set(traces.flatMap(trace=>trace.customdata.filter(Number.isInteger)));
 const traceIndices=traces.map((_,index)=>offset+index);
 let done=Promise.resolve();
 function announce(){
  clear.disabled=!selection.size;
  status.textContent=selection.size+' of '+displayed.size+' displayed points selected.';
 }
 function update(rows,clearBox=false){
  selection.clear();
  for(const row of rows)if(displayed.has(row))selection.add(row);
  announce();onChange?.();
  const points=traces.map(trace=>scatterSelectedPoints(trace.customdata,selection));
  done=done.then(async()=>{
   if(!active())return;
   if(clearBox&&plot.layout?.selections?.length)await renderer.relayout(plot,{selections:[]});
   if(active())await renderer.restyle(plot,{selectedpoints:points},traceIndices);
  }).catch(()=>{if(active())status.textContent='The chart could not update the selection.';});
 }
 select.addEventListener('click',()=>{
  try{
   const ranges=readRanges(input.value);
   const rows=[...displayed].filter(row=>ranges.some(([first,last])=>first<=row&&row<=last));
   if(!rows.length){status.textContent='None of those source rows are displayed on this chart.';return;}
   update(rows,true);
  }catch(error){status.textContent=error.message;}
 });
 input.addEventListener('keydown',event=>{
  if(event.key==='Enter'){event.preventDefault();select.click();}
 });
 clear.addEventListener('click',()=>{input.value='';input.focus();update([],true);});
 const selected=event=>{
  if(!Array.isArray(event?.points))return;
  input.value='';
  update(event.points.flatMap(point=>point.curveNumber>=offset&&point.curveNumber<offset+traces.length?
   [traces[point.curveNumber-offset]?.customdata[point.pointNumber]]:[]));
 };
 const deselected=()=>update([]);
 plot.on('plotly_selected',selected);
 plot.on('plotly_deselect',deselected);
 announce();
 return {
  settled:()=>done,
  rows:onlySelection=>[...(onlySelection?selection:displayed)],
  dispose(){
   plot.removeListener('plotly_selected',selected);
   plot.removeListener('plotly_deselect',deselected);
   group.remove();
  },
 };
}
