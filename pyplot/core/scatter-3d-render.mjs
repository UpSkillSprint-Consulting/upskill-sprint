import {chartHeight,observeChartSize} from './chart-sizing.mjs';
import {loadPlotly,supportsWebGL} from './plotly-renderer.mjs';
import {panelColumns} from './adaptive-chart-format.mjs';
import {DEFAULT_3D_CAMERA,normalizeScatter3dCamera,normalizeScatter3dStyle} from './scatter-3d-style.mjs';
import {scatter3dFigure} from './scatter-3d-figure.mjs';
import {BUBBLE_NAME,SCATTER_3D_NAME} from './scatter-3d.mjs';
import {barCsvCell} from './bar-chart-render.mjs';

const viewNames={ '3d':'3D',xy:'XY',xz:'XZ',yz:'YZ',linked:'Linked views' };
const pageSize=4;
const csvLine=values=>values.map(barCsvCell).join(',')+'\r\n';

export function scatter3dCsvHeader(data){
 const {columns,hover}=data.result;
 return csvLine(['Source row','Group',...Object.values(columns).map(column=>column.name),...hover]);
}
export function scatter3dCsvRows(data,points){
 const {columns,groups}=data.result;
 const labels=new Map(groups.map(({key,label})=>[key,label]));
 return points.map(point=>csvLine([point.row,point.groupLabel??labels.get(point.group),...Object.keys(columns).map(key=>point[key]),...point.hover]));
}
export function renderScatter3dSummary(document,data,host){
 const node=(tag,text)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;return el;};
 const {total,included,excluded}=data.observations,{groups,points,fits}=data.result;
 const report=node('section'),summary=node('p',included.toLocaleString()+' of '+total.toLocaleString()+' eligible rows. '+
  points.length.toLocaleString()+' available to display. '+excluded.coordinates.toLocaleString()+
  ' excluded for coordinates, '+excluded.encoding.toLocaleString()+' for size or color.');
 report.append(summary);
 const table=node('table'),head=node('thead'),body=node('tbody'),header=node('tr');
 for(const label of ['Group','Eligible rows','Display sample']){
  const cell=node('th',label);cell.scope='col';header.append(cell);
 }
 head.append(header);table.append(head,body);
 for(const group of groups){
  const row=node('tr');row.append(node('td',group.label),node('td',group.count),node('td',points.filter(point=>point.group===group.key).length));
  body.append(row);
 }
 report.append(table);
 if(Object.keys(fits).length){
  const caption=node('h4','Linear fits by plane');report.append(caption);
  for(const [plane,fit] of Object.entries(fits)){
   const model=fit.pooled;
   report.append(node('p',plane.toUpperCase()+' · '+(model.ok?'Slope '+Number(model.slope.toPrecision(6))+
    ' · R² '+(model.rSquared==null?'—':Number(model.rSquared.toPrecision(5))):model.reason)));
  }
 }
 host.replaceChildren(report);
}

function loadImage(browser,url){
 return new Promise((resolve,reject)=>{
  const image=new browser.Image();image.onload=()=>resolve(image);image.onerror=reject;image.src=url;
 });
}

export function renderScatter3d(document,host,data,graph,onReady,onError,onSettings,onRow){
 const browser=document.defaultView,{groups,points}=data.result;
 const style=normalizeScatter3dStyle(graph.formatting?.scatter3d??{});
 const is3d=data.request.options.mode==='3d';
 const node=(tag,text)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;return el;};
 const frame=node('div'),toolbar=node('div'),canvas=node('div'),status=node('p');
 frame.className='pp-spatial-frame';toolbar.className='pp-spatial-toolbar';toolbar.setAttribute('role','group');toolbar.setAttribute('aria-label','Scatter & Bubble views');
 canvas.className='pp-spatial-panels';canvas.dataset.ppChartFrame='';status.setAttribute('role','status');
 const detail=node('details'),rowSelect=node('select'),rowRead=node('p'),openRow=node('button','Read worksheet row'),sourceRow=node('div');
 rowSelect.setAttribute('aria-label','Inspect source row');openRow.type='button';openRow.hidden=!onRow;
 detail.append(node('summary','Inspect a plotted row'),rowSelect,rowRead,openRow,sourceRow);
 frame.append(toolbar,status,canvas,detail);host.append(frame);
 const pointByRow=new Map(points.map(point=>[point.row,point]));
 let view=is3d?style.view:'xy',group=groups.find(item=>item.key===style.group)?.key??groups[0]?.key??'';
 const selected=new Set(),hiddenGroups=new Set();
 let page=0,drag='orbit',fallback=is3d&&!supportsWebGL(document),disposed=false,busy=false,
  queued=false,needsBuild=true,slots=[],width=0,requestedHeight=0,reading=null,rowReadTask=null;
 const options=new Map();
 function button(label,listener){
  const el=node('button',label);el.type='button';el.addEventListener('click',listener);return el;
 }
 function save(patch){
  Object.assign(style,patch);onSettings?.(patch);
 }
 function activate(next){
  if(next===view)return;
  view=next;save({view});needsBuild=true;void draw();
 }
 for(const [key,label] of Object.entries(viewNames)){
  if(!is3d&&key!=='xy')continue;
  const input=button(label,()=>activate(key));options.set(key,input);
  toolbar.append(input);
 }
 const mode=node('select');mode.setAttribute('aria-label','Chart drag action');
 mode.append(...[['orbit','Rotate in 3D / select in planes'],['pan','Pan'],['zoom','Zoom']].map(([value,label])=>new browser.Option(label,value)));
 mode.addEventListener('change',()=>{
  drag=mode.value;
  for(const slot of slots){
   void slot.renderer?.relayout(slot.plot,slot.spatial?{'scene.dragmode':drag}:{dragmode:drag==='orbit'?'lasso':drag});
  }
 });
 toolbar.append(mode);
 const cameraProjection=node('select');cameraProjection.setAttribute('aria-label','Camera projection');
 cameraProjection.append(new browser.Option('Perspective','perspective'),new browser.Option('Orthographic','orthographic'));
 cameraProjection.value=style.projection;
 cameraProjection.addEventListener('change',()=>{
  save({projection:cameraProjection.value});
  for(const slot of slots)if(slot.spatial)void slot.renderer?.relayout(slot.plot,{'scene.camera.projection.type':style.projection});
 });
 const cameraMoves=node('details');
 cameraMoves.append(node('summary','Rotate or tilt'));
 function moveCamera(azimuthDelta,elevationDelta){
  const current=style.camera??DEFAULT_3D_CAMERA,{eye}=current;
  const r=Math.hypot(eye.x,eye.y,eye.z),azimuth=Math.atan2(eye.y,eye.x)+azimuthDelta;
  const elevation=Math.max(-1.52,Math.min(1.52,Math.atan2(eye.z,Math.hypot(eye.x,eye.y))+elevationDelta));
  const camera={...current,eye:{x:r*Math.cos(elevation)*Math.cos(azimuth),y:r*Math.cos(elevation)*Math.sin(azimuth),z:r*Math.sin(elevation)}};
  save({camera});
  for(const slot of slots)if(slot.spatial&&slot.renderer)void slot.renderer.relayout(slot.plot,{'scene.camera':{...camera,projection:{type:style.projection}}});
 }
 for(const [label,a,e] of [['Rotate left',-.22,0],['Rotate right',.22,0],['Tilt up',0,.18],['Tilt down',0,-.18]])
  cameraMoves.append(button(label,()=>moveCamera(a,e)));
 const reset=button('Reset view',()=>{
  save({camera:null});
  for(const slot of slots)if(slot.renderer){
   const flat=slot.figure.layout;
   void slot.renderer.relayout(slot.plot,slot.spatial?{'scene.camera':{...DEFAULT_3D_CAMERA,projection:{type:style.projection}}}:
    {'xaxis.range':flat.xaxis.range,'xaxis.autorange':flat.xaxis.autorange??false,'yaxis.range':flat.yaxis.range,'yaxis.autorange':flat.yaxis.autorange??false});
  }
 });
 if(is3d)toolbar.append(cameraProjection,cameraMoves);
 toolbar.append(reset);
 const groupPicker=node('select');groupPicker.setAttribute('aria-label','Scatter & Bubble group');
 groupPicker.replaceChildren(new browser.Option('All groups',''),...groups.map(({key,label})=>new browser.Option(label,key)));
 groupPicker.value=style.groupMode==='single'?group:'';
 groupPicker.addEventListener('change',()=>{
  group=groupPicker.value||group;
  save({group,groupMode:groupPicker.value?'single':'all'});page=0;needsBuild=true;void draw();
 });
 if(groups.length>1)toolbar.append(groupPicker);
 const previous=button('Previous groups',()=>{page--;needsBuild=true;void draw();});
 const next=button('Next groups',()=>{page++;needsBuild=true;void draw();});
 toolbar.append(previous,next);
 const clear=button('Clear selection',()=>{selected.clear();reading=null;updateSelection();});
 toolbar.append(clear);
 rowSelect.addEventListener('change',()=>{
  rowReadTask?.abort();sourceRow.replaceChildren();reading=Number(rowSelect.value)||null;
  selected.clear();if(reading)selected.add(reading);updateSelection();
 });
 openRow.addEventListener('click',async()=>{
  if(!reading||!onRow)return;
  rowReadTask?.abort();const task=new AbortController(),row=reading;rowReadTask=task;
  sourceRow.textContent='Reading source worksheet row…';
  try{
   const page=await onRow(row,task.signal);
   if(disposed||reading!==row||rowReadTask!==task)return;
   const cells=page.rows[0]?.values;
   const list=node('dl');
   for(const [index,column] of page.columns.entries())list.append(node('dt',column.name),node('dd',String(cells?.[index]?.value??cells?.[index]??'—')));
   sourceRow.replaceChildren(list);
  }catch(error){if(!disposed&&reading===row&&rowReadTask===task&&!task.signal.aborted)sourceRow.textContent=error.message;}
 });

 function visibleRows(){
  const found=new Set();
  for(const slot of slots)for(const trace of slot.plot.data??[]){
   if(trace.visible===false||trace.visible==='legendonly'||hiddenGroups.has(trace.legendgroup))continue;
   for(const row of trace.meta?.rows??[])found.add(row);
  }
  return found;
 }
 function updateSelection(){
  for(const slot of slots){
   if(!slot.figure||!slot.renderer||!slot.plot.data)continue;
   const coordinates=slot.figure.coordinates(slot.figure.eligible.filter(point=>selected.has(point.row)&&!hiddenGroups.has(point.group)));
   const index=slot.figure.traces.findIndex(trace=>trace.meta?.highlight);
   const data=Object.fromEntries(Object.entries(coordinates).map(([key,values])=>[key,[values]]));
   const count=coordinates.x.length;
   void slot.renderer.restyle(slot.plot,{...data,'marker.size':[Array(count).fill(12)]},[index]).catch(()=>{});
  }
  clear.disabled=!selected.size;
  const point=pointByRow.get(reading);
  rowSelect.value=reading?String(reading):'';
  rowRead.textContent=point?['Source row '+point.row,...Object.entries(data.result.columns).map(([key,column])=>column.name+' '+point[key]),
   ...data.result.hover.map((label,i)=>label+' '+point.hover[i]),...(selected.size>1?[selected.size+' rows selected']:[])].join(' · '):
   selected.size?selected.size+' rows selected':'Select a point or choose a source row.';
  openRow.disabled=!point;
 }

 function disposeSlots(old){
  for(const slot of old){if(!slot.busy)slot.renderer?.purge(slot.plot);slot.surface.remove();}
 }
 function renderSpecs(){
  const activeView=view==='3d'&&fallback?'xy':view;
  if(activeView==='linked'){
   const linked=fallback?['xy','xz','yz']:['3d','xy','xz','yz'];
   const focus=style.groupMode==='single'?group:'';
   return linked.map(id=>({view:id,group:focus,label:id==='3d'?'3D scene':viewNames[id]+' plane'}));
  }
  if(style.groupMode==='grid'&&groups.length>1){
   return groups.slice(page*pageSize,(page+1)*pageSize).map(item=>({view:activeView,group:item.key,label:item.label}));
  }
  return [{view:activeView,group:style.groupMode==='single'?group:'',label:''}];
 }
 function updateToolbar(){
  for(const [key,input] of options){
   input.setAttribute('aria-pressed',String(view===key));
   input.disabled=key==='3d'&&fallback;
  }
  cameraMoves.hidden=cameraProjection.hidden=!is3d||fallback||!['3d','linked'].includes(view);
  const grid=style.groupMode==='grid'&&view!=='linked'&&groups.length>pageSize;
  previous.hidden=next.hidden=!grid;previous.disabled=page===0;next.disabled=(page+1)*pageSize>=groups.length;
  status.textContent=(fallback?'3D rendering is unavailable here. Flat and linked plane views are available. ':'')+
   (visibleRows().size<data.observations.included?visibleRows().size.toLocaleString()+' displayed of '+data.observations.included.toLocaleString()+' eligible rows.':'');
 }
 function attach(slot){
  if(slot.attached)return;
  slot.attached=true;
  slot.plot.on('plotly_click',event=>{
   const row=event.points[0]?.customdata?.[0];
   if(!Number.isInteger(row))return;
   if(event.event?.shiftKey||event.event?.ctrlKey||event.event?.metaKey){
    if(selected.has(row))selected.delete(row);else selected.add(row);
   }else{selected.clear();selected.add(row);}
   rowReadTask?.abort();sourceRow.replaceChildren();reading=row;detail.open=true;updateSelection();
  });
  slot.plot.on('plotly_selected',event=>{
   if(slot.spatial||!event?.points)return;
   selected.clear();for(const item of event.points){
    const row=item.customdata?.[0];if(Number.isInteger(row))selected.add(row);
   }
   reading=selected.values().next().value??null;detail.open=selected.size>0;updateSelection();
  });
  slot.plot.on('plotly_legendclick',event=>{
   const key=slot.plot.data[event.curveNumber]?.legendgroup;
   if(!groups.some(group=>group.key===key))return;
   if(hiddenGroups.has(key))hiddenGroups.delete(key);else hiddenGroups.add(key);
   for(const target of slots){
    if(!target.plot.data||!target.renderer)continue;
    const ids=target.plot.data.flatMap((trace,index)=>trace.legendgroup===key?[index]:[]);
    if(ids.length)void target.renderer.restyle(target.plot,{visible:hiddenGroups.has(key)?'legendonly':true},ids)
     .then(()=>{updateSelection();updateToolbar();}).catch(()=>{});
   }
   return false;
  });
  if(slot.spatial){
   slot.plot.on('plotly_relayout',patch=>{
    if(disposed||slot.busy||!Object.keys(patch).some(key=>key.startsWith('scene.camera')))return;
    const {eye,center,up}=slot.plot._fullLayout?.scene?.camera??{};
    if(!eye)return;
    try{save({camera:normalizeScatter3dCamera({eye,center,up})});}catch{}
   });
   slot.plot.addEventListener('webglcontextlost',event=>{
    if(disposed||event.target.localName!=='canvas')return;
    fallback=true;if(view==='3d')view='xy';needsBuild=true;void draw();
   },true);
  }
 }
 async function draw(){
  if(disposed)return;
  if(busy){queued=true;return;}
  const w=Math.max(230,Math.min(2400,canvas.clientWidth||frame.clientWidth||700)),h=chartHeight(frame);
  if(w===width&&h===requestedHeight&&!needsBuild)return;
  busy=true;width=w;requestedHeight=h;
  try{
   const specs=renderSpecs();
   const columns=specs.length===1?1:panelColumns(w,specs.length,adaptiveFormat(graph),2,340);
   canvas.style.setProperty('--pp-spatial-columns',columns);
   canvas.style.gap=(adaptiveFormat(graph).panelGap??12)+'px';
   const height=Math.max(255,h?Math.round((h-22)/Math.ceil(specs.length/columns)):specs.length>1?360:Math.min(720,Math.max(350,w*.68)));
   if(needsBuild){
    needsBuild=false;disposeSlots(slots);
    slots=specs.map(spec=>{
     const surface=node('section'),plot=node('div');
     surface.className='pp-spatial-panel';surface.dataset.spatialView=spec.view;plot.setAttribute('aria-label',spec.label||(is3d?viewNames[spec.view]+' Scatter':BUBBLE_NAME));
     if(spec.label)surface.append(node('h4',spec.label));
     if(style.groupMode==='grid'&&spec.group){
      const actions=node('div');actions.className='pp-spatial-panel-actions';
      surface.classList.toggle('pp-spatial-panel-selected',spec.group===group);
      for(const [name,mode] of [['Select','grid'],['Open','single']]){
       const action=button(name,()=>{
        group=spec.group;save({group,groupMode:mode});groupPicker.value=mode==='single'?group:'';
        needsBuild=true;void draw();
       });
       action.setAttribute('aria-label',name+' '+spec.label);
       if(mode==='grid')action.setAttribute('aria-pressed',String(spec.group===group));
       actions.append(action);
      }
      surface.append(actions);
     }
     surface.append(plot);canvas.append(surface);
     return {...spec,surface,plot,spatial:spec.view==='3d',busy:false};
    });
   }
   const current=slots;
   for(const slot of current){
    slot.busy=true;
    try{
     slot.renderer??=await loadPlotly(document,{spatial:slot.spatial});
     if(disposed)return;
     const slotWidth=Math.max(220,slot.surface.clientWidth||Math.floor(w/columns)-8);
     slot.figure=scatter3dFigure(data,graph,{...slot,groupKey:slot.group,style,selected,drag,width:slotWidth,height,
      compact:current.length>1,legend:current.length===1||slot===current[0]});
     for(const trace of slot.figure.traces)if(hiddenGroups.has(trace.legendgroup))trace.visible='legendonly';
     await slot.renderer.react(slot.plot,slot.figure.traces,slot.figure.layout,{displayModeBar:false,responsive:false,scrollZoom:true});
     if(disposed)return;
     attach(slot);
    }catch(error){
     if(!slot.spatial||fallback)throw error;
     fallback=true;if(view==='3d')view='xy';needsBuild=true;queued=true;return;
    }finally{
     slot.busy=false;if(disposed)slot.renderer?.purge(slot.plot);
    }
   }
   const visible=visibleRows();
   rowSelect.replaceChildren(new browser.Option('Select a row',''),...[...visible].sort((a,b)=>a-b).map(row=>new browser.Option('Row '+row,String(row))));
   updateSelection();updateToolbar();onReady?.();
  }catch(error){if(!disposed){status.textContent='The Scatter & Bubble chart could not render.';onError?.(error);}}
  finally{busy=false;if(queued){queued=false;void draw();}}
 }
 const stopResize=observeChartSize(canvas,()=>void draw());
 if(fallback&&view==='3d')view='xy';
 void draw();
 return {
  rows(selectedOnly=false){const visible=visibleRows();return points.filter(point=>visible.has(point.row)&&(!selectedOnly||selected.has(point.row)));},
  dispose(){disposed=true;rowReadTask?.abort();stopResize();disposeSlots(slots);frame.remove();},
  async image(format){
   if(disposed||busy||!slots.length||slots.some(slot=>!slot.renderer))throw new Error('Wait for the plot to finish rendering.');
   const current=[...slots];
   if(current.length===1)return current[0].renderer.toImage(current[0].plot,{format});
   const columns=Number(canvas.style.getPropertyValue('--pp-spatial-columns'))||1;
   const images=await Promise.all(current.map(async slot=>{
    const {width,height}=slot.figure.layout;
    const url=await slot.renderer.toImage(slot.plot,{format:'png',width,height});
    return {width,height,url,label:slot.label};
   }));
   if(disposed)throw new Error('The plotted result changed.');
   const cellWidth=Math.max(...images.map(slot=>slot.width)),cellHeight=Math.max(...images.map(slot=>slot.height))+24;
   const w=cellWidth*columns,h=cellHeight*Math.ceil(images.length/columns);
   if(format==='svg'){
    const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
    svg.setAttribute('xmlns',ns);svg.setAttribute('width',String(w));svg.setAttribute('height',String(h));
    images.forEach(({url,width,height,label},index)=>{
     const x=index%columns*cellWidth,y=Math.floor(index/columns)*cellHeight;
     const image=document.createElementNS(ns,'image'),text=document.createElementNS(ns,'text');text.textContent=label;
     for(const [key,value] of Object.entries({x,y:y+24,width,height,href:url}))image.setAttribute(key,String(value));
     text.setAttribute('x',String(x+8));text.setAttribute('y',String(y+17));svg.append(text,image);
    });
    const serialized=new browser.XMLSerializer().serializeToString(svg);
    return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(serialized);
   }
   const target=node('canvas');target.width=w;target.height=h;
   const ctx=target.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);ctx.font='14px sans-serif';
   const loaded=await Promise.all(images.map(({url})=>loadImage(browser,url)));
   images.forEach(({label},index)=>{
    const x=index%columns*cellWidth,y=Math.floor(index/columns)*cellHeight;
    ctx.fillStyle='#182330';ctx.fillText(label,x+8,y+17);ctx.drawImage(loaded[index],x,y+24);
   });
   return target.toDataURL(format==='jpeg'?'image/jpeg':'image/png');
  },
 };
}
