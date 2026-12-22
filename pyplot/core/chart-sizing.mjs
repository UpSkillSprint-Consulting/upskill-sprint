import {DataError} from './data-error.mjs';
import {checkFields} from './validation-policy.mjs';

export const MIN_CHART_SIZE=240;
export const MAX_CHART_SIZE=2400;
export const CHART_SIZE_EVENT='ppchartresize';
const code='INVALID_RESULT_CONFIGURATION';

export function normalizeChartSize(size){
 checkFields(size,['width','height','locked'],code);
 const {width,height,locked=false}=size;
 if(![width,height].every(value=>Number.isInteger(value)&&value>=MIN_CHART_SIZE&&value<=MAX_CHART_SIZE)||
    typeof locked!=='boolean')throw new DataError(code,'Enter chart dimensions from 240 to 2400 px.');
 return {width,height,locked};
}

const clamp=value=>Math.round(Math.min(MAX_CHART_SIZE,Math.max(MIN_CHART_SIZE,value)));

export function resizeChartBox(size,width,height,axis='width'){
 if(!size.locked)return {...size,width:clamp(width),height:clamp(height)};
 const scale=axis==='height'?height/size.height:width/size.width;
 const lower=MIN_CHART_SIZE/Math.min(size.width,size.height);
 const upper=MAX_CHART_SIZE/Math.max(size.width,size.height);
 const bounded=Math.min(upper,Math.max(lower,scale));
 return {...size,width:clamp(size.width*bounded),height:clamp(size.height*bounded)};
}

export function applyChartSize(canvas,size){
 canvas.toggleAttribute('data-pp-sized',Boolean(size));
 for(const [dimension,value] of Object.entries({width:size?.width,height:size?.height})){
  const name='--pp-chart-'+dimension;
  if(value)canvas.style.setProperty(name,value+'px');
  else canvas.style.removeProperty(name);
 }
 canvas.dispatchEvent(new canvas.ownerDocument.defaultView.Event(CHART_SIZE_EVENT));
}

export function chartHeight(target){
 const canvas=target.closest('.pp-chart-canvas[data-pp-sized]');
 return canvas?Number.parseInt(canvas.style.getPropertyValue('--pp-chart-height'),10):null;
}

export function observeChartSize(target,redraw){
 const canvas=target.closest('.pp-chart-canvas');
 const view=target.ownerDocument.defaultView;
 let frame=0;
 const schedule=()=>{
  if(!frame)frame=view.requestAnimationFrame(()=>{frame=0;redraw();});
 };
 const observer=view.ResizeObserver?new view.ResizeObserver(schedule):null;
 observer?.observe(target);
 canvas?.addEventListener(CHART_SIZE_EVENT,schedule);
 return ()=>{
  observer?.disconnect();
  canvas?.removeEventListener(CHART_SIZE_EVENT,schedule);
  if(frame)view.cancelAnimationFrame(frame);
 };
}

export function sizeMatrixSvg(host,frame,svg,{width,height,minScale,onResize}){
 frame.dataset.ppChartFrame='';
 let scale=1;
 const update=()=>{
  if(!host.clientWidth)return;
  const manualHeight=chartHeight(frame);
  const availableWidth=manualHeight?host.clientWidth:Math.min(host.clientWidth,896);
  const fit=Math.min(availableWidth/width,(manualHeight??600)/height);
  // Keep labels and marks legible. Large matrices remain scrollable.
  scale=Math.max(minScale,manualHeight?fit:Math.min(2,fit));
  svg.setAttribute('width',width*scale);
  svg.setAttribute('height',height*scale);
  onResize?.(scale);
 };
 const dispose=observeChartSize(host,update);
 update();
 return {dispose,imageSize(extraHeight=0){
  return {width:Math.round(width*scale),height:Math.round((height+extraHeight)*scale)};
 }};
}

export function sizeChartGrid(grid,{panelColumns,panelMinWidth,panelGap}={}){
 grid.dataset.ppChartFrame='';
 if(panelGap!==undefined)grid.style.gap=panelGap+'px';
 const update=()=>{
  const height=chartHeight(grid);
  if(grid.classList.contains('pp-scatter-trio')){
   const minimum=panelMinWidth??310,gap=panelGap??16;
   grid.classList.toggle('pp-chart-single-column',panelColumns===1||grid.clientWidth<minimum*2+gap);
  }
  if(!height){
   grid.style.removeProperty('--pp-chart-panel-height');
   return;
  }
  const panels=[...grid.querySelectorAll(':scope > section')];
  const rows=new Set(panels.map(panel=>panel.offsetTop)).size||1;
  const gap=Number.parseFloat(grid.ownerDocument.defaultView.getComputedStyle(grid).rowGap)||0;
  const overhead=grid.querySelector(':scope > h4')?.getBoundingClientRect().height??0;
  const header=Math.max(0,...panels.map(panel=>panel.querySelector('h4')?.getBoundingClientRect().height??0));
  const inner=Math.max(165,Math.floor((height-overhead-gap*(rows-1))/rows-header-14));
  grid.style.setProperty('--pp-chart-panel-height',inner+'px');
 };
 const stop=observeChartSize(grid,update);update();return stop;
}
