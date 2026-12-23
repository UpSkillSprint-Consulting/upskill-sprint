import {listPalettes} from './theme-catalog.mjs';
import {FUSION_VIEWS,normalizeFusion} from './scatter-fusion.mjs';

export function createFusionControls(document,field,container,prefix){
 const panel=document.createElement('details'),summary=document.createElement('summary');
 panel.open=prefix==='setup-fusion';
 summary.textContent='Scatter & Bubble Fusion';panel.append(summary);container.append(panel);
 const add=(label,key,type,choices,parent=panel)=>field(label,prefix+'-'+key,type,choices,parent);
 const mode=add('Main view','mode','',FUSION_VIEWS);
 const size=add('Bubble size measurement','size','',[]);
 const number=(label,key,min,max,step,placeholder,parent)=>{
  const input=add(label,key,'number',null,parent);
  Object.assign(input,{min,max,step,placeholder});return input;
 };
 const minSize=number('Minimum bubble diameter (px)','minSize',2,60,'any','5');
 const maxSize=number('Maximum bubble diameter (px)','maxSize',2,100,'any','28');
 const bins=number('Hexagon resolution','bins',6,44,1,'Auto');
 const metric=add('Hexagon scale','metric','',[['count','Count'],['percent','Percentage of observations']]);
 const minCount=number('Minimum observations per hexagon','minCount',1,1_000_000,1,'1');
 const bandwidth=number('Density bandwidth multiplier','bandwidth',.25,4,'any','Auto');
 const densityScale=add('Density color scale','densityScale','',[['group','Per group'],['shared','Shared across groups']]);
 const densityRange=add('Density range','densityRange','',[['auto','Auto (resist outliers)'],['full','Full data range']]);
 const levels=number('Contour levels','levels',3,12,1,'7');
 const contours=add('Contour style','contours','',[['filled','Filled contours'],['lines','Contour lines']]);
 const overlay=add('Observation overlay','overlay','',[['none','None'],['scatter','Points'],['bubble','Bubbles']]);
 const palette=add('Aggregate color palette','palette','',[['','Use theme'],...listPalettes('sequential').map(({id,name})=>[id,name])]);
 const opacity=number('Aggregate layer opacity','opacity',.05,1,'any','0.8');
 const appearances={};
 const details=document.createElement('details'),heading=document.createElement('summary');
 heading.textContent='Marginal appearance';details.append(heading);panel.append(details);
 for(const [key,label] of [['top','Layer 1 top'],['right','Layer 1 right'],['outerTop','Layer 2 top'],['outerRight','Layer 2 right']]){
  const section=document.createElement('fieldset'),caption=document.createElement('legend');caption.textContent=label;section.append(caption);
  details.append(section);
  const color=add(label+' color',key+'color','text',null,section);
  Object.assign(color,{pattern:'#[a-fA-F0-9]{6}',maxLength:7,placeholder:'Use theme'});
  appearances[key]={color,opacity:number(label+' opacity',key+'opacity',.05,1,'any','Auto',section),
   width:number(label+' line width',key+'width',.5,8,'any','Auto',section)};
 }
 let active=false;
 function show(controls,value){for(const control of controls)control.disabled=control.parentElement.hidden=!value;}
 const hint=document.createElement('p');hint.className='pp-note';panel.insertBefore(hint,details);
 function sync(){
  const aggregate=mode.value==='hexbin'||mode.value==='density';
  show([bins,metric,minCount],active&&mode.value==='hexbin');
  show([bandwidth,levels,contours,densityScale,densityRange],active&&mode.value==='density');
  show([overlay,opacity,palette],active&&aggregate);
  show([minSize,maxSize],active&&(mode.value==='bubble'||aggregate&&overlay.value==='bubble'));
  show([size],active&&(!aggregate||overlay.value==='bubble'));
  mode.disabled=!active;
  hint.hidden=!active||!aggregate;
  hint.textContent=overlay.value==='none'?'Turn on an observation overlay to use point styles, error bars, custom hover, and point selection.':'Point styles and observation controls apply to the overlay.';
  size.required=active&&(mode.value==='bubble'||aggregate&&overlay.value==='bubble');
  for(const entry of Object.values(appearances))for(const control of Object.values(entry))control.disabled=!active;
 }
 size.addEventListener('change',()=>{
  if(size.value&&mode.value==='scatter')mode.value='bubble';
  if(!size.value&&mode.value==='bubble')mode.value='scatter';
  sync();
 });
 for(const control of [mode,overlay])control.addEventListener('change',sync);
 function setColumns(columns){
  const previous=size.value,Option=document.defaultView.Option;
  size.replaceChildren(new Option('None',''),...columns.map(column=>new Option(column.name+(column.unit?' ('+column.unit+')':''),column.id)));
  size.value=columns.some(column=>column.id===previous)?previous:'';
 }
 function load(enabled,settings,columns=[]){
  active=enabled;panel.hidden=!enabled;
  setColumns(columns);
  const values=normalizeFusion(settings??{});
  for(const [key,control] of Object.entries({mode,bins,metric,minCount,bandwidth,levels,contours,overlay,opacity,minSize,maxSize}))
   control.value=values[key]??'';
  densityScale.value=values.densityScale??'group';
  densityRange.value=values.densityRange??'auto';
  size.value=values.sizeColumnId??'';
  palette.value=values.palette??'';
  for(const [key,entry] of Object.entries(appearances))for(const [name,control] of Object.entries(entry))
   control.value=values.marginalAppearance?.[key]?.[name]??'';
  sync();
 }
 function capture(){
  const marginalAppearance={};
  for(const [key,entry] of Object.entries(appearances)){
   const values=Object.fromEntries(Object.entries(entry).filter(([,control])=>control.value!=='')
    .map(([prop,control])=>[prop,prop==='color'?control.value:control.valueAsNumber]));
   if(Object.keys(values).length)marginalAppearance[key]=values;
  }
  const nums={bins,minCount,bandwidth,levels,opacity,minSize,maxSize};
  return normalizeFusion({mode:mode.value,...(size.value?{sizeColumnId:size.value}:{}),
   metric:metric.value,densityScale:densityScale.value,densityRange:densityRange.value,contours:contours.value,overlay:overlay.value,palette:palette.value,marginalAppearance,
   ...Object.fromEntries(Object.entries(nums).filter(([,control])=>control.value!=='').map(([key,control])=>[key,control.valueAsNumber]))});
 }
 return {panel,load,capture,setColumns,view:()=>active?{mode:mode.value,overlay:overlay.value}:null,
  setPresentation(active){details.hidden=active;}};
}
