/* Administrator-only development workspace. Static client assets are public. */
import {WorkspaceSession} from './core/session.mjs';
import {bindWorkspace} from './core/workspace-binding.mjs';
import {createAccessView} from './core/access-view.mjs';
import {createImportWizardView} from './core/import-wizard-view.mjs';
import {createManagedDatasetViews} from './core/managed-dataset-views.mjs';
let binding;
const accessView=createAccessView({document,request:operation=>binding.request(operation),redirect:url=>location.replace(url)});
const wizardView=createImportWizardView({document});
const datasets=createManagedDatasetViews({document,request:(...args)=>binding.request(...args)});
const show=state=>{accessView.show(state);wizardView.show(state);datasets.show(state);};
const started=Date.now();
let stopped=false,initTimer;
function init(){
 if(stopped)return;
 const auth=window.UpskillAuth;
 if(!auth||typeof auth.onChange!=='function'){
  if(Date.now()-started<8000){initTimer=setTimeout(init,50);return;}
  show('unavailable');return;
 }
 if(!auth.isConfigured?.()){show('unavailable');return;}
 const session=new WorkspaceSession({verify:()=>auth.getClient()?.rpc('current_access_level'),onState:show});
 binding=bindWorkspace({auth,session,document,window});
}
window.addEventListener('pagehide',()=>{stopped=true;clearTimeout(initTimer);wizardView.dispose();show('closed');},{once:true});
window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
init();
