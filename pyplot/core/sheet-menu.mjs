// The windows behind the column and row menus: an Excel-style filter, Replace and Clean. They sit in one floating panel.
import {FILTER_OPERATORS,filterKey} from './row-filter.mjs';
import {CLEAN_FILLS,cleanOptions,describeClean} from './column-clean.mjs';
import {quickStatRows} from './column-stats.mjs';
import {TYPED_NUMBER} from './sheet-size.mjs';

// The commands of a column or row heading, in menu order. `null` is a line between groups.
export const sheetCommands=(axis,plural=axis)=>[
 ...(axis==='column'?[['sort-asc','Sort smallest to largest (A to Z)'],['sort-desc','Sort largest to smallest (Z to A)'],['filter','Filter…'],null,['stats','Quick stats ▸'],['clean','Clean ▸'],null]:[]),
 ['duplicate','Duplicate '+plural],['replace','Replace…'],['clear','Clear contents'],['delete','Delete '+plural],
];
// What Clean ▸ offers. It takes the place of the list it was opened from.
export const CLEAN_COMMANDS=[['missing','Replace missing / NA…'],['winsorize','Winsorize…'],['truncate','Truncate…']];
export const EMPTY_HEADING='Type or paste data here first.';

// Shows the menu beside a point and keeps it on screen.
export function placeMenu(document,menu,place){
 menu.hidden=false;if(!menu.matches(':popover-open'))menu.showPopover();
 const box=menu.getBoundingClientRect(),view=document.defaultView;
 menu.style.left=Math.max(4,Math.min(place.x,view.innerWidth-box.width-4))+'px';
 menu.style.top=Math.max(4,Math.min(place.y,view.innerHeight-box.height-4))+'px';
}
// The numbers of a column, beside its menu item. Pointing at the item, moving to it with the arrow keys or tapping it shows them.
export function createStatsFlyout(document,menu){
 let box=null,item=null,stop=null;
 function hide(){
  item?.removeAttribute('aria-describedby');item?.removeAttribute('data-open');box?.remove();box=item=null;
 }
 // To the right of the menu, or the left. Without room for either, as on a phone, it opens inside the menu.
 function put(place){
  box.classList.remove('pp-inline');box.style.left=box.style.top='0px';
  const own=box.getBoundingClientRect(),list=menu.getBoundingClientRect(),at=item.getBoundingClientRect(),view=document.defaultView;
  const left=list.right+4+own.width<=view.innerWidth-4?list.right+4:list.left-4-own.width;
  if(left<4){box.classList.add('pp-inline');placeMenu(document,menu,place);box.scrollIntoView?.({block:'nearest'});return;}
  box.style.left=left+'px';box.style.top=Math.max(4,Math.min(at.top,view.innerHeight-own.height-4))+'px';
 }
 const other=event=>{const next=event.target.closest?.('button');if(box&&next&&next!==item)hide();};
 menu.addEventListener('pointerover',other);menu.addEventListener('focusin',other);
 menu.addEventListener('toggle',event=>{if(event.newState==='closed'){hide();stop?.abort();stop=null;}});
 return {async show({button,title,place,store,load}){
  if(item===button&&box?.isConnected)return;
  hide();
  const mine=box=document.createElement('div'),heading=document.createElement('strong'),body=document.createElement('p');
  item=button;box.className='pp-quick-stats';box.id='pp-quick-stats';box.setAttribute('role','status');
  heading.textContent=title;body.textContent='Working it out…';box.append(heading,body);
  button.setAttribute('aria-describedby',box.id);button.dataset.open='';button.after(box);put(place);
  try{
   stop??=new AbortController();
   const stats=await (store.stats??=load(stop.signal));
   if(box!==mine)return;
   const table=document.createElement('table');
   for(const [name,text] of quickStatRows(stats)){const row=table.insertRow(),head=document.createElement('th');head.scope='row';head.textContent=name;row.append(head);row.insertCell().textContent=text;}
   body.textContent=[stats.n?'':'This column has no numbers.',stats.shown<stats.rows?'Filter on: '+stats.shown.toLocaleString('en')+' of '+stats.rows.toLocaleString('en')+' rows.':''].filter(Boolean).join(' ');
   heading.after(table);
  }catch(error){store.stats=null;if(box!==mine)return;body.textContent=error?.message??'The numbers could not be worked out.';}
  put(place);
 }};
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
 // `preview(clean,signal)` returns what a Clean would do. `names` are the columns the worksheet has.
 function clean({name,method,column,names,preview,apply,place,trigger}){
  const form=node('form',null,'pp-sheet-clean'),missing=method==='missing',taken=new Set(names.map(item=>item.trim().toLowerCase()));
  const check=(text,label,on)=>{const box=input(label??text,'checkbox'),row=field('',box);row.className='pp-sheet-value';row.append(text);box.checked=on;return {box,row};};
  const radio=(group,text,on)=>{const box=input(text,'radio'),row=field('',box);box.name='pp-clean-'+group;box.checked=on;row.className='pp-sheet-value';row.append(text);return {box,row};};
  const group=(title,...items)=>{const set=node('fieldset');set.append(node('legend',title),...items);return set;};
  const number=label=>{const item=input(label);item.inputMode='decimal';item.maxLength=40;return item;};
  const read=(box,label)=>{
   const text=box.value.trim();
   if(!text)return null;
   if(!TYPED_NUMBER.test(text)||!Number.isFinite(Number(text)))throw Object.assign(new Error('Enter '+label+' as a number.'),{box});
   return Number(text);
  };
  let request;
  if(missing){
   const blank=check('Blank cells',null,true),na=check('NA, N/A, #N/A or NaN',null,true),other=check('Other text:','Other text',false),texts=input('Other texts that mean missing'),fill=node('select'),custom=number('Custom number');
   texts.placeholder='For example -, ?';other.row.className+=' pp-clean-other';
   const extra=node('div',null,'pp-clean-pair');extra.append(other.row,texts);
   for(const [id,label] of CLEAN_FILLS){const option=node('option',label);option.value=id;fill.append(option);}
   const customLabel=field('Number',custom),showCustom=()=>{customLabel.hidden=fill.value!=='custom';};
   texts.addEventListener('input',()=>{other.box.checked=Boolean(texts.value.trim());});
   other.box.addEventListener('change',()=>{if(other.box.checked)texts.focus();});
   fill.addEventListener('change',()=>{showCustom();put();if(fill.value==='custom')custom.focus();});showCustom();
   form.append(group('Count as missing',blank.row,na.row,extra),field('Replace with',fill),customLabel);
   request=()=>{
    const list=other.box.checked?texts.value.split(',').map(text=>text.trim()).filter(Boolean):[];
    if(other.box.checked&&!list.length)throw Object.assign(new Error('Enter the other text that means missing.'),{box:texts});
    const value=fill.value==='custom'?read(custom,'the number'):undefined;
    if(value===null)throw Object.assign(new Error('Enter the number to use.'),{box:custom});
    return {method,blank:blank.box.checked,na:na.box.checked,other:list,fill:fill.value,...(value===undefined?{}:{custom:value})};
   };
  }else{
   const percent=radio('by','Percentiles',true),actual=radio('by','Actual values',false),lower=number('Lower limit'),upper=number('Upper limit'),pair=node('div',null,'pp-clean-pair');
   lower.value='5';upper.value='95';pair.append(field('Lower',lower),field('Upper',upper));
   const reset=()=>{[lower.value,upper.value]=percent.box.checked?['5','95']:['',''];if(actual.box.checked)lower.focus();};
   percent.box.addEventListener('change',reset);actual.box.addEventListener('change',reset);
   form.append(node('p',method==='winsorize'?'Values outside the limits are pulled back to the limit. Every row keeps a value.':'Values outside the limits are removed and their cells left blank, so n drops. This does not shorten decimals.'),
    group('Limits',percent.row,actual.row,pair,node('p','Leave one side empty to limit only the other. Percentiles match Excel’s PERCENTILE.INC.')));
   request=()=>({method,by:percent.box.checked?'percentile':'value',lower:read(lower,'the lower limit'),upper:read(upper,'the upper limit')});
  }
  let free=column.slice(0,4000)+' clean';
  for(let number=2;taken.has(free.trim().toLowerCase());number++)free=column.slice(0,4000)+' clean '+number;
  const fresh=radio('to','A new column',true),same=radio('to','This column',false),title=input('Name of the new column'),target=node('div',null,'pp-clean-pair');
  title.value=free;target.append(fresh.row,title);
  const showTitle=()=>{title.disabled=same.box.checked;};fresh.box.addEventListener('change',showTitle);same.box.addEventListener('change',showTitle);
  const colour=check('Colour the cells that change',null,true),shown=node('p',null,'pp-clean-preview'),error=node('p');
  shown.setAttribute('role','status');error.setAttribute('role','alert');
  const ok=button('OK','submit'),cancel=button('Cancel'),actions=node('div',null,'pp-sheet-panel-actions');actions.append(ok,cancel);
  form.append(group('Put the result in',target,same.row),colour.row,shown,error,actions);
  let timer=null,wanted=null;
  async function look(){
   const mine=++ticket;abort?.abort();abort=new AbortController();wanted=null;ok.disabled=true;error.textContent='';
   try{
    const next=request();cleanOptions(next);
    if(!shown.textContent)shown.textContent='Checking the column…';
    const result=await preview(next,abort.signal);
    if(mine!==ticket)return;
    wanted=next;shown.textContent=describeClean(result);ok.disabled=false;
   }catch(problem){if(mine!==ticket)return;shown.textContent='';error.textContent=problem?.message??'The preview could not be loaded.';}
   put();
  }
  const later=event=>{
   if([title,fresh.box,same.box,colour.box].includes(event.target))return;
   ok.disabled=true;ticket++;abort?.abort();clearTimeout(timer);
   timer=setTimeout(()=>{if(form.isConnected)void look();},event.type==='input'&&event.target.type==='text'?250:0);
  };
  form.addEventListener('input',later);form.addEventListener('change',event=>{if(event.target.type!=='text')later(event);});
  cancel.addEventListener('click',()=>close());
  form.addEventListener('submit',event=>{
   event.preventDefault();
   if(ok.disabled||!wanted)return;
   const as=title.value.trim();
   if(fresh.box.checked&&(!as||taken.has(as.toLowerCase()))){error.textContent=as?'This worksheet already has a column named '+as+'.':'Name the new column.';put();title.focus();return;}
   const done={clean:wanted,colour:colour.box.checked,...(fresh.box.checked?{name:as}:{})};
   close();apply(done);
  });
  show((missing?'Replace missing in ':method==='winsorize'?'Winsorize ':'Truncate ')+name,form,place,trigger);
  form.querySelector(missing?'select':'input[type=text]').focus();
  return look();
 }
 return Object.freeze({filter,replace,clean,close,root});
}
