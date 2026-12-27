/**
 * The tab list of a strip that also holds close buttons. Only tabs may sit in a tab list, so screen readers
 * get this one, which owns the tabs, while the strip keeps each close button beside its tab.
 */
export function createTabOwner(document,label){
 const root=document.createElement('span');
 root.className='pp-visually-hidden';
 root.setAttribute('role','tablist');root.setAttribute('aria-label',label);
 return {root,own(tabs){
  if(tabs.length)root.setAttribute('aria-owns',tabs.map(tab=>tab.id).join(' '));else root.removeAttribute('aria-owns');
 }};
}
