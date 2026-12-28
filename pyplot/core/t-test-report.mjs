import {pictureButton} from './light-picture.mjs';
import {loadPlotly} from './plotly-renderer.mjs';
import {fusionToolbar} from './scatter-fusion-render.mjs';
import {createChartSizingView} from './chart-sizing-view.mjs';
import {chartHeight,observeChartSize} from './chart-sizing.mjs';
import {pText,testDecimals} from './two-sample-t.mjs';

export const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export const short=(value,length=28)=>[...value].length>length?[...value].slice(0,length-1).join('')+'…':value;
export const alpha=(hex,opacity)=>'rgba('+[1,3,5].map(at=>parseInt(hex.slice(at,at+2),16)).join(',')+','+opacity+')';

export const decimalsFor=data=>testDecimals(data.result.test);
export const numberText=(value,decimals)=>{
 if(value===null||!Number.isFinite(value))return '—';
 if(value!==0&&(Math.abs(value)>=1e9||Math.abs(value)<1e-7))return value.toExponential(3);
 const text=value.toFixed(decimals);
 return Number(text)===0?text.replace('-',''):text;
};
export const percent=value=>Number(value.toPrecision(6))+'%';

export function intervalText({interval:[low,high]},{confidence},decimals){
 const name=percent(confidence);
 return low===null?{name:name+' upper bound',value:numberText(high,decimals)}:high===null?{name:name+' lower bound',value:numberText(low,decimals)}:
  {name:name+' CI',value:'('+numberText(low,decimals)+', '+numberText(high,decimals)+')'};
}

export function resultLine(data,decimals=decimalsFor(data),name='Difference'){
 const {test,unit}=data.result,interval=intervalText(test,data.request.options,decimals);
 return name+' '+numberText(test.estimate,decimals)+(unit?' '+unit:'')+' · '+interval.name+' '+interval.value+' · '+pText(test.p);
}

/** Light text means a dark theme, which needs a lighter red. */
export const hypothesisShade=ink=>/^#[0-9a-f]{6}$/i.test(ink)&&[1,3,5].reduce((sum,at)=>sum+parseInt(ink.slice(at,at+2),16),0)>382?'#ff9d94':'#b83227';

/** The report around a t-test or ANOVA chart: conclusion, chart, tables, method and data checks. `test` supplies what differs between the tests.
 * `charts` lists the parts of a report that has several charts. They stand alone unless `combined` asks for one figure. */
export function renderTTest(document,host,data,graph,{name,figure,tables,advice,limited,columnOf,charts=null,spatial=false,withoutGroup='rows without a sample ID'},{onReady,onError,onRow}){
 const el=(tag,text,className)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(className)node.className=className;return node;};
 const {conclusion,checks}=data.result,shown=tables;
 const table=({caption,headers,rows})=>{
  const wrap=el('div',undefined,'pp-table-scroll'),node=el('table'),head=el('thead'),top=el('tr'),body=el('tbody');
  for(const label of headers){const th=el('th',label);th.scope='col';top.append(th);}
  for(const row of rows){const tr=el('tr');tr.append(...row.map(value=>el('td',value)));body.append(tr);}
  head.append(top);node.append(el('caption',caption),head,body);wrap.append(node);return wrap;
 };
 const frame=el('div',undefined,'pp-bar-frame pp-ttest'),note=el('p'),separate=Boolean(charts)&&!charts.combined;
 const verdict=el('p',conclusion.text,'pp-ttest-verdict');verdict.dataset.significant=String(conclusion.significant);
 note.hidden=true;
 const method=el('dl',undefined,'pp-ttest-method');
 for(const [term,value] of shown.method)method.append(el('dt',term),el('dd',value));
 const review=el('section',undefined,'pp-ttest-checks'),list=el('ul');
 for(const check of checks){
  const item=el('li');item.dataset.ok=String(check.ok);
  item.append(el('strong',(check.ok?'✓ ':'⚠ ')+check.name+': '),document.createTextNode(check.message));list.append(item);
 }
 review.append(el('h4','Data checks'),list,el('p',advice));
 const methodBox=el('section');methodBox.append(el('h4','Method'),method);
 const details=el('div',undefined,'pp-ttest-details');details.append(methodBox,review);
 const jump=el('button');jump.type='button';jump.hidden=true;
 const surface=el('div',undefined,'pp-bar-surface'),toolbar=el('label','Charts ','pp-ttest-layout');
 const plots=(separate?charts.items:[{name:name+' chart',figure}]).map(item=>{
  const plot=el('div',undefined,'pp-ttest-figure');
  plot.setAttribute('role','region');plot.setAttribute('aria-label',item.name);plot.dataset.ppChartFrame='';
  if(!separate){surface.append(plot);return {...item,plot,box:frame};}
  const canvas=el('div'),section=el('section',undefined,'pp-ttest-chart'),sizing=createChartSizingView(document,canvas,(_id,size)=>charts.onSize(item.key,size),{label:'Resize '+item.name});
  sizing.controls.querySelector('summary').textContent='Chart size · '+item.name;
  canvas.append(plot);section.append(sizing.viewport,sizing.controls);surface.append(section);
  return {...item,plot,box:canvas,sizing};
 });
 if(charts?.onCombined){
  const choice=el('select');choice.setAttribute('aria-label','Charts');
  choice.append(new document.defaultView.Option('Separate charts','separate'),new document.defaultView.Option('One combined figure','combined'));
  choice.value=separate?'separate':'combined';choice.addEventListener('change',()=>charts.onCombined(choice.value==='combined'));
  toolbar.append(choice);
 }else toolbar.hidden=true;
 const excluded=Object.entries(data.observations.excluded).filter(([key,count])=>count>0&&key!=='unselectedGroup');
 frame.append(verdict,note,toolbar,surface,jump,...shown.tables.map(table),details);
 if(limited)frame.append(el('p',limited,'pp-note'));
 if(excluded.length)frame.append(el('p','Left out · '+excluded.map(([label,count])=>({missing:'missing values',invalid:'invalid values',missingGroup:withoutGroup,missingPairId:'values without a pair ID',incompletePair:'incomplete pairs',compatibleText:'text values'}[label]??label)+' '+count).join(' · '),'pp-note'));
 host.append(frame);
 for(const {key,size,sizing} of plots)sizing?.load(key,size);
 let disposed=false,renderer,waiting=plots.length,picked;
 jump.addEventListener('click',()=>onRow?.({...data.request.source,columnId:picked.columnId},picked.row));
 const fail=error=>{if(!disposed){note.textContent='The '+name+' chart could not render.';note.hidden=false;onError?.(error);}};
 const toolbarOf=item=>{
  if(spatial)return {};
  if(!separate)return fusionToolbar();
  const filename=item.name.toLowerCase().replaceAll(' ','-'),picture=pictureButton(document,renderer,(width,height)=>item.figure(width,height),{filename,scale:2});
  return {...fusionToolbar(),modeBarButtons:[[picture??'toImage'],...fusionToolbar().modeBarButtons],toImageButtonOptions:{format:'png',scale:2,filename}};
 };
 for(const item of plots)Object.assign(item,{width:0,height:undefined,pending:false,again:false,attached:false});
 async function draw(item){
  if(disposed||!renderer)return;
  if(item.pending){item.again=true;return;}
  const {plot,box}=item,nextHeight=chartHeight(box),next=Math.max(separate?240:300,Math.min(nextHeight?2400:1000,box.clientWidth||800));
  if(next===item.width&&nextHeight===item.height)return;
  item.width=next;item.height=nextHeight;item.pending=true;
  try{
   const drawing=item.figure(next,nextHeight??undefined);
   await renderer.react(plot,drawing.traces,drawing.layout,{...toolbarOf(item),displayModeBar:true,responsive:false});
   if(disposed){renderer.purge(plot);return;}
   if(!item.attached){
    item.attached=true;waiting--;
    plot.on('plotly_click',event=>{
     const mark=event.points[0]?.customdata;
     if(!Array.isArray(mark)||!onRow)return;
     picked={row:mark[0],columnId:columnOf(mark[1])};
     jump.textContent='Go to worksheet row '+mark[0];jump.hidden=false;
     // Separate charts can be far apart, so the button follows the chart that was clicked.
     if(separate)plot.closest('.pp-ttest-chart').append(jump);
    });
   }
   if(!waiting)onReady?.();
  }catch(error){fail(error);}
  finally{item.pending=false;if(item.again){item.again=false;void draw(item);}}
 }
 loadPlotly(document,{spatial}).then(library=>{
  if(disposed)return;
  renderer=library;
  for(const item of plots){void draw(item);item.stop=observeChartSize(item.box,()=>void draw(item));}
 }).catch(error=>{if(!disposed){note.textContent='The chart renderer could not load.';note.hidden=false;onError?.(error);}});
 return {
  dispose(){disposed=true;for(const item of plots){item.stop?.();item.sizing?.destroy();if(!item.pending)renderer?.purge(item.plot);}frame.remove();},
  async image(format){
   if(disposed||!renderer||waiting||plots.some(item=>item.pending))throw new Error('Wait for the chart to finish rendering.');
   if(!separate){const [{plot}]=plots;return renderer.toImage(plot,{format,width:plot._fullLayout.width,height:plot._fullLayout.height});}
   // One file holds every chart. Each chart's own toolbar saves it alone.
   const {traces,layout}=figure(Math.max(640,Math.min(1000,frame.clientWidth||1000)),null);
   return renderer.toImage({data:traces,layout},{format,width:layout.width,height:layout.height});
  },
 };
}
