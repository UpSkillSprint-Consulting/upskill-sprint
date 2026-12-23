import {parseScatterTimeBound,formatScatterX} from './scatter-axes.mjs';
import {GUIDE_DASHES} from './scatter-guides.mjs';
import {DEFAULT_AVERAGE_WINDOW,DEFAULT_LOWESS_SPAN,MAX_AVERAGE_WINDOW,MIN_LOWESS_SPAN} from './scatter-smooth-fit.mjs';
import {SCATTER_SYMBOLS} from './scatter-design.mjs';
import {createHistogramAppearanceFields} from './histogram-appearance.mjs';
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
 form.id='pp-result-group-style';
 const groupHeading=node('p'),status=node('p');status.setAttribute('role','status');form.append(groupHeading);
 const title=field(form,'Group plot title','text');title.maxLength=120;
 const color=field(form,'Group bar color','text');color.maxLength=7;color.pattern='#[A-Fa-f0-9]{6}';color.placeholder='Use series palette';
 const opacity=field(form,'Group bar opacity','number');Object.assign(opacity,{min:.05,max:1,step:'any',placeholder:'Use chart default'});
 const histogramAppearance=createHistogramAppearanceFields(document,{group:true,field:(label,type,options,parent)=>field(parent,label,type,options)});
 form.append(histogramAppearance.root);
 const symbol=field(form,'Group marker shape',null,[['','Use chart default'],...SCATTER_SYMBOLS.map(value=>[value,value.replaceAll('-',' ')])]);
 const marks=node('fieldset');marks.append(node('legend','Lines and markers'));form.append(marks);
 const draw=field(marks,'Group draw mode',null,[['','Use chart default'],['markers','Markers'],['lines','Lines'],['lines+markers','Lines and markers']]);
 const markerColor=field(marks,'Group marker color','text'),lineColor=field(marks,'Group line color','text');
 for(const input of [markerColor,lineColor])Object.assign(input,{maxLength:7,pattern:'#[A-Fa-f0-9]{6}',placeholder:'Use chart default'});
 const markerSize=field(marks,'Group marker size','number'),lineWidth=field(marks,'Group line width','number');
 Object.assign(markerSize,{min:2,max:32,step:'any',placeholder:'Use chart default'});
 Object.assign(lineWidth,{min:.5,max:12,step:'any',placeholder:'Use chart default'});
 const dash=field(marks,'Group line dash',null,[['','Use chart default'],...GUIDE_DASHES.map(value=>[value,value])]);
 const axesHint=node('p','Turn off shared axes in Panel grid or Single group to enter bounds for each group.');
 axesHint.className='pp-note';form.append(axesHint);
 const axes=node('fieldset');axes.append(node('legend','Manual group axes'));form.append(axes);
 const axisInputs=Object.fromEntries([['x','X'],['y','Y'],['secondary','Secondary Y']].map(([axis,label])=>[axis,
  ['minimum','maximum'].map(bound=>field(axes,'Group '+label+' '+bound,'number'))]));
 for(const inputs of Object.values(axisInputs))for(const input of inputs){input.step='any';input.placeholder='Automatic';}
 const fit=field(form,'Group fit',null,[]);
 const fitSpan=field(form,'Group LOWESS span (%)','number'),fitWindow=field(form,'Group moving-average window','number');
 Object.assign(fitSpan,{min:MIN_LOWESS_SPAN*100,max:100,step:'any',required:true});
 Object.assign(fitWindow,{min:2,max:MAX_AVERAGE_WINDOW,step:1,required:true});
 function fitControls(){
  fitSpan.disabled=fitSpan.parentElement.hidden=fit.value!=='lowess';
  fitWindow.disabled=fitWindow.parentElement.hidden=fit.value!=='moving-average';
 }
 fit.addEventListener('change',fitControls);
 const actions=node('div');actions.hidden=true;
 const apply=node('button','Apply to selected group');apply.type='submit';apply.setAttribute('form',form.id);
 const reset=node('button','Reset selected group');reset.type='button';
 actions.append(apply,reset,status);
 let available=false,current,groups=[],scatter=null,dateX=false,secondary=false,regression=false,residual360=false;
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
  histogramAppearance.load(style?.histogramAppearance);
  symbol.value=style?.symbol??'';
  for(const [key,input] of Object.entries({draw,markerColor,markerSize,lineColor,lineWidth,dash}))input.value=style?.[key]??'';
  for(const [axis,inputs] of Object.entries(axisInputs))inputs.forEach((input,index)=>{
   const value=style?.ranges?.[axis]?.[index];
   input.value=value==null?'':axis==='x'&&dateX?formatScatterX(value,'datetime'):String(value);
  });
  fit.value=regression?'':style?.fit?.method??'';
  fitSpan.value=(style?.fit?.span??DEFAULT_LOWESS_SPAN)*100;
  fitWindow.value=style?.fit?.window??DEFAULT_AVERAGE_WINDOW;
  fitControls();status.textContent='';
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
  try{
   if(scatter){
    const values={symbol,draw,markerColor,markerSize,lineColor,lineWidth,dash};
    for(const [key,input] of Object.entries(values))if(input.value&&!(residual360&&key==='draw'))style[key]=input.type==='number'?input.valueAsNumber:input.value;
   }
   if(!scatter){
    const appearance=histogramAppearance.capture();
    if(appearance)style.histogramAppearance=appearance;
   }
   const ranges=axes.hidden?current.styles.find(entry=>entry.key===current.selected)?.ranges??{}:{};
   if(!axes.hidden)for(const [axis,inputs] of Object.entries(axisInputs)){
    if(axis==='secondary'&&!secondary||inputs.every(input=>!input.value))continue;
    if(inputs.some(input=>!input.value))throw new Error('Enter both bounds for each manual axis, or leave both blank.');
    ranges[axis]=inputs.map(input=>axis==='x'&&dateX?parseScatterTimeBound(input.value):input.valueAsNumber);
   }
   if(Object.keys(ranges).length)style.ranges=ranges;
   if(!regression&&fit.value)style.fit={method:fit.value,...(fit.value==='lowess'?{span:fitSpan.valueAsNumber/100}:
    fit.value==='moving-average'?{window:fitWindow.valueAsNumber}:{})};
   applyStyle(style.title||style.color||style.opacity!==null||Object.keys(style).length>3?style:null);
  }catch(error){status.textContent=error.message;}
 });
 reset.addEventListener('click',()=>applyStyle(null));
 return {
  toolbar,scopeBar,scope,form,actions,
  show(next,view,isScatter=false,axesType={}){
   if(scatter!==isScatter||residual360!==Boolean(axesType.residual360)){
    residual360=Boolean(axesType.residual360);
    const views=isScatter?SCATTER_GROUP_VIEWS:HISTOGRAM_VIEWS;
    mode.replaceChildren(...views.filter(([value])=>!residual360||value!=='grid')
     .map(([value,name])=>new Option(residual360&&value==='overlay'?'Overlay groups':name,value)));
   }
   if(scatter!==isScatter){
    scatter=isScatter;
    fit.replaceChildren(new Option('Use shared fit',''),...(scatter?
     [['none','None'],['linear','Linear regression'],['lowess','LOWESS'],['moving-average','Moving average']]:[['none','None'],['normal','Normal fit']]).map(([value,name])=>new Option(name,value)));
   }
   for(const [input,label] of [[shared,scatter||axesType.boxHistogram?'Shared axes':'Shared vertical scale'],
    [color,axesType.boxHistogram?'Group color for both panels':scatter?'Group marker and line color':'Group bar color'],
    [opacity,scatter?'Group opacity':'Group bar opacity']]){
    input.setAttribute('aria-label',label);input.parentElement.firstChild.textContent=label+' ';
   }
   const axesChanged=dateX!==Boolean(axesType.dateX)||secondary!==Boolean(axesType.secondary)||regression!==Boolean(axesType.regression);
   dateX=Boolean(axesType.dateX);secondary=Boolean(axesType.secondary);
   regression=Boolean(axesType.regression);
   for(const [axis,title] of [['x',axesType.boxHistogram?'measurement':'X'],['y',axesType.boxHistogram?'histogram scale':'Y']]){
    axisInputs[axis].forEach((input,index)=>{
     const label='Group '+title+(index===0?' minimum':' maximum');
     input.setAttribute('aria-label',label);input.parentElement.firstChild.textContent=label+' ';
    });
   }
   fit.parentElement.hidden=fit.disabled=regression;
   for(const input of axisInputs.x){input.type=dateX?'text':'number';input.placeholder=dateX?'YYYY-MM-DD or ISO UTC':'Automatic';}
   for(const input of axisInputs.secondary)input.parentElement.hidden=!secondary;
   axes.hidden=axesType.residual360||!view||!usesGroupPanels(view.mode)||view.sharedAxis;
   axesHint.hidden=residual360||!axes.hidden;
   marks.hidden=symbol.parentElement.hidden=!scatter;
   markerSize.parentElement.hidden=opacity.parentElement.hidden=false;
   draw.parentElement.hidden=residual360;
   histogramAppearance.root.hidden=Boolean(scatter);
   const changedSelection=current?.selected!==view?.selected||current?.styles!==view?.styles;
   const changedGroups=groups.length!==next.length||groups.some((item,index)=>item.key!==next[index].key||item.label!==next[index].label);
   current=view;groups=next;
   available=Boolean(next.length);toolbar.hidden=scopeBar.hidden=!available;
   if(!available){scope.value='all';form.hidden=true;return;}
   if(changedGroups)group.replaceChildren(...next.map(item=>new Option(item.label,item.key)));
   mode.value=view.mode;group.value=view.selected??'';
   columns.value=String(view.columns);columns.parentElement.hidden=view.mode!=='grid';
   shared.checked=view.sharedAxis;shared.parentElement.hidden=axesType.residual360||!usesGroupPanels(view.mode);
   if(changedSelection||changedGroups||axesChanged)loadStyle(view);
  },
  fusionObservationControls(enabled,bubble,secondaryAxis){
   marks.hidden=symbol.parentElement.hidden=!enabled;
   markerSize.parentElement.hidden=!enabled||bubble;
   opacity.parentElement.hidden=!enabled;
   for(const input of axisInputs.secondary)input.parentElement.hidden=!secondaryAxis;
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
