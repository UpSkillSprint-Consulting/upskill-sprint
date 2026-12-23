import {createSha256} from './sha256.mjs';

function sortedKeys(value){
 if(Array.isArray(value))return value.map(sortedKeys);
 if(value===null||typeof value!=='object')return value;
 return Object.fromEntries(Object.keys(value).sort().map(key=>[key,sortedKeys(value[key])]));
}

export function quantileModelBinding(file,options){
 const {source,engine,recipe,model}=file;
 const {numeric,factors,terms,quantiles}=options;
 const payload=JSON.stringify(sortedKeys({
  schemaVersion:1,source,engine,
  recipe:{schemaVersion:recipe.schemaVersion,method:recipe.method,methodVersion:recipe.methodVersion,
   selection:recipe.selection,options:{numeric,factors,terms,quantiles}},
  model:{terms:model.terms,metadata:model.metadata,numericDomain:model.numericDomain,
   quantiles:model.quantiles.map(({q,coefficients,reason})=>({q,coefficients,reason}))},
 }));
 // Python hashes the exact JSON it scores. ASCII escaping keeps the embedded literal portable.
 const json=payload.replace(/[\u007f-\uffff]/g,char=>'\\u'+char.charCodeAt(0).toString(16).padStart(4,'0'));
 const digest=createSha256();
 digest.update(new TextEncoder().encode(json));
 return {json,modelId:'sha256:'+digest.hex()};
}
