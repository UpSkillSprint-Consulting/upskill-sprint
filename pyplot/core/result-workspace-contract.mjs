import {RUN_CHART} from './run-chart.mjs';
import {DISTRIBUTION_FIT_COMPARISON} from './distribution-plot-kinds.mjs';
import {PROBABILITY_DISTRIBUTIONS,PROBABILITY_WORKSPACE_VERSION,normalizeProbabilityResult} from './probability-result-contract.mjs';
import {BOX_VIOLIN} from './boxviolin.mjs';
import {BOX_HISTOGRAM} from './box-histogram.mjs';
import {SCATTER_3D} from './scatter-3d.mjs';
import {PARETO} from './pareto.mjs';
import {RAINCLOUD} from './raincloud.mjs';
import {VIOLIN_PLOT} from './violin-plot.mjs';
import {GPM} from './generalized-scatter-matrix.mjs';
import {SCATTER_MATRIX} from './scatter-matrix.mjs';
import {MEDIAN_R,XBAR_R,XBAR_S} from './xbar-r.mjs';
import {C_CHART,NP_CHART,P_CHART,U_CHART} from './c-chart.mjs';
import {IMR} from './imr.mjs';
import {CAPABILITY} from './capability.mjs';
import {MULTIVARIABLE_QUANTILE_METHOD,QUANTILE_MODEL} from './quantile-model-design.mjs';
import {hasQuantileDashboardSettings,normalizeQuantileDashboard,normalizeQuantileTemplates} from './quantile-dashboard-options.mjs';
import {CORRELATION_BUBBLE_MATRIX,isCorrelationMatrix} from './correlation-heatmap.mjs';
import {DENSITY_PLOT,densityGroupingRequest} from './density-plot.mjs';
import {TIME_SERIES,normalizeTimeSeriesView} from './time-series.mjs';
import {TORNADO} from './tornado.mjs';
import {TWO_WAY_ANOVA} from './two-way-anova.mjs';
import {MIXTURE} from './doe-mixture-design.mjs';
import {TAGUCHI} from './doe-taguchi-design.mjs';
import {OPTIMAL} from './doe-optimal.mjs';
import {OPTIMIZER} from './doe-optimizer.mjs';
import {FACTORIAL} from './doe-design.mjs';
import {ONE_WAY_ANOVA} from './one-way-anova.mjs';
import {ONE_SAMPLE_T} from './one-sample-t.mjs';
import {PAIRED_T} from './paired-t.mjs';
import {TWO_SAMPLE_T} from './two-sample-t.mjs';
import {BAR_CHART} from './bar-chart.mjs';
import {distributionGroupingRequest,isDistributionPlot} from './distribution-plot.mjs';
import {BOX_PLOT,usesExpandedBoxPlotGroups} from './boxplot.mjs';
import {normalizeStatisticalRequest} from './statistical-computation.mjs';
import {DataError} from './data-error.mjs';
import {DEFAULT_WORKSPACE_LIMITS} from './dataset.mjs';
import {WORKSHEET_TAB_COLORS} from './worksheet-tab-colors.mjs';
import {checkFields} from './validation-policy.mjs';
import {normalizeGraphOptions} from './plot-formatting.mjs';
import {REFERENCE_HISTOGRAM,normalizeHistogramRequest,normalizeHistogramSnapshot} from './reference-histogram.mjs';
import {hasAdvancedGroupSettings,hasHistogramGroupAppearance,histogramGroups,normalizeGroupView,normalizeHistogramView} from './result-group-options.mjs';
import {SCATTERPLOT,normalizeScatterRequest,usesScatterDesign} from './scatterplot.mjs';
import {usesScatterFitPresentation} from './scatter-fit-intervals.mjs';
import {usesAdditionalHistogramScale} from './histogram-scale.mjs';

export const RESULT_WORKSPACE_VERSION=1;
export const SNAPSHOT_RESULT_WORKSPACE_VERSION=2;
export const FORMATTED_RESULT_WORKSPACE_VERSION=3;
export const SCATTER_RESULT_WORKSPACE_VERSION=4;
export const MARGINAL_RESULT_WORKSPACE_VERSION=5;
export const GUIDE_RESULT_WORKSPACE_VERSION=6;
export const SCATTER_DESIGN_WORKSPACE_VERSION=7;
export const RESULT_VIEW_PREFERENCES_VERSION=8;
export const WORKSHEET_TAB_COLORS_VERSION=9;
export const MARGINAL_LAYERS_WORKSPACE_VERSION=10;
export const GROUPED_HISTOGRAM_WORKSPACE_VERSION=11;
export const HISTOGRAM_PANELS_WORKSPACE_VERSION=12;
export const SCATTER_PANELS_WORKSPACE_VERSION=13;
export const GROUP_APPEARANCE_WORKSPACE_VERSION=14;
export const HISTOGRAM_FIT_WORKSPACE_VERSION=15;
export const SCATTER_FIT_WORKSPACE_VERSION=16;
export const HISTOGRAM_SUMMARY_WORKSPACE_VERSION=17;
export const SCATTER_TRIO_WORKSPACE_VERSION=18;
export const HISTOGRAM_APPEARANCE_WORKSPACE_VERSION=23;
export const HISTOGRAM_SCALE_WORKSPACE_VERSION=19;
export const BOX_PLOT_WORKSPACE_VERSION=20;
export const EXPANDED_BOX_PLOT_WORKSPACE_VERSION=21;
export const VIOLIN_PLOT_WORKSPACE_VERSION=24;
export const BOX_VIOLIN_WORKSPACE_VERSION=25;
export const DENSITY_PLOT_WORKSPACE_VERSION=26;
export const CORRELATION_WORKSPACE_VERSION=27;
export const SCATTER_MATRIX_WORKSPACE_VERSION=28;
export const DISTRIBUTION_WORKSPACE_VERSION=29;
export const SIMPLE_REGRESSION_WORKSPACE_VERSION=30;
export const BAR_CHART_WORKSPACE_VERSION=31;
export const CHART_SIZE_WORKSPACE_VERSION=32;
export const INSPECTOR_PREFERENCE_VERSION=33;
export const RAINCLOUD_WORKSPACE_VERSION=34;
export const PARETO_WORKSPACE_VERSION=35;
export const SCATTER_3D_WORKSPACE_VERSION=36;
export const DISTRIBUTION_FIT_COMPARISON_WORKSPACE_VERSION=38;
export const BOX_HISTOGRAM_WORKSPACE_VERSION=39;
export const CAPABILITY_WORKSPACE_VERSION=40;
export const RESIDUAL360_WORKSPACE_VERSION=41;
export const QUANTILE_REGRESSION_WORKSPACE_VERSION=42;
export const QUANTILE_MODEL_WORKSPACE_VERSION=43;
export const QUANTILE_INFERENCE_WORKSPACE_VERSION=44;
export const QUANTILE_VALIDATION_WORKSPACE_VERSION=45;
export const QUANTILE_SCENARIO_WORKSPACE_VERSION=46;
export const QUANTILE_DASHBOARD_WORKSPACE_VERSION=47;
export const QUANTILE_APPEARANCE_WORKSPACE_VERSION=48;
export const QUANTILE_PRESENTATION_WORKSPACE_VERSION=49;
export const QUANTILE_DASHBOARD_SETTINGS_WORKSPACE_VERSION=50;
export const CORRELATION_BUBBLE_WORKSPACE_VERSION=51;
export const FUSION_WORKSPACE_VERSION=52;
export const IMR_WORKSPACE_VERSION=53;
export const XBAR_R_WORKSPACE_VERSION=54;
export const XBAR_S_WORKSPACE_VERSION=55;
export const C_CHART_WORKSPACE_VERSION=56;
const INITIAL_U_CHART_WORKSPACE_VERSION=57;
export const U_CHART_WORKSPACE_VERSION=58;
export const P_CHART_WORKSPACE_VERSION=59;
export const NP_CHART_WORKSPACE_VERSION=60;
export const TIME_SERIES_WORKSPACE_VERSION=61;
export const GPM_WORKSPACE_VERSION=62;
export const TORNADO_WORKSPACE_VERSION=63;
export const TWO_SAMPLE_T_WORKSPACE_VERSION=64;
export const PAIRED_T_WORKSPACE_VERSION=65;
export const ONE_SAMPLE_T_WORKSPACE_VERSION=66;
export const MEDIAN_R_WORKSPACE_VERSION=67;
export const ONE_WAY_ANOVA_WORKSPACE_VERSION=68;
export const RUN_CHART_WORKSPACE_VERSION=69;
export const TWO_WAY_ANOVA_WORKSPACE_VERSION=70;
export const FACTORIAL_WORKSPACE_VERSION=71;
export const FACTORIAL_EXTENDED_WORKSPACE_VERSION=72;
export const FACTORIAL_RESPONSE_WORKSPACE_VERSION=73;
export const SPLIT_PLOT_WORKSPACE_VERSION=74;
export const RESPONSE_SURFACE_WORKSPACE_VERSION=75;
export const MIXTURE_WORKSPACE_VERSION=76;
export const TAGUCHI_WORKSPACE_VERSION=77;
export const OPTIMAL_WORKSPACE_VERSION=78;
export const OPTIMIZER_WORKSPACE_VERSION=79;
/** Only for projects that hold ML results or a record of final tests. Every other project keeps the version it had. */
export const ML_RESULTS_WORKSPACE_VERSION=80;
export const MAX_RESULTS=12;
let addition=null;
/**
 * Adds the one result kind that this release does not know by itself. Nothing in the live site calls it, so the live site refuses such a
 * project with a clear message and changes nothing. The definition holds `kind` and the functions used here and in workspace-persistence.mjs.
 */
export function addResultKind(definition){
  if(addition)throw new DataError('INVALID_OPERATION','A result kind was already added');
  addition=Object.freeze({...definition});
}
export const resultAddition=()=>addition;
const invalid=()=>{throw new DataError('INVALID_RESULT_CONFIGURATION','Saved results or workspace layout cannot be restored.');};
const fields=(input,keys)=>checkFields(input,keys,'INVALID_RESULT_CONFIGURATION');
const id=value=>typeof value==='string'&&/^[a-z0-9-]{1,64}$/i.test(value);
const integer=(value,min,max)=>Number.isInteger(value)&&value>=min&&value<=max;

export const supportsDataSummary=kind=>kind===GPM||kind===TIME_SERIES||kind===SCATTERPLOT||kind===REFERENCE_HISTOGRAM||kind===BOX_PLOT||kind===VIOLIN_PLOT||kind===BOX_VIOLIN||kind===BOX_HISTOGRAM||kind===RAINCLOUD||isCorrelationMatrix(kind)||kind===SCATTER_MATRIX||kind===DENSITY_PLOT||kind===BAR_CHART||kind===TORNADO||kind===PARETO||kind===SCATTER_3D||isDistributionPlot(kind);

export function resultSource(result) {
  return result.kind==='profile'?result.request:result.request.source??{};
}

export function normalizeResultWorkspace(input,validateRequest=()=>{},validateHistogram=()=>{},validateScatter=()=>{},validateBox=()=>{},validateProbability=()=>{}) {
  const withAddition=input?.schemaVersion===ML_RESULTS_WORKSPACE_VERSION;
  if(withAddition&&!addition)throw new DataError('UNSUPPORTED_WORKSPACE_VERSION','This project holds ML Studio results, which this version of PyPlot cannot open. The saved project was not changed.');
  fields(input,['schemaVersion','documents','open','active','layout',...(withAddition?['ledger','ledgerIncomplete']:[])]);
  if(!withAddition&&![OPTIMIZER_WORKSPACE_VERSION,OPTIMAL_WORKSPACE_VERSION,TAGUCHI_WORKSPACE_VERSION,MIXTURE_WORKSPACE_VERSION,RESPONSE_SURFACE_WORKSPACE_VERSION,SPLIT_PLOT_WORKSPACE_VERSION,FACTORIAL_RESPONSE_WORKSPACE_VERSION,FACTORIAL_EXTENDED_WORKSPACE_VERSION,FACTORIAL_WORKSPACE_VERSION,TWO_WAY_ANOVA_WORKSPACE_VERSION,RUN_CHART_WORKSPACE_VERSION,ONE_WAY_ANOVA_WORKSPACE_VERSION,MEDIAN_R_WORKSPACE_VERSION,ONE_SAMPLE_T_WORKSPACE_VERSION,PAIRED_T_WORKSPACE_VERSION,TWO_SAMPLE_T_WORKSPACE_VERSION,TORNADO_WORKSPACE_VERSION,GPM_WORKSPACE_VERSION,TIME_SERIES_WORKSPACE_VERSION,NP_CHART_WORKSPACE_VERSION,P_CHART_WORKSPACE_VERSION,U_CHART_WORKSPACE_VERSION,INITIAL_U_CHART_WORKSPACE_VERSION,C_CHART_WORKSPACE_VERSION,XBAR_S_WORKSPACE_VERSION,XBAR_R_WORKSPACE_VERSION,IMR_WORKSPACE_VERSION,FUSION_WORKSPACE_VERSION,CORRELATION_BUBBLE_WORKSPACE_VERSION,QUANTILE_DASHBOARD_SETTINGS_WORKSPACE_VERSION,QUANTILE_PRESENTATION_WORKSPACE_VERSION,QUANTILE_APPEARANCE_WORKSPACE_VERSION,QUANTILE_DASHBOARD_WORKSPACE_VERSION,QUANTILE_SCENARIO_WORKSPACE_VERSION,QUANTILE_VALIDATION_WORKSPACE_VERSION,QUANTILE_INFERENCE_WORKSPACE_VERSION,QUANTILE_MODEL_WORKSPACE_VERSION,QUANTILE_REGRESSION_WORKSPACE_VERSION,RESIDUAL360_WORKSPACE_VERSION,CAPABILITY_WORKSPACE_VERSION,BOX_HISTOGRAM_WORKSPACE_VERSION,DISTRIBUTION_FIT_COMPARISON_WORKSPACE_VERSION,PROBABILITY_WORKSPACE_VERSION,SCATTER_3D_WORKSPACE_VERSION,PARETO_WORKSPACE_VERSION,RAINCLOUD_WORKSPACE_VERSION,RESULT_WORKSPACE_VERSION,SNAPSHOT_RESULT_WORKSPACE_VERSION,FORMATTED_RESULT_WORKSPACE_VERSION,SCATTER_RESULT_WORKSPACE_VERSION,
       MARGINAL_RESULT_WORKSPACE_VERSION,GUIDE_RESULT_WORKSPACE_VERSION,SCATTER_DESIGN_WORKSPACE_VERSION,RESULT_VIEW_PREFERENCES_VERSION,WORKSHEET_TAB_COLORS_VERSION,MARGINAL_LAYERS_WORKSPACE_VERSION,GROUPED_HISTOGRAM_WORKSPACE_VERSION,HISTOGRAM_PANELS_WORKSPACE_VERSION,SCATTER_PANELS_WORKSPACE_VERSION,GROUP_APPEARANCE_WORKSPACE_VERSION,HISTOGRAM_FIT_WORKSPACE_VERSION,SCATTER_FIT_WORKSPACE_VERSION,HISTOGRAM_SUMMARY_WORKSPACE_VERSION,SCATTER_TRIO_WORKSPACE_VERSION,HISTOGRAM_SCALE_WORKSPACE_VERSION,BOX_PLOT_WORKSPACE_VERSION,EXPANDED_BOX_PLOT_WORKSPACE_VERSION,HISTOGRAM_APPEARANCE_WORKSPACE_VERSION,VIOLIN_PLOT_WORKSPACE_VERSION,BOX_VIOLIN_WORKSPACE_VERSION,DENSITY_PLOT_WORKSPACE_VERSION,CORRELATION_WORKSPACE_VERSION,SCATTER_MATRIX_WORKSPACE_VERSION,DISTRIBUTION_WORKSPACE_VERSION,SIMPLE_REGRESSION_WORKSPACE_VERSION,BAR_CHART_WORKSPACE_VERSION,CHART_SIZE_WORKSPACE_VERSION,INSPECTOR_PREFERENCE_VERSION].includes(input.schemaVersion)||
     !Array.isArray(input.documents)||input.documents.length>MAX_RESULTS||
     !Array.isArray(input.open)||input.open.length>MAX_RESULTS)invalid();
  const seen=new Set();
  const documents=Array.from(input.documents,document=>{
    const histogram=input.schemaVersion>=SNAPSHOT_RESULT_WORKSPACE_VERSION&&document?.kind===REFERENCE_HISTOGRAM;
    const scatter=input.schemaVersion>=SCATTER_RESULT_WORKSPACE_VERSION&&document?.kind===SCATTERPLOT;
    const box=input.schemaVersion>=BOX_PLOT_WORKSPACE_VERSION&&document?.kind===BOX_PLOT;
    const violin=input.schemaVersion>=VIOLIN_PLOT_WORKSPACE_VERSION&&document?.kind===VIOLIN_PLOT;
    const combined=input.schemaVersion>=BOX_VIOLIN_WORKSPACE_VERSION&&document?.kind===BOX_VIOLIN;
    const boxHistogram=input.schemaVersion>=BOX_HISTOGRAM_WORKSPACE_VERSION&&document?.kind===BOX_HISTOGRAM;
    const raincloud=input.schemaVersion>=RAINCLOUD_WORKSPACE_VERSION&&document?.kind===RAINCLOUD;
    const correlation=isCorrelationMatrix(document?.kind)&&input.schemaVersion>=(document.kind===CORRELATION_BUBBLE_MATRIX?CORRELATION_BUBBLE_WORKSPACE_VERSION:CORRELATION_WORKSPACE_VERSION);
    const gpm=input.schemaVersion>=GPM_WORKSPACE_VERSION&&document?.kind===GPM;
    const scatterMatrix=input.schemaVersion>=SCATTER_MATRIX_WORKSPACE_VERSION&&document?.kind===SCATTER_MATRIX;
    const imr=input.schemaVersion>=IMR_WORKSPACE_VERSION&&document?.kind===IMR||
      input.schemaVersion>=XBAR_R_WORKSPACE_VERSION&&document?.kind===XBAR_R||
      // Run Chart previews wrote version 68 before One-Way ANOVA landed.
      input.schemaVersion>=68&&document?.kind===RUN_CHART||
      input.schemaVersion>=MEDIAN_R_WORKSPACE_VERSION&&document?.kind===MEDIAN_R||
      input.schemaVersion>=XBAR_S_WORKSPACE_VERSION&&document?.kind===XBAR_S||
      input.schemaVersion>=C_CHART_WORKSPACE_VERSION&&document?.kind===C_CHART||
      input.schemaVersion>=INITIAL_U_CHART_WORKSPACE_VERSION&&document?.kind===U_CHART||
      input.schemaVersion>=P_CHART_WORKSPACE_VERSION&&document?.kind===P_CHART||
      input.schemaVersion>=NP_CHART_WORKSPACE_VERSION&&document?.kind===NP_CHART;
    const capability=input.schemaVersion>=CAPABILITY_WORKSPACE_VERSION&&document?.kind===CAPABILITY;
    const quantileModel=input.schemaVersion>=QUANTILE_MODEL_WORKSPACE_VERSION&&document?.kind===QUANTILE_MODEL;
    const density=input.schemaVersion>=DENSITY_PLOT_WORKSPACE_VERSION&&document?.kind===DENSITY_PLOT;
    const distribution=input.schemaVersion>=(document?.kind===DISTRIBUTION_FIT_COMPARISON?
      DISTRIBUTION_FIT_COMPARISON_WORKSPACE_VERSION:DISTRIBUTION_WORKSPACE_VERSION)&&isDistributionPlot(document?.kind);
    const timeSeries=input.schemaVersion>=TIME_SERIES_WORKSPACE_VERSION&&document?.kind===TIME_SERIES;
    const bar=input.schemaVersion>=BAR_CHART_WORKSPACE_VERSION&&document?.kind===BAR_CHART;
    const tornado=input.schemaVersion>=TORNADO_WORKSPACE_VERSION&&document?.kind===TORNADO;
    const mixture=input.schemaVersion>=MIXTURE_WORKSPACE_VERSION&&document?.kind===MIXTURE;
    const taguchi=input.schemaVersion>=TAGUCHI_WORKSPACE_VERSION&&document?.kind===TAGUCHI;
    const optimal=input.schemaVersion>=OPTIMAL_WORKSPACE_VERSION&&document?.kind===OPTIMAL;
    const optimizer=input.schemaVersion>=OPTIMIZER_WORKSPACE_VERSION&&document?.kind===OPTIMIZER;
    const factorial=input.schemaVersion>=FACTORIAL_WORKSPACE_VERSION&&document?.kind===FACTORIAL;
    const twoWayAnova=input.schemaVersion>=TWO_WAY_ANOVA_WORKSPACE_VERSION&&document?.kind===TWO_WAY_ANOVA;
    const oneWayAnova=input.schemaVersion>=ONE_WAY_ANOVA_WORKSPACE_VERSION&&document?.kind===ONE_WAY_ANOVA;
    const oneSampleT=input.schemaVersion>=ONE_SAMPLE_T_WORKSPACE_VERSION&&document?.kind===ONE_SAMPLE_T;
    const pairedT=input.schemaVersion>=PAIRED_T_WORKSPACE_VERSION&&document?.kind===PAIRED_T;
    const twoSampleT=input.schemaVersion>=TWO_SAMPLE_T_WORKSPACE_VERSION&&document?.kind===TWO_SAMPLE_T;
    const pareto=input.schemaVersion>=PARETO_WORKSPACE_VERSION&&document?.kind===PARETO;
    const spatial=input.schemaVersion>=SCATTER_3D_WORKSPACE_VERSION&&document?.kind===SCATTER_3D;
    const probability=input.schemaVersion>=PROBABILITY_WORKSPACE_VERSION&&document?.kind===PROBABILITY_DISTRIBUTIONS;
    const added=withAddition&&document?.kind===addition.kind;
    const allowsSummary=gpm||tornado||timeSeries||spatial||pareto||box||violin||combined||boxHistogram||raincloud||density||correlation||scatterMatrix||distribution||bar||(scatter&&input.schemaVersion>=RESULT_VIEW_PREFERENCES_VERSION)||
      (histogram&&input.schemaVersion>=HISTOGRAM_SUMMARY_WORKSPACE_VERSION);
    const allowsHistogramView=boxHistogram||histogram&&input.schemaVersion>=HISTOGRAM_PANELS_WORKSPACE_VERSION;
    const allowsScatterGroupView=scatter&&input.schemaVersion>=SCATTER_PANELS_WORKSPACE_VERSION;
    fields(document,['id','title','kind','request','policy','graph',...(histogram?['snapshot']:[]),...(added?['experiment','chartView']:[]),
      ...(quantileModel&&input.schemaVersion>=QUANTILE_DASHBOARD_WORKSPACE_VERSION?['quantileDashboard']:[]),
      ...(timeSeries?['timeSeriesView']:[]),...(allowsSummary?['showDataSummary']:[]),...(allowsHistogramView?['histogramView']:[]),...(allowsScatterGroupView?['scatterGroupView']:[])]);
    if(allowsSummary&&Object.hasOwn(document,'showDataSummary')&&typeof document.showDataSummary!=='boolean')invalid();
    if(!id(document.id)||seen.has(document.id)||typeof document.title!=='string'||!document.title.trim()||
       document.title.length>120||(!added&&!histogram&&!scatter&&!box&&!violin&&!combined&&!boxHistogram&&!raincloud&&!density&&!correlation&&!scatterMatrix&&!distribution&&!bar&&!tornado&&!twoSampleT&&!pairedT&&!oneSampleT&&!oneWayAnova&&!twoWayAnova&&!factorial&&!mixture&&!taguchi&&!optimal&&!optimizer&&!pareto&&!spatial&&!probability&&!capability&&!imr&&!quantileModel&&!timeSeries&&!gpm&&document.kind!=='profile')||!['frozen','manual','live'].includes(document.policy))invalid();
    seen.add(document.id);
    const graph=normalizeGraphOptions(document.graph,{countAxis:!scatter&&!raincloud&&!boxHistogram&&!timeSeries,histogram:histogram||boxHistogram,measurementZones:boxHistogram,box:box||combined||boxHistogram,
      violin:violin||combined,combined:combined||boxHistogram,density:density||distribution,
      correlation:document.kind===CORRELATION_BUBBLE_MATRIX?'bubble':correlation,scatterMatrix,capability,imr,distribution,bar,tornado,twoSampleT,pairedT,oneSampleT,oneWayAnova,twoWayAnova,pareto,spatial,regression:scatter&&input.schemaVersion>=SIMPLE_REGRESSION_WORKSPACE_VERSION&&Boolean(document.request?.options?.regression)});
    if((graph.formatting?.chartSize||graph.formatting?.axisBounds||graph.formatting?.adaptive)&&input.schemaVersion<CHART_SIZE_WORKSPACE_VERSION)invalid();
    if(graph.formatting?.boxStyle&&input.schemaVersion<EXPANDED_BOX_PLOT_WORKSPACE_VERSION)invalid();
    if(input.schemaVersion<HISTOGRAM_APPEARANCE_WORKSPACE_VERSION&&(graph.formatting?.histogramAppearance||graph.formatting?.histogramXReference||
      (histogram&&graph.formatting?.guides?.length)))invalid();
    if(input.schemaVersion<FORMATTED_RESULT_WORKSPACE_VERSION&&Object.hasOwn(document.graph,'formatting'))invalid();
    if(input.schemaVersion<GUIDE_RESULT_WORKSPACE_VERSION&&Object.hasOwn(document.graph.formatting??{},'guides'))invalid();
    if(added)return {...addition.readDocument(document),graph};
    if(probability){
      const request=normalizeProbabilityResult(document.request);
      validateProbability(request);
      return {...document,request,graph};
    }
    if(histogram){
      const request=normalizeHistogramRequest(document.request);
      if(usesAdditionalHistogramScale(request.options.scale)&&input.schemaVersion<HISTOGRAM_SCALE_WORKSPACE_VERSION)invalid();
      if(request.options.fit&&input.schemaVersion<HISTOGRAM_FIT_WORKSPACE_VERSION)invalid();
      if((request.options.grouping||request.options.scale)&&input.schemaVersion<GROUPED_HISTOGRAM_WORKSPACE_VERSION)invalid();
      const snapshot=normalizeHistogramSnapshot(document.snapshot,request);
      const groups=histogramGroups(snapshot);
      if(!allowsHistogramView&&snapshot.result.groups?.some(group=>group.key))invalid();
      const hasView=Object.hasOwn(document,'histogramView');
      if(hasView&&!request.options.grouping)invalid();
      const histogramView=hasView?normalizeHistogramView(document.histogramView,groups):undefined;
      if(input.schemaVersion<HISTOGRAM_APPEARANCE_WORKSPACE_VERSION&&hasHistogramGroupAppearance(histogramView))invalid();
      if(input.schemaVersion<GROUP_APPEARANCE_WORKSPACE_VERSION&&(hasAdvancedGroupSettings(histogramView)||
        snapshot.result.groups?.some(group=>Object.hasOwn(group,'normal'))))invalid();
      validateHistogram(request,snapshot);
      return {...document,request,snapshot,graph,...(histogramView?{histogramView}:{})};
    }
    if(scatter){
      const request=normalizeScatterRequest(document.request);
      if(request.options.regression&&input.schemaVersion<SIMPLE_REGRESSION_WORKSPACE_VERSION)invalid();
      if(request.options.regression?.dashboard==='residual360'&&input.schemaVersion<RESIDUAL360_WORKSPACE_VERSION)invalid();
      if(request.options.quantileRegression&&input.schemaVersion<QUANTILE_REGRESSION_WORKSPACE_VERSION)invalid();
      if(request.options.fusion&&input.schemaVersion<FUSION_WORKSPACE_VERSION)invalid();
      if(request.options.scatterTrio&&input.schemaVersion<SCATTER_TRIO_WORKSPACE_VERSION)invalid();
      if(usesScatterFitPresentation(request.options)&&input.schemaVersion<SCATTER_FIT_WORKSPACE_VERSION)invalid();
      const hasGroupView=Object.hasOwn(document,'scatterGroupView');
      if(hasGroupView&&!request.options.categoryColumnId)invalid();
      const scatterGroupView=hasGroupView?normalizeGroupView(document.scatterGroupView,{scatter:true,dateX:request.options.dateX}):undefined;
      if(input.schemaVersion<GROUP_APPEARANCE_WORKSPACE_VERSION&&hasAdvancedGroupSettings(scatterGroupView))invalid();
      if(Object.hasOwn(document.graph.formatting??{},'timeAxis')&&!request.options.dateX)invalid();
      const presentation=graph.formatting?.presentation;
      if(presentation?.facetColumns!=null&&!request.options.categoryColumnId||
         presentation?.frameMs!=null&&!request.options.animation)invalid();
      if(request.options.marginals&&input.schemaVersion<MARGINAL_RESULT_WORKSPACE_VERSION)invalid();
      if(request.options.marginalPlot&&input.schemaVersion<MARGINAL_LAYERS_WORKSPACE_VERSION)invalid();
      if(input.schemaVersion<SCATTER_DESIGN_WORKSPACE_VERSION&&(Object.hasOwn(document.graph.formatting??{},'scatterStyle')||
        presentation||usesScatterDesign(request)))invalid();
      validateScatter(request);
      return {...document,request,graph,...(scatterGroupView?{scatterGroupView}:{})};
    }
    if(quantileModel){
      const request=normalizeStatisticalRequest(document.request);
      if(request.method!==MULTIVARIABLE_QUANTILE_METHOD||
         request.options.inference&&input.schemaVersion<QUANTILE_INFERENCE_WORKSPACE_VERSION||
         request.options.validation&&input.schemaVersion<QUANTILE_VALIDATION_WORKSPACE_VERSION||
         request.options.scenarios&&input.schemaVersion<QUANTILE_SCENARIO_WORKSPACE_VERSION||
         document.quantileDashboard?.appearance!==undefined&&input.schemaVersion<QUANTILE_APPEARANCE_WORKSPACE_VERSION)invalid();
      validateBox(request);
      if(input.schemaVersion<QUANTILE_PRESENTATION_WORKSPACE_VERSION&&document.quantileDashboard&&
         ['panelStyles','linkedRows','linkedZoom','selectedRowId','zoomRange'].some(key=>Object.hasOwn(document.quantileDashboard,key)))invalid();
      if(input.schemaVersion<QUANTILE_DASHBOARD_SETTINGS_WORKSPACE_VERSION&&hasQuantileDashboardSettings(document.quantileDashboard))invalid();
      return {...document,request,graph,...(document.quantileDashboard===undefined?{}:
       {quantileDashboard:normalizeQuantileDashboard(document.quantileDashboard)})};
    }
    if(box||violin||combined||boxHistogram||raincloud||density||correlation||scatterMatrix||distribution||bar||tornado||twoSampleT||pairedT||oneSampleT||oneWayAnova||twoWayAnova||factorial||mixture||taguchi||optimal||optimizer||pareto||spatial||capability||imr||timeSeries||gpm){
      const request=normalizeStatisticalRequest(document.request);
      if(optimizer&&document.policy!=='frozen')invalid();
      if(factorial&&input.schemaVersion<RESPONSE_SURFACE_WORKSPACE_VERSION&&request.options.family==='response-surface')invalid();
      if(factorial&&input.schemaVersion<SPLIT_PLOT_WORKSPACE_VERSION&&request.options.splitPlot)invalid();
      if(factorial&&input.schemaVersion<FACTORIAL_RESPONSE_WORKSPACE_VERSION&&request.options.responseMode)invalid();
      if(factorial&&input.schemaVersion<FACTORIAL_EXTENDED_WORKSPACE_VERSION&&
         ['family','terms','squares','diagnostics','diagnosticFactor','prediction'].some(key=>Object.hasOwn(request.options,key)))invalid();
      if(request.method!==document.kind||request.options.listGroups||request.options.categoryCatalog||request.options.drilldown||request.options.inspectPair||request.options.rowPage!==undefined||request.options.raincloudRead||
         !correlation&&!scatterMatrix&&input.schemaVersion<EXPANDED_BOX_PLOT_WORKSPACE_VERSION&&usesExpandedBoxPlotGroups(request.options))invalid();
      validateBox(distribution?distributionGroupingRequest(request):density?densityGroupingRequest(request):request);
      const histogramView=boxHistogram&&document.histogramView?normalizeGroupView(document.histogramView):null;
      return {...document,request,graph,...(histogramView?{histogramView}:{}),
        ...(timeSeries&&document.timeSeriesView?{timeSeriesView:normalizeTimeSeriesView(document.timeSeriesView)}:{})};
    }
    validateRequest(document.request);
    return {...structuredClone(document),graph};
  });
  const open=Array.from(input.open);
  if(open.some(key=>!seen.has(key))||new Set(open).size!==open.length||
     (input.active!==null&&!open.includes(input.active)))invalid();
  const layout=input.layout;
  const allowsResultVisibility=input.schemaVersion>=RESULT_VIEW_PREFERENCES_VERSION;
  fields(layout,['navigator','results','navigatorCollapsed','worksheetCollapsed','inspector',
    ...(input.schemaVersion>=QUANTILE_PRESENTATION_WORKSPACE_VERSION?['quantileTemplates']:[]),
    ...(input.schemaVersion>=INSPECTOR_PREFERENCE_VERSION?['openInspector']:[]),
    ...(allowsResultVisibility?['resultsCollapsed']:[]),
    ...(input.schemaVersion>=WORKSHEET_TAB_COLORS_VERSION?['worksheetTabColors']:[])]);
  if(!integer(layout.navigator,14,38)||!integer(layout.results,30,82)||
     (layout.inspector!==undefined&&!integer(layout.inspector,200,380))||typeof layout.navigatorCollapsed!=='boolean'||typeof layout.worksheetCollapsed!=='boolean'||
     (Object.hasOwn(layout,'resultsCollapsed')&&typeof layout.resultsCollapsed!=='boolean')||
     (Object.hasOwn(layout,'openInspector')&&typeof layout.openInspector!=='boolean')||
     (layout.resultsCollapsed&&layout.worksheetCollapsed))invalid();
  let worksheetTabColors;
  if(Object.hasOwn(layout,'worksheetTabColors')){
    const colors=layout.worksheetTabColors,seen=new Set();
    if(!Array.isArray(colors)||colors.length>DEFAULT_WORKSPACE_LIMITS.datasets)invalid();
    worksheetTabColors=Array.from(colors,entry=>{
      fields(entry,['datasetId','color']);
      const {datasetId,color}=entry;
      if(!id(datasetId)||seen.has(datasetId)||!WORKSHEET_TAB_COLORS.some(option=>option.id===color))invalid();
      seen.add(datasetId);
      return {datasetId,color};
    });
  }
  const quantileTemplates=layout.quantileTemplates===undefined?undefined:normalizeQuantileTemplates(layout.quantileTemplates);
  if(input.schemaVersion<QUANTILE_DASHBOARD_SETTINGS_WORKSPACE_VERSION&&quantileTemplates?.some(({view})=>hasQuantileDashboardSettings(view)))invalid();
  return {schemaVersion:input.schemaVersion,documents,open,active:input.active,
    layout:{...layout,...(worksheetTabColors?{worksheetTabColors}:{}),...(quantileTemplates?{quantileTemplates}:{})},...(withAddition?addition.readRecord(input,documents):{})};
}
