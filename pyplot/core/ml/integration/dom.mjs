// Small helpers for the ML result view. Text is always set as text, never as markup.
export function builder(document){
 const add=(parent,tag,text)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;parent.append(node);return node;};
 return {add,
  button(parent,text,action,label){const node=add(parent,'button',text);node.type='button';if(label)node.setAttribute('aria-label',label);node.addEventListener('click',action);return node;},
  /** Items beside each other, wrapping on a narrow screen. */
  row(parent,tag='div'){const node=add(parent,tag);Object.assign(node.style,{display:'flex',flexWrap:'wrap',gap:'.5rem 1.25rem',alignItems:'flex-end'});return node;},
  /** A labelled input. `choices` makes it a list of [value, name]. */
  field(parent,label,{type='text',choices=null,...rest}={}){
   const wrapper=add(parent,'label',label+' ');wrapper.className='pp-field';
   const input=add(wrapper,choices?'select':'input');input.setAttribute('aria-label',label);
   if(choices)for(const [value,name] of choices)add(input,'option',name).value=value;else input.type=type;
   Object.assign(input,rest);return input;
  },
  disclosure(parent,label){const details=add(parent,'details');add(details,'summary',label);return {details,body:add(details,'div')};},
  table(parent,caption,heads,rows){
   const table=add(parent,'table'),name=add(table,'caption',caption);name.style.textAlign='start';name.style.fontWeight='600';const head=add(add(table,'thead'),'tr');
   for(const text of heads){const cell=add(head,'th',text);cell.scope='col';cell.style.textAlign='start';}
   const body=add(table,'tbody');for(const row of rows){const line=add(body,'tr');for(const cell of row)add(line,'td',String(cell));}
   return table;
  }};
}
export const shown=value=>typeof value==='number'?String(Number(value.toPrecision(6))):value;
