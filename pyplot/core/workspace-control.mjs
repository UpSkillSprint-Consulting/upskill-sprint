export function setWorkspaceControlDisabled(control,reason){
 control.disabled=Boolean(reason);
 if(reason){
  control.title=reason;
  control.setAttribute('aria-description',reason);
 }else{
  control.removeAttribute('title');
  control.removeAttribute('aria-description');
 }
}
