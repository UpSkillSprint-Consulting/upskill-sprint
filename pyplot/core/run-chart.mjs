import {normalCdf} from './scatter-marginal-distributions.mjs';

export const RUN_CHART='run-chart';
export const RUN_CHART_NAME='Run Chart';

function median(values){
 const sorted=values.toSorted((a,b)=>a-b),mid=Math.floor(sorted.length/2);
 return !sorted.length?null:sorted.length%2?sorted[mid]:sorted[mid-1]/2+sorted[mid]/2;
}

function addRun(runs,type,start,end){
 const previous=runs.at(-1);
 if(previous?.type===type){previous.end=end;previous.count++;}
 else runs.push({type,start,end,count:1});
}

function summary(runs,expected,variance,n){
 const observed=runs.length,longest=runs.reduce((max,{count})=>Math.max(max,count),0);
 if(n<3)return {observed,expected,longest,lower:null,upper:null,runs};
 // Minitab reports 1 and 0 for the tails when the median-side run count is degenerate.
 if(variance===0)return {observed,expected,longest,lower:1,upper:0,runs,degenerate:true};
 const z=(observed-expected)/Math.sqrt(variance);
 return {observed,expected,longest,lower:normalCdf(z),upper:normalCdf(-z),runs};
}

export function runChartStage(phase,options){
 const points=phase.points.map(point=>{
  const members=point.members.map(member=>({...member,value:member.raw}));
  const values=members.map(member=>member.value);
  const n=values.length;
  const value=options.statistic==='median'?median(values):n?values.reduce((sum,reading)=>sum+reading/n,0):null;
  return {...point,members,n,value,range:null,iSignals:[],mrSignals:[]};
 });
 const observed=points.filter(point=>point.value!==null);
 const center=median(observed.map(point=>point.value)),n=observed.length;
 const around=[],directions=[];
 let above=0,ties=0,interiorGaps=0;
 for(const [index,point] of observed.entries()){
  const side=point.value>center?'Above median':'At or below median';
  if(point.value>center)above++;
  addRun(around,side,index,index);
  if(!index)continue;
  const previous=observed[index-1];
  // Minitab counts an interior gap as a down segment, and equal values as down.
  // Longest directional run is counted in transitions, excluding missing observations.
  const isGap=point.position>previous.position+1;
  if(isGap)interiorGaps++;
  else if(point.value===previous.value)ties++;
  addRun(directions,!isGap&&point.value>previous.value?'Up':'Down',index-1,index);
 }
 const aroundProduct=2*above*(n-above);
 const medianRuns=summary(around,n?1+aroundProduct/n:null,n>1?
  aroundProduct*(aroundProduct-n)/(n*n*(n-1)):0,n);
 const directionRuns=summary(directions,n>1?(2*n-1)/3:null,n>=3?(16*n-29)/90:0,n);
 const emptyLimits={center:null,scale:null,lower:null,upper:null};
 const location={...emptyLimits,center};
 for(const point of points){point.i=location;point.mr=emptyLimits;}
 return {...phase,points,i:location,mr:emptyLimits,sigma:null,guideSigma:null,boxCoxFit:null,
  lambda:null,extendedFallback:null,subgroupSizeWarning:null,estimatedRanges:0,
  historicalMean:false,historicalSigma:false,estimationCount:n,
  randomness:{medianRuns,directionRuns,ties,interiorGaps,missing:points.length-n,observedPositions:observed.map(point=>point.position)}};
}
