import {observeChartSize} from './chart-sizing.mjs';
import {createRegressionDiagnostics} from './simple-regression-render.mjs';
import {BOX_VIOLIN} from './boxviolin.mjs';
import {BOX_HISTOGRAM} from './box-histogram.mjs';
import {boxHistogramFigure,boxHistogramLayout} from './box-histogram-render.mjs';
import {RAINCLOUD,RAINCLOUD_CSV_HEADER} from './raincloud.mjs';
import {raincloudFigure,raincloudPanels} from './raincloud-render.mjs';
import {plotlyBounds} from './chart-axis-bounds.mjs';
import {adaptiveFormat,applyScatterScale,axisUnit,orderPlotlyLegend,plotlyAdaptiveUpdate,pointDisplay,scatterLogAxes,setPlotlyAdaptiveLayout} from './adaptive-chart-format.mjs';
import {boxViolinFigure,boxViolinLayout,stackBoxViolin} from './boxviolin-render.mjs';
import {VIOLIN_PLOT} from './violin-plot.mjs';
import {GPM} from './generalized-scatter-matrix.mjs';
import {renderGpm} from './generalized-scatter-matrix-render.mjs';
import {SCATTER_MATRIX} from './scatter-matrix.mjs';
import {isControlChart} from './xbar-r.mjs';
import {renderImr} from './imr-render.mjs';
import {CAPABILITY} from './capability.mjs';
import {renderCapability} from './capability-render.mjs';
import {renderScatterMatrix} from './scatter-matrix-render.mjs';
import {CORRELATION_BUBBLE_MATRIX,isCorrelationMatrix} from './correlation-heatmap.mjs';
import {renderCorrelationHeatmap} from './correlation-render.mjs';
import {renderCorrelationBubbleMatrix} from './correlation-bubble-render.mjs';
import {violinPlotFigure} from './violin-render.mjs';
import {DENSITY_PLOT} from './density-plot.mjs';
import {SCATTER_3D} from './scatter-3d.mjs';
import {renderScatter3d} from './scatter-3d-render.mjs';
import {PARETO} from './pareto.mjs';
import {renderPareto} from './pareto-render.mjs';
import {TIME_SERIES} from './time-series.mjs';
import {renderTimeSeries} from './time-series-render.mjs';
import {BAR_CHART} from './bar-chart.mjs';
import {renderBarChart} from './bar-chart-render.mjs';
import {TORNADO} from './tornado.mjs';
import {TWO_WAY_ANOVA} from './two-way-anova.mjs';
import {FACTORIAL} from './doe-design.mjs';
import {MIXTURE} from './doe-mixture-design.mjs';
import {renderMixture} from './doe-mixture-render.mjs';
import {TAGUCHI} from './doe-taguchi-design.mjs';
import {renderTaguchi} from './doe-taguchi-render.mjs';
import {OPTIMAL} from './doe-optimal.mjs';
import {renderOptimal} from './doe-optimal-render.mjs';
import {OPTIMIZER} from './doe-optimizer.mjs';
import {renderOptimizer} from './doe-optimizer-report.mjs';
import {renderFactorial} from './doe-render.mjs';
import {renderTwoWayAnova} from './two-way-anova-render.mjs';
import {ONE_WAY_ANOVA} from './one-way-anova.mjs';
import {renderOneWayAnova} from './one-way-anova-render.mjs';
import {ONE_SAMPLE_T} from './one-sample-t.mjs';
import {renderOneSampleT} from './one-sample-t-render.mjs';
import {PAIRED_T} from './paired-t.mjs';
import {renderPairedT} from './paired-t-render.mjs';
import {TWO_SAMPLE_T} from './two-sample-t.mjs';
import {renderTwoSampleT} from './two-sample-t-render.mjs';
import {renderTornado} from './tornado-render.mjs';
import {isDistributionPlot} from './distribution-plot.mjs';
import {renderDistributionPlot} from './distribution-render.mjs';
import {densityPlotFigure,densityPlotNote} from './density-render.mjs';
import {BOX_PLOT} from './boxplot.mjs';
import {boxPlotFigure} from './boxplot-render.mjs';
import {createPlotlyThemeTemplate} from './plotly-theme-adapter.mjs';
import {loadPlotly,renderScatter} from './plotly-renderer.mjs';
import {defaultPlotFormatting} from './plot-formatting.mjs';
import {sampleScatter,scatterLabel,SCATTER_POINT_LIMIT,SCATTER_SVG_LIMIT} from './scatterplot.mjs';
import {addMarginalHistograms} from './marginal-histograms.mjs';
import {describeScatterGuide,scatterGuideLayout} from './scatter-guides.mjs';
import {defaultSelectionStyle,defaultScatterStyle,scatterSampleIndex,scatterSeriesOrder,SCATTER_DUAL_AXIS_LIMIT} from './scatter-design.mjs';
import {scatterFitOverlay} from './scatter-fit-overlay.mjs';
import {createScatterSelection,scatterSelectedPoints} from './scatter-selection.mjs';
import {formatScatterX,scatterTimeLayout} from './scatter-axes.mjs';
import {MAX_EPOCH_MS} from './temporal.mjs';
import {hoverRows} from './scatter-hover.mjs';
import {createScatterPointInspector} from './scatter-point-inspector.mjs';
import {histogramAppearanceFor} from './histogram-appearance.mjs';
import {histogramAxes,histogramFit,histogramFitExtent,showHistogramFit} from './histogram-group-fit.mjs';
import {histogramBarHeight,histogramBinWidth,histogramScaleLabel} from './histogram-scale.mjs';
import {createScatterPresentation} from './scatter-presentation.mjs';
import {bubbleDiameter,formatBubbleSize,fusionAggregate,fusionHasBubbles,fusionHasObservations} from './scatter-fusion.mjs';
import {applyFusionSizeKey,fusionSizeKey} from './scatter-fusion-key.mjs';
import {applyFusionFrame,createFusionHexInspector,createFusionPointInspector,fusionBackground,fusionToolbar,styleFusionBubbles} from './scatter-fusion-render.mjs';
import {createScatterTrioView} from './scatter-trio-view.mjs';

const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const binNumber=new Intl.NumberFormat('en',{maximumSignificantDigits:12,useGrouping:false});
export function resultSeries(data){
  if(data?.request?.method===SCATTER_3D)return data.result.points.length?[{spatial:data}]:[];
  if(data?.request?.method===PARETO)return data.result.panels.length?[{pareto:data}]:[];
  if(data?.request?.method===TIME_SERIES)return data.result.traces.length?[{timeSeries:data}]:[];
  if(data?.request?.method===TWO_WAY_ANOVA)return [{twoWayAnova:data}];
  if(data?.request?.method===MIXTURE)return [{mixture:data}];
  if(data?.request?.method===TAGUCHI)return [{taguchi:data}];
  if(data?.request?.method===OPTIMAL)return [{optimal:data}];
  if(data?.request?.method===OPTIMIZER)return [{optimizer:data}];
  if(data?.request?.method===FACTORIAL)return [{factorial:data}];
  if(data?.request?.method===ONE_WAY_ANOVA)return [{oneWayAnova:data}];
  if(data?.request?.method===ONE_SAMPLE_T)return [{oneSampleT:data}];
  if(data?.request?.method===PAIRED_T)return [{pairedT:data}];
  if(data?.request?.method===TWO_SAMPLE_T)return [{twoSampleT:data}];
  if(data?.request?.method===TORNADO)return data.result.categories.length?[{tornado:data}]:[];
  if(data?.request?.method===BAR_CHART)return data.result.categories.length?[{barChart:data}]:[];
  if(data?.request?.method===BOX_VIOLIN)return data.result.boxes.length?[{boxViolin:data}]:[];
  if(data?.request?.method===BOX_HISTOGRAM)return data.result.boxes.length?[{boxHistogram:data}]:[];
  if(data?.request?.method===RAINCLOUD)return data.result.boxes.length?[{raincloud:data}]:[];
  if(data?.request?.method===VIOLIN_PLOT)return data.result.boxes.length?[{violinPlot:data}]:[];
  if(isDistributionPlot(data?.request?.method))return data.result.groups.length?[{distributionPlot:data}]:[];
  if(data?.request?.method===GPM)return [{gpm:data}];
  if(data?.request?.method===SCATTER_MATRIX)return [{scatterMatrix:data}];
  if(isControlChart(data?.request?.method))return [{imr:data}];
  if(data?.request?.method===CAPABILITY)return [{capability:data}];
  if(isCorrelationMatrix(data?.request?.method))return [{correlationMatrix:data}];
  if(data?.request?.method===DENSITY_PLOT)return data.result.groups.length?[{densityPlot:data}]:[];
  if(data?.request?.method===BOX_PLOT)return data.result.boxes.length?[{boxPlot:data}]:[];
  const alignment=data?.result?.alignment;
  const secondary=data?.result?.secondary;
  if(alignment)return alignment.x.length||secondary?.alignment.x.length?[{alignment,marginals:data.result.marginals,outerMarginals:data.result.outerMarginals,categories:data.result.categories,
    fits:data.result.fits,fitEquation:data.request?.options.fitEquation,fitRSquared:data.request?.options.fitRSquared,
    quantileRegression:data.result.quantileRegression,
    scatterTrio:data.request?.options.scatterTrio,fusion:data.result.fusion,regression:data.request?.options.regression,
    groupedRegression:data.request?.options.regression&&data.request.options.linearFit==='category',
    errors:data.result.errors,hover:data.result.hover,frames:data.result.frames,
    dateType:data.request?.options.dateX?data.xColumn.type:null,
    secondary:secondary?{...secondary,yLabel:scatterLabel(data.secondaryColumn)}:null,
    xLabel:scatterLabel(data.xColumn),yLabel:scatterLabel(data.yColumn)}]:[];
  const histogram=data?.result?.histogram;
  if(histogram){
    if(!histogram.bins.length)return [];
    const {scale,display}=data.request.options;
    const groups=data.result.groups??[{label:'Histogram',included:data.observations.included,counts:histogram.bins.map(bin=>bin.count),
      distributionFit:data.result.distributionFit}];
    return groups.map(({label,included,counts,distributionFit})=>({
      name:label,...(distributionFit===undefined?{}:{included,distributionFit}),
      histogram:{scale,display,unit:data.provenance.unit,grouped:Boolean(data.request.options.grouping)},
      points:histogram.bins.map((bin,index)=>({
        label:String(bin.lower)+' to '+String(bin.upper),lower:bin.lower,upper:bin.upper,count:histogramBarHeight(counts[index],included,scale,bin),
      })),
    }));
  }
  const series=[];
  for(const column of data?.columns??[]){
    const profile=column.profile, histogram=profile?.histogram?.bins;
    const points=histogram?.length ? histogram.map(bin=>({label:String(bin.lower)+' to '+String(bin.upper),count:bin.count})) :
      profile?.frequencies?.map(row=>({label:String(row.value)+(row.truncated?' …':''),count:row.count}));
    if(points?.length)series.push({name:column.name,points});
  }
  return series;
}

function scatterTraces(scatter,template,style,limit,selection=null,positions=null,display={},markerRules){
  const {alignment:{x,y,sourceIndices},categories,errors,hover,dateType,secondaryAxis,groupStyle,groupStyles,paletteIndex}=scatter;
  if(!x.length||positions?.length===0)return [];
  const {settings,sizes}=scatter.fusion??{};
  const bubble=Boolean(sizes&&fusionHasBubbles(settings));
  const colors=template.layout.colorway,defaults=template.data.scatter[0];
  const trace=(name,index)=>{
    const appearance=groupStyles?.find(item=>item.key===categories?.keys[index])??groupStyle;
    const color=colors[((paletteIndex??index)+(secondaryAxis?1:0))%colors.length];
    const draw=appearance?.draw??style.mode;
    const mode=bubble&&draw==='lines'?'lines+markers':draw;
    const manualSize=appearance?.markerSize??display.size,manualOpacity=appearance?.opacity!=null?1:
      display.opacity??(style.opacity===1?undefined:style.opacity);
    const marker={color:appearance?.markerColor??appearance?.color??style.markerColor??color,
      opacity:manualOpacity??display.factor??1,size:manualSize??Math.max(2,defaults.marker.size*(display.factor??1)),
      symbol:appearance?.symbol??(secondaryAxis?'diamond-open':style.symbol)};
    if(bubble){marker.size=[];styleFusionBubbles(marker,settings,appearance?.opacity??manualOpacity);}
    else markerRules?.set(marker,{size:manualSize,opacity:manualOpacity,defaultSize:defaults.marker.size});
    return {mode,name:escape(secondaryAxis&&categories?scatter.yLabel+' · '+name:name),
      legendrank:index+(secondaryAxis?100:0),...(appearance?.opacity!=null?{opacity:appearance.opacity}:{}),
      marker,line:{color:appearance?.lineColor??appearance?.color??style.lineColor??color,width:appearance?.lineWidth??style.lineWidth??defaults.line.width,
        dash:appearance?.dash??(secondaryAxis&&style.dash==='solid'?'dash':style.dash)},
      ...(secondaryAxis?{yaxis:'y3'}:{}),...(mode!=='markers'&&style.fillToZero?{fill:'tozeroy'}:{})};
  };
  const breaks=!style.connectGaps&&[style.mode,groupStyle?.draw,...(groupStyles??[]).map(item=>item.draw)]
    .some(mode=>mode&&mode!=='markers');
  if(!bubble&&!categories&&!breaks&&!errors&&!hover&&!selection&&!positions)return [{...trace(scatter.yLabel,0),...sampleScatter(x,y,limit)}];
  const groups=(categories?.labels??[scatter.yLabel]).map((name,index)=>({...trace(name,index),x:[],y:[],pointCount:0}));
  const errorEntries=Object.entries(errors??{});
  for(const group of groups){
    if(selection||hover?.showSourceRow)group.customdata=[];
    if(selection){
      for(const key of ['selected','unselected']){
        const {color,size,opacity}=style.selection[key];
        group[key]={marker:{opacity,...(color===null?{}:{color}),...(size===null?{}:{size})}};
      }
    }
    for(const [axis,error] of errorEntries){
      group['error_'+axis]={type:'data',visible:true,symmetric:error.symmetric,array:[],
        ...(error.symmetric?{}:{arrayminus:[]})};
    }
    if(hover||bubble){
      const format=hover?.digits==null?'':':.'+hover.digits+'f';
      const xFormat=dateType?(dateType==='date'?'|%Y-%m-%d':'|%Y-%m-%d %H:%M:%S UTC'):format;
      const rows=hover?hoverRows(hover,{x:'%{x'+xFormat+'}',y:'%{y'+format+'}',sourceRow:'%{customdata}',secondary:secondaryAxis}):[['X','%{x'+xFormat+'}'],['Y','%{y}']];
      const lines=rows.map(([label,value])=>label+': '+value);
      if(hover?.fields.length||bubble){group.text=[];lines.push('%{text}');}
      group.hovertemplate=lines.join('<br>')+'<extra></extra>';
    }
  }
  const length=positions?.length??x.length;
  const represented=hover?.fields[0]?.values.length??length;
  const count=Math.min(limit,represented,length);
  let checked=1,segment=0,previous;
  const groupSegments=[];
  const push=(group,source,index)=>{
    group.x.push(source===null?null:x[source]);group.y.push(source===null?null:y[source]);
    if(group.customdata)group.customdata.push(source===null?null:sourceIndices[source]+1);
    if(bubble)group.marker.size.push(source===null?0:bubbleDiameter(sizes.values[source],sizes,settings));
    if(group.text){
      const lines=source===null?[]:(hover?.fields??[]).map(field=>escape(field.name+': '+field.values[index]));
      if(bubble&&source!==null)lines.push(escape(sizes.label+': '+(settings.sizeKey?.prefix||settings.sizeKey?.suffix?
        formatBubbleSize(sizes.values[source],{...settings.sizeKey,compact:false}):sizes.values[source])));
      group.text.push(lines.join('<br>'));
    }
    for(const [axis,error] of errorEntries){
      const setting=group['error_'+axis];
      setting.array.push(source===null?NaN:error.plus[source]);
      if(!setting.symmetric)setting.arrayminus.push(source===null?NaN:error.minus[source]);
    }
  };
  for(let index=0;index<count;index++){
    const sample=scatterSampleIndex(index,count,represented);
    const point=scatterSampleIndex(sample,represented,length),source=positions?.[point]??point;
    if(breaks){
      if(positions){if(previous!==undefined&&sourceIndices[source]-sourceIndices[previous]>1)segment++;}
      else for(;checked<=source;checked++)if(sourceIndices[checked]-sourceIndices[checked-1]>1)segment++;
    }
    const member=categories?.membership[source]??0;
    const group=groups[member];
    if(bubble&&!Number.isFinite(sizes.values[source])){previous=source;continue;}
    if(group.pointCount&&groupSegments[member]!==segment)push(group,null);
    push(group,source,sample);group.pointCount++;
    groupSegments[member]=segment;
    previous=source;
  }
  if(selection)for(const group of groups)group.selectedpoints=scatterSelectedPoints(group.customdata,selection);
  const ordered=categories?scatterSeriesOrder(categories.keys,style.seriesOrder).map(key=>groups[categories.keys.indexOf(key)]):groups;
  return ordered.filter(group=>group.x.length);
}

export function createResultChartView({document,host,loadRenderer=options=>loadPlotly(document,options)}){
  let timeSeriesCsv=null,raincloudCsv=null,raincloudHighlight=null,paretoCsv=null,spatialRows=null,fusionRows=null;
  let dispose=()=>{};
  let imageSource,inspectCorrelationPair;
  const selections=new WeakMap();
  return Object.freeze({
    inspectCorrelationPair(pair){inspectCorrelationPair?.(pair);},
    fusionRows(selected){return fusionRows?.(selected)??[];},
    clear(){dispose();raincloudCsv=raincloudHighlight=paretoCsv=spatialRows=null;},
    spatialRows(selected){return spatialRows?.(selected);},
    displayedTimeSeriesCsv(){return timeSeriesCsv?.();},
    displayedParetoCsv(){return paretoCsv?.();},
    displayedRaincloudCsv(){return raincloudCsv?.();},
    highlightRaincloudSubject(path){raincloudHighlight?.(path);},
    async image(format,exportLegend){
      const source=imageSource;
      if(!source)throw new Error('Wait for the plot to finish rendering.');
      const url=await source(format,exportLegend);
      if(imageSource!==source)throw new Error('The plotted result changed.');
      return url;
    },
    show(series,options,onError,onReady,ranges={},onDistributionView){
      dispose();
      raincloudCsv=raincloudHighlight=paretoCsv=spatialRows=null;
      if(!series.length)return;
      if(series[0].residual360){
        const section=document.createElement('section');
        section.className='pp-residual360';
        host.append(section);
        const diagnostics=createRegressionDiagnostics({document,host:section,loadRenderer});
        imageSource=diagnostics.image;
        dispose=()=>{imageSource=null;diagnostics.clear();section.remove();};
        diagnostics.show(series[0].residual360,options,series[0].view,{
          dashboard:true,onReady,onError,jumpToWorksheetRow:ranges.jumpToWorksheetRow,onDashboardChange:ranges.onResidual360Change,
        });
        return;
      }
      const {scatterMatrix,correlationMatrix,distributionPlot,barChart,tornado,twoSampleT,pairedT,oneSampleT,oneWayAnova,twoWayAnova,pareto,spatial,capability,imr,timeSeries,gpm}=series[0];
      if(gpm){
        const chart=renderGpm(document,host,gpm,options,loadRenderer,{onReady,onError,onRow:ranges.jumpToWorksheetRow});
        imageSource=chart.image;
        dispose=()=>{imageSource=null;chart.dispose();};
        return;
      }
      if(timeSeries){
        const chart=renderTimeSeries(document,host,timeSeries,options,loadRenderer,{onReady,onError,onRow:ranges.jumpToWorksheetRow,view:ranges.timeSeriesView,onView:ranges.onTimeSeriesView});
        imageSource=chart.image;timeSeriesCsv=chart.displayedCsv;
        dispose=()=>{imageSource=timeSeriesCsv=null;chart.dispose();};
        return;
      }
      if(imr){
        const chart=renderImr(document,host,imr,options,loadRenderer,{onReady,onError,onRows:ranges.jumpToWorksheetRow,
          onStore:ranges.storeImr,onStream:ranges.onImrStream,onPanelSize:ranges.onXbarPanelSize,onChartView:ranges.onXbarChartView});
        imageSource=chart.image;
        dispose=()=>{imageSource=null;chart.dispose();};
        return;
      }
      if(capability){
        const chart=renderCapability(document,host,capability,options,ranges.jumpToWorksheetRow,ranges.storeCapability);
        imageSource=chart.image;
        dispose=()=>{imageSource=null;chart.dispose();};
        onReady?.();
        return;
      }
      if(spatial){
        const chart=renderScatter3d(document,host,spatial,options,onReady,onError,ranges.onSpatialSettings,ranges.onSpatialRow);
        imageSource=chart.image;spatialRows=chart.rows;
        dispose=()=>{imageSource=null;spatialRows=null;chart.dispose();};
        return;
      }
      if(pareto){
        const chart=renderPareto(document,host,pareto,options,onReady,onError,onDistributionView,ranges.barRows);
        paretoCsv=chart.displayedCsv;
        imageSource=chart.image;dispose=()=>{imageSource=null;paretoCsv=null;chart.dispose();};
        return;
      }
      if(series[0].optimizer){
        const chart=renderOptimizer(document,host,series[0].optimizer,options,onReady,onError,ranges.optimizerActions);
        imageSource=chart.image;dispose=()=>{imageSource=null;chart.dispose();};
        return;
      }
      if(series[0].optimal){
        const chart=renderOptimal(document,host,series[0].optimal,options,onReady,onError,ranges.jumpToWorksheetRow,ranges.storeOptimal);
        imageSource=chart.image;dispose=()=>{imageSource=null;chart.dispose();};
        return;
      }
      if(series[0].mixture||series[0].factorial||series[0].taguchi){
        const draw=series[0].taguchi?renderTaguchi:series[0].mixture?renderMixture:renderFactorial;
        const chart=draw(document,host,series[0].taguchi??series[0].mixture??series[0].factorial,options,onReady,onError,ranges.jumpToWorksheetRow,ranges.storeTaguchi);
        imageSource=chart.image;dispose=()=>{imageSource=null;chart.dispose();};
        return;
      }
      if(twoSampleT||pairedT||oneSampleT||oneWayAnova||twoWayAnova){
        const chart=(twoWayAnova?renderTwoWayAnova:oneWayAnova?renderOneWayAnova:oneSampleT?renderOneSampleT:pairedT?renderPairedT:renderTwoSampleT)(document,host,twoWayAnova??oneWayAnova??oneSampleT??pairedT??twoSampleT,options,onReady,onError,ranges.jumpToWorksheetRow,ranges.onAnovaStyle);
        imageSource=chart.image;dispose=()=>{imageSource=null;chart.dispose();};
        return;
      }
      if(tornado){
        const chart=renderTornado(document,host,tornado,options,onReady,onError,ranges.barRows);
        imageSource=chart.image;dispose=()=>{imageSource=null;chart.dispose();};
        return;
      }
      if(barChart){
        const chart=renderBarChart(document,host,barChart,options,onReady,onError,onDistributionView,ranges.barRows);
        imageSource=chart.image;dispose=()=>{imageSource=null;chart.dispose();};
        return;
      }
      if(correlationMatrix?.request.method===CORRELATION_BUBBLE_MATRIX){
        const chart=renderCorrelationBubbleMatrix(document,host,correlationMatrix,options,loadRenderer,onReady,onError,ranges.correlation);
        inspectCorrelationPair=chart.inspect;
        imageSource=chart.image;dispose=()=>{imageSource=inspectCorrelationPair=null;chart.dispose();};
        return;
      }
      if(scatterMatrix||correlationMatrix||distributionPlot){
        const chart=distributionPlot?renderDistributionPlot(document,host,distributionPlot,options,onDistributionView):scatterMatrix?renderScatterMatrix(document,host,scatterMatrix,options):
          renderCorrelationHeatmap(document,host,correlationMatrix,options);
        dispose=()=>{imageSource=null;chart.dispose();};
        imageSource=chart.image;onReady?.();
        return;
      }
      const scatter=series[0].alignment?series[0]:null;
      const {histogram,boxPlot,violinPlot,boxViolin,boxHistogram,densityPlot,raincloud}=series[0];
      const overlay=histogram?.display==='overlay',percent=histogram?.scale==='percent';
      const metric=histogramScaleLabel(histogram?.scale,histogram?.grouped);
      if(scatter?.scatterTrio){
        const trio=createScatterTrioView({document,host,scatter:{...scatter,
          pointLimit:scatter.pointLimit??(scatter.secondary?SCATTER_DUAL_AXIS_LIMIT:SCATTER_SVG_LIMIT)},
          options,ranges,onError,onReady,createChart:panel=>createResultChartView({document,host:panel,loadRenderer})});
        dispose=()=>{imageSource=null;trio.dispose();};
        imageSource=trio.image;
        return;
      }
      const fusion=scatter?.fusion,aggregateFusion=fusionAggregate(fusion?.settings),
        observationOverlay=fusionHasObservations(fusion?.settings);
      if(scatter&&!scatter.groupPanel&&!aggregateFusion&&(options.formatting?.presentation?.facetColumns||scatter.frames)){
        const presentation=createScatterPresentation({document,host,scatter,options,loadRenderer,onError,onReady,
          makeTraces:(data,theme,style,limit,positions,display)=>scatterTraces({...data,errors:null,hover:null},theme,style,limit,null,positions,display)});
        dispose=presentation.dispose;imageSource=presentation.image;
        return;
      }
      const plot=document.createElement('div');
      let style=options.formatting?.scatterStyle??defaultScatterStyle();
      if(fusion&&observationOverlay&&!style.selection)style={...style,selection:defaultSelectionStyle()};
      const timeAxis=scatter?.dateType?options.formatting?.timeAxis:null;
      const hasSecondary=Boolean(scatter?.secondary?.alignment.x.length);
      const timeSlider=Boolean(timeAxis?.slider);
      const selectable=scatter&&observationOverlay&&style.selection&&(style.mode!=='lines'||fusionHasBubbles(fusion?.settings));
      plot.className='pp-result-plot'+(scatter?' pp-scatter-plot':'')+(timeSlider?' pp-time-slider':'')+(boxViolin?' pp-boxviolin-plot':'');
      plot.dataset.ppChartFrame='';
      if(fusion){plot.setAttribute('role','region');plot.setAttribute('aria-label','Scatter & Bubble Fusion chart');}
      else plot.setAttribute('aria-hidden','true');
      plot.inert=!fusion&&!boxPlot&&!violinPlot&&!boxViolin&&!boxHistogram&&!raincloud&&!densityPlot&&!histogram&&!scatter?.hover&&!selectable&&!timeSlider;
      host.append(plot);
      const displayNote=scatter||histogram||densityPlot?document.createElement('p'):null;
      if(displayNote){
        displayNote.className='pp-note';displayNote.hidden=true;
        if(densityPlot)host.insertBefore(displayNote,plot);else host.append(displayNote);
      }
      const intervalNotes=scatter?.fits?.filter(fit=>fit.intervalReason)
        .map(fit=>fit.label+' · '+fit.intervalReason)??[];
      const updateNote=sample=>{if(displayNote){
        displayNote.textContent=[sample,...intervalNotes].filter(Boolean).join(' ');
        displayNote.hidden=!displayNote.textContent;
      }};
      updateNote(densityPlot?densityPlotNote(densityPlot,options.formatting?.density):undefined);
      const adaptive=adaptiveFormat(options);
      const displayCap=scatter?.pointLimit??(scatter?.secondary?SCATTER_DUAL_AXIS_LIMIT:SCATTER_SVG_LIMIT);
      const limit=scatter?pointDisplay(adaptive,displayCap,scatter.alignment.x.length,plot.clientWidth*plot.clientHeight).limit:displayCap;
      const pointInspector=scatter?.hover?createScatterPointInspector(document,scatter,limit):null;
      if(pointInspector)host.append(pointInspector);
      const {horizontalGrid,verticalGrid,horizontalTickAngle,referenceLine,histogramXReference,guides}=
        options.formatting??defaultPlotFormatting(options.grid);
      const lineLabel=referenceLine?.label||'Reference line';
      const xLineLabel=histogramXReference?.label||'Vertical reference line';
      const guide=referenceLine||histogramXReference?document.createElement('div'):guides?.length?document.createElement('ul'):null;
      if(guide){
        guide.className='pp-note';
        if(referenceLine||histogramXReference){
          if(referenceLine){
            const note=document.createElement('p');
            note.textContent=lineLabel+' at '+(boxPlot||violinPlot||boxViolin||raincloud?'measurement':densityPlot?'density':scatter?'Y':percent?'percent':histogram?.scale?metric.toLowerCase():'count')+
              ' '+referenceLine.value+'. Visual guide.';
            guide.append(note);
          }
          if(histogramXReference){
            const note=document.createElement('p');
            note.textContent=xLineLabel+' at X '+histogramXReference.value+'. Visual guide.';
            guide.append(note);
          }
        }else{
          guide.setAttribute('aria-label','Chart reference lines and target bands');
          for(const item of guides){
            const entry=document.createElement('li');
            entry.textContent=boxHistogram&&item.kind==='band'?
              (item.label||'Zone')+' from '+item.from+' to '+item.to+' on the measurement axis.':describeScatterGuide(item);
            guide.append(entry);
          }
        }
        host.append(guide);
      }
      let active=true,renderer,stopObservingSize,finished=false,selectionControls,hexInspector,fusionPointInspector;
      dispose=()=>{
        if(!active)return;
        active=false;imageSource=fusionRows=null;stopObservingSize?.();selectionControls?.dispose();hexInspector?.dispose();fusionPointInspector?.dispose();plot.remove();guide?.remove();displayNote?.remove();pointInspector?.remove();
        if(finished)renderer?.purge(plot);
      };
      void Promise.resolve().then(async()=>{
        if(!active)return;
        const template=createPlotlyThemeTemplate(options.presetId,options.overrides);
        const isNarrow=width=>width>0&&width<480;
        let narrowRaincloud=isNarrow(plot.clientWidth);
        let boxFigure=raincloud?raincloudFigure(raincloud,template,escape,{narrow:narrowRaincloud}):densityPlot?densityPlotFigure(densityPlot,template,escape,options.formatting?.density):boxViolin?boxViolinFigure(boxViolin,template,escape,options.formatting):
          boxHistogram?boxHistogramFigure(boxHistogram,template,escape,options,ranges):
          violinPlot?violinPlotFigure(violinPlot,template,escape,options.formatting?.violinStyle):
          boxPlot&&boxPlotFigure(boxPlot,template,escape,options.formatting?.boxStyle);
        const unavailableFits=[],visibleHistogramFits=[];
        const histogramRanges=histogram&&!boxHistogram?histogramAxes(options.formatting,ranges):null;
        const traces=scatter?[]:boxFigure?boxFigure.traces:series.flatMap((group,index)=>{
          const {name,points,color,opacity,paletteIndex}=group;
          const appearance=histogram?histogramAppearanceFor(group,options):{};
          const palette=template.layout.colorway,palettePosition=(paletteIndex??index)%palette.length;
          const fill=color??appearance.barColor??palette[palettePosition];
          const x=points.map(point=>histogram?point.lower/2+point.upper/2:escape(point.label));
          const binWidths=histogram?points.map((point,i)=>{
            const width=histogramBinWidth(point);
            if(width>0&&Number.isFinite(width))return width;
            if(ranges.x)return Math.max(Math.abs(ranges.x[1]/20-ranges.x[0]/20),Number.MIN_VALUE);
            return Math.abs(x[i])/20||1;
          }):null;
          const barOpacity=opacity??appearance.barOpacity;
          const outlineWidth=appearance.barBorderWidth??options.overrides.lineWidth??(appearance.barBorderColor?1:0);
          const bars={type:'bar',name:escape(name),x,
            ...(barOpacity!=null||overlay?{opacity:barOpacity??.55}:{}),y:points.map(point=>point.count),
            marker:{color:fill,line:{width:outlineWidth,...(appearance.barBorderColor?{color:appearance.barBorderColor}:{})}}};
          if(histogram){
            const adjacent=!overlay&&series.length>1;
            const slots=adjacent?binWidths.map(width=>width*.9/series.length):binWidths;
            const widthFraction=1-(appearance.barSpacing??0)/100;
            bars.width=slots.map(width=>width*widthFraction);
            if(adjacent)bars.offset=slots.map((width,i)=>index*width-binWidths[i]*.45+(width-bars.width[i])/2);
            bars.customdata=points.map(({lower,upper})=>binNumber.format(lower)+' to '+binNumber.format(upper));
            const height=percent?'Percent: %{y:.4~g}%':histogram.scale===undefined?'Count: %{y}':metric+': %{y:.4~g}';
            bars.hovertemplate='Bin %{customdata}<br>'+height+
              '<extra>'+escape(name)+'</extra>';
          }
          const fit=appearance.layers==='bars'?null:histogramFit(group,points,histogram?.scale,histogramRanges?.measurement.range);
          const marks=appearance.layers==='fit'?[]:[bars];
          if(!fit&&appearance.layers==='fit')unavailableFits.push(name);
          if(fit){
            visibleHistogramFits.push(fit);
            const automatic=series.length>1?palette[(palettePosition+1)%palette.length]:template.layout.font.color;
            const fitColor=appearance.fitColor??[automatic,template.layout.font.color,'#172536','#ffffff'].find(candidate=>
              ![fill,template.layout.plot_bgcolor].some(background=>candidate.toLowerCase()===background.toLowerCase()));
            marks.push({type:'scatter',mode:'lines',name:escape(name+' '+fit.label+' fit'),x:fit.x,y:fit.values,
              line:{color:fitColor,
                dash:appearance.fitDash??'solid',width:appearance.fitWidth??2.5,simplify:false},hoverinfo:'skip'});
          }
          return marks;
        });
        if(histogram){
          traces.sort((a,b)=>Number(a.type==='scatter')-Number(b.type==='scatter'));
          if(unavailableFits.length)updateNote('Fit unavailable for '+unavailableFits.join(', ')+'. Choose a distribution fit with usable measurements.');
        }
        const measurementGuides=raincloud||boxHistogram?guides?.map(guide=>
          raincloud||guide.kind==='band'?{...guide,axis:boxFigure.horizontal?'x':'y'}:guide):guides;
        const guideLayout=measurementGuides?.length?scatterGuideLayout(measurementGuides,template.layout.font.color,escape):{shapes:[],annotations:[]};
        const line={color:template.layout.font.color,dash:'dash',width:2};
        const vertical=histogramXReference??(boxFigure?.horizontal?referenceLine:null);
        if(referenceLine&&!boxFigure?.horizontal){
          const {value}=referenceLine;
          guideLayout.shapes.push({type:'line',xref:'x domain',x0:0,x1:1,yref:'y',y0:value,y1:value,line});
          guideLayout.annotations.push({xref:'paper',x:0.01,xanchor:'left',yref:'y',y:value,yanchor:'bottom',
            text:escape(lineLabel),showarrow:false});
        }
        if(vertical){
          const {value}=vertical;
          guideLayout.shapes.push({type:'line',xref:'x',x0:value,x1:value,yref:'y domain',y0:0,y1:1,line});
          guideLayout.annotations.push({xref:'x',x:value,xanchor:'left',yref:'paper',y:.97,yanchor:'top',
            text:escape(histogramXReference?xLineLabel:lineLabel),showarrow:false});
        }
        if(boxViolin){
          plot.classList.toggle('pp-boxviolin-bands',Boolean(boxFigure.bands));
          plot.classList.toggle('pp-boxviolin-stacked',stackBoxViolin(plot.clientWidth,adaptive));
        }
        let width=plot.clientWidth,height=plot.clientHeight;
        const layout={template,width,height,barmode:overlay?'overlay':'group',
          title:{text:escape(options.title)},showlegend:options.legend,
          margin:{l:56,r:22,b:62,t:options.title?48:16},
          xaxis:{title:{text:escape(options.horizontalLabel||scatter?.xLabel||histogram?.unit||'')},showgrid:horizontalGrid,automargin:true,type:scatter||histogram?'linear':'category',fixedrange:true,
            ...(horizontalTickAngle===null&&!histogram?{}:{tickangle:horizontalTickAngle??0}),...(ranges.x?{range:ranges.x}:{}),...(scatter?.dateType?scatterTimeLayout(timeAxis,scatter.dateType):{}),...(ranges.manual&&ranges.x?{range:ranges.x}:{})},
          yaxis:{title:{text:escape(options.verticalLabel||scatter?.yLabel||(histogram?metric:'Count'))},...(percent?{ticksuffix:'%'}:{}),...(ranges.y?{range:ranges.y}:{}),showgrid:verticalGrid,automargin:true,fixedrange:true},
          ...guideLayout};
        const comparisonBase=boxViolin?structuredClone(layout):null;
        if(comparisonBase)Object.assign(layout,boxViolinLayout(boxFigure,comparisonBase,options,escape,width));
        else if(boxHistogram)Object.assign(layout,boxHistogramLayout(boxFigure,layout,options,escape));
        else if(boxFigure){
          for(const axis of ['x','y']){
            const key=axis+'axis';
            Object.assign(layout[key],boxFigure.axes[axis]);
            const customLabel=axis==='x'?options.horizontalLabel:options.verticalLabel;
            layout[key].title.text=escape(customLabel||boxFigure.labels[axis]);
          }
          if(boxFigure.bands){
            const {bottom,shapes,annotations}=boxFigure.bands;
            layout.margin.b=bottom+(options.horizontalLabel?24:0);
            layout.xaxis.title.text='';
            layout.shapes=[...(layout.shapes??[]),...shapes];
            layout.annotations=[...(layout.annotations??[]),...annotations];
            if(options.horizontalLabel)layout.annotations.push({xref:'paper',yref:'paper',x:.5,y:0,
              yshift:-bottom-4,text:escape(options.horizontalLabel),showarrow:false});
          }
        }
        const bounds=options.formatting?.axisBounds;
        if(histogramRanges){
          Object.assign(layout.xaxis,histogramRanges.measurement);
          Object.assign(layout.yaxis,showHistogramFit(histogramRanges.quantity,
            ranges.fitExtent??histogramFitExtent(visibleHistogramFits)));
        }else if(bounds&&!boxViolin&&!boxHistogram){
          const numericX=Boolean(scatter&&!scatter.dateType||histogram||densityPlot);
          const valueAxis=boxFigure?.horizontal?'xaxis':'yaxis';
          if(boxFigure&&!densityPlot){
            if(bounds.value)Object.assign(layout[valueAxis],plotlyBounds(bounds.value,layout[valueAxis].range));
          }else{
            if(numericX&&bounds.x)Object.assign(layout.xaxis,plotlyBounds(bounds.x,layout.xaxis.range));
            if(bounds.y)Object.assign(layout.yaxis,plotlyBounds(bounds.y,layout.yaxis.range));
          }
          // A panel-specific manual range takes priority over the shared graph axes.
          if(ranges.manual&&ranges.x)Object.assign(layout.xaxis,plotlyBounds(ranges.x));
          if(ranges.manual&&ranges.y)Object.assign(layout.yaxis,plotlyBounds(ranges.y));
        }
        if(histogram||boxFigure){layout.hovermode='closest';layout.dragmode=false;}
        const categoryAxes={};
        for(const [axis,vertical] of boxViolin||boxHistogram?[]:[[layout.xaxis,false],[layout.yaxis,true]]){
          if(axis?.title?.text!==undefined)axis.title.text=axisUnit(axis.title.text,adaptive,vertical,escape);
        }
        const raincloudBase=raincloud?structuredClone(layout):null;
        if(raincloudBase)Object.assign(layout,raincloudPanels(boxFigure,raincloudBase,options,escape,width));
        const showPanelLegend=!host.closest('.pp-histogram-panel')||adaptiveFormat(options).legend==='show';
        const updateFormatting=marks=>{
          for(const [key,axis] of Object.entries(layout)){
            if(axis?.tickmode!=='array'||!axis.ticktext||categoryAxes[key])continue;
            const labels=axis.ticktext.map(label=>String(label).replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&'));
            categoryAxes[key]={values:axis.tickvals,labels,escape};
          }
          if(layout.xaxis.type==='category'&&!categoryAxes.xaxis){
            const labels=[...new Set(series.flatMap(group=>(group.points??[]).map(point=>point.label)))];
            if(labels.length)categoryAxes.xaxis={values:labels,labels,escape};
          }
          orderPlotlyLegend(marks,options);
          setPlotlyAdaptiveLayout(layout,plotlyAdaptiveUpdate(options,layout,marks,width,height,{
            categories:categoryAxes,legend:showPanelLegend,
          }));
          return marks;
        };
        const config=fusion?fusionToolbar(selectable):{
          staticPlot:!boxFigure&&!histogram&&!scatter?.hover&&!selectable&&!timeSlider,displayModeBar:false,displaylogo:false,scrollZoom:false,
        };
        if(fusion){
          layout.xaxis.fixedrange=layout.yaxis.fixedrange=false;
          layout.hovermode='closest';layout.dragmode='zoom';
        }
        let selection,svgTraces,resizeMarkers=[];
        let currentFactor=1,visiblePointCount=0,backgroundTraces=[],placeSizeKey=null,keyBase=null,sizeKey=null;
        if(scatter){
          const {x}=scatter.alignment;
          if(style.equalScale&&!scatter.dateType&&!ranges.manual&&!bounds?.x&&!bounds?.y){layout.yaxis.scaleanchor='x';layout.yaxis.scaleratio=1;}
          if(hasSecondary){
            const color=template.layout.colorway[1]??template.layout.colorway[0];
            layout.yaxis3={overlaying:'y',anchor:'x',side:'right',type:'linear',tickmode:'auto',fixedrange:true,
              title:{text:escape(scatter.secondary.yLabel),font:{color}},showgrid:false,zeroline:false,automargin:true,
              ...plotlyBounds(ranges.manual&&ranges.secondary?ranges.secondary:bounds?.secondary,ranges.secondary)};
          }
          if(timeSlider)layout.dragmode=false;
          if(scatter.hover){layout.hovermode='closest';layout.dragmode=false;}
          if(selectable){
            selection=selections.get(scatter.alignment)??new Set();
            selections.set(scatter.alignment,selection);
            layout.dragmode='select';
            if(!scatter.hover)layout.hovermode=false;
          }
          const density=fusion?.aggregate?.mode==='density'?fusion.aggregate:null;
          const densityScope=fusion?.scope??density?.pooled;
          if(density&&density.pooled.outside&&!ranges.manual){
            if(!bounds?.x&&!timeAxis?.range&&adaptive.xScale!=='log'){
              const xRange=[density.grid.x[0],density.grid.x.at(-1)];
              layout.xaxis.range=scatter.dateType?xRange.map(value=>formatScatterX(Math.max(-MAX_EPOCH_MS,Math.min(MAX_EPOCH_MS,value)),'datetime')):xRange;
            }
            if(!bounds?.y&&adaptive.yScale!=='log')layout.yaxis.range=[density.grid.y[0],density.grid.y.at(-1)];
          }
          const {logX,logY}=scatterLogAxes(scatter);
          const invalidLogX=logX&&!applyScatterScale(layout.xaxis,x,adaptive.xScale);
          const canLogFittedQuantiles=!scatter.quantileRegression?.models.some(model=>model.y?.some(value=>value<=0));
          const invalidLogY=logY&&(!applyScatterScale(layout.yaxis,scatter.alignment.y,
            adaptive.yScale==='log'&&!canLogFittedQuantiles?'linear':adaptive.yScale)||
            adaptive.yScale==='log'&&!canLogFittedQuantiles);
          const scaleNote=invalidLogX||invalidLogY?'Log scale needs positive data and axis bounds. The affected axis is linear.':'';
          if(fusion&&!timeSlider){layout.hovermode='closest';layout.dragmode='zoom';}
          backgroundTraces=aggregateFusion?fusionBackground(scatter,template):[];
          if(backgroundTraces.length)layout.margin.r=Math.max(layout.margin.r,84);
          if(fusion)applyFusionFrame(layout,fusion.settings,template);
          const display=pointDisplay(adaptive,limit,x.length,width*height);
          const markerRules=new WeakMap();
          if(options.overrides?.markerSize&&!adaptive.pointSize)display.size=options.overrides.markerSize;
          svgTraces=observationOverlay?scatterTraces(scatter,template,style,limit,selection,null,display,markerRules):[];
          if(hasSecondary&&observationOverlay)svgTraces.push(...scatterTraces({...scatter.secondary,dateType:scatter.dateType,secondaryAxis:true,groupStyles:scatter.groupStyles,groupStyle:scatter.groupStyle,paletteIndex:scatter.paletteIndex},
            template,style,limit,selection,null,display,markerRules));
          const forceSvg=Boolean(fusion||scatter.dateType||scatter.secondary||scatter.groupStyles?.some(group=>group.draw&&group.draw!=='markers'));
          const traces=!scatter.groupPanel&&!scatter.pointLimit&&!forceSvg&&style.mode==='markers'&&!scatter.errors&&!scatter.hover&&!selectable&&x.length>SCATTER_SVG_LIMIT?
            scatterTraces(scatter,template,style,pointDisplay(adaptive,SCATTER_POINT_LIMIT,x.length,width*height).limit,null,null,display,markerRules):svgTraces;
          const panelColor=scatter.groupPanel?scatter.groupStyle?.markerColor??scatter.groupStyle?.color??template.layout.colorway[scatter.paletteIndex%template.layout.colorway.length]:undefined;
          const marginals=addMarginalHistograms(layout,scatter.marginals,template.layout.colorway,hasSecondary,style,scatter.outerMarginals,panelColor,fusion?.settings.marginalAppearance);
          const fitOverlay=scatterFitOverlay(scatter,template,escape,
            scatter.quantileRegression?style:options.formatting?.regressionStyle);
          if(fitOverlay.annotation){
            fitOverlay.annotation.y=layout.yaxis.domain?.[1]??1;
            layout.annotations=[...(layout.annotations??[]),fitOverlay.annotation];
          }
          if(layout.yaxis2){
            plot.classList.add('pp-scatter-top-marginal');
            layout.height=height=plot.clientHeight;
          }
          const overlays=[...fitOverlay.traces,...marginals];
          if(fusionHasBubbles(fusion?.settings)&&showPanelLegend){
            const legendCount=new Set([...traces,...overlays].filter(trace=>trace.showlegend!==false&&trace.name).map(trace=>trace.name)).size;
            keyBase={margin:layout.margin,shapes:layout.shapes??[],annotations:layout.annotations??[]};
            placeSizeKey=target=>{
              sizeKey=fusionSizeKey(scatter,options,template,escape,{width,height,margin:keyBase.margin,legendCount,secondary:hasSecondary});
              applyFusionSizeKey(target,keyBase,sizeKey,height);
            };
            placeSizeKey(layout);
          }
          updateFormatting([...backgroundTraces,...traces,...overlays]);
          renderer=await renderScatter(plot,traces,layout,config,{
            extraTraces:overlays,backgroundTraces,
            forceSvg,
            svgTrace:svgTraces,
            onRendered:count=>{
              visiblePointCount=count;
              const total=x.length+(scatter.secondary?.alignment.x.length??0);
              const densityNote=density?(densityScope.outside?
                densityScope.outside.toLocaleString()+' of '+densityScope.n.toLocaleString()+' usable pairs fall outside the automatic density grid. Choose Full data range to include them in the contours.':
                'Density uses all usable primary X–Y pairs.'):'';
              const modeNote=aggregateFusion?(density?densityNote:'Hexbin uses all usable primary X–Y pairs.')+
                (scatter.frames||options.formatting?.presentation?.facetColumns?' Use Scatter or Bubble to show animation or scatter facets.':''):fusion?.sizes&&fusionHasBubbles(fusion.settings)?
                'Bubble area scales with '+fusion.sizes.label+'. '+fusion.sizes.excluded+' primary pairs have no usable size.'+(sizeKey?.note?' '+sizeKey.note:''):'';
              updateNote([scaleNote,modeNote,observationOverlay&&count<total?'Showing '+count.toLocaleString()+' of '+
                total.toLocaleString()+' usable pairs as an evenly spaced display sample.':''].filter(Boolean).join(' '));
            },
          });
          currentFactor=display.factor;
          const rendered=plot.data?.[0]?.type==='scattergl'?traces:svgTraces;
          resizeMarkers=rendered.flatMap((trace,index)=>{
            const rule=markerRules.get(trace.marker);
            return rule&&trace.mode.includes('markers')&&(rule.size===undefined||rule.opacity===undefined)?[{index:index+backgroundTraces.length,...rule}]:[];
          });
        }else{
          renderer=await loadRenderer();
          if(!active)return;
          await renderer.react(plot,updateFormatting(traces),layout,config);
        }
        finished=true;
        if(!active){renderer.purge(plot);return;}
        if(raincloud){
          raincloudCsv=()=>[RAINCLOUD_CSV_HEADER,...boxFigure.csvEntries.filter(({key})=>
            plot.data.some(trace=>trace.legendgroup==='raincloud-'+key&&trace.visible!==false&&trace.visible!=='legendonly')).map(item=>item.csv)];
          plot.on?.('plotly_click',event=>{
            const group=event.points[0]?.data.legendgroup;
            if(group?.startsWith('raincloud-'))ranges.onRaincloudSelect?.(group.slice('raincloud-'.length));
          });
        }
        if(raincloud&&plot.on&&renderer.restyle){
          let current=null;
          function highlight(path){
            if(!active||path===current)return;
            if(current){
              const index=plot.data.findIndex(trace=>trace.name==='Highlighted subject'&&trace.legendgroup==='raincloud-'+current.key);
              if(index>=0)void renderer.restyle(plot,{x:[[null]],y:[[null]]},[index]);
            }
            current=path;
            if(!path)return;
            const index=plot.data.findIndex(trace=>trace.name==='Highlighted subject'&&trace.legendgroup==='raincloud-'+path.key);
            if(index>=0)void renderer.restyle(plot,{x:[path.x],y:[path.y]},[index]);
          }
          plot.on('plotly_hover',event=>highlight(boxFigure.highlightPaths.get(event.points[0]?.customdata)??null));
          plot.on('plotly_unhover',()=>highlight(null));
          raincloudHighlight=path=>highlight(boxFigure.selectedPath(path));
        }
        if(selection)selectionControls=createScatterSelection({document,plot,traces:svgTraces,selection,renderer,active:()=>active,
          offset:backgroundTraces.length,onChange:ranges.onFusionSelection});
        if(fusion&&selectionControls){
          fusionRows=selectionControls.rows;
          fusionPointInspector=createFusionPointInspector(document,plot,ranges.onFusionRow);
        }
        if(fusion?.aggregate)hexInspector=createFusionHexInspector(document,plot,fusion,ranges.onFusionRow);
        if(renderer.toImage){
          imageSource=async (format,exportLegend)=>{
            await selectionControls?.settled();
            if(!active)throw new Error('The plotted result changed.');
            const sized=Boolean(plot.closest('.pp-chart-canvas[data-pp-sized]'));
            const w=sized?plot.clientWidth:width,h=sized?plot.clientHeight:height;
            const scale=sized?1:Math.max(1,640/w,400/h);
            const {margin,shapes,annotations}=keyBase??{};
            const source=sizeKey&&exportLegend==='hide'?{data:plot.data,layout:{...plot.layout,margin,shapes,annotations}}:plot;
            return renderer.toImage(source,{format,width:Math.round(w*scale),height:Math.round(h*scale)});
          };
          onReady?.();
        }
        if(document.defaultView.requestAnimationFrame&&renderer.relayout){
          stopObservingSize=observeChartSize(plot,()=>{
            if(boxViolin)plot.classList.toggle('pp-boxviolin-stacked',stackBoxViolin(plot.clientWidth,adaptive));
            const nextWidth=plot.clientWidth,nextHeight=plot.clientHeight;
            if(!active||!nextWidth||!nextHeight||(nextWidth===width&&nextHeight===height))return;
            if(raincloud&&narrowRaincloud!==isNarrow(nextWidth)){
              narrowRaincloud=isNarrow(nextWidth);
              width=nextWidth;height=nextHeight;
              const hidden=new Set(plot.data.filter(trace=>trace.visible==='legendonly').map(trace=>trace.legendgroup));
              boxFigure=raincloudFigure(raincloud,template,escape,{narrow:narrowRaincloud});
              const panels=raincloudPanels(boxFigure,raincloudBase,options,escape,width);
              Object.assign(layout,{...panels,width,height});
              const marks=boxFigure.traces.map(trace=>hidden.has(trace.legendgroup)?{...trace,visible:'legendonly'}:trace);
              Promise.resolve(renderer.react(plot,updateFormatting(marks),layout,config)).catch(()=>{});
              return;
            }
            const comparisonChanged=boxViolin&&(stackBoxViolin(width,adaptive)!==stackBoxViolin(nextWidth,adaptive)||
              adaptive.panelGap!==undefined&&width!==nextWidth)||raincloud&&boxFigure.panels.length>1&&width!==nextWidth;
            width=nextWidth;height=nextHeight;
            const panels=comparisonChanged?(raincloud?raincloudPanels(boxFigure,raincloudBase,options,escape,width):
              boxViolinLayout(boxFigure,comparisonBase,options,escape,width)):{};
            if(placeSizeKey)placeSizeKey(layout);
            const next={...layout,...panels};
            const formatting=plotlyAdaptiveUpdate(options,next,plot.data??traces,width,height,{
              categories:categoryAxes,legend:showPanelLegend,
            });
            let newLayout={width,height,...formatting,...(placeSizeKey?{margin:layout.margin,shapes:layout.shapes,annotations:layout.annotations,title:layout.title}:{})};
            if(comparisonChanged){
              // Plotly relayout cannot update an axis object and its child keys in one call.
              setPlotlyAdaptiveLayout(next,formatting);
              Object.assign(layout,next);
              newLayout={width,height,...panels,showlegend:next.showlegend,legend:next.legend};
            }
            const factor=pointDisplay(adaptive,visiblePointCount,visiblePointCount,width*height).factor;
            const reflow=resizeMarkers.length&&factor!==currentFactor&&renderer.update?()=>{
              currentFactor=factor;
              return renderer.update(plot,{
                'marker.size':resizeMarkers.map(rule=>rule.size??Math.max(2,rule.defaultSize*factor)),
                'marker.opacity':resizeMarkers.map(rule=>rule.opacity??factor),
              },newLayout,resizeMarkers.map(rule=>rule.index));
            }:()=>renderer.relayout(plot,newLayout);
            Promise.resolve(reflow()).catch(()=>{});
          });
        }
      }).catch(()=>{
        renderer?.purge(plot);finished=false;plot.remove();guide?.remove();displayNote?.remove();pointInspector?.remove();
        if(active)onError();
      });
    },
  });
}
