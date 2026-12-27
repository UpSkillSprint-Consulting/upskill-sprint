import {applyChartSize,MAX_CHART_SIZE,MIN_CHART_SIZE,resizeChartBox} from './chart-sizing.mjs';

export function createChartSizingView(document,canvas,onChange,{frameSelector='[data-pp-chart-frame]',label='Resize chart'}={}){
 const view=document.defaultView;
 const node=(tag,text)=>{const element=document.createElement(tag);if(text)element.textContent=text;return element;};
 const controls=node('details'),summary=node('summary','Chart size'),bar=node('form'),viewport=node('div');
 const handle=node('button','↘');
 const status=node('output');
 controls.className='pp-chart-size-options';
 controls.append(summary,bar);
 viewport.className='pp-chart-viewport';canvas.className='pp-chart-canvas';
 handle.className='pp-chart-resize';handle.type='button';handle.hidden=true;
 handle.setAttribute('aria-label',label);
 handle.title='Drag to resize. Arrow keys adjust the chart size. Enter opens size controls.';
 viewport.append(canvas,handle);
 function field(label,element){
  const wrapper=node('label',label+' ');
  element.setAttribute('aria-label',label);
  wrapper.append(element);bar.append(wrapper);return element;
 }
 function number(label,min,max,value=''){
  const input=field(label,node('input'));
  Object.assign(input,{type:'number',min,max,step:1,required:true,value});
  return input;
 }
 function button(label,action){
  const item=node('button',label);item.type='button';item.addEventListener('click',action);
  bar.append(item);return item;
 }
 const width=number('Width (px)',MIN_CHART_SIZE,MAX_CHART_SIZE);
 const height=number('Height (px)',MIN_CHART_SIZE,MAX_CHART_SIZE);
 const ratio=field('Aspect ratio',node('select'));
 for(const [value,label] of [['','Custom'],['1','1:1 Square'],['1.3333333333','4:3 Classic'],['1.5','3:2'],['1.7777777778','16:9 Wide'],['0.75','3:4 Portrait']])
  ratio.append(new view.Option(label,value));
 const lock=field('Lock aspect ratio',node('input'));lock.type='checkbox';
 const scale=number('Scale (%)',25,400,'100');
 button('Scale chart',()=>{
  if(!scale.reportValidity())return;
  const current=dimensions(),factor=scale.valueAsNumber/100;
  save(resizeChartBox({...current,locked:true},current.width*factor,current.height*factor));
 });
 const apply=node('button','Apply size');apply.type='submit';bar.append(apply);
 button('Reset to automatic',()=>save(null));
 status.setAttribute('role','status');bar.append(status);
 let active=null,size=null,graphic,drag,animation=0,editing=false,lockedBase,dragged=false;
 const observe=view.ResizeObserver?new view.ResizeObserver(position):null;
 const mutations=new view.MutationObserver(bindGraphic);
 mutations.observe(canvas,{childList:true,subtree:true});
 function bindGraphic(){
  const next=active?canvas.querySelector(frameSelector):null;
  if(next===graphic)return;
  if(graphic)observe?.unobserve(graphic);
  graphic=next;
  if(graphic)observe?.observe(graphic);
  position();
 }
 function position(){
  handle.hidden=!graphic||!active;
  if(handle.hidden)return;
  // A chart can settle on its real size after it is added, so keep the automatic size up to date.
  if(controls.open&&!size&&!editing&&!drag)syncFields();
  const target=graphic.getBoundingClientRect(),frame=viewport.getBoundingClientRect();
  handle.style.left=(target.right-frame.left+viewport.scrollLeft)+'px';
  handle.style.top=(target.bottom-frame.top+viewport.scrollTop)+'px';
 }
 function dimensions(){
  if(size)return {...size,locked:lock.checked};
  const bounds=graphic?.getBoundingClientRect();
  const limit=value=>Math.max(MIN_CHART_SIZE,Math.min(MAX_CHART_SIZE,Math.round(value)));
  return {width:limit(bounds?.width||canvas.clientWidth||800),height:limit(bounds?.height||500),locked:lock.checked};
 }
 function syncFields(){
  editing=false;
  const actual=dimensions();
  lockedBase=actual;
  width.value=actual.width;height.value=actual.height;scale.value=100;
  ratio.value=[...ratio.options].find(option=>option.value&&Math.abs(actual.width/actual.height-Number(option.value))<.005)?.value??'';
 }
 function save(next){
  if(!active)return;
  if(next)next={...next,locked:lock.checked};
  applyChartSize(canvas,next);
  size=next;onChange(active,next);syncFields();
  status.textContent=next?'Chart size '+next.width+' × '+next.height+' px.':'Automatic chart size restored.';
 }
 function submitSize(){
  if(!width.reportValidity()||!height.reportValidity())return;
  save({width:width.valueAsNumber,height:height.valueAsNumber,locked:lock.checked});
 }
 bar.addEventListener('submit',event=>{event.preventDefault();submitSize();});
 bar.addEventListener('input',()=>{editing=true;});
 for(const [input,axis] of [[width,'width'],[height,'height']]){
  input.addEventListener('change',()=>{
   if(!lock.checked||!input.validity.valid)return;
   const next=resizeChartBox({...lockedBase,locked:true},width.valueAsNumber,height.valueAsNumber,axis);
   width.value=next.width;height.value=next.height;
  });
 }
 ratio.addEventListener('change',()=>{
  const selected=Number(ratio.value);
  if(!selected)return;
  const w=width.valueAsNumber||dimensions().width;
  height.value=Math.max(MIN_CHART_SIZE,Math.min(MAX_CHART_SIZE,Math.round(w/selected)));
  width.value=Math.round(height.valueAsNumber*selected);
  lock.checked=true;
  lockedBase={width:width.valueAsNumber,height:height.valueAsNumber};
 });
 lock.addEventListener('change',()=>{
  if(lock.checked&&width.validity.valid&&height.validity.valid)
   lockedBase={width:width.valueAsNumber,height:height.valueAsNumber};
 });
 summary.addEventListener('click',()=>{if(!controls.open)syncFields();});
 handle.addEventListener('click',event=>{
  if(event.detail!==0&&dragged)return;
  controls.open=true;syncFields();
  if(width.dispatchEvent(new view.Event('pp-focus-setting',{bubbles:true,cancelable:true})))width.focus();
 });
 handle.addEventListener('keydown',event=>{
  const {key}=event;
  if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(key))return;
  event.preventDefault();
  const current=dimensions(),step=event.shiftKey?40:10;
  save(resizeChartBox(current,current.width+(key==='ArrowRight'?step:key==='ArrowLeft'?-step:0),
   current.height+(key==='ArrowDown'?step:key==='ArrowUp'?-step:0),key==='ArrowDown'||key==='ArrowUp'?'height':'width'));
 });
 handle.addEventListener('pointerdown',event=>{
  if(event.button!==0||!graphic)return;
  event.preventDefault();handle.focus({preventScroll:true});
  handle.setPointerCapture(event.pointerId);
  dragged=false;
  drag={pointer:event.pointerId,x:event.clientX,y:event.clientY,start:dimensions(),next:null};
 });
 handle.addEventListener('pointermove',event=>{
  if(drag?.pointer!==event.pointerId)return;
  const dx=event.clientX-drag.x,dy=event.clientY-drag.y,start=drag.start;
  if(!dragged&&Math.hypot(dx,dy)<2)return;
  dragged=true;
  const axis=Math.abs(dx/start.width)>=Math.abs(dy/start.height)?'width':'height';
  drag.next=resizeChartBox(start,start.width+dx,start.height+dy,axis);
  if(!animation)animation=view.requestAnimationFrame(()=>{
   animation=0;if(drag?.next)applyChartSize(canvas,drag.next);
  });
 });
 function finish(event,commit){
  if(drag?.pointer!==event.pointerId)return;
  if(animation)view.cancelAnimationFrame(animation);
  animation=0;
  const next=drag.next;drag=null;
  if(commit&&next)save(next);
  else applyChartSize(canvas,size);
 }
 handle.addEventListener('pointerup',event=>finish(event,true));
 handle.addEventListener('pointercancel',event=>finish(event,false));
 handle.addEventListener('lostpointercapture',event=>finish(event,false));
 return {controls,viewport,reset:()=>save(null),destroy(){
  mutations.disconnect();observe?.disconnect();
  if(animation)view.cancelAnimationFrame(animation);
  animation=0;drag=null;active=null;
 },load(id,saved){
  if(active!==id&&drag){
   if(animation)view.cancelAnimationFrame(animation);
   animation=0;drag=null;
  }
  active=id;size=saved??null;lock.checked=size?.locked??false;
  controls.hidden=!id;status.textContent='';
  applyChartSize(canvas,size);bindGraphic();if(controls.open)syncFields();
 }};
}
