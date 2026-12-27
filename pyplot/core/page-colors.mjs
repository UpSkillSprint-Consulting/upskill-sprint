import {DEFAULT_THEME_ID} from './theme-catalog.mjs';

/** The standard theme in its light colors, whatever the page uses. Never saved with a result. */
export const LIGHT_STANDARD_ID=DEFAULT_THEME_ID+':light';

let dark=false;
export const pageIsDark=()=>dark;

/** Colors set by hand were chosen for a light chart, so those charts keep them. */
export const followsPage=(themeId=DEFAULT_THEME_ID,overrides={})=>
 themeId===DEFAULT_THEME_ID&&!overrides.plotColor&&!overrides.textColor;

/** The same graph for a file, the clipboard or paper: charts that follow a dark page turn light again. */
export const lightGraph=graph=>dark&&followsPage(graph.presetId,graph.overrides)?{...graph,presetId:LIGHT_STANDARD_ID}:graph;

/** Builds one figure in light colors. The figure must be built at once, without waiting for anything. */
export function inLightColors(build){
 const kept=dark;dark=false;
 try{return build();}finally{dark=kept;}
}

/** Reads the page's light or dark setting now, and calls back each time it changes. */
export function watchPageColors(document,onChange){
 const roots=[document.documentElement,document.body].filter(Boolean);
 const read=()=>roots.some(root=>root.dataset.theme==='dark'||root.classList.contains('dark'));
 dark=read();
 const observer=new document.defaultView.MutationObserver(()=>{
  const next=read();
  if(next===dark)return;
  dark=next;onChange();
 });
 for(const root of roots)observer.observe(root,{attributes:true,attributeFilter:['data-theme','class']});
 return ()=>observer.disconnect();
}
