// ML Studio interface prototype. It edits a pipeline and checks it. It never trains a model or shows a made-up result.
import {LANES,ROLES,ROLES_BY_TYPE,SAMPLE,SCORES,SPLITS,SPLIT_LIMITS,STEPS,TASKS} from './catalog.mjs';
import {addStep,changeStep,check,columnCounts,duplicateStep,finalTestStatus,findStep,fitCount,fromRecipe,initialState,moveStep,numberProblem,predictors,removeStep,resetStep,setRole,setTask,spendFinalTest,targetColumn,tasksFor,tidy,toRecipe,tuned,visible} from './model.mjs';

const root=document.getElementById('ml-ux'),live=document.getElementById('ml-say'),narrow=matchMedia('(max-width:820px)');
const SECTIONS=[['data','Data'],['validation','Validation'],['build','Build'],['run','Run'],['results','Results']];
const RESULT_SECTIONS=['Summary','Diagnostics','Trials','Predictions','Explainability','Reproducibility'];
let state=initialState(),past=[],future=[];
// Kept outside undo on purpose: a spent final test stays spent.
let ledger=[];
const view={section:'build',selected:null,result:'Summary',phase:'none',confirm:false};

const say=text=>{live.textContent='';setTimeout(()=>{live.textContent=text;},30);};
function h(tag,props={},...children){
 const node=document.createElement(tag);
 for(const [key,value] of Object.entries(props)){
  if(value===undefined||value===null||value===false)continue;
  if(key.startsWith('on'))node.addEventListener(key.slice(2),value);
  else if(['value','checked','disabled','selected','draggable'].includes(key))node[key]=value;
  else node.setAttribute(key,value===true?'':value);
 }
 node.append(...children.flat(Infinity).filter(child=>child!==null&&child!==undefined&&child!==false));
 return node;
}
const ICONS={up:'M4 10l4-4 4 4',down:'M4 6l4 4 4-4',copy:'M6 6h7v7H6zM3 10V3h7',remove:'M4 4l8 8M12 4l-8 8',grip:'M6 4h.01M10 4h.01M6 8h.01M10 8h.01M6 12h.01M10 12h.01'};
function icon(name){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),path=document.createElementNS(svg.namespaceURI,'path');
 for(const [key,value] of Object.entries({viewBox:'0 0 16 16',width:16,height:16,fill:'none',stroke:'currentColor','stroke-width':name==='grip'?2.2:1.6,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(key,value);
 path.setAttribute('d',ICONS[name]);svg.append(path);return svg;
}
/** A result belongs to the pipeline that made it. Any change marks it as out of date instead of altering it. */
function outdate(){
 view.confirm=false;
 if(finalTestStatus(ledger,state).status==='used')view.phase='used';
 else if(['partial','selected','used'].includes(view.phase))view.phase='stale';
}
function setPhase(phase){view.phase=phase==='selected'&&finalTestStatus(ledger,state).status==='used'?'used':phase;view.confirm=false;if(phase==='used')ledger=spendFinalTest(ledger,state);}
/** Applies an edit, keeps it for undo, redraws, and puts focus back where the person was working. */
function edit(next,{message,focus}={}){
 if(next!==state){past.push(state);if(past.length>100)past.shift();future=[];state=tidy(next);outdate();}
 draw(focus);if(message)say(message);
}
function travel(from,to,message){if(!from.length)return;to.push(state);state=from.pop();outdate();if(!findStep(state,view.selected))view.selected=null;draw();say(message);}
const undo=()=>travel(past,future,'Undone'),redo=()=>travel(future,past,'Redone');
function go(section,focus){view.section=section;draw(focus??'section-'+section);}
function open(id,focus){view.section='build';view.selected=id;draw(focus??'open-'+id);}

function numberInput(key,value,change,props={}){
 return h('input',{type:'number','data-key':key,value:Number.isFinite(value)?value:'',onchange:event=>change(event.target.value===''?NaN:Number(event.target.value)),...props});
}
/** `allowed` greys out options that do not fit. */
function select(key,value,options,change,props={},allowed=null){
 return h('select',{'data-key':key,onchange:event=>change(event.target.value),...props},options.map(([id,label])=>h('option',{value:id,selected:id===value,disabled:!!allowed&&!allowed.includes(id)},label)));
}

function dataSection(){
 const {numeric,category}=predictors(state),kind=state.task;
 return h('div',{class:'ml-stack ml-panel'},h('h2',{},SAMPLE.name),
  h('p',{class:'ml-muted'},`${SAMPLE.rows.toLocaleString('en')} rows. `,targetColumn(state)?`Predicting ${targetColumn(state).name} from ${numeric.length} numeric and ${category.length} category columns.`:'Choose what to predict.'),
  targetColumn(state)&&h('label',{class:'ml-row'},'Predict it as',select('task',kind,TASKS,value=>edit(setTask(state,value),{focus:'task',message:'Models and measures now match.'}),{},tasksFor(targetColumn(state)))),
  h('div',{class:'ml-table',tabindex:'0',role:'region','aria-label':'Worksheet columns'},h('table',{},
   h('thead',{},h('tr',{},['Column','Use as','Type'].map(text=>h('th',{scope:'col'},text)),h('th',{scope:'col',class:'ml-num'},'Blanks'),h('th',{scope:'col',class:'ml-num'},'Categories'))),
   h('tbody',{},SAMPLE.columns.map(column=>h('tr',{},h('th',{scope:'row'},column.name),
    h('td',{},select('role-'+column.id,state.roles[column.id],ROLES.filter(([role])=>ROLES_BY_TYPE[column.type].includes(role)),role=>edit(setRole(state,column.id,role),{focus:'role-'+column.id}),{'aria-label':'Use '+column.name+' as'})),
    h('td',{},{number:'Number',text:'Text',date:'Date'}[column.type]),h('td',{class:'ml-num'},column.missing),h('td',{class:'ml-num'},column.levels??'')))))));
}
function splitPicture(){
 const {folds,testPercent,method,gap}=state.split,ordered=!!SPLITS[method].time;
 if(['folds','testPercent','gap'].some(key=>numberProblem(SPLIT_LIMITS[key],state.split[key])))return null;
 const share=(100-testPercent)/(folds+(ordered?1:0));
 const bar=(use,width)=>h('i',{'data-use':use,style:`flex:${width} 1 0`});
 const rows=Array.from({length:folds},(_,fold)=>h('div',{},h('b',{},'Fold '+(fold+1)),
  ordered?[bar('train',share*(fold+1)),gap>0&&bar('gap',2),bar('check',share),fold<folds-1?h('span',{style:`flex:${share*(folds-fold-1)} 1 0`}):null]
   :Array.from({length:folds},(_,part)=>bar(part===fold?'check':'train',share)),bar('test',testPercent)));
 return h('figure',{class:'ml-stack',style:'margin:0'},h('div',{class:'ml-split','aria-hidden':'true'},rows),
  h('div',{class:'ml-row ml-key','aria-hidden':'true'},[['train','Train'],['check','Check'],...(ordered&&gap>0?[['gap','Left out']]:[]),['test','Held back']].map(([use,label])=>h('span',{class:'ml-row'},h('i',{'data-use':use}),label))),
  h('figcaption',{class:'ml-muted'},`${ordered?'Each check comes after the rows used for training. ':'Each fold is checked once by a model that never saw it. '}The ${testPercent}% held back${ordered?' is the latest part and':''} is used once, at the end.`));
}
function validationSection(){
 const change=(patch,focus)=>edit({...structuredClone(state),split:{...state.split,...patch}},{focus});
 const split=SPLITS[state.split.method];
 return h('div',{class:'ml-panel ml-two'},h('div',{class:'ml-stack'},
  h('fieldset',{},h('legend',{},'How should the rows be split?'),Object.entries(SPLITS).map(([id,{name,help}])=>h('label',{class:'ml-choice'},h('input',{type:'radio',name:'split',value:id,checked:state.split.method===id,'data-key':'split-'+id,onchange:()=>change({method:id},'split-'+id)}),h('strong',{},name),h('span',{},help)))),
  h('div',{class:'ml-row'},Object.entries(SPLIT_LIMITS).filter(([key])=>key!=='gap'||split.time).map(([key,{label,min,max}])=>h('label',{class:'ml-field'},label,numberInput(key,state.split[key],value=>change({[key]:value},key),{min,max})))),
  h('label',{class:'ml-field'},'Compare models by',select('score',state.score,SCORES[state.task],value=>edit({...structuredClone(state),score:value},{focus:'score'})))),
  h('div',{class:'ml-stack'},splitPicture(),problemList(check(state).filter(problem=>problem.section==='validation'),false)));
}

function summary(step){
 const rule=STEPS[step.type],parts=rule.fields.filter(field=>visible(field,step)&&!(field.key==='minFrequency'&&step.settings.minFrequency===1)).slice(0,2).map(field=>{
  const value=step.settings[field.key];
  if(state.search.mode==='tune'&&step.tune[field.key])return `${field.label}: tuning ${step.tune[field.key].join(' to ')}`;
  return field.type==='choice'?field.options.find(([id])=>id===value)[1]:field.type==='flag'?(value?field.label:null):`${field.label}: ${value}`;
 }).filter(Boolean);
 return parts.join(' · ');
}
let drag=null;
function clearDrop(){for(const node of root.querySelectorAll('[data-drop],.ml-over,.ml-refuse')){node.removeAttribute('data-drop');node.classList.remove('ml-over','ml-refuse');}}
function shift(id,by){
 const {lane,index,step}=findStep(state,id),next=moveStep(state,id,index+by);if(next===state)return;
 const place=findStep(next,id).index,total=next.lanes[lane].length;
 const key=(by<0?'up-':'down-')+id,edge=by<0?place===0:place===total-1;
 view.selected=view.selected&&id;
 edit(next,{message:`${STEPS[step.type].name} is now step ${place+1} of ${total}.`,focus:document.activeElement?.dataset.key===key&&!edge?key:'open-'+id});
}
function drop(id){
 const {lane,index,step}=findStep(state,id),next=removeStep(state,id),list=next.lanes[lane],near=list[Math.min(index,list.length-1)];
 if(view.selected===id)view.selected=null;
 edit(next,{message:STEPS[step.type].name+' removed. Undo is available.',focus:near?'open-'+near.id:'add-'+lane});
}
function card(step,lane,index,problems,counts){
 const rule=STEPS[step.type],own=problems.filter(problem=>problem.step===step.id),worst=own.find(problem=>problem.level==='error')??own[0],selected=view.selected===step.id,total=state.lanes[lane].length;
 const tool=(name,label,action,disabled)=>h('button',{type:'button','data-key':name+'-'+step.id,'aria-label':label+' '+rule.name,title:label,disabled,onclick:action},icon(name));
 const node=h('div',{class:'ml-card','data-level':worst?.level,'data-selected':selected},
  lane==='model'?h('span',{class:'ml-grip','aria-hidden':'true',style:'cursor:default;visibility:hidden'},icon('grip')):h('span',{class:'ml-grip',draggable:true,'aria-hidden':'true',title:'Drag to reorder',
   ondragstart:event=>{drag={id:step.id,lane};event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',step.id);event.dataTransfer.setDragImage(node,12,12);node.classList.add('ml-dragging');},
   ondragend:()=>{drag=null;node.classList.remove('ml-dragging');clearDrop();}},icon('grip')),
  h('button',{type:'button',class:'ml-open','data-key':'open-'+step.id,'aria-expanded':String(selected),'aria-keyshortcuts':lane==='model'?undefined:'Alt+ArrowUp Alt+ArrowDown Delete',onclick:()=>{view.selected=selected?null:step.id;draw('open-'+step.id);},
   onkeydown:event=>{if(lane!=='model'&&event.altKey&&['ArrowUp','ArrowDown'].includes(event.key)){event.preventDefault();shift(step.id,event.key==='ArrowUp'?-1:1);}else if(event.key==='Delete'){event.preventDefault();drop(step.id);}}},
   h('strong',{},rule.name),h('span',{},summary(step)),lane!=='model'&&h('span',{},`About ${counts[step.id]} columns`),worst&&h('span',{class:worst.level==='error'?'ml-issue':''},(worst.level==='error'?'Fix: ':'Check: ')+worst.message)),
  h('div',{class:'ml-tools'},lane!=='model'&&[tool('up','Move up',()=>shift(step.id,-1),index===0),tool('down','Move down',()=>shift(step.id,1),index===total-1),
   tool('copy','Duplicate',()=>{const {state:next,id}=duplicateStep(state,step.id);edit(next,{message:rule.name+' duplicated.',focus:'open-'+id});})],tool('remove','Remove',()=>drop(step.id))));
 return h('li',{ondragover:event=>{if(!drag||drag.lane!==lane)return;event.preventDefault();clearDrop();const box=node.getBoundingClientRect();node.dataset.drop=event.clientY<box.top+box.height/2?'before':'after';},
  ondrop:event=>{if(!drag||drag.lane!==lane)return;event.preventDefault();event.stopPropagation();const {id}=drag,from=findStep(state,id).index;let to=index+(node.dataset.drop==='after'?1:0);if(from<to)to--;shift(id,to-from);}},
  node,selected&&narrow.matches&&inspector());
}
function laneBox(lane,problems,counts){
 const kind=state.task,used=state.lanes[lane][0]?.type,choices=Object.entries(STEPS).filter(([,rule])=>rule.lane===lane&&(!rule.tasks||!kind||rule.tasks.includes(kind)));
 const {numeric,category}=predictors(state),into={numeric:numeric.length,category:category.length,features:counts.combined,model:counts.final}[lane];
 const picker=lane==='model'
  ?h('div',{class:'ml-add'},select('add-model',used??'',[...(used?[]:[['','Choose a model']]),...choices.map(([id,rule])=>[id,rule.name])],type=>{if(!type)return;const {state:next,id}=addStep(state,type);view.selected=id;edit(next,{message:STEPS[type].name+' is now the model.',focus:'add-model'});},{'aria-label':'Model'}))
  :h('div',{class:'ml-add'},select('add-'+lane,'',[['','Add a '+LANES[lane].noun],...choices.map(([id,rule])=>[id,rule.name])],()=>{},{'aria-label':'Add a '+LANES[lane].noun}),
   h('button',{type:'button','data-key':'put-'+lane,'aria-label':'Add the chosen '+LANES[lane].noun,onclick:event=>{const type=event.currentTarget.previousSibling.value;if(!type)return say('Choose a step first.');const {state:next,id}=addStep(state,type);view.selected=id;edit(next,{message:STEPS[type].name+' added.',focus:'open-'+id});}},'Add'));
 const box=h('section',{class:'ml-lane','data-lane':lane,'aria-labelledby':'lane-'+lane,
  ondragover:event=>{if(!drag)return;if(drag.lane!==lane){clearDrop();box.classList.add('ml-refuse');}},
  ondragleave:event=>{if(!box.contains(event.relatedTarget))clearDrop();}},
  h('header',{},h('h3',{id:'lane-'+lane},LANES[lane].title),h('span',{class:'ml-muted'},(['features','model'].includes(lane)?'about ':'')+into+(into===1?' column in':' columns in'))),
  state.lanes[lane].length?h('ol',{},state.lanes[lane].map((step,index)=>card(step,lane,index,problems,counts))):h('p',{class:'ml-muted'},lane==='features'?'Optional. All columns go straight to the model.':lane==='model'?'No model chosen.':'No steps. Columns pass through unchanged.'),picker);
 return box;
}
function inspector(){
 const found=findStep(state,view.selected);
 if(!found)return h('aside',{class:'ml-panel ml-inspector ml-stack','aria-label':'Step settings'},h('h2',{},'Settings'),h('p',{class:'ml-muted'},'Select a step to see its settings.'),
  h('p',{class:'ml-muted'},'Drag a step by its handle, or use the arrows. On a keyboard, press Alt with an arrow key to move a step and Delete to remove it.'));
 const {step}=found,rule=STEPS[step.type],id=step.id,tuning=state.search.mode==='tune';
 const set=(key,value,focus)=>edit(changeStep(state,id,{settings:{[key]:value}}),{focus});
 return h('aside',{class:'ml-panel ml-inspector ml-stack','aria-label':'Settings for '+rule.name},h('h2',{},rule.name),h('p',{class:'ml-muted'},rule.help),
  rule.fields.filter(field=>visible(field,step)).map(field=>{
   const key='set-'+field.key,value=step.settings[field.key],range=step.tune[field.key];
   if(field.type==='flag')return h('label',{class:'ml-check'},h('input',{type:'checkbox','data-key':key,checked:value,onchange:event=>set(field.key,event.target.checked,key)}),field.label);
   const control=field.type==='choice'?select(key,value,field.options,next=>set(field.key,next,key)):numberInput(key,value,next=>set(field.key,next,key),{min:field.min,max:field.max,step:field.step,disabled:tuning&&!!range});
   const setRange=(at,next)=>edit(changeStep(state,id,{tune:{[field.key]:at?[range[0],next]:[next,range[1]]}}),{focus:`tune-${field.key}-${at}`});
   return h('div',{class:'ml-stack',style:'gap:.4rem'},h('label',{class:'ml-field'},field.label,control),
    tuning&&field.tune&&h('div',{class:'ml-tune ml-stack',style:'gap:.4rem'},h('label',{class:'ml-check'},h('input',{type:'checkbox','data-key':'tune-'+field.key,checked:!!range,onchange:event=>edit(changeStep(state,id,{tune:{[field.key]:event.target.checked?field.tune:null}}),{focus:'tune-'+field.key})}),'Tune this setting'),
     range&&h('div',{class:'ml-row'},numberInput(`tune-${field.key}-0`,range[0],next=>setRange(0,next),{'aria-label':field.label+' from',step:'any'}),'to',numberInput(`tune-${field.key}-1`,range[1],next=>setRange(1,next),{'aria-label':field.label+' to',step:'any'}),field.log&&h('span',{class:'ml-muted'},'log scale'))));
  }),!rule.fields.length&&h('p',{},'This step has no settings.'),
  h('div',{class:'ml-row'},rule.fields.length>0&&h('button',{type:'button','data-key':'reset',onclick:()=>edit(resetStep(state,id),{message:'Settings reset.',focus:'reset'})},'Reset settings'),
   h('button',{type:'button','data-key':'close',onclick:()=>{view.selected=null;draw('open-'+id);}},'Close')));
}
function buildSection(problems){
 const counts=columnCounts(state);
 return h('div',{class:'ml-build'},h('div',{class:'ml-stack'},
  h('div',{class:'ml-lanes'},laneBox('numeric',problems,counts),laneBox('category',problems,counts)),
  h('p',{class:'ml-join'},`Combined: about ${counts.combined} columns`),laneBox('features',problems,counts),laneBox('model',problems,counts),
  h('p',{class:'ml-muted'},'Every step learns from the training rows of each fold only. Column counts are estimates.')),!narrow.matches&&inspector());
}
function problemList(problems,links=true){
 return h('ul',{class:'ml-problems'},problems.map((problem,index)=>h('li',{},h('span',{class:'ml-tag','data-level':problem.level},problem.level==='error'?'Must fix':'Check'),h('span',{},problem.message),
  links&&problem.section!=='run'&&h('button',{type:'button','data-key':'fix-'+index,'aria-label':'Show: '+problem.message,onclick:()=>problem.step?open(problem.step):go(problem.section)},'Show'))));
}
function runSection(problems){
 const {candidates,folds,total}=fitCount(state),errors=problems.filter(problem=>problem.level==='error').length,ranges=tuned(state);
 const search=(patch,focus)=>edit({...structuredClone(state),search:{...state.search,...patch}},{focus});
 return h('div',{class:'ml-two'},h('div',{class:'ml-panel ml-stack'},
  h('fieldset',{},h('legend',{},'Settings to try'),[['manual','Use my settings','Fits the pipeline once per fold.'],['tune','Tune for me','Tries different settings and keeps the best average score across the folds.']].map(([id,label,help])=>h('label',{class:'ml-choice'},h('input',{type:'radio',name:'search',checked:state.search.mode===id,'data-key':'search-'+id,onchange:()=>search({mode:id},'search-'+id)}),h('strong',{},label),h('span',{},help)))),
  state.search.mode==='tune'&&[h('label',{class:'ml-field'},'Combinations to try',numberInput('candidates',state.search.candidates,value=>search({candidates:value},'candidates'),{min:2,max:100})),
   ranges.length?h('ul',{style:'margin:0;padding-inline-start:1.2rem'},ranges.map(({step,field,range})=>h('li',{},`${STEPS[step.type].name}: ${field.label} from ${range[0]} to ${range[1]}${field.log?', log scale':''}`))):h('div',{class:'ml-row'},h('span',{},'No settings chosen yet.'),state.lanes.model[0]&&h('button',{type:'button','data-key':'pick-tune',onclick:()=>open(state.lanes.model[0].id)},'Choose in the model'))]),
  h('div',{class:'ml-panel ml-stack'},h('h2',{},'Before you run'),
   h('p',{},`${total} model fits: ${candidates===1?'':candidates+' combinations × '}${folds} folds, plus one on all training rows.`),
   h('p',{class:'ml-muted'},'The real tool will time two small fits here and show an estimate.'),
   problems.length?problemList(problems):h('p',{},'No problems found.'),
   ledger.length>0&&h('p',{class:'ml-notice'},finalTestStatus(ledger,state).message),
   h('div',{class:'ml-row'},h('button',{type:'button',class:'ml-primary','data-key':'run',disabled:errors>0,onclick:()=>{setPhase('running');go('results');say('Example: running. No model is being trained.');}},'Preview the run screen'),
    errors>0&&h('span',{class:'ml-muted'},`Fix ${errors} ${errors===1?'problem':'problems'} first.`))));
}
const PLACES={Summary:['Score in each fold, and the final test score once it is used','A table of measures with their units'],Diagnostics:['Actual against predicted','Errors against predicted value'],Trials:['One row per combination: settings, average score, spread and time'],Predictions:['One row per worksheet row: actual, predicted, error and fold'],Explainability:['How much each original column matters','Why the model gave one row its prediction']};
function resultsSection(){
 const phase=view.phase,test=finalTestStatus(ledger,state);
 const phases=[['none','No results yet'],['running','Running'],['partial','Stopped early'],['failed','Failed'],['selected','Settings chosen, final test not used'],['used','Final test used'],['stale','Out of date']];
 const note={none:'Nothing has been run.',running:'Shows the current fold and combination, and how many are done. The worksheet stays usable.',partial:'Keeps the finished combinations and marks the result as incomplete. The final test is not used.',failed:'Says which step failed and why. Earlier results stay.',
  selected:'Settings are chosen by fold scores only. The held-back rows are still untouched by this experiment.',used:'This score is permanent. Any change starts a new experiment, and this result stays as it is.',stale:'The pipeline changed after this result was made. The old result stays readable and unchanged. Run again to start a new experiment.'}[phase];
 const final=h('div',{class:'ml-panel ml-stack'},h('h2',{},'Final test'),h('p',{},test.message),
  phase==='selected'&&test.status!=='used'&&(view.confirm?h('div',{class:'ml-stack'},h('p',{},'This can be done once for this experiment. You cannot undo it or replace the score.'),h('div',{class:'ml-row'},h('button',{type:'button',class:'ml-primary','data-key':'spend',onclick:()=>{setPhase('used');draw('phase');say('Example: final test used.');}},'Use the final test'),h('button',{type:'button','data-key':'keep',onclick:()=>{view.confirm=false;draw('ask-spend');}},'Not yet')))
   :h('div',{class:'ml-row'},h('button',{type:'button','data-key':'ask-spend',onclick:()=>{view.confirm=true;draw('keep');}},'Use the final test…'))),
  ledger.length>0&&h('p',{class:'ml-muted'},'Final tests used: '+ledger.map(entry=>'experiment '+entry.experiment).join(', ')+'. Undo does not clear this list.'));
 const body=view.result==='Reproducibility'?reproducibility():phase==='none'||phase==='failed'?h('div',{class:'ml-place'},phase==='none'?'Results will appear here after a run.':'The error and the step it came from will appear here.')
  :h('div',{class:'ml-two'},PLACES[view.result].map(text=>h('div',{class:'ml-place'},text)));
 return h('div',{class:'ml-stack'},h('div',{class:'ml-panel ml-row'},h('label',{class:'ml-row'},'Example state',select('phase',phase,phases,value=>{setPhase(value);draw('phase');})),h('span',{class:'ml-muted'},note),
   phase==='running'&&h('button',{type:'button','data-key':'cancel',onclick:()=>{setPhase('partial');draw('phase');say('Example: stopped early.');}},'Stop')),
  (ledger.length>0||!['none','running'].includes(phase))&&final,
  h('div',{class:'ml-results'},h('nav',{'aria-label':'Result sections'},h('ul',{class:'ml-side'},RESULT_SECTIONS.map(name=>h('li',{},h('button',{type:'button','data-key':'result-'+name,'aria-current':view.result===name?'true':undefined,onclick:()=>{view.result=name;draw('result-'+name);}},name))))),
   h('div',{class:'ml-panel ml-stack'},h('h2',{},view.result),body)));
}
async function copyRecipe(){
 const text=JSON.stringify(toRecipe(state),null,1);
 try{await navigator.clipboard.writeText(text);say('Recipe copied.');}
 catch{root.querySelector('[data-key=recipe]').select();say('The recipe is selected. Copy it with your keyboard.');}
}
function reproducibility(){
 return h('div',{class:'ml-stack'},h('label',{class:'ml-field'},'Recipe',h('textarea',{'data-key':'recipe',spellcheck:'false','aria-describedby':'recipe-error'},JSON.stringify(toRecipe(state),null,1))),
  h('p',{id:'recipe-error',role:'alert'}),h('div',{class:'ml-row'},h('button',{type:'button','data-key':'recipe-open',onclick:()=>{
   try{const next=fromRecipe(root.querySelector('[data-key=recipe]').value);view.selected=null;edit(next,{message:'Recipe opened.',focus:'recipe-open'});}
   catch(error){root.querySelector('#recipe-error').textContent=error.message;}}},'Open this recipe'),h('button',{type:'button','data-key':'recipe-copy',onclick:copyRecipe},'Copy recipe'),h('span',{class:'ml-muted'},'Paste a saved recipe over the text to open it. Final tests already used stay on record.')));
}
function draw(focus){
 const before=document.activeElement?.dataset?.key,problems=check(state);
 const count=section=>problems.filter(problem=>problem.section===section&&problem.level==='error').length;
 const dark=document.documentElement.dataset.theme==='dark';
 root.replaceChildren(
  h('div',{class:'ml-row ml-head'},h('div',{},h('h1',{},'ML Studio'),h('p',{class:'ml-muted'},'Prototype with made-up data. No model is trained, and every result shown is an example state.')),
   h('div',{class:'ml-row'},h('button',{type:'button','data-key':'undo',disabled:!past.length,onclick:undo},'Undo'),h('button',{type:'button','data-key':'redo',disabled:!future.length,onclick:redo},'Redo'),
    h('button',{type:'button','data-key':'theme',onclick:()=>{document.documentElement.dataset.theme=dark?'light':'dark';draw('theme');}},dark?'Light':'Dark'))),
  h('nav',{'aria-label':'Experiment sections'},h('ul',{class:'ml-steps'},SECTIONS.map(([id,label])=>h('li',{},h('button',{type:'button','data-key':'section-'+id,'aria-current':view.section===id?'step':undefined,onclick:()=>go(id)},label,count(id)>0&&h('span',{class:'ml-count'},String(count(id)),h('span',{class:'ml-hidden'},' to fix'))))))),
  h('main',{},{data:dataSection,validation:validationSection,build:buildSection,run:runSection,results:resultsSection}[view.section](problems)));
 const key=focus??before;
 if(key){const target=root.querySelector(`[data-key="${CSS.escape(key)}"]`);(target&&!target.disabled?target:root.querySelector('[data-key="section-'+view.section+'"]'))?.focus({preventScroll:target===null});}
}
document.addEventListener('keydown',event=>{
 if(!(event.ctrlKey||event.metaKey)||event.altKey||/^(?:INPUT|TEXTAREA)$/.test(event.target.tagName))return;
 const key=event.key.toLowerCase();if(key==='z'){event.preventDefault();event.shiftKey?redo():undo();}else if(key==='y'){event.preventDefault();redo();}
});
narrow.addEventListener('change',()=>draw());
draw();
