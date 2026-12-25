// The windows behind the column and row menus: an Excel-style filter, and Replace. Both sit in one floating panel.
import {FILTER_OPERATORS,filterKey} from './row-filter.mjs';

// The commands of a column or row heading, in menu order. `null` is a line between groups.
export const sheetCommands=(axis,plural=axis)=>[
 ...(axis==='column'?[['sort-asc','Sort smallest to largest (A to Z)'],['sort-desc','Sort largest to smallest (Z to A)'],['filter','Filter…'],null]:[]),
 ['duplicate','Duplicate '+plural],['replace','Replace…'],['clear','Clear contents'],['delete','Delete '+plural],
];
export const EMPTY_HEADING='Type or paste data here first.';

// Shows the menu beside a point and keeps it on screen.
export function placeMenu(document,menu,place){
 menu.hidden=false;if(!menu.matches(':popover-open'))menu.showPopover();
 const box=menu.getBoundingClientRect(),view=document.defaultView;
 menu.style.left=Math.max(4,Math.min(place.x,view.innerWidth-box.width-4))+'px';
 menu.style.top=Math.max(4,Math.min(place.y,view.innerHeight-box.height-4))+'px';
}
export function menuKeys(document,menu,event,close){
 const items=[...menu.querySelectorAll('button')].filter(item=>!item.hidden&&!item.disabled),index=items.indexOf(document.activeElement);
 const next={ArrowDown:index+1,ArrowUp:index-1,Home:0,End:items.length-1}[event.key];
 if(next!==undefined){event.preventDefault();items.at(next%items.length)?.focus();}
 else if(event.key==='Escape'){event.preventDefault();close();}
}

// The heading menu of the empty sheet. It has the same commands as the worksheet it becomes.
export function createEmptySheetMenu(document,host,run){
 const menu=document.createElement('div');
 menu.className='pp-worksheet-context';menu.setAttribute('popover','auto');menu.setAttribute('role','group');menu.hidden=true;
 menu.addEventListener('toggle',event=>{if(event.newState==='closed')menu.hidden=true;});
 let trigger=null;
 menu.addEventListener('keydown',event=>{event.stopPropagation();menuKeys(document,menu,event,()=>{menu.hidePopover();trigger?.focus?.({preventScroll:true});});});
 host.append(menu);
 return {open({axis,index,filled,place,from}){
  if(!menu.showPopover)return;
  trigger=from;menu.setAttribute('aria-label',axis==='column'?'Column actions':'Row actions');
  menu.replaceChildren(...sheetCommands(axis).map(item=>{
   if(!item)return document.createElement('hr');
   const control=document.createElement('button');control.type='button';control.textContent=item[1];control.disabled=!filled;
   control.addEventListener('click',()=>{menu.hidePopover();run({axis,index,id:item[0]});});
   return control;
  }));
  if(!filled){const note=document.createElement('p');note.textContent=EMPTY_HEADING;menu.append(note);}
  placeMenu(document,menu,place);menu.querySelector('button:not(:disabled)')?.focus();
 }};
}

export function createSheetPanels(document,host){
 const node=(tag,text,className)=>{const item=document.createElement(tag);if(text)item.textContent=text;if(className)item.className=className;return item;};
 const button=(text,type='button')=>{const item=node('button',text);item.type=type;return item;};
 const field=(text,control)=>{const label=node('label',text+' ');label.append(control);return label;};
 const input=(label,type='text')=>{const item=node('input');item.type=type;item.setAttribute('aria-label',label);if(type==='text')item.maxLength=4096;item.autocomplete='off';item.spellcheck=false;return item;};
 const root=node('div',null,'pp-sheet-panel');
 root.hidden=true;root.setAttribute('role','dialog');host.append(root);
 let back=null,ticket=0,abort=null,spot=null;
 // The window grows when the values arrive, so it is placed again to keep its buttons on screen.
 function put(){
  root.style.left=root.style.top='0px';
  const box=root.getBoundingClientRect(),view=document.defaultView;
  root.style.left=Math.max(4,Math.min(spot.x,view.innerWidth-box.width-4))+'px';
  root.style.top=Math.max(4,Math.min(spot.y,view.innerHeight-box.height-4))+'px';
 }
 function close(refocus=true){
  if(root.hidden)return;
  root.hidden=true;root.replaceChildren();ticket++;abort?.abort();abort=null;
  const target=back;back=null;
  if(refocus&&target?.isConnected)target.focus({preventScroll:true});
 }
 function show(title,content,place,trigger){
  close(false);back=trigger;
  const heading=node('h3',title);heading.id='pp-sheet-panel-title';root.setAttribute('aria-labelledby',heading.id);
  root.append(heading,content);root.hidden=false;spot=place;put();
 }
 root.addEventListener('keydown',event=>{
  event.stopPropagation();
  if(event.key==='Escape'){event.preventDefault();close();return;}
  if(event.key!=='Tab')return;
  const items=[...root.querySelectorAll('button,input,select')].filter(item=>!item.disabled&&!item.closest('[hidden]')),first=items[0],last=items.at(-1);
  if(event.shiftKey?document.activeElement===first:document.activeElement===last){event.preventDefault();(event.shiftKey?last:first).focus();}
 });
 document.addEventListener('pointerdown',event=>{if(!root.hidden&&!root.contains(event.target))close(false);},true);

 // `load(search,signal)` returns the values of the column. `entry` is the filter it has now.
 function filter({name,entry,load,apply,clear,place,trigger}){
  const form=node('form'),search=input('Search values'),list=node('div',null,'pp-sheet-values'),note=node('p'),error=node('p');
  const all=input('Select all','checkbox'),allLabel=field('',all);allLabel.append('(Select all)');allLabel.className='pp-sheet-value';
  const operator=node('select'),value=input('Value'),second=input('And'),and=node('span','and');
  operator.setAttribute('aria-label','Condition');
  for(const [id,label] of [['','No condition'],...FILTER_OPERATORS]){const option=node('option',label);option.value=id;operator.append(option);}
  search.placeholder='Search';note.setAttribute('role','status');error.setAttribute('role','alert');
  operator.value=entry?.condition?.operator??'';value.value=entry?.condition?.value??'';second.value=entry?.condition?.second??'';
  const showCondition=()=>{value.hidden=!operator.value;second.hidden=and.hidden=operator.value!=='between';};
  operator.addEventListener('change',()=>{showCondition();put();if(operator.value)value.focus();});showCondition();
  const condition=node('fieldset');condition.append(node('legend','Show rows where the value'),operator,value,and,second);
  const ok=button('OK','submit'),remove=button('Clear filter'),cancel=button('Cancel'),actions=node('div',null,'pp-sheet-panel-actions');
  ok.disabled=true;remove.disabled=!entry;actions.append(ok,remove,cancel);
  form.append(search,allLabel,list,note,condition,error,actions);
  // What is checked, by value key. `rest` says how values that are not listed count.
  const chosen=entry?.values,keys=new Set(chosen?.items.map(filterKey)),before=key=>!chosen||keys.has(key)===(chosen.mode==='keep');
  const state=new Map();
  let items=[],searched='',truncated=false;
  const checked=key=>state.get(key)??before(key);
  const showAll=()=>{const on=items.filter(({key})=>checked(key)).length;all.checked=items.length>0&&on===items.length;all.indeterminate=on>0&&on<items.length;};
  function draw(){
   list.replaceChildren(...items.map(({key,label,count})=>{
    const box=input(label,'checkbox'),row=field('',box);
    row.className='pp-sheet-value';box.checked=checked(key);box.setAttribute('aria-label',label+', '+count.toLocaleString('en')+(count===1?' row':' rows'));
    row.append(node('span',label),node('small',count.toLocaleString('en')));
    box.addEventListener('change',()=>{state.set(key,box.checked);showAll();});
    return row;
   }));
   showAll();
  }
  all.addEventListener('change',()=>{for(const {key} of items)state.set(key,all.checked);draw();});
  async function find(){
   const mine=++ticket;abort?.abort();abort=new AbortController();
   note.textContent='Loading values…';ok.disabled=true;
   try{
    const result=await load(search.value.trim(),abort.signal);
    if(mine!==ticket)return;
    searched=search.value.trim();truncated=result.more;
    items=result.items.map(({value,label,count})=>({key:filterKey(value),value,label,count}));
    if(result.blanks&&(!searched||'(blanks)'.includes(searched.toLowerCase())))items.push({key:'blank',value:null,label:'(Blanks)',count:result.blanks});
    // As in Excel, a search looks for the rows to keep, so what it finds starts checked.
    if(searched)for(const {key} of items)state.set(key,true);
    draw();ok.disabled=false;
    if(!searched)put();
    note.textContent=!items.length?'No values found.':truncated?'Only the first '+result.items.length.toLocaleString('en')+' values are listed. Search, or use a condition.':'';
   }catch(problem){if(mine===ticket)note.textContent=problem?.message??'The values could not be loaded.';}
  }
  let timer=null;
  search.addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(find,250);});
  search.addEventListener('keydown',event=>{if(event.key==='Enter'&&search.value.trim()!==searched){event.preventDefault();clearTimeout(timer);void find();}});
  cancel.addEventListener('click',()=>close());
  remove.addEventListener('click',()=>{close();clear();});
  form.addEventListener('submit',event=>{
   event.preventDefault();error.textContent='';
   if(ok.disabled)return;
   if(operator.value&&(!value.value.trim()||operator.value==='between'&&!second.value.trim())){error.textContent='Enter a value for the condition.';value.focus();return;}
   const on=items.filter(({key})=>checked(key)),off=items.filter(({key})=>!checked(key));
   let values;
   // After a search only the values it found can be kept. Otherwise the shorter list is stored, which also decides what
   // happens to a value typed later: it shows when a few values were hidden, and stays hidden when a few were kept.
   if(searched||off.length){
    if(!on.length){error.textContent='Check at least one value.';return;}
    values=searched||truncated&&on.length<off.length||!truncated&&on.length<=off.length?{mode:'keep',items:on.map(({value})=>value)}:{mode:'hide',items:off.map(({value})=>value)};
   }
   const test=operator.value?{operator:operator.value,value:value.value.trim(),...(operator.value==='between'?{second:second.value.trim()}:{})}:undefined;
   close();
   if(values||test)apply({values,condition:test});else if(entry)clear();
  });
  show('Filter '+name,form,place,trigger);
  search.focus();return find();
 }

 function replace({name,apply,place,trigger}){
  const form=node('form'),find=input('Find what'),next=input('Replace with'),whole=input('Match entire cell','checkbox'),match=input('Match case','checkbox');
  const error=node('p'),ok=button('Replace all','submit'),cancel=button('Cancel'),actions=node('div',null,'pp-sheet-panel-actions');
  error.setAttribute('role','alert');actions.append(ok,cancel);
  const wholeLabel=field('',whole),matchLabel=field('',match);
  wholeLabel.append('Match entire cell contents');matchLabel.append('Match case');wholeLabel.className=matchLabel.className='pp-sheet-value';
  form.append(field('Find what',find),field('Replace with',next),wholeLabel,matchLabel,node('p','Leave “Replace with” empty to clear what is found. To fill blank cells, leave “Find what” empty and match the entire cell.'),error,actions);
  cancel.addEventListener('click',()=>close());
  form.addEventListener('submit',event=>{
   event.preventDefault();
   if(!find.value&&!whole.checked){error.textContent='Enter the text to find.';find.focus();return;}
   const request={find:find.value,replace:next.value,whole:whole.checked,matchCase:match.checked};
   close();apply(request);
  });
  show('Replace in '+name,form,place,trigger);find.focus();
 }
 return Object.freeze({filter,replace,close,root});
}
