import {MATRIX_DEFAULTS} from './scatter-matrix-format.mjs';
import {MATRIX_DENSITY_CELLS,MATRIX_HISTOGRAM_BINS,matrixDomain,matrixPosition,matrixValue} from './scatter-matrix.mjs';
import {createPlotlyThemeTemplate} from './plotly-theme-adapter.mjs';
import {correlationCsv,renderCorrelationSummary} from './correlation-render.mjs';

const NS='http://www.w3.org/2000/svg';
const axisNumber=value=>String(Number(value.toPrecision(4)));
const pLabel=(p,r)=>p===null?'—':p===0&&Math.abs(r)<1?'<1e-320':String(Number(p.toPrecision(5)));
const stars=p=>p===null?'':p<.001?'***':p<.01?'**':p<.05?'*':'';
const coord=value=>Number(value.toFixed(2));
let matrixInstance=0;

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

function distribution(counts,settings){
  const n=counts.reduce((sum,count)=>sum+count,0);
  if(!n)return {bins:[],curve:[]};
  const width=MATRIX_HISTOGRAM_BINS/settings.bins;
  const scale=settings.histogramScale==='percent'?100/n:1;
  const bins=Array.from({length:settings.bins},(_,i)=>
    counts.subarray(i*width,(i+1)*width).reduce((sum,count)=>sum+count,0)*scale);
  const mean=counts.reduce((sum,count,i)=>sum+(i+.5)*count,0)/n;
  const variance=counts.reduce((sum,count,i)=>sum+(i+.5-mean)**2*count,0)/Math.max(1,n-1);
  const bandwidth=Math.max(.6,1.06*Math.sqrt(variance)*n**(-.2))*settings.smoothing;
  const curve=Array.from({length:129},(_,i)=>{
    const position=i/128;
    const estimate=counts.reduce((sum,count,j)=>sum+count*Math.exp(-.5*((position*MATRIX_HISTOGRAM_BINS-j-.5)/bandwidth)**2),0);
    const normalizer=bandwidth*Math.sqrt(2*Math.PI);
    const height=settings.diagonal==='density'?estimate/n*MATRIX_HISTOGRAM_BINS/normalizer:estimate*width*scale/normalizer;
    return [position,height];
  });
  return {bins,curve};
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
}

export function renderScatterMatrix(document,host,data,options){
  const {variables,pairs,groups,domains,histogram,testedPairs,eligibleRows,sourceRows,hoverLabels,hoverRows}=data.result;
  const settings={...MATRIX_DEFAULTS,...options.formatting?.scatterMatrix};
  const layout=createPlotlyThemeTemplate(options.presetId,options.overrides).layout;
  const typography=layout.font.color,paper=layout.paper_bgcolor,background=layout.plot_bgcolor;
  const horizontalGrid=options.formatting?.horizontalGrid??options.grid,verticalGrid=options.formatting?.verticalGrid??options.grid;
  const colorOverrides=new Map(settings.colors?.map(({key,color})=>[key,color]));
  const colors=groups.map(({key},i)=>colorOverrides.get(key)??layout.colorway[i%layout.colorway.length]);
  const manual=new Map(settings.axes?.map(axis=>[axis.id,axis]));
  const axes=variables.map(({id},i)=>{
    const axis=manual.get(id);
    if(axis?.min==null)return domains[i];
    return matrixDomain(axis.min,axis.max);
  });
  const size=variables.length,cell=settings.cellSize,gap=5,stride=cell+gap;
  const font=Math.max(9,Math.min(14,layout.font.size));
  const shorten=(text,limit)=>{const chars=Array.from(text);return chars.length<=limit?text:chars.slice(0,limit-1).join('')+'…';};
  const budget=Math.max(10,Math.floor((cell-14)/(font*.65)));
  const useKey=new Set(variables.map(({label})=>label)).size!==size||variables.some(({label})=>shorten(label,budget)!==label);
  const names=variables.map(({label},index)=>useKey?'V'+(index+1):label);
  const left=settings.ticks?83:38,showLegend=options.legend&&groups.length>1,legendColumns=2;
  const legendHeight=showLegend?Math.ceil(colors.length/legendColumns)*20+8:0;
  const top=45+(options.title?26:0)+(options.horizontalLabel?18:0)+legendHeight;
  const span=size*stride-gap,width=left+span+35,height=top+span+(settings.ticks?34:14);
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
    (fitVisible&&settings.intervals!=='none'?' Fit intervals are pointwise 95%.':'')+
    ([settings.upper,settings.lower].includes('density')&&groups.length>1?' 2D density bins combine all groups.':'');
  const svg=node('svg',{width,height,viewBox:'0 0 '+width+' '+height,role:'img',
    'aria-label':'Scatter Matrix for '+variables.map(({label})=>label).join(', '),
    'font-family':layout.font.family,'font-size':font,fill:typography});
  svg.append(rect(0,0,width,height,{fill:paper}));
  if(options.title)svg.append(text(left,24,options.title,{'text-anchor':'start','font-size':layout.title.font.size,'font-weight':'bold'}));
  if(options.horizontalLabel)svg.append(text(left+span/2,options.title?46:22,options.horizontalLabel));
  if(options.verticalLabel)svg.append(text(16,top+span/2,options.verticalLabel,{transform:'rotate(-90 16 '+(top+span/2)+')'}));

  if(showLegend){
    groups.forEach(({label},i)=>{
      const x=left+(i%legendColumns)*span/legendColumns,y=top-36-legendHeight+20*Math.floor(i/legendColumns)+14;
      svg.append(path(matrixMarker(x+4,y-4,4,settings.marker),{fill:colors[i],stroke:colors[i]}));
      const limit=Math.floor((span/legendColumns-20)/(font*.64));
      const item=text(x+14,y,shorten(label,limit),{'text-anchor':'start'});
      item.append(node('title',{},label));svg.append(item);
    });
  }

  const headers=node('g',{'data-role':'scatter-matrix-headers'});
  for(let i=0;i<size;i++){
    const x=left+i*stride,y=top+i*stride;
    const topLabel=text(x+cell/2,top-8,names[i],{'font-weight':'bold'});
    topLabel.append(node('title',{},variables[i].label));headers.append(topLabel);
    const rowLabel=text(left-54,y+cell/2,names[i],{transform:'rotate(-90 '+(left-54)+' '+(y+cell/2)+')','font-weight':'bold'});
    if(settings.ticks){rowLabel.append(node('title',{},variables[i].label));headers.append(rowLabel);}
    else{
      const label=text(left-11,y+cell/2,names[i],{transform:'rotate(-90 '+(left-11)+' '+(y+cell/2)+')','font-weight':'bold'});
      label.append(node('title',{},variables[i].label));headers.append(label);
    }
  }
  const panels=node('g',{'data-role':'scatter-matrix-panels'}),definitions=node('defs');
  svg.append(definitions,headers,panels);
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
    if(type==='correlation'&&!diagonal){
      const metrics=[];
      if(settings.showR)metrics.push(pair.r===null?'r = —':'r = '+pair.r.toFixed(settings.decimals)+
        (settings.significance==='stars'?stars(pair.p):''));
      if(settings.significance==='p'||settings.significance==='q'){
        const adjusted=settings.significance==='q';
        metrics.push((adjusted?'q ':'p ')+pLabel(adjusted?pair.q:pair.p,pair.r));
      }else if(settings.significance==='stars'&&!settings.showR)metrics.push(stars(pair.p)||'—');
      if(settings.showN||pair.r===null)metrics.push('n = '+pair.n);
      metrics.forEach((value,k)=>panel.append(text(cell/2,cell/2+(k-(metrics.length-1)/2)*18,value)));
    }else if(type==='label'&&diagonal){
      panel.append(text(cell/2,cell/2,names[i],{'font-weight':'bold'}));
    }else{
      for(const proportion of [0,.5,1]){
        const a=pad+proportion*extent;
        if(verticalGrid)plot.append(line(a,pad,a,pad+extent,{stroke:layout.xaxis.gridcolor}));
        if(horizontalGrid)plot.append(line(pad,a,pad+extent,a,{stroke:layout.yaxis.gridcolor}));
      }
      if(diagonal){
        const series=histogram[i].map(counts=>distribution(counts,settings));
        const showBars=type!=='density',showCurve=type!=='histogram';
        const max=Math.max(Number.MIN_VALUE,...series.flatMap(({bins,curve})=>[
          ...(showBars?bins:[]),...(showCurve?curve.map(([,height])=>height):[])]));
        const tx=position=>x(matrixValue(position,domains[i]));
        series.forEach(({bins},group)=>{
          if(!showBars)return;
          bins.forEach((value,b)=>{
            if(!value)return;
            const start=tx(b/settings.bins),end=tx((b+1)/settings.bins);
            const height=value/max*extent;
            plot.append(rect(start,pad+extent-height,Math.max(0,end-start),height,
              {fill:colors[group],stroke:colors[group],'fill-opacity':.38,'stroke-width':.5}));
          });
        });
        series.forEach(({curve},group)=>{
          if(!showCurve||!curve.length)return;
          const points=curve.map(([value,density])=>[coord(tx(value)),coord(pad+extent-density/max*extent)]);
          const d='M'+points.map(point=>point.join(' ')).join('L');
          if(settings.densityFill)plot.append(path(d+'L'+points.at(-1)[0]+' '+(pad+extent)+'H'+points[0][0]+'Z',
            {fill:colors[group],'fill-opacity':.20}));
          plot.append(path(d,{fill:'none',stroke:colors[group],'stroke-width':options.overrides?.lineWidth??1.7}));
        });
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
          const radius=settings.markerSize/2,color=colors[group];
          const d=sample.map(([a,b,row])=>{
            const vx=reverse?b:a,vy=reverse?a:b,sx=x(vx),sy=y(vy);
            if(sx<pad||sx>pad+extent||sy<pad||sy>pad+extent)return '';
            markers.push({x:sx,y:sy,vx,vy,row,group});
            return matrixMarker(sx,sy,radius,settings.marker);
          }).join('');
          if(d)plot.append(path(d,{fill:color,stroke:color,opacity:settings.opacity,'stroke-width':.45}));
        });
        hitTests.set(i*size+j,markers);
        if(type==='fit'){
          const fits=reverse?pair.reverse:pair.forward;
          const grouped=settings.fitScope==='group'&&Boolean(fits.groups);
          const selected=grouped?fits.groups:fits.all;
          selected.forEach((fit,group)=>{
            if(!fit.ok)return;
            const color=settings.fitColor||(grouped?colors[group]:typography);
            const bands=fit.intervals;
            for(const kind of ['prediction','confidence']){
              if(!bands?.[kind]||settings.intervals!==kind&&settings.intervals!=='both')continue;
              const limits=bands[kind];
              const area=bands.x.map((value,k)=>coord(x(value))+' '+coord(y(limits.upper[k])));
              area.push(...bands.x.map((value,k)=>coord(x(value))+' '+coord(y(limits.lower[k]))).reverse());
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
      if(settings.ticks){
        for(const tick of [0,.5,1]){
          const pos=pad+tick*extent;
          if(tickIndices[j].bottom===i)panel.append(text(pos,cell+12,axisNumber(matrixValue(tick,axes[j])),{'font-size':8}));
          if(tickIndices[i].left===j)panel.append(text(-4,cell-pos+3,axisNumber(matrixValue(tick,axes[i])),
            {'text-anchor':'end','font-size':8}));
        }
      }
    }
    panels.append(panel);
  }

  const tooltip=document.createElement('div');
  tooltip.className='pp-scatter-matrix-tooltip';tooltip.hidden=true;
  svg.addEventListener('pointermove',event=>{
    const bounds=svg.getBoundingClientRect(),px=(event.clientX-bounds.left)*width/bounds.width-left;
    const py=(event.clientY-bounds.top)*height/bounds.height-top;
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

  return {
    dispose(){notes.remove();key?.remove();scroller.remove();tooltip.remove();},
    async image(format){
      const output=svg.cloneNode(true),view=document.defaultView;
      const exportHeight=height+keyHeight;
      if(useKey){
        output.setAttribute('height',exportHeight);output.setAttribute('viewBox','0 0 '+width+' '+exportHeight);
        output.firstElementChild.setAttribute('height',exportHeight);
        variables.forEach(({label},i)=>output.append(text(16,height+20+i*18,names[i]+' — '+label,{'text-anchor':'start'})));
      }
      const source='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new view.XMLSerializer().serializeToString(output));
      if(format==='svg')return source;
      const bitmap=new view.Image();
      await new Promise((resolve,reject)=>{
        bitmap.onload=resolve;bitmap.onerror=()=>reject(new Error('The Scatter Matrix image could not be exported.'));bitmap.src=source;
      });
      const canvas=document.createElement('canvas');canvas.width=width;canvas.height=exportHeight;
      canvas.getContext('2d').drawImage(bitmap,0,0);
      return canvas.toDataURL(format==='jpeg'?'image/jpeg':'image/png');
    },
  };
}
