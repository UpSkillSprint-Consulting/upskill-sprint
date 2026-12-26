// Results taken out of the project stay here until the project closes, so a removal can be undone.
const SHOWN=15000;

/**
 * hosts: group (the "Removed" section of the project list), heading and list inside it, and notice (a live region over the workspace).
 * restore(entry) puts a result back and returns true, or returns the reason it cannot.
 */
export function createRemovedResults({document,hosts:{group,heading,list,notice},restore}){
 let entries=[],timer;
 const browser=document.defaultView;
 const el=(tag,text,className)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(className)node.className=className;return node;};
 const button=(text,label,action)=>{const node=el('button',text);node.type='button';node.setAttribute('aria-label',label);node.addEventListener('click',action);return node;};
 function hide(){browser.clearTimeout(timer);notice.replaceChildren();notice.hidden=true;}
 function wait(){browser.clearTimeout(timer);timer=browser.setTimeout(hide,SHOWN);}
 function undo(entry){
  if(!entries.includes(entry))return;
  const answer=restore(entry);
  if(answer!==true){announce(answer);return;}
  entries=entries.filter(item=>item!==entry);
  hide();render();
 }
 function announce(text,entry){
  notice.replaceChildren(el('span',text),...(entry?[button('Undo','Undo removing '+entry.title,()=>undo(entry))]:[]),button('×','Dismiss message',hide));
  notice.hidden=false;wait();
 }
 // The message waits while it is being used.
 for(const type of ['pointerenter','focusin'])notice.addEventListener(type,()=>browser.clearTimeout(timer));
 for(const type of ['pointerleave','focusout'])notice.addEventListener(type,()=>{if(!notice.hidden)wait();});
 function render(){
  group.hidden=!entries.length;
  heading.textContent='Removed ('+entries.length+')';
  list.replaceChildren(...entries.map(entry=>{
   const item=el('li',undefined,'pp-removed-item');
   item.append(el('span',entry.title),button('Restore','Restore '+entry.title,()=>undo(entry)));
   return item;
  }));
 }
 hide();render();
 return {
  /** Newest first. Older removals are let go once there are more than a project can hold. */
  add(entry,most){entries=[entry,...entries].slice(0,most);render();announce('Removed "'+entry.title+'".',entry);},
  /** Forgets the entries that can no longer come back, such as those of a deleted worksheet. */
  keep(test){const left=entries.filter(test);if(left.length===entries.length)return;entries=left;hide();render();},
  clear(){entries=[];hide();render();},
 };
}
