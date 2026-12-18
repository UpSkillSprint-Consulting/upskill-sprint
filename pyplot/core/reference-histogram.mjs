import { DataError } from './data-error.mjs';
import { DEFAULT_LIMITS } from './dataset.mjs';
import { normalizeStatisticalRequest, STATISTICAL_METHODS, STATISTICAL_RESULT_VERSION } from './statistical-computation.mjs';
import {histogramCategoryKey,histogramGroupColumns,MAX_HISTOGRAM_GROUPS} from './histogram-groups.mjs';
import { checkFields } from './validation-policy.mjs';
import {histogramDistributionName,HISTOGRAM_DISTRIBUTIONS,validHistogramDensity} from './histogram-distribution-fit.mjs';

export const REFERENCE_HISTOGRAM = 'reference-histogram';
const exclusionKeys = ['missing','invalid','censored','unresolved','compatibleText'];
const fields = (input, keys) => checkFields(input, keys, 'INVALID_RESULT_CONFIGURATION');
const count = value => Number.isSafeInteger(value) && value >= 0 && value <= DEFAULT_LIMITS.rows;
const version = value => Number.isSafeInteger(value) && value > 0;

function invalid() {
  throw new DataError('INVALID_RESULT_CONFIGURATION', 'The saved reference histogram has inconsistent data or provenance.');
}

function validateDistributionFit(fit,choice,included,bins){
  if(fit===null)return;
  fields(fit,['method','probabilities','ranking','density']);
  const {method,probabilities,ranking,density}=fit;
  if(included<(choice==='auto'?5:4)||!histogramDistributionName(method)||choice!=='auto'&&method!==choice||
     !Array.isArray(probabilities)||probabilities.length!==bins.length||
     Array.from(probabilities).some(value=>!Number.isFinite(value)||value<0||value>1)||
     probabilities.reduce((total,value)=>total+value,0)>1+1e-9||
     !Array.isArray(ranking)||!ranking.length||ranking.length>(choice==='auto'?HISTOGRAM_DISTRIBUTIONS.length:1))invalid();
  if(Object.hasOwn(fit,'density')){
    fields(density,['magnitude','parameters']);
    if(!validHistogramDensity(method,density))invalid();
  }
  const seen=new Set();
  for(const [i,item] of ranking.entries()){
    fields(item,['method','delta']);
    if(!histogramDistributionName(item.method)||seen.has(item.method)||!Number.isFinite(item.delta)||
       (i===0?item.method!==method||item.delta!==0:item.delta<ranking[i-1].delta))invalid();
    seen.add(item.method);
  }
}

export function normalizeHistogramRequest(input) {
  const request = normalizeStatisticalRequest(input);
  if (request.method !== 'histogram') invalid();
  return request;
}

export function normalizeHistogramSnapshot(input, request) {
  fields(input, ['schemaVersion','request','provenance','observations','warnings','result']);
  if (input.schemaVersion !== STATISTICAL_RESULT_VERSION ||
      JSON.stringify(normalizeHistogramRequest(input.request)) !== JSON.stringify(request)) invalid();
  const { provenance, observations, warnings, result } = input;
  const {grouping,fit}=request.options;
  const columnCount=grouping?.kind==='columns'?grouping.columnIds.length:1;
  const cellCount=value=>Number.isSafeInteger(value)&&value>=0&&value<=DEFAULT_LIMITS.rows*columnCount;
  fields(provenance, ['profileVersion','validationVersion','seed','selection','unit']);
  fields(provenance.selection, ['start','end']);
  const { start,end } = provenance.selection;
  if (!count(start) || !count(end) || end < start || !version(provenance.profileVersion) ||
      !version(provenance.validationVersion) || provenance.seed !== null ||
      (provenance.unit !== null && (typeof provenance.unit !== 'string' || provenance.unit.length > 4096)) ||
      (request.selection ? start !== request.selection.start || end !== request.selection.end : start !== 0)) invalid();
  fields(observations, ['total','included','excluded']);
  const reasons=grouping?[...exclusionKeys,'missingGroup']:exclusionKeys;
  fields(observations.excluded,reasons);
  const excluded=reasons.map(key=>observations.excluded[key]);
  if (observations.total !== (end - start)*columnCount || !cellCount(observations.included) || excluded.some(value => !cellCount(value)) ||
      grouping?.kind==='columns'&&observations.excluded.missingGroup!==0 ||
      observations.included + excluded.reduce((sum,value) => sum + value,0) !== observations.total) invalid();
  if (!Array.isArray(warnings) || warnings.length > 16 ||
      Array.from(warnings).some(value => typeof value !== 'string' || !/^[A-Z_]{1,64}$/.test(value)) ||
      new Set(warnings).size !== warnings.length) invalid();

  fields(result, grouping?['histogram','groups']:['histogram',...(fit?['distributionFit']:[])]);
  const histogram = result.histogram;
  fields(histogram, ['method','bins','reason']);
  const { method,bins,reason } = histogram;
  if (!Array.isArray(bins) || bins.length > STATISTICAL_METHODS.histogram.maxFixedBins) invalid();
  const expectedMethod = request.options.bins === null ? 'sturges' : 'fixed-count';
  if (!observations.included) {
    if (method !== null || bins.length || reason !== 'NO_ELIGIBLE_OBSERVATIONS') invalid();
  } else if (![expectedMethod,'constant'].includes(method) || !bins.length || reason !== undefined ||
      (method === 'constant' && bins.length !== 1) ||
      (method === 'fixed-count' && bins.length > request.options.bins)) invalid();

  let observationsInBins = 0;
  for (const [index,bin] of bins.entries()) {
    fields(bin, ['lower','upper','count']);
    if (!Number.isFinite(bin.lower) || !Number.isFinite(bin.upper) || !cellCount(bin.count) ||
        (method === 'constant' ? bin.lower !== bin.upper : bin.lower >= bin.upper) ||
        (index > 0 && bins[index-1].upper !== bin.lower)) invalid();
    observationsInBins += bin.count;
  }
  if (observationsInBins !== observations.included) invalid();
  if(grouping){
    const {groups}=result;
    if(!Array.isArray(groups)||groups.length>MAX_HISTOGRAM_GROUPS||
       grouping.kind==='columns'&&groups.length!==columnCount)invalid();
    const totals=Array(bins.length).fill(0);
    const keys=new Set();
    for(const group of groups){
      fields(group,['key','label','included','counts','normal',...(fit?['distributionFit']:[])]);
      if(group.normal!==undefined&&group.normal!==null){
        fields(group.normal,['mean','deviation']);
        if(group.included<2||!Number.isFinite(group.normal.mean)||!Number.isFinite(group.normal.deviation)||group.normal.deviation<=0)invalid();
      }
      if(Object.hasOwn(group,'key')){
        if(typeof group.key!=='string'||!/^[a-f0-9]{64}$/.test(group.key)||keys.has(group.key))invalid();
        keys.add(group.key);
      }
      if(typeof group.label!=='string'||group.label.length>160||!count(group.included)||group.included>end-start||
         !Array.isArray(group.counts)||group.counts.length!==bins.length||Array.from(group.counts).some(n=>!count(n))||
         group.counts.reduce((sum,n)=>sum+n,0)!==group.included)invalid();
      if(fit)validateDistributionFit(group.distributionFit,fit,group.included,bins);
      group.counts.forEach((n,index)=>{totals[index]+=n;});
    }
    if(keys.size&&keys.size!==groups.length||totals.some((n,index)=>n!==bins[index].count))invalid();
  }else if(fit)validateDistributionFit(result.distributionFit,fit,observations.included,bins);
  return structuredClone({ schemaVersion:input.schemaVersion,request,provenance,observations,warnings,result });
}

export function validateHistogramSource(request, snapshot, registry) {
  const { datasetId,version:revision,datasetSchemaVersion,columnId } = request.source;
  const dataset = registry.get(datasetId,revision);
  const column = dataset.columns.find(candidate => candidate.id === columnId);
  if(request.options.grouping){
    const {values}=histogramGroupColumns(dataset,request);
    if(request.options.grouping.kind==='columns'&&values.some(({column},index)=>{
      const group=snapshot.result.groups[index];
      return group.label!==column.name.slice(0,160)||group.key&&group.key!==histogramCategoryKey('column',column.id);
    }))invalid();
  }
  if (dataset.schemaVersion !== datasetSchemaVersion || !column || !['number','integer'].includes(column.type) ||
      column.roles.some(role => ['identifier','nominal','ordinal'].includes(role)) ||
      snapshot.provenance.unit !== (column.unit ?? null) ||
      snapshot.provenance.selection.end > dataset.rowCount ||
      (!request.selection && snapshot.provenance.selection.end !== dataset.rowCount)) invalid();
}
