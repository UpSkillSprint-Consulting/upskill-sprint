import {createPlotlyThemeTemplate} from './plotly-theme-adapter.mjs';
import {DISTRIBUTION_PLOTS,distributionRankPosition} from './distribution-plot.mjs';
import {DISTRIBUTION_FIT_COMPARISON} from './distribution-plot-kinds.mjs';
import {candidateCdf as modelCdf,candidateQuantile as modelQuantile,candidateScore as probabilityScore,candidateX as probabilityX,
  candidateComparisonSets,fitCandidateName} from './distribution-fit-candidates.mjs';
import {createPercentileBandQueue,referencePercentiles} from './probability-diagnostic-bands.mjs';
import {FIT_TESTS} from './distribution-diagnostics.mjs';
import {probabilityFitModel,probabilityUsesLogX} from './distribution-fit.mjs';
import {chartHeight as requestedChartHeight,observeChartSize} from './chart-sizing.mjs';
import {adaptiveFormat,axisUnit,chartLabel,legendEntries,numericTicks,panelColumns,svgLegendSpace,tickText} from './adaptive-chart-format.mjs';
import {addSvgSeriesKey} from './chart-image-export.mjs';

const NS='http://www.w3.org/2000/svg';
const percent=value=>Number((value*100).toPrecision(4))+'%';
const number=value=>Number.isFinite(value)?String(Number(value.toPrecision(6))):'—';
const shortNumber=new Intl.NumberFormat('en-US',{maximumFractionDigits:2,useGrouping:false});
const compact=value=>Number.isFinite(value)?shortNumber.format(value).replace(/^-0$/,'0'):'—';
const modelName=id=>fitCandidateName(id)??'No fit';
const probabilityTicks=[.001,.01,.05,.1,.25,.5,.75,.9,.95,.99,.999];
const signature=model=>model?[model.id,model.parameters.threshold,model.family==='gamma'?model.parameters.shape:null].join(':'):null;
const between=(x,min,max)=>Math.min(max,Math.max(min,x));
const fraction=(x,low,high)=>{
  const scale=Math.max(Math.abs(low),Math.abs(high),Number.MIN_VALUE);
  return between((x/scale-low/scale)/(high/scale-low/scale),-1e4,1e4);
};
const span=(low,high)=>low===high?
  [Math.max(-Number.MAX_VALUE,low-(Math.abs(low)*.05||1)),Math.min(Number.MAX_VALUE,high+(Math.abs(high)*.05||1))]:[low,high];
const interpolate=(a,b,t)=>a*(1-t)+b*t;
const dashes={dash:'6 4',dot:'2 3',dashdot:'6 3 2 3',longdash:'10 4'};
const dashPattern=(style,fallback)=>style==='solid'?undefined:dashes[style]??fallback;
let sequence=0;
const comparisonViews=new WeakMap();

function comparisonState(data){
  let state=comparisonViews.get(data);
  if(!state){state={preview:new Map(),display:null,open:false,candidateView:'top'};comparisonViews.set(data,state);}
  return state;
}

function displayModel(group,state){
  const id=state.preview.get(group.key);
  return group.ranking.find(candidate=>candidate.id===id&&!candidate.reason)??group.model;
}

function observedProbability(group,measurement){
  const values=group.exportValues??group.ecdf;
  let lo=0,hi=values.length;
  while(lo<hi){
    const mid=Math.floor((lo+hi)/2);
    const value=group.exportValues?values[mid]:values[mid][0];
    if(value<=measurement)lo=mid+1;else hi=mid;
  }
  return group.exportValues?lo/group.n:lo?values[lo-1][1]:0;
}

function diagnosticsText(diagnostics,test){
  if(diagnostics.reason)return FIT_TESTS[test]+' test unavailable. '+diagnostics.reason;
  const {interval}=diagnostics;
  let result=FIT_TESTS[test]+' simulation p = '+number(diagnostics.pValue)+
    ' ('+diagnostics.usable+' of '+diagnostics.replicates+' simulations).';
  result+=' Test statistic '+number(diagnostics.statistic)+'.';
  if(interval)result+=' '+percent(interval.level)+' bootstrap interval for fitted P'+number(interval.percentile)+
    ' is '+number(interval.low)+' to '+number(interval.high)+'.';
  if(diagnostics.intervalReason)result+=' '+diagnostics.intervalReason;
  return result;
}

function specRates(group,limits,model){
  const fittedLower=limits.lower===undefined?0:model?modelCdf(model,limits.lower):null;
  const fittedUpper=limits.upper===undefined?0:model?1-modelCdf(model,limits.upper):null;
  return [
    ...(limits.lower===undefined?[]:[['Below '+number(limits.lower),group.spec.below,fittedLower]]),
    ...(limits.upper===undefined?[]:[['Above '+number(limits.upper),group.spec.above,fittedUpper]]),
    ['Outside specification',group.spec.below+group.spec.above,
      Number.isFinite(fittedLower)&&Number.isFinite(fittedUpper)?between(fittedLower+fittedUpper,0,1):null],
  ];
}

function fitComparisonPanel(document,data,state,redraw){
  if(data.request.options.distribution!=='auto')return null;
  const node=(tag,value)=>{const item=document.createElement(tag);if(value!==undefined)item.textContent=value;return item;};
  const details=node('details'),status=node('p'),rows=node('div'),buttons=[];
  details.className='pp-distribution-fits';
  const ranked=data.request.method===DISTRIBUTION_FIT_COMPARISON,cellNumber=ranked?compact:number;
  details.open=state.open||ranked;
  details.append(node('summary',ranked?'Distribution rankings':'Fit comparison'),node('p',ranked?
    'Lower AICc ranks higher. Continuous densities and discrete probabilities are ranked separately. Anderson–Darling measures continuous fit. P-values are estimated by simulation with refitting. Discrete candidates use the Kolmogorov–Smirnov statistic.':
    'Preview a candidate in the chart. ΔAICc measures distance from the lowest AICc in each group.'));
  status.setAttribute('role','status');
  rows.className='pp-distribution-fit-rows';
  rows.tabIndex=0;rows.setAttribute('role','region');rows.setAttribute('aria-label','Candidate distribution fits');
  details.append(status,rows);
  for(const group of data.result.groups){
    const table=node('table'),head=node('thead'),body=node('tbody'),heading=node('tr');
    const best=group.ranking.find(candidate=>Number.isFinite(candidate.aicc))?.aicc;
    const sets=ranked?candidateComparisonSets(group.ranking):null;
    for(const title of [...(ranked?['Rank','Type']:[]),'Distribution','AICc','ΔAICc',...(ranked?['Anderson–Darling','p-value']:[]),'Fit status','Preview']){
      const th=node('th',title);th.scope='col';heading.append(th);
    }
    head.append(heading);
    for(const candidate of group.ranking){
      const row=node('tr'),name=node('th',modelName(candidate.id)),action=node('td');
      name.scope='row';
      if(!candidate.reason){
        const button=node('button','Preview '+modelName(candidate.id));
        button.type='button';
        button.setAttribute('aria-label','Preview '+modelName(candidate.id)+' for '+group.label);
        buttons.push({button,group,id:candidate.id});
        button.addEventListener('click',()=>{
          state.preview.set(group.key,candidate.id);
          if(ranked)state.candidateView='selected';
          updateButtons();
          status.textContent='Previewing '+modelName(candidate.id)+' for '+group.label+'.';
          redraw();
        });
        action.append(button);
      }
      const family=sets?.[candidate.discrete?1:0];
      const rank=family?family.indexOf(candidate)+1:0;
      const lowest=ranked?family[0]?.aicc:best;
      if(ranked)row.append(node('td',rank?String(rank):'—'),node('td',rank?(candidate.discrete?'Discrete':'Continuous'):'—'));
      const diagnostic=candidate.goodnessOfFit;
      const pValue=node('td',diagnostic?.pValue==null?'—':(diagnostic.pValue<.01?'<0.01':compact(diagnostic.pValue))+(diagnostic.test==='ks'?' (KS)':''));
      if(diagnostic)pValue.title=diagnosticsText(diagnostic,diagnostic.test??'ad');
      row.append(name,node('td',cellNumber(candidate.aicc)),node('td',cellNumber(candidate.aicc-lowest)),
        ...(ranked?[node('td',cellNumber(candidate.ad)),pValue]:[]),
        node('td',candidate.reason??(candidate.aicc===lowest?'Lowest AICc':'Fitted')+(diagnostic?.reason?' · '+diagnostic.reason:'')),action);
      body.append(row);
    }
    table.append(node('caption','Fits for '+group.label),head,body);
    rows.append(table);
  }
  function updateButtons(){
    for(const {button,group,id} of buttons)button.setAttribute('aria-pressed',String(displayModel(group,state)?.id===id));
  }
  updateButtons();
  details.addEventListener('toggle',()=>{state.open=details.open;});
  return details;
}

export function renderDistributionPlot(document,host,data,graph,onViewChange){
  const {method,options}=data.request,{groups,unit,measurementLabel}=data.result;
  const ranked=method===DISTRIBUTION_FIT_COMPARISON;
  const combo=method==='ecdf-probability',hasProbability=method!=='ecdf';
  const layout=createPlotlyThemeTemplate(graph.presetId,graph.overrides).layout;
  const settings=graph.formatting?.density;
  const distributionStyle=graph.formatting?.distribution;
  const probabilityView=distributionStyle?.probabilityView??'probability',bandMode=distributionStyle?.probabilityBand??'auto';
  const bands=createPercentileBandQueue(data,()=>redraw());
  const references=new Map();
  function panelBand(group){
    if(bandMode==='none'||!group.model)return {points:[]};
    const mode=bandMode==='auto'?(group.model.historical?'reference':'fitted'):bandMode;
    if(mode==='fitted'){
      const output=bands.get(group,group.model);
      const method=output?.method==='likelihood'?
        'fitted likelihood and percentile variance'+(output.thresholdConditional?' (threshold held fixed)':''):'bootstrap';
      return {type:'fitted',points:output?.points??[],reason:output?.reason,pending:!output,
        label:'95% fitted-percentile confidence band · '+method};
    }
    const key=JSON.stringify([group.key,group.model.id]);
    if(!references.has(key)){
      try{references.set(key,referencePercentiles(group.model,group.n));}
      catch(error){if(!(error instanceof RangeError))throw error;references.set(key,[]);}
    }
    const points=references.get(key);
    return {type:'reference',points,reason:points.length?null:'Reference band could not be calculated.',
      label:'95% pointwise reference band for observed points'};
  }
  const styles=new Map(settings?.groups?.map(style=>[style.key,style]));
  const colors=groups.map(({key},i)=>styles.get(key)?.color??layout.colorway[i%layout.colorway.length]);
  const state=comparisonState(data);
  if(ranked&&state.display===null&&groups.length>1)state.display='0';
  const saved=distributionStyle?.view;
  if(saved){
    if(ranked){
      state.candidateView=saved.candidateMode??'top';
      state.preview=new Map(saved.previewFits?.map(({groupKey,id})=>[groupKey,id]));
    }
    const index=groups.findIndex(group=>group.key===saved.groupKey);
    state.display=saved.layout==='single'?(index<0?null:String(index)):saved.layout==='panels'?'panels':'all';
  }
  let allComparable;
  const container=document.createElement('div'),note=document.createElement('p'),picker=document.createElement('select');
  const label=document.createElement('label');
  const probeLabel=document.createElement('label'),probeInput=document.createElement('input'),probeStatus=document.createElement('output');
  const evidence=document.createElement('div');
  let probe=null,probePanels=[],visibleGroups=[];
  container.className='pp-distribution-plot';note.className='pp-note';
  label.className='pp-field';label.textContent='Displayed group ';
  picker.setAttribute('aria-label','Displayed group');
  probeLabel.className='pp-field';
  probeLabel.textContent='Probe measurement ';
  Object.assign(probeInput,{type:'number',step:'any',placeholder:'Hover over a chart or enter a value'});
  probeInput.setAttribute('aria-label','Probe measurement');
  probeLabel.append(probeInput);
  const addOption=(value,label)=>{
    const option=document.createElement('option');option.value=value;option.textContent=label;picker.append(option);
  };
  function syncGroupPicker(){
    allComparable=new Set(groups.map(group=>signature(probabilityFitModel(displayModel(group,state),group.n))).filter(Boolean)).size<=1;
    picker.replaceChildren();
    if(ranked||!hasProbability||probabilityView!=='probability'||allComparable)addOption('all','All groups (overlay)');
    if(groups.length>1)addOption('panels','All groups (separate panels)');
    groups.forEach((group,i)=>addOption(String(i),group.label));
    if([...picker.options].some(option=>option.value===state.display))picker.value=state.display;
    else if(hasProbability&&probabilityView==='probability'&&!allComparable){
      picker.value=state.display==='all'?'panels':String(Math.max(0,groups.findIndex(group=>displayModel(group,state))));
    }
    state.display=picker.value;
  }
  syncGroupPicker();
  label.append(picker);label.hidden=groups.length<2;
  const candidatePicker=document.createElement('select'),candidateLabel=document.createElement('label');
  candidateLabel.className='pp-field';candidateLabel.textContent='Probability panels ';
  candidatePicker.setAttribute('aria-label','Probability panels');
  for(const [value,text] of [['top','Top four continuous fits'],['discrete','Top four discrete fits'],['selected','Previewed fit'],['all','All ranked fits']]){
    const item=document.createElement('option');item.value=value;item.textContent=text;candidatePicker.append(item);
  }
  candidatePicker.value=state.candidateView;
  candidateLabel.append(candidatePicker);
  candidatePicker.addEventListener('change',()=>{state.candidateView=candidatePicker.value;persistView();redraw();});
  const comparison=fitComparisonPanel(document,data,state,()=>{candidatePicker.value=state.candidateView;syncGroupPicker();if(ranked)persistView();redraw();});
  const chartSlot=ranked?document.createElement('div'):null;
  if(chartSlot){
    container.classList.add('pp-fit-comparison');
    const settingsBar=document.createElement('div');
    settingsBar.className='pp-fit-comparison-controls';
    settingsBar.append(label,candidateLabel,probeLabel,probeStatus,note);
    chartSlot.className='pp-fit-comparison-panels';
    container.append(settingsBar,chartSlot,comparison,evidence);
  }else{
    container.append(label,probeLabel,probeStatus,note);
    if(comparison)container.append(comparison);
    container.append(evidence);
  }
  const frame=ranked?document.createElement('div'):container;
  if(ranked){frame.className='pp-fit-comparison-frame';frame.append(container);}
  host.append(frame);
  const uid='pp-distribution-'+(++sequence);
  const make=(tag,attrs={},content)=>{
    const node=document.createElementNS(NS,tag);
    for(const [key,value] of Object.entries(attrs))node.setAttribute(key,String(value));
    if(content!==undefined)node.textContent=content;
    return node;
  };
  const heading=(x,y,content,attrs)=>make('text',{x,y,...attrs},content);
  let chart;
  function updateProbe(value,activePanel){
    probe=Number.isFinite(value)?value:null;
    for(const panel of probePanels)panel.update(probe);
    const probeGroups=activePanel?.groups??visibleGroups;
    probeStatus.textContent=probe===null?'':number(probe)+' · '+probeGroups.map(group=>{
      const observed=observedProbability(group,probe);
      const model=hasProbability&&!activePanel?.ecdf?group.probabilityModel:group.model;
      const fitted=model?modelCdf(model,probe):null;
      const ecdf=combo&&!activePanel&&group.model&&model&&model!==group.model?modelCdf(group.model,probe):null;
      const label=ranked?group.panelTitle??(model?group.label+' · '+modelName(model.id):group.label):group.label;
      return label+': observed '+percent(observed)+(Number.isFinite(ecdf)?
        ', ECDF fitted '+percent(ecdf)+', probability fitted '+percent(fitted):
        Number.isFinite(fitted)?', fitted '+percent(fitted):'');
    }).join(' · ');
  }
  probeInput.addEventListener('input',()=>updateProbe(probeInput.valueAsNumber));

  function showEvidence(displayed){
    evidence.replaceChildren();
    const node=(tag,text)=>{
      const item=document.createElement(tag);item.textContent=text;return item;
    };
    if(options.specLimits){
      const table=node('table',''),head=node('thead',''),headers=node('tr',''),body=node('tbody','');
      for(const name of ['Group','Limit','Observed','Fitted']){
        const header=node('th',name);header.scope='col';headers.append(header);
      }
      head.append(headers);
      for(const group of displayed){
        for(const [label,count,fitted] of specRates(group,options.specLimits,group.model)){
          const row=node('tr','');
          row.append(node('td',group.label),node('td',label),node('td',count+' of '+group.n+' ('+percent(count/group.n)+')'),
            node('td',Number.isFinite(fitted)?percent(fitted):'—'));
          body.append(row);
        }
      }
      table.append(node('caption','Specification limits'),head,body);evidence.append(table);
    }
    if(options.diagnostics){
      evidence.append(node('h4','Fitted diagnostics'));
      for(const group of displayed)if(group.diagnostics)
        evidence.append(node('p',group.label+' · '+diagnosticsText(group.diagnostics,options.diagnostics.test??'ad')));
    }
  }

  function draw(width){
    bands.beginDraw();
    chart?.remove();
    probePanels=[];
    const separate=ranked||picker.value==='panels';
    const selected=groups.map((group,i)=>{
      const model=displayModel(group,state);
      return {...group,index:i,model,support:model===group.model?group.support:0};
    }).filter(({index})=>picker.value==='panels'||picker.value==='all'||String(index)===picker.value);
    const displayCandidates=ranked?selected.flatMap(group=>{
      const [continuous,discrete]=candidateComparisonSets(group.ranking);
      const list=state.candidateView==='all'?[...continuous,...discrete]:
        state.candidateView==='selected'?[group.model].filter(Boolean):
        state.candidateView==='discrete'?discrete.slice(0,4):(continuous.length?continuous:discrete).slice(0,4);
      return list.map(model=>({...group,model,panelTitle:modelName(model.id)+(groups.length>1?' · '+group.label:'')}));
    }):selected;
    const displayed=hasProbability?displayCandidates.map(group=>({...group,
      probabilityModel:probabilityFitModel(group.model,group.n)})):displayCandidates;
    visibleGroups=ranked?selected.map(group=>displayed.find(panel=>panel.key===group.key)).filter(Boolean):displayed;
    showEvidence(displayed);
    const notices=[];
    if(hasProbability&&displayed.some(group=>group.probabilityModel?.probabilityFit))
      notices.push('Probability panels use adjusted scale or threshold estimates where applicable.');
    if(!ranked&&hasProbability&&probabilityView==='probability'&&!allComparable)notices.push('These fits use different probability axes. Choose one group or separate panels.');
    if(displayed.some(group=>group.rankPoints?.length<group.n||group.points.reduce((sum,point)=>sum+point[2],0)<group.n))
      notices.push('Large groups display selected ranks. Fits, lookups, and ranks use all eligible observations.');
    if(displayed.some(group=>group.support))notices.push('Some values are outside the historical distribution support and cannot appear on its probability axes.');
    if(hasProbability&&probabilityView==='probability'&&displayed.some(group=>group.probabilityModel&&
      group.points.some(([x])=>Number.isNaN(probabilityX(group.probabilityModel,x)))))
      notices.push('The probability panels omit observations outside their transformed axes.');
    if(hasProbability&&probabilityView==='probability'&&displayed.some(group=>group.probabilityModel&&
      group.points.some(([x])=>probabilityX(group.probabilityModel,x)===-Infinity)))
      notices.push('An observation at the logarithmic threshold is shown at the left edge.');
    if(hasProbability&&displayed.some(group=>!group.model))notices.push('Probability axes require a valid distribution fit.');
    if(ranked&&!displayed.length)notices.push('No fitted models are available for this panel selection. See the ranking table for details.');
    if(options.confidence&&method!=='probability'&&!ranked)
      notices.push(percent(options.confidence)+' simultaneous empirical CDF bands.');
    if(hasProbability&&bandMode!=='none'){
      const details=displayed.filter(group=>group.probabilityModel)
        .map(group=>panelBand({...group,model:group.probabilityModel}));
      for(const label of new Set(details.filter(item=>item.points.length>1).map(item=>item.label)))notices.push(label+'.');
      if(details.some(item=>item.pending))notices.push('Calculating fitted percentile confidence bands…');
      for(const reason of new Set(details.map(item=>item.reason).filter(Boolean)))notices.push(reason);
    }
    if(hasProbability&&probabilityView==='pp'&&displayed.some(group=>group.model?.discrete))
      notices.push('Discrete P–P panels use the right-continuous fitted probability.');
    note.textContent=notices.join(' ');note.hidden=!notices.length;
    const requested=requestedChartHeight(container);
    const adaptive=adaptiveFormat(graph);
    const formatting=ranked?{...adaptive,decimals:Math.min(2,adaptive.decimals??2)}:adaptive;
    const labelsVisible=formatting.labels!=='hide';
    const chartWidth=Math.max(310,Math.min(chartSlot?.clientWidth||width||800,requested?2400:1280));
    const legend=svgLegendSpace(graph,chartWidth,ranked?selected.length:displayed.length);
    const plotWidth=Math.max(310,chartWidth-legend.right),canvasWidth=plotWidth+legend.right;
    const gap=formatting.panelGap??12;
    const columns=separate?panelColumns(plotWidth,displayed.length,formatting,2,combo?430:310):1;
    const columnWidth=(plotWidth-gap*(columns-1))/columns;
    const stacked=combo&&columnWidth<760;
    const panelWidth=combo&&!stacked?columnWidth/2:columnWidth;
    const chartTop=graph.title?43:18;
    const groupRows=separate?Math.max(1,Math.ceil(displayed.length/columns)):1;
    const panelRows=(stacked?2:1)*groupRows;
    const middleGaps=gap*(groupRows-1);
    const panelHeight=requested?Math.max(185,(requested-chartTop-legend.top-legend.bottom-middleGaps-12)/panelRows):330;
    const groupHeight=panelHeight*(stacked?2:1);
    const chartHeight=Math.round(chartTop+legend.top+legend.bottom+groupHeight*groupRows+middleGaps+12);
    chart=make('svg',{width:canvasWidth,height:chartHeight,viewBox:'0 0 '+canvasWidth+' '+chartHeight,
      role:'img','aria-label':DISTRIBUTION_PLOTS[method],'font-family':layout.font.family,'font-size':layout.font.size,fill:layout.font.color});
    chart.dataset.ppChartFrame='';
    chart.append(make('rect',{width:canvasWidth,height:chartHeight,fill:layout.paper_bgcolor}));
    addSvgSeriesKey(document,chart,(ranked?selected:displayed).map(group=>[group.label,colors[group.index]]));
    if(graph.title)chart.append(heading(plotWidth/2,26,graph.title,{'font-size':layout.title.font.size,'text-anchor':'middle','font-weight':'bold'}));
    const key=make('g',{'data-chart-legend':''});chart.append(key);
    const legendY=legend.bottom?chartHeight-legend.bottom+10:chartTop;
    if(legend.titleHeight){
      const x=legend.right?plotWidth:20;
      const label=heading(x,legendY+4,chartLabel(graph.legendTitle,Math.max(8,Math.floor(((legend.right||plotWidth)-20)/7))),
       {'font-weight':'bold'});
      label.append(make('title',{},graph.legendTitle));key.append(label);
    }
    if(legend.top||legend.bottom||legend.right)legendEntries(ranked?selected:displayed,group=>group.label,formatting.legendOrder).forEach((group,i)=>{
      const stride=legend.right||plotWidth/legend.columns;
      const x=legend.right?plotWidth:20+i%legend.columns*stride;
      const y=legendY+legend.titleHeight+Math.floor(i/legend.columns)*21;
      const label=heading(x+22,y+4,chartLabel(group.label,Math.max(8,Math.floor((stride-30)/7))),{});
      label.append(make('title',{},group.label));
      key.append(make('line',{x1:x,x2:x+17,y1:y,y2:y,stroke:colors[group.index],'stroke-width':3}),
        label);
    });
    const defs=make('defs');chart.append(defs);
    const top=chartTop+legend.top;
    (separate?displayed.map(group=>[group]):[displayed]).forEach((panelGroups,i)=>{
      const row=top+Math.floor(i/columns)*(groupHeight+gap),column=(i%columns)*(columnWidth+gap);
      if(!ranked&&method!=='probability')panel(false,column,row,panelGroups,i);
      if(hasProbability){
        const x=column+(combo&&!stacked?panelWidth:0),y=row+(stacked?panelHeight:0);
        if(probabilityView==='probability')panel(true,x,y,panelGroups,i);
        else diagnosticPanel(x,y,panelGroups,i);
      }
    });
    if(chartSlot)chartSlot.append(chart);
    else container.insertBefore(chart,evidence);
    updateProbe(probe);
    chart.addEventListener('pointermove',event=>{
      const bounds=chart.getBoundingClientRect();
      if(!bounds.width||!bounds.height)return;
      const px=(event.clientX-bounds.left)*canvasWidth/bounds.width,py=(event.clientY-bounds.top)*chartHeight/bounds.height;
      const active=probePanels.find(panel=>panel.contains(px,py));
      if(active)updateProbe(active.measurement(px),active);
    });
    chart.addEventListener('pointerleave',()=>updateProbe(probeInput.valueAsNumber));

    function shade(marks,group,upper,lower,band){
      if(upper.length<2||lower.length<2)return;
      const color=distributionStyle?.band?.color??colors[group.index];
      const shape=make('polygon',{'data-distribution-mark':'band','data-probability-band':band.type,
        points:[...upper,...lower.slice().reverse()].map(pair=>pair.join(',')).join(' '),fill:color,
        'fill-opacity':distributionStyle?.band?.opacity??.16,'aria-label':band.label});
      shape.append(make('title',{},band.label));
      marks.append(shape);
    }

    function diagnosticPanel(offsetX,offsetY,panelGroups,panelIndex){
      const qq=probabilityView==='qq',viewLabel=qq?'Q–Q Plot':'P–P Plot';
      const section=make('g',{transform:'translate('+offsetX+' '+offsetY+')','data-distribution-panel':'probability',
        'data-probability-view':probabilityView});
      const name=ranked?viewLabel+' · '+panelGroups[0].panelTitle:separate?viewLabel+' · '+panelGroups[0].label:viewLabel;
      section.append(heading(panelWidth/2,22,name,{'text-anchor':'middle','font-weight':'bold'}));
      chart.append(section);
      const left=68,right=panelWidth-24,top=42,bottom=panelHeight-58;
      const series=panelGroups.filter(group=>group.model).map(group=>{
        const diagnosticGroup={...group,model:group.probabilityModel};
        const {model}=diagnosticGroup,band=panelBand(diagnosticGroup);
        const pairs=(group.rankPoints??group.points).map(([value,p])=>qq?[modelQuantile(model,p),value]:[modelCdf(model,value),p])
          .filter(pair=>pair.every(Number.isFinite));
        const bounds=band.points.map(({probability:p,lo,hi})=>qq?
          [[modelQuantile(model,p),lo],[modelQuantile(model,p),hi]]:[[modelCdf(model,lo),p],[modelCdf(model,hi),p]])
          .filter(pair=>pair.flat().every(Number.isFinite));
        return {group,band,pairs,bounds};
      });
      const values=series.flatMap(({pairs,bounds})=>[...pairs.flat(),...bounds.flat(2)]);
      if(!values.length){
        section.append(heading(panelWidth/2,140,'No fitted distribution available.',{'text-anchor':'middle'}));
        return;
      }
      let low=0,high=1;
      if(qq){
        low=Infinity;high=-Infinity;
        for(const value of values){low=Math.min(low,value);high=Math.max(high,value);}
        [low,high]=span(low,high);
      }
      const x=value=>left+(right-left)*fraction(value,low,high),y=value=>bottom-(bottom-top)*fraction(value,low,high);
      const id=uid+'d'+panelIndex,clip=make('clipPath',{id});
      const area={x:left,y:top,width:right-left,height:bottom-top};
      clip.append(make('rect',area));defs.append(clip);
      section.append(make('rect',{...area,fill:layout.plot_bgcolor,stroke:layout.xaxis.linecolor??layout.font.color}));
      const tick=value=>qq?tickText(value,formatting,number):options.percent?percent(value):number(value);
      for(const value of numericTicks(low,high,right-left)){
        if(graph.formatting?.horizontalGrid??graph.grid)section.append(make('line',{x1:x(value),x2:x(value),y1:top,y2:bottom,stroke:layout.xaxis.gridcolor}));
        if(labelsVisible)section.append(heading(x(value),bottom+18,tick(value),{'text-anchor':'middle'}));
      }
      for(const value of numericTicks(low,high,(bottom-top)*2)){
        if(graph.formatting?.verticalGrid??graph.grid)section.append(make('line',{x1:left,x2:right,y1:y(value),y2:y(value),stroke:layout.yaxis.gridcolor}));
        if(labelsVisible)section.append(heading(left-7,y(value)+4,tick(value),{'text-anchor':'end'}));
      }
      section.append(heading((left+right)/2,bottom+38,qq?'Fitted quantile':'Fitted probability',{'text-anchor':'middle'}),
        heading(15,(top+bottom)/2,qq?'Observed quantile':'Empirical probability',{'text-anchor':'middle',
          transform:'rotate(-90 15 '+((top+bottom)/2)+')'}));
      const marks=make('g',{'clip-path':'url(#'+id+')'});section.append(marks);
      const pixel=([a,b])=>[x(a),y(b)];
      for(const {group,band,bounds} of series)
        shade(marks,group,bounds.map(([,hi])=>pixel(hi)),bounds.map(([lo])=>pixel(lo)),band);
      if(options.probabilityFit)marks.append(make('line',{x1:left,y1:bottom,x2:right,y2:top,
        'data-distribution-mark':'fit',stroke:distributionStyle?.fit?.color??layout.font.color,
        'stroke-width':distributionStyle?.fit?.width??1.5,'stroke-dasharray':dashPattern(distributionStyle?.fit?.dash,'5 4')??'none'}));
      for(const {group,pairs} of series)for(const [a,b] of pairs){
        const marker=distributionStyle?.marker;
        const point=make('circle',{'data-distribution-mark':'marker',cx:x(a),cy:y(b),r:marker?.size??2.8,
          fill:marker?.color??colors[group.index],opacity:marker?.opacity??.78});
        point.append(make('title',{},group.label+' · '+tick(a)+' fitted · '+tick(b)+' observed'));marks.append(point);
      }
      const probeGroups=series.map(({group})=>group);
      const cursorGroups=qq?probeGroups.slice(0,1):probeGroups;
      const cursors=cursorGroups.map(group=>{
        const cursor=make('line',{y1:top,y2:bottom,stroke:qq?layout.font.color:colors[group.index],
          'pointer-events':'none',visibility:'hidden','data-distribution-cursor':''});
        section.append(cursor);
        return cursor;
      });
      probePanels.push({
        groups:probeGroups,
        contains(px,py){return px>=offsetX+left&&px<=offsetX+right&&py>=offsetY+top&&py<=offsetY+bottom;},
        measurement(px){
          const coordinate=interpolate(low,high,(px-offsetX-left)/(right-left));
          return qq?coordinate:coordinate>0&&coordinate<1?modelQuantile(probeGroups[0].probabilityModel,coordinate):null;
        },
        update(value){
          for(const [i,cursor] of cursors.entries()){
            const coordinate=value===null?null:qq?value:modelCdf(cursorGroups[i].probabilityModel,value);
            const visible=Number.isFinite(coordinate)&&coordinate>=low&&coordinate<=high;
            cursor.setAttribute('visibility',visible?'visible':'hidden');
            if(visible){cursor.setAttribute('x1',x(coordinate));cursor.setAttribute('x2',x(coordinate));}
          }
        },
      });
    }

    function panel(probability,offsetX,offsetY,panelGroups,panelIndex){
      const section=make('g',{transform:'translate('+offsetX+' '+offsetY+')','data-distribution-panel':probability?'probability':'ecdf'});
      const typeTitle=probability?'Probability Plot':'ECDF Plot';
      const panelTitle=ranked?panelGroups[0].panelTitle:separate?typeTitle+' · '+panelGroups[0].label.slice(0,32):typeTitle;
      section.append(heading(panelWidth/2,22,panelTitle,{'text-anchor':'middle','font-weight':'bold'}));
      chart.append(section);
      const scores=new Map();
      const active=probability?panelGroups.filter(group=>group.probabilityModel)
        .map(group=>({...group,model:group.probabilityModel})):panelGroups;
      const scaleModel=probability?active[0]?.model:null;
      if(!active.length){
        section.append(heading(panelWidth/2,140,'No fitted distribution available.',{'text-anchor':'middle'}));
        return;
      }
      const axisX=raw=>probability?probabilityX(scaleModel,raw):raw;
      const score=p=>{
        if(!probability)return p;
        if(!scores.has(p))scores.set(p,probabilityScore(scaleModel,p));
        return scores.get(p);
      };
      const available=probability?active.flatMap(group=>[...group.points.map(([value])=>value),
        ...panelBand(group).points.flatMap(({lo,hi})=>[lo,hi])].filter(value=>Number.isFinite(axisX(value)))):
        active.flatMap(g=>[g.min,g.max]);
      if(!available.length&&probability&&active.some(group=>group.points.some(([value])=>axisX(value)===-Infinity))){
        // Keep boundary markers visible when the fitted band supplies no range.
        available.push(...[.05,.95].map(p=>modelQuantile(scaleModel,p)).filter(value=>Number.isFinite(axisX(value))));
      }
      if(!available.length){
        section.append(heading(panelWidth/2,140,'No measurements within the distribution support.',{'text-anchor':'middle'}));
        return;
      }
      const rawMin=Math.min(...available),rawMax=Math.max(...available);
      const bounds=graph.formatting?.axisBounds;
      const manual=bounds?.x?.map((value,index)=>value??settings?.range?.[index])??settings?.range;
      const [low,high]=span((manual?.[0]!=null&&Number.isFinite(axisX(manual[0])))?manual[0]:rawMin,
        (manual?.[1]!=null&&Number.isFinite(axisX(manual[1])))?manual[1]:rawMax);
      const logAxis=probability&&probabilityUsesLogX(scaleModel);
      if(logAxis)section.setAttribute('data-probability-x-scale','log');
      const measurementAt=value=>logAxis?Math.exp(value)+(scaleModel.parameters.threshold??0):value;
      const left=68,right=panelWidth-24,upper=40,bottom=panelHeight-58;
      const xa=axisX(low),xb=axisX(high);
      if(!Number.isFinite(xa)||!Number.isFinite(xb)||!(xb>xa)){
        section.append(heading(panelWidth/2,140,'No measurements within the visible range.',{'text-anchor':'middle'}));
        return;
      }
      const x=raw=>{
        const axis=axisX(raw);
        return axis===-Infinity?left:left+(right-left)*fraction(axis,xa,xb);
      };
      const floor=probability?Math.min(.001,.5/(Math.max(...active.map(group=>group.n))+.4)):0;
      const minimum=bounds?.probability?.[0]==null?floor:Math.max(floor,bounds.probability[0]/100);
      const maximum=bounds?.probability?.[1]==null?1-floor:Math.min(1-floor,bounds.probability[1]/100);
      if(maximum<=minimum){
        section.append(heading(panelWidth/2,140,'Probability bounds are outside the visible distribution support.',{'text-anchor':'middle'}));
        return;
      }
      const y=p=>bottom-(bottom-upper)*fraction(score(between(p,floor,1-floor)),score(minimum),score(maximum));
      const clip=uid+(probability?'p':'e')+panelIndex,definition=make('clipPath',{id:clip});
      definition.append(make('rect',{x:left,y:upper,width:right-left,height:bottom-upper}));defs.append(definition);
      section.append(make('rect',{x:left,y:upper,width:right-left,height:bottom-upper,fill:layout.plot_bgcolor,
        stroke:layout.xaxis.linecolor??layout.font.color}));
      const gridX=graph.formatting?.horizontalGrid??graph.grid,gridY=graph.formatting?.verticalGrid??graph.grid;
      const yStep=formatting.yStep===undefined?undefined:formatting.yStep/100;
      const yTicks=probability&&yStep===undefined?probabilityTicks:numericTicks(minimum,maximum,bottom-upper,yStep,true);
      let previousY=Infinity;
      for(const value of yTicks){
        if(value<minimum||value>maximum)continue;
        const yy=y(value);
        if(probability&&yStep===undefined&&previousY-yy<17)continue;
        previousY=yy;
        if(gridY)section.append(make('line',{x1:left,x2:right,y1:yy,y2:yy,stroke:layout.yaxis.gridcolor}));
        if(labelsVisible)section.append(heading(left-7,yy+4,options.percent?
          tickText(value*100,formatting,v=>percent(v/100).slice(0,-1))+'%':tickText(value,formatting,number),
          {'text-anchor':'end','font-size':formatting.tickFontSize??layout.font.size}));
      }
      const ticksX=formatting.xStep===undefined&&logAxis?
        numericTicks(xa,xb,right-left).map(measurementAt):numericTicks(low,high,right-left,formatting.xStep);
      ticksX.forEach(value=>{
        const xx=x(value);
        if(gridX)section.append(make('line',{x1:xx,x2:xx,y1:upper,y2:bottom,stroke:layout.xaxis.gridcolor}));
        if(labelsVisible)section.append(heading(xx,bottom+18,tickText(value,formatting,number),
          {'text-anchor':'middle','font-size':formatting.tickFontSize??10}));
      });
      const measurement=measurementLabel??'Measurement';
      section.append(heading((left+right)/2,bottom+39,axisUnit(graph.horizontalLabel||
        (unit&&!formatting.xUnit?measurement+' ('+unit+')':measurement),formatting,false),{'text-anchor':'middle'}),
        heading(15,(upper+bottom)/2,graph.verticalLabel||(probability?'Cumulative probability':'Empirical cumulative probability'),
          {transform:'rotate(-90 15 '+((upper+bottom)/2)+')','text-anchor':'middle','font-size':11}));
      const marks=make('g',{'clip-path':'url(#'+clip+')'});section.append(marks);
      const line=(pairs,color,strokeWidth,dash,kind)=>marks.append(make('polyline',{points:pairs.map(([a,b])=>a.toFixed(2)+','+b.toFixed(2)).join(' '),
        fill:'none',stroke:color,'stroke-width':strokeWidth,...(dash?{'stroke-dasharray':dash}:{}),...(kind?{'data-distribution-mark':kind}:{})}));
      for(const group of active){
        const color=colors[group.index],style=styles.get(group.key);
        const {step,marker,fit,band}=distributionStyle??{};
        const stroke=style?.width??graph.overrides?.lineWidth??2;
        const dash=dashPattern(style?.dash);
        const steps=group.ecdf.filter(([value])=>Number.isFinite(axisX(value)));
        if(!probability&&!steps.length)continue;
        const staircase=delta=>{
          let previous=0;
          return [[left,y(delta)],...steps.flatMap(([value,p])=>{
            const pair=[[x(value),y(previous+delta)],[x(value),y(p+delta)]];
            previous=p;return pair;
          }),[x(high),y(previous+delta)]];
        };
        if(options.confidence&&!probability){
          const error=Math.sqrt(Math.log(2/(1-options.confidence))/(2*group.n));
          const area=[...staircase(error),...staircase(-error).reverse()];
          marks.append(make('polygon',{'data-distribution-mark':'band',points:area.map(pair=>pair.join(',')).join(' '),
            fill:band?.color??color,'fill-opacity':band?.opacity??.12}));
        }
        if(probability){
          const envelope=panelBand(group);
          const endpoints=envelope.points.filter(({lo,hi})=>!Number.isNaN(axisX(lo))&&Number.isFinite(axisX(hi)));
          shade(marks,group,endpoints.map(({hi,probability:p})=>[x(hi),y(p)]),
            endpoints.map(({lo,probability:p})=>[x(lo),y(p)]),envelope);
          for(const [value,p] of group.rankPoints??group.points){
            const axisValue=axisX(value);
            if(Number.isNaN(axisValue))continue;
            const point=make('circle',{'data-distribution-mark':'marker',cx:x(value),cy:y(p),
              ...(axisValue===-Infinity?{'data-probability-boundary':''}:{}),
              r:marker?.size??graph.overrides?.markerSize??2.8,fill:marker?.color??color,opacity:marker?.opacity??.78});
            point.append(make('title',{},group.label+' · '+(ranked?compact(value):number(value))+' · rank probability '+(ranked?compact(p*100)+'%':percent(p))+
              (axisValue===-Infinity?' · At the logarithmic threshold':'')));
            marks.append(point);
          }
        }else{
          line(staircase(0),step?.color??color,step?.width??stroke,dashPattern(step?.dash,dash),'step');
          for(const [value,p] of steps){
            const target=make('circle',{cx:x(value),cy:y(p),r:4,fill:'transparent'});
            target.append(make('title',{},group.label+' · '+number(value)+' · '+percent(p)+' at or below'));
            marks.append(target);
          }
        }
        if(group.model&&(probability?options.probabilityFit:options.ecdfFit)){
          const fitted=Array.from({length:161},(_,i)=>{
            const p=probability&&!group.model.discrete?interpolate(minimum,maximum,i/160):null;
            const raw=p!==null?modelQuantile(group.model,p):interpolate(low,high,i/160);
            return [x(raw),y(p??modelCdf(group.model,raw))];
          }).filter(([a,b])=>Number.isFinite(a)&&Number.isFinite(b));
          if(fitted.length>1)line(fitted,fit?.color??color,fit?.width??stroke,dashPattern(fit?.dash,ranked?undefined:'7 4'),'fit');
        }
        if(options.percentile!==null&&group.percentile){
          const p=options.percentile/100,raw=group.percentile.empirical;
          if(Number.isFinite(axisX(raw)))line([[left,y(p)],[x(raw),y(p)],[x(raw),bottom]],color,1,'3 3');
        }
        const interval=group.diagnostics?.interval;
        if(interval&&Number.isFinite(axisX(interval.low))&&Number.isFinite(axisX(interval.high))){
          const start=x(interval.low),end=x(interval.high),yy=y(interval.percentile/100);
          const whisker=make('path',{d:`M${start},${yy-4}v8 M${start},${yy}H${end} M${end},${yy-4}v8`,
            fill:'none',stroke:fit?.color??color,'stroke-width':2,'data-fitted-percentile-interval':''});
          whisker.append(make('title',{},group.label+' · '+percent(interval.level)+' interval for fitted P'+
            number(interval.percentile)+' · '+number(interval.low)+' to '+number(interval.high)));
          marks.append(whisker);
        }
      }
      if(options.lookup!==null&&Number.isFinite(axisX(options.lookup))){
        section.append(make('line',{x1:x(options.lookup),x2:x(options.lookup),y1:upper,y2:bottom,
          stroke:layout.font.color,'stroke-width':1,'stroke-dasharray':'3 4','clip-path':'url(#'+clip+')'}));
      }
      for(const [kind,value] of Object.entries(options.specLimits??{})){
        if(!Number.isFinite(axisX(value))||value<low||value>high)continue;
        const line=make('line',{x1:x(value),x2:x(value),y1:upper,y2:bottom,stroke:layout.font.color,
          'stroke-width':1.5,'stroke-dasharray':'7 3','data-spec-limit':kind});
        line.append(make('title',{},(kind==='lower'?'Lower':'Upper')+' specification limit '+number(value)));
        section.append(line);
      }
      const cursor=make('line',{y1:upper,y2:bottom,stroke:layout.font.color,'stroke-width':1,
        'pointer-events':'none',visibility:'hidden','data-distribution-cursor':''});
      section.append(cursor);
      probePanels.push({
        groups:panelGroups,
        ecdf:!probability,
        contains(px,py){return px>=offsetX+left&&px<=offsetX+right&&py>=offsetY+upper&&py<=offsetY+bottom;},
        measurement(px){return measurementAt(interpolate(xa,xb,(px-offsetX-left)/(right-left)));},
        update(value){
          const axis=value===null?NaN:axisX(value);
          const visible=axis===-Infinity||Number.isFinite(axis)&&value>=low&&value<=high;
          cursor.setAttribute('visibility',visible?'visible':'hidden');
          if(visible){cursor.setAttribute('x1',x(value));cursor.setAttribute('x2',x(value));}
        },
      });
    }
  }
  const redraw=()=>draw(container.clientWidth||800);
  function persistView(){
    const value=picker.value;
    if(!value)return;
    const view=value==='all'?{layout:'overlay'}:value==='panels'?{layout:'panels'}:
      {layout:'single',groupKey:groups[Number(value)].key};
    if(ranked){
      view.candidateMode=state.candidateView;
      view.previewFits=[...state.preview].map(([groupKey,id])=>({groupKey,id}));
    }
    onViewChange?.(view);
  }
  picker.addEventListener('change',()=>{
    state.display=picker.value;persistView();redraw();
  });
  let last=container.clientWidth,lastHeight=requestedChartHeight(container);
  const stopResize=observeChartSize(container,()=>{
    const width=container.clientWidth,height=requestedChartHeight(container);
    if(width>0&&(width!==last||height!==lastHeight)){last=width;lastHeight=height;draw(width);}
  });
  redraw();
  return {dispose(){bands.dispose();stopResize();frame.remove();},async image(format){
    await bands.whenIdle();
    const view=document.defaultView,svg=new view.XMLSerializer().serializeToString(chart);
    const src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
    if(format==='svg')return src;
    const canvas=document.createElement('canvas'),image=new view.Image();
    await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=reject;image.src=src;});
    canvas.width=image.width;canvas.height=image.height;canvas.getContext('2d').drawImage(image,0,0);
    return canvas.toDataURL(format==='jpeg'?'image/jpeg':'image/png');
  }};
}

const csvCell=value=>{
  if(typeof value!=='string')return value??'';
  const safe=/^\s*[=+@-]|^[\t\r\n]/.test(value)?"'"+value:value;
  return '"'+safe.replaceAll('"','""')+'"';
};

export function distributionCsv(data,{full=true}={}){
  const parts=[],columns=['group','series','measurement','probability','distribution','parameters','AICc','Anderson–Darling','observations','reason',...(data.request?.method===DISTRIBUTION_FIT_COMPARISON?['goodness-of-fit test','p-value','p-value status']:[])];
  let chunk=columns.join(',')+'\r\n';
  function append(row){
    chunk+=Array.from({length:columns.length},(_,i)=>csvCell(row[i])).join(',')+'\r\n';
    if(chunk.length>=65536){parts.push(chunk);chunk='';}
  }
  const state=comparisonViews.get(data);
  for(const group of data.result.groups){
    const preview=state?displayModel(group,state):group.model;
    const cdf=(value,p,count)=>append([group.label,'empirical CDF',value,p,preview?.id,null,null,null,count]);
    const rank=(value,p)=>append([group.label,'probability point',value,p,preview?.id,null,null,null,1]);
    const values=full?group.exportValues:null;
    if(values){
      for(let start=0;start<values.length;){
        const value=values[start];
        let end=start+1;
        while(end<values.length&&values[end]===value)end++;
        cdf(value,end/group.n,end-start);
        for(let i=start;i<end;i++)rank(value,distributionRankPosition(i,i+1,group.n));
        start=end;
      }
    }else{
      group.ecdf.forEach(([value,p],i)=>cdf(value,p,group.points[i][2]));
      if(full){
        let i=0;
        for(const [value,,count] of group.points){
          const end=i+count;
          for(;i<end;i++)rank(value,distributionRankPosition(i,i+1,group.n));
        }
      }else for(const [value,p] of group.rankPoints??group.points)rank(value,p);
    }
    if(group.model)append([group.label,'selected fit',null,null,group.model.id,JSON.stringify(group.model.parameters),group.model.aicc,group.ad,group.n]);
    if(preview&&preview!==group.model)append([group.label,'previewed fit',null,null,preview.id,JSON.stringify(preview.parameters),preview.aicc,null,group.n]);
    for(const fit of group.ranking)append([group.label,'candidate',null,null,fit.id,fit.parameters?JSON.stringify(fit.parameters):null,fit.aicc,fit.ad,group.n,fit.reason,fit.goodnessOfFit?.test,fit.goodnessOfFit?.pValue,fit.goodnessOfFit?.reason]);
  }
  if(chunk)parts.push(chunk);
  return parts;
}

export function distributionSummary(document,data,host){
  const node=(tag,text)=>{const e=document.createElement(tag);e.textContent=text;return e;};
  const {options}=data.request;
  const note=node('p',data.request.method===DISTRIBUTION_FIT_COMPARISON?
    'See Distribution rankings for AICc, Anderson–Darling, and simulation p-values. Compare ranks within each likelihood class.':
    options.diagnostics?
    'The Anderson–Darling statistic measures fit discrepancy. The simulated test assumes independent observations from the specified continuous family.':
    'AICc compares fitted candidates using the same observations. Enable fitted diagnostics to test a specific distribution.');
  const exclusions=Object.entries(data.observations?.excluded??{}).filter(([,count])=>count>0);
  host.append(note);
  if(exclusions.length)host.append(node('p','Excluded measurements · '+exclusions.map(([reason,count])=>reason.replace(/([A-Z])/g,' $1').toLowerCase()+': '+count).join(' · ')));
  for(const group of data.result.groups){
    const {model,ranking,n}=group;
    host.append(node('h4',group.label),node('p',n+' eligible observations · '+(model?modelName(model.id):'No model fitted')));
    if(model){
      const parameters=Object.entries(model.parameters).map(([key,value])=>key+' '+(Array.isArray(value)?value.map(number).join(', '):number(value))).join(' · ');
      host.append(node('p',parameters+(model.historical?' · Known parameters':'')+(group.ad===null?'':' · Anderson–Darling '+number(group.ad))));
    }
    if(group.percentile)host.append(node('p','Percentile '+options.percentile+' · Empirical '+number(group.percentile.empirical)+' · Fitted '+number(group.percentile.fitted)));
    if(group.lookup)host.append(node('p','At or below '+number(options.lookup)+' · Empirical '+percent(group.lookup.empirical)+
      (Number.isFinite(group.lookup.fitted)?' · Fitted '+percent(group.lookup.fitted):'')));
    if(ranking.length){
      const table=node('table',''),head=node('thead',''),row=node('tr',''),body=node('tbody','');
      for(const heading of ['Distribution','AICc','Fit status'])row.append(node('th',heading));
      head.append(row);
      for(const candidate of ranking){
        const tr=node('tr','');tr.append(node('th',modelName(candidate.id)),node('td',number(candidate.aicc)),node('td',candidate.reason??'Available'));body.append(tr);
      }
      table.append(node('caption','Fit comparison for '+group.label),head,body);host.append(table);
    }
  }
}

