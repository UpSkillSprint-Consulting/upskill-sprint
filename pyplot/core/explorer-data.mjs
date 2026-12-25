import {SHEET_COLUMNS} from './sheet-size.mjs';
import {DataError,TYPES,MAX_CELL_EDITS} from './dataset.mjs';
import {rowStore} from './data-access.mjs';
import {yieldToEventLoop} from './ingest/yield-to-event-loop.mjs';
import {formatExplorerValue} from './explorer-values.mjs';
import {createObservationValidator} from './validation-values.mjs';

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
   const reader=open(request,['query','offset','limit','columnOffset','columnLimit']),m=reader.metadata;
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
   const key=JSON.stringify([m.id,m.version,needle,searchIndex,filter?.index??-1,filter?.state,sortIndex,direction]);
   let indices=null,total=m.rowCount;
   if(needle||filter||sortIndex>=0){
    if(cached?.key!==key){
     const checkpoint=checkpoints(signal);
     cached=null;
     indices=new Uint32Array(m.rowCount);total=0;
     let work=0;
     for(let i=0;i<m.rowCount;i++){
      if(++work>=SLICE){work=0;const wait=checkpoint();if(wait)await wait;}
      if(filter&&!filter.matches(i))continue;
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
   const columns=m.columns.slice(colStart,colStart+width).map(({id,name,type},i)=>{
    const storedType=reader.storedType(colStart+i);
    return {id,name,type,...(storedType!==type?{storedType}:{})};
   });
   const rows=[];
   for(let i=offset;i<Math.min(total,offset+limit);i++){
    const index=indices?indices[i]:i;
    const values=columns.map((_,j)=>{
     const value=reader.value(index,colStart+j);
     return typeof value==='string'&&value.length>MAX_TEXT?{value:value.slice(0,MAX_TEXT),truncated:true}:{value,truncated:false};
    });
    rows.push({index,id:reader.rowId(index),values});
   }
   return {datasetId:m.id,version:m.version,total,offset,columnOffset:colStart,columns,rows};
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
   const {rowIndex,rowId,columnId,value}=request;
   return apply(reader,[{rowIndex,rowId,columnId,value}],signal);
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
