import {adaptiveFormat,chartLabel,legendPosition,showChartLegend} from './adaptive-chart-format.mjs';
import {chartHeight,MAX_CHART_SIZE,observeChartSize} from './chart-sizing.mjs';
import {CORRELATION_BUBBLE_DEFAULTS,correlationCellState} from './correlation-format.mjs';
import {correlationDescription,correlationPairDescription,correlationPText,correlationRamp} from './correlation-render.mjs';
import {createPlotlyThemeTemplate} from './plotly-theme-adapter.mjs';

const escape=text=>String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const toolbar={displaylogo:false,displayModeBar:'hover',scrollZoom:false,modeBarButtons:[
  ['zoom2d','pan2d','select2d','lasso2d'],['zoomIn2d','zoomOut2d','autoScale2d','resetScale2d'],
]};

export function correlationBubblePoints({variables,matrix},settings){
  return matrix.flatMap((row,i)=>row.flatMap((cell,j)=>{
    const state=correlationCellState(cell,i,j,settings);
    if(state==='hidden'||state==='filtered'&&settings.filteredBubbles==='hide')return [];
    return [{x:j,y:i,r:cell.r,state,detail:correlationPairDescription(cell,variables[i].label,variables[j].label,settings,state),
      label:state!=='visible'?'':[
        ...(settings.showR?[cell.r.toFixed(settings.digits)]:[]),
        ...(settings.showP&&i!==j?[(settings.adjust==='bh'?'q ':'p ')+correlationPText(settings.adjust==='bh'?cell.q:cell.p,cell.r,null,3)]:[]),
      ].join('<br>')}];
  }));
}

function bubbleDiameter(r,max){return max*Math.sqrt(Math.abs(r));}

function sizeKey(layout,max,foreground,position){
  const samples=[.15,.35,.65,1],vertical=position==='right';
  const span=Math.min(25,max),unitX=46,unitY=28;
  const base=position==='top'?1:0;
  const offset=position==='top'?36:-layout.margin.b+34;
  layout.annotations.push({xref:'paper',yref:'paper',x:vertical?1:0,y:vertical ? .36 : base,
    xshift:vertical?21:0,yshift:vertical?0:offset+16,xanchor:'left',showarrow:false,text:'Bubble area |r|'});
  for(const [index,r] of samples.entries()){
    const radius=bubbleDiameter(r,span)/2;
    const x=vertical?1:0,y=vertical ? .36 : base;
    const px=vertical?25:12+index*unitX,py=vertical?-23-index*unitY:offset-2;
    layout.shapes.push({type:'circle',xref:'paper',yref:'paper',xsizemode:'pixel',ysizemode:'pixel',xanchor:x,yanchor:y,
      x0:px-radius,x1:px+radius,y0:py-radius,y1:py+radius,fillcolor:foreground,line:{width:0}});
    layout.annotations.push({xref:'paper',yref:'paper',x,y,xshift:px+(vertical?16:0),yshift:py-(vertical?0:17),
      showarrow:false,xanchor:vertical?'left':'center',text:r.toFixed(2)});
  }
}

export function renderCorrelationBubbleMatrix(document,host,data,graph,loadRenderer,onReady,onError){
  const settings={...CORRELATION_BUBBLE_DEFAULTS,...graph.formatting?.correlation};
  const adaptive=adaptiveFormat(graph),template=createPlotlyThemeTemplate(graph.presetId,graph.overrides);
  const colors=correlationRamp(settings,template.layout,true);
  const {variables}=data.result,count=variables.length,points=correlationBubblePoints(data.result,settings);
  const indices=variables.map((_,i)=>i);
  const description=document.createElement('p');description.className='pp-note';
  description.textContent=correlationDescription(data,settings);
  const frame=document.createElement('div');frame.className='pp-correlation-bubbles';frame.dataset.ppChartFrame='';
  frame.setAttribute('role','region');frame.setAttribute('aria-label','Correlation Bubble Matrix chart');
  const plot=document.createElement('div');frame.append(plot);
  const report=document.createElement('output');report.className='pp-note';report.setAttribute('role','status');report.hidden=true;
  host.append(description,frame,report);
  const lower=settings.triangle!=='upper',fixed=[-.5,count-.5];
  let active=true,renderer,stop,dimensions,rendering=false,pending=false;

  function build(width,height,legendOverride){
    const fontSize=adaptive.tickFontSize??template.layout.font.size;
    const labels=adaptive.labels!=='hide';
    const longest=Math.max(...variables.map(({label})=>[...label].length));
    const legend=legendOverride??showChartLegend(graph,0,{colorScale:true});
    let position=legend?legendPosition(graph,width,1):null;
    if(position==='right'&&width<440)position='bottom';
    const left=labels?Math.min(Math.ceil(longest*fontSize*.65)+32,Math.floor(width*.4)):22;
    const right=position==='right'?118:18;
    const available=width-left-right;
    const angle=settings.labelAngle==='auto'?(Math.min(available,height)/count>=longest*fontSize*.65?0:
      available/count>=fontSize*1.8?-45:-90):-settings.labelAngle;
    const labelDepth=labels?Math.min(Math.round(height*.36),angle?Math.ceil(longest*fontSize*.65)+10:fontSize+14):12;
    const keyHeight=settings.showSizeLegend?85:50;
    const margin={l:left+(graph.verticalLabel?10:0),r:right,
      t:(graph.title?48:15)+(lower?0:labelDepth)+(position==='top'?keyHeight:0),
      b:(lower?labelDepth:12)+(graph.horizontalLabel?22:0)+(position==='bottom'?keyHeight:0),autoexpand:false};
    const cell=Math.max(1,Math.min(width-margin.l-margin.r,height-margin.t-margin.b)/count);
    const maxDiameter=cell*settings.bubbleSize/100;
    const key={thickness:10,outlinewidth:0,tickvals:[-1,-.5,0,.5,1],title:{text:'Pearson r',side:'top'},
      ...(position==='right'?{x:1.02,xanchor:'left',y:1,yanchor:'top',len:settings.showSizeLegend ? .56 : .9}:
        {orientation:'h',x:1,xanchor:'right',y:position==='top'?1:0,yanchor:position==='top'?'bottom':'top',
          ypad:position==='top'?5:(lower?labelDepth:12)+(graph.horizontalLabel?22:0),len:.44})};
    const layout={template,width,height,margin,dragmode:'zoom',hovermode:'closest',uirevision:'correlation-bubble-matrix',
      ...(graph.title?{title:{text:escape(graph.title),x:.5,xanchor:'center'}}:{}),
      shapes:[],annotations:[],showlegend:false,
      coloraxis:{colorscale:colors.map((color,i)=>[i/(colors.length-1),color]),cmin:-1,cmax:1,showscale:Boolean(position),colorbar:key}};
    const labelBudget=Math.max(6,Math.floor(left/(fontSize*.65)));
    const names=variables.map(({label})=>adaptive.labels==='wrap'
      ? chartLabel(label,labelBudget,'wrap').split('\n').map(escape).join('<br>')
      : escape(label));
    const axis={type:'linear',tickmode:'array',tickvals:indices,ticktext:names,showticklabels:labels,
      tickfont:{size:fontSize},showline:false,zeroline:false,ticks:'',constrain:'domain'};
    layout.xaxis={...axis,side:lower?'bottom':'top',tickangle:angle,range:fixed.slice(),
      showgrid:graph.formatting?.verticalGrid??graph.grid,title:{text:escape(graph.horizontalLabel)}};
    layout.yaxis={...axis,range:fixed.slice().reverse(),scaleanchor:'x',scaleratio:1,
      showgrid:graph.formatting?.horizontalGrid??graph.grid,title:{text:escape(graph.verticalLabel)}};
    if(position&&settings.showSizeLegend)sizeKey(layout,maxDiameter,template.layout.font.color,position);
    const marks={type:'scatter',mode:'markers',showlegend:false,x:points.map(point=>point.x),y:points.map(point=>point.y),
      customdata:points.map(point=>point.detail),text:points.map(point=>escape(point.detail)),hovertemplate:'%{text}<extra></extra>',
      marker:{size:points.map(({r})=>r===null||r===0?Math.min(5,cell*.45):bubbleDiameter(r,maxDiameter)),
        opacity:points.map(point=>settings.bubbleOpacity*(point.state==='filtered' ? .22 : 1)),
        symbol:points.map(point=>point.r===null?'x':'circle'),color:points.map(point=>point.r??0),
        coloraxis:'coloraxis',line:{color:template.layout.font.color,width:points.map(point=>point.r===null||point.r===0?1:0)}}};
    // Put labels on a theme-colored backing so their contrast does not depend on the bubble hue or opacity.
    if((settings.showR||settings.showP)&&labels){
      const size=Math.max(7,Math.min(fontSize,cell/(settings.showP?4:3)));
      for(const {x,y,label} of points)if(label){
        layout.annotations.push({x,y,text:label,showarrow:false,captureevents:false,bgcolor:template.layout.plot_bgcolor,
          borderpad:1,font:{size,color:template.layout.font.color}});
      }
    }
    return {layout,traces:[marks]};
  }

  async function draw(){
    if(!active||!renderer)return;
    if(rendering){pending=true;return;}
    const manualHeight=chartHeight(frame);
    if(!manualHeight){
      const width=Math.max(260,Math.min(1120,settings.cellSize*count+220));
      frame.style.maxWidth=width+'px';
    }else frame.style.removeProperty('max-width');
    const width=Math.max(1,Math.min(MAX_CHART_SIZE,frame.clientWidth));
    const height=manualHeight??Math.max(410,Math.min(1080,width));
    if(!frame.clientWidth||dimensions?.width===width&&dimensions?.height===height)return;
    dimensions={width,height};rendering=true;
    try{
      const {layout,traces}=build(width,height);
      await renderer.react(plot,traces,layout,toolbar);
      if(!active){renderer.purge(plot);return;}
      if(!stop){
        plot.on('plotly_click',event=>{
          const selection=event.points?.[0]?.customdata;
          if(selection){report.textContent=selection;report.hidden=false;}
        });
        plot.on('plotly_selected',event=>{
          const selected=new Set((event?.points??[]).map(point=>point.customdata).filter(Boolean));
          report.textContent=selected.size+' matrix cells selected.';report.hidden=false;
        });
        plot.on('plotly_deselect',()=>{report.hidden=true;});
        stop=observeChartSize(frame,()=>void draw());
        onReady?.();
      }
    }catch{if(active){plot.textContent='The bubble matrix could not render. The correlation pair table is still available.';onError?.();}}
    finally{rendering=false;if(pending){pending=false;void draw();}}
  }

  loadRenderer().then(library=>{if(active){renderer=library;void draw();}}).catch(()=>{
    if(active){plot.textContent='The interactive renderer is unavailable. The correlation pair table is still available.';onError?.();}
  });
  return {
    dispose(){active=false;stop?.();renderer?.purge(plot);description.remove();frame.remove();report.remove();},
    image(format,exportLegend){
      if(!active||!plot._fullLayout)throw new Error('Wait for the correlation bubble matrix to finish rendering.');
      if(exportLegend==='hide'||exportLegend==='include'){
        const {width,height}=dimensions;
        const {layout,traces}=build(width,height,exportLegend==='include');
        layout.xaxis.range=plot._fullLayout.xaxis.range.slice();
        layout.yaxis.range=plot._fullLayout.yaxis.range.slice();
        return renderer.toImage({data:traces,layout},{format,width,height});
      }
      return renderer.toImage(plot,{format,...dimensions});
    },
  };
}
