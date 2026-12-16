import {createPlotlyThemeTemplate} from './plotly-theme-adapter.mjs';
import {loadPlotly,renderScatter} from './plotly-renderer.mjs';
import {defaultPlotFormatting} from './plot-formatting.mjs';
import {sampleScatter,scatterLabel,SCATTER_POINT_LIMIT,SCATTER_SVG_LIMIT} from './scatterplot.mjs';
import {addMarginalHistograms} from './marginal-histograms.mjs';
import {describeScatterGuide,scatterGuideLayout} from './scatter-guides.mjs';
import {defaultScatterStyle} from './scatter-design.mjs';

const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export function resultSeries(data){
  const alignment=data?.result?.alignment;
  if(alignment)return alignment.x.length?[{alignment,marginals:data.result.marginals,categories:data.result.categories,
    xLabel:scatterLabel(data.xColumn),yLabel:scatterLabel(data.yColumn)}]:[];
  const histogram=data?.result?.histogram;
  if(histogram)return histogram.bins.length?[{name:'Histogram',points:histogram.bins.map(bin=>({
    label:String(bin.lower)+' to '+String(bin.upper),count:bin.count,
  }))}]:[];
  const series=[];
  for(const column of data?.columns??[]){
    const profile=column.profile, histogram=profile?.histogram?.bins;
    const points=histogram?.length ? histogram.map(bin=>({label:String(bin.lower)+' to '+String(bin.upper),count:bin.count})) :
      profile?.frequencies?.map(row=>({label:String(row.value)+(row.truncated?' …':''),count:row.count}));
    if(points?.length)series.push({name:column.name,points});
  }
  return series;
}

function scatterTraces(scatter,template,style,limit){
  const {alignment:{x,y},categories}=scatter;
  const colors=template.layout.colorway,defaults=template.data.scatter[0];
  const trace=(name,index)=>({mode:style.mode,name:escape(name),marker:{
    color:style.markerColor??colors[index%colors.length],opacity:style.opacity,
    size:defaults.marker.size,symbol:style.symbol,
  },line:{color:style.lineColor??colors[index%colors.length],width:style.lineWidth??defaults.line.width,dash:style.dash}});
  if(!categories)return [{...trace(scatter.yLabel,0),...sampleScatter(x,y,limit)}];
  const groups=categories.labels.map((name,index)=>({...trace(name,index),x:[],y:[]}));
  const count=Math.min(limit,x.length);
  for(let index=0;index<count;index++){
    const source=count===x.length?index:Math.floor(index*(x.length-1)/(count-1));
    const group=groups[categories.membership[source]];
    group.x.push(x[source]);group.y.push(y[source]);
  }
  return groups.filter(group=>group.x.length);
}

export function createResultChartView({document,host,loadRenderer=()=>loadPlotly(document)}){
  let dispose=()=>{};
  let imageSource;
  return Object.freeze({
    clear(){dispose();},
    async image(format){
      const source=imageSource;
      if(!source)throw new Error('Wait for the plot to finish rendering.');
      const url=await source(format);
      if(imageSource!==source)throw new Error('The plotted result changed.');
      return url;
    },
    show(series,options,onError,onReady){
      dispose();
      if(!series.length)return;
      const plot=document.createElement('div');
      plot.className='pp-result-plot';
      plot.setAttribute('aria-hidden','true');
      plot.inert=true;
      host.append(plot);
      const scatter=series[0].alignment?series[0]:null;
      const displayNote=scatter?document.createElement('p'):null;
      if(displayNote){displayNote.className='pp-note';host.append(displayNote);}
      const {horizontalGrid,verticalGrid,horizontalTickAngle,referenceLine,guides}=
        options.formatting??defaultPlotFormatting(options.grid);
      const lineLabel=referenceLine?.label||'Reference line';
      const guide=referenceLine?document.createElement('p'):guides?.length?document.createElement('ul'):null;
      if(guide){
        guide.className='pp-note';
        if(referenceLine)guide.textContent=lineLabel+(scatter?' at Y ':' at count ')+referenceLine.value+'. Visual guide.';
        else{
          guide.setAttribute('aria-label','Chart reference lines and target bands');
          for(const item of guides){
            const entry=document.createElement('li');entry.textContent=describeScatterGuide(item);guide.append(entry);
          }
        }
        host.append(guide);
      }
      let active=true,renderer,observer,finished=false;
      dispose=()=>{
        if(!active)return;
        active=false;imageSource=null;observer?.disconnect();plot.remove();guide?.remove();displayNote?.remove();
        if(finished)renderer?.purge(plot);
      };
      void Promise.resolve().then(async()=>{
        if(!active)return;
        const template=createPlotlyThemeTemplate(options.presetId,options.overrides);
        const traces=scatter?[]:series.map(({name,points},index)=>({
          type:'bar',name:escape(name),x:points.map(point=>escape(point.label)),
          y:points.map(point=>point.count),marker:{color:template.layout.colorway[index%template.layout.colorway.length],
            line:{width:options.overrides.lineWidth??0}},
        }));
        const guideLayout=guides?.length?scatterGuideLayout(guides,template.layout.font.color,escape):referenceLine?{
          shapes:[{type:'line',xref:'x domain',x0:0,x1:1,yref:'y',y0:referenceLine.value,y1:referenceLine.value,
            line:{color:template.layout.font.color,dash:'dash',width:2}}],
          annotations:[{xref:'paper',x:0.01,xanchor:'left',yref:'y',y:referenceLine.value,yanchor:'bottom',
            text:escape(lineLabel),showarrow:false}],
        }:{};
        let width=plot.clientWidth,height=plot.clientHeight;
        const layout={template,width,height,barmode:'group',
          title:{text:escape(options.title)},showlegend:options.legend,
          margin:{l:56,r:22,b:62,t:options.title?48:16},
          xaxis:{title:{text:escape(options.horizontalLabel||scatter?.xLabel||'')},showgrid:horizontalGrid,automargin:true,type:scatter?'linear':'category',fixedrange:true,
            ...(horizontalTickAngle===null?{}:{tickangle:horizontalTickAngle})},
          yaxis:{title:{text:escape(options.verticalLabel||scatter?.yLabel||'Count')},showgrid:verticalGrid,automargin:true,fixedrange:true},
          ...guideLayout};
        const config={staticPlot:true,displayModeBar:false};
        if(scatter){
          const {x}=scatter.alignment;
          const style=options.formatting?.scatterStyle??defaultScatterStyle();
          const svgTraces=scatterTraces(scatter,template,style,SCATTER_SVG_LIMIT);
          const traces=style.mode==='markers'&&x.length>SCATTER_SVG_LIMIT?
            scatterTraces(scatter,template,style,SCATTER_POINT_LIMIT):svgTraces;
          renderer=await renderScatter(plot,traces,layout,config,{
            extraTraces:addMarginalHistograms(layout,scatter.marginals,template.layout.colorway),
            svgTrace:svgTraces,
            onRendered:count=>{if(count<x.length)displayNote.textContent='Showing '+count.toLocaleString()+' of '+
              x.length.toLocaleString()+' eligible pairs as an evenly spaced display sample.';},
          });
        }else{
          renderer=await loadRenderer();
          if(!active)return;
          await renderer.react(plot,traces,layout,config);
        }
        finished=true;
        if(!active){renderer.purge(plot);return;}
        if(renderer.toImage){
          imageSource=format=>renderer.toImage(plot,{format,width:Math.max(640,width),height:Math.max(400,height)});
          onReady?.();
        }
        const ResizeObserver=document.defaultView.ResizeObserver;
        if(ResizeObserver&&renderer.relayout){
          observer=new ResizeObserver(()=>{
            const nextWidth=plot.clientWidth,nextHeight=plot.clientHeight;
            if(!active||!nextWidth||!nextHeight||(nextWidth===width&&nextHeight===height))return;
            width=nextWidth;height=nextHeight;
            Promise.resolve(renderer.relayout(plot,{width,height})).catch(()=>{});
          });
          observer.observe(plot);
        }
      }).catch(()=>{
        renderer?.purge(plot);finished=false;plot.remove();guide?.remove();displayNote?.remove();
        if(active)onError();
      });
    },
  });
}
