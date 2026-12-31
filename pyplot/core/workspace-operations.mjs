// Explicit allowlist for the authorized workspace transport. Internal legacy
// service helpers remain available only for compatibility tests.
const operations=new Set(['list','register','registrationStatus','metadata','range','projectNumeric','provenance','revise','delete','duplicate','activate','discoverSource','validateSource','importSource','explorerPage','explorerProfile','explorerCell','explorerEdit','explorerEditBatch','explorerReplayEdit','explorerOverride']);
const validationReads=new Set(['validationSummary','validationInspect']);
export const isValidationRead=operation=>validationReads.has(operation);
for(const operation of [...validationReads,'validationRevision'])operations.add(operation);
export const isWorkspaceOperation=operation=>typeof operation==='string'&&operations.has(operation);
const cooperativeExplorer=new Set(['explorerPage','explorerProfile','explorerEdit','explorerEditBatch','explorerReplayEdit','explorerOverride','validationRevision','manageDatasets','statisticalProfile',...validationReads]);
cooperativeExplorer.add('transform');
operations.add('manageDatasets');
operations.add('statisticalProfile');
operations.add('statisticalComputation');
cooperativeExplorer.add('statisticalComputation');
for(const operation of ['doeExperiment','doeDefineFactorial']){operations.add(operation);cooperativeExplorer.add(operation);}
operations.add('doeFoldover');
cooperativeExplorer.add('doeFoldover');
operations.add('doeAxial');
cooperativeExplorer.add('doeAxial');
operations.add('transform');
operations.add('variableSelection');
cooperativeExplorer.add('variableSelection');
operations.add('analysisData');
cooperativeExplorer.add('analysisData');
// Reads rows for ML Studio. The live worker does not have it and answers that it is unknown.
operations.add('mlData');
cooperativeExplorer.add('mlData');
operations.add('workspacePersistence');
cooperativeExplorer.add('workspacePersistence');
export const isCooperativeExplorerOperation=operation=>cooperativeExplorer.has(operation);
for(const operation of ['explorerEditStructure','explorerExtend','explorerBulk','explorerFilter','explorerValues','explorerStats','explorerCleanPreview','explorerClean','explorerClearMarks']){operations.add(operation);cooperativeExplorer.add(operation);}
export const requiresWorkspaceCommitCheck=operation=>
 operation==='doeExperiment'||operation==='doeDefineFactorial'||operation==='importSource'||operation==='explorerEditStructure'||operation==='explorerExtend'||operation==='explorerBulk'||operation==='explorerClean'||operation==='explorerReplayEdit';
export const isSourceOperation=operation=>operation==='discoverSource'||operation==='validateSource'||operation==='importSource';
export const isCancellableWorkspaceOperation=operation=>
 operation==='register'||operation==='revise'||isSourceOperation(operation)||isCooperativeExplorerOperation(operation);
