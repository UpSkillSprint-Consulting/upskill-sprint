import {GPM_CELL_TYPES,GPM_DIAGONALS,GPM_MARGINALS,GPM_MIXED,GPM_PANELS,GPM_RAILS} from './generalized-scatter-matrix.mjs';
import {isScatterMeasurement} from './scatter-design.mjs';

const fitScopes=[['pooled','Pooled'],['group','Per group'],['both','Pooled and per group']];
const intervals=[['none','Fit line only'],['confidence','Confidence interval (CI)'],['prediction','Prediction interval (PI)'],['both','Both CI and PI']];
const counts=[['count','Count'],['density','Density'],['percent','Percent within group']];
const markers=['circle','square','diamond','cross','x','triangle-up','triangle-down'].map(value=>[value,value.replaceAll('-',' ')]);
const picks=(...values)=>values;
const none=['','Use matrix setting'];

export function createGpmControls(document,form){
 const node=(tag,text)=>{const el=document.createElement(tag);if(text)el.textContent=text;return el;};
 const Option=document.defaultView.Option,settings={},railSettings={},overrides=[],colorOverrides=[],variableFields=new Map();
 const wrapper=node('div');
 form.append(wrapper);
 let columns=[],grouped=false;
 function section(name){
  const panel=node('details');panel.append(node('summary',name));wrapper.append(panel);
  return panel;
 }
 function field(parent,state,key,label,spec={}){
  const {choices,type='text',min,max,step,placeholder,pattern}=spec;
  const wrap=node('label',label+' '),input=node(choices?'select':'input');
  wrap.className='pp-field';input.setAttribute('aria-label',label);
  if(choices)input.replaceChildren(...choices.map(([value,label])=>new Option(label,value)));
  else{
   input.type=type;
   for(const [attr,value] of Object.entries({min,max,step,placeholder,pattern}))if(value!==undefined)input[attr]=value;
  }
  wrap.append(input);parent.append(wrap);state[key]=input;return input;
 }
 const select=(p,s,k,l,choices)=>field(p,s,k,l,{choices});
 const number=(p,s,k,l,min,max,step=1)=>field(p,s,k,l,{type:'number',min,max,step});
 const check=(p,s,k,l)=>field(p,s,k,l,{type:'checkbox'});
 const color=(p,s,k,l)=>field(p,s,k,l,{pattern:'#[a-fA-F0-9]{6}',placeholder:'Use theme color'});
 function button(parent,text,action){
  const button=node('button',text);button.type='button';button.addEventListener('click',action);parent.append(button);return button;
 }
 const panels=section('Matrix panels and appearance');
 const preset=select(panels,{},'preset','Matrix layout preset',picks(['','Choose a layout'],['summary','Relationship summary'],
  ['curves','Grouped points and density'],['histograms','Grouped points and histograms'],['normal','Grouped histograms with normal fit'],
  ['fits','Fits and correlations'],['compact','Lower triangle only']));
 const layouts={summary:['full','correlation','points','kde'],curves:['full','points','points','kde'],
  histograms:['full','points','points','histogram'],normal:['full','points','points','normal'],
  fits:['full','correlation','fit','histogram-kde'],compact:['lower','none','points','histogram']};
 preset.addEventListener('change',()=>{
  if(!preset.value)return;
  [settings.layout.value,settings.upper.value,settings.lower.value,settings.diagonal.value]=layouts[preset.value];
  settings.densityFill.checked=['curves','fits'].includes(preset.value);
  preset.value='';
 });
 panels.open=true;
 select(panels,settings,'layout','Matrix layout',picks(['full','Full matrix'],['upper','Upper triangle'],['lower','Lower triangle']));
 select(panels,settings,'upper','Numeric upper triangle',GPM_PANELS);
 select(panels,settings,'lower','Numeric lower triangle',GPM_PANELS);
 select(panels,settings,'diagonal','Numeric diagonal',GPM_DIAGONALS);
 select(panels,settings,'mixedUpper','Mixed upper triangle',GPM_MIXED);
 select(panels,settings,'mixedLower','Mixed lower triangle',GPM_MIXED);
 select(panels,settings,'categoricalPair','Categorical pairs',picks(['heatmap','Contingency heatmap'],['mosaic','Mosaic'],['none','Hide']));
 select(panels,settings,'histogramScale','Histogram scale',counts);
 number(panels,settings,'cellSize','Panel size (px)',100,260);
 check(panels,settings,'ticks','Show outer tick values');
 check(panels,settings,'densityFill','Fill density curves');
 number(panels,settings,'bins','Histogram bins',4,64);
 number(panels,settings,'smoothing','Density bandwidth multiplier',.25,4,.05);
 select(panels,settings,'marker','Marker shape',markers);
 number(panels,settings,'pointSize','Marker size',2,14,.5);
 number(panels,settings,'opacity','Marker opacity',.1,1,.01);
 number(panels,settings,'pointLimit','Displayed points per pair',50,1200);
 check(panels,settings,'linkedAxes','Link axes for the same variable');
 check(panels,settings,'linkedSelection','Link selected worksheet rows across scatter panels');

 const fitPanel=section('Correlation and regression');
 select(fitPanel,settings,'significance','Correlation significance',picks(['stars','Significance stars'],['p','Two-sided p-value'],['q','Adjusted q-value'],['none','Hide']));
 number(fitPanel,settings,'decimals','Correlation decimals',1,6);
 check(fitPanel,settings,'showR','Show Pearson r');
 check(fitPanel,settings,'showEquation','Show regression equation');
 check(fitPanel,settings,'showR2','Show R²');
 check(fitPanel,settings,'includeFitBands','Include fit bands in auto range');
 color(fitPanel,settings,'fitColor','Fit line color');
 check(fitPanel,settings,'showN','Show eligible pair count');
 select(fitPanel,settings,'correlationScope','Correlation grouping',fitScopes);
 select(fitPanel,settings,'fitScope','Regression grouping',fitScopes);
 select(fitPanel,settings,'intervals','Regression intervals',intervals);
 number(fitPanel,settings,'confidenceLevel','Interval level (%)',50,99.9,.1);

 const axisPanel=section('Variable types, bounds and reference lines'),variables=node('div');
 axisPanel.append(variables);
 const custom=section('Customize individual cells'),cells=node('div');
 custom.append(cells);
 const addCell=button(custom,'Add cell override',()=>addOverride({row:columns[0]?.id,column:columns[1]?.id}));
 const colorPanel=section('Group colors'),colors=node('div');
 colorPanel.append(colors);
 button(colorPanel,'Add group color',()=>addColor({}));

 const rangeFields={};
 const railPanel=section('Two marginal layers on each side');
 for(const [key,title] of GPM_RAILS){
  const details=node('details'),heading=node('summary',title),state={};
  details.append(heading);railPanel.append(details);railSettings[key]=state;
  select(details,state,'type',title+' plot',GPM_MARGINALS);
  check(details,state,'grouped',title+' grouped');
  color(details,state,'color',title+' color');
  number(details,state,'opacity',title+' opacity',.1,1,.01);
  number(details,state,'width',title+' line width',.5,6,.1);
  const bins=number(details,state,'bins',title+' bins',1,80);
  const range=rangeFields[key]={};
  for(const [field,label] of [['start','bin start'],['end','bin end'],['width','bin width']])
   number(details,range,field,title+' '+label,undefined,undefined,'any');
  const syncRange=()=>{
   const histogram=['histogram','normal','histogram-kde','distribution'].includes(state.type.value);
   for(const control of [range.start,range.end,range.width])control.disabled=control.parentElement.hidden=!histogram;
   bins.disabled=bins.parentElement.hidden=!histogram||range.width.value!=='';
  };
  state.type.addEventListener('change',syncRange);
  range.width.addEventListener('input',syncRange);
  range.sync=syncRange;
  number(details,state,'smoothing',title+' bandwidth multiplier',.25,4,.05);
  select(details,state,'scale',title+' scale',counts.slice(0,2));
  check(details,state,'cumulative',title+' cumulative histogram');
  select(details,state,'distribution',title+' fitted distribution',picks(['logistic','Logistic'],['uniform','Uniform']));
  select(details,state,'quartiles',title+' quartiles',picks(['linear','Linear interpolation'],['inclusive','Inclusive halves'],['exclusive','Exclusive halves']));
  for(const [name,label] of [['showOutliers','outliers'],['showPoints','observation points'],['showMean','mean']])check(details,state,name,title+' show '+label);
 }
 const val=input=>input.type==='checkbox'?input.checked:input.type==='number'?(input.value===''?null:input.valueAsNumber):input.value;
 const values=fields=>Object.fromEntries(Object.entries(fields).map(([k,input])=>[k,val(input)]));
 function load(fields,options){
  for(const [key,input] of Object.entries(fields))if(input.type==='checkbox')input.checked=Boolean(options[key]);else input.value=options[key]??'';
 }
 function addColor(saved){
  const element=node('fieldset'),fields={};element.append(node('legend','Group color'));
  field(element,fields,'key','Group label').required=true;
  color(element,fields,'color','Group color').required=true;
  const entry={element,fields};colorOverrides.push(entry);
  button(element,'Remove group color',()=>{colorOverrides.splice(colorOverrides.indexOf(entry),1);element.remove();});
  colors.append(element);load(fields,saved);
 }
 function supported(row,column){
  const categorical=id=>{
   const info=variableFields.get(id);
   return !info||!isScatterMeasurement(info.column)||info.fields.category.checked;
  };
  if(row===column)return categorical(row)?GPM_CELL_TYPES.filter(([key])=>['bars','none'].includes(key)):GPM_DIAGONALS;
  if(categorical(row)&&categorical(column))return GPM_CELL_TYPES.filter(([key])=>['bars','heatmap','mosaic','none'].includes(key));
  if(categorical(row)||categorical(column))return GPM_DIAGONALS;
  return GPM_CELL_TYPES.filter(([key])=>!['bars','heatmap','mosaic'].includes(key));
 }
 function syncCell(entry,preferred={}){
  const {fields}=entry;
  for(const key of ['row','column']){
   const id=preferred[key]??fields[key].value;
   fields[key].replaceChildren(...columns.map(({id,name})=>new Option(name,id)));
   if(columns.some(column=>column.id===id))fields[key].value=id;
  }
  const type=preferred.type??fields.type.value,available=supported(fields.row.value,fields.column.value);
  fields.type.replaceChildren(...available.map(([key,label])=>new Option(label,key)));
  if(available.some(([key])=>key===type))fields.type.value=type;
  fields.variable.disabled=fields.row.value===fields.column.value||
   ![fields.column.value,fields.row.value].every(id=>!variableFields.get(id)?.fields.category.checked&&isScatterMeasurement(variableFields.get(id)?.column??{}))||
   GPM_PANELS.some(([key])=>key===fields.type.value);
  fields.fitScope.disabled=fields.intervals.disabled=fields.confidenceLevel.disabled=fields.type.value!=='fit';
 }
 function addOverride(saved){
  const element=node('fieldset'),fields={};element.append(node('legend','Cell override'));
  select(element,fields,'row','Cell row variable',[]);
  select(element,fields,'column','Cell column variable',[]);
  select(element,fields,'type','Cell plot',[]);
  select(element,fields,'variable','Measurement to plot',picks(['x','Column variable'],['y','Row variable']));
  select(element,fields,'fitScope','Cell fit grouping',[none,...fitScopes]);
  select(element,fields,'intervals','Cell regression intervals',[none,...intervals]);
  number(element,fields,'confidenceLevel','Cell interval level (%)',50,99.9,.1);
  color(element,fields,'color','Cell color');
  number(element,fields,'bins','Cell histogram bins',4,64);
  number(element,fields,'smoothing','Cell bandwidth multiplier',.25,4,.05);
  number(element,fields,'opacity','Cell opacity',.1,1,.01);
  number(element,fields,'width','Cell line width',.5,6,.1);
  select(element,fields,'distribution','Cell fitted distribution',picks(['logistic','Logistic'],['uniform','Uniform']));
  select(element,fields,'quartiles','Cell box quartiles',picks(['linear','Linear interpolation'],['inclusive','Inclusive halves'],['exclusive','Exclusive halves']));
  check(element,fields,'showOutliers','Cell show outliers');
  check(element,fields,'showPoints','Cell show observation points');
  check(element,fields,'showMean','Cell show mean');
  const entry={element,fields};
  for(const key of ['row','column','type'])fields[key].addEventListener('change',()=>syncCell(entry));
  button(element,'Remove cell override',()=>{overrides.splice(overrides.indexOf(entry),1);element.remove();});
  overrides.push(entry);cells.append(element);
  syncCell(entry,saved);
  const {row,column,type,...appearance}=fields;
  load(appearance,{variable:'x',distribution:'logistic',quartiles:'linear',...saved});
 }
 return {
  load(options){
   load(settings,options);
   for(const [key] of GPM_RAILS){
    load(railSettings[key],options.rails[key]);
    const {sync,...fields}=rangeFields[key];
    load(fields,options.rails[key].range??{});sync();
   }
   variableFields.clear();variables.replaceChildren();
   overrides.length=colorOverrides.length=0;cells.replaceChildren();colors.replaceChildren();
   this.updateColumns(columns,grouped,options);
   options.cells.forEach(addOverride);options.colors.forEach(addColor);
  },
  updateColumns(next,category,options){
   const selected=new Set(next.map(({id})=>id));
   for(const entry of [...overrides]){
    if([entry.fields.row.value,entry.fields.column.value].every(id=>selected.has(id)))continue;
    entry.element.remove();overrides.splice(overrides.indexOf(entry),1);
   }
   columns=next;grouped=category;
   addCell.disabled=columns.length<2;
   for(const column of next){
    if(variableFields.has(column.id))continue;
    const element=node('fieldset'),fields={};element.append(node('legend',column.name));variables.append(element);
    check(element,fields,'category','Treat '+column.name+' as categorical');
    number(element,fields,'min',column.name+' minimum',undefined,undefined,'any');
    number(element,fields,'max',column.name+' maximum',undefined,undefined,'any');
    number(element,fields,'reference',column.name+' reference',undefined,undefined,'any');
    fields.category.disabled=!isScatterMeasurement(column);
    const sync=()=>{
     for(const key of ['min','max','reference'])fields[key].disabled=fields.category.checked;
     overrides.forEach(entry=>syncCell(entry));
    };
    fields.category.addEventListener('change',sync);
    variableFields.set(column.id,{column,element,fields});
    load(fields,{category:!isScatterMeasurement(column)||options?.categoricalIds.includes(column.id),
     ...options?.axes.find(axis=>axis.id===column.id)});
    sync();
   }
   for(const [id,{element}] of variableFields)element.hidden=!next.some(column=>column.id===id);
   for(const input of Object.values(railSettings))input.grouped.disabled=!grouped;
   overrides.forEach(entry=>syncCell(entry));
  },
  capture(){
   const selection=columns.map(column=>variableFields.get(column.id));
   return {...values(settings),categoricalIds:selection.filter(({fields})=>fields.category.checked&&!fields.category.disabled).map(({column})=>column.id),
    axes:selection.filter(({fields})=>!fields.category.checked).map(({column,fields})=>({id:column.id,min:val(fields.min),max:val(fields.max),reference:val(fields.reference)}))
     .filter(item=>item.min!==null||item.max!==null||item.reference!==null),
    cells:overrides.map(({fields})=>{
     const entry=values(fields);
     return {...entry,fitScope:entry.fitScope||null,intervals:entry.intervals||null};
    }),colors:colorOverrides.map(({fields})=>values(fields)),
    rails:Object.fromEntries(Object.entries(railSettings).map(([key,fields])=>{
     const {start,end,width}=rangeFields[key],range=[start,end,width].some(control=>!control.disabled&&control.value!=='')
      ?{start:val(start),end:val(end),...(width.value!==''?{width:val(width)}:{})}:null;
     return [key,{...values(fields),bins:fields.bins.disabled?null:val(fields.bins),grouped:grouped&&fields.grouped.checked,...(range?{range}:{})}];
    }))};
  },
 };
}
