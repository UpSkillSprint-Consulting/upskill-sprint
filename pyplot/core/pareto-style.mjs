import {normalizeChartBounds} from './chart-axis-bounds.mjs';
import {DataError} from './data-error.mjs';
import {normalizeScatterGuides,GUIDE_DASHES} from './scatter-guides.mjs';
import {checkFields} from './validation-policy.mjs';

const code='INVALID_RESULT_CONFIGURATION';
export const PARETO_HOVER_FIELDS=[
 ['category','Category'],['group','Group'],['rank','Rank'],['value','Category total'],['share','Category share'],
 ['cumulative','Cumulative share'],['observations','Contributing observations'],['prior','Prior total'],
 ['priorShare','Prior share'],['priorCumulative','Prior cumulative share'],['change','Change from prior'],
];
const defaultHover=PARETO_HOVER_FIELDS.filter(([key])=>!['group','rank'].includes(key)).map(([key])=>key);
const defaults={orientation:'vertical',labels:'auto',labelPosition:'auto',measure:'value',view:'grid',group:'',
 line:true,threshold:80,barColor:'',priorColor:'',barBorderColor:'',lineColor:'',thresholdColor:'',lineWidth:2.5,barOpacity:1,
 dash:'solid',barBorderWidth:0,spacing:.18,groups:[],guides:[],hoverFields:defaultHover};
const choices={
 orientation:[['vertical','Vertical'],['horizontal','Horizontal']],
 labels:[['auto','Auto'],['none','Hide'],['value','Value'],['share','Category share'],['both','Value and share']],
 labelPosition:[['auto','Auto'],['inside','Inside bars'],['outside','At bar ends']],
 measure:[['value','Category total'],['share','Category share (%)']],
 view:[['grid','All groups'],['single','Single group']],
 dash:GUIDE_DASHES.map(value=>[value,{solid:'Solid',dash:'Dashed',dot:'Dotted',dashdot:'Dash-dot'}[value]]),
};
const ranges={threshold:[0,100],lineWidth:[.5,10],barOpacity:[.05,1],barBorderWidth:[0,6],spacing:[0,.8]};
const colors=['barColor','priorColor','barBorderColor','lineColor','thresholdColor'];
const groupFields=['title','barColor','priorColor','barBorderColor','barOpacity','barBorderWidth','lineColor','lineWidth','dash','labels','labelPosition'];
const groupKey=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const colorValue=value=>typeof value==='string'&&(value===''||/^#[0-9a-f]{6}$/i.test(value));
const labels={orientation:'Pareto orientation',measure:'Bar measure',view:'Pareto group view',group:'Displayed Pareto group',
 labels:'Pareto bar labels',labelPosition:'Label position',line:'Show cumulative line',threshold:'Cumulative cutoff (%)',
 barColor:'Pareto bar color',priorColor:'Prior bar color',barBorderColor:'Pareto bar border color',
 lineColor:'Cumulative line color',thresholdColor:'Cutoff line color',lineWidth:'Cumulative line width',
 barOpacity:'Pareto bar opacity',dash:'Cumulative line style',barBorderWidth:'Pareto bar border width',spacing:'Pareto bar spacing',
 title:'Group title'};
const invalid=message=>{throw new DataError(code,message);};
function validStyle(key,value){
 if(choices[key])return choices[key].some(([id])=>id===value);
 if(ranges[key]){
  const [min,max]=ranges[key];
  return key==='threshold'&&value===null||Number.isFinite(value)&&value>=min&&value<=max;
 }
 return !colors.includes(key)||colorValue(value);
}

export function normalizeParetoStyle(input){
 checkFields(input,Object.keys(defaults),code);
 const options={...defaults,...input};
 if([...Object.keys(choices),...Object.keys(ranges),...colors].some(key=>!validStyle(key,options[key]))||
    typeof options.line!=='boolean'||options.group!==''&&!groupKey(options.group)||
    !Array.isArray(options.groups)||options.groups.length>120)
  invalid('Enter valid Pareto colors, spacing, line width and a cutoff between 0% and 100%.');
 options.guides=normalizeScatterGuides(options.guides);
 if(options.guides.some(guide=>guide.axis==='x'&&[guide.value,guide.from,guide.to].some(value=>value<0||value>100)))
  invalid('Cumulative reference lines and bands must be between 0% and 100%.');
 if(!Array.isArray(options.hoverFields)||new Set(options.hoverFields).size!==options.hoverFields.length||
    options.hoverFields.some(key=>!PARETO_HOVER_FIELDS.some(([id])=>id===key)))
  invalid('Choose valid Pareto hover fields.');
 options.hoverFields=[...options.hoverFields];
 const seen=new Set();
 options.groups=options.groups.map(item=>{
  checkFields(item,['key',...groupFields,'bounds'],code);
  if(!groupKey(item.key)||seen.has(item.key)||groupFields.some(key=>Object.hasOwn(item,key)&&!validStyle(key,item[key]))||
     item.title!==undefined&&(typeof item.title!=='string'||item.title.length>120||/[<>\u0000-\u001f]/u.test(item.title)))
   invalid('Enter valid Pareto group titles, labels, colors, and line settings.');
  seen.add(item.key);
  if(item.bounds===undefined)return {...item};
  checkFields(item.bounds,['value','probability'],code);
  return {...item,bounds:normalizeChartBounds(item.bounds)};
 });
 return options;
}

export function createParetoOptions(document,field,parent){
 const node=(tag,text)=>{const el=document.createElement(tag);if(text)el.textContent=text;return el;};
 const root=node('details'),summary=node('summary','Pareto bars and cumulative line');
 const controls=node('div'),appearance=node('div'),selectedAppearance=node('div');
 root.append(summary,controls,appearance,selectedAppearance);parent.append(root);
 function configure(input,key){
  if(ranges[key])Object.assign(input,{min:ranges[key][0],max:ranges[key][1],step:'any'});
  if(colors.includes(key)){input.pattern='#[0-9a-fA-F]{6}';input.maxLength=7;input.placeholder='Use shared color';}
 }
 const fields={};
 for(const key of Object.keys(labels).filter(key=>key!=='title')){
  const items=choices[key]??(key==='group'?[]:null);
  const type=items?'':key==='line'?'checkbox':ranges[key]?'number':'text';
  const input=field(labels[key],'pareto-'+key,type,items,groupFields.includes(key)?appearance:controls);
  fields[key]=input;configure(input,key);
 }
 fields.threshold.placeholder='No cutoff';
 const scope=field('Apply Pareto styling to','pareto-scope','',[['all','All groups'],['selected','Selected group']],controls);
 const hover=node('details'),hoverHeading=node('summary','Pareto hover fields'),list=node('ol');
 hover.append(hoverHeading,list);root.append(hover);
 let storedGroups=new Map(),groupInputs=[],defaultGroup='',compare=false,ordered=[],chosen=new Set();
 const notify=()=>root.dispatchEvent(new document.defaultView.Event('input',{bubbles:true}));
 function button(label,run){const el=node('button',label);el.type='button';el.addEventListener('click',run);return el;}
 function drawHover(focus){
  const names=new Map(PARETO_HOVER_FIELDS);
  list.replaceChildren(...ordered.map((key,index)=>{
   const label=names.get(key),row=node('li'),wrap=node('label'),input=node('input');
   input.type='checkbox';input.checked=chosen.has(key);
   input.addEventListener('change',()=>{if(input.checked)chosen.add(key);else chosen.delete(key);});
   wrap.append(input,document.createTextNode(' '+label));row.append(wrap);
   for(const [indexChange,direction] of [[-1,'up'],[1,'down']]){
    const change=button('Move '+direction,()=>{
     const target=index+indexChange;
     [ordered[index],ordered[target]]=[ordered[target],ordered[index]];
     drawHover({key,direction});notify();
    });
    change.setAttribute('aria-label','Move '+label+' '+direction);
    change.disabled=!ordered[index+indexChange];row.append(change);
   }
   return row;
  }));
  if(focus){
   const row=list.children[ordered.indexOf(focus.key)];
   const buttons=[...row.querySelectorAll('button')];
   (buttons.find(item=>!item.disabled&&item.textContent==='Move '+focus.direction)??buttons.find(item=>!item.disabled))?.focus();
  }
 }
 function sync(){
  const key=fields.group.value||defaultGroup;
  const selected=scope.value==='selected'&&groupInputs.length>1;
  fields.group.parentElement.hidden=groupInputs.length<2||fields.view.value!=='single'&&!selected;
  appearance.hidden=selected;
  for(const entry of groupInputs)entry.root.hidden=!selected||entry.key!==key;
 }
 fields.view.addEventListener('change',sync);
 fields.group.addEventListener('change',sync);
 scope.addEventListener('change',sync);
 function groupControls(panels){
  selectedAppearance.replaceChildren();
  groupInputs=panels.map(({key,label})=>{
   const group=node('fieldset'),legend=node('legend',label||'All categories');
   const saved=storedGroups.get(key);
   group.append(legend);selectedAppearance.append(group);
   function add(id,label,items){
    const wrap=node('label',label+' '),input=node(items?'select':'input');wrap.append(input);group.append(wrap);
    if(items)input.replaceChildren(...[['','Use shared setting'],...items].map(([value,name])=>new document.defaultView.Option(name,value)));
    else input.type=ranges[id]||id.endsWith('Min')||id.endsWith('Max')?'number':'text';
    configure(input,id);input.step='any';
    return input;
   }
   const inputs=groupFields.map(name=>{
    const input=add(name,labels[name],choices[name]);
    input.value=saved?.[name]??'';input.parentElement.hidden=name==='priorColor'&&!compare;
    return [name,input];
   });
   const bounds=['value','probability'].map(axis=>[axis,['Min','Max'].map((end,index)=>{
    const input=add(axis+end,(axis==='value'?'Independent bar axis ':'Independent cumulative axis ')+end.toLowerCase());
    input.value=saved?.bounds?.[axis]?.[index]??'';
    if(axis==='probability'){input.min=0;input.max=100;}
    return input;
   })]);
   group.append(button('Reset group style',()=>{
    for(const [,input] of inputs)input.value='';
    for(const [,pair] of bounds)for(const input of pair)input.value='';
    notify();
   }));
   return {key,root:group,inputs,bounds};
  });
 }
 return {
  load(enabled,style,panels=[],comparison=false){
   root.hidden=!enabled;compare=comparison;
   const options=normalizeParetoStyle(style??{});
   defaultGroup=panels[0]?.key??'';
   fields.group.replaceChildren(...panels.map(({label,key})=>new document.defaultView.Option(label||'All categories',key)));
   for(const [key,input] of Object.entries(fields)){
    if(key==='line')input.checked=options[key];
    else input.value=options[key]??'';
   }
   if(!fields.group.value)fields.group.value=defaultGroup;
   storedGroups=new Map(options.groups.map(item=>[item.key,item]));
   groupControls(panels);
   fields.view.parentElement.hidden=panels.length<2;
   fields.priorColor.parentElement.hidden=!compare;
   scope.parentElement.hidden=panels.length<2;
   scope.value='all';
   const available=PARETO_HOVER_FIELDS.map(([key])=>key).filter(key=>compare||!['prior','priorShare','priorCumulative','change'].includes(key));
   chosen=new Set(options.hoverFields);
   ordered=[...options.hoverFields.filter(key=>available.includes(key)),...available.filter(key=>!chosen.has(key))];
   drawHover();sync();
  },
  selectGroup(){scope.value='selected';sync();},
  capture(guides=[]){
   const options=Object.fromEntries(Object.entries(fields).map(([key,input])=>[key,key==='line'?input.checked:
    ranges[key]?input.value===''&&key==='threshold'&&!input.validity.badInput?null:input.valueAsNumber:input.value]));
   const overrides=new Map(storedGroups);
   for(const {key,inputs,bounds} of groupInputs){
    const group=Object.fromEntries(inputs.filter(([,input])=>input.value||input.validity.badInput).map(([name,input])=>
     [name,ranges[name]?input.valueAsNumber:input.value]));
    const limits=Object.fromEntries(bounds.filter(([,pair])=>pair.some(input=>input.value||input.validity.badInput))
     .map(([axis,pair])=>[axis,pair.map(input=>input.value||input.validity.badInput?input.valueAsNumber:null)]));
    if(Object.keys(limits).length)group.bounds=limits;
    if(Object.keys(group).length)overrides.set(key,{key,...group});else overrides.delete(key);
   }
   const hoverFields=[...ordered.filter(key=>chosen.has(key)),...[...chosen].filter(key=>!ordered.includes(key))];
   return normalizeParetoStyle({...options,groups:[...overrides.values()],guides,hoverFields});
  },
 };
}
