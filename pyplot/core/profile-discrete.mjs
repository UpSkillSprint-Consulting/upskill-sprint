const MAX_CATEGORIES=20000;
const MAX_HELD_TEXT=262144;
const LABEL_UNITS=128;
const NEGATIVE_ZERO=Symbol('negative zero');
const keyOf=value=>Object.is(value,-0)?NEGATIVE_ZERO:value;
const unkey=key=>key===NEGATIVE_ZERO?-0:key;

function label(value){
 if(typeof value!=='string'||value.length<=LABEL_UNITS)return {value,truncated:false};
 let trimmed=value.slice(0,LABEL_UNITS);
 if(/[\ud800-\udbff]$/.test(trimmed))trimmed=trimmed.slice(0,-1);
 return {value:trimmed,truncated:true};
}

export function createFrequencyCounter(){
 let map=new Map(),textUnits=0;
 return {
  get limited(){return map===null;},
  limit(){map=null;},
  observe(value){
   if(!map)return;
   const key=keyOf(value),previous=map.get(key);
   if(previous!==undefined){map.set(key,previous+1);return;}
   textUnits+=typeof value==='string'?value.length:0;
   if(map.size===MAX_CATEGORIES||textUnits>MAX_HELD_TEXT){map=null;return;}
   map.set(key,1);
  },
  async finish(eligible,total,checkpoint,{limit=20,details=true}={}){
   if(!map)return {limited:true,distinct:null,frequencies:[],otherCount:eligible,duplicates:null,modes:null};
   let groups=0,rows=0,highest=0,modeCount=0;
   const leaders=[],least=[];
   let index=0;
   for(const [key,count] of map){
    if(count>1){groups++;rows+=count;}
    if(count>highest){highest=count;modeCount=0;}
    if(count===highest)modeCount++;
    if(limit){
     const found={key,count,index};
     place(leaders,found,(a,b)=>b.count-a.count||a.index-b.index,limit);
     if(details)place(least,found,(a,b)=>a.count-b.count||a.index-b.index,Math.min(5,limit));
    }
    if(++index%1024===0)await checkpoint();
   }
   const entry=({key,count})=>({...label(unkey(key)),count,validFraction:eligible?count/eligible:null,totalFraction:total?count/total:null});
   const frequencies=details?leaders.map(entry):[];
   return {limited:false,distinct:map.size,frequencies,leastFrequent:least.map(entry),
    otherCount:details?eligible-frequencies.reduce((sum,category)=>sum+category.count,0):0,
    duplicates:{distinct:map.size,groups,rows,extra:rows-groups},
    modes:highest>1?{values:leaders.filter(item=>item.count===highest).map(entry),count:highest,truncated:modeCount>leaders.length}:null};
  }
 };
}

function place(items,value,compare,limit){
 const before=items.findIndex(item=>compare(value,item)<0);
 if(before>=0)items.splice(before,0,value);
 else if(items.length<limit)items.push(value);
 if(items.length>limit)items.pop();
}

export async function temporalProfile(values,type,checkpoint){
 if(!values.length)return {earliest:null,latest:null,span:null,unit:type==='date'?'days':'milliseconds',distinct:0,groups:[]};
 let earliest=Infinity,latest=-Infinity;
 for(let i=0;i<values.length;i++){
  earliest=Math.min(earliest,values[i]);latest=Math.max(latest,values[i]);
  if((i+1)%2048===0)await checkpoint();
 }
 values.sort();
 await checkpoint(true);
 const time=type==='time',duration=type==='duration';
 const exactSpan=BigInt(latest)-BigInt(earliest),numericSpan=latest-earliest;
 const span=BigInt(numericSpan)===exactSpan?numericSpan:null;
 const year=value=>new Date(type==='date'?value*86400000:value).getUTCFullYear();
 const first=duration?earliest:time?0:year(earliest),last=duration?latest:time?23:year(latest);
 const step=duration?Math.max(1,Math.ceil((last-first+1)/24)):time?1:Math.max(1,Math.ceil((last-first+1)/24));
 const groups=duration&&!Number.isSafeInteger(numericSpan)?[]:Array.from({length:Math.floor((last-first)/step)+1},(_,index)=>{
  const lo=first+index*step,hi=Math.min(last,lo+step-1);
  const name=time?String(lo).padStart(2,'0')+':00':lo===hi?String(lo):lo+'–'+hi;
  return {label:name,count:0};
 });
 let distinct=0;
 for(let i=0;i<values.length;i++){
  if(!i||values[i]!==values[i-1])distinct++;
  const group=duration?values[i]:time?Math.floor(values[i]/3600000):year(values[i]);
  if(groups.length)groups[Math.min(groups.length-1,Math.floor((group-first)/step))].count++;
  if((i+1)%2048===0)await checkpoint();
 }
 return {earliest,latest,span,spanReason:span===null?'UNREPRESENTABLE_SPAN':null,unit:type==='date'?'days':'milliseconds',
  grouping:time?'hour of day':duration?'duration in milliseconds':'UTC calendar year',distinct,groups,
  groupingReason:!groups.length?'SPAN_EXCEEDS_SAFE_INTEGER_GROUPING':null};
}

export function tupleKey(values){
 const textUnits=values.reduce((sum,value)=>sum+(typeof value==='string'?value.length:0),0);
 return textUnits>16384?null:JSON.stringify(values.map(value=>Object.is(value,-0)?['-zero']:[typeof value,value]));
}
