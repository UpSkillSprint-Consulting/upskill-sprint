// "Find a tool": type a few letters of a graph, analysis or command and open it without searching the menus.

/** Everyday words for a tool, beside its menu name. */
const WORDS={
 'stat.one-sample-t':'t test ttest one 1 mean target hypothesis',
 'stat.two-sample-t':'t test ttest two 2 independent welch compare means hypothesis',
 'stat.paired-t':'t test ttest before after matched pairs compare means hypothesis',
 'stat.one-way-anova':'1 way analysis of variance compare means groups tukey welch f test hypothesis',
 'stat.two-way-anova':'2 way analysis of variance factorial interaction factors replication f test hypothesis',
 'stat.capability':'cp cpk pp ppk sixpack process specification spec limits lsl usl ppm sigma level nonnormal',
 'stat.control':'imr individuals moving range x mr spc shewhart control chart',
 'stat.xbar-r':'x bar range subgroup spc control chart','stat.xbar-s':'x bar standard deviation subgroup spc control chart','stat.median-r':'median range subgroup spc control chart',
 'stat.c-chart':'count defects attribute spc control chart','stat.u-chart':'defects per unit attribute spc control chart',
 'stat.p-chart':'proportion defective attribute spc control chart','stat.np-chart':'number defective attribute spc control chart',
 'stat.run-chart':'randomness clustering trends oscillation mixtures',
 'stat.profile':'descriptive statistics summary mean median standard deviation basic describe',
 'stat.quantile-regression':'percentile model','stat.quantile-saved-model':'predict',
 'graph.histogram':'distribution frequency bins normal curve','graph.boxplot':'box and whisker outliers quartiles compare groups','graph.violin':'distribution shape compare groups',
 'graph.density':'kde kernel distribution shape','graph.ecdf':'cumulative distribution','graph.probability':'normality test normal qq q-q pp anderson darling',
 'graph.probability-distributions':'normal binomial poisson weibull calculator z score p value critical value cdf pdf area distribution shadowing shadow shift mean target nonconformance what if yield',
 'graph.distribution-fit-comparison':'individual distribution identification best fit weibull lognormal aic anderson darling',
 'graph.create':'xy x y scatter correlation relationship','graph.scatter-3d':'three dimensional xyz',
 'graph.scatter-matrix':'pairs plot splom correlation','graph.generalized-scatter-matrix':'pairs plot ggpairs correlation','graph.correlation-heatmap':'pearson correlation matrix','graph.correlation-bubble-matrix':'pearson correlation matrix',
 'graph.regression':'fitted line plot linear model least squares ols trend r squared','graph.quantile-regression':'percentile lines',
 'graph.residual360':'residual plots diagnostics regression','graph.pareto':'80 20 vital few defects ranking','graph.time-series':'trend line chart over time',
 'graph.bar-chart':'column chart bars totals counts','graph.tornado':'sensitivity butterfly diverging bars','graph.raincloud':'half violin distribution points','graph.marginal':'scatter histogram',
 'file.import':'open file excel csv load upload','file.workspaces':'workspace saved cloud export','file.new':'workspace','file.save':'workspace',
 'data.datasets':'worksheets versions delete rename','data.transform':'calculator formula recode merge join stack filter derive','data.validate':'missing data quality rules check','view.explorer':'grid sheet cells table',
 'view.theme-gallery':'colors colours style palette appearance','edit.undo':'back revert','help.connection':'status online',
};

const plain=value=>value.normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const squeeze=value=>value.replaceAll(' ','');

/** One wrong, missing, extra or swapped letter, for words long enough that this still points to one tool. */
function nearly(typed,word){
 if(typed.length<5||Math.abs(typed.length-word.length)>1&&!(word.length>typed.length))return false;
 const target=word.slice(0,typed.length+1);
 for(const cut of [target,target.slice(0,typed.length),target.slice(0,typed.length-1)]){
  let i=0;while(i<typed.length&&typed[i]===cut[i])i++;
  const a=typed.slice(i),b=cut.slice(i);
  if(a.slice(1)===b.slice(1)||a.slice(1)===b||a===b.slice(1)||a[0]===b[1]&&a[1]===b[0]&&a.slice(2)===b.slice(2))return true;
 }
 return false;
}

/** tools are {id,label,path}. Returns the matches, best first. Every typed word must match. */
export function findTools(tools,query){
 const text=plain(query),words=text.split(' ').filter(Boolean),joined=squeeze(text);
 if(!words.length)return [];
 const score=(tool,match)=>{
  const label=plain(tool.label),known=(label+' '+squeeze(label)+' '+plain(tool.path)+' '+plain(WORDS[tool.id]??'')).split(' '),names=label.split(' ');
  if(label===text||squeeze(label)===joined)return 0;
  if(label.startsWith(text+' '))return .5;
  if(label.startsWith(text)||squeeze(label).startsWith(joined))return 1;
  if(words.every(word=>names.some(name=>match(word,name))))return 2;
  const tagged=' '+plain(WORDS[tool.id]??'')+' ';
  if(tagged.includes(' '+text+' '))return 3;
  if(words.every(word=>known.some(name=>match(word,name))))return 4;
  return joined.length>2&&squeeze(label).includes(joined)?5:null;
 };
 const rank=match=>tools.map((tool,order)=>({tool,order,score:score(tool,match)})).filter(item=>item.score!==null)
  .sort((a,b)=>a.score-b.score||a.order-b.order).map(({tool})=>tool);
 // In "t test" or "c chart", a single letter is a word of its own, not the start of one.
 const begins=(word,name)=>word.length===1&&words.length>1?name===word:name.startsWith(word);
 const exact=rank(begins);
 return exact.length?exact:rank((word,name)=>begins(word,name)||nearly(word,name));
}

const SHOWN=8;

/** getTools() lists {id,label,path,icon,run,reason}. A reason marks a tool that cannot run now. */
export function createToolFinder({document,getTools,createIcon=()=>null}){
 const root=document.createElement('div'),input=document.createElement('input'),list=document.createElement('ul'),status=document.createElement('p');
 root.className='pp-tool-finder';list.id='pp-tool-finder-list';list.hidden=true;list.setAttribute('role','listbox');list.setAttribute('aria-label','Tools');
 input.type='search';input.autocomplete='off';input.spellcheck=false;input.maxLength=80;
 const mac=/mac|iphone|ipad/i.test(document.defaultView.navigator?.platform??'');
 input.placeholder='Find a tool ('+(mac?'⌘K':'Ctrl+K')+')';
 for(const [name,value] of Object.entries({role:'combobox','aria-label':'Find a tool','aria-autocomplete':'list','aria-expanded':'false','aria-controls':list.id,'aria-keyshortcuts':mac?'Meta+K':'Control+K'}))input.setAttribute(name,value);
 status.className='pp-visually-hidden';status.setAttribute('role','status');
 root.append(input,list,status);
 let found=[],active=-1,returnTo=null;
 function mark(index){
  active=index;
  [...list.children].forEach((item,at)=>item.setAttribute('aria-selected',String(at===active)));
  const item=list.children[active];
  if(item?.id){input.setAttribute('aria-activedescendant',item.id);item.scrollIntoView?.({block:'nearest'});}
  else input.removeAttribute('aria-activedescendant');
 }
 function close(){
  list.hidden=true;list.replaceChildren();found=[];active=-1;status.textContent='';
  input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');
 }
 function show(){
  const query=input.value.trim();
  if(!query){close();return;}
  const matches=findTools(getTools(),query);
  found=[...matches.filter(({reason})=>!reason),...matches.filter(({reason})=>reason)].slice(0,SHOWN);
  list.replaceChildren(...found.map((tool,index)=>{
   const item=document.createElement('li'),name=document.createElement('span'),where=document.createElement('small'),icon=tool.icon&&createIcon(tool.icon);
   item.id='pp-tool-finder-'+index;item.setAttribute('role','option');name.textContent=tool.label;where.textContent=tool.reason||tool.path;
   if(tool.reason)item.setAttribute('aria-disabled','true');
   item.append(...(icon?[icon]:[]),name,where);
   // Keep focus in the box, so the list does not close before the click arrives.
   item.addEventListener('pointerdown',event=>event.preventDefault());
   item.addEventListener('mousedown',event=>event.preventDefault());
   item.addEventListener('click',()=>choose(index));
   return item;
  }));
  if(!found.length){
   const none=document.createElement('li');none.className='pp-tool-finder-none';none.textContent='No tool matches “'+query+'”. Try another word, such as histogram or t test.';
   none.setAttribute('role','option');none.setAttribute('aria-disabled','true');list.append(none);
  }
  list.hidden=false;input.setAttribute('aria-expanded','true');
  status.textContent=found.length?found.length+(found.length===1?' tool':' tools'):'No tool found';
  mark(found.length&&!found[0].reason?0:-1);
 }
 function choose(index){
  const tool=found[index];
  if(!tool||tool.reason)return;
  input.value='';close();returnTo=null;
  tool.run();
 }
 input.addEventListener('input',show);
 input.addEventListener('focus',()=>{if(input.value)show();});
 input.addEventListener('blur',close);
 input.addEventListener('keydown',event=>{
  // Letters typed here are not the workspace's one-letter shortcuts.
  event.stopPropagation();
  if(event.isComposing)return;
  const {key}=event;
  if((key==='ArrowDown'||key==='ArrowUp')&&!list.hidden&&found.length){
   event.preventDefault();
   const usable=found.map((tool,index)=>tool.reason?-1:index).filter(index=>index>=0),at=usable.indexOf(active);
   if(usable.length)mark(usable[(at+(key==='ArrowDown'?1:-1)+usable.length)%usable.length]);
  }else if(key==='Enter'){event.preventDefault();choose(active);}
  else if(key==='Escape'){
   event.preventDefault();
   if(input.value){input.value='';close();}
   else{input.blur();if(returnTo?.isConnected)returnTo.focus();returnTo=null;}
  }
 });
 return {
  root,close,
  /** Moves to the box from anywhere in the workspace. */
  focus(){
   if(document.activeElement!==input)returnTo=document.activeElement;
   input.focus();input.select();
  },
 };
}
