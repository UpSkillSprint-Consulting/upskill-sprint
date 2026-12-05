import {DataError,TYPES,ROLES,DEFAULT_LIMITS} from './dataset.mjs';
const fail=m=>{throw new DataError('INVALID_CONFIGURATION',m);};
const freeze=Object.freeze;
const obj=v=>{if(!v||typeof v!=='object'||Array.isArray(v))fail('Expected configuration object');return v;};
const exact=(v,keys)=>{for(const k of Object.keys(v))if(!keys.includes(k))fail('Unknown configuration field: '+k);};
const text=(v,max=4096)=>{if(typeof v!=='string'||!v.trim()||v.length>max)fail('Invalid configuration text');return v;};
const numeric=t=>['number','integer'].includes(t);
const temporal=t=>['date','time','datetime','duration'].includes(t);
const finite=v=>{if(typeof v!=='number'||!Number.isFinite(v))fail('Expected finite number');return v;};
const scalar=v=>typeof v==='string'&&v.length<=4096||typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v);
function specification(v,type){
 obj(v);exact(v,['lsl','usl','target','basis']);
 if(!numeric(type)||v.lsl===undefined&&v.usl===undefined&&v.target===undefined)fail('Specification requires numeric variable and explicit limits or target');
 const out={};
 for(const k of ['lsl','usl','target'])if(v[k]!==undefined)out[k]=finite(v[k]);
 if(out.lsl!==undefined&&out.usl!==undefined&&out.lsl>=out.usl)fail('LSL must be less than USL');
 if(out.target!==undefined&&(out.lsl!==undefined&&out.target<out.lsl||out.usl!==undefined&&out.target>out.usl))fail('Target outside specifications');
 if(v.basis!==undefined)out.basis=text(v.basis);
 return freeze(out);
}
function column(v,header,index){
 obj(v);exact(v,['id','name','type','roles','unit','decimals','levels','temporal','specification','missingTokens']);
 const id=text(v.id,128);
 if(!/^[A-Za-z0-9_-]+$/.test(id)||!TYPES.includes(v.type))fail('Invalid column identity or type');
 const roles=v.roles??[];
 if(!Array.isArray(roles)||Array.from(roles).some(r=>![...ROLES,'stage','order'].includes(r))||new Set(roles).size!==roles.length)fail('Invalid column roles');
 if(roles.some(r=>['weight','frequency','continuous'].includes(r))&&!numeric(v.type))fail('Role requires numeric variable');
 const out={id,name:text(v.name),originalHeader:header,sourceIndex:index,type:v.type,roles:freeze([...roles])};
 if(v.unit!==undefined)out.unit=text(v.unit,256);
 if(v.decimals!==undefined){if(!numeric(v.type)||!Number.isSafeInteger(v.decimals)||v.decimals<0||v.decimals>15)fail('Invalid display precision');out.decimals=v.decimals;}
 if(v.levels!==undefined){
  if(!Array.isArray(v.levels)||v.levels.length>10000||Array.from(v.levels).some(x=>!scalar(x))||new Set(v.levels).size!==v.levels.length)fail('Invalid category levels');
  // Levels must be values the declared type can actually hold; temporal
  // values are canonicalized later, so source-format levels are not accepted.
  const fits={number:x=>typeof x==='number',integer:x=>Number.isSafeInteger(x),text:x=>typeof x==='string',boolean:x=>typeof x==='boolean'}[v.type];
  if(temporal(v.type)||fits&&Array.from(v.levels).some(x=>!fits(x)))fail('Category levels do not match the column type');
  out.levels=freeze([...v.levels]);
 }
 if(v.temporal!==undefined){
  const t=obj(v.temporal);exact(t,['sourceFormat','timezone','durationUnit']);
  if(!temporal(v.type))fail('Temporal settings require temporal type');
  const normalized={};
  if(t.sourceFormat!==undefined)normalized.sourceFormat=text(t.sourceFormat,256);
  if(t.timezone!==undefined){if(v.type!=='datetime')fail('Timezone requires datetime');const z=text(t.timezone,128);try{new Intl.DateTimeFormat('en',{timeZone:z});}catch{fail('Invalid timezone');}normalized.timezone=z;}
  if(t.durationUnit!==undefined){if(v.type!=='duration'||!['ms','s','min','h','d'].includes(t.durationUnit))fail('Invalid duration unit');normalized.durationUnit=t.durationUnit;}
  out.temporal=freeze(normalized);
 }
 if(v.specification!==undefined)out.specification=specification(v.specification,v.type);
 if(v.missingTokens!==undefined){
  if(!Array.isArray(v.missingTokens)||v.missingTokens.length>100||Array.from(v.missingTokens).some(t=>typeof t!=='string'||t.length>256)||new Set(v.missingTokens).size!==v.missingTokens.length)fail('Invalid missing tokens');
  out.missingTokens=freeze([...v.missingTokens]);
 }
 return freeze(out);
}
export function normalizeConfiguration(value,preview){
 const v=obj(value);
 if(!preview||!Number.isSafeInteger(preview.columnCount)||preview.columnCount<1||preview.columnCount>DEFAULT_LIMITS.columns||!Array.isArray(preview.headers)||preview.headers.length!==preview.columnCount||Array.from(preview.headers).some(h=>typeof h!=='string'||h.length>4096))fail('Preview required');
 if(v.version!==1||typeof v.hasHeaders!=='boolean')fail('Invalid configuration version or header setting');
 exact(v,['version','name','hasHeaders','columns','order','subgroupId','stageId','parser']);
 if(!Array.isArray(v.columns)||v.columns.length!==preview.columnCount)fail('Column count mismatch');
 let units=0;
 const columns=Array.from(v.columns,(c,i)=>{const n=column(c,preview.headers[i],i);units+=JSON.stringify(n).length;if(units>DEFAULT_LIMITS.metadataUnits)fail('Configuration exceeds metadata budget');return n;});
 const byId=new Map(columns.map(c=>[c.id,c]));
 if(byId.size!==columns.length)fail('Duplicate column identity');
 const out={version:1,name:text(v.name),hasHeaders:v.hasHeaders,columns:freeze(columns),columnTypes:freeze(columns.map(c=>c.type))};
 const order=obj(v.order??{kind:'source'});exact(order,['kind','columnId','direction']);
 if(order.kind==='source'){if(order.columnId!==undefined||order.direction!==undefined)fail('Source order cannot have a sort selector');out.order=freeze({kind:'source'});}
 else if(order.kind==='column'&&byId.has(order.columnId)&&['number','integer','date','time','datetime','duration'].includes(byId.get(order.columnId).type)&&['asc','desc'].includes(order.direction))out.order=freeze({kind:'column',columnId:order.columnId,direction:order.direction});
 else fail('Invalid observation ordering');
 for(const k of ['subgroupId','stageId'])if(v[k]!==undefined){if(!byId.has(v[k]))fail('Unknown column reference');out[k]=v[k];}
 if(out.subgroupId!==undefined&&out.subgroupId===out.stageId)fail('Subgroup and stage must remain distinct');
 if(out.subgroupId!==undefined&&!byId.get(out.subgroupId).roles.includes('subgroup'))fail('Subgroup column requires the subgroup role');
 if(out.stageId!==undefined&&!byId.get(out.stageId).roles.includes('stage'))fail('Stage column requires the stage role');
 // Designation roles must agree with the references in both directions: at
 // most one column per role, and a role marker only on the referenced column.
 const referenced={subgroup:out.subgroupId,stage:out.stageId,order:out.order.kind==='column'?out.order.columnId:undefined};
 for(const role of ['subgroup','stage','order']){const marked=columns.filter(c=>c.roles.includes(role));if(marked.length>1||marked.length===1&&marked[0].id!==referenced[role])fail('The '+role+' role must mark only the referenced '+role+' column');}
 if(v.parser!==undefined){
  const p=obj(v.parser);exact(p,['delimiter','decimalSeparator','encoding','trimWhitespace']);
  const result={};
  if(p.delimiter!==undefined){if(![',',';','\t','|'].includes(p.delimiter))fail('Invalid delimiter');result.delimiter=p.delimiter;}
  if(p.decimalSeparator!==undefined){if(!['.',','].includes(p.decimalSeparator))fail('Invalid decimal separator');result.decimalSeparator=p.decimalSeparator;}
  if(p.encoding!==undefined){if(!['utf-8','utf-16le','utf-16be','windows-1252'].includes(p.encoding))fail('Invalid encoding');result.encoding=p.encoding;}
  if(p.trimWhitespace!==undefined){if(typeof p.trimWhitespace!=='boolean')fail('Invalid whitespace option');result.trimWhitespace=p.trimWhitespace;}
  out.parser=freeze(result);
 }
 return freeze(out);
}
