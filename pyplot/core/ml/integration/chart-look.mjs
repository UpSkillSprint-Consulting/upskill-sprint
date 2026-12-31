// Themes and graph options for the charts of one result: for all of them, or for one. The themes are PyPlot's own list and the person's saved
// themes, and the settings are those of the dashboards. Nothing here can reach a number.
import {normalizeQuantileAppearance} from '../../quantile-dashboard-appearance.mjs';
import {listPalettes,listThemes} from '../../theme-catalog.mjs';
import {builder} from './dom.mjs';

const YES_NO=[['','Auto'],['true','Show'],['false','Hide']],SCALES=[['','Auto'],['linear','Linear'],['log','Log'],['reversed','Reversed']];
/**
 * `onPreview(target, settings)` draws without saving, `onPreview(null)` ends that, and `onApply(target, settings)` saves. `target` is '' for all
 * charts, and `settings` is null to go back to the inherited look. Returns {show(view, charts), open(), stop()}.
 */
export function addChartLook(document,parent,{getOwner,authorize,themeStore,onPreview,onApply}){
 const {add,button,field,disclosure,row}=builder(document),{details,body}=disclosure(parent,'Graph options'),form=add(body,'form'),common=row(form);
 const target=field(common,'Graph to edit',{choices:[['','All graphs']]}),themes=()=>[['','Inherited theme'],...listThemes().map(({id,name})=>[id,name])];
 const shared={presetId:field(common,'Theme',{choices:themes()})},saved=field(common,'Saved custom theme',{choices:[['','Choose a saved theme']]});
 Object.assign(shared,{paletteId:field(common,'Palette',{choices:[['','Auto'],...listPalettes('categorical').map(({id,name})=>[id,name])]}),
  ...Object.fromEntries([['fontSize','Font size',8,28],['lineWidth','Line width',.5,8],['markerSize','Marker size',2,18]].map(([key,label,min,max])=>[key,field(common,label,{type:'number',min,max,step:'any',placeholder:'Auto'})])),
  grid:field(common,'Grid lines',{choices:YES_NO}),legend:field(common,'Legend',{choices:YES_NO})});
 const single=add(form,'fieldset');add(single,'legend','This graph only');const fields=row(single);
 const own=Object.fromEntries([['title','Chart title'],['xLabel','Horizontal axis title'],['yLabel','Vertical axis title']].map(([key,label])=>[key,field(fields,label,{maxLength:120,placeholder:'Auto'})]));
 for(const [key,label] of [['xScale','Horizontal scale'],['yScale','Vertical scale']])own[key]=field(fields,label,{choices:SCALES});
 for(const [key,label] of [['xMin','Horizontal minimum'],['xMax','Horizontal maximum'],['yMin','Vertical minimum'],['yMax','Vertical maximum']])own[key]=field(fields,label,{type:'number',step:'any',placeholder:'Auto'});
 for(const [key,label] of [['lineColor','Line color'],['markerColor','Marker color']])own[key]=field(fields,label,{maxLength:7,placeholder:'#RRGGBB'});
 const actions=add(form,'div'),status=add(body,'p');actions.className='pp-result-actions';status.setAttribute('role','status');
 let view=null,custom=null,listed=[],previewing=false,ticket=0;
 const equal=(a,b)=>a.name===b.name&&a.presetId===b.presetId&&JSON.stringify(Object.entries(a.overrides).sort())===JSON.stringify(Object.entries(b.overrides).sort());
 function showSaved(){
  const match=custom&&listed.find(item=>equal(item,custom));
  saved.replaceChildren();add(saved,'option','Choose a saved theme').value='';
  for(const item of listed)add(saved,'option',item.name).value='library:'+item.key;
  if(custom&&!match)add(saved,'option',custom.name+' (saved with this result)').value='result';
  saved.value=!custom?'':match?'library:'+match.key:'result';
 }
 function load(){
  const settings=target.value?view.panels[target.value]:view.appearance;
  for(const [key,input] of Object.entries({...shared,...own}))input.value=settings?.[key]??'';
  custom=settings?.customTheme??null;if(custom)shared.presetId.value=custom.presetId;
  single.hidden=!target.value;showSaved();
 }
 function read(){
  const inputs=Object.entries({...shared,...(target.value?own:{})}).filter(([key,input])=>input.value!==''&&!(key==='presetId'&&custom));
  const values=Object.fromEntries(inputs.map(([key,input])=>[key,input.type==='number'?input.valueAsNumber:key==='grid'||key==='legend'?input.value==='true':input.value]));
  return normalizeQuantileAppearance({...values,...(custom?{customTheme:custom}:{})},{panel:Boolean(target.value)})??null;
 }
 function stop(){if(previewing){previewing=false;onPreview(null);}}
 const guard=action=>{if(!form.reportValidity())return;try{action();}catch(error){status.textContent=error.message;}};
 function apply(settings,message){previewing=false;onApply(target.value,settings);status.textContent=message;}
 shared.presetId.addEventListener('change',()=>{custom=null;showSaved();});
 saved.addEventListener('change',()=>{
  if(saved.value==='result')return;
  const item=listed.find(entry=>'library:'+entry.key===saved.value);custom=item?{name:item.name,presetId:item.presetId,overrides:{...item.overrides}}:null;
  if(item)for(const key of ['paletteId','fontSize','lineWidth','markerSize'])shared[key].value='';
  shared.presetId.value=custom?.presetId??'';showSaved();
 });
 target.addEventListener('change',()=>{stop();load();status.textContent='';});
 button(actions,'Preview',()=>guard(()=>{const settings=read();previewing=true;onPreview(target.value,settings);status.textContent='Preview only. Apply to keep these settings.';}));
 add(actions,'button','Apply graph options').type='submit';
 form.addEventListener('submit',event=>{event.preventDefault();guard(()=>apply(read(),'Graph options applied.'));});
 button(actions,'Discard changes',()=>{stop();load();status.textContent='The saved graph options are back.';});
 button(actions,'Reset to inherited',()=>apply(null,target.value?'This graph uses the settings for all graphs.':'All graphs use the inherited theme.'));
 /** Saved themes belong to the signed-in person, so access is checked again before they are listed. */
 async function list(){
  const mine=++ticket,owner=getOwner?.();if(!owner||!authorize||!themeStore)return;
  const current=()=>mine===ticket&&owner===getOwner();
  try{const allowed=await authorize();if(!current()||!allowed())return;const items=await themeStore.list(owner);if(!current()||!allowed())return;listed=items;showSaved();}
  catch{if(current())status.textContent='Saved themes are not available in this browser.';}
 }
 details.addEventListener('toggle',()=>{if(details.open)void list();else stop();});
 return {stop,open(){details.open=true;target.focus();},
  show(next,charts){
   view=next;const kept=target.value;target.replaceChildren();
   for(const [value,name] of [['','All graphs'],...charts.map(item=>[item.id,item.title])])add(target,'option',name).value=value;
   target.value=charts.some(item=>item.id===kept)?kept:'';load();
  }};
}
