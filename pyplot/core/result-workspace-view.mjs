import {createTabOwner} from './tab-owner.mjs';
import {createRemovedResults} from './removed-results.mjs';
import {repeatNames} from './repeat-names.mjs';
import {copyToClipboard,reportBlocks,resultClipboard} from './result-copy.mjs';
import {RUN_CHART} from './run-chart.mjs';
import {DISTRIBUTION_FIT_COMPARISON} from './distribution-plot-kinds.mjs';
import {PROBABILITY_DISTRIBUTIONS,PROBABILITY_WORKSPACE_VERSION,SHADOW_TITLE,normalizeProbabilityResult,probabilityTitle} from './probability-result-contract.mjs';
import {createProbabilityWorkspace} from './probability-workspace.mjs';
import {BOX_VIOLIN,boxViolinGroups,normalizeBoxViolinFormat} from './boxviolin.mjs';
import {BOX_HISTOGRAM,BOX_HISTOGRAM_NAME,boxHistogramGroup} from './box-histogram.mjs';
import {boxHistogramSeries,boxHistogramSummary} from './box-histogram-render.mjs';
import {BOX_HISTOGRAM_WORKSPACE_VERSION} from './result-workspace-contract.mjs';
import {RUN_CHART_WORKSPACE_VERSION,MEDIAN_R_WORKSPACE_VERSION,XBAR_S_WORKSPACE_VERSION,XBAR_R_WORKSPACE_VERSION,IMR_WORKSPACE_VERSION,CAPABILITY_WORKSPACE_VERSION,RESIDUAL360_WORKSPACE_VERSION,QUANTILE_REGRESSION_WORKSPACE_VERSION,QUANTILE_MODEL_WORKSPACE_VERSION,QUANTILE_INFERENCE_WORKSPACE_VERSION,QUANTILE_VALIDATION_WORKSPACE_VERSION,QUANTILE_SCENARIO_WORKSPACE_VERSION,QUANTILE_DASHBOARD_WORKSPACE_VERSION,QUANTILE_APPEARANCE_WORKSPACE_VERSION,QUANTILE_PRESENTATION_WORKSPACE_VERSION,QUANTILE_DASHBOARD_SETTINGS_WORKSPACE_VERSION,FUSION_WORKSPACE_VERSION} from './result-workspace-contract.mjs';
import {hasQuantileDashboardSettings,normalizeQuantileDashboard,normalizeQuantileTemplates} from './quantile-dashboard-options.mjs';
import {renderQuantileDashboard} from './quantile-dashboard-view.mjs';
import {dashboardObservationsCsv,dashboardSummaryCsv} from './quantile-dashboard-reports.mjs';
import {scoreQuantileGrid} from './quantile-scenarios.mjs';
import {quantileScenarioCsv,renderQuantileScenarioPanel} from './quantile-scenario-view.mjs';
import {QUANTILE_MODEL,QUANTILE_MODEL_NAME} from './quantile-model-design.mjs';
import {quantileFittedModelJson} from './quantile-model-export.mjs';
import {quantilePythonScript} from './quantile-python-export.mjs';
import {quantileModelReportCsv,renderQuantileModelReport} from './quantile-model-report.mjs';
import {parseRegressionQuantiles} from './quantile-regression.mjs';
import {quantileRegressionCsv,renderQuantileRegression} from './quantile-regression-report.mjs';
import {MEDIAN_R,XBAR_R,XBAR_S,controlChartName,isControlChart,isPagedControlChart,isSubgroupChart} from './xbar-r.mjs';
import {C_CHART,NP_CHART,P_CHART,U_CHART,isDefectChart} from './c-chart.mjs';
import {C_CHART_WORKSPACE_VERSION,NP_CHART_WORKSPACE_VERSION,P_CHART_WORKSPACE_VERSION,U_CHART_WORKSPACE_VERSION} from './result-workspace-contract.mjs';
import {IMR} from './imr.mjs';
import {createImrOptions,normalizeImrStyle} from './imr-style.mjs';
import {imrCsv,imrWorksheet} from './imr-render.mjs';
import {CAPABILITY} from './capability.mjs';
import {createCapabilityOptions} from './capability-format.mjs';
import {capabilityCsv,capabilityWorksheet} from './capability-render.mjs';
import {RAINCLOUD,raincloudGroups} from './raincloud.mjs';
import {createRaincloudResultControls} from './raincloud-result-controls.mjs';
import {createRaincloudControls} from './raincloud-controls.mjs';
import {SCATTER_3D,SCATTER_3D_NAME,BUBBLE_NAME} from './scatter-3d.mjs';
import {createScatter3dStyleView,normalizeScatter3dStyle} from './scatter-3d-style.mjs';
import {renderScatter3dSummary,scatter3dCsvHeader,scatter3dCsvRows} from './scatter-3d-render.mjs';
import {PARETO,PARETO_NAME} from './pareto.mjs';
import {createParetoOptions} from './pareto-style.mjs';
import {paretoCsv,paretoRowsCsv,paretoRowsHeader,renderParetoSummary} from './pareto-render.mjs';
import {PARETO_WORKSPACE_VERSION,RAINCLOUD_WORKSPACE_VERSION,SCATTER_3D_WORKSPACE_VERSION} from './result-workspace-contract.mjs';
import {VIOLIN_PLOT} from './violin-plot.mjs';
import {GPM,GPM_NAME} from './generalized-scatter-matrix.mjs';
import {gpmCsv,showGpmSummary} from './generalized-scatter-matrix-render.mjs';
import {GPM_WORKSPACE_VERSION} from './result-workspace-contract.mjs';
import {SCATTER_MATRIX} from './scatter-matrix.mjs';
import {createScatterMatrixOptions} from './scatter-matrix-format.mjs';
import {scatterMatrixCsv,scatterMatrixSummary} from './scatter-matrix-render.mjs';
import {CORRELATION_BUBBLE_MATRIX,CORRELATION_HEATMAP,isCorrelationMatrix} from './correlation-heatmap.mjs';
import {correlationCsv,renderCorrelationSummary} from './correlation-render.mjs';
import {createCorrelationOptionsView,normalizeCorrelationFormat} from './correlation-format.mjs';
import {DISTRIBUTION_FIT_COMPARISON_WORKSPACE_VERSION,CORRELATION_WORKSPACE_VERSION,SCATTER_MATRIX_WORKSPACE_VERSION,DISTRIBUTION_WORKSPACE_VERSION,SIMPLE_REGRESSION_WORKSPACE_VERSION} from './result-workspace-contract.mjs';
import {DENSITY_PLOT} from './density-plot.mjs';
import {TIME_SERIES,TIME_SERIES_NAME,normalizeTimeSeriesView,timeSeriesSizes} from './time-series.mjs';
import {renderTimeSeriesSummary,timeSeriesCsv} from './time-series-render.mjs';
import {TIME_SERIES_WORKSPACE_VERSION} from './result-workspace-contract.mjs';
import {BAR_CHART} from './bar-chart.mjs';
import {TORNADO,TORNADO_NAME} from './tornado.mjs';
import {renderTornadoSummary,tornadoCsv} from './tornado-render.mjs';
import {createTornadoOptions} from './tornado-style.mjs';
import {TWO_WAY_ANOVA,TWO_WAY_ANOVA_NAME} from './two-way-anova.mjs';
import {twoWayAnovaCsv} from './two-way-anova-render.mjs';
import {MIXTURE,MIXTURE_NAME} from './doe-mixture-design.mjs';
import {mixtureCsv} from './doe-mixture-render.mjs';
import {TAGUCHI,TAGUCHI_NAME} from './doe-taguchi-design.mjs';
import {taguchiCsv,taguchiConfirmationWorksheet} from './doe-taguchi-render.mjs';
import {OPTIMAL,OPTIMAL_NAME} from './doe-optimal.mjs';
import {optimalCsv,optimalWorksheet} from './doe-optimal-render.mjs';
import {OPTIMIZER,OPTIMIZER_NAME,optimizerFit} from './doe-optimizer.mjs';
import {optimizerCsv,optimizerReportHtml,optimizerConfirmationWorksheet,isOptimizerConfirmation,readOptimizerConfirmation} from './doe-optimizer-report.mjs';
import {FACTORIAL,FACTORIAL_NAME} from './doe-design.mjs';
import {factorialCsv} from './doe-render.mjs';
import {createTwoWayAnovaOptions,normalizeTwoWayAnovaStyle,twoWayCharts} from './two-way-anova-style.mjs';
import {ONE_WAY_ANOVA,ONE_WAY_ANOVA_NAME} from './one-way-anova.mjs';
import {oneWayAnovaCsv} from './one-way-anova-render.mjs';
import {anovaCharts,createOneWayAnovaOptions,normalizeOneWayAnovaStyle} from './one-way-anova-style.mjs';
import {ONE_SAMPLE_T,ONE_SAMPLE_T_NAME} from './one-sample-t.mjs';
import {oneSampleTCsv} from './one-sample-t-render.mjs';
import {createOneSampleTOptions} from './one-sample-t-style.mjs';
import {PAIRED_T,PAIRED_T_NAME} from './paired-t.mjs';
import {pairedTCsv} from './paired-t-render.mjs';
import {createPairedTOptions} from './paired-t-style.mjs';
import {TWO_SAMPLE_T,TWO_SAMPLE_T_NAME} from './two-sample-t.mjs';
import {twoSampleTCsv} from './two-sample-t-render.mjs';
import {createTwoSampleTOptions} from './two-sample-t-style.mjs';
import {barChartCsv,renderBarSummary} from './bar-chart-render.mjs';
import {createBarOptions} from './bar-chart-style.mjs';
import {OPTIMIZER_WORKSPACE_VERSION,OPTIMAL_WORKSPACE_VERSION,TAGUCHI_WORKSPACE_VERSION,MIXTURE_WORKSPACE_VERSION,RESPONSE_SURFACE_WORKSPACE_VERSION,SPLIT_PLOT_WORKSPACE_VERSION,FACTORIAL_RESPONSE_WORKSPACE_VERSION,FACTORIAL_EXTENDED_WORKSPACE_VERSION,TWO_WAY_ANOVA_WORKSPACE_VERSION,ONE_WAY_ANOVA_WORKSPACE_VERSION,ONE_SAMPLE_T_WORKSPACE_VERSION,PAIRED_T_WORKSPACE_VERSION,TWO_SAMPLE_T_WORKSPACE_VERSION,TORNADO_WORKSPACE_VERSION,BAR_CHART_WORKSPACE_VERSION,CHART_SIZE_WORKSPACE_VERSION,INSPECTOR_PREFERENCE_VERSION} from './result-workspace-contract.mjs';
import {createChartSizingView} from './chart-sizing-view.mjs';
import {adjustableAxes,createChartAxisBoundsView} from './chart-axis-bounds.mjs';
import {createAdaptiveFormatView} from './adaptive-chart-format-view.mjs';
import {adaptiveFormat,scatterLogAxes} from './adaptive-chart-format.mjs';
import {legendSourceColumns,legendSourceTitle} from './chart-legend-source.mjs';
import {createImageExportView} from './chart-image-export-view.mjs';
import {chartLegendEntries,customizeChartImage,hasImageOptions} from './chart-image-export.mjs';
import {DISTRIBUTION_PLOTS,isDistributionPlot} from './distribution-plot.mjs';
import {distributionCsv,distributionSummary} from './distribution-render.mjs';
import {densityCurveCsv,renderDensitySummary} from './density-render.mjs';
import {createDensityOptionsView} from './density-options-view.mjs';
import {createDistributionOptionsView} from './distribution-options-view.mjs';
import {BOX_PLOT,usesExpandedBoxPlotGroups} from './boxplot.mjs';
import {boxPlotCsv,renderBoxPlotSummary} from './boxplot-render.mjs';
import {normalizeStatisticalRequest} from './statistical-computation.mjs';
import {createApplicationDialog} from './application-dialog.mjs';
import {dockPlotSetup} from './docked-plot-setup.mjs';
import {createSettingsNavigation} from './settings-sidebar.mjs';
import {APPLICATION_COMMANDS} from './application-commands.mjs';
import {worksheetPlotSetups} from './worksheet-plot-setups.mjs';
import {createResultGroupControls} from './result-group-controls.mjs';
import {createGroupPanelView} from './result-group-panels.mjs';
import {requestedGroupFits} from './result-group-fits.mjs';
import {currentHistogramView,hasAdvancedGroupSettings,hasHistogramGroupAppearance,histogramGroups,usesGroupPanels,normalizeGroupView,scatterGroups} from './result-group-options.mjs';
import {createBoxPlotStyleFields} from './boxplot-style.mjs';
import {BOX_VIOLIN_WORKSPACE_VERSION,BOX_PLOT_WORKSPACE_VERSION,EXPANDED_BOX_PLOT_WORKSPACE_VERSION,HISTOGRAM_APPEARANCE_WORKSPACE_VERSION,HISTOGRAM_FIT_WORKSPACE_VERSION,HISTOGRAM_SCALE_WORKSPACE_VERSION,HISTOGRAM_SUMMARY_WORKSPACE_VERSION,SCATTER_FIT_WORKSPACE_VERSION,SCATTER_TRIO_WORKSPACE_VERSION,VIOLIN_PLOT_WORKSPACE_VERSION,supportsDataSummary} from './result-workspace-contract.mjs';
import {createHistogramAppearanceFields} from './histogram-appearance.mjs';
import {DENSITY_PLOT_WORKSPACE_VERSION} from './result-workspace-contract.mjs';
import {histogramScaleLabel,usesAdditionalHistogramScale} from './histogram-scale.mjs';
import {REGRESSION_INTERVALS,SCATTER_FIT_INTERVALS,usesScatterFitPresentation} from './scatter-fit-intervals.mjs';
import {createRegressionDiagnostics,regressionResidualCsv} from './simple-regression-render.mjs';
import {applyRegressionReportTheme,regressionSummaryText,renderRegressionSummary} from './simple-regression-report.mjs';
import {regressionSummaryPng} from './simple-regression-report-png.mjs';
import {createRegressionOptions} from './simple-regression-style.mjs';
import {scatterPanelRanges,scatterPanelSeries} from './scatter-panel-layout.mjs';
import {lightGraph,watchPageColors} from './page-colors.mjs';
import {lightChartImage} from './light-chart-image.mjs';
import {createResultChartView,resultSeries} from './result-chart-view.mjs';
import {defaultGraphOptions,defaultPlotFormatting,MAX_REFERENCE_COUNT,normalizeGraphOptions} from './plot-formatting.mjs';
import {CORRELATION_BUBBLE_WORKSPACE_VERSION,FORMATTED_RESULT_WORKSPACE_VERSION,GUIDE_RESULT_WORKSPACE_VERSION,GROUPED_HISTOGRAM_WORKSPACE_VERSION,GROUP_APPEARANCE_WORKSPACE_VERSION,HISTOGRAM_PANELS_WORKSPACE_VERSION,MARGINAL_LAYERS_WORKSPACE_VERSION,MARGINAL_RESULT_WORKSPACE_VERSION,MAX_RESULTS,resultSource,RESULT_WORKSPACE_VERSION,SCATTER_RESULT_WORKSPACE_VERSION,SCATTER_PANELS_WORKSPACE_VERSION,SCATTER_DESIGN_WORKSPACE_VERSION,RESULT_VIEW_PREFERENCES_VERSION,SNAPSHOT_RESULT_WORKSPACE_VERSION,WORKSHEET_TAB_COLORS_VERSION} from './result-workspace-contract.mjs';
import {REFERENCE_HISTOGRAM,normalizeHistogramRequest,normalizeHistogramSnapshot} from './reference-histogram.mjs';
import {createSavedThemeStore} from './saved-themes.mjs';
import {listThemes,listPalettes} from './theme-catalog.mjs';
import {computeScatter,fillScatterColumns,hasMarginalLayers,normalizeScatterRequest,renderScatterDetails,scatterPlotName,SCATTERPLOT,usesScatterDesign} from './scatterplot.mjs';
import {createFusionControls} from './scatter-fusion-controls.mjs';
import {fusionAggregate,fusionHasBubbles,fusionHasObservations,FUSION_TYPE} from './scatter-fusion.mjs';
import {fusionHexCsv} from './scatter-fusion-aggregate.mjs';
import {createScatterPrint,downloadScatterFile,scatterCsv} from './scatterplot-export.mjs';
import {createScatterGuidesView} from './scatter-guides-view.mjs';
import {createScatterMarginalsView} from './scatter-marginals-view.mjs';
import {createScatterStyleView} from './scatter-style-view.mjs';
import {createScatterAxesView} from './scatter-axes-view.mjs';
import {createScatterHoverView} from './scatter-hover-view.mjs';
import {createScatterPresentationView} from './scatter-presentation-view.mjs';
import {defaultScatterStyle,mergeScatterCategories,SCATTER_SYMBOLS} from './scatter-design.mjs';
import {GUIDE_DASHES} from './scatter-guides.mjs';
import {DEFAULT_AVERAGE_WINDOW,DEFAULT_LOWESS_SPAN,MAX_AVERAGE_WINDOW,MIN_LOWESS_SPAN} from './scatter-smooth-fit.mjs';

function plotEditorName(kind){
  if(kind===GPM)return GPM_NAME;
  if(kind===TIME_SERIES)return TIME_SERIES_NAME;
  const plotType=kind===REFERENCE_HISTOGRAM?'histogram':kind;
  return APPLICATION_COMMANDS.find(command=>command.plotType===plotType)?.label??'analysis';
}

// The navigator files a result by what it is: statistical output under Analyses, plots under Graphs.
function isAnalysis({kind,request}){
  const options=request?.options;
  return kind==='profile'||kind===FACTORIAL||kind===MIXTURE||kind===TAGUCHI||kind===OPTIMAL||kind===OPTIMIZER||kind===CAPABILITY||kind===TWO_SAMPLE_T||kind===PAIRED_T||kind===ONE_SAMPLE_T||kind===ONE_WAY_ANOVA||kind===TWO_WAY_ANOVA||kind===QUANTILE_MODEL||isControlChart(kind)||
    kind===SCATTERPLOT&&!options?.fusion&&Boolean(options?.regression||options?.quantileRegression);
}

let addedView=null;
/**
 * Adds the view of the one result kind that this release does not know by itself (see addResultKind). Nothing in the live site calls it.
 * `create` gets {document, host, authorize, getOwner, themeStore, changed, sync, others} and returns {kind, label, documents, open, addTo, remove,
 * restore, keep, rename, show, hide, recolor, format}. The added view owns its results: this workspace lists, opens, removes and saves them through it.
 */
export function addResultView(create){
  if(addedView)throw new Error('A result view was already added');
  addedView=create;
}

export function createResultWorkspaceView({document,api,root,tabHost,removedHosts,navigator,graphNavigator=navigator,showResultCounts=()=>{},linkWorksheetColor=()=>{},filterNavigator=()=>{},reveal,focusFallback=()=>{},changed,editProfile,preparePlotEdit,renderProfile,getOwner,authorize,jumpToWorksheetRow}){
  const documents=new Map(),latest=new Map(),datasetNames=new Map(),filters=new Map(),pending=new Map(),cached=new Map();
  const legendMetadata=new WeakMap();
  let open=[],active=null,ready=false,visible=false,timer,themeTicket=0;
  let graphEdit,previewGraph,analysisEditor,restoreInspector=false;
  let displayedTable=null,displayedSummaryId=null,displayedData=null,displayedGraph=null,displayedGroupView=null,chartUnavailable=false;
  let quantileDashboard=null;
  let quantileTemplates=[];
  let updateCorrelationSummary=null,bubbleSelection=null;
  const el=(tag,text)=>{const item=document.createElement(tag);if(text)item.textContent=text;return item;};
  const button=(text,click)=>{const item=el('button',text);item.type='button';item.addEventListener('click',click);return item;};
  const tablist=el('div');
  tablist.className='pp-shell-tabs';
  const tabOwner=createTabOwner(document,'Result documents');
  const panel=el('section');panel.id='pp-result-document';panel.tabIndex=-1;panel.setAttribute('role','tabpanel');
  const heading=el('h3'),provenance=el('p'),status=el('p');status.setAttribute('role','status');
  const controls=el('div');controls.className='pp-result-actions';
  function disclosure(label,...children){
    const details=el('details');
    const summary=el('summary',label);
    const content=el('div');
    content.append(...children);
    details.append(summary,content);
    return details;
  }
  const refresh=button('Refresh from current data',()=>active&&refreshResult(active,true));
  const retry=button('Retry loading result',()=>active&&refreshResult(active,false));
  const close=button('Close result tab',()=>closeTab(active));
  const remove=button('Remove saved result',()=>removeResult(active));
  const policy=el('select');
  policy.setAttribute('aria-label','When the data changes');
  for(const [id,label] of [['manual','Update when I choose'],['frozen','Never update'],['live','Update automatically']]){
    const option=el('option',label);option.value=id;policy.append(option);
  }
  const policyLabel=el('label','When the data changes ');policyLabel.append(policy);
  policy.addEventListener('change',()=>{
    const result=documents.get(active);
    if(!result)return;
    cancel(result.id);result.policy=policy.value;changed();render();queueLive();
  });
  const inspect=button('Graph Options',()=>{
    if(documents.get(active)?.kind===PROBABILITY_DISTRIBUTIONS){probabilityView?.format();return;}
    if(isAdded(documents.get(active))){added.format();return;}
    if(analysisEditor){
      closeAnalysisEditor({showInspector:true});
      if(isQuantileModel())quantileDashboard?.edit();
      else fields.title.focus();
      return;
    }
    if(!inspector.hidden){
      const hadPreview=Boolean(previewGraph);
      cancelGraphEdit();hover.suspend();
      if(hadPreview)renderChart();
    }
    inspector.hidden=!inspector.hidden;
    inspect.setAttribute('aria-expanded',String(!inspector.hidden));
    if(isQuantileModel()){
      dockQuantileOptions();
      if(!inspector.hidden)quantileDashboard?.edit();
      return;
    }
    if(!inspector.hidden){loadForm(documents.get(active));settingsNav.reset();(groupControls.groupOnly()?groupControls.scope:fields.title).focus();}
  });
  inspect.id='pp-format-active-result';
  const hasDockedSetup=({kind})=>kind===REFERENCE_HISTOGRAM||worksheetPlotSetups.has(kind)||kind==='profile';
  const edit=button('Edit analysis',()=>{
    const result=documents.get(active);
    if(!result)return;
    if(result.kind===PROBABILITY_DISTRIBUTIONS){probabilityView?.edit();return;}
    if(hasDockedSetup(result)){
      if(preparePlotEdit)void openPlotEditor(result);
      else void editProfile(result.request,result.id,result.kind);
      return;
    }
    if(result.kind===SCATTERPLOT){
      if(cached.has(active))openAnalysisEditor(result);
      else status.textContent='Load the chart before editing this analysis.';
      return;
    }
    if(result.kind!=='profile'){
      status.textContent='No setup is registered for this analysis.';
      return;
    }
    void editProfile(result.request,result.id);
  });
  const editInference=button('Inference options',()=>{
    const result=documents.get(active);
    if(result?.kind===QUANTILE_MODEL&&preparePlotEdit)void openPlotEditor(result,'[aria-label="Inference method"]');
  });
  editInference.hidden=true;
  const editValidation=button('Validation options',()=>{
    const result=documents.get(active);
    if(result?.kind===QUANTILE_MODEL&&preparePlotEdit)void openPlotEditor(result,'[aria-label="Validation method"]');
  });
  editValidation.hidden=true;
  const editScenarios=button('Prediction options',()=>{
    const editor=body.querySelector('[data-quantile-scenario-editor]');
    if(editor){editor.open=true;editor.querySelector('summary').focus();}
  });
  editScenarios.hidden=true;
  const openQuantileDashboard=button('Open Quantile360 dashboard',()=>quantileDashboard?.open());
  openQuantileDashboard.hidden=true;
  inspect.setAttribute('aria-controls','pp-result-inspector');
  const duplicate=button('Duplicate result',()=>{
    const result=documents.get(active);
    if(!ready||!result)return;
    if(documents.size>=MAX_RESULTS){status.textContent='This project already has the maximum number of saved results.';return;}
    const id=document.defaultView.crypto.randomUUID();
    documents.set(id,{...structuredClone(result),id,title:result.title.slice(0,113)+' (copy)'});
    const data=cached.get(result.id);
    if(data)cached.set(id,data);
    select(id);
  });
  const rename=button('Rename result',()=>{
    const result=documents.get(active);
    if(!ready||!result)return;
    const name=document.defaultView.prompt('Result name',result.title)?.trim().replace(/[\r\n\t]/g,' ').slice(0,120);
    if(!name||name===result.title)return;
    if(isAdded(result))added.rename(result.id,name);
    result.title=name;
    changed();render();
  });
  const more=disclosure('More result actions',policyLabel,refresh,retry,rename,duplicate,close,remove);
  const chartActions=more.lastElementChild;
  let chartContext=false;
  function closeChartActions(returnFocus=false){
    if(!chartContext)return;
    chartContext=false;
    more.open=false;
    more.classList.remove('pp-result-context-open');
    chartActions.classList.remove('pp-chart-context-panel');
    if(chartActions.parentElement!==more)more.append(chartActions);
    chartActions.style.removeProperty('left');
    chartActions.style.removeProperty('top');
    if(returnFocus)chartHost.focus({preventScroll:true});
  }
  function openChartActions(event){
    if(event.target.closest('button, a, input, select, textarea'))return;
    event.preventDefault();
    chartContext=true;
    more.classList.add('pp-result-context-open');
    chartActions.classList.add('pp-chart-context-panel');
    more.open=true;
    if(document.fullscreenElement===main)main.append(chartActions);
    const target=event.target.getBoundingClientRect();
    const view=document.defaultView;
    const limits=chartActions.getBoundingClientRect();
    const x=event.type==='contextmenu'?event.clientX:target.left;
    const y=event.type==='contextmenu'?event.clientY:target.top;
    chartActions.style.left=Math.max(8,Math.min(x,view.innerWidth-limits.width-8))+'px';
    chartActions.style.top=Math.max(8,Math.min(y,view.innerHeight-limits.height-8))+'px';
    chartActions.querySelector('button:not([hidden]):not(:disabled)')?.focus({preventScroll:true});
  }
  more.addEventListener('toggle',()=>{if(!more.open)closeChartActions();});
  document.addEventListener('pointerdown',event=>{
    if(chartContext&&!more.contains(event.target)&&!chartActions.contains(event.target))closeChartActions();
  });
  chartActions.addEventListener('click',event=>{
    if(event.target.closest('button'))closeChartActions(chartActions.contains(document.activeElement));
  });
  chartActions.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&chartContext){event.preventDefault();closeChartActions(true);}
  });
  document.defaultView.addEventListener('resize',()=>closeChartActions(chartActions.contains(document.activeElement)));
  heading.addEventListener('contextmenu',openChartActions);
  controls.append(inspect,edit,editInference,editValidation,editScenarios,openQuantileDashboard);
  const layout=el('div');layout.className='pp-result-layout';
  const main=el('div'),chartHost=el('div'),body=el('div');
  chartHost.tabIndex=-1;
  chartHost.setAttribute('role','region');
  chartHost.setAttribute('aria-label','Chart canvas');
  const diagnosticsHost=el('section');
  diagnosticsHost.hidden=true;
  const diagnostics=createRegressionDiagnostics({document,host:diagnosticsHost});
  const sizing=createChartSizingView(document,chartHost,(id,chartSize)=>{
    const result=documents.get(id);
    if(id!==active||!result)return;
    const {chartSize:old,...formatting}=result.graph.formatting??defaultPlotFormatting(result.graph.grid);
    if(JSON.stringify(old??null)===JSON.stringify(chartSize))return;
    result.graph={...result.graph,formatting:{...formatting,...(chartSize?{chartSize}:{})}};
    displayedGraph=result.graph;
    // The chart keeps its current view, including hover, zoom and selected worksheet rows.
    const data=cached.get(id);
    if(data?.result?.regression&&result.request.options?.regression?.dashboard!=='residual360')
      diagnostics.show(data,{...result.graph,legendTitle:chartLegendTitle(result,data)},groupConfiguration(result,data).view);
    changed();
  });
  const axisEditor=createChartAxisBoundsView(document,(id,updates)=>{
    const result=documents.get(id);
    if(id!==active||!result)return;
    const {axisBounds:old={},...formatting}=result.graph.formatting??defaultPlotFormatting(result.graph.grid);
    const axisBounds=Object.fromEntries(Object.entries({...old,...updates}).filter(([,bounds])=>bounds!==null));
    const legacy=result.kind===BOX_HISTOGRAM&&Object.hasOwn(updates,'value')&&formatting.boxViolin?.range;
    if(!legacy&&JSON.stringify(old)===JSON.stringify(axisBounds))return;
    if(legacy){
      const colors=formatting.boxViolin.colors;
      if(colors?.length)formatting.boxViolin={colors};
      else delete formatting.boxViolin;
    }
    if(result.kind===TIME_SERIES&&result.timeSeriesView)result.timeSeriesView=timeSeriesSizes(result.timeSeriesView,cached.get(id));
    if(isPagedControlChart(result.kind)&&formatting.imr?.zoom?.length)formatting.imr={...formatting.imr,zoom:[]};
    result.graph={...result.graph,formatting:{...formatting,...(Object.keys(axisBounds).length?{axisBounds}:{})}};
    changed();
    if(previewGraph)updatePreview();
    else renderChart();
  });
  body.id='pp-result-data-summary';
  const summaryToggle=button('Show data summary',()=>{
    const result=documents.get(active),data=cached.get(active);
    if(!supportsDataSummary(result?.kind)||!data)return;
    if(result.showDataSummary)delete result.showDataSummary;
    else result.showDataSummary=true;
    renderSummary(result,data);
    if(chartUnavailable)status.textContent=chartErrorMessage(result);
    changed();
  });
  summaryToggle.setAttribute('aria-controls',body.id);
  const chartTools=el('div');chartTools.className='pp-chart-tools';
  controls.append(summaryToggle,chartTools);
  const maximize=button('Maximize chart',()=>{
    if(document.fullscreenElement===main)void document.exitFullscreen();
    else if(main.requestFullscreen)void main.requestFullscreen().catch(()=>{status.textContent='This browser could not maximize the chart.';});
  });
  maximize.hidden=!main.requestFullscreen;
  function maximizeFromChart(event){
    if(documents.get(active)?.kind===SCATTER_3D||maximize.hidden||event.shiftKey||event.target.closest('button, a, input, select, textarea'))return;
    event.preventDefault();event.stopPropagation();maximize.click();
  }
  heading.addEventListener('dblclick',maximizeFromChart);
  chartHost.addEventListener('dblclick',maximizeFromChart,true);
  chartHost.addEventListener('contextmenu',openChartActions);
  chartHost.addEventListener('keydown',event=>{
    if(event.target===chartHost&&(event.key==='ContextMenu'||event.shiftKey&&event.key==='F10'))openChartActions(event);
  });
  more.addEventListener('keydown',event=>{
    if(event.defaultPrevented||event.key!=='Escape'||!more.open)return;
    event.preventDefault();
    if(chartContext)closeChartActions(true);
    else{more.open=false;more.firstElementChild.focus({preventScroll:true});}
  });
  const maximizeAction=button('Maximize or restore chart',()=>maximize.click());
  const formatAction=button('Format chart',()=>{if(inspector.hidden||analysisEditor)inspect.click();else if(isQuantileModel())quantileDashboard?.edit();else fields.title.focus();});
  const resetSize=button('Reset chart size to Auto',()=>sizing.reset());
  chartActions.prepend(button('Edit chart configuration',()=>edit.click()),formatAction,maximizeAction,resetSize);
  document.addEventListener('fullscreenchange',()=>{
    closeChartActions(chartActions.contains(document.activeElement));
    const maximized=document.fullscreenElement===main;
    maximize.textContent=maximized?'Restore chart':'Maximize chart';
    // Only the chart area is shown full screen, so its tools go with it and come back after.
    const focused=chartTools.contains(document.activeElement)?document.activeElement:null;
    if(maximized)main.prepend(chartTools);
    else summaryToggle.after(chartTools);
    focused?.focus({preventScroll:true});
  });
  chartTools.append(sizing.controls,axisEditor.panel,maximize);
  body.className='pp-statistical-profile';
  const chart=createResultChartView({document,host:chartHost});
  const raincloudResults=createRaincloudResultControls(document,{
    selectPanel:selectRaincloudPanel,
    async findSubjects(query,signal){
      const result=documents.get(active),request=result?.request;
      const current=await authorize?.();
      if(!current?.()||signal.aborted||result?.kind!==RAINCLOUD||documents.get(active)!==result||result.request!==request)
        throw new Error('The workspace changed before searching.');
      const response=await api.statisticalComputation({...request,options:{...request.options,
        raincloudRead:{kind:'subjects',query}}},{signal});
      if(!current()||signal.aborted||documents.get(active)!==result||result.request!==request)
        throw new Error('The workspace changed before showing subjects.');
      return response.result;
    },
    highlight:path=>chart.highlightRaincloudSubject(path),
  });
  const groupPanels=createGroupPanelView({document,host:chartHost,
    selectGroup(key,focus){changeGroupView({selected:key});if(focus)groupPanels.focus(key);},
    openGroup(key){changeGroupView({mode:'single',selected:key});groupPanels.focus(key);}});
  const groupControls=createResultGroupControls({document,onView:changeGroupView,onStyle:changeGroupStyle});
  const printView=createScatterPrint(document);
  const exportControls=el('div');exportControls.className='pp-result-actions';
  const exportLabel=el('label','Export format '),exportFormat=el('select');
  exportFormat.setAttribute('aria-label','Export format');
  for(const [value,label] of [['png','PNG'],['svg','SVG'],['jpeg','JPEG'],['json','Configuration JSON'],['csv','Paired data CSV']]){
    const option=el('option',label);option.value=value;exportFormat.append(option);
  }
  exportLabel.append(exportFormat);
  const exportButton=button('Download',()=>void exportScatter(exportFormat.value));
  const copyButton=button('Copy chart',()=>void exportScatter('clipboard'));
  const printButton=button('Print chart',()=>void exportScatter('print'));
  const exportStatus=el('p');exportStatus.setAttribute('role','status');
  const imageExport=createImageExportView(document,(id,settings)=>{
    const result=documents.get(id);
    if(!ready||id!==active||!result)return;
    const {graph}=result,formatting=graph.formatting??defaultPlotFormatting(graph.grid);
    const adaptive={...Object.fromEntries(Object.entries(adaptiveFormat(graph)).filter(([key])=>!key.startsWith('export'))),...settings};
    result.graph={...graph,formatting:{...formatting,adaptive}};
    if(displayedGraph===graph)displayedGraph=result.graph;
    changed();updateExports();
  });
  exportControls.append(exportLabel,exportButton,copyButton,printButton,imageExport.panel,exportStatus);
  const exportMenu=disclosure('Export chart',exportControls);
  exportMenu.className='pp-result-disclosure';
  more.className='pp-result-disclosure';
  const copyResults=button('Copy results',()=>void copyReport()),copyStatus=el('span');
  copyResults.title='Copy the conclusion and tables to paste into Excel, Word or an email';
  copyStatus.setAttribute('role','status');
  // Success shows on the button, so the chart below does not move. Only a problem needs a line of its own.
  function showCopied(message='',done=true){
    document.defaultView.clearTimeout(copyTimer);
    copyStatus.className=done?'pp-visually-hidden':'';copyStatus.textContent=message;
    copyResults.style.minInlineSize=message&&done?copyResults.offsetWidth+'px':'';
    copyResults.textContent=message&&done?'Copied':'Copy results';
    if(message)copyTimer=document.defaultView.setTimeout(showCopied,done?2500:8000);
  }
  let copyTimer;
  showCopied();
  controls.append(exportMenu,copyResults,more,copyStatus);
  exportFormat.addEventListener('change',updateExports);
  let imageReady=false,shownChart=null,exportTask,capabilityStorageBusy=false;
  main.append(raincloudResults.root,sizing.viewport,diagnosticsHost,body);
  const probabilityHost=el('section');probabilityHost.hidden=true;probabilityHost.setAttribute('aria-label','Saved Probability Distributions');
  main.append(probabilityHost);
  const addedHost=el('section');
  let probabilityView,probabilityKey=null,probabilityRequest=null,probabilityTicket=0,capturingProbability=false;
  function dismissProbability(flush=false){
    if(probabilityKey!==null){
      if(flush)probabilityView?.capture();
      probabilityTicket++;probabilityView?.show('closed');probabilityKey=null;probabilityRequest=null;
    }
    probabilityHost.hidden=true;probabilityHost.remove();
  }
  function openProbability(result,{publish=false,request=result.request}={}){
    if(probabilityKey===result.id&&probabilityRequest===request&&!publish)return;
    const ticket=++probabilityTicket;
    probabilityKey=result.id;probabilityRequest=request;
    if(!probabilityView)probabilityView=createProbabilityWorkspace({document,api,authorize,getOwner,host:probabilityHost,onChange(next,column){
      const saved=documents.get(probabilityKey);
      if(!ready||!saved||saved.kind!==PROBABILITY_DISTRIBUTIONS)return;
      saved.request=normalizeProbabilityResult(next);probabilityRequest=saved.request;
      // A name PyPlot gave follows the column. One the user gave stays.
      if(column&&next.settings.mode==='shadow'&&saved.title.startsWith(SHADOW_TITLE)&&saved.title!==probabilityTitle(next,column)){saved.title=probabilityTitle(next,column);render();}
      if(!capturingProbability)changed();
    }});
    probabilityView.show('closed');probabilityHost.hidden=false;
    status.textContent='Preparing saved probability distribution…';
    void (async()=>{
      try{
        const allowed=await authorize();
        if(ticket!==probabilityTicket||active!==result.id)return;
        if(!allowed())throw new Error('Authorization changed. Retry loading this result.');
        const source=request.source?await api.metadata({datasetId:request.source.datasetId,version:request.source.version}):null;
        if(ticket!==probabilityTicket||active!==result.id)return;
        const loaded=await probabilityView.restore(request,source,{publish});
        if(ticket!==probabilityTicket||active!==result.id)return;
        status.textContent=loaded?'':'The saved distribution could not be loaded. Check the analysis settings and retry.';
        retry.hidden=Boolean(loaded);
      }catch(error){
        if(ticket===probabilityTicket&&active===result.id){status.textContent=error.message??'The saved distribution could not be loaded.';retry.hidden=false;}
      }
    })();
  }
  const inspector=el('aside');inspector.id='pp-result-inspector';inspector.hidden=true;
  inspector.setAttribute('aria-label','Graph Options');
  const resizeLabel=el('label','Inspector width '),resize=el('input');
  resize.type='range';resize.min='200';resize.max='380';resize.value='272';
  resizeLabel.append(resize);
  const fullEditor=button('Open full graph editor',()=>dialog.show(fullEditor));
  const closeInspector=button('Close Graph Options',()=>{inspect.click();inspect.focus();});
  const inspectorHeader=el('div');inspectorHeader.className='pp-inspector-header';
  inspectorHeader.append(fullEditor,closeInspector);
  const keepInspectorLabel=el('label','Open Graph Options when this project is restored ');
  const keepInspector=el('input');keepInspector.type='checkbox';
  keepInspectorLabel.append(keepInspector);
  keepInspector.addEventListener('change',changed);
  inspector.append(inspectorHeader,resizeLabel,keepInspectorLabel);
  // Quantile regression draws its charts in its dashboard, so its own graph settings take the panel over.
  const quantileOptions=el('div');quantileOptions.hidden=true;
  inspector.append(quantileOptions);
  const isQuantileModel=()=>documents.get(active)?.kind===QUANTILE_MODEL;
  function dockQuantileOptions(){
    const docked=isQuantileModel()&&Boolean(quantileDashboard)&&!inspector.hidden&&!analysisEditor;
    quantileOptions.hidden=!docked;
    editor.hidden=fullEditor.hidden=docked;
    quantileDashboard?.dock(docked?quantileOptions:null);
  }
  function editQuantileGraph(id){
    if(analysisEditor)closeAnalysisEditor({showInspector:true});
    inspector.hidden=false;
    inspect.setAttribute('aria-expanded','true');
    dockQuantileOptions();
    quantileDashboard?.edit(id);
  }
  resize.addEventListener('input',()=>layout.style.setProperty('--pp-result-inspector-width',resize.value+'px'));
  resize.addEventListener('change',changed);
  const editor=el('section');editor.tabIndex=-1;
  const editorTitle=el('h3','Graph Options');editorTitle.id='pp-result-graph-title';
  const closeAnalysis=button('Close editor',()=>closeAnalysisEditor());
  const editorHeading=el('div');editorHeading.className='pp-analysis-editor-heading';
  editorHeading.append(editorTitle,closeAnalysis);
  closeAnalysis.hidden=true;
  const form=el('form'),fields={};
  form.id='pp-result-graph-options';
  const general=disclosure('Chart titles');
  general.open=true;
  const themeSettings=disclosure('Theme and appearance');
  themeSettings.open=true;
  const generalFields=general.lastElementChild;
  const themeControls=themeSettings.lastElementChild;
  form.append(general,themeSettings);
  const optionGroup=label=>{
    const group=disclosure(label);group.open=true;
    group.className='pp-graph-option-group';
    form.append(group);return group.lastElementChild;
  };
  const axesGroup=optionGroup('Axes'),dataGroup=optionGroup('Data');
  const statisticsGroup=optionGroup('Statistics'),layoutGroup=optionGroup('Layout'),legendGroup=optionGroup('Legend');
  const raincloudSection=el('div');
  raincloudSection.hidden=true;
  themeControls.append(raincloudSection);
  const raincloudControls=createRaincloudControls({document,form:raincloudSection,keepSubject:true,
    isGrouped:()=>documents.get(active)?.request.options?.layout==='category',
    field(label,type,options,container){
      const wrapper=el('label'),caption=el('span',label+' '),input=el(options?'select':'input');
      input.setAttribute('aria-label',label.startsWith('Raincloud ')?label:'Raincloud '+label);
      if(options)for(const [value,name] of options)input.append(new document.defaultView.Option(name,value));
      else input.type=type;
      wrapper.append(caption,input);container.append(wrapper);return input;
    },
  });
  raincloudSection.addEventListener('change',raincloudControls.update);
  function field(label,key,type,options,container=form){
    const wrap=el('label'),caption=el('span',label),input=el(options?'select':'input');
    caption.id='pp-result-option-'+key;input.setAttribute('aria-labelledby',caption.id);
    if(options)for(const [value,label] of options){const option=el('option',label);option.value=value;input.append(option);}
    else input.type=type;
    if(type==='text')input.maxLength=120;
    wrap.append(caption,input);container.append(wrap);fields[key]=input;return input;
  }
  field('Chart title','title','text',null,generalFields);
  field('Horizontal axis title','horizontalLabel','text',null,generalFields);
  field('Vertical axis title','verticalLabel','text',null,generalFields);
  const adaptiveFormatView=createAdaptiveFormatView(document,field,form,{getOwner,
    sections:{axes:axesGroup,legend:legendGroup,layout:layoutGroup,appearance:themeControls,presets:generalFields},
    listPresets:owner=>themeStore.listFormatting(owner),savePreset:(...args)=>themeStore.saveFormatting(...args)});
  const boxAppearance=createBoxPlotStyleFields(document,field);
  const violinAppearance=createBoxPlotStyleFields(document,field,true);
  const distributionAppearance=el('div');
  themeControls.append(distributionAppearance);
  const histogramAppearance=createHistogramAppearanceFields(document,{field:(label,type,options,container)=>
    field(label,'histogram-'+label.toLowerCase().replaceAll(' ','-'),type,options,container)});
  themeControls.append(histogramAppearance.root);
  const axes=el('details');axes.append(el('summary','Axes and reference line'));axesGroup.append(axes);
  const correlationOptions=createCorrelationOptionsView(document,field,statisticsGroup);
  const matrixOptions=createScatterMatrixOptions(document,field,layoutGroup);
  const imrOptions=createImrOptions(document,field,layoutGroup);
  const xbarOptions=createImrOptions(document,field,layoutGroup,{prefix:'Xbar–R',slug:XBAR_R,mean:'Xbar',range:'Range'});
  const runChartOptions=createImrOptions(document,field,layoutGroup,{prefix:'Run Chart',slug:RUN_CHART,mean:'Subgroup statistic',single:true});
  const medianROptions=createImrOptions(document,field,layoutGroup,{prefix:'Median–R',slug:MEDIAN_R,mean:'Median',range:'Range'});
  const xbarSOptions=createImrOptions(document,field,layoutGroup,{prefix:'Xbar–S',slug:XBAR_S,mean:'Xbar',range:'S chart'});
  const cChartOptions=createImrOptions(document,field,layoutGroup,{prefix:'C Chart',slug:C_CHART,mean:'Defect count',single:true});
  const uChartOptions=createImrOptions(document,field,layoutGroup,{prefix:'U Chart',slug:U_CHART,mean:'Defect rate',single:true});
  const pChartOptions=createImrOptions(document,field,layoutGroup,{prefix:'P Chart',slug:P_CHART,mean:'Defective proportion',single:true});
  const npChartOptions=createImrOptions(document,field,layoutGroup,{prefix:'NP Chart',slug:NP_CHART,mean:'Defective count',single:true});
  const capabilityOptions=createCapabilityOptions(document,field,layoutGroup);
  const densityOptions=createDensityOptionsView(document,field,statisticsGroup,axes);
  const distributionOptions=createDistributionOptionsView(document,field,statisticsGroup);
  const barOptions=createBarOptions(document,field,layoutGroup);
  const tornadoOptions=createTornadoOptions(document,field,layoutGroup);
  const twoSampleTOptions=createTwoSampleTOptions(document,field,layoutGroup);
  const pairedTOptions=createPairedTOptions(document,field,layoutGroup);
  const oneSampleTOptions=createOneSampleTOptions(document,field,layoutGroup);
  const oneWayAnovaOptions=createOneWayAnovaOptions(document,field,layoutGroup);
  const twoWayAnovaOptions=createTwoWayAnovaOptions(document,field,layoutGroup);
  const paretoOptions=createParetoOptions(document,field,layoutGroup);
  const spatialOptions=createScatter3dStyleView(document,field,layoutGroup);
  const comparisonRange=el('fieldset');comparisonRange.append(el('legend','Shared measurement range'));axes.append(comparisonRange);
  const rangeMin=field('Measurement minimum','comparisonMin','number',null,comparisonRange);
  const rangeMax=field('Measurement maximum','comparisonMax','number',null,comparisonRange);
  rangeMin.step=rangeMax.step='any';
  const groupColors=el('details');groupColors.append(el('summary','Group colors for both panels'));
  const groupColorRows=el('div');groupColors.append(groupColorRows);themeControls.append(groupColors);
  let colorFields=new Map();
  const xMeasurement=field('X measurement','scatterX','',[],dataGroup);
  const yMeasurement=field('Y measurement','scatterY','',[],dataGroup);
  const category=field('Group by category','category','',[],dataGroup);
  const fusionOptions=createFusionControls(document,field,dataGroup,'result-fusion');
  const fusionViewNote=el('p');fusionViewNote.className='pp-note';fusionViewNote.hidden=true;dataGroup.append(fusionViewNote);
  const quantileValues=field('Quantiles','quantileRegressionValues','text',null,dataGroup);
  quantileValues.maxLength=300;
  const scatterStyles=createScatterStyleView(document,field,category);
  const marginals=createScatterMarginalsView(document,field,category);
  const outerMarginals=createScatterMarginalsView(document,field,category,{title:'Marginal layer 2',prefix:'outer',labelPrefix:'Layer 2 '});
  layoutGroup.append(marginals.panel);
  const equal=field('Equal X and Y scaling','equalScale','checkbox',null,axes);
  const scatterAxes=createScatterAxesView(document,field,axes,xMeasurement,yMeasurement,equal);
  axesGroup.append(scatterAxes.panel);
  const scatterPresentation=createScatterPresentationView(document,field,category);
  layoutGroup.append(scatterPresentation.panel);
  field('Horizontal axis grid lines','horizontalGrid','checkbox',null,axes);
  field('Vertical axis grid lines','verticalGrid','checkbox',null,axes);
  field('Horizontal tick labels','horizontalTickAngle','',[['','Automatic'],['0','Horizontal'],['45','45°'],['90','Vertical']],axes);
  const referenceValue=field('Reference count','referenceValue','number',null,axes);
  referenceValue.min='0';referenceValue.max=String(MAX_REFERENCE_COUNT);referenceValue.step='any';
  const referenceLabel=field('Reference line label','referenceLabel','text',null,axes);
  referenceLabel.maxLength=80;
  const referenceGuides=createScatterGuidesView(document);
  axesGroup.append(referenceGuides.panel);
  themeControls.append(scatterStyles.layers,scatterStyles.selection);
  field('Theme preset','presetId','',listThemes().map(theme=>[theme.id,theme.name]),themeControls);
  const saved=field('Saved custom theme','saved','',[['','Choose a saved theme']],themeControls);
  field('Series palette','paletteId','',[['','Use preset'],...listPalettes('categorical').map(palette=>[palette.id,palette.name])],themeControls);
  for(const [label,name,min,max] of [['Font size','fontSize',8,32],['Bar border width','lineWidth',0.5,8]]){
    const input=field(label,name,'number',null,themeControls);input.min=min;input.max=max;input.step=name==='lineWidth'?'0.5':'1';input.placeholder='Use preset';
  }
  const markerSize=field('Theme marker size','markerSize','number',null,themeControls);
  markerSize.min='2';markerSize.max='20';markerSize.placeholder='Use preset';
  const marks=el('details');marks.append(el('summary','Lines and markers'));themeControls.append(marks);
  field('Draw','mode','',[['markers','Markers'],['lines','Lines'],['lines+markers','Lines and markers']],marks);
  field('Marker shape','symbol','',SCATTER_SYMBOLS.map(value=>[value,value.replaceAll('-',' ')]),marks);
  field('Line style','dash','',GUIDE_DASHES.map(value=>[value,value]),marks);
  field('Connect across excluded rows','connectGaps','checkbox',null,marks);
  field('Fill line to zero','fillToZero','checkbox',null,marks);
  const fitPanel=el('details');
  fitPanel.append(el('summary','Trendlines'));statisticsGroup.append(fitPanel);
  const fit=field('Trendline method','fitMethod','',
    [['','None'],['linear','Linear regression'],['lowess','LOWESS'],['moving-average','Moving average']],fitPanel);
  const fitScope=field('Trendline scope','fitScope','',[['all','Across all pairs'],['category','Per category']],fitPanel);
  const fitIntervals=field('Regression intervals','fitIntervals','',SCATTER_FIT_INTERVALS,fitPanel);
  const fitLevel=field('Interval confidence level (%)','fitLevel','number',null,fitPanel);
  Object.assign(fitLevel,{min:80,max:99.9,step:'any',value:95,required:true});
  const fitEquation=field('Show regression equation','fitEquation','checkbox',null,fitPanel);
  const fitRSquared=field('Show R²','fitRSquared','checkbox',null,fitPanel);
  const fitSpan=field('LOWESS span (%)','fitSpan','number',null,fitPanel);
  Object.assign(fitSpan,{min:MIN_LOWESS_SPAN*100,max:100,step:'any',required:true});
  const fitWindow=field('Moving-average window (pairs)','fitWindow','number',null,fitPanel);
  Object.assign(fitWindow,{min:2,max:MAX_AVERAGE_WINDOW,step:1,required:true});
  function updateFit(){
    fitScope.options[1].disabled=!category.value;
    if(!category.value&&fitScope.value==='category')fitScope.value='all';
    const visible=!fitPanel.hidden;
    const regression=Boolean(documents.get(active)?.request.options?.regression);
    fit.parentElement.hidden=regression;
    fitLevel.parentElement.hidden=fitLevel.disabled=!visible||!regression;
    fitScope.parentElement.hidden=fitScope.disabled=!visible||!fit.value;
    for(const control of [fitIntervals,fitEquation,fitRSquared]){
      control.parentElement.hidden=control.disabled=!visible||fit.value!=='linear';
    }
    fitSpan.parentElement.hidden=fitSpan.disabled=!visible||fit.value!=='lowess';
    fitWindow.parentElement.hidden=fitWindow.disabled=!visible||fit.value!=='moving-average';
  }
  category.addEventListener('change',updateFit);
  fit.addEventListener('change',updateFit);
  const regressionOptions=createRegressionOptions(document,field,statisticsGroup);
  const hover=createScatterHoverView(document,field,api,xMeasurement,yMeasurement);
  dataGroup.append(hover.panel);
  const uncertainty=el('details');uncertainty.append(el('summary','Error bars'));statisticsGroup.append(uncertainty);
  const errorFields={};
  for(const axis of ['x','y']){
    const name=axis.toUpperCase();
    const plus=field(name+' positive error','error'+name+'Plus','',[],uncertainty);
    const minus=field(name+' negative error','error'+name+'Minus','',[],uncertainty);
    errorFields[axis]={plus,minus};
    plus.addEventListener('change',()=>{minus.disabled=!plus.value;});
  }
  for(const [label,name,min,max,step] of [['Marker opacity','opacity',.05,1,.05],['Line width','scatterLineWidth',.5,12,.5]]){
    const input=field(label,name,'number',null,marks);Object.assign(input,{min,max,step});
    input.placeholder=name==='opacity'?'1':'Use theme';
  }
  for(const [label,name] of [['Marker color','markerColor'],['Line color','lineColor']]){
    const input=field(label,name,'text',null,marks);input.pattern='#[a-fA-F0-9]{6}';input.maxLength=7;
    input.placeholder='Use series palette';
  }
  for(const [label,name] of [['Plot color','plotColor'],['Text color','textColor']]){
    const input=field(label,name,'text',null,themeControls);input.pattern='#[a-fA-F0-9]{6}';input.placeholder='Use preset';input.maxLength=7;
  }
  const swatches=new WeakMap();
  function syncColorPickers(container){
    for(const input of container.querySelectorAll('input[pattern]')){
      if(!input.pattern.startsWith('#')||input.hasAttribute('data-color-picker-managed')||!input.parentElement.matches('label'))continue;
      let swatch=swatches.get(input);
      if(!swatch){
        const label=input.parentElement.textContent.trim();
        swatch=el('input');swatch.type='color';
        swatch.setAttribute('aria-label','Choose '+label.toLowerCase());
        const sync=()=>{swatch.value=/^#[a-f\d]{6}$/i.test(input.value)?input.value:'#000000';};
        input.addEventListener('input',sync);
        swatch.addEventListener('input',()=>{
          input.value=swatch.value;input.dispatchEvent(new document.defaultView.Event('input',{bubbles:true}));
        });
        input.after(swatch);swatches.set(input,swatch);
      }
      swatch.value=/^#[a-f\d]{6}$/i.test(input.value)?input.value:'#000000';
      swatch.disabled=input.disabled;
    }
  }
  const apply=el('button','Apply graph options');apply.type='submit';
  const editSetup=button('Edit profile variables and settings',()=>{
    const result=documents.get(active);
    if(!result)return;
    dialog.dismiss({cancel:true,restoreFocus:false});
    if(preparePlotEdit&&hasDockedSetup(result))void openPlotEditor(result);
    else if(result.kind==='profile')void editProfile(result.request,result.id,result.kind);
  });
  const reset=button('Reset theme to preset',()=>{
    loadedGraph={...loadedGraph,overrides:{}};
    for(const key of ['paletteId','fontSize','lineWidth','plotColor','textColor','markerSize'])fields[key].value='';
    saved.value='';
  });
  const resetFormatting=button('Reset all formatting to Auto',()=>{
    const result=documents.get(active);
    if(!result||!ready||graphEdit)return;
    cancelGraphEdit();
    const {barStyle,correlation,distribution,paretoStyle,scatter3d}=result.graph.formatting??{};
    const graph=defaultGraphOptions();
    const retained={};
    if(scatter3d)retained.scatter3d={view:scatter3d.view,group:scatter3d.group,groupMode:scatter3d.groupMode,camera:scatter3d.camera};
    if(paretoStyle){
      const {view,group}=paretoStyle;
      retained.paretoStyle={view,group};
    }
    if(barStyle){
      const {layout,selected,baseline,comparison}=barStyle;
      retained.barStyle={layout,selected,orientation:'vertical',labels:'auto',shared:true,series:[],
        ...(baseline?{baseline,...(comparison?{comparison}:{})}:{})};
    }
    if(correlation){
      const filters=Object.fromEntries(['adjust','pMax','minAbsR','direction'].filter(key=>Object.hasOwn(correlation,key))
        .map(key=>[key,correlation[key]]));
      if(Object.keys(filters).length)retained.correlation=filters;
    }
    if(distribution?.view)retained.distribution={view:distribution.view};
    result.graph=Object.keys(retained).length?{...graph,formatting:{...defaultPlotFormatting(graph.grid),...retained}}:graph;
    for(const key of ['histogramView','scatterGroupView']){
      const view=result[key];
      if(view)result[key]={...view,columns:2,sharedAxis:true,
        styles:view.styles.filter(style=>style.fit).map(({key,fit})=>({key,fit,title:'',color:null,opacity:null}))};
    }
    changed();renderBody();loadForm(result,false);
    editStatus.textContent='Chart formatting is back to Auto.';
  });
  const editStatus=el('p');editStatus.setAttribute('role','status');
  const cancelEdit=button('Cancel graph edit',()=>{
    cancelGraphEdit();
    if(active)loadForm(documents.get(active),false);
    (groupControls.groupOnly()?groupControls.scope:fields.title).focus();
  });
  cancelEdit.hidden=true;
  themeControls.append(reset);
  const footer=el('div');footer.className='pp-inspector-actions';
  const allGroupActions=el('div');
  apply.setAttribute('form',form.id);
  const discard=button('Discard changes',()=>{
    if(analysisEditor){closeAnalysisEditor();return;}
    cancelGraphEdit();
    if(active&&visible){loadForm(documents.get(active),false);renderChart();}
  });
  const preview=el('input');preview.type='checkbox';
  const previewLabel=el('label','Preview formatting ');previewLabel.append(preview);
  const previewStatus=el('output');previewStatus.setAttribute('role','status');
  allGroupActions.append(apply,discard,resetFormatting);
  footer.append(allGroupActions,groupControls.actions,cancelEdit,editStatus);
  const findSetting=el('input');
  findSetting.type='search';findSetting.placeholder='Find a setting';
  findSetting.setAttribute('aria-label','Find a setting');
  const searchMessage=el('p');searchMessage.setAttribute('role','status');
  const openedForSearch=new Set();
  const sizeOptions=disclosure('Size and axis bounds');
  const exportOptions=disclosure('Export settings');
  const setupBody=el('div');setupBody.className='pp-analysis-setup';
  setupBody.hidden=true;
  const setupStatus=el('p');setupStatus.setAttribute('role','status');
  setupBody.append(setupStatus);
  let filteredRows=new Set();
  function showSearchMatches({query='',fields=[],matches=[]}={}){
    const row=control=>[...control.labels??[]].find(label=>label.contains(control))??control;
    const matchingRows=new Set(matches.map(row));
    const hiddenRows=new Set(fields.map(row).filter(item=>!matchingRows.has(item)));
    for(const item of filteredRows)if(!hiddenRows.has(item))item.classList.remove('pp-option-filtered');
    for(const item of hiddenRows)item.classList.add('pp-option-filtered');
    filteredRows=hiddenRows;
    const matchingDisclosures=new Set();
    for(const control of matches){
      for(let parent=control.parentElement;parent&&parent!==editor;parent=parent.parentElement){
        if(parent.localName==='details')matchingDisclosures.add(parent);
      }
    }
    for(const section of openedForSearch){
      if(!matchingDisclosures.has(section)){section.open=false;openedForSearch.delete(section);}
    }
    for(const section of matchingDisclosures){
      if(!section.open){section.open=true;openedForSearch.add(section);}
    }
    const message=query?(matches.length?matches.length+' matching settings':'No matching settings for this chart'):'';
    if(searchMessage.textContent!==message)searchMessage.textContent=message;
  }
  function resetSearch(){
    findSetting.value='';
    showSearchMatches();
  }
  function showInvalidSetting(event){
    resetSearch();
    for(let parent=event.target.parentElement;parent!==event.currentTarget;parent=parent.parentElement){
      if(parent.localName==='details')parent.open=true;
    }
  }
  form.addEventListener('invalid',showInvalidSetting,true);
  groupControls.form.addEventListener('invalid',showInvalidSetting,true);
  setupBody.addEventListener('invalid',showInvalidSetting,true);
  sizeOptions.open=exportOptions.open=true;
  dataGroup.append(editSetup);
  const editorBody=el('div');editorBody.className='pp-analysis-editor-body';
  const setupActions=el('div');setupActions.className='pp-analysis-setup-actions';setupActions.hidden=true;
  const discardSetup=button('Discard changes',()=>closeAnalysisEditor());
  const formatSetup=button('Open Graph Options',()=>inspect.click());
  footer.append(setupActions);
  const dataSection=dataGroup.parentElement;
  const statisticsSection=statisticsGroup.parentElement;
  const editorStage=el('div');editorStage.className='pp-settings-stage';
  const settingsNav=createSettingsNavigation({
    container:editorStage,viewport:editorBody,search:findSetting,onSearch:showSearchMatches,
    sources:()=>analysisEditor?.plotSetup?[{root:setupBody}]:[
      {label:'Data',root:dataSection},{label:'Statistics',root:statisticsSection},
      {label:'Layout',root:layoutGroup.parentElement},
      {label:'Style',root:general,subsection:'Chart titles'},
      {label:'Style',root:themeSettings,subsection:'Theme and appearance'},
      {label:'Style',root:groupControls.form,subsection:'Selected group'},
      {label:'Axes',root:axesGroup.parentElement},{label:'Axes',root:sizeOptions,subsection:'Size and axis bounds'},
      {label:'Legend',root:legendGroup.parentElement},{label:'Export',root:exportOptions},
    ],
  });
  editorStage.append(settingsNav.nav,settingsNav.divider,editorBody);
  const editorHeader=el('div');editorHeader.className='pp-analysis-editor-header';
  editorHeader.append(editorHeading,findSetting);
  editorBody.append(searchMessage,groupControls.scopeBar,form,groupControls.form,sizeOptions,exportOptions,setupBody);
  editor.append(editorHeader,editorStage,footer);inspector.append(editor);
  editor.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&analysisEditor&&!event.defaultPrevented){
      event.preventDefault();
      closeAnalysisEditor();
    }
  });

  function openAnalysisEditor(result){
    if(analysisEditor){editor.focus({preventScroll:true});return;}
    startAnalysisEditor('Edit '+scatterPlotName(result.request.options),result);
  }

  function startAnalysisEditor(title,result,plotSetup=false){
    const hadPreview=Boolean(previewGraph);
    cancelGraphEdit();
    const inspectorWasOpen=!inspector.hidden;
    const disclosures=new Map();
    if(plotSetup){
      resetSearch();
      setupStatus.textContent='Loading plot settings…';
      setupBody.hidden=setupActions.hidden=false;
      setupActions.append(discardSetup,formatSetup);
      editor.dataset.ppSetupEditor='';
    }else{
      loadForm(result);
      for(const section of editor.querySelectorAll('details'))disclosures.set(section,section.open);
      groupControls.allGroups();syncGroupScope();
      form.prepend(dataSection);
      for(const section of disclosures.keys())section.open=section===dataSection;
    }
    analysisEditor={inspectorWasOpen,disclosures,plotSetup};
    dockQuantileOptions();
    layout.classList.add('pp-analysis-editing');
    editorTitle.textContent=title;
    editor.setAttribute('aria-labelledby',editorTitle.id);
    closeAnalysis.hidden=false;
    edit.setAttribute('aria-controls',inspector.id);
    edit.setAttribute('aria-expanded','true');
    if(!plotSetup)apply.textContent='Apply changes';
    inspector.hidden=false;
    inspector.removeAttribute('aria-label');
    inspector.setAttribute('aria-labelledby',editorTitle.id);
    inspect.setAttribute('aria-expanded','false');
    dockChartSettings();
    settingsNav.reset();
    if(hadPreview)renderChart();
    editorBody.scrollTop=0;
    const resultsPane=root.closest('.pp-shell-results');
    if(resultsPane&&document.defaultView.matchMedia('(min-width: 751px)').matches){
      resultsPane.scrollTop+=layout.getBoundingClientRect().top-resultsPane.getBoundingClientRect().top;
      editor.focus({preventScroll:true});
    }else editor.focus();
    return analysisEditor;
  }

  async function openPlotEditor(result,initialField){
    if(analysisEditor){(initialField&&setupBody.querySelector(initialField)||editor).focus();return;}
    const kind=result.kind;
    const profileName={overview:'Dataset Overview',descriptive:'Descriptive Statistics'}[result.request.kind]??'Statistical Profile';
    const name=kind==='profile'?profileName:plotEditorName(kind);
    const session=startAnalysisEditor('Edit '+name,result,true);
    try{
      const setup=await preparePlotEdit(result.request,result.id,kind);
      if(analysisEditor!==session)return;
      session.stopSetup=setup.cancel;
      setup.open();
      session.restoreSetup=dockPlotSetup({document,root:setup.root,body:setupBody,actions:setupActions,action:setup.action});
      settingsNav.refresh();
      setupActions.append(discardSetup,formatSetup);
      setupStatus.textContent='';
      editorBody.scrollTop=0;
      if(initialField)setup.root.querySelector(initialField)?.focus();
    }catch(error){
      if(analysisEditor===session)setupStatus.textContent=error.message??'Plot settings are unavailable.';
    }
  }

  function exitAnalysisEditor(showInspector=analysisEditor?.inspectorWasOpen){
    if(!analysisEditor)return;
    resetSearch();
    settingsNav.reset();
    analysisEditor.stopSetup?.();
    analysisEditor.restoreSetup?.();
    delete editor.dataset.ppSetupEditor;
    setupBody.hidden=setupActions.hidden=true;
    setupStatus.textContent='';
    for(const [section,wasOpen] of analysisEditor.disclosures)section.open=wasOpen;
    statisticsSection.before(dataSection);
    analysisEditor=null;
    layout.classList.remove('pp-analysis-editing');
    editorTitle.textContent='Graph Options';
    editor.removeAttribute('aria-labelledby');
    closeAnalysis.hidden=true;
    edit.removeAttribute('aria-controls');
    edit.removeAttribute('aria-expanded');
    apply.textContent='Apply graph options';
    inspector.removeAttribute('aria-labelledby');
    inspector.setAttribute('aria-label','Graph Options');
    inspector.hidden=!showInspector;
    inspect.setAttribute('aria-expanded',String(!inspector.hidden));
    inspector.scrollTop=0;
    dockChartSettings();
    dockQuantileOptions();
    if(!inspector.hidden)settingsNav.reset();
  }

  function closeAnalysisEditor({showInspector}={}){
    cancelGraphEdit();
    exitAnalysisEditor(showInspector);
    if(active&&visible){loadForm(documents.get(active),false);renderChart();}
    queueLive();
    edit.focus();
  }
  function dockChartSettings(){
    if(inspector.hidden){
      chartTools.prepend(sizing.controls,axisEditor.panel);
      exportControls.insertBefore(imageExport.panel,exportStatus);
    }else{
      sizeOptions.lastElementChild.append(sizing.controls,axisEditor.panel);
      exportOptions.lastElementChild.append(imageExport.panel);
    }
  }
  new document.defaultView.MutationObserver(dockChartSettings).observe(inspector,{attributes:true,attributeFilter:['hidden']});
  themeControls.append(previewLabel,previewStatus);
  const previewKeys=['title','horizontalLabel','verticalLabel','presetId','paletteId','fontSize','lineWidth','plotColor','textColor','markerSize'];
  function themeOverrides(){
    return Object.fromEntries(previewKeys.slice(4).flatMap(key=>{
      const field=fields[key];
      return field.value?[[key,field.type==='number'?field.valueAsNumber:field.value]]:[];
    }));
  }
  function updatePreview(){
    const result=documents.get(active);
    if(!result||!ready||!visible||graphEdit)return;
    try{
      previewGraph=preview.checked?captureGraph(result):null;
      previewStatus.textContent=previewGraph?'Previewing visual changes. Calculations update when you apply.':'';
    }catch{
      previewGraph=null;
      previewStatus.textContent='Enter valid formatting to preview it.';
    }
    renderChart();
  }
  let previewTimer;
  function queuePreview(){
    document.defaultView.clearTimeout(previewTimer);
    if(preview.checked)previewTimer=document.defaultView.setTimeout(updatePreview,120);
  }
  preview.addEventListener('change',updatePreview);
  form.addEventListener('input',queuePreview);
  form.addEventListener('change',queuePreview);
  groupControls.visibleScope(syncGroupScope);
  layout.append(main,inspector);
  const title=el('div');title.className='pp-result-title';title.append(heading,provenance);
  panel.append(title,status,controls,groupControls.toolbar,layout);
  (tabHost??root).append(tablist);root.append(panel);
  const dialog=createApplicationDialog({document,panel:editor,labelId:editorTitle.id,onCancel:()=>{
    cancelGraphEdit();
    if(active){loadForm(documents.get(active),false);renderChart();}
  },onReturn:()=>edit.focus()});
  const themeStore=createSavedThemeStore(()=>document.defaultView.indexedDB.open('pyplot-saved-themes',1));
  const added=addedView?.({document,host:addedHost,authorize,getOwner,themeStore,changed,sync:syncAdded,
    others:()=>[...documents.values()].filter(result=>!isAdded(result)).length})??null;
  function isAdded(result){return added!==null&&result?.kind===added.kind;}
  // Takes over the list of added results after one was made, evaluated or dropped.
  function syncAdded(selected){
    const next=new Map(added.documents().map(result=>[result.id,result]));
    for(const [key,result] of documents)if(isAdded(result)&&!next.has(key)){
      documents.delete(key);open=open.filter(id=>id!==key);if(active===key)active=open.at(-1)??null;
    }
    for(const [key,result] of next)documents.set(key,result);
    render();if(selected)select(selected);
  }
  let customThemes=new Map(),loadedGraph;
  async function loadThemes(){
    const ticket=++themeTicket,owner=getOwner();
    customThemes=new Map();saved.replaceChildren(new document.defaultView.Option('Choose a saved theme',''));
    if(!owner)return;
    try{
      const listed=await themeStore.list(owner);
      if(!ready||ticket!==themeTicket||owner!==getOwner())return;
      for(const theme of listed){
        customThemes.set(theme.key,theme);
        saved.append(new document.defaultView.Option(theme.name,theme.key));
      }
    }catch{if(ready&&ticket===themeTicket)editStatus.textContent='Saved themes are unavailable in this browser.';}
  }
  function themeFields(presetId,overrides){
    fields.presetId.value=presetId;
    for(const key of ['paletteId','fontSize','lineWidth','plotColor','textColor','markerSize'])fields[key].value=overrides[key]??'';
  }
  saved.addEventListener('change',()=>{
    const theme=customThemes.get(saved.value);
    if(theme){loadedGraph={...loadedGraph,overrides:theme.overrides};themeFields(theme.presetId,theme.overrides);queuePreview();}
  });
  fields.presetId.addEventListener('change',()=>{
    loadedGraph={...loadedGraph,overrides:{}};reset.click();
  });
  function syncFusionControls(){
    const fusion=fusionOptions.view(),aggregate=fusionAggregate(fusion);
    const presentation=Boolean(fusion&&!aggregate&&
      !usesGroupPanels(groupConfiguration(documents.get(active),cached.get(active)).view?.mode)&&scatterPresentation.isPresentation());
    fusionViewNote.hidden=!fusion||!aggregate&&!presentation;
    fusionViewNote.textContent=presentation?
      'Facets and animation show observations with the chart toolbar. Turn off facets and animation for marginal layers, fits, guides, error bars, custom hover, or selection.':
      'Hexbin and 2D density summarize primary X and Y. Facets and animation are available in Scatter and Bubble.';
    if(!fusion)return;
    const points=fusionHasObservations(fusion),bubble=fusionHasBubbles(fusion);
    fusionOptions.setPresentation(presentation);
    for(const section of [uncertainty,hover.panel])section.hidden=!points||presentation;
    for(const section of [fitPanel,marginals.panel,outerMarginals.panel,referenceGuides.panel])section.hidden=presentation;
    scatterPresentation.panel.hidden=aggregate;
    marks.hidden=!points;
    scatterStyles.layers.hidden=!points;
    scatterStyles.selection.hidden=!points||presentation;
    for(const field of [markerSize,fields.pointSize])if(field)field.parentElement.hidden=!points||bubble;
    for(const field of [fields.pointOpacity,fields.density])if(field)field.parentElement.hidden=!points;
    if(fields.secondaryY)fields.secondaryY.parentElement.hidden=!points;
    groupControls.fusionObservationControls(points,bubble,points&&Boolean(fields.secondaryY?.value));
    if(fields.timeSlider)fields.timeSlider.parentElement.hidden=presentation;
    updateFit();
  }
  fusionOptions.panel.addEventListener('change',syncFusionControls);
  scatterPresentation.panel.addEventListener('change',syncFusionControls);

  function loadForm(result,readThemes=true){
    resetSearch();
    showGroupControls(result,cached.get(result.id));
    loadedGraph=result.graph;
    const scatter=result.kind===SCATTERPLOT,data=cached.get(result.id);
    const quantile=scatter?result.request.options.quantileRegression:null;
    raincloudSection.hidden=result.kind!==RAINCLOUD;
    if(!raincloudSection.hidden){
      raincloudControls.groups(data?raincloudGroups(data):[]);
      raincloudControls.load(result.request.options.raincloud);
    }
    xMeasurement.parentElement.hidden=yMeasurement.parentElement.hidden=markerSize.parentElement.hidden=
      category.parentElement.hidden=equal.parentElement.hidden=marks.hidden=uncertainty.hidden=fitPanel.hidden=!scatter;
    quantileValues.parentElement.hidden=!quantile;
    quantileValues.value=quantile?.quantiles.join(', ')??'';
    if(quantile)category.parentElement.hidden=uncertainty.hidden=fitPanel.hidden=true;
    fields.lineWidth.parentElement.hidden=scatter||[BOX_PLOT,VIOLIN_PLOT,BOX_VIOLIN,BOX_HISTOGRAM,RAINCLOUD,REFERENCE_HISTOGRAM].includes(result.kind);
    editSetup.hidden=scatter;
    const boxHistogram=result.kind===BOX_HISTOGRAM,histogram=result.kind===REFERENCE_HISTOGRAM||boxHistogram;
    const distribution=isDistributionPlot(result.kind),density=result.kind===DENSITY_PLOT||distribution;
    fields.lineWidth.parentElement.firstElementChild.textContent=result.kind===GPM?'Fit line width':density||result.kind===SCATTER_MATRIX?'Curve line width':'Bar border width';
    const correlation=isCorrelationMatrix(result.kind),scatterMatrix=result.kind===SCATTER_MATRIX,capability=result.kind===CAPABILITY,imr=isControlChart(result.kind);
    const series=resultSeries(data);
    const axesForAdaptive=adjustableAxes(series).map(([axis])=>axis);
    const timeSeries=result.kind===TIME_SERIES,gpm=result.kind===GPM;
    const bar=result.kind===BAR_CHART,tornado=result.kind===TORNADO,twoSampleT=result.kind===TWO_SAMPLE_T,pairedT=result.kind===PAIRED_T,oneSampleT=result.kind===ONE_SAMPLE_T,oneWayAnova=result.kind===ONE_WAY_ANOVA,twoWayAnova=result.kind===TWO_WAY_ANOVA,pareto=result.kind===PARETO,spatial=result.kind===SCATTER_3D;
    const horizontalValue=axesForAdaptive.includes('value')&&(tornado?true:bar?
      loadedGraph.formatting?.barStyle?.orientation==='horizontal':pareto?
      loadedGraph.formatting?.paretoStyle?.orientation==='horizontal':data?.request.options.orientation==='horizontal');
    adaptiveFormatView.load(loadedGraph,{
      x:gpm||scatterMatrix||boxHistogram||axesForAdaptive.includes('x')||horizontalValue,
      y:gpm||scatterMatrix||axesForAdaptive.some(axis=>['y','secondary','probability'].includes(axis))||axesForAdaptive.includes('value')&&!horizontalValue,
      legendOrder:!correlation&&!capability,probability:distribution,...scatterLogAxes(series[0]),
      panelLayout:timeSeries||spatial||bar||pareto||distribution||[BOX_VIOLIN,BOX_HISTOGRAM,RAINCLOUD].includes(result.kind)||Boolean(series[0]?.scatterTrio)||Boolean(groupConfiguration(result,data).view),
      sharedAxes:timeSeries||spatial||bar||pareto||result.kind===RAINCLOUD||Boolean(groupConfiguration(result,data).view),pointChart:gpm||timeSeries||spatial||scatterMatrix||result.kind===SCATTERPLOT,
    });
    fields.lineWidth.parentElement.hidden||=timeSeries||correlation||bar||tornado||twoSampleT||pairedT||oneSampleT||oneWayAnova||twoWayAnova||pareto||capability||imr;
    fields.paletteId.parentElement.hidden=correlation;
    fields.horizontalTickAngle.parentElement.hidden=correlation||scatterMatrix||distribution||capability;
    histogramAppearance.root.hidden=!histogram;
    histogramAppearance.load(result.graph.formatting?.histogramAppearance);
    const measurementReference=[BOX_PLOT,VIOLIN_PLOT,BOX_VIOLIN,RAINCLOUD].includes(result.kind);
    referenceValue.parentElement.firstElementChild.textContent=measurementReference?'Reference measurement':density?'Reference density':'Reference count';
    referenceValue.min=measurementReference?'':'0';
    referenceValue.max=measurementReference||density?'':String(MAX_REFERENCE_COUNT);
    referenceValue.disabled=referenceLabel.disabled=gpm||scatter||timeSeries||histogram||correlation||scatterMatrix||distribution||capability||imr||[BAR_CHART,TORNADO,TWO_SAMPLE_T,PAIRED_T,ONE_SAMPLE_T,ONE_WAY_ANOVA,TWO_WAY_ANOVA,RAINCLOUD,PARETO,SCATTER_3D].includes(result.kind);
    referenceValue.parentElement.hidden=referenceLabel.parentElement.hidden=referenceValue.disabled;
    if(scatter){
      const options=result.request.options;
      const Option=document.defaultView.Option;
      category.replaceChildren(new Option('None',''),...(data?.categoryColumns??[]).map(column=>new Option(column.name,column.id)));
      category.value=options.categoryColumnId??'';
      const smooth=options.smoothFit;
      fit.value=smooth?.method??(options.linearFit?'linear':'');
      fitScope.value=smooth?.scope??options.linearFit??'all';
      fitIntervals.replaceChildren(...(options.regression?REGRESSION_INTERVALS:SCATTER_FIT_INTERVALS).map(([value,label])=>new Option(label,value)));
      fitIntervals.value=options.fitIntervals??'';
      fitLevel.value=100*(options.regression?.level??.95);
      fitEquation.checked=options.fitEquation??false;
      fitRSquared.checked=options.fitRSquared??false;
      fitSpan.value=(smooth?.span??DEFAULT_LOWESS_SPAN)*100;
      fitWindow.value=smooth?.window??DEFAULT_AVERAGE_WINDOW;
      for(const [axis,{plus,minus}] of Object.entries(errorFields)){
        const columns=data?.columns??[];
        plus.replaceChildren(new Option('None',''),...columns.map(column=>new Option(column.name,column.id)));
        minus.replaceChildren(new Option('Same as positive error',''),...columns.map(column=>new Option(column.name,column.id)));
        plus.value=options.errors?.[axis]?.plus??'';
        minus.value=options.errors?.[axis]?.minus??'';
        minus.disabled=!plus.value;
      }
      fillScatterColumns(document,xMeasurement,(options.regression||quantile?data?.columns:data?.xColumns)??data?.columns??[],result.request.source.xColumnId);
      fillScatterColumns(document,yMeasurement,data?.columns??[],result.request.source.yColumnId);
    }
    fusionOptions.load(Boolean(scatter&&result.request.options.fusion),result.request.options?.fusion,data?.columns??[]);
    marginals.load(scatter&&!quantile,scatter?result.request.options:undefined);
    const layered=scatter&&hasMarginalLayers(result.request.options);
    marginals.panel.querySelector('summary').textContent=layered?'Marginal layer 1':'Marginal plots';
    if(layered){
      if(!outerMarginals.panel.isConnected)marginals.panel.after(outerMarginals.panel);
      outerMarginals.load(true,result.request.options.outerMarginals);
    }else outerMarginals.panel.remove();
    hover.load(scatter,data,scatter?result.request.options.hover:undefined);
    updateFit();
    editSetup.textContent=result.kind===BAR_CHART?'Edit Bar Chart data':result.kind===REFERENCE_HISTOGRAM?'Edit histogram settings':
      correlation?'Edit correlation variables':scatterMatrix?'Edit Scatter Matrix variables':
      worksheetPlotSetups.has(result.kind)?'Edit '+plotEditorName(result.kind)+' settings':'Edit profile variables and settings';
    for(const key of ['title','horizontalLabel','verticalLabel'])fields[key].value=loadedGraph[key];
    const formatting=loadedGraph.formatting??defaultPlotFormatting(loadedGraph.grid);
    const residual360=result.request.options?.regression?.dashboard==='residual360';
    for(const key of ['horizontalLabel','verticalLabel'])fields[key].parentElement.hidden=residual360;
    regressionOptions.load(Boolean(scatter&&result.request.options.regression),formatting.regressionStyle,residual360);
    const fullScatter=scatter&&!result.request.options.regression&&!quantile;
    scatterAxes.load(fullScatter,scatter?data:null,scatter?result.request.options:null,formatting.timeAxis);
    scatterPresentation.load(fullScatter,scatter?data:null,scatter?result.request.options:null,formatting.presentation);
    const style=formatting.scatterStyle??defaultScatterStyle();
    scatterStyles.load(scatter,style,scatter?mergeScatterCategories(data?.result?.categories,data?.result?.secondary?.categories):null,
      scatter?result.request.options.categoryColumnId:undefined);
    for(const key of ['mode','symbol','dash','opacity','markerColor','lineColor'])fields[key].value=style[key]??'';
    for(const key of ['connectGaps','fillToZero','equalScale'])fields[key].checked=style[key];
    fields.scatterLineWidth.value=style.lineWidth??'';
    fields.horizontalGrid.checked=formatting.horizontalGrid;
    fields.verticalGrid.checked=formatting.verticalGrid;
    fields.verticalGrid.parentElement.hidden=tornado||twoSampleT||pairedT||oneSampleT||oneWayAnova||twoWayAnova;
    fields.horizontalTickAngle.value=formatting.horizontalTickAngle??'';
    referenceValue.value=scatter||histogram?'':formatting.referenceLine?.value??'';
    referenceLabel.value=scatter||histogram?'':formatting.referenceLine?.label??'';
    referenceGuides.load(scatter||timeSeries,formatting,histogram?histogramScaleLabel((boxHistogram?result.request.options.histogram:result.request.options).scale??'count'):undefined,
      bar||tornado||twoSampleT||oneSampleT||oneWayAnova&&result.request.options.graphs.some(graph=>['points','box','interval'].includes(graph))||twoWayAnova&&result.request.options.graphs.some(graph=>['interaction','effects','points','box'].includes(graph))||pairedT&&Boolean(data?.result.cloud),result.kind===RAINCLOUD,pareto,boxHistogram,timeSeries&&data?.result.timeType==='date');
    const combined=result.kind===BOX_VIOLIN||boxHistogram;
    correlationOptions.load(correlation,formatting.correlation,result.kind===CORRELATION_BUBBLE_MATRIX);
    matrixOptions.load(scatterMatrix,formatting.scatterMatrix,data);
    capabilityOptions.load(capability,formatting.capability);
    imrOptions.load(result.kind===IMR,formatting.imr,data?.result?.panels);
    xbarOptions.load(result.kind===XBAR_R,formatting.imr,data?.result?.panels);
    runChartOptions.load(result.kind===RUN_CHART,formatting.imr,data?.result?.panels);
    medianROptions.load(result.kind===MEDIAN_R,formatting.imr,data?.result?.panels);
    xbarSOptions.load(result.kind===XBAR_S,formatting.imr,data?.result?.panels);
    cChartOptions.load(result.kind===C_CHART,formatting.imr,data?.result?.panels);
    uChartOptions.load(result.kind===U_CHART,formatting.imr,data?.result?.panels);
    pChartOptions.load(result.kind===P_CHART,formatting.imr,data?.result?.panels);
    npChartOptions.load(result.kind===NP_CHART,formatting.imr,data?.result?.panels);
    densityOptions.load(density,formatting.density,density?data?.result.groups:undefined,distribution);
    distributionOptions.load(distribution?result.kind:null,formatting.distribution);
    barOptions.load(result.kind===BAR_CHART,formatting.barStyle,result.kind===BAR_CHART?data:null);
    tornadoOptions.load(tornado,formatting.tornadoStyle,tornado?data:null);
    twoSampleTOptions.load(twoSampleT,formatting.twoSampleTStyle,twoSampleT?data:null);
    pairedTOptions.load(pairedT,formatting.pairedTStyle,pairedT?data:null);
    oneSampleTOptions.load(oneSampleT,formatting.oneSampleTStyle,oneSampleT?data:null);
    oneWayAnovaOptions.load(oneWayAnova,formatting.oneWayAnovaStyle,oneWayAnova?data:null);
    twoWayAnovaOptions.load(twoWayAnova,formatting.twoWayAnovaStyle,twoWayAnova?data:null);
    const paretoData=pareto?data?.result:null;
    paretoOptions.load(pareto,formatting.paretoStyle,paretoData?.panels,Boolean(paretoData?.comparison));
    spatialOptions.load(spatial?data:null,formatting.scatter3d);
    comparisonRange.hidden=result.kind!==BOX_VIOLIN;
    groupColors.hidden=!combined;
    rangeMin.value=formatting.boxViolin?.range?.[0]??'';
    rangeMax.value=formatting.boxViolin?.range?.[1]??'';
    const previousColors=new Map(formatting.boxViolin?.colors?.map(({key,color})=>[key,color]));
    colorFields=new Map();
    groupColorRows.replaceChildren();
    if(combined)for(const {key,label} of boxViolinGroups(data)){
      const input=el('input'),wrap=el('label');
      Object.assign(input,{type:'text',maxLength:7,pattern:'#[a-fA-F0-9]{6}',placeholder:'Use palette',value:previousColors.get(key)??''});
      wrap.append(el('span',label+' color'),input);groupColorRows.append(wrap);colorFields.set(key,input);
    }
    const panels=[];
    if(result.kind===BOX_PLOT||combined){
      boxAppearance.load(formatting.boxStyle,combined);panels.push(boxAppearance.panel);
    }
    if(result.kind===VIOLIN_PLOT||result.kind===BOX_VIOLIN){
      violinAppearance.load(formatting.violinStyle,combined);panels.push(violinAppearance.panel);
    }
    const mounted=distributionAppearance.children;
    if(mounted.length!==panels.length||panels.some((panel,index)=>panel!==mounted[index]))
      distributionAppearance.replaceChildren(...panels);
    themeFields(loadedGraph.presetId,loadedGraph.overrides);editStatus.textContent='';
    syncColorPickers(editor);
    syncFusionControls();
    for(const section of form.querySelectorAll('.pp-graph-option-group')){
      section.hidden=[...section.lastElementChild.children].every(child=>child.hidden);
    }
    if(readThemes){void loadThemes();void adaptiveFormatView.refresh();}
  }
  function cancelGraphEdit(){
    graphEdit?.abort();graphEdit=null;form.inert=false;cancelEdit.hidden=true;
    document.defaultView.clearTimeout(previewTimer);
    previewGraph=null;preview.checked=false;
    previewStatus.textContent='';
  }
  function captureGraph(result){
    const scatter=result.kind===SCATTERPLOT;
    const overrides=themeOverrides();
    const grid=fields.horizontalGrid.checked;
    const boxHistogram=result.kind===BOX_HISTOGRAM,histogram=result.kind===REFERENCE_HISTOGRAM||boxHistogram;
    const combined=result.kind===BOX_VIOLIN||boxHistogram;
    const correlation=isCorrelationMatrix(result.kind),correlationStyle=correlation?correlationOptions.capture():null;
    const scatterMatrix=result.kind===SCATTER_MATRIX,matrixStyle=scatterMatrix?matrixOptions.capture():null;
    const capability=result.kind===CAPABILITY,capabilityStyle=capability?capabilityOptions.capture():null;
    const imr=isControlChart(result.kind),imrStyle=imr?(result.kind===NP_CHART?npChartOptions:result.kind===P_CHART?pChartOptions:result.kind===U_CHART?uChartOptions:result.kind===C_CHART?cChartOptions:
      result.kind===RUN_CHART?runChartOptions:result.kind===MEDIAN_R?medianROptions:result.kind===XBAR_S?xbarSOptions:result.kind===XBAR_R?xbarOptions:imrOptions).capture(result.graph.formatting?.imr):null;
    if(isPagedControlChart(result.kind)){
      const saved=result.graph.formatting?.imr;
      if(saved?.zoom)imrStyle.zoom=saved.zoom;
      if(imrStyle.stream===(saved?.stream??0)&&imrStyle.split===(saved?.split??'off')&&
        (imrStyle.split!=='count'||imrStyle.splitCount===(saved?.splitCount??25))&&saved?.splitPage!==undefined)
        imrStyle.splitPage=saved.splitPage;
    }
    const distribution=isDistributionPlot(result.kind),density=result.kind===DENSITY_PLOT||distribution;
    const densityStyle=density?densityOptions.capture():null;
    const distributionStyle=distribution?distributionOptions.capture(result.graph.formatting?.distribution?.view):null;
    const bar=result.kind===BAR_CHART,barStyle=bar?barOptions.capture(referenceGuides.capture()):null;
    const tornadoStyle=result.kind===TORNADO?tornadoOptions.capture(referenceGuides.capture()):null;
    const twoSampleTStyle=result.kind===TWO_SAMPLE_T?twoSampleTOptions.capture(referenceGuides.capture()):null;
    const pairedTStyle=result.kind===PAIRED_T?pairedTOptions.capture(referenceGuides.capture()):null;
    const oneSampleTStyle=result.kind===ONE_SAMPLE_T?oneSampleTOptions.capture(referenceGuides.capture()):null;
    const oneWayAnovaStyle=result.kind===ONE_WAY_ANOVA?oneWayAnovaOptions.capture(referenceGuides.capture()):null;
    const twoWayAnovaStyle=result.kind===TWO_WAY_ANOVA?twoWayAnovaOptions.capture(referenceGuides.capture()):null;
    const pareto=result.kind===PARETO,paretoStyle=pareto?paretoOptions.capture(referenceGuides.capture()):null;
    const spatial=result.kind===SCATTER_3D,scatter3d=spatial?spatialOptions.capture():null;
    const box=result.kind===BOX_PLOT||combined,violin=result.kind===VIOLIN_PLOT||result.kind===BOX_VIOLIN;
    const appearance=histogram?histogramAppearance.capture():null;
    const boxStyle=box?boxAppearance.capture():null;
    const violinStyle=violin?violinAppearance.capture():null;
    let comparison;
    if(combined){
      const colors=new Map(result.graph.formatting?.boxViolin?.colors?.map(({key,color})=>[key,color]));
      for(const [key,input] of colorFields){
        if(input.value)colors.set(key,input.value);
        else colors.delete(key);
      }
      const comparisonLimits=boxHistogram?result.graph.formatting?.boxViolin?.range:
        rangeMin.value||rangeMax.value||rangeMin.validity.badInput||rangeMax.validity.badInput?
          [rangeMin.valueAsNumber,rangeMax.valueAsNumber]:undefined;
      comparison=normalizeBoxViolinFormat({
        ...(comparisonLimits?{range:comparisonLimits}:{}),
        colors:[...colors].map(([key,color])=>({key,color})),
      });
    }
    const regressionStyle=regressionOptions.capture();
    const {chartSize,axisBounds}=result.graph.formatting??{};
    if(regressionStyle?.dashboard){
      const {view,panelSizes}=result.graph.formatting?.regressionStyle?.dashboard??{};
      Object.assign(regressionStyle.dashboard,view?{view}:{},panelSizes?{panelSizes}:{});
    }
    const adaptive={...Object.fromEntries(Object.entries(adaptiveFormat(result.graph)).filter(([key])=>key.startsWith('export'))),
      ...adaptiveFormatView.capture()};
    const formatting={...defaultPlotFormatting(grid),...(comparison?{boxViolin:comparison}:{}),...(densityStyle?{density:densityStyle}:{}),
      ...(chartSize?{chartSize}:{}),...(axisBounds?{axisBounds}:{}),
      ...(Object.keys(adaptive).length?{adaptive}:{}),
      ...(barStyle?{barStyle}:{}),...(tornadoStyle?{tornadoStyle}:{}),...(twoSampleTStyle?{twoSampleTStyle}:{}),...(pairedTStyle?{pairedTStyle}:{}),...(oneSampleTStyle?{oneSampleTStyle}:{}),...(oneWayAnovaStyle?{oneWayAnovaStyle}:{}),...(twoWayAnovaStyle?{twoWayAnovaStyle}:{}),...(paretoStyle?{paretoStyle}:{}),...(scatter3d?{scatter3d}:{}),
      ...(regressionStyle?{regressionStyle}:{}),
      ...(distributionStyle?{distribution:distributionStyle}:{}),
      ...(correlationStyle?{correlation:correlationStyle}:{}),...(matrixStyle?{scatterMatrix:matrixStyle}:{}),
      ...(capabilityStyle?{capability:capabilityStyle}:{}),...(imrStyle?{imr:imrStyle}:{}),
      ...(scatter||histogram||[RAINCLOUD,TIME_SERIES].includes(result.kind)?{guides:referenceGuides.capture()}:{}),
      ...(appearance?{histogramAppearance:appearance}:{}),...(boxStyle?{boxStyle}:{}),...(violinStyle?{violinStyle}:{}),
      verticalGrid:fields.verticalGrid.checked,
      horizontalTickAngle:fields.horizontalTickAngle.value===''?null:Number(fields.horizontalTickAngle.value),
      referenceLine:[RAINCLOUD,TIME_SERIES].includes(result.kind)||pareto||spatial||referenceValue.value===''?null:{value:referenceValue.valueAsNumber,label:referenceLabel.value},
      ...(scatter?{...scatterAxes.formatting(),...scatterPresentation.formatting(),scatterStyle:{mode:fields.mode.value,symbol:fields.symbol.value,
        dash:fields.dash.value,opacity:fields.opacity.value===''?1:fields.opacity.valueAsNumber,
        markerColor:fields.markerColor.value||null,lineColor:fields.lineColor.value||null,
        connectGaps:fields.connectGaps.checked,fillToZero:fields.fillToZero.checked,equalScale:equal.checked,
        ...scatterStyles.capture(),
        lineWidth:fields.scatterLineWidth.value===''?null:fields.scatterLineWidth.valueAsNumber}}:{})};
    if(!referenceValue.disabled&&(referenceValue.validity.badInput||(!formatting.referenceLine&&referenceLabel.value.trim()))){
      throw Error('Enter a reference value for the line label.');
    }
    return normalizeGraphOptions({title:fields.title.value,horizontalLabel:fields.horizontalLabel.value,
      verticalLabel:fields.verticalLabel.value,grid,legend:adaptive.legend==='show',
      presetId:fields.presetId.value,overrides,formatting},{countAxis:!scatter&&result.kind!==RAINCLOUD&&!boxHistogram&&result.kind!==TIME_SERIES,histogram,measurementZones:boxHistogram,box,violin,combined,density,
      correlation:result.kind===CORRELATION_BUBBLE_MATRIX?'bubble':correlation,scatterMatrix,capability,imr,distribution,bar,tornado:result.kind===TORNADO,twoSampleT:result.kind===TWO_SAMPLE_T,pairedT:result.kind===PAIRED_T,oneSampleT:result.kind===ONE_SAMPLE_T,oneWayAnova:result.kind===ONE_WAY_ANOVA,twoWayAnova:result.kind===TWO_WAY_ANOVA,pareto,spatial,regression:Boolean(scatter&&result.request.options.regression)});
  }
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    const result=documents.get(active);
    if(!ready||!result||!loadedGraph||graphEdit)return;
    const scatter=result.kind===SCATTERPLOT;
    try{
      const graph=captureGraph(result);
      if(scatter&&(!result.request.options.quantileRegression||analysisEditor)){
        const regression=result.request.options.regression;
        const quantile=result.request.options.quantileRegression;
        if(!xMeasurement.value||!yMeasurement.value||xMeasurement.value===yMeasurement.value){
          editStatus.textContent='Choose different X and Y measurements.';return;
        }
        const errors={};
        for(const [axis,{plus,minus}] of Object.entries(errorFields))if(plus.value)errors[axis]={plus:plus.value,minus:minus.value||null};
        const trendline=fit.value==='linear'?{linearFit:fitScope.value,...(fitIntervals.value?{fitIntervals:fitIntervals.value}:{}),
          ...(fitEquation.checked?{fitEquation:true}:{}),...(fitRSquared.checked?{fitRSquared:true}:{})}:fit.value?{smoothFit:{
          method:fit.value,scope:fitScope.value,...(fit.value==='lowess'?{span:fitSpan.valueAsNumber/100}:{window:fitWindow.valueAsNumber}),
        }}:{};
        const request=normalizeScatterRequest({...result.request,options:quantile?{
          quantileRegression:parseRegressionQuantiles(quantileValues.value),...hover.capture(),
        }:{...marginals.capture(),...scatterAxes.requestOptions(),
          ...(hasMarginalLayers(result.request.options)?{
            ...(result.request.options.fusion?{fusion:fusionOptions.capture()}:{[result.request.options.scatterTrio?'scatterTrio':'marginalPlot']:true}),
            outerMarginals:outerMarginals.capture(),
          }:{}),
          ...scatterPresentation.requestOptions(),errors,...(category.value?{categoryColumnId:category.value}:{}),
          ...hover.capture(),
          ...trendline,...(regression?{regression:{...regression,level:fitLevel.valueAsNumber/100}}:{})},source:{...result.request.source,
          xColumnId:xMeasurement.value,yColumnId:yMeasurement.value}});
        if(JSON.stringify(request)!==JSON.stringify(result.request)){
          const controller=new AbortController(),original=result.request;
          cancel(result.id);graphEdit=controller;form.inert=true;cancelEdit.hidden=false;
          cancelEdit.focus();
          editStatus.textContent='Aligning paired observations…';
          try{
            const data=await computeScatter(api,request,{signal:controller.signal,...scatterGroupComputation(result)});
            if(graphEdit!==controller||!ready||active!==result.id||result.request!==original)return;
            const previous=cached.get(result.id);
            if(previous&&result.title===scatterTitle(previous,original))result.title=scatterTitle(data,request);
            result.request=request;cached.set(result.id,data);
            if(result.scatterGroupView){
              if(request.options.categoryColumnId){
                const view=currentHistogramView(result.scatterGroupView,scatterGroups(data),'overlay');
                result.scatterGroupView={...view,styles:view.styles.map(style=>{
                  if(!style.ranges)return style;
                  const ranges={...style.ranges};
                  for(const [axis,column] of [['x','xColumnId'],['y','yColumnId']])
                    if(original.source[column]!==request.source[column])delete ranges[axis];
                  if(original.options.secondaryYColumnId!==request.options.secondaryYColumnId)delete ranges.secondary;
                  return {...style,ranges};
                })};
              }
              else delete result.scatterGroupView;
            }
          }catch(error){if(graphEdit===controller)editStatus.textContent=error.message;return;}
          finally{if(graphEdit===controller)cancelGraphEdit();}
        }
      }
      if(result.kind===RAINCLOUD){
        if(raincloudControls.update()){
          editStatus.textContent='Choose a Subject ID column in Edit Raincloud Plot settings before applying.';
          return;
        }
        const previous=result.request;
        const request=normalizeStatisticalRequest({...previous,options:{...previous.options,raincloud:raincloudControls.capture()}});
        if(JSON.stringify(request)!==JSON.stringify(previous)){
          const controller=new AbortController();
          cancel(result.id);graphEdit=controller;form.inert=true;cancelEdit.hidden=false;cancelEdit.focus();
          editStatus.textContent='Updating raincloud layers…';
          try{
            const data=await api.statisticalComputation(request,{signal:controller.signal});
            if(graphEdit!==controller||!ready||active!==result.id||result.request!==previous)return;
            if(!data.result.boxes.length){editStatus.textContent='No usable measurements match these raincloud settings.';return;}
            result.request=data.request;cached.set(result.id,data);
          }finally{if(graphEdit===controller)cancelGraphEdit();}
        }
      }
      previewGraph=null;preview.checked=false;
      result.graph=graph;
      const modal=dialog.isOpen(),docked=Boolean(analysisEditor);
      exitAnalysisEditor();
      changed();dialog.dismiss();render();
      loadForm(result,false);
      if(docked){status.textContent='Analysis changes applied.';edit.focus();}
      else if(!modal)apply.focus();
      editStatus.textContent='Graph options applied.';
    }catch(error){editStatus.textContent=error.message||'Enter plain labels and valid chart settings.';}
  });

  function cancel(key){pending.get(key)?.abort();pending.delete(key);}
  const scatterTitle=(data,request)=>(scatterPlotName(request.options)+' · '+data.yColumn.name+' vs '+data.xColumn.name).slice(0,120);
  function updateExports(){
    const result=documents.get(active),kind=result?.kind;
    const exportable=kind===SCATTERPLOT||kind===REFERENCE_HISTOGRAM||worksheetPlotSetups.has(kind);
    const modelOnly=kind===QUANTILE_MODEL;
    for(const value of ['png','svg','jpeg'])exportFormat.querySelector('[value="'+value+'"]').disabled=modelOnly;
    if(modelOnly&&['png','svg','jpeg'].includes(exportFormat.value))exportFormat.value='csv';
    const isDistribution=isDistributionPlot(kind),timeSeries=kind===TIME_SERIES;
    let displayedCsv=exportFormat.querySelector('[value="displayed-csv"]');
    const raincloud=kind===RAINCLOUD;
    const fullCsv=exportFormat.querySelector('[value="raincloud-full-csv"]');
    if(raincloud&&!fullCsv)exportFormat.add(new document.defaultView.Option('Full data CSV','raincloud-full-csv'));
    else if(!raincloud&&fullCsv){
      if(exportFormat.value===fullCsv.value)exportFormat.value='csv';
      fullCsv.remove();
    }
    if((isDistribution||raincloud||timeSeries)&&!displayedCsv){
      displayedCsv=new document.defaultView.Option('Displayed points CSV','displayed-csv');
      exportFormat.querySelector('[value="csv"]').after(displayedCsv);
    }else if(!isDistribution&&!raincloud&&!timeSeries&&displayedCsv){
      if(exportFormat.value==='displayed-csv')exportFormat.value='csv';
      displayedCsv.remove();
    }
    const pareto=kind===PARETO,spatial=kind===SCATTER_3D;
    const signalsCsv=exportFormat.querySelector('[value="imr-signals-csv"]');
    if(isControlChart(kind)&&!signalsCsv)exportFormat.add(new document.defaultView.Option('Signals CSV','imr-signals-csv'));
    const controlReport=exportFormat.querySelector('[value="imr-signals-csv"]');
    if(controlReport)controlReport.textContent=kind===RUN_CHART?'Randomness summary CSV':'Signals CSV';
    if(!isControlChart(kind)&&signalsCsv){if(exportFormat.value===signalsCsv.value)exportFormat.value='csv';signalsCsv.remove();}
    const selectedPairs=exportFormat.querySelector('[value="selected-pairs-csv"]');
    if(kind===CORRELATION_BUBBLE_MATRIX&&!selectedPairs)
      exportFormat.add(new document.defaultView.Option('Selected pairs CSV','selected-pairs-csv'));
    else if(kind!==CORRELATION_BUBBLE_MATRIX&&selectedPairs){
      if(exportFormat.value===selectedPairs.value)exportFormat.value='csv';
      selectedPairs.remove();
    }
    for(const [value,label] of [['spatial-visible-csv','Displayed points CSV'],['spatial-selected-csv','Selected points CSV']]){
      const option=exportFormat.querySelector('[value="'+value+'"]');
      if(spatial&&!option)exportFormat.add(new document.defaultView.Option(label,value));
      if(!spatial&&option){if(exportFormat.value===value)exportFormat.value='csv';option.remove();}
    }
    for(const [value,label] of [['pareto-displayed-csv','Displayed bars CSV'],['pareto-rows-csv','Contributing worksheet rows CSV']]){
      const option=exportFormat.querySelector('[value="'+value+'"]');
      if(pareto&&!option)exportFormat.add(new document.defaultView.Option(label,value));
      if(!pareto&&option){
        if(exportFormat.value===value)exportFormat.value='csv';
        option.remove();
      }
    }
    const regression=Boolean(result?.request.options?.regression),residual360=result?.request.options?.regression?.dashboard==='residual360';
    const quantile=Boolean(result?.request.options?.quantileRegression);
    const quantileCsv=exportFormat.querySelector('[value="quantile-regression-csv"]');
    if(quantile&&!quantileCsv)exportFormat.add(new document.defaultView.Option('Quantile model CSV','quantile-regression-csv'));
    if(!quantile&&quantileCsv){
      if(exportFormat.value===quantileCsv.value)exportFormat.value='csv';
      quantileCsv.remove();
    }
    const comboCsv=exportFormat.querySelector('[value="box-histogram-bins"]');
    if(kind===BOX_HISTOGRAM&&!comboCsv)exportFormat.add(new document.defaultView.Option('Histogram bins CSV','box-histogram-bins'));
    if(kind!==BOX_HISTOGRAM&&comboCsv){
      if(exportFormat.value==='box-histogram-bins')exportFormat.value='csv';
      comboCsv.remove();
    }
    for(const [value,label] of [['regression-report-png','Regression summary PNG'],['regression-report','Regression summary (text)'],
      ['regression-residuals','Residual data CSV'],['regression-diagnostics','Residual diagnostics SVG']]){
      const option=exportFormat.querySelector('[value="'+value+'"]');
      const show=regression&&(!residual360||!['regression-residuals','regression-diagnostics'].includes(value));
      if(show&&!option)exportFormat.add(new document.defaultView.Option(label,value));
      if(!show&&option){
        if(exportFormat.value===value)exportFormat.value='csv';
        option.remove();
      }
    }
    exportFormat.querySelector('[value="csv"]').textContent=(isCorrelationMatrix(kind)||kind===SCATTER_MATRIX)?'Correlation pairs CSV':(isDistribution||timeSeries)?'Full data CSV':kind===DENSITY_PLOT?'Curve data CSV':pareto?'Full category ranking CSV':spatial?'Full usable rows CSV':isControlChart(kind)?'Full point statistics CSV':
      worksheetPlotSetups.has(kind)||kind===REFERENCE_HISTOGRAM?'Summary CSV':residual360?'Residual data CSV':'Paired data CSV';
    const data=cached.get(active),fusion=result?.request.options?.fusion;
    const hasPoints=fusion&&(!fusionAggregate(fusion)||fusion.overlay!=='none');
    for(const [value,label,show] of [['fusion-hex-csv','Hexbin summary CSV',fusion?.mode==='hexbin'],
      ['fusion-displayed-csv','Displayed points CSV',hasPoints],['fusion-selected-csv','Selected points CSV',hasPoints]]){
      const option=exportFormat.querySelector('[value="'+value+'"]');
      if(show&&!option)exportFormat.add(new document.defaultView.Option(label,value));
      if(!show&&option){if(exportFormat.value===value)exportFormat.value='csv';option.remove();}
    }
    if(fusion)exportFormat.querySelector('[value="csv"]').textContent='Full usable pairs CSV';
    for(const [value,label] of [['quantile-dashboard-audit-csv','Quantile360 data audit CSV'],
      ['quantile-dashboard-model-csv','Quantile360 model summary CSV'],
      ['quantile-fitted-model-json','Fitted model JSON (without training rows)'],
      ['quantile-scoring-python','Reproducible Python scoring script'],
      ['quantile-dashboard-observations-csv','Quantile360 observation predictions CSV']]){
      const option=exportFormat.querySelector('[value="'+value+'"]');
      if(modelOnly&&data?.result?.diagnostics&&!option)exportFormat.add(new document.defaultView.Option(label,value));
      if((!modelOnly||!data?.result?.diagnostics)&&option){
        if(exportFormat.value===value)exportFormat.value='csv';
        option.remove();
      }
    }
    const reportHtml=exportFormat.querySelector('[value="optimizer-report-html"]');
    if(kind===OPTIMIZER&&!reportHtml)exportFormat.add(new document.defaultView.Option('Full report HTML','optimizer-report-html'));
    if(kind!==OPTIMIZER&&reportHtml){
      if(exportFormat.value===reportHtml.value)exportFormat.value='csv';
      reportHtml.remove();
    }
    const scenariosCsv=exportFormat.querySelector('[value="quantile-scenarios-csv"]');
    if(modelOnly&&data?.result?.scenarios&&!scenariosCsv)
      exportFormat.add(new document.defaultView.Option('Scenario predictions CSV','quantile-scenarios-csv'));
    if((!modelOnly||!data?.result?.scenarios)&&scenariosCsv){
      if(exportFormat.value===scenariosCsv.value)exportFormat.value='csv';
      scenariosCsv.remove();
    }
    exportMenu.hidden=!exportable||!authorize;
    copyResults.hidden=!authorize||!cached.get(active);
    imageExport.load(result?.id,result?adaptiveFormat(result.graph):{});
    imageExport.panel.hidden=!['png','svg','jpeg'].includes(exportFormat.value);
    exportButton.disabled=Boolean(exportTask||previewGraph)||(!imageReady&&['png','svg','jpeg','pareto-displayed-csv','spatial-visible-csv','spatial-selected-csv'].includes(exportFormat.value))||
      ((['csv','optimizer-report-html','imr-signals-csv','displayed-csv','raincloud-full-csv','pareto-rows-csv','box-histogram-bins','quantile-regression-csv'].includes(exportFormat.value)||exportFormat.value.startsWith('regression-'))&&!data)
      ||raincloud&&exportFormat.value==='displayed-csv'&&!imageReady
      ||exportFormat.value==='selected-pairs-csv'&&!(data&&bubbleSelection?.data===data&&bubbleSelection.keys.length)
      ||exportFormat.value==='fusion-hex-csv'&&!data?.result.fusion?.aggregate
      ||['fusion-displayed-csv','fusion-selected-csv'].includes(exportFormat.value)&&
        (!imageReady||!(groupPanels.active?groupPanels:chart).fusionRows(exportFormat.value==='fusion-selected-csv').length);
    copyButton.hidden=!(document.defaultView.ClipboardItem&&document.defaultView.navigator.clipboard?.write);
    copyButton.disabled=printButton.disabled=Boolean(exportTask||previewGraph)||!imageReady;
  }
  // The report beside the chart, then the data summary, which is built here when it is not on screen.
  async function copyReport(){
    const result=documents.get(active),data=cached.get(active);
    if(!ready||!result||!data||!authorize)return;
    const browser=document.defaultView,summary=el('div');
    showCopied();
    const same=()=>ready&&visible&&active===result.id&&documents.get(active)===result;
    try{
      const authorization=authorize();
      populateSummary(result,data,summary);
      const copy=resultClipboard(result.title,copySource(result),[...reportBlocks(chartHost),...reportBlocks(summary)]);
      const allowed=(async()=>{if(!(await authorization)()||!same())throw new Error('The workspace changed before copying.');})();
      void allowed.catch(()=>{});
      await copyToClipboard(browser,copy,allowed);
      if(same())showCopied('Results copied. Paste them into Excel, Word or an email.');
    }catch(error){
      if(same())showCopied(error.message==='The workspace changed before copying.'?error.message:'The browser did not allow copying. Click the page and try again.',false);
    }
  }
  function copySource(result){
    const {datasetId,version}=resultSource(result),rows=filters.get(datasetId)?.[version];
    return 'Source: '+(datasetNames.get(datasetId)??'worksheet')+(version>1?', version '+version:'')+(rows===undefined?'':' · Filter on: '+rows.toLocaleString('en')+(rows===1?' row':' rows')+' used');
  }
  async function exportScatter(format){
    const result=documents.get(active),data=cached.get(active);
    if(!ready||result?.kind!==SCATTERPLOT&&result?.kind!==REFERENCE_HISTOGRAM&&!worksheetPlotSetups.has(result?.kind)||!authorize||exportTask)return;
    const ticket={},request=result.request,graph=result.graph,groupView=result.scatterGroupView??result.histogramView;
    const fileName=request.options?.fusion?FUSION_TYPE:result.kind===QUANTILE_MODEL?'quantile-regression':isDefectChart(result.kind)?result.kind:result.kind===IMR?'i-mr-chart':result.kind===RUN_CHART?RUN_CHART:isSubgroupChart(result.kind)?result.kind+'-chart':result.kind===CAPABILITY?'capability-analysis':result.kind===SCATTER_3D?(request.options.mode==='bubble'?'bubble-plot':'scatter-3d'):result.kind===GPM?GPM:result.kind===TIME_SERIES?TIME_SERIES:result.kind===PARETO?'pareto-chart':result.kind===TORNADO?'tornado-chart':result.kind===TWO_SAMPLE_T?'two-sample-t':result.kind===PAIRED_T?'paired-t':result.kind===ONE_SAMPLE_T?'one-sample-t':result.kind===ONE_WAY_ANOVA?'one-way-anova':result.kind===TWO_WAY_ANOVA?'two-way-anova':result.kind===FACTORIAL?FACTORIAL:result.kind===MIXTURE?MIXTURE:result.kind===TAGUCHI?TAGUCHI:result.kind===OPTIMAL?OPTIMAL:result.kind===OPTIMIZER?OPTIMIZER:result.kind===RAINCLOUD?'raincloud-plot':request.options?.regression?.dashboard==='residual360'?'residual360':request.options?.regression?'simple-linear-regression':result.kind===BAR_CHART||result.kind===REFERENCE_HISTOGRAM||result.kind===BOX_HISTOGRAM||isDistributionPlot(result.kind)?result.kind:result.kind===SCATTER_MATRIX?'scatter-matrix':result.kind===DENSITY_PLOT?'density-plot':isCorrelationMatrix(result.kind)?result.kind:result.kind===BOX_VIOLIN?'boxviolin':result.kind===VIOLIN_PLOT?'violin-plot':result.kind===BOX_PLOT?'box-plot':request.options.scatterTrio?'scatterplot-trio':request.options.marginalPlot?'marginal-plot':'scatterplot';
    const selectedKeys=bubbleSelection?.data===data?bubbleSelection?.keys:undefined;
    exportTask=ticket;updateExports();
    const sameResult=()=>ready&&visible&&exportTask===ticket&&active===result.id&&documents.get(active)===result&&
      request===result.request&&graph===result.graph&&groupView===(result.scatterGroupView??result.histogramView);
    exportStatus.textContent='Preparing chart export…';
    const browser=document.defaultView;
    try{
      const authorization=authorize();
      const permission=async()=>{
        const token=await authorization;
        const current=()=>sameResult()&&token();
        if(!current())throw new Error('The workspace changed before export.');
        return current;
      };
      if(format==='clipboard'){
        const png=(async()=>{
          const current=await permission();
          const blob=await browser.fetch(await resultImage(result,'png')).then(response=>response.blob());
          if(!current())throw new Error('The workspace changed before copying.');
          return blob;
        })();
        // ClipboardItem must be constructed within the click gesture on WebKit.
        void png.catch(()=>{});
        await browser.navigator.clipboard.write([new browser.ClipboardItem({'image/png':png})]);
      }else{
        const current=await permission();
        if(format==='json'){
          const content=JSON.stringify({schemaVersion:1,kind:result.kind,request,graph},null,2);
          downloadScatterFile(document,fileName+'.json',new browser.Blob([content],{type:'application/json'}));
        }else if(format==='quantile-fitted-model-json'&&result.kind===QUANTILE_MODEL&&data?.result.fit){
          const content=quantileFittedModelJson(data,graph,result.quantileDashboard);
          if(!current())throw new Error('The workspace changed before download.');
          downloadScatterFile(document,'quantile360-fitted-model.json',new browser.Blob([content],{type:'application/json'}));
        }else if(format==='quantile-scoring-python'&&result.kind===QUANTILE_MODEL&&data?.result.fit){
          const content=quantilePythonScript(data,graph,result.quantileDashboard);
          if(!current())throw new Error('The workspace changed before download.');
          downloadScatterFile(document,'quantile360-score.py',new browser.Blob([content],{type:'text/x-python'}));
        }else if(format==='optimizer-report-html'&&result.kind===OPTIMIZER&&data){
          let image=null;
          if(imageReady){try{image=await resultImage(result,'png');}catch{/* The data report is available even if image export fails. */}}
          if(!current())throw new Error('The workspace changed before download.');
          downloadScatterFile(document,'response-optimizer-report.html',new browser.Blob([optimizerReportHtml(data,image)],{type:'text/html'}));
        }else if(format==='regression-report'){
          downloadScatterFile(document,fileName+'-summary.txt',new browser.Blob([regressionSummaryText(data)],{type:'text/plain'}));
        }else if(format==='regression-report-png'){
          const report=await regressionSummaryPng(document,data,lightGraph(graph));
          if(!current())throw new Error('The workspace changed before download.');
          downloadScatterFile(document,fileName+'-summary.png',report);
        }else if(format==='regression-residuals'){
          const rows=await regressionResidualCsv(data,current);
          if(!current())throw new Error('The workspace changed before download.');
          downloadScatterFile(document,fileName+'-residuals.csv',new browser.Blob(rows,{type:'text/csv'}));
        }else if(format==='regression-diagnostics'){
          const url=request.options.regression?.dashboard==='residual360'?await resultImage(result,'svg'):await diagnosticsImage(result,data);
          if(!current())throw new Error('The workspace changed before export.');
          downloadScatterFile(document,fileName+'-diagnostics.svg',url);
        }else if(result.kind===RAINCLOUD&&['raincloud-full-csv','displayed-csv'].includes(format)){
          const full=format==='raincloud-full-csv';
          const parts=full?(await api.statisticalComputation({...request,options:{...request.options,raincloudRead:{kind:'full'}}})).result.csv:
            chart.displayedRaincloudCsv();
          if(!current()||!parts)throw new Error('The workspace changed before download.');
          downloadScatterFile(document,fileName+(full?'-full':'-displayed')+'.csv',new browser.Blob(parts,{type:'text/csv'}));
        }else if(result.kind===SCATTER_3D&&['csv','spatial-visible-csv','spatial-selected-csv'].includes(format)){
          const parts=[scatter3dCsvHeader(data)];
          if(format==='csv'){
            let rowPage=0;
            do{
              if(!current())throw new Error('The workspace changed before download.');
              const {result:page}=await api.statisticalComputation({...request,options:{...request.options,rowPage}});
              parts.push(...scatter3dCsvRows(data,page.rows));rowPage=page.next;
            }while(rowPage!==null);
          }else{
            const rows=chart.spatialRows(format==='spatial-selected-csv');
            if(!rows?.length)throw new Error(format==='spatial-selected-csv'?'Select one or more points.':'Wait for the chart to finish rendering.');
            parts.push(...scatter3dCsvRows(data,rows));
          }
          if(!current())throw new Error('The workspace changed before download.');
          const suffix=format==='csv'?'':format==='spatial-selected-csv'?'-selected':'-displayed';
          downloadScatterFile(document,fileName+suffix+'.csv',new browser.Blob(parts,{type:'text/csv'}));
        }else if(result.kind===PARETO&&format==='pareto-rows-csv'){
          const parts=[paretoRowsHeader];
          let rowPage=0;
          do{
            if(!current())throw new Error('The workspace changed before download.');
            const {result:page}=await api.statisticalComputation({...request,options:{...request.options,rowPage}});
            parts.push(...paretoRowsCsv(page.rows));rowPage=page.next;
          }while(rowPage!==null);
          if(!current())throw new Error('The workspace changed before download.');
          downloadScatterFile(document,fileName+'-contributing-rows.csv',new browser.Blob(parts,{type:'text/csv'}));
        }else if(result.kind===PARETO&&format==='pareto-displayed-csv'){
          const parts=chart.displayedParetoCsv();
          if(!current()||!parts)throw new Error('Wait for the Pareto chart to finish rendering.');
          downloadScatterFile(document,fileName+'-displayed.csv',new browser.Blob(parts,{type:'text/csv'}));
        }else if(result.kind===QUANTILE_MODEL&&format.startsWith('quantile-dashboard-')&&data?.result.diagnostics){
          const observations=format==='quantile-dashboard-observations-csv';
          const audit=format==='quantile-dashboard-audit-csv';
          const parts=observations?await dashboardObservationsCsv(data,normalizeQuantileDashboard(result.quantileDashboard),current):
            dashboardSummaryCsv(data,audit?'audit':'model');
          if(!current())throw new Error('The workspace changed before download.');
          downloadScatterFile(document,observations?'quantile360-observations.csv':audit?'quantile360-audit.csv':'quantile360-model.csv',
            new browser.Blob(parts,{type:'text/csv'}));
        }else if(result.kind===QUANTILE_MODEL&&format==='quantile-scenarios-csv'&&data?.result.scenarios){
          if(!current())throw new Error('The workspace changed before download.');
          downloadScatterFile(document,'quantile-scenario-predictions.csv',new browser.Blob(quantileScenarioCsv(data),{type:'text/csv'}));
        }else if(request.options?.quantileRegression&&format==='quantile-regression-csv'){
          if(!current())throw new Error('The workspace changed before download.');
          downloadScatterFile(document,'quantile-regression-models.csv',new browser.Blob(quantileRegressionCsv(data),{type:'text/csv'}));
        }else if(result.kind===BOX_HISTOGRAM&&format==='box-histogram-bins'){
          if(!current())throw new Error('The workspace changed before download.');
          downloadScatterFile(document,BOX_HISTOGRAM+'-bins.csv',new browser.Blob(histogramExportCsv(boxHistogramSeries(data)),{type:'text/csv'}));
        }else if(format==='selected-pairs-csv'&&result.kind===CORRELATION_BUBBLE_MATRIX){
          if(!current()||!selectedKeys?.length)throw new Error('Select at least one correlation pair first.');
          downloadScatterFile(document,fileName+'-selected-pairs.csv',new browser.Blob(correlationCsv(data,graph,selectedKeys),{type:'text/csv'}));
        }else if(format.startsWith('fusion-')&&request.options.fusion){
          const rows=(groupPanels.active?groupPanels:chart).fusionRows(format==='fusion-selected-csv');
          const parts=format==='fusion-hex-csv'?fusionHexCsv(data.result.fusion.aggregate):await scatterCsv(data,current,rows);
          if(!current())throw new Error('The workspace changed before download.');
          downloadScatterFile(document,fileName+'-'+format.slice(7)+'.csv',new browser.Blob(parts,{type:'text/csv'}));
        }else if(isControlChart(result.kind)&&format==='imr-signals-csv'){
          if(!current())throw new Error('The workspace changed before download.');
          downloadScatterFile(document,fileName+'-signals.csv',new browser.Blob(imrCsv(data,true),{type:'text/csv'}));
        }else if(format==='csv'||format==='displayed-csv'){
          const parts=request.options?.regression?.dashboard==='residual360'?await regressionResidualCsv(data,current):
            result.kind===QUANTILE_MODEL?quantileModelReportCsv(data):result.kind===CAPABILITY?capabilityCsv(data,graph):isControlChart(result.kind)?imrCsv(data):
            isDistributionPlot(result.kind)?distributionCsv(data,{full:format==='csv'}):result.kind===GPM?gpmCsv(data):result.kind===SCATTER_MATRIX?scatterMatrixCsv(data,graph):isCorrelationMatrix(result.kind)?correlationCsv(data,graph):
            result.kind===TIME_SERIES?(format==='displayed-csv'?chart.displayedTimeSeriesCsv()??[]:timeSeriesCsv(data)):
            result.kind===PARETO?paretoCsv(data):result.kind===DENSITY_PLOT?densityCurveCsv(data):result.kind===BAR_CHART?barChartCsv(data,graph):result.kind===TORNADO?tornadoCsv(data):result.kind===TWO_SAMPLE_T?twoSampleTCsv(data):result.kind===PAIRED_T?pairedTCsv(data):result.kind===ONE_SAMPLE_T?oneSampleTCsv(data):result.kind===ONE_WAY_ANOVA?oneWayAnovaCsv(data):result.kind===TWO_WAY_ANOVA?twoWayAnovaCsv(data):result.kind===FACTORIAL?factorialCsv(data):result.kind===MIXTURE?mixtureCsv(data):result.kind===TAGUCHI?taguchiCsv(data):result.kind===OPTIMAL?optimalCsv(data):result.kind===OPTIMIZER?optimizerCsv(data):
            result.kind===REFERENCE_HISTOGRAM?histogramExportCsv(resultSeries(data)):worksheetPlotSetups.has(result.kind)?boxPlotCsv(data):await scatterCsv(data,current);
          if(!current())throw new Error('The workspace changed before download.');
          downloadScatterFile(document,fileName+(format==='displayed-csv'?'-displayed':'')+'.csv',new browser.Blob(parts,{type:'text/csv'}));
        }else{
          const url=await resultImage(result,format==='print'?'png':format);
          if(!current())throw new Error('The workspace changed before export.');
          if(format==='print')await printView.print(url,result.title,current);
          else downloadScatterFile(document,fileName+'.'+format,url);
        }
      }
      if(sameResult())exportStatus.textContent=format==='clipboard'?'Chart copied.':format==='print'?'Print preview opened.':'Chart export created.';
    }catch(error){if(sameResult())exportStatus.textContent='Export unavailable. '+error.message;}
    finally{if(exportTask===ticket){exportTask=null;updateExports();}}
  }
  function histogramExportCsv(series){
    const quote=value=>'"'+(/^[\s]*[=+@-]|^[\t\r\n]/u.test(value)?"'":'')+value.replaceAll('"','""')+'"';
    return ['Group,Bin start,Bin end,Value\r\n',...series.flatMap(({name,points})=>
      points.map(point=>[quote(name),point.lower,point.upper,point.count].join(',')+'\r\n'))];
  }
  function diagnosticsImage(result,data){
    const graph={...result.graph,legendTitle:chartLegendTitle(result,data)};
    if(lightGraph(graph)===graph)return diagnostics.image();
    return lightChartImage(document,diagnosticsHost,{diagnostics:true,args:[data,graph,groupConfiguration(result,data).view]},view=>view.image());
  }
  async function resultImage(result,format){
    const graph=shownChart?.args[1];
    if(graph&&lightGraph(graph)!==graph)return lightChartImage(document,chartHost,shownChart,view=>rendererImage(result,format,view));
    return rendererImage(result,format,groupPanels.active?groupPanels:chart);
  }
  async function rendererImage(result,format,renderer){
    const settings=adaptiveFormat(result.graph);
    if(!hasImageOptions(settings))return renderer.image(format);
    const summary=[],data=cached.get(result.id);
    if(settings.exportSummary==='include'){
      const report=el('div');
      if(data)populateSummary(result,data,report);
      for(const child of report.querySelectorAll('h2,h3,h4,p,caption,tr')){
        if(summary.length>110)break;
        if(child.closest('td,th'))continue;
        summary.push(child.localName==='tr'?[...child.cells].map(cell=>cell.textContent.trim()).join('  ·  '):child.textContent);
      }
    }
    const legend=settings.exportLegend==='include'?chartLegendEntries(chartHost):[];
    return customizeChartImage(document,await renderer.image('svg',settings.exportLegend),format,settings,summary,legend,{keepColorScale:result.kind===SCATTER_3D,legendTitle:chartLegendTitle(result,data)});
  }
  function recolor(){
    if(!ready)return;
    probabilityView?.recolor();
    quantileDashboard?.recolor();
    if(!active||!visible||documents.get(active)?.kind===PROBABILITY_DISTRIBUTIONS)return;
    if(isAdded(documents.get(active))){added.recolor();return;}
    displayedGraph=null;
    // The quantile dashboard recolors itself, and rebuilding it would drop unsaved choices.
    if(documents.get(active).kind!==QUANTILE_MODEL)displayedTable=null;
    renderBody();
  }
  function clearExport(){
    exportTask=null;exportStatus.textContent='';printView.clear();updateExports();
  }
  function stale(result){
    const source=resultSource(result),version=latest.get(source.datasetId);
    return version!==undefined&&version>source.version;
  }
  function selectRaincloudPanel(key,mode,editSelected=false){
    const result=documents.get(active),data=cached.get(active);
    if(!ready||graphEdit||result?.kind!==RAINCLOUD||!data||!raincloudGroups(data).some(([id])=>id===key))return;
    const {request}=result,{raincloud}=request.options;
    if(raincloud.layoutMode==='combined'&&!mode)return;
    if(key!==raincloud.selectedGroup||mode&&mode!==raincloud.layoutMode){
      result.request={...request,options:{...request.options,raincloud:{...raincloud,selectedGroup:key,...(mode?{layoutMode:mode}:{})}}};
      cached.set(active,{...data,request:result.request});
      changed();renderBody();
    }
    if(editSelected){
      inspector.hidden=false;loadForm(result,false);
      const group=raincloudSection.querySelector('[aria-label="Raincloud group"]');
      group.closest('details').open=true;group.focus();
    }else{
      if(!inspector.hidden)loadForm(result,false);
      raincloudResults.root.querySelector('[data-raincloud-panel="'+document.defaultView.CSS.escape(key)+'"]')?.focus({preventScroll:true});
    }
  }
  function chartLegendTitle(result,data){
    const {kind,request:{options}}=result;
    const known=legendSourceTitle(kind,options,data?.columns);
    if(known||!data||!api.metadata||!legendSourceColumns(kind,options).length)return known;
    const {datasetId,version}=resultSource(result);
    if(!datasetId)return '';
    if(!legendMetadata.has(data)){
      legendMetadata.set(data,null);
      api.metadata({datasetId,version}).then(metadata=>legendSourceTitle(kind,options,metadata.columns))
        .catch(()=>'').then(title=>{
          legendMetadata.set(data,title);
          if(ready&&documents.get(active)===result&&cached.get(active)===data)renderChart();
        });
    }
    return legendMetadata.get(data);
  }
  // Remembers what was drawn, so an export can draw it again in light colors.
  function drawChart(...args){shownChart={args};chart.show(...args);}
  function drawPanels(...args){shownChart={panels:true,args};groupPanels.show(...args);}
  const optimizerPickers=new WeakMap();
  function optimizerCallbacks(result,data){
    const request=result.request;
    const picker=optimizerPickers.get(data)??{worksheets:null,selected:null};
    optimizerPickers.set(data,picker);
    async function requireActive(){
      // A worksheet edit or focus change can start a same-user role recheck while
      // a worker request is in flight. Reauthorize before publishing its result.
      const authorized=await authorize();
      if(!authorized()||!ready||!visible||documents.get(active)!==result||cached.get(active)!==data||previewGraph)
        throw new Error('Open the current Response Optimizer result.');
    }
    async function update(patch){
      await requireActive();
      const resultData=await api.statisticalComputation({...request,options:{...request.options,...patch}});
      await requireActive();
      documents.set(result.id,{...result,request:resultData.request});
      cached.set(result.id,resultData);changed();render();
      chartHost.querySelector('button')?.focus({preventScroll:true});
    }
    return {
      picker,
      async use(scenario){await update({scenario});},
      async create(){
        await requireActive();
        const worksheet=optimizerConfirmationWorksheet(data);
        await api.register(worksheet,{registrationKey:document.defaultView.crypto.randomUUID()});
        return 'Confirmation worksheet created.';
      },
      async list(){
        await requireActive();
        const workspace=await api.list();
        await requireActive();
        picker.worksheets=workspace.datasets.filter(worksheet=>isOptimizerConfirmation(data,worksheet));
        if(!picker.worksheets.some(({id,version})=>picker.selected===id+':'+version))picker.selected=null;
        picker.update?.(true);
        return picker.worksheets.length?'Choose a worksheet and compare its measurements.':'Create a confirmation worksheet for this experiment first.';
      },
      async compare(confirmationPin){
        await requireActive();
        const confirmation=await readOptimizerConfirmation(api,data,confirmationPin);
        await update({confirmation});
      },
    };
  }
  function renderChart(){
    const data=cached.get(active),result=documents.get(active),savedGraph=previewGraph??result.graph;
    const {savedView,scatter,groups,view:originalView}=groupConfiguration(result,data);
    const {panelAxes}=adaptiveFormat(savedGraph);
    const view=originalView&&panelAxes?{...originalView,sharedAxis:panelAxes==='shared'}:originalView;
    if(data===displayedData&&savedGraph===displayedGraph&&savedView===displayedGroupView)return;
    const legendTitle=chartLegendTitle(result,data);
    if(legendTitle===null){
      displayedGraph=null;
      chart.clear();groupPanels.clear();imageReady=false;updateExports();
      return;
    }
    const graph={...savedGraph,legendTitle};
    if(bubbleSelection){bubbleSelection=null;updateCorrelationSummary?.(result.graph,[]);}
    displayedData=data;displayedGraph=savedGraph;displayedGroupView=savedView;chartUnavailable=false;
    const series=resultSeries(data);
    const legacyRange=result.kind===BOX_HISTOGRAM?graph.formatting?.boxViolin?.range:undefined;
    const residual360=result.request.options?.regression?.dashboard==='residual360';
    const separateResiduals=residual360&&graph.formatting?.regressionStyle?.dashboard?.view==='separate';
    const separateTimeSeries=series[0]?.timeSeries?.request.options.layout==='separate';
    const separateAnova=Boolean(data)&&(result.kind===ONE_WAY_ANOVA&&!graph.formatting?.oneWayAnovaStyle?.combined&&anovaCharts(data).length>1||
      result.kind===TWO_WAY_ANOVA&&!graph.formatting?.twoWayAnovaStyle?.combined&&twoWayCharts(data).length>1);
    const separateCharts=separateResiduals||separateTimeSeries||separateAnova;
    sizing.load(series.length&&!separateCharts?result.id:null,separateCharts?null:graph.formatting?.chartSize);
    axisEditor.load(!residual360&&series.length?result.id:null,residual360?[]:adjustableAxes(series),
      legacyRange?{value:legacyRange,...graph.formatting.axisBounds}:graph.formatting?.axisBounds);
    chartHost.tabIndex=series.length?0:-1;
    sizeOptions.hidden=sizing.controls.hidden&&axisEditor.panel.hidden;
    diagnostics.show(residual360?null:data,graph,view);
    imageReady=false;updateExports();
    groupPanels.clear();
    const onError=()=>{
      chartUnavailable=true;
      status.textContent=chartErrorMessage(documents.get(active));
    };
    const fusionActions=result.request.options?.fusion?{
      onFusionSelection:updateExports,
      onFusionRow:jumpToWorksheetRow?row=>jumpToWorksheetRow({...result.request.source,columnId:result.request.source.yColumnId},row):undefined,
    }:undefined;
    const timeSeriesActions=result.kind===TIME_SERIES?{timeSeriesView:result.timeSeriesView,
      onTimeSeriesView:previewGraph?undefined:view=>{
        if(documents.get(active)!==result||previewGraph)return;
        result.timeSeriesView=normalizeTimeSeriesView(view);changed();
      }}:undefined;
    let renderedSeries=series;
    if(residual360&&data){
      drawChart([{residual360:data,view}],graph,onError,()=>{imageReady=true;updateExports();},{jumpToWorksheetRow,
        onResidual360Change:previewGraph?undefined:patch=>{
          if(documents.get(active)!==result||previewGraph)return;
          const formatting=result.graph.formatting??defaultPlotFormatting(result.graph.grid);
          const regressionStyle=formatting.regressionStyle??{};
          const dashboard={...regressionStyle.dashboard,...patch};
          result.graph={...result.graph,formatting:{...formatting,regressionStyle:{...regressionStyle,dashboard}}};
          if(patch.view||patch.columns||patch.separateColumns){
            if(patch.columns)regressionOptions.setDashboardColumns('columns',patch.columns);
            if(patch.separateColumns)regressionOptions.setDashboardColumns('separateColumns',patch.separateColumns);
            renderChart();
            const label=patch.view?'Display diagnostics':'Plots per row';
            chartHost.querySelector(`.pp-residual360-view select[aria-label="${label}"]`)?.focus({preventScroll:true});
          }
          else displayedGraph=result.graph;
          changed();
        },
      });
      return;
    }
    if(scatter&&view&&series.length){
      const paired=series[0];
      if(usesGroupPanels(view.mode)){
        chart.clear();
        if(data.result.groupPanels&&!pendingGroupPanels(result,data)){
          drawPanels(scatterPanelSeries(paired,data.result.groupPanels,view),graph,view,onError,
            view.sharedAxis?scatterPanelRanges(paired,data.result.groupPanels,graph.formatting):{},()=>{imageReady=true;updateExports();},fusionActions);
        }
        return;
      }
      paired.groupStyles=view.styles;
      const overrides=requestedGroupFits(view);
      if(overrides.length&&data.result.groupPanels&&!pendingGroupPanels(result,data)){
        const overridden=new Set(overrides.map(item=>item.key));
        const options=result.request.options,byCategory=options.linearFit==='category'||options.smoothFit?.scope==='category';
        const inherited=(paired.fits??[]).filter((_,index)=>!byCategory||!overridden.has(paired.categories?.keys[index]));
        const fits=scatterPanelSeries(paired,data.result.groupPanels,view)
          .filter(panel=>overridden.has(panel.key)).flatMap(panel=>panel.fits??[]);
        paired.fits=[...inherited,...fits];
      }
    }else if(result.kind===BOX_HISTOGRAM&&series.length&&view){
      const combo={...data,groupStyles:view.styles,groupDisplay:view.mode};
      renderedSeries=[{boxHistogram:combo}];
      if(usesGroupPanels(view.mode)){
        chart.clear();
        const panels=boxHistogramSeries(combo).map(group=>{
          const style=view.styles.find(entry=>entry.key===group.key);
          const boxes=combo.result.boxes.filter(box=>boxHistogramGroup(box).key===group.boxKey);
          const subset={...combo,result:{...combo.result,boxes,groups:[group]}};
          return {...group,...style,...(style?.ranges?{ranges:{...style.ranges,manual:true}}:{}),boxHistogram:subset};
        });
        const bins=data.result.histogram.bins;
        const ends=[bins[0].lower,bins.at(-1).upper];
        for(const {box} of data.result.boxes){
          if(!box.bounds)continue;
          ends[0]=Math.min(ends[0],box.bounds[0]);ends[1]=Math.max(ends[1],box.bounds[1]);
        }
        drawPanels(panels,graph,view,onError,ends[0]<ends[1]?{x:ends}:{},()=>{imageReady=true;updateExports();});
        return;
      }
    }else if(groups.length&&view){
      renderedSeries=series.map((item,index)=>{
        const group=groups[index],style=view.styles.find(entry=>entry.key===group.key);
        return {...item,...style,key:group.key,label:group.label,included:group.included,paletteIndex:index,normal:group.normal,
          histogram:{...item.histogram,display:view.mode}};
      });
      if(usesGroupPanels(view.mode)){
        chart.clear();
        if(!renderedSeries.length)renderedSeries=groups.map(group=>({...group,points:[]}));
        drawPanels(renderedSeries,graph,view,onError,{},()=>{imageReady=true;updateExports();});
        return;
      }
    }
    const barRows=[BAR_CHART,TORNADO,PARETO].includes(result.kind)?(drilldown,signal)=>api.statisticalComputation({
      ...result.request,options:{...result.request.options,drilldown},
    },{signal}):undefined;
    const onSpatialSettings=({editGroup,...patch})=>{
      if(documents.get(active)!==result||result.kind!==SCATTER_3D||previewGraph)return;
      const current=result.graph,formatting=current.formatting??defaultPlotFormatting(current.grid);
      result.graph={...current,formatting:{...formatting,scatter3d:normalizeScatter3dStyle({...formatting.scatter3d,...patch})}};
      displayedGraph=result.graph;
      if(editGroup){inspector.hidden=false;loadForm(result,false);}
      spatialOptions.updateView({...patch,editGroup});changed();
    };
    const onSpatialRow=result.kind===SCATTER_3D?(row,signal)=>{
      const {datasetId,version}=result.request.source;
      return api.explorerPage({datasetId,version,offset:row-1,limit:1,allRows:true},{signal});
    }:undefined;
    const onImrStream=isControlChart(result.kind)?stream=>{
      if(!ready||documents.get(active)!==result||cached.get(active)!==data||previewGraph)return;
      const formatting=result.graph.formatting??defaultPlotFormatting(result.graph.grid);
      result.graph={...result.graph,formatting:{...formatting,imr:normalizeImrStyle({...formatting.imr,stream,
        ...(isPagedControlChart(result.kind)?{splitPage:0}:{})})}};
      changed();renderBody();if(!inspector.hidden)loadForm(result,false);
      chartHost.querySelector('[aria-label="View measurement and stream"]')?.focus({preventScroll:true});
    }:undefined;
    const saveSubgroupView=patch=>{
      if(!ready||documents.get(active)!==result||cached.get(active)!==data||previewGraph)return;
      const formatting=result.graph.formatting??defaultPlotFormatting(result.graph.grid);
      result.graph={...result.graph,formatting:{...formatting,imr:normalizeImrStyle({...formatting.imr,...patch})}};
      changed();
    };
    const onXbarPanelSize=isSubgroupChart(result.kind)?(key,size)=>saveSubgroupView({[key]:size}):undefined;
    const onXbarChartView=isPagedControlChart(result.kind)?saveSubgroupView:undefined;
    const anovaLook={[ONE_WAY_ANOVA]:['oneWayAnovaStyle',normalizeOneWayAnovaStyle,oneWayAnovaOptions],[TWO_WAY_ANOVA]:['twoWayAnovaStyle',normalizeTwoWayAnovaStyle,twoWayAnovaOptions]}[result.kind];
    const onAnovaStyle=anovaLook?patch=>{
      if(!ready||documents.get(active)!==result||cached.get(active)!==data||previewGraph)return;
      const [key,normalize,form]=anovaLook,formatting=result.graph.formatting??defaultPlotFormatting(result.graph.grid),style=normalize({...formatting[key],...patch});
      result.graph={...result.graph,formatting:{...formatting,[key]:style}};
      changed();
      if(!inspector.hidden)form.load(true,style,data);
      if(!Object.hasOwn(patch,'combined'))return;
      renderBody();
      chartHost.querySelector('.pp-ttest-layout select')?.focus({preventScroll:true});
    }:undefined;
    const storeImr=isControlChart(result.kind)&&authorize?async part=>{
      const current=await authorize();
      if(!current()||!ready||documents.get(active)!==result||cached.get(active)!==data||previewGraph)
        throw new Error('Open the current control chart before storing statistics.');
      const worksheet=imrWorksheet(data,part);
      if(!worksheet.rows.length)throw new Error('There are no rows to store for this output.');
      await api.register(worksheet,{registrationKey:document.defaultView.crypto.randomUUID()});
    }:undefined;
    const storeCapability=result.kind===CAPABILITY&&authorize?async sections=>{
      if(capabilityStorageBusy)throw new Error('Capability statistics are already being saved.');
      capabilityStorageBusy=true;
      const chosenGraph=result.graph;
      try{
        const current=await authorize();
        if(!current()||!ready||documents.get(active)!==result||cached.get(active)!==data||chosenGraph!==result.graph||previewGraph)
          throw new Error('Open the current Capability Analysis report before storing statistics.');
        await api.register(capabilityWorksheet(data,chosenGraph,sections),{registrationKey:document.defaultView.crypto.randomUUID()});
      }finally{capabilityStorageBusy=false;}
    }:undefined;
    const storeTaguchi=result.kind===TAGUCHI&&authorize?async ()=>{
      const current=await authorize();
      if(!current()||!ready||documents.get(active)!==result||cached.get(active)!==data||previewGraph)
        throw new Error('Open the current Taguchi Analysis before creating a confirmation worksheet.');
      await api.register(taguchiConfirmationWorksheet(data,result.id),{registrationKey:document.defaultView.crypto.randomUUID()});
    }:undefined;
    const storeOptimal=result.kind===OPTIMAL&&authorize?async ()=>{
      const current=await authorize();
      const visibleResult=()=>current()&&ready&&documents.get(active)===result&&cached.get(active)===data&&!previewGraph;
      if(!visibleResult())throw new Error('Open the current Optimal Design result before creating a worksheet.');
      const worksheet=await optimalWorksheet(data,api);
      if(!visibleResult())throw new Error('The Optimal Design result changed while preparing the worksheet.');
      await api.register(worksheet,{registrationKey:document.defaultView.crypto.randomUUID()});
    }:undefined;
    const optimizerActions=result.kind===OPTIMIZER&&data&&authorize&&!previewGraph?optimizerCallbacks(result,data):undefined;
    const correlation=result.kind===CORRELATION_BUBBLE_MATRIX?{
      readPair:async (inspectPair,signal)=>(await api.statisticalComputation({
        ...result.request,options:{...result.request.options,inspectPair},
      },{signal})).result,
      jumpToRow:jumpToWorksheetRow?(index,row)=>jumpToWorksheetRow({...result.request.source,columnId:result.request.options.columnIds[index]},row):undefined,
      onSelection(keys){
        if(documents.get(active)!==result||cached.get(active)!==data||previewGraph)return;
        bubbleSelection={data,keys};updateCorrelationSummary?.(result.graph,keys);updateExports();
      },
      onView(cohort){
        if(documents.get(active)!==result||cached.get(active)!==data||previewGraph)return;
        const current=result.graph,formatting=current.formatting??defaultPlotFormatting(current.grid);
        const {correlation:previous,...formattingWithoutCorrelation}=formatting;
        const settings=normalizeCorrelationFormat({...previous,cohort},true);
        result.graph={...current,formatting:{...formattingWithoutCorrelation,...(settings?{correlation:settings}:{})}};
        changed();renderBody();
        if(!inspector.hidden)loadForm(result,false);
        chartHost.querySelector('select')?.focus({preventScroll:true});
      },
    }:undefined;
    drawChart(renderedSeries,graph,onError,()=>{imageReady=true;updateExports();},
      {...fusionActions,...timeSeriesActions,correlation,barRows,onRaincloudSelect:selectRaincloudPanel,onSpatialSettings,onSpatialRow,jumpToWorksheetRow,storeCapability,storeTaguchi,storeOptimal,optimizerActions,onImrStream,storeImr,onXbarPanelSize,onXbarChartView,onAnovaStyle},view=>{
      if(documents.get(active)!==result)return;
      const current=result.graph,formatting=current.formatting??defaultPlotFormatting(current.grid);
      if(result.kind===PARETO){
        result.graph={...current,formatting:{...formatting,paretoStyle:{...formatting.paretoStyle,...view}}};
        changed();renderBody();
        if(!inspector.hidden){
          paretoOptions.load(true,result.graph.formatting.paretoStyle,data.result.panels,Boolean(data.result.comparison));
          if(view.group)paretoOptions.selectGroup();
        }
        chartHost.querySelector('select')?.focus({preventScroll:true});
        return;
      }
      if(result.kind===BAR_CHART){
        result.graph={...current,formatting:{...formatting,barStyle:{...formatting.barStyle,...view}}};
        changed();renderBody();
        if(!inspector.hidden)barOptions.load(true,result.graph.formatting.barStyle,data);
        chartHost.querySelector('select')?.focus({preventScroll:true});
        return;
      }
      result.graph={...current,formatting:{...formatting,distribution:{...formatting.distribution,view}}};
      displayedGraph=result.graph;changed();
    });
  }
  function syncGroupScope(){
    const groupOnly=groupControls.groupOnly();
    form.hidden=groupOnly;
    groupControls.form.hidden=!groupOnly;
    allGroupActions.hidden=groupOnly;
    groupControls.actions.hidden=!groupOnly;
    if(findSetting.value)settingsNav.refresh();
  }
  function groupConfiguration(result,data){
    const scatter=result?.kind===SCATTERPLOT;
    const boxHistogram=result?.kind===BOX_HISTOGRAM;
    const pooledDashboard=result?.request.options?.regression?.dashboard==='residual360'&&result.request.options.linearFit!=='category';
    const groups=result?.kind===TIME_SERIES||result?.kind===GPM?[]:scatter?(pooledDashboard?[]:scatterGroups(data)):boxHistogram&&(data?.result.groups?.length??0)<2?[]:histogramGroups(data);
    const field=scatter?'scatterGroupView':'histogramView',savedView=result?.[field]??null;
    const view=groups.length?currentHistogramView(savedView,groups,scatter?(fusionAggregate(result.request.options.fusion)?'grid':'overlay'):boxHistogram?result.request.options.histogram.display:result.request.options.display):null;
    return {scatter,groups,field,savedView,view};
  }
  function scatterGroupComputation(result){
    const groupFits=requestedGroupFits(result?.scatterGroupView);
    return {groupPanels:usesGroupPanels(result?.scatterGroupView?.mode)||Boolean(result?.request.options.categoryColumnId)&&fusionAggregate(result.request.options.fusion)||groupFits.length>0,groupFits};
  }
  function pendingGroupPanels(result,data){
    if(result?.kind===REFERENCE_HISTOGRAM){
      const fitted=data?.result.groups?.map(group=>group.distributionFit)??[data?.result.distributionFit];
      if(fitted.some(fit=>fit&&!fit.density))return true;
      const fits=requestedGroupFits(result.histogramView);
      return fits.some(({key,fit})=>fit.method==='normal'&&histogramGroups(data).some(group=>group.key===key&&group.normal===undefined));
    }
    if(result?.kind!==SCATTERPLOT||result.request.options?.regression?.dashboard==='residual360')return false;
    const {groupFits,groupPanels}=scatterGroupComputation(result);
    return groupPanels&&(!data?.result?.groupPanels||JSON.stringify(data.request.options.groupFits??[])!==JSON.stringify(groupFits));
  }
  function showGroupControls(result,data){
    const {scatter,groups,view}=groupConfiguration(result,data);
    groupControls.show(groups,view,scatter,{boxHistogram:result.kind===BOX_HISTOGRAM,dateX:result.request.options?.dateX,secondary:result.request.options?.secondaryYColumnId,
      residual360:result.request.options?.regression?.dashboard==='residual360',
      regression:Boolean(result.request.options?.regression)});
    if(result.request.options?.fusion){
      const fusion=result.request.options.fusion;
      groupControls.fusionObservationControls(fusionHasObservations(fusion),fusionHasBubbles(fusion),
        fusionHasObservations(fusion)&&Boolean(result.request.options.secondaryYColumnId));
    }
    syncGroupScope();
  }
  function changeGroupView(patch){
    const result=documents.get(active),data=cached.get(active);
    const {scatter,groups,field,savedView,view}=groupConfiguration(result,data);
    if(!ready||!result||!view)return;
    const next=normalizeGroupView({...view,...patch},{scatter,groups,dateX:result.request.options.dateX});
    if(JSON.stringify(view)===JSON.stringify(next))return;
    const selectionOnly=next.mode==='grid'&&view.mode===next.mode&&view.columns===next.columns&&view.sharedAxis===next.sharedAxis&&
      JSON.stringify(view.styles)===JSON.stringify(next.styles);
    if(selectionOnly&&displayedGroupView===savedView&&displayedData===data){
      displayedGroupView=next;
      groupPanels.select(next.selected);
    }
    result[field]=next;changed();renderBody();
    if(!inspector.hidden&&result.request.options?.fusion)syncFusionControls();
    if(data&&pendingGroupPanels(result,data))void refreshResult(result.id,false);
  }
  function changeGroupStyle(key,style){
    const result=documents.get(active);
    if(!result)return;
    const {view}=groupConfiguration(result,cached.get(active));
    if(!view)return;
    const styles=view.styles.filter(entry=>entry.key!==key);
    if(style)styles.push({key,...style});
    changeGroupView({styles});
  }
  function chartErrorMessage(result){
    return supportsDataSummary(result.kind)&&!result.showDataSummary?
      'Chart could not render. Use Show data summary to inspect the result.' :
      'Chart could not render. The result tables are available below.';
  }
  function renderSummary(result,data){
    const hasToggle=supportsDataSummary(result.kind);
    const expanded=hasToggle&&result.showDataSummary===true;
    summaryToggle.hidden=!hasToggle||!data;
    const label=result.request.options?.regression?'regression summary':'data summary';
    summaryToggle.textContent=(expanded?'Hide ':'Show ')+label;
    summaryToggle.setAttribute('aria-expanded',String(expanded));
    body.hidden=hasToggle&&!expanded;
    const visibleData=body.hidden?null:data;
    if(displayedSummaryId===result.id&&displayedTable===visibleData){
      updateCorrelationSummary?.(result.graph,bubbleSelection&&bubbleSelection.data===data?bubbleSelection.keys:[]);
      const report=visibleData?.result?.regression&&body.querySelector('.pp-ols-report');
      if(report)applyRegressionReportTheme(report,result.graph);
      return;
    }
    displayedTable=visibleData;displayedSummaryId=result.id;
    updateCorrelationSummary=null;
    clearQuantileDashboard();
    body.replaceChildren();
    if(!visibleData)return;
    updateCorrelationSummary=populateSummary(result,data,body,authorize?async button=>{
        button.disabled=true;
        try{await exportScatter('regression-report-png');}
        finally{button.disabled=false;}
      }:undefined);
  }
  function populateSummary(result,data,target,downloadReport){
    if(result.kind===SCATTERPLOT){
      if(data.result?.regression)renderRegressionSummary(document,data,target,result.graph,downloadReport);
      else{
        if(data.result?.quantileRegression)renderQuantileRegression(document,data,target);
        renderScatterDetails(document,data,target);
      }
    }
    else if(result.kind===QUANTILE_MODEL){
      if(target===body){
        quantileDashboard=renderQuantileDashboard(document,target,data,{
          view:result.quantileDashboard,graph:result.graph,authorize,getOwner,themeStore,templates:quantileTemplates,
          onTemplatesChange(entries){
            if(active!==result.id||cached.get(active)!==data)return;
            quantileTemplates=normalizeQuantileTemplates(entries);
            changed();
          },
          onEditGraph:editQuantileGraph,
          onJumpToRow:jumpToWorksheetRow?row=>jumpToWorksheetRow(data.request.source,row):undefined,
          onChange(view){
            const current=documents.get(active);
            if(current?.id!==result.id||cached.get(active)!==data)return;
            documents.set(active,{...current,quantileDashboard:view});
            changed();
          },
        });
        const add=(parent,tag,value)=>{const node=el(tag,value);parent.append(node);return node;};
        renderQuantileScenarioPanel(document,data,target,add,settings=>applyQuantileScenarios(result,data,settings));
      }
      renderQuantileModelReport(document,data,target);
    }
    else if(isCorrelationMatrix(result.kind))return renderCorrelationSummary(document,data,result.graph,target,
      result.kind===CORRELATION_BUBBLE_MATRIX&&target===body?{
        inspect:pair=>chart.inspectCorrelationPair(pair),selected:bubbleSelection&&bubbleSelection.data===data?bubbleSelection.keys:[],
      }:{});
    else if(result.kind===GPM)showGpmSummary(document,target,data);
    else if(result.kind===SCATTER_MATRIX)scatterMatrixSummary(document,data,result.graph,target);
    else if(isDistributionPlot(result.kind))distributionSummary(document,data,target);
    else if(result.kind===TIME_SERIES)renderTimeSeriesSummary(document,data,target);
    else if(result.kind===DENSITY_PLOT)renderDensitySummary(document,data,target);
    else if(result.kind===SCATTER_3D)renderScatter3dSummary(document,data,target);
    else if(result.kind===PARETO){
      const update=graph=>renderParetoSummary(document,data,graph,target);
      update(result.graph);return update;
    }
    else if(result.kind===TORNADO)renderTornadoSummary(document,data,target);
    else if(result.kind===BAR_CHART){
      const update=graph=>renderBarSummary(document,data,graph,target);
      update(result.graph);return update;
    }
    else if(result.kind===BOX_HISTOGRAM){
      renderBoxPlotSummary(document,data,target);boxHistogramSummary(document,data,target);
    }
    else if([BOX_PLOT,VIOLIN_PLOT,BOX_VIOLIN,RAINCLOUD].includes(result.kind))renderBoxPlotSummary(document,data,target);
    else renderProfile(data,target);
  }
  function applyQuantileScenarios(result,data,settings){
    const current=documents.get(active);
    if(current?.id!==result.id||cached.get(active)!==data||pending.has(active)||analysisEditor)
      throw new Error('Finish the active analysis edit or reload the result before changing predictions.');
    const options={...current.request.options};
    if(settings===undefined)delete options.scenarios;else options.scenarios=settings;
    const request=normalizeStatisticalRequest({...current.request,options});
    const {scenarios:previous,...fitted}=data.result;
    const scenarios=request.options.scenarios?scoreQuantileGrid(fitted,request.options.scenarios):undefined;
    const updated={...current,request};
    const updatedData={...data,request,result:{...fitted,...(scenarios?{scenarios}:{})}};
    documents.set(active,updated);
    cached.set(active,updatedData);
    changed();
    render();
    const editor=body.querySelector('[data-quantile-scenario-editor]');
    if(editor){editor.open=true;editor.querySelector('summary').focus();}
  }

  function clearQuantileDashboard(){
    quantileDashboard?.destroy();
    quantileDashboard=null;
    quantileOptions.hidden=true;
    editor.hidden=fullEditor.hidden=false;
  }

  // For a result that draws itself: empties and hides everything that belongs to the charts and tables of the other kinds.
  function clearCharts(){
    chart.clear();groupPanels.clear();diagnostics.clear();raincloudResults.load(null);
    sizing.load(null);axisEditor.load(null,[]);sizing.viewport.hidden=true;body.hidden=true;
    clearQuantileDashboard();body.replaceChildren();displayedTable=displayedSummaryId=displayedData=displayedGraph=displayedGroupView=null;
    inspector.hidden=true;summaryToggle.hidden=true;exportMenu.hidden=true;maximize.hidden=!main.requestFullscreen;
    maximizeAction.hidden=maximize.hidden;resetSize.hidden=true;inspect.hidden=false;formatAction.hidden=false;
    groupControls.show([],null,false);
  }
  function renderBody(){
    editInference.hidden=editValidation.hidden=documents.get(active)?.kind!==QUANTILE_MODEL||!preparePlotEdit;
    editScenarios.hidden=documents.get(active)?.kind!==QUANTILE_MODEL||!cached.get(active);
    openQuantileDashboard.hidden=editScenarios.hidden;
    edit.hidden=duplicate.hidden=isAdded(documents.get(active));
    panel.hidden=!active||!visible;
    if(panel.hidden||!isAdded(documents.get(active))){added?.hide();addedHost.remove();}
    if(panel.hidden){
      dismissProbability(true);
      if(analysisEditor){cancelGraphEdit();exitAnalysisEditor(false);}
      chart.clear();groupPanels.clear();diagnostics.clear();clearQuantileDashboard();body.replaceChildren();
      raincloudResults.load(null);
      sizing.load(null);
      axisEditor.load(null,[]);
      imageReady=false;clearExport();
      displayedTable=displayedSummaryId=displayedData=displayedGraph=displayedGroupView=null;
      updateCorrelationSummary=null;
      chartUnavailable=false;
      return;
    }
    const result=documents.get(active),data=cached.get(active);
    if(result.kind===PROBABILITY_DISTRIBUTIONS){
      const source=resultSource(result);
      if(!probabilityHost.hidden&&probabilityKey!==result.id)dismissProbability(true);
      clearCharts();
      heading.textContent=result.title;provenance.title='';provenance.textContent='Probability Distributions'+(source.datasetId?' · From '+(datasetNames.get(source.datasetId)??'the worksheet'):' · Theoretical distribution');
      panel.setAttribute('aria-labelledby','pp-result-tab-'+active);
      policyLabel.hidden=!source.datasetId;policy.value=result.policy;
      refresh.hidden=!source.datasetId;refresh.disabled=!stale(result)||result.policy==='frozen';
      retry.hidden=true;
      if(stale(result))status.textContent='The worksheet changed after this result was made. To update it, choose More result actions, then Refresh from current data.';
      if(!probabilityHost.isConnected)main.append(probabilityHost);
      probabilityHost.hidden=false;openProbability(result);
      return;
    }
    if(isAdded(result)){
      const source=resultSource(result),name=datasetNames.get(source.datasetId)??'the worksheet';
      dismissProbability(true);clearCharts();
      copyResults.hidden=policyLabel.hidden=refresh.hidden=retry.hidden=true;
      heading.textContent=result.title;provenance.title='Worksheet version '+source.version;provenance.textContent=added.label+' · From '+name;
      panel.setAttribute('aria-labelledby','pp-result-tab-'+active);
      status.textContent=stale(result)?'The worksheet changed after this result was made. The result is frozen and still describes version '+source.version+'.':'';
      if(!addedHost.isConnected)main.append(addedHost);
      added.show(result.id);
      return;
    }
    dismissProbability(true);sizing.viewport.hidden=false;policyLabel.hidden=result.kind===OPTIMIZER;refresh.hidden=result.kind===OPTIMIZER;
    raincloudResults.load(result.kind===RAINCLOUD?data:null);
    showGroupControls(result,data);
    updateExports();
    const source=resultSource(result);
    heading.textContent=result.title;
    const filteredRows=filters.get(source.datasetId)?.[source.version];
    const from='From '+(datasetNames.get(source.datasetId)??'the worksheet');
    provenance.title='Worksheet version '+source.version;
    provenance.textContent=(filteredRows===undefined?'':'Filter on: '+filteredRows.toLocaleString('en')+(filteredRows===1?' row':' rows')+' used · ')+(result.kind===SCATTERPLOT?scatterPlotName(result.request.options)+' · '+from:result.kind===REFERENCE_HISTOGRAM
      ?'Histogram · '+from
      :result.kind===BOX_VIOLIN?'BoxViolin · '+from
      :result.kind===BOX_HISTOGRAM?BOX_HISTOGRAM_NAME+' · '+from
      :result.kind===RAINCLOUD?'Raincloud Plot · '+from
      :result.kind===VIOLIN_PLOT?'Violin Plot · '+from
      :isCorrelationMatrix(result.kind)?'Pearson correlation · '+from
      :result.kind===GPM?GPM_NAME+' · '+from
      :result.kind===SCATTER_MATRIX?'Scatter Matrix · '+from
      :result.kind===QUANTILE_MODEL?QUANTILE_MODEL_NAME+' · '+from
      :isControlChart(result.kind)?controlChartName(result.kind)+' · '+from
      :result.kind===CAPABILITY?'Capability Analysis · '+from
      :isDistributionPlot(result.kind)?DISTRIBUTION_PLOTS[result.kind]+' · '+from
      :result.kind===DENSITY_PLOT?'Density Plot · '+from
      :result.kind===SCATTER_3D?(result.request.options.mode==='bubble'?BUBBLE_NAME:SCATTER_3D_NAME)+' · '+from
      :result.kind===PARETO?PARETO_NAME+' · '+from
      :result.kind===TIME_SERIES?TIME_SERIES_NAME+' · '+from
      :result.kind===FACTORIAL?FACTORIAL_NAME+' · '+from
      :result.kind===MIXTURE?MIXTURE_NAME+' · '+from
      :result.kind===TAGUCHI?TAGUCHI_NAME+' · '+from
      :result.kind===OPTIMAL?OPTIMAL_NAME+' · '+from
      :result.kind===OPTIMIZER?OPTIMIZER_NAME+' · '+from
      :result.kind===TWO_WAY_ANOVA?TWO_WAY_ANOVA_NAME+' · '+from
      :result.kind===ONE_WAY_ANOVA?ONE_WAY_ANOVA_NAME+' · '+from
      :result.kind===ONE_SAMPLE_T?ONE_SAMPLE_T_NAME+' · '+from
      :result.kind===PAIRED_T?PAIRED_T_NAME+' · '+from
      :result.kind===TWO_SAMPLE_T?TWO_SAMPLE_T_NAME+' · '+from
      :result.kind===TORNADO?TORNADO_NAME+' · '+from
      :result.kind===BAR_CHART?'Bar Chart · '+from
      :result.kind===BOX_PLOT?'Box Plot · '+from:'Statistical profile · '+from);
    panel.setAttribute('aria-labelledby','pp-result-tab-'+active);
    const series=resultSeries(data);
    maximize.hidden=!series.length||!main.requestFullscreen;
    maximizeAction.hidden=maximize.hidden||result.kind===SCATTER_3D;
    resetSize.hidden=!series.length;
    inspect.hidden=!series.length&&!data?.result?.groups?.length&&!([SCATTERPLOT,QUANTILE_MODEL].includes(result.kind)&&data);
    formatAction.hidden=inspect.hidden;
    if(inspect.hidden&&!analysisEditor)inspector.hidden=true;
    else if(restoreInspector){
      restoreInspector=false;
      inspector.hidden=false;
      loadForm(result);
    }
    inspect.setAttribute('aria-expanded',String(!inspector.hidden&&!analysisEditor));
    policy.value=result.policy;
    const sourcePresent=latest.has(source.datasetId);
    refresh.disabled=!sourcePresent||!stale(result)||pending.has(active)||result.policy==='frozen';
    retry.hidden=Boolean(data)&&!pendingGroupPanels(result,data)||!sourcePresent||pending.has(active);
    status.textContent=pending.has(active)?'Preparing result…':!sourcePresent?'Source dataset is unavailable.':
      stale(result)?'The worksheet changed after this result was made. To update it, choose More result actions, then Refresh from current data.':chartUnavailable?chartErrorMessage(result):
      pendingGroupPanels(result,data)?'Updating details…':data?'':'This result has not loaded. Choose More result actions, then Retry loading result.';
    renderSummary(result,data);
    dockQuantileOptions();
    renderChart();
  }
  // A tab names the analysis and what it covers. The worksheet name is left out: the heading and tooltip have it.
  function tabLabel(result){
    const {title}=result,name=datasetNames.get(resultSource(result).datasetId);
    if(name&&title.startsWith(name+' · '))return title.slice(name.length+3);
    if(name&&title.endsWith(' · '+name))return title.slice(0,-name.length-3);
    return title;
  }
  // Column names, by worksheet. They load when repeated results need them to tell their columns apart.
  const columnNames=new Map();
  function repeats(){
    const results=[...documents.values()],repeated=results.filter(({title})=>results.filter(item=>item.title===title).length>1);
    if(!repeated.length)return new Map();
    for(const result of repeated){
      const {datasetId}=resultSource(result),version=latest.get(datasetId);
      if(!datasetId||version===undefined||columnNames.get(datasetId)?.version===version)continue;
      const entry={version,names:columnNames.get(datasetId)?.names??new Map()};
      columnNames.set(datasetId,entry);
      void Promise.resolve(api.metadata?.({datasetId,version})).then(source=>{
        if(!source||columnNames.get(datasetId)!==entry)return;
        entry.names=new Map(source.columns.map(({id,name})=>[id,name]));
        if(ready)render({body:false});
      }).catch(()=>{});
    }
    const names=new Map(repeated.flatMap(result=>[...(columnNames.get(resultSource(result).datasetId)?.names??[])]));
    return repeatNames(repeated,id=>names.get(id));
  }
  function render({body=true}={}){
    const focus=document.activeElement?.dataset?.result,focusRemove=document.activeElement?.dataset?.remove;
    const fromTabs=tablist.contains(document.activeElement);
    tablist.replaceChildren(tabOwner.root);navigator.replaceChildren();graphNavigator.replaceChildren();
    const counts={analyses:0,graphs:0},apart=repeats();
    const fullTitle=result=>result.title+(apart.has(result.id)?' · '+apart.get(result.id).label:'');
    for(const result of documents.values()){
      const {datasetId}=resultSource(result);
      const nav=button(fullTitle(result),()=>select(result.id));nav.dataset.result=result.id;
      if(datasetId)linkWorksheetColor(datasetId,nav);
      if(active===result.id)nav.setAttribute('aria-current','true');
      const analysis=isAdded(result)||isAnalysis(result);
      const discard=button('×',()=>removeResult(result.id));
      discard.className='pp-result-remove';discard.dataset.remove=result.id;
      discard.setAttribute('aria-label','Remove '+fullTitle(result));
      discard.title='Remove from project';
      const row=el('div');row.className='pp-result-item';
      row.append(nav,discard);
      (analysis?navigator:graphNavigator).append(row);
      counts[analysis?'analyses':'graphs']++;
    }
    showResultCounts(counts);
    const shortLabels=open.map(key=>tabLabel(documents.get(key)));
    // Tabs that would read the same show what differs, or their full titles when those differ.
    const tabLabels=open.map((key,index)=>!apart.has(key)&&shortLabels.filter(item=>item===shortLabels[index]).length>1?documents.get(key).title:shortLabels[index]);
    for(const [index,key] of open.entries()){
      const result=documents.get(key),name=tabLabels[index];
      const tab=button(name,()=>select(key)),difference=apart.get(key);
      if(difference){
        // The name can be cut short on a narrow tab. The difference is not.
        const start=el('span',name),end=el('span',' · '+difference.label);
        start.className='pp-tab-name';end.className='pp-tab-difference';
        tab.classList.add('pp-tab-repeated');tab.replaceChildren(start,end);
      }
      tab.title=result.title+(difference?'\n'+difference.details:'');
      tab.setAttribute('aria-label',fullTitle(result));
      tab.id='pp-result-tab-'+key;tab.dataset.result=key;tab.setAttribute('role','tab');
      tab.setAttribute('aria-selected',String(active===key));tab.setAttribute('aria-controls',panel.id);tab.setAttribute('aria-keyshortcuts','Delete');
      tab.tabIndex=active===key?0:-1;
      if(resultSource(result).datasetId)linkWorksheetColor(resultSource(result).datasetId,tab);
      const item=el('div');item.className='pp-result-tab-item';item.setAttribute('role','presentation');
      const dismiss=button('×',()=>closeTab(key));
      dismiss.setAttribute('aria-label','Close '+fullTitle(result)+' tab');
      dismiss.title='Close tab';
      item.append(tab,dismiss);
      tablist.append(item);
    }
    tabOwner.own([...tablist.querySelectorAll('[role=tab]')]);
    tablist.hidden=!open.length;
    // Scroll only the tab strip, so the open tab and its close button are never cut off.
    const current=tablist.querySelector('[aria-selected="true"]')?.parentElement;
    if(current)tablist.scrollLeft+=Math.max(0,current.getBoundingClientRect().right-tablist.getBoundingClientRect().right);
    filterNavigator();
    if(body)renderBody();
    if(focusRemove){
      [navigator,graphNavigator].flatMap(container=>[...container.querySelectorAll('[data-remove]')])
        .find(item=>item.dataset.remove===focusRemove)?.focus({preventScroll:true});
    }
    if(focus){
      const items=fromTabs?[tablist]:[navigator,graphNavigator];
      items.flatMap(container=>[...container.querySelectorAll('button')]).find(item=>item.dataset.result===focus)?.focus({preventScroll:true});
    }
  }
  tablist.addEventListener('keydown',event=>{
    const tabs=[...tablist.querySelectorAll('[role=tab]')],index=tabs.indexOf(event.target);
    const key=event.key;
    if(index<0||!['ArrowLeft','ArrowRight','Home','End','Delete'].includes(key))return;
    event.preventDefault();
    if(key==='Delete'){closeTab(event.target.dataset.result);return;}
    const next=key==='Home'?0:key==='End'?tabs.length-1:(index+(key==='ArrowLeft'?-1:1)+tabs.length)%tabs.length;
    tabs[next].focus();
  });
  function select(key,focus=true){
    if(!ready||!documents.has(key))return;
    restoreInspector=false;
    cancelGraphEdit();
    exitAnalysisEditor(false);
    clearExport();
    dialog.dismiss({cancel:true,restoreFocus:false});inspector.hidden=true;groupControls.allGroups();hover.suspend();
    if(!open.includes(key))open.push(key);
    active=key;reveal();render();changed();
    if(focus)document.getElementById('pp-result-tab-'+key)?.focus();
    if(!cached.has(key)||pendingGroupPanels(documents.get(key),cached.get(key)))void refreshResult(key,false);
    queueLive();
  }
  const removed=createRemovedResults({document,hosts:removedHosts??Object.fromEntries(['group','heading','list','notice'].map(key=>[key,el('div')])),restore(entry){
    const {result,data,index,tab}=entry;
    if(!ready)return 'The project is not open.';
    if(documents.size>=MAX_RESULTS)return 'A project holds up to '+MAX_RESULTS+' results. Remove one before you restore another.';
    if(isAdded(result)){const answer=added.restore(result.id);if(answer!==true)return answer;}
    const saved=[...documents];saved.splice(index,0,[result.id,result]);
    documents.clear();for(const [id,item] of saved)documents.set(id,item);
    if(data)cached.set(result.id,data);
    if(tab>=0)open.splice(Math.min(tab,open.length),0,result.id);
    changed();select(result.id);
    return true;
  }});
  // Closing a tab keeps the result in the project. Removing takes it out of the project, tab included, until it is undone.
  function removeResult(key){
    const result=documents.get(key);
    if(!ready||!result)return;
    if(isAdded(result)){const answer=added.remove(key);if(answer!==true){status.textContent=answer;return;}}
    const difference=repeats().get(key);
    const entry={title:result.title+(difference?' · '+difference.label:''),result,data:cached.get(key),index:[...documents.keys()].indexOf(key),tab:open.indexOf(key)};
    const names=()=>[...new Set([navigator,graphNavigator])].flatMap(host=>[...host.querySelectorAll('[data-result]')]);
    const fromList=document.activeElement?.dataset?.remove===key;
    const index=names().findIndex(item=>item.dataset.result===key);
    cancel(key);documents.delete(key);cached.delete(key);
    if(open.includes(key))closeTab(key);
    else{render();changed();}
    removed.add(entry,MAX_RESULTS);
    if(!fromList)return;
    const left=names().filter(item=>!item.closest('[hidden]'));
    const next=left[Math.min(index,left.length-1)];
    if(next)next.focus();else focusFallback();
  }
  function closeTab(key){
    const index=open.indexOf(key);
    if(index<0)return;
    cancel(key);open.splice(index,1);
    const kind=documents.get(key)?.kind;
    if(kind===SCATTERPLOT||worksheetPlotSetups.has(kind))cached.delete(key);
    if(active===key){
      cancelGraphEdit();
      exitAnalysisEditor(false);
      hover.suspend();
      clearExport();
      active=open[Math.min(index,open.length-1)]??null;
      inspector.hidden=true;
    }
    if(!active)reveal(false);
    render();changed();
    if(active&&(!cached.has(active)||pendingGroupPanels(documents.get(active),cached.get(active))))void refreshResult(active,false);
    const next=active?document.getElementById('pp-result-tab-'+active):navigator.querySelector('button')??graphNavigator.querySelector('button');
    if(next&&!next.closest('[hidden]'))next.focus();else focusFallback();
  }
  async function refreshResult(key,useLatest){
    const result=documents.get(key);
    if(!ready||!result||isAdded(result)||pending.has(key)||active===key&&(graphEdit||analysisEditor?.plotSetup&&useLatest))return;
    const source=resultSource(result),version=useLatest?latest.get(source.datasetId):source.version;
    if(result.kind===PROBABILITY_DISTRIBUTIONS){
      if(active!==key)return;
      if(useLatest&&source.datasetId&&version&&version!==source.version){
        openProbability(result,{publish:true,request:{...result.request,source:{...source,version}}});
      }else if(!useLatest&&probabilityKey!==key){openProbability(result);}
      else if(!useLatest&&!probabilityHost.hidden&&retry.hidden===false){probabilityRequest=null;openProbability(result);}
      return;
    }
    if(!version||!latest.has(source.datasetId))return;
    const histogram=result.kind===REFERENCE_HISTOGRAM;
    const scatter=result.kind===SCATTERPLOT;
    const distribution=worksheetPlotSetups.has(result.kind);
    const request=histogram||scatter||distribution?{...result.request,source:{...source,version}}:{...result.request,version};
    const controller=new AbortController();pending.set(key,controller);
    if(active===key)renderBody();
    let reloadPanels=false;
    try{
      const options={signal:controller.signal,...(scatter?scatterGroupComputation(result):{})};
      const data=scatter?await computeScatter(api,request,options):histogram||distribution?await api.statisticalComputation(request,options):await api.statisticalProfile(request,options);
      if(pending.get(key)!==controller)return;
      if(useLatest&&latest.get(source.datasetId)!==version)return;
      if(histogram){
        result.snapshot=normalizeHistogramSnapshot(data,request);
        if(result.histogramView)result.histogramView=currentHistogramView(result.histogramView,histogramGroups(result.snapshot),request.options.display);
      }
      else if(scatter){
        const previous=cached.get(key);
        if(previous&&result.title===scatterTitle(previous,result.request))result.title=scatterTitle(data,request);
        if(result.scatterGroupView)result.scatterGroupView=currentHistogramView(result.scatterGroupView,scatterGroups(data),'overlay');
      }
      else if(!distribution&&(data.datasetId!==source.datasetId||data.version!==version))return;
      result.request=request;cached.set(key,histogram?result.snapshot:data);
      reloadPanels=scatter&&pendingGroupPanels(result,data);
      // A live result works itself out again when the project opens, so its refresh is nothing new to save.
      if(useLatest&&result.policy!=='live')changed();
    }catch(error){
      if(active===key&&pending.get(key)===controller){
        pending.delete(key);renderBody();status.textContent='Result could not refresh. '+(error.message??'Try again.');
      }
    }finally{
      if(pending.get(key)===controller){
        pending.delete(key);render();
        if(reloadPanels&&active===key)void refreshResult(key,false);
        if(useLatest&&latest.get(source.datasetId)!==version)queueLive();
      }
    }
  }
  function queueLive(){
    document.defaultView.clearTimeout(timer);
    if(!ready)return;
    timer=document.defaultView.setTimeout(()=>{
      for(const key of open){
        const result=documents.get(key);
        if(result?.policy==='live'&&stale(result))void refreshResult(key,true);
      }
    },150);
  }
  function resetWorkspace(){
    cancelGraphEdit();
    exitAnalysisEditor(false);
    hover.suspend();hover.load(false,null,undefined);
    clearExport();
    for(const key of pending.keys())cancel(key);
    dismissProbability();added?.open(null);removed.clear();documents.clear();cached.clear();latest.clear();datasetNames.clear();open=[];active=null;inspector.hidden=true;loadedGraph=null;themeTicket++;
    keepInspector.checked=false;restoreInspector=false;
    quantileTemplates=[];
    resize.value='272';layout.style.removeProperty('--pp-result-inspector-width');
    customThemes.clear();saved.replaceChildren(new document.defaultView.Option('Choose a saved theme',''));
    form.reset();heading.textContent='';provenance.textContent='';status.textContent='';editStatus.textContent='';
    document.defaultView.clearTimeout(timer);
    dialog.dismiss({restoreFocus:false});render();
  }
  watchPageColors(document,recolor);
  return {
    show(allowed){ready=allowed;if(!allowed)resetWorkspace();},
    visible(show){visible=show;if(!show){cancelGraphEdit();exitAnalysisEditor(false);dialog.dismiss({cancel:true,restoreFocus:false});inspector.hidden=true;hover.suspend();}renderBody();},
    datasets(workspace){
      latest.clear();datasetNames.clear();
      for(const item of workspace?.datasets??[]){latest.set(item.id,item.version);datasetNames.set(item.id,item.name);if(item.filters)filters.set(item.id,item.filters);else filters.delete(item.id);}
      for(const [key,result] of documents){
        if(resultSource(result).datasetId&&!latest.has(resultSource(result).datasetId)){
          if(!workspace)continue;
          cancel(key);cached.delete(key);documents.delete(key);open=open.filter(id=>id!==key);if(active===key)active=null;
          changed();
        }
      }
      if(workspace)added?.keep([...latest.keys()]);
      if(workspace)removed.keep(({result})=>!resultSource(result).datasetId||latest.has(resultSource(result).datasetId));
      if(active&&(!cached.has(active)||pendingGroupPanels(documents.get(active),cached.get(active)))&&
         latest.has(resultSource(documents.get(active)).datasetId))void refreshResult(active,false);
      render();queueLive();
    },
    record(request,data,title,key,kind='profile'){
      if(!ready)return null;
      const existing=documents.get(key);
      if(key&&(!existing||existing.kind!==kind))return null;
      if(!existing&&documents.size>=MAX_RESULTS)return null;
      const histogram=kind===REFERENCE_HISTOGRAM;
      const normalized=kind===PROBABILITY_DISTRIBUTIONS?normalizeProbabilityResult(request):histogram?normalizeHistogramRequest(request):kind===SCATTERPLOT?normalizeScatterRequest(request):worksheetPlotSetups.has(kind)?normalizeStatisticalRequest(request):structuredClone(request);
      const snapshot=histogram?normalizeHistogramSnapshot(data,normalized):null;
      let comboView=kind===BOX_HISTOGRAM?existing?.histogramView:null;
      if(comboView&&!usesGroupPanels(comboView.mode)&&existing.request.options.histogram.display!==normalized.options.histogram.display){
        comboView={...comboView,mode:normalized.options.histogram.display};
      }
      const id=existing?.id??document.defaultView.crypto.randomUUID();
      const panelSizes=kind===TIME_SERIES&&existing?.timeSeriesView?timeSeriesSizes(existing.timeSeriesView,cached.get(id)):null;
      cancel(id);
      documents.set(id,{id,title:title.slice(0,120),kind,request:normalized,...(snapshot?{snapshot}:{}),
        policy:existing?.policy??(kind===QUANTILE_MODEL||kind===OPTIMIZER?'frozen':kind===FACTORIAL||kind===MIXTURE||kind===TAGUCHI||kind===OPTIMAL?'manual':'live'),graph:existing?.graph??defaultGraphOptions(),
        ...(snapshot?.result.groups&&existing?.histogramView?{histogramView:currentHistogramView(existing.histogramView,histogramGroups(snapshot),normalized.options.display)}:{}),
        ...(comboView?{histogramView:comboView}:{}),
        ...(existing?.quantileDashboard?{quantileDashboard:existing.quantileDashboard}:{}),
        ...(panelSizes?.sizes?{timeSeriesView:panelSizes}:{}),
        ...(existing?.showDataSummary?{showDataSummary:true}:{})});
      cached.set(id,snapshot??data);changed();render();return id;
    },
    select,
    dismissPlotSetup(){
      if(analysisEditor?.plotSetup)closeAnalysisEditor();
    },
    completePlotEdit(id){
      if(id!==active||!analysisEditor?.plotSetup)return false;
      exitAnalysisEditor();
      if(!inspector.hidden)loadForm(documents.get(id),false);
      status.textContent='Analysis changes applied.';
      edit.focus();
      queueLive();
      return true;
    },
    canEdit(id,request){return ready&&documents.get(id)?.request===request;},
    optimizerFits(dataset){
      return [...documents.values()].flatMap(result=>{
        const source=resultSource(result);
        if(source.datasetId!==dataset.id||source.version!==dataset.version||source.datasetSchemaVersion!==dataset.schemaVersion)return [];
        const model=optimizerFit(result);
        if(!model)return [];
        const fit=cached.get(result.id)?.result;
        const values=(fit?.diagnostics??fit?.residuals??[]).map(row=>row.observed??row.value).filter(Number.isFinite);
        return [{model,range:values.length?[Math.min(...values),Math.max(...values)]:null}];
      });
    },
    references(datasetId){return [...documents.values()].some(item=>resultSource(item).datasetId===datasetId);},
    capture(layout){
      capturingProbability=true;
      try{if(probabilityKey!==null)probabilityView?.capture();}finally{capturingProbability=false;}
      const saved=[...documents.values()];
      let schemaVersion=RESULT_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===BOX_PLOT&&(item.graph.formatting?.boxStyle||usesExpandedBoxPlotGroups(item.request.options))))
        schemaVersion=EXPANDED_BOX_PLOT_WORKSPACE_VERSION;
      else if(saved.some(item=>item.kind===BOX_PLOT))schemaVersion=BOX_PLOT_WORKSPACE_VERSION;
      else if(saved.some(item=>item.kind===REFERENCE_HISTOGRAM&&usesAdditionalHistogramScale(item.request.options.scale)))schemaVersion=HISTOGRAM_SCALE_WORKSPACE_VERSION;
      else if(saved.some(item=>item.kind===SCATTERPLOT&&item.request.options.scatterTrio))schemaVersion=SCATTER_TRIO_WORKSPACE_VERSION;
      else if(saved.some(item=>item.kind===REFERENCE_HISTOGRAM&&Object.hasOwn(item,'showDataSummary')))schemaVersion=HISTOGRAM_SUMMARY_WORKSPACE_VERSION;
      else if(saved.some(item=>item.kind===SCATTERPLOT&&usesScatterFitPresentation(item.request.options)))schemaVersion=SCATTER_FIT_WORKSPACE_VERSION;
      else if(saved.some(item=>item.kind===REFERENCE_HISTOGRAM&&item.request.options.fit))schemaVersion=HISTOGRAM_FIT_WORKSPACE_VERSION;
      else if(saved.some(item=>hasAdvancedGroupSettings(item.scatterGroupView)||hasAdvancedGroupSettings(item.histogramView)||
        item.snapshot?.result.groups?.some(group=>Object.hasOwn(group,'normal'))))schemaVersion=GROUP_APPEARANCE_WORKSPACE_VERSION;
      else if(saved.some(item=>item.scatterGroupView))schemaVersion=SCATTER_PANELS_WORKSPACE_VERSION;
      else if(saved.some(item=>item.histogramView||item.snapshot?.result.groups?.some(group=>group.key)))schemaVersion=HISTOGRAM_PANELS_WORKSPACE_VERSION;
      else if(saved.some(item=>item.kind===REFERENCE_HISTOGRAM&&(item.request.options.grouping||item.request.options.scale)))
        schemaVersion=GROUPED_HISTOGRAM_WORKSPACE_VERSION;
      else if(saved.some(item=>item.kind===SCATTERPLOT&&item.request.options.marginalPlot))schemaVersion=MARGINAL_LAYERS_WORKSPACE_VERSION;
      else if(layout.worksheetTabColors?.length)schemaVersion=WORKSHEET_TAB_COLORS_VERSION;
      else if(layout.resultsCollapsed||saved.some(item=>item.kind===SCATTERPLOT&&Object.hasOwn(item,'showDataSummary')))schemaVersion=RESULT_VIEW_PREFERENCES_VERSION;
      else if(saved.some(item=>item.kind===SCATTERPLOT&&(item.graph.formatting?.scatterStyle||item.graph.formatting?.presentation||
        usesScatterDesign(item.request))))schemaVersion=SCATTER_DESIGN_WORKSPACE_VERSION;
      else if(saved.some(item=>item.graph.formatting?.guides?.length))schemaVersion=GUIDE_RESULT_WORKSPACE_VERSION;
      else if(saved.some(item=>item.kind===SCATTERPLOT&&item.request.options.marginals))schemaVersion=MARGINAL_RESULT_WORKSPACE_VERSION;
      else if(saved.some(item=>item.kind===SCATTERPLOT))schemaVersion=SCATTER_RESULT_WORKSPACE_VERSION;
      else if(saved.some(item=>item.graph.formatting))schemaVersion=FORMATTED_RESULT_WORKSPACE_VERSION;
      else if(saved.some(item=>item.kind===REFERENCE_HISTOGRAM))schemaVersion=SNAPSHOT_RESULT_WORKSPACE_VERSION;
      if(saved.some(item=>item.graph.formatting?.histogramAppearance||item.graph.formatting?.histogramXReference||
        (item.kind===REFERENCE_HISTOGRAM&&item.graph.formatting?.guides?.length)||hasHistogramGroupAppearance(item.histogramView)))
        schemaVersion=HISTOGRAM_APPEARANCE_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===VIOLIN_PLOT))schemaVersion=VIOLIN_PLOT_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===BOX_VIOLIN))schemaVersion=BOX_VIOLIN_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===DENSITY_PLOT))schemaVersion=DENSITY_PLOT_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===CORRELATION_HEATMAP))schemaVersion=CORRELATION_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===SCATTER_MATRIX))schemaVersion=SCATTER_MATRIX_WORKSPACE_VERSION;
      if(saved.some(item=>isDistributionPlot(item.kind)))schemaVersion=DISTRIBUTION_WORKSPACE_VERSION;
      if(saved.some(item=>item.request.options?.regression))schemaVersion=SIMPLE_REGRESSION_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===BAR_CHART))schemaVersion=BAR_CHART_WORKSPACE_VERSION;
      if(saved.some(item=>item.graph.formatting?.chartSize||item.graph.formatting?.axisBounds||item.graph.formatting?.adaptive))schemaVersion=CHART_SIZE_WORKSPACE_VERSION;
      if(keepInspector.checked)schemaVersion=INSPECTOR_PREFERENCE_VERSION;
      if(saved.some(item=>item.kind===RAINCLOUD))schemaVersion=RAINCLOUD_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===PARETO))schemaVersion=PARETO_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===SCATTER_3D))schemaVersion=SCATTER_3D_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===PROBABILITY_DISTRIBUTIONS))schemaVersion=PROBABILITY_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===DISTRIBUTION_FIT_COMPARISON))schemaVersion=DISTRIBUTION_FIT_COMPARISON_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===BOX_HISTOGRAM))schemaVersion=BOX_HISTOGRAM_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===CAPABILITY))schemaVersion=CAPABILITY_WORKSPACE_VERSION;
      if(saved.some(item=>item.request.options?.regression?.dashboard==='residual360'))schemaVersion=RESIDUAL360_WORKSPACE_VERSION;
      if(saved.some(item=>item.request.options?.quantileRegression))schemaVersion=QUANTILE_REGRESSION_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===QUANTILE_MODEL))schemaVersion=QUANTILE_MODEL_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===QUANTILE_MODEL&&item.request.options.inference))schemaVersion=QUANTILE_INFERENCE_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===QUANTILE_MODEL&&item.request.options.validation))schemaVersion=QUANTILE_VALIDATION_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===QUANTILE_MODEL&&item.request.options.scenarios))schemaVersion=QUANTILE_SCENARIO_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===QUANTILE_MODEL&&item.quantileDashboard))schemaVersion=QUANTILE_DASHBOARD_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===QUANTILE_MODEL&&item.quantileDashboard?.appearance))schemaVersion=QUANTILE_APPEARANCE_WORKSPACE_VERSION;
      if(quantileTemplates.length||saved.some(item=>item.kind===QUANTILE_MODEL&&item.quantileDashboard&&
        ['panelStyles','linkedRows','linkedZoom','selectedRowId','zoomRange'].some(key=>Object.hasOwn(item.quantileDashboard,key))))
        schemaVersion=QUANTILE_PRESENTATION_WORKSPACE_VERSION;
      if(quantileTemplates.some(({view})=>hasQuantileDashboardSettings(view))||
        saved.some(({quantileDashboard})=>hasQuantileDashboardSettings(quantileDashboard)))
        schemaVersion=QUANTILE_DASHBOARD_SETTINGS_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===CORRELATION_BUBBLE_MATRIX))schemaVersion=CORRELATION_BUBBLE_WORKSPACE_VERSION;
      if(saved.some(item=>item.request.options?.fusion))schemaVersion=FUSION_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===IMR))schemaVersion=IMR_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===XBAR_R))schemaVersion=XBAR_R_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===XBAR_S))schemaVersion=XBAR_S_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===C_CHART))schemaVersion=C_CHART_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===U_CHART))schemaVersion=U_CHART_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===P_CHART))schemaVersion=P_CHART_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===NP_CHART))schemaVersion=NP_CHART_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===TIME_SERIES))schemaVersion=TIME_SERIES_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===GPM))schemaVersion=GPM_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===TORNADO))schemaVersion=TORNADO_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===TWO_SAMPLE_T))schemaVersion=TWO_SAMPLE_T_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===PAIRED_T))schemaVersion=PAIRED_T_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===ONE_SAMPLE_T))schemaVersion=ONE_SAMPLE_T_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===MEDIAN_R))schemaVersion=MEDIAN_R_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===ONE_WAY_ANOVA))schemaVersion=ONE_WAY_ANOVA_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===RUN_CHART))schemaVersion=RUN_CHART_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===TWO_WAY_ANOVA))schemaVersion=TWO_WAY_ANOVA_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===FACTORIAL))schemaVersion=FACTORIAL_EXTENDED_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===FACTORIAL&&item.request.options.responseMode))schemaVersion=FACTORIAL_RESPONSE_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===FACTORIAL&&item.request.options.splitPlot))schemaVersion=SPLIT_PLOT_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===FACTORIAL&&item.request.options.family==='response-surface'))schemaVersion=RESPONSE_SURFACE_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===MIXTURE))schemaVersion=MIXTURE_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===TAGUCHI))schemaVersion=TAGUCHI_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===OPTIMAL))schemaVersion=OPTIMAL_WORKSPACE_VERSION;
      if(saved.some(item=>item.kind===OPTIMIZER))schemaVersion=OPTIMIZER_WORKSPACE_VERSION;
      const captured=structuredClone({schemaVersion,layout:{...layout,inspector:Number(resize.value),
        ...(keepInspector.checked?{openInspector:true}:{}),...(quantileTemplates.length?{quantileTemplates}:{})},documents:saved,open,active});
      return added?added.addTo(captured):captured;
    },
    restore(saved){
      resetWorkspace();
      for(const result of saved?.documents??[]){
        const restored=structuredClone(result);
        documents.set(restored.id,restored);
        if(restored.kind===REFERENCE_HISTOGRAM)cached.set(restored.id,restored.snapshot);
      }
      added?.open(saved);
      for(const result of added?.documents()??[])documents.set(result.id,result);
      open=[...(saved?.open??[])];
      active=saved?.active??null;
      quantileTemplates=saved?.layout?.quantileTemplates??[];
      keepInspector.checked=saved?.layout?.openInspector===true;
      restoreInspector=keepInspector.checked;
      if(saved?.layout?.inspector){
        resize.value=String(saved.layout.inspector);layout.style.setProperty('--pp-result-inspector-width',resize.value+'px');
      }
      if(active)reveal(true,{expand:false});else reveal(false);
      render();
      if(active&&visible)document.getElementById('pp-result-tab-'+active)?.focus({preventScroll:true});
    }
  };
}
