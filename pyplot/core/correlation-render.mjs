import {CORRELATION_DEFAULTS,correlationCellState,correlationFilterReasons,correlationCohorts,correlationPairKey} from './correlation-format.mjs';
import {createPlotlyThemeTemplate} from './plotly-theme-adapter.mjs';
import {getPalette} from './theme-catalog.mjs';
import {sizeMatrixSvg} from './chart-sizing.mjs';
import {adaptiveFormat,legendPosition,showChartLegend,svgLabel} from './adaptive-chart-format.mjs';
import {addSvgSeriesKey} from './chart-image-export.mjs';

export function correlationPText(value,r,cutoff=null,digits=6){
  if(value===null)return '—';
  if(value===0)return Math.abs(r)===1?'0':'<1e-320';
  const rounded=Number(value.toPrecision(digits));
  if(cutoff!==null&&Math.sign(value-cutoff)!==Math.sign(rounded-cutoff))return String(value);
  return String(rounded);
}
const rgb=hex=>[1,3,5].map(index=>parseInt(hex.slice(index,index+2),16));
const asHex=channels=>'#'+channels.map(value=>Math.round(value).toString(16).padStart(2,'0')).join('');
const mix=(from,to,t)=>{
  const target=rgb(to);
  return asHex(rgb(from).map((value,index)=>value*(1-t)+target[index]*t));
};
export function correlationLabelColor(color){
  const channels=rgb(color).map(channel=>{
    const fraction=channel/255;
    return fraction<=.04045?fraction/12.92:((fraction+.055)/1.055)**2.4;
  });
  return .2126*channels[0]+.7152*channels[1]+.0722*channels[2]>.1791288?'#000000':'#ffffff';
}

export function correlationRamp(settings,layout,reverse=false){
  let colors=getPalette(settings.paletteId)?.colors??layout.colorscale.diverging.map(([,color])=>color);
  if(reverse&&!settings.paletteId)colors=colors.slice().reverse();
  if(settings.negativeColor||settings.neutralColor||settings.positiveColor){
    const middle=sampleCorrelationRamp(colors,0);
    colors=[settings.negativeColor||colors[0],settings.neutralColor||middle,settings.positiveColor||colors.at(-1)];
  }
  return colors;
}

export function sampleCorrelationRamp(colors,r){
  const position=Math.max(0,Math.min(colors.length-1,(r+1)/2*(colors.length-1)));
  const left=Math.floor(position);
  return mix(colors[left],colors[Math.min(left+1,colors.length-1)],position-left);
}

function unavailableReason({n,reason}){
  return reason==='CONSTANT_VARIABLE'?'Constant variable':n<2?'Fewer than two eligible pairs':'Coefficient unavailable';
}

export function correlationPairDescription(cell,a,b,settings,state){
  const {r,p,q,n}=cell;
  const details=r===null?unavailableReason(cell):'r = '+r.toPrecision(6);
  const pValue=correlationPText(p,r,settings.adjust==='raw'?settings.pMax:null);
  const qValue=correlationPText(q,r,settings.adjust==='bh'?settings.pMax:null);
  const filter=state==='filtered'?' · Filtered: '+correlationFilterReasons(cell,settings).join('; '):'';
  const probability=(name,value)=>name+(value.startsWith('<')?' ':' = ')+value;
  return a+' × '+b+': '+details+', '+probability('p',pValue)+', '+probability('q',qValue)+', n = '+n+filter;
}

export function correlationDescription(data,settings){
  const {matrix,testedPairs}=data.result;
  const full={...settings,triangle:'full'};
  const pairCount=matrix.reduce((sum,row,i)=>sum+row.slice(0,i).filter((cell,j)=>correlationCellState(cell,i,j,full)==='visible').length,0);
  const filter=[settings.pMax!==null?(settings.adjust==='bh'?'q':'p')+' ≤ '+settings.pMax:null,
    settings.minAbsR!==null?'|r| ≥ '+settings.minAbsR:null,settings.direction!=='both'?settings.direction+' only':null].filter(Boolean);
  return 'Pearson r · '+(data.request.options.missing==='pairwise'?'Pairwise':'Listwise')+
    ' complete rows · '+testedPairs+' tested pairs. '+(filter.length?'Filter '+filter.join(' and ')+'. ':'')+
    (pairCount?pairCount+' visible pairs.':'No off-diagonal pairs are visible. Check your filter or the worksheet data.')+
    ' '+(settings.adjust==='bh'?'q adjusts the tested pairs for multiple comparisons.':'Raw p-values are two-sided and unadjusted for multiple comparisons.')+
    ' Significance requires at least three eligible pairs.';
}

export function renderCorrelationHeatmap(document,host,data,options){
  const {variables,matrix}=data.result;
  const settings={...CORRELATION_DEFAULTS,...options.formatting?.correlation};
  const formatting=adaptiveFormat(options),labelMode=formatting.labels??'auto';
  const {horizontalGrid,verticalGrid}=options.formatting??{horizontalGrid:options.grid,verticalGrid:options.grid};
  const template=createPlotlyThemeTemplate(options.presetId,options.overrides).layout;
  const colors=correlationRamp(settings,template),width=settings.cellSize,length=variables.length;
  const textSize=Math.min(template.font.size,Math.max(9,width/4.2));
  const labelSize=formatting.tickFontSize??Math.min(template.font.size,Math.max(9,width/3.6));
  const showNames=labelMode==='auto'||labelMode==='all';
  const lower=settings.triangle==='lower';
  const {labelAngle}=settings;
  const nameWidth=label=>Array.from(label).length*labelSize*.72;
  const longestName=Math.max(...variables.map(({label})=>nameWidth(label)));
  const columnLimit=labelAngle?Math.min(220,longestName):width-6;
  const diagonalReach=showNames&&labelAngle===45?Math.ceil(columnLimit*Math.SQRT1_2)+labelSize:0;
  const rowPadding=options.verticalLabel?28:12;
  const left=Math.max(104,Math.min(260,longestName+rowPadding),lower?diagonalReach:0);
  const legend=showChartLegend(options,0,{colorScale:true})?legendPosition(options,host.clientWidth||left+width*length,1):null;
  const titleHeight=(options.title?32:0)+(!lower&&options.horizontalLabel?22:0);
  const labelBand=Math.max(labelAngle===0?38:labelAngle===45?120:155,
    showNames?(labelAngle===90?columnLimit:diagonalReach)+labelSize+12:0)+
    (labelMode==='wrap'?labelSize*2:0);
  const top=(lower?18:labelBand)+titleHeight+(legend==='top'?40:0);
  const matrixBottom=top+width*length;
  const columnY=lower?matrixBottom:0;
  const columnHeight=lower?labelBand+(options.horizontalLabel?22:0):top;
  const columnEnd=lower?columnY+columnHeight:matrixBottom;
  const right=Math.max(legend==='right'?76:22,lower?0:diagonalReach-width/2);
  const height=columnEnd+(legend==='bottom'?58:18),viewWidth=left+width*length+right;
  const node=(tag,attrs={},label)=>{
    const element=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [key,value] of Object.entries(attrs))element.setAttribute(key,value);
    if(label!==undefined)element.textContent=label;
    return element;
  };
  const columnBudget=labelAngle?18:Math.max(3,Math.floor((width-5)/(labelSize*.72)));
  const rowBudget=Math.floor((left-24)/(labelSize*.72));
  const fitName=(element,label,budget,limit)=>{
    svgLabel(element,label,budget,showNames?'all':labelMode);
    if(showNames&&nameWidth(label)>limit){
      element.setAttribute('textLength',limit);
      element.setAttribute('lengthAdjust','spacingAndGlyphs');
    }
    element.append(node('title',{},label));
  };
  const scroller=document.createElement('div');
  scroller.className='pp-correlation-chart';scroller.tabIndex=0;
  scroller.setAttribute('role','region');scroller.setAttribute('aria-label','Correlation heatmap. Open Show data summary for the accessible pair table.');
  const description=document.createElement('p');description.className='pp-note';
  description.textContent=correlationDescription(data,settings);
  host.append(description,scroller);
  const svg=node('svg',{width:viewWidth,height,viewBox:'0 0 '+viewWidth+' '+height,
    role:'img','aria-label':'Pearson correlation matrix','font-family':template.font.family,fill:template.font.color});
  svg.append(node('rect',{x:0,y:0,width:viewWidth,height,fill:template.plot_bgcolor}));
  addSvgSeriesKey(document,svg,[['r = −1',sampleCorrelationRamp(colors,-1)],['r = 0',sampleCorrelationRamp(colors,0)],['r = +1',sampleCorrelationRamp(colors,1)]]);
  if(options.title)svg.append(node('text',{x:left,y:23,'font-size':template.title.font.size},options.title));
  const cells=node('g',{'data-role':'heatmap-cells'});
  const rowHeaders=node('g',{'data-role':'heatmap-row-headers'});
  const columnHeaders=node('g',{'data-role':'heatmap-column-headers'});
  columnHeaders.append(node('rect',{x:0,y:columnY,width:viewWidth,height:columnHeight,fill:template.plot_bgcolor}));
  if(options.horizontalLabel){
    const title=node('text',{x:left+width*length/2,y:lower?columnEnd-6:options.title?49:21,
      'font-size':labelSize+1,'text-anchor':'middle'},options.horizontalLabel);
    (lower?columnHeaders:svg).append(title);
  }
  rowHeaders.append(node('rect',{x:0,y:top,width:left,height:width*length,fill:template.plot_bgcolor}));
  if(options.verticalLabel)rowHeaders.append(node('text',{x:14,y:top+width*length/2,
    transform:'rotate(-90 14 '+(top+width*length/2)+')','font-size':labelSize+1,'text-anchor':'middle'},options.verticalLabel));
  const columnTextY=lower?matrixBottom+labelSize+6+(labelMode==='wrap'?labelSize*2:0):top-9;
  for(const [i,{label}] of variables.entries()){
    const x=left+(i+.5)*width,y=top+(i+.5)*width;
    const row=node('text',{x:left-7,y,dy:'.35em','text-anchor':'end','font-size':labelSize});
    const column=node('text',{x,y:columnTextY,'font-size':labelSize,'text-anchor':labelAngle?(lower?'end':'start'):'middle',
      ...(labelAngle?{transform:'rotate(-'+labelAngle+' '+x+' '+columnTextY+')'}:{})});
    if(labelMode!=='hide'){
      fitName(row,label,rowBudget,left-rowPadding);
      fitName(column,label,columnBudget,columnLimit);
      rowHeaders.append(row);columnHeaders.append(column);
    }
    for(const [j,cell] of matrix[i].entries()){
      const state=correlationCellState(cell,i,j,settings);
      if(state==='hidden')continue;
      const x0=left+j*width,y0=top+i*width;
      const fill=state==='visible'?sampleCorrelationRamp(colors,cell.r):
        state==='filtered'?template.plot_bgcolor:mix(template.plot_bgcolor,template.font.color,.13);
      const group=node('g',{'data-status':state,'data-row':i,'data-column':j});
      group.append(node('title',{},correlationPairDescription(cell,label,variables[j].label,settings,state)),
        node('rect',{x:x0,y:y0,width,height:width,fill}));
      if(horizontalGrid||verticalGrid){
        const bottom=y0+width,right=x0+width;
        group.append(node('path',{
          d:(horizontalGrid?'M'+x0+' '+y0+'H'+right+'M'+x0+' '+bottom+'H'+right:'')+
            (verticalGrid?'M'+x0+' '+y0+'V'+bottom+'M'+right+' '+y0+'V'+bottom:''),
          fill:'none',stroke:template.xaxis.gridcolor,'stroke-width':.75,
        }));
      }
      const lines=state==='visible'?[
        ...(settings.showR?[cell.r.toFixed(settings.digits)]:[]),
        ...(settings.showP&&i!==j?[(settings.adjust==='bh'?'q ':'p ')+correlationPText(settings.adjust==='bh'?cell.q:cell.p,cell.r,null,3)]:[]),
      ]:state==='unavailable'?['—']:[];
      for(const [index,line] of lines.entries()){
        group.append(node('text',{x:x0+width/2,y:y0+width/2+(index-(lines.length-1)/2)*textSize*1.22,
          dy:'.35em','font-size':textSize,'text-anchor':'middle',fill:correlationLabelColor(fill),'pointer-events':'none',
          ...(line.length*textSize*.6>width-4?{textLength:width-4,lengthAdjust:'spacingAndGlyphs'}:{})},line));
      }
      cells.append(group);
    }
  }
  svg.insertBefore(cells,svg.children[1]??null);
  svg.insertBefore(columnHeaders,cells.nextSibling);
  svg.append(rowHeaders);
  const corner=node('rect',{x:0,y:columnY,width:left,height:columnHeight,fill:template.plot_bgcolor,visibility:'hidden'});
  svg.append(corner);
  if(legend){
    const key=node('g',{'data-chart-legend':''});svg.append(key);
    const vertical=legend==='right',lengthPx=Math.min(240,width*length);
    const x0=vertical?left+width*length+15:left,y0=legend==='top'?titleHeight+8:vertical?top:columnEnd+15;
    for(let i=0;i<64;i++){
      const offset=i*lengthPx/64,segment=lengthPx/64+.2;
      key.append(node('rect',{x:x0+(vertical?0:offset),y:y0+(vertical?offset:0),width:vertical?10:segment,
        height:vertical?segment:10,fill:sampleCorrelationRamp(colors,vertical?1-i/63*2:i/63*2-1)}));
    }
    for(const [fraction,value,anchor] of [[0,'−1','start'],[.5,'0','middle'],[1,'+1','end']]){
      key.append(node('text',{x:x0+(vertical?17:fraction*lengthPx),y:y0+(vertical?(1-fraction)*lengthPx+4:26),
        'text-anchor':vertical?'start':anchor,'font-size':labelSize},value));
    }
  }
  scroller.append(svg);
  let scale=1;
  const positionHeaders=()=>{
    // Scroll offsets use CSS pixels while the SVG headers use viewBox units.
    const scrollLeft=scroller.scrollLeft/scale,scrollTop=scroller.scrollTop/scale;
    rowHeaders.setAttribute('transform','translate('+scrollLeft+' 0)');
    // Lower-triangle labels belong after the final row, including in a short scrolling frame.
    const columnOffset=lower?0:scrollTop;
    columnHeaders.setAttribute('transform','translate(0 '+columnOffset+')');
    if(columnOffset!==0){
      svg.append(columnHeaders,corner);
      corner.setAttribute('visibility','visible');
    }else{
      svg.insertBefore(columnHeaders,cells.nextSibling);
      corner.setAttribute('visibility','hidden');
    }
    corner.setAttribute('transform','translate('+scrollLeft+' '+columnOffset+')');
  };
  scroller.addEventListener('scroll',positionHeaders,{passive:true});
  const sizing=sizeMatrixSvg(host,scroller,svg,{width:viewWidth,height,minScale:36/width,onResize(nextScale){
    scale=nextScale;
    positionHeaders();
  }});
  return {
    dispose(){sizing.dispose();description.remove();scroller.remove();},
    async image(format){
      const view=document.defaultView;
      const output=svg.cloneNode(true);
      output.querySelectorAll('[transform^="translate("]').forEach(element=>element.removeAttribute('transform'));
      const headers=output.querySelector('[data-role="heatmap-column-headers"]');
      output.insertBefore(headers,output.querySelector('[data-role="heatmap-cells"]').nextSibling);
      output.querySelector('rect[visibility]').setAttribute('visibility','hidden');
      const imageSize=sizing.imageSize();
      output.setAttribute('width',imageSize.width);
      output.setAttribute('height',imageSize.height);
      const content=new view.XMLSerializer().serializeToString(output);
      const source='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(content);
      if(format==='svg')return source;
      const image=new view.Image();
      await new Promise((resolve,reject)=>{
        image.onload=resolve;image.onerror=()=>reject(new Error('The heatmap image could not be exported.'));image.src=source;
      });
      const canvas=document.createElement('canvas');canvas.width=imageSize.width;canvas.height=imageSize.height;
      canvas.getContext('2d').drawImage(image,0,0);
      return canvas.toDataURL(format==='jpeg'?'image/jpeg':'image/png');
    },
  };
}

export function renderCorrelationSummary(document,data,graph,host,{inspect,selected=[]}={}){
  let formatting,selection;
  let settings;
  const {variables}=data.result;
  const controls=document.createElement('div');
  controls.className='pp-correlation-pair-sort';
  const sortLabel=document.createElement('label'),sort=document.createElement('select');
  const sortOptions=[
    ['Worksheet order',null],
    ['Strongest correlation (|r|)',cell=>cell.r===null?Infinity:-Math.abs(cell.r)],
    ['Weakest correlation (|r|)',cell=>cell.r===null?Infinity:Math.abs(cell.r)],
    ['Smallest p-value',cell=>cell.p??Infinity],
    ['Smallest adjusted q-value',cell=>cell.q??Infinity],
    ['Most eligible pairs',cell=>-cell.n],
  ];
  for(const [index,[label]] of sortOptions.entries()){
    const option=document.createElement('option');
    option.value=String(index);option.textContent=label;sort.append(option);
  }
  sort.id='pp-correlation-sort-pairs';
  sortLabel.htmlFor=sort.id;
  sortLabel.textContent='Sort pairs';
  const matchingLabel=document.createElement('label'),matching=document.createElement('input');
  matching.type='checkbox';matchingLabel.append(matching,'Show matching pairs only');
  const count=document.createElement('span');
  count.setAttribute('role','status');
  controls.append(sortLabel,sort,matchingLabel,count);

  const table=document.createElement('table'),caption=table.createCaption(),head=table.createTHead().insertRow(),body=table.createTBody();
  caption.textContent='Pearson correlation pairs';
  const hasCohorts=Boolean(data.result.cohorts?.length);
  const hasComparison=Boolean(data.request?.options?.comparison);
  for(const label of [...(hasCohorts?['Cohort']:[]),'Variable 1','Variable 2','Eligible pairs','Pearson r','Two-sided p','BH q','Display',
    ...(hasComparison?['Δr (Current − Prior)']:[]),...(inspect?['Pair scatterplot']:[])]){
    const cell=document.createElement('th');cell.textContent=label;cell.scope='col';head.append(cell);
  }
  function displayPairs(){
    const cohorts=correlationCohorts(data.result,settings.cohort);
    const pairs=cohorts.flatMap(({matrix,key,label})=>matrix.flatMap((row,i)=>row.slice(0,i).map((cell,j)=>({
      cell,a:variables[j].label,b:variables[i].label,i,j,cohort:key,label,
    }))));
    const keys=new Set(selection);
    const rows=pairs.map(pair=>({...pair,state:correlationCellState(pair.cell,pair.i,pair.j,settings)}))
      .filter(({state,i,j,cohort})=>(!matching.checked||state==='visible')&&(!keys.size||keys.has(correlationPairKey(i,j,cohort))));
    const rank=sortOptions[Number(sort.value)][1];
    if(rank)rows.sort((first,second)=>rank(first.cell)-rank(second.cell));
    body.replaceChildren();
    for(const {cell,a,b,state,i,j,cohort,label} of rows){
      const {n,r,p,q}=cell;
      const status=state==='filtered'?'Filtered: '+correlationFilterReasons(cell,settings).join('; '):
        state==='unavailable'?unavailableReason(cell):'Visible';
      const row=body.insertRow();
      const scope=cohort==='current'?'Current: '+label:cohort==='prior'?'Prior: '+label:label;
      for(const value of [...(hasCohorts?[scope]:[]),a,b,n,r===null?'—':r.toPrecision(6),correlationPText(p,r,settings.adjust==='raw'?settings.pMax:null),
        correlationPText(q,r,settings.adjust==='bh'?settings.pMax:null),status])row.insertCell().textContent=value;
      if(hasComparison){
        const [current,prior]=cohorts;
        const difference=prior&&current.matrix[i][j].r!==null&&prior.matrix[i][j].r!==null?
          (current.matrix[i][j].r-prior.matrix[i][j].r).toFixed(settings.digits):'—';
        row.insertCell().textContent=difference;
      }
      if(inspect){
        const button=document.createElement('button');button.type='button';button.textContent='Inspect pair';
        button.setAttribute('aria-label','Inspect '+a+' and '+b+' in '+scope);
        button.addEventListener('click',()=>inspect({i,j,cohort}));row.insertCell().append(button);
      }
    }
    count.textContent=rows.length+' of '+pairs.length+' pairs';
  }
  sort.addEventListener('change',displayPairs);
  matching.addEventListener('change',displayPairs);
  function update(nextGraph,nextSelection=selected){
    const nextFormatting=nextGraph.formatting?.correlation;
    if(settings&&formatting===nextFormatting&&selection===nextSelection)return;
    formatting=nextFormatting;selection=nextSelection;
    settings={...CORRELATION_DEFAULTS,...formatting,triangle:'full'};
    matching.disabled=settings.pMax===null&&settings.minAbsR===null&&settings.direction==='both';
    if(matching.disabled)matching.checked=false;
    displayPairs();
  }
  update(graph);
  host.append(controls,table);
  return update;
}

export function correlationCsv(data,graph,selected){
  const settings={...CORRELATION_DEFAULTS,...graph.formatting?.correlation,triangle:'full'};
  const {variables,cohorts=[]}=data.result;
  const quote=value=>'"'+(/^\s*[=+@-]|^[\t\r\n]/.test(value)?"'"+value:value).replaceAll('"','""')+'"';
  const pooled=correlationCohorts(data.result,'pooled')[0];
  const addCohort=Boolean(cohorts.length);
  const scopes=selected?correlationCohorts(data.result,settings.cohort):[pooled,...cohorts];
  const keys=selected&&new Set(selected);
  const parts=[(addCohort?'cohort,worksheet_value,':'')+'variable_1,variable_2,n,pearson_r,p_two_sided,q_bh,display\r\n'];
  for(const {key,label,matrix} of scopes){
    const scope=key==='current'||key==='prior'?key:key==='pooled'?'pooled':'group';
    for(let i=0;i<variables.length;i++)for(let j=0;j<i;j++){
      if(keys&&!keys.has(correlationPairKey(i,j,key)))continue;
      const cell=matrix[i][j],{n,r,p,q}=cell;
      parts.push([...(addCohort?[scope,quote(label)]:[]),quote(variables[j].label),quote(variables[i].label),
        n,r??'',p??'',q??'',correlationCellState(cell,i,j,settings)].join(',')+'\r\n');
    }
  }
  return parts;
}
