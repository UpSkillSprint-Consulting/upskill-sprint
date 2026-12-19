import {adaptiveChoices,adaptiveNumbers,formattingPresets,normalizeAdaptiveFormat} from './adaptive-chart-format.mjs';

export function createAdaptiveFormatView(document,field,form,{listPresets,savePreset,getOwner,sections={}}){
 const panel=document.createElement('details'),heading=document.createElement('summary');
 heading.textContent='Ticks and labels';panel.append(heading);(sections.axes??form).append(panel);
 const select=(label,key,container=panel)=>field(label,'adaptive-'+key,'',adaptiveChoices[key],container);
 const number=(label,key,attributes)=>Object.assign(field(label,'adaptive-'+key,'number',null,panel),
  {placeholder:'Auto',...attributes});
 const inputs={
  xStep:number('Horizontal tick interval','xStep',{step:'any'}),
  yStep:number('Vertical tick interval','yStep',{step:'any'}),
  decimals:number('Tick decimal places','decimals',{min:0,max:8,step:1}),
  tickFontSize:number('Axis tick font size (px)','tickFontSize',{min:8,max:28,step:1}),
  labels:select('Axis label display','labels'),
  legend:select('Legend visibility','legend',sections.legend),
  legendPosition:select('Legend position','legendPosition',sections.legend),
  legendOrder:select('Legend order','legendOrder',sections.legend),
  grouping:select('Axis thousands separators','grouping'),
  xScale:select('Horizontal axis scale','xScale'),
  yScale:select('Vertical axis scale','yScale'),
  xUnit:Object.assign(field('Horizontal axis unit','adaptive-xUnit','text',null,panel),{placeholder:'Auto',maxLength:32}),
  yUnit:Object.assign(field('Vertical axis unit','adaptive-yUnit','text',null,panel),{placeholder:'Auto',maxLength:32}),
 };
 const section=(title,target=form)=>{
  const details=document.createElement('details'),caption=document.createElement('summary');
  caption.textContent=title;details.append(caption);target.append(details);return details;
 };
 const panels=section('Panel layout',sections.layout),points=section('Dense charts',sections.appearance),
  presets=section('Formatting presets',sections.presets);
 for(const [key,label,container] of [
  ['panelColumns','Grid column limit',panels],['panelGap','Panel spacing (px)',panels],
  ['panelMinWidth','Minimum panel width (px)',panels],['pointSize','Dense point size (px)',points],
  ['pointOpacity','Dense point opacity',points],
 ]){
  const [min,max,step]=adaptiveNumbers[key];
  inputs[key]=Object.assign(field(label,'adaptive-'+key,'number',null,container),{min,max,step:step??'any',placeholder:'Auto'});
 }
 inputs.panelAxes=field('Panel axes','adaptive-panelAxes','',adaptiveChoices.panelAxes,panels);
 inputs.density=field('Display density','adaptive-density','',adaptiveChoices.density,points);
 const preset=field('Formatting preset','formattingPreset','',[['','Auto'],...Object.keys(formattingPresets).map(name=>[name,name])],presets);
 const name=Object.assign(field('New preset name','formattingPresetName','text',null,presets),{maxLength:64});
 const save=document.createElement('button');save.type='button';save.textContent='Save formatting preset';
 const status=document.createElement('output');status.setAttribute('role','status');presets.append(save,status);
 let showOrder=true;
 let custom=new Map(),loading=0;
 function fill(settings,forceLegend=false){
  for(const [key,input] of Object.entries(inputs)){
   input.value=settings[key]??(input.tagName!=='SELECT'?'':key==='legend'&&forceLegend?'show':'auto');
  }
  sync();
 }
 function capture(){
  return normalizeAdaptiveFormat(Object.fromEntries(Object.entries(inputs)
   .filter(([,input])=>!input.parentElement.hidden&&!input.closest('details').hidden&&(input.value!==''||input.validity.badInput))
   .map(([key,input])=>[key,input.type==='number'?input.valueAsNumber:input.value.trim()])));
 }
 async function refresh(){
  const ticket=++loading,owner=getOwner();
  custom=new Map();
  for(const option of [...preset.options])if(option.dataset.saved)option.remove();
  if(!owner)return;
  try{
   const entries=await listPresets(owner);
   if(ticket!==loading||owner!==getOwner())return;
   for(const entry of entries){
    const option=new document.defaultView.Option(entry.name,'saved:'+entry.key);
    option.dataset.saved='';preset.add(option);custom.set(option.value,entry.settings);
   }
  }catch{if(ticket===loading)status.textContent='Saved formatting presets are unavailable.';}
 }
 preset.addEventListener('change',()=>{
  fill(custom.get(preset.value)??formattingPresets[preset.value]??{});
  status.textContent='Apply graph options to use this formatting.';
 });
 save.addEventListener('click',async()=>{
  const owner=getOwner();
  if(!owner)return;
  try{
   const entry=await savePreset(owner,name.value,capture(),()=>owner===getOwner());
   if(owner!==getOwner())return;
   await refresh();preset.value='saved:'+entry.key;name.value='';status.textContent='Formatting preset saved.';
  }catch(error){status.textContent=error.name==='ConstraintError'?'A preset with that name already exists.':error.message;}
 });
 function sync(){
  inputs.legendPosition.parentElement.hidden=inputs.legend.value==='hide';
  inputs.legendOrder.parentElement.hidden=!showOrder||inputs.legend.value==='hide';
 }
 inputs.legend.addEventListener('change',sync);
 return {
  load(graph,{x=true,y=true,legendOrder=true,probability=false,logX=false,logY=false,
   panelLayout=false,sharedAxes=false,pointChart=false}={}){
   showOrder=legendOrder;
   const settings=graph.formatting?.adaptive??{};
   fill(settings,graph.legend);preset.value='';status.textContent='';name.value='';
   inputs.xStep.parentElement.hidden=!x;
   inputs.yStep.parentElement.hidden=!y;
   inputs.decimals.parentElement.hidden=!x&&!y;
   inputs.grouping.parentElement.hidden=!x&&!y;
   inputs.xUnit.parentElement.hidden=!x;
   inputs.yUnit.parentElement.hidden=!y||probability;
   inputs.xScale.parentElement.hidden=!logX;
   inputs.yScale.parentElement.hidden=!logY;
   panels.hidden=!panelLayout;
   inputs.panelAxes.parentElement.hidden=!sharedAxes;
   points.hidden=!pointChart;
   inputs.yStep.parentElement.firstElementChild.textContent=probability?'Vertical tick interval (percentage points)':'Vertical tick interval';
   sync();
  },
  capture,refresh,
 };
}
