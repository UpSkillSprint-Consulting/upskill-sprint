import {SCATTER_SYMBOLS} from './scatter-design.mjs';
import {HISTOGRAM_VIEWS,SCATTER_GROUP_VIEWS,usesGroupPanels} from './result-group-options.mjs';

export function createResultGroupControls({document,onView,onStyle}){
 const node=(tag,text)=>{const element=document.createElement(tag);if(text)element.textContent=text;return element;};
 const Option=document.defaultView.Option;
 function field(parent,label,type,options){
  const wrap=node('label',label+' '),input=node(options?'select':'input');
  input.setAttribute('aria-label',label);
  if(options)input.append(...options.map(([value,name])=>new Option(name,value)));
  else input.type=type;
  wrap.append(input);parent.append(wrap);
  return input;
 }
 const toolbar=node('div');toolbar.className='pp-histogram-view-controls';toolbar.hidden=true;
 const mode=field(toolbar,'Group layout',null,HISTOGRAM_VIEWS);
 const group=field(toolbar,'Selected group',null,[]);
 const columns=field(toolbar,'Panels per row',null,[[1,'1'],[2,'2'],[3,'3'],[4,'4']]);
 const shared=field(toolbar,'Shared vertical scale','checkbox');
 const scopeBar=node('div');scopeBar.className='pp-histogram-view-controls';scopeBar.hidden=true;
 const scope=field(scopeBar,'Apply to',null,[['all','All groups'],['selected','Selected group']]);
 const form=node('form');form.className='pp-histogram-group-style';form.hidden=true;
 const groupHeading=node('p'),status=node('p');status.setAttribute('role','status');form.append(groupHeading);
 const title=field(form,'Group plot title','text');title.maxLength=120;
 const color=field(form,'Group bar color','text');color.maxLength=7;color.pattern='#[A-Fa-f0-9]{6}';color.placeholder='Use series palette';
 const opacity=field(form,'Group bar opacity','number');Object.assign(opacity,{min:.05,max:1,step:'any',placeholder:'Use chart default'});
 const symbol=field(form,'Group marker shape',null,[['','Use chart default'],...SCATTER_SYMBOLS.map(value=>[value,value.replaceAll('-',' ')])]);
 const apply=node('button','Apply to selected group');apply.type='submit';
 const reset=node('button','Reset selected group');reset.type='button';
 form.append(apply,reset,status);
 let available=false,current,groups=[],scatter=false;
 function writeView(){
  if(!groups.length)return;
  onView({mode:mode.value,columns:Number(columns.value),sharedAxis:shared.checked,selected:group.value||null});
 }
 for(const input of [mode,group,columns,shared])input.addEventListener('change',writeView);
 function loadStyle(view){
  const selected=groups.find(item=>item.key===view?.selected);
  const style=view?.styles.find(item=>item.key===view.selected);
  groupHeading.textContent=selected?'Editing '+selected.label:'';
  title.value=style?.title??'';color.value=style?.color??'';opacity.value=style?.opacity??'';
  symbol.value=style?.symbol??'';status.textContent='';
  reset.disabled=!style;
 }
 function applyStyle(style){
  if(!current?.selected)return;
  try{onStyle(current.selected,style);status.textContent=style?'Group options applied.':'Group options reset.';}
  catch(error){status.textContent=error.message;}
 }
 form.addEventListener('submit',event=>{
  event.preventDefault();
  const style={title:title.value.trim(),color:color.value||null,opacity:opacity.value===''?null:opacity.valueAsNumber};
  if(scatter&&symbol.value)style.symbol=symbol.value;
  applyStyle(style.title||style.color||style.opacity!==null||style.symbol?style:null);
 });
 reset.addEventListener('click',()=>applyStyle(null));
 return {
  toolbar,scopeBar,scope,form,
  show(next,view,isScatter=false){
   if(scatter!==isScatter){
    scatter=isScatter;
    mode.replaceChildren(...(scatter?SCATTER_GROUP_VIEWS:HISTOGRAM_VIEWS).map(([value,name])=>new Option(name,value)));
   }
   for(const [input,label] of [[shared,scatter?'Shared axes':'Shared vertical scale'],
    [color,scatter?'Group marker and line color':'Group bar color'],[opacity,scatter?'Group opacity':'Group bar opacity']]){
    input.setAttribute('aria-label',label);input.parentElement.firstChild.textContent=label+' ';
   }
   symbol.parentElement.hidden=!scatter;
   const changedSelection=current?.selected!==view?.selected||current?.styles!==view?.styles;
   const changedGroups=groups.length!==next.length||groups.some((item,index)=>item.key!==next[index].key||item.label!==next[index].label);
   current=view;groups=next;
   available=Boolean(next.length);toolbar.hidden=scopeBar.hidden=!available;
   if(!available){scope.value='all';form.hidden=true;return;}
   if(changedGroups)group.replaceChildren(...next.map(item=>new Option(item.label,item.key)));
   mode.value=view.mode;group.value=view.selected??'';
   columns.value=String(view.columns);columns.parentElement.hidden=view.mode!=='grid';
   shared.checked=view.sharedAxis;shared.parentElement.hidden=!usesGroupPanels(view.mode);
   if(changedSelection||changedGroups)loadStyle(view);
  },
  allGroups(){scope.value='all';},
  groupOnly(){return available&&scope.value==='selected';},
  visibleScope(onScope){
   scope.addEventListener('change',()=>{
    loadStyle(current);
    onScope();
    if(scope.value==='selected')title.focus();
   });
  },
 };
}
