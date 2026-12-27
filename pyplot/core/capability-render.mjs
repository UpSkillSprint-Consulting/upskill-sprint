import {distributionRankPosition} from './probability-plotting-position.mjs';
import {CAPABILITY_DEFAULTS,capabilityStroke} from './capability-format.mjs';
import {CAPABILITY_ANALYSIS_DEFAULTS,CAPABILITY_STAGES,CAPABILITY_PARAMETER_LABELS,CAPABILITY_INDEX_INTERVAL_METHOD} from './capability.mjs';
import {observeChartSize} from './chart-sizing.mjs';
import {modelCdf,modelDensity,modelQuantile,probabilityScore,probabilityUsesLogX,probabilityX,distributionDefinition,DISTRIBUTIONS} from './distribution-fit.mjs';
import {weibullPercentileBand} from './capability-weibull-band.mjs';
import {betaQuantile} from './probability-distributions.mjs';
import {createPlotlyThemeTemplate,markColor} from './plotly-theme-adapter.mjs';
import {matrixDomain,matrixValue,matrixPosition} from './scatter-matrix.mjs';
import {adaptiveFormat,chartLabel,legendEntries,legendPosition,numericTicks,showChartLegend,tickText} from './adaptive-chart-format.mjs';
import {describeDrawing} from './result-copy.mjs';
import {imageDimensions,renderSvgImage,svgDataUrl} from './chart-image-export.mjs';

const number=value=>Number.isFinite(value)?Math.abs(value)>0&&Math.abs(value)<.01?value.toExponential(2):String(Number(value.toFixed(2))):'—';
const defectValue=(value,unit)=>value==null?null:value*(unit==='%'?100:1e6);
const modelName=model=>DISTRIBUTIONS.find(({id})=>id===model?.id)?.label??'Unavailable';
const periodLabel=period=>period.key==='all'?'All observations':(period.key==='prior'?'Prior':'Current')+' · '+period.label;
const indexName=mode=>mode==='between-within'?'Between/Within':'Within';
const clipId=()=> 'pp-capability-'+crypto.randomUUID();
const qqTail=.025;
const referenceBandLabel='95% pointwise reference band';
const fittedBandLabel=model=>'95% confidence band for fitted '+modelName(model)+' percentiles';

function qqRowMargin(rows,groupSquares){
  let sumSquares=0;
  for(let i=0;i<rows.length;){
    const first=i,row=rows[i++];
    while(i<rows.length&&rows[i]===row)i++;
    sumSquares+=(i-first)**2;
  }
  sumSquares=groupSquares??sumSquares;
  return sumSquares===rows.length?0:Math.sqrt(-.5*Math.log(qqTail)*sumSquares)/rows.length;
}

function qqLimits(model,rank,n,rowMargin){
  // For independent measurements, F of the order statistic is beta distributed.
  // With repeated measurements, bound the CDF using independent, bounded row totals.
  const lo=rowMargin?Math.max(0,(rank+1)/n-rowMargin):betaQuantile(rank+1,n-rank,qqTail);
  const hi=rowMargin?Math.min(1,rank/n+rowMargin):betaQuantile(rank+1,n-rank,1-qqTail);
  const supportStart=distributionDefinition(model.id)?.positive?model.parameters.threshold??0:-Infinity;
  return {lo:lo===0?supportStart:modelQuantile(model,lo),hi:hi===1?Infinity:modelQuantile(model,hi),
    lowerAtSupport:lo===0,upperAtSupport:hi===1};
}

function capabilityTitle(result,{mode,distribution:selected},customTitle){
  const names=result.periods.map(({models})=>models.overall?modelName(models.overall):
    distributionDefinition(selected)?.label??'Fit unavailable');
  const distribution=mode!=='nonnormal'?'Normal':new Set(names).size===1?names[0]:
    names.map((name,i)=>(result.periods[i].key==='prior'?'Prior':'Current')+' '+name).join(' / ');
  return customTitle?customTitle+' · '+distribution:'Process Capability · '+distribution+' · '+result.measurement;
}

function overallLabels(options){
  if(options.indexNaming!=='aiag-vda')return {potential:'Pp',centered:'Ppk',lower:'PPL',upper:'PPU',zBench:'Overall Z.Bench'};
  const [stem,z]=options.processStage==='machine'?['Pm','Zm']:options.processStage==='capability'?['Cp','CZp']:['Pp','Zp'];
  const suffix=options.indexMethod==='iso'?'.G':'.Z';
  return {potential:stem+suffix,centered:stem+'k'+suffix,lower:stem+'L'+suffix,upper:stem+'U'+suffix,
    zBench:z+'.Bench',zLower:z+'.LSL',zUpper:z+'.USL'};
}

function parameterReport(model){
  return Object.entries(model?.parameters??{}).map(([key,value])=>[CAPABILITY_PARAMETER_LABELS[key]??key,value]);
}

function reportRows(period,mode,unit,labels,parameterSource){
  const {approved:{spec,observed,overall,potential},n,variation}=period;
  const count=amount=>amount===null||!n?null:defectValue(amount/n,unit);
  const process=[['Observations',n],['Mean',period.mean],['LSL',spec.lsl],['Target',spec.target],['USL',spec.usl],
    ['Overall SD',period.overall],...(mode==='nonnormal'?[['Fit',modelName(period.models.overall)],
      ['Parameter source',parameterSource==='Historical worksheet column'?'Worksheet column':parameterSource],...parameterReport(period.models.overall)]:
      [['Within SD',variation.within],...(mode==='between-within'?[['Subgroups',variation.subgroups],
        ['Between SD',variation.between],['Between/Within SD',variation.combined]]:[])])];
  const indices=Object.entries(labels).map(([key,label])=>[label,overall?.[key]]);
  if(spec.target!==null&&mode!=='nonnormal')indices.push(['Cpm',overall?.cpm]);
  if(mode!=='nonnormal')indices.push(['Cp',potential?.potential],['Cpk',potential?.centered],['CPL',potential?.lower],
    ['CPU',potential?.upper],[indexName(mode)+' Z.Bench',potential?.zBench]);
  const performance=['below','above','total'].map((key,i)=>[['Below LSL','Above USL','Total'][i],
    observed[key],count(observed[key]),defectValue(overall?.expected?.[key],unit),defectValue(potential?.expected?.[key],unit)]);
  return {process,indices,performance};
}

const comparisonHeadings=(unit,labels,mode)=>['Period','Specifications','LSL','USL','Target',labels.centered,
  ...(mode==='nonnormal'?[]:['Cpk']),'Observed '+unit,'Expected overall '+unit];
function comparisonRows(periods,unit,mode){
  const rows=[];
  for(const period of periods)for(const [name,evaluation] of [['Approved',period.approved],['What-if',period.scenario]]){
    if(!evaluation)continue;
    const {spec,observed,overall,potential}=evaluation;
    rows.push([periodLabel(period),name,spec.lsl,spec.usl,spec.target,overall?.centered??null,...(mode==='nonnormal'?[]:[potential?.centered??null]),
      period.n?defectValue(observed.total/period.n,unit):null,defectValue(overall?.expected?.total,unit)]);
  }
  const prior=rows.find(row=>row[0].startsWith('Prior ·')&&row[1]==='Approved');
  const current=rows.find(row=>row[0].startsWith('Current ·')&&row[1]==='Approved');
  if(prior&&current)rows.push(['Current − Prior','Approved',null,null,null,...current.slice(5).map((value,i)=>
    value!==null&&prior[i+5]!==null?value-prior[i+5]:null)]);
  return rows;
}

function fitSourceLabel(options){
  return {manual:'Fixed parameters',historical:'Historical constants',column:'Historical worksheet column'}[options.fitParameters?.source]??'Estimated from sample';
}

function curveLegendLabel(period,key,options){
  if(key==='potential')return indexName(options.mode);
  const model=period.models.overall,name=modelName(model);
  if(options.mode!=='nonnormal')return 'Overall · '+name;
  const source=options.fitParameters?.source==='manual'&&!model.historical?
    'Fixed and estimated parameters':fitSourceLabel(options);
  return name+' · '+source;
}

export const CAPABILITY_STORAGE_GROUPS=Object.freeze({
  process:'Process data and specification limits',fit:'Fit parameters and diagnostics',indices:'Overall capability indices',
  defects:'Observed and expected defects',confidence:'Confidence bounds for observed defects',fittedConfidence:'Confidence bounds for fitted indices',
});

export function capabilityWorksheet({result,request},graph,sections){
  const settings={...CAPABILITY_DEFAULTS,...graph.formatting?.capability};
  const unit=settings.defectUnits==='percent'?'%':'PPM',options=request.options;
  const labels=overallLabels(options),fields=[
    ['Period','text',periodLabel],['Specifications','text',(_period,_evaluation,name)=>name],
  ];
  if(sections.includes('process'))fields.push(
    ['Measurement','text',()=>result.measurement],['Observations','number',period=>period.n],
    ['Mean','number',period=>period.mean],['Overall SD','number',period=>period.overall],
    ['LSL','number',(_period,entry)=>entry.spec.lsl],['Target','number',(_period,entry)=>entry.spec.target],
    ['USL','number',(_period,entry)=>entry.spec.usl],['Tolerance K × σ','number',()=>options.sigmaMultiple],
  );
  if(sections.includes('fit')){
    fields.push(['Distribution','text',period=>modelName(period.models.overall)],
      ['Parameter source','text',()=>fitSourceLabel(options)]);
    const keys=new Set(result.periods.flatMap(period=>Object.keys(period.models.overall?.parameters??{})));
    for(const [key,label] of Object.entries(CAPABILITY_PARAMETER_LABELS))
      if(keys.has(key))fields.push([label,'number',period=>period.models.overall?.parameters[key]]);
    fields.push(['Anderson–Darling','number',period=>period.models.overall?.ad],
      ['Bootstrap p-value','number',period=>period.diagnostics?.pValue]);
  }
  if(sections.includes('indices'))for(const [key,label] of Object.entries(labels))
    fields.push([label,'number',(_period,entry)=>entry.overall?.[key]]);
  if(sections.includes('defects'))for(const [key,region] of [['below','Below LSL'],['above','Above USL'],['total','Total']]){
    fields.push([region+' observed count','number',(_period,entry)=>entry.observed[key]],
      [region+' observed ('+unit+')','number',(period,entry)=>period.n&&entry.observed[key]!=null?defectValue(entry.observed[key]/period.n,unit):null],
      [region+' expected ('+unit+')','number',(_period,entry)=>defectValue(entry.overall?.expected?.[key],unit)]);
  }
  if(sections.includes('confidence'))fields.push(
    ['Confidence level (%)','number',()=>options.confidenceLevel],['Confidence interval type','text',()=>options.confidenceSide],
    ['Observed lower bound ('+unit+')','number',(_period,entry)=>defectValue(entry.observed.interval?.[0],unit)],
    ['Observed upper bound ('+unit+')','number',(_period,entry)=>defectValue(entry.observed.interval?.[1],unit)],
  );
  if(sections.includes('fittedConfidence')&&options.fittedIndexIntervals){
    if(!sections.includes('confidence'))fields.push(
      ['Confidence level (%)','number',()=>options.confidenceLevel],['Confidence interval type','text',()=>options.confidenceSide]);
    fields.push(['Fitted interval method','text',()=>CAPABILITY_INDEX_INTERVAL_METHOD],
      ['Valid bootstrap refits','number',period=>period.fittedIntervalStatus?.usable],
      ['Fitted interval note','text',period=>period.fittedIntervalStatus?.reason]);
    for(const [key,label] of Object.entries(labels))fields.push(
      [label+' lower bound','number',(_period,entry)=>entry.fittedIntervals?.[key]?.[0]],
      [label+' upper bound','number',(_period,entry)=>entry.fittedIntervals?.[key]?.[1]]);
  }
  const rows=result.periods.flatMap(period=>[['Approved',period.approved],['What-if',period.scenario]].filter(([,entry])=>entry)
    .map(([name,entry])=>fields.map(([,type,value])=>{
      const cell=value(period,entry,name);
      return (type==='number'?Number.isFinite(cell):typeof cell==='string')?cell:null;
    })));
  return {name:'Capability statistics',columns:fields.map(([name,type])=>({name,type})),rows,
    source:{kind:'derived',parentDatasetId:request.source.datasetId,parentVersion:request.source.version}};
}

function processComparison(periods,mode){
  if(periods.length!==2)return [];
  const key=mode==='between-within'?'combined':'within';
  const rows=periods.map(period=>[periodLabel(period),period.mean,period.overall,
    mode==='nonnormal'?null:period.variation[key]]);
  rows.push(['Current − Prior',...rows[1].slice(1).map((value,i)=>value===null||rows[0][i+1]===null?null:value-rows[0][i+1])]);
  return rows;
}

function confidenceRows(period,unit,labels,{confidence,fittedConfidence}){
  const rows=[];
  for(const [label,entry] of [['Approved',period.approved],['What-if',period.scenario]]){
    if(confidence&&entry?.observed.interval)rows.push([label+' observed defects','Wilson',entry.observed.interval.map(value=>defectValue(value,unit)),unit]);
    if(fittedConfidence)for(const [key,indexLabel] of Object.entries(labels)){
      const interval=entry?.fittedIntervals?.[key];
      if(interval)rows.push([label+' '+indexLabel,CAPABILITY_INDEX_INTERVAL_METHOD,interval,'']);
    }
  }
  if(confidence)for(const [name,interval] of [['Pp',period.spreadIntervals?.pp],['Pooled Cp',period.spreadIntervals?.cp]])
    if(interval)rows.push([name,'chi-square',interval,'']);
  return rows;
}

export function capabilityCsv({result,request},graph){
  const csv=value=>value==null?'':typeof value==='number'?String(value):'"'+
    (/^[=+@\-\t\r]/.test(value)?"'":'')+String(value).replaceAll('"','""')+'"';
  const settings={...CAPABILITY_DEFAULTS,...graph?.formatting?.capability};
  const unit=settings.defectUnits==='percent'?'%':'PPM';
  const {mode,sigmaMultiple,confidenceLevel,confidenceSide}={...CAPABILITY_ANALYSIS_DEFAULTS,...request.options};
  const labels=overallLabels(request.options);
  const rows=[['Period','Section','Statistic','Value','Observed '+unit,'Expected overall '+unit,'Expected potential '+unit]];
  for(const period of result.periods){
    const label=periodLabel(period),report=reportRows(period,mode,unit,labels,fitSourceLabel(request.options));
    rows.push([label,'Capability','Tolerance K × σ',sigmaMultiple],
      ...report.process.map(row=>[label,'Process',...row]),...report.indices.map(row=>[label,'Capability',...row]),
      ...report.performance.map(row=>[label,'Performance '+unit,...row]));
  }
  rows.push([],comparisonHeadings(unit,labels,mode),...comparisonRows(result.periods,unit,mode));
  if(result.periods.length===2)rows.push([],['Period','Mean','Overall SD',indexName(request.options.mode)+' SD'],
    ...processComparison(result.periods,request.options.mode));
  if(settings.confidence||settings.fittedConfidence&&request.options.fittedIndexIntervals)rows.push([],['Period','Statistic','Method','Level (%)','Interval type','Lower bound','Upper bound','Unit'],
    ...result.periods.flatMap(period=>confidenceRows(period,unit,labels,settings).map(([name,method,interval,measurementUnit])=>
      [periodLabel(period),name,method,confidenceLevel,confidenceSide,...interval,measurementUnit])));
  const notes=result.periods.filter(period=>settings.fittedConfidence&&period.fittedIntervalStatus?.reason);
  if(notes.length)rows.push([],['Period','Fitted interval note'],...notes.map(period=>[periodLabel(period),period.fittedIntervalStatus.reason]));
  return [rows.map(row=>row.map(csv).join(',')).join('\r\n')+'\r\n'];
}

export function renderCapability(document,host,data,options,onWorksheetRow,onStore){
  const {result,request}=data;
  const settings={...CAPABILITY_DEFAULTS,...options.formatting?.capability};
  const adaptive=adaptiveFormat(options);
  const {mode,indexMethod,sigmaMultiple,confidenceLevel,confidenceSide}={...CAPABILITY_ANALYSIS_DEFAULTS,...request.options};
  const labels=overallLabels(request.options);
  const unit=settings.defectUnits==='percent'?'%':'PPM';
  const acrossColumns=Boolean(result.measurementColumns);
  const theme=createPlotlyThemeTemplate(options.presetId,options.overrides).layout;
  const font=Math.max(10,Math.min(22,theme.font.size));
  const visible=fallback=>markColor(fallback,theme.plot_bgcolor);
  const colors={bars:settings.barColor||theme.colorway[0],overall:settings.overallColor||theme.colorway[1],
    potential:settings.potentialColor||theme.colorway[2],spec:settings.specColor||visible('#bb4351'),target:settings.targetColor||visible('#258462'),
    scenario:settings.scenarioColor||visible('#8c519e'),scenarioTarget:settings.scenarioTargetColor||visible('#246d8a')};
  const el=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n;};
  const s=(tag,attrs={},value)=>{
    const n=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [key,item] of Object.entries(attrs))n.setAttribute(key,item);
    if(value!==undefined)n.textContent=value;
    return n;
  };
  const text=(x,y,value,attrs={})=>s('text',{x,y,...attrs},value);
  const line=(x1,y1,x2,y2,attrs={})=>s('line',{x1,y1,x2,y2,...attrs});
  const rect=(x,y,width,height,attrs={})=>s('rect',{x,y,width,height,...attrs});
  const lineHeight=font+10,margin=28;
  const frame=el('div');frame.className='pp-capability-chart';frame.dataset.ppChartFrame='';
  const title=capabilityTitle(result,request.options,options.title);
  const svg=s('svg',{role:'group','aria-label':title,'font-family':theme.font.family,'font-size':font,fill:theme.font.color});
  const description=mode==='nonnormal'?'Nonnormal · '+(indexMethod==='iso'?'ISO percentile':'Z-score')+' method':
    mode==='between-within'?'Normal · Between/Within':'Normal';
  const drilldowns=[];
  let width,compact,position;
  const drill=el('details'),drillSummary=el('summary','Inspect worksheet rows');
  const rowActions=el('div'),rowStatus=el('p'),rowTable=el('table'),pager=el('div');
  rowStatus.setAttribute('role','status');
  drill.append(drillSummary,rowActions,rowStatus,rowTable,pager);
  const register=(period,description,matches,buttonLabel)=>{
    drilldowns.push({period,description,matches,buttonLabel});
    return drilldowns.length-1;
  };
  const copied=[];
  function drawTable(x,y,title,rows,columns,heading){
    const words=value=>typeof value==='string'?value:number(value);
    copied.push({type:'table',caption:title,rows:[...(heading?[{head:true,cells:heading}]:[]),...rows.map(row=>({head:false,cells:row.map(words)}))]});
    svg.append(text(x,y,title,{'font-weight':700,'font-size':font+1}));
    let rowY=y+lineHeight;
    if(compact&&heading&&heading.length>4){
      for(const row of rows){
        svg.append(text(x,rowY,row.slice(0,2).map(value=>typeof value==='string'?value:number(value)).join(' · '),{'font-weight':650}));
        rowY+=lineHeight;
        for(let i=2;i<heading.length;i++){
          svg.append(text(x+12,rowY,heading[i]),text(width-margin,rowY,typeof row[i]==='string'?row[i]:number(row[i]),{'text-anchor':'end'}));
          rowY+=lineHeight;
        }
        rowY+=8;
      }
      return rowY;
    }
    const offsets=compact&&heading?heading.map((_,i)=>i*(width-2*margin)/heading.length):columns;
    const cell=(value,maxWidth)=>{
      const caption=typeof value==='string'?value:number(value);
      const count=Math.max(5,Math.floor(maxWidth/(font*.65)));
      return caption.length>count?caption.slice(0,count-1)+'…':caption;
    };
    if(heading){
      const headingFont=Math.max(9,font-2);
      heading.forEach((label,i)=>{
        const words=label.split(' ');
        let row=0,caption='';
        const space=(offsets[i+1]??(width-x-margin))-offsets[i]-5;
        for(const word of words){
          if(caption&&(caption.length+1+word.length)*headingFont*.57>space){
            svg.append(text(x+offsets[i],rowY+row++*headingFont,caption,{'font-size':headingFont,'font-weight':650}));caption='';
          }
          caption+=(caption?' ':'')+word;
        }
        svg.append(text(x+offsets[i],rowY+row*headingFont,caption,{'font-size':headingFont,'font-weight':650}));
      });
      rowY+=lineHeight+(compact?2*headingFont:0);
    }
    rows.forEach(row=>{
      svg.append(line(x,rowY+4,Math.min(width-margin,x+(offsets.at(-1)??0)+96),rowY+4,{stroke:theme.xaxis.gridcolor}));
      row.forEach((value,i)=>{
        const caption=compact?cell(value,(offsets[i+1]??(width-x-margin))-offsets[i]-4):typeof value==='string'?value:number(value);
        const item=text(x+offsets[i],rowY,caption);
        if(caption!==value&&typeof value==='string')item.append(s('title',{},value));
        svg.append(item);
      });
      rowY+=lineHeight;
    });
    return rowY;
  }
  function drawGauge(x,y,caption,value,target){
    const w=compact?width-2*margin:290,upper=Math.max(target*1.5,value??0,1);
    const end=x+w*(target/upper);
    svg.append(text(x,y,caption+'  '+number(value),{'font-weight':650}),
      rect(x,y+8,end-x,12,{fill:colors.spec,'fill-opacity':.35}),
      rect(end,y+8,x+w-end,12,{fill:colors.target,'fill-opacity':.4}),
      line(end,y+5,end,y+24,{stroke:theme.font.color}),
      text(end,y+38,number(target),{'text-anchor':'middle','font-size':font-2}));
    if(Number.isFinite(value)){
      const mark=x+w*Math.max(0,value)/upper;
      svg.append(line(mark,y+4,mark,y+25,{stroke:theme.font.color,'stroke-width':3}));
    }
  }

  const shared=settings.comparisonAxes==='shared'&&result.periods.length>1;
  const sharedN=Math.max(...result.periods.map(period=>period.n));
  function histogramData(period){
    let low=Infinity,high=-Infinity;
    for(const source of shared?result.periods:[period])for(const value of source.values){low=Math.min(low,value);high=Math.max(high,value);}
    const specifications=[period.approved.spec,...(settings.scenarioGuides&&period.scenario?[period.scenario.spec]:[])];
    for(const spec of specifications)for(const value of Object.values(spec))
      if(value!==null){low=Math.min(low,value);high=Math.max(high,value);}
    if(!Number.isFinite(low)||!Number.isFinite(high)){low=0;high=1;}
    const domain=matrixDomain(low,high);
    const xBounds=options.formatting?.axisBounds?.x??[];
    let min=xBounds[0]??matrixValue(0,domain),max=xBounds[1]??matrixValue(1,domain);
    if(max<=min){const gap=Math.max(Math.abs(min),Math.abs(max),1)*.05;if(xBounds[0]!=null)max=min+gap;else min=max-gap;}
    const view=matrixDomain(min,max);
    const bins=settings.bins||Math.min(80,Math.max(5,Math.ceil(Math.log2((shared?sharedN:period.n)||1)+1)));
    const binIndex=value=>Math.max(0,Math.min(bins-1,Math.floor(matrixPosition(value,view)*bins)));
    const counts=new Uint32Array(bins);
    for(const value of period.values)if(value>=min&&value<=max)counts[binIndex(value)]++;
    const histogramWidth=max/bins-min/bins;
    const barFactor=settings.scale==='count'?1:settings.scale==='percent'?100/(period.n||1):1/(period.n||1)/histogramWidth;
    const curveFactor=settings.scale==='count'?histogramWidth*period.n:settings.scale==='percent'?100*histogramWidth:1;
    const curves=[];
    for(const key of ['overall','potential']){
      const model=period.models[key];
      if(!settings[key]||!model)continue;
      const points=Array.from({length:321},(_,i)=>{
        const value=matrixValue(i/320,view),density=modelDensity(model,value)*curveFactor;
        return [value,Number.isFinite(density)?density:null];
      });
      curves.push({key,points});
    }
    let peak=settings.bars?Math.max(...counts)*barFactor:0;
    for(const {points} of curves)for(const [,value] of points)peak=Math.max(peak,value??0);
    return {min,max,view,bins,counts,binIndex,barFactor,curves,peak};
  }
  const histograms=result.periods.map(histogramData);
  const sharedPeak=Math.max(...histograms.map(item=>item.peak));
  function histogram(period,{min,max,view,bins,counts,binIndex,barFactor,curves,peak},x0,panelTop,w,h){
    const x=value=>x0+w*matrixPosition(value,view);
    const showLegend=curves.length>0&&showChartLegend(options,mode==='nonnormal'?2:curves.length);
    const entries=showLegend?legendEntries(curves.map(({key})=>({key,label:curveLegendLabel(period,key,request.options)})),
      entry=>entry.label,adaptive.legendOrder):[];
    const legendFont=font-1;
    const sideWidth=mode==='nonnormal'?Math.max(160,...entries.map(({label})=>42+label.length*legendFont*.62)):160;
    const placement=position==='right'&&w-sideWidth<240?'bottom':position;
    if(showLegend&&placement==='right')w-=sideWidth;
    const stacked=width<540;
    const entryWidth=placement==='right'?sideWidth-12:stacked||entries.length<2?w:Math.floor(w/entries.length);
    const legendLines=entries.map(({label})=>chartLabel(label,Math.max(12,Math.floor((entryWidth-30)/(legendFont*.62))),'wrap').split('\n'));
    const rowStep=legendFont+5;
    if(showLegend&&placement==='top')panelTop+=22+rowStep*(Math.max(...legendLines.map(lines=>lines.length))-1);
    const yBounds=options.formatting?.axisBounds?.y??[];
    const yMin=yBounds[0]??0;
    if(shared)peak=sharedPeak;
    const yMax=yBounds[1]??Math.max(Number.isFinite(peak)?peak*1.08:0,yMin+Math.max(1,Math.abs(yMin))*.01,peak?0:1);
    const bottom=panelTop+h;
    const y=value=>bottom-h*Math.max(-100,Math.min(100,(value-yMin)/(yMax-yMin||1)));
    const id=clipId(),clip=s('clipPath',{id});clip.append(rect(x0,panelTop,w,h));
    svg.append(clip,rect(x0,panelTop,w,h,{fill:theme.plot_bgcolor,stroke:theme.xaxis.gridcolor}));
    const chart=s('g',{'clip-path':'url(#'+id+')','data-capability-histogram':period.key,
      'data-bin-count':bins,'data-x-min':min,'data-x-max':max,'data-y-min':yMin,'data-y-max':yMax});svg.append(chart);
    for(const value of numericTicks(min,max,w,adaptive.xStep)){
      if(options.formatting?.verticalGrid??options.grid)chart.append(line(x(value),panelTop,x(value),bottom,{stroke:theme.xaxis.gridcolor}));
      if(adaptive.labels!=='hide')svg.append(text(x(value),bottom+18,tickText(value,adaptive,number),{'text-anchor':'middle','font-size':adaptive.tickFontSize??font-1}));
    }
    if(yMax>yMin)for(const value of numericTicks(yMin,yMax,h,adaptive.yStep,true)){
      if(options.formatting?.horizontalGrid??options.grid)chart.append(line(x0,y(value),x0+w,y(value),{stroke:theme.yaxis.gridcolor}));
      if(adaptive.labels!=='hide')svg.append(text(x0-6,y(value)+4,tickText(value,adaptive,number),{'text-anchor':'end','font-size':adaptive.tickFontSize??font-1}));
    }
    if(settings.bars)counts.forEach((count,index)=>{
      if(!count)return;
      const start=matrixValue(index/bins,view),end=matrixValue((index+1)/bins,view);
      const caption=number(start)+' to '+number(end)+' · '+count+(acrossColumns?' measurements':' rows');
      const drillId=register(period,caption,value=>value>=min&&value<=max&&binIndex(value)===index);
      const barY=y(count*barFactor);
      const bar=rect(x(start)+.5,barY,Math.max(0,w/bins-1),Math.max(0,bottom-barY),
        {fill:colors.bars,'fill-opacity':settings.barOpacity,stroke:colors.bars,tabindex:0,role:'button','aria-label':caption,'data-capability-drill':drillId});
      bar.append(s('title',{},caption));chart.append(bar);
    });
    const {lsl,usl,target}=period.approved.spec;
    if(settings.tails){
      const points=curves.find(curve=>curve.key==='overall')?.points??curves[0]?.points??[];
      for(const tail of [lsl===null?[]:points.filter(([value])=>value<lsl),usl===null?[]:points.filter(([value])=>value>usl)]){
        const selected=tail.filter(([,value])=>value!==null);
        if(selected.length>1)chart.append(s('polygon',{points:[[x(selected[0][0]),bottom],...selected.map(([v,p])=>[x(v),y(p)]),
          [x(selected.at(-1)[0]),bottom]].map(pair=>pair.join(',')).join(' '),fill:colors.spec,'fill-opacity':settings.tailOpacity}));
      }
    }
    for(const {key,points} of curves){
      let path='',draw=false;
      for(const [value,density] of points){
        if(density===null){draw=false;continue;}
        path+=(draw?' L':' M')+x(value)+' '+y(density);draw=true;
      }
      chart.append(s('path',{d:path,fill:'none',stroke:colors[key],...capabilityStroke(settings,key)}));
    }
    for(const [key,value,label,color] of [['lsl',lsl,'LSL',colors.spec],['target',target,'Target',colors.target],['usl',usl,'USL',colors.spec]]){
      if(!settings[key]||value===null||value<min||value>max)continue;
      chart.append(line(x(value),panelTop,x(value),bottom,{stroke:color,...capabilityStroke(settings,'spec')}));
      svg.append(text(x(value),panelTop-6,label,{'text-anchor':'middle',fill:color}));
    }
    if(settings.scenarioGuides&&period.scenario){
      for(const [key,label] of [['lsl','What-if LSL'],['target','What-if target'],['usl','What-if USL']]){
        const value=period.scenario.spec[key];
        if(value===null||value<min||value>max||value===period.approved.spec[key]&&settings[key])continue;
        const color=key==='target'?colors.scenarioTarget:colors.scenario;
        const guide=line(x(value),panelTop,x(value),bottom,{stroke:color,...capabilityStroke(settings,'scenario')});
        guide.append(s('title',{},label+' · '+number(value)));chart.append(guide);
      }
    }
    svg.append(text(x0+w/2,bottom+40,options.horizontalLabel||result.measurement+(result.unit?' ('+result.unit+')':''),{'text-anchor':'middle'}));
    svg.append(text(x0-48,panelTop+h/2,options.verticalLabel||{count:'Count',percent:'Percentage',density:'Density'}[settings.scale],
      {transform:'rotate(-90 '+(x0-48)+' '+(panelTop+h/2)+')','text-anchor':'middle'}));
    let foot=bottom+40;
    if(showLegend){
      const legend=s('g',{'data-chart-legend':''});svg.append(legend);
      const vertical=stacked||placement==='right';
      let row=placement==='right'?panelTop+12:placement==='top'?
        panelTop-23-rowStep*(Math.max(...legendLines.map(lines=>lines.length))-1):bottom+58;
      entries.forEach(({key,label},i)=>{
        const lx=placement==='right'?x0+w+12:vertical?x0:x0+i*entryWidth;
        const entry=s('g',{'data-capability-fit-legend':key,'aria-label':label});
        entry.append(s('title',{},label),line(lx,row,lx+20,row,{stroke:colors[key],...capabilityStroke(settings,key)}));
        for(const [j,caption] of legendLines[i].entries())
          entry.append(text(lx+26,row+4+j*rowStep,caption,{'font-size':legendFont}));
        legend.append(entry);
        if(placement==='bottom')foot=Math.max(foot,row+4+(legendLines[i].length-1)*rowStep);
        if(vertical)row+=legendLines[i].length*rowStep;
      });
    }
    return foot;
  }

  function diagnosticData(period){
    if(!period.n||!settings.stability&&!settings.probability)return {};
    const sorted=Float64Array.from(period.values).sort();
    let median=sorted[(sorted.length-1)>>1]/2+sorted[sorted.length>>1]/2;
    const run=[];
    if(settings.stability){
      let values=period.values,rows=period.rows;
      if(acrossColumns){
        values=[];rows=[];
        for(let i=0;i<period.n;){
          const row=period.rows[i],start=i;
          let mean=0;
          while(i<period.n&&period.rows[i]===row){
            mean+=(period.values[i]-mean)/(i-start+1);i++;
          }
          if(Number.isFinite(mean)){rows.push(row);values.push(mean);}
        }
        const means=Float64Array.from(values).sort();
        median=means[(means.length-1)>>1]/2+means[means.length>>1]/2;
      }
      const stride=Math.max(1,Math.ceil(values.length/400));
      for(let start=0;start<values.length;start+=stride){
        let low=start,high=start;
        for(let i=start+1;i<Math.min(start+stride,values.length);i++){
          if(values[i]<values[low])low=i;
          if(values[i]>values[high])high=i;
        }
        for(const i of low===high?[low]:[Math.min(low,high),Math.max(low,high)])run.push([rows[i],values[i]]);
      }
    }
    const model=period.probabilityModel??period.models.overall,qq=[],pp=settings.probabilityView==='pp';
    const paper=settings.probabilityView==='probability';
    let band=null;
    if(settings.probability&&model&&period.n>1){
      const size=Math.min(320,period.n);
      if(settings.probabilityBand){
        const wantsFitted=settings.probabilityBandType==='fitted'||
          settings.probabilityBandType==='auto'&&!model.historical;
        const percentileBand=wantsFitted?(model.id==='weibull'?weibullPercentileBand(model,period.values,period.rows):
          period.percentileEnvelope):null;
        const rowMargin=wantsFitted?0:qqRowMargin(period.rows,period.diagnosticGroupSquares);
        const fittedNote=model.id==='weibull'?(percentileBand?.clustered?'Pointwise · accounts for dependence within rows':
          'Pointwise · accounts for fitted parameter uncertainty'):
          (percentileBand?.method==='likelihood'?'Pointwise · fitted likelihood and percentile variance'+
            (percentileBand.thresholdConditional?' · threshold held fixed':''):
            percentileBand?.grouped?'Pointwise · subgroup bootstrap':'Pointwise · fitted-model bootstrap');
        const fittedPoints=percentileBand?.points??[];
        band={points:paper?fittedPoints.map(point=>({...point,x:point.probability??modelCdf(model,point.x)})):fittedPoints,
          label:wantsFitted?fittedBandLabel(model):referenceBandLabel,
          type:wantsFitted?'fitted':'reference',reason:percentileBand?.reason,
          note:wantsFitted?fittedNote:
            (rowMargin?(acrossColumns?'Fixed model · allows dependence within rows':'Fixed model · allows dependence within subgroups'):
              'Fixed model · assumes independent observations'),
          limits:wantsFitted?percentileBand?.limits:(_probability,rank)=>qqLimits(model,rank,period.n,rowMargin)};
      }
      for(let i=0;i<size;i++){
        const rank=Math.round(i*(period.n-1)/(size-1));
        const probability=distributionRankPosition(rank,rank+1,period.n),expected=modelQuantile(model,probability);
        if(!Number.isFinite(expected))continue;
        const observed=sorted[rank];
        if(pp){
          const fitted=modelCdf(model,observed);
          if(Number.isFinite(fitted))qq.push([fitted,probability]);
        }else if(paper){
          if(!Number.isNaN(probabilityX(model,observed)))qq.push([observed,probability]);
        }else qq.push([expected,observed]);
        if(band?.limits){
          try{
            const limits=band.limits(probability,rank);
            if(Number.isNaN(limits.lo)||Number.isNaN(limits.hi)||limits.lo>limits.hi)band=null;
            else band.points.push({x:paper?probability:expected,...limits});
          }catch(error){
            if(!(error instanceof RangeError))throw error;
            band=null;
          }
        }
      }
    }
    if(paper&&band){
      band.points=band.points.map(({x,lo,hi,...edge})=>({x,lo,hi,
        lowerAtSupport:edge.lowerAtSupport||!Number.isFinite(probabilityX(model,lo)),
        upperAtSupport:edge.upperAtSupport||!Number.isFinite(probabilityX(model,hi))}));
    }else if(pp&&band){
      band.points=band.points.map(({x,lo,hi})=>({x:modelCdf(model,x),lo:lo===-Infinity?0:modelCdf(model,lo),hi:hi===Infinity?1:modelCdf(model,hi)}))
        .filter(({x,lo,hi})=>[x,lo,hi].every(Number.isFinite));
    }
    return {median,run,qq,band,model};
  }
  const diagnostics=result.periods.map(diagnosticData);
  function diagnosticPlot(y,caption,points,xLabel,yLabel,{qq=false,pp=false,paperModel,center,connect=false,band=null}={}){
    svg.append(text(margin,y,caption,{'font-size':font+1,'font-weight':700}));
    if(!points?.length){
      svg.append(text(margin,y+lineHeight,'Unavailable for these observations.'));
      return y+lineHeight*2;
    }
    const x0=74,top=y+16,w=width-x0-margin,h=165,bottom=top+h;
    const xs=points.map(([x])=>x),ys=points.map(([,value])=>value);
    // Bounds at the edge of the model support can be far from the observed data.
    // Keep both axes comparable and let the shaded envelope extend to the plot edge.
    const bounds=band?.points.flatMap(({lo,hi,lowerAtSupport,upperAtSupport})=>
      [lowerAtSupport?null:lo,upperAtSupport?null:hi]).filter(Number.isFinite)??[];
    const paperX=value=>probabilityX(paperModel,value);
    const paperY=value=>probabilityScore(paperModel,value);
    const paperMinimum=paperModel?modelQuantile(paperModel,Math.min(.25,...ys)):null;
    const paperMaximum=paperModel?modelQuantile(paperModel,Math.max(.75,...ys)):null;
    const internalX=paperModel?xs.filter(x=>Number.isFinite(paperX(x))):xs;
    const xDomain=paperModel?matrixDomain(Math.min(paperMinimum,...internalX,...bounds),Math.max(paperMaximum,...internalX,...bounds)):
      pp?matrixDomain(0,1):qq?matrixDomain(Math.min(...xs,...ys,...bounds),Math.max(...xs,...ys,...bounds)):
      matrixDomain(xs[0],xs.at(-1));
    const yDomain=paperModel?matrixDomain(Math.min(.25,...ys),Math.max(.75,...ys)):
      qq?xDomain:matrixDomain(Math.min(...ys),Math.max(...ys));
    const [xLow,xHigh]=[matrixValue(0,xDomain),matrixValue(1,xDomain)];
    const [yLow,yHigh]=[matrixValue(0,yDomain),matrixValue(1,yDomain)];
    const scalePosition=(value,low,high,transform)=>{
      const left=transform(low),right=transform(high);
      return right>left?(transform(value)-left)/(right-left):.5;
    };
    const px=value=>paperModel&&paperX(value)===-Infinity?x0:
      x0+w*(paperModel?scalePosition(value,xLow,xHigh,paperX):matrixPosition(value,xDomain));
    const py=value=>bottom-h*(paperModel?scalePosition(value,yLow,yHigh,paperY):matrixPosition(value,yDomain));
    svg.append(rect(x0,top,w,h,{fill:theme.plot_bgcolor,stroke:theme.xaxis.gridcolor}));
    let clippedBand=false;
    if(band?.points.length>1){
      const boundary=value=>value===-Infinity?bottom:value===Infinity?top:py(value);
      const edge=(x,value)=>pp?[px(value),py(x)]:[px(x),boundary(value)];
      const vertices=paperModel?[
        ...band.points.map(({x,hi,upperAtSupport})=>[upperAtSupport?x0+w:px(hi),py(x)]),
        ...band.points.slice().reverse().map(({x,lo,lowerAtSupport})=>[lowerAtSupport?x0:px(lo),py(x)]),
      ]:[...band.points.map(({x,hi})=>edge(x,hi)),...band.points.slice().reverse().map(({x,lo})=>edge(x,lo))];
      clippedBand=paperModel?band.points.some(({lo,hi,lowerAtSupport,upperAtSupport})=>
        lowerAtSupport||upperAtSupport||lo<xLow||hi>xHigh):band.points.some(({lo,hi})=>lo<yLow||hi>yHigh);
      const id=clipId(),clip=s('clipPath',{id});
      clip.append(rect(x0,top,w,h));
      svg.append(clip);
      const envelope=s('polygon',{points:vertices.map(pair=>pair.join(',')).join(' '),fill:colors.overall,
        'clip-path':'url(#'+id+')','fill-opacity':.20,'data-capability-qq-band':'95','data-qq-band-type':band.type,'aria-label':band.label});
      envelope.append(s('title',{},band.label+' · '+band.note));
      svg.append(envelope);
    }
    const percent=value=>number(value*100)+'%';
    const tick=pp?percent:number,ytick=paperModel?percent:tick;
    const xTicks=paperModel&&probabilityUsesLogX(paperModel)?numericTicks(paperX(xLow),paperX(xHigh),w)
      .map(value=>Math.exp(value)+(paperModel.parameters.threshold??0)):numericTicks(xLow,xHigh,w);
    for(const value of xTicks){
      if(!qq&&!Number.isInteger(value))continue;
      svg.append(text(px(value),bottom+16,tick(value),{'text-anchor':'middle','font-size':font-1}));
    }
    const yTicks=paperModel?[.01,.05,.1,.25,.5,.75,.9,.95,.99].filter(p=>p>=yLow&&p<=yHigh):
      numericTicks(yLow,yHigh,h,null,true);
    for(const value of yTicks)
      svg.append(text(x0-6,py(value)+3,ytick(value),{'text-anchor':'end','font-size':font-1}));
    if(paperModel){
      const guide=[...new Set([...points.map(([,p])=>p),...yTicks])].sort((a,b)=>a-b)
        .map(p=>[modelQuantile(paperModel,p),p]).filter(([value])=>value>=xLow&&value<=xHigh);
      if(guide.length>1)svg.append(s('polyline',{points:guide.map(([x,p])=>px(x)+','+py(p)).join(' '),
        fill:'none',stroke:theme.font.color,'stroke-dasharray':'5 4'}));
    }else if(qq||Number.isFinite(center)){
      const start=matrixValue(0,xDomain),end=matrixValue(1,xDomain);
      svg.append(line(px(start),py(qq?start:center),px(end),py(qq?end:center),
        {stroke:theme.font.color,'stroke-dasharray':'5 4'}));
    }
    if(connect){
      const path=points.map(([x,value],i)=>(i&&x===points[i-1][0]+1?'L':'M')+px(x)+' '+py(value)).join(' ');
      svg.append(s('path',{d:path,fill:'none',stroke:colors.overall}));
    }
    for(const [x,value] of points){
      const boundary=paperModel&&paperX(x)===-Infinity;
      const point=s('circle',{cx:px(x),cy:py(value),r:2.5,fill:colors.overall,...(boundary?{'data-probability-boundary':''}:{})});
      point.append(s('title',{},xLabel+' '+tick(x)+' · '+yLabel+' '+ytick(value)+
        (boundary?' · At the logarithmic threshold':'')));svg.append(point);
    }
    svg.append(text(x0+w/2,bottom+35,xLabel,{'text-anchor':'middle'}),
      text(18,top+h/2,yLabel,{'text-anchor':'middle',transform:'rotate(-90 18 '+(top+h/2)+')'}));
    if(qq&&settings.probabilityBand){
      const visible=band?.points.length>1;
      const note=visible?band.note:band?.reason;
      const caption=visible?band.label:'95% band unavailable';
      const fontSize=font-1;
      const budget=Math.max(18,Math.floor(w/(fontSize*.62)));
      const lines=[...chartLabel(caption,budget,'wrap').split('\n'),
        ...(note?chartLabel(note,budget,'wrap').split('\n'):[])];
      if(clippedBand)lines.push(...chartLabel('Shading extends beyond the displayed range',budget,'wrap').split('\n'));
      for(const [i,value] of lines.entries())svg.append(text(x0,bottom+53+i*(fontSize+4),value,{'font-size':fontSize}));
      return bottom+66+(lines.length-1)*(fontSize+4);

    }
    return bottom+62;
  }
  for(const period of result.periods){
    for(const [label,entry] of [['Approved',period.approved],['What-if',period.scenario]]){
      if(!entry)continue;
      const {lsl,usl}=entry.spec;
      for(const [side,limit,predicate] of [['Below LSL',lsl,value=>value<lsl],['Above USL',usl,value=>value>usl]]){
        if(limit===null)continue;
        const index=register(period,label+' · '+side,predicate,periodLabel(period)+' · '+label+' · '+side);
        const button=el('button',drilldowns[index].buttonLabel);button.type='button';
        button.addEventListener('click',()=>openRows(index));rowActions.append(button);
      }
    }
  }
  const defectDrills=drilldowns.length;
  function drawReport(){
    const paper=rect(0,0,width,0,{fill:theme.paper_bgcolor});
    svg.replaceChildren(paper);
    drilldowns.length=defectDrills;
    copied.length=0;
    function reportText(value,y,size,bold=false){
      if(!bold)copied.push({type:'text',text:value});
      const count=Math.max(20,Math.floor((width-2*margin)/(size*.6)));
      const chunks=[];
      for(const part of value.split(' ')){
        if(chunks.length&&chunks.at(-1).length+part.length+1<=count)chunks[chunks.length-1]+=' '+part;
        else for(let i=0;i<part.length;i+=count)chunks.push(part.slice(i,i+count));
      }
      for(const [i,chunk] of chunks.entries())
        svg.append(text(margin,y+i*(size+4),chunk,{'font-size':size,...(bold?{'font-weight':700}:{})}));
      return y+chunks.length*(size+4);
    }
    const headerEnd=reportText(title,32,font+7,true);
    const observation=acrossColumns?'measurements':'rows';
    const stage=request.options.indexNaming==='aiag-vda'?' · AIAG/VDA '+CAPABILITY_STAGES[request.options.processStage]:'';
    let nextY=reportText(description+stage+' · '+number(sigmaMultiple)+' × σ tolerance · '+result.excluded+' ineligible '+observation+
      ' · '+result.otherPeriod+' '+observation+' outside selected periods',headerEnd,font);
    if(acrossColumns)nextY=reportText('Subgroup columns · '+result.measurementColumns.map(({name})=>name).join(', '),nextY,font);
    nextY+=12;
    for(const [index,period] of result.periods.entries()){
      svg.append(text(margin,nextY,periodLabel(period),{'font-weight':700,'font-size':font+3}));
      copied.push({type:'heading',text:periodLabel(period)});
      nextY+=28;
      if(settings.layout==='dashboard'){
        const gauges=[];
        if(settings.pGauge)gauges.push([labels.centered,period.approved.overall?.centered,settings.benchmark]);
        if(settings.cGauge&&mode!=='nonnormal')gauges.push(['Cpk',period.approved.potential?.centered,settings.benchmark]);
        if(settings.zGauge)gauges.push([labels.zBench,period.approved.overall?.zBench,sigmaMultiple/2*settings.benchmark]);
        gauges.forEach(([label,value,target],i)=>drawGauge(compact?margin:margin+i*325,compact?nextY+i*58:nextY,label,value,target));
        if(gauges.length)nextY+=58*(compact?gauges.length:1);
      }
      const report=reportRows(period,mode,unit,labels,fitSourceLabel(request.options));
      const plotWidth=compact?width-102:settings.process||settings.indices?635:870;
      const histogramEnd=histogram(period,histograms[index],compact?74:86,nextY+12,plotWidth,compact?230:300);
      let cardEnd=compact?Math.max(nextY+340,histogramEnd+18):nextY+4;
      const cardX=compact?margin:756,cardColumns=[0,compact?Math.floor(width*.53):134];
      if(settings.process)cardEnd=drawTable(cardX,cardEnd,'Process data',report.process,cardColumns)+9;
      if(settings.indices)cardEnd=drawTable(cardX,cardEnd,'Capability indices',report.indices,cardColumns)+9;
      nextY=Math.max(cardEnd,histogramEnd+18,nextY+(compact?340:390));
      if(settings.performance)nextY=drawTable(margin,nextY,'Defect performance',
        mode==='nonnormal'?report.performance.map(row=>row.slice(0,4)):report.performance,
        [0,150,320,490,700],['Region','Observed count','Observed '+unit,'Expected overall '+unit,
          ...(mode==='nonnormal'?[]:['Expected '+indexName(mode)+' '+unit])]);
      if(settings.confidence||settings.fittedConfidence&&period.fittedIntervalStatus){
        for(const [name,method,[low,high],intervalUnit] of confidenceRows(period,unit,labels,settings)){
          const bounds=confidenceSide==='lower'?'lower bound '+number(low):
            confidenceSide==='upper'?'upper bound '+number(high):'interval '+number(low)+'–'+number(high);
          nextY=reportText(name+' · '+number(confidenceLevel)+'% '+method+' '+bounds+(intervalUnit?' '+intervalUnit:'')+
            (method==='Wilson'?' (assumes independent observations)':method==='chi-square'?' (normal variance model)':''),nextY,font);
        }
      }
      if(settings.fittedConfidence&&period.fittedIntervalStatus){
        const {reason,replicates,usable}=period.fittedIntervalStatus;
        if(usable!==undefined)nextY=reportText('Fitted intervals · '+usable+' of '+replicates+
          ' valid refits · conditional on the selected distribution',nextY,font);
        if(reason)nextY=reportText('Fitted intervals · '+reason,nextY,font);
      }
      if(settings.targetTest&&period.targetTest){
        nextY=reportText('Mean versus target · difference '+number(period.targetTest.difference)+
          (period.targetTest.p===null?'':' · two-sided t-test p = '+number(period.targetTest.p)+' (assumes independent observations)'),nextY,font);
      }
      for(const warning of period.warnings)nextY=reportText(warning,nextY,font);
      nextY+=26;
      const {run,median,qq,band,model}=diagnostics[index];
      if(settings.stability)nextY=diagnosticPlot(nextY,acrossColumns?'Process stability · subgroup means (median guide)':
        'Process stability · run chart (median guide)',run,'Source row',acrossColumns?'Subgroup mean':result.measurement,{center:median,connect:true});
      if(settings.probability){
        const pp=settings.probabilityView==='pp',paper=settings.probabilityView==='probability';
        const title='Probability plot'+(paper?'':' ('+(pp?'P–P':'Q–Q')+')')+' · '+modelName(period.models.overall);
        nextY=diagnosticPlot(nextY,title,qq,paper?result.measurement:pp?'Fitted probability':'Fitted quantile',
          paper?'Cumulative probability':pp?'Empirical probability':'Observed quantile',{qq:true,pp,band,paperModel:paper?model:null});
      }
    }
    const comparisonTitle=[result.periods.length>1?'Prior vs. Current':'',request.options.scenario?'What-if':''].filter(Boolean).join(' and ');
    if(settings.comparison&&comparisonTitle)
      nextY=drawTable(margin,nextY,comparisonTitle,comparisonRows(result.periods,unit,mode),
        mode==='nonnormal'?[0,160,264,334,405,475,621,768]:[0,160,264,334,405,475,541,621,768],comparisonHeadings(unit,labels,mode));
    if(settings.comparison&&result.periods.length===2&&unit==='%')
      nextY=reportText('Current − Prior defect changes are in percentage points.',nextY,font);
    if(settings.comparison&&result.periods.length===2)
      nextY=drawTable(margin,nextY+12,'Process center and variation',processComparison(result.periods,mode),
        [0,190,360,530],['Period','Mean','Overall SD',indexName(mode)+' SD']);
    const height=nextY+20;
    paper.setAttribute('height',height);
    svg.setAttribute('width',width);svg.setAttribute('height',height);svg.setAttribute('viewBox','0 0 '+width+' '+height);
    svg.dataset.capabilityLayout=compact?'stacked':'wide';
  }
  describeDrawing(frame,copied);frame.append(svg);
  const root=el('section');root.className='pp-capability-result';root.append(frame,drill);
  if(mode==='nonnormal'&&settings.fitDetails){
    const fitReport=el('details');
    fitReport.append(el('summary',request.options.fitParameters?'Distribution fit details':'Distribution fit ranking (AICc)'));
    for(const period of result.periods){
      const fitList=el('ol');
      for(const fit of period.rankings)fitList.append(el('li',modelName(fit)+' · '+(fit.reason??
        (fit.historical?'Specified parameters':'AICc '+number(fit.aicc))+' · AD '+number(fit.ad))));
      fitReport.append(el('h4',periodLabel(period)),fitList);
      if(period.diagnostics)fitReport.append(el('p',period.diagnostics.reason??
        'Selected fit · bootstrap Anderson–Darling p = '+number(period.diagnostics.pValue)));
    }
    root.append(fitReport);
  }
  if(mode==='nonnormal'&&onStore){
    const storage=el('details'),submit=el('button','Save capability statistics to worksheet'),status=el('p');
    storage.append(el('summary','Worksheet storage'));submit.type='button';status.setAttribute('role','status');
    const choices=Object.entries(CAPABILITY_STORAGE_GROUPS)
      .filter(([key])=>key!=='fittedConfidence'||request.options.fittedIndexIntervals).map(([key,name])=>{
      const entry=el('div'),label=el('label'),checkbox=el('input');
      checkbox.type='checkbox';checkbox.checked=key!=='confidence'&&key!=='fittedConfidence';
      label.append(checkbox,document.createTextNode(' '+name));entry.append(label);storage.append(entry);
      return [key,checkbox];
    });
    submit.addEventListener('click',async()=>{
      const selected=choices.filter(([,control])=>control.checked).map(([key])=>key);
      if(!selected.length){status.textContent='Select at least one group of statistics.';return;}
      submit.disabled=true;status.textContent='Saving capability statistics…';
      try{await onStore(selected);status.textContent='Capability statistics saved to a new worksheet.';}
      catch(error){status.textContent=error.message;}
      finally{submit.disabled=false;}
    });
    storage.append(submit,status);root.append(storage);
  }
  host.append(root);
  let rows=[],page=0;
  function showRows(){
    rowTable.replaceChildren();
    const header=rowTable.createTHead().insertRow();
    const labels=acrossColumns?['Source row','Measurement column','Value']:['Source row',result.measurement];
    for(const label of labels){const cell=el('th',label);cell.scope='col';header.append(cell);}
    const body=rowTable.createTBody();
    for(const [row,value,column] of rows.slice(page*50,page*50+50)){
      const item=body.insertRow(),source=item.insertCell();
      if(column)item.insertCell().textContent=column.name;
      item.insertCell().textContent=String(value);
      if(onWorksheetRow){
        const button=el('button',String(row));button.type='button';
        button.setAttribute('aria-label','Go to worksheet row '+row+(column?' · '+column.name:''));
        button.addEventListener('click',()=>onWorksheetRow(column?{...request.source,columnId:column.id}:request.source,row));
        source.append(button);
      }else source.textContent=row;
    }
    pager.querySelector('button').disabled=page===0;
    pager.querySelector('button:last-child').disabled=(page+1)*50>=rows.length;
    pager.querySelector('span').textContent=rows.length?' Rows '+(page*50+1)+'–'+Math.min((page+1)*50,rows.length)+' of '+rows.length+' ':' No matching rows ';
  }
  for(const [label,step] of [['Previous rows',-1],['Next rows',1]]){
    const button=el('button',label);button.type='button';
    button.addEventListener('click',()=>{page+=step;showRows();});pager.append(button);
    if(step<0)pager.append(el('span'));
  }
  function openRows(index){
    const {period,description,matches}=drilldowns[index];rows=[];page=0;
    period.values.forEach((value,i)=>{
      if(matches(value))rows.push([period.rows[i],value,result.measurementColumns?.[period.measurementIndices?.[i]]]);
    });
    rowStatus.textContent=periodLabel(period)+' · '+description+' · worksheet version '+request.source.version;
    drill.open=true;showRows();drillSummary.focus();
  }
  function drillEvent(event){
    const target=event.target.closest?.('[data-capability-drill]');
    if(!target||event.type==='keydown'&&!['Enter',' '].includes(event.key))return;
    event.preventDefault();openRows(Number(target.dataset.capabilityDrill));
  }
  svg.addEventListener('click',drillEvent);svg.addEventListener('keydown',drillEvent);
  const resize=()=>{
    const available=Math.max(360,Math.min(1000,Math.floor(host.clientWidth||1000)));
    if(available===width)return;
    width=available;compact=width<980;
    position=legendPosition(options,width,2);
    if(width<540||mode==='nonnormal'&&adaptive.legendPosition==null)position='bottom';
    else if(compact&&position==='right')position='top';
    drawReport();
  };
  const stop=observeChartSize(host,resize);resize();
  return {
    dispose(){stop();root.remove();},
    async image(format){
      const output=svg.cloneNode(true);
      for(const bar of output.querySelectorAll('[data-capability-drill]')){bar.removeAttribute('tabindex');bar.removeAttribute('role');}
      const dimensions=imageDimensions(Number(svg.getAttribute('width')),Number(svg.getAttribute('height')),
        format==='svg'?{}:adaptive,format!=='svg');
      output.setAttribute('width',dimensions.width);output.setAttribute('height',dimensions.height);
      return renderSvgImage(document,svgDataUrl(document,output),format,dimensions.width,dimensions.height,adaptive.exportBackground);
    },
  };
}
