import {normalizeBoxViolinFormat} from './boxviolin.mjs';
import {normalizeScatterMatrixFormat} from './scatter-matrix-format.mjs';
import {normalizeCorrelationFormat} from './correlation-format.mjs';
import {normalizeImrStyle} from './imr-style.mjs';
import {normalizeCapabilityFormat} from './capability-format.mjs';
import {normalizeDensityFormat} from './density-format.mjs';
import {normalizeScatter3dStyle} from './scatter-3d-style.mjs';
import {normalizeParetoStyle} from './pareto-style.mjs';
import {normalizeTornadoStyle} from './tornado-style.mjs';
import {normalizeTwoWayAnovaStyle} from './two-way-anova-style.mjs';
import {normalizeOneWayAnovaStyle} from './one-way-anova-style.mjs';
import {normalizeOneSampleTStyle} from './one-sample-t-style.mjs';
import {normalizePairedTStyle} from './paired-t-style.mjs';
import {normalizeTwoSampleTStyle} from './two-sample-t-style.mjs';
import {normalizeBarStyle} from './bar-chart-style.mjs';
import {normalizeDistributionFormat} from './distribution-format.mjs';
import {normalizeRegressionStyle} from './simple-regression-style.mjs';
import {normalizeBoxPlotStyle} from './boxplot-style.mjs';
import {DataError} from './data-error.mjs';
import {DEFAULT_LIMITS} from './dataset.mjs';
import {validateOverrides} from './saved-themes.mjs';
import {DEFAULT_THEME_ID,getTheme} from './theme-catalog.mjs';
import {checkFields} from './validation-policy.mjs';
import {normalizeScatterGuides} from './scatter-guides.mjs';
import {normalizeScatterStyle} from './scatter-design.mjs';
import {normalizeTimeAxis} from './scatter-axes.mjs';
import {normalizeHistogramAppearance} from './histogram-appearance.mjs';
import {normalizePresentation} from './scatter-frames.mjs';
import {normalizeChartSize} from './chart-sizing.mjs';
import {normalizeChartBounds} from './chart-axis-bounds.mjs';
import {normalizeAdaptiveFormat} from './adaptive-chart-format.mjs';

const GRAPH_FORMATTING_VERSION=1;
export const MAX_REFERENCE_COUNT=DEFAULT_LIMITS.rows;
const fields=(input,keys)=>checkFields(input,keys,'INVALID_RESULT_CONFIGURATION');
const label=(value,limit)=>typeof value==='string'&&value.length<=limit&&!/[<>]/.test(value);

export const defaultGraphOptions=()=>({title:'',horizontalLabel:'',verticalLabel:'',grid:true,legend:false,
  presetId:DEFAULT_THEME_ID,overrides:{}});
export const defaultPlotFormatting=grid=>({schemaVersion:GRAPH_FORMATTING_VERSION,
  horizontalGrid:grid,verticalGrid:grid,horizontalTickAngle:null,referenceLine:null});

function invalid(){
  throw new DataError('INVALID_RESULT_CONFIGURATION','Enter plain labels and valid chart settings.');
}

export function normalizeGraphOptions(input,{countAxis=true,box=false,histogram=false,measurementZones=false,violin=false,combined=false,correlation=false,scatterMatrix=false,capability=false,imr=false,density=false,distribution=false,bar=false,tornado=false,twoSampleT=false,pairedT=false,oneSampleT=false,oneWayAnova=false,twoWayAnova=false,pareto=false,spatial=false,regression=false}={}){
  fields(input,['title','horizontalLabel','verticalLabel','grid','legend','presetId','overrides','formatting']);
  const {title,horizontalLabel,verticalLabel,grid,legend,presetId,overrides,formatting}=input;
  if(![title,horizontalLabel,verticalLabel].every(value=>label(value,120))||
     typeof grid!=='boolean'||typeof legend!=='boolean'||!getTheme(presetId))invalid();
  fields(overrides,['plotColor','textColor','fontSize','lineWidth','markerSize','paletteId']);
  const validated=validateOverrides(overrides);
  if(Object.keys(overrides).length!==Object.keys(validated).length)invalid();
  const graph={title,horizontalLabel,verticalLabel,grid,legend,presetId,overrides:validated};
  if(!Object.hasOwn(input,'formatting'))return graph;

  fields(formatting,['schemaVersion','horizontalGrid','verticalGrid','horizontalTickAngle','referenceLine','histogramXReference','guides','scatterStyle','timeAxis','presentation','histogramAppearance','boxStyle','violinStyle','boxViolin','correlation','scatterMatrix','capability','imr','density','distribution','barStyle','tornadoStyle','twoSampleTStyle','pairedTStyle','oneSampleTStyle','oneWayAnovaStyle','twoWayAnovaStyle','paretoStyle','scatter3d','regressionStyle','chartSize','axisBounds','adaptive']);
  const {schemaVersion,horizontalGrid,verticalGrid,horizontalTickAngle,referenceLine}=formatting;
  if(schemaVersion!==GRAPH_FORMATTING_VERSION||typeof horizontalGrid!=='boolean'||typeof verticalGrid!=='boolean'||
     ![null,0,45,90].includes(horizontalTickAngle))invalid();
  let line=null;
  let guides=[];
  if(Object.hasOwn(formatting,'guides')){
    if(countAxis&&!histogram||referenceLine!==null||Object.hasOwn(formatting,'histogramXReference'))invalid();
    guides=normalizeScatterGuides(formatting.guides);
    if(histogram&&guides.some(guide=>guide.kind==='band'?(!measurementZones||guide.axis!=='x'):
      guide.axis==='y'&&(guide.value<0||guide.value>MAX_REFERENCE_COUNT)))invalid();
  }
  if(referenceLine!==null){
    if(correlation||scatterMatrix)invalid();
    fields(referenceLine,['value','label']);
    if(!Number.isFinite(referenceLine.value)||(countAxis&&!box&&!violin&&(referenceLine.value<0||!density&&referenceLine.value>MAX_REFERENCE_COUNT))||
       !label(referenceLine.label,80))invalid();
    line={value:referenceLine.value,label:referenceLine.label.trim()};
  }
  let histogramXReference;
  if(Object.hasOwn(formatting,'histogramXReference')){
    if(!histogram)invalid();
    const x=formatting.histogramXReference;
    fields(x,['value','label']);
    if(!Number.isFinite(x.value)||!label(x.label,80))invalid();
    histogramXReference={value:x.value,label:x.label.trim()};
  }
  const hasScatterStyle=Object.hasOwn(formatting,'scatterStyle');
  if(hasScatterStyle&&countAxis)invalid();
  const scatterStyle=hasScatterStyle?normalizeScatterStyle(formatting.scatterStyle):null;
  const hasTimeAxis=Object.hasOwn(formatting,'timeAxis');
  if(hasTimeAxis&&countAxis)invalid();
  const timeAxis=hasTimeAxis?normalizeTimeAxis(formatting.timeAxis):null;
  const hasPresentation=Object.hasOwn(formatting,'presentation');
  if(hasPresentation&&countAxis)invalid();
  const presentation=hasPresentation?normalizePresentation(formatting.presentation):null;
  if(Object.hasOwn(formatting,'boxViolin')&&!combined)invalid();
  const boxViolin=Object.hasOwn(formatting,'boxViolin')?normalizeBoxViolinFormat(formatting.boxViolin):null;
  if(Object.hasOwn(formatting,'scatterMatrix')&&!scatterMatrix)invalid();
  const matrixStyle=Object.hasOwn(formatting,'scatterMatrix')?normalizeScatterMatrixFormat(formatting.scatterMatrix):null;
  if(Object.hasOwn(formatting,'imr')&&!imr)invalid();
  const imrStyle=Object.hasOwn(formatting,'imr')?normalizeImrStyle(formatting.imr):null;
  if(Object.hasOwn(formatting,'capability')&&!capability)invalid();
  const capabilityStyle=Object.hasOwn(formatting,'capability')?normalizeCapabilityFormat(formatting.capability):null;
  if(Object.hasOwn(formatting,'correlation')&&!correlation)invalid();
  const correlationStyle=Object.hasOwn(formatting,'correlation')?normalizeCorrelationFormat(formatting.correlation,correlation==='bubble'):null;
  if(Object.hasOwn(formatting,'density')&&!density)invalid();
  const densityStyle=Object.hasOwn(formatting,'density')?normalizeDensityFormat(formatting.density):null;
  if(Object.hasOwn(formatting,'distribution')&&!distribution)invalid();
  const distributionStyle=Object.hasOwn(formatting,'distribution')?normalizeDistributionFormat(formatting.distribution):null;
  if(Object.hasOwn(formatting,'barStyle')&&!bar)invalid();
  if(Object.hasOwn(formatting,'tornadoStyle')&&!tornado)invalid();
  const tornadoSettings=Object.hasOwn(formatting,'tornadoStyle')?normalizeTornadoStyle(formatting.tornadoStyle):{};
  const tornadoStyle=Object.keys(tornadoSettings).length?tornadoSettings:null;
  if(Object.hasOwn(formatting,'twoSampleTStyle')&&!twoSampleT)invalid();
  const twoSampleTSettings=Object.hasOwn(formatting,'twoSampleTStyle')?normalizeTwoSampleTStyle(formatting.twoSampleTStyle):{};
  const twoSampleTStyle=Object.keys(twoSampleTSettings).length?twoSampleTSettings:null;
  if(Object.hasOwn(formatting,'pairedTStyle')&&!pairedT)invalid();
  const pairedTSettings=Object.hasOwn(formatting,'pairedTStyle')?normalizePairedTStyle(formatting.pairedTStyle):{};
  const pairedTStyle=Object.keys(pairedTSettings).length?pairedTSettings:null;
  if(Object.hasOwn(formatting,'oneSampleTStyle')&&!oneSampleT)invalid();
  const oneSampleTSettings=Object.hasOwn(formatting,'oneSampleTStyle')?normalizeOneSampleTStyle(formatting.oneSampleTStyle):{};
  const oneSampleTStyle=Object.keys(oneSampleTSettings).length?oneSampleTSettings:null;
  if(Object.hasOwn(formatting,'oneWayAnovaStyle')&&!oneWayAnova)invalid();
  const oneWayAnovaSettings=Object.hasOwn(formatting,'oneWayAnovaStyle')?normalizeOneWayAnovaStyle(formatting.oneWayAnovaStyle):{};
  const oneWayAnovaStyle=Object.keys(oneWayAnovaSettings).length?oneWayAnovaSettings:null;
  if(Object.hasOwn(formatting,'twoWayAnovaStyle')&&!twoWayAnova)invalid();
  const twoWayAnovaSettings=Object.hasOwn(formatting,'twoWayAnovaStyle')?normalizeTwoWayAnovaStyle(formatting.twoWayAnovaStyle):{};
  const twoWayAnovaStyle=Object.keys(twoWayAnovaSettings).length?twoWayAnovaSettings:null;
  if(Object.hasOwn(formatting,'paretoStyle')&&!pareto)invalid();
  if(Object.hasOwn(formatting,'scatter3d')&&!spatial)invalid();
  const scatter3d=Object.hasOwn(formatting,'scatter3d')?normalizeScatter3dStyle(formatting.scatter3d):null;
  const paretoStyle=Object.hasOwn(formatting,'paretoStyle')?normalizeParetoStyle(formatting.paretoStyle):null;
  const barStyle=Object.hasOwn(formatting,'barStyle')?normalizeBarStyle(formatting.barStyle):null;
  if(Object.hasOwn(formatting,'regressionStyle')&&!regression)invalid();
  const regressionStyle=Object.hasOwn(formatting,'regressionStyle')?normalizeRegressionStyle(formatting.regressionStyle):null;
  if(Object.hasOwn(formatting,'violinStyle')&&!violin)invalid();
  const violinStyle=Object.hasOwn(formatting,'violinStyle')?normalizeBoxPlotStyle(formatting.violinStyle,true):null;
  if(Object.hasOwn(formatting,'boxStyle')&&!box)invalid();
  const boxStyle=Object.hasOwn(formatting,'boxStyle')?normalizeBoxPlotStyle(formatting.boxStyle):null;
  if(Object.hasOwn(formatting,'histogramAppearance')&&!histogram)invalid();
  const histogramAppearance=Object.hasOwn(formatting,'histogramAppearance')?
    normalizeHistogramAppearance(formatting.histogramAppearance):null;
  const chartSize=Object.hasOwn(formatting,'chartSize')?normalizeChartSize(formatting.chartSize):null;
  const bounds=Object.hasOwn(formatting,'axisBounds')?normalizeChartBounds(formatting.axisBounds):{};
  if(bounds.z&&!spatial)invalid();
  const axisBounds=Object.keys(bounds).length?bounds:null;
  const adaptive=Object.hasOwn(formatting,'adaptive')?normalizeAdaptiveFormat(formatting.adaptive):{};
  if(horizontalGrid!==grid||verticalGrid!==grid||horizontalTickAngle!==null||line||histogramXReference||guides.length||
     scatterStyle||timeAxis||presentation||histogramAppearance||boxStyle||violinStyle||boxViolin||correlationStyle||matrixStyle||capabilityStyle||imrStyle||densityStyle||distributionStyle||barStyle||tornadoStyle||twoSampleTStyle||pairedTStyle||oneSampleTStyle||oneWayAnovaStyle||twoWayAnovaStyle||paretoStyle||scatter3d||regressionStyle||chartSize||axisBounds||Object.keys(adaptive).length){
    graph.formatting={schemaVersion,horizontalGrid,verticalGrid,horizontalTickAngle,referenceLine:line,
      ...(histogramXReference?{histogramXReference}:{}),...(guides.length?{guides}:{}),...(scatterStyle?{scatterStyle}:{}),
      ...(timeAxis?{timeAxis}:{}),...(presentation?{presentation}:{}),...(histogramAppearance?{histogramAppearance}:{}),
      ...(boxStyle?{boxStyle}:{}),...(violinStyle?{violinStyle}:{}),...(boxViolin?{boxViolin}:{}),
      ...(correlationStyle?{correlation:correlationStyle}:{}),...(matrixStyle?{scatterMatrix:matrixStyle}:{}),...(densityStyle?{density:densityStyle}:{}),
      ...(capabilityStyle?{capability:capabilityStyle}:{}),...(imrStyle?{imr:imrStyle}:{}),
      ...(distributionStyle?{distribution:distributionStyle}:{}),...(barStyle?{barStyle}:{}),...(tornadoStyle?{tornadoStyle}:{}),...(twoSampleTStyle?{twoSampleTStyle}:{}),...(pairedTStyle?{pairedTStyle}:{}),...(oneSampleTStyle?{oneSampleTStyle}:{}),...(oneWayAnovaStyle?{oneWayAnovaStyle}:{}),...(twoWayAnovaStyle?{twoWayAnovaStyle}:{}),...(paretoStyle?{paretoStyle}:{}),...(scatter3d?{scatter3d}:{}),...(regressionStyle?{regressionStyle}:{}),
      ...(chartSize?{chartSize}:{}),...(axisBounds?{axisBounds}:{}),...(Object.keys(adaptive).length?{adaptive}:{})};
  }
  return graph;
}
