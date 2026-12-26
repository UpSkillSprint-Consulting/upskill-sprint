// Columns selected in the worksheet fill the matching setup fields.
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {JSDOM}=require('jsdom');
const module_=import('../pyplot/core/selected-columns.mjs');
const all=[['h','number'],['d','number'],['s','text'],['l','text'],['t','date']].map(([id,type])=>({id,type}));
const pick=(...ids)=>ids.map(id=>all.find(column=>column.id===id));
const select=(label,ids,extra='')=>'<label'+(extra==='hidden'?' hidden':'')+'><select aria-label="'+label+'" '+(extra==='hidden'?'':extra)+'><option value="">Choose</option>'+ids.map(id=>'<option value="'+id+'">'+id+'</option>').join('')+'</select></label>';
function form(...fields){
 const {document}=new JSDOM('<div id="root">'+fields.join('')+'</div>').window,root=document.getElementById('root');
 const field=label=>root.querySelector('[aria-label="'+label+'"]');
 return {root,field,values:label=>[...field(label).selectedOptions].map(option=>option.value).join()};
}

test('numbers fill measurements and text fills groups, whatever the worksheet order',async()=>{
 const {fillSelectedColumns}=await module_;
 const {root,values,field}=form(select('Response',['h','d']),select('Factor',['h','s','l']),select('Stage column',['s','l']));
 let changes=0;field('Response').addEventListener('change',()=>changes++);
 fillSelectedColumns(root,pick('s','h'));
 assert.equal(values('Response'),'h');assert.equal(values('Factor'),'s');
 assert.equal(values('Stage column'),'','fields outside the main ones are left alone');
 assert.equal(changes,1);
});

test('one measurement goes on Y, two go X then Y, and a date goes on X',async()=>{
 const {fillSelectedColumns}=await module_;
 const make=()=>form(select('X measurement',['h','d','t']),select('Y measurement',['h','d']));
 for(const [ids,x,y] of [[['h'],'','h'],[['d','h'],'d','h'],[['t','h'],'t','h']]){
  const {root,values}=make();fillSelectedColumns(root,pick(...ids));
  assert.deepEqual([values('X measurement'),values('Y measurement')],[x,y]);
 }
 const {root,values,field}=make();
 field('X measurement').value='h';field('Y measurement').value='d';
 fillSelectedColumns(root,pick('h'));
 assert.deepEqual([values('X measurement'),values('Y measurement')],['d','h'],'a column in use trades places');
});

test('lists take every measurement, hidden fields are skipped and old numbered measurements are cleared',async()=>{
 const {fillSelectedColumns}=await module_;
 const list=form(select('Measurements',['h','d'],'multiple'),select('Subgroup ID',['s'],'hidden'));
 fillSelectedColumns(list.root,pick('h','d','s'));
 assert.equal(list.values('Measurements'),'h,d');assert.equal(list.values('Subgroup ID'),'');
 const box=form(select('Measurement 1',['h','d']),select('Measurement 2',['h','d']));
 box.field('Measurement 1').value='h';box.field('Measurement 2').value='h';
 fillSelectedColumns(box.root,pick('d'));
 assert.equal(box.values('Measurement 1'),'d');assert.equal(box.values('Measurement 2'),'');
});

test('the data arrangement follows the kind of columns selected',async()=>{
 const {fillSelectedColumns}=await module_;
 const arrangement='<select aria-label="Data arrangement"><option value="category">a</option><option value="columns">b</option><option value="summary">c</option></select>';
 for(const [start,ids,expected] of [['category',['h','d'],'columns'],['summary',['h'],'category'],['columns',['s','h'],'category'],['columns',['h'],'columns']]){
  const {root,field}=form(arrangement);
  field('Data arrangement').value=start;fillSelectedColumns(root,pick(...ids));
  assert.equal(field('Data arrangement').value,expected);
 }
});

test('a selection is applied once, so later choices stay',async()=>{
 const {createSelectedColumns}=await module_;
 let selection=null;
 const fill=createSelectedColumns(()=>selection),{root,field,values}=form(select('Response',['h','d']));
 fill(root);assert.equal(values('Response'),'');
 selection={key:{},columns:pick('h')};
 fill(root);assert.equal(values('Response'),'h');
 field('Response').value='d';fill(root);assert.equal(values('Response'),'d');
 selection={key:{},columns:pick('h')};
 fill(root);assert.equal(values('Response'),'h');
});
