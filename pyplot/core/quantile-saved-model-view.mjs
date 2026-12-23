import {downloadScatterFile} from './scatterplot-export.mjs';
import {quantileScenarioCsv,renderQuantileScenarioResults} from './quantile-scenario-view.mjs';
import {QUANTILE_MODEL_FILE_LIMIT,QUANTILE_SCORING_FILE_LIMIT,quantileSavedScoringInput,
 readQuantileSavedModel,readQuantileScoringCsv,scoreQuantileSavedInput} from './quantile-saved-model.mjs';

export function createQuantileSavedModelView({document,authorize}){
 const root=document.getElementById('pp-quantile-saved-model');
 const browser=document.defaultView;
 const add=(parent,tag,text)=>{
  const node=document.createElement(tag);if(text!=null)node.textContent=text;parent.append(node);return node;
 };
 const field=(parent,name,type)=>{
  const label=add(parent,'label',name+' ');label.className='pp-field';
  const input=add(label,type==='select'?'select':'input');
  input.setAttribute('aria-label',name);
  if(type!=='select')input.type=type;
  return input;
 };
 const form=add(root,'form');
 const modelFile=field(form,'Fitted model JSON','file');modelFile.accept='.json,application/json';
 const scoringFile=field(form,'Scoring CSV','file');scoringFile.accept='.csv,text/csv';
 const mappings=add(form,'fieldset');add(mappings,'legend','Predictor mapping');
 const inputs=add(mappings,'div');mappings.hidden=true;
 const rangeType=field(form,'Saved model prediction range','select');
 for(const [value,name] of [['','None'],['central','Central range'],['lower','Lower limit'],['upper','Upper limit']])
  add(rangeType,'option',name).value=value;
 const coverage=field(form,'Saved model nominal coverage (%)','number');
 Object.assign(coverage,{min:'0.01',max:'99.99',step:'any',value:'95'});
 coverage.parentElement.hidden=true;
 const extrapolation=field(form,'Allow extrapolation for saved model','checkbox');
 const submit=add(form,'button','Score saved model');submit.type='submit';submit.disabled=true;
 const status=add(root,'p','');status.setAttribute('role','status');
 const output=add(root,'div');
 let generation=0,model,csv,mappingFields=[],fileReads=new WeakMap();
 function invalidate(){
  generation++;
  output.replaceChildren();
  submit.disabled=!model||!csv;
 }
 function mapper(){
  inputs.replaceChildren();
  mappings.hidden=!model||!csv;
  mappingFields=mappings.hidden?[]:Object.keys(model.metadata).map(id=>{
   const select=field(inputs,model.columns[id]+' scoring column','select');
   add(select,'option','Choose column').value='';
   for(const name of csv.headers)add(select,'option',name).value=name;
   if(csv.headers.includes(model.columns[id]))select.value=model.columns[id];
   return [id,select];
  });
 }
 function read(input,limit,decode,assign){
  const file=input.files[0];
  const ticket={};fileReads.set(input,ticket);
  assign(undefined);invalidate();mapper();
  if(!file){status.textContent='';return;}
  const current=()=>fileReads.get(input)===ticket;
  status.textContent='Reading '+file.name+'…';
  void (async()=>{
   try{
    const permitted=await authorize();
    if(!current()||!permitted())return;
    if(file.size>limit)throw new Error('This file exceeds the '+limit/1024/1024+' MiB limit.');
    const text=await file.text();
    if(!current())return;
    const verified=await authorize();
    if(!current()||!verified())return;
    assign(decode(text));mapper();submit.disabled=!model||!csv;
    status.textContent=model&&csv?'Review the mappings before scoring.':'File loaded.';
   }catch(error){if(current())status.textContent=error.message;}
  })();
 }
 modelFile.addEventListener('change',()=>read(modelFile,QUANTILE_MODEL_FILE_LIMIT,readQuantileSavedModel,value=>{model=value;}));
 scoringFile.addEventListener('change',()=>read(scoringFile,QUANTILE_SCORING_FILE_LIMIT,readQuantileScoringCsv,value=>{csv=value;}));
 form.addEventListener('change',event=>{
  if(event.target.type==='file')return;
  coverage.parentElement.hidden=!rangeType.value;
  invalidate();status.textContent='';
 });
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  if(!model||!csv)return;
  invalidate();
  const ticket=generation;
  const settings={allowExtrapolation:extrapolation.checked,
   ...(rangeType.value?{range:{kind:rangeType.value,coverage:coverage.valueAsNumber/100}}:{})};
  const mapping=Object.fromEntries(mappingFields.map(([id,select])=>[id,select.value]));
  try{
   const permitted=await authorize();
   const current=()=>ticket===generation&&permitted();
   if(!current())return;
   const input=quantileSavedScoringInput(model,csv,mapping,settings);
   const data=scoreQuantileSavedInput(model,input);
   if(!current())return;
   renderQuantileScenarioResults(document,data,output,add,'Saved model predictions');
   status.textContent='Saved model scoring complete.';
   function download(name,file,type,parts){
    const button=add(output,'button',name);button.type='button';
    button.addEventListener('click',async()=>{
     try{
      const allowed=await authorize();
      if(current()&&allowed())downloadScatterFile(document,file,new browser.Blob(parts(),{type}));
     }catch(error){if(current())status.textContent=error.message;}
    });
   }
   download('Download saved model predictions CSV','quantile360-saved-predictions.csv','text/csv',()=>quantileScenarioCsv(data));
   download('Download inputs for Python','quantile360-scoring-input.json','application/json',()=>[JSON.stringify(input,null,2)+'\n']);
  }catch(error){if(ticket===generation)status.textContent=error.message;}
 });
 function clear(){
  fileReads=new WeakMap();
  model=csv=undefined;form.reset();coverage.parentElement.hidden=true;
  invalidate();mapper();status.textContent='';
 }
 root.addEventListener('pp-tool-close',clear);
 return {show(state){
  root.hidden=state!=='ready';
  if(root.hidden)clear();
 }};
}
