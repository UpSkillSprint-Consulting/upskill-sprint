export function createUChartStageSettings(document,parent,onPreview,{name='U Chart',proportion=false}={}){
 const node=(tag,text)=>Object.assign(document.createElement(tag),text===undefined?{}:{textContent:text});
 const button=label=>Object.assign(node('button',label),{type:'button'});
 const region=node('div'),scroll=node('div'),table=node('table'),body=node('tbody');
 const preview=button('Load stages from worksheet'),add=button('Add stage override');
 const worksheetHint=node('p','Load stages to see the rates from the selected worksheet column.');
 const head=node('thead'),headRow=node('tr');
 for(const heading of ['Stage','Start row','Rate source','Historical rate','Actions'])
  headRow.append(Object.assign(node('th',heading),{scope:'col'}));
 head.append(headRow);
 table.setAttribute('aria-label',name+' stage settings');
 table.append(head,body);
 region.className='pp-u-stage-settings';
 scroll.className='pp-table-scroll';
 scroll.append(table);
 region.append(node('p','Load stage boundaries using the current data settings. Set a rate for one occurrence by using its start row. A blank start row targets all occurrences of that stage.'),preview,add,worksheetHint,scroll);
 parent.append(region);
 let rows=[],busy=false,fromColumn=false,visible=false;

 function addRow({stage='',startRow='',mean=null,estimate=false,detected=false,columnMean}={}){
  const index=rows.length+1,tr=node('tr');
  const field=(label,type,value)=>{
   const input=Object.assign(node('input'),{type,value:value??''});
   input.setAttribute('aria-label',label+' '+index);
   return input;
  };
  const label=field('Stage label','text',stage),start=field('Stage start row','number',startRow);
  start.min=1;start.step=1;
  const source=node('select');
  source.setAttribute('aria-label','Stage rate source '+index);
  for(const [key,text] of [['default','Use chart default'],['estimate','Estimate from stage'],['historical','Enter historical rate']])
   source.append(new document.defaultView.Option(text,key));
  source.value=estimate?'estimate':mean===null?'default':'historical';
  const rate=field('Stage historical rate','number',mean);
  rate.min=0;rate.step='any';
  if(proportion)rate.max=1;
  const worksheetSource=node('span');
  const worksheetRate=node('span');
  const remove=button('Remove');
  remove.setAttribute('aria-label','Remove stage override '+index);
  rows.push({tr,label,start,source,worksheetSource,worksheetRate,rate,remove,detected,columnMean});
  for(const control of [label,start,source,rate,remove]){
   const td=node('td');td.append(control);tr.append(td);
   if(control===source)td.append(worksheetSource);
   if(control===rate)td.append(worksheetRate);
  }
  source.addEventListener('change',syncRows);
  remove.addEventListener('click',()=>{
   const position=rows.findIndex(row=>row.remove===remove);
   replace(drafts().filter((_,i)=>i!==position));
  });
  body.append(tr);
 }
 function drafts(){
  return rows.map(({label,start,source,rate,detected,columnMean})=>({
   stage:label.value,startRow:start.value,mean:rate.value===''?null:rate.value,
   estimate:source.value==='estimate',historical:source.value==='historical',detected,columnMean,
  }));
 }
 function syncRows(){
  const inactive=busy||!visible;
  preview.disabled=inactive;
  add.disabled=inactive||fromColumn||rows.length>=100;
  worksheetHint.hidden=!fromColumn||rows.some(row=>row.columnMean!==undefined);
  for(const row of rows){
   const {tr,label,start,source,worksheetSource,worksheetRate,rate,remove,columnMean}=row;
   tr.hidden=fromColumn&&columnMean===undefined;
   for(const input of [label,start,source,remove])input.disabled=inactive||fromColumn;
   source.hidden=rate.hidden=remove.hidden=fromColumn;
   worksheetSource.hidden=worksheetRate.hidden=!fromColumn;
   worksheetSource.textContent=columnMean===null?'Estimate from stage':'Worksheet rate';
   worksheetRate.textContent=columnMean==null?'—':String(columnMean);
   rate.disabled=inactive||fromColumn||source.value!=='historical';
   rate.required=!rate.disabled;
  }
 }
 function replace(draft){
  body.replaceChildren();rows=[];
  for(const row of draft){
   addRow(row);
   if(row.historical)rows.at(-1).source.value='historical';
  }
  syncRows();
 }
 preview.addEventListener('click',onPreview);
 add.addEventListener('click',()=>{addRow();syncRows();rows.at(-1).label.focus();});
 return {
  replace,
  state(show,column,busyNow){
   visible=show;region.hidden=!show;fromColumn=column;busy=busyNow;syncRows();
  },
  invalidate(){
   for(const row of rows)row.columnMean=undefined;
   syncRows();
  },
  load(panels){
   const keyOf=(stage,start)=>JSON.stringify([stage,start===''?null:Number(start)]);
   const draft=drafts().filter(row=>!row.detected||row.estimate||row.historical);
   const detected=new Map();
   for(const {stages} of panels)for(const stage of stages){
    const key=keyOf(stage.label,stage.startRow);
    if(!detected.has(key))detected.set(key,{stage:stage.label,startRow:stage.startRow,detected:true,
     columnMean:stage.historicalMean?stage.i.center:null});
   }
   const editedKeys=new Set(draft.map(row=>keyOf(row.stage.trim(),row.startRow)));
   const current=draft.map(row=>({...row,columnMean:detected.get(keyOf(row.stage.trim(),row.startRow))?.columnMean}));
   const available=[...detected].filter(([key])=>!editedKeys.has(key)).map(([,row])=>row);
   replace([...current,...available.slice(0,100-current.length)]);
  },
  options(){
   return drafts().filter(row=>row.estimate||row.historical).map(({stage,startRow,mean,estimate})=>({
    stage:stage.trim(),...(startRow===''?{}:{startRow:Number(startRow)}),
    mean:mean===null||estimate?null:Number(mean),...(estimate?{estimate:true}:{}),
   }));
  },
 };
}
