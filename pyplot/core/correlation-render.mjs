import {CORRELATION_DEFAULTS,correlationCellState} from './correlation-format.mjs';
import {createPlotlyThemeTemplate} from './plotly-theme-adapter.mjs';
import {getPalette} from './theme-catalog.mjs';

const pText=value=>value===null?'—':value===0?'0':value<.001?value.toExponential(1):value.toFixed(3);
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
  return .2126*channels[0]+.7152*channels[1]+.0722*channels[2]>.179?'#111111':'#ffffff';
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

function pairDescription(cell,a,b){
  const {r,p,q,n,reason}=cell;
  const details=r===null?(reason==='CONSTANT_VARIABLE'?'Constant variable':n<2?'Fewer than two eligible pairs':'Coefficient unavailable'):'r = '+r.toPrecision(6);
  return a+' × '+b+': '+details+', p = '+pText(p)+', q = '+pText(q)+', n = '+n;
}

export function renderCorrelationHeatmap(document,host,data,options){
  const {variables,matrix,testedPairs}=data.result;
  const settings={...CORRELATION_DEFAULTS,...options.formatting?.correlation};
  const {horizontalGrid,verticalGrid}=options.formatting??{horizontalGrid:options.grid,verticalGrid:options.grid};
  const template=createPlotlyThemeTemplate(options.presetId,options.overrides).layout;
  const colors=rampFor(settings,template),width=settings.cellSize,length=variables.length;
  const textSize=Math.min(template.font.size,Math.max(9,width/4.2));
  const labelSize=Math.min(template.font.size,Math.max(9,width/3.6));
  const left=Math.min(210,Math.max(104,...variables.map(({label})=>label.length*labelSize*.55+20)));
  const top=(settings.labelAngle===0?38:settings.labelAngle===45?120:155)+(options.title?32:0)+(options.horizontalLabel?22:0);
  const height=top+width*length+(options.legend?58:18),viewWidth=left+width*length+22;
  const node=(tag,attrs={},label)=>{
    const element=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [key,value] of Object.entries(attrs))element.setAttribute(key,value);
    if(label!==undefined)element.textContent=label;
    return element;
  };
  const clean=(value,size)=>value.length>size?value.slice(0,Math.max(size-1,1))+'…':value;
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
  if(options.title)svg.append(node('text',{x:left,y:23,'font-size':template.title.font.size},options.title));
  if(options.horizontalLabel)svg.append(node('text',{x:left+width*length/2,y:options.title?49:21,'font-size':labelSize+1,'text-anchor':'middle'},options.horizontalLabel));
  if(options.verticalLabel)svg.append(node('text',{x:14,y:top+width*length/2,transform:'rotate(-90 14 '+(top+width*length/2)+')','font-size':labelSize+1,'text-anchor':'middle'},options.verticalLabel));
  const cells=node('g',{'data-role':'heatmap-cells'});
  for(const [i,{label}] of variables.entries()){
    const x=left+(i+.5)*width,y=top+(i+.5)*width;
    const row=node('text',{x:left-7,y,dy:'.35em','text-anchor':'end','font-size':labelSize},clean(label,Math.floor((left-24)/(labelSize*.59))));
    const column=node('text',{x,y:top-9,'font-size':labelSize,'text-anchor':settings.labelAngle?'start':'middle',
      ...(settings.labelAngle?{transform:'rotate(-'+settings.labelAngle+' '+x+' '+(top-9)+')'}:{})},
      clean(label,settings.labelAngle?18:Math.max(3,Math.floor((width-5)/(labelSize*.59)))));
    row.append(node('title',{},label));column.append(node('title',{},label));svg.append(row,column);
    for(const [j,cell] of matrix[i].entries()){
      const state=correlationCellState(cell,i,j,settings);
      if(state==='hidden')continue;
      const x0=left+j*width,y0=top+i*width;
      const fill=state==='visible'?sampleRamp(colors,cell.r):
        state==='filtered'?template.plot_bgcolor:mix(template.plot_bgcolor,template.font.color,.13);
      const group=node('g',{'data-status':state,'data-row':i,'data-column':j});
      group.append(node('title',{},pairDescription(cell,label,variables[j].label)+(state==='filtered'?' (filtered)':'')),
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
        ...(settings.showP&&i!==j?[(settings.adjust==='bh'?'q ':'p ')+pText(settings.adjust==='bh'?cell.q:cell.p)]:[]),
      ]:state==='unavailable'?['—']:[];
      for(const [index,line] of lines.entries()){
        group.append(node('text',{x:x0+width/2,y:y0+width/2+(index-(lines.length-1)/2)*textSize*1.22,
          dy:'.35em','font-size':textSize,'text-anchor':'middle',fill:labelColor(fill),'pointer-events':'none'},line));
      }
      cells.append(group);
    }
  }
  svg.append(cells);
  if(options.legend){
    const legendWidth=Math.min(240,width*length),x0=left,y0=top+width*length+15;
    for(let i=0;i<64;i++)svg.append(node('rect',{x:x0+i*legendWidth/64,y:y0,width:legendWidth/64+.2,height:10,fill:sampleRamp(colors,i/63*2-1)}));
    for(const [fraction,value,anchor] of [[0,'−1','start'],[.5,'0','middle'],[1,'+1','end']])
      svg.append(node('text',{x:x0+fraction*legendWidth,y:y0+26,'text-anchor':anchor,'font-size':labelSize},value));
  }
  scroller.append(svg);

  return {
    dispose(){description.remove();scroller.remove();},
    async image(format){
      const view=document.defaultView;
      const content=new view.XMLSerializer().serializeToString(svg);
      const source='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(content);
      if(format==='svg')return source;
      const image=new view.Image();
      await new Promise((resolve,reject)=>{
        image.onload=resolve;image.onerror=()=>reject(new Error('The heatmap image could not be exported.'));image.src=source;
      });
      const canvas=document.createElement('canvas');canvas.width=viewWidth;canvas.height=height;
      canvas.getContext('2d').drawImage(image,0,0);
      return canvas.toDataURL(format==='jpeg'?'image/jpeg':'image/png');
    },
  };
}

export function renderCorrelationSummary(document,data,graph,host){
  const settings={...CORRELATION_DEFAULTS,...graph.formatting?.correlation};
  const {variables,matrix}=data.result;
  const table=document.createElement('table'),caption=table.createCaption(),head=table.createTHead().insertRow(),body=table.createTBody();
  caption.textContent='Pearson correlation pairs';
  for(const label of ['Variable 1','Variable 2','Eligible pairs','Pearson r','Two-sided p','BH q','Display']){
    const cell=document.createElement('th');cell.textContent=label;cell.scope='col';head.append(cell);
  }
  for(let i=0;i<variables.length;i++)for(let j=0;j<i;j++){
    const cell=matrix[i][j],{n,r,p,q}=cell;
    const row=body.insertRow();
    const state=correlationCellState(cell,i,j,{...settings,triangle:'full'});
    for(const value of [variables[j].label,variables[i].label,n,r===null?'—':r.toPrecision(6),pText(p),pText(q),state])
      row.insertCell().textContent=value;
  }
  host.append(table);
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
