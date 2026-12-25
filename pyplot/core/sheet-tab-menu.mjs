// The right-click menu of a worksheet tab: rename it, or pick its color from a vertical list.
import {WORKSHEET_TAB_COLORS} from './worksheet-tab-colors.mjs';

export function createSheetTabMenu(document,{host,onRename,onColor,colorOf}){
 const node=(tag,text)=>{const item=document.createElement(tag);if(text)item.textContent=text;return item;};
 const item=(text,role='menuitem')=>{const control=node('button',text);control.type='button';control.tabIndex=-1;control.setAttribute('role',role);return control;};
 const root=node('div'),rename=item('Change sheet name'),color=item('Change color'),list=node('div');
 root.className='pp-sheet-tab-menu';root.hidden=true;root.setAttribute('role','menu');root.setAttribute('aria-label','Worksheet tab');
 list.className='pp-sheet-tab-colors';list.id='pp-sheet-tab-colors';list.setAttribute('role','group');list.setAttribute('aria-label','Color');
 color.setAttribute('aria-controls',list.id);
 root.append(rename,color,list);host.append(root);
 let tab=null,place=null;
 function position(){
  root.style.left=root.style.top='0px';
  const box=root.getBoundingClientRect(),view=document.documentElement;
  root.style.left=Math.max(4,Math.min(place.x,view.clientWidth-box.width-4))+'px';
  root.style.top=Math.max(4,Math.min(place.y,view.clientHeight-box.height-4))+'px';
 }
 function showColors(open){
  color.setAttribute('aria-expanded',String(open));list.hidden=!open;
  if(!open){list.replaceChildren();return;}
  const current=colorOf(tab);
  for(const {id,label,fill,retired} of [{id:'',label:'Default'},...WORKSHEET_TAB_COLORS]){
   if(retired&&id!==current)continue;
   const option=item('','menuitemradio'),swatch=node('span');
   option.dataset.color=id;option.setAttribute('aria-checked',String(id===current));
   swatch.className='pp-sheet-tab-swatch';if(fill)swatch.style.background=fill;
   option.append(swatch,label);
   option.addEventListener('click',()=>{const target=tab;close(true);onColor(target,id);});
   list.append(option);
  }
 }
 function close(refocus=false){
  if(root.hidden)return;
  const target=tab;
  root.hidden=true;tab=null;showColors(false);
  if(refocus&&target?.isConnected)target.focus();
 }
 function open(target,point){
  const box=target.getBoundingClientRect();
  tab=target;place=point??{x:box.left,y:box.bottom+2};
  showColors(false);root.hidden=false;position();rename.focus();
 }
 rename.addEventListener('click',()=>{const target=tab;close();onRename(target);});
 color.addEventListener('click',()=>{
  const opening=list.hidden;
  showColors(opening);position();
  if(opening)(list.querySelector('[aria-checked=true]')??list.firstElementChild).focus();
 });
 root.addEventListener('keydown',event=>{
  if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close(true);return;}
  if(event.key==='Tab'){close(true);return;}
  const items=[...root.querySelectorAll('button')],at=items.indexOf(document.activeElement);
  const next={ArrowDown:at+1,ArrowUp:at-1,Home:0,End:items.length-1}[event.key];
  if(next!==undefined){event.preventDefault();items[(next+items.length)%items.length].focus();}
 });
 root.addEventListener('contextmenu',event=>event.preventDefault());
 document.addEventListener('pointerdown',event=>{if(!root.contains(event.target))close();},true);
 document.defaultView.addEventListener('resize',()=>close());
 return Object.freeze({open,close,root,get tab(){return tab;}});
}

// Turns a tab into a text box. Enter or clicking elsewhere saves; Escape keeps the old name.
export function editTabName(document,tab,name,onSave){
 if(tab.hidden)return;
 const input=document.createElement('input');
 input.type='text';input.value=name;input.maxLength=200;input.className='pp-sheet-tab-name';input.setAttribute('aria-label','New name for '+name);
 input.style.inlineSize=Math.max(10,Math.min(32,name.length+3))+'ch';
 let open=true;
 const finish=(save,byKey)=>{
  if(!open)return;
  open=false;document.removeEventListener('pointerdown',outside,true);document.removeEventListener('focusin',keep,true);
  const next=input.value.trim();
  tab.hidden=false;input.remove();
  if(byKey)tab.focus();
  if(save&&next&&next!==name)onSave(next);
 };
 input.addEventListener('keydown',event=>{
  event.stopPropagation();
  if(event.key==='Enter'||event.key==='Escape'){event.preventDefault();finish(event.key==='Enter',true);}
  else if(event.key==='Tab')finish(true,true);
 });
 // The first click of a double-click opens the sheet, which then asks for the keyboard. Keep it until the person leaves.
 const outside=event=>{if(event.target!==input)finish(true,false);};
 const keep=event=>{if(event.target!==input)input.focus();};
 document.addEventListener('pointerdown',outside,true);document.addEventListener('focusin',keep,true);
 input.addEventListener('blur',()=>setTimeout(()=>{if(open&&input.isConnected)input.focus();else if(open)finish(false,false);}));
 tab.before(input);tab.hidden=true;input.focus();input.select();
}
