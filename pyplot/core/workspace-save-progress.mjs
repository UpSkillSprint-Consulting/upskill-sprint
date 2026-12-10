// Local-save progress stays monotonic across the worker protocol.
export const WORKSPACE_SAVE_TOTAL=1000;
export const WORKSPACE_SAVE_PHASES=Object.freeze({serializing:1,validating:250,writing:500,committing:999});

export function workspaceSaveProgressPhase(completed){
 if(completed>=WORKSPACE_SAVE_PHASES.committing)return 'committing';
 if(completed>=WORKSPACE_SAVE_PHASES.writing)return 'writing';
 if(completed>=WORKSPACE_SAVE_PHASES.validating)return 'validating';
 return 'serializing';
}
