import {SHEET_COLUMNS} from './sheet-size.mjs';
import {DataError,TYPES,MAX_CELL_EDITS} from './dataset.mjs';
import {rowStore} from './data-access.mjs';
import {yieldToEventLoop} from './ingest/yield-to-event-loop.mjs';
import {formatExplorerValue} from './explorer-values.mjs';
import {createObservationValidator} from './validation-values.mjs';
import {MAX_FILTER_VALUES,filterKey,rowFilterTests} from './row-filter.mjs';
import {TYPED_NUMBER} from './sheet-size.mjs';
import {cleanOptions,planClean} from './column-clean.mjs';
import {quickStats} from './column-stats.mjs';
import {markOf,mergeMarks} from './column-marks.mjs';
import {TEMPORAL_TYPES} from './temporal.mjs';

export const EXPLORER_PAGE_ROWS=80;
export const EXPLORER_PAGE_COLUMNS=12;
const MAX_TEXT=256, SLICE=2048;
const fail=(code,message)=>{throw new DataError(code,message);};
const abort=signal=>{if(signal?.aborted)fail('ABORTED','Explorer operation cancelled');};
function checkpoints(signal){
 let last=-Infinity;
 return ()=>{
  abort(signal);
  // Count work cheaply and yield on elapsed time. Yielding after every small
  // slice over a merge sort can swamp slower browser worker schedulers.
  if(performance.now()-last<8)return null;
  return yieldToEventLoop().then(()=>{last=performance.now();abort(signal);});
 };
}
function fields(input,keys){
 if(!input||Object.getPrototypeOf(input)!==Object.prototype&&Object.getPrototypeOf(input)!==null||
  Object.keys(input).some(k=>!keys.includes(k)))fail('INVALID_EXPLORER_REQUEST','Invalid explorer request');
}
function integer(v,min,max){
 if(!Number.isSafeInteger(v)||v<min||v>max)fail('INVALID_EXPLORER_REQUEST','Explorer offset or limit is invalid');
 return v;
}
function columnIndex(metadata,id){
 const c=metadata.columns.findIndex(x=>x.id===id);
 if(c<0)fail('UNKNOWN_COLUMN','Column not found');
 return c;
}
export function compileObservationFilter(filter,metadata,reader){
 fields(filter,['columnId','state']);
 const index=columnIndex(metadata,filter.columnId);
 if(!['valid','missing','blank','invalid','censored','unresolved'].includes(filter.state))
  fail('INVALID_EXPLORER_REQUEST','Invalid filter');
 const column=metadata.columns[index];
 const validate=createObservationValidator(column,column.validationPolicy??metadata.validationPolicy,reader.storedType(index));
 return {index,state:filter.state,matches(row){
  const value=reader.value(row,index);
  return (value===''?'blank':validate(value).state)===filter.state;
 }};
}
const primitives=['string','number','boolean'];
function compare(a,b,direction){
 if(a===b)return 0;
 if(a===null)return 1;
 if(b===null)return -1;
 const x=primitives.indexOf(typeof a),y=primitives.indexOf(typeof b);
 return direction*(x!==y?x-y:a<b?-1:1);
}
async function sortRows(rows,count,read,column,direction,checkpoint){
 let from=rows,to=new Uint32Array(count);
 for(let span=1;span<count;span*=2){
  let work=0;
  for(let lo=0;lo<count;lo+=span*2){
   const mid=Math.min(count,lo+span),hi=Math.min(count,lo+span*2);
   let a=lo,b=mid;
   for(let out=lo;out<hi;out++){
    to[out]=b>=hi||a<mid&&compare(read(from[a],column),read(from[b],column),direction)<=0?from[a++]:from[b++];
    if(++work===SLICE){work=0;const wait=checkpoint();if(wait)await wait;}
   }
  }
  [from,to]=[to,from];
 }
 return from;
}

export function createExplorerData(registry){
 const store=rowStore(registry),history=new Map();
 let cached;
 function change(reader,request,validators){
  fields(request,['rowIndex','rowId','columnId','value']);
  const {metadata:m,rowId}=reader;
  const row=integer(request.rowIndex,0,m.rowCount-1),column=columnIndex(m,request.columnId),{value}=request;
  if(request.rowId!==rowId(row))fail('VERSION_CONFLICT','The source row changed');
  if(typeof value==='string'&&value.length>32767)fail('DATASET_LIMIT','Edited cell text exceeds 32,767 characters');
  if(!validators.has(column)){
   const meta=m.columns[column];
   validators.set(column,createObservationValidator(meta,meta.validationPolicy??m.validationPolicy,reader.storedType(column)));
  }
  if(value!==''&&validators.get(column)(value).state==='invalid')fail('INVALID_CELL','Value does not match the declared column type');
  return {row,column,value};
 }
 function editState(id,version){
  const state=history.get(id);
  return state?.version===version?state:{version,undo:[],redo:[]};
 }
 async function apply(reader,requests,signal){
  abort(signal);
  const validators=new Map(),edits=Array.from(requests,request=>change(reader,request,validators));
  const {id,version}=reader.metadata,state=editState(id,version);
  const coordinates=edits.map(({row,column})=>({row,column}));
  const next=await registry.reviseCells(id,version,edits,{signal});
  history.set(id,{version:next.version,undo:[...state.undo,{before:version,after:next.version,coordinates}],redo:[]});
  return next;
 }
 // The changes one Clean would make. Hidden rows are left out, so they neither change nor count.
 async function cleanPlan(reader,request,signal){
  const m=reader.metadata,index=columnIndex(m,request.columnId),column=m.columns[index],options=cleanOptions(request.clean);
  const type=[column.type,reader.storedType(index)].find(item=>item==='boolean'||TEMPORAL_TYPES.includes(item));
  if(type)fail('INVALID_CLEAN_REQUEST','Clean works on numbers, and this column holds '+(type==='boolean'?'true and false':type==='duration'?'durations':'dates or times')+'.');
  // Numbers that the column's own rules call missing or invalid are not in analyses, so they do not count here either.
  const policy=column.validationPolicy??m.validationPolicy;
  const check=policy&&['number','integer'].includes(column.type)?createObservationValidator(column,policy,reader.storedType(index)):null;
  const cells=[],checkpoint=checkpoints(signal);let work=0,hidden=0;
  for(let row=0;row<m.rowCount;row++){
   if(++work>=SLICE){work=0;const wait=checkpoint();if(wait)await wait;}
   if(reader.hidden(row)){hidden++;continue;}
   const value=reader.value(row,index);
   cells.push({row,id:reader.rowId(row),value,...(check&&typeof value==='number'&&check(value).state!=='valid'?{skip:true}:{})});
  }
  abort(signal);
  const {changes,summary}=planClean(cells,options);
  // A text column keeps its numbers as text.
  if(column.type==='text')for(const change of changes)if(typeof change.to==='number')change.to=String(change.to);
  return {index,column,changes,summary,hidden};
 }
 const open=(request,keys)=>{
  fields(request,['datasetId','version',...keys]);
  integer(request.version,1,Number.MAX_SAFE_INTEGER);
  return store.open(request.datasetId,request.version);
 };
 return Object.freeze({
  invalidate(){cached=null;},
  forget(id){history.delete(id);},
  editHistory(id,version){const state=editState(id,version);return {undo:!!state.undo.length,redo:!!state.redo.length};},
  async page(request,signal){
   abort(signal);
   const reader=open(request,['query','offset','limit','columnOffset','columnLimit','allRows','find']),m=reader.metadata;
   // The worksheet's own filter hides rows, unless a request needs every row.
   const filtered=Boolean(m.rowFilter)&&request.allRows!==true;
   const offset=integer(request.offset??0,0,m.rowCount),limit=integer(request.limit??EXPLORER_PAGE_ROWS,1,EXPLORER_PAGE_ROWS);
   const colStart=integer(request.columnOffset??0,0,m.columnCount),width=integer(request.columnLimit??EXPLORER_PAGE_COLUMNS,1,SHEET_COLUMNS);
   const q=request.query??{};
   fields(q,['search','searchColumnId','filter','sort']);
   const search=q.search??'';
   if(typeof search!=='string'||search.length>MAX_TEXT)fail('INVALID_EXPLORER_REQUEST','Search is too long or invalid');
   const needle=search.toLowerCase();
   const searchIndex=q.searchColumnId===undefined?-1:columnIndex(m,q.searchColumnId);
   const filter=q.filter===undefined?null:compileObservationFilter(q.filter,m,reader);
   let sortIndex=-1,direction=1;
   if(q.sort!==undefined){
    fields(q.sort,['columnId','direction']);
    sortIndex=columnIndex(m,q.sort.columnId);
    if(!['asc','desc'].includes(q.sort.direction))fail('INVALID_EXPLORER_REQUEST','Invalid sort direction');
    direction=q.sort.direction==='desc'?-1:1;
   }
   const key=JSON.stringify([m.id,m.version,needle,searchIndex,filter?.index??-1,filter?.state,sortIndex,direction,filtered]);
   let indices=null,total=m.rowCount;
   if(needle||filter||sortIndex>=0||filtered){
    if(cached?.key!==key){
     const checkpoint=checkpoints(signal);
     cached=null;
     indices=new Uint32Array(m.rowCount);total=0;
     let work=0;
     for(let i=0;i<m.rowCount;i++){
      if(++work>=SLICE){work=0;const wait=checkpoint();if(wait)await wait;}
      if(filtered&&reader.hidden(i)||filter&&!filter.matches(i))continue;
      if(needle){
       let found=false;
       const first=searchIndex<0?0:searchIndex,last=searchIndex<0?m.columnCount:searchIndex+1;
       for(let j=first;j<last;j++){
        if(++work>=SLICE){work=0;const wait=checkpoint();if(wait)await wait;}
        const value=reader.value(i,j);
        const type=reader.storedType(j);
        if(value!==null&&formatExplorerValue(value,type).toLowerCase().includes(needle)){found=true;break;}
       }
       if(!found)continue;
      }
      indices[total++]=i;
     }
     if(sortIndex>=0)indices=await sortRows(indices,total,reader.value,sortIndex,direction,checkpoint);
     abort(signal);
     cached={key,indices,total};
    }else({indices,total}=cached);
   }
   // Where one source row is shown, or -1 when a filter hides it.
   const found=request.find===undefined?null:indices?indices.subarray(0,total).indexOf(integer(request.find,0,m.rowCount)):request.find;
   const columns=m.columns.slice(colStart,colStart+width).map(({id,name,type},i)=>{
    const storedType=reader.storedType(colStart+i);
    return {id,name,type,...(storedType!==type?{storedType}:{})};
   });
   const rows=[];
   for(let i=offset;i<Math.min(total,offset+limit);i++){
    const index=indices?indices[i]:i;
    const values=columns.map((_,j)=>{
     const value=reader.value(index,colStart+j),mark=markOf(m.columns[colStart+j].marks,reader.rowId(index));
     return {...(typeof value==='string'&&value.length>MAX_TEXT?{value:value.slice(0,MAX_TEXT),truncated:true}:{value,truncated:false}),...(mark?{mark}:{})};
    });
    rows.push({index,id:reader.rowId(index),values});
   }
   return {datasetId:m.id,version:m.version,total,offset,columnOffset:colStart,columns,rows,...(found===null?{}:{found}),...(m.rowFilter?{allRows:m.rowCount}:{})};
  },
  // The distinct values of a column with their counts, as the filter list shows them. Like Excel, only the filters of
  // the other columns apply.
  async values(request,signal){
   abort(signal);
   const reader=open(request,['columnId','search']),m=reader.metadata,index=columnIndex(m,request.columnId),type=reader.storedType(index);
   const search=request.search??'';
   if(typeof search!=='string'||search.length>MAX_TEXT)fail('INVALID_EXPLORER_REQUEST','Search is too long or invalid');
   const needle=search.trim().toLowerCase(),others=rowFilterTests(m.rowFilter?.filter(entry=>entry.columnId!==request.columnId),m.columns,reader.storedType);
   const found=new Map(),checkpoint=checkpoints(signal);
   let blanks=0,more=false,work=0;
   for(let row=0;row<m.rowCount;row++){
    if(++work>=SLICE){work=0;const wait=checkpoint();if(wait)await wait;}
    if(others.some(([column,shown])=>!shown(reader.value(row,column))))continue;
    const value=reader.value(row,index);
    if(value===null||value===''){blanks++;continue;}
    const key=filterKey(value),item=found.get(key);
    if(item){item.count++;continue;}
    if(needle&&!formatExplorerValue(value,type).toLowerCase().includes(needle))continue;
    if(found.size>=MAX_FILTER_VALUES){more=true;continue;}
    found.set(key,{value,count:1});
   }
   const items=[...found.values()].sort((a,b)=>compare(a.value,b.value,1)).map(({value,count})=>({value,count,label:formatExplorerValue(value,type).slice(0,MAX_TEXT)}));
   return {columnId:request.columnId,items,blanks,more};
  },
  // Replaces the filter of one column, or removes it. Without a column, removes all filters.
  filter(request){
   const {metadata:m}=open(request,['columnId','values','condition']),{columnId,values,condition}=request;
   if(columnId!==undefined)columnIndex(m,columnId);
   const state=editState(m.id,m.version),others=columnId===undefined?[]:(m.rowFilter??[]).filter(entry=>entry.columnId!==columnId);
   const rowFilter=[...others,...(values||condition?[{columnId,...(values?{values}:{}),...(condition?{condition}:{})}]:[])];
   const next=registry.revise(m.id,m.version,{rowFilter:rowFilter.length?rowFilter:null});
   history.set(m.id,{version:next.version,undo:[...state.undo,{before:m.version,after:next.version}],redo:[]});
   return next;
  },
  // Deletes, duplicates, clears or replaces in whole columns or in rows. Rows hidden by a filter are left alone when a
  // column is cleared or searched, as in Excel.
  async bulk(request,signal,beforeCommit){
   const reader=open(request,['axis','action','positions','identities','find','replace','whole','matchCase']),m=reader.metadata;
   const {axis,action,positions,identities}=request,byRow=axis==='row',size=byRow?m.rowCount:m.columnCount;
   if(!byRow&&axis!=='column'||!['delete','duplicate','clear','replace'].includes(action)||!Array.isArray(positions)||!positions.length||
      positions.length>size||!Array.isArray(identities)||identities.length!==positions.length)fail('INVALID_EXPLORER_REQUEST','Choose rows or columns to change.');
   positions.forEach((position,i)=>{
    integer(position,i?positions[i-1]+1:0,size-1);
    if((byRow?reader.rowId(position):m.columns[position].id)!==identities[i])fail('VERSION_CONFLICT','The worksheet row or column changed.');
   });
   let change,read,changed=0;
   if(action==='delete'){
    const ranges=[];
    for(const position of positions){const last=ranges.at(-1);if(last&&last[1]===position-1)last[1]=position;else ranges.push([position,position]);}
    change={remove:{axis,ranges}};
   }else if(action==='duplicate'){
    if(positions.at(-1)-positions[0]!==positions.length-1)fail('INVALID_EXPLORER_REQUEST','Choose rows or columns that are next to each other to duplicate them.');
    change={copy:{axis,index:positions[0],count:positions.length}};
   }else{
    const rows=byRow?new Set(positions):null,touches=row=>rows?rows.has(row):!reader.hidden(row);
    let next=()=>null;
    if(action==='replace'){
     const {find,replace,whole=false,matchCase=false}=request;
     if(typeof find!=='string'||typeof replace!=='string'||find.length>4096||replace.length>4096||typeof whole!=='boolean'||typeof matchCase!=='boolean'||!find&&!whole)
      fail('INVALID_EXPLORER_REQUEST','Enter the text to find.');
     const same=text=>matchCase?text:text.toLowerCase(),want=same(find);
     const pattern=find&&new RegExp(find.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),matchCase?'g':'gi');
     next=(value,column)=>{
      const type=reader.storedType(column),blank=value===null||value==='',text=blank?'':formatExplorerValue(value,type);
      if(whole?same(text)!==want:blank||!same(text).includes(want))return value;
      const result=whole?replace:text.replace(pattern,()=>replace);
      if(result==='')return null;
      if(typeof value==='boolean'&&/^(?:true|false)$/i.test(result))return result.toLowerCase()==='true';
      return TYPED_NUMBER.test(result)&&(typeof value==='number'||['number','integer'].includes(m.columns[column].type))?Number(result):result;
     };
    }
    // Look first, so a search that finds nothing adds no version.
    const touched=new Set(),checkpoint=checkpoints(signal);
    let work=0;
    for(let row=0;row<m.rowCount;row++){
     if(!touches(row))continue;
     for(const column of byRow?m.columns.keys():positions){
      if(++work>=SLICE){work=0;const wait=checkpoint();if(wait)await wait;}
      const value=reader.value(row,column);
      if(!Object.is(next(value,column),value)){changed++;touched.add(column);}
     }
    }
    if(!changed)return {dataset:null,changed};
    change={rewrite:{columns:[...touched].sort((a,b)=>a-b)}};
    read=(row,column,value)=>touches(row)?next(value,column):value;
   }
   const state=editState(m.id,m.version);
   const dataset=await registry.reviseStructure(m.id,m.version,{change,read},{signal,beforeCommit});
   history.set(m.id,{version:dataset.version,undo:[...state.undo,{before:m.version,after:dataset.version}],redo:[]});
   return {dataset,changed};
  },
  // Mean, median, spread and quartiles of the rows shown. A number column counts what analyses count.
  async stats(request,signal){
   abort(signal);
   const reader=open(request,['columnId']),m=reader.metadata,index=columnIndex(m,request.columnId),column=m.columns[index];
   const stored=reader.storedType(index),policy=column.validationPolicy??m.validationPolicy,measured=['number','integer'].includes(column.type);
   const check=measured?createObservationValidator(column,policy,stored):null,numbers=[],checkpoint=checkpoints(signal);
   if([column.type,stored].some(item=>item==='boolean'||TEMPORAL_TYPES.includes(item)))fail('INVALID_EXPLORER_REQUEST','Quick stats works on numbers.');
   let work=0,shown=0,missing=0;
   for(let row=0;row<m.rowCount;row++){
    if(++work>=SLICE){work=0;const wait=checkpoint();if(wait)await wait;}
    if(reader.hidden(row))continue;
    shown++;
    const value=reader.value(row,index),state=check?.(value).state;
    if(state==='missing'||value===null||typeof value==='string'&&!value.trim())missing++;
    else if(typeof value==='number'&&Number.isFinite(value)&&(!check||state==='valid'))numbers.push(value);
    // Numbers kept in a text column.
    else if(!check&&typeof value==='string'&&TYPED_NUMBER.test(value.trim())&&Number.isFinite(Number(value)))numbers.push(Number(value));
   }
   const stats=await quickStats(Float64Array.from(numbers),async()=>{await checkpoint();});
   return {...stats,missing,other:shown-missing-stats.n,shown,rows:m.rowCount};
  },
  // What a Clean would do, without doing it.
  async cleanPreview(request,signal){
   abort(signal);
   const {changes,summary,hidden}=await cleanPlan(open(request,['columnId','clean']),request,signal);
   return {summary,changed:changes.length,hidden,examples:changes.slice(0,3).map(({row,from,to,kind})=>({row,from:typeof from==='string'?from.slice(0,MAX_TEXT):from,to,kind}))};
  },
  // Cleans a column in place, or into a new column beside it. It takes several versions but is one step to undo.
  async clean(request,signal,beforeCommit){
   const reader=open(request,['columnId','clean','name','colour']),m=reader.metadata,{name,colour=true}=request,created=name!==undefined;
   if(typeof colour!=='boolean'||created&&(typeof name!=='string'||!name.trim()||name.length>4096))fail('INVALID_CLEAN_REQUEST','Name the new column.');
   if(created&&m.columns.some(column=>column.name.trim().toLowerCase()===name.trim().toLowerCase()))
    fail('INVALID_CLEAN_REQUEST','This worksheet already has a column named '+name.trim().slice(0,60)+'.');
   const {index,column,changes,summary}=await cleanPlan(reader,request,signal),result={changed:changes.length,summary,created,colour,column:created?name.trim():column.name};
   if(!changes.length)return {...result,dataset:null,coloured:false};
   // Room for every step, and for going back if one fails.
   if(m.version+(created?4:3)>registry.limits.versions)fail('WORKSPACE_LIMIT','Dataset version limit reached');
   const state=editState(m.id,m.version),target=created?index+1:index,to=new Map(changes.map(change=>[change.row,change.to]));
   const change={rewrite:{columns:[target]}},read=(row,_column,value)=>to.has(row)?to.get(row):value;
   // Only the first step asks whether it may commit and can be cancelled. The rest belong to it.
   let next=await registry.reviseStructure(m.id,m.version,created?{change:{copy:{axis:'column',index,count:1}}}:{change,read},{signal,beforeCommit});
   try{
    if(created)next=await registry.reviseStructure(m.id,next.version,{change,read},{});
    const {marks,coloured}=mergeMarks(created?null:column.marks,changes,colour);
    // Whole numbers no longer describe a column that gets 9.74, and analyses would leave that value out.
    const type=column.type==='integer'&&changes.some(item=>item.to!==null&&!Number.isSafeInteger(item.to))?{type:'number'}:{};
    const patch={id:next.columns[target].id,...(created?{name:name.trim()}:{}),...type};
    const revise=extra=>registry.revise(m.id,next.version,{columns:[{...patch,...extra}]});
    result.coloured=coloured;
    if(created||type.type||marks||column.marks){
     try{next=revise({marks});}
     catch(error){
      if(!marks||!['DATASET_LIMIT','WORKSPACE_LIMIT'].includes(error?.code))throw error;
      next=revise({marks:null});result.coloured=false;
     }
    }
   }catch(error){
    next=await registry.reviseStructure(m.id,next.version,{restore:m.version},{});
    history.set(m.id,{...state,version:next.version});
    return {...result,dataset:next,changed:0,coloured:false,failed:error?.message??'The column could not be cleaned.'};
   }
   history.set(m.id,{version:next.version,undo:[...state.undo,{before:m.version,after:next.version}],redo:[]});
   return {...result,dataset:next};
  },
  clearMarks(request){
   const {metadata:m}=open(request,['columnId']),column=m.columns[columnIndex(m,request.columnId)];
   if(!column.marks)return null;
   const state=editState(m.id,m.version),next=registry.revise(m.id,m.version,{columns:[{id:column.id,marks:null}]});
   history.set(m.id,{version:next.version,undo:[...state.undo,{before:m.version,after:next.version}],redo:[]});
   return next;
  },
  cell(request){
   const reader=open(request,['rowIndex','rowId','columnId']),m=reader.metadata;
   const row=integer(request.rowIndex,0,m.rowCount-1),c=columnIndex(m,request.columnId);
   if(reader.rowId(row)!==request.rowId)fail('VERSION_CONFLICT','The source row changed');
   const value=reader.value(row,c);
   if(typeof value==='string'&&value.length>32767)fail('DATASET_LIMIT','Cell is too large for the editor.');
   return value;
  },
  async profile(request,signal){
   abort(signal);
   const reader=open(request,['columnId']),m=reader.metadata;
   if(request.columnId===undefined)return {rows:m.rowCount,columns:m.columnCount,cells:m.rowCount*m.columnCount};
   const c=columnIndex(m,request.columnId);
   const validate=createObservationValidator(m.columns[c],m.columns[c].validationPolicy??m.validationPolicy,reader.storedType(c));
   const checkpoint=checkpoints(signal);
   const counts={valid:0,missing:0,blank:0,invalid:0};
   let min=null,max=null;
   for(let i=0;i<m.rowCount;i++){
    const value=reader.value(i,c),state=value===''?'blank':validate(value).state;
    counts[state]=(counts[state]??0)+1;
    if(state==='valid'&&typeof value==='number'){
     min=min===null?value:Math.min(min,value);
     max=max===null?value:Math.max(max,value);
    }
    if((i+1)%SLICE===0){const wait=checkpoint();if(wait)await wait;}
   }
   return {columnId:request.columnId,counts,min,max};
  },
  async edit(request,signal){
   const reader=open(request,['rowIndex','rowId','columnId','value']);
   const {rowIndex,rowId,columnId,value}=request,{metadata:m}=reader,column=m.columns[columnIndex(m,columnId)],edit={rowIndex,rowId,columnId,value};
   if(column.type!=='integer'||typeof value!=='number'||!Number.isFinite(value)||Number.isInteger(value))return apply(reader,[edit],signal);
   // Whole numbers no longer describe a column that gets 9.74. Both changes are one step to undo.
   if(m.version+3>registry.limits.versions)fail('WORKSPACE_LIMIT','Dataset version limit reached');
   if(rowId!==reader.rowId(integer(rowIndex,0,m.rowCount-1)))fail('VERSION_CONFLICT','The source row changed');
   abort(signal);
   if(createObservationValidator({...column,type:'number'},column.validationPolicy??m.validationPolicy,reader.storedType(columnIndex(m,columnId)))(value).state==='invalid')fail('INVALID_CELL','Value does not match the declared column type');
   const state=editState(m.id,m.version),wider=registry.revise(m.id,m.version,{columns:[{id:columnId,type:'number'}]});
   try{
    const next=await apply(store.open(m.id,wider.version),[edit]);
    history.set(m.id,{version:next.version,undo:[...state.undo,{before:m.version,after:next.version}],redo:[]});
    return next;
   }catch(error){
    const back=await registry.reviseStructure(m.id,wider.version,{restore:m.version},{});
    history.set(m.id,{...state,version:back.version});
    throw error;
   }
  },
  async editBatch(request,signal){
   const reader=open(request,['cells']);
   if(!Array.isArray(request.cells)||!request.cells.length||request.cells.length>MAX_CELL_EDITS)
    fail('INVALID_CELL','Choose up to '+MAX_CELL_EDITS+' cells to edit');
   return apply(reader,request.cells,signal);
  },
  async editStructure(request,signal,beforeCommit){
   const {metadata:m}=open(request,['axis','action','index','to','identity','name']);
   const {axis,action,index,to,identity,name}=request;
   const state=editState(m.id,m.version);
   const next=await registry.reviseStructure(m.id,m.version,{axis,action,index,to,identity,name},{signal,beforeCommit});
   history.set(m.id,{version:next.version,undo:[...state.undo,{before:m.version,after:next.version}],redo:[]});
   return next;
  },
  async extend(request,signal,beforeCommit){
   const {metadata:m}=open(request,['rows','columns','cells']);
   const {rows,columns,cells}=request,state=editState(m.id,m.version);
   const next=await registry.extend(m.id,m.version,{rows,columns,cells},{signal,beforeCommit});
   history.set(m.id,{version:next.version,undo:[...state.undo,{before:m.version,after:next.version}],redo:[]});
   return next;
  },
  async replayEdit(request,signal,beforeCommit){
   const reader=open(request,['direction']);
   const {id,version}=reader.metadata,{direction}=request;
   if(direction!=='undo'&&direction!=='redo')fail('INVALID_EXPLORER_REQUEST','Choose undo or redo');
   const state=editState(id,version),record=state[direction].at(-1);
   if(!record)fail('VERSION_CONFLICT','No worksheet edit is available for this version');
   const target=direction==='undo'?record.before:record.after;
   let next;
   if(record.coordinates){
    const source=store.open(id,target);
    const edits=record.coordinates.map(({row,column})=>({row,column,value:source.value(row,column)}));
    // Replaying a known revision may restore an originally invalid observation.
    next=await registry.reviseCells(id,version,edits,{signal});
   }else next=await registry.reviseStructure(id,version,{restore:target},{signal,beforeCommit});
   const undo=direction==='undo'?state.undo.slice(0,-1):[...state.undo,record];
   const redo=direction==='redo'?state.redo.slice(0,-1):[...state.redo,record];
   history.set(id,{version:next.version,undo,redo});
   return next;
  },
  override(request){
   const {metadata:m}=open(request,['columnId','type']);
   columnIndex(m,request.columnId);
   if(!TYPES.includes(request.type))fail('INVALID_TYPE','Choose a supported column type');
   return registry.revise(m.id,m.version,{columns:[{id:request.columnId,type:request.type}]});
  }
 });
}
