import {isScatterDate} from './scatter-design.mjs';
import {DEFAULT_FRAME_MS} from './scatter-frames.mjs';

export function createScatterPresentationView(document,field,category){
 const panel=document.createElement('details'),summary=document.createElement('summary');
 summary.textContent='Facets and animation';panel.append(summary);
 const facets=field('Facet by category','useFacets','checkbox',null,panel);
 const columns=field('Panels per row','facetColumns','number',null,panel);
 Object.assign(columns,{min:1,max:4,step:1,required:true});
 const time=field('Animation time column','frameColumn','',[],panel);
 const interval=field('Frame interval (UTC)','frameInterval','',
  [['exact','Each timestamp'],['day','Day'],['week','Week starting Monday'],['month','Month']],panel);
 const duration=field('Milliseconds per frame','frameMs','number',null,panel);
 Object.assign(duration,{min:250,max:5000,step:1,required:true});
 const hint=document.createElement('p');
 hint.textContent='Choose a grouping column to split the chart into category panels.';
 panel.append(hint);
 function sync(){
  const available=!panel.hidden;
  facets.disabled=!available||!category.value;
  hint.hidden=!facets.disabled;
  if(!category.value)facets.checked=false;
  columns.parentElement.hidden=columns.disabled=!available||!facets.checked;
  interval.parentElement.hidden=interval.disabled=!available||!time.value;
  duration.parentElement.hidden=duration.disabled=!available||!time.value;
 }
 category.addEventListener('change',sync);facets.addEventListener('change',sync);time.addEventListener('change',sync);
 return {
  panel,
  load(scatter,data,options,settings){
   panel.hidden=!scatter;
   const Option=document.defaultView.Option;
   time.replaceChildren(new Option('None',''),...(data?.worksheetColumns??[]).filter(isScatterDate)
    .map(column=>new Option(column.name,column.id)));
   time.value=options?.animation?.columnId??'';
   interval.value=options?.animation?.interval??'day';
   facets.checked=settings?.facetColumns!=null;
   columns.value=settings?.facetColumns??2;
   duration.value=settings?.frameMs??DEFAULT_FRAME_MS;
   sync();
  },
  isPresentation:()=>facets.checked||Boolean(time.value),
  requestOptions(){
   return time.value?{animation:{columnId:time.value,interval:interval.value}}:{};
  },
  formatting(){
   return facets.checked||time.value?{presentation:{facetColumns:facets.checked?columns.valueAsNumber:null,
    frameMs:time.value?duration.valueAsNumber:null}}:{};
  },
 };
}
