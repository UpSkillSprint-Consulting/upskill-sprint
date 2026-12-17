import {createPlotlyThemeTemplate} from './plotly-theme-adapter.mjs';
import {loadPlotly,renderScatter} from './plotly-renderer.mjs';
import {defaultPlotFormatting} from './plot-formatting.mjs';
import {sampleScatter,scatterLabel,SCATTER_POINT_LIMIT,SCATTER_SVG_LIMIT} from './scatterplot.mjs';
import {addMarginalHistograms} from './marginal-histograms.mjs';
import {describeScatterGuide,scatterGuideLayout} from './scatter-guides.mjs';
import {defaultScatterStyle,scatterSampleIndex,scatterSeriesOrder} from './scatter-design.mjs';
import {trendlineName} from './scatter-smooth-fit.mjs';
import {createScatterSelection,scatterSelectedPoints} from './scatter-selection.mjs';

const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export function resultSeries(data){
  const alignment=data?.result?.alignment;
  if(alignment)return alignment.x.length?[{alignment,marginals:data.result.marginals,categories:data.result.categories,
    fits:data.result.fits,errors:data.result.errors,hover:data.result.hover,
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

function scatterTraces(scatter,template,style,limit,selection=null){
  const {alignment:{x,y,sourceIndices},categories,errors,hover}=scatter;
  const colors=template.layout.colorway,defaults=template.data.scatter[0];
  const trace=(name,index)=>({mode:style.mode,name:escape(name),legendrank:index,marker:{
    color:style.markerColor??colors[index%colors.length],opacity:style.opacity,
    size:defaults.marker.size,symbol:style.symbol,
  },line:{color:style.lineColor??colors[index%colors.length],width:style.lineWidth??defaults.line.width,dash:style.dash},
  ...(style.mode!=='markers'&&style.fillToZero?{fill:'tozeroy'}:{})});
  const breaks=style.mode!=='markers'&&!style.connectGaps;
  if(!categories&&!breaks&&!errors&&!hover&&!selection)return [{...trace(scatter.yLabel,0),...sampleScatter(x,y,limit)}];
  const groups=(categories?.labels??[scatter.yLabel]).map((name,index)=>({...trace(name,index),x:[],y:[],pointCount:0}));
  const errorEntries=Object.entries(errors??{});
  for(const group of groups){
    if(selection){
      group.customdata=[];
      for(const key of ['selected','unselected']){
        const {color,size,opacity}=style.selection[key];
        group[key]={marker:{opacity,...(color===null?{}:{color}),...(size===null?{}:{size})}};
      }
    }
    for(const [axis,error] of errorEntries){
      group['error_'+axis]={type:'data',visible:true,symmetric:error.symmetric,array:[],
        ...(error.symmetric?{}:{arrayminus:[]})};
    }
    if(hover){
      const format=hover.digits===null?'':':.'+hover.digits+'f';
      group.hovertemplate='X: %{x'+format+'}<br>Y: %{y'+format+'}'+(hover.name?'<br>%{text}':'')+'<extra></extra>';
      if(hover.name)group.text=[];
    }
  }
  const count=Math.min(limit,x.length);
  let checked=1,segment=0;
  const groupSegments=[];
  const push=(group,source,index)=>{
    group.x.push(source===null?null:x[source]);group.y.push(source===null?null:y[source]);
    if(selection)group.customdata.push(source===null?null:sourceIndices[source]+1);
    if(group.text)group.text.push(source===null?'':escape(hover.name+': '+hover.values[index]));
    for(const [axis,error] of errorEntries){
      const setting=group['error_'+axis];
      setting.array.push(source===null?NaN:error.plus[source]);
      if(!setting.symmetric)setting.arrayminus.push(source===null?NaN:error.minus[source]);
    }
  };
  for(let index=0;index<count;index++){
    const source=scatterSampleIndex(index,count,x.length);
    if(breaks)for(;checked<=source;checked++)if(sourceIndices[checked]-sourceIndices[checked-1]>1)segment++;
    const member=categories?.membership[source]??0;
    const group=groups[member];
    if(group.pointCount&&groupSegments[member]!==segment)push(group,null);
    push(group,source,index);group.pointCount++;
    groupSegments[member]=segment;
  }
  if(selection)for(const group of groups)group.selectedpoints=scatterSelectedPoints(group.customdata,selection);
  const ordered=categories?scatterSeriesOrder(categories.keys,style.seriesOrder).map(key=>groups[categories.keys.indexOf(key)]):groups;
  return ordered.filter(group=>group.x.length);
}

export function createResultChartView({document,host,loadRenderer=()=>loadPlotly(document)}){
  let dispose=()=>{};
  let imageSource;
  const selections=new WeakMap();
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
      const scatter=series[0].alignment?series[0]:null;
      const style=options.formatting?.scatterStyle??defaultScatterStyle();
      const selectable=scatter&&style.selection&&style.mode!=='lines';
      plot.className='pp-result-plot';
      plot.setAttribute('aria-hidden','true');
      plot.inert=!scatter?.hover&&!selectable;
      host.append(plot);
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
      let active=true,renderer,observer,finished=false,selectionControls;
      dispose=()=>{
        if(!active)return;
        active=false;imageSource=null;observer?.disconnect();selectionControls?.dispose();plot.remove();guide?.remove();displayNote?.remove();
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
        const config={staticPlot:!scatter?.hover&&!selectable,displayModeBar:false,scrollZoom:false};
        let selection,svgTraces;
        if(scatter){
          const {x}=scatter.alignment;
          if(style.equalScale){layout.yaxis.scaleanchor='x';layout.yaxis.scaleratio=1;}
          if(scatter.hover){layout.hovermode='closest';layout.dragmode=false;}
          if(selectable){
            selection=selections.get(scatter.alignment)??new Set();
            selections.set(scatter.alignment,selection);
            layout.dragmode='select';
            if(!scatter.hover)layout.hovermode=false;
          }
          svgTraces=scatterTraces(scatter,template,style,SCATTER_SVG_LIMIT,selection);
          const traces=style.mode==='markers'&&!scatter.errors&&!scatter.hover&&!selectable&&x.length>SCATTER_SVG_LIMIT?
            scatterTraces(scatter,template,style,SCATTER_POINT_LIMIT):svgTraces;
          renderer=await renderScatter(plot,traces,layout,config,{
            extraTraces:[...(scatter.fits??[]).flatMap((fit,index)=>fit.ok?[{
              type:'scatter',mode:fit.x.length===1?'markers':'lines',name:escape(fit.label+' '+trendlineName(fit.method)),
              x:fit.x,y:fit.y,hoverinfo:'skip',
              marker:{color:template.layout.colorway[index%template.layout.colorway.length],symbol:'diamond',size:8},
              line:{color:template.layout.colorway[index%template.layout.colorway.length],dash:'dot',width:2},
            }]:[]),...addMarginalHistograms(layout,scatter.marginals,template.layout.colorway)],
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
        if(selection)selectionControls=createScatterSelection({document,plot,traces:svgTraces,selection,renderer,active:()=>active});
        if(renderer.toImage){
          imageSource=async format=>{
            await selectionControls?.settled();
            if(!active)throw new Error('The plotted result changed.');
            return renderer.toImage(plot,{format,width:Math.max(640,width),height:Math.max(400,height)});
          };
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
