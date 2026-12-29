import {RUN_CHART} from './run-chart.mjs';
import {MIXTURE} from './doe-mixture-design.mjs';
import {computeMixture,normalizeMixtureOptions} from './doe-mixture.mjs';
import {TAGUCHI} from './doe-taguchi-design.mjs';
import {computeTaguchi,normalizeTaguchiOptions} from './doe-taguchi.mjs';
import {OPTIMAL,computeOptimal,normalizeOptimalOptions} from './doe-optimal.mjs';
import {OPTIMIZER,computeOptimizer,normalizeOptimizerOptions} from './doe-optimizer.mjs';
import {FACTORIAL} from './doe-design.mjs';
import {computeFactorial,normalizeFactorialOptions} from './doe-factorial.mjs';
import {fusionAggregate,fusionSizes,normalizeFusion} from './scatter-fusion.mjs';
import {computeFusionAggregate} from './scatter-fusion-aggregate.mjs';
import { DataError } from './data-error.mjs';
import { DEFAULT_LIMITS } from './dataset.mjs';
import { yieldToEventLoop } from './ingest/yield-to-event-loop.mjs';
import {computeHistogramGroups,normalizeHistogramOptions} from './histogram-groups.mjs';
import {BOX_VIOLIN,computeBoxViolin,normalizeBoxViolinOptions} from './boxviolin.mjs';
import {BOX_HISTOGRAM,computeBoxHistogram,normalizeBoxHistogramOptions} from './box-histogram.mjs';
import {RAINCLOUD,computeRaincloud,normalizeRaincloudOptions} from './raincloud.mjs';
import {GPM,normalizeGpmOptions,computeGpm} from './generalized-scatter-matrix.mjs';
import {SCATTER_MATRIX,computeScatterMatrix,normalizeScatterMatrixOptions} from './scatter-matrix.mjs';
import {CORRELATION_BUBBLE_MATRIX,CORRELATION_HEATMAP,isCorrelationMatrix,computeCorrelationHeatmap,normalizeCorrelationOptions} from './correlation-heatmap.mjs';
import {MEDIAN_R,XBAR_R,XBAR_S,isSubgroupChart,computeXbar,normalizeXbarOptions} from './xbar-r.mjs';
import {IMR,computeImr,normalizeImrOptions} from './imr.mjs';
import {C_CHART,NP_CHART,P_CHART,U_CHART,isDefectChart,computeDefectChart,normalizeCChartOptions,normalizeNpChartOptions,normalizePChartOptions,normalizeUChartOptions} from './c-chart.mjs';
import {CAPABILITY,computeCapability,normalizeCapabilityOptions} from './capability.mjs';
import {VIOLIN_PLOT,computeViolinPlot,normalizeViolinOptions} from './violin-plot.mjs';
import {DENSITY_PLOT,computeDensityPlot,normalizeDensityOptions} from './density-plot.mjs';
import {SCATTER_3D,computeScatter3d,normalizeScatter3dOptions} from './scatter-3d.mjs';
import {PARETO,computePareto,normalizeParetoOptions} from './pareto.mjs';
import {TIME_SERIES,computeTimeSeries,normalizeTimeSeriesOptions} from './time-series.mjs';
import {TWO_WAY_ANOVA,computeTwoWayAnova,normalizeTwoWayAnovaOptions} from './two-way-anova.mjs';
import {ONE_WAY_ANOVA,computeOneWayAnova,normalizeOneWayAnovaOptions} from './one-way-anova.mjs';
import {ONE_SAMPLE_T,computeOneSampleT,normalizeOneSampleTOptions} from './one-sample-t.mjs';
import {PAIRED_T,computePairedT,normalizePairedTOptions} from './paired-t.mjs';
import {TWO_SAMPLE_T,computeTwoSampleT,normalizeTwoSampleTOptions} from './two-sample-t.mjs';
import {TORNADO,computeTornado,normalizeTornadoOptions} from './tornado.mjs';
import {BAR_CHART,computeBarChart,normalizeBarOptions} from './bar-chart.mjs';
import {DISTRIBUTION_PLOTS,computeDistributionPlot,isDistributionPlot,normalizeDistributionOptions} from './distribution-plot.mjs';
import {BOX_PLOT,computeBoxPlot,normalizeBoxPlotOptions} from './boxplot.mjs';
import { createStatisticalProfiling, PROFILE_VERSION } from './statistical-profiling.mjs';
import { checkFields, VALIDATION_VERSION } from './validation-policy.mjs';
import {normalizeScatterGroupFits} from './result-group-fits.mjs';
import {computeScatterGroupPanels} from './scatter-group-panels.mjs';
import {groupScatterRows,projectScatterErrors,projectScatterHover,SCATTER_DUAL_AXIS_LIMIT} from './scatter-design.mjs';
import { computeScatterMarginal, computeGroupedScatterMarginal } from './scatter-marginal-statistics.mjs';
import { fitScatterLines } from './scatter-linear-fit.mjs';
import {regressionResiduals} from './simple-regression.mjs';
import {fitQuantileRegression,normalizeQuantileRegression} from './quantile-regression.mjs';
import {computeQuantileModel,MULTIVARIABLE_QUANTILE_METHOD,normalizeQuantileModelOptions} from './quantile-model-design.mjs';
import {fitScatterSmooth,normalizeSmoothFit} from './scatter-smooth-fit.mjs';
import {isHistogramMarginal,MARGINAL_CHOICES,MAX_MARGINAL_BINS,normalizeMarginalDetails} from './scatter-marginal-options.mjs';
import {MAX_HOVER_COLUMNS,hoverColumnIds} from './scatter-hover.mjs';
import {FRAME_INTERVALS,projectScatterFrames} from './scatter-frames.mjs';

export const STATISTICAL_REQUEST_VERSION = 1;
export const STATISTICAL_RESULT_VERSION = 1;

const eligibility = 'valid-stored-finite-numbers';
const quartiles = Object.freeze([.25, .5, .75]);
const summaryMetrics = Object.freeze([
  'min', 'max', 'sum', 'mean', 'populationVariance', 'sampleVariance',
  'populationStdDev', 'sampleStdDev',
]);
const referenceTolerance = Object.freeze({
  relative: 2e-12,
  absolute: 8 * Number.MIN_VALUE,
});

export const STATISTICAL_METHODS = Object.freeze({
  [MIXTURE]:Object.freeze({version:1,measurement:'mixture-experiment',referenceTolerance}),
  [TAGUCHI]:Object.freeze({version:1,measurement:'taguchi-experiment',referenceTolerance}),
  [OPTIMAL]:Object.freeze({version:1,measurement:'optimal-design',referenceTolerance}),
  [OPTIMIZER]:Object.freeze({version:1,measurement:'response-optimization',referenceTolerance}),
  [FACTORIAL]:Object.freeze({version:1,measurement:'factorial-experiment',referenceTolerance}),
  [MULTIVARIABLE_QUANTILE_METHOD]:Object.freeze({version:1,measurement:'numeric-and-categorical-design'}),
  [GPM]:Object.freeze({version:1,measurement:'mixed-column-matrix',referenceTolerance}),
  [SCATTER_MATRIX]:Object.freeze({version:1,measurement:'numeric-column-matrix',referenceTolerance}),
  [CORRELATION_HEATMAP]:Object.freeze({version:1,measurement:'numeric-column-matrix',referenceTolerance}),
  [CORRELATION_BUBBLE_MATRIX]:Object.freeze({version:1,measurement:'numeric-column-matrix',referenceTolerance}),
  [IMR]:Object.freeze({version:1,measurement:'ordered-numeric-columns',referenceTolerance}),
  [XBAR_R]:Object.freeze({version:1,measurement:'ordered-numeric-subgroups',referenceTolerance}),
  [RUN_CHART]:Object.freeze({version:1,measurement:'ordered-numeric-subgroups',referenceTolerance}),
  [MEDIAN_R]:Object.freeze({version:1,measurement:'ordered-numeric-subgroups',referenceTolerance}),
  [XBAR_S]:Object.freeze({version:1,measurement:'ordered-numeric-subgroups',referenceTolerance}),
  [C_CHART]:Object.freeze({version:1,measurement:'ordered-defect-counts',referenceTolerance}),
  [U_CHART]:Object.freeze({version:1,measurement:'ordered-defect-rates',referenceTolerance}),
  [P_CHART]:Object.freeze({version:1,measurement:'ordered-defective-proportions',referenceTolerance}),
  [NP_CHART]:Object.freeze({version:1,measurement:'ordered-defective-counts',referenceTolerance}),
  [CAPABILITY]:Object.freeze({version:1,measurement:'numeric-column',referenceTolerance}),
  [BOX_PLOT]:Object.freeze({version:1,measurement:'grouped-numeric-columns',referenceTolerance}),
  [BOX_VIOLIN]:Object.freeze({version:1,measurement:'grouped-numeric-columns',referenceTolerance}),
  [BOX_HISTOGRAM]:Object.freeze({version:1,measurement:'grouped-numeric-columns',referenceTolerance}),
  [RAINCLOUD]:Object.freeze({version:1,measurement:'grouped-numeric-columns',referenceTolerance}),
  [VIOLIN_PLOT]:Object.freeze({version:1,measurement:'grouped-numeric-columns',referenceTolerance}),
  [DENSITY_PLOT]:Object.freeze({version:1,measurement:'grouped-numeric-columns',referenceTolerance}),
  [SCATTER_3D]:Object.freeze({version:1,measurement:'grouped-numeric-columns',referenceTolerance}),
  [PARETO]:Object.freeze({version:1,measurement:'categorical-aggregate',referenceTolerance}),
  [TIME_SERIES]:Object.freeze({version:1,measurement:'ordered-series',referenceTolerance}),
  [TWO_WAY_ANOVA]:Object.freeze({version:1,measurement:'grouped-numeric-columns',referenceTolerance}),
  [ONE_WAY_ANOVA]:Object.freeze({version:1,measurement:'grouped-numeric-columns',referenceTolerance}),
  [ONE_SAMPLE_T]:Object.freeze({version:1,measurement:'grouped-numeric-columns',referenceTolerance}),
  [PAIRED_T]:Object.freeze({version:1,measurement:'grouped-numeric-columns',referenceTolerance}),
  [TWO_SAMPLE_T]:Object.freeze({version:1,measurement:'grouped-numeric-columns',referenceTolerance}),
  [TORNADO]:Object.freeze({version:1,measurement:'categorical-aggregate',referenceTolerance}),
  [BAR_CHART]:Object.freeze({version:1,measurement:'categorical-aggregate',referenceTolerance}),
  ...Object.fromEntries(Object.keys(DISTRIBUTION_PLOTS).map(kind=>[kind,Object.freeze({version:1,measurement:'grouped-numeric-columns',referenceTolerance})])),
  summary: Object.freeze({
    version: 1,
    measurement: 'numeric-column',
    sampleDenominator: 'n-1',
    populationDenominator: 'n',
    metrics: summaryMetrics,
    referenceTolerance,
  }),
  histogram: Object.freeze({
    version: 1,
    measurement: 'numeric-column',
    defaultBins: 'sturges',
    maxFixedBins: 80,
    interval: 'left-closed-right-open-except-last',
    constantPolicy: 'one-bin',
    referenceTolerance,
  }),
  quantiles: Object.freeze({
    version: 1,
    measurement: 'numeric-column',
    interpolation: 'hyndman-fan-type-7',
    defaultProbabilities: quartiles,
    maxProbabilities: 24,
    referenceTolerance,
  }),
  'paired-alignment': Object.freeze({
    version: 1,
    measurement: 'two-distinct-numeric-columns',
    order: 'source-row',
    comparison: 'exact',
  }),
  'empirical-distribution': Object.freeze({
    version: 1,
    measurement: 'numeric-column',
    interpretation: 'exact-at-reported-thresholds',
  }),
});

function invalidRequest(message) {
  throw new DataError('INVALID_STATISTICAL_REQUEST', message);
}

function validId(id) {
  return typeof id === 'string' && id.length <= 4096 && Boolean(id.trim());
}

function whole(value, minimum) {
  return Number.isSafeInteger(value) && value >= minimum;
}

function normalizeHover(hover){
  checkFields(hover,['columnId','columnIds','digits','showX','showY','showSourceRow'],'INVALID_STATISTICAL_REQUEST');
  const {digits=null,showX=true,showY=true,showSourceRow=false}=hover;
  const legacy=Object.hasOwn(hover,'columnId');
  const ids=hoverColumnIds(hover);
  if((digits!==null&&(!whole(digits,0)||digits>8))||
     [showX,showY,showSourceRow].some(flag=>typeof flag!=='boolean')||
     (legacy&&(Object.hasOwn(hover,'columnIds')||(hover.columnId!==null&&!validId(hover.columnId))))||
     (Object.hasOwn(hover,'columnIds')&&!Array.isArray(hover.columnIds))||
     !Array.isArray(ids)||ids.length>MAX_HOVER_COLUMNS||Array.from(ids).some(id=>!validId(id))||
     new Set(ids).size!==ids.length||(!showX&&!showY&&!showSourceRow&&!ids.length)){
    invalidRequest('Choose tooltip content, up to '+MAX_HOVER_COLUMNS+' unique worksheet columns and eight decimal places.');
  }
  if(legacy&&!['showX','showY','showSourceRow'].some(key=>Object.hasOwn(hover,key)))return {columnId:hover.columnId,digits};
  return {columnIds:[...ids],digits,showX,showY,showSourceRow};
}

function normalizeOptions(method, options = {}) {
  const fields = method === 'histogram' ? ['bins','grouping','scale','display','fit'] : method === 'quantiles' ? ['probabilities'] :
    method === 'paired-alignment' ? ['marginals','categoryColumnId','marginalTypes','marginalBins','marginalDetails','linearFit','fitIntervals','fitEquation','fitRSquared','smoothFit',
      'errors','hover','dateX','secondaryYColumnId','animation','marginalPlot','scatterTrio','outerMarginals','groupPanels','groupFits','regression','quantileRegression','fusion'] : [];
  checkFields(options, fields, 'INVALID_STATISTICAL_REQUEST');
  if (method === 'paired-alignment') {
    const { marginals={top:false,right:false},categoryColumnId,marginalTypes={},marginalBins={},marginalDetails={},
      linearFit,fitIntervals,fitEquation=false,fitRSquared=false,errors={},hover,dateX=false,secondaryYColumnId,animation,marginalPlot=false,scatterTrio=false,outerMarginals,groupPanels=false,regression } = options;
    const fusion=Object.hasOwn(options,'fusion')?normalizeFusion(options.fusion):null;
    if(fusion&&(marginalPlot||scatterTrio||regression||options.quantileRegression))invalidRequest('Choose one scatterplot variant.');
    if(typeof marginalPlot!=='boolean'||typeof scatterTrio!=='boolean'||marginalPlot&&scatterTrio||
       Object.hasOwn(options,'outerMarginals')&&!marginalPlot&&!scatterTrio&&!fusion)invalidRequest('Choose a valid layered scatterplot type.');
    let outer;
    if(Object.hasOwn(options,'outerMarginals')){
      checkFields(outerMarginals,['marginals','marginalTypes','marginalBins','marginalDetails'],'INVALID_STATISTICAL_REQUEST');
      const {categoryColumnId:ignored,...layers}=normalizeOptions(method,{...outerMarginals,...(categoryColumnId?{categoryColumnId}:{})});
      if(layers.marginals)outer=layers;
    }
    const groupFits=Object.hasOwn(options,'groupFits')?normalizeScatterGroupFits(options.groupFits):[];
    if(groupFits.length&&!groupPanels)invalidRequest('Group fits require grouped scatter data.');
    if(typeof groupPanels!=='boolean'||groupPanels&&!categoryColumnId)invalidRequest('Choose a category for group panels.');
    if(typeof dateX!=='boolean'||Object.hasOwn(options,'secondaryYColumnId')&&!validId(secondaryYColumnId)){
      invalidRequest('Choose a valid date option and secondary Y measurement.');
    }
    if(Object.hasOwn(options,'animation')){
      checkFields(animation,['columnId','interval'],'INVALID_STATISTICAL_REQUEST');
      if(!validId(animation.columnId)||!FRAME_INTERVALS.includes(animation.interval))invalidRequest('Choose an animation date column and frame interval.');
    }
    checkFields(marginals, ['top', 'right'], 'INVALID_STATISTICAL_REQUEST');
    if (typeof marginals.top !== 'boolean' || typeof marginals.right !== 'boolean') {
      invalidRequest('Specify whether each marginal histogram is enabled.');
    }
    if(Object.hasOwn(options,'categoryColumnId')&&!validId(categoryColumnId))invalidRequest('Choose a category column.');
    const tooltip=Object.hasOwn(options,'hover')?normalizeHover(hover):null;
    checkFields(marginalTypes,['top','right'],'INVALID_STATISTICAL_REQUEST');
    checkFields(marginalBins,['top','right'],'INVALID_STATISTICAL_REQUEST');
    checkFields(errors,['x','y'],'INVALID_STATISTICAL_REQUEST');
    const uncertainty={};
    for(const axis of ['x','y']){
      if(!Object.hasOwn(errors,axis))continue;
      const values=errors[axis];
      checkFields(values,['plus','minus'],'INVALID_STATISTICAL_REQUEST');
      if(!validId(values.plus)||values.minus!==null&&!validId(values.minus))invalidRequest('Choose valid worksheet columns for error bars.');
      uncertainty[axis]={plus:values.plus,minus:values.minus};
    }
    if(Object.hasOwn(options,'linearFit')&&(!['all','category'].includes(linearFit)||linearFit==='category'&&!categoryColumnId)){
      invalidRequest('Choose an overall linear fit or select a grouping column for fits by category.');
    }
    const smoothFit=Object.hasOwn(options,'smoothFit')?normalizeSmoothFit(options.smoothFit,categoryColumnId):null;
    if(linearFit&&smoothFit)invalidRequest('Choose one trendline method.');
    const quantileRegression=Object.hasOwn(options,'quantileRegression')?normalizeQuantileRegression(options.quantileRegression):null;
    if(quantileRegression&&(dateX||categoryColumnId||linearFit||smoothFit||secondaryYColumnId||
       animation||marginals.top||marginals.right||marginalPlot||scatterTrio||Object.keys(uncertainty).length)){
      invalidRequest('Quantile regression requires one numeric predictor and one response, without grouping or other fit layers.');
    }
    if(Object.hasOwn(options,'regression')){
      checkFields(regression,['level','dashboard'], 'INVALID_STATISTICAL_REQUEST');
      if(regression.dashboard!==undefined&&regression.dashboard!=='residual360'||!Number.isFinite(regression.level)||regression.level<.8||regression.level>.999||!linearFit||dateX||
         secondaryYColumnId||animation||marginalPlot||scatterTrio||groupFits.length)
        invalidRequest('Simple linear regression requires one numeric predictor, one response, and an interval level from 80% to 99.9%.');
    }
    if(Object.hasOwn(options,'fitIntervals')&&(!linearFit||!['confidence','prediction','both'].includes(fitIntervals))){
      invalidRequest('Choose a supported interval for a linear regression fit.');
    }
    if(typeof fitEquation!=='boolean'||typeof fitRSquared!=='boolean'||!linearFit&&(fitEquation||fitRSquared)){
      invalidRequest('Regression labels require a linear regression fit.');
    }
    const types={},bins={};
    for(const side of ['top','right']){
      if(Object.hasOwn(marginalTypes,side)){
        const type=marginalTypes[side];
        if(!marginals[side]||!MARGINAL_CHOICES.some(([id])=>id===type))invalidRequest('Choose a supported marginal plot type.');
        if(type!=='histogram')types[side]=type;
      }
      if(Object.hasOwn(marginalBins,side)){
        const count=marginalBins[side];
        if(!marginals[side]||!isHistogramMarginal(types[side])||!whole(count,1)||count>MAX_MARGINAL_BINS){
          invalidRequest('Choose between 1 and 80 bins for an enabled marginal histogram.');
        }
        bins[side]=count;
      }
    }
    const details=normalizeMarginalDetails(marginalDetails,marginals,types,bins,categoryColumnId);
    return {...(marginals.top||marginals.right?{marginals:{top:marginals.top,right:marginals.right}}:{}),
      ...(categoryColumnId?{categoryColumnId}:{}),...(Object.keys(types).length?{marginalTypes:types}:{}),
      ...(marginalPlot?{marginalPlot:true}:{}),...(scatterTrio?{scatterTrio:true}:{}),
      ...(fusion?{fusion}:{}),...(groupPanels?{groupPanels:true}:{}),...(groupFits.length?{groupFits}:{}),...(outer?{outerMarginals:outer}:{}),
      ...(Object.keys(bins).length?{marginalBins:bins}:{}),...(Object.keys(details).length?{marginalDetails:details}:{}),
      ...(linearFit?{linearFit}:{}),...(fitIntervals?{fitIntervals}:{}),
      ...(regression?{regression:{level:regression.level,...(regression.dashboard?{dashboard:regression.dashboard}:{})}}:{}),
      ...(quantileRegression?{quantileRegression}:{}),
      ...(fitEquation?{fitEquation:true}:{}),...(fitRSquared?{fitRSquared:true}:{}),...(smoothFit?{smoothFit}:{}),
      ...(Object.keys(uncertainty).length?{errors:uncertainty}:{}),
      ...(tooltip?{hover:tooltip}:{}),
      ...(dateX?{dateX}:{}),...(secondaryYColumnId?{secondaryYColumnId}:{}),
      ...(animation?{animation:{columnId:animation.columnId,interval:animation.interval}}:{})};
  }
  if (method === 'histogram') {
    const bins = options.bins === undefined ? null : options.bins;
    if (bins !== null && (!whole(bins, 1) || bins > STATISTICAL_METHODS.histogram.maxFixedBins)) {
      invalidRequest('Choose between 1 and 80 histogram bins or use automatic bins.');
    }
    return normalizeHistogramOptions({...options,bins});
  }
  if (method === 'quantiles') {
    const probabilities = options.probabilities === undefined ? quartiles : options.probabilities;
    if (!Array.isArray(probabilities) || probabilities.length < 1 ||
        probabilities.length > STATISTICAL_METHODS.quantiles.maxProbabilities ||
        Array.from(probabilities).some(value => !Number.isFinite(value) || value < 0 || value > 1)) {
      invalidRequest('Choose 1 to 24 finite quantile probabilities between zero and one.');
    }
    return { probabilities: [...new Set(probabilities)].sort((left, right) => left - right) };
  }
  return {};
}

export function normalizeStatisticalRequest(input) {
  checkFields(input, ['schemaVersion', 'method', 'methodVersion', 'source', 'selection', 'eligibility', 'options'],
    'INVALID_STATISTICAL_REQUEST');
  if (input.schemaVersion !== STATISTICAL_REQUEST_VERSION) {
    invalidRequest('Choose a supported statistical request schema version.');
  }
  const { method, methodVersion, source } = input;
  if (typeof method !== 'string' || !Object.hasOwn(STATISTICAL_METHODS, method) ||
      methodVersion !== STATISTICAL_METHODS[method].version) {
    invalidRequest('Choose a supported statistical method and version.');
  }
  const paired = method === 'paired-alignment';
  const measurementFields = paired ? ['xColumnId', 'yColumnId'] : ['columnId'];
  checkFields(source, ['datasetId', 'version', 'datasetSchemaVersion', ...measurementFields], 'INVALID_STATISTICAL_REQUEST');
  if (!validId(source.datasetId) || !measurementFields.every(key => validId(source[key])) ||
      (paired && source.xColumnId === source.yColumnId) ||
      !whole(source.version, 1) || !whole(source.datasetSchemaVersion, 1)) {
    invalidRequest('Choose an exact dataset revision, schema version and measurement column.');
  }
  if (input.eligibility !== undefined && input.eligibility !== eligibility) {
    invalidRequest('Choose the supported policy for eligible numeric observations.');
  }

  let selection = null;
  if (input.selection !== undefined && input.selection !== null) {
    checkFields(input.selection, ['start', 'end'], 'INVALID_STATISTICAL_REQUEST');
    const { start, end } = input.selection;
    if (!whole(start, 0) || !whole(end, start)) {
      invalidRequest('Choose a zero-based source range with an exclusive end.');
    }
    selection = { start, end };
  }

  const options=method===MULTIVARIABLE_QUANTILE_METHOD?normalizeQuantileModelOptions(input.options??{},source.columnId):
    method===IMR?normalizeImrOptions(input.options??{},source.columnId):
    method===U_CHART?normalizeUChartOptions(input.options??{},source.columnId):
    method===P_CHART?normalizePChartOptions(input.options??{},source.columnId):
    method===NP_CHART?normalizeNpChartOptions(input.options??{},source.columnId):
    method===C_CHART?normalizeCChartOptions(input.options??{},source.columnId):
    isSubgroupChart(method)?normalizeXbarOptions(input.options??{},source.columnId,method):
    method===CAPABILITY?normalizeCapabilityOptions(input.options??{},source.columnId):
    method===GPM?normalizeGpmOptions(input.options??{},source.columnId):
    method===SCATTER_MATRIX?normalizeScatterMatrixOptions(input.options??{},source.columnId):
    isCorrelationMatrix(method)?normalizeCorrelationOptions(input.options??{},source.columnId,method===CORRELATION_BUBBLE_MATRIX):
    method===BOX_PLOT?normalizeBoxPlotOptions(input.options??{},source.columnId):
    method===VIOLIN_PLOT?normalizeViolinOptions(input.options??{},source.columnId):
    isDistributionPlot(method)?normalizeDistributionOptions(input.options??{},source.columnId,method):
    method===DENSITY_PLOT?normalizeDensityOptions(input.options??{},source.columnId):
    method===SCATTER_3D?normalizeScatter3dOptions(input.options??{},source.columnId):
    method===PARETO?normalizeParetoOptions(input.options??{},source.columnId):
    method===TIME_SERIES?normalizeTimeSeriesOptions(input.options??{},source.columnId):
    method===MIXTURE?normalizeMixtureOptions(input.options??{},source.columnId):
    method===TAGUCHI?normalizeTaguchiOptions(input.options??{},source.columnId):
    method===OPTIMAL?normalizeOptimalOptions(input.options??{},source.columnId):
    method===OPTIMIZER?normalizeOptimizerOptions(input.options??{},source.columnId):
    method===FACTORIAL?normalizeFactorialOptions(input.options??{},source.columnId):
    method===TWO_WAY_ANOVA?normalizeTwoWayAnovaOptions(input.options??{},source.columnId):
    method===ONE_WAY_ANOVA?normalizeOneWayAnovaOptions(input.options??{},source.columnId):
    method===ONE_SAMPLE_T?normalizeOneSampleTOptions(input.options??{},source.columnId):
    method===PAIRED_T?normalizePairedTOptions(input.options??{},source.columnId):
    method===TWO_SAMPLE_T?normalizeTwoSampleTOptions(input.options??{},source.columnId):
    method===TORNADO?normalizeTornadoOptions(input.options??{},source.columnId):
    method===BAR_CHART?normalizeBarOptions(input.options??{},source.columnId):
    method===BOX_VIOLIN?normalizeBoxViolinOptions(input.options??{},source.columnId):
    method===BOX_HISTOGRAM?normalizeBoxHistogramOptions(input.options??{},source.columnId):
    method===RAINCLOUD?normalizeRaincloudOptions(input.options??{},source.columnId):normalizeOptions(method,input.options);
  if(options.grouping&&(options.grouping.kind==='columns'?options.grouping.columnIds[0]!==source.columnId:options.grouping.columnId===source.columnId)){
    invalidRequest('Choose separate group and value columns, or pin the first selected measurement column.');
  }
  if(options.fusion?.sizeColumnId&&[source.xColumnId,source.yColumnId,options.secondaryYColumnId].includes(options.fusion.sizeColumnId))
    invalidRequest('Choose a third measurement for bubble size.');
  if(options.secondaryYColumnId&&[source.xColumnId,source.yColumnId].includes(options.secondaryYColumnId)){
    invalidRequest('Choose a secondary Y measurement different from X and primary Y.');
  }
  return {
    schemaVersion: STATISTICAL_REQUEST_VERSION,
    method,
    methodVersion,
    source: {
      datasetId: source.datasetId,
      version: source.version,
      datasetSchemaVersion: source.datasetSchemaVersion,
      ...(paired ? { xColumnId: source.xColumnId, yColumnId: source.yColumnId } : { columnId: source.columnId }),
    },
    selection,
    eligibility,
    options,
  };
}

function univariateResult(method, options, column) {
  const { profile, eligible } = column;
  switch (method) {
    case 'summary':
      return { metrics: Object.fromEntries(summaryMetrics.map(key => [key, profile.metrics[key]])) };
    case 'quantiles':
      return { quantiles: eligible ? profile.quantiles :
        options.probabilities.map(p => ({ p, value: null, reason: 'NO_ELIGIBLE_OBSERVATIONS' })) };
    case 'empirical-distribution':
      return { empirical: { steps: profile.empirical, exactAtReportedThresholds: true,
        ...(eligible ? {} : { reason: 'NO_ELIGIBLE_OBSERVATIONS' }) } };
    case 'histogram':
      return { histogram: profile.histogram ?? { method: null, bins: [], reason: 'NO_ELIGIBLE_OBSERVATIONS' } };
  }
}

// The worker adapts the existing profiling implementation without retaining
// another cache of statistical results.
export function createStatisticalComputation(registry,{runQuantileModel}={}) {
  return async function compute(input, { signal, onProgress } = {}) {
    if (signal?.aborted) throw new DataError('ABORTED', 'Statistical computation cancelled.');
    const request = normalizeStatisticalRequest(input);
    const { source, method, selection, options } = request;
    const paired = method === 'paired-alignment';
    const dataset = registry.get(source.datasetId, source.version);
    const { rowCount } = dataset;
    if (selection && selection.end > rowCount) {
      throw new DataError('INVALID_PROFILE_REQUEST', 'Selection must be a valid source-row interval');
    }
    const selectedRows = selection ? selection.end - selection.start : rowCount;
    if (selectedRows > DEFAULT_LIMITS.rows) {
      throw new DataError('STATISTICAL_RESOURCE_LIMIT', 'Reduce the number of selected source rows.');
    }
    if(method===MULTIVARIABLE_QUANTILE_METHOD){
      if(dataset.schemaVersion!==source.datasetSchemaVersion)invalidRequest('The pinned worksheet schema has changed.');
      return computeQuantileModel(registry,request,{signal,onProgress,run:runQuantileModel});
    }
    if(method===IMR)return computeImr(dataset,request,{signal,onProgress});
    if(isDefectChart(method))return computeDefectChart(dataset,request,{signal,onProgress});
    if(isSubgroupChart(method))return computeXbar(dataset,request,{signal,onProgress});
    if(method===CAPABILITY)return computeCapability(dataset,request,{signal,onProgress});
    if(method===GPM)return computeGpm(dataset,request,{signal,onProgress});
    if(method===SCATTER_MATRIX)return computeScatterMatrix(dataset,request,{signal,onProgress});
    if(isCorrelationMatrix(method))return computeCorrelationHeatmap(dataset,request,{signal,onProgress});
    if(method===BOX_PLOT)return computeBoxPlot(dataset,request,{signal,onProgress});
    if(method===BOX_VIOLIN)return computeBoxViolin(dataset,request,{signal,onProgress});
    if(method===BOX_HISTOGRAM)return computeBoxHistogram(dataset,request,{signal,onProgress});
    if(method===RAINCLOUD)return computeRaincloud(dataset,request,{signal,onProgress});
    if(method===VIOLIN_PLOT)return computeViolinPlot(dataset,request,{signal,onProgress});
    if(isDistributionPlot(method))return computeDistributionPlot(dataset,request,{signal,onProgress});
    if(method===DENSITY_PLOT)return computeDensityPlot(dataset,request,{signal,onProgress});
    if(method===SCATTER_3D)return computeScatter3d(dataset,request,{signal,onProgress});
    if(method===PARETO)return computePareto(dataset,request,{signal,onProgress});
    if(method===TIME_SERIES)return computeTimeSeries(dataset,request,{signal,onProgress});
    if(method===MIXTURE)return computeMixture(dataset,request,{signal,onProgress,original:registry.get(source.datasetId,1)});
    if(method===TAGUCHI)return computeTaguchi(dataset,request,{signal,onProgress,original:registry.get(source.datasetId,1)});
    if(method===OPTIMAL)return computeOptimal(dataset,request,{signal,onProgress});
    if(method===OPTIMIZER)return computeOptimizer(dataset,request,{signal,onProgress,original:registry.get(source.datasetId,1)});
    if(method===FACTORIAL)return computeFactorial(dataset,request,{signal,onProgress,original:registry.get(source.datasetId,1)});
    if(method===TWO_WAY_ANOVA)return computeTwoWayAnova(dataset,request,{signal,onProgress});
    if(method===ONE_WAY_ANOVA)return computeOneWayAnova(dataset,request,{signal,onProgress});
    if(method===ONE_SAMPLE_T)return computeOneSampleT(dataset,request,{signal,onProgress});
    if(method===PAIRED_T)return computePairedT(dataset,request,{signal,onProgress});
    if(method===TWO_SAMPLE_T)return computeTwoSampleT(dataset,request,{signal,onProgress});
    if(method===TORNADO)return computeTornado(dataset,request,{signal,onProgress});
    if(method===BAR_CHART)return computeBarChart(dataset,request,{signal,onProgress});
    if(options.grouping||options.fit){
      const {unit,selection,observations,result}=await computeHistogramGroups(dataset,request,{signal,onProgress});
      return {schemaVersion:STATISTICAL_RESULT_VERSION,request,
        provenance:{profileVersion:PROFILE_VERSION,validationVersion:VALIDATION_VERSION,seed:null,selection,unit},
        observations,warnings:observations.included?[]:['NO_ELIGIBLE_OBSERVATIONS'],result};
    }
    const profileRequest = {
      datasetId: source.datasetId,
      version: source.version,
      schemaVersion: source.datasetSchemaVersion,
      validationVersion: VALIDATION_VERSION,
      kind: 'column',
      columnIds: paired ? [source.xColumnId, source.yColumnId] : [source.columnId],
      detail: method === 'summary' ? 'summary' : 'distribution',
      percentiles: options.probabilities ?? [],
      bins: options.bins,
      selection: selection ?? undefined,
    };
    const profiling = createStatisticalProfiling(registry);
    const run = paired ? profiling.align : profiling.run;
    const measure = (configuration,progress)=>run(configuration,{signal,onProgress:progress,
      histogramOnly:method==='histogram',dateX:options.dateX}).catch(error=>{
        if (paired && error?.code === 'INVALID_PROFILE_TYPE') {
          throw new DataError('INVALID_STATISTICAL_MEASUREMENT', options.dateX?
            'Choose a stored date or datetime for X and numeric measurements for Y.':'Choose two stored numeric measurement columns.');
        }
        if (error instanceof RangeError) {
          throw new DataError('STATISTICAL_RESOURCE_LIMIT', 'The computation exceeded available workspace memory.');
        }
        throw error;
      });
    const profile=await measure(profileRequest,onProgress);
    const provenance = {
      profileVersion: profile.algorithmVersion,
      validationVersion: profile.validationVersion,
      seed: null,
      selection: profile.selection,
    };
    if (paired) {
      const { total, eligible, exclusions, alignment, columns } = profile.pair;
      const result = { alignment };
      if (options.marginals||options.outerMarginals||options.categoryColumnId||options.linearFit||options.smoothFit||options.errors||options.hover||
          options.secondaryYColumnId||options.animation||options.quantileRegression||options.fusion) {
        let lastYield = performance.now();
        const checkpoint = async stage => {
          if (stage === 'sort' || performance.now() - lastYield >= 8) {
            await yieldToEventLoop();
            lastYield = performance.now();
          }
          if (signal?.aborted) throw new DataError('ABORTED', 'Statistical computation cancelled.');
        };
        if(options.categoryColumnId)result.categories=await groupScatterRows(dataset,options.categoryColumnId,alignment.sourceIndices,checkpoint);
        if(options.quantileRegression)result.quantileRegression=await fitQuantileRegression(alignment,options.quantileRegression,checkpoint);
        if(options.linearFit){
          const groups=options.linearFit==='category'?result.categories:null;
          result.fits=await fitScatterLines(alignment,groups,checkpoint,options.fitIntervals,options.regression);
          if(options.regression)result.regression=await regressionResiduals(alignment,groups,result.fits,checkpoint);
        }
        if(options.smoothFit)result.fits=await fitScatterSmooth(alignment,
          options.smoothFit.scope==='category'?result.categories:null,options.smoothFit,checkpoint);
        if(options.errors)result.errors=await projectScatterErrors(dataset,options.errors,alignment.sourceIndices,checkpoint);
        const readHover=async rows=>({...options.hover,fields:await projectScatterHover(dataset,hoverColumnIds(options.hover),rows,
          checkpoint,options.secondaryYColumnId?SCATTER_DUAL_AXIS_LIMIT:undefined)});
        if(options.hover)result.hover=await readHover(alignment.sourceIndices);
        if(options.secondaryYColumnId){
          const {pair:secondary}=await measure({...profileRequest,columnIds:[source.xColumnId,options.secondaryYColumnId]});
          const rows=secondary.alignment.sourceIndices;
          result.secondary={alignment:secondary.alignment,observations:{total:secondary.total,included:secondary.eligible,excluded:secondary.exclusions}};
          if(options.categoryColumnId)result.secondary.categories=await groupScatterRows(dataset,options.categoryColumnId,rows,checkpoint);
          if(options.hover)result.secondary.hover=await readHover(rows);
        }
        if(options.animation)result.frames=await projectScatterFrames(dataset,options.animation,
          result.secondary?[alignment,result.secondary.alignment]:[alignment],checkpoint);
        for(const [output,layer] of [['marginals',options],['outerMarginals',options.outerMarginals]]){
          if(!layer?.marginals)continue;
          result[output]={};
          for (const [side, axis] of [['top', 'x'], ['right', 'y']]) {
            if(!layer.marginals[side])continue;
            const type=layer.marginalTypes?.[side]??'histogram',bins=layer.marginalBins?.[side]??null;
            const details=layer.marginalDetails?.[side];
            result[output][side]=details?.grouped?
              await computeGroupedScatterMarginal(alignment[axis],result.categories,type,checkpoint,bins,details):
              await computeScatterMarginal(alignment[axis].slice(),type,checkpoint,bins,details);
          }
        }
        if(options.fusion){
          const {fusion}=options;
          result.fusion={settings:fusion};
          if(fusion.sizeColumnId){
            result.fusion.sizes=await fusionSizes(dataset,fusion.sizeColumnId,alignment,checkpoint);
            if(result.secondary){
              const sizes=await fusionSizes(dataset,fusion.sizeColumnId,result.secondary.alignment,checkpoint);
              const max=Math.max(sizes.max,result.fusion.sizes.max);
              sizes.max=result.fusion.sizes.max=max;
              result.secondary.fusion={settings:fusion,sizes};
            }
          }
          if(fusionAggregate(fusion))result.fusion.aggregate=await computeFusionAggregate(alignment,result.categories,fusion,checkpoint);
        }
        if(options.groupPanels)result.groupPanels=await computeScatterGroupPanels(dataset,result,options,checkpoint);
      }
      return {
        schemaVersion: STATISTICAL_RESULT_VERSION,
        request,
        provenance: { ...provenance, units: { x: columns[0].unit ?? null, y: columns[1].unit ?? null } },
        observations: { total, included: eligible, excluded: exclusions },
        warnings: eligible ? [] : ['NO_ELIGIBLE_OBSERVATIONS'],
        result,
      };
    }
    const [column] = profile.columns;
    if (column.format !== 'numeric') {
      throw new DataError('INVALID_STATISTICAL_MEASUREMENT', 'Choose a stored numeric measurement column.');
    }

    return structuredClone({
      schemaVersion: STATISTICAL_RESULT_VERSION,
      request,
      provenance: { ...provenance, unit: column.unit ?? null },
      observations: {
        total: column.total,
        included: column.eligible,
        excluded: {
          missing: column.counts.missing,
          invalid: column.counts.invalid,
          censored: column.counts.censored,
          unresolved: column.counts.unresolved,
          compatibleText: column.compatibleText,
        },
      },
      warnings: column.warnings,
      result: univariateResult(method, options, column),
    });
  };
}
