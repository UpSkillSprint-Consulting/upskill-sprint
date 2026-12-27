const CONTROLS='input:not([type=hidden],[type=submit],[type=button],[type=reset]), select, textarea';
const GROUPS='details, fieldset, [data-pp-setting-section]';
const clean=value=>(value??'').replace(/\s+/gu,' ').trim();
let settingsNavId=0;

export function settingName(control){
 const explicit=control.getAttribute('aria-label');
 if(explicit)return clean(explicit);
 const ids=clean(control.getAttribute('aria-labelledby')).split(' ').filter(Boolean);
 if(ids.length)return clean(ids.map(id=>control.ownerDocument.getElementById(id)?.textContent).join(' '));
 return clean([...control.labels??[]].flatMap(label=>[...label.childNodes])
  .filter(node=>!node.matches?.(CONTROLS+', button, output')).map(node=>node.textContent).join(' '));
}

function sectionHeading(section){
 return section.querySelector(':scope > :is(summary, legend, h2, h3, h4)');
}

export function revealSetting(target,viewport){
 for(let node=target.parentElement;node;node=node.parentElement){
  if(node.localName==='details')node.open=true;
  if(node===viewport)break;
 }
 if(target.localName==='details')target.open=true;
 const focus=target.matches(CONTROLS)?target:sectionHeading(target)??target;
 if(focus.tabIndex<0&&!focus.hasAttribute('tabindex'))focus.tabIndex=-1;
 focus.focus({preventScroll:true});
 // Keep the result canvas and the enclosing workspace in place.
 const offset=focus.getBoundingClientRect().top-viewport.getBoundingClientRect().top;
 if(offset<0||offset+focus.offsetHeight>viewport.clientHeight||!target.matches(CONTROLS))
  viewport.scrollTop+=offset-12;
}

function createSettingsDivider(container,nav,viewport){
 const document=container.ownerDocument,view=document.defaultView;
 const divider=document.createElement('div');
 divider.className='pp-settings-divider';
 divider.hidden=true;
 divider.tabIndex=0;
 divider.setAttribute('role','separator');
 divider.setAttribute('aria-label','Settings sidebar width');
 divider.setAttribute('aria-orientation','vertical');
 divider.setAttribute('aria-controls',nav.id);
 let drag;
 function dimensions(){
  const style=view.getComputedStyle(container);
  const measuredWidth=nav.getBoundingClientRect().width;
  const available=measuredWidth+viewport.getBoundingClientRect().width;
  const min=parseFloat(style.getPropertyValue('--pp-settings-nav-min'))||120;
  const max=Math.max(min,Math.round(available-(parseFloat(style.getPropertyValue('--pp-settings-form-min'))||184)));
  return {width:Math.round(measuredWidth),min,max,direction:style.direction==='rtl'?-1:1};
 }
 function reportWidth(){
  const {width,min,max}=dimensions();
  if(!width||!divider.offsetWidth)return;
  divider.setAttribute('aria-valuemin',min);
  divider.setAttribute('aria-valuemax',max);
  divider.setAttribute('aria-valuenow',width);
  divider.setAttribute('aria-valuetext',width+' pixels');
 }
 function resize(next,{min,max}){
  container.style.setProperty('--pp-settings-nav-width',Math.round(Math.max(min,Math.min(max,next)))+'px');
  reportWidth();
 }
 if(view.ResizeObserver)new view.ResizeObserver(reportWidth).observe(container);
 divider.addEventListener('focus',reportWidth);
 divider.addEventListener('keydown',event=>{
  if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
  event.preventDefault();
  const bounds=dimensions();
  const next=event.key==='Home'?bounds.min:event.key==='End'?bounds.max:
   bounds.width+(event.key==='ArrowLeft'?-16:16)*bounds.direction;
  resize(next,bounds);
 });
 divider.addEventListener('pointerdown',event=>{
  if(event.button!==0)return;
  event.preventDefault();
  divider.focus({preventScroll:true});
  divider.setPointerCapture(event.pointerId);
  drag={x:event.clientX,...dimensions()};
 });
 divider.addEventListener('pointermove',event=>{
  if(drag&&divider.hasPointerCapture(event.pointerId))
   resize(drag.width+(event.clientX-drag.x)*drag.direction,dimensions());
 });
 divider.addEventListener('lostpointercapture',()=>{drag=null;});
 return {divider,reportWidth};
}

// Index the live form. Collapsed disclosures are searchable; inapplicable settings are excluded.
export function createSettingsNavigation({container,viewport,search,sources,searchDescription,onSearch}){
 const document=viewport.ownerDocument;
 const nav=document.createElement('nav');
 nav.className='pp-settings-nav';
 nav.id='pp-settings-nav-'+(++settingsNavId);
 nav.hidden=true;
 const {divider,reportWidth}=createSettingsDivider(container,nav,viewport);
 nav.setAttribute('aria-label','Analysis settings');
 nav.setAttribute('aria-description','Use arrow keys to move between sections. Press Enter to open the selected item.');
 let selected=null, pending=false, invalid=false;
 let excluded=new Set();
 function index(){
  const groups=new Map(), visibility=new Map();
  function visible(node){
   if(!node)return true;
   if(visibility.has(node))return visibility.get(node);
   const shown=!node.matches('[hidden], [inert]')&&visible(node.parentElement)&&
    (node.matches('[data-pp-setting-excluded], .pp-option-filtered')||document.defaultView.getComputedStyle(node).display!=='none');
   visibility.set(node,shown);
   return shown;
  }
  for(const {root,label,subsection} of sources()){
   if(!visible(root))continue;
   for(const control of root.querySelectorAll(CONTROLS)){
    if(!visible(control)||control.closest('table'))continue;
    const dialog=control.closest('dialog');
    if(dialog&&dialog!==root&&root.contains(dialog))continue;
    const name=settingName(control);
    if(!name)continue;
    const path=[];
    for(let parent=control.parentElement;parent&&root.contains(parent);parent=parent.parentElement){
     if(!parent.matches(GROUPS))continue;
     const title=clean(parent.dataset.ppSettingSection??sectionHeading(parent)?.textContent);
     if(title&&!(parent===root&&label))path.unshift({name:title,target:parent});
    }
    const first=label?{name:label,target:root}:path.shift()??{name:'Settings',target:root};
    if(subsection)path.unshift({name:subsection,target:root});
    const group=groups.get(first.name)??{...first,fields:[],children:new Map()};
    groups.set(first.name,group);
    let node=group;
    for(const item of path){
     if(!node.children.has(item.target))node.children.set(item.target,{...item,fields:[],children:new Map()});
     node=node.children.get(item.target);
    }
    node.fields.push({name,target:control});
   }
  }
  return [...groups.values()];
 }
 function applySection(groups,query){
  const branches=[];
  function collect(items){
   for(const group of items){
    branches.push(group);
    collect(group.children.values());
   }
  }
  collect(groups);
  const match=selected&&branches.find(group=>group.target===selected.target&&group.name===selected.name);
  if(!match)selected=null;
  const keep=new Set(), nextExcluded=new Set();
  if(match&&!query){
   const fields=new Set();
   function include(group){
    keep.add(group.target);
    for(const {target} of group.fields)fields.add(target);
    for(const child of group.children.values())include(child);
   }
   include(match);
   for(const group of branches){
    const {target}=group;
    if(!keep.has(target)&&![...keep].some(section=>target.contains(section)))nextExcluded.add(target);
   }
   const row=control=>[...control.labels??[]].find(label=>label.contains(control))??control;
   const keptRows=new Set([...fields].map(row));
   for(const group of branches){
    for(const {target} of group.fields){
     const item=row(target);
     if(!keptRows.has(item)&&![...keep].some(section=>item.contains(section)))nextExcluded.add(item);
    }
   }
  }
  for(const node of excluded)if(!nextExcluded.has(node))node.removeAttribute('data-pp-setting-excluded');
  for(const node of nextExcluded)if(!excluded.has(node))node.setAttribute('data-pp-setting-excluded','');
  excluded=nextExcluded;
  return match;
 }
 function navigate(target,group){
  if(search.value){
   search.value='';
   search.dispatchEvent(new document.defaultView.Event('input',{bubbles:true}));
  }
  selected=group??null;
  refresh();
  if(target)revealSetting(target,viewport);
  else{
   viewport.scrollTop=0;
   nav.querySelector('button')?.focus();
  }
 }
 function jump(label,target,depth,group,parents=[],searchResult=false){
  const button=document.createElement('button');
  button.type='button';button.className='pp-settings-link';
  button.dataset.depth=String(depth);
  button.textContent=label+' ›';
  if(!depth&&!searchResult)button.setAttribute('aria-label',label);
  const path=[...parents,label].join(' › ');
  button.dataset.settingsPath=path;
  button.title=searchResult?path:label;
  if(parents.length&&!searchResult)button.setAttribute('aria-description',path);
  button.addEventListener('click',()=>navigate(target,group));
  return button;
 }
 function refresh(){
  const groups=index(), nodes=[], query=clean(search.value).toLowerCase();
  const section=applySection(groups,query);
  const fields=[],matches=[];
  if(query){
   const visit=(group,parents)=>{
    const path=[...parents,group.name];
    for(const field of group.fields){
     fields.push(field.target);
     if(![...path,field.name].join(' ').toLowerCase().includes(query))continue;
     matches.push(field.target);
     const result=jump(field.name,field.target,0,group,path,true);
     const context=document.createElement('small');context.textContent=path.join(' › ');result.append(context);
     nodes.push(result);
    }
    for(const child of group.children.values())visit(child,path);
   };
   for(const group of groups)visit(group,[]);
   if(!nodes.length){
    const empty=document.createElement('p');empty.textContent='No matching settings';nodes.push(empty);
   }
   if(searchDescription)searchDescription.textContent=nodes[0]?.localName==='button'?nodes.length+' matching settings':'No matching settings';
  }else{
   const hasAll=groups.length>1||Boolean(groups[0]?.children.size);
   const visit=(group,parents)=>{
    const branch=document.createElement('div');
    branch.className='pp-settings-branch';
    if(parents.length)branch.dataset.nested='';
    const button=jump(group.name,group.target,parents.length,group,parents);
    if(group===section||!hasAll)button.setAttribute('aria-current','location');
    branch.append(button);
    const path=[...parents,group.name];
    for(const child of group.children.values())branch.append(visit(child,path));
    return branch;
   };
   if(hasAll){
    const all=jump('All settings',null,0);
    if(!section)all.setAttribute('aria-current','location');
    const sections=document.createElement('div');
    sections.className='pp-settings-branch';sections.dataset.nested='';
    sections.append(...groups.map(group=>visit(group,[])));
    nodes.push(all,sections);
   }else if(groups.length)nodes.push(visit(groups[0],[]));
   if(searchDescription)searchDescription.textContent='';
  }
  onSearch?.({query,fields,matches});
  const visibilityChanged=nav.hidden===Boolean(groups.length);
  if(visibilityChanged)nav.hidden=divider.hidden=!groups.length;
  const active=document.activeElement;
  const scroll=nav.scrollTop;
  // Keep keyboard position when a live setting changes the available rows.
  const previous=nav.contains(active)?active.dataset.settingsPath:null;
  nav.replaceChildren(...nodes);
  nav.scrollTop=scroll;
  const links=[...nav.querySelectorAll('button')];
  const previousLink=previous&&links.find(button=>button.dataset.settingsPath===previous);
  const tabStop=previousLink??links.find(button=>button.hasAttribute('aria-current'))??links[0];
  for(const link of links)link.tabIndex=link===tabStop?0:-1;
  if(previous)tabStop?.focus({preventScroll:true});
  if(visibilityChanged&&!nav.hidden)document.defaultView.requestAnimationFrame?.(reportWidth);
 }
 function schedule(){
  if(pending)return;
  pending=true;
  queueMicrotask(()=>{pending=false;if(nav.isConnected&&!viewport.closest('[hidden]'))refresh();});
 }
 function sectionFor(control,groups){
  for(const group of groups){
   if(group.fields.some(field=>field.target===control))return group;
   const match=sectionFor(control,group.children.values());
   if(match)return match;
  }
 }
 search.addEventListener('input',refresh);
 nav.addEventListener('keydown',event=>{
  if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
  const links=[...nav.querySelectorAll('button')], index=links.indexOf(event.target);
  if(index<0)return;
  event.preventDefault();
  const next=event.key==='Home'?0:event.key==='End'?links.length-1:
   Math.max(0,Math.min(links.length-1,index+(event.key==='ArrowDown'?1:-1)));
  links[index].tabIndex=-1;
  links[next].tabIndex=0;
  links[next].focus();
 });
 viewport.addEventListener('change',schedule);
 const observer=new document.defaultView.MutationObserver(schedule);
 observer.observe(viewport,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden','aria-label','aria-labelledby','data-pp-setting-section']});
 viewport.addEventListener('pp-focus-setting',event=>{
  const section=sectionFor(event.target,index());
  if(!section)return;
  event.preventDefault();
  navigate(event.target,section);
 });
 viewport.addEventListener('invalid',event=>{
  if(invalid)return;
  invalid=true;
  queueMicrotask(()=>{invalid=false;});
  selected=sectionFor(event.target,index())??null;
  if(search.value){
   search.value='';
   search.dispatchEvent(new document.defaultView.Event('input',{bubbles:true}));
  }
  refresh();
  revealSetting(event.target,viewport);
 },true);
 return {nav,divider,refresh,reset(){selected=null;refresh();}};
}

// Attach to standalone configuration surfaces without moving fields out of their forms.
export function addSettingsSidebar({document,container,content,sources=()=>[{root:content}]}){
 const search=document.createElement('input');
 search.type='search';search.placeholder='Find a setting';search.setAttribute('aria-label','Find a setting');
 search.className='pp-settings-search';
 const navigation=createSettingsNavigation({container,viewport:content,search,sources});
 container.classList.add('pp-settings-surface');
 content.classList.add('pp-settings-content');
 content.before(search,navigation.nav,navigation.divider);
 navigation.refresh();
 const update=()=>{
  navigation.refresh();
  search.hidden=navigation.nav.hidden;
 };
 // Unstructured informational tools still use the same window chrome.
 const observer=new document.defaultView.MutationObserver(()=>{search.hidden=navigation.nav.hidden;});
 observer.observe(navigation.nav,{attributes:true,attributeFilter:['hidden']});
 update();
 return {refresh:update,reset(){
  search.value='';
  navigation.reset();
 }};
}
