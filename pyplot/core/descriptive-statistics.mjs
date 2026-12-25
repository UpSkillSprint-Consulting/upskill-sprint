import {DataError} from './data-error.mjs';
import {histogramCounts,histogramEdges,numericProfile,successiveDifferenceVariance} from './profile-numeric.mjs';
import {tupleKey} from './profile-discrete.mjs';
import {formatExplorerValue} from './explorer-values.mjs';

export const DESCRIPTIVE_STATISTICS = 'descriptive';
export const MAX_DESCRIPTIVE_VARIABLES = 12;
export const MAX_DESCRIPTIVE_LEVELS = 5;
export const MAX_DESCRIPTIVE_ROWS = 200;

export const DESCRIPTIVE_METRICS = [
  ['Center and spread', [
    ['mean','Mean',true], ['standardError','SE of mean',true], ['sampleStdDev','Standard deviation',true],
    ['sampleVariance','Variance'], ['coefficientOfVariation','Coefficient of variation (%)'],
    ['trimmedMean','5% trimmed mean'], ['sum','Sum'], ['min','Minimum',true],
    ['max','Maximum',true], ['range','Range'], ['sumOfSquares','Sum of squares']
  ]],
  ['Distribution', [
    ['q1','First quartile',true], ['median','Median',true], ['q3','Third quartile',true],
    ['iqr','Interquartile range'], ['mode','Mode'], ['sampleSkewness','Skewness'],
    ['sampleExcessKurtosis','Excess kurtosis'], ['mssd','MSSD']
  ]],
  ['Counts and percentages', [
    ['eligible','N eligible',true], ['nonmissing','N nonmissing'], ['missing','N missing',true], ['total','N total'],
    ['cumulativeN','Cumulative N'], ['percent','Percent'], ['cumulativePercent','Cumulative percent']
  ]]
];
export const DESCRIPTIVE_FIELDS = DESCRIPTIVE_METRICS.flatMap(([, metrics]) => metrics);
export const DEFAULT_DESCRIPTIVE_METRICS = DESCRIPTIVE_FIELDS.filter(([, , selected]) => selected).map(([key]) => key);
export const DESCRIPTIVE_GRAPHS = [['histogram','Histogram'], ['box','Box plot']];
const ranked = new Set(['q1','median','q3','iqr','mode','trimmedMean']);
const unavailable = reason => ({value:null,reason});
const groupOrder = new Intl.Collator('en',{numeric:true});

export function normalizeDescriptiveOptions(args, lookup, measurementIds) {
  const {groupIds = [], metrics = DEFAULT_DESCRIPTIVE_METRICS, graphs = []} = args;
  const validList = (list, max, isValid) => Array.isArray(list) && list.length <= max &&
    new Set(list).size === list.length && Array.from(list).every(isValid);
  if (!validList(groupIds, MAX_DESCRIPTIVE_LEVELS, id => lookup.has(id) && !measurementIds.includes(id)) ||
      !validList(metrics, DESCRIPTIVE_FIELDS.length, id => DESCRIPTIVE_FIELDS.some(([key]) => key === id)) ||
      !metrics.length || !validList(graphs, DESCRIPTIVE_GRAPHS.length, id => DESCRIPTIVE_GRAPHS.some(([key]) => key === id))) {
    throw new DataError('INVALID_PROFILE_REQUEST','Choose distinct grouping columns, at least one statistic, and supported graphs.');
  }
  return {groupIndices:groupIds.map(id => lookup.get(id)), metrics, graphs};
}

function compareLevels(a,b) {
  for (let level=0; level<a.labels.length; level++) {
    const x=a.labels[level], y=b.labels[level];
    if (Object.is(x,y)) continue;
    if (typeof x===typeof y && typeof x==='number' && x!==y) return x<y ? -1 : 1;
    const left=String(x),right=String(y);
    const order=groupOrder.compare(left,right);
    if (order) return order;
    if(left!==right)return left<right?-1:1;
    if(typeof x!==typeof y)return typeof x<typeof y?-1:1;
    if(x===0&&y===0)return Object.is(x,-0)?-1:1;
  }
  return 0;
}

function formatGroupLabels(groups,levels,reader) {
  const columns=levels.map(level=>reader.storedType(level.index)??level.column.type);
  const colliding=columns.map((type,index)=>{
    const seen=new Map();
    return groups.some(({labels})=>{
      const value=labels[index];
      const display=formatExplorerValue(value,type);
      if(seen.has(display)&&!Object.is(seen.get(display),value))return true;
      seen.set(display,value);
      return false;
    });
  });
  for(const group of groups)group.display=group.labels.map((value,index)=>
    colliding[index]&&typeof value==='string'?JSON.stringify(value):formatExplorerValue(value,columns[index]));
}

export async function describeColumns({start,end,options}, reader, measures, levels, work) {
  const {metrics,graphs,ratioScale}=options;
  const histogram=graphs.includes('histogram'),box=graphs.includes('box');
  const grouped=new Map(), excludedGroups={missing:0,invalid:0,unresolved:0,censored:0};
  const addGroup=(key,labels)=>{
    if (grouped.size>=Math.floor(MAX_DESCRIPTIVE_ROWS/measures.length)) {
      throw new DataError('OUTPUT_LIMIT','This selection exceeds '+MAX_DESCRIPTIVE_ROWS+' variable and subgroup combinations. Use fewer variables or grouping levels.');
    }
    const group={labels,rows:[]};
    grouped.set(key,group);
    return group;
  };
  if (!levels.length) addGroup('[]',[]);
  for (let row=start;row<end;row++) {
    if (reader.hidden(row)) {
      if ((row-start+1)%2048===0) await work.check();
      continue;
    }
    const labels=levels.map(level=>reader.value(row,level.index));
    const excluded=levels.map((level,i)=>level.validate(labels[i]).state).find(state=>state!=='valid');
    if (excluded) excludedGroups[excluded]++;
    else {
      const key=tupleKey(labels);
      if (key===null || labels.some(value=>typeof value==='string' && value.length>256)) {
        throw new DataError('OUTPUT_LIMIT','A grouping label exceeds 256 characters. Choose shorter category labels.');
      }
      (grouped.get(key)??addGroup(key,labels)).rows.push(row);
    }
    if ((row-start+1)%2048===0) await work.check();
  }
  const groups=[...grouped.values()].sort(compareLevels);
  formatGroupLabels(groups,levels,reader);
  work.advance(Object.values(excludedGroups).reduce((sum,count)=>sum+count,0)*measures.length);
  const distribution=graphs.length>0||metrics.some(metric=>ranked.has(metric));
  const rows=[],scales=Object.create(null);
  for (const {index,column,validate} of measures) {
    let eligibleTotal=0,minimum=Infinity,maximum=-Infinity;
    const measureRows=[],histogramValues=[];
    for (const group of groups) {
      const values=new Float64Array(group.rows.length);
      let eligible=0,missing=0;
      for (let i=0;i<group.rows.length;i++) {
        const value=reader.value(group.rows[i],index);
        const {state}=validate(value);
        if (state==='valid' && typeof value==='number') values[eligible++]=value;
        if (state==='missing') missing++;
        if ((i+1)%2048===0) {work.advance(2048);await work.check();}
      }
      work.advance(group.rows.length%2048);
      const data=values.subarray(0,eligible);
      const mssd=metrics.includes('mssd')?await successiveDifferenceVariance(data,work.check):null;
      const profile=await numericProfile(data,{percentiles:[],ratioScale,includeHistogram:false,
        detail:distribution?'distribution':'summary'},work.check);
      const trim=Math.round(eligible*.05);
      const trimmed=metrics.includes('trimmedMean')&&trim
        ? (await numericProfile(data.subarray(trim,eligible-trim),{detail:'summary'},work.check)).metrics.mean : profile.metrics.mean;
      const total=group.rows.length;
      const selected={...profile.metrics, eligible,nonmissing:total-missing,missing,total,mssd,trimmedMean:trimmed,
        q1:profile.box?.q1??unavailable('NO_OBSERVATIONS'),q3:profile.box?.q3??unavailable('NO_OBSERVATIONS'),
        mode:profile.modes?.count?profile.modes:unavailable(eligible?'NO_REPEATED_VALUES':'NO_OBSERVATIONS')};
      eligibleTotal+=eligible;
      if(eligible&&graphs.length){
        minimum=Math.min(minimum,profile.metrics.min.value);
        maximum=Math.max(maximum,profile.metrics.max.value);
      }
      if(histogram)histogramValues.push(data);
      measureRows.push({measurementId:column.id,variable:column.name,unit:column.unit,labels:group.display,eligible,
        excluded:total-eligible-missing, metrics:Object.fromEntries(metrics.map(key=>[key,selected[key]])),
        ...(box?{box:profile.box}:{})});
      await work.check();
    }
    if(graphs.length&&eligibleTotal){
      const scale={domain:[minimum,maximum]};
      scales[column.id]=scale;
      if(histogram){
        scale.edges=histogramEdges(minimum,maximum,eligibleTotal,null);
        scale.countMax=0;
        for(const [index,data] of histogramValues.entries()){
          if(!data.length)continue;
          const counts=(await histogramCounts(data,scale.edges,work.check)).map(bin=>bin.count);
          measureRows[index].histogram=counts;
          scale.countMax=Math.max(scale.countMax,...counts);
          await work.check();
        }
      }
    }
    let cumulative=0;
    for (const row of measureRows) {
      cumulative+=row.eligible;
      if (metrics.includes('cumulativeN')) row.metrics.cumulativeN=cumulative;
      if (metrics.includes('percent')) row.metrics.percent=eligibleTotal?100*row.eligible/eligibleTotal:unavailable('NO_OBSERVATIONS');
      if (metrics.includes('cumulativePercent')) row.metrics.cumulativePercent=eligibleTotal?100*cumulative/eligibleTotal:unavailable('NO_OBSERVATIONS');
      rows.push(row);
    }
  }
  return {levels:levels.map(({column})=>column.name),metrics,graphs,excludedGroups,rows,scales};
}
