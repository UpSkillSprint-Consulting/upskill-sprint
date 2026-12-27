import {createResultChartView} from './result-chart-view.mjs';
import {createGroupPanelView} from './result-group-panels.mjs';
import {createRegressionDiagnostics} from './simple-regression-render.mjs';
import {lightGraph} from './page-colors.mjs';
import {loadPlotly} from './plotly-renderer.mjs';
import {shownView} from './light-picture.mjs';

const WAIT=30000;
const plots=host=>[...host.querySelectorAll('.js-plotly-plot')];
// The copy only draws. It must not save settings, move focus or open worksheet rows.
const withoutCallbacks=value=>value&&Object.fromEntries(Object.entries(value).filter(([,item])=>typeof item!=='function'));

/**
 * Makes a picture of the shown chart in light colors from a hidden copy, so the chart on screen,
 * its zoom and its selected points stay as they are.
 */
export async function lightChartImage(document,host,shown,take){
 const browser=document.defaultView;
 const copy=host.cloneNode(false);
 copy.removeAttribute('id');copy.removeAttribute('tabindex');copy.setAttribute('aria-hidden','true');copy.inert=true;
 copy.dataset.ppLightCopy='';
 Object.assign(copy.style,{position:'absolute',insetInlineStart:'0',insetBlockStart:'0',visibility:'hidden',pointerEvents:'none',
  inlineSize:host.clientWidth+'px',...(host.clientHeight?{blockSize:host.clientHeight+'px'}:{}),overflow:'hidden'});
 const create=shown.diagnostics?createRegressionDiagnostics:shown.panels?createGroupPanelView:createResultChartView;
 const view=create({document,host:copy,selectGroup(){},openGroup(){}});
 host.after(copy);
 let timer;
 try{
  await new Promise((resolve,reject)=>{
   timer=browser.setTimeout(()=>reject(new Error('The chart took too long to prepare.')),WAIT);
   const failed=()=>reject(new Error('The chart could not be prepared.'));
   const [series,graph,...rest]=shown.args;
   if(shown.diagnostics)view.show(series,lightGraph(graph),rest[0],{onReady:resolve,onError:failed});
   else if(shown.panels){
    const [groupView,,ranges,,interactions]=rest;
    view.show(series,lightGraph(graph),groupView,failed,ranges,resolve,withoutCallbacks(interactions));
   }else view.show(series,lightGraph(graph),failed,resolve,withoutCallbacks(rest[2]));
  });
  const originals=plots(host),copies=plots(copy);
  if(originals.length&&originals.length===copies.length){
   const renderer=await loadPlotly(document);
   for(const [index,plot] of copies.entries()){
    const {layout,visible}=shownView(originals[index]);
    if(visible.length===plot.data?.length)await renderer.update(plot,{visible},layout);
   }
  }
  return await take(view);
 }finally{
  browser.clearTimeout(timer);view.clear();copy.remove();
 }
}
