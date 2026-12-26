// Results of the same analysis can share a title. These names say what differs between them: the columns first,
// then the settings of the analysis, and how the chart looks only when nothing else tells them apart.
const lower=value=>value.replace(/([a-z\d])([A-Z])/g,'$1 $2').replace(/[-_]/g,' ').toLowerCase();
const percent=value=>Number((value<=1?value*100:value).toFixed(4))+'%';
const either=(yes,no)=>value=>value?yes:no;
const limit=name=>value=>value==null?'no '+name:name+' '+value;
const named=table=>value=>table[value]??lower(String(value));
const COLUMNS={
 columnIds:'',measurements:'',series:'',additionalMeasurementIds:'with ',columnId:'',
 categoryColumnId:'by ',category:'by ',groupColumnId:'by ',groupingColumnIds:'by ',groupColumnIds:'by ',groups:'by ',facets:'panels by ',subgroupColumnId:'subgroups ',subgroup:'subgroups ',thenBy:'then by ',
 stageColumnId:'stages ',periodColumnId:'periods ',subjectColumnId:'pairs ',x:'X ',y:'Y ',z:'Z ',xColumnId:'X ',yColumnId:'Y ',size:'size ',color:'color ',secondary:'second Y ',
};
const WITHOUT={'by ':'no groups','subgroups ':'no subgroups','stages ':'no stages','periods ':'no periods','size ':'no size column','color ':'no color column'};
const SETTINGS={
 alternative:named({'two-sided':'two-sided',less:'one-sided (less)',greater:'one-sided (greater)'}),
 test:either('with test','no test'),hypothesized:limit('hypothesized mean'),difference:limit('hypothesized difference'),
 equalVariances:either('equal variances','unequal variances'),
 comparison:named({tukey:'Tukey',fisher:'Fisher',dunnett:'Dunnett',mcb:'Hsu MCB',none:'no comparisons'}),
 errorRate:value=>'error rate '+value+'%',interaction:either('with interaction','no interaction'),
 confidence:value=>value?percent(value)+' confidence':'no confidence band',confidenceLevel:value=>percent(value)+' confidence','regression.level':value=>percent(value)+' confidence',
 'specifications.lsl':limit('LSL'),'specifications.usl':limit('USL'),'specifications.target':limit('target'),'specLimits.lower':limit('LSL'),'specLimits.upper':limit('USL'),
 mode:value=>lower(String(value)),distribution:value=>value==='none'?'no fitted distribution':value==='auto'?'automatic distribution':lower(String(value))+' distribution',
 bins:value=>value==null?'automatic bins':value+' bins','histogram.bins':value=>value==null?'automatic bins':value+' bins',smoothing:limit('smoothing'),
 subgroupSize:value=>value==null?'no subgroup size':'subgroups of '+value,sigmaMultiple:value=>value+'σ tolerance',alpha:limit('α'),
 aggregation:named({rows:'row counts'}),top:value=>value==null?'all categories':'top '+value,rows:value=>value?'rows '+value:'all rows',missing:value=>lower(String(value)),
 missingRows:value=>lower(String(value)),linearFit:value=>value==null?'no fitted line':value==='all'?'one fitted line':'fitted line per group',
 estimator:named({rbar:'R-bar',sbar:'S-bar',pooled:'pooled SD'}),nelson:either('Nelson estimate','no Nelson estimate'),boxCox:value=>value==='off'||value==null?'no Box-Cox':'Box-Cox',
};
const LOOKS=/^(graphs|points|orientation|layout|preset|sort|styles|colors|axes|cells|markers|line|linked|subtitle|footnote|guides|showN|variableWidth|connectMeans|rowMode|testReport|allStageLabels|decimals|marker|opacity|pointSize|pointLimit)$|hover|^(raincloud|violin|rails|histogram\.(display|panelTitle|boxShare))|opacity|color|width/i;

function flatten(value,path='',out={}){
 if(value&&typeof value==='object'&&!Array.isArray(value))for(const [key,item] of Object.entries(value))flatten(item,path?path+'.'+key:key,out);
 else out[path]=value;
 return out;
}
const list=names=>names.length>3?names.slice(0,2).join(', ')+' and '+(names.length-2)+' more':names.join(', ');

/** Describes one setting, or returns null when it has no readable value. */
function describe(key,value,columnName){
 const last=key.split('.').at(-1);
 if(Object.hasOwn(COLUMNS,key)){
  const ids=[value].flat().filter(id=>typeof id==='string'),names=ids.map(columnName);
  if(names.every(Boolean)&&(names.length||!value||Array.isArray(value)))return names.length?COLUMNS[key]+list(names):WITHOUT[COLUMNS[key]]??null;
  if(ids.length)return null;
 }
 if(Object.hasOwn(SETTINGS,key)&&value!==undefined)return SETTINGS[key](value);
 const label=lower(last);
 if(value===true)return label;
 if(value===false||value===null||value===undefined||value==='')return 'no '+label;
 if(typeof value==='number')return label+' '+Number(value.toPrecision(6));
 if(typeof value==='string'){
  const name=columnName(value);
  // An unknown long key, such as the ID of a deleted column, says nothing.
  return name?label+' '+name:/^[\w-]{20,}$/.test(value)?null:label+' '+value;
 }
 if(Array.isArray(value)&&value.length&&value.every(columnName))return label+' '+list(value.map(columnName));
 return Array.isArray(value)&&value.length&&value.every(item=>['string','number'].includes(typeof item))?label+' '+list(value.map(String)):null;
}

function *combinations(items,size,start=0){
 if(!size){yield [];return;}
 for(let index=start;index<=items.length-size;index++)for(const rest of combinations(items,size-1,index+1))yield [items[index],...rest];
}

/**
 * results are {id,title,request}. Returns a map from the ID of each result that shares its title to {label, details}:
 * the shortest text that tells it apart, and everything that differs. columnName(id) gives a column's name.
 */
export function repeatNames(results,columnName=()=>undefined){
 const found=new Map(),shared=new Map();
 for(const result of results)shared.set(result.title,[...(shared.get(result.title)??[]),result]);
 for(const group of shared.values()){
  if(group.length<2)continue;
  const settings=group.map(({request})=>{
   const {datasetId,version,datasetSchemaVersion,...columns}=request?.source??{};
   // The source column repeats the first of these lists.
   if(['columnIds','measurements','series'].some(key=>request?.options?.[key]))delete columns.columnId;
   return flatten({...columns,...request?.options});
  });
  const keys=[...new Set(settings.flatMap(Object.keys))].filter(key=>new Set(settings.map(item=>JSON.stringify(item[key]))).size>1);
  const rank=key=>Object.hasOwn(COLUMNS,key)?0:Object.hasOwn(SETTINGS,key)?1:LOOKS.test(key)?3:2;
  const texts=keys.map(key=>({rank:rank(key),values:settings.map(item=>describe(key,item[key],columnName))}))
   .filter(({values})=>values.every(value=>value!==null)&&new Set(values).size>1).sort((a,b)=>a.rank-b.rank);
  // Each result gets the fewest settings that no other result shares, so its tab stays short.
  const plain=texts.filter(item=>item.rank<3),apart=(index,picked)=>group.filter((_,other)=>picked.every(({values})=>values[other]===values[index]));
  group.forEach(({id},index)=>{
   let picked=[],alike=group;
   for(const from of [plain,texts]){
    for(let size=1;size<=3&&alike.length>1;size++)for(const some of combinations(from.slice(0,10),size)){
     const left=apart(index,some);
     if(left.length<alike.length){picked=some;alike=left;}
    }
    if(alike.length===1)break;
   }
   const words=picked.map(({values})=>values[index]);
   // Runs with the same settings are numbered in the order they were made.
   const run='run '+(alike.findIndex(result=>result.id===id)+1);
   if(alike.length>1)words.push(run);
   found.set(id,{label:words.join(', '),details:[...new Set(texts.map(({values})=>values[index]))].slice(0,8).join(', ')||run});
  });
 }
 return found;
}
