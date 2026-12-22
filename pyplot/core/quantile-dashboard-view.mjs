import {buildQuantileDashboard} from './quantile-dashboard.mjs';
import {QUANTILE_PANELS,QUANTILE_PRESETS,normalizeQuantileDashboard} from './quantile-dashboard-options.mjs';
import {quantilePanelFigure} from './quantile-dashboard-traces.mjs';
import {quantileTermLabel} from './quantile-model-report.mjs';
import {downloadScatterFile} from './scatterplot-export.mjs';
import {createPlotlyThemeTemplate} from './plotly-theme-adapter.mjs';
import {loadPlotly} from './plotly-renderer.mjs';
import {renderQuantileDashboardReports} from './quantile-dashboard-reports.mjs';

const escape=value=>String(value).replace(/[<>&]/g,char=>({'<':'&lt;','>':'&gt;','&':'&amp;'}[char]));

export function renderQuantileDashboard(document,host,data,{view,graph,onChange,authorize}){
 const browser=document.defaultView;
 const {fit,terms,columns,scenarios,diagnostics}=data.result;
 const quantiles=fit.models.map(model=>model.q),predictors=Object.keys(diagnostics?.values??{});
 const selected=normalizeQuantileDashboard(view);
 const fallbackQuantile=quantiles.includes(.5) ? .5 : quantiles[0];
 let settings={...selected,quantile:quantiles.includes(selected.quantile)?selected.quantile:fallbackQuantile,
  termIndex:selected.termIndex<terms.length?selected.termIndex:Math.max(0,terms.findIndex(term=>term.kind!=='intercept'))};
 if(!scenarios?.rows.some(row=>row.id===settings.scenarioId))delete settings.scenarioId;
 for(const key of ['predictor','stratum'])if(!predictors.includes(settings[key]))delete settings[key];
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
  input.value=value;input.addEventListener('change',()=>commit(input));
  return input;
 }
 const preset=field(toolbar,'Dashboard preset',[['','Custom'],...Object.keys(QUANTILE_PRESETS).map(id=>[id,id])],'',input=>{
  if(input.value)commit({panels:QUANTILE_PRESETS[input.value]},'preset');
 });
 field(toolbar,'Dashboard columns',[[0,'Auto'],[1,'1'],[2,'2'],[3,'3'],[4,'4']],settings.columns,input=>commit({columns:Number(input.value)}));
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
 }
 bounded('Diagnostic bins','bins',2,20);
 bounded('Minimum group count','minimum',1,2000);
 bounded('Report decimal places','precision',0,8);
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
 const info=add(root,'p','');info.setAttribute('role','status');
 const grid=add(root,'div','');grid.className='pp-quantile-dashboard-grid';
 const reports=add(root,'div','');
 let generation=0,renderer,plots=[],expanded,disposed=false;
 let lastWidth,resizeFrame;
 const resize=browser.ResizeObserver?new browser.ResizeObserver(([entry])=>{
  const width=entry.contentRect.width;
  if(width===lastWidth||width<=0||!root.open)return;
  lastWidth=width;
  browser.cancelAnimationFrame(resizeFrame);
  resizeFrame=browser.requestAnimationFrame(()=>{
   if(!disposed&&root.open)for(const plot of plots)
    if(plot.data)void renderer?.Plots?.resize?.(plot)?.catch(()=>{});
  });
 }):null;
 resize?.observe(grid);
 function purge(){
  generation++;
  for(const plot of plots)renderer?.purge(plot);
  plots=[];
 }
 const alive=ticket=>!disposed&&ticket===generation&&root.isConnected&&root.open;
 function commit(patch,from){
  settings=normalizeQuantileDashboard({...settings,...patch});
  onChange(settings);
  draw();
  if(from==='preset')preset.focus();
 }
 function configFigure(figure){
  const {layout}=createPlotlyThemeTemplate(graph.presetId,graph.overrides);
  for(const series of figure.traces){
   series.name=escape(series.name);
   for(const key of ['x','y','text'])if(series[key])series[key]=series[key].map(value=>typeof value==='string'?escape(value):value);
  }
  const styled=axis=>({...axis,title:{text:escape(axis.title.text)},...(axis.tickformat?{}:{tickformat:'.'+settings.precision+'~f'})});
  return {...layout,autosize:true,height:expanded?475:302,margin:{l:52,r:16,t:12,b:68},
   xaxis:{...layout.xaxis,...styled(figure.xaxis)},yaxis:{...layout.yaxis,...styled(figure.yaxis)},
   legend:{...layout.legend,orientation:'h',y:-.25},shapes:figure.shapes};
 }
 async function exportPanel(id,plot,format,ticket,copy=false){
  if(!authorize||!alive(ticket)||!plot.data)return;
  const verify=authorize();
  const image=(async()=>{
   const current=await verify;
   if(!alive(ticket)||!current())throw new Error('The active dashboard changed.');
   const url=await renderer.toImage(plot,{format});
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
  if(!root.open)return;
  if(!settings.panels.includes(expanded))expanded=undefined;
  grid.style.setProperty('--pp-quantile-columns',expanded?1:settings.columns||'auto-fit');
  grid.dataset.columns=String(expanded?1:settings.columns);
  const ticket=generation;
  const dashboard=buildQuantileDashboard(data,settings);
  const byId=new Map(dashboard.panels.map(panel=>[panel.id,panel]));
  const shown=expanded?[expanded]:settings.panels;
  info.textContent=shown.length?shown.length+' dashboard panel'+(shown.length===1?'':'s')+'.':'Choose panels to display.';
  const pending=[];
  for(const id of shown){
   const panel=byId.get(id),card=add(grid,'section','');card.dataset.quantilePanel=id;
   card.setAttribute('aria-label',panel.title);
   const top=add(card,'div','');top.className='pp-quantile-panel-heading';
   const heading=add(top,'h4',panel.title);heading.tabIndex=-1;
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
   const figure=quantilePanelFigure(panel);
   if(figure.reason){add(card,'p',figure.reason);continue;}
   const plot=add(card,'div','');plot.className='pp-quantile-panel-plot';
   plot.setAttribute('role','img');plot.setAttribute('aria-label',panel.title);
   const note=panel.note??panel.sample??(id==='fan'?'Full-model quantiles across held predictor settings.':'');
   if(note)add(card,'p',note);
   if(panel.observationCount!=null&&panel.observationCount>(panel.observed??panel.points).length&&id!=='residual-distribution')
    add(card,'p','Showing '+(panel.observed??panel.points).length+' of '+panel.observationCount+' observations.');
   if(panel.crossing?.length)add(card,'p','Fitted quantiles cross in this scenario.');
   const exports=[];
   if(authorize){
    for(const format of ['png','svg'])exports.push(button(actions,'Save '+format.toUpperCase(),()=>void exportPanel(id,plot,format,ticket)));
    if(browser.ClipboardItem&&browser.navigator.clipboard?.write)
     exports.push(button(actions,'Copy panel',()=>void exportPanel(id,plot,'png',ticket,true)));
   }
   for(const node of exports)node.disabled=true;
   pending.push({plot,figure,exports});plots.push(plot);
  }
  renderQuantileDashboardReports(document,reports,data,settings,patch=>{
   settings=normalizeQuantileDashboard({...settings,...patch});
   onChange(settings);
  });
  if(pending.length)void (async()=>{
   try{
    renderer=await loadPlotly(document);
    for(const {plot,figure,exports} of pending){
     if(!alive(ticket))return;
     await renderer.react(plot,figure.traces,configFigure(figure),{
      responsive:true,displaylogo:false,modeBarButtonsToRemove:['toImage','sendDataToCloud'],
     });
     if(!alive(ticket)){renderer.purge(plot);return;}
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
 return {open(){if(!root.open){root.open=true;commit({open:true});}summary.focus();},
  destroy(){disposed=true;resize?.disconnect();browser.cancelAnimationFrame(resizeFrame);purge();}};
}
