import {buildQuantileDashboard} from './quantile-dashboard.mjs';
import {QUANTILE_PANELS,QUANTILE_PRESETS,normalizeQuantileDashboard,normalizeQuantileTemplates} from './quantile-dashboard-options.mjs';
import {quantilePanelFigure} from './quantile-dashboard-traces.mjs';
import {quantileTermLabel} from './quantile-model-report.mjs';
import {downloadScatterFile} from './scatterplot-export.mjs';
import {normalizeQuantileAppearance,quantileAppearanceStyle,quantilePanelAxis} from './quantile-dashboard-appearance.mjs';
import {QUANTILE_LINKED_AXES,linkedQuantileRange,linkedWorksheetPoints} from './quantile-dashboard-linking.mjs';
import {renderQuantilePanelData} from './quantile-dashboard-accessibility.mjs';
import {listPalettes,listThemes} from './theme-catalog.mjs';
import {loadPlotly} from './plotly-renderer.mjs';
import {lightPicture} from './light-picture.mjs';
import {renderQuantileDashboardReports} from './quantile-dashboard-reports.mjs';
import {createChartSizingView} from './chart-sizing-view.mjs';
import {chartHeight,MIN_CHART_SIZE,observeChartSize} from './chart-sizing.mjs';
import {addSettingsSidebar} from './settings-sidebar.mjs';

const escape=value=>String(value).replace(/[<>&]/g,char=>({'<':'&lt;','>':'&gt;','&':'&amp;'}[char]));

export function renderQuantileDashboard(document,host,data,{view,graph,onChange,authorize,getOwner,themeStore,
 templates=[],onTemplatesChange,onJumpToRow,onEditGraph}){
 const browser=document.defaultView;
 const {fit,terms,columns,scenarios,diagnostics}=data.result;
 const quantiles=fit.models.map(model=>model.q),predictors=Object.keys(diagnostics?.values??{});
 const selected=normalizeQuantileDashboard(view);
 const fallbackQuantile=quantiles.includes(.5) ? .5 : quantiles[0];
 let settings={...selected,quantile:quantiles.includes(selected.quantile)?selected.quantile:fallbackQuantile,
  termIndex:selected.termIndex<terms.length?selected.termIndex:Math.max(0,terms.findIndex(term=>term.kind!=='intercept'))};
 if(!scenarios?.rows.some(row=>row.id===settings.scenarioId))delete settings.scenarioId;
 for(const key of ['predictor','stratum'])if(!predictors.includes(settings[key]))delete settings[key];
 const rowById=new Map((data.result.rowIds??[]).map((id,i)=>[id,data.result.sourceIndices[i]+1]));
 const idByRow=new Map([...rowById].map(([id,row])=>[row,id]));
 if(!rowById.has(settings.selectedRowId))delete settings.selectedRowId;
 const add=(parent,tag,text)=>{const node=document.createElement(tag);if(text)node.textContent=text;parent.append(node);return node;};
 const button=(parent,label,action)=>{
  const node=add(parent,'button',label);node.type='button';node.addEventListener('click',action);return node;
 };
 const root=add(host,'details','');root.className='pp-quantile-dashboard';root.dataset.quantileDashboard='';
 const summary=add(root,'summary','Quantile360 dashboard');
 root.open=settings.open;
 const toolbar=add(root,'div','');toolbar.className='pp-quantile-dashboard-controls';
 function field(parent,label,choices,value,commit){
  const wrapper=add(parent,'label',label+' ');wrapper.className='pp-field';
  const input=add(wrapper,choices?'select':'input','');input.setAttribute('aria-label',label);
  if(choices)for(const [key,name] of choices)add(input,'option',name).value=key;
  else input.type='number';
  input.value=value;
  if(commit)input.addEventListener('change',()=>commit(input));
  return input;
 }
 const preset=field(toolbar,'Dashboard preset',[['','Custom'],...Object.keys(QUANTILE_PRESETS).map(id=>[id,id])],'',input=>{
  if(input.value)commit({panels:QUANTILE_PRESETS[input.value]},'preset');
 });
 const dashboardColumns=field(toolbar,'Dashboard columns',[[0,'Auto'],[1,'1'],[2,'2'],[3,'3'],[4,'4']],settings.columns,input=>commit({columns:Number(input.value)}));
 const fanCrossing=field(toolbar,'Quantile fan', [['original','Original fit'],['rearranged','Corrected (noncrossing)']],
  settings.fanCrossing??'original',input=>commit({fanCrossing:input.value}));
 field(toolbar,'Diagnostic sample',[['fitted','All fitted rows'],['test','Held-out rows']],settings.sample,input=>commit({sample:input.value}));
 field(toolbar,'Dashboard quantile',quantiles.map(q=>[q,'Q('+q+')']),settings.quantile,input=>commit({quantile:Number(input.value)}));
 field(toolbar,'Coefficient term',terms.map((term,i)=>[i,quantileTermLabel(term,columns)]),settings.termIndex,input=>commit({termIndex:Number(input.value)}));
 const panelOptions=add(root,'details','');add(panelOptions,'summary','Panels and diagnostic settings');
 const config=add(panelOptions,'div','');config.className=toolbar.className;
 const names=[['','Auto'],...predictors.map(id=>[id,columns[id]])];
 field(config,'Fan predictor',names,settings.predictor??'',input=>commit({predictor:input.value||undefined}));
 field(config,'Calibration and coverage predictor',names,settings.stratum??'',input=>commit({stratum:input.value||undefined}));
 const scenario=field(config,'Scenario profile row',[['','First scored scenario'],...(scenarios?.rows??[]).map(row=>[row.id,'Scenario '+row.id])],
  settings.scenarioId??'',input=>commit({scenarioId:input.value||undefined}));
 scenario.disabled=!scenarios;
 const coverage=field(config,'Dashboard range coverage (%)',null,Number((settings.coverage*100).toPrecision(10)),
  input=>{if(input.reportValidity())commit({coverage:input.valueAsNumber/100});});
 coverage.required=true;coverage.min=.1;coverage.max=99.9;coverage.step='any';
 function bounded(label,key,min,max){
  const input=field(config,label,null,settings[key],control=>{if(control.reportValidity())commit({[key]:control.valueAsNumber});});
  input.required=true;input.min=min;input.max=max;
  return input;
 }
 bounded('Diagnostic bins','bins',2,20);
 bounded('Minimum group count','minimum',1,2000);
 const reportPrecision=bounded('Report decimal places','precision',0,8);
 const olsLabel=add(config,'label','Show OLS overlay ');
 const ols=add(olsLabel,'input','');ols.type='checkbox';ols.checked=settings.ols;
 ols.addEventListener('change',()=>commit({ols:ols.checked}));
 const toggles=add(panelOptions,'fieldset','');add(toggles,'legend','Visible panels');
 const checks=Object.entries(QUANTILE_PANELS).map(([id,name])=>{
  const label=add(toggles,'label',name+' '),check=add(label,'input','');
  check.type='checkbox';
  check.addEventListener('change',()=>commit({panels:check.checked?[...settings.panels,id]:settings.panels.filter(panel=>panel!==id)}));
  return {id,check};
 });
 const linking=add(root,'details','');add(linking,'summary','Linked interaction');
 const linkBar=add(linking,'div','');linkBar.className=toolbar.className;
 const toggle=(label,checked,action)=>{
  const wrapper=add(linkBar,'label',label+' '),input=add(wrapper,'input','');
  input.type='checkbox';input.checked=checked;input.addEventListener('change',()=>action(input.checked));
  return input;
 };
 const linkRows=toggle('Link worksheet rows',settings.linkedRows!==false,value=>commit({linkedRows:value}));
 const linkZoom=toggle('Link quantile-axis zoom',settings.linkedZoom===true,value=>commit({linkedZoom:value}));
 const rowInput=field(linkBar,'Worksheet row to highlight',null,rowById.get(settings.selectedRowId)??'',input=>{
  const id=idByRow.get(input.valueAsNumber);
  if(!input.value){selectLinkedRow(undefined);return;}
  if(!id){linkStatus.textContent='Choose a worksheet row used in this fitted result.';return;}
  selectLinkedRow(id);
 });
 rowInput.min=1;rowInput.step=1;
 const clearRow=button(linkBar,'Clear linked row',()=>selectLinkedRow(undefined));
 const goRow=onJumpToRow?button(linkBar,'Go to linked worksheet row',()=>{
  const row=rowById.get(settings.selectedRowId);
  if(row!==undefined)onJumpToRow(row);
 }):null;
 const clearZoom=button(linkBar,'Reset linked zoom',()=>applyLinkedZoom(null));
 const linkStatus=add(linking,'p','');linkStatus.setAttribute('role','status');
 add(linking,'p','Select a plotted mark, use its chart data table, or enter a worksheet row. Compatible quantile axes can share zoom.');
 function showLinks(){
  const row=rowById.get(settings.selectedRowId);
  linkRows.checked=settings.linkedRows!==false;linkZoom.checked=settings.linkedZoom===true;
  rowInput.value=row??'';rowInput.disabled=!linkRows.checked;
  clearRow.disabled=!linkRows.checked||row===undefined;
  if(goRow)goRow.disabled=!linkRows.checked||row===undefined;
  clearZoom.disabled=!linkZoom.checked||!settings.zoomRange;
  linkStatus.textContent=row!==undefined&&linkRows.checked?'Linked worksheet row '+row+'.':'No linked worksheet row.';
 }
 function selectLinkedRow(id){
  if(settings.linkedRows===false||id!==undefined&&!rowById.has(id))return;
  persist({selectedRowId:id});showLinks();
  for(const plot of plots)for(const [index,series] of (plot.data??[]).entries()){
   if(series.meta?.worksheetRows)void renderer?.restyle(plot,{selectedpoints:[linkedWorksheetPoints(series,id)]},[index])?.catch(()=>{});
  }
  for(const tableRow of root.querySelectorAll('[data-quantile-row-id]')){
   const selected=Boolean(id)&&id===tableRow.dataset.quantileRowId;
   tableRow.classList.toggle('pp-quantile-linked-row',selected);
   if(selected)tableRow.setAttribute('aria-current','true');
   else tableRow.removeAttribute('aria-current');
  }
 }
 function applyLinkedZoom(range,source){
  if(!settings.linkedZoom||range===undefined||JSON.stringify(settings.zoomRange??null)===JSON.stringify(range))return;
  persist({zoomRange:range??undefined});
  showLinks();
  for(const plot of plots)if(plot!==source&&plot.dataset.quantileZoom==='true'&&plot.data){
   const update=range?{'xaxis.autorange':false,'xaxis.range':range}:{'xaxis.autorange':true};
   void renderer?.relayout(plot,update)?.catch(()=>{});
  }
 }
 // Graph Options shows this form beside the charts, as it does for every other result.
 const appearance=document.createElement('section');appearance.className='pp-quantile-graph-options';
 add(appearance,'h3','Graph Options');
 const styleForm=add(appearance,'form','');
 const styleGroup=(label,parent=styleForm)=>{
  const group=add(parent,'details','');add(group,'summary',label);group.open=true;group.className='pp-graph-option-group';
  return add(group,'div','');
 };
 const themeChoices=[['','Inherited theme'],...listThemes().map(({id,name})=>[id,name])];
 const paletteChoices=[['','Auto'],...listPalettes('categorical').map(({id,name})=>[id,name])];
 const visibilityChoices=[['','Auto'],['true','Show'],['false','Hide']];
 let styleTarget='';
 const target=field(styleForm,'Graph to edit',[['','All graphs'],...Object.entries(QUANTILE_PANELS)],'',input=>changeTarget(input.value));
 const titleFields=styleGroup('Chart titles'),themeFields=styleGroup('Theme and appearance'),axisFields=styleGroup('Axes');
 const builtInTheme=field(themeFields,'Theme',themeChoices,'');
 const savedTheme=field(themeFields,'Saved custom theme',[['','Choose a saved theme']],'');
 const styleInputs={
  presetId:builtInTheme,
  paletteId:field(themeFields,'Palette',paletteChoices,''),
  fontSize:field(themeFields,'Font size',null,''),
  lineWidth:field(themeFields,'Line width',null,''),
  markerSize:field(themeFields,'Marker size',null,''),
  grid:field(themeFields,'Grid lines',visibilityChoices,''),
  legend:field(themeFields,'Legend',visibilityChoices,''),
 };
 for(const [key,min,max] of [['fontSize',8,28],['lineWidth',.5,8],['markerSize',2,18]]){
  Object.assign(styleInputs[key],{min,max,step:'any',placeholder:'Auto'});
 }
 const panelInputs={};
 for(const [key,label,kind] of [
  ['title','Chart title','text'],['xLabel','Horizontal axis title','text'],['yLabel','Vertical axis title','text'],
  ['xScale','Horizontal scale','scale'],['yScale','Vertical scale','scale'],
  ['xMin','Horizontal minimum','number'],['xMax','Horizontal maximum','number'],
  ['yMin','Vertical minimum','number'],['yMax','Vertical maximum','number'],
  ['lineColor','Line color','text'],['markerColor','Marker color','text'],['bandOpacity','Band opacity','number'],
 ]){
  const choices=kind==='scale'?[['','Auto'],['linear','Linear'],['log','Log'],['reversed','Reversed']]:null;
  const input=field(['title','xLabel','yLabel'].includes(key)?titleFields:/^[xy]/.test(key)?axisFields:themeFields,label,choices,'');
  if(!choices)input.type=kind;
  if(kind==='text')input.maxLength=key.endsWith('Color')?7:120;
  if(kind==='number')input.step='any';
  input.placeholder=key.endsWith('Color')?'#RRGGBB':'Auto';
  panelInputs[key]=input;
 }
 const styleStatus=add(appearance,'p','');styleStatus.setAttribute('role','status');
 const themeStatus=add(appearance,'p','');themeStatus.setAttribute('role','status');
 let listedThemes=[],draftTheme,themeTicket=0;
 let previewing=false,appearancePreview;
 const chartNames=new Map();
 const selectedStyle=()=>styleTarget?settings.panelStyles?.[styleTarget]:settings.appearance;
 function panelStyle(id){
  return previewing&&styleTarget===id?appearancePreview:settings.panelStyles?.[id];
 }
 function renderSavedThemes(){
  savedTheme.replaceChildren();
  add(savedTheme,'option','Choose a saved theme').value='';
  for(const item of listedThemes)add(savedTheme,'option',item.name).value='library:'+item.key;
  if(!draftTheme)return;
  const match=listedThemes.find(item=>item.name===draftTheme.name&&item.presetId===draftTheme.presetId&&
   Object.keys(item.overrides).length===Object.keys(draftTheme.overrides).length&&
   Object.entries(item.overrides).every(([key,value])=>draftTheme.overrides[key]===value));
  if(!match)add(savedTheme,'option',draftTheme.name+' (saved with chart)').value='snapshot';
  savedTheme.value=match?'library:'+match.key:'snapshot';
 }
 async function loadSavedThemes(){
  const ticket=++themeTicket,owner=getOwner?.();
  if(!owner||!themeStore||!authorize)return;
  const current=()=>!disposed&&ticket===themeTicket&&root.isConnected&&owner===getOwner();
  try{
   const permitted=await authorize();
   if(!current()||!permitted())return;
   const available=await themeStore.list(owner);
   if(!current()||!permitted())return;
   listedThemes=available;renderSavedThemes();themeStatus.textContent='';
  }catch{
   if(current())themeStatus.textContent='Saved themes are unavailable in this browser.';
  }
 }
 builtInTheme.addEventListener('change',()=>{draftTheme=undefined;renderSavedThemes();});
 savedTheme.addEventListener('change',()=>{
  if(savedTheme.value==='snapshot')return;
  const match=listedThemes.find(item=>'library:'+item.key===savedTheme.value);
  draftTheme=match?{name:match.name,presetId:match.presetId,overrides:match.overrides}:undefined;
  if(match)for(const key of ['paletteId','fontSize','lineWidth','markerSize'])styleInputs[key].value='';
  builtInTheme.value=match?.presetId??'';
  renderSavedThemes();
 });
 function loadAppearance(){
  const saved=selectedStyle();
  for(const [key,input] of Object.entries({...styleInputs,...panelInputs}))input.value=saved?.[key]??'';
  draftTheme=saved?.customTheme;
  if(draftTheme)builtInTheme.value=draftTheme.presetId;
  renderSavedThemes();
  for(const input of Object.values(panelInputs)){
   input.disabled=!styleTarget;input.parentElement.hidden=!styleTarget;
  }
  for(const group of [titleFields,axisFields])group.parentElement.hidden=!styleTarget;
  // An empty title field shows the title the chart has now.
  const names=chartNames.get(styleTarget);
  for(const key of ['title','xLabel','yLabel'])panelInputs[key].placeholder=names?.[key]??'Auto';
 }
 function changeTarget(id){
  const redraw=previewing;previewing=false;styleTarget=id;
  target.value=id;loadAppearance();styleStatus.textContent='';
  if(redraw)draw();
 }
 function readAppearance(){
  const inputs=styleTarget?{...styleInputs,...panelInputs}:styleInputs;
  const values=Object.fromEntries(Object.entries(inputs).filter(([key,input])=>input.value!==''&&!(key==='presetId'&&draftTheme))
   .map(([key,input])=>[key,input.type==='number'?input.valueAsNumber:
    key==='legend'||key==='grid'?input.value==='true':input.value]));
  return normalizeQuantileAppearance({...values,...(draftTheme?{customTheme:draftTheme}:{})},{panel:Boolean(styleTarget)});
 }
 function saveAppearance(style){
  previewing=false;
  if(styleTarget){
   const styles={...settings.panelStyles};
   if(style)styles[styleTarget]=style;else delete styles[styleTarget];
   commit({panelStyles:styles});
  }else commit({appearance:style});
  loadAppearance();
 }
 const styleActions=add(styleForm,'div','');styleActions.className='pp-inspector-actions';
 button(styleActions,'Preview',()=>{
  if(!styleForm.reportValidity())return;
  try{
   appearancePreview=readAppearance();previewing=true;draw();
   styleStatus.textContent='Preview only. Apply to keep these settings.';
  }catch(error){styleStatus.textContent=error.message;}
 });
 const applyAppearance=add(styleActions,'button','Apply graph options');applyAppearance.type='submit';
 styleForm.addEventListener('submit',event=>{
  event.preventDefault();
  try{saveAppearance(readAppearance());styleStatus.textContent='Graph options applied.';}
  catch(error){styleStatus.textContent=error.message;}
 });
 function discardAppearance(){
  loadAppearance();
  if(previewing){previewing=false;draw();}
  styleStatus.textContent='';
 }
 button(styleActions,'Discard changes',()=>{
  discardAppearance();
  styleStatus.textContent='Saved graph options restored.';
 });
 button(styleActions,'Reset to Auto',()=>{
  saveAppearance(undefined);
  styleStatus.textContent=styleTarget?'This graph uses the settings for all graphs.':'All graphs use the inherited theme.';
 });
 const appearanceNavigation=addSettingsSidebar({document,container:appearance,content:styleForm});
 loadAppearance();
 showLinks();
 const templateDetails=add(root,'details','');add(templateDetails,'summary','Dashboard templates');
 const templateBar=add(templateDetails,'div','');templateBar.className=toolbar.className;
 const templateName=field(templateBar,'New template name',null,'');templateName.type='text';templateName.maxLength=60;
 const templateMenu=field(templateBar,'Saved dashboard template',[['','Choose template']],'');
 const templateStatus=add(templateDetails,'p','');templateStatus.setAttribute('role','status');
 let templateList=normalizeQuantileTemplates(templates);
 function syncTemplates(choice=''){
  templateMenu.replaceChildren();
  for(const [id,name] of [['','Choose template'],...templateList.map(({name})=>[name,name])])
   add(templateMenu,'option',name).value=id;
  templateMenu.value=choice;
  applyTemplate.disabled=removeTemplate.disabled=!choice;
 }
 function saveTemplates(entries,choice){
  templateList=normalizeQuantileTemplates(entries);
  onTemplatesChange?.(templateList);
  syncTemplates(choice);
 }
 button(templateBar,'Save dashboard template',()=>{
  try{
   const {panels,columns,precision,appearance,panelStyles,panelSizes,fanCrossing,linkedRows,linkedZoom}=settings;
   const view=Object.fromEntries(Object.entries({panels,columns,precision,appearance,panelStyles,panelSizes,fanCrossing,linkedRows,linkedZoom})
    .filter(([,value])=>value!==undefined));
   const name=templateName.value.trim();
   saveTemplates([...templateList,{name,view}],name);
   templateName.value='';templateStatus.textContent='Saved dashboard template '+name+'.';
  }catch(error){templateStatus.textContent=error.message;}
 });
 const applyTemplate=button(templateBar,'Apply dashboard template',()=>{
  const selected=templateList.find(entry=>entry.name===templateMenu.value);
  if(!selected)return;
  previewing=false;
  commit({appearance:undefined,panelStyles:undefined,panelSizes:undefined,fanCrossing:undefined,
   linkedRows:undefined,linkedZoom:undefined,zoomRange:undefined,...selected.view});
  loadAppearance();dashboardColumns.value=settings.columns;reportPrecision.value=settings.precision;
  templateStatus.textContent='Applied dashboard template '+selected.name+'.';
 });
 const removeTemplate=button(templateBar,'Remove dashboard template',()=>{
  const name=templateMenu.value;
  if(!name)return;
  saveTemplates(templateList.filter(entry=>entry.name!==name),'');
  templateStatus.textContent='Removed dashboard template '+name+'.';templateMenu.focus();
 });
 templateMenu.addEventListener('change',()=>{
  applyTemplate.disabled=removeTemplate.disabled=!templateMenu.value;
 });
 syncTemplates();
 const info=add(root,'p','');info.setAttribute('role','status');
 const grid=add(root,'div','');grid.className='pp-quantile-dashboard-grid';
 const reports=add(root,'div','');
 let generation=0,renderer,plots=[],sizeDisposers=[],expanded,disposed=false;
 function purge(){
  generation++;
  for(const dispose of sizeDisposers)dispose();
  sizeDisposers=[];
  for(const plot of plots)renderer?.purge(plot);
  plots=[];
 }
 const alive=ticket=>!disposed&&ticket===generation&&root.isConnected&&root.open;
 function persist(patch){
  settings=normalizeQuantileDashboard({...settings,...patch});
  onChange(settings);
 }
 function commit(patch,from){
  persist(patch);
  showLinks();
  draw();
  if(from==='preset')preset.focus();
 }
 function configFigure(figure,id){
  const style=panelStyle(id);
  const {layout,traces}=quantileAppearanceStyle(graph,previewing&&!styleTarget?appearancePreview:settings.appearance,figure.traces,style);
  for(const series of traces){
   series.name=escape(series.name);
   for(const key of ['x','y','text'])if(series[key])series[key]=series[key].map(value=>typeof value==='string'?escape(value):value);
   if(series.meta?.worksheetRows){
    series.selectedpoints=settings.linkedRows===false?null:linkedWorksheetPoints(series,settings.selectedRowId);
    series.selected={marker:{size:11,opacity:1}};series.unselected={marker:{opacity:.35}};
   }
  }
  const styled=axis=>({...axis,title:{text:escape(axis.title.text)},...(axis.tickformat?{}:{tickformat:'.'+settings.precision+'~f'})});
  const axisX=quantilePanelAxis(figure.xaxis,traces,'x',style),axisY=quantilePanelAxis(figure.yaxis,traces,'y',style);
  const zoom=QUANTILE_LINKED_AXES.has(id)&&axisX.linked;
  const sharedZoom=zoom&&settings.linkedZoom&&settings.zoomRange?{range:settings.zoomRange,autorange:false}:{};
  return {traces,layout:{...layout,autosize:false,margin:{l:52,r:16,t:12,b:68},
   xaxis:{...layout.xaxis,...styled(axisX.layout),...sharedZoom},yaxis:{...layout.yaxis,...styled(axisY.layout)},
   legend:{...layout.legend,orientation:'h',y:-.25},shapes:figure.shapes},zoom,
   notes:[axisX.note,axisY.note].filter(Boolean)};
 }
 async function exportPanel(id,plot,figure,format,ticket,copy=false){
  if(!authorize||!alive(ticket)||!plot.data)return;
  const verify=authorize();
  const image=(async()=>{
   const current=await verify;
   if(!alive(ticket)||!current())throw new Error('The active dashboard changed.');
   const {width,height}=plot.layout;
   const picture=lightPicture(plot,()=>configFigure(figure,id));
   Object.assign(picture.layout,{width,height});
   const url=await renderer.toImage(picture,{format,width,height});
   if(!alive(ticket)||!current())throw new Error('The active dashboard changed.');
   return url;
  })();
  try{
   if(copy){
    const png=image.then(url=>browser.fetch(url)).then(response=>response.blob());
    void png.catch(()=>{});
    await browser.navigator.clipboard.write([new browser.ClipboardItem({'image/png':png})]);
    info.textContent='Panel copied.';
   }else{
    const url=await image;
    downloadScatterFile(document,'quantile360-'+id+'.'+format,url);
    info.textContent='Panel exported.';
   }
  }catch(error){if(alive(ticket))info.textContent='Panel export unavailable. '+error.message;}
 }
 function focusPanel(id){
  [...grid.children].find(child=>child.dataset.quantilePanel===id)?.querySelector('h4')?.focus();
 }
 function draw(){
  purge();
  if(disposed)return;
  grid.replaceChildren();reports.replaceChildren();
  for(const {id,check} of checks)check.checked=settings.panels.includes(id);
  preset.value=Object.keys(QUANTILE_PRESETS).find(name=>QUANTILE_PRESETS[name].join()===settings.panels.join())??'';
  fanCrossing.value=settings.fanCrossing??'original';
  fanCrossing.disabled=!settings.panels.includes('fan')||Boolean(expanded&&expanded!=='fan');
  if(!root.open)return;
  if(!settings.panels.includes(expanded))expanded=undefined;
  grid.style.setProperty('--pp-quantile-columns',expanded?1:settings.columns||'auto-fit');
  grid.dataset.columns=String(expanded?1:settings.columns);
  grid.toggleAttribute('data-expanded',Boolean(expanded));
  const ticket=generation;
  const dashboard=buildQuantileDashboard(data,settings);
  const byId=new Map(dashboard.panels.map(panel=>[panel.id,panel]));
  const shown=expanded?[expanded]:settings.panels;
  info.textContent=shown.length?shown.length+' dashboard panel'+(shown.length===1?'':'s')+'.':'Choose panels to display.';
  const pending=[];
  for(const id of shown){
   const panel=byId.get(id),card=add(grid,'section','');card.dataset.quantilePanel=id;
   const style=panelStyle(id),title=style?.title??panel.title;
   card.setAttribute('aria-label',title);
   const top=add(card,'div','');top.className='pp-quantile-panel-heading';
   const heading=add(top,'h4',title);heading.tabIndex=-1;
   const actions=add(top,'div','');
   const index=settings.panels.indexOf(id);
   const move=(delta)=>{
    const order=[...settings.panels],other=index+delta;
    [order[index],order[other]]=[order[other],order[index]];
    commit({panels:order});focusPanel(id);
   };
   button(actions,'Move panel earlier',()=>move(-1)).disabled=index<=0||Boolean(expanded);
   button(actions,'Move panel later',()=>move(1)).disabled=index===settings.panels.length-1||Boolean(expanded);
   button(actions,expanded?'Restore panel layout':'Maximize panel',()=>{
    expanded=expanded?undefined:id;draw();focusPanel(id);
   });
   button(actions,'Close panel',()=>{commit({panels:settings.panels.filter(panel=>panel!==id)});summary.focus();});
   if(onEditGraph)button(actions,'Edit graph',()=>onEditGraph(id));
   const figure=quantilePanelFigure(panel,columns[data.request.source.columnId]);
   chartNames.set(id,{title:panel.title,xLabel:figure.xaxis?.title.text,yLabel:figure.yaxis?.title.text});
   if(figure.reason){add(card,'p',figure.reason);continue;}
   const canvas=document.createElement('div');
   const plot=add(canvas,'div','');plot.className='pp-quantile-panel-plot';plot.dataset.ppChartFrame='';
   plot.setAttribute('role','img');plot.setAttribute('aria-label',title);
   const sizing=createChartSizingView(document,canvas,(panelId,size)=>{
    const panelSizes={...settings.panelSizes};
    if(size)panelSizes[panelId]=size;
    else delete panelSizes[panelId];
    persist({panelSizes});
   });
   card.append(sizing.controls,sizing.viewport);
   sizing.load(id,settings.panelSizes?.[id]);
   sizeDisposers.push(sizing.destroy);
   if(id==='fan'&&panel.corrected)
    add(card,'p','Corrected fan. Predicted values are reordered at each predictor value so the fitted quantiles do not cross.');
   else if(id==='fan'&&panel.points.some(point=>point.reason==='Quantiles cross within the range.'))
    add(card,'p','Shading stops where fitted quantiles cross. Choose Corrected (noncrossing) to see the reordered range.');
   const note=panel.note??panel.sample??(id==='fan'?'Full-model quantiles across held predictor settings.':'');
   if(note)add(card,'p',note);
   if(panel.observationCount!=null&&panel.observationCount>(panel.observed??panel.points).length&&id!=='residual-distribution')
    add(card,'p','Showing '+(panel.observed??panel.points).length+' of '+panel.observationCount+' observations.');
   if(panel.crossing?.length)add(card,'p','Fitted quantiles cross in this scenario.');
   renderQuantilePanelData(document,card,figure,title,settings.precision,{
    onRowSelect:selectLinkedRow,linked:settings.linkedRows!==false,getLinkedRow:()=>settings.selectedRowId,
    axisLabels:[style?.xLabel??figure.xaxis.title.text,style?.yLabel??figure.yaxis.title.text],
   });
   const exports=[];
   if(authorize){
    for(const format of ['png','svg'])exports.push(button(actions,'Save '+format.toUpperCase(),()=>void exportPanel(id,plot,figure,format,ticket)));
    if(browser.ClipboardItem&&browser.navigator.clipboard?.write)
     exports.push(button(actions,'Copy panel',()=>void exportPanel(id,plot,figure,'png',ticket,true)));
   }
   for(const node of exports)node.disabled=true;
   pending.push({plot,figure,exports,id,card,canvas});plots.push(plot);
  }
  renderQuantileDashboardReports(document,reports,data,settings,patch=>{
   settings=normalizeQuantileDashboard({...settings,...patch});
   onChange(settings);
  },()=>settings.linkedRows===false?undefined:settings.selectedRowId);
  if(pending.length)void (async()=>{
   try{
    renderer=await loadPlotly(document);
    for(const {plot,figure,exports,id,card,canvas} of pending){
     if(!alive(ticket))return;
     const styled=configFigure(figure,id);
     plot.dataset.quantileZoom=String(styled.zoom);
     for(const note of styled.notes)add(card,'p',note);
     const measure=()=>{
      const width=canvas.clientWidth;
      return {width,height:chartHeight(plot)??Math.max(MIN_CHART_SIZE,Math.round(width*9/16))};
     };
     let dimensions=measure();
     await renderer.react(plot,styled.traces,{...styled.layout,...dimensions},{
      responsive:false,displaylogo:false,modeBarButtonsToRemove:['toImage','sendDataToCloud'],
     });
     if(!alive(ticket)){renderer.purge(plot);return;}
     const resize=()=>{
      if(!alive(ticket))return;
      const next=measure();
      if(!next.width||(next.width===dimensions.width&&next.height===dimensions.height))return;
      dimensions=next;
      void renderer.relayout(plot,next).catch(()=>{});
     };
     sizeDisposers.push(observeChartSize(canvas,resize));
     resize();
     plot.on?.('plotly_click',event=>{
      const point=event?.points?.find(item=>(item.data?.meta??item.fullData?.meta)?.worksheetRows&&item.customdata?.[0]);
      if(point)selectLinkedRow(point.customdata[0]);
     });
     if(styled.zoom)plot.on?.('plotly_relayout',event=>applyLinkedZoom(linkedQuantileRange(event),plot));
     for(const node of exports)node.disabled=false;
    }
   }catch(error){if(alive(ticket))info.textContent='A dashboard panel could not render. '+error.message;}
  })();
 }
 root.addEventListener('toggle',()=>{
  if(disposed||root.open===settings.open)return;
  commit({open:root.open});
 });
 if(root.open)draw();
 return {
  recolor(){if(root.open)draw();},
  // The host is the Graph Options panel, or null when that panel closes: unsaved changes go with it.
  dock(panel){
   if(panel){if(appearance.parentElement!==panel){panel.replaceChildren(appearance);appearanceNavigation.refresh();void loadSavedThemes();}}
   else if(appearance.isConnected){discardAppearance();appearance.remove();}
  },
  edit(id){
   if(!root.open){root.open=true;commit({open:true});}
   const shown=expanded?[expanded]:settings.panels;
   const next=id??(shown.includes(styleTarget)?styleTarget:shown.length===1?shown[0]:'');
   if(next!==styleTarget)changeTarget(next);else if(!previewing)loadAppearance();
   const card=[...grid.children].find(child=>child.dataset.quantilePanel===(next||shown[0]));
   // Beside the charts, the panel stays put and the chart scrolls to it. Below them, the page goes to the panel.
   const place=(card??root).getBoundingClientRect(),pane=root.closest('.pp-shell-results');
   const beside=appearance.getBoundingClientRect().left>=place.right;
   if(beside&&pane)pane.scrollTop+=place.top-pane.getBoundingClientRect().top-8;
   target.focus({preventScroll:beside});
  },
  open(){if(!root.open){root.open=true;commit({open:true});}summary.focus();},
  destroy(){disposed=true;appearance.remove();purge();}};
}
