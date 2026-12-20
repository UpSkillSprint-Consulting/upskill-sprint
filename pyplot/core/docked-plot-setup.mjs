// Move the live setup and its controls so submission, validation and cancellation
// still go through the plot's original form.
export function dockPlotSetup({document,root,body,actions}){
 const submit=root.querySelector('button[type="submit"]');
 const form=submit?.form;
 if(!form)throw new Error('The plot setup form is unavailable.');
 const cancel=[...form.querySelectorAll('button[type="button"]')]
  .find(button=>/^Cancel(?: calculation| profile)?$/.test(button.textContent.trim()));
 const formId=form.getAttribute('id');
 const association=submit.getAttribute('form');
 const label=submit.textContent;
 const move=(node,target)=>{
  const home=document.createComment('Docked plot setup');
  node.before(home);
  target.append(node);
  return ()=>home.replaceWith(node);
 };
 const restoreRoot=move(root,body);
 if(!formId)form.id='pp-docked-plot-form';
 submit.setAttribute('form',form.id);
 submit.textContent='Apply changes';
 const restoreSubmit=move(submit,actions);
 const restoreCancel=cancel&&move(cancel,actions);
 return ()=>{
  restoreCancel?.();
  restoreSubmit();
  submit.textContent=label;
  if(association===null)submit.removeAttribute('form');else submit.setAttribute('form',association);
  if(formId===null)form.removeAttribute('id');else form.id=formId;
  restoreRoot();
 };
}
