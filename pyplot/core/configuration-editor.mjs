import {TYPES,ROLES,DataError} from './dataset.mjs';

// Native controls, bounded text inputs and explicit metadata. No coercion or
// modification of the source rows occurs in this editor.
export function renderConfigurationEditor({document,panel,state,el,field,select,onDirty,suggestedTypes=null,suggestedHeaders=true}){
 const s=state,config=s.config,controls=[];
 const watch=n=>{controls.push(n);return n;};
 const input=(value='',max=4096)=>{const n=watch(el('input',undefined,{type:'text',maxlength:String(max)}));n.value=value;return n;};
 const choice=(options,value)=>watch(select(options,value));
 const detail=(label)=>{const d=el('details',undefined,{class:'pp-config-detail'});d.append(el('summary',label));return d;};
 const name=input(config?.name??(s.selection?s.location.label:'Demonstration dataset'));
 const header=watch(el('input',undefined,{type:'checkbox'}));header.checked=config?.hasHeaders??suggestedHeaders;
 panel.append(field('Dataset name',name));const h=el('label',' First row contains headers');h.prepend(header);panel.append(h);
 const columns=s.preview.headers.map((original,i)=>{
  const c=config?.columns?.[i],id=c?.id??'column-'+(i+1);
  const section=detail('Column '+(i+1)+': '+original);section.dataset.columnIndex=String(i);const display=input(c?.name??(header.checked?original:'Column '+(i+1)));
  const type=choice(TYPES.map(t=>[t,t]),c?.type??config?.columnTypes?.[i]??suggestedTypes?.[i]??['integer','number','text'][i]??'unknown');
  const unit=input(c?.unit??'',256),decimals=input(c?.decimals??'',2);
  section.append(field('Display name',display),field('Data type',type),field('Measurement unit',unit),field('Decimal places (display only)',decimals));
  const roles=el('fieldset');roles.append(el('legend','Analytical roles'));
  const checks=[...ROLES,'stage','order'].map(r=>{const n=watch(el('input',undefined,{type:'checkbox',value:r}));n.checked=c?.roles.includes(r)??false;const l=el('label',' '+r);l.prepend(n);roles.append(l);return n;});roles.className='pp-role-grid';section.append(roles);
  const levels=input(c?.levels===undefined?'':JSON.stringify(c.levels)),missing=input(c?.missingTokens===undefined?'':JSON.stringify(c.missingTokens));
  section.append(field('Category levels (JSON array, in declared order)',levels),field('Missing-value tokens (JSON string array)',missing));
  const lsl=input(c?.specification?.lsl??'',64),usl=input(c?.specification?.usl??'',64),target=input(c?.specification?.target??'',64),basis=input(c?.specification?.basis??'');
  const spec=detail('Engineering specifications (optional)');spec.append(field('Lower specification limit',lsl),field('Upper specification limit',usl),field('Target',target),field('Specification basis',basis));section.append(spec);
  const sourceFormat=input(c?.temporal?.sourceFormat??'',256),timezone=input(c?.temporal?.timezone??'',128),duration=choice([['','Not specified'],...['ms','s','min','h','d'].map(x=>[x,x])],c?.temporal?.durationUnit??'');
  const temporal=detail('Temporal interpretation (optional)');temporal.append(field('Source date/time format',sourceFormat),field('Time zone (IANA)',timezone),field('Duration unit',duration));section.append(temporal);
  panel.append(section);
  return {id,display,type,unit,decimals,checks,levels,missing,lsl,usl,target,basis,sourceFormat,timezone,duration};
 });
 const refs=[['','Not specified'],...columns.map((c,i)=>[c.id,'Column '+(i+1)+': '+s.preview.headers[i]])];
 const analysis=detail('Observation order and SPC metadata');
 const order=choice([['','Original source order'],...refs.slice(1)],config?.order?.columnId??''),direction=choice([['asc','Ascending'],['desc','Descending']],config?.order?.direction??'asc'),subgroup=choice(refs,config?.subgroupId??''),stage=choice(refs,config?.stageId??'');
 analysis.append(field('Ordering column',order),field('Sort direction',direction),field('Subgroup column',subgroup),field('Process stage column',stage),el('p','Ordering requires a numeric or temporal column. Assign the subgroup or stage analytical role before choosing that column here.',{class:'pp-note'}));panel.append(analysis);
 const parser=detail('Parser interpretation options (future adapter)');
 const delimiter=choice([['','Not specified'],[',','Comma'],[';','Semicolon'],['\t','Tab'],['|','Pipe']],config?.parser?.delimiter??'');
 const encoding=choice([['','Not specified'],...['utf-8','utf-16le','utf-16be','windows-1252'].map(x=>[x,x])],config?.parser?.encoding??'');
 const decimal=choice([['','Not specified'],['.','Decimal point'],[',','Decimal comma']],config?.parser?.decimalSeparator??'');
 const trim=choice([['','Not specified'],['true','Trim'],['false','Preserve']],config?.parser?.trimWhitespace===undefined?'':String(config.parser.trimWhitespace));
 parser.append(field('Delimiter',delimiter),field('Encoding',encoding),field('Decimal separator',decimal),field('Whitespace handling',trim));panel.append(parser);
 for(const n of controls){n.addEventListener('input',onDirty);n.addEventListener('change',onDirty);}
 const optional=(out,k,n)=>{if(n.value.trim()!=='')out[k]=n.value;};
 const number=(out,k,n)=>{if(n.value.trim()!==''){const v=Number(n.value);if(!Number.isFinite(v))throw new DataError('INVALID_CONFIGURATION',k+' must be a finite number');out[k]=v;}};
 const array=(out,k,n)=>{if(n.value.trim()!==''){try{out[k]=JSON.parse(n.value);}catch{throw new DataError('INVALID_CONFIGURATION',k+' must be a valid JSON array');}}};
 return ()=>{
  const result={version:1,name:name.value,hasHeaders:header.checked,columns:columns.map(c=>{
   const x={id:c.id,name:c.display.value,type:c.type.value,roles:c.checks.filter(n=>n.checked).map(n=>n.value)};
   optional(x,'unit',c.unit);number(x,'decimals',c.decimals);array(x,'levels',c.levels);array(x,'missingTokens',c.missing);
   const spec={};for(const k of ['lsl','usl','target'])number(spec,k,c[k]);optional(spec,'basis',c.basis);if(Object.keys(spec).length)x.specification=spec;
   const t={};optional(t,'sourceFormat',c.sourceFormat);optional(t,'timezone',c.timezone);optional(t,'durationUnit',c.duration);if(Object.keys(t).length)x.temporal=t;
   return x;
  }),order:order.value?{kind:'column',columnId:order.value,direction:direction.value}:{kind:'source'}};
  optional(result,'subgroupId',subgroup);optional(result,'stageId',stage);
  const p={};optional(p,'delimiter',delimiter);optional(p,'encoding',encoding);optional(p,'decimalSeparator',decimal);if(trim.value!=='')p.trimWhitespace=trim.value==='true';if(Object.keys(p).length)result.parser=p;
  return result;
 };
}

// Deliberately scoped to the synthetic preview. Never claims full-file validation.
export function demonstrationDiagnostics(s){
 const entries=[];
 const add=(severity,code,message,extra={})=>entries.push({id:'diagnostic-'+(entries.length+1),severity,code,message,occurrences:1,...extra});
 const names=new Set();
 for(const [i,c] of (s.config.columns??[]).entries()){
  if(names.has(c.name))add('warning','DUPLICATE_DISPLAY_NAME','Duplicate display name.',{columnIndex:i,columnId:c.id,suggestion:'Use distinct display names.'});
  names.add(c.name);
  for(const [r,row] of s.preview.rows.entries()){
   const value=row[i],loc={rowIndex:r,columnIndex:i,columnId:c.id};
   if(value===null||typeof value==='string'&&c.missingTokens?.includes(value)){add('warning','MISSING_VALUE','Missing observation in synthetic preview.',{...loc,suggestion:'Review missing-value handling.'});continue;}
   const valid=c.type==='number'?typeof value==='number':c.type==='integer'?Number.isSafeInteger(value):c.type==='text'?typeof value==='string':c.type==='boolean'?typeof value==='boolean':true;
   if(!valid)add('error','TYPE_MISMATCH','Preview value is incompatible with the declared type.',{...loc,expectedType:c.type,detectedType:typeof value,suggestion:'Review the declared data type.'});
  }
 }
 add('info','DEMO_ONLY','Only synthetic preview observations were checked. No actual file was validated.');
 return {version:1,scope:'demo',locationId:s.activeLocationId,complete:true,entries,omitted:{errors:0,warnings:0,information:0}};
}
