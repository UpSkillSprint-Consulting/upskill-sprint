// Public capability metadata for the same IDs used by the worker planners.
const scalarTypes=['number','integer','text','boolean','date','time','datetime','duration','mixed','unknown'];
const specs=[
 ['filter','predicate','',{},'typed predicates','preserve','true rows, input order','row scan'],
 ['removeMissing','columnIds','mode threshold',{mode:'any',threshold:1},'selected observation classification','preserve','matching rows, input order','row scan'],
 ['uniqueRows','columnIds','keep',{keep:'first'},'exact complete keys','preserve','retained occurrences, input order','key cardinality'],
 ['sort','keys','',{},'typed per-key order','preserve','explicit stable order','sort vectors'],
 ['rank','outputName','keys mode groupIds',{mode:'sequence'},'typed ranking keys','append rank','input order','sort vectors and groups'],
 ['columns','action','columnIds columnId name',{},'schema actions with stable IDs','schema projection','input order','shared columns'],
 ['calculate','expression outputName','type unit',{type:'number'},'bounded allowlisted expression tree','append calculated variable','input order','output shape and text'],
 ['convert','columnId outputName type','onFailure policy',{onFailure:'reject'},'declared target and failure policy','append typed variable','input order','output shape and text'],
 ['recode','columnId outputName','type mappings ranges conditions unmatched fallback',{type:'mixed',unmatched:'keep'},'typed exact or validated conditional mapping','append recoded variable','input order','output shape and text'],
 ['bin','columnId outputName method','boundaries count',{},'numeric measurement and bounded intervals','append interval variable','input order','output shape and one-column statistics'],
 ['encode','columnId outputName mode levels','',{},'explicit category order and identity','append ordinal or Boolean variables','input order','width expansion'],
 ['math','columnId outputName method','amount lower upper constant',{amount:1,lower:0,upper:1,constant:'reject'},'numeric measurement and explicit domain','append measurement','input order','output shape and one-column statistics'],
 ['ordered','columnId outputName method','groupIds keys sourceOrder offset',{offset:1},'explicit order and compatible operands','append ordered calculation','input rows retained','group/order vectors'],
 ['impute','columnId outputName method','indicator value groupIds keys sourceOrder coordinateId maxGap',{},'effective Phase 1.5 policy and optional coordinates','append imputed variable and optional indicator','input order retained','group/order vectors'],
 ['stack','valueIds valueName labelName','idIds type order',{order:'row'},'compatible or mixed stack variables','retained identifiers, category and value','explicit row or column order','exact row expansion'],
 ['pivot','keyId valueId','idIds policy levels prefix includeMissing',{policy:'reject',includeMissing:false},'typed categories and duplicate policy','retained group keys and category columns','first encounter','group by category expansion'],
 ['join','leftKeys rightKeys','kind leftColumns rightColumns missingMatch retainRightKeys',{kind:'inner',missingMatch:false,retainRightKeys:true},'compatible composite keys','selected first and second source variables','driving input and stable matches','exact matched multiplicities'],
 ['append','','mapping by sourceName',{by:'position'},'compatible schema and explicit mapping','aligned columns and optional source label','first source then second','sum of source row counts'],
 ['combine','confirmAlignment','leftColumns rightColumns',{},'equal heights and confirmed alignment','selected columns from both inputs','paired input order','exact aligned dimensions'],
 ['aggregate','metrics','groupIds includeMissing order',{includeMissing:false,order:'first'},'compatible statistic and selected group keys','group keys and explicit statistics','first encounter or key order','group cardinality and member indices']
];
const rules=new Map(specs.map(([id,required,optional,defaults,validation,outputSchema,ordering,resource])=>[id,{
 required:required?required.split(' '):[],optional:optional?optional.split(' '):[],defaults,validation,outputSchema,ordering,resource
}]));
export function operationMetadata(id,parentCount){
 const action=id==='unpivot'?'stack':id==='unstack'?'pivot':id;
 const entry=rules.get(action);
 const inputTypes=['math','bin'].includes(id)?['number','integer']:scalarTypes;
 const missing=['filter','removeMissing','impute','join'].includes(id)?
  'Classify observations using the declared policy and apply the explicit operation rule.':
  'Pass through stored observations and exclude unavailable values from derived measurements.';
 return {...entry,inputTypes,missing,lineage:parentCount===2?'Both exact parents and selected row/column mappings':
  ['pivot','unstack','aggregate'].includes(id)?'Pinned source group members and source columns':
  ['stack','unpivot'].includes(id)?'Pinned source row and contributing source column':'Pinned source rows and source columns'};
}
