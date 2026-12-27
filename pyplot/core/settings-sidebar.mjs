const CONTROLS='input:not([type=hidden],[type=submit],[type=button],[type=reset]), select, textarea';
const GROUPS='details, fieldset, [data-pp-setting-section]';
const clean=value=>(value??'').replace(/\s+/gu,' ').trim();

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

// Index the live form. Collapsed disclosures are searchable; inapplicable settings are excluded.
export function createSettingsNavigation({viewport,search,sources,searchDescription}){
 const document=viewport.ownerDocument;
 const nav=document.createElement('nav');
 nav.className='pp-settings-nav';
 nav.setAttribute('aria-label','Analysis settings');
 nav.setAttribute('aria-description','Use arrow keys to move between settings. Press Enter to open a setting.');
 let current=null, selected=null, pending=false, invalid=false;
 let excluded=new Set();
 const visible=node=>!node.closest('[hidden], [inert]');
 function index(){
  const groups=new Map();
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
  current=target;
  refresh();
  if(target)revealSetting(target,viewport);
  else{
   viewport.scrollTop=0;
   nav.querySelector('button')?.focus();
  }
 }
 function jump(label,target,depth,group,description){
  const button=document.createElement('button');
  button.type='button';button.className='pp-settings-link';
  button.dataset.depth=String(depth);
  button.textContent=label+' ›';
  if(!depth&&!description)button.setAttribute('aria-label',label);
  button.title=description?description+' › '+label:label;
  button.addEventListener('click',()=>navigate(target,group));
  return button;
 }
 function refresh(){
  const groups=index(), nodes=[], query=clean(search.value).toLowerCase();
  const section=applySection(groups,query);
  if(!current||!viewport.contains(current))current=groups[0]?.target??null;
  if(query){
   const visit=(group,parents)=>{
    const path=[...parents,group.name];
    for(const field of group.fields){
     if(![...path,field.name].join(' ').toLowerCase().includes(query))continue;
     const result=jump(field.name,field.target,0,group,path.join(' › '));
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
   const visit=(group,depth)=>{
    const branch=document.createElement('div');
    branch.className='pp-settings-branch';
    if(depth)branch.dataset.nested='';
    const button=jump(group.name,group.target,depth,group);
    if(group===section)button.setAttribute('aria-current','location');
    branch.append(button);
    for(const child of group.children.values())branch.append(visit(child,depth+1));
    if(group.fields.length&&(group===section||!section&&group.target===current||group.fields.some(field=>field.target===current))){
     const fields=document.createElement('div');fields.className='pp-settings-branch';fields.dataset.nested='';
     for(const field of group.fields){
      const link=jump(field.name,field.target,depth+1,group);
      if(field.target===current)link.dataset.ppFocusedSetting='';
      fields.append(link);
     }
     branch.append(fields);
    }
    return branch;
   };
   if(groups.length){
    const all=jump('All settings',null,0);
    if(!section)all.setAttribute('aria-current','location');
    nodes.push(all);
   }
   for(const group of groups)nodes.push(visit(group,0));
   if(searchDescription)searchDescription.textContent='';
  }
  if(nav.hidden===Boolean(groups.length))nav.hidden=!groups.length;
  const active=document.activeElement;
  const scroll=nav.scrollTop;
  // Keep keyboard position when a live setting changes the available rows.
  const previous=nav.contains(active)?active.title:null;
  nav.replaceChildren(...nodes);
  nav.scrollTop=scroll;
  const links=[...nav.querySelectorAll('button')];
  const previousLink=previous&&links.find(button=>button.title===previous);
  const tabStop=previousLink??links.find(button=>button.hasAttribute('aria-current'))??links[0];
  for(const link of links)link.tabIndex=link===tabStop?0:-1;
  if(previousLink)previousLink.focus({preventScroll:true});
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
 viewport.addEventListener('focusin',event=>{
  if(event.target.matches(CONTROLS)){
   current=event.target;
   schedule();
  }
 });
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
  current=event.target;
  if(search.value){
   search.value='';
   search.dispatchEvent(new document.defaultView.Event('input',{bubbles:true}));
  }
  refresh();
  revealSetting(event.target,viewport);
 },true);
 return {nav,refresh,select(target){selected=null;current=target;refresh();}};
}

// Attach to standalone configuration surfaces without moving fields out of their forms.
export function addSettingsSidebar({document,container,content,sources=()=>[{root:content}]}){
 const search=document.createElement('input');
 search.type='search';search.placeholder='Find a setting';search.setAttribute('aria-label','Find a setting');
 search.className='pp-settings-search';
 const navigation=createSettingsNavigation({viewport:content,search,sources});
 container.classList.add('pp-settings-surface');
 content.classList.add('pp-settings-content');
 content.before(search,navigation.nav);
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
  navigation.select(null);
 }};
}
