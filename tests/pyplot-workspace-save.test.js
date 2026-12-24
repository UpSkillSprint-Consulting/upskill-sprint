const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const {JSDOM}=require('jsdom');

const markup=readFileSync(resolve(__dirname,'../pyplot/index.html'),'utf8');
const settle=()=>new Promise(done=>setTimeout(done,5));

async function setup(t,respond={}){
 const {createWorkspacePersistenceView}=await import('../pyplot/core/workspace-persistence-view.mjs');
 const dom=new JSDOM(markup,{url:'https://pyplot.invalid/pyplot/'});
 const {window}=dom,{document}=window;
 window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
 window.HTMLDialogElement.prototype.close=function(){this.open=false;};
 const calls=[],states=[];
 const view=createWorkspacePersistenceView({document,cloud:false,captureConfiguration:()=>({}),
  applyConfiguration:async()=>{},onSaveState:state=>states.push(state),
  canReplace:()=>true,setReplacing(){},
  api:{workspacePersistence:async({action,...args})=>{
   calls.push([action,args]);
   if(respond[action])return respond[action](args);
   if(action==='localEnable')return {status:'enabled'};
   if(action==='localList')return [];
   if(action==='localSave')return {workspace:{id:'one',name:args.name,revision:'r1'},revision:{id:'r1'}};
   throw new Error('Unexpected '+action);
  }}});
 view.show('ready');view.changed();
 t.after(()=>{view.show('closed');window.close();});
 const el=id=>document.getElementById('wp-'+id);
 const submit=()=>el('dialog-form').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));
 return {el,calls,states,submit};
}

test('the first Save explains local storage and stores nothing until the user agrees',async t=>{
 const {el,calls,states,submit}=await setup(t);
 assert.equal(states.at(-1),'Unsaved changes');
 assert.equal(el('save').disabled,false,'unsaved changes always come with a working Save');
 el('save').click();
 assert.equal(el('dialog').open,true);
 assert.equal(el('dialog-note').textContent,el('consent-note').textContent);
 el('dialog-cancel').click();await settle();
 assert.deepEqual(calls,[]);
 assert.equal(states.at(-1),'Unsaved changes');

 el('save').click();
 el('dialog-name').value='Heat chemistry';submit();await settle();
 assert.deepEqual(calls.map(([action])=>action),['localEnable','localList','localSave','localList']);
 assert.deepEqual(calls[0][1],{consent:true});
 assert.equal(calls[2][1].name,'Heat chemistry');
 assert.equal(states.at(-1),'Saved locally');

 el('save').click();await settle();
 assert.equal(el('dialog').open,false,'later saves do not ask again');
 assert.equal(calls.filter(([action])=>action==='localSave').length,2);
});

test('Save reports a browser that refuses local storage and keeps the work unsaved',async t=>{
 const {el,calls,states,submit}=await setup(t,{localEnable:()=>{throw new Error('Storage is blocked in this browser.');}});
 el('save').click();submit();await settle();
 assert.deepEqual(calls.map(([action])=>action),['localEnable']);
 assert.equal(el('error').textContent,'Storage is blocked in this browser.');
 assert.equal(states.at(-1),'Unsaved changes');
 assert.equal(el('save').disabled,false);
});
