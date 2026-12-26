// The columns selected by their worksheet headings fill the matching fields when a setup window opens.
// Numbers go to the measurement fields and other columns to the grouping fields. Earlier entries match first.
const MEASUREMENTS=[/^(Measurements?( \d+)?|Defect counts|Defective counts|Series columns|Samples?|Responses?|Sample [12]|[XYZ] measurement|First variable|Value columns?|Left value column|Right value column)( \(.*\))?$/];
const GROUPS=[/^(Sample IDs|Factor|First factor|Second factor|Category column|Defect category|Split by)$/,/^(Group by|Then by)( \(.*\))?$/,/^(Color pairs by|Category|Series) \(optional\)$/,/^Subgroup (ID|column)$/];
const ANY=[/^First variable$/];
const DATES=[/^(X measurement|First variable)$/];
const NUMBERED=/^Measurement \d+$/;

const labelOf=input=>(input.getAttribute('aria-label')||[...input.closest('label')?.childNodes??[]].filter(node=>node!==input).map(node=>node.textContent).join('')).trim();

/** Puts the columns into the setup inside root and reports the change to it, as if they had been chosen by hand. */
export function fillSelectedColumns(root,columns){
 const {Event}=root.ownerDocument.defaultView;
 const shown=input=>{
  if(input.disabled)return false;
  for(let node=input;node&&node!==root;node=node.parentElement)if(node.hidden)return false;
  return true;
 };
 const fields=patterns=>{
  const inputs=[...root.querySelectorAll('select')].filter(shown);
  return patterns.flatMap(pattern=>inputs.filter(input=>pattern.test(labelOf(input))));
 };
 const offers=(input,id)=>[...input.options].some(option=>option.value===id&&!option.disabled);
 const tell=input=>{for(const type of ['input','change'])input.dispatchEvent(new Event(type,{bubbles:true}));};
 const numbers=columns.filter(({type})=>type==='number').map(({id})=>id);
 const dates=columns.filter(({type})=>type==='date'||type==='datetime').map(({id})=>id);
 const groups=columns.map(({id})=>id).filter(id=>!numbers.includes(id)&&!dates.includes(id));

 // Two or more measurements alone mean one sample in each column. A grouping column needs an arrangement that uses one.
 const arrangement=[...root.querySelectorAll('select')].find(input=>shown(input)&&labelOf(input)==='Data arrangement');
 if(arrangement){
  const summary=arrangement.value==='summary',wanted=groups.length&&!fields(GROUPS).length?'category':numbers.length>1&&!groups.length?'columns':summary&&numbers.length?arrangement.options[0].value:arrangement.value;
  if(arrangement.value!==wanted&&offers(arrangement,wanted)){arrangement.value=wanted;tell(arrangement);}
 }

 // Matrix charts list their variables as checkboxes and redraw the list after each change.
 if(numbers.length){
  const boxes=()=>[...root.querySelectorAll('input[type=checkbox][data-column]')];
  const listed=numbers.filter(id=>boxes().some(box=>box.dataset.column===id));
  if(listed.length){
   for(const id of boxes().filter(box=>box.checked).map(box=>box.dataset.column))boxes().find(box=>box.dataset.column===id)?.click();
   for(const id of listed)boxes().find(box=>box.dataset.column===id&&!box.disabled)?.click();
  }
 }

 function place(ids,patterns,order=inputs=>inputs){
  const used=new Set();
  for(const id of ids){
   // Look again each time: choosing a column can show another field.
   const open=order(fields(patterns)).filter(input=>!used.has(input));
   const input=open.find(field=>offers(field,id));
   if(!input)continue;
   used.add(input);
   if(input.multiple){
    const together=ids.filter(key=>offers(input,key));
    for(const option of input.options)option.selected=together.includes(option.value);
    tell(input);
    return;
   }
   // A column already used by a neighboring field trades places with the new one.
   const twin=open.find(field=>field!==input&&!field.multiple&&field.value===id),before=input.value;
   input.value=id;
   if(twin){twin.value=before;if(twin.value!==before)twin.value='';}
   tell(input);
   if(twin)tell(twin);
  }
  // Measurements left from an earlier chart would join this one unnoticed.
  if([...used].some(input=>NUMBERED.test(labelOf(input))))for(const input of fields(patterns)){
   if(!used.has(input)&&NUMBERED.test(labelOf(input))&&input.value){input.value='';tell(input);}
  }
 }
 // One measurement belongs on the Y axis. Two or more go X, Y, Z.
 place(numbers,MEASUREMENTS,numbers.length>1?undefined:inputs=>[...inputs].sort((a,b)=>labelOf(b).startsWith('Y ')-labelOf(a).startsWith('Y ')));
 place(dates,DATES);
 place(groups,GROUPS);
 // The statistical profile describes any kind of column.
 if(!numbers.length&&!dates.length)place(groups,ANY);
}

/** Fills a setup once for each new selection, so later choices in its window are kept. */
export function createSelectedColumns(getSelection){
 const filled=new WeakMap();
 return root=>{
  const selection=getSelection();
  if(!root||!selection?.columns.length||filled.get(root)===selection.key)return;
  filled.set(root,selection.key);
  fillSelectedColumns(root,selection.columns);
 };
}
