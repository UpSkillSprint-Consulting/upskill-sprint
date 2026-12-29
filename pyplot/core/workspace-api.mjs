import {DataError} from './dataset.mjs';

// Explicit modern UI surface. No generic dispatcher or legacy raw-row analysis.
// All operations still traverse the authorized, serialized workspace binding.
export function createWorkspaceApi(binding){
 if(typeof binding?.request!=='function')throw new DataError('INVALID_WORKSPACE','An authorized workspace binding is required');
 const call=(operation,args,options)=>binding.request(operation,args,options);
 return Object.freeze({
  list:()=>call('list'),
  manageDatasets:(args,options)=>call('manageDatasets',args,options),
  statisticalProfile:(args,options)=>call('statisticalProfile',args,options),
  statisticalComputation:(args,options)=>call('statisticalComputation',args,options),
  doeExperiment:(args,options)=>call('doeExperiment',args,options),
  doeDefineFactorial:(args,options)=>call('doeDefineFactorial',args,options),
  doeFoldover:(args,options)=>call('doeFoldover',args,options),
  doeAxial:(args,options)=>call('doeAxial',args,options),
  transform:(args,options)=>call('transform',args,options),
  variableSelection:(args,options)=>call('variableSelection',args,options),
  analysisData:(args,options)=>call('analysisData',args,options),
  workspacePersistence:(args,options)=>call('workspacePersistence',args,options),
  register:(input,{registrationKey,signal}={})=>{
   if(typeof registrationKey!=='string'||!/^[A-Za-z0-9_-]{16,128}$/.test(registrationKey)||/[^A-Za-z0-9_-]/.test(registrationKey))
    return Promise.reject(new DataError('INVALID_REGISTRATION_KEY','A stable registration key is required'));
   return call('register',{input,registrationKey},{signal});
  },
  registrationStatus:registrationKey=>call('registrationStatus',{registrationKey}),
  metadata:args=>call('metadata',args),
  range:args=>call('range',args),
  projectNumeric:args=>call('projectNumeric',args),
  explorerPage:(args,{signal}={})=>call('explorerPage',args,{signal}),
  explorerProfile:(args,{signal}={})=>call('explorerProfile',args,{signal}),
  explorerCell:args=>call('explorerCell',args),
  explorerEdit:(args,{signal}={})=>call('explorerEdit',args,{signal}),
  explorerEditBatch:(args,options)=>call('explorerEditBatch',args,options),
  explorerEditStructure:(args,options)=>call('explorerEditStructure',args,options),
  explorerExtend:(args,options)=>call('explorerExtend',args,options),
  explorerValues:(args,options)=>call('explorerValues',args,options),
  explorerFilter:(args,options)=>call('explorerFilter',args,options),
  explorerBulk:(args,options)=>call('explorerBulk',args,options),
  explorerStats:(args,options)=>call('explorerStats',args,options),
  explorerCleanPreview:(args,options)=>call('explorerCleanPreview',args,options),
  explorerClean:(args,options)=>call('explorerClean',args,options),
  explorerClearMarks:(args,options)=>call('explorerClearMarks',args,options),
  explorerReplayEdit:(args,options)=>call('explorerReplayEdit',args,options),
  explorerOverride:(args,options)=>call('explorerOverride',args,options),
  validationSummary:(args,options)=>call('validationSummary',args,options),
  validationInspect:(args,options)=>call('validationInspect',args,options),
  validationRevision:(args,options)=>call('validationRevision',args,options),
  provenance:args=>call('provenance',args),
  revise:(id,version,patch,options)=>call('revise',{id,version,patch},options),
  delete:(id,version)=>call('delete',{id,version}),
  duplicate:(id,name)=>call('duplicate',{id,name}),
  activate:id=>call('activate',{id}),
  // Source operations take a Blob (File) and run in the workspace worker. They
  // fail closed with IMPORTS_DISABLED until imports are activated by the owner.
  // onProgress(completed,total) uses a 3 x source-size scale (hash, read,
  // register); onActivity(phase) reports validated work after the last byte.
  discoverSource:(args,{signal,onProgress,onActivity}={})=>call('discoverSource',args,{signal,onProgress,onActivity}),
  validateSource:(args,{signal,onProgress,onActivity}={})=>call('validateSource',args,{signal,onProgress,onActivity}),
  importSource:(args,{signal,onProgress,onActivity}={})=>{
   if(typeof args?.registrationKey!=='string'||!/^[A-Za-z0-9_-]{16,128}$/.test(args.registrationKey))return Promise.reject(new DataError('INVALID_REGISTRATION_KEY','A stable registration key is required'));
   return call('importSource',args,{signal,onProgress,onActivity});
  }
 });
}
