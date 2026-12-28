import {DISTRIBUTION_CATALOG,createProbabilityModel,probabilityQuantile,probabilityRegion,empiricalDistributions,empiricalConfidenceInterval,specificationTails} from './probability-distributions.mjs';
import {adaptiveChoices,axisTickStyle,plotlyLegendOptions,showChartLegend,panelColumns,orderPlotlyLegend} from './adaptive-chart-format.mjs';
import {customizeChartImage,chartLegendEntries,hasImageOptions,imageDimensions} from './chart-image-export.mjs';
import {MAX_PROBABILITY_DISPLAY_DECIMALS,normalizeProbabilityResult,probabilityFormattingKeys,PROBABILITY_AREA_COLORS,SHADOW_DEFAULTS} from './probability-result-contract.mjs';
import {createSavedThemeStore} from './saved-themes.mjs';
import {loadPlotly} from './plotly-renderer.mjs';
import {lightPicture} from './light-picture.mjs';
import {createPlotlyThemeTemplate,markColor} from './plotly-theme-adapter.mjs';
import {DEFAULT_THEME_ID,listThemes} from './theme-catalog.mjs';
import {distributionDefinition,fitDistribution,prepareDistributionSample,probabilityFitModel} from './distribution-fit.mjs';
import {fitAdditionalCandidate} from './distribution-fit-candidates.mjs';
import {canShadow,direction,pickSolution,SHADOW_TAILS,shadowPlaces,modelMoments,solveShadow,shadowBins as histogramBins} from './distribution-shadow.mjs';
import {amount,percentCell,shadowFigure,shadowMessage,shadowSummary,signed} from './distribution-shadow-view.mjs';
import {curveName,curveParameterTables,parameterText} from './probability-parameters.mjs';
import {copyToClipboard,reportBlocks,resultClipboard} from './result-copy.mjs';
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
 // A setup window only holds settings. Its charts are recorded, and drawn in the Results canvas.
 const setup=Boolean(onRecord)&&!host;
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
 const varyNote=element('p');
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
  ['region','View probability'],['empirical','Empirical probabilities'],['observed','Observed vs. theoretical'],['shadow','Distribution Shadowing']]);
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
 const spec=controls();const specTitle=element('legend','Empirical estimates and specification limits');spec.append(specTitle);
 const specLower=input(spec,'Lower specification limit','number');specLower.step='any';
 const specUpper=input(spec,'Upper specification limit','number');specUpper.step='any';
 const confidence=select(spec,'Empirical confidence level',[['off','Off'],['90','90%'],['95','95%'],['99','99%']]);
 const shadowing=controls();shadowing.append(element('legend','Distribution Shadowing'));
 const shadowTail=select(shadowing,'Target tail',SHADOW_TAILS);
 const shadowTarget=input(shadowing,'Target nonconformance (%)','number',SHADOW_DEFAULTS.shadowTarget);shadowTarget.step='any';shadowTarget.min='0';shadowTarget.max='100';
 const shadowSlider=input(shadowing,'Target slider','range','5');shadowSlider.min='0.5';shadowSlider.max='25';shadowSlider.step='0.5';shadowSlider.value='5';
 const shadowNote=element('p','Slides the fitted curve until this share falls outside. Its shape and spread stay the same, and your data are not changed.');
 shadowing.append(shadowNote);
 const formatting=disclosure('Chart formatting and export options');
 const appearance=section(formatting,'Appearance');
 const label=input(appearance,'Chart title','text');label.maxLength=120;
 const theme=select(appearance,'Theme',listThemes().map(item=>[item.id,item.label??item.name??item.id]));theme.value=DEFAULT_THEME_ID;
 const savedTheme=select(appearance,'Saved custom theme',[['','Choose a saved theme']]);
 const themeStatus=element('output');themeStatus.setAttribute('aria-live','polite');appearance.append(themeStatus);
 const modelWidth=input(appearance,'Theoretical line width','number');modelWidth.min=1;modelWidth.max=8;
 const shadowLook=section(formatting,'Distribution shadow');
 const showShadow=input(shadowLook,'Show distribution shadow','checkbox');
 const showOriginalFit=input(shadowLook,'Show original fitted distribution','checkbox');
 showShadow.checked=showOriginalFit.checked=true;
 const shadowColor=input(shadowLook,'Shadow color','color',SHADOW_DEFAULTS.shadowColor);
 const shadowStyle=select(shadowLook,'Shadow line style',[['dash','Dashed'],['solid','Solid'],['dot','Dotted'],['dashdot','Dash and dot']]);
 const shadowWidth=input(shadowLook,'Shadow line width','number');shadowWidth.min=1;shadowWidth.max=8;shadowWidth.step='any';
 const shadowOpacity=input(shadowLook,'Shadow fill opacity (0 to 1)','number');shadowOpacity.min=0;shadowOpacity.max=1;shadowOpacity.step='any';
 const shadowRejectedColor=input(shadowLook,'Nonconforming color','color',SHADOW_DEFAULTS.shadowRejectedColor);
 const dataLook=section(formatting,'Histogram');
 const showHistogram=input(dataLook,'Show histogram','checkbox');showHistogram.checked=true;
 const shadowBins=input(dataLook,'Histogram bins','number');shadowBins.min=1;shadowBins.max=200;shadowBins.placeholder='Auto';
 // Which of several shifts to show. It stands above the chart, because the choices are known only after the calculation.
 const pickShift=element('div'),shadowSolution=select(pickShift,'Shift to show',[]);pickShift.className='pp-shadow-pick';pickShift.hidden=true;
 const solutionChoices=(labels=[])=>{
  const kept=shadowSolution.value||SHADOW_DEFAULTS.shadowSolution;
  shadowSolution.replaceChildren(option('nearest','Smallest shift'),...(labels.length?labels:['1','2','3','4','5','6']).map((text,i)=>option(String(i+1),text)));
  shadowSolution.value=kept;if(!shadowSolution.value)shadowSolution.value='nearest';
 };
 solutionChoices();
 const shadowControls={shadowTail,shadowTarget,shadowSolution,shadowStyle,shadowColor,shadowRejectedColor,shadowWidth,shadowOpacity,shadowBins,showShadow,showOriginalFit,showHistogram};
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
  return {family,origin,custom,values,weights,color,update,show,box:parameters,fill(numbers){inputs.forEach((control,index)=>{const value=numbers[index];control.value=String(Number.isInteger(value)?value:Number(value.toPrecision(6)));});},parameters:()=>inputs.map(control=>control.valueAsNumber),
   capture(){return {family:family.value,origin:origin.value,custom:custom.value,values:values.value,weights:weights.value,
    color:color.value,parameters:inputs.map(control=>control.value)};},
   restore(saved){
    family.value=saved.family;update();origin.value=saved.origin;custom.value=saved.custom;
    values.value=saved.values;weights.value=saved.weights;color.value=saved.color;
    inputs.forEach((control,index)=>{control.value=saved.parameters[index];});show();
   }};
 };
 const first=modelControls(primary),second=modelControls(secondary);secondary.append(varyNote);
 const run=element('button',host?'Apply changes':'Analyze distributions');run.type='submit';
 const discard=element('button','Discard changes');discard.type='button';discard.hidden=true;
 const cancel=element('button','Cancel calculation');cancel.type='button';cancel.hidden=true;
 const status=element('p');status.setAttribute('role','status');
 const plot=element('div');plot.setAttribute('role','group');plot.setAttribute('aria-label','Probability distribution chart');
 plot.dataset.ppChartFrame='';
 const summary=element('div'),actions=element('div'),simulation=controls();
 const parameterPanel=element('div'),parameterTables=element('div'),copyParameters=element('button','Copy table'),copied=element('span');
 parameterPanel.className='pp-probability-summary pp-curve-parameters';parameterPanel.hidden=true;copyParameters.type='button';copied.setAttribute('role','status');
 const copyLine=element('div');copyLine.className='pp-probability-actions';copyLine.append(copyParameters,copied);parameterPanel.append(parameterTables,copyLine);
 copyParameters.addEventListener('click',async()=>{
  const name=output?.name;
  try{
   await copyToClipboard(browser,resultClipboard(label.value.trim()||'Probability Distributions',name?'Data: '+name:'',reportBlocks(parameterTables)));
   copied.textContent='Copied. Paste it into Excel or Word.';
  }catch{copied.textContent='The browser did not allow copying. Click the page and try again.';}
 });
 const exportActions=disclosure('Export and worksheet');
 const simulationOptions=disclosure('Generate sample data');
 const resultTools=element('div');resultTools.className='pp-probability-actions';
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
 analysis.append(worksheet,primary,secondary,spec,shadowing);
 runActions.classList.add('pp-plot-setup-footer');
 form.append(analysis,formatting,runActions);
 exportActions.append(actions);simulationOptions.append(simulation);
 resultTools.append(summaryToggle,exportActions,simulationOptions,sizing.controls);
 const settingsPanel=element('div');settingsPanel.className='pp-probability-settings';settingsPanel.hidden=Boolean(host);settingsPanel.append(form);
 dashboard.append(settingsPanel);
 if(setup)runActions.before(status);
 else{result.append(status,pickShift,sizing.viewport,parameterPanel,resultTools,summary);dashboard.append(result);}
 root.append(dashboard);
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
  exportWidth,exportHeight,exportScale,exportBackground,exportLegend,exportSummary,sampleSize,seed,...shadowControls};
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
  adopt(source);solutionChoices();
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
 const shadowed=()=>mode.value==='shadow';
 const pair=()=>['compare','vary'].includes(mode.value);
 // Without a shape to estimate from the data. Inverse probabilities read the column as probabilities, not measurements.
 const cannotFit=['hypergeometric','custom-discrete'];
 const measured=()=>hasColumnQuery()&&operation.value!=='quantile';
 function hasColumnQuery(){return query.value==='column'&&!observed()&&!shadowed()&&mode.value!=='region';}
 function update(){
  for(const control of form.querySelectorAll('input,select,textarea'))control.disabled=running;
  const shadow=shadowed();
  spec.hidden=!observed()&&!shadow;confidence.parentElement.hidden=shadow;
  specTitle.textContent=shadow?'Specification limits':'Empirical estimates and specification limits';
  shadowing.hidden=shadowLook.hidden=!shadow;dataLook.hidden=!shadow&&!measured();
  for(const control of [operation,curve,probe])control.parentElement.hidden=shadow;
  probeReadout.hidden=shadow;
  // A discrete distribution cannot slide by any amount.
  for(const item of first.family.options)item.disabled=item.hidden=shadow&&!canShadow(item.value);
  if(shadow&&!canShadow(first.family.value)){first.family.value='normal';first.update();}
  if(shadowTarget.value!==''&&Number(shadowTarget.value)>=.5&&Number(shadowTarget.value)<=25)shadowSlider.value=shadowTarget.value;
  groups.hidden=!observed();
  regions.hidden=shadow||!theoretical()||!areaOperations.includes(operation.value);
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
  // A column of measurements means little on a curve with typed parameters, so these modes can fit it as well.
  const fitQuery=measured()&&!cannotFit.includes(first.family.value),both=mode.value==='compare';
  const canFit=shadow||fitQuery||mode.value==='observed'&&Boolean(distributionDefinition(first.family.value));
  fit.parentElement.hidden=!canFit;fit.disabled=running||!canFit;
  // The numbers come from the data, so the ones typed for another chart would mislead.
  first.box.hidden=(shadow||fitQuery)&&fit.checked;
  second.box.hidden=both&&fitQuery&&fit.checked&&!cannotFit.includes(second.family.value);
  const fitName=both&&fitQuery?'Fit both distributions to the worksheet column':'Fit distribution A from the active worksheet';
  fit.setAttribute('aria-label',fitName);fit.parentElement.firstChild.textContent=fitName+' ';
  varyNote.textContent=mode.value==='vary'&&fitQuery&&fit.checked?'Distribution A is fitted to the column. Distribution B starts from the same values. Change them to see the effect.':'';
  query.parentElement.hidden=shadow||observed()||mode.value==='region';upper.parentElement.hidden=shadow||!region;
  worksheet.hidden=!useQuery&&!observed()&&!shadow;group.parentElement.hidden=!observed();
  argumentsInput.parentElement.hidden=shadow||useQuery;
  interpretation.textContent=shadow?'A what-if simulation: where must the process mean be for a chosen percentage to fall outside the specification limits?':operation.value==='between'?'Between reports P(lower < X ≤ upper).':
   operation.value==='outside'?'Outside reports P(X ≤ lower) + P(X > upper).':
   operation.value==='quantile'?'Enter probabilities from 0 to 1. Empirical and discrete results use the first value whose cumulative probability reaches the input.':'';
  run.disabled=!ready||running;cancel.hidden=!running;
  simulationOptions.hidden=!output?.models.length;
  exportActions.hidden=!output;
 }
 form.addEventListener('change',event=>{
  if(event.target===mode&&mode.value==='region')operation.value='left';
  if(event.target===query&&query.value==='column')fit.checked=true;
  if(event.target===mode&&shadowed()){fit.checked=true;if(!editing)showSummary(true);}
  if(event.target===operation&&operation.value==='pdf'&&observed())curve.value='cdf';
  update();
  if([mode,operation,query,measure,first.family,fit].includes(event.target))prefill=startVary();
 });
 function columnChoices(control,columns,placeholder){
  const prior=control.value;
  control.replaceChildren(option('',placeholder),...columns.map(column=>option(column.id,column.name)));
  if(columns.some(column=>column.id===prior))control.value=prior;
 }
 function clear(){
  endEdit({restoreFocus:false});
  revision++;running=false;output=null;committed=null;restoring=false;restoreGroup=null;renderer?.purge(plot);plot.replaceChildren();
  sizing.load(null);
  actions.replaceChildren();summary.replaceChildren();parameterPanel.hidden=summaryToggle.hidden=pickShift.hidden=true;probeReadout.textContent='';status.textContent='';update();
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
 // Around the measurements: the data and nearly all of each curve, not the empty stretch down to a Weibull's zero.
 function columnRange({models,column}){
  const smooth=models.filter(model=>!model.discrete);
  const from=Math.min(column.low,...smooth.map(model=>probabilityQuantile(model,.001))),to=Math.max(column.high,...smooth.map(model=>probabilityQuantile(model,.999)));
  const pad=(to-from)*.02;
  return [numeric(xMin)??from-pad,numeric(xMax)??to+pad];
 }
 function massCount(model,a,b){
  return model.points?model.points.filter(value=>value>=a&&value<=b).length:Math.floor(b)-Math.ceil(a)+1;
 }
 function chosenChart(models,empirical){
  const mixed=models.some(model=>model.discrete)&&models.some(model=>!model.discrete);
  if(empirical.length||mixed||curve.value==='cdf')return 'cdf';
  return 'pdf';
 }
 // Solved again for every drawing, so that a new target or limit shows at once.
 function solve(data){
  const lower=numeric(specLower)??null,upperLimit=numeric(specUpper)??null,[model]=data.models;
  const {solutions,minimum}=solveShadow(model,{tail:shadowTail.value,target:(numeric(shadowTarget)??NaN)/100,lower,upper:upperLimit});
  return {model,sample:data.sample,lower,upper:upperLimit,solutions,minimum,solution:pickSolution(solutions,shadowSolution.value),tail:shadowTail.value,target:numeric(shadowTarget)/100};
 }
 function shadowChart(data){
  const plan=solve(data),overrides=pickedTheme?.overrides??{},template=createPlotlyThemeTemplate(theme.value||undefined,overrides);
  const paper=template.layout.plot_bgcolor,mark=(control,initial)=>control.value===initial?markColor(initial,paper):control.value;
  const bins=numeric(shadowBins);
  if(bins!==undefined&&!(Number.isInteger(bins)&&bins>=1&&bins<=200))throw new RangeError('Enter 1 to 200 histogram bins, or leave it blank.');
  const minY=numeric(yMin),maxY=numeric(yMax);
  if(minY!==undefined&&maxY!==undefined&&minY>=maxY)throw new RangeError('Chart Y minimum must be less than the maximum.');
  const places=numeric(decimals)===undefined?Math.max(0,shadowPlaces(modelMoments(plan.model).sd)):tickPlaces();
  const {adaptive,graph,chartWidth,manualHeight,fixedWidth,...size}=frame(places);
  // In a narrow chart the legend goes below. It gets its own room instead of the curves'.
  const chartHeight=size.chartHeight+(chartWidth<520&&manualHeight===undefined&&numeric(height)===undefined&&ratio.value==='auto'?120:0);
  const xaxis={},yaxis=minY!==undefined||maxY!==undefined?{range:[minY??0,maxY??null]}:{rangemode:'tozero'};
  Object.assign(xaxis,axisTickStyle(xaxis,chartWidth,adaptive),{tickformat:'.'+places+'~f'});
  Object.assign(yaxis,axisTickStyle(yaxis,chartHeight,adaptive,true),{tickformat:'.3~g'});
  const base=numeric(modelWidth)??overrides.lineWidth??2.5;
  const drawn=shadowFigure({...plan,name:data.name,width:chartWidth,range:[numeric(xMin),numeric(xMax)],xaxis,yaxis,
   look:{showShadow:showShadow.checked,showOriginal:showOriginalFit.checked,showHistogram:showHistogram.checked,bins:bins??null,dash:shadowStyle.value,
    width:numeric(shadowWidth)??base,originalWidth:base,opacity:Math.min(1,Math.max(0,numeric(shadowOpacity)??.12))},
   colors:{original:mark(first.color,modelColors[0]),shadow:mark(shadowColor,SHADOW_DEFAULTS.shadowColor),rejected:shadowRejectedColor.value,
    limit:markColor(shadowRejectedColor.value,paper),histogram:markColor('#6b7f99',paper)}});
  const entries=drawn.traces.filter(trace=>trace.showlegend!==false);
  const layout={template,height:chartHeight,autosize:!fixedWidth,...(fixedWidth?{width:chartWidth}:{}),
   margin:{l:63,r:18,t:(label.value.trim()?82:58)+(chartWidth<520?16:0),b:58},title:{text:plotText(label.value.trim())},barmode:'overlay',...drawn.layout,
   showlegend:showChartLegend(graph,entries.length),legend:plotlyLegendOptions(graph,chartWidth,entries)};
  return {layout,traces:orderPlotlyLegend(drawn.traces,graph),plan,summary:drawn.summary,message:shadowMessage({...plan,summary:drawn.summary})};
 }
 function frame(places){
  const adaptive={xStep:numeric(xStep)||undefined,yStep:numeric(yStep)||undefined,decimals:places,
   legend:legendMode.value==='auto'?undefined:legendMode.value,
   legendPosition:legendPosition.value==='auto'?undefined:legendPosition.value,legendOrder:legendOrder.value};
  const manualWidth=Number.parseInt(canvas.style.getPropertyValue('--pp-chart-width'),10)||chartSize?.width;
  const available=canvas.clientWidth||680,chartWidth=manualWidth??Math.min(available,numeric(width)??available);
  const manualHeight=explicitChartHeight(plot)??chartSize?.height;
  const chartHeight=manualHeight??numeric(height)??(ratio.value==='auto'?410:Math.max(260,Math.round(chartWidth/Number(ratio.value))));
  return {adaptive,graph:{formatting:{adaptive}},manualHeight,chartWidth,chartHeight,fixedWidth:manualWidth!==undefined||numeric(width)!==undefined};
 }
 function figure(data){
  if(data.shadow)return shadowChart(data);
  const {models,empirical,column,op,args,cutoff}=data;
  const split=['between','outside'].includes(op);
  const allRegions=split&&showAllAreas.checked;
  const outside=op==='outside'||allRegions?[args[0],cutoff]:[];
  const wide=data.metric==='pdf'&&models.some(model=>model.discrete&&massCount(model,...chartRange(model))>701);
  const metric=wide?'cdf':data.metric;
  const auto=column&&numeric(decimals)===undefined,places=auto?shadowPlaces((column.high-column.low)/6):tickPlaces();
  const xFormat='.'+places+'~f',yFormat=metric==='cdf'?'.'+tickPlaces()+'~%':auto?'.3~g':'.'+places+'~f';
  const hovertemplate='Value: %{x:'+xFormat+'}<br>'+(metric==='cdf'?'Cumulative probability':'Density or mass')+': %{y:'+yFormat+'}';
  const overrides=pickedTheme?.overrides??{};
  const template=createPlotlyThemeTemplate(theme.value||undefined,overrides);
  const palettes=template.layout.colorway;
  const colors=[first.color.value,second.color.value].map((color,index)=>
   color!==modelColors[index]?color:overrides.paletteId?palettes[index]:markColor(color,template.layout.plot_bgcolor));
  const traces=[],areaLabels=[],binCount=numeric(shadowBins);
  if(column&&binCount!==undefined&&!(Number.isInteger(binCount)&&binCount>=1&&binCount<=200))throw new RangeError('Enter 1 to 200 histogram bins, or leave it blank.');
  // The measurements themselves, behind the curves and on the same scale.
  if(column?.n&&showHistogram.checked){
   const color=markColor('#6b7f99',template.layout.plot_bgcolor),name='Data',fill='rgba('+colorChannels(color).join(',')+',.38)',edge={color,width:1};
   if(metric==='cdf'){
    const x=[...new Set(selectedNumbers(column.points))];
    traces.push({type:'scatter',mode:'lines',x,y:x.map(column.cdf),name,hovertemplate,line:{shape:'hv',color,width:numeric(observedWidth)??overrides.lineWidth,dash:'dash'}});
   }else if(models.some(model=>model.discrete)){
    const x=[...new Set(column.points)];
    traces.push({type:'bar',x,y:x.map(column.pdf),name,hovertemplate:'Value: %{x}<br>Share of the data: %{y:.4~g}',marker:{color:fill,line:edge}});
   }else{
    const bins=histogramBins(column.points,binCount??null),digits=shadowPlaces((column.high-column.low)/6);
    if(bins.length)traces.push({type:'bar',x:bins.map(bin=>(bin.lower+bin.upper)/2),y:bins.map(bin=>bin.density),width:bins.map(bin=>bin.upper-bin.lower),name,
     customdata:bins.map(bin=>[amount(bin.lower,digits)+' to '+amount(bin.upper,digits),bin.count]),hovertemplate:'%{customdata[0]}<br>Count: %{customdata[1]}',marker:{color:fill,line:edge}});
   }
  }
  const lo=xMin.valueAsNumber,hi=xMax.valueAsNumber;
  if(Number.isFinite(lo)&&Number.isFinite(hi)&&lo>=hi)throw new RangeError('Chart X minimum must be less than the maximum.');
  for(const [index,model] of models.entries()){
   const [start,end]=column&&!model.discrete?columnRange(data):chartRange(model,outside);
   const a=Number.isFinite(start)?start:0,b=Number.isFinite(end)&&end>start?end:a+1;
   const lattice=model.discrete&&!model.points;
   const width=lattice?Math.floor(b)-Math.ceil(a)+1:0;
   let x=model.points?selectedNumbers(model.points.filter(value=>value>=a&&value<=b)):
    lattice?(width>0?Array.from({length:Math.min(width,701)},(_,j)=>Math.ceil(a)+Math.round(j*(width-1)/Math.max(1,Math.min(width,701)-1))):[]):
     Array.from({length:401},(_,j)=>a+(b-a)*j/400);
   // With a column every row is a cutoff of its own, so no single one is marked.
   const cutoffValues=column?[]:op==='quantile'?[probabilityQuantile(model,args[0])]:[args[0],...(['between','outside'].includes(op)?[cutoff]:[])];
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
   if(!column&&areaOperations.includes(op)){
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
  const {adaptive,graph,manualHeight,chartWidth,chartHeight,fixedWidth}=frame(places);
  const xaxis={title:{text:column?plotText(data.name):'Value'},...(range?{range}:{})};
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
 // Always in view under the chart, for whoever has to draw the same curves again.
 function parameterData(data,plan){
  if(!data.shadow)return curveParameterTables({curves:data.models.map((model,index)=>({name:curveName(model,index),model,fitted:index<data.fitted})),
   data:data.column?[{name:'Data',points:data.column.points}]:data.empirical.map(({label,points},index,all)=>({name:all.length>1?label:'Data',points}))});
  const [model]=data.models,{shift}=plan.solution??{};
  return curveParameterTables({curves:[{name:'Original fit',model,fitted:data.fitted},...(plan.solution?[{name:'Shadow',model,shift}]:[])],data:[{name:'Data',points:data.sample.points}]});
 }
 function showParameters(data,plan){
  parameterTables.replaceChildren(...parameterData(data,plan).flatMap(({caption,headers,rows})=>[
   tableOf(caption,headers,rows.slice(0,200).map(row=>row.map(value=>parameterText(value)))),
   ...(rows.length>200?[element('p','Showing 200 of '+rows.length.toLocaleString()+' values. Curve parameters CSV has them all.')]:[])]));
  copied.textContent='';parameterPanel.hidden=!parameterTables.children.length;
 }
 const parameterCsv=(data,plan)=>['Curve parameters CSV','probability-curve-parameters.csv',null,()=>parameterData(data,plan)
  .flatMap(({caption,headers,rows},index)=>[...(index?[[]]:[]),[caption],headers,...rows])];
 function report(data,chart){
  showParameters(data,chart.plan);
  pickShift.hidden=!data.shadow||chart.plan.solutions.length<2;
  if(data.shadow){
   const {solutions}=chart.plan,{places,mean}=chart.summary;
   solutionChoices(solutions.map(({shift})=>(Number.isFinite(mean)?'Mean '+amount(mean+shift,places)+' · ':'')+'shift '+signed(shift,places)+' '+direction(shift).toLowerCase()));
   makeShadowTable(data,chart);status.textContent=chart.message+(data.fitted?'':' The curve uses the parameters you entered, not a fit.');
   return;
  }
  status.textContent=data.message+(chart.wide?' Wide discrete support uses a sampled cumulative curve. Narrow X bounds to show individual masses.':'');
 }
 for(const control of [exportWidth,exportHeight,exportScale,exportBackground,exportLegend,exportSummary,sampleSize,seed])
  control.addEventListener('change',saveFormatting);
 formatting.addEventListener('toggle',saveFormatting);
 const visual=[theme,xMin,xMax,width,height,label,first.color,second.color,groupLayout,activeGroup,sharedAxes,
  legendMode,legendPosition,legendOrder,yMin,yMax,xStep,yStep,decimals,ratio,observedWidth,modelWidth,groupColor,showAreas,showAreaLabels,
  showAllAreas,...Object.values(areaColors),shading,probe,...Object.values(shadowControls)];
 for(const control of [specLower,specUpper])control.addEventListener('change',()=>{if(output?.shadow)redraw();});
 let sliding;
 shadowSlider.addEventListener('input',()=>{
  shadowTarget.value=shadowSlider.value;browser.clearTimeout(sliding);
  sliding=browser.setTimeout(()=>{saveFormatting();redraw();},60);
 });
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
   if([activeGroup,shadowTail,shadowTarget,shadowSolution].includes(control))continue;
   if(control.tagName==='SELECT')control.selectedIndex=0;
   else if(control.type==='checkbox')control.checked=[showAreas,showShadow,showOriginalFit,showHistogram].includes(control);
   else if(control===first.color||control===second.color)control.value=modelColors[control===first.color?0:1];
   else if(control.type!=='color')control.value='';
  }
  for(const [key,control] of Object.entries(areaColors))control.value=PROBABILITY_AREA_COLORS[key];
  shadowColor.value=SHADOW_DEFAULTS.shadowColor;shadowRejectedColor.value=SHADOW_DEFAULTS.shadowRejectedColor;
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
 function tableOf(caption,headers,rows){
  const table=element('table'),head=element('thead'),line=element('tr'),body=element('tbody');table.className='pp-shadow-table';
  table.append(element('caption',caption),head,body);head.append(line);
  for(const name of headers){const th=element('th',name);th.scope='col';line.append(th);}
  for(const [name,...cells] of rows){
   const tr=element('tr'),th=element('th',name);th.scope='row';tr.append(th,...cells.map(value=>element('td',value)));body.append(tr);
  }
  return table;
 }
 function makeShadowTable(data,{plan,summary:numbers}){
  const {solutions,solution}=plan,{places,mean,shift}=numbers,cards=element('dl');cards.className='pp-shadow-cards';
  for(const [name,value,note] of [['Original mean',amount(mean,places),''],['Required new mean',solution?amount(mean+shift,places):'Not possible',''],
   ['Required mean shift',solution?signed(shift,places):'Not possible',solution?direction(shift):'']]){
   const card=element('div');card.append(element('dt',name),element('dd',value+(note?' · '+note:'')));cards.append(card);
  }
  const headers=['Statistic','Observed data','Original fit','Shadow'],cell=(kind,value)=>value===null||value===undefined?'—':kind==='share'?percentCell(value):amount(value,places);
  const change=['Mean shift','—','—',solution?signed(shift,places)+' · '+direction(shift):'—'];
  const rows=numbers.rows.map(({name,kind,items})=>[name,...items.map(value=>cell(kind,value))]);rows.splice(1,0,change);
  summary.replaceChildren(cards,tableOf('Distribution Shadowing · '+data.name+' · '+data.models[0].label+' · n = '+data.sample.n.toLocaleString(),headers,rows));
  const several=['Solution','New mean','Shift','Below LSL (%)','Above USL (%)','Total (%)'];
  if(solutions.length>1)summary.append(tableOf('Shifts that reach the target',several,solutions.map((item,i)=>[(i+1)+(item===solution?' (shown)':''),amount(item.mean,places),signed(item.shift,places)+' · '+direction(item.shift),
   percentCell(item.tails.below),percentCell(item.tails.above),percentCell(item.tails.total)])));
  summaryToggle.hidden=false;
  const exact=(kind,value)=>value===null||value===undefined||!Number.isFinite(value)?null:kind==='share'?value*100:value;
  const precise=numbers.rows.map(({name,kind,items})=>[name,...items.map(value=>exact(kind,value))]);precise.splice(1,0,['Mean shift',null,null,shift]);
  resultActions(data,{file:'distribution-shadowing',tables:[['Summary CSV','distribution-shadowing.csv',headers,precise],
   ...(solutions.length>1?[['Shifts CSV','distribution-shadowing-shifts.csv',several,solutions.map((item,i)=>[i+1,item.mean,item.shift,...['below','above','total'].map(key=>100*item.tails[key])])]]:[]),parameterCsv(data,plan)],
   sheet:{name:'Distribution Shadowing',columns:headers.map((name,i)=>({name,type:i?'number':'text'})),rows:precise},
   lines:()=>[status.textContent]});
 }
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
  const estimateIndex=headers.indexOf('Estimate');
  resultActions(data,{file:'probability-distributions',tables:[['Full data CSV','probability-distributions.csv',headers,rows],
   ['Displayed calculations CSV','probability-distributions-displayed.csv',headers,rows.slice(0,200)],
   ...(data.specRows.length?[['Specification limits CSV','probability-specification-limits.csv',specHeaders,data.specRows]]:[]),parameterCsv(data)],
   sheet:{name:'Probability calculations',columns:[...headers.map(name=>({name,type:name==='Series'?'text':'number'})),{name:'Estimate status',type:'text'}],
    get rows(){return rows.map(row=>[...headers.map((name,i)=>name==='Series'?String(row[i]):Number.isFinite(row[i])?row[i]:null),
     typeof row[estimateIndex]==='string'?row[estimateIndex]:null]);}},
   lines:()=>[data.message,...(data.column&&data.fitted?[]:data.models.map((model,index)=>curveName(model,index)+': '+(described(model)||'custom values'))),...data.specRows.map(row=>row[0]+' · Observed outside '+(Number.isFinite(row[5])?format(row[5])+'%':'—')+
    ' · Theoretical outside '+(Number.isFinite(row[6])?format(row[6])+'%':'—'))]});
 }
 function resultActions(data,{file,tables,sheet,lines}){
  actions.replaceChildren();
  const action=(name,fn)=>{const button=element('button',name);button.type='button';button.addEventListener('click',fn);actions.append(button);};
  for(const [name,filename,headers,values] of tables)action(name,()=>{
   if(output!==data)return;
   const safe=value=>typeof value==='string'&&/^\s*[=+@-]/u.test(value)?"'"+value:value;
   download(filename,(headers?[headers,...values]:values()).map(row=>row.map(value=>csvCell(safe(value))).join(',')).join('\r\n'));
  });
  action('Save results to new worksheet',async()=>{
   const token=revision;
   if(output!==data||running)return;
   running=true;update();
   try{
    const allowed=await authorize();
    if(output!==data||token!==revision||!allowed())return;
    const source=data.source?{kind:'derived',parentDatasetId:data.source.id,parentVersion:data.source.version}:{kind:'manual'};
    await api.register({name:sheet.name,columns:sheet.columns,rows:sheet.rows,source},{registrationKey:browser.crypto.randomUUID()});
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
    const summaryLines=settings.exportSummary==='include'?lines():[];
    const href=styled?await customizeChartImage(document,raw,type,settings,summaryLines,chartLegendEntries(plot),{legendTitle:data.legendTitle}):raw;
    if(output!==data)return;
    const link=element('a');link.href=href;link.download=file+'.'+type;link.click();
   }catch(error){if(output===data)status.textContent=error.message;}
  });
 }
 form.addEventListener('submit',event=>{
  event.preventDefault();if(!ready||running)return;
  // B may still be getting its starting values.
  completion=Promise.resolve(prefill).then(calculate);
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
  if(!editing){output=null;actions.replaceChildren();summary.replaceChildren();parameterPanel.hidden=summaryToggle.hidden=true;}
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
   if(scheme==='shadow'){
    if(!measurement)throw new RangeError('Choose the measurement column under Active worksheet.');
    const [values]=await readColumns([measurement],current)??[];
    if(!values||!await permitted())return;
    return await finishShadow(empiricalDistributions(values)[0],settings[0],fitWorksheet,source,measurement,permitted,current);
   }
   const columns=hasEmpirical||useQuery?await readColumns([measurement,...(hasEmpirical&&groupBy?[groupBy]:[])],current):[];
   if(!await permitted())return;
   const empirical=hasEmpirical?empiricalDistributions(columns[0],columns[1]):[];
   const column=useQuery&&op!=='quantile'?empiricalDistributions(columns[0])[0]:null;
   if(column&&!column.n)throw new RangeError('The worksheet column has no usable numbers.');
   const columnName=useQuery?source.columns.find(item=>item.id===measurement)?.name:undefined;
   const models=[];
   let fitted=0;
   for(const [modelIndex,{control,id,parameters}] of settings.entries()){
    let values=parameters;
    if(fitWorksheet&&useQuery&&(modelIndex===0||scheme==='compare'&&!cannotFit.includes(id))){
     status.textContent='Fitting distribution '+(modelIndex?'B':'A')+' to the selected column…';
     values=await fitColumn(column,id,async()=>{
      if(!await permitted())throw new Error('Calculation cancelled.');
      await new Promise(resolve=>browser.setTimeout(resolve,0));
     });
     if(!await permitted())return;
     fitted++;
    }else if(fitWorksheet&&modelIndex===0){
     status.textContent='Fitting distribution A to the selected measurement column…';
     const model=await fitDistribution(empirical[0].points,id,async()=>{
      if(!await permitted())throw new Error('Calculation cancelled.');
      await new Promise(resolve=>browser.setTimeout(resolve,0));
     });
     if(!await permitted())return;
     if(!model.parameters)throw new RangeError(model.reason||'The selected distribution did not fit this worksheet.');
     values=distributionDefinition(id).parameters.map(key=>model.parameters[key]);fitted++;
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
   const data={models,empirical,column,name:columnName,metric:chosenChart(models,empirical),op,args:args.length?args:[0],cutoff,rows,
    fitted,
    legendTitle:hasEmpirical&&groupBy?source?.columns.find(column=>column.id===groupBy)?.name:undefined,
    hasRowNumbers:useQuery,source:hasEmpirical||useQuery||controls.some(control=>control.family.value==='custom-discrete'&&control.origin.value==='worksheet')?source:null,confidence:level,spec:{lower,upper:limit},specRows};
   data.message=rows.length.toLocaleString()+(rows.length===1?' calculation.':' calculations.')+
    (data.metric==='cdf'&&curve.value==='pdf'?' CDF used to keep series comparable.':'')+
    (column&&fitted?' '+models.map((model,index)=>'Distribution '+'AB'[index]+' '+(index<fitted?'is fitted to '+columnName:'uses the parameters you entered')+': '+described(model)+'.').join(' '):
     fitted?' Distribution A is fitted to these same observations. Differences are descriptive.':
     column?' The '+(models.length>1?'curves use':'curve uses')+' the parameters you entered, not a fit to the column.':'')+
    (scheme==='observed'&&op==='pdf'&&!models[0].discrete?' Observed point mass and theoretical density use different units.':'');
   return await publish(data,permitted,current);
  }catch(error){if(current())status.textContent=error.message||'Could not analyze these distributions.';return false;}
  finally{if(current()){running=false;update();}}
 }
 // The setup window hands the result on. The Results canvas draws it.
 async function publish(data,permitted,current){
  const next=capture(),chart=figure(data);
  if(setup){
   committed=next;
   const id=onRecord(next);
   status.textContent=id?'':'This project already has the maximum number of saved results.';
   return Boolean(id);
  }
  const engine=await loadPlotly(document);
  if(!await permitted())return;
  drawQueue=drawQueue.catch(()=>{}).then(async()=>{
   if(!await permitted())return;
   renderer=engine;
   await renderer.react(plot,chart.traces,chart.layout,{responsive:true,displaylogo:false,modeBarButtonsToRemove:['toImage']});
   if(!await permitted()){renderer.purge(plot);return;}
   committed=next;
   output=data;sizing.load('probability',chartSize);if(!data.shadow)makeTable(data);
   report(data,chart);
   if(!restoring)onChange?.(committed,data.name);
   endEdit();
  });
  await drawQueue;
  return current()&&output!==null;
 }
 const described=model=>catalog.get(model.id).parameters.map((item,i)=>item.label.toLowerCase()+' '+Number(model.values[i].toPrecision(5))).join(', ');
 // Vary parameters starts from the fit: B gets the fitted values, ready to change.
 let prefill=null,filling=0;
 async function startVary(){
  const ticket=++filling,{id,version}=dataset??{},family=first.family.value,column=measure.value;
  if(mode.value!=='vary'||!measured()||!column||fit.disabled||!fit.checked||!ready||running)return;
  const current=()=>ready&&ticket===filling&&!running&&dataset?.id===id&&dataset.version===version;
  try{
   status.textContent='Fitting the column…';
   const allowed=await authorize();
   if(!current()||!allowed())return;
   const [values]=await readColumns([column],current)??[];
   if(!values||!current())return;
   const fitted=await fitColumn(empiricalDistributions(values)[0],family,async()=>{
    if(!current())throw new Error('Calculation cancelled.');
    await new Promise(resolve=>browser.setTimeout(resolve,0));
   });
   if(!current())return;
   for(const control of [first,second])control.fill(fitted);
   status.textContent='';
  }catch(error){if(current())status.textContent=error.message;}
 }
 async function fitColumn({points,n},id,pause){
  const known=distributionDefinition(id);
  let model=known?await fitDistribution(points,id,pause):await fitAdditionalCandidate(await prepareDistributionSample(points,pause),id,pause);
  if(!model.parameters)throw new RangeError(model.reason||'The selected distribution did not fit this column.');
  // The same standard deviation as Capability and the probability plot: n − 1 for Normal and Lognormal.
  if(known)model=probabilityFitModel(model,n);
  return known?known.parameters.map(key=>model.parameters[key]):model.parameters.values;
 }
 async function finishShadow(sample,{id,parameters},fitted,source,measurement,permitted,current){
  if(!sample.n)throw new RangeError('The measurement column has no usable numbers.');
  let values=parameters;
  if(fitted){
   status.textContent='Fitting the distribution to the measurement column…';
   const pause=async()=>{
    if(!await permitted())throw new Error('Calculation cancelled.');
    await new Promise(resolve=>browser.setTimeout(resolve,0));
   };
   values=await fitColumn(sample,id,pause);
   if(!await permitted())return;
  }
  const data={shadow:true,models:[createProbabilityModel(id,values)],sample,empirical:[],specRows:[],fitted,source,
   name:source.columns.find(column=>column.id===measurement)?.name??'Value'};
  const {solution,minimum,...plan}=solve(data);
  // In the setup window a target out of reach is corrected before there is a chart. In Results the chart stays, and says so.
  if(setup&&!solution)throw new RangeError(shadowMessage({...plan,solution,minimum,summary:shadowSummary({...plan,solution})}));
  selectObservedGroup([]);
  return publish(data,permitted,current);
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
  open(next){adopt(next);if(!running)analysis.open=true;update();settingsSidebar.refresh();void loadThemes();},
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
