export {createWorkspaceOperationManager as createWorkspaceNavigation} from './workspace-operation-manager.mjs';

export function registerWorkspaceSample(api,signal){
 const registrationKey='explorer_sample_'+crypto.randomUUID().replace(/-/g,'');
 return api.register({name:'Sample process measurements',source:{kind:'sample'},columns:[
  {name:'Shift',type:'text'},{name:'Diameter (mm)',type:'number'},{name:'Passed',type:'boolean'}
 ],rows:[['Day',10.06,true],['Night',9.95,true],['Day',10.12,false],['Night',null,null]]},{registrationKey,signal});
}
