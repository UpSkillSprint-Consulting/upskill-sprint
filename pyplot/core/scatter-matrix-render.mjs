import {MATRIX_DEFAULTS} from './scatter-matrix-format.mjs';
import {MATRIX_DENSITY_CELLS,MATRIX_HISTOGRAM_BINS,matrixDomain,matrixPosition,matrixValue} from './scatter-matrix.mjs';
import {DENSITY_RUG_LIMIT,gaussianDensityPoints} from './density-kernel.mjs';
import {createPlotlyThemeTemplate} from './plotly-theme-adapter.mjs';
import {correlationCsv,renderCorrelationSummary} from './correlation-render.mjs';
import {sizeMatrixSvg} from './chart-sizing.mjs';
import {adaptiveFormat,legendEntries,numericTicks,pointDisplay,svgLabel,svgLegendSpace,tickText} from './adaptive-chart-format.mjs';
import {addSvgSeriesKey} from './chart-image-export.mjs';

const NS='http://www.w3.org/2000/svg';
const axisNumber=value=>String(Number(value.toPrecision(4)));
const pLabel=(p,r)=>p===null?'—':p===0&&Math.abs(r)<1?'<1e-320':String(Number(p.toPrecision(5)));
const stars=p=>p===null?'':p<.001?'***':p<.01?'**':p<.05?'*':'';
const coord=value=>Number(value.toFixed(2));
let matrixInstance=0;

const combinations={
  'box-violin':['violin','box'],'box-histogram':['histogram','box'],'box-density':['density','box'],
  'box-ecdf':['ecdf','box'],'box-normal':['normal','box'],'violin-histogram':['histogram','violin'],
  'density-rug':['density','rug'],
};
const distributionTypes=['density','histogram','both','normal'];

function matrixMarker(x,y,r,symbol){
  const start='M'+coord(x-r)+' '+coord(y),d=2*r;
  switch(symbol){
    case 'square':return 'M'+coord(x-r)+' '+coord(y-r)+'h'+d+'v'+d+'h-'+d+'Z';
    case 'diamond':return start+'l'+r+' '+(-r)+' '+r+' '+r+' '+(-r)+' '+r+'Z';
    case 'cross':return start+'h'+d+'M'+coord(x)+' '+coord(y-r)+'v'+d;
    case 'x':return 'M'+coord(x-r)+' '+coord(y-r)+'l'+d+' '+d+'m-'+d+' 0l'+d+' -'+d;
    case 'triangle-up':return 'M'+coord(x)+' '+coord(y-r)+'l'+r+' '+d+'h-'+d+'Z';
    case 'triangle-down':return 'M'+coord(x)+' '+coord(y+r)+'l'+r+' -'+d+'h-'+d+'Z';
    default:return start+'a'+r+' '+r+' 0 1 0 '+d+' 0a'+r+' '+r+' 0 1 0 -'+d+' 0';
  }
}

function normalCurve(fit,domain,range,binCount,observations){
  if(!fit)return [];
  const {mean,deviation}=fit;
  const scale=Math.max(domain.scale,deviation);
  const meanScaled=mean/scale,deviationScaled=deviation/scale;
  const z=value=>{
    const offset=value-mean;
    return Number.isFinite(offset)?offset/deviation:(value/scale-meanScaled)/deviationScaled;
  };
  const low=Math.max(-8,z(range[0])),high=Math.min(8,z(range[1]));
  if(!(high>low))return [];
  // Convert the probability density into expected bin height on the selected histogram scale.
  const relativeWidth=(domain.max-domain.min)/binCount*(domain.scale/scale)/deviationScaled;
  const peak=(relativeWidth/Math.sqrt(2*Math.PI))*observations;
  if(!Number.isFinite(peak))return [];
  const offsets=Array.from({length:161},(_,i)=>low+(high-low)*i/160);
  if(low<0&&high>0)offsets.push(0);
  let previous=range[0];
  const interior=offsets.sort((a,b)=>a-b).flatMap(offset=>{
    const value=mean+offset*deviation;
    const x=Number.isFinite(value)?value:scale*(meanScaled+offset*deviationScaled);
    if(!Number.isFinite(x)||x<=previous||x>=range[1])return [];
    previous=x;
    return [[x,Math.exp(-.5*offset*offset)*peak]];
  });
  return [[range[0],Math.exp(-.5*z(range[0])**2)*peak],...interior,[range[1],Math.exp(-.5*z(range[1])**2)*peak]];
}

function distribution(counts,model,fit,domain,range,type,settings){
  const n=counts.reduce((sum,count)=>sum+count,0);
  if(!n)return {bins:[],curve:[]};
  const width=MATRIX_HISTOGRAM_BINS/settings.bins;
  const countScale=settings.histogramScale==='percent'?100/n:1;
  const bins=type==='density'?[]:Array.from({length:settings.bins},(_,i)=>{
    const start=matrixValue(i/settings.bins,domain),end=matrixValue((i+1)/settings.bins,domain);
    const value=counts.subarray(i*width,(i+1)*width).reduce((sum,count)=>sum+count,0)*countScale;
    return {start,end,value:start<range[1]&&end>range[0]?value:0};
  });
  const binWidth=(domain.max-domain.min)/settings.bins;
  const curve=type==='histogram'?[]:type==='normal'?
    normalCurve(fit,domain,range,settings.bins,n*countScale):Array.from(gaussianDensityPoints(model,settings.smoothing,{range,pointBudget:320}),
    ([x,y])=>[x,type==='density'?y:y*domain.scale*binWidth*(n*countScale)])
    .filter(([,value])=>Number.isFinite(value));
  return {bins,curve};
}

function fitsFor(pair,reverse,settings){
  const fits=reverse?pair.reverse:pair.forward;
  return settings.fitScope==='group'&&fits.groups?fits.groups:fits.all;
}

function* visibleBands(fit,mode){
  if(!fit.intervals||mode==='none')return;
  const {x,confidence,prediction}=fit.intervals;
  if(prediction&&(mode==='both'||mode==='prediction'))yield {kind:'prediction',x,...prediction};
  if(confidence&&(mode==='both'||mode==='confidence'))yield {kind:'confidence',x,...confidence};
}

function fitBandRanges(pairs,domains,manual,variables,settings){
  const limits=domains.map(domain=>[matrixValue(0,domain),matrixValue(1,domain)]);
  const panels=[];
  for(let i=0;i<variables.length;i++)for(let j=0;j<variables.length;j++){
    if(i===j||(i<j?settings.upper:settings.lower)!=='fit')continue;
    const bands=fitsFor(pairs[Math.max(i,j)][Math.min(i,j)],i<j,settings)
      .flatMap(fit=>[...visibleBands(fit,settings.intervals)]);
    if(!bands.length)continue;
    const x=[Infinity,-Infinity],y=[Infinity,-Infinity];
    for(const band of bands){
      x[0]=Math.min(x[0],...band.x);x[1]=Math.max(x[1],...band.x);
      y[0]=Math.min(y[0],...band.lower);y[1]=Math.max(y[1],...band.upper);
    }
    panels.push({i,j,x,y});
    if(settings.includeFitBands){
      limits[j]=[Math.min(limits[j][0],x[0]),Math.max(limits[j][1],x[1])];
      limits[i]=[Math.min(limits[i][0],y[0]),Math.max(limits[i][1],y[1])];
    }
  }
  const ranges=variables.map(({id},i)=>{
    const axis=manual.get(id);
    return axis?.min!=null?[axis.min,axis.max]:limits[i];
  });
  const clipping=new Set(panels.filter(({i,j,x,y})=>
    x[0]<ranges[j][0]||x[1]>ranges[j][1]||y[0]<ranges[i][0]||y[1]>ranges[i][1]).map(({i,j})=>i*variables.length+j));
  return {ranges,clipping};
}

function correlationLabel(stat,settings){
  const {r,p,q,n}=stat,parts=[];
  if(settings.showR)parts.push(r===null?'r = —':'r = '+r.toFixed(settings.decimals)+(settings.significance==='stars'?stars(p):''));
  if(settings.significance==='p'||settings.significance==='q'){
    const adjusted=settings.significance==='q';
    parts.push((adjusted?'q ':'p ')+pLabel(adjusted?q:p,r));
  }else if(settings.significance==='stars'&&!settings.showR)parts.push(stars(p)||'—');
  if(settings.showN||r===null)parts.push('n = '+n);
  return parts;
}

function correlationProjection(data){
  const {variables,pairs,testedPairs}=data.result;
  return {request:data.request,result:{variables,testedPairs,matrix:variables.map((_,i)=>
    variables.map((_,j)=>i===j?{r:null,p:null,q:null,n:0}:pairs[Math.max(i,j)][Math.min(i,j)]))}};
}

export function scatterMatrixCsv(data,graph){
  return correlationCsv(correlationProjection(data),graph);
}

export function scatterMatrixSummary(document,data,graph,host){
  renderCorrelationSummary(document,correlationProjection(data),graph,host);
  const {groups,variables,pairs}=data.result;
  if(!data.request.options.categoryColumnId)return;
  const details=document.createElement('details'),summary=document.createElement('summary');
  summary.textContent='Per-group correlation pairs';
  const table=document.createElement('table'),head=table.createTHead().insertRow(),body=table.createTBody();
  table.createCaption().textContent='Pearson correlations within each group';
  for(const label of ['Variable 1','Variable 2','Group','Eligible pairs','Pearson r','Two-sided p','BH q']){
    const heading=document.createElement('th');heading.textContent=label;heading.scope='col';head.append(heading);
  }
  for(let i=0;i<variables.length;i++)for(let j=0;j<i;j++){
    pairs[i][j].withinGroups.forEach(({r,p,q,n},index)=>{
      const row=body.insertRow();
      for(const value of [variables[j].label,variables[i].label,groups[index].label,n,r?.toPrecision(6)??'—',pLabel(p,r),pLabel(q,r)])
        row.insertCell().textContent=value;
    });
  }
  details.append(summary,table);host.append(details);
}

export function renderScatterMatrix(document,host,data,options){
  const {variables,pairs,groups,domains,histogram,density,normalFits,boxes,ecdf,rugs,testedPairs,groupTestedPairs,eligibleRows,sourceRows,hoverLabels,hoverRows}=data.result;
  const settings={...MATRIX_DEFAULTS,...options.formatting?.scatterMatrix};
  const formatting=adaptiveFormat(options),labelMode=formatting.labels??'auto';
  const showTicks=settings.ticks&&labelMode!=='hide';
  const layout=createPlotlyThemeTemplate(options.presetId,options.overrides).layout;
  const typography=layout.font.color,paper=layout.paper_bgcolor,background=layout.plot_bgcolor;
  const horizontalGrid=options.formatting?.horizontalGrid??options.grid,verticalGrid=options.formatting?.verticalGrid??options.grid;
  const colorOverrides=new Map(settings.colors?.map(({key,color})=>[key,color]));
  const colors=groups.map(({key},i)=>colorOverrides.get(key)??layout.colorway[i%layout.colorway.length]);
  const manual=new Map(settings.axes?.map(axis=>[axis.id,axis]));
  const {ranges,clipping}=fitBandRanges(pairs,domains,manual,variables,settings);
  const axes=ranges.map(([min,max])=>matrixDomain(min,max));
  const scope=data.request.options.categoryColumnId?settings.correlationScope:'pooled';
  const stackedLabels=scope==='pooled'?0:groups.length+Number(scope==='both');
  const [diagonalPrimary,diagonalSecondary]=combinations[settings.diagonal]??[settings.diagonal];
  const groupLanes=[diagonalPrimary,diagonalSecondary].some(type=>type==='box'||type==='violin');
  const size=variables.length,cell=Math.max(settings.cellSize,16+14*stackedLabels,groupLanes?36+14*groups.length:0),gap=5,stride=cell+gap;
  const font=Math.max(9,Math.min(14,layout.font.size));
  const shorten=(text,limit)=>{const chars=Array.from(text);return chars.length<=limit?text:chars.slice(0,limit-1).join('')+'…';};
  const budget=Math.max(10,Math.floor((cell-14)/(font*.65)));
  const useKey=labelMode==='auto'&&(new Set(variables.map(({label})=>label)).size!==size||
    variables.some(({label})=>shorten(label,budget)!==label));
  const names=variables.map(({label},index)=>useKey?'V'+(index+1):label);
  const left=showTicks?83:38,span=size*stride-gap;
  const legend=svgLegendSpace(options,host.clientWidth||span,groups.length);
  const top=45+(options.title?26:0)+(options.horizontalLabel?18:0)+legend.top+(labelMode==='wrap'?font*2:0);
  const width=left+span+35+legend.right,height=Math.max(top+span+(showTicks?34:14),legend.right?groups.length*21+34+legend.titleHeight:0)+legend.bottom;
  const uid='scatter-matrix-'+(++matrixInstance);
  const node=(tag,attributes={},label)=>{
    const element=document.createElementNS(NS,tag);
    for(const [key,value] of Object.entries(attributes))element.setAttribute(key,String(value));
    if(label!==undefined)element.textContent=label;
    return element;
  };
  const text=(x,y,value,attributes={})=>node('text',{x,y,'text-anchor':'middle',...attributes},value);
  const path=(d,attributes={})=>node('path',{d,...attributes});
  const line=(x1,y1,x2,y2,attributes={})=>node('line',{x1,y1,x2,y2,...attributes});
  const rect=(x,y,width,height,attributes={})=>node('rect',{x,y,width,height,...attributes});
  const keyHeight=useKey?size*18+30:0;
  const scroller=document.createElement('div');
  scroller.className='pp-scatter-matrix-chart';scroller.tabIndex=0;scroller.setAttribute('role','region');
  scroller.setAttribute('aria-label','Scatter Matrix chart');
  const notes=document.createElement('p');
  notes.className='pp-note';
  const fitVisible=settings.upper==='fit'||settings.lower==='fit';
  const sampling=pairs.some(row=>row.some(pair=>pair&&pair.samples.reduce((sum,group)=>sum+group.length,0)<pair.n));
  notes.textContent=(data.request.options.missing==='listwise'?'Listwise':'Pairwise')+
    ' complete observations · '+eligibleRows+' of '+sourceRows+' rows contribute · '+testedPairs+' tested pairs.'+
    (sampling?' Scatter points are sampled by category in large panels. Fits, bins, and correlations use all eligible rows.':'')+
    (settings.significance==='stars'?' * p < .05, ** p < .01, *** p < .001 (raw, two-sided).':'')+
    (diagonalPrimary==='normal'?' Normal fits use each group’s sample mean and standard deviation. A fit requires at least two distinct values.':'')+
    (diagonalPrimary==='ecdf'?' ECDF steps use full-data proportions and may be thinned for display.':'')+
    ([diagonalPrimary,diagonalSecondary].includes('rug')?' Rugs show up to '+DENSITY_RUG_LIMIT+' marks per group.':'')+
    (fitVisible&&settings.intervals!=='none'?' Fit intervals are pointwise 95%.':'')+
    (clipping.size?' Fit bands are clipped on '+clipping.size+' '+(clipping.size===1?'panel':'panels')+' by the current axis ranges.':'')+
    (scope!=='pooled'&&settings.significance==='q'?' Group q-values are adjusted across '+groupTestedPairs+' within-group tests separately from pooled tests.':'')+
    ([settings.upper,settings.lower].includes('density')&&groups.length>1?' 2D density bins combine all groups.':'');
  const svg=node('svg',{width,height,viewBox:'0 0 '+width+' '+height,role:'img',
    'aria-label':'Scatter Matrix for '+variables.map(({label})=>label).join(', '),
    'font-family':layout.font.family,'font-size':font,fill:typography});
  svg.append(rect(0,0,width,height,{fill:paper}));
  addSvgSeriesKey(document,svg,groups.map(({label},index)=>[label,colors[index]]));
  if(options.title)svg.append(text(left,24,options.title,{'text-anchor':'start','font-size':layout.title.font.size,'font-weight':'bold'}));
  if(options.horizontalLabel)svg.append(text(left+span/2,options.title?46:22,options.horizontalLabel));
  if(options.verticalLabel)svg.append(text(16,top+span/2,options.verticalLabel,{transform:'rotate(-90 16 '+(top+span/2)+')'}));

  if(legend.top||legend.right||legend.bottom){
    const key=node('g',{'data-chart-legend':''});svg.append(key);
    const legendX=legend.right?left+span+22:left;
    const legendY=legend.right?top:legend.bottom?height-legend.bottom:top-26-legend.top;
    if(legend.titleHeight){
      const label=text(legendX,legendY+14,shorten(options.legendTitle,Math.max(8,Math.floor((legend.right||span)/(font*.64))-2)),
        {'text-anchor':'start','font-weight':'bold'});
      label.append(node('title',{},options.legendTitle));key.append(label);
    }
    legendEntries(groups.map((group,index)=>({...group,index})),group=>group.label,formatting.legendOrder).forEach(({label,index},i)=>{
      const stride=legend.right||span/legend.columns;
      const x=legend.right?left+span+22:left+(i%legend.columns)*stride;
      const y=legendY+legend.titleHeight+20*Math.floor(i/legend.columns)+14;
      key.append(path(matrixMarker(x+4,y-4,4,settings.marker),{fill:colors[index],stroke:colors[index]}));
      const limit=Math.max(6,Math.floor((stride-20)/(font*.64)));
      const item=text(x+14,y,shorten(label,limit),{'text-anchor':'start'});
      item.append(node('title',{},label));key.append(item);
    });
  }

  const headers=node('g',{'data-role':'scatter-matrix-headers'});
  for(let i=0;i<size&&labelMode!=='hide';i++){
    const x=left+i*stride,y=top+i*stride;
    const topLabel=svgLabel(text(x+cell/2,top-8,'',{'font-weight':'bold'}),names[i],budget,labelMode);
    topLabel.append(node('title',{},variables[i].label));headers.append(topLabel);
    const rowLabel=text(left-54,y+cell/2,names[i],{transform:'rotate(-90 '+(left-54)+' '+(y+cell/2)+')','font-weight':'bold'});
    if(showTicks){svgLabel(rowLabel,names[i],budget,labelMode);rowLabel.append(node('title',{},variables[i].label));headers.append(rowLabel);}
    else{
      const label=text(left-11,y+cell/2,names[i],{transform:'rotate(-90 '+(left-11)+' '+(y+cell/2)+')','font-weight':'bold'});
      svgLabel(label,names[i],budget,labelMode);label.append(node('title',{},variables[i].label));headers.append(label);
    }
  }
  const panels=node('g',{'data-role':'scatter-matrix-panels'}),definitions=node('defs');
  svg.append(definitions,headers,panels);
  function drawDiagonalLayer(plot,type,i,x,top,height,overlay=false){
    const layer=node('g',{'data-matrix-diagonal-layer':type});
    const lane=height/groups.length;
    for(const [group,{label}] of groups.entries()){
      const color=colors[group],center=top+(group+.5)*lane;
      if(type==='box'){
        const box=boxes[i][group];
        if(!box)continue;
        const {q1,median,q3,lowerWhisker,upperWhisker,outliers,below,above}=box;
        const half=lane*(overlay ? .13 : .24);
        const marks=node('g',{stroke:color,'stroke-width':1.25});
        const outlierCount=below+above;
        marks.append(node('title',{},label+' · Median '+axisNumber(median)+' · Q1 '+axisNumber(q1)+' · Q3 '+axisNumber(q3)+
          ' · '+outlierCount+' outliers'+(outliers.length<outlierCount?' ('+outliers.length+' shown)':'')));
        for(const [start,end] of [[lowerWhisker,q1],[q3,upperWhisker]])
          marks.append(line(x(start),center,x(end),center));
        for(const value of new Set([lowerWhisker,upperWhisker]))
          marks.append(line(x(value),center-half*.6,x(value),center+half*.6));
        marks.append(rect(x(q1),center-half,Math.max(0,x(q3)-x(q1)),half*2,
          {fill:background,'fill-opacity':overlay ? .88 : .68}),
          line(x(median),center-half,x(median),center+half,{'stroke-width':2}));
        for(const value of outliers)marks.append(node('circle',{cx:x(value),cy:center,r:1.5,fill:color,'fill-opacity':.45}));
        layer.append(marks);
      }else if(type==='violin'){
        const curve=Array.from(gaussianDensityPoints(density[i][group],settings.smoothing,{range:ranges[i],pointBudget:160}));
        const peak=curve.reduce((max,[,value])=>Math.max(max,value),0);
        if(peak>0){
          const side=sign=>curve.map(([value,probability])=>coord(x(value))+' '+coord(center+sign*lane*.4*(probability/peak)));
          const shape=path('M'+side(-1).concat(side(1).reverse()).join('L')+'Z',{fill:color,'fill-opacity':.33,stroke:color});
          shape.append(node('title',{},label+' · Kernel density'));layer.append(shape);
        }else{
          const box=boxes[i][group];
          if(box&&box.lowerWhisker===box.upperWhisker&&!box.below&&!box.above){
            const value=x(box.median);
            const mark=line(value,center-lane*.24,value,center+lane*.24,{stroke:color,'stroke-width':2});
            mark.append(node('title',{},label+' · Constant value '+axisNumber(box.median)));
            layer.append(mark);
          }
        }
      }else if(type==='ecdf'){
        const steps=ecdf[i][group];
        if(!steps.length)continue;
        const y=probability=>top+(1-probability)*height;
        const points=[[Math.min(ranges[i][0],steps[0][0]),0],...steps,[Math.max(ranges[i][1],steps.at(-1)[0]),1]];
        const curve=path('M'+points.map(([value,p])=>coord(x(value))+' '+coord(y(p))).join('L'),
          {fill:'none',stroke:color,'stroke-width':options.overrides?.lineWidth??1.7});
        curve.append(node('title',{},label+' · Empirical cumulative probability'));layer.append(curve);
      }else if(type==='rug'){
        const sample=rugs[i][group];
        if(!sample.length)continue;
        const marks=sample.map(value=>'M'+coord(x(value))+' '+coord(center-lane*.32)+'v'+coord(lane*.64)).join('');
        const rug=path(marks,{stroke:color,'stroke-opacity':.65});
        rug.append(node('title',{},label+' · '+sample.length+' rug marks'));
        layer.append(rug);
      }
    }
    plot.append(layer);
  }
  const hitTests=new Map();
  const tickIndices=axes.map((_,i)=>{
    const visible=(row,column)=>row===column?settings.diagonal!=='none':(row<column?settings.upper:settings.lower)!=='none';
    return {
      bottom:Array.from({length:size},(_,row)=>row).findLast(row=>visible(row,i)&&!(row!==i&&(row<i?settings.upper:settings.lower)==='correlation')),
      left:Array.from({length:size},(_,column)=>column).find(column=>visible(i,column)&&i!==column&&(i<column?settings.upper:settings.lower)!=='correlation'),
    };
  });

  for(let i=0;i<size;i++)for(let j=0;j<size;j++){
    const diagonal=i===j,reverse=i<j;
    const type=diagonal?settings.diagonal:reverse?settings.upper:settings.lower;
    if(type==='none')continue;
    const x0=left+j*stride,y0=top+i*stride,pad=7,extent=cell-pad*2;
    const panel=node('g',{'data-row':i,'data-column':j,'data-panel-type':type,transform:'translate('+x0+' '+y0+')'});
    const clipId=uid+'-'+i+'-'+j,clip=node('clipPath',{id:clipId});
    clip.append(rect(pad,pad,extent,extent));definitions.append(clip);
    const plot=node('g',{'clip-path':'url(#'+clipId+')'});
    const x=value=>pad+matrixPosition(value,axes[j])*extent;
    const y=value=>pad+(1-matrixPosition(value,axes[i]))*extent;
    const pair=diagonal?null:pairs[Math.max(i,j)][Math.min(i,j)];
    panel.append(rect(0,0,cell,cell,{fill:background,stroke:layout.xaxis.gridcolor}));
    const name=diagonal?variables[i].label:variables[j].label+' × '+variables[i].label;
    panel.append(node('title',{},pair?name+' · n = '+pair.n+' · r = '+(pair.r===null?'—':pair.r.toPrecision(6)):name));
    if(clipping.has(i*size+j)){
      panel.setAttribute('data-fit-bands-clipped','true');
      panel.querySelector('title').textContent+=' · Fit bands clipped by axis ranges';
    }
    if(type==='correlation'&&!diagonal){
      const metrics=[];
      if(scope==='pooled'||scope==='both'){
        const values=correlationLabel(pair,settings);
        if(data.request.options.categoryColumnId&&values.length)metrics.push({label:'Pooled',value:values.join(' · '),scope:'pooled'});
        else values.forEach(value=>metrics.push({value,scope:'pooled'}));
      }
      if(scope!=='pooled')pair.withinGroups.forEach((stat,group)=>{
        const value=correlationLabel(stat,settings).join(' · ');
        if(value)metrics.push({label:groups[group].label,value,scope:'group'});
      });
      const rowFont=stackedLabels?Math.min(font,11):font;
      metrics.forEach(({label,value,scope},k)=>{
        const y=cell/2+(k-(metrics.length-1)/2)*(rowFont+3);
        const display=label?shorten(label,Math.max(4,Math.floor(cell/(rowFont*1.5))))+': '+value:value;
        const fit=display.length*rowFont*.59>cell-12?{textLength:cell-12,lengthAdjust:'spacingAndGlyphs'}:{};
        const annotation=text(cell/2,y,display,{'data-correlation-scope':scope,'font-size':rowFont,...fit});
        if(label)annotation.append(node('title',{},label+': '+value));
        panel.append(annotation);
      });
    }else if(type==='label'&&diagonal){
      panel.append(text(cell/2,cell/2,names[i],{'font-weight':'bold'}));
    }else{
      for(const proportion of [0,.5,1]){
        const a=pad+proportion*extent;
        if(verticalGrid)plot.append(line(a,pad,a,pad+extent,{stroke:layout.xaxis.gridcolor}));
        if(horizontalGrid)plot.append(line(pad,a,pad+extent,a,{stroke:layout.yaxis.gridcolor}));
      }
      if(diagonal){
        const overlay=diagonalPrimary==='violin'&&diagonalSecondary==='box';
        const ribbon=diagonalSecondary&&!overlay?Math.min(extent*.6,Math.max(extent*.26,groups.length*8)):0;
        const splitGap=ribbon?4:0,mainHeight=extent-ribbon-splitGap;
        const baseline=pad+mainHeight;
        if(distributionTypes.includes(diagonalPrimary)){
          const series=histogram[i].map((counts,group)=>distribution(counts,density[i][group],normalFits?.[i]?.[group],domains[i],ranges[i],diagonalPrimary,settings));
          const showBars=diagonalPrimary!=='density',showCurve=diagonalPrimary!=='histogram';
          const layers=node('g',{'data-matrix-diagonal-layer':diagonalPrimary});
          let max=Number.MIN_VALUE;
          for(const {bins,curve} of series){
            if(showBars)for(const {value} of bins)max=Math.max(max,value);
            if(showCurve)for(const [,height] of curve){
              const padded=height*1.05;
              max=Math.max(max,Number.isFinite(padded)?padded:height);
            }
          }
          series.forEach(({bins},group)=>{
            if(!showBars)return;
            bins.forEach(({value,start,end})=>{
              if(!value)return;
              const height=value/max*mainHeight;
              layers.append(rect(x(start),baseline-height,Math.max(0,x(end)-x(start)),height,
                {fill:colors[group],stroke:colors[group],'fill-opacity':.38,'stroke-width':.5}));
            });
          });
          series.forEach(({curve},group)=>{
            if(!showCurve||!curve.length)return;
            const points=curve.map(([value,density])=>[coord(x(value)),coord(baseline-density/max*mainHeight)]);
            const d='M'+points.map(point=>point.join(' ')).join('L');
            if(settings.densityFill&&diagonalPrimary!=='normal')layers.append(path(d+'L'+points.at(-1)[0]+' '+baseline+'H'+points[0][0]+'Z',
              {fill:colors[group],'fill-opacity':.20}));
            const curvePath=path(d,{fill:'none',stroke:colors[group],'stroke-width':options.overrides?.lineWidth??1.7});
            if(diagonalPrimary==='normal'){
              curvePath.setAttribute('data-normal-fit','');
              const {mean,deviation}=normalFits[i][group];
              curvePath.append(node('title',{},groups[group].label+': Normal fit · mean '+axisNumber(mean)+' · SD '+axisNumber(deviation)));
            }
            layers.append(curvePath);
          });
          plot.append(layers);
        }else drawDiagonalLayer(plot,diagonalPrimary,i,x,pad,mainHeight);
        if(diagonalSecondary)drawDiagonalLayer(plot,diagonalSecondary,i,x,overlay?pad:baseline+splitGap,overlay?extent:ribbon,overlay);
      }else if(type==='density'){
        const bins=MATRIX_DENSITY_CELLS,max=Math.max(1,...pair.tiles);
        pair.tiles.forEach((count,index)=>{
          if(!count)return;
          const a=index%bins,b=Math.floor(index/bins),column=reverse?b:a,row=reverse?a:b;
          const minX=x(matrixValue(column/bins,domains[j])),maxX=x(matrixValue((column+1)/bins,domains[j]));
          const maxY=y(matrixValue(row/bins,domains[i])),minY=y(matrixValue((row+1)/bins,domains[i]));
          const tile=rect(minX,minY,maxX-minX,maxY-minY,{fill:colors[0],'fill-opacity':Math.sqrt(count/max)});
          tile.append(node('title',{},count+' eligible observations'));plot.append(tile);
        });
      }else{
        const markers=[];
        pair.samples.forEach((sample,group)=>{
          const display=pointDisplay(formatting,sample.length,pair.n,extent*extent);
          const radius=(display.size??settings.markerSize*display.factor)/2,color=colors[group];
          const d=Array.from({length:Math.min(sample.length,display.limit)},(_,index)=>{
            const [a,b,row]=sample[Math.floor(index*sample.length/display.limit)];
            const vx=reverse?b:a,vy=reverse?a:b,sx=x(vx),sy=y(vy);
            if(sx<pad||sx>pad+extent||sy<pad||sy>pad+extent)return '';
            markers.push({x:sx,y:sy,vx,vy,row,group});
            return matrixMarker(sx,sy,radius,settings.marker);
          }).join('');
          if(d)plot.append(path(d,{fill:color,stroke:color,opacity:display.opacity??settings.opacity*display.factor,'stroke-width':.45}));
        });
        hitTests.set(i*size+j,markers);
        if(type==='fit'){
          const fits=reverse?pair.reverse:pair.forward;
          const grouped=settings.fitScope==='group'&&Boolean(fits.groups);
          const selected=fitsFor(pair,reverse,settings);
          selected.forEach((fit,group)=>{
            if(!fit.ok)return;
            const color=settings.fitColor||(grouped?colors[group]:typography);
            for(const {kind,x:positions,upper,lower} of visibleBands(fit,settings.intervals)){
              const area=positions.map((value,k)=>coord(x(value))+' '+coord(y(upper[k])));
              area.push(...positions.map((value,k)=>coord(x(value))+' '+coord(y(lower[k]))).reverse());
              plot.append(path('M'+area.join('L')+'Z',{fill:color,'fill-opacity':kind==='confidence'?.19:.10}));
            }
            plot.append(line(x(fit.x[0]),y(fit.y[0]),x(fit.x[1]),y(fit.y[1]),{stroke:color,
              'stroke-width':options.overrides?.lineWidth??2}));
            const detail=[];
            if(settings.showEquation)detail.push('y = '+axisNumber(fit.slope)+'x '+(fit.intercept<0?'− ': '+ ')+axisNumber(Math.abs(fit.intercept)));
            if(settings.showR2&&fit.rSquared!==null)detail.push('R² = '+fit.rSquared.toFixed(3));
            if(detail.length)plot.append(text(pad+3,pad+font+group*(font+3),detail.join(' · '),
              {'text-anchor':'start','font-size':Math.max(8,font-2),fill:color}));
          });
        }
      }
      const xReference=manual.get(variables[j].id)?.reference,yReference=manual.get(variables[i].id)?.reference;
      if(xReference!=null)plot.append(line(x(xReference),pad,x(xReference),pad+extent,{stroke:typography,'stroke-dasharray':'4 3'}));
      if(!diagonal&&yReference!=null)plot.append(line(pad,y(yReference),pad+extent,y(yReference),{stroke:typography,'stroke-dasharray':'4 3'}));
      panel.append(plot);
      if(showTicks){
        if(tickIndices[j].bottom===i){
          for(const value of numericTicks(...ranges[j],extent,formatting.xStep)){
            const pos=pad+matrixPosition(value,axes[j])*extent;
            panel.append(text(pos,cell+Math.max(12,formatting.tickFontSize??8),tickText(value,formatting,axisNumber),
              {'font-size':formatting.tickFontSize??8}));
          }
        }
        if(tickIndices[i].left===j){
          for(const value of numericTicks(...ranges[i],extent,formatting.yStep,true)){
            const pos=pad+matrixPosition(value,axes[i])*extent;
            panel.append(text(-4,cell-pos+3,tickText(value,formatting,axisNumber),
              {'text-anchor':'end','font-size':formatting.tickFontSize??8}));
          }
        }
      }
    }
    panels.append(panel);
  }

  const tooltip=document.createElement('div');
  tooltip.className='pp-scatter-matrix-tooltip';tooltip.hidden=true;
  svg.addEventListener('pointermove',event=>{
    const matrix=svg.getScreenCTM();
    if(!matrix)return;
    const point=svg.createSVGPoint();point.x=event.clientX;point.y=event.clientY;
    const position=point.matrixTransform(matrix.inverse()),px=position.x-left,py=position.y-top;
    const j=Math.floor(px/stride),i=Math.floor(py/stride);
    const points=i>=0&&j>=0&&i<size&&j<size?hitTests.get(i*size+j):null;
    let nearest=null,distance=64;
    for(const point of points??[]){
      const d=(point.x-(px-j*stride))**2+(point.y-(py-i*stride))**2;
      if(d<distance){distance=d;nearest=point;}
    }
    tooltip.hidden=!nearest;
    if(!nearest)return;
    tooltip.textContent='Row '+nearest.row+' · '+variables[j].label+' = '+nearest.vx+' · '+variables[i].label+' = '+nearest.vy+
      (groups.length>1?' · '+groups[nearest.group].label:'')+
      (hoverRows.get(nearest.row)??[]).map((value,i)=>' · '+hoverLabels[i]+' = '+value).join('');
    Object.assign(tooltip.style,{left:(event.clientX+12)+'px',top:(event.clientY+12)+'px'});
  });
  svg.addEventListener('pointerleave',()=>{tooltip.hidden=true;});
  let key;
  if(useKey){
    key=document.createElement('details');key.className='pp-correlation-key';
    const label=document.createElement('summary'),list=document.createElement('ul');
    label.textContent='Variable key ('+size+')';
    variables.forEach(({label},i)=>{
      const item=document.createElement('li');item.textContent=names[i]+' — '+label;list.append(item);
    });
    key.append(label,list);
  }
  host.append(notes,...(key?[key]:[]),scroller,tooltip);
  scroller.append(svg);
  const sizing=sizeMatrixSvg(host,scroller,svg,{width,height,minScale:100/cell});

  return {
    dispose(){sizing.dispose();notes.remove();key?.remove();scroller.remove();tooltip.remove();},
    async image(format){
      const output=svg.cloneNode(true),view=document.defaultView;
      const exportHeight=height+keyHeight;
      if(useKey){
        output.setAttribute('height',exportHeight);output.setAttribute('viewBox','0 0 '+width+' '+exportHeight);
        output.firstElementChild.setAttribute('height',exportHeight);
        variables.forEach(({label},i)=>output.append(text(16,height+20+i*18,names[i]+' — '+label,{'text-anchor':'start'})));
      }
      const imageSize=sizing.imageSize(keyHeight);
      output.setAttribute('width',imageSize.width);
      output.setAttribute('height',imageSize.height);
      const source='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new view.XMLSerializer().serializeToString(output));
      if(format==='svg')return source;
      const bitmap=new view.Image();
      await new Promise((resolve,reject)=>{
        bitmap.onload=resolve;bitmap.onerror=()=>reject(new Error('The Scatter Matrix image could not be exported.'));bitmap.src=source;
      });
      const canvas=document.createElement('canvas');canvas.width=imageSize.width;canvas.height=imageSize.height;
      canvas.getContext('2d').drawImage(bitmap,0,0);
      return canvas.toDataURL(format==='jpeg'?'image/jpeg':'image/png');
    },
  };
}
