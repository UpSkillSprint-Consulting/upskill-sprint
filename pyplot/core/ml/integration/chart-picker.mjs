// The Charts control: recommended, all that fit, or a person's own choice and order. It works with the keyboard, before and after training.
// It only reports a choice. It never calculates anything.
import {CHART_GROUPS,chosenCharts} from './charts.mjs';
import {builder} from './dom.mjs';

let made=0;
/**
 * A chart that is Local only can be chosen for the Python files, and says why it is not drawn here.
 * `states` comes from chartStates. `onChange` gets {choice, charts}. Before training, planned charts can be chosen too.
 * Returns {show(view)}.
 */
export function addChartPicker(document,parent,states,onChange){
 const {add,button,field,disclosure,row}=builder(document),name='pp-ml-charts-'+ ++made,{body}=disclosure(parent,'Charts');
 const planned=states.some(item=>item.status==='planned'),choosable=item=>['available','planned','local-only'].includes(item.status);
 const choices=add(body,'fieldset');add(choices,'legend','Show');
 const radios=[['recommended','Recommended'],['all',planned?'All that fit':'All available'],['custom','My own choice']].map(([value,text])=>{
  const label=add(choices,'label'),input=add(label,'input');input.type='radio';input.name=name;input.value=value;label.append(' '+text);
  input.addEventListener('change',()=>commit(value,shownIds()));return input;
 });
 const search=field(body,'Find a chart',{type:'search'}),lists=row(body),order=add(body,'div'),status=add(body,'p');status.setAttribute('role','status');
 let view=null;const boxes=new Map(),groups=[];
 // In a plan nothing can be drawn yet, so "shown" means "chosen".
 const ready=states.map(item=>item.status==='planned'?{...item,status:'available'}:item);
 const shownIds=()=>view.choice==='custom'?[...view.charts]:chosenCharts(ready,view).shown.map(item=>item.id);
 function commit(choice,charts,message=''){status.textContent=message;onChange({choice,charts:choice==='custom'?charts:[]});}
 for(const [id,title] of Object.entries(CHART_GROUPS)){
  const items=states.filter(item=>item.group===id);if(!items.length)continue;
  const set=add(lists,'fieldset');add(set,'legend',title);
  for(const item of items){
   const line=add(set,'div'),label=add(line,'label'),input=add(label,'input');input.type='checkbox';label.append(' '+item.title);
   if(!choosable(item)||item.mode==='local-only'){const why=add(line,'span',' '+item.reason+'.');why.id=`${name}-${item.id}`;input.setAttribute('aria-describedby',why.id);}
   input.addEventListener('change',()=>commit('custom',input.checked?[...shownIds(),item.id]:shownIds().filter(key=>key!==item.id)));
   boxes.set(item.id,{input,line,item});
  }
  const usable=items.filter(choosable).map(item=>item.id);
  if(usable.length>1){
   button(set,'Select group',()=>commit('custom',[...new Set([...shownIds(),...usable])]),'Select all in '+title);
   button(set,'Clear group',()=>commit('custom',shownIds().filter(key=>!usable.includes(key))),'Clear all in '+title);
  }
  groups.push({set,items});
 }
 search.addEventListener('input',()=>{
  const words=search.value.trim().toLowerCase();
  for(const {set,items} of groups){let any=false;for(const item of items){const match=item.title.toLowerCase().includes(words);boxes.get(item.id).line.hidden=!match;any||=match;}set.hidden=!any;}
 });
 function drawOrder(){
  order.replaceChildren();if(view.choice!=='custom')return;
  const ids=view.charts;add(order,'h5','Order');
  if(!ids.length)add(order,'p','No charts are shown. The evaluation above always stays.');
  const list=add(order,'ol'),titled=key=>boxes.get(key)?.item.title??key,name=(verb,key)=>`${verb} ${titled(key)}`;
  for(const [index,key] of ids.entries()){
   const line=add(list,'li',titled(key)+' ');
   for(const [verb,step] of [['Move up',-1],['Move down',1]]){
    const item=button(line,verb,()=>{
     const next=[...ids];[next[index],next[index+step]]=[next[index+step],next[index]];
     commit('custom',next,`${titled(key)} is now ${index+step+1} of ${ids.length}`);
     // The same button is gone at the end of the list, so the other one takes over.
     const again=[...order.querySelectorAll('button')].filter(node=>!node.disabled&&node.getAttribute('aria-label').endsWith(' '+titled(key)));(again.find(node=>node.textContent===verb)??again[0])?.focus();
    },name(verb,key));
    item.disabled=!(index+step in ids);
   }
   if(!boxes.has(key))button(line,'Remove',()=>commit('custom',ids.filter(other=>other!==key)),name('Remove',key));
  }
 }
 button(body,'Reset to recommended',()=>commit('recommended',[],'The recommended charts are shown.'));
 if(!states.length)body.replaceChildren(add(body,'p','This release has no charts for this result yet. The evaluation above is complete.'));
 return {show(next){
  view=next;const chosen=new Set(shownIds());
  for(const input of radios)input.checked=input.value===view.choice;
  // A chosen chart that cannot be drawn can still be taken off the list.
  for(const [key,{input,item}] of boxes){input.checked=chosen.has(key);input.disabled=!choosable(item)&&!chosen.has(key);}
  drawOrder();
 }};
}
