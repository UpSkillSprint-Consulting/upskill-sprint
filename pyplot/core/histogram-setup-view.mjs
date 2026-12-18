import {isHistogramCategory,MAX_HISTOGRAM_GROUPS} from './histogram-groups.mjs';
import {isScatterMeasurement} from './scatter-design.mjs';
import {HISTOGRAM_FIT_CHOICES} from './histogram-distribution-fit.mjs';
import {HISTOGRAM_SCALES} from './histogram-scale.mjs';

export function createHistogramSetup({document,form,search,changed}){
 const element=(tag,text)=>{const item=document.createElement(tag);if(text)item.textContent=text;return item;};
 function select(parent,label,choices){
  const field=element('label',label+' '),input=element('select');
  input.setAttribute('aria-label',label);
  for(const [value,name] of choices)input.append(new document.defaultView.Option(name,value));
  field.append(input);parent.append(field);
  return input;
 }
 const root=element('div');
 root.className='pp-histogram-setup';
 const layout=select(root,'Data layout',[['single','Single measurement'],['columns','Groups in separate columns'],['category','Values and group labels']]);
 const category=select(root,'Group column',[]);
 const columns=element('fieldset');
 columns.append(element('legend','Measurement columns'));
 const list=element('div'),hint=element('p');
 list.className='pp-histogram-columns';
 hint.className='pp-note';hint.setAttribute('aria-live','polite');
 columns.append(list,hint);root.append(columns);
 const scale=select(root,'Histogram scale',HISTOGRAM_SCALES);
 const display=select(root,'Bar arrangement',[['side-by-side','Side by side'],['overlay','Overlay']]);
 const fit=select(root,'Distribution fit',HISTOGRAM_FIT_CHOICES);
 const fitHint=element('p','Auto compares supported distributions by AICc for each group using the original measurements.');
 fitHint.className='pp-note';
 root.append(fitHint);
 form.prepend(root);
 let selected=new Set(),dataset=null;
 const columnLabel=column=>column.name+(column.unit?' ('+column.unit+')':'');
 const note=()=>{hint.textContent=selected.size+' selected. Choose 2–'+MAX_HISTOGRAM_GROUPS+' measurements with the same units.';};
 function showColumns(){
  const filter=search.value.trim().toLocaleLowerCase();
  const choices=(dataset?.columns??[]).filter(isScatterMeasurement).filter(column=>
   selected.has(column.id)||columnLabel(column).toLocaleLowerCase().includes(filter));
  const visible=new Set(choices.slice(0,60).map(column=>column.id));
  list.replaceChildren(...choices.filter(column=>visible.has(column.id)||selected.has(column.id)).map(column=>{
   const label=element('label'),check=element('input');
   check.type='checkbox';check.checked=selected.has(column.id);
   check.addEventListener('change',()=>{
    if(check.checked&&selected.size>=MAX_HISTOGRAM_GROUPS){check.checked=false;return;}
    if(check.checked)selected.add(column.id);
    else selected.delete(column.id);
    note();changed();
   });
   label.append(check,document.createTextNode(' '+columnLabel(column)));
   return label;
  }));
  note();
 }
 function adopt(next){
  if(dataset?.id!==next?.id)selected.clear();
  dataset=next;
  const available=dataset?.columns??[];
  selected=new Set([...selected].filter(id=>available.some(column=>column.id===id&&isScatterMeasurement(column))));
  const previous=category.value;
  category.replaceChildren(new document.defaultView.Option('Choose a group column',''),...available.filter(isHistogramCategory)
   .map(column=>new document.defaultView.Option(columnLabel(column),column.id)));
  if(available.some(column=>column.id===previous&&isHistogramCategory(column)))category.value=previous;
  if(layout.value==='columns')showColumns();
 }
 function update(histogram,busy=false){
  root.hidden=!histogram;
  columns.hidden=layout.value!=='columns';
  category.parentElement.hidden=layout.value!=='category';
  display.parentElement.hidden=layout.value==='single';
  fitHint.hidden=fit.value!=='auto';
  columns.disabled=layout.disabled=category.disabled=scale.disabled=display.disabled=fit.disabled=busy;
 }
 layout.addEventListener('change',()=>{if(layout.value==='columns')showColumns();changed();});
 for(const input of [category,scale,display])input.addEventListener('change',changed);
 fit.addEventListener('change',()=>{fitHint.hidden=fit.value!=='auto';changed();});
 search.addEventListener('input',()=>{if(layout.value==='columns')showColumns();});
 return {
  adopt,update,
  mode:()=>layout.value,
  ready:valueId=>layout.value==='columns'?selected.size>=2:!!valueId&&
    (layout.value==='single'||!!category.value&&category.value!==valueId),
  focus:first=>(layout.value==='columns'?list.querySelector('input')??layout:first).focus(),
  capture(){
   const grouping=layout.value==='columns'?{kind:'columns',columnIds:[...selected]}:
     layout.value==='category'?{kind:'category',columnId:category.value}:undefined;
   return {scale:scale.value,display:display.value,...(fit.value==='none'?{}:{fit:fit.value}),...(grouping?{grouping}:{})};
  },
  load(options={}){
   layout.value=options.grouping?.kind??'single';
   selected=new Set(options.grouping?.columnIds??[]);
   category.value=options.grouping?.columnId??'';
   scale.value=options.scale??'count';
   display.value=options.display??'side-by-side';
   fit.value=options.fit??'none';
   if(layout.value==='columns')showColumns();
  },
 };
}
