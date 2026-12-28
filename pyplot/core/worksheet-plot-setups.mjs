import {RUN_CHART} from './run-chart.mjs';
import {MIXTURE} from './doe-mixture-design.mjs';
import {createMixtureSetup} from './doe-mixture-setup.mjs';
import {TAGUCHI} from './doe-taguchi-design.mjs';
import {createTaguchiSetup} from './doe-taguchi-setup.mjs';
import {OPTIMAL} from './doe-optimal.mjs';
import {createOptimalSetup} from './doe-optimal-setup.mjs';
import {OPTIMIZER} from './doe-optimizer.mjs';
import {createOptimizerSetup} from './doe-optimizer-setup.mjs';
import {FACTORIAL} from './doe-design.mjs';
import {createFactorialSetup} from './doe-setup.mjs';
import {MEDIAN_R,XBAR_R,XBAR_S} from './xbar-r.mjs';
import {C_CHART,NP_CHART,P_CHART,U_CHART} from './c-chart.mjs';
import {IMR} from './imr.mjs';
import {createImrSetup} from './imr-setup.mjs';
import {TIME_SERIES} from './time-series.mjs';
import {createTimeSeriesSetup} from './time-series-setup.mjs';
import {BAR_CHART} from './bar-chart.mjs';
import {CAPABILITY} from './capability.mjs';
import {createCapabilitySetup} from './capability-setup.mjs';
import {createBarChartSetup} from './bar-chart-setup.mjs';
import {BOX_PLOT} from './boxplot.mjs';
import {createBoxPlotSetup} from './boxplot-setup-view.mjs';
import {BOX_VIOLIN} from './boxviolin.mjs';
import {BOX_HISTOGRAM} from './box-histogram.mjs';
import {CORRELATION_BUBBLE_MATRIX,CORRELATION_HEATMAP} from './correlation-heatmap.mjs';
import {createCorrelationSetup} from './correlation-setup-view.mjs';
import {DENSITY_PLOT} from './density-plot.mjs';
import {DISTRIBUTION_PLOTS} from './distribution-plot-kinds.mjs';
import {PARETO,PARETO_NAME} from './pareto.mjs';
import {TWO_SAMPLE_T} from './two-sample-t.mjs';
import {createPairedTSetup,createTwoSampleTSetup} from './t-test-setup.mjs';
import {PAIRED_T} from './paired-t.mjs';
import {ONE_WAY_ANOVA} from './one-way-anova.mjs';
import {createOneWayAnovaSetup} from './one-way-anova-setup.mjs';
import {TWO_WAY_ANOVA} from './two-way-anova.mjs';
import {createTwoWayAnovaSetup} from './two-way-anova-setup.mjs';
import {ONE_SAMPLE_T} from './one-sample-t.mjs';
import {createOneSampleTSetup} from './one-sample-t-setup.mjs';
import {TORNADO} from './tornado.mjs';
import {createTornadoSetup} from './tornado-setup.mjs';
import {RAINCLOUD} from './raincloud.mjs';
import {SCATTER_3D} from './scatter-3d.mjs';
import {createScatter3dSetup} from './scatter-3d-setup.mjs';
import {GPM} from './generalized-scatter-matrix.mjs';
import {SCATTER_MATRIX} from './scatter-matrix.mjs';
import {VIOLIN_PLOT} from './violin-plot.mjs';
import {QUANTILE_MODEL} from './quantile-model-design.mjs';
import {createQuantileModelSetup} from './quantile-model-setup.mjs';

// A worksheet computation uses the same setup factory for creation and docked editing.
export const worksheetPlotSetups=new Map([
 [FACTORIAL,createFactorialSetup],
 [MIXTURE,createMixtureSetup],
 [TAGUCHI,createTaguchiSetup],
 [OPTIMAL,createOptimalSetup],
 [OPTIMIZER,createOptimizerSetup],
 [CAPABILITY,createCapabilitySetup],
 [IMR,createImrSetup],
 [XBAR_R,config=>createImrSetup(config,XBAR_R)],
 [RUN_CHART,config=>createImrSetup(config,RUN_CHART)],
 [MEDIAN_R,config=>createImrSetup(config,MEDIAN_R)],
 [XBAR_S,config=>createImrSetup(config,XBAR_S)],
 [C_CHART,config=>createImrSetup(config,C_CHART)],
 [U_CHART,config=>createImrSetup(config,U_CHART)],
 [P_CHART,config=>createImrSetup(config,P_CHART)],
 [NP_CHART,config=>createImrSetup(config,NP_CHART)],
 [QUANTILE_MODEL,createQuantileModelSetup],
 [BAR_CHART,createBarChartSetup],
 [TIME_SERIES,createTimeSeriesSetup],
 [TORNADO,createTornadoSetup],
 [TWO_SAMPLE_T,createTwoSampleTSetup],
 [PAIRED_T,createPairedTSetup],
 [ONE_SAMPLE_T,createOneSampleTSetup],
 [ONE_WAY_ANOVA,createOneWayAnovaSetup],
 [TWO_WAY_ANOVA,createTwoWayAnovaSetup],
 [PARETO,config=>createBarChartSetup(config,{method:PARETO,name:PARETO_NAME})],
 [BOX_PLOT,createBoxPlotSetup],
 [BOX_VIOLIN,createBoxPlotSetup],
 [BOX_HISTOGRAM,createBoxPlotSetup],
 [CORRELATION_HEATMAP,createCorrelationSetup],
 [CORRELATION_BUBBLE_MATRIX,createCorrelationSetup],
 [DENSITY_PLOT,createBoxPlotSetup],
 [RAINCLOUD,createBoxPlotSetup],
 [SCATTER_MATRIX,createCorrelationSetup],
 [GPM,createCorrelationSetup],
 [SCATTER_3D,createScatter3dSetup],
 [VIOLIN_PLOT,createBoxPlotSetup],
 ...Object.keys(DISTRIBUTION_PLOTS).map(kind=>[kind,createBoxPlotSetup]),
]);
