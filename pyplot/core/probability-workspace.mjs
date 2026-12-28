import {DISTRIBUTION_CATALOG,createProbabilityModel,probabilityQuantile,probabilityRegion,empiricalDistributions,empiricalConfidenceInterval,specificationTails} from './probability-distributions.mjs';
import {adaptiveChoices,axisTickStyle,plotlyLegendOptions,showChartLegend,panelColumns,orderPlotlyLegend} from './adaptive-chart-format.mjs';
import {customizeChartImage,chartLegendEntries,hasImageOptions,imageDimensions} from './chart-image-export.mjs';
import {MAX_PROBABILITY_DISPLAY_DECIMALS,normalizeProbabilityResult,probabilityFormattingKeys,PROBABILITY_AREA_COLORS} from './probability-result-contract.mjs';
import {createSavedThemeStore} from './saved-themes.mjs';
import {loadPlotly} from './plotly-renderer.mjs';
import {lightPicture} from './light-picture.mjs';
import {createPlotlyThemeTemplate,markColor} from './plotly-theme-adapter.mjs';
import {DEFAULT_THEME_ID,listThemes} from './theme-catalog.mjs';
import {distributionDefinition,fitDistribution} from './distribution-fit.mjs';
import {createChartSizingView} from './chart-sizing-view.mjs';
import {chartHeight as explicitChartHeight,observeChartSize} from './chart-sizing.mjs';

const displayNumber=new Intl.NumberFormat('en-US',{maximumFractionDigits:MAX_PROBABILITY_DISPLAY_DECIMALS,useGrouping:false});
const format=value=>Number.isFinite(value)?displayNumber.format(value).replace(/^-0$/,'0'):value===Infinity?'∞':value===-Infinity?'−∞':'Unavailable';
const displayCell=value=>typeof value==='number'?format(value):String(value??'—');
const plotText=value=>String(value).replace(/[&<>]/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;'})[char]);
const colorChannels=color=>[1,3,5].map(offset=>Number.parseInt(color.slice(offset,offset+2),16));
function areaLabelBackground(color){
 const [r,g,b]=colorChannels(color).map(value=>value/255)
  .map(channel=>channel<=.04045?channel/12.92:((channel+.055)/1.055)**2.4);
 return .2126*r+.7152*g+.0722*b>.179?'#000000':'#ffffff';
}
const catalog=new Map(DISTRIBUTION_CATALOG.map(entry=>[entry.id,entry]));
const isNumeric=column=>['number','integer'].includes(column.type);
const limits={worksheet:500000,listed:10000};
const areaOperations=['left','right','between','outside','quantile'];
const csvCell=value=>'"'+String(value??'').replaceAll('"','""')+'"';
function parseNumbers(text){
 const items=text.trim().split(/[\s,]+/u);
 if(!text.trim()||items.length>limits.listed||items.some(item=>!Number.isFinite(Number(item))))throw new RangeError('Enter up to 10,000 finite numbers.');
 return items.map(Number);
}
function selectedNumbers(sorted,count=401){
 if(sorted.length<=count)return sorted;
 return Array.from({length:count},(_,i)=>sorted[Math.round(i*(sorted.length-1)/(count-1))]);
}

import {addSettingsSidebar} from './settings-sidebar.mjs';

export function createProbabilityWorkspace({document,api,authorize,getOwner=()=>null,host,onRecord,onChange}){
 const root=host??document.getElementById('pp-probability-distributions'),browser=document.defaultView;
 const element=(tag,text='')=>{const el=document.createElement(tag);el.textContent=text;return el;};
 root.classList.add('pp-probability-workspace');
 const controls=(tag='fieldset')=>{
  const node=element(tag);node.className='pp-probability-controls';return node;
 };
 const section=(parent,title)=>{
  const group=controls();group.append(element('legend',title));parent.append(group);return group;
 };
 const disclosure=title=>{
  const node=element('details');node.append(element('summary',title));return node;
 };
 const option=(value,label)=>new browser.Option(label,value);
 const form=element('form'),analysis=disclosure('Analysis settings');
 analysis.open=!host;
 const fields=section(analysis,'Calculation inputs'),primary=controls(),secondary=controls();
 primary.append(element('legend','Distribution A'));secondary.append(element('legend','Distribution B'));
 const field=(parent,label,input)=>{
  input.setAttribute('aria-label',label);
  const wrapper=element('label',label+' ');wrapper.className='pp-field';wrapper.append(input);parent.append(wrapper);return input;
 };
 const select=(parent,label,choices)=>{
  const input=element('select');input.append(...choices.map(([value,name])=>option(value,name)));return field(parent,label,input);
 };
 const input=(parent,label,type,value='')=>{
  const control=element('input');control.type=type;control.value=value;return field(parent,label,control);
 };
 const mode=select(fields,'Analysis mode',[['single','Single distribution'],['vary','Vary parameters'],['compare','Compare distributions'],
  ['region','View probability'],['empirical','Empirical probabilities'],['observed','Observed vs. theoretical']]);
 const operation=select(fields,'Calculation',[['cdf','Cumulative probability'],['pdf','Density or mass'],['quantile','Inverse cumulative probability'],
  ['left','At or below cutoff'],['right','Above cutoff'],['between','Between cutoffs'],['outside','Outside cutoffs']]);
 const curve=select(fields,'Chart scale',[['auto','Auto'],['cdf','Cumulative probability'],['pdf','Density or mass']]);
 const query=select(fields,'Input source',[['constant','Constant or list'],['column','Worksheet column']]);
 const argumentsInput=input(fields,'Input values','text','0');
 const upper=input(fields,'Upper cutoff','number','1');upper.step='any';
 const fit=input(fields,'Fit distribution A from the active worksheet','checkbox');
 const interpretation=element('p');
 fields.append(interpretation);
 const worksheet=controls();worksheet.append(element('legend','Active worksheet'));
 const measure=select(worksheet,'Measurement or calculation column',[]);
 const group=select(worksheet,'Group by',[]);
 const spec=controls();spec.append(element('legend','Empirical estimates and specification limits'));
 const specLower=input(spec,'Lower specification limit','number');specLower.step='any';
 const specUpper=input(spec,'Upper specification limit','number');specUpper.step='any';
 const confidence=select(spec,'Empirical confidence level',[['off','Off'],['90','90%'],['95','95%'],['99','99%']]);
 const formatting=disclosure('Chart formatting and export options');
 const appearance=section(formatting,'Appearance');
 const label=input(appearance,'Chart title','text');label.maxLength=120;
 const theme=select(appearance,'Theme',listThemes().map(item=>[item.id,item.label??item.name??item.id]));theme.value=DEFAULT_THEME_ID;
 const savedTheme=select(appearance,'Saved custom theme',[['','Choose a saved theme']]);
 const themeStatus=element('output');themeStatus.setAttribute('aria-live','polite');appearance.append(themeStatus);
 const modelWidth=input(appearance,'Theoretical line width','number');modelWidth.min=1;modelWidth.max=8;
 const regions=section(formatting,'Probability areas');
 const showAreas=input(regions,'Show shaded probability areas','checkbox');showAreas.checked=true;
 const showAreaLabels=input(regions,'Show probability labels on chart','checkbox');
 const showAllAreas=input(regions,'Show all three regions','checkbox');
 const lowerAreaColor=input(regions,'Lower tail color','color',PROBABILITY_AREA_COLORS.lowerAreaColor);
 const middleAreaColor=input(regions,'Middle region color','color',PROBABILITY_AREA_COLORS.middleAreaColor);
 const upperAreaColor=input(regions,'Upper tail color','color',PROBABILITY_AREA_COLORS.upperAreaColor);
 const areaColors={lowerAreaColor,middleAreaColor,upperAreaColor};
 const shading=input(regions,'Region shading opacity','number');shading.min=0;shading.max=1;shading.step='any';
 const groups=section(formatting,'Observed groups');
 const groupLayout=select(groups,'Observed group layout',[['overlay','Overlay'],['grid','Panel grid'],['single','Single group']]);
 const activeGroup=select(groups,'Selected observed group',[]);
 const sharedAxes=select(groups,'Panel axes',adaptiveChoices.panelAxes);
 const observedWidth=input(groups,'Observed line width','number');observedWidth.min=1;observedWidth.max=8;
 const groupColor=input(groups,'Selected observed group color','text');groupColor.placeholder='#126d8a or blank for Auto';
 const axes=section(formatting,'Axes and probe');
 const xMin=input(axes,'Chart X minimum','number');xMin.step='any';
 const xMax=input(axes,'Chart X maximum','number');xMax.step='any';
 const yMin=input(axes,'Chart Y minimum','number');yMin.step='any';
 const yMax=input(axes,'Chart Y maximum','number');yMax.step='any';
 const xStep=input(axes,'X tick interval','number');xStep.step='any';xStep.min='0';
 const yStep=input(axes,'Y tick interval','number');yStep.step='any';yStep.min='0';
 const decimals=input(axes,'Tick decimal places','number');decimals.min=0;decimals.max=MAX_PROBABILITY_DISPLAY_DECIMALS;
 const probe=input(axes,'Probe cumulative probability at X','number');probe.step='any';
 const probeReadout=element('output');probeReadout.setAttribute('aria-live','polite');axes.append(probeReadout);
 const legacySize=element('div');
 const width=input(legacySize,'Chart width (px, optional)','number');
 const height=input(legacySize,'Chart height (px, optional)','number');
 const ratio=select(legacySize,'Aspect ratio',[['auto','Auto'],['1','1:1'],['1.5','3:2'],['1.7777777778','16:9']]);
 const layoutControls=section(formatting,'Legend');
 const legendMode=select(layoutControls,'Legend',adaptiveChoices.legend);
 const legendPosition=select(layoutControls,'Legend position',adaptiveChoices.legendPosition);
 const legendOrder=select(layoutControls,'Legend order',adaptiveChoices.legendOrder);
 const exports=section(formatting,'Image export');
 const exportWidth=input(exports,'Export width (px)','number');exportWidth.min=240;exportWidth.max=4800;
 const exportHeight=input(exports,'Export height (px)','number');exportHeight.min=240;exportHeight.max=4800;
 const exportScale=select(exports,'PNG resolution',[['auto','Auto'],['2','2×'],['3','3×']]);
 const exportBackground=select(exports,'Export background',adaptiveChoices.exportBackground);
 const exportLegend=select(exports,'Export legend',adaptiveChoices.exportLegend);
 const exportSummary=select(exports,'Export summary',adaptiveChoices.exportSummary);
 const reset=element('button','Reset all formatting to Auto');reset.type='button';formatting.append(reset);
 const modelControls=parent=>{
  const family=select(parent,'Distribution',DISTRIBUTION_CATALOG.map(d=>[d.id,d.label]));
  const parameters=controls('div');parameters.classList.add('pp-probability-parameters');parent.append(parameters);
  const origin=select(parent,'Discrete weights source',[['manual','Entered pairs'],['worksheet','Worksheet columns']]);
  const customLabel=element('label','Value and probability pairs, one pair per line ');customLabel.className='pp-field';
  const custom=element('textarea');custom.rows=3;custom.value='0, 0.5\n1, 0.5';customLabel.append(custom);parent.append(customLabel);
  const values=select(parent,'Discrete values column',[]),weights=select(parent,'Discrete probabilities column',[]);
  const color=input(parent,'Series color','color',parent===primary?'#126d8a':'#a04924');
  let inputs=[];
  function update(){
   const choices=catalog.get(family.value).parameters;
   parameters.replaceChildren();
   inputs=choices.map(item=>{
    const control=input(parameters,item.label,'number',item.value);
    control.step=item.integer?'1':'any';return control;
   });
   show();
  }
  function show(){
   const visible=family.value==='custom-discrete';
   origin.parentElement.hidden=!visible;customLabel.hidden=!visible||origin.value!=='manual';
   values.parentElement.hidden=weights.parentElement.hidden=!visible||origin.value!=='worksheet';
  }
  family.addEventListener('change',update);origin.addEventListener('change',show);update();
  return {family,origin,custom,values,weights,color,update,show,parameters:()=>inputs.map(control=>control.valueAsNumber),
   capture(){return {family:family.value,origin:origin.value,custom:custom.value,values:values.value,weights:weights.value,
    color:color.value,parameters:inputs.map(control=>control.value)};},
   restore(saved){
    family.value=saved.family;update();origin.value=saved.origin;custom.value=saved.custom;
    values.value=saved.values;weights.value=saved.weights;color.value=saved.color;
    inputs.forEach((control,index)=>{control.value=saved.parameters[index];});show();
   }};
 };
 const first=modelControls(primary),second=modelControls(secondary);
 const run=element('button',host?'Apply changes':'Analyze distributions');run.type='submit';
 const discard=element('button','Discard changes');discard.type='button';discard.hidden=true;
 const cancel=element('button','Cancel calculation');cancel.type='button';cancel.hidden=true;
 const status=element('p');status.setAttribute('role','status');
 const plot=element('div');plot.setAttribute('role','group');plot.setAttribute('aria-label','Probability distribution chart');
 plot.dataset.ppChartFrame='';
 const summary=element('div'),actions=element('div'),simulation=controls();
 const exportActions=disclosure('Export and worksheet');
 const simulationOptions=disclosure('Generate sample data');
 const resultTools=element('div');resultTools.className='pp-probability-actions';
 const saveActions=element('div');saveActions.className='pp-probability-actions';
 const sampleSize=input(simulation,'Sample size','number',100),seed=input(simulation,'Random seed','number',42);
 simulation.prepend(element('legend','Simulation from distribution A'));
 const makeSample=element('button','Generate sample worksheet');makeSample.type='button';simulation.append(makeSample);
 const canvas=element('div');
 canvas.append(plot);
 let chartSize=null;
 const sizing=createChartSizingView(document,canvas,(_id,next)=>{
  chartSize=next;canvas.style.width='';width.value='';height.value='';ratio.value='auto';
  saveFormatting();redraw();
 });
 const dashboard=element('div');
 dashboard.className='pp-probability-dashboard';
 const result=element('div');result.className='pp-probability-result';
 // The settings use the whole width until there is a chart to put beside them.
 const showResult=on=>{dashboard.dataset.ppResult=on?'shown':'none';};
 showResult(Boolean(host));
 actions.className='pp-probability-actions';summary.className='pp-probability-summary';
 const summaryToggle=element('button','Show data summary');summaryToggle.type='button';summaryToggle.hidden=true;
 summaryToggle.setAttribute('aria-expanded','false');
 summary.hidden=true;
 function showSummary(show){
  summary.hidden=!show;
  summaryToggle.textContent=show?'Hide data summary':'Show data summary';
  summaryToggle.setAttribute('aria-expanded',String(show));
 }
 summaryToggle.addEventListener('click',()=>{showSummary(summary.hidden);saveFormatting();});
 const runActions=element('div');runActions.className='pp-probability-actions';
 runActions.append(run,discard,cancel);
 analysis.append(worksheet,primary,secondary,spec);
 runActions.classList.add('pp-plot-setup-footer');
 form.append(analysis,formatting,runActions);
 exportActions.append(actions);simulationOptions.append(simulation);
 resultTools.append(summaryToggle,saveActions,exportActions,simulationOptions,sizing.controls);
 const settingsPanel=element('div');settingsPanel.className='pp-probability-settings';settingsPanel.hidden=Boolean(host);settingsPanel.append(form);
 result.append(status,sizing.viewport,resultTools,summary);dashboard.append(settingsPanel,result);root.append(dashboard);
 const settingsSidebar=addSettingsSidebar({document,container:settingsPanel,content:form});
 const groupColors=new Map(),modelColors=['#126d8a','#a04924'];
 const numeric=control=>Number.isFinite(control.valueAsNumber)?control.valueAsNumber:undefined;
 const tickPlaces=()=>Math.max(0,Math.min(Math.trunc(numeric(decimals)??MAX_PROBABILITY_DISPLAY_DECIMALS),MAX_PROBABILITY_DISPLAY_DECIMALS));
 let dataset=null,ready=false,revision=0,renderer,output=null,running=false,drawQueue=Promise.resolve();
 let committed=null,restoreGroup=null,restoring=false,completion;
 let editing=false,editTrigger;
 const themeStore=createSavedThemeStore(()=>browser.indexedDB.open('pyplot-saved-themes',1));
 let pickedTheme=null,listedThemes=[],themeTicket=0;
 function renderThemePicker(){
  savedTheme.replaceChildren(option('','Choose a saved theme'),...listedThemes.map(item=>option('local:'+item.key,item.name)));
  if(!pickedTheme)return;
  const match=listedThemes.find(item=>item.name===pickedTheme.name&&item.presetId===pickedTheme.presetId&&
   [...new Set([...Object.keys(item.overrides),...Object.keys(pickedTheme.overrides)])]
    .every(key=>item.overrides[key]===pickedTheme.overrides[key]));
  if(match)savedTheme.value='local:'+match.key;
  else{
   savedTheme.append(option('chart',pickedTheme.name+' (saved with chart)'));
   savedTheme.value='chart';
  }
 }
 async function loadThemes(){
  const ticket=++themeTicket,owner=getOwner();
  if(!ready||!owner)return;
  themeStatus.textContent='';
  try{
   const allowed=await authorize();
   if(ticket!==themeTicket||!ready||owner!==getOwner()||!allowed())return;
   const available=await themeStore.list(owner);
   if(ticket!==themeTicket||!ready||owner!==getOwner())return;
   listedThemes=available;renderThemePicker();
  }catch{
   if(ticket===themeTicket&&ready&&owner===getOwner())themeStatus.textContent='Saved themes are unavailable in this browser.';
  }
 }
 savedTheme.addEventListener('change',()=>{
  if(savedTheme.value==='chart')return;
  const selected=listedThemes.find(item=>'local:'+item.key===savedTheme.value);
  pickedTheme=selected?{name:selected.name,presetId:selected.presetId,overrides:selected.overrides}:null;
  if(pickedTheme)theme.value=pickedTheme.presetId;
  renderThemePicker();saveFormatting();redraw();
 });
 theme.addEventListener('change',()=>{pickedTheme=null;renderThemePicker();});
 const controlsByKey={mode,operation,curve,query,argumentsInput,upper,fit,measure,group,theme,xMin,xMax,width,height,label,
  specLower,specUpper,confidence,groupLayout,activeGroup,sharedAxes,legendMode,legendPosition,legendOrder,yMin,yMax,xStep,yStep,
  decimals,ratio,observedWidth,modelWidth,probe,showAreas,showAreaLabels,showAllAreas,...areaColors,shading,
  exportWidth,exportHeight,exportScale,exportBackground,exportLegend,exportSummary,sampleSize,seed};
 const settings=()=>Object.fromEntries(Object.entries(controlsByKey).map(([key,control])=>
  [key,control.type==='checkbox'?control.checked:control.value]));
 function capture(){
  const models=[first.capture(),second.capture()],values=settings();
  const needsSource=Boolean(values.measure||values.group||models.some(model=>model.values||model.weights));
  return normalizeProbabilityResult({settings:values,models,source:needsSource&&dataset?{datasetId:dataset.id,version:dataset.version}:null,
   groupColors:[...groupColors],showSummary:!summary.hidden,formattingOpen:formatting.open,canvasWidth:canvas.style.width,customTheme:pickedTheme,chartSize});
 }
 function saveFormatting(){
  if(!committed||!output||running||restoring||editing)return;
  try{
   const values=settings();
   const next=normalizeProbabilityResult({...committed,
    settings:{...committed.settings,...Object.fromEntries(probabilityFormattingKeys.map(key=>[key,values[key]]))},
    models:committed.models.map((model,index)=>({...model,color:[first,second][index].color.value})),
    groupColors:[...groupColors],showSummary:!summary.hidden,formattingOpen:formatting.open,canvasWidth:canvas.style.width,customTheme:pickedTheme,chartSize});
   if(JSON.stringify(next)!==JSON.stringify(committed)){committed=next;onChange?.(next);}
  }catch(error){status.textContent=error.message;}
 }
 function restoreSettings(request,source){
  const saved=normalizeProbabilityResult(request);
  adopt(source);
  for(const [key,value] of Object.entries(saved.settings)){
   if(key==='activeGroup')continue;
   const control=controlsByKey[key];
   if(control.type==='checkbox')control.checked=value;else control.value=value;
  }
  [first,second].forEach((control,index)=>control.restore(saved.models[index]));
  pickedTheme=saved.customTheme??null;renderThemePicker();
  groupColors.clear();for(const [name,color] of saved.groupColors)groupColors.set(name,color);
  restoreGroup=saved.settings.activeGroup;
  showSummary(saved.showSummary);formatting.open=saved.formattingOpen;canvas.style.width=saved.canvasWidth;chartSize=saved.chartSize??null;
  update();
  return saved;
 }
 function openSettings(section,focus){
  if(host&&!editing){
   if(!committed||running)return;
   editing=true;editTrigger=document.activeElement;
   settingsPanel.hidden=false;discard.hidden=false;
  }
  section.open=true;settingsSidebar.reset();settingsSidebar.refresh();focus.focus();
 }
 function endEdit({restoreFocus=true}={}){
  if(!editing)return;
  editing=false;discard.hidden=true;settingsPanel.hidden=true;settingsSidebar.reset();
  if(restoreFocus&&editTrigger?.isConnected)editTrigger.focus({preventScroll:true});
  editTrigger=null;
 }
 function discardEdit(){
  if(!editing||!committed)return;
  revision++;running=false;
  restoreSettings(committed,dataset);
  selectObservedGroup(output?.empirical??[]);
  sizing.load(output?'probability':null,chartSize);
  endEdit();
  redraw();
 }
 discard.addEventListener('click',discardEdit);
 settingsPanel.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&editing){
   event.preventDefault();event.stopPropagation();discardEdit();
  }
 });
 const observed=()=>['empirical','observed'].includes(mode.value);
 const theoretical=()=>mode.value!=='empirical';
 const pair=()=>['compare','vary'].includes(mode.value);
 function hasColumnQuery(){return query.value==='column'&&!observed()&&mode.value!=='region';}
 function update(){
  for(const control of form.querySelectorAll('input,select,textarea'))control.disabled=running;
  spec.hidden=!observed();
  groups.hidden=!observed();
  regions.hidden=!theoretical()||!areaOperations.includes(operation.value);
  shading.parentElement.hidden=!showAreas.checked;
  primary.hidden=!theoretical();secondary.hidden=!pair();
  second.family.disabled=running||mode.value==='vary';
  if(mode.value==='vary'&&second.family.value!==first.family.value){second.family.value=first.family.value;second.update();}
  first.show();second.show();
  const region=['between','outside'].includes(operation.value);
  const allRegions=region&&showAllAreas.checked;
  showAllAreas.parentElement.hidden=!region;
  lowerAreaColor.parentElement.hidden=!allRegions&&!['left','quantile','outside'].includes(operation.value);
  middleAreaColor.parentElement.hidden=!allRegions&&operation.value!=='between';
  upperAreaColor.parentElement.hidden=!allRegions&&!['right','outside'].includes(operation.value);
  const useQuery=hasColumnQuery();
  const canFit=mode.value==='observed'&&Boolean(distributionDefinition(first.family.value));
  fit.parentElement.hidden=!canFit;fit.disabled=running||!canFit;
  query.parentElement.hidden=observed()||mode.value==='region';upper.parentElement.hidden=!region;
  worksheet.hidden=!useQuery&&!observed();group.parentElement.hidden=!observed();
  argumentsInput.parentElement.hidden=useQuery;
  interpretation.textContent=operation.value==='between'?'Between reports P(lower < X ≤ upper).':
   operation.value==='outside'?'Outside reports P(X ≤ lower) + P(X > upper).':
   operation.value==='quantile'?'Enter probabilities from 0 to 1. Empirical and discrete results use the first value whose cumulative probability reaches the input.':'';
  run.disabled=!ready||running;cancel.hidden=!running;
  simulationOptions.hidden=!output?.models.length;
  exportActions.hidden=!output;
 }
 form.addEventListener('change',event=>{
  if(event.target===mode&&mode.value==='region')operation.value='left';
  if(event.target===operation&&operation.value==='pdf'&&observed())curve.value='cdf';
  update();
 });
 function columnChoices(control,columns,placeholder){
  const prior=control.value;
  control.replaceChildren(option('',placeholder),...columns.map(column=>option(column.id,column.name)));
  if(columns.some(column=>column.id===prior))control.value=prior;
 }
 function clear(){
  endEdit({restoreFocus:false});
  showResult(Boolean(host));
  revision++;running=false;output=null;committed=null;restoring=false;restoreGroup=null;renderer?.purge(plot);plot.replaceChildren();
  sizing.load(null);
  actions.replaceChildren();saveActions.replaceChildren();summary.replaceChildren();summaryToggle.hidden=true;probeReadout.textContent='';status.textContent='';update();
 }
 cancel.addEventListener('click',()=>editing?discardEdit():clear());
 function adopt(next){
  if(dataset?.id===next?.id&&dataset?.version===next?.version)return;
  clear();dataset=next;groupColors.clear();activeGroup.replaceChildren();
  const columns=dataset?.columns??[],numbers=columns.filter(isNumeric);
  columnChoices(measure,numbers,'Choose a numeric column');
  columnChoices(group,columns,'No grouping');
  for(const control of [first.values,first.weights,second.values,second.weights])columnChoices(control,numbers,'Choose a numeric column');
  update();
 }
 async function readColumns(ids,current){
  const source=dataset;
  if(!source||ids.some(id=>!id))throw new RangeError('Choose the required worksheet columns.');
  if(source.rowCount>limits.worksheet)throw new RangeError('Analyze up to 500,000 worksheet rows. Filter or subset larger worksheets first.');
  const unique=[...new Set(ids)];
  const columns=new Map(unique.map(id=>[id,[]]));
  for(let offset=0;offset<source.rowCount;offset+=1000){
   if(!current())return null;
   const page=await api.range({datasetId:source.id,version:source.version,offset,limit:1000,columnIds:unique});
   if(!current())return null;
   if(page.offset!==offset||page.version!==source.version||page.datasetId!==source.id)throw new Error('The worksheet revision changed.');
   for(const {column,values} of page.columns)columns.get(column.id).push(...values);
  }
  return ids.map(id=>columns.get(id));
 }
 async function weightsFrom(control,current){
  if(control.family.value!=='custom-discrete')return [];
  if(control.origin.value==='worksheet'){
   if(dataset?.rowCount>limits.listed)throw new RangeError('Custom weights may contain up to 10,000 rows.');
   const columns=await readColumns([control.values.value,control.weights.value],current);
   return columns?.[0].map((value,i)=>[value,columns[1][i]])??[];
  }
  return control.custom.value.trim().split(/\r?\n/u).map(row=>{
   const pair=parseNumbers(row);
   if(pair.length!==2)throw new RangeError('Each custom row needs one value and one probability.');
   return pair;
  });
 }
 function chartRange(model,outside=[]){
  const start=numeric(xMin)??(Number.isFinite(model.low)&&(!model.discrete||Number.isFinite(model.high))?
   model.low:probabilityQuantile(model,.002));
  const end=numeric(xMax)??(Number.isFinite(model.high)?model.high:probabilityQuantile(model,.998));
  if(!outside.length||model.discrete)return [start,end];
  const pad=(end-start)*.05;
  return [
   numeric(xMin)??Math.max(model.low,Math.min(start,outside[0]-pad)),
   numeric(xMax)??Math.min(model.high,Math.max(end,outside[1]+pad)),
  ];
 }
 function massCount(model,a,b){
  return model.points?model.points.filter(value=>value>=a&&value<=b).length:Math.floor(b)-Math.ceil(a)+1;
 }
 function chosenChart(models,empirical){
  const mixed=models.some(model=>model.discrete)&&models.some(model=>!model.discrete);
  if(empirical.length||mixed||curve.value==='cdf')return 'cdf';
  return 'pdf';
 }
 function figure(data){
  const {models,empirical,op,args,cutoff}=data;
  const split=['between','outside'].includes(op);
  const allRegions=split&&showAllAreas.checked;
  const outside=op==='outside'||allRegions?[args[0],cutoff]:[];
  const wide=data.metric==='pdf'&&models.some(model=>model.discrete&&massCount(model,...chartRange(model))>701);
  const metric=wide?'cdf':data.metric;
  const places=tickPlaces();
  const xFormat='.'+places+'~f',yFormat='.'+places+(metric==='cdf'?'~%':'~f');
  const hovertemplate='Value: %{x:'+xFormat+'}<br>'+(metric==='cdf'?'Cumulative probability':'Density or mass')+': %{y:'+yFormat+'}';
  const overrides=pickedTheme?.overrides??{};
  const template=createPlotlyThemeTemplate(theme.value||undefined,overrides);
  const palettes=template.layout.colorway;
  const colors=[first.color.value,second.color.value].map((color,index)=>
   color!==modelColors[index]?color:overrides.paletteId?palettes[index]:markColor(color,template.layout.plot_bgcolor));
  const traces=[],areaLabels=[];
  const lo=xMin.valueAsNumber,hi=xMax.valueAsNumber;
  if(Number.isFinite(lo)&&Number.isFinite(hi)&&lo>=hi)throw new RangeError('Chart X minimum must be less than the maximum.');
  for(const [index,model] of models.entries()){
   const [start,end]=chartRange(model,outside);
   const a=Number.isFinite(start)?start:0,b=Number.isFinite(end)&&end>start?end:a+1;
   const lattice=model.discrete&&!model.points;
   const width=lattice?Math.floor(b)-Math.ceil(a)+1:0;
   let x=model.points?selectedNumbers(model.points.filter(value=>value>=a&&value<=b)):
    lattice?(width>0?Array.from({length:Math.min(width,701)},(_,j)=>Math.ceil(a)+Math.round(j*(width-1)/Math.max(1,Math.min(width,701)-1))):[]):
     Array.from({length:401},(_,j)=>a+(b-a)*j/400);
   const cutoffValues=op==='quantile'?[probabilityQuantile(model,args[0])]:[args[0],...(['between','outside'].includes(op)?[cutoff]:[])];
   if(!model.discrete||metric==='cdf'){
    for(const v of cutoffValues)if(Number.isFinite(v)&&v>=a&&v<=b)x.push(v);
   }
   if(outside.length&&!model.discrete){
    const [centerStart,centerEnd]=chartRange(model);
    // Keep the original density resolution when a distant cutoff expands the automatic range.
    if(Number.isFinite(centerStart)&&Number.isFinite(centerEnd)&&(a<centerStart||b>centerEnd)){
     for(let i=0;i<=400;i++)x.push(centerStart+(centerEnd-centerStart)*i/400);
    }
   }
   x=[...new Set(x)].sort((left,right)=>left-right);
   const y=x.map(value=>model[metric](value)).map(value=>Number.isFinite(value)?value:null);
   const name=plotText(model.label)+' '+(index===0?'A':'B'),color=colors[index];
   traces.push(model.discrete&&metric==='pdf'?{type:'bar',x,y,name,hovertemplate,marker:{color},opacity:.72}:
    {type:'scatter',mode:'lines',x,y,name,hovertemplate,line:{color,width:numeric(modelWidth)??overrides.lineWidth,shape:model.discrete?(wide?'linear':'hv'):'linear'}});
   if(areaOperations.includes(op)){
    const low=op==='quantile'?probabilityQuantile(model,args[0]):args[0],high=split?cutoff:low;
    const lower={label:'Lower tail',from:-Infinity,to:low,color:lowerAreaColor.value,probability:()=>model.cdf(low)};
    const middle={label:'Middle',from:low,to:high,color:middleAreaColor.value,probability:()=>probabilityRegion(model,'between',low,high)};
    const upper={label:'Upper tail',from:high,to:Infinity,color:upperAreaColor.value,probability:()=>model.sf(high)};
    const visibleAreas=allRegions?[lower,middle,upper]:op==='outside'?[lower,upper]:[op==='between'?middle:op==='right'?upper:lower];
    if(showAreaLabels.checked&&op==='outside')
     areaLabels.push({text:name+': '+format(100*probabilityRegion(model,op,low,high))+'% outside'});
    for(const area of visibleAreas){
     if(showAreaLabels.checked){
      const prefix=visibleAreas.length===1?name:name+' · '+area.label;
      areaLabels.push({text:prefix+': '+format(100*area.probability())+'%',color:area.color});
     }
     if(!showAreas.checked||metric!=='pdf')continue;
     const regionX=[],regionY=[];
     // A continuous endpoint has zero mass, but the fill still needs its exact boundary.
     for(const [i,value] of x.entries()){
      if((model.discrete?value>area.from:value>=area.from)&&value<=area.to){regionX.push(value);regionY.push(y[i]);}
     }
     if(model.discrete&&regionX.length)traces.push({type:'bar',x:regionX,y:regionY,showlegend:false,hoverinfo:'skip',
      opacity:numeric(shading)??.8,marker:{color:area.color}});
     if(!model.discrete&&regionX.length>1)traces.push({type:'scatter',mode:'lines',x:regionX,y:regionY,fill:'tozeroy',
      fillcolor:'rgba('+[...colorChannels(area.color),numeric(shading)??.32].join(',')+')',
      showlegend:false,hoverinfo:'skip',line:{width:0}});
    }
   }
  }
  const observedTraces=[];
  for(const [index,series] of empirical.entries()){
   if(!series.n)continue;
   const x=[...new Set(selectedNumbers(series.points))];
   if(Number.isFinite(args[0])&&op!=='quantile')x.push(args[0]);
   if(Number.isFinite(cutoff)&&['between','outside'].includes(op))x.push(cutoff);
   x.sort((a,b)=>a-b);
   observedTraces.push({index,trace:{type:'scatter',mode:'lines',x,y:x.map(series.cdf),hovertemplate,name:plotText(series.label)+' (observed)',
    line:{shape:'hv',width:numeric(observedWidth)??overrides.lineWidth,color:groupColors.get(series.label)??palettes[(index+2)%palettes.length],dash:index===0?'dash':'solid'}}});
  }
  const range=Number.isFinite(lo)||Number.isFinite(hi)?[Number.isFinite(lo)?lo:null,Number.isFinite(hi)?hi:null]:null;
  const minY=numeric(yMin),maxY=numeric(yMax);
  if(minY!==undefined&&maxY!==undefined&&minY>=maxY)throw new RangeError('Chart Y minimum must be less than the maximum.');
  const adaptive={xStep:numeric(xStep)||undefined,yStep:numeric(yStep)||undefined,decimals:places,
   legend:legendMode.value==='auto'?undefined:legendMode.value,
   legendPosition:legendPosition.value==='auto'?undefined:legendPosition.value,legendOrder:legendOrder.value};
  const graph={formatting:{adaptive}};
  const manualWidth=Number.parseInt(canvas.style.getPropertyValue('--pp-chart-width'),10)||chartSize?.width;
  const available=canvas.clientWidth||680,chartWidth=manualWidth??Math.min(available,numeric(width)??available);
  const manualHeight=explicitChartHeight(plot)??chartSize?.height;
  const chartHeight=manualHeight??numeric(height)??(ratio.value==='auto'?410:Math.max(260,Math.round(chartWidth/Number(ratio.value))));
  const xaxis={title:{text:'Value'},...(range?{range}:{})};
  const yaxis={title:{text:metric==='cdf'?'Cumulative probability':'Density or probability mass'},rangemode:'tozero',
   ...(metric==='cdf'?{range:[0,1]}:{})};
  if(minY!==undefined||maxY!==undefined)yaxis.range=[minY??null,maxY??null];
  Object.assign(xaxis,axisTickStyle(xaxis,chartWidth,adaptive));
  Object.assign(yaxis,axisTickStyle(yaxis,chartHeight,adaptive,true));
  xaxis.tickformat=xFormat;
  yaxis.tickformat=yFormat;
  const chosen=Number(activeGroup.value);
  const singles=groupLayout.value==='single'&&observedTraces.length;
  const grid=groupLayout.value==='grid'&&observedTraces.length>1;
  const visible=singles?observedTraces.filter(item=>item.index===chosen):observedTraces;
  const groups=grid?(visible.length>1?visible.filter(item=>item.index!==0):visible):[];
  const bands=[data.spec?.lower,data.spec?.upper].filter(Number.isFinite);
  const probeValue=numeric(probe);
  const guides=(x,y)=>[...bands,...(probeValue===undefined?[]:[probeValue])].map((value,index)=>({
   type:'line',xref:x,yref:y+' domain',x0:value,x1:value,y0:0,y1:1,
   line:{dash:index===bands.length?'dash':'dot',color:template.layout.font?.color??'#555'},
  }));
  const fixedWidth=manualWidth!==undefined||numeric(width)!==undefined;
  const layout={template,height:chartHeight,autosize:!fixedWidth,...(fixedWidth?{width:chartWidth}:{}),
   margin:{l:63,r:18,t:label.value.trim()?54:35,b:58},
   title:{text:plotText(label.value.trim())},xaxis,yaxis,barmode:'overlay',shapes:guides('x','y')};
  let rendered;
  if(groups.length){
   const columns=panelColumns(chartWidth,groups.length,{},3,280),rows=Math.ceil(groups.length/columns);
   layout.height=manualHeight??chartHeight*rows;
   layout.grid={rows,columns,pattern:'independent'};
   layout.annotations=[];
   layout.shapes=[];
   rendered=groups.flatMap(({index,trace},i)=>{
    const suffix=i===0?'':String(i+1),x='x'+suffix,y='y'+suffix;
    layout['xaxis'+suffix]={...xaxis,anchor:y,matches:i&&sharedAxes.value!=='independent'?'x':undefined};
    layout['yaxis'+suffix]={...yaxis,anchor:x,matches:i&&sharedAxes.value!=='independent'?'y':undefined};
    layout.annotations.push({xref:x+' domain',yref:y+' domain',x:0,y:1,showarrow:false,yanchor:'bottom',
     text:plotText(empirical[index].label)+(index===chosen?' · Selected':'')});
    layout.shapes.push(...guides(x,y));
    if(index===chosen)layout.shapes.push({type:'rect',xref:x+' domain',yref:y+' domain',x0:0,x1:1,y0:0,y1:1,
     line:{color:trace.line.color,width:2}});
    return [...traces,trace].map(item=>({...item,xaxis:x,yaxis:y,showlegend:i===0&&item!==trace?item.showlegend:false}));
   });
  }else rendered=[...traces,...visible.map(item=>item.trace)];
  if(areaLabels.length){
   const fontSize=template.layout.font?.size??12;
   (layout.annotations??=[]).push(...areaLabels.map(({text,color},index)=>({
    xref:'paper',yref:'paper',x:1,y:1,xanchor:'right',yanchor:'top',xshift:-6,yshift:-6-index*Math.ceil(fontSize*1.5),
    align:'right',showarrow:false,text,font:{size:fontSize,...(color?{color}:{})},
    bgcolor:color?areaLabelBackground(color):overrides.plotColor??template.layout.plot_bgcolor,borderpad:3,
   })));
  }
  const entries=rendered.filter(trace=>trace.showlegend!==false);
  const probeSeries=groups.length?groups:visible;
  probeReadout.textContent=probeValue===undefined?'':[
   ...models.map((model,i)=>[model.label+(i?' B':' A'),model]),
   ...probeSeries.map(({index})=>[empirical[index].label,empirical[index]]),
  ].map(([name,model])=>name+' '+format(100*model.cdf(probeValue))+'%').join(' · ');
  layout.showlegend=showChartLegend(graph,entries.length);
  layout.legend=plotlyLegendOptions({...graph,legendTitle:data.legendTitle},chartWidth,entries);
  return {layout,traces:orderPlotlyLegend(rendered,graph),wide};
 }
 function download(name,content,mime='text/csv'){
  const url=browser.URL.createObjectURL(new browser.Blob([content],{type:mime}));
  const link=element('a');link.href=url;link.download=name;link.click();
  browser.setTimeout(()=>browser.URL.revokeObjectURL(url),1000);
 }
 function redraw(){
  const data=output;
  if(!data||running)return;
  drawQueue=drawQueue.catch(()=>{}).then(async()=>{
   if(output!==data)return;
   try{
    const chart=figure(data);
    await renderer.react(plot,chart.traces,chart.layout,{responsive:true,displaylogo:false,modeBarButtonsToRemove:['toImage']});
    if(output===data){report(data,chart);saveFormatting();}
   }catch(error){if(output===data)status.textContent=error.message;}
  });
 }
 function report(data,chart){
  status.textContent=data.message+(chart.wide?' Wide discrete support uses a sampled cumulative curve. Narrow X bounds to show individual masses.':'');
 }
 for(const control of [exportWidth,exportHeight,exportScale,exportBackground,exportLegend,exportSummary,sampleSize,seed])
  control.addEventListener('change',saveFormatting);
 formatting.addEventListener('toggle',saveFormatting);
 const visual=[theme,xMin,xMax,width,height,label,first.color,second.color,groupLayout,activeGroup,sharedAxes,
  legendMode,legendPosition,legendOrder,yMin,yMax,xStep,yStep,decimals,ratio,observedWidth,modelWidth,groupColor,showAreas,showAreaLabels,
  showAllAreas,...Object.values(areaColors),shading,probe];
 for(const control of visual)control.addEventListener('change',()=>{
  if(control===decimals&&decimals.value!=='')decimals.value=String(tickPlaces());
  const key=output?.empirical[Number(activeGroup.value)]?.label;
  if(control===activeGroup)groupColor.value=groupColors.get(key)??'';
  if(control===groupColor&&key){
   const color=groupColor.value.trim();
   if(color&&!/^#[0-9a-f]{6}$/i.test(color)){status.textContent='Enter a six-digit hex color or leave it blank for Auto.';return;}
   if(color)groupColors.set(key,color);else groupColors.delete(key);
  }
  saveFormatting();redraw();
 });
 reset.addEventListener('click',()=>{
  for(const control of [...visual,exportWidth,exportHeight,exportScale,exportBackground,exportLegend,exportSummary]){
   if(control===activeGroup)continue;
   if(control.tagName==='SELECT')control.selectedIndex=0;
   else if(control.type==='checkbox')control.checked=control===showAreas;
   else if(control===first.color||control===second.color)control.value=modelColors[control===first.color?0:1];
   else if(control.type!=='color')control.value='';
  }
  for(const [key,control] of Object.entries(areaColors))control.value=PROBABILITY_AREA_COLORS[key];
  theme.value=DEFAULT_THEME_ID;pickedTheme=null;renderThemePicker();groupColors.clear();canvas.style.width='';chartSize=null;
  sizing.load(output?'probability':null);update();saveFormatting();redraw();
 });
 if(browser.requestAnimationFrame){
  let lastWidth;
  observeChartSize(canvas,()=>{
   const currentWidth=canvas.clientWidth;
   if(currentWidth&&currentWidth!==lastWidth){lastWidth=currentWidth;redraw();}
  });
 }
 if(browser.requestAnimationFrame)observeChartSize(plot,()=>{
  const next=explicitChartHeight(plot);
  if(output&&next!==null&&plot.layout?.height!==next)redraw();
 });
 function makeTable(data){
  const headers=['Input',...(data.hasRowNumbers?['Source row']:[]),'Series','Estimate','Usable rows','Excluded rows','Observed − theoretical A',
   ...(data.confidence?['Empirical CI lower','Empirical CI upper']:[])];
  const table=element('table'),head=element('thead'),line=element('tr'),body=element('tbody');
  table.append(element('caption','Probability calculations'),head,body);head.append(line);
  for(const name of headers){const th=element('th',name);th.scope='col';line.append(th);}
  const rows=data.rows;
  for(const row of rows.slice(0,200)){
   const tr=element('tr');for(const value of row)tr.append(element('td',displayCell(value)));body.append(tr);
  }
  summary.replaceChildren(table);
  if(rows.length>200)summary.prepend(element('p','Showing 200 of '+rows.length.toLocaleString()+' calculations. Download Full data CSV for all rows.'));
  const specHeaders=['Series','Usable rows','Below limit','Above limit','Outside count','Observed outside (%)','Theoretical outside (%)','Difference (percentage points)',
   ...(data.confidence?['Empirical CI lower (%)','Empirical CI upper (%)']:[])];
  if(data.confidence)summary.prepend(element('p',(100*data.confidence)+'% Wilson score intervals for empirical event probabilities.'));
  if(data.specRows.length){
   const specs=element('table'),head=element('thead'),header=element('tr'),body=element('tbody');
   specs.append(element('caption','Specification limits · observations on a limit are in spec'),head,body);
   head.append(header);
   for(const title of specHeaders){const th=element('th',title);th.scope='col';header.append(th);}
   for(const row of data.specRows){
    const tr=element('tr');for(const value of row)tr.append(element('td',displayCell(value)));body.append(tr);
   }
   summary.append(specs);
  }
  summaryToggle.hidden=false;
  actions.replaceChildren();saveActions.replaceChildren();
  const action=(name,fn,parent=actions)=>{const button=element('button',name);button.type='button';button.addEventListener('click',fn);parent.append(button);};
  const csv=(name,headers,values)=>{
   if(output!==data)return;
   const safe=value=>typeof value==='string'&&/^\s*[=+@-]/u.test(value)?"'"+value:value;
   download(name,[headers,...values].map(row=>row.map(value=>csvCell(safe(value))).join(',')).join('\r\n'));
  };
  if(onRecord)action('Save chart to Results',async()=>{
   await drawQueue.catch(()=>{});
   if(output!==data||!committed)return;
   saveFormatting();
   const id=onRecord(committed);
   if(!id)status.textContent='This project already has the maximum number of saved results.';
  },saveActions);
  action('Full data CSV',()=>csv('probability-distributions.csv',headers,rows));
  action('Displayed calculations CSV',()=>csv('probability-distributions-displayed.csv',headers,rows.slice(0,200)));
  if(data.specRows.length)action('Specification limits CSV',()=>csv('probability-specification-limits.csv',specHeaders,data.specRows));
  action('Save results to new worksheet',async()=>{
   const token=revision;
   if(output!==data||running)return;
   running=true;update();
   try{
    const allowed=await authorize();
    if(output!==data||token!==revision||!allowed())return;
    const estimateIndex=headers.indexOf('Estimate');
    const columns=[...headers.map(name=>({name,type:name==='Series'?'text':'number'})),{name:'Estimate status',type:'text'}];
    const rows=data.rows.map(row=>[...headers.map((name,i)=>name==='Series'?String(row[i]):Number.isFinite(row[i])?row[i]:null),
     typeof row[estimateIndex]==='string'?row[estimateIndex]:null]);
    const source=data.source?{kind:'derived',parentDatasetId:data.source.id,parentVersion:data.source.version}:{kind:'manual'};
    await api.register({name:'Probability calculations',columns,rows,source},{registrationKey:browser.crypto.randomUUID()});
    if(token===revision)status.textContent='Saved calculations to a new worksheet.';
   }catch(error){if(token===revision)status.textContent=error.message;}
   finally{if(token===revision){running=false;update();}}
  });
  for(const type of ['png','svg'])action('Download '+type.toUpperCase(),async()=>{
   try{
    if(output!==data||!renderer)return;
    const settings=Object.fromEntries(Object.entries({exportWidth:numeric(exportWidth),exportHeight:numeric(exportHeight),exportScale:Number(exportScale.value)||undefined,
     exportBackground:exportBackground.value,exportLegend:exportLegend.value,exportSummary:exportSummary.value}).filter(([,value])=>value!==undefined&&value!=='auto'));
    imageDimensions(plot.clientWidth||680,plot.clientHeight||410,settings,type==='png');
    const styled=hasImageOptions(settings);
    const drawn=lightPicture(plot,()=>figure(data));
    Object.assign(drawn.layout,{width:plot.clientWidth||680,height:plot.clientHeight||410});
    const raw=await renderer.toImage(drawn,{format:styled?'svg':type});
    const summaryLines=settings.exportSummary==='include'?[
     data.message,...data.specRows.map(row=>row[0]+' · Observed outside '+(Number.isFinite(row[5])?format(row[5])+'%':'—')+
      ' · Theoretical outside '+(Number.isFinite(row[6])?format(row[6])+'%':'—')),
    ]:[];
    const href=styled?await customizeChartImage(document,raw,type,settings,summaryLines,chartLegendEntries(plot),{legendTitle:data.legendTitle}):raw;
    if(output!==data)return;
    const link=element('a');link.href=href;link.download='probability-distributions.'+type;link.click();
   }catch(error){if(output===data)status.textContent=error.message;}
  });
 }
 form.addEventListener('submit',event=>{
  event.preventDefault();if(!ready||running)return;
  completion=calculate();
  void completion.then(()=>{
   // In a narrow window the chart, or the reason there is none, comes below the settings. Bring it into view.
   const body=host?null:root.closest('.pp-tool-window-body');
   if(body&&result.offsetTop>=settingsPanel.offsetTop+settingsPanel.offsetHeight)body.scrollTop+=result.getBoundingClientRect().top-body.getBoundingClientRect().top-8;
  });
 });
 function selectObservedGroup(empirical){
  const previous=activeGroup.selectedOptions[0]?.textContent;
  activeGroup.replaceChildren(...empirical.flatMap((series,index)=>series.n?[option(String(index),series.label)]:[]));
  const match=Array.from(activeGroup.options).find(item=>item.textContent===previous);
  if(restoreGroup!==null&&Array.from(activeGroup.options).some(item=>item.value===restoreGroup))activeGroup.value=restoreGroup;
  else if(match)activeGroup.value=match.value;
  else if(empirical.length>1&&activeGroup.options.length>1)activeGroup.selectedIndex=1;
  restoreGroup=null;
  groupColor.value=groupColors.get(activeGroup.selectedOptions[0]?.textContent)??'';
 }
 async function calculate(){
  if(!ready||running)return false;
  const token=++revision;
  const current=()=>ready&&token===revision;
  const op=operation.value,useQuery=hasColumnQuery(),source=dataset,hasEmpirical=observed(),hasTheoretical=theoretical();
  const controls=hasTheoretical?(pair()?[first,second]:[first]):[];
  const settings=controls.map(control=>({control,id:control.family.value,parameters:control.parameters()}));
  const cutoff=upper.valueAsNumber,manualInput=argumentsInput.value;
  const measurement=measure.value,groupBy=group.value,fitWorksheet=!fit.disabled&&fit.checked;
  const scheme=mode.value,level=hasEmpirical?Number(confidence.value)/100||0:0;
  const lower=hasEmpirical?numeric(specLower)??null:null;
  const limit=hasEmpirical?numeric(specUpper)??null:null;
  running=true;
  if(!editing){output=null;actions.replaceChildren();saveActions.replaceChildren();summary.replaceChildren();summaryToggle.hidden=true;}
  status.textContent='Calculating…';update();
  try{
   if(lower!==null&&limit!==null&&lower>limit)throw new RangeError('Lower specification limit cannot exceed the upper limit.');
   let allowed=await authorize();
   const permitted=async()=>{
    if(!current())return false;
    if(!allowed())allowed=await authorize();
    if(!current())return false;
    if(!allowed())throw new Error('Authorization changed. Retry the calculation.');
    return true;
   };
   if(!await permitted())return;
   const columns=hasEmpirical||useQuery?await readColumns([measurement,...(hasEmpirical&&groupBy?[groupBy]:[])],current):[];
   if(!await permitted())return;
   const empirical=hasEmpirical?empiricalDistributions(columns[0],columns[1]):[];
   const models=[];
   let fitted=false;
   for(const [modelIndex,{control,id,parameters}] of settings.entries()){
    let values=parameters;
    if(fitWorksheet&&modelIndex===0){
     status.textContent='Fitting distribution A to the selected measurement column…';
     const model=await fitDistribution(empirical[0].points,id,async()=>{
      if(!await permitted())throw new Error('Calculation cancelled.');
      await new Promise(resolve=>browser.setTimeout(resolve,0));
     });
     if(!await permitted())return;
     if(!model.parameters)throw new RangeError(model.reason||'The selected distribution did not fit this worksheet.');
     values=distributionDefinition(id).parameters.map(key=>model.parameters[key]);fitted=true;
    }
    const weights=await weightsFrom(control,current);
    if(!await permitted())return;
    models.push(createProbabilityModel(id,values,weights));
   }
   const inputs=useQuery?columns[0].slice(0,limits.worksheet):parseNumbers(manualInput);
   const series=[...models,...empirical];
   if(inputs.length*series.length>limits.worksheet)throw new RangeError('Calculate up to 500,000 results at a time.');
   const quantify=(model,value)=>!Number.isFinite(value)?NaN:
    op==='quantile'?probabilityQuantile(model,value):op==='pdf'||op==='cdf'?model[op](value):probabilityRegion(model,op,value,cutoff);
   const rows=[];
   for(const [i,value] of inputs.entries()){
    if(i&&i%4000===0){
     await new Promise(resolve=>browser.setTimeout(resolve,0));
     if(!await permitted())return;
    }
    const baseline=models[0]?quantify(models[0],value):NaN;
    for(const [index,model] of series.entries()){
     const estimate=model.n===0?NaN:quantify(model,value);
     const different=Number.isFinite(baseline)&&Number.isFinite(estimate)&&op!=='quantile'&&(op!=='pdf'||models[0].discrete)&&index>=models.length;
     const interval=level&&index>=models.length&&op!=='quantile'?
      empiricalConfidenceInterval(Math.round(estimate*model.n),model.n,level):null;
     rows.push([value,...(useQuery?[i+1]:[]),index<models.length?model.label+' '+(index===0?'A':'B'):model.label,
      Number.isFinite(estimate)?estimate:format(estimate),model.n,model.missing,different?estimate-baseline:undefined,...(level?interval??[null,null]:[])]);
    }
   }
   const args=inputs.filter(Number.isFinite);
   const pct=value=>Number.isFinite(value)?value*100:null;
   const specRows=[];
   if(lower!==null||limit!==null){
    const predicted=models[0]?specificationTails(models[0],lower,limit).outside:NaN;
    for(const series of empirical){
     const tails=specificationTails(series,lower,limit);
     const below=series.n?Math.round(tails.below*series.n):null,above=series.n?Math.round(tails.above*series.n):null;
     const successes=series.n?below+above:null;
     const interval=level?empiricalConfidenceInterval(successes,series.n,level):null;
     specRows.push([series.label,series.n,below,above,successes,pct(tails.outside),pct(predicted),
      pct(tails.outside-predicted),...(level?(interval??[null,null]).map(pct):[])]);
    }
   }
   selectObservedGroup(empirical);
   const data={models,empirical,metric:chosenChart(models,empirical),op,args:args.length?args:[0],cutoff,rows,
    legendTitle:hasEmpirical&&groupBy?source?.columns.find(column=>column.id===groupBy)?.name:undefined,
    hasRowNumbers:useQuery,source:hasEmpirical||useQuery||controls.some(control=>control.family.value==='custom-discrete'&&control.origin.value==='worksheet')?source:null,confidence:level,spec:{lower,upper:limit},specRows};
   data.message=rows.length.toLocaleString()+(rows.length===1?' calculation.':' calculations.')+
    (data.metric==='cdf'&&curve.value==='pdf'?' CDF used to keep series comparable.':'')+
    (fitted?' Distribution A is fitted to these same observations. Differences are descriptive.':'')+
    (scheme==='observed'&&op==='pdf'&&!models[0].discrete?' Observed point mass and theoretical density use different units.':'');
   const next=capture(),chart=figure(data);
   const engine=await loadPlotly(document);
   if(!await permitted())return;
   drawQueue=drawQueue.catch(()=>{}).then(async()=>{
    if(!await permitted())return;
    renderer=engine;
    // Before drawing, so that the chart gets its real width.
    showResult(true);
    await renderer.react(plot,chart.traces,chart.layout,{responsive:true,displaylogo:false,modeBarButtonsToRemove:['toImage']});
    if(!await permitted()){renderer.purge(plot);return;}
    committed=next;
    output=data;sizing.load('probability',chartSize);makeTable(data);
    report(data,chart);
    if(!restoring)onChange?.(committed);
    endEdit();
   });
   await drawQueue;
   return current()&&output!==null;
  }catch(error){if(current())status.textContent=error.message||'Could not analyze these distributions.';return false;}
  finally{if(current()){running=false;update();}}
 }
 makeSample.addEventListener('click',async()=>{
  const data=output;
  if(!ready||!data?.models.length||running)return;
  const n=sampleSize.valueAsNumber,initial=seed.valueAsNumber,token=revision;
  if(!Number.isSafeInteger(n)||n<1||n>10000||!Number.isInteger(initial)||initial<0||initial>4294967295){
   status.textContent='Enter a sample size from 1 to 10,000 and a whole-number seed from 0 to 4,294,967,295.';return;
  }
  running=true;update();
  try{
   const allow=await authorize();
   if(!ready||revision!==token||!allow())return;
   let state=initial;
   const uniform=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return (state+.5)/4294967296;};
   const rows=[];
   for(let i=0;i<n;i++){
    if(i&&i%100===0){await new Promise(resolve=>browser.setTimeout(resolve,0));if(!ready||revision!==token||!allow())return;}
    rows.push([probabilityQuantile(data.models[0],uniform())]);
   }
   if(rows.some(([value])=>!Number.isFinite(value)))throw new Error('The sample contains values outside the finite numeric range.');
   await api.register({name:data.models[0].label+' simulated sample',columns:[{name:'Simulated value',type:'number'}],rows,
    source:{kind:'sample'}},{registrationKey:browser.crypto.randomUUID()});
   if(ready&&revision===token)status.textContent='Created a reproducible '+n.toLocaleString()+'-row sample worksheet.';
  }catch(error){if(revision===token)status.textContent=error.message;}
  finally{if(revision===token){running=false;update();}}
 });
 update();
 return {root,adopt,willSelect:clear,show(state){ready=state==='ready';if(!ready){themeTicket++;listedThemes=[];pickedTheme=null;renderThemePicker();clear();adopt(null);}root.hidden=!ready;update();},
  recolor(){redraw();},
  open(next){adopt(next);if(!output&&!running)analysis.open=true;update();settingsSidebar.refresh();void loadThemes();},
  edit(){openSettings(analysis,mode);},
  format(){openSettings(formatting,theme);void loadThemes();},
  capture(){saveFormatting();return committed&&structuredClone(committed);},
  async restore(request,source,{publish=false}={}){
   clear();ready=true;root.hidden=false;analysis.open=false;
   committed=restoreSettings(request,source);restoring=!publish;
   const task=calculate();completion=task;
   try{return await task;}
   finally{if(completion===task){restoring=false;void loadThemes();}}
  }};
}
