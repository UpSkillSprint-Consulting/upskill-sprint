import {CORRELATION_DEFAULTS,correlationCellState,correlationFilterReasons} from './correlation-format.mjs';
import {createPlotlyThemeTemplate} from './plotly-theme-adapter.mjs';
import {getPalette} from './theme-catalog.mjs';
import {chartHeight,observeChartSize} from './chart-sizing.mjs';
import {adaptiveFormat,legendPosition,showChartLegend,svgLabel} from './adaptive-chart-format.mjs';
import {addSvgSeriesKey} from './chart-image-export.mjs';

function pText(value,r,cutoff=null,digits=6){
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
function labelColor(color){
  const channels=rgb(color).map(channel=>{
    const fraction=channel/255;
    return fraction<=.04045?fraction/12.92:((fraction+.055)/1.055)**2.4;
  });
  return .2126*channels[0]+.7152*channels[1]+.0722*channels[2]>.1791288?'#000000':'#ffffff';
}

function rampFor(settings,layout){
  let colors=getPalette(settings.paletteId)?.colors??layout.colorscale.diverging.map(([,color])=>color);
  if(settings.negativeColor||settings.neutralColor||settings.positiveColor){
    const middle=sampleRamp(colors,0);
    colors=[settings.negativeColor||colors[0],settings.neutralColor||middle,settings.positiveColor||colors.at(-1)];
  }
  return colors;
}

function sampleRamp(colors,r){
  const position=Math.max(0,Math.min(colors.length-1,(r+1)/2*(colors.length-1)));
  const left=Math.floor(position);
  return mix(colors[left],colors[Math.min(left+1,colors.length-1)],position-left);
}

function unavailableReason({n,reason}){
  return reason==='CONSTANT_VARIABLE'?'Constant variable':n<2?'Fewer than two eligible pairs':'Coefficient unavailable';
}

function pairDescription(cell,a,b,settings,state){
  const {r,p,q,n}=cell;
  const details=r===null?unavailableReason(cell):'r = '+r.toPrecision(6);
  const pValue=pText(p,r,settings.adjust==='raw'?settings.pMax:null);
  const qValue=pText(q,r,settings.adjust==='bh'?settings.pMax:null);
  const filter=state==='filtered'?' · Filtered: '+correlationFilterReasons(cell,settings).join('; '):'';
  const probability=(name,value)=>name+(value.startsWith('<')?' ':' = ')+value;
  return a+' × '+b+': '+details+', '+probability('p',pValue)+', '+probability('q',qValue)+', n = '+n+filter;
}

export function renderCorrelationHeatmap(document,host,data,options){
  const {variables,matrix,testedPairs}=data.result;
  const settings={...CORRELATION_DEFAULTS,...options.formatting?.correlation};
  const formatting=adaptiveFormat(options),labelMode=formatting.labels??'auto';
  const {horizontalGrid,verticalGrid}=options.formatting??{horizontalGrid:options.grid,verticalGrid:options.grid};
  const template=createPlotlyThemeTemplate(options.presetId,options.overrides).layout;
  const colors=rampFor(settings,template),width=settings.cellSize,length=variables.length;
  const textSize=Math.min(template.font.size,Math.max(9,width/4.2));
  const labelSize=formatting.tickFontSize??Math.min(template.font.size,Math.max(9,width/3.6));
  const left=Math.min(210,Math.max(104,...variables.map(({label})=>label.length*labelSize*.55+20)));
  const legend=showChartLegend(options,0,{colorScale:true})?legendPosition(options,host.clientWidth||left+width*length,1):null;
  const lower=settings.triangle==='lower';
  const titleHeight=(options.title?32:0)+(!lower&&options.horizontalLabel?22:0);
  const labelBand=(settings.labelAngle===0?38:settings.labelAngle===45?120:155)+
    (labelMode==='wrap'?labelSize*2:0);
  const top=(lower?18:labelBand)+titleHeight+(legend==='top'?40:0);
  const matrixBottom=top+width*length;
  const columnY=lower?matrixBottom:0;
  const columnHeight=lower?labelBand+(options.horizontalLabel?22:0):top;
  const columnEnd=lower?columnY+columnHeight:matrixBottom;
  const height=columnEnd+(legend==='bottom'?58:18),viewWidth=left+width*length+(legend==='right'?76:22);
  const node=(tag,attrs={},label)=>{
    const element=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [key,value] of Object.entries(attrs))element.setAttribute(key,value);
    if(label!==undefined)element.textContent=label;
    return element;
  };
  const columnBudget=settings.labelAngle?18:Math.max(3,Math.floor((width-5)/(labelSize*.72)));
  const rowBudget=Math.floor((left-24)/(labelSize*.72));
  const labelBudget=Math.min(columnBudget,rowBudget);
  const useKey=labelMode==='auto'&&(new Set(variables.map(({label})=>label)).size!==length||
    variables.some(({label})=>Array.from(label).length>labelBudget));
  const names=variables.map(({label},index)=>useKey?'V'+String(index+1).padStart(2,'0'):label);
  const scroller=document.createElement('div');
  scroller.className='pp-correlation-chart';scroller.tabIndex=0;
  scroller.setAttribute('role','region');scroller.setAttribute('aria-label','Correlation heatmap. Open Show data summary for the accessible pair table.');
  const description=document.createElement('p');description.className='pp-note';
  const pairCount=matrix.reduce((sum,row,i)=>sum+row.slice(0,i).filter((cell,j)=>correlationCellState(cell,i,j,settings)==='visible').length,0);
  const filter=[settings.pMax!==null?(settings.adjust==='bh'?'q':'p')+' ≤ '+settings.pMax:null,
    settings.minAbsR!==null?'|r| ≥ '+settings.minAbsR:null,settings.direction!=='both'?settings.direction+' only':null].filter(Boolean);
  description.textContent='Pearson r · '+(data.request.options.missing==='pairwise'?'Pairwise':'Listwise')+
    ' complete rows · '+testedPairs+' tested pairs. '+(filter.length?'Filter '+filter.join(' and ')+'. ':'')+
    (pairCount?pairCount+' visible pairs.':'No off-diagonal pairs are visible. Check your filter or the worksheet data.')+
    ' '+(settings.adjust==='bh'?'q adjusts the tested pairs for multiple comparisons.':'Raw p-values are two-sided and unadjusted for multiple comparisons.')+
    ' Significance requires at least three eligible pairs.';
  host.append(description,scroller);
  const svg=node('svg',{width:viewWidth,height,viewBox:'0 0 '+viewWidth+' '+height,
    role:'img','aria-label':'Pearson correlation matrix','font-family':template.font.family,fill:template.font.color});
  svg.append(node('rect',{x:0,y:0,width:viewWidth,height,fill:template.plot_bgcolor}));
  addSvgSeriesKey(document,svg,[['r = −1',sampleRamp(colors,-1)],['r = 0',sampleRamp(colors,0)],['r = +1',sampleRamp(colors,1)]]);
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
    const row=node('text',{x:left-7,y,dy:'.35em','text-anchor':'end','font-size':labelSize},names[i]);
    const column=node('text',{x,y:columnTextY,'font-size':labelSize,'text-anchor':settings.labelAngle?(lower?'end':'start'):'middle',
      ...(settings.labelAngle?{transform:'rotate(-'+settings.labelAngle+' '+x+' '+columnTextY+')'}:{})},
      names[i]);
    if(labelMode!=='hide'){
      svgLabel(row,names[i],rowBudget,labelMode);
      svgLabel(column,names[i],columnBudget,labelMode);
      row.append(node('title',{},label));column.append(node('title',{},label));
      rowHeaders.append(row);columnHeaders.append(column);
    }
    for(const [j,cell] of matrix[i].entries()){
      const state=correlationCellState(cell,i,j,settings);
      if(state==='hidden')continue;
      const x0=left+j*width,y0=top+i*width;
      const fill=state==='visible'?sampleRamp(colors,cell.r):
        state==='filtered'?template.plot_bgcolor:mix(template.plot_bgcolor,template.font.color,.13);
      const group=node('g',{'data-status':state,'data-row':i,'data-column':j});
      group.append(node('title',{},pairDescription(cell,label,variables[j].label,settings,state)),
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
        ...(settings.showP&&i!==j?[(settings.adjust==='bh'?'q ':'p ')+pText(settings.adjust==='bh'?cell.q:cell.p,cell.r,null,3)]:[]),
      ]:state==='unavailable'?['—']:[];
      for(const [index,line] of lines.entries()){
        group.append(node('text',{x:x0+width/2,y:y0+width/2+(index-(lines.length-1)/2)*textSize*1.22,
          dy:'.35em','font-size':textSize,'text-anchor':'middle',fill:labelColor(fill),'pointer-events':'none',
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
        height:vertical?segment:10,fill:sampleRamp(colors,vertical?1-i/63*2:i/63*2-1)}));
    }
    for(const [fraction,value,anchor] of [[0,'−1','start'],[.5,'0','middle'],[1,'+1','end']]){
      key.append(node('text',{x:x0+(vertical?17:fraction*lengthPx),y:y0+(vertical?(1-fraction)*lengthPx+4:26),
        'text-anchor':vertical?'start':anchor,'font-size':labelSize},value));
    }
  }
  scroller.append(svg);
  scroller.dataset.ppChartFrame='';
  let scale=1;
  const positionHeaders=()=>{
    // Scroll offsets use CSS pixels while the SVG headers use viewBox units.
    const scrollLeft=scroller.scrollLeft/scale,scrollTop=scroller.scrollTop/scale;
    rowHeaders.setAttribute('transform','translate('+scrollLeft+' 0)');
    const viewportHeight=scroller.clientHeight/scale;
    const columnOffset=lower?(viewportHeight>columnHeight?Math.min(0,scrollTop+viewportHeight-columnEnd):0):scrollTop;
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
  const resize=()=>{
    if(!host.clientWidth)return;
    const manualHeight=chartHeight(scroller);
    const availableWidth=manualHeight?host.clientWidth:Math.min(host.clientWidth,896);
    const availableHeight=manualHeight??600;
    const fit=Math.min(availableWidth/viewWidth,availableHeight/height);
    // Keep dense matrices legible and scrollable when the entire grid cannot fit.
    scale=Math.max(36/width,manualHeight?fit:Math.min(2,fit));
    svg.setAttribute('width',viewWidth*scale);
    svg.setAttribute('height',height*scale);
    positionHeaders();
  };
  const stopResize=observeChartSize(host,resize);
  resize();
  let key;
  if(useKey){
    key=document.createElement('details');
    key.className='pp-correlation-key';
    const heading=document.createElement('summary'),list=document.createElement('ul');
    heading.textContent='Variable key ('+length+')';
    for(const [i,{label}] of variables.entries()){
      const item=document.createElement('li');
      item.textContent=names[i]+' — '+label;
      list.append(item);
    }
    key.append(heading,list);
    host.insertBefore(key,scroller);
  }

  return {
    dispose(){stopResize();description.remove();key?.remove();scroller.remove();},
    async image(format){
      const view=document.defaultView;
      const output=svg.cloneNode(true);
      output.querySelectorAll('[transform^="translate("]').forEach(element=>element.removeAttribute('transform'));
      const headers=output.querySelector('[data-role="heatmap-column-headers"]');
      output.insertBefore(headers,output.querySelector('[data-role="heatmap-cells"]').nextSibling);
      output.querySelector('rect[visibility]').setAttribute('visibility','hidden');
      let exportHeight=height;
      if(useKey){
        const fontSize=Math.min(14,template.font.size),lineHeight=fontSize+6;
        const capacity=Math.max(10,Math.floor((viewWidth-48)/fontSize));
        let y=height+lineHeight;
        output.append(node('text',{x:16,y,'font-size':fontSize,'font-weight':'bold'},'Variable key'));
        for(const [i,{label}] of variables.entries()){
          const characters=Array.from(label);
          for(let offset=0;offset<characters.length||offset===0;offset+=capacity){
            y+=lineHeight;
            output.append(node('text',{x:offset?64:16,y,'font-size':fontSize},
              (offset?'':names[i]+' — ')+characters.slice(offset,offset+capacity).join('')));
          }
        }
        exportHeight=y+lineHeight;
        output.setAttribute('height',exportHeight);
        output.setAttribute('viewBox','0 0 '+viewWidth+' '+exportHeight);
        output.firstElementChild.setAttribute('height',exportHeight);
      }
      const imageSize={width:Math.round(viewWidth*scale),height:Math.round(exportHeight*scale)};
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

export function renderCorrelationSummary(document,data,graph,host){
  let formatting;
  let settings;
  const {variables,matrix}=data.result;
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
  for(const label of ['Variable 1','Variable 2','Eligible pairs','Pearson r','Two-sided p','BH q','Display']){
    const cell=document.createElement('th');cell.textContent=label;cell.scope='col';head.append(cell);
  }
  const pairs=[];
  for(let i=0;i<variables.length;i++)for(let j=0;j<i;j++){
    const cell=matrix[i][j];
    pairs.push({cell,a:variables[j].label,b:variables[i].label,i,j});
  }
  function displayPairs(){
    const rows=pairs.map(pair=>({...pair,state:correlationCellState(pair.cell,pair.i,pair.j,settings)}))
      .filter(({state})=>!matching.checked||state==='visible');
    const rank=sortOptions[Number(sort.value)][1];
    if(rank)rows.sort((first,second)=>rank(first.cell)-rank(second.cell));
    body.replaceChildren();
    for(const {cell,a,b,state} of rows){
      const {n,r,p,q}=cell;
      const status=state==='filtered'?'Filtered: '+correlationFilterReasons(cell,settings).join('; '):
        state==='unavailable'?unavailableReason(cell):'Visible';
      const row=body.insertRow();
      for(const value of [a,b,n,r===null?'—':r.toPrecision(6),pText(p,r,settings.adjust==='raw'?settings.pMax:null),
        pText(q,r,settings.adjust==='bh'?settings.pMax:null),status])row.insertCell().textContent=value;
    }
    count.textContent=rows.length+' of '+pairs.length+' pairs';
  }
  sort.addEventListener('change',displayPairs);
  matching.addEventListener('change',displayPairs);
  function update(nextGraph){
    const nextFormatting=nextGraph.formatting?.correlation;
    if(settings&&formatting===nextFormatting)return;
    formatting=nextFormatting;
    settings={...CORRELATION_DEFAULTS,...formatting,triangle:'full'};
    matching.disabled=settings.pMax===null&&settings.minAbsR===null&&settings.direction==='both';
    if(matching.disabled)matching.checked=false;
    displayPairs();
  }
  update(graph);
  host.append(controls,table);
  return update;
}

export function correlationCsv(data,graph){
  const settings={...CORRELATION_DEFAULTS,...graph.formatting?.correlation,triangle:'full'};
  const {variables,matrix}=data.result;
  const quote=value=>'"'+(/^\s*[=+@-]|^[\t\r\n]/.test(value)?"'"+value:value).replaceAll('"','""')+'"';
  const parts=['variable_1,variable_2,n,pearson_r,p_two_sided,q_bh,display\r\n'];
  for(let i=0;i<variables.length;i++)for(let j=0;j<i;j++){
    const cell=matrix[i][j],{n,r,p,q}=cell;
    parts.push([quote(variables[j].label),quote(variables[i].label),n,r??'',p??'',q??'',correlationCellState(cell,i,j,settings)].join(',')+'\r\n');
  }
  return parts;
}
